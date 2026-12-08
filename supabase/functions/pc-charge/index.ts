// Test de charge du Plateau (08/12/2026, Jonathan : « avec 1 000 simultanés, il faut que ça tienne »).
// Une invocation simule N auditeurs pendant « duree_s » secondes, comme la vraie page : état du direct toutes les « rythme_s » secondes
// (avec depuis / chat_depuis), présence toutes les 30 s, compteur d'écoute des gratuits toutes les 30 s, messages du chat et réactions.
// Plusieurs invocations en parallèle (pg_net) = des centaines ou des milliers d'auditeurs. Les auditeurs simulés ne voient que
// l'émission de TEST (secret du tic, vérifié ici et par pc-public) et ne posent jamais de question (pas de modération IA payante).
// Réponse : nombre d'appels, erreurs par code, temps de réponse (médiane, 95e, 99e centile, max) par type d'appel.

const SUPA = Deno.env.get("SUPABASE_URL") || "";
const CLE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
const PUBLIC = SUPA + "/functions/v1/pc-public";
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function secretCron(): Promise<string> {
  const r = await fetch(`${SUPA}/rest/v1/wl_reglages?cle=eq.podcast_cron_secret&select=valeur`, { headers: { apikey: CLE, Authorization: "Bearer " + CLE } });
  const j = await r.json().catch(() => []);
  return String(j?.[0]?.valeur || "");
}
function egal(a: string, b: string) { if (a.length !== b.length) return false; let x = 0; for (let i = 0; i < a.length; i++) x |= a.charCodeAt(i) ^ b.charCodeAt(i); return x === 0; }
// chaque appel simulé = un auditeur distinct : sa propre trace (sinon Supabase limite les appels d'une fonction à une autre dans une même trace)
function nouvelleTrace() { const h = (n: number) => Array.from(crypto.getRandomValues(new Uint8Array(n)), (x) => x.toString(16).padStart(2, "0")).join(""); return `00-${h(16)}-${h(8)}-01`; }
function centile(l: number[], p: number) { if (!l.length) return 0; const s = [...l].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor((p / 100) * s.length))]; }

Deno.serve(async (req) => {
  if (req.method !== "POST") return new Response('{"ok":false}', { status: 405 });
  // deno-lint-ignore no-explicit-any
  let b: any = {}; try { b = await req.json(); } catch { /* vide */ }
  const sc = await secretCron();
  if (sc.length < 32 || !egal(String(b.secret || ""), sc)) return new Response('{"ok":false,"why":"secret"}', { status: 403 });

  const n = Math.max(1, Math.min(250, Number(b.n) || 100));
  const duree = Math.max(10, Math.min(120, Number(b.duree_s) || 60)) * 1000;
  const rythme = Math.max(3, Math.min(30, Number(b.rythme_s) || 12)) * 1000;
  const partMembres = Math.max(0, Math.min(1, Number(b.membres ?? 0.6)));
  const partGratuits = Math.max(0, Math.min(1, Number(b.gratuits ?? 0.5))); // parmi les membres simulés
  const chatParMin = Math.max(0, Math.min(600, Number(b.chat_par_min) || 0));
  const reacParS = Math.max(0, Math.min(50, Number(b.reac_par_s) || 0));
  const decal = Math.max(0, Math.min(90000, Number(b.decal) || 0)); // numéros des faux membres : une plage par invocation
  const fin = Date.now() + duree;

  const temps: Record<string, number[]> = {}, codes: Record<string, number> = {}, erreurs: Record<string, number> = {};
  let emissionId = 0;
  async function appel(type: string, corps: Record<string, unknown>): Promise<string> {
    const t0 = Date.now();
    let st = 0, txt = "";
    try {
      const r = await fetch(PUBLIC, { method: "POST", headers: { "Content-Type": "application/json", Origin: "https://posthumain.com", traceparent: nouvelleTrace() }, body: JSON.stringify({ ...corps, charge: sc }), signal: AbortSignal.timeout(20000) });
      st = r.status; txt = await r.text();
    } catch (err) { st = 0; const m = String((err as Error)?.message || err).slice(0, 90); erreurs[m] = (erreurs[m] || 0) + 1; }
    (temps[type] ||= []).push(Date.now() - t0);
    codes[type + ":" + st] = (codes[type + ":" + st] || 0) + 1;
    return txt;
  }
  const membre = (i: number) => i < n * partMembres ? `charge-${decal + i}@charge.invalid` : null;

  async function auditeur(i: number) {
    const email = membre(i), gratuit = !!email && i < n * partMembres * partGratuits;
    const pid = ("charge" + decal + "x" + i + "x" + Math.random().toString(36).slice(2)).replace(/[^a-z0-9]/gi, "").slice(0, 24);
    await pause(Math.random() * Math.min(rythme, 8000)); // arrivées étalées
    let chat = 0, presAt = 0, ecouteAt = Date.now();
    let txt = await appel("etat_1re", { action: "etat", charge_email: email, presence: pid });
    presAt = Date.now();
    const lireEtat = (t: string) => { const m = t.match(/"dernier":(\d+)/); if (m) chat = Number(m[1]); if (!emissionId) { const e = t.match(/"emission":\{"id":(\d+)/); if (e) emissionId = Number(e[1]); } };
    lireEtat(txt);
    while (Date.now() < fin) {
      await pause(rythme * (0.85 + Math.random() * 0.3));
      if (Date.now() >= fin) break;
      const corps: Record<string, unknown> = { action: "etat", charge_email: email, depuis: Date.now() - 20000 };
      if (chat) corps.chat_depuis = chat;
      if (Date.now() - presAt > 29000) { corps.presence = pid; presAt = Date.now(); }
      txt = await appel("etat", corps); lireEtat(txt);
      if (gratuit && emissionId && Date.now() - ecouteAt > 30000) { ecouteAt = Date.now(); appel("ecoute", { action: "ecoute", charge_email: email, emission_id: emissionId, s: 30 }); }
    }
  }
  async function bavards() { // messages du chat, envoyés par des membres simulés au hasard
    if (!chatParMin) return;
    const nb = Math.max(1, Math.floor(n * partMembres)); let k = 0;
    while (Date.now() < fin) {
      await pause((60000 / chatParMin) * (0.5 + Math.random()));
      if (Date.now() >= fin) break;
      appel("chat", { action: "chat", charge_email: `charge-${decal + Math.floor(Math.random() * nb)}@charge.invalid`, texte: `Test de charge ${decal}-${++k} : le plateau tient ?` });
    }
  }
  async function reactions() {
    if (!reacParS) return;
    const nb = Math.max(1, Math.floor(n * partMembres)), em = ["😂", "🔥", "🤯", "👏", "🤔", "👎"];
    while (Date.now() < fin) {
      await pause((1000 / reacParS) * (0.5 + Math.random()));
      if (Date.now() >= fin) break;
      appel("reaction", { action: "chat", type: "reaction", charge_email: `charge-${decal + Math.floor(Math.random() * nb)}@charge.invalid`, texte: em[Math.floor(Math.random() * em.length)] });
    }
  }
  await Promise.all([...Array.from({ length: n }, (_, i) => auditeur(i)), bavards(), reactions()]);
  await pause(1500); // les derniers envois partis sans attente

  const resume: Record<string, unknown> = {};
  for (const [t, l] of Object.entries(temps)) resume[t] = { appels: l.length, med_ms: centile(l, 50), p95_ms: centile(l, 95), p99_ms: centile(l, 99), max_ms: Math.max(...l) };
  return new Response(JSON.stringify({ ok: true, n, duree_s: duree / 1000, rythme_s: rythme / 1000, resume, codes, erreurs }), { headers: { "Content-Type": "application/json" } });
});
