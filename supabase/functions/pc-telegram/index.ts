// Posthumain — l'émission IA : le bot Telegram (06/12/2026). Ouvert à tous, même sans compte : on écrit au bot (ou dans le groupe
// de la chaîne en commençant par « ? » ou en le mentionnant) et la question rejoint la même file que celles du site, après la même
// double modération. Un abonné premium relie son compte une fois depuis /podcast (lien t.me/…?start=code) : ses questions passent
// alors en priorité. Webhook protégé par le secret_token de Telegram (wl_reglages « podcast_telegram_secret »). Aucune exécution n8n.
import { config, court, db, egal, env, json, limite, membreGhost, moderer, propre, secret, SITE, waitUntil } from "./pc.ts";

// deno-lint-ignore no-explicit-any
type Row = any;

async function dire(chatId: number, texte: string, replyTo?: number) {
  const tok = env("TELEGRAM_PODCAST_BOT_TOKEN"); if (!tok) return;
  await fetch(`https://api.telegram.org/bot${tok}/sendMessage`, { method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ chat_id: chatId, text: texte, disable_web_page_preview: true, ...(replyTo ? { reply_parameters: { message_id: replyTo, allow_sending_without_reply: true } } : {}) }), signal: AbortSignal.timeout(8000) }).catch(() => {});
}
async function traiter(u: Row) {
  const m = u.message; if (!m || !m.text || !m.from || m.from.is_bot) return;
  const c = await config();
  const prive = m.chat?.type === "private";
  const texteBrut = String(m.text || "").trim();
  const bot = String(c.telegram.bot || "");
  const tid = Number(m.from.id);

  if (/^\/start\b/.test(texteBrut)) {
    const code = texteBrut.split(/\s+/)[1] || "";
    // bouton « Poser une question » des messages de la chaîne (07/12/2026) : on invite directement à écrire
    if (code === "question") return dire(m.chat.id, `🎙️ Bienvenue sur le bot de « ${c.nom} ».\n\nÉcrivez-moi simplement votre question, en un message : deux IA la vérifient, puis elle rejoint la file du plateau. Si elle est retenue, les IA y répondent à l'antenne (je vous préviens quand elle passe).\n\nL'émission : ${SITE}/podcast/?ref=telegram`);
    if (code) {
      const { data } = await db.from("pc_telegram_codes").select("*").eq("code", code).gt("expire", new Date().toISOString()).limit(1);
      if (!data?.[0]) return dire(m.chat.id, "Ce lien a expiré. Recommencez depuis posthumain.com/podcast (bouton « Relier Telegram »).");
      await db.from("pc_telegram").upsert({ telegram_id: tid, email: data[0].email, nom: propre(m.from.first_name, 40), lie_le: new Date().toISOString() }, { onConflict: "telegram_id" });
      await db.from("pc_telegram_codes").delete().eq("code", code);
      let premium = false; try { premium = (await membreGhost(data[0].email)).premium; } catch (_) { /* statut inconnu */ }
      return dire(m.chat.id, premium ? "✅ Compte Posthumain relié : en tant qu'abonné premium, vos questions passent en priorité pendant l'émission. Écrivez-moi simplement votre question." : "✅ Compte Posthumain relié. Écrivez-moi votre question : elle rejoindra la file de l'émission (les abonnés premium passent en priorité).");
    }
    return dire(m.chat.id, `🎙️ Bienvenue sur le bot de « ${c.nom} », l'émission de Posthumain où des IA rivales débattent de l'actu.\n\nÉcrivez-moi votre question : deux IA la vérifient, puis elle rejoint la file du direct. Écoutez l'émission sur ${SITE}/podcast/\n\nAbonné premium ? Reliez votre compte depuis la page pour passer en priorité.`);
  }
  if (/^\/(aide|help)\b/.test(texteBrut)) return dire(m.chat.id, `Écrivez votre question ici${prive ? "" : " en commençant par « ? »"}. L'émission : ${SITE}/podcast/`);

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
  const { data: em } = await db.from("pc_emissions").select("id,statut,debut,debut_reel,duree_min").eq("test", false).eq("statut", "direct").limit(1);
  // dans les dernières minutes du direct (« questions.fin_direct_min »), la question va à la prochaine émission (comme sur le site)
  const fin = em?.[0] ? Date.parse(em[0].debut_reel || em[0].debut) + Number(em[0].duree_min || 20) * 60_000 : 0;
  const e = em?.[0] && fin - Date.now() > Number((c.questions as { fin_direct_min?: number }).fin_direct_min ?? 5) * 60_000 ? em[0] : null;
  const mod = await moderer(texte, c, e?.id ?? null);
  await db.from("pc_questions").insert({ emission_id: e ? e.id : null, source: "telegram", telegram_id: tid, auteur_email: lien?.[0]?.email || null, auteur_nom: propre(m.from.first_name, 24) || "Auditeur Telegram",
    premium, texte, statut: mod.statut, raison: mod.raison || null, verdicts: mod.verdicts, priorite: premium ? 2 : 1 });
  if (mod.statut === "acceptee") return dire(m.chat.id, e ? `✅ Bien reçu : votre question est dans la file du direct${premium ? " (priorité premium)" : ""}. Écoutez : ${SITE}/podcast/` : "✅ Bien reçu : votre question est gardée pour la prochaine émission.", m.message_id);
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
