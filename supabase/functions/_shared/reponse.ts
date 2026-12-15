// Writinglab — la personne a-t-elle répondu à nos questions ? (15/12/2026, idée de Jonathan)
// Avant : tout mail reçu passait pour une réponse (un refus, un rendez-vous, une question sur le délai) et la fiche proposait de placer ses
// citations. Règles fixes, sans IA. Ce n'est qu'un classement : il ne bloque rien, un membre peut toujours dire « il a bien répondu ».
//   repondu        → la moitié des questions au moins sont recopiées (80 % de leurs mots) ou numérotées, chacune suivie d'un vrai texte ;
//                    ou un texte libre qui parle du sujet de nos questions (voir « sujets ») : 120 mots et la moitié des questions
//                    touchées, ou 200 mots et une seule ; ou une réponse reçue par téléphone ;
//   a_verifier     → une partie seulement, un texte assez long (90 mots et plus) qui n'en parle pas, ou un court (40) qui en parle ;
//   pas_de_reponse → le reste (refus, absence, rendez-vous, question).
// Piège : la plupart des gens répondent avec NOTRE mail recopié dessous, donc avec toutes nos questions (refus du 14/12). Ce qui vient de
// nos mails est d'abord retiré ; seuls comptent les mots de la personne.
// Réglé sur les 48 messages reçus au 15/12/2026. Module commun à wl-db, wl-tel et wl-citations (importé par ../_shared/reponse.ts).
// Tests hors ligne : deno test supabase/functions/_shared/reponse_test.ts
// deno-lint-ignore-file no-explicit-any

export type Tri = "repondu" | "a_verifier" | "pas_de_reponse";
export type Analyse = { etat: Tri; par: string; traitees: number; propres: number };

const SEP = /\n\s*— — —\s*\n/;                  // séparateur posé par la relève entre deux mails d'une même fiche
const TEL = /📞 (Réponse reçue par téléphone|Answer received by phone)/;
const AUTO = /^\s*(\[[^\]\n]*\]\s*)*\[réponse automatique\]/i;
const ENTETE = /^\s*>*\s*(from|sent|to|cc|subject|de|envoy[ée]|[àa]|objet|date)\s*:.*$|^\s*>*\s*(on .{5,90}|le .{5,90})(wrote|a [ée]crit)\s*:?\s*$|^\s*_{8,}\s*$/i;
const MENTION = /(intended (only )?for the (use of the )?(person|individual|recipient)|if you (have received|believe) this (e-?mail|communication|message)|external (sender|email))/i;
const ORDINAL = /^\s*(?:pour |concernant |sur )?(?:la |the |ma )?(premi[eè]re|first|deuxi[eè]me|seconde?|troisi[eè]me|third|quatri[eè]me|fourth|cinqui[eè]me|fifth)\s+question/i;
const RANGS = [/^(premi|first)/i, /^(deuxi|second)/i, /^(troisi|third)/i, /^(quatri|fourth)/i, /^(cinqui|fifth)/i];
const N = 5, VRAI_TEXTE = 8, LONG = 200, MOYEN = 120, DOUTE = 90, COURT = 40;

export const mots = (s: unknown): string[] => String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/<https?:[^>]*>|https?:\S+/g, " ").match(/[a-z0-9]+/g) || [];
const J = (v: any): any[] => { if (Array.isArray(v)) return v; try { const x = JSON.parse(String(v || "[]")); return Array.isArray(x) ? x : []; } catch { return []; } };

// Sujets (15/12/2026, Jonathan : « imagine qu'elle réponde sans numéroter ni réciter ») : qui répond parle forcément de ce qu'on lui demande.
// Une question est touchée quand deux de ses mots importants (5 lettres et plus, comparés sur leur début : « emploi », « emplois ») sont dans
// le texte de la personne. Aucun dictionnaire : seuls les mots vides français et anglais sont écartés. On essaie les questions telles
// qu'envoyées et celles de la fiche (écrites en français) : une réponse en français à un mail anglais est reconnue aussi.
const VIDES = new Set("votre notre cette elles leurs entre aussi alors apres avant encore comment pourquoi quelle quels quelles selon seraient serait avoir etaient etait toute toutes toujours chaque depuis faudrait which their there these those would could should about after before being where while whose other every still between because through across question questions reponse reponses answer answers article posthumain interview".split(" "));
const cles = (m: string[]) => new Set(m.filter((x) => x.length >= 5 && !VIDES.has(x) && !/^\d+$/.test(x)).map((x) => x.slice(0, 6)));
export function sujets(siens: string[], listes: string[][]): number {
  const t = cles(siens);
  return Math.max(0, ...listes.map((qs) => qs.filter((q) => [...cles(mots(q))].filter((x) => t.has(x)).length >= 2).length));
}

function nosMots(textes: string[]) {
  const s = new Set<string>();
  for (const t of textes) { const m = mots(t); for (let i = 0; i + N <= m.length; i++) s.add(m.slice(i, i + N).join(" ")); }
  return s;
}
function segment(seg: string, questions: string[], notre: Set<string>, listes: string[][]): Analyse & { texte: string } {
  const tk: { m: string; hors: boolean; l: number }[] = [], puces: { num: number; i: number }[] = [], lignes: string[] = [];
  for (const par of seg.split(/\n\s*\n/)) {
    const conf = MENTION.test(par.replace(/\s+/g, " "));
    for (const l of par.split("\n")) {
      const p = l.match(/^\s*[>*\s]*(?:(?:q(?:uestion)?|r[ée]ponse|answer|a)\s*(?:n[o°]\s*)?)?(\d{1,2})\s*(?:[.):–-]|$)/i), o = l.match(ORDINAL);
      const num = p ? Number(p[1]) : o ? 1 + RANGS.findIndex((x) => x.test(o[1])) : 0;
      if (num >= 1 && num <= 12) puces.push({ num, i: tk.length });
      const hors = conf || ENTETE.test(l), n = lignes.push(l) - 1;
      for (const m of mots(l)) tk.push({ m, hors, l: n });
    }
  }
  const m = tk.map((t) => t.m), cite = new Array(m.length).fill(false);
  for (let i = 0; i + N <= m.length; i++) if (notre.has(m.slice(i, i + N).join(" "))) for (let k = i; k < i + N; k++) cite[k] = true;
  const propre = tk.map((t, i) => !t.hors && !cite[i]);
  const somme = (a: number, b: number) => { let n = 0; for (let i = Math.max(0, a); i < Math.min(b, m.length); i++) if (propre[i]) n++; return n; };
  // Questions recopiées : au moins 80 % de leurs mots, dans l'ordre, dans un passage à peine plus long (casse, accents, ponctuation ignorés).
  const pos: { i: number; fin: number }[] = [];
  for (const q of questions) {
    const qm = mots(q); if (qm.length < 4) continue;
    let best = { s: 0, i: 0, fin: 0 };
    for (let i = 0; i < m.length; i++) {
      if (m[i] !== qm[0] && m[i] !== qm[1] && m[i] !== qm[2]) continue;
      let j = i, ok = 0, fin = i; const max = i + Math.ceil(qm.length * 1.35) + 2;
      for (let k = 0; k < qm.length && j < m.length && j < max; k++) { const d = m.slice(j, Math.min(j + 4, max)).indexOf(qm[k]); if (d >= 0) { ok++; j += d + 1; fin = j; } }
      if (ok / qm.length > best.s) best = { s: ok / qm.length, i, fin };
    }
    if (best.s >= 0.8) pos.push(best);
  }
  pos.sort((a, b) => a.i - b.i);
  const recopiees = pos.filter((p, k) => somme(p.fin, k + 1 < pos.length ? pos[k + 1].i : m.length) >= VRAI_TEXTE).length;
  // Énumération (1, 2, 3… ou « première question ») : dans l'ordre, chaque numéro suivi d'un vrai texte de la personne.
  let enumerees = 0, dernier = 0;
  puces.forEach((p, k) => { const fin = k + 1 < puces.length ? puces[k + 1].i : m.length; if (p.num > dernier && p.num <= questions.length && somme(p.i, fin) >= VRAI_TEXTE) { enumerees++; dernier = p.num; } });
  const propres = somme(0, m.length), traitees = Math.max(recopiees, enumerees), seuil = Math.max(1, Math.ceil(questions.length / 2));
  const aElle = new Set<number>(); const parL: Record<number, [number, number]> = {};
  tk.forEach((t, i) => { const x = parL[t.l] || (parL[t.l] = [0, 0]); x[1]++; if (propre[i]) x[0]++; });
  for (const [l, [a, b]] of Object.entries(parL)) if (a / b >= 0.6) aElle.add(Number(l));
  const texte = lignes.filter((_, k) => aElle.has(k)).join("\n");
  const r = (etat: Tri, par: string) => ({ etat, par, traitees, propres, texte });
  if (questions.length && traitees >= seuil) return r("repondu", recopiees >= enumerees ? "questions recopiées" : "réponses numérotées");
  const touchees = sujets(m.filter((_, i) => propre[i]), listes);
  if (propres >= LONG && (touchees >= 1 || !questions.length)) return r("repondu", "réponse rédigée");
  if (propres >= MOYEN && questions.length && touchees >= seuil) return r("repondu", "réponse rédigée");
  if (traitees > 0 || propres >= DOUTE || (propres >= COURT && touchees >= 2)) return r("a_verifier", traitees ? "réponse partielle" : touchees ? "parle du sujet" : "texte assez long");
  return r("pas_de_reponse", "");
}

// Questions telles qu'envoyées (traduites, retouchées) : lignes numérotées de notre mail ; à défaut celles de la fiche.
export function questionsDe(f: any): string[] {
  const env = String(f.mail_corps || "").split("\n").map((l) => l.match(/^\s*\d{1,2}[.)]\s*(.+)/)).filter(Boolean).map((x) => x![1]);
  return env.length >= 2 ? env : J(f.questions).map((q) => String(q || "")).filter(Boolean);
}
const nosMails = (f: any): string[] => [f.mail_corps, f.relance_corps, ...J(f.suites).map((s) => s && s.corps)].filter(Boolean).map(String);

// Toute la fiche (tous les mails reçus) : le meilleur message l'emporte. dernier = true : seulement le dernier message reçu.
export function analyser(f: any, dernier = false): Analyse & { texte: string } {
  const questions = questionsDe(f), notre = nosMots([...nosMails(f), ...questions]), rang = { repondu: 2, a_verifier: 1, pas_de_reponse: 0 };
  let segs = String(f.reponse || "").split(SEP); if (dernier) segs = segs.slice(-1);
  let best: Analyse & { texte: string } = { etat: "pas_de_reponse", par: "", traitees: 0, propres: 0, texte: "" };
  const textes: string[] = [];
  for (const s of segs) {
    if (AUTO.test(s)) continue;
    const r = TEL.test(s) ? { etat: "repondu" as Tri, par: "réponse par téléphone", traitees: questions.length, propres: mots(s).length, texte: s } : segment(s, questions, notre, [questions, J(f.questions).map(String)]);
    textes.push(r.texte);
    if (rang[r.etat] > rang[best.etat] || (rang[r.etat] === rang[best.etat] && r.propres > best.propres)) best = r;
  }
  return { ...best, texte: textes.join("\n\n") };
}

// ---------- Mail de remerciement, préparé dès qu'une personne a répondu (texte fixe, sans IA ; toujours relu avant l'envoi) ----------
export const CONSIGNE_MERCI = "Le remercier pour ses réponses."; // aussi la consigne reprise par « ✍️ Refaire »
const PROMESSE = /relire vos (citations|propos)|relecture de vos|(send|share)[^.]{0,40}quotes?[^.]{0,60}(review|before publication)|quotes? (for|to) (your )?review|avant publication|before publication/i;
const DEMANDE = /(relire|relecture|revoir|valider|validation)[^.]{0,80}(citation|propos|texte|passage|article|publi)|(envoy|voir|soumett)[^.]{0,80}avant (la |toute )?publication|(review|approve|check|see|send me)[^.]{0,40}\b(my|the|any|your) quotes?\b|quotes?[^.]{0,60}(for my review|before (publication|publishing))/i;
// Nous avions proposé une relecture (mails d'avant le 11/12/2026) : la promesse est tenue.
export const relecturePromise = (f: any) => nosMails(f).some((t) => PROMESSE.test(t.replace(/\s+/g, " ")));
export const relectureDemandee = (texte: string) => DEMANDE.test(String(texte || "").replace(/\s+/g, " "));

const emailOk = (e: string) => /^[^\s@<>]+@[^\s@<>]+\.[a-z]{2,}$/i.test(e);
const dom = (e: string) => e.split("@")[1] || "";
export function mailMerci(f: any, texteRecu: string): { sujet: string; corps: string; a: string; cas: "standard" | "promise" | "demandee" } | null {
  const en = f.langue === "en", contact = String(f.contact_email || "").trim().toLowerCase();
  let pv: any = f.reponse_preuve; if (typeof pv === "string") { try { pv = JSON.parse(pv); } catch { pv = null; } } pv = pv || {};
  const de = String(pv.de || "").trim().toLowerCase();
  const a = de && emailOk(de) && pv.lien !== "telephone" && (de === contact || dom(de) === dom(contact)) ? de : contact; // même règle que wl-tel suite_rediger
  if (!emailOk(a) || !/^<[^<>\s]+@[^<>\s]+>$/.test(String(f.message_id || "").trim())) return null;
  // Formule d'appel : celle de notre premier mail (« Bonjour Professeur X, ») si c'est bien le contact qui a écrit, sinon le nom de la personne.
  const l1 = String(f.mail_corps || "").split("\n").map((x) => x.trim()).find(Boolean) || "";
  const autre = a !== contact ? J(f.copies).find((c) => c && String(c.email || "").toLowerCase() === a) : null;
  const nom = a !== contact ? String((autre && autre.nom) || "").trim() : String(f.contact_nom || "").trim();
  const appel = a === contact && /^(bonjour|monsieur|madame|cher|chère|dear|hello)\b.{0,80},$/i.test(l1) ? l1 : (en ? (nom ? "Dear " + nom : "Hello") : "Bonjour" + (nom ? " " + nom : "")) + ",";
  const tel = pv.lien === "telephone" || TEL.test(String(f.reponse || "").split(SEP).pop() || "");
  const cas = relecturePromise(f) ? "promise" : relectureDemandee(texteRecu) ? "demandee" : "standard";
  const merci = en ? (tel ? "Thank you very much for taking the time to speak with us." : "Thank you very much for taking the time to answer our questions.")
    : (tel ? "Merci beaucoup de nous avoir accordé cet entretien." : "Merci beaucoup d’avoir pris le temps de répondre à nos questions.");
  const suite = en ? {
    standard: "To meet our deadlines, we may publish your words as they stand, without waiting for approval. If you would like to correct or clarify anything, simply reply to this message: if we hear from you in time, we will take it into account before publication. Even afterwards, the online article can be amended at any time.",
    promise: "As agreed, we will send you the passages that quote you so that you can review them before publication.",
    demandee: "We have noted that you would like to review your quotes.",
  } : {
    standard: "Pour tenir nos délais, nous pouvons être amenés à publier vos propos tels quels, sans attendre de validation. Si vous souhaitez corriger ou préciser quelque chose, répondez simplement à ce message : si votre retour nous parvient à temps, nous en tiendrons compte avant la publication. Et même après, l’article en ligne reste modifiable à tout moment.",
    promise: "Comme convenu, nous vous enverrons les passages qui reprennent vos propos, afin que vous puissiez les relire avant publication.",
    demandee: "Nous avons bien noté que vous souhaitez relire vos citations.",
  };
  const base = String(f.mail_sujet || "").trim();
  return { a, cas, sujet: (/^\s*(re|tr|fwd?)\s*:/i.test(base) ? base : "Re: " + base).slice(0, 300), corps: appel + "\n\n" + merci + "\n\n" + suite[cas] + "\n\n" + (en ? "Best regards," : "Bien cordialement,") };
}

// Classe une fiche et, si la personne vient de répondre pour de bon, prépare le remerciement dans le fil (à valider dans la fiche).
// force : un membre a tranché (« il a bien répondu » / « pas encore »). Une décision humaine n'est jamais écrasée par un message plus ancien.
export async function trier(db: any, ficheId: string, force?: { etat: Tri; par: string }): Promise<{ etat: Tri; merci: boolean; texte: string }> {
  const { data } = await db.from("wl_fiches").select("*").eq("fiche_id", ficheId).limit(1);
  const f = data && data[0]; if (!f || !String(f.reponse || "").trim()) return { etat: "pas_de_reponse", merci: false, texte: "" };
  const avant = String(f.reponse_tri || ""), par0 = String(f.reponse_tri_par || "regle");
  const x = analyser(f), etat: Tri = force ? force.etat : avant === "repondu" ? "repondu" : par0 !== "regle" ? analyser(f, true).etat : x.etat;
  const patch: Record<string, unknown> = { reponse_tri: etat, reponse_tri_par: force ? force.par : etat === avant ? par0 : "regle" };
  let merci = false;
  if (etat === "repondu" && avant !== "repondu" && !f.suite_corps && f.statut === "a répondu") {
    const m = mailMerci(f, x.texte);
    if (m) {
      const h = J(f.historique), now = new Date().toISOString();
      h.push({ t: now, e: "remerciement préparé (à valider)", par: "secretaire" });
      Object.assign(patch, { suite_sujet: m.sujet, suite_corps: m.corps, suite_consigne: CONSIGNE_MERCI, suite_a: m.a, suite_cc: [], suite_prete_le: now, historique: JSON.stringify(h.slice(-60)) });
      merci = true;
    }
  }
  const { error } = await db.from("wl_fiches").update(patch).eq("fiche_id", ficheId);
  if (error) throw error;
  return { etat, merci, texte: x.texte };
}
