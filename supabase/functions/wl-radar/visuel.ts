// Writinglab — « 🔁 Refaire le visuel réseaux » (03/12/2026), bouton du Marbre, sur demande uniquement (jamais automatique :
// chaque visuel coûte, Jonathan le relance quand le titre a changé et que ça vaut le coup).
//
// Même chaîne que la branche sociale de l'Usine (n8n uwlkhayj6nCR3AxL, nœuds « Prepare social (Claude) » → « Claude — compose »),
// mais à partir du titre ACTUEL du post Ghost, et sans exécution n8n :
//   1. textes  : Claude + skill social-media-visual (Skills API, version latest, même skill_id que l'Usine) → titre, sous-titre, prompt
//   2. image   : OpenAI images/generations (gpt-image-2.5-flare, 2048x2048, medium, comme l'Usine) → base envoyée dans la Files API
//   3. compose : Claude + skill exécute compose_social.py (texte + logo, 4:5) → téléchargé → téléversé dans Ghost → ligne Social
//      d'Airtable mise à jour (Image, ImageURL). Les légendes ne changent pas.
// Chaque étape tourne dans sa propre invocation (limite de durée des fonctions Supabase) : à la fin d'une étape, la fonction se
// rappelle elle-même (action « visuel_etape », secret TV_ADMIN_SECRET). État dans la table wl_visuels.
// Rien de bloquant : une erreur s'arrête à cette tâche (statut « erreur », raison affichée dans le Marbre), l'ancien visuel reste.
// Pas de photo de référence d'objet réel (l'Usine en a une pour la couverture) : le visuel refait évoque l'objet sans le dessiner.
import type { SupabaseClient } from "npm:@supabase/supabase-js@2.45.4";

declare const EdgeRuntime: { waitUntil(p: Promise<unknown>): void } | undefined;

export type CtxVisuel = {
  db: SupabaseClient;
  env: (k: string) => string;
  ghostToken: () => Promise<string>;
  ghostUrl: () => string;
  air: (path: string, init?: RequestInit) => Promise<any>;
};

const SKILL_SOCIAL = "skill_013nZqDz2t1be7iYh7jTnzmM"; // social-media-visual (même id que l'Usine)
const MODELE = "claude-opus-5-5";
const BETAS_TEXTE = "code-execution-2025-08-25,skills-2025-10-02,server-side-fallback-2026-07-01";
const BETAS_COMPOSE = "code-execution-2025-08-25,skills-2025-10-02,files-api-2025-04-14,server-side-fallback-2026-07-01";
const DELAI_BLOQUE_MIN = 12; // une tâche « en cours » plus vieille est considérée comme morte

// Mêmes consignes que le nœud n8n « Prepare social (Claude) » (03/12/2026) : titre « fait brut » pour les actus,
// accroche « ce que le lecteur y gagne » pour les enquêtes premium, jamais de visage visible (silhouettes sombres).
const HOOK_ACTU = "TITRE DE L'IMAGE (4-9 mots) : un FAIT BRUT et concret, au present, qui ou quoi fait quoi, que quelqu'un qui ne connait ni le sujet ni l'entreprise comprend d'un coup d'oeil et peut repeter tel quel a un ami. Le sujet de la phrase est ce que le lecteur voit dans sa tete (une machine, un geste, une personne, une IA qui fait quelque chose) ; un nom d'entreprise n'y figure que s'il est connu de tous ET qu'il fait partie de la surprise. Pas de formule codee (deux-points, chiffre sans ce qu'il mesure, raccourci entre deux noms de marques, question), pas de generalite (« L'IA va changer X »), pas de jeu de mots : c'est le fait lui-meme qui etonne. Si le titre de l'article est tourne de facon abstraite, reviens au fait qu'il raconte.\nSOUS-TITRE (14 mots au plus) : le detail concret qui rend ce fait encore plus fort ou plus credible (un chiffre avec ce qu'il mesure, qui l'a fait, ce que ca change) ; jamais une question ni une promesse du type « voici… » ou « on vous explique… ».";
const HOOK_PREMIUM = "TITRE DE L'IMAGE (4-9 mots), ENQUETE PREMIUM : ce n'est pas une actu, il n'y a pas de fait du jour a raconter. N'invente jamais une scene presentee comme un fait (« Un salarie fait X ») : ce serait une illustration deguisee en information. Le titre dit, en mots simples et des les premiers mots, ce que le lecteur va pouvoir faire, eviter ou comprendre pour lui-meme, en gardant l'enjeu du titre de l'article (alternative, risque, gain). Pas de question, pas de deux-points, pas de formule codee.\nSOUS-TITRE (14 mots au plus) : ce que l'article livre concretement et qui rend la promesse credible (une methode en N etapes, des outils, un chiffre avec ce qu'il mesure) ; jamais « on vous explique » ni « voici ».";
const SYSTEME = `Tu produis le visuel reseaux sociaux d'un article Posthumain via le skill "social-media-visual" (applique-le). Audience ~80% non-experts : titre et sous-titre comprehensibles en 2 secondes, zero jargon nu.
TYPO : jamais de tiret cadratin dans les textes ; demi-cadratin – rare si necessaire ; aucune abreviation tronquee type « techno », « mecano » : mot complet.
PERSONNES DANS L'IMAGE : si imagePrompt montre une personne (toujours fictive), son visage n'est JAMAIS visible ; prefere une silhouette sombre (contre-jour, ombre, visage dans l'ombre ou hors cadre ; de face, de profil ou de dos selon la scene) : c'est la posture qui raconte. Ecris "dark silhouette, face not visible, fully clothed" dans imagePrompt. Jamais de gros plan de visage.
OBJET REEL : aucune photo de reference n'est jointe ; si l'article porte sur un produit ou un vehicule precis, ne le dessine pas de memoire : evoque-le par une metaphore visuelle.
NE GENERE PAS d'image et N'EXECUTE PAS compose_social.py. Construis UNIQUEMENT les deux textes et le prompt EN de l'image de base.
SORTIE : reponds UNIQUEMENT par un objet JSON valide, sans texte ni balise :
{"imageTitle":"4-9 mots accrocheurs (marque 1-2 mots cles avec [[ ]])","imageSubtitle":"<=14 mots (marque 1-2 mots avec [[ ]])","imagePrompt":"English prompt: one vivid-color central subject upper half, monochrome black #060606 + neon green #00ff77 world, bottom fades to black, square, no text, no watermark"}`;

const txt = (v: unknown, n: number) => String(v ?? "").slice(0, n);
const estPremium = (tags: any[]) => {
  const s = (tags || []).map((t: any) => String(t.slug || t.name || "").toLowerCase());
  return s.includes("premium") && !s.includes("actu-premium");
};

async function maj(c: CtxVisuel, id: number, champs: Record<string, unknown>) {
  await c.db.from("wl_visuels").update({ ...champs, updated_at: new Date().toISOString() }).eq("id", id);
}
async function cout(c: CtxVisuel, qui: string, j: any) {
  try {
    const u = j?.usage || {}, tin = Number(u.input_tokens || 0), tout = Number(u.output_tokens || 0);
    await c.db.from("wl_couts").insert({ membre: qui, usage: "visuel_social", modele: String(j?.model || MODELE), tokens_in: tin, tokens_out: tout, cout_eur: Math.round(((tin * 5 + tout * 25) / 1e6) * 0.92 * 1e5) / 1e5 });
  } catch (_) { /* comptage facultatif */ }
}
async function claude(c: CtxVisuel, betas: string, body: unknown, ms = 140000) {
  const ctl = new AbortController(); const to = setTimeout(() => ctl.abort(), ms);
  try {
    const r = await fetch("https://api.anthropic.com/v1/messages", { method: "POST", signal: ctl.signal,
      headers: { "x-api-key": c.env("ANTHROPIC_API_KEY"), "anthropic-version": "2023-06-01", "content-type": "application/json", "anthropic-beta": betas }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error("Claude " + r.status + " " + txt(j?.error?.message, 160));
    return j;
  } finally { clearTimeout(to); }
}
export function lireJson(j: any) {
  let t = ""; for (const b of (j?.content || [])) if (b && b.type === "text") t += b.text;
  t = t.replace(/```json/gi, "").replace(/```/g, "").trim();
  try { return JSON.parse(t); } catch { const m = t.match(/\{[\s\S]*\}/); if (m) { try { return JSON.parse(m[0]); } catch { /* */ } } }
  return null;
}
// file_id du visuel composé : seulement les fichiers renvoyés par le conteneur (comme « Parse compose » de l'Usine).
export function fichierCompose(j: any) {
  const TYPES = ["bash_code_execution_tool_result", "code_execution_tool_result", "text_editor_code_execution_tool_result"];
  let fid = "";
  for (const it of (j?.content || [])) {
    if (!it || !TYPES.includes(it.type)) continue;
    const cc = it.content, arr = Array.isArray(cc) ? cc : (cc && Array.isArray(cc.content) ? cc.content : []);
    for (const f of arr) if (f && f.file_id) fid = f.file_id;
  }
  return fid;
}
export function consignesTextes(p: { titre: string; extrait: string; angle: string; premium: boolean }) {
  return `Article :\nTitre : ${p.titre}\n${p.angle ? "Angle d'origine du sujet : " + p.angle + "\n" : ""}${p.premium ? HOOK_PREMIUM : HOOK_ACTU}\nResume : ${p.extrait}\n\nProduis le titre, le sous-titre et le prompt de l'image de base selon le skill.`;
}

// Le bouton : vérifie, crée la tâche et lance l'étape 1. essai = visuel fabriqué et téléversé, mais la ligne Social n'est pas touchée.
export async function lancerVisuel(c: CtxVisuel, postId: string, qui: string, essai = false) {
  if (!/^[a-f0-9]{24}$/.test(postId)) return { ok: false, why: "article invalide" };
  if (!c.env("ANTHROPIC_API_KEY") || !c.env("OPENAI_API_KEY")) return { ok: false, why: "clé Anthropic ou OpenAI absente des secrets Supabase" };
  const { data: enc } = await c.db.from("wl_visuels").select("id,updated_at").eq("post_id", postId).eq("statut", "en_cours").order("id", { ascending: false }).limit(1);
  if (enc && enc[0] && Date.now() - Date.parse(enc[0].updated_at) < DELAI_BLOQUE_MIN * 60e3) return { ok: false, why: "un visuel est déjà en cours pour cet article" };
  let social: any = null;
  if (!essai) {
    const r = await c.air("Social?filterByFormula=" + encodeURIComponent(`{GhostPostId}='${postId}'`) + "&maxRecords=1");
    social = (r.records || [])[0] || null;
    if (!social) return { ok: false, why: "pas de ligne Social pour cet article : rien à remplacer" };
  }
  const { data, error } = await c.db.from("wl_visuels").insert({ post_id: postId, social_id: social ? social.id : null, social_statut: social ? txt(social.fields?.Status, 40) : null, essai, par: qui, statut: "en_cours", etape: "textes" }).select("id").single();
  if (error || !data) return { ok: false, why: "tâche non créée : " + txt(error?.message, 120) };
  const p = continuerVisuel(c, data.id);
  if (typeof EdgeRuntime !== "undefined" && EdgeRuntime) EdgeRuntime.waitUntil(p); else p.catch(() => {});
  return { ok: true, id: data.id, programme: social ? /programm/i.test(String(social.fields?.Status || "")) : false };
}

// Relance la fonction pour l'étape suivante (nouvelle invocation = nouvelle durée).
async function etapeSuivante(c: CtxVisuel, id: number) {
  const r = await fetch(c.env("SUPABASE_URL") + "/functions/v1/wl-radar", { method: "POST",
    headers: { "Content-Type": "application/json", "x-tv-secret": c.env("TV_ADMIN_SECRET"), Authorization: "Bearer " + c.env("SUPABASE_SERVICE_ROLE_KEY") },
    body: JSON.stringify({ action: "visuel_etape", id }) }).catch((e) => { throw new Error("relance de l'étape suivante impossible : " + txt((e as Error).message, 80)); });
  if (!r.ok) throw new Error("relance de l'étape suivante refusée (" + r.status + ")");
  await r.body?.cancel().catch(() => {});
}

export async function continuerVisuel(c: CtxVisuel, id: number) {
  const { data: v } = await c.db.from("wl_visuels").select("*").eq("id", id).single();
  if (!v || v.statut !== "en_cours") return;
  try {
    if (v.etape === "textes") {
      const g = await fetch(c.ghostUrl() + "/ghost/api/admin/posts/" + v.post_id + "/?fields=id,title,custom_excerpt,slug&include=tags", { headers: { Authorization: "Ghost " + (await c.ghostToken()), "Accept-Version": "v5.0" } });
      const gj = await g.json().catch(() => ({}));
      const post = gj?.posts?.[0];
      if (!g.ok || !post) throw new Error("article introuvable dans Ghost (" + g.status + ")");
      let angle = "";
      try { const r = await c.air("Radar?filterByFormula=" + encodeURIComponent(`{GhostPostId}='${v.post_id}'`) + "&maxRecords=1&fields%5B%5D=Angle"); angle = txt(r.records?.[0]?.fields?.Angle, 600); } catch (_) { angle = ""; }
      const premium = estPremium(post.tags);
      const j = await claude(c, BETAS_TEXTE, { model: MODELE, max_tokens: 8000, output_config: { effort: "medium" }, fallbacks: [{ model: "claude-opus-4-8", max_tokens: 2000 }],
        container: { skills: [{ type: "custom", skill_id: SKILL_SOCIAL, version: "latest" }] }, tools: [{ type: "code_execution_20250825", name: "code_execution" }],
        system: SYSTEME, messages: [{ role: "user", content: consignesTextes({ titre: post.title || "", extrait: post.custom_excerpt || "", angle, premium }) }] });
      await cout(c, v.par, j);
      const o = lireJson(j);
      if (!o || !o.imageTitle || !o.imagePrompt) throw new Error("textes du visuel illisibles");
      await maj(c, id, { etape: "image", titre: txt(post.title, 300), slug: txt(post.slug, 200), premium, image_title: txt(o.imageTitle, 200), image_subtitle: txt(o.imageSubtitle, 240), image_prompt: txt(o.imagePrompt, 4000) });
      await etapeSuivante(c, id);
      return;
    }
    if (v.etape === "image") {
      const ctl = new AbortController(); const to = setTimeout(() => ctl.abort(), 140000);
      let b64 = "";
      try {
        const r = await fetch("https://api.openai.com/v1/images/generations", { method: "POST", signal: ctl.signal, headers: { Authorization: "Bearer " + c.env("OPENAI_API_KEY"), "Content-Type": "application/json" },
          body: JSON.stringify({ model: "gpt-image-2.5-flare", prompt: v.image_prompt, size: "2048x2048", n: 1, quality: "medium" }) });
        const j = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error("OpenAI " + r.status + " " + txt(j?.error?.message, 160));
        b64 = j?.data?.[0]?.b64_json || "";
      } finally { clearTimeout(to); }
      if (!b64) throw new Error("OpenAI n'a renvoyé aucune image");
      const octets = Uint8Array.from(atob(b64), (ch) => ch.charCodeAt(0));
      const fd = new FormData(); fd.append("file", new Blob([octets], { type: "image/png" }), "social.png");
      const u = await fetch("https://api.anthropic.com/v1/files", { method: "POST", headers: { "x-api-key": c.env("ANTHROPIC_API_KEY"), "anthropic-version": "2023-06-01", "anthropic-beta": "files-api-2025-04-14" }, body: fd });
      const uj = await u.json().catch(() => ({}));
      if (!u.ok || !uj.id) throw new Error("envoi de l'image de base impossible (" + u.status + ")");
      await maj(c, id, { etape: "compose", base_file_id: uj.id });
      await etapeSuivante(c, id);
      return;
    }
    if (v.etape === "compose") {
      const titre = String(v.image_title || "").replace(/"/g, "”"), sous = String(v.image_subtitle || "").replace(/"/g, "”");
      const instr = `Tu disposes du skill "social-media-visual". Une image de BASE carree, SANS texte, est fournie ci-dessous via container_upload (deja chargee dans le conteneur).
TA TACHE : produire le visuel final 4:5 en executant le script du skill (NE regenere AUCUNE image, NE refais PAS de prompt).
1) Localise l'image uploadee dans le conteneur (cherche le fichier image recemment ajoute : ls ~ , /tmp , repertoire courant ; nom probable social.png).
2) Localise le script : /skills/social-media-visual/scripts/compose_social.py (sinon : find /skills -name compose_social.py).
3) Lance : python3 <script> --image <chemin_image> --title "${titre}" --subtitle "${sous}" --out /tmp/social-final.jpg
   (Les [[doubles crochets]] dans title/subtitle sont VOULUS : le script les rend en vert neon. Ne les enleve pas.)
4) Verifie que /tmp/social-final.jpg est cree, copie-le dans $OUTPUT_DIR comme le demande le skill, puis confirme en une phrase.`;
      const j = await claude(c, BETAS_COMPOSE, { model: MODELE, max_tokens: 6000, output_config: { effort: "low" }, fallbacks: [{ model: "claude-opus-4-8", max_tokens: 1500 }],
        container: { skills: [{ type: "custom", skill_id: SKILL_SOCIAL, version: "latest" }] }, tools: [{ type: "code_execution_20250825", name: "code_execution" }],
        messages: [{ role: "user", content: [{ type: "text", text: instr }, { type: "container_upload", file_id: v.base_file_id }] }] });
      await cout(c, v.par, j);
      const fid = fichierCompose(j);
      if (!fid) throw new Error("le script de composition n'a rendu aucun fichier");
      const d = await fetch("https://api.anthropic.com/v1/files/" + fid + "/content", { headers: { "x-api-key": c.env("ANTHROPIC_API_KEY"), "anthropic-version": "2023-06-01", "anthropic-beta": "files-api-2025-04-14" } });
      if (!d.ok) throw new Error("téléchargement du visuel impossible (" + d.status + ")");
      const img = new Uint8Array(await d.arrayBuffer());
      const nom = "social-" + (String(v.slug || "article").slice(0, 60)) + "-refait-" + id + ".jpg";
      const fd = new FormData(); fd.append("file", new Blob([img], { type: "image/jpeg" }), nom); fd.append("purpose", "image");
      const up = await fetch(c.ghostUrl() + "/ghost/api/admin/images/upload/", { method: "POST", headers: { Authorization: "Ghost " + (await c.ghostToken()), "Accept-Version": "v5.0" }, body: fd });
      const upj = await up.json().catch(() => ({}));
      const url = upj?.images?.[0]?.url || "";
      if (!up.ok || !url) throw new Error("téléversement dans Ghost impossible (" + up.status + ")");
      if (!v.essai && v.social_id) {
        await c.air("Social/" + v.social_id, { method: "PATCH", body: JSON.stringify({ fields: { Image: [{ url }], ImageURL: url }, typecast: true }) });
      }
      await maj(c, id, { etape: "fini", statut: "fait", image_url: url });
      return;
    }
    throw new Error("étape inconnue : " + v.etape);
  } catch (e) {
    await maj(c, id, { statut: "erreur", erreur: txt((e as Error)?.message || e, 300) }).catch(() => {});
  }
}

// Dernière tâche de chaque article (pour le Marbre). Une tâche « en cours » trop vieille est montrée en erreur.
export async function etatsVisuels(c: CtxVisuel, ids: string[]) {
  const m = new Map<string, any>();
  if (!ids.length) return m;
  const { data } = await c.db.from("wl_visuels").select("id,post_id,statut,etape,erreur,image_url,image_title,image_subtitle,essai,updated_at").in("post_id", ids).eq("essai", false).order("id", { ascending: false }).limit(60);
  for (const x of (data || [])) {
    if (m.has(x.post_id)) continue;
    const mort = x.statut === "en_cours" && Date.now() - Date.parse(x.updated_at) > DELAI_BLOQUE_MIN * 60e3;
    m.set(x.post_id, { id: x.id, statut: mort ? "erreur" : x.statut, etape: x.etape, erreur: mort ? "la tâche s'est interrompue : relancez" : (x.erreur || ""), image: x.image_url || "", titre: x.image_title || "", sous_titre: x.image_subtitle || "", le: x.updated_at });
  }
  return m;
}
