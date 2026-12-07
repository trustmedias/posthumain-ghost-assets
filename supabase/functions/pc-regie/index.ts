// Posthumain — l'émission IA : la RÉGIE (aile « Studio » du Writinglab), 06/12/2026.
// Réservée au rédacteur en chef (jeton du membre Ghost vérifié + rôle « chef » dans wl_equipe), vérifié ici, côté serveur.
// Antenne (lancer, couper, aller à la conclusion, terminer, rendre muet), micro de Jonathan (sa vraie voix, transcrite pour les IA),
// file et modération, sujets, coûts, plateau (modèles, voix, échantillons), journal, paramètres, page /podcast, Telegram, mail promo.
import {
  config, cors, court, coutMois, db, deposer, dispo, egal, emailDuJeton, estChef, FONCTIONS, ghost, journal, jourZurich, json, listerModeles,
  nomFichier, parler, plateau, propre, reglage, sauverReglage, sauverConfig, secret, SITE, stockageBunny, transcrire, voixDispo, env, zurich, telegramEnvoyer, messagesTelegram,
  bunnyMalRegle, ia, soldeDeepseek, creditsVoix, CAR_PAR_MINUTE, finProche,
} from "./pc.ts";
import { agregerSuivi, classerAbonnements, compterInscriptions } from "./conversions.ts";

// deno-lint-ignore no-explicit-any
type Row = any;
const MAX_CORPS = 12 * 1024 * 1024; // le micro envoie l'enregistrement en base64

async function realisateur(corps: Record<string, unknown>) {
  const s = await secret("podcast_cron_secret");
  return fetch(FONCTIONS + "/pc-realisateur", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...corps, secret: s }), signal: AbortSignal.timeout(15000) })
    .then((r) => r.json()).catch((e) => ({ ok: false, why: String(e) }));
}
async function couperSi(emissionId: number, filtre: (s: Row) => boolean, raison: string) {
  const { data } = await db.from("pc_segments").select("id,statut,debut_prevu,origine,meta,conclusion,bloc,voix").eq("emission_id", emissionId).in("statut", ["a_ecrire", "a_dire", "pret"]).limit(3000);
  const now = Date.now() + 2500;
  const ids = (data || []).filter((s: Row) => !(s.debut_prevu && Date.parse(s.debut_prevu) <= now) && filtre(s)).map((s: Row) => s.id);
  // les rires de fond accrochés aux répliques coupées partent avec elles
  const fonds = (data || []).filter((s: Row) => s.origine === "fond" && ids.includes(Number(s.meta?.parent))).map((s: Row) => s.id);
  const tous = [...new Set([...ids, ...fonds])];
  for (let k = 0; k < tous.length; k += 300) await db.from("pc_segments").update({ statut: "coupe", meta: { raison } }).in("id", tous.slice(k, k + 300));
  return tous.length;
}
async function emissionVisee(id?: number): Promise<Row | null> {
  if (id) { const { data } = await db.from("pc_emissions").select("*").eq("id", id).limit(1); return data?.[0] || null; }
  const { data } = await db.from("pc_emissions").select("*").in("statut", ["direct", "prete", "preparation"]).order("id", { ascending: false }).limit(1);
  if (data?.[0]) return data[0];
  const { data: d2 } = await db.from("pc_emissions").select("*").order("id", { ascending: false }).limit(1);
  return d2?.[0] || null;
}
// Habillage sonore (07/12/2026) : les deux génériques chantés de podcast/habillage/ (dépôt, dernière version de main) sont déposés dans le
// stockage de l'émission (dossier habillage/, nom au contenu : un fichier changé prend une nouvelle adresse, jamais un vieux cache) et
// leurs adresses et durées rangées dans le réglage « jingles », que lit le réalisateur. À relancer après tout changement de fichier.
async function habillageMaj() {
  const repo = "trustmedias/posthumain-ghost-assets";
  const c = await fetch(`https://api.github.com/repos/${repo}/commits/main`, { headers: { Accept: "application/vnd.github+json", "User-Agent": "posthumain-podcast" }, signal: AbortSignal.timeout(15000) });
  if (!c.ok) throw new Error("GitHub " + c.status);
  const commit = String((await c.json()).sha || "");
  const base = `https://raw.githubusercontent.com/${repo}/${commit}/podcast/habillage/`;
  const f = await fetch(base + "habillage.json", { signal: AbortSignal.timeout(15000) });
  if (!f.ok) throw new Error("habillage.json introuvable (" + f.status + ")");
  const fiche = await f.json() as Row;
  const j = (await reglage("jingles")) as Row, out: Row = {};
  for (const quoi of ["ouverture", "fin"]) {
    const d = fiche[quoi];
    if (!d?.fichier || !/^[\w.-]+\.mp3$/.test(String(d.fichier))) throw new Error(`habillage.json : fichier « ${quoi} » absent`);
    const r = await fetch(base + d.fichier, { signal: AbortSignal.timeout(30000) });
    if (!r.ok) throw new Error(`${d.fichier} introuvable (${r.status})`);
    const octets = new Uint8Array(await r.arrayBuffer());
    if (octets.length < 2000 || octets.length > 3_000_000) throw new Error(`${d.fichier} : taille inattendue (${octets.length} octets)`);
    const emp = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", octets))).map((x) => x.toString(16).padStart(2, "0")).join("").slice(0, 12);
    const url = await deposer(`habillage/${String(d.fichier).replace(/\.mp3$/, "")}-${emp}.mp3`, octets, "audio/mpeg");
    j[quoi] = { url, duree_ms: Math.round(Number(d.duree_ms)), ...(d.fin_utile_ms ? { fin_utile_ms: Math.round(Number(d.fin_utile_ms)) } : {}), fichier: d.fichier, empreinte: emp, maj: new Date().toISOString() };
    out[quoi] = j[quoi];
  }
  await sauverReglage("jingles", j);
  return { ok: true, commit: commit.slice(0, 12), ...out };
}
const nettoyerPatch = (p: Row) => {
  // seules les clés de la configuration de l'émission sont acceptées
  const ok = ["actif", "mode_test", "testeurs", "habillage", "labo", "nom", "sous_titre", "jours", "heure", "duree_min", "sujets_max", "public_vise", "preparation_min", "paliers", "questions", "ecoute", "budget", "manitou", "jonathan", "push", "mail", "telegram", "chat", "voix_modele", "voix_modele_direct", "balises", "moderation", "tarifs", "personnages", "dynamique"];
  const o: Row = {}; for (const k of ok) if (p && p[k] !== undefined) o[k] = p[k];
  // comptes testeurs : adresses de comptes Posthumain, ou « tg:<id> » pour un compte Telegram non relié ; 12 au plus
  if (o.testeurs !== undefined) o.testeurs = [...new Set((Array.isArray(o.testeurs) ? o.testeurs : []).map((x: unknown) => String(x).trim().toLowerCase()).filter((x: string) => /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/.test(x) || /^tg:\d{4,}$/.test(x)))].slice(0, 12);
  if (o.habillage) o.habillage = { actif: o.habillage.actif !== false, volume: Math.max(0.1, Math.min(1.5, Number(o.habillage.volume) || 0.5)), ...(o.habillage.avance_ms != null ? { avance_ms: Math.max(0, Math.min(1500, Number(o.habillage.avance_ms) || 0)) } : {}) };
  if (o.jours) o.jours = (Array.isArray(o.jours) ? o.jours : []).map(Number).filter((d: number) => d >= 0 && d <= 6);
  if (o.heure && !/^\d{1,2}:\d{2}$/.test(String(o.heure))) delete o.heure;
  if (o.duree_min) o.duree_min = Math.max(5, Math.min(60, Number(o.duree_min) || 20));
  return o;
};
// 📈 Conversions (07/12/2026, Jonathan : « mettre en place un suivi sur le lien d'abonnement de l'émission ») : visites de /podcast par
// provenance et clics sur ses boutons (table pc_suivi, écrite par la page), abonnements et comptes gratuits lus dans Ghost (événements,
// attribution = page d'abonnement + ref), recoupés avec l'écoute des comptes gratuits (logique pure : conversions.ts). Émissions de test,
// rédaction et testeurs exclus. Gardé 5 min en mémoire.
const cacheConv = new Map<number, { v: Row; exp: number }>();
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
  const c = cacheConv.get(j); if (c && c.exp > Date.now()) return c.v;
  const t0 = new Date(Date.now() - j * 864e5), depuis = t0.toISOString().replace("T", " ").slice(0, 19);
  const [{ data: tests }, suivi, subs, signups] = await Promise.all([
    db.from("pc_emissions").select("id").eq("test", true).limit(2000),
    db.from("pc_suivi").select("type,bouton,cible,source,vid,emission_id").gte("created_at", t0.toISOString()).order("id").limit(50000),
    evenementsGhost("subscription_event", depuis),
    evenementsGhost("signup_event", depuis),
  ]);
  const enTest = new Set(((tests || []) as Row[]).map((e) => Number(e.id)));
  const lignes = ((suivi.data || []) as Row[]).filter((l) => !(l.emission_id && enTest.has(Number(l.emission_id))));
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
    suivis.push(...((s.data || []) as Row[]).filter((x) => !(x.emission_id && enTest.has(Number(x.emission_id)))));
  }
  const abos = classerAbonnements(subs, ecoutes, suivis);
  const v = {
    ok: true, jours: j, maj: new Date().toISOString(), ...agregerSuivi(lignes), comptes_gratuits: compterInscriptions(signups),
    abonnements: { total: abos.length, page: abos.filter((a) => a.categorie === "page").length, lien: abos.filter((a) => a.categorie === "lien").length, ecoute: abos.filter((a) => a.categorie === "ecoute").length, mrr: abos.reduce((t, a) => t + a.mrr, 0) },
    derniers: abos.slice(0, 20).map(({ email: _e, ...a }) => a), // pas d'adresse dans la régie : la date suffit pour retrouver l'abonné dans Ghost
  };
  cacheConv.set(j, { v, exp: Date.now() + 300_000 });
  return v;
}

async function publierPage() {
  const repo = "trustmedias/posthumain-ghost-assets";
  const c = await fetch(`https://api.github.com/repos/${repo}/commits/main`, { headers: { Accept: "application/vnd.github+json", "User-Agent": "posthumain-podcast" } });
  if (!c.ok) throw new Error("GitHub " + c.status);
  const commit = String((await c.json()).sha || "").slice(0, 12);
  const [h, t] = await Promise.all(["podcast/page.html", "podcast/head.html"].map((f) => fetch(`https://raw.githubusercontent.com/${repo}/${commit}/${f}`)));
  if (!h.ok) throw new Error("page.html introuvable (" + h.status + ")");
  const html = (await h.text()).replaceAll("{{COMMIT}}", commit);
  const tete = t.ok ? await t.text() : "";
  const lexical = JSON.stringify({ root: { children: [{ type: "html", version: 1, html }], direction: null, format: "", indent: 0, type: "root", version: 1 } });
  const cfg = await config();
  const page = { title: cfg.nom + " — l'émission où des IA débattent de l'actu", slug: "podcast", lexical, status: "published", visibility: "public", codeinjection_head: tete,
    custom_excerpt: cfg.sous_titre + ", en direct, avec vos questions.", meta_title: cfg.nom + " — l'émission IA de Posthumain", meta_description: cfg.sous_titre + ". Écoutez le direct et posez vos questions." };
  let ex = null;
  try { ex = (await ghost(`/pages/slug/podcast/?fields=id,updated_at`))?.pages?.[0] || null; } catch (_) { ex = null; }
  const out = ex ? await ghost(`/pages/${ex.id}/`, { method: "PUT", body: JSON.stringify({ pages: [{ ...page, updated_at: ex.updated_at }] }) })
    : await ghost(`/pages/`, { method: "POST", body: JSON.stringify({ pages: [page] }) });
  const p = out?.pages?.[0];
  return { ok: true, commit, url: p ? String(p.url || "").replace("https://the-last-journal.ghost.io", SITE) : null, cree: !ex };
}

// 🩺 Tout vérifier (audit du 07/12/2026) : un vrai appel à chaque IA du plateau et aux deux juges de la modération, le compte ElevenLabs
// et chaque voix, le solde DeepSeek (pas de recharge automatique), le stockage (Bunny puis lecture depuis le site), Telegram (webhook,
// droit de publier dans la chaîne), Ghost, la notification, le budget. Coût : moins d'un centime. Rien n'est publié nulle part.
type Test = { cle: string; nom: string; ok: boolean; detail: string; ms?: number; info?: boolean };
async function diagnostic(c: Awaited<ReturnType<typeof config>>) {
  const t0 = Date.now(), tests: Test[] = [];
  const mesurer = async (cle: string, nom: string, f: () => Promise<{ ok: boolean; detail: string; info?: boolean }>) => {
    const t = Date.now();
    try { const r = await f(); tests.push({ cle, nom, ...r, ms: Date.now() - t }); } catch (err) { tests.push({ cle, nom, ok: false, detail: court((err as Error)?.message || err, 200), ms: Date.now() - t }); }
  };
  const ping = (fournisseur: string, modele: string) => async () => {
    if (!dispo(fournisseur)) return { ok: false, detail: `clé ${fournisseur} absente des secrets Supabase` };
    const r = await ia({ fournisseur, modele, systeme: "Tu es en plein essai de micro avant une émission de radio. Réponds en français, en six mots au plus.", messages: [{ role: "user", content: "Essai de micro : dis que tu es prêt." }], max: 60, timeoutMs: 25000 });
    if (r.erreur) return { ok: false, detail: r.erreur };
    return { ok: !!r.texte, detail: r.texte ? `répond « ${court(r.texte, 60)} » (${r.modele})` : `réponse vide (${r.modele})` };
  };
  const tg = (m: string, corps?: Record<string, unknown>) => fetch(`https://api.telegram.org/bot${env("TELEGRAM_PODCAST_BOT_TOKEN")}/${m}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corps || {}), signal: AbortSignal.timeout(10000) }).then((r) => r.json()).catch(() => ({ ok: false, description: "Telegram injoignable" }));
  const persos = c.personnages.filter((p) => p.actif !== false);
  const juges = c.moderation.filter((j) => !persos.some((p) => p.fournisseur === j.fournisseur && p.modele === j.modele)).slice(0, 3);
  await Promise.all([
    ...persos.map((p) => mesurer("ia:" + p.id, `${p.nom} (${p.marque}, ${p.modele})`, ping(p.fournisseur, p.modele))),
    ...juges.map((j) => mesurer("juge:" + j.modele, `Modération (${j.modele})`, ping(j.fournisseur, j.modele))),
    mesurer("elevenlabs", "ElevenLabs : compte et crédits", async () => {
      const v = await creditsVoix();
      if (!v.ok) return { ok: false, detail: v.detail };
      const besoin = Math.round(c.duree_min * CAR_PAR_MINUTE * 1.3), nb = Math.floor(v.reste / besoin);
      return { ok: v.depassement || nb >= 2, detail: `${v.detail}. Une émission de ${c.duree_min} min en dit environ ${besoin.toLocaleString("fr-FR")} : ${v.depassement ? "pas de risque de coupure" : nb >= 1 ? `de quoi faire ${nb} émission${nb > 1 ? "s" : ""}, puis les voix s'arrêtent` : "pas assez pour une émission entière"}` };
    }),
    // un vrai essai de chaque voix, l'un après l'autre (quelques caractères) : une voix de la bibliothèque marche sans être dans « Mes voix »
    mesurer("voix", "ElevenLabs : les voix du plateau", async () => {
      if (!voixDispo()) return { ok: false, detail: "clé absente" };
      const manque: string[] = [];
      for (const p of persos) {
        const r = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(p.voix)}?output_format=mp3_44100_64`, { method: "POST", headers: { "xi-api-key": env("ELEVENLABS_API_KEY"), "Content-Type": "application/json" },
          body: JSON.stringify({ text: "Essai.", model_id: c.voix_modele, language_code: "fr" }), signal: AbortSignal.timeout(20000) }).catch(() => null);
        if (!r || !r.ok) { const j = r ? await r.json().catch(() => ({})) : {}; manque.push(`${p.nom} (${p.voix} : ${court(j?.detail?.message || j?.detail?.status || (r ? r.status : "injoignable"), 80)})`); } else await r.body?.cancel();
      }
      return { ok: !manque.length, detail: manque.length ? "voix en échec : " + manque.join(", ") : `${persos.length} voix essayées avec ${c.voix_modele} : toutes parlent` };
    }),
    mesurer("deepseek", "DeepSeek : solde (pas de recharge automatique)", async () => {
      const s = await soldeDeepseek();
      if (!s.ok) return { ok: false, detail: s.detail };
      return { ok: s.dispo && (s.usd == null || s.usd >= 1), detail: `${s.detail || "solde inconnu"}${!s.dispo ? " : compte à sec" : s.usd != null && s.usd < 1 ? " : à recharger bientôt" : " (une émission lui coûte quelques centimes)"}` };
    }),
    mesurer("stockage", "Stockage des voix", async () => {
      if (bunnyMalRegle()) return { ok: false, detail: "BUNNY_CDN_URL ne pointe pas sur la zone de diffusion publique (attendu : https://posthumain-podcast.b-cdn.net) : Bunny est ignoré, tout part chez Supabase" };
      const oct = new TextEncoder().encode("essai " + new Date().toISOString());
      const url = await deposer("diagnostic/essai.mp3", oct, "audio/mpeg");
      const chezBunny = !/supabase\.co\//.test(url);
      const r = await fetch(url + "?v=" + Date.now(), { headers: { Origin: SITE }, signal: AbortSignal.timeout(12000) });
      const corsOk = !!r.headers.get("access-control-allow-origin"); await r.body?.cancel();
      if (!r.ok) return { ok: false, detail: `fichier déposé mais illisible depuis le site (${r.status}) : ${new URL(url).host}` };
      if (!corsOk) return { ok: false, detail: `fichier lisible mais sans autorisation pour posthumain.com (en-tête CORS absent) : ${new URL(url).host}` };
      if (stockageBunny() && !chezBunny) return { ok: false, detail: "Bunny a refusé le dépôt (clé ou zone de stockage ?) : repli sur Supabase, ça marche mais la bande passante gratuite est limitée" };
      return { ok: true, detail: chezBunny ? `Bunny : dépôt et lecture depuis le site OK (${new URL(url).host})` : "Supabase (Bunny non branché) : dépôt et lecture OK", info: !chezBunny };
    }),
    mesurer("telegram", "Telegram : bot, webhook, chaîne", async () => {
      if (!env("TELEGRAM_PODCAST_BOT_TOKEN")) return { ok: !c.telegram.actif, detail: "jeton absent" + (c.telegram.actif ? " alors que Telegram est activé" : " (Telegram non activé)"), info: true };
      const [me, wh] = await Promise.all([tg("getMe"), tg("getWebhookInfo")]);
      if (!me?.ok) return { ok: false, detail: "jeton refusé : " + court(me?.description, 120) };
      const soucis: string[] = [], bons: string[] = ["@" + me.result.username];
      if (String(wh?.result?.url || "") !== FONCTIONS + "/pc-telegram") soucis.push("webhook non branché (Studio → Paramètres → Brancher le bot)"); else bons.push("webhook branché");
      if (wh?.result?.last_error_date && Date.now() / 1000 - Number(wh.result.last_error_date) < 3600) soucis.push("dernière erreur du webhook : " + court(wh.result.last_error_message, 100));
      if (Number(wh?.result?.pending_update_count || 0) > 20) soucis.push(wh.result.pending_update_count + " messages en attente");
      if (c.telegram.chaine) {
        const cm = await tg("getChatMember", { chat_id: c.telegram.chaine, user_id: me.result.id });
        if (!cm?.ok) soucis.push(`chaîne ${c.telegram.chaine} : ${court(cm?.description, 100)}`);
        else if (cm.result.status !== "administrator" && cm.result.status !== "creator") soucis.push(`le bot n'est pas administrateur de ${c.telegram.chaine}`);
        else if (cm.result.status === "administrator" && cm.result.can_post_messages === false) soucis.push(`le bot est administrateur de ${c.telegram.chaine} mais sans le droit de publier`);
        else bons.push(`peut publier dans ${c.telegram.chaine}`);
      } else soucis.push("aucune chaîne réglée");
      const { count } = await db.from("pc_telegram").select("telegram_id", { count: "exact", head: true });
      bons.push(`${count || 0} compte(s) relié(s)`);
      return { ok: !soucis.length, detail: [...soucis, ...bons].join(" · ") };
    }),
    mesurer("ghost", "Ghost (articles, abonnés)", async () => { const o = await ghost("/posts/?limit=1&fields=id,title,published_at&filter=" + encodeURIComponent("status:published") + "&order=published_at%20desc"); const p = o?.posts?.[0]; return { ok: !!p, detail: p ? `dernier article : « ${court(p.title, 70)} »` : "aucun article lu" }; }),
    mesurer("budget", "Budget", async () => { const m = await coutMois(); return { ok: m < c.budget.mensuel_usd, detail: `${m.toFixed(2)} $ dépensés ce mois-ci sur ${c.budget.mensuel_usd} $ ; plafond par émission : ${c.budget.par_emission_usd} $` }; }),
  ]);
  tests.push({ cle: "push", nom: "Notification push (Webpushr)", ok: !!env("WEBPUSHR_KEY") && !!env("WEBPUSHR_TOKEN"), detail: env("WEBPUSHR_KEY") && env("WEBPUSHR_TOKEN") ? (c.push.actif ? "clés présentes, push activée" : "clés présentes (push de l'émission désactivée dans les paramètres)") : "clés absentes", info: true });
  {
    const hb = (c as Row).habillage || {}, j = (await reglage("jingles")) as Row;
    if (hb.actif === false) tests.push({ cle: "habillage", nom: "Générique (ouverture et fin)", ok: true, info: true, detail: "coupé dans les paramètres" });
    else {
      const res = await Promise.all(["ouverture", "fin"].map(async (q) => {
        if (!j?.[q]?.url) return `${q} : pas encore déposé`;
        try { const r = await fetch(j[q].url, { method: "GET", headers: { Range: "bytes=0-1023" }, signal: AbortSignal.timeout(10000) }); await r.arrayBuffer(); return r.ok ? "" : `${q} : le fichier ne répond pas (${r.status})`; } catch { return `${q} : le fichier ne répond pas`; }
      }));
      const soucis = res.filter(Boolean);
      tests.push({ cle: "habillage", nom: "Générique (ouverture et fin)", ok: !soucis.length, detail: soucis.length ? soucis.join(" ; ") + ". Paramètres → « Mettre à jour le générique »." : `les deux fichiers répondent ; volume ${Math.round((Number(hb.volume) || 0.5) * 100)} %` });
    }
  }
  tests.push({ cle: "mode", nom: "Mode", ok: true, info: true, detail: `${c.mode_test ? "🧪 mode test (émissions visibles seulement par la rédaction, ni push ni Telegram)" : "🔴 mode public"} · émissions automatiques ${c.actif ? "activées" : "désactivées"} · ${c.jours.map((j) => ["dim", "lun", "mar", "mer", "jeu", "ven", "sam"][j]).join(", ")} à ${c.heure}` });
  const ordre = ["ia:", "juge:", "elevenlabs", "voix", "deepseek", "stockage", "telegram", "ghost", "budget", "push", "mode"];
  tests.sort((a, b) => ordre.findIndex((k) => a.cle.startsWith(k)) - ordre.findIndex((k) => b.cle.startsWith(k)));
  const rates = tests.filter((t) => !t.ok && !t.info);
  await journal(null, rates.length ? "alerte" : "info", `🩺 Vérification complète : ${tests.length - rates.length}/${tests.length} OK${rates.length ? " — à corriger : " + rates.map((t) => t.nom).join(", ") : ""}.`);
  return { ok: true, tout_ok: !rates.length, tests, ms: Date.now() - t0 };
}

Deno.serve(async (req) => {
  const h = cors(req.headers.get("origin") || "");
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: h });
  if (req.method !== "POST") return json({ ok: false, why: "method" }, 405, h);
  // deno-lint-ignore no-explicit-any
  let b: any = {};
  try { const t = await req.text(); if (t.length > MAX_CORPS) return json({ ok: false, why: "enregistrement trop long" }, 413, h); b = JSON.parse(t || "{}"); } catch { return json({ ok: false, why: "bad_json" }, 400, h); }
  const action = String(b.action || "etat");
  // contrôle sans jeton (secret du cron) : liste des modèles disponibles chez chaque fournisseur, pour le diagnostic
  let autorise = false;
  if (b.secret) { const s = await secret("podcast_cron_secret"); autorise = s.length >= 32 && egal(String(b.secret), s); }
  if (!autorise) {
    const email = await emailDuJeton(String(b.token || req.headers.get("authorization") || ""));
    if (!(await estChef(email))) return json({ ok: false, why: "Réservé au rédacteur en chef." }, 403, h);
  }
  try {
    const c = await config();

    if (action === "etat") {
      const e = await emissionVisee(b.id ? Number(b.id) : undefined);
      const [segs, qs, jr, ems, mois, parModele, resolus, chat] = await Promise.all([
        e ? db.from("pc_segments").select("id,ordre,bloc,conclusion,voix,origine,consigne,texte,meta,statut,audio_url,duree_ms,debut_prevu,question_id").eq("emission_id", e.id).order("ordre").limit(2000) : Promise.resolve({ data: [] }),
        db.from("pc_questions").select("id,emission_id,source,auteur_nom,auteur_email,premium,texte,statut,raison,verdicts,priorite,created_at,traitee_at,audio_url,voix_antenne,transcription,article_titre").or(e ? `emission_id.eq.${e.id},emission_id.is.null` : "emission_id.is.null").order("created_at", { ascending: false }).limit(100),
        db.from("pc_journal").select("id,emission_id,niveau,texte,created_at").order("id", { ascending: false }).limit(80),
        db.from("pc_emissions").select("id,date_emission,statut,mode,test,titre,cout_usd,debut,debut_reel,fin,replay_url").order("id", { ascending: false }).limit(20),
        coutMois(),
        db.rpc("pc_couts_modeles", { p_jours: 31 }), // somme faite par la base (la lecture ligne à ligne s'arrêtait à 1 000 lignes)
        reglage("modeles_resolus"),
        e ? db.from("pc_chat").select("id,prenom,code,premium,texte,statut,created_at").eq("emission_id", e.id).eq("type", "message").order("id", { ascending: false }).limit(150) : Promise.resolve({ data: [] }),
      ]);
      const { count: votes } = e ? await db.from("pc_votes").select("id", { count: "exact", head: true }).eq("emission_id", e.id).eq("type", "jonathan") : { count: 0 };
      return json({
        ok: true, serveur: new Date().toISOString(), config: c, modeles_resolus: resolus,
        sante: { anthropic: dispo("anthropic"), openai: dispo("openai"), google: dispo("google"), deepseek: dispo("deepseek"), elevenlabs: voixDispo(), bunny: stockageBunny(), bunny_mal_regle: bunnyMalRegle(), telegram: !!env("TELEGRAM_PODCAST_BOT_TOKEN"), webpushr: !!env("WEBPUSHR_KEY") },
        plateau: plateau(c).map((p) => p.id),
        emission: e, segments: (segs as Row).data || [], questions: qs.data || [], journal: jr.data || [], emissions: ems.data || [], votes_jonathan: votes || 0, chat: ((chat as Row).data || []).reverse(),
        couts: { emission: e ? Number(e.cout_usd || 0) : 0, mois, par_modele: ((parModele.data || []) as Row[]).map((m) => ({ modele: m.modele, usd: Number(m.usd || 0), appels: Number(m.appels || 0) })) },
      }, 200, h);
    }
    if (action === "reglages") { const cfg = await sauverConfig(nettoyerPatch(b.patch || {})); await journal(null, "info", "Réglages de l'émission modifiés."); return json({ ok: true, config: cfg }, 200, h); }

    if (action === "lancer") {
      const mode = b.mode === "pilote" ? "pilote" : "direct";
      const { data: enCours } = await db.from("pc_emissions").select("id").in("statut", ["preparation", "prete", "direct"]).limit(1);
      if (enCours?.length) return json({ ok: false, why: "Une émission est déjà en préparation ou en direct." }, 409, h);
      const dans = Math.max(0, Math.min(240, Number(b.dans_min) || 0));
      const debut = new Date(Date.now() + dans * 60_000);
      const j = jourZurich(debut);
      const test = mode === "pilote" || !!c.mode_test; // 🧪 l'interrupteur du mode test décide : test = visible seulement par la rédaction sur /podcast
      const { data, error } = await db.from("pc_emissions").insert({ date_emission: j.iso, statut: "preparation", etape: "dossier", mode, test, debut: debut.toISOString(),
        duree_min: Math.max(3, Math.min(60, Number(b.duree_min) || (mode === "pilote" ? 5 : c.duree_min))) }).select().limit(1);
      if (error) return json({ ok: false, why: /pc_emissions_jour/.test(error.message) ? "Une émission publique existe déjà aujourd'hui : passez en mode test pour en lancer une autre." : error.message }, 409, h);
      await journal(data[0].id, "info", mode === "pilote" ? "Pilote lancé depuis la régie." : `Émission ${test ? "de test (visible seulement par la rédaction) " : "PUBLIQUE "}lancée depuis la régie (direct ${dans ? "dans " + dans + " min" : "dès que prête"}).`);
      await realisateur({ action: "passage", id: data[0].id });
      return json({ ok: true, emission: data[0] }, 200, h);
    }
    if (action === "relancer") { const e = await emissionVisee(Number(b.id)); if (e) await realisateur({ action: "passage", id: e.id }); return json({ ok: true }, 200, h); }

    const e = await emissionVisee(b.id ? Number(b.id) : undefined);
    if (["annuler", "couper", "suivant", "aller_conclusion", "terminer", "muet"].includes(action)) {
      if (!e) return json({ ok: false, why: "aucune émission" }, 404, h);
      let n = 0;
      if (action === "annuler") {
        n = await couperSi(e.id, () => true, "annulée par la régie");
        await db.from("pc_emissions").update({ statut: e.statut === "direct" ? "direct" : "annulee", erreur: "annulée par la régie" }).eq("id", e.id);
      }
      if (action === "couper") n = await couperSi(e.id, (s) => s.id === Number(b.segment_id), "coupé par la régie");
      if (action === "muet") n = await couperSi(e.id, (s) => s.voix === String(b.voix), "voix rendue muette par la régie");
      if (action === "aller_conclusion") n = await couperSi(e.id, (s) => !s.conclusion && s.origine === "deroule", "la régie file vers la conclusion");
      if (action === "terminer") n = await couperSi(e.id, () => true, "terminée par la régie");
      if (action === "suivant") {
        const { data: cur } = await db.from("pc_segments").select("bloc,debut_prevu,duree_ms").eq("emission_id", e.id).lte("debut_prevu", new Date().toISOString()).order("debut_prevu", { ascending: false }).limit(1);
        const bloc = cur?.[0]?.bloc;
        if (bloc != null) n = await couperSi(e.id, (s) => s.bloc === bloc && s.origine === "deroule", "la régie passe au bloc suivant");
      }
      await journal(e.id, "info", `Régie : ${action} (${n} segment${n > 1 ? "s" : ""}).`);
      await realisateur({ action: "passage", id: e.id });
      return json({ ok: true, coupes: n }, 200, h);
    }
    if (action === "manitou" || action === "question_ajouter") {
      if (!e || e.statut !== "direct") return json({ ok: false, why: "Seulement pendant le direct." }, 409, h);
      await db.from("pc_questions").insert({ emission_id: e.id, source: action === "manitou" ? "manitou" : "regie", auteur_nom: action === "manitou" ? "La régie" : propre(b.pseudo, 24) || "La régie",
        texte: propre(b.texte, 400), statut: "acceptee", priorite: action === "manitou" ? 9 : 5, premium: true });
      await realisateur({ action: "passage", id: e.id });
      return json({ ok: true }, 200, h);
    }
    if (action === "question_forcer") {
      const st = b.statut === "acceptee" ? "acceptee" : "ecartee";
      await db.from("pc_questions").update({ statut: st, raison: st === "ecartee" ? "écartée par la régie" : null }).eq("id", Number(b.question_id));
      return json({ ok: true }, 200, h);
    }
    // chat en direct : masquer un message (il disparaît chez tout le monde au passage suivant), le rétablir, fermer le chat à quelqu'un
    if (action === "chat_masquer" || action === "chat_retablir" || action === "chat_bannir") {
      if (!e) return json({ ok: false, why: "aucune émission" }, 404, h);
      const mod: { masques: number[]; bannis: string[] } = { masques: [], bannis: [], ...(e.chat_moderation || {}) };
      if (action === "chat_bannir") {
        const code = String(b.code || "").slice(0, 8);
        if (!code) return json({ ok: false, why: "code manquant" }, 400, h);
        const { data: ms } = await db.from("pc_chat").update({ statut: "masque" }).eq("emission_id", e.id).eq("code", code).select("id");
        mod.bannis = [...new Set([...mod.bannis, code])];
        mod.masques = [...new Set([...mod.masques, ...(ms || []).map((x: Row) => x.id)])];
      } else {
        const id = Number(b.message_id);
        await db.from("pc_chat").update({ statut: action === "chat_masquer" ? "masque" : "ok" }).eq("id", id).eq("emission_id", e.id);
        mod.masques = action === "chat_masquer" ? [...new Set([...mod.masques, id])] : mod.masques.filter((x: number) => x !== id);
      }
      mod.masques = mod.masques.slice(-500);
      await db.from("pc_emissions").update({ chat_moderation: mod }).eq("id", e.id);
      return json({ ok: true, moderation: mod }, 200, h);
    }
    if (action === "micro") {
      if (!e || e.statut !== "direct") return json({ ok: false, why: "Le micro ne s'ouvre que pendant le direct." }, 409, h);
      // l'émission arrive à sa conclusion : trop tard (la voix arriverait dans le verdict)
      const { data: sf } = await db.from("pc_segments").select("origine,statut,conclusion,debut_prevu").eq("emission_id", e.id).limit(3000);
      const fp = finProche(sf || []);
      if (fp.ferme) return json({ ok: false, why: fp.conclusion ? "Trop tard : la conclusion a commencé, le micro est fermé jusqu'à la prochaine émission." : "Trop tard : l'émission arrive à sa conclusion, votre voix tomberait dans le verdict." }, 409, h);
      const mime = String(b.mime || "audio/webm").slice(0, 60);
      const bin = atob(String(b.audio || "")); const oct = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) oct[i] = bin.charCodeAt(i);
      if (oct.length < 2000) return json({ ok: false, why: "Enregistrement vide." }, 400, h);
      const ext = /mp4|m4a|aac/.test(mime) ? "m4a" : /mpeg|mp3/.test(mime) ? "mp3" : /ogg/.test(mime) ? "ogg" : "webm";
      const url = await deposer(nomFichier("e" + e.id + "/jonathan", ext), oct, mime.split(";")[0]);
      let texte = "";
      try { texte = await transcrire(oct, mime, Number(b.duree_ms) || 0, e.id); } catch (err) { await journal(e.id, "alerte", "Transcription du micro impossible : " + court((err as Error)?.message || err, 160)); }
      await db.from("pc_questions").insert({ emission_id: e.id, source: "jonathan", auteur_nom: "Jonathan", texte: texte || "(intervention de Jonathan, transcription indisponible)", statut: "acceptee", priorite: 10,
        audio_url: url, audio_type: ext === "mp3" ? "mp3" : ext, duree_ms: Math.max(1000, Math.min(180000, Number(b.duree_ms) || 15000)), premium: true });
      await realisateur({ action: "passage", id: e.id });
      return json({ ok: true, texte }, 200, h);
    }
    if (action === "modeles") { const f = String(b.fournisseur || ""); return json({ ok: true, fournisseur: f, modeles: dispo(f) ? await listerModeles(f) : [] }, 200, h); }
    if (action === "voix_liste") {
      const r = await fetch("https://api.elevenlabs.io/v1/voices", { headers: { "xi-api-key": env("ELEVENLABS_API_KEY") }, signal: AbortSignal.timeout(15000) });
      const j = await r.json().catch(() => ({}));
      return json({ ok: r.ok, voix: (j.voices || []).map((v: Row) => ({ id: v.voice_id, nom: v.name, genre: v.labels?.gender || "", accent: v.labels?.accent || "", apercu: v.preview_url || "" })) }, 200, h);
    }
    if (action === "voix_echantillon") {
      const p = c.personnages.find((x) => x.id === String(b.perso));
      if (!p) return json({ ok: false, why: "personnage inconnu" }, 404, h);
      const phrase = propre(b.texte, 300) || `[chuckles] Bonsoir, ici ${p.nom}. ${p.defaut.split(".")[0]}… mais ça, on en reparlera à l'antenne.`;
      const a = await parler(phrase, p.voix, false, null);
      const url = await deposer(nomFichier("echantillons"), a.octets, a.type);
      return json({ ok: true, url, voix: a.voix, modele: a.modele }, 200, h);
    }
    // aperçu des messages de la chaîne Telegram, envoyés en privé au rédacteur en chef seulement (compte relié depuis /podcast)
    if (action === "telegram_apercu") {
      const { data: liens } = await db.from("pc_telegram").select("telegram_id,email");
      const chefs: number[] = [];
      for (const l of liens || []) if (await estChef(l.email)) chefs.push(Number(l.telegram_id));
      if (!chefs.length) return json({ ok: false, why: "Reliez d'abord votre compte Telegram : page /podcast, onglet Questions, « Relier mon compte », puis Démarrer dans le bot." }, 409, h);
      const { data: ems } = await db.from("pc_emissions").select("*").order("id", { ascending: false }).limit(1);
      const base: Row = ems?.[0] || {};
      const e = { ...base, debut: base.statut === "terminee" || !base.debut ? new Date(Date.now() + 2 * 3600e3).toISOString() : base.debut };
      const m = messagesTelegram(c, e, base.memo);
      let n = 0;
      for (const id of chefs) {
        await telegramEnvoyer(id, "👀 Aperçu des 4 messages automatiques de la chaîne (personne d'autre ne les voit) :");
        for (const k of ["annonce", "rappel", "debut", "fin"] as const) if (await telegramEnvoyer(id, m[k].texte, m[k].boutons)) n++;
      }
      return json({ ok: n > 0, envoyes: n, why: n ? undefined : "Le bot n'a pas pu vous écrire (jeton manquant ?)" }, 200, h);
    }
    if (action === "diagnostic") return json(await diagnostic(c), 200, h);
    if (action === "conversions") return json(await conversions(Number(b.jours) || 30), 200, h);
    if (action === "publier_page") return json(await publierPage(), 200, h);
    if (action === "habillage_maj") return json(await habillageMaj(), 200, h);
    if (action === "telegram_brancher") {
      const tok = env("TELEGRAM_PODCAST_BOT_TOKEN");
      if (!tok) return json({ ok: false, why: "Ajoutez d'abord le secret Supabase TELEGRAM_PODCAST_BOT_TOKEN (jeton de @BotFather)." }, 409, h);
      const me = await fetch(`https://api.telegram.org/bot${tok}/getMe`).then((r) => r.json());
      const wh = await fetch(`https://api.telegram.org/bot${tok}/setWebhook`, { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: FONCTIONS + "/pc-telegram", secret_token: await secret("podcast_telegram_secret"), allowed_updates: ["message"], drop_pending_updates: true }) }).then((r) => r.json());
      if (!me?.ok || !wh?.ok) return json({ ok: false, why: "Telegram : " + court(me?.description || wh?.description || "réponse inattendue", 160) }, 502, h);
      const cfg = await sauverConfig({ telegram: { actif: true, bot: me.result.username, chaine: b.chaine != null ? String(b.chaine) : c.telegram.chaine, lien_groupe: b.lien_groupe != null ? String(b.lien_groupe) : c.telegram.lien_groupe } });
      return json({ ok: true, bot: me.result.username, config: cfg }, 200, h);
    }
    if (action === "mail_recap" || action === "mail_lancement") return json(await realisateur({ action }), 200, h);
    if (action === "prochaine") {
      const [hh, mm] = String(c.heure || "20:00").split(":").map(Number);
      for (let k = 0; k < 8; k++) { const j = jourZurich(new Date(Date.now() + k * 86400e3)); if (c.jours.includes(j.wd)) { const d = zurich(j.y, j.m, j.j, hh || 20, mm || 0); if (d.getTime() > Date.now()) return json({ ok: true, debut: d.toISOString() }, 200, h); } }
      return json({ ok: true, debut: null }, 200, h);
    }
    return json({ ok: false, why: "action inconnue" }, 400, h);
  } catch (err) {
    console.error(err);
    return json({ ok: false, why: court((err as Error)?.message || err, 200) }, 500, h);
  }
});
