// Writinglab — la réponse vient-elle bien de la personne, même depuis une autre adresse ? (16/12/2026, idée de Jonathan)
// Un chercheur contacté à l'université répond souvent depuis son adresse personnelle : nom@universite.edu → nom.sigle@gmail.com. Les pièces
// passaient alors « à vérifier » pour rien. On compare ce qui précède le @ au nom du contact et à son adresse d'origine. Calcul de texte, sans IA.
// Ce n'est qu'un second contrôle : la réponse est déjà dans le fil de NOTRE mail (en-têtes). Au moindre doute : false = « à vérifier » comme avant.
//   oui : le nom de famille entier (nom.sigle, prenom-nom, pnom, nomprenom42), une faute de frappe près ; le prénom et l'initiale du nom ;
//         le même identifiant que l'adresse d'origine ;
//   non : prénom seul, adresse de service (info@, contact@), initiale ou prénom d'une autre personne, nom court noyé dans un autre mot.
// Tests hors ligne : deno test supabase/functions/_shared/identite_test.ts

const L = (s: string) => new Set(s.split(" "));
const TITRES = L("dr dre pr prof professeur professeure professor mme mr mrs ms monsieur madame me md phd msc");
const PARTICULES = L("van von der den de del della di da dos du la le el al ben bin ter ten");
const SERVICE = L("info infos contact contacts press presse media medias hello bonjour mail email office admin secretariat secretary direction communication communications com news team support service noreply reply redaction editor accueil webmaster inquiries enquiries general");
// Mots qu'on ajoute à son nom dans une adresse personnelle.
const NEUTRES = L("mail email perso personal pro prof professor dr phd md msc work home research lab univ uni university me moi the real contact office consulting gmail");
// Prénoms fréquents qui sont aussi des noms de famille : seuls, ils ne prouvent rien (martin.dupont n'est pas Claire Martin).
const AUSSI_PRENOMS = L("adam alain alexander alexandre allan allen andre andrew anthony antoine arnaud arthur aubert austin bernard blaise bruno carl charles christian claude clement craig david denis edward eric etienne felix florian francis frank franck fabien gabriel gary george georges gerard gilbert gordon gregory guillaume guy henri henry hugo jack jackson james jean jeffrey joel john jordan joseph julien justin kevin kyle laurent lawrence leon leonard lewis lloyd louis lucas marc marcel marco mark martin mathieu matthew maurice max michael michel mitchell nathan neil nicolas nicholas oliver olivier oscar pascal patrick paul perry peter philippe philip pierre raymond remy rene richard robert robin roger roland romain ross russell ryan samuel scott sebastien simon stanley stephane stephen steven stewart stuart terry theo thomas tony vincent victor walter warren wayne william xavier anne claire marie laura emma sarah anna");

const plat = (s: unknown) => String(s || "").toLowerCase().replace(/ß/g, "ss").replace(/ø/g, "o").replace(/œ/g, "oe").replace(/æ/g, "ae").replace(/ł/g, "l").replace(/đ/g, "d").normalize("NFD").replace(/[̀-ͯ]/g, "");
const morceaux = (s: string) => plat(s).split(/[^a-z]+/).filter(Boolean);

export function distance(a: string, b: string): number {
  let p = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) { const c = [i]; for (let j = 1; j <= b.length; j++) c[j] = Math.min(p[j] + 1, c[j - 1] + 1, p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); p = c; }
  return p[b.length];
}
// Même mot à une faute près (muller / mueller) : mots de 6 lettres et plus, même première lettre.
const proche = (a: string, b: string) => a === b || (Math.min(a.length, b.length) >= 6 && a[0] === b[0] && distance(a, b) <= 1);

type Nom = { prenoms: string[]; noms: string[]; initiales: Set<string> };
export function lireNom(nom: string): Nom {
  const brut = String(nom || "").replace(/,.*$/, "").split(/\s+/).filter(Boolean);
  const majus = (w: string) => /^[A-ZÀ-Þ'’-]{3,}$/.test(w);
  if (brut.length >= 2 && majus(brut[0]) && !majus(brut[brut.length - 1])) brut.push(...brut.splice(0, brut.filter(majus).length)); // « DUPONT Claire »
  const mots = brut.map((w) => ({ m: morceaux(w), surnom: /^[«("“]/.test(w) })).filter((x) => x.m.length && !TITRES.has(x.m.join("")));
  if (!mots.length) return { prenoms: [], noms: [], initiales: new Set() };
  const suite = mots.slice(1), prenoms = [...mots[0].m], noms: string[] = [];
  if (mots[0].m.length > 1) prenoms.push(mots[0].m.join(""));                                       // pierre-nicolas → pierrenicolas
  const der = suite.length - 1; let parts: string[] = [];
  suite.forEach((x, k) => {
    if (x.surnom || (k < der && x.m.length === 1 && AUSSI_PRENOMS.has(x.m[0]))) { prenoms.push(...x.m); return; }   // « Sasha », John Paul Smith
    if (x.m.length === 1 && x.m[0].length === 1) return;                                            // initiale du milieu
    if (PARTICULES.has(x.m.join("")) && k < der) { parts.push(...x.m); return; }
    noms.push(...x.m.filter((w) => w.length > 1)); if (x.m.length > 1) noms.push(x.m.join(""));
    if (parts.length) { noms.push(parts.join("") + x.m.join("")); parts = []; }                     // van der berghe → vanderberghe
  });
  return { prenoms: prenoms.filter((p) => p.length > 1), noms, initiales: new Set(mots.flatMap((x) => x.m.map((w) => w[0]))) };
}

// Rend la raison (affichée au rédacteur en chef) si l'adresse « de » est reconnue comme celle de la personne, sinon "".
export function memePersonne(nomContact: string, emailContact: string, de: string): string {
  const [loc0, dom0] = plat(emailContact).trim().split("@"), [locBrut, domDe] = plat(de).trim().split("@");
  if (!locBrut || !domDe) return "";
  const local = locBrut.replace(/\+.*$/, ""), seg = morceaux(local), colle = seg.join("");
  if (!colle || seg.every((s) => SERVICE.has(s))) return "";
  const n = lireNom(nomContact), domaine = new Set([...morceaux(dom0 || ""), ...morceaux(domDe)]);

  // Même identifiant que l'adresse d'origine (pkorb7@universite.edu → pkorb7@gmail.com), ponctuation ignorée.
  const base = morceaux(String(loc0 || "").replace(/\+.*$/, "")), colle0 = base.join(""), chiffres = (s: string) => s.replace(/\D/g, "");
  const base0Service = !colle0 || base.some((s) => SERVICE.has(s)) || domaine.has(colle0);
  if (!base0Service && colle0 === colle && chiffres(String(loc0)) === chiffres(local) && colle.length >= 5 && !AUSSI_PRENOMS.has(colle) && !n.prenoms.includes(colle)) return "même identifiant que l'adresse du contact";

  const prenom = (s: string) => n.prenoms.some((p) => proche(p, s) || (s.length >= 3 && p.startsWith(s)));
  // Un reste de l'adresse s'explique-t-il : prénom (ou son début), initiales, sigle de son institution, mot neutre ?
  const explique = (s: string): boolean => !s || prenom(s) || NEUTRES.has(s) || domaine.has(s) || n.noms.includes(s) || PARTICULES.has(s) && s.length > 2 || (s.length <= 3 && [...s].every((c) => n.initiales.has(c)));
  const contredit = (s: string) => s.length <= 2 ? !explique(s) : AUSSI_PRENOMS.has(s) && !explique(s);

  for (const nom of new Set(n.noms)) {
    if (nom.length < 2) continue;
    // 1. Le nom de famille est un des morceaux de l'adresse (korbmann.unia, paul-korbmann).
    const k = seg.findIndex((s) => proche(s, nom));
    if (k >= 0) {
      const reste = seg.filter((_, i) => i !== k);
      if (reste.every(explique) && (nom.length >= 3 || reste.some(prenom))) { if (reste.length || nom.length >= 4 && !AUSSI_PRENOMS.has(nom)) return "son nom est dans l'adresse"; }
      else if (nom.length >= 5 && !AUSSI_PRENOMS.has(nom) && !reste.some(contredit)) return "son nom est dans l'adresse";
    }
    // 2. Le nom est collé au reste (pkorbmann, korbmannpaul, mcho).
    for (const s of seg) {
      const i = s.indexOf(nom); if (i < 0 || s === nom) continue;
      const a = s.slice(0, i), b = s.slice(i + nom.length), autres = seg.filter((x) => x !== s);
      if (nom.length < 5 && a && b) continue;
      if (explique(a) && explique(b) && !autres.some(contredit)) return "son nom est dans l'adresse";
      if (nom.length >= 7 && !AUSSI_PRENOMS.has(nom) && ![a, b].filter(Boolean).some(contredit) && !autres.some(contredit)) return "son nom est dans l'adresse";
    }
    // 3. Prénom et nom collés, à une ou deux fautes près sur l'ensemble (paulkorbman).
    for (const p of n.prenoms) for (const t of [p + nom, nom + p]) if (t.length >= 9 && colle.length >= 9 && distance(t, colle) <= (t.length >= 14 ? 2 : 1)) return "son prénom et son nom sont dans l'adresse";
    // 4. Prénom entier et initiale du nom (erika.b, erikab).
    for (const p of n.prenoms) if (p.length >= 4 && (colle === p + nom[0] || colle === nom[0] + p)) return "son prénom et l'initiale de son nom sont dans l'adresse";
  }
  // 5. Un mot propre à son adresse d'origine se retrouve tel quel (pkorbx.lab pour pkorbx@…).
  if (!base0Service) for (const s of base) if (s.length >= 6 && !n.prenoms.includes(s) && !AUSSI_PRENOMS.has(s) && !domaine.has(s) && seg.includes(s) && !seg.filter((x) => x !== s).some(contredit)) return "même identifiant que l'adresse du contact";
  return "";
}
