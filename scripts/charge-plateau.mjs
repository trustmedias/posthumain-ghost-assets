// Test de charge du Plateau depuis l'extérieur (GitHub Actions), 08/12/2026.
// Simule des auditeurs comme la vraie page posthumain.com/podcast : arrivée (état complet), puis état du direct toutes les
// RYTHME secondes (avec depuis / chat_depuis), présence toutes les 30 s, compteur d'écoute des gratuits, messages du chat, réactions.
// Les auditeurs simulés ne voient que l'émission de TEST (clé PLATEAU_CHARGE vérifiée par pc-public) et ne posent jamais de question.
// Réglages : variables d'environnement (voir .github/workflows/charge-plateau.yml). Résultat : JSON sur la sortie et dans RESULTAT.
import { writeFileSync } from "node:fs";

const URL = "https://jfmzhndapfmvdhphuwfm.supabase.co/functions/v1/pc-public";
const CLE = process.env.PLATEAU_CHARGE || "";
const N = Number(process.env.AUDITEURS || 250), DUREE = Number(process.env.DUREE_S || 180) * 1000, RYTHME = Number(process.env.RYTHME_S || 12) * 1000;
const CHAT_MIN = Number(process.env.CHAT_PAR_MIN || 30), REAC_S = Number(process.env.REAC_PAR_S || 2), DECAL = Number(process.env.DECAL || 0);
const PRESENCE = process.env.PRESENCE === "1"; // présence désactivée par défaut : ne pas fausser le compteur d'auditeurs de l'émission
if (CLE.length < 32) { console.error("PLATEAU_CHARGE manquant"); process.exit(1); }
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const fin = Date.now() + DUREE;
const temps = {}, codes = {}, parSec = {};
let emissionId = 0;

async function appel(type, corps) {
  const t0 = Date.now(); let st = 0, txt = "";
  try {
    const r = await fetch(URL, { method: "POST", headers: { "Content-Type": "application/json", Origin: "https://posthumain.com" }, body: JSON.stringify({ ...corps, charge: CLE }), signal: AbortSignal.timeout(30000) });
    st = r.status; txt = await r.text();
  } catch { st = 0; }
  const dt = Date.now() - t0;
  (temps[type] ||= []).push(dt);
  codes[type + ":" + st] = (codes[type + ":" + st] || 0) + 1;
  const s = Math.floor((t0 - DEBUT) / 10000) * 10; (parSec[s] ||= []).push(dt);
  return txt;
}
const membre = (i) => (i % 5 < 3 ? `charge-${DECAL + i}@charge.invalid` : null); // 60 % de membres (gratuits), 40 % de visiteurs
async function auditeur(i) {
  const email = membre(i), pid = `charge${DECAL}x${i}x${Math.random().toString(36).slice(2)}`.replace(/[^a-z0-9]/gi, "").slice(0, 24);
  await pause(Math.random() * 20000); // arrivées étalées sur 20 s
  let chat = 0, presAt = Date.now(), ecouteAt = Date.now();
  const lire = (t) => { const m = t.match(/"dernier":(\d+)/); if (m) chat = Number(m[1]); if (!emissionId) { const e = t.match(/"emission":\{"id":(\d+)/); if (e) emissionId = Number(e[1]); } };
  lire(await appel("arrivee", { action: "etat", charge_email: email, ...(PRESENCE ? { presence: pid } : {}) }));
  while (Date.now() < fin) {
    await pause(RYTHME * (0.85 + Math.random() * 0.3));
    if (Date.now() >= fin) break;
    const corps = { action: "etat", charge_email: email, depuis: Date.now() - 20000 };
    if (chat) corps.chat_depuis = chat;
    if (PRESENCE && Date.now() - presAt > 29000) { corps.presence = pid; presAt = Date.now(); }
    lire(await appel("etat", corps));
    if (email && emissionId && Date.now() - ecouteAt > 30000) { ecouteAt = Date.now(); appel("ecoute", { action: "ecoute", charge_email: email, emission_id: emissionId, s: 30 }); }
  }
}
async function bavards() {
  if (!CHAT_MIN) return; let k = 0;
  while (Date.now() < fin) { await pause((60000 / CHAT_MIN) * (0.5 + Math.random())); if (Date.now() >= fin) break; appel("chat", { action: "chat", charge_email: membre(Math.floor(Math.random() * N / 5) * 5) || `charge-${DECAL}@charge.invalid`, texte: `Test de charge ${DECAL}-${++k}` }); }
}
async function reactions() {
  if (!REAC_S) return; const em = ["😂", "🔥", "🤯", "👏", "🤔", "👎"];
  while (Date.now() < fin) { await pause((1000 / REAC_S) * (0.5 + Math.random())); if (Date.now() >= fin) break; appel("reaction", { action: "chat", type: "reaction", charge_email: membre(Math.floor(Math.random() * N / 5) * 5) || `charge-${DECAL}@charge.invalid`, texte: em[Math.floor(Math.random() * em.length)] }); }
}
const centile = (l, p) => { if (!l.length) return 0; const s = [...l].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor((p / 100) * s.length))]; };
const DEBUT = Date.now();
await Promise.all([...Array.from({ length: N }, (_, i) => auditeur(i)), bavards(), reactions()]);
await pause(3000);
const resume = {}; for (const [t, l] of Object.entries(temps)) resume[t] = { appels: l.length, med_ms: centile(l, 50), p95_ms: centile(l, 95), p99_ms: centile(l, 99), max_ms: Math.max(...l) };
const courbe = Object.entries(parSec).map(([s, l]) => ({ t_s: Number(s), appels: l.length, med_ms: centile(l, 50), p95_ms: centile(l, 95) }));
const out = { quand: new Date().toISOString(), auditeurs: N, duree_s: DUREE / 1000, rythme_s: RYTHME / 1000, emission_vue: emissionId || null, resume, codes, courbe };
console.log(JSON.stringify(out, null, 1));
if (process.env.RESULTAT) writeFileSync(process.env.RESULTAT, JSON.stringify(out, null, 1));
