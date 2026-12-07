// Le Plateau : bilan des conversions (07/12/2026). Logique pure, testée hors ligne (conversions_test.ts) ; les lectures (Ghost, base)
// sont dans index.ts (action « conversions »).
// Un abonnement Ghost compte pour l'émission dans trois cas, du plus sûr au moins sûr :
//  - « page » : souscrit sur posthumain.com/podcast (Ghost garde l'adresse de la page d'abonnement) ;
//  - « lien » : arrivé par un lien de l'émission (?ref= de Telegram, du bot, des mails, de la push : Ghost garde ce ref comme source) ;
//  - « écoute » : souscrit ailleurs, mais la personne avait écouté l'émission (au moins 1 min) ou cliqué un de ses boutons AVANT.
// deno-lint-ignore no-explicit-any
type Row = any;

export const REFS_EMISSION = ["telegram", "telegram-bot", "mail-recap", "mail-lancement", "push-podcast"];
export const surPage = (url: unknown) => /\/podcast(\/|\?|#|$)/i.test(String(url || ""));
export const refEmission = (src: unknown) => REFS_EMISSION.includes(String(src || "").trim().toLowerCase());

export type Abo = { le: string; email: string; categorie: "page" | "lien" | "ecoute"; source: string; bouton: string | null; minutes: number; mrr: number };

// evts : événements Ghost « subscription_event » (data) ; ecoutes : { cle, secondes, updated_at } (comptes gratuits, émissions publiques) ;
// suivis : lignes de pc_suivi rattachées à un compte (cle), toutes dates (le filtre « avant l'abonnement » est fait ici).
export function classerAbonnements(evts: Row[], ecoutes: Row[], suivis: Row[]): Abo[] {
  // « avant » = dans les 30 jours qui précèdent l'abonnement (un passage il y a six mois ne dit plus rien)
  const FENETRE = 30 * 864e5, dansFenetre = (quand: unknown, le: string) => { const t = Date.parse(String(quand || "")), f = Date.parse(le); return !le || isNaN(f) || (!isNaN(t) && t <= f && t >= f - FENETRE); };
  const ecoutesDe = new Map<string, Row[]>();
  for (const e of ecoutes) { const k = String(e.cle || "").toLowerCase(); if (!k) continue; const l = ecoutesDe.get(k) || []; l.push(e); ecoutesDe.set(k, l); }
  const suivisDe = new Map<string, Row[]>();
  for (const s of suivis) { const k = String(s.cle || "").toLowerCase(); if (!k) continue; const l = suivisDe.get(k) || []; l.push(s); suivisDe.set(k, l); }
  const out: Abo[] = [], vus = new Set<string>();
  for (const d of evts) {
    if (!d || d.type !== "created") continue; // nouvel abonnement payant (pas un changement d'offre ni une résiliation)
    const id = String(d.subscription_id || d.id || ""); if (id && vus.has(id)) continue; if (id) vus.add(id);
    const email = String(d.member?.email || d.email || "").toLowerCase(), le = String(d.created_at || "");
    const att = d.attribution || {}, avant = (suivisDe.get(email) || []).filter((s) => dansFenetre(s.created_at, le));
    const clic = avant.filter((s) => s.type === "clic").sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)))[0] || null;
    const arrivee = avant.filter((s) => s.type === "arrivee").sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)))[0] || null;
    // écoute d'un compte gratuit : sa dernière mise à jour tombe dans la fenêtre (le compteur s'arrête quand il passe premium)
    const sec = (ecoutesDe.get(email) || []).filter((e) => dansFenetre(e.updated_at, le)).reduce((t, e) => t + (Number(e.secondes) || 0), 0);
    let categorie: Abo["categorie"] | null = null;
    if (surPage(att.url)) categorie = "page";
    else if (refEmission(att.referrer_source)) categorie = "lien";
    else if (email && (sec >= 60 || avant.length)) categorie = "ecoute";
    if (!categorie) continue;
    out.push({
      le, email, categorie, bouton: clic ? String(clic.bouton || "") || null : null, minutes: Math.round(sec / 6) / 10,
      source: String(att.referrer_source || clic?.source || arrivee?.source || "").slice(0, 40) || "direct",
      mrr: Number(d.mrr_delta) || 0,
    });
  }
  return out.sort((a, b) => b.le.localeCompare(a.le));
}

// comptes gratuits créés sur la page ou par un lien de l'émission (événements « signup_event »)
export function compterInscriptions(evts: Row[]): number {
  const vus = new Set<string>();
  for (const d of evts) { if (!d) continue; const att = d.attribution || {}; if (!surPage(att.url) && !refEmission(att.referrer_source)) continue; vus.add(String(d.member_id || d.id || vus.size)); }
  return vus.size;
}

// arrivées (visiteurs distincts) par provenance, et clics par bouton (abonnement / compte gratuit)
export function agregerSuivi(lignes: Row[]) {
  const src = new Map<string, Set<string>>(), bt = new Map<string, { abonnement: number; compte: number }>();
  let abonnement = 0, compte = 0;
  const visiteurs = new Set<string>();
  for (const l of lignes) {
    if (l.type === "arrivee") { const k = String(l.source || "direct"); const s = src.get(k) || new Set(); s.add(String(l.vid)); src.set(k, s); visiteurs.add(String(l.vid)); }
    else if (l.type === "clic") {
      const k = String(l.bouton || "autre"), v = bt.get(k) || { abonnement: 0, compte: 0 };
      if (l.cible === "compte") { v.compte++; compte++; } else { v.abonnement++; abonnement++; }
      bt.set(k, v);
    }
  }
  return {
    visiteurs: visiteurs.size,
    par_source: [...src].map(([source, s]) => ({ source, n: s.size })).sort((a, b) => b.n - a.n),
    clics: { abonnement, compte },
    par_bouton: [...bt].map(([bouton, v]) => ({ bouton, ...v })).sort((a, b) => (b.abonnement + b.compte) - (a.abonnement + a.compte)),
  };
}
