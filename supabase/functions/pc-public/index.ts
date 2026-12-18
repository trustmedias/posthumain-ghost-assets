// Posthumain — l'émission IA : ce que lit et envoie la page publique posthumain.com/podcast (06/12/2026).
// Identité vérifiée côté serveur : jeton d'identité du membre Ghost (signé, clés publiques du site) + statut lu dans Ghost.
// Écoute limitée (décision de Jonathan) : sans compte 3 min (compteur du navigateur), compte gratuit 10 min (compteur du serveur),
// premium tout ; la CONCLUSION n'est jamais envoyée aux non-premium (ni son audio, ni son texte).
// Questions (sur un article choisi), vote « on veut Jonathan » et invocation de Fable : abonnés premium seulement, double modération IA.
import {
  config, cors, court, db, deposer, journal, emailDuJeton, estChef, estTesteur, ghost, json, jourZurich, limite, limiteVocale, SITE, membreGhost, moderer, plateau, propre, chatRefus, sansBalises, secret, sha, transcrire, zurich,
  type Config,
} from "./pc.ts";

// deno-lint-ignore no-explicit-any
type Row = any;
const ORIGINES = ["https://posthumain.com", "https://www.posthumain.com"];

// ---------------------------------------------------------------------------- tenir la charge (08/12/2026, Jonathan : « 1 000 simultanés,
// il faut que ça tienne »). Chaque auditeur demande l'état toutes les 5 à 12 s ; ce qui est le même pour tous (émission, répliques récentes,
// questions, chat récent, réglages) est lu UNE fois par seconde et demie par instance de la fonction, et les demandes simultanées attendent
// la même lecture. Ce qui est propre à chacun (son rôle, ses messages « moi », sa limite d'écoute) est appliqué ensuite, en mémoire.
// Une lecture qui échoue n'est pas gardée : la suivante réessaie.
const memoire = new Map<string, { exp: number; p: Promise<unknown> }>();
function memo<T>(cle: string, ms: number, f: () => Promise<T>): Promise<T> {
  const t = Date.now(), m = memoire.get(cle);
  if (m && m.exp > t) return m.p as Promise<T>;
  if (memoire.size > 6000) for (const [k, v] of memoire) if (v.exp <= t) memoire.delete(k);
  const p = f(); memoire.set(cle, { exp: t + ms, p });
  p.catch(() => { if (memoire.get(cle)?.p === p) memoire.delete(cle); });
  return p;
}
// mêmes lectures que la base, mais une erreur de la base remonte (jamais mise en cache comme « vide »)
async function lire<T>(q: PromiseLike<{ data: T | null; error: unknown }>): Promise<T | null> { const { data, error } = await q; if (error) throw error; return data; }
const configMemo = () => memo("config", 5000, () => config());
// prénom lu à l'antenne ou affiché (17/12/2026) : le premier mot du nom du compte Ghost, que le membre choisit lui-même ; s'il ne passe pas
// le filtre de courtoisie du chat, la personne reste anonyme (jamais de refus : sa question ou son message passe sans prénom)
function prenomSur(nom: string): string | null {
  const p = propre(String(nom || "").split(/\s+/)[0], 24).replace(/[^\p{L}\p{M}'’-]/gu, "");
  if (p.length < 2) return null;
  try { if (chatRefus(p)) return null; } catch (_) { /* rien */ }
  return p;
}
const chefMemo = (email: string | null) => email ? memo("chef:" + email, 60_000, () => estChef(email)) : Promise.resolve(false);

// 🧪 Mode test (06/12/2026) : une émission de test n'existe que pour la rédaction (rédacteur en chef vérifié côté serveur) ;
// le public ne la voit pas, ne l'entend pas, et ses questions restent pour la vraie émission. Même moteur, même page.
async function emissionCourante(redaction = false): Promise<Row | null> {
  return await memo("em:" + redaction, 1500, async () => {
    let q = db.from("pc_emissions").select("*").in("statut", ["direct", "prete", "preparation"]);
    if (!redaction) q = q.eq("test", false);
    const l = (await lire(q.order("id", { ascending: false }).limit(5))) as Row[] || [];
    return l.find((e: Row) => e.statut === "direct") || l[0] || null; // le direct d'abord (une émission de test peut se préparer en même temps)
  });
}
// Onglet Questions (06/12/2026, Jonathan) : on choisit d'abord l'article, puis on pose sa question.
// À QUELLE ÉMISSION VA LA QUESTION (bascule automatique, Jonathan 06/12) :
//  - un direct en cours avec plus de « questions.fin_direct_min » minutes devant lui (5 par défaut) → ce direct, articles de son dossier ;
//  - une émission préparée qui n'a pas encore commencé → elle, articles de son dossier ;
//  - sinon (dernières minutes du direct, émission finie, rien de prévu) → la prochaine émission, avec les articles PAS ENCORE DÉBATTUS :
//    publiés depuis le jour de la dernière émission (ceux de la veille, déjà débattus, ne sont plus proposés).
let cacheArticles: { cle: string; v: Row; exp: number } | null = null;
const urlSite = (u: string) => String(u || "").replace("https://the-last-journal.ghost.io", SITE);
// sous_titre (09/12/2026, Jonathan : « on ne voit qu'un début de titre, aucun moyen de savoir de quoi parle l'article ») : la fiche
// de l'article (survol sur ordinateur, ⓘ au toucher) montre titre complet, sous-titre et lien
const sousTitre = (t: unknown) => { const x = String(t || "").replace(/\s+/g, " ").trim(); return x.length > 260 ? x.slice(0, 257).replace(/\s+\S*$/, "") + "…" : x; };
const ficheArticle = (a: Row) => ({ id: a.id, titre: a.titre, sous_titre: sousTitre(a.chapo || a.sous_titre), url: a.url, image: a.image || null, premium: !!a.premium });
const deDossier = (e: Row) => ((e?.dossier?.articles || []) as Row[]).map(ficheArticle);
function finPrevue(e: Row): number { return Date.parse(e.debut_reel || e.debut) + Number(e.duree_min || 20) * 60_000; }
async function cibleQuestions(e: Row | null, c: Config): Promise<{ pour: "direct" | "prochaine"; emission: Row | null; bascule_ms?: number; closes?: Row }> {
  // jamais plus du quart de l'émission (un essai de 5 minutes fermait ses questions dès la première seconde)
  const marge = Math.min(Number((c.questions as Row).fin_direct_min ?? 5), Number(e?.duree_min || 20) / 4) * 60_000;
  if (e && e.statut === "direct") {
    const reste = finPrevue(e) - Date.now();
    if (reste > marge) return { pour: "direct", emission: e, bascule_ms: reste - marge };
    return { pour: "prochaine", emission: null, closes: e }; // dernières minutes : les questions sur ce direct sont closes
  }
  if (e && (e.statut === "prete" || e.statut === "preparation")) return { pour: "prochaine", emission: e };
  return { pour: "prochaine", emission: null };
}
async function articlesQuestions(e: Row | null, c: Config): Promise<Row> {
  const ci = await cibleQuestions(e, c);
  // les articles du direct qui se termine : montrés grisés (« questions closes »), jamais sélectionnables
  const closes = ci.closes ? deDossier(ci.closes) : undefined;
  if (ci.emission && deDossier(ci.emission).length) return { pour: ci.pour, emission_id: ci.emission.id, bascule_ms: ci.bascule_ms, articles: deDossier(ci.emission) };
  // articles pas encore débattus : depuis le jour de la dernière émission (aujourd'hui si elle a eu lieu aujourd'hui), au plus tôt hier
  const { data: der } = await db.from("pc_emissions").select("date_emission").eq("test", false).in("statut", ["direct", "terminee"]).order("date_emission", { ascending: false }).limit(1);
  const hier = jourZurich(new Date(Date.now() - 86400e3)).iso, jour = der?.[0]?.date_emission && der[0].date_emission > hier ? der[0].date_emission : hier;
  const cle = jour;
  if (cacheArticles && cacheArticles.cle === cle && cacheArticles.exp > Date.now()) return { ...cacheArticles.v, emission_id: ci.emission?.id, closes };
  let posts: Row[] = [];
  try {
    const [y, m, j] = jour.split("-").map(Number), de = zurich(y, m, j, 0, 0).toISOString().slice(0, 19).replace("T", " ");
    const champs = "fields=id,title,url,feature_image,visibility,email_only,custom_excerpt,excerpt";
    posts = ((await ghost(`/posts/?filter=${encodeURIComponent(`status:published+published_at:>='${de}'`)}&limit=8&order=published_at%20desc&${champs}`))?.posts || []).filter((p: Row) => !p.email_only);
    if (!posts.length) posts = ((await ghost(`/posts/?filter=${encodeURIComponent("status:published")}&limit=6&order=published_at%20desc&${champs}`))?.posts || []).filter((p: Row) => !p.email_only).slice(0, 3);
  } catch (_) { posts = []; }
  const out = { pour: "prochaine", articles: posts.slice(0, 5).map((p) => ({ id: p.id, titre: p.title, sous_titre: sousTitre(p.custom_excerpt || p.excerpt), url: urlSite(p.url), image: p.feature_image ? urlSite(p.feature_image) : null, premium: p.visibility === "paid" || p.visibility === "tiers" })) };
  cacheArticles = { cle, v: out, exp: Date.now() + 300_000 };
  return { ...out, emission_id: ci.emission?.id, closes };
}
// l'offre premium, exactement comme la page de vote (mêmes avantages, mêmes prix) : la même fenêtre d'abonnement partout
let cacheOffre: { v: Row; exp: number } | null = null;
async function offre(): Promise<Row> {
  if (cacheOffre && cacheOffre.exp > Date.now()) return cacheOffre.v;
  let v: Row = null;
  try {
    const out = await ghost(`/tiers/?filter=${encodeURIComponent("type:paid+active:true")}&include=monthly_price,yearly_price,benefits&limit=5`);
    v = (out?.tiers || []).filter((x: Row) => x.visibility !== "none").map((x: Row) => ({ nom: x.name, avantages: (x.benefits || []).slice(0, 8), mensuel: x.monthly_price || null, annuel: x.yearly_price || null, devise: String(x.currency || "eur").toUpperCase() }));
  } catch (_) { v = null; }
  cacheOffre = { v, exp: Date.now() + 3600_000 };
  return v;
}
// photo de Jonathan pour la régie du plateau : sa photo de profil Ghost (Jonathan, 06/12 : « mon avatar, il est déjà sur Ghost »), 6 h de cache
let cachePhoto: { v: string | null; exp: number } | null = null;
async function photoJonathan(c: Config): Promise<string | null> {
  const force = (c.jonathan as Row)?.photo; if (force) return String(force);
  if (cachePhoto && cachePhoto.exp > Date.now()) return cachePhoto.v;
  let v: string | null = null;
  try {
    const out = await ghost(`/users/?limit=all&include=roles&fields=name,profile_image`);
    const l = (out?.users || []) as Row[];
    const u = l.find((x) => /jonathan/i.test(x.name || "") && x.profile_image) || l.find((x) => (x.roles || []).some((r: Row) => r.name === "Owner") && x.profile_image);
    v = u?.profile_image || null;
  } catch (_) { v = null; }
  cachePhoto = { v, exp: Date.now() + 6 * 3600_000 };
  return v;
}
// apercu : la rédaction voit la date calculée d'après les jours et l'heure réglés, même en mode test ou émissions automatiques
// coupées (07/12/2026, Jonathan : « on ne voit ni le prochain podcast ni le compte à rebours ») ; le public, lui, ne voit rien d'annoncé.
function prochaine(c: Config, e: Row | null, apresFin = false, apercu = false) {
  if (e && e.debut && (e.statut === "prete" || e.statut === "preparation")) return { debut: e.debut, titre: e.titre || null, test: !!e.test };
  if (apresFin) return prochaineApres(c, Date.now() + 3600_000); // l'émission du jour se termine : la suivante
  const cache = !c.actif || c.mode_test;
  if (cache && !apercu) return null; // en mode test, rien n'est annoncé au public
  const [h, m] = String(c.heure || "20:00").split(":").map(Number);
  for (let k = 0; k < 8; k++) {
    const j = jourZurich(new Date(Date.now() + k * 86400e3));
    if (!c.jours.includes(j.wd)) continue;
    const d = zurich(j.y, j.m, j.j, h || 20, m || 0);
    if (d.getTime() > Date.now() - 10 * 60_000) return { debut: d.toISOString(), titre: null, apercu: cache || undefined };
  }
  return null;
}
function prochaineApres(c: Config, t: number) {
  if (!c.actif || c.mode_test) return null;
  const [h, m] = String(c.heure || "20:00").split(":").map(Number);
  for (let k = 0; k < 9; k++) {
    const j = jourZurich(new Date(t + k * 86400e3));
    if (!c.jours.includes(j.wd)) continue;
    const d = zurich(j.y, j.m, j.j, h || 20, m || 0);
    if (d.getTime() > t) return { debut: d.toISOString(), titre: null };
  }
  return null;
}
function publicPlateau(c: Config, e: Row | null) {
  const ids: string[] = e?.deroule?.presents || [];
  const l = plateau(c).filter((p) => !ids.length || ids.includes(p.id) || p.role === "manitou");
  return l.map((p) => ({ id: p.id, nom: p.nom, genre: p.genre, role: p.role, marque: p.marque, emoji: p.emoji, couleur: p.couleur, caractere: p.caractere, defaut: p.defaut }));
}
function sommaire(e: Row, premium: boolean) {
  const blocs = (e?.deroule?.blocs || []) as Row[], arts = (e?.dossier?.articles || []) as Row[];
  // l'article du bloc (slug ou id donné par le déroulé) : sa fiche s'ouvre depuis le sommaire (09/12/2026)
  const artDe = (b: Row) => { const k = String(b?.article || "").trim(); if (!k) return null; const a = arts.find((x) => x.slug === k || x.id === k || String(x.url || "").includes("/" + k + "/")); return a ? ficheArticle(a) : null; };
  return blocs.map((b, i) => ({ bloc: i, titre: b.titre, conclusion: !!b.conclusion, verrou: !!b.conclusion && !premium, article: b.conclusion ? null : artDe(b) }));
}
// émotion du début de la réplique (balise ElevenLabs dans les 80 premiers caractères) : la page anime la tête de robot (07/12/2026)
const EMO: Record<string, string> = { laughs: "rire", chuckles: "rire", sighs: "lasse", surprised: "surprise", excited: "joie", sarcastic: "malice", curious: "doute", whispers: "chuchote", interrupting: "vif" };
function emotion(t: string): string | undefined { const m = String(t || "").slice(0, 80).match(/\[(laughs|chuckles|sighs|surprised|excited|sarcastic|curious|whispers|interrupting)\]/i); return m ? EMO[m[1].toLowerCase()] : undefined; }
const COLS_SEG = "id,ordre,bloc,conclusion,voix,origine,texte,meta,statut,audio_url,duree_ms,debut_prevu";
async function segmentsPublics(e: Row, role: string, bloque: boolean, depuis: number | null, toutes: boolean) {
  const base = () => db.from("pc_segments").select(COLS_SEG).eq("emission_id", e.id).not("debut_prevu", "is", null).in("statut", ["pret", "joue"]).order("debut_prevu").limit(1500);
  let data: Row[] | null;
  if (toutes) data = await memo("rep:" + e.id, 30_000, async () => await lire(base()) as Row[]); // réécoute : l'émission finie ne bouge plus
  else if (depuis && depuis > Date.now() - 8 * 60_000) {
    // en direct : les répliques des 10 dernières minutes et celles déjà prêtes pour la suite, lues une fois pour tous
    const fen = await memo("seg:" + e.id, 1500, async () => await lire(base().gte("debut_prevu", new Date(Date.now() - 10 * 60_000).toISOString())) as Row[]);
    data = (fen || []).filter((s: Row) => Date.parse(s.debut_prevu) >= depuis - 120_000);
  } else if (!depuis) {
    data = await memo("segall:" + e.id, 3000, async () => await lire(base()) as Row[]); // première visite : toute l'émission, lue une fois pour tous
  } else {
    data = (await base().gte("debut_prevu", new Date(depuis - 120_000).toISOString())).data; // retour après une longue absence (rare)
  }
  const premium = role === "premium";
  return (data || []).filter((s: Row) => toutes || !depuis || Date.parse(s.debut_prevu) + Number(s.duree_ms || 0) >= depuis - 5000).map((s: Row) => {
    const verrou = (s.conclusion && !premium) || (bloque && !premium);
    return {
      id: s.id, bloc: s.bloc, conclusion: s.conclusion, voix: s.voix, fond: s.origine === "fond", reaction: s.origine === "fond" ? String(s.meta?.type || "rire") : undefined, debut: s.debut_prevu, duree: s.duree_ms,
      volume: s.origine === "fond" ? Number(s.meta?.volume || 0.28) : 1, gain: Number(s.meta?.gain || 1),
      url: verrou ? null : s.audio_url, texte: verrou || s.origine === "fond" || s.origine === "jingle" ? null : sansBalises(s.texte || "").slice(0, 900),
      verrou, refus: !!s.meta?.refus, origine: s.origine, generique: s.origine === "jingle" && s.meta?.generique ? String(s.meta.generique) : undefined, parole: !verrou && Array.isArray(s.meta?.parole) ? s.meta.parole.slice(0, 2).map(Number) : undefined, emo: s.origine === "fond" ? undefined : emotion(s.texte), coupe: s.meta?.interrompt && Number(s.meta?.chevauche_ms) > 0 ? true : undefined, qui: s.origine === "auditeur" ? (s.meta?.nom || null) : undefined,
    };
  });
}
const questionsBrutes = (e: Row | null) => memo("q:" + (e ? e.id : "-"), 2000, async () => {
  let q = db.from("pc_questions").select("id,emission_id,source,auteur_nom,auteur_email,premium,texte,statut,raison,created_at,traitee_at,article_titre,audio_url,voix_antenne").in("source", ["site", "telegram"]).order("created_at", { ascending: false }).limit(60);
  q = e ? q.or(`emission_id.eq.${e.id},emission_id.is.null`) : q.is("emission_id", null);
  return await lire(q) as Row[];
});
// ses questions déjà envoyées à cette émission (la page grise « Envoyer » au maximum) ; approximatif au-delà de 60 questions : le serveur tranche
async function mesQuestions(e: Row | null, email: string | null): Promise<number> {
  if (!e || !email) return 0;
  try { return ((await questionsBrutes(e)) || []).filter((x: Row) => x.emission_id === e.id && x.auteur_email === email).length; } catch (_) { return 0; }
}
async function questionsPubliques(e: Row | null, c: Config, email: string | null) {
  const data = await questionsBrutes(e);
  const l = [...(data || [])].reverse();
  // Une question écartée, un troll ou une question pas encore vérifiée ne sont JAMAIS montrés au public (07/12/2026, Jonathan : une
  // question promotionnelle écartée restait lisible par tout le monde, même sans compte : c'était lui offrir la vitrine qu'on venait de
  // lui refuser). Seul son auteur la voit, avec la raison, le temps de quelques questions ; la rédaction voit tout dans le Studio.
  const traites = l.filter((x: Row) => x.statut !== "attente" && x.statut !== "acceptee");
  const n = c.questions.evaporation;
  const cachee = (x: Row) => x.statut === "ecartee" || x.statut === "troll" || x.statut === "attente";
  return l.filter((x: Row) => {
    if (!cachee(x)) return true;
    if (!email || x.auteur_email !== email) return false;
    const apres = traites.filter((y: Row) => Date.parse(y.created_at) > Date.parse(x.created_at)).length;
    return apres < n; // l'auteur voit sa question biffée, puis elle s'efface après N questions suivantes
  }).slice(-40).map((x: Row) => ({
    id: x.id, source: x.source, pseudo: x.auteur_nom || (x.source === "telegram" ? "Auditeur Telegram" : x.premium ? "Abonné anonyme" : "Auditeur"), premium: x.premium,
    texte: x.texte, statut: x.statut, raison: cachee(x) ? x.raison : null, article: x.article_titre || null, moi: !!email && x.auteur_email === email, vocal: !!x.audio_url, voix: !!x.voix_antenne,
  }));
}
async function ecouteDe(eId: number, email: string, frais = false): Promise<number> {
  const lit = async () => Number(((await lire(db.from("pc_ecoutes").select("secondes").eq("emission_id", eId).eq("cle", email).limit(1))) as Row[])?.[0]?.secondes || 0);
  if (frais) { const v = await lit(); memoire.set("ec:" + eId + ":" + email, { exp: Date.now() + 15_000, p: Promise.resolve(v) }); return v; }
  return await memo("ec:" + eId + ":" + email, 15_000, lit); // l'état du direct le relit au plus toutes les 15 s ; le compteur lui-même lit frais
}

// compte Telegram déjà relié ? (07/12/2026, Jonathan : le bouton « Relier mon compte » restait affiché après coup)
async function telegramLie(email: string): Promise<boolean> {
  return await memo("tg:" + email, 30_000, async () => !!((await lire(db.from("pc_telegram").select("telegram_id").eq("email", email).limit(1))) as Row[])?.[0]);
}
// ---------------------------------------------------------------------------- chat en direct (07/12/2026)
// Ouvert quand l'émission est prête (salle d'attente) et pendant le direct. Pas d'invocation en plus : le chat voyage dans l'« etat »
// que la page demande déjà toutes les 5 s (chat_depuis = dernier id reçu). Jamais d'e-mail renvoyé ; « moi » marque ses propres messages.
const chatOuvert = (e: Row | null, c: Config) => !!(e && c.chat?.actif && (e.statut === "direct" || e.statut === "prete"));
const versPublic = (m: Row, email: string | null) => ({ id: m.id, p: m.prenom || "Anonyme " + (m.code || "").toUpperCase(), prem: !!m.premium, t: m.texte, moi: !!email && m.membre === email ? true : undefined });
async function chatPublic(e: Row | null, c: Config, email: string | null, depuis: number | null) {
  if (!chatOuvert(e, c)) return { ouvert: false };
  const mod = (e!.chat_moderation || {}) as Row;
  const base = { ouvert: true, max: c.chat.longueur_max, intervalle_s: c.chat.intervalle_s, reactions: c.chat.reactions, masques: ((mod.masques || []) as number[]).slice(-200) };
  // fenêtre récente partagée (messages, réactions, tout statut) : servie en mémoire si elle couvre ce que l'auditeur a déjà reçu
  const N = 800;
  const fen = await memo("chat:" + e!.id, 1500, async () => ((await lire(db.from("pc_chat").select("id,membre,prenom,code,premium,texte,type,statut").eq("emission_id", e!.id).order("id", { ascending: false }).limit(N))) as Row[] || []).reverse()).catch(() => null);
  if (fen) {
    const complet = fen.length < N, plusAncien = fen.length ? fen[0].id : 0;
    const der = fen.length ? fen[fen.length - 1].id : 0;
    if (!depuis) {
      const tous = fen.filter((x: Row) => x.type === "message" && x.statut === "ok");
      const l = tous.slice(-30);
      if (complet || tous.length >= 30) return { ...base, messages: l.map((m: Row) => versPublic(m, email)), dernier: der, plus: l.length === 30 && (tous.length > 30 || !complet) };
    } else if (complet || depuis >= plusAncien - 1) {
      const apres = fen.filter((x: Row) => x.id > depuis);
      const msgs = apres.filter((x: Row) => x.type === "message" && x.statut === "ok").slice(0, 60), reacs = apres.filter((x: Row) => x.type === "reaction").slice(0, 300);
      const compte: Record<string, number> = {};
      for (const x of reacs) if (!(email && x.membre === email)) compte[x.texte] = (compte[x.texte] || 0) + 1;
      const encore = msgs.length === 60 || reacs.length === 300;
      const dernier = encore ? Math.max(depuis, ...msgs.map((x: Row) => x.id), ...reacs.map((x: Row) => x.id)) : Math.max(depuis, der);
      return { ...base, messages: msgs.map((x: Row) => versPublic(x, email)), reactions_recues: compte, dernier, encore };
    }
  }
  if (!depuis) {
    // première visite : les 30 derniers messages (le reste se charge en remontant, action chat_avant)
    const { data } = await db.from("pc_chat").select("id,membre,prenom,code,premium,texte").eq("emission_id", e!.id).eq("type", "message").eq("statut", "ok").order("id", { ascending: false }).limit(30);
    const l = (data || []).reverse();
    const { data: der } = await db.from("pc_chat").select("id").eq("emission_id", e!.id).order("id", { ascending: false }).limit(1);
    return { ...base, messages: l.map((m: Row) => versPublic(m, email)), dernier: der?.[0]?.id || 0, plus: l.length === 30 };
  }
  const [m, r] = await Promise.all([
    db.from("pc_chat").select("id,membre,prenom,code,premium,texte").eq("emission_id", e!.id).eq("type", "message").eq("statut", "ok").gt("id", depuis).order("id").limit(60),
    db.from("pc_chat").select("id,membre,texte").eq("emission_id", e!.id).eq("type", "reaction").gt("id", depuis).order("id").limit(300),
  ]);
  const msgs = m.data || [], reacs = r.data || [];
  const compte: Record<string, number> = {};
  for (const x of reacs) if (!(email && x.membre === email)) compte[x.texte] = (compte[x.texte] || 0) + 1; // les siennes s'affichent déjà au clic
  const dernier = Math.max(depuis, ...msgs.map((x: Row) => x.id), ...reacs.map((x: Row) => x.id));
  // beaucoup de messages d'un coup : on renvoie les 60 premiers, la page redemande aussitôt la suite (« encore »)
  return { ...base, messages: msgs.map((x: Row) => versPublic(x, email)), reactions_recues: compte, dernier, encore: msgs.length === 60 || reacs.length === 300 };
}

Deno.serve(async (req) => {
  const origin = req.headers.get("origin") || "";
  const h = cors(origin);
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: h });
  if (req.method !== "POST") return json({ ok: false, why: "method" }, 405, h);
  // deno-lint-ignore no-explicit-any
  let b: any = {};
  // une question vocale arrive en base64 (40 s ≈ 0,3 à 0,6 Mo) : seule l'action « vocal » a droit à un gros corps
  const brut = await req.text();
  if (brut.length > 2_400_000) return json({ ok: false, why: "Enregistrement trop lourd." }, 413, h);
  try { b = JSON.parse(brut || "{}"); } catch { return json({ ok: false, why: "bad_json" }, 400, h); }
  if (b.action !== "vocal" && brut.length > 16_000) return json({ ok: false, why: "bad_json" }, 400, h);
  const action = String(b.action || "etat");
  try {
    const c = await configMemo();

    // Usine (serveur à serveur, sans donnée privée) : la push du jour est-elle réservée à l'émission ? (jamais deux pushs le même jour)
    if (action === "push_reservee") {
      const j = jourZurich();
      let reservee = !!(c.actif && !c.mode_test && c.notifications !== false && c.push.actif && (c.push.jours || []).includes(j.wd)); // émission de test : jamais de push
      if (reservee) { const { data } = await db.from("pc_emissions").select("statut").eq("date_emission", j.iso).eq("test", false).limit(1); if (data?.[0]?.statut === "annulee" || data?.[0]?.statut === "erreur") reservee = false; }
      if (reservee) {
        // pas d'émission sans article publié la veille : dans ce cas la push reste à l'article du jour
        try {
          const v = jourZurich(new Date(Date.now() - 86400e3));
          const f = (d: Date) => d.toISOString().slice(0, 19).replace("T", " "), de = f(zurich(v.y, v.m, v.j, 0, 0)), a = f(zurich(j.y, j.m, j.j, 0, 0));
          const r = await ghost(`/posts/?fields=id&limit=1&filter=${encodeURIComponent(`status:published+published_at:>='${de}'+published_at:<'${a}'`)}`);
          if (!(r?.posts || []).length) reservee = false;
        } catch (_) { /* Ghost muet : on garde la réservation décidée par les réglages */ }
      }
      return json({ ok: true, reservee }, 200, h);
    }
    if (!ORIGINES.includes(origin)) return json({ ok: false, why: "origin_not_allowed" }, 403, h);

    let email = await emailDuJeton(String(b.token || req.headers.get("authorization") || ""));
    // 🧪 test de charge (08/12/2026) : seule la fonction pc-charge connaît le secret ; ses auditeurs simulés voient l'émission de test,
    // comme un membre gratuit factice (charge-N@charge.invalid, jamais cherché dans Ghost) ou un visiteur. Sans le secret : rien ne change.
    let charge = false;
    if (typeof b.charge === "string" && b.charge.length >= 32) {
      const sc = await memo("secret-cron", 60_000, () => secret("podcast_cron_secret")), sk = await memo("secret-charge", 60_000, () => secret("podcast_charge_secret")); // clé du tic (pg_net) ou clé réservée au test de charge (GitHub)
      if ((sc.length >= 32 && b.charge === sc) || (sk.length >= 32 && b.charge === sk)) { charge = true; email = /^charge-\d{1,5}@charge\.invalid$/.test(String(b.charge_email || "")) ? String(b.charge_email) : null; }
    }
    let premium = false, nomMembre = "";
    if (email && !charge) {
      try { const m = await membreGhost(email, b.frais === true); premium = m.premium; nomMembre = m.nom; } catch (_) { /* Ghost lent : traité comme gratuit */ }
    }
    const redaction = !!email && !charge && await chefMemo(email);
    if (redaction) premium = true; // la rédaction entend tout, conclusion comprise
    // 🧪 comptes testeurs : ils voient l'émission de test comme la rédaction, mais avec leur vrai rôle (gratuit ou premium) et aucun droit
    const voitTests = redaction || charge || estTesteur(c, email);
    const role = !email ? "visiteur" : premium ? "premium" : "gratuit";
    const ip = (req.headers.get("x-forwarded-for") || "").split(",")[0].trim() || "";
    const cleIp = "ip:" + (await sha("podcast|" + ip)).slice(0, 24);

    if (action === "etat" || action === "replay") {
      let e: Row | null = null;
      if (action === "replay") {
        const { data } = await db.from("pc_emissions").select("*").eq("id", Number(b.id)).eq("statut", "terminee").limit(1);
        e = data?.[0] || null;
        if (!e || (e.test && !voitTests)) return json({ ok: false, why: "émission introuvable" }, 404, h);
      } else e = await emissionCourante(voitTests);
      const limiteS = role === "gratuit" ? c.ecoute.gratuit_s : role === "visiteur" ? c.ecoute.anonyme_s : 0;
      let deja = 0;
      if (e && role === "gratuit") deja = await ecouteDe(e.id, email!);
      const bloque = role === "gratuit" && deja >= limiteS;
      const enDirect = e?.statut === "direct";
      // présence (07/12/2026) : la page la signale toutes les 30 s ; le réalisateur compte les présents (pc_presence) et publie le nombre
      const pid = String(b.presence || "").replace(/[^a-z0-9]/gi, "").slice(0, 32);
      if (action === "etat" && pid.length >= 12 && e && (e.statut === "direct" || e.statut === "prete")) {
        const sy = b.synchro && typeof b.synchro === "object" ? { lignes: Math.min(9999, Math.max(0, Number(b.synchro.lignes) || 0)), retards: Math.min(9999, Math.max(0, Number(b.synchro.retards) || 0)), decalees: Math.min(9999, Math.max(0, Number(b.synchro.decalees) || 0)), max_ms: Math.min(600000, Math.max(0, Number(b.synchro.max_ms) || 0)), gardes: Math.min(9999, Math.max(0, Number(b.synchro.gardes) || 0)) } : undefined;
        await db.from("pc_presence").upsert({ emission_id: e.id, pid, vu_at: new Date().toISOString(), ip: cleIp, ...(sy ? { synchro: sy } : {}) }, { onConflict: "emission_id,pid" });
      }
      // rythme de rafraîchissement demandé à la page pendant le direct : 5 s, espacé quand la salle se remplit (chaque rafraîchissement
      // est une exécution comptée par Supabase : 300 auditeurs à 5 s = 86 000 exécutions par émission de 20 min, à 12 s = 36 000)
      const nAud = Number(e?.auditeurs || 0), rythme = nAud > 300 ? 12 : nAud > 150 ? 9 : nAud > 60 ? 7 : 5;
      const segs = e && (enDirect || action === "replay") ? await segmentsPublics(e, role, bloque, b.depuis ? Number(b.depuis) : null, action === "replay") : [];
      return json({
        ok: true, role, redaction, mode_test: redaction ? !!c.mode_test : undefined, serveur: new Date().toISOString(), rythme_s: enDirect ? rythme : undefined, nom: c.nom, sous_titre: c.sous_titre, jours: c.jours, heure: c.heure,
        pseudo: nomMembre ? nomMembre.split(/\s+/)[0] : "",
        emission: e ? { id: e.id, test: !!e.test, titre: e.titre, statut: e.statut, debut: e.debut, debut_reel: e.debut_reel, fin: e.fin, sommaire: sommaire(e, premium), date: e.date_emission, auditeurs: e.statut === "direct" || e.statut === "prete" ? Number(e.auditeurs || 0) : undefined } : null,
        segments: segs, prochaine: action === "etat" ? prochaine(c, e, false, redaction) : null,
        ecoute: { limite_s: limiteS, deja_s: deja, bloque },
        questions: action === "etat" ? await questionsPubliques(e, c, email) : [],
        chat: action === "etat" ? await chatPublic(e, c, email, b.chat_depuis ? Number(b.chat_depuis) : null) : undefined,
        plateau: publicPlateau(c, e), jonathan: { photo: await photoJonathan(c) }, telegram: c.telegram.actif ? { bot: c.telegram.bot, chaine: c.telegram.lien_groupe || "", canal: /^@\w{4,}$/.test(String(c.telegram.chaine || "")) ? c.telegram.chaine : "", lie: action === "etat" && email ? await telegramLie(email) : undefined } : null,
        regles: { mes_questions: action === "etat" ? await mesQuestions(e, email) : 0, questions_attente_s: Math.max(0, Number((c.questions as Row).attente_s ?? 30)), questions_max: c.questions.max_par_auditeur, longueur_max: c.questions.longueur_max, longueur_vocale: limiteVocale(c), vocal_max_s: Number((c.questions as Row).vocal_max_s) || 40, manitou: c.manitou.invocation_premium, manitou_restant: e ? Math.max(0, c.manitou.interventions_max - Number(e.manitou_utilise || 0)) : 0 },
      }, 200, h);
    }

    if (action === "articles") {
      const e = await emissionCourante(voitTests);
      const [a, o] = await Promise.all([articlesQuestions(e, c), offre()]);
      // pour la prochaine émission : on n'annonce pas celle qui est en train de finir
      return json({ ok: true, role, ...a, prochaine: a.pour === "prochaine" && e?.statut === "direct" ? prochaine(c, null, true) : prochaine(c, e), offre: o }, 200, h);
    }
    if (action === "emissions") {
      let q = db.from("pc_emissions").select("id,titre,date_emission,deroule,debut_reel,fin,chapitres,test").eq("statut", "terminee");
      if (!voitTests) q = q.eq("test", false);
      const { data } = await q.order("id", { ascending: false }).limit(30);
      return json({ ok: true, role, emissions: (data || []).map((e: Row) => ({ id: e.id, test: !!e.test, titre: e.titre, date: e.date_emission, sommaire: sommaire(e, premium), duree_ms: e.fin && e.debut_reel ? Date.parse(e.fin) - Date.parse(e.debut_reel) : null })) }, 200, h);
    }

    if (action === "ecoute") {
      if (role !== "gratuit") return json({ ok: true, bloque: false }, 200, h);
      const eId = Number(b.emission_id), s = Math.max(0, Math.min(45, Math.round(Number(b.s) || 0)));
      if (!eId) return json({ ok: false, why: "émission ?" }, 400, h);
      const deja = await ecouteDe(eId, email!, true);
      const total = deja + s;
      await db.from("pc_ecoutes").upsert({ emission_id: eId, cle: email, secondes: total, updated_at: new Date().toISOString() }, { onConflict: "emission_id,cle" });
      memoire.set("ec:" + eId + ":" + email, { exp: Date.now() + 15_000, p: Promise.resolve(total) });
      return json({ ok: true, deja_s: total, limite_s: c.ecoute.gratuit_s, bloque: total >= c.ecoute.gratuit_s }, 200, h);
    }

    // ---------- question VOCALE (06/12/2026, Jonathan) : abonnés premium seulement. L'audio est gardé tel quel (il pourra passer à
    // l'antenne si la personne coche la case) et transcrit SANS remise en forme (ElevenLabs Scribe, comme le micro de la régie) :
    // le texte brut revient dans le champ, la personne peut le corriger avant d'envoyer. Un jeton signé relie l'audio à son auteur.
    if (action === "vocal") {
      if (role !== "premium") return json({ ok: false, why: role === "visiteur" ? "connexion" : "premium" }, 403, h);
      if (await limite("v:" + email, "vocal", 8, 60) || await limite(cleIp, "vocal", 20, 60)) return json({ ok: false, why: "Trop d'enregistrements : réessayez dans un moment." }, 429, h);
      const maxMs = (Number((c.questions as Row).vocal_max_s) || 40) * 1000 + 2500, duree = Math.round(Number(b.duree_ms) || 0);
      if (duree < 1500 || duree > maxMs) return json({ ok: false, why: "Enregistrement trop court ou trop long." }, 400, h);
      const mime = String(b.mime || "audio/webm").slice(0, 60);
      if (!/^audio\/(webm|mp4|ogg|mpeg|aac|x-m4a)/.test(mime)) return json({ ok: false, why: "Format audio non pris en charge." }, 400, h);
      let oct: Uint8Array;
      try { oct = Uint8Array.from(atob(String(b.audio || "")), (x) => x.charCodeAt(0)); } catch { return json({ ok: false, why: "Enregistrement illisible." }, 400, h); }
      if (oct.length < 2000 || oct.length > 1_700_000) return json({ ok: false, why: "Enregistrement vide ou trop lourd." }, 400, h);
      const ext = /mp4|aac|m4a/.test(mime) ? "mp4" : /ogg/.test(mime) ? "ogg" : /mpeg/.test(mime) ? "mp3" : "webm";
      const url = await deposer(`auditeurs/${jourZurich().iso}/${(await sha(String(email) + Date.now() + Math.random())).slice(0, 24)}.${ext}`, oct, mime.split(";")[0]);
      let texte = "";
      try { texte = await transcrire(oct, mime, duree); } catch (_) { texte = ""; }
      // voix audible (18/12/2026, Jonathan : « j'ai peur que ça envoie trop de mauvaise qualité ») : jugée sur la TRANSCRIPTION, à
      // proportion de la durée. Sur les vraies questions des essais, 9 à 13 lettres comprises par seconde ; la seule mauvaise, 4,4. Il faut
      // une vraie phrase (20 lettres) ET 3 lettres par seconde (5 d'abord ; Jonathan : trop strict, la question courte « Steve Urkel »,
      // 4,4/s, s'entendait bien : la durée compte aussi le silence avant et après une phrase courte) : bruit, voix lointaine, long silence refusés. La mesure du navigateur
      // ne décide plus (elle s'était trompée sur iPhone le 17/12 : 12 lettres/s, refusée) ; elle est seulement gardée au journal.
      const voixS = Number(b.mesure?.voix_s) || 0, lettres = texte.replace(/[^\p{L}]/gu, "").length;
      const parSeconde = duree > 0 ? lettres / (duree / 1000) : 0, audible = lettres >= 20 && parSeconde >= 3;
      journal(null, "info", `Vocal d'auditeur : ${audible ? "audible" : "refusé à l'antenne"} (${lettres} lettres comprises en ${(duree / 1000).toFixed(1)} s, soit ${parSeconde.toFixed(1)}/s ; mesure de la page : voix ${voixS} s, son ${Number(b.mesure?.son_s) || 0} s, volume ${Number(b.mesure?.rms) || 0})`,
        { lettres, duree_ms: duree, par_seconde: Math.round(parSeconde * 10) / 10, audible, mesure: { voix_s: voixS, son_s: Number(b.mesure?.son_s) || 0, rms: Number(b.mesure?.rms) || 0, gain: Number(b.mesure?.gain) || 0 } }).catch(() => {});
      const gain = Math.max(0.6, Math.min(3, Number(b.mesure?.gain) || 1));
      // 17/12/2026 (audit avant la première) : la transcription faite ICI est signée avec le reste. Avant, seule la page la renvoyait : un
      // abonné pouvait enregistrer n'importe quoi, renvoyer une fausse transcription anodine, et sa voix passait à l'antenne sans contrôle.
      const dit = propre(texte, limiteVocale(c));
      const jeton = await sha(`${url}|${email}|${duree}|${audible ? 1 : 0}|${gain}|${await sha(dit)}|${await secret("podcast_cron_secret")}`);
      return json({ ok: true, url, type: ext, duree_ms: duree, texte: dit, audible, gain, jeton }, 200, h);
    }

    // ---------- chat : tous les membres (gratuits compris) ; les visiteurs sont invités à s'inscrire gratuitement
    if (action === "chat_avant") {
      const e = await emissionCourante(voitTests);
      if (!chatOuvert(e, c)) return json({ ok: true, messages: [] }, 200, h);
      const { data } = await db.from("pc_chat").select("id,membre,prenom,code,premium,texte").eq("emission_id", e!.id).eq("type", "message").eq("statut", "ok").lt("id", Number(b.avant) || 0).order("id", { ascending: false }).limit(40);
      const l = (data || []).reverse();
      return json({ ok: true, messages: l.map((m: Row) => versPublic(m, email)), plus: l.length === 40 }, 200, h);
    }
    if (action === "chat") {
      if (!email) return json({ ok: false, why: "connexion" }, 403, h);
      const e = await emissionCourante(voitTests);
      if (!chatOuvert(e, c)) return json({ ok: false, why: "Le chat ouvre quelques minutes avant l'émission." }, 409, h);
      const code = (await sha("chat|" + e!.id + "|" + email)).slice(0, 3);
      const mod = (e!.chat_moderation || {}) as Row;
      if (((mod.bannis || []) as string[]).includes(code)) return json({ ok: false, why: "La régie a fermé le chat pour vous pendant cette émission." }, 403, h);
      const reaction = b.type === "reaction";
      // rythme, compté dans le chat lui-même (pas de table en plus) : un message toutes les N s, M par heure ; réactions plus rapides
      const { data: der } = await db.from("pc_chat").select("created_at").eq("membre", email).eq("type", reaction ? "reaction" : "message").order("id", { ascending: false }).limit(1);
      const ecart = der?.[0] ? Date.now() - Date.parse(der[0].created_at) : 1e9;
      if (ecart < (reaction ? 1200 : c.chat.intervalle_s * 1000)) return json({ ok: false, why: reaction ? "doucement" : `Un message toutes les ${c.chat.intervalle_s} secondes.`, attente_s: reaction ? 1 : Math.ceil((c.chat.intervalle_s * 1000 - ecart) / 1000) }, 429, h);
      const heure = new Date(Date.now() - 3600e3).toISOString();
      const { count } = await db.from("pc_chat").select("id", { count: "exact", head: true }).eq("membre", email).eq("type", reaction ? "reaction" : "message").gte("created_at", heure);
      if ((count || 0) >= (reaction ? 150 : c.chat.max_heure)) return json({ ok: false, why: reaction ? "doucement" : "Vous avez beaucoup écrit : le chat se rouvre pour vous dans quelques minutes." }, 429, h);
      let texte = "";
      if (reaction) {
        texte = String(b.texte || "");
        if (!c.chat.reactions.includes(texte)) return json({ ok: false, why: "réaction inconnue" }, 400, h);
      } else {
        if (!charge && await limite(cleIp, "chat", 150, 60)) return json({ ok: false, why: "Trop de messages depuis cette connexion." }, 429, h);
        texte = propre(String(b.texte || "").replace(/\s+/g, " "), c.chat.longueur_max);
        if (texte.length < 2) return json({ ok: false, why: "Message vide." }, 400, h);
        // en majuscules : on baisse le ton plutôt que de refuser
        if (texte.replace(/[^A-ZÀ-Ý]/g, "").length > 10 && texte === texte.toUpperCase()) texte = texte.charAt(0) + texte.slice(1).toLowerCase();
        const refus = chatRefus(texte);
        if (refus) return json({ ok: false, why: refus }, 400, h);
        const { data: meme } = await db.from("pc_chat").select("texte").eq("membre", email).eq("type", "message").order("id", { ascending: false }).limit(3);
        if ((meme || []).some((x: Row) => String(x.texte).toLowerCase() === texte.toLowerCase())) return json({ ok: false, why: "Vous venez d'écrire la même chose." }, 400, h);
      }
      // prénom seulement si la personne l'a voulu (même case que pour les questions) ; jamais nommée à l'antenne
      const prenom = !reaction && b.citer_prenom === true && nomMembre ? prenomSur(nomMembre) : null;
      const { data, error } = await db.from("pc_chat").insert({ emission_id: e!.id, membre: email, prenom, code, premium, type: reaction ? "reaction" : "message", texte }).select("id").limit(1);
      if (error) return json({ ok: false, why: "Message non envoyé, réessayez." }, 500, h);
      return json({ ok: true, id: data?.[0]?.id, attente_s: reaction ? undefined : c.chat.intervalle_s, message: reaction ? undefined : versPublic({ id: data?.[0]?.id, membre: email, prenom, code, premium, texte }, email) }, 200, h);
    }

    // ---------- tout ce qui suit : abonnés premium
    if (action === "question" || action === "manitou" || action === "vote_jonathan") {
      if (role !== "premium") return json({ ok: false, why: role === "visiteur" ? "connexion" : "premium" }, 403, h);
      const e = await emissionCourante(voitTests);
      // le prénom n'est lu à l'antenne que si l'abonné a coché « citer mon prénom » (Jonathan, 06/12) ; sinon jamais nommé.
      // Toujours le prénom de son compte Ghost, jamais un pseudo saisi.
      const pseudo = b.citer_prenom === true && nomMembre ? prenomSur(nomMembre) : null;
      if (action === "vote_jonathan") {
        if (!e || e.statut !== "direct") return json({ ok: false, why: "Le vote n'est ouvert que pendant le direct." }, 409, h);
        const { error } = await db.from("pc_votes").insert({ emission_id: e.id, email, type: "jonathan" });
        const { count } = await db.from("pc_votes").select("id", { count: "exact", head: true }).eq("emission_id", e.id).eq("type", "jonathan");
        return json({ ok: true, deja: !!error, votes: count || 0, seuil: c.jonathan.seuil_votes }, 200, h);
      }
      const texte = propre(b.texte, limiteVocale(c)); // la limite de l'écrit est vérifiée plus bas, une fois l'enregistrement authentifié
      if (action === "question" && texte.length < 8) return json({ ok: false, why: "Votre question est trop courte." }, 400, h);
      // une question toutes les N s (08/12/2026) : la page grise le bouton avec un compte à rebours ; le serveur tient la même règle
      if (action === "question") {
        const attenteQ = Math.max(0, Number((c.questions as Row).attente_s ?? 30)) * 1000;
        const { data: derQ } = await db.from("pc_questions").select("created_at").eq("auteur_email", email).order("id", { ascending: false }).limit(1);
        const ecartQ = derQ?.[0] ? Date.now() - Date.parse(derQ[0].created_at) : 1e12;
        if (ecartQ < attenteQ) return json({ ok: false, why: "Une question à la fois : la suivante dans quelques secondes.", attente_s: Math.ceil((attenteQ - ecartQ) / 1000) }, 429, h);
      }
      if (await limite("m:" + email, action, action === "manitou" ? 3 : 12, 60) || await limite(cleIp, action, 30, 60)) return json({ ok: false, why: "Trop d'essais : réessayez plus tard." }, 429, h);
      if (action === "manitou") {
        if (!c.manitou.invocation_premium) return json({ ok: false, why: "L'invocation de Fable est fermée." }, 409, h);
        if (!e || e.statut !== "direct") return json({ ok: false, why: "Fable ne s'invoque que pendant le direct." }, 409, h);
        if (Number(e.manitou_utilise || 0) >= c.manitou.interventions_max) return json({ ok: false, why: "Fable s'est déjà exprimé pendant cette émission." }, 409, h);
        const { count } = await db.from("pc_questions").select("id", { count: "exact", head: true }).eq("emission_id", e.id).eq("source", "manitou").neq("statut", "ecartee");
        if ((count || 0) >= c.manitou.interventions_max) return json({ ok: false, why: "Un abonné a déjà invoqué Fable pendant cette émission." }, 409, h);
      }
      if (action === "question" && e) {
        const { count } = await db.from("pc_questions").select("id", { count: "exact", head: true }).eq("emission_id", e.id).eq("auteur_email", email);
        if ((count || 0) >= c.questions.max_par_auditeur) return json({ ok: false, why: `${c.questions.max_par_auditeur} questions par émission au plus.` }, 429, h);
      }
      // la personne a choisi un article du direct, mais on est passé dans ses dernières minutes entre-temps : on refuse franchement
      // (jamais de bascule silencieuse vers la prochaine émission : elle voulait parler au direct)
      const aq = action === "question" ? await articlesQuestions(e, c) : null;
      if (aq && b.article_id && !(aq.articles || []).some((a: Row) => a.id === String(b.article_id))) {
        let ferme = (aq.closes || []).some((a: Row) => a.id === String(b.article_id));
        if (!ferme) { // l'émission vient de se terminer pendant qu'elle écrivait
          const { data: fin } = await db.from("pc_emissions").select("dossier").eq("statut", "terminee").order("id", { ascending: false }).limit(1);
          ferme = deDossier(fin?.[0]).some((a: Row) => a.id === String(b.article_id));
        }
        return json({ ok: false, why: ferme ? "trop_tard" : "article", message: ferme ? "Trop tard pour ce direct : l’émission se termine, les questions sont closes. Votre texte est gardé : choisissez un article de la prochaine émission si vous voulez l’y envoyer." : "Cet article n’est plus proposé. Choisissez-en un dans la liste." }, 409, h);
      }
      // question vocale : jeton vérifié (l'audio vient bien de cet abonné, avec ces mesures) ; si sa voix doit passer à l'antenne,
      // la transcription est modérée avec le texte (c'est ce que les auditeurs entendront)
      let vocal: Row = null;
      if (action === "question" && b.vocal && b.vocal.url) {
        const v = b.vocal, dit = propre(String(v.transcription || ""), limiteVocale(c));
        const attendu = await sha(`${v.url}|${email}|${Math.round(Number(v.duree_ms) || 0)}|${v.audible ? 1 : 0}|${v.gain}|${await sha(dit)}|${await secret("podcast_cron_secret")}`);
        if (attendu === String(v.jeton || "")) vocal = { url: String(v.url), type: String(v.type || "webm").slice(0, 8), duree_ms: Math.round(Number(v.duree_ms)), audible: !!v.audible, gain: Number(v.gain) || 1, transcription: propre(String(v.transcription || ""), limiteVocale(c)) };
      }
      // question écrite (ou enregistrement non authentifié) : la limite de l'écrit ; une question dictée n'est jamais coupée
      if (!vocal && texte.length > c.questions.longueur_max) return json({ ok: false, why: `Votre question est trop longue : ${c.questions.longueur_max} caractères au plus.` }, 400, h);
      const voixAntenne = !!vocal && vocal.audible && b.voix_antenne === true;
      const aModerer = voixAntenne && vocal.transcription && vocal.transcription !== texte ? `${texte}\n[ce qui sera entendu à l'antenne] ${vocal.transcription}` : texte;
      // l'article choisi dans l'onglet Questions (seulement un des articles proposés)
      let art: Row = null;
      if (aq && b.article_id) art = (aq.articles || []).find((a: Row) => a.id === String(b.article_id)) || null;
      // les juges voient les articles de l'émission : une question sur le sujet du jour n'est pas une demande dangereuse (test n° 10)
      const titres = ((aq?.articles || deDossier(e)) as Row[]).map((a: Row) => String(a?.titre || "")).filter(Boolean).slice(0, 6);
      const contexte = (art?.titre ? `Article choisi par l'auditeur : « ${art.titre} ».\n` : "") + (titres.length ? "Articles de l'émission : " + titres.map((t) => `« ${t} »`).join(" ; ") + "." : "");
      const mod = texte ? await moderer(aModerer, c, e?.id ?? null, action === "manitou" ? "manitou" : "question", contexte) : { statut: "acceptee", raison: "", verdicts: [] };
      const statut = action === "manitou" && mod.statut === "troll" ? "ecartee" : mod.statut;
      // la question va à l'émission visée (direct s'il lui reste assez de temps, émission préparée, sinon la prochaine : emission_id vide)
      const cible = action === "manitou" ? e?.id ?? null : aq?.emission_id ?? null;
      const { data, error } = await db.from("pc_questions").insert({ emission_id: cible, source: action === "manitou" ? "manitou" : "site",
        auteur_email: email, auteur_nom: pseudo, premium: true, texte, statut, raison: mod.raison || null, verdicts: mod.verdicts, priorite: 2, article_id: art?.id || null, article_titre: art?.titre || null,
        ...(vocal ? { audio_url: vocal.url, audio_type: vocal.type, duree_ms: vocal.duree_ms, transcription: vocal.transcription || null, voix_antenne: voixAntenne, audio_gain: vocal.gain } : {}) }).select("id").limit(1);
      if (error) return json({ ok: false, why: "Enregistrement impossible, réessayez." }, 500, h);
      // afflux d'invocations (10/12/2026, Jonathan : « et si 20 abonnés invoquent Fable en même temps ? ») : le contrôle du haut se fait
      // AVANT la modération (quelques secondes), donc 20 invocations simultanées le passaient toutes. On recompte une fois enregistré :
      // seules les premières (par ordre d'arrivée) gardent leur place, les suivantes sont écartées et l'abonné le sait tout de suite.
      if (action === "manitou" && statut !== "ecartee" && data?.[0]?.id && e) {
        const { count: avant } = await db.from("pc_questions").select("id", { count: "exact", head: true }).eq("emission_id", e.id).eq("source", "manitou")
          .neq("statut", "ecartee").lt("id", data[0].id);
        if ((avant || 0) + Number(e.manitou_utilise || 0) >= c.manitou.interventions_max) {
          await db.from("pc_questions").update({ statut: "ecartee", raison: "Fable déjà invoqué par un autre abonné" }).eq("id", data[0].id);
          return json({ ok: false, why: "Un abonné a déjà invoqué Fable pendant cette émission." }, 409, h);
        }
      }
      return json({ ok: true, id: data?.[0]?.id, statut, raison: mod.raison, direct: !!e && e.statut === "direct" && cible === e.id, attente_s: action === "question" ? Math.max(0, Number((c.questions as Row).attente_s ?? 30)) : undefined }, 200, h);
    }

    if (action === "telegram_code") {
      if (!email) return json({ ok: false, why: "connexion" }, 403, h);
      if (!c.telegram.actif || !c.telegram.bot) return json({ ok: false, why: "Telegram n'est pas encore ouvert." }, 409, h);
      if (await limite("m:" + email, "telegram_code", 6, 60) || await limite(cleIp, "telegram_code", 20, 60)) return json({ ok: false, why: "Trop d'essais : réessayez plus tard." }, 429, h);
      const code = Array.from(crypto.getRandomValues(new Uint8Array(9))).map((x) => "abcdefghjkmnpqrstuvwxyz23456789"[x % 31]).join("");
      await db.from("pc_telegram_codes").insert({ code, email, expire: new Date(Date.now() + 15 * 60_000).toISOString() });
      return json({ ok: true, lien: `https://t.me/${c.telegram.bot}?start=${code}` }, 200, h);
    }
    return json({ ok: false, why: "action inconnue" }, 400, h);
  } catch (e) {
    console.error(e);
    return json({ ok: false, why: "Erreur du serveur : " + court((e as Error)?.message || e, 120) }, 500, h);
  }
});
