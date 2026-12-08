// Posthumain — l'émission IA : le bot Telegram (06/12/2026). Ouvert à tous, même sans compte : on écrit au bot (ou dans le groupe
// de la chaîne en commençant par « ? » ou en le mentionnant) et la question rejoint la même file que celles du site, après la même
// double modération. Un abonné premium relie son compte une fois depuis /podcast (lien t.me/…?start=code) : ses questions passent
// alors en priorité. Webhook protégé par le secret_token de Telegram (wl_reglages « podcast_telegram_secret »). Aucune exécution n8n.
import { config, court, db, egal, env, estChef, estTesteur, json, limite, membreGhost, moderer, propre, secret, SITE, waitUntil } from "./pc.ts";

// deno-lint-ignore no-explicit-any
type Row = any;

// « canal » : lien de la chaîne Posthumain, ajouté en bouton sous le message (08/12/2026, Jonathan : ceux qui écrivent au bot sont les plus
// motivés, on les invite à suivre la chaîne pour être prévenus de chaque émission). En conversation privée seulement.
async function dire(chatId: number, texte: string, replyTo?: number, canal?: string) {
  const tok = env("TELEGRAM_PODCAST_BOT_TOKEN"); if (!tok) return;
  await fetch(`https://api.telegram.org/bot${tok}/sendMessage`, { method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ chat_id: chatId, text: texte, disable_web_page_preview: true, ...(replyTo ? { reply_parameters: { message_id: replyTo, allow_sending_without_reply: true } } : {}),
      ...(canal ? { reply_markup: { inline_keyboard: [[{ text: "🔔 Suivre le canal Posthumain", url: canal }]] } } : {}) }), signal: AbortSignal.timeout(8000) }).catch(() => {});
}
async function traiter(u: Row) {
  const m = u.message; if (!m || !m.from || m.from.is_bot) return;
  // publications de la chaîne recopiées dans le groupe, messages écrits au nom d'une chaîne ou d'un groupe : ce ne sont pas des auditeurs
  if (m.is_automatic_forward || m.sender_chat) return;
  const prive = m.chat?.type === "private";
  const c = await config();
  const canal = prive && /^@\w{4,}$/.test(String(c.telegram?.chaine || "")) ? "https://t.me/" + String(c.telegram.chaine).slice(1) : "";
  if (!c.telegram?.actif) return; // Telegram coupé dans la régie : le bot se tait
  if (!m.text) {
    // vocal, photo, autocollant… en privé : on dit quoi faire (avant : silence, la personne croyait sa question partie)
    if (prive && (m.voice || m.audio || m.video_note || m.photo || m.video || m.document || m.sticker)) await dire(m.chat.id, `Je ne lis que le texte pour l'instant 🙂 Écrivez votre question en un message. Pour une question de vive voix (abonnés premium) : ${SITE}/podcast/?ref=telegram-bot`);
    return;
  }
  const texteBrut = String(m.text || "").trim();
  const bot = String(c.telegram.bot || "");
  const tid = Number(m.from.id);

  if (/^\/start\b/.test(texteBrut)) {
    const code = texteBrut.split(/\s+/)[1] || "";
    // bouton « Poser une question » des messages de la chaîne (07/12/2026) : on invite directement à écrire
    if (code === "question") return dire(m.chat.id, `🎙️ Bienvenue sur le bot de « ${c.nom} ».\n\nÉcrivez-moi simplement votre question, en un message : deux IA la vérifient, puis elle rejoint la file du plateau. Si elle est retenue, les IA y répondent à l'antenne (je vous préviens quand elle passe).\n\nL'émission : ${SITE}/podcast/?ref=telegram-bot`, undefined, canal);
    if (code) {
      const { data } = await db.from("pc_telegram_codes").select("*").eq("code", code).gt("expire", new Date().toISOString()).limit(1);
      if (!data?.[0]) return dire(m.chat.id, "Ce lien a expiré. Recommencez depuis posthumain.com/podcast (bouton « Relier Telegram »).");
      if (!prive) return dire(m.chat.id, "Ouvrez ce lien dans une conversation privée avec moi (pas dans le groupe) pour relier votre compte.");
      // un compte Posthumain = un seul compte Telegram (le dernier relié) : pas de priorité premium prêtée à plusieurs personnes
      await db.from("pc_telegram").delete().eq("email", data[0].email).neq("telegram_id", tid);
      await db.from("pc_telegram").upsert({ telegram_id: tid, email: data[0].email, nom: propre(m.from.first_name, 40), lie_le: new Date().toISOString() }, { onConflict: "telegram_id" });
      await db.from("pc_telegram_codes").delete().eq("code", code);
      let premium = false; try { premium = (await membreGhost(data[0].email)).premium; } catch (_) { /* statut inconnu */ }
      return dire(m.chat.id, premium ? "✅ Compte Posthumain relié : en tant qu'abonné premium, vos questions passent en priorité pendant l'émission. Écrivez-moi simplement votre question." : "✅ Compte Posthumain relié. Écrivez-moi votre question : elle rejoindra la file de l'émission (les abonnés premium passent en priorité).");
    }
    return dire(m.chat.id, `🎙️ Bienvenue sur le bot de « ${c.nom} », l'émission de Posthumain où des IA rivales débattent de l'actu.\n\nÉcrivez-moi votre question : deux IA la vérifient, puis elle rejoint la file du direct. Écoutez l'émission sur ${SITE}/podcast/?ref=telegram-bot\n\nAbonné premium ? Reliez votre compte depuis la page pour passer en priorité.${canal ? "\n\n🔔 Pour être prévenu de chaque émission : suivez le canal Posthumain." : ""}`, undefined, canal);
  }
  // délier son compte Posthumain (07/12/2026) : en privé seulement ; les questions redeviennent celles d'un auditeur non relié
  if (/^\/(delier|unlink)\b/.test(texteBrut)) {
    if (!prive) return dire(m.chat.id, "Écrivez-moi /delier dans une conversation privée.", m.message_id);
    const { data: avant } = await db.from("pc_telegram").select("telegram_id").eq("telegram_id", tid).limit(1);
    if (!avant?.length) return dire(m.chat.id, "Aucun compte Posthumain n'est relié à ce compte Telegram.");
    const { error } = await db.from("pc_telegram").delete().eq("telegram_id", tid);
    return dire(m.chat.id, error ? "Petit souci de notre côté : le compte est toujours relié. Réessayez dans un instant." : `✅ Compte délié. Pour le relier à nouveau : ${SITE}/podcast/?ref=telegram-bot → Questions → « Relier mon compte ».`);
  }
  if (/^\/(aide|help)\b/.test(texteBrut)) return dire(m.chat.id, `Écrivez votre question ici${prive ? "" : " en commençant par « ? »"}. L'émission : ${SITE}/podcast/?ref=telegram-bot${prive ? "\nDélier votre compte Posthumain : /delier" : ""}`);

  // dans un groupe : seulement les messages qui s'adressent au bot
  let texte = texteBrut;
  if (!prive) {
    const mention = bot && texte.toLowerCase().includes("@" + bot.toLowerCase());
    const reponseAuBot = m.reply_to_message?.from?.username && m.reply_to_message.from.username.toLowerCase() === bot.toLowerCase();
    if (!(texte.startsWith("?") || /^\/question\b/.test(texte) || mention || reponseAuBot)) return;
    texte = texte.replace(/^\/question(@\w+)?\s*/i, "").replace(/^\?\s*/, "").replace(new RegExp("@" + bot, "ig"), "").trim();
  }
  texte = propre(texte, c.questions.longueur_max);
  if (texte.length < 8) return dire(m.chat.id, "Votre question est un peu courte : développez en une phrase.", m.message_id);
  if (await limite("tg:" + tid, "question", 5, 60)) return dire(m.chat.id, "Doucement 🙂 : 5 questions par heure au plus.", m.message_id);

  const { data: lien } = await db.from("pc_telegram").select("email").eq("telegram_id", tid).limit(1);
  let premium = false;
  if (lien?.[0]?.email) { try { premium = (await membreGhost(lien[0].email)).premium; } catch (_) { /* gratuit par défaut */ } }
  // émission de test : seulement la rédaction (compte relié d'un rédacteur en chef), pour essayer le parcours de bout en bout sans public
  const redaction = (!!lien?.[0]?.email && await estChef(lien[0].email)) || estTesteur(c, lien?.[0]?.email, tid); // ou un compte testeur
  let qe = db.from("pc_emissions").select("id,statut,debut,debut_reel,duree_min,test,dossier").eq("statut", "direct");
  if (!redaction) qe = qe.eq("test", false);
  const { data: em } = await qe.order("test", { ascending: true }).order("id", { ascending: false }).limit(1);
  // dans les dernières minutes du direct (« questions.fin_direct_min »), la question va à la prochaine émission (comme sur le site)
  const fin = em?.[0] ? Date.parse(em[0].debut_reel || em[0].debut) + Number(em[0].duree_min || 20) * 60_000 : 0;
  const marge = Math.min(Number((c.questions as { fin_direct_min?: number }).fin_direct_min ?? 5), Number(em?.[0]?.duree_min || 20) / 4) * 60_000; // comme sur le site
  const e = em?.[0] && fin - Date.now() > marge ? em[0] : null;
  // même question renvoyée (double appui, renvoi de Telegram après un délai) : une seule fois dans la file
  const { data: deja } = await db.from("pc_questions").select("id").eq("telegram_id", tid).eq("texte", texte).gte("created_at", new Date(Date.now() - 6 * 3600e3).toISOString()).limit(1);
  if (deja?.length) return dire(m.chat.id, "Cette question est déjà dans la file 🙂", m.message_id);
  // les juges voient les articles du direct : une question sur le sujet du jour n'est pas une demande dangereuse (test n° 10)
  const titres = ((em?.[0]?.dossier?.articles || []) as { titre?: string }[]).map((a) => String(a?.titre || "")).filter(Boolean).slice(0, 6);
  const mod = await moderer(texte, c, e?.id ?? null, "question", titres.length ? "Articles de l'émission : " + titres.map((t) => `« ${t} »`).join(" ; ") + "." : "");
  // jamais de prénom à l'antenne (audit du 07/12/2026) : sur le site il faut cocher « citer mon prénom » ; le nom d'un profil Telegram
  // n'est ni un accord ni un texte modéré. L'animateur dit « un auditeur sur Telegram ».
  const { error } = await db.from("pc_questions").insert({ emission_id: e ? e.id : null, source: "telegram", telegram_id: tid, auteur_email: lien?.[0]?.email || null, auteur_nom: null,
    premium, texte, statut: mod.statut, raison: mod.raison || null, verdicts: mod.verdicts, priorite: premium ? 2 : 1 });
  if (error) return dire(m.chat.id, "Petit souci de notre côté : votre question n'a pas été enregistrée. Réessayez dans un instant.", m.message_id);
  if (mod.raison === "modération indisponible") return dire(m.chat.id, "Nos IA de modération ne répondent pas pour l'instant : votre question n'a pas pu être vérifiée. Réessayez dans quelques minutes.", m.message_id);
  if (mod.statut === "acceptee") return dire(m.chat.id, e ? `✅ Bien reçu : votre question est dans la file du direct${premium ? " (priorité premium)" : ""}. Écoutez : ${SITE}/podcast/?ref=telegram-bot` : `✅ Bien reçu : votre question est gardée pour la prochaine émission${premium ? " (priorité premium)" : ""}.${canal ? "\n\n🔔 Suivez le canal Posthumain : vous serez prévenu quand l'émission commence." : ""}`, m.message_id, canal);
  if (mod.statut === "troll") return dire(m.chat.id, "👀 Le plateau a bien vu votre message…", m.message_id);
  return dire(m.chat.id, "❌ Question écartée : " + (mod.raison || "elle ne passe pas la modération") + ".", m.message_id);
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ ok: false }, 405);
  const attendu = await secret("podcast_telegram_secret");
  const recu = req.headers.get("x-telegram-bot-api-secret-token") || "";
  if (!attendu || attendu.length < 32 || !egal(recu, attendu)) return json({ ok: false }, 401);
  let u: Row = {};
  try { u = JSON.parse((await req.text()).slice(0, 65536) || "{}"); } catch { return json({ ok: true }); }
  waitUntil(traiter(u).catch((e) => console.error("telegram", court(e?.message || e))));
  return json({ ok: true });
});
