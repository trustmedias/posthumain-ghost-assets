// Posthumain — Le Plateau : suivi des conversions de l'émission (07/12/2026, Jonathan : « mettre en place un suivi sur le lien
// d'abonnement de l'émission »). Fonction à part, petite : elle ne touche ni au direct (pc-public) ni à la régie (pc-regie).
//  - action « suivi » (page /podcast) : arrivée sur la page (une par visite, avec sa provenance ?ref= / ?utm_source= / site d'origine),
//    clic sur un bouton d'abonnement ou de compte gratuit (quel mur, secondes écoutées), « lier » = rattacher les lignes d'un navigateur
//    à son compte dès qu'il est connecté. Table pc_suivi. Rédaction et testeurs jamais comptés. Réponse toujours ok : rien ne bloque la page.
//  - action « conversions » (Writinglab → Studio → 📈 Conversions, rédacteur en chef vérifié ici) : abonnements et comptes gratuits lus
//    dans Ghost (événements, attribution = page d'abonnement + ref), recoupés avec l'écoute et les clics (logique pure : conversions.ts).
import { cors, db, emailDuJeton, estChef, estTesteur, ghost, json, limite, ORIGINES, sha } from "./base.ts";
import { agregerSuivi, classerAbonnements, compterInscriptions } from "./conversions.ts";

// deno-lint-ignore no-explicit-any
type Row = any;
const BOUTONS = ["entete", "compte", "premium", "conclusion", "question", "vocal", "manitou", "gestes", "chat"];

async function suivi(b: Row, email: string | null, cleIp: string) {
  const vid = String(b.vid || "").replace(/[^a-z0-9]/gi, "").slice(0, 32);
  if (vid.length < 12) return;
  if (email && (await estChef(email) || await estTesteur(email))) return; // la rédaction et les testeurs ne faussent pas les chiffres
  const type = String(b.type || "");
  if (type === "lier") {
    if (email) await db.from("pc_suivi").update({ cle: email }).eq("vid", vid).is("cle", null).gte("created_at", new Date(Date.now() - 90 * 864e5).toISOString());
    return;
  }
  if (type !== "arrivee" && type !== "clic") return;
  if (await limite(cleIp, "suivi", 40, 60)) return;
  if (type === "arrivee") { // une arrivée par navigateur toutes les 6 h au plus (rechargements, onglets)
    const { count } = await db.from("pc_suivi").select("id", { count: "exact", head: true }).eq("vid", vid).eq("type", "arrivee").gte("created_at", new Date(Date.now() - 6 * 3600e3).toISOString());
    if (count) return;
  }
  const role = ["visiteur", "gratuit", "premium"].includes(String(b.role)) ? String(b.role) : email ? "gratuit" : "visiteur"; // indicatif (statistique)
  await db.from("pc_suivi").insert({
    type, vid, cle: email, role,
    source: String(b.source || "").toLowerCase().replace(/[^a-z0-9._-]/g, "").slice(0, 40) || "direct",
    bouton: type === "clic" ? (BOUTONS.includes(String(b.bouton)) ? String(b.bouton) : "autre") : null,
    cible: type === "clic" ? (b.cible === "compte" ? "compte" : "abonnement") : null,
    emission_id: Number(b.emission_id) > 0 ? Math.round(Number(b.emission_id)) : null,
    secondes: Math.max(0, Math.min(7200, Math.round(Number(b.secondes) || 0))),
  });
}

// ---------------------------------------------------------------------------- bilan pour la régie (5 min de cache)
const cache = new Map<number, { v: Row; exp: number }>();
async function evenementsGhost(type: string, depuis: string): Promise<Row[]> {
  const out: Row[] = [];
  for (let page = 1; page <= 10; page++) {
    const j = await ghost(`/members/events/?limit=100&page=${page}&filter=${encodeURIComponent(`type:${type}+data.created_at:>'${depuis}'`)}`);
    for (const ev of (j?.events || []) as Row[]) if (ev?.data) out.push(ev.data);
    if (!j?.meta?.pagination?.next) break;
  }
  return out;
}
async function conversions(jours: number) {
  const j = [7, 30, 90].includes(jours) ? jours : 30;
  const c = cache.get(j); if (c && c.exp > Date.now()) return c.v;
  const t0 = new Date(Date.now() - j * 864e5), depuis = t0.toISOString().replace("T", " ").slice(0, 19);
  const [{ data: tests }, suiviLu, subs, signups] = await Promise.all([
    db.from("pc_emissions").select("id").eq("test", true).limit(2000),
    db.from("pc_suivi").select("type,bouton,cible,source,vid,emission_id").gte("created_at", t0.toISOString()).order("id").limit(50000),
    evenementsGhost("subscription_event", depuis),
    evenementsGhost("signup_event", depuis),
  ]);
  const enTest = new Set(((tests || []) as Row[]).map((e) => Number(e.id)));
  const horsTest = (x: Row) => !(x.emission_id && enTest.has(Number(x.emission_id)));
  // adresse du membre : jointe à l'événement par Ghost ; sinon lue dans Ghost par lots
  const sansMail = [...new Set(subs.filter((d) => d.type === "created" && !d.member?.email && d.member_id).map((d) => String(d.member_id)))];
  const mails = new Map<string, string>();
  for (let k = 0; k < sansMail.length; k += 50) {
    try {
      const m = await ghost(`/members/?limit=50&fields=id,email&filter=${encodeURIComponent(`id:[${sansMail.slice(k, k + 50).join(",")}]`)}`);
      for (const x of (m?.members || []) as Row[]) mails.set(String(x.id), String(x.email || ""));
    } catch (_) { /* sans adresse : seuls « page » et « lien » restent reconnus */ }
  }
  for (const d of subs) if (!d.member?.email && mails.get(String(d.member_id))) d.member = { ...(d.member || {}), email: mails.get(String(d.member_id)) };
  const emails = [...new Set(subs.filter((d) => d.type === "created").map((d) => String(d.member?.email || "").toLowerCase()).filter(Boolean))];
  const ecoutes: Row[] = [], suivis: Row[] = [];
  for (let k = 0; k < emails.length; k += 100) {
    const lot = emails.slice(k, k + 100);
    const [e, s] = await Promise.all([
      db.from("pc_ecoutes").select("emission_id,cle,secondes,updated_at").in("cle", lot).limit(5000),
      db.from("pc_suivi").select("type,bouton,source,cle,emission_id,created_at").in("cle", lot).gte("created_at", new Date(t0.getTime() - 31 * 864e5).toISOString()).limit(5000),
    ]);
    ecoutes.push(...((e.data || []) as Row[]).filter((x) => !enTest.has(Number(x.emission_id))));
    suivis.push(...((s.data || []) as Row[]).filter(horsTest));
  }
  const abos = classerAbonnements(subs, ecoutes, suivis);
  const v = {
    ok: true, jours: j, maj: new Date().toISOString(), ...agregerSuivi(((suiviLu.data || []) as Row[]).filter(horsTest)), comptes_gratuits: compterInscriptions(signups),
    abonnements: { total: abos.length, page: abos.filter((a) => a.categorie === "page").length, lien: abos.filter((a) => a.categorie === "lien").length, ecoute: abos.filter((a) => a.categorie === "ecoute").length, mrr: abos.reduce((t, a) => t + a.mrr, 0) },
    derniers: abos.slice(0, 20).map(({ email: _e, ...a }) => a), // pas d'adresse dans la régie : la date suffit pour retrouver l'abonné dans Ghost
  };
  cache.set(j, { v, exp: Date.now() + 300_000 });
  return v;
}

Deno.serve(async (req) => {
  const origin = req.headers.get("origin") || "";
  const h = cors(origin);
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: h });
  if (req.method !== "POST") return json({ ok: false, why: "method" }, 405, h);
  if (!ORIGINES.includes(origin)) return json({ ok: false, why: "origin_not_allowed" }, 403, h);
  const brut = await req.text();
  if (brut.length > 8000) return json({ ok: false, why: "bad_json" }, 400, h);
  let b: Row = {};
  try { b = JSON.parse(brut || "{}"); } catch { return json({ ok: false, why: "bad_json" }, 400, h); }
  try {
    const email = await emailDuJeton(String(b.token || req.headers.get("authorization") || ""));
    if (b.action === "conversions") {
      if (!(await estChef(email))) return json({ ok: false, why: "Réservé au rédacteur en chef." }, 403, h);
      return json(await conversions(Number(b.jours) || 30), 200, h);
    }
    if (b.action === "suivi") {
      const ip = (req.headers.get("x-forwarded-for") || "").split(",")[0].trim() || "";
      await suivi(b, email, "ip:" + (await sha("podcast|" + ip)).slice(0, 24));
      return json({ ok: true }, 200, h);
    }
    return json({ ok: false, why: "action ?" }, 400, h);
  } catch (err) {
    console.error("pc-suivi", err);
    return json({ ok: b.action === "suivi", why: b.action === "suivi" ? undefined : "Bilan indisponible pour l'instant : " + String((err as Error)?.message || err).slice(0, 160) }, b.action === "suivi" ? 200 : 500, h);
  }
});
