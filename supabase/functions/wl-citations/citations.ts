// Writinglab — propositions de citations gardées par fiche et leur validation par le contact (31/10/2026, demande de Jonathan et Valisoa).
// Avant : les propositions vivaient dans la page et disparaissaient à la fermeture. Désormais chaque fiche garde ses propositions
// (table wl_citations) et leur validation :
//   proposees    → l'Assistant a proposé ; rien n'est encore demandé au contact ;
//   a_valider    → relecture demandée au contact (mail préparé dans le fil de la fiche, ou « déjà envoyé » par la journaliste) ;
//   validees     → le contact a validé (confirmé par la journaliste) ;
//   auto_validees→ aucune réponse du contact 7 jours après l'ENVOI de la demande (et au plus tôt à la date annoncée dans le mail) :
//                  validation automatique, tracée dans l'historique de la fiche (« auto-validées par non-réponse »).
// Insérer sans attendre reste possible (court-circuit), tracé lui aussi à l'insertion.
// 11/12/2026 (Jonathan) : la relecture ne valide plus rien et ne bloque plus rien. On insère tout de suite ; les passages sont
// envoyés au contact pour relecture (il se sent écouté) et ses remarques servent à corriger l'article après coup. Plus de date
// limite ni d'auto-validation à 7 jours : « a_valider » veut dire « passages envoyés pour relecture ».
// Fonctions pures (testées hors ligne : deno test supabase/functions/wl-citations/citations_test.ts).

export const CIT_JOURS = 7;
const J = 864e5;

// deno-lint-ignore no-explicit-any
const txt = (v: any, n: number) => String(v == null ? "" : v).slice(0, n);

// Une proposition : nouveau format (texte = paragraphe inséré, citation entre « » dans la phrase ; encart facultatif, un seul par
// article) ou ancien format (intro + citation + attribution), gardé pour les propositions faites avant le 31/10/2026.
// deno-lint-ignore no-explicit-any
export function propPropre(x: any) {
  if (!x || typeof x !== "object") return null;
  const apres = Math.round(Number(x.apres));
  const p = {
    apres: Number.isFinite(apres) ? apres : -1, ancre: txt(x.ancre, 200), avant: txt(x.avant, 3000), ensuite: txt(x.ensuite, 1500), ensuite_type: txt(x.ensuite_type, 40),
    texte: txt(x.texte, 4000), encart: x.encart === true, encart_citation: txt(x.encart_citation, 600),
    intro: txt(x.intro, 1200), citation: txt(x.citation, 3000), attribution: txt(x.attribution, 300),
    note: txt(x.note, 300), pourquoi: txt(x.pourquoi, 400), canal: txt(x.canal, 20),
    fait: x.fait === true, fait_le: txt(x.fait_le, 40), skip: x.skip === true,
  };
  if (!p.texte && !p.citation) return null;
  return p;
}
// deno-lint-ignore no-explicit-any
export function propsPropres(l: any): any[] { return (Array.isArray(l) ? l : []).map(propPropre).filter(Boolean).slice(0, 8); }

// Le passage tel qu'il apparaîtra dans l'article (pour le mail de relecture et l'historique).
// deno-lint-ignore no-explicit-any
export function passage(x: any): string {
  if (x.texte) return x.texte; // l'exergue reprend une phrase du paragraphe : rien de plus à faire relire
  return [x.intro, x.citation, x.attribution ? "— " + x.attribution.replace(/^[—–-]\s*/, "") : ""].filter(Boolean).join("\n");
}

// Date lisible dans la langue du contact (heure de Zurich).
export function dateLongue(d: Date, en: boolean) {
  return d.toLocaleDateString(en ? "en-GB" : "fr-CH", { weekday: "long", day: "numeric", month: "long", timeZone: "Europe/Zurich" });
}
// Échéance annoncée : 7 jours plus tard, en fin de journée (heure de Zurich, ~23:59).
export function echeanceDe(depuis: Date) {
  const d = new Date(depuis.getTime() + CIT_JOURS * J);
  const jour = d.toLocaleDateString("en-CA", { timeZone: "Europe/Zurich" }); // AAAA-MM-JJ
  return new Date(jour + "T22:59:00Z"); // 23:59 en hiver (UTC+1), 00:59 le lendemain en été : jamais avant la date annoncée
}

// Mail de demande de relecture : texte fixe (les passages sont recopiés à l'identique, jamais reformulés par une IA).
// deno-lint-ignore no-explicit-any
// Nom, fonction et photo (28/11/2026, Jonathan) : le mail de relecture prévient le contact que son nom, sa fonction et, si une photo
// de lui est disponible publiquement, cette photo pourront accompagner ses citations (encarts « interview » des articles et des mails).
// Même principe que pour les passages : sans objection de sa part, c'est accepté ; il peut s'y opposer à tout moment, même après
// publication (bouton « Retirer la photo » de sa fiche). Texte fixe, jamais réécrit par l'IA.
export const MENTION_PHOTO_FR = "Votre nom, votre fonction et, lorsqu’une photo de vous est disponible publiquement (page de votre institution, profil professionnel), cette photo pourront accompagner vos citations sur Posthumain, par exemple dans un encart qui présente l’interview. " +
  "Si vous préférez que nous n’utilisions pas de photo, ou une autre que celle que nous trouverions, dites-le-nous simplement en réponse à ce message : nous en tiendrons compte, y compris après la publication.";
export const MENTION_PHOTO_EN = "Your name, your position and, where a photo of you is publicly available (your institution’s page, a professional profile), that photo may appear alongside your quotes on Posthumain, for instance in a box presenting the interview. " +
  "If you would rather we did not use a photo, or used a different one, simply reply to this message: we will follow your wishes, including after publication.";

// Calendrier et corrections (15/12/2026, Jonathan) : cette information accompagne les passages, une fois la réponse reçue ; même
// information dans wl-tel (réponse de remerciement dans le fil). Le mail de demande d'interview, lui, ne traite que des questions.
export const MENTION_DELAIS_FR = "Pour tenir nos délais, ces passages peuvent paraître tels quels, sans attendre votre retour. Si l’un d’eux ne vous convient pas, répondez simplement à ce message : si votre retour nous parvient à temps, nous en tiendrons compte avant la publication ; sinon, nous modifierons l’article en ligne, ce qui reste possible à tout moment.";
export const MENTION_DELAIS_EN = "To meet our deadlines, these passages may be published as they stand, without waiting for your feedback. If any of them does not suit you, simply reply to this message: if we hear from you in time, we will take it into account before publication; otherwise, we will amend the online article, which remains possible at any time.";

// Relecture proposée dans un mail d'avant le 11/12/2026 : on ne dit pas à ces personnes que l'on publie sans attendre.
export const MENTION_PROMISE_FR = "Si l’un de ces passages ne vous convient pas, répondez simplement à ce message et nous le corrigerons. L’article en ligne reste modifiable à tout moment.";
export const MENTION_PROMISE_EN = "If any of these passages does not suit you, simply reply to this message and we will correct it. The online article can be amended at any time.";

export function mailRelecture(o: { nom: string; titre: string; en: boolean; passages: string[]; echeance?: Date; promise?: boolean }) {
  const liste = o.passages.map((p, i) => "Passage " + (i + 1) + (o.en ? ":" : " :") + "\n" + p).join("\n\n");
  if (o.en) {
    return "Dear " + (o.nom || "Sir or Madam") + ",\n\nThank you again for your answers. For your review, here are the passages of our article “" + o.titre +
      "” that quote you, as they appear in the article (in French, translated from your answers):\n\n" + liste +
      "\n\n" + (o.promise ? MENTION_PROMISE_EN : MENTION_DELAIS_EN) + "\n\n" + MENTION_PHOTO_EN + "\n\nBest regards,";
  }
  return "Bonjour " + (o.nom || "Madame, Monsieur") + ",\n\nMerci encore pour vos réponses. Voici, pour relecture, les passages de notre article « " + o.titre +
    " » qui reprennent vos propos, tels qu’ils y figurent :\n\n" + liste +
    "\n\n" + (o.promise ? MENTION_PROMISE_FR : MENTION_DELAIS_FR) + "\n\n" + MENTION_PHOTO_FR + "\n\nBien cordialement,";
}

// Date d'envoi réelle de la demande : celle fixée à la main (« déjà envoyée »), sinon la première « suite envoyée » de l'historique
// après la préparation du mail de relecture.
// deno-lint-ignore no-explicit-any
export function envoiDe(c: any, hist: any[]): string | null {
  if (c.envoyee_le) return String(c.envoyee_le);
  if (!c.demandee_le) return null;
  const d = String(new Date(c.demandee_le).toISOString());
  const ev = (Array.isArray(hist) ? hist : []).filter((e) => e && e.e === "suite envoyée" && String(e.t || "") >= d).map((e) => String(e.t)).sort()[0];
  return ev || null;
}

// Où en est la validation à l'instant « now » ? Ne modifie rien : renvoie le changement à enregistrer (ou null).
// deno-lint-ignore no-explicit-any
// deno-lint-ignore no-explicit-any
export function bilanValidation(c: any, f: any, hist: any[], now: Date): { patch: any; auto?: boolean; envoyee_le?: string } | null {
  if (!c || c.etat !== "a_valider") return null;
  const env = envoiDe(c, hist);
  // deno-lint-ignore no-explicit-any
  const patch: any = {};
  if (env && !c.envoyee_le) patch.envoyee_le = env;
  if (!env) return Object.keys(patch).length ? { patch } : null;
  // 11/12/2026 : plus d'auto-validation (la relecture ne bloque plus rien) ; on ne fait que noter la date d'envoi.
  void f; void now;
  return Object.keys(patch).length ? { patch } : null;
}
