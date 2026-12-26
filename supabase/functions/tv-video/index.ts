// Posthumain TV — tv-video : arrivée des documentaires exclusifs chez Bunny Stream et cycle de vie.
//
// Appelé par l'usine (n8n) avec l'en-tête  x-tv-secret: <TV_ADMIN_SECRET>  et un corps JSON { action, ... } :
//   create   { video_url, title, excerpt?, description?, body_html?, thumbnail_url?, theme?, series?,
//              publish_at?, exclusive_days?, slug?, ref? }
//            → Bunny va chercher le MP4, une page Ghost réservée aux abonnés est créée en brouillon,
//              puis publiée automatiquement quand Bunny a fini l'encodage (webhook + rattrapage toutes les 10 min).
//            hold: true (11/12/2026, Jonathan : le docu antibiotiques s'est publié sans son accord) → la page reste
//              en brouillon après l'encodage (statut « ready ») ; la réponse donne un release_code à usage unique.
//   status   { guid? | key? | ref? }          → état d'un docu (ou des 20 derniers)
//   due      { days_ahead? }                  → exclusivités arrivées (ou arrivant) au bout de leurs 3 mois
//   promote  { guid, youtube_id, keep_bunny? } → bascule YouTube : page Ghost publique avec la vidéo YouTube,
//              étiquette #posthumain-tv retirée, vidéo supprimée de Bunny ; le catalogue /tv suit tout seul.
//   youtube_copy { job, asset_id|null, size?, run? } → (20/12/2026, jeton OIDC de GitHub Actions, pas de x-tv-secret)
//              copie de moins de 1 Gio pour YouTube (limite de Postiz), prise par youtube_due à la place de la maîtresse.
//   youtube_due  {}                          → (18/12/2026) le docu à envoyer sur YouTube maintenant (réservé : un seul
//              envoi même si deux exécutions tombent ensemble) + ceux envoyés dont on attend l'identifiant YouTube.
//              Réglage Videolab « Avant-première Posthumain TV » (formats.tv_avant_premiere, activé par défaut) :
//              activé = après exclusive_until (90 j) ; coupé = 5 min après la mise en ligne sur Posthumain TV.
//   youtube_note { sent?: { key, ok, error? }, found?: [{ key, youtube_id }], rotate?, garder? }
//              → note l'envoi / l'identifiant YouTube trouvé, puis fait la rotation si rotate.
//   rotate   { garder? (20) }                 → FIFO : au-delà des `garder` docus les plus récents encore sur Posthumain TV,
//              le plus ancien DÉJÀ SUR YOUTUBE (youtube_id noté) passe sur YouTube (même page Ghost, vidéo YouTube),
//              sa vidéo Bunny est gardée 7 jours puis supprimée. Sans youtube_id : jamais touché.
//            Règle : sur posthumain.com un docu n'apparaît qu'une fois ; la vidéo YouTube ne s'affiche qu'à la rotation.
// Sans secret :
//   release  { ref, code }                    → ✅ de Jonathan sur Telegram : publie la page retenue (code à usage unique)
//   replace  { ref, code, video_url, body_html? } → (20/12/2026) nouveau rendu du même docu : nouvelle vidéo Bunny sur la
//              même page, l'ancienne supprimée une fois la nouvelle encodée (code = release_code, posé par create ou en SQL)
//   retire   { ref, code }                    → (20/12/2026) docu remplacé par une autre ligne : page en brouillon, Bunny à J+7
//   sync                                      → fait avancer les docus en cours (appelé par pg_cron)
//   POST ?hook=bunny                          → webhook Bunny (signature vérifiée si BUNNY_STREAM_READONLY_KEY)
// L'état de Bunny est toujours relu par l'API avant d'agir : un faux webhook ne peut rien publier de travers.
import { createClient } from "npm:@supabase/supabase-js@2.45.4";
import {
  bunny, bunnyConfig, env, ghost, ghostUploadImage, githubRenderOk, hmacHex, json, safeEqual, sleep,
  exclusiveLexical, promotedLexical, THEMES, SERIES, EXCLUSIVE_TAG, LONG_TAG, VideoRow,
} from "./shared.ts";

const db = createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), { auth: { persistSession: false } });
const DAY = 86_400_000;

function str(v: unknown, max: number): string {
  return typeof v === "string" ? v.trim().slice(0, max) : "";
}
function httpsUrl(v: unknown): string {
  const s = str(v, 2000);
  try { return new URL(s).protocol === "https:" ? s : ""; } catch { return ""; }
}

async function update(key: string, patch: Partial<VideoRow> & Record<string, unknown>) {
  const { error } = await db.from("tv_videos").update({ ...patch, updated_at: new Date().toISOString() }).eq("key", key);
  if (error) throw new Error(`db_update: ${error.message}`);
}
async function rowBy(col: string, val: string): Promise<VideoRow | null> {
  const { data } = await db.from("tv_videos").select("*").eq(col, val).maybeSingle();
  return (data as VideoRow) || null;
}
function publicRow(r: VideoRow) {
  return {
    key: r.key, ref: r.ref, guid: r.bunny_guid, status: r.status, title: r.title, duration: r.duration,
    ghost_post_id: r.ghost_post_id, ghost_url: r.ghost_url,
    tv_url: r.bunny_guid ? `https://posthumain.com/tv/?v=bn-${r.bunny_guid}` : null,
    publish_at: r.publish_at, published_at: r.published_at, exclusive_until: r.exclusive_until,
    youtube_id: r.youtube_id, error: (r as any).error || null,
  };
}

// Bunny ne renvoie pas le GUID quand il va chercher une URL : on le retrouve par la marque [clé] du titre.
async function findGuid(key: string): Promise<string | null> {
  const list = await bunny(`/videos?page=1&itemsPerPage=100&orderBy=date`);
  const hit = (list?.items || []).find((v: any) => typeof v?.title === "string" && v.title.includes(`[${key}]`));
  return hit?.guid || null;
}

async function ensureGhostDraft(row: VideoRow): Promise<VideoRow> {
  if (row.ghost_post_id || !row.bunny_guid) return row;
  const post: Record<string, unknown> = {
    title: row.title,
    status: "draft",
    visibility: "paid",
    lexical: exclusiveLexical(row),
    custom_excerpt: row.excerpt ? row.excerpt.slice(0, 300) : null,
    feature_image: row.feature_image || null,
    tags: [{ name: "Vidéos" }, { name: LONG_TAG }, { name: EXCLUSIVE_TAG }],
  };
  if (row.slug) post.slug = row.slug;
  const out = await ghost("/posts/", { method: "POST", body: JSON.stringify({ posts: [post] }) });
  const p = out?.posts?.[0];
  if (!p?.id) throw new Error("ghost_create_failed");
  await update(row.key, { ghost_post_id: p.id, ghost_url: p.url || null });
  return { ...row, ghost_post_id: p.id, ghost_url: p.url || null };
}

async function finalize(row: VideoRow, length: number) {
  const now = Date.now();
  // Retenue (hold) : page Ghost laissée en brouillon jusqu'au ✅ de Jonathan (action release)
  if ((row as any).hold) {
    const held: VideoRow = { ...row, duration: length };
    const cur0 = (await ghost(`/posts/${row.ghost_post_id}/?fields=id,updated_at,status`))?.posts?.[0];
    if (!cur0) throw new Error("ghost_post_missing");
    if (cur0.status !== "published") {
      await ghost(`/posts/${row.ghost_post_id}/`, {
        method: "PUT",
        body: JSON.stringify({ posts: [{ updated_at: cur0.updated_at, lexical: exclusiveLexical(held), status: "draft" }] }),
      });
    }
    await update(row.key, { status: "ready", duration: length, error: null });
    await purgeReplaced(row);
    return;
  }
  const at = row.publish_at && new Date(row.publish_at).getTime() > now + 60_000 ? new Date(row.publish_at) : new Date(now);
  const until = new Date(at.getTime() + (row.exclusive_days || 90) * DAY).toISOString();
  const ready: VideoRow = { ...row, duration: length, exclusive_until: until };
  const cur = (await ghost(`/posts/${row.ghost_post_id}/?fields=id,updated_at,status`))?.posts?.[0];
  if (!cur) throw new Error("ghost_post_missing");
  const scheduled = at.getTime() > now + 60_000;
  const out = await ghost(`/posts/${row.ghost_post_id}/`, {
    method: "PUT",
    body: JSON.stringify({ posts: [{
      updated_at: cur.updated_at,
      lexical: exclusiveLexical(ready),
      status: cur.status === "published" ? "published" : scheduled ? "scheduled" : "published",
      published_at: at.toISOString(),
    }] }),
  });
  const p = out?.posts?.[0];
  // Miniature Bunny = image de la page (sinon Bunny prend une image au hasard dans la vidéo)
  if (row.feature_image && row.bunny_guid) {
    try {
      await bunny(`/videos/${row.bunny_guid}/thumbnail?thumbnailUrl=${encodeURIComponent(row.feature_image)}`, { method: "POST" });
    } catch (e) { console.warn("thumbnail", String(e)); }
  }
  await update(row.key, {
    status: "live", duration: length, exclusive_until: until, published_at: at.toISOString(),
    ghost_url: p?.url || row.ghost_url, error: null,
  });
  await purgeReplaced(row);
}

// Ancienne vidéo Bunny d'un docu remplacé (action replace) : supprimée une fois la nouvelle encodée et posée sur la page.
async function purgeReplaced(row: VideoRow) {
  const old = (row as any).replaced_guid as string | null;
  if (!old || old === row.bunny_guid) return;
  try { await bunny(`/videos/${old}`, { method: "DELETE" }); }
  catch (e) { if (!String(e).includes(" 404 ")) { console.warn("purge", String(e)); return; } }
  await update(row.key, { replaced_guid: null });
}

// Fait avancer un docu d'une étape : GUID → page brouillon → encodage terminé → publication.
async function advance(row: VideoRow): Promise<string> {
  try {
    if (!row.bunny_guid) {
      const guid = await findGuid(row.key);
      if (!guid) {
        // depuis l'envoi à Bunny (create, ou replace qui remet la ligne en « fetching » : updated_at)
        const t0 = Math.max(new Date(row.created_at).getTime(), new Date((row as any).updated_at || row.created_at).getTime());
        if (Date.now() - t0 > 3 * 3600_000) {
          await update(row.key, { status: "error", error: "Bunny n'a jamais reçu la vidéo (URL source inaccessible ?)" });
          return "error";
        }
        return "fetching";
      }
      await update(row.key, { bunny_guid: guid, bunny_library_id: bunnyConfig().lib, status: "encoding" });
      row = { ...row, bunny_guid: guid, bunny_library_id: bunnyConfig().lib, status: "encoding" };
    }
    row = await ensureGhostDraft(row);
    const v = await bunny(`/videos/${row.bunny_guid}`);
    if (v?.status === 4 && Number(v.length) > 0) {
      await finalize(row, Math.round(Number(v.length)));
      return (row as any).hold ? "ready" : "live";
    }
    if (v?.status === 5 || v?.status === 6) {
      await update(row.key, { status: "error", error: `Encodage Bunny en échec (statut ${v.status})` });
      return "error";
    }
    await update(row.key, { status: "encoding", encode_progress: Number(v?.encodeProgress) || 0 });
    return "encoding";
  } catch (e) {
    await update(row.key, { attempts: (row.attempts || 0) + 1, error: String(e).slice(0, 500) }).catch(() => {});
    return "retry";
  }
}

async function runSync() {
  const { data } = await db.from("tv_videos").select("*").in("status", ["fetching", "encoding"])
    .lt("attempts", 50).order("created_at", { ascending: true }).limit(10);
  const res: Record<string, string> = {};
  for (const r of (data || []) as VideoRow[]) res[r.key] = await advance(r);
  return res;
}

// ---------------------------------------------------------------------------
async function actionCreate(b: any) {
  const title = str(b.title, 180);
  const video_url = httpsUrl(b.video_url);
  if (!title || !video_url) return json({ error: "title_et_video_url_https_requis" }, 400);
  const ref = str(b.ref, 120) || null;
  if (ref) {
    const existing = await rowBy("ref", ref);
    if (existing) return json({ ok: true, duplicate: true, video: publicRow(existing), release_code: (existing as any).release_code || null });
  }
  const { lib } = bunnyConfig();
  if (!lib) return json({ error: "bunny_not_configured" }, 503);
  const days = Number.isFinite(Number(b.exclusive_days)) ? Math.min(365, Math.max(1, Math.round(Number(b.exclusive_days)))) : 90;
  let publishAt: string | null = null;
  if (b.publish_at) {
    const t = new Date(String(b.publish_at));
    if (isNaN(t.getTime())) return json({ error: "publish_at_invalide" }, 400);
    publishAt = t.toISOString();
  }
  const key = "ph" + crypto.randomUUID().replace(/-/g, "").slice(0, 10);
  const hold = b.hold === true;
  const release_code = hold ? crypto.randomUUID().replace(/-/g, "") : null;
  const row: Partial<VideoRow> & Record<string, unknown> = {
    key, ref, status: "fetching", title, hold, release_code,
    slug: str(b.slug, 180).toLowerCase().replace(/[^a-z0-9-]/g, "") || null,
    excerpt: str(b.excerpt, 300) || null,
    description: str(b.description, 8000) || null,
    body_html: typeof b.body_html === "string" ? b.body_html.slice(0, 200_000) : null,
    source_url: video_url,
    thumbnail_url: httpsUrl(b.thumbnail_url) || null,
    theme: THEMES.includes(b.theme) ? b.theme : "ia",
    series: SERIES.includes(b.series) ? b.series : "",
    exclusive_days: days,
    publish_at: publishAt,
    bunny_library_id: lib,
  };
  // Couverture : copiée dans Ghost tout de suite (les liens de l'usine peuvent expirer)
  if (row.thumbnail_url) {
    try { row.feature_image = await ghostUploadImage(row.thumbnail_url as string, `posthumain-tv-${key}`); }
    catch (e) { row.feature_image = row.thumbnail_url; console.warn("cover", String(e)); }
  }
  const { error } = await db.from("tv_videos").insert(row);
  if (error) return json({ error: `db_insert: ${error.message}` }, 500);

  try {
    const r = await bunny(`/videos/fetch`, { method: "POST", body: JSON.stringify({ url: video_url, title: `${title} [${key}]` }) });
    if (r && r.success === false) throw new Error(r.message || "fetch_refused");
  } catch (e) {
    await update(key, { status: "error", error: `Bunny fetch: ${String(e).slice(0, 400)}` });
    return json({ error: "bunny_fetch_failed", detail: String(e).slice(0, 400), key }, 502);
  }
  // Le GUID apparaît en général en quelques secondes ; sinon la synchro le retrouvera.
  let state = "fetching";
  for (let i = 0; i < 4 && state === "fetching"; i++) {
    await sleep(1500);
    state = await advance((await rowBy("key", key))!);
  }
  return json({ ok: true, video: publicRow((await rowBy("key", key))!), release_code });
}

// ✅ de Jonathan : libère une page retenue (hold), publiée à sa date si elle est à venir, sinon tout de suite. Code à usage unique donné par create.
async function actionRelease(b: any) {
  const ref = str(b.ref, 120), code = str(b.code, 64);
  if (!ref || !code) return json({ error: "ref_et_code_requis" }, 400);
  const row = await rowBy("ref", ref);
  if (!row) return json({ error: "inconnu" }, 404);
  const rc = String((row as any).release_code || "");
  if (!(row as any).hold) return json({ ok: true, already: true, video: publicRow(row) });
  if (!rc || !safeEqual(code, rc)) return json({ error: "unauthorized" }, 401);
  // Date de sortie à venir (docu rendu en avance, 26/12/2026) : la page est programmée à cette date ; passée : tout de suite.
  const quand = row.publish_at && new Date(row.publish_at).getTime() > Date.now() + 60_000 ? row.publish_at : null;
  await update(row.key, { hold: false, release_code: null, publish_at: quand });
  const fresh = { ...(await rowBy("key", row.key))!, hold: false, publish_at: quand } as VideoRow;
  if (fresh.status === "ready") {
    await finalize(fresh, fresh.duration || 0);
  } else if (fresh.status === "fetching" || fresh.status === "encoding") {
    await advance(fresh); // encodage pas fini : la synchro publiera à la fin (plus de retenue)
  }
  return json({ ok: true, video: publicRow((await rowBy("key", row.key))!) });
}

// Code à usage unique (release_code) : posé par create (docu retenu) ou à la main en SQL par l'atelier pour une
// opération précise. Sans lui, replace et retire ne font rien.
async function rowByCode(b: any): Promise<VideoRow | Response> {
  const ref = str(b.ref, 120), code = str(b.code, 64);
  if (!ref || !code) return json({ error: "ref_et_code_requis" }, 400);
  const row = await rowBy("ref", ref);
  if (!row) return json({ error: "inconnu" }, 404);
  const rc = String((row as any).release_code || "");
  if (!rc || !safeEqual(code, rc)) return json({ error: "unauthorized" }, 401);
  return row;
}

// 20/12/2026 (Jonathan : « tout remplacer » par la version corrigée) : un nouveau rendu du même docu remplace la vidéo
// d'une ligne existante (create refuse un 2e envoi du même ref). Même page Ghost ; l'ancienne vidéo Bunny reste en ligne
// jusqu'à ce que la nouvelle soit encodée et posée sur la page (purgeReplaced). Le code reste valable (release après).
async function actionReplace(b: any) {
  const got = await rowByCode(b);
  if (got instanceof Response) return got;
  let row = got;
  const video_url = httpsUrl(b.video_url);
  if (!video_url) return json({ error: "video_url_https_requis" }, 400);
  if (!["live", "ready", "encoding", "fetching", "error"].includes(row.status)) return json({ error: `statut_${row.status}` }, 409);
  const old = row.bunny_guid;
  if (old) { // l'ancienne vidéo perd la marque [clé] : findGuid ne trouvera que la nouvelle
    try { await bunny(`/videos/${old}`, { method: "POST", body: JSON.stringify({ title: `${row.title} (remplacée)` }) }); }
    catch (e) { return json({ error: "bunny_rename_failed", detail: String(e).slice(0, 300) }, 502); }
  }
  const patch: Record<string, unknown> = {
    source_url: video_url, bunny_guid: null, replaced_guid: old || (row as any).replaced_guid || null,
    status: "fetching", attempts: 0, error: null, encode_progress: 0, duration: null,
  };
  if (typeof b.body_html === "string" && b.body_html.trim()) patch.body_html = b.body_html.slice(0, 200_000);
  // Nouvelle couverture (les liens de l'usine meurent quand la release est refaite) : copiée dans Ghost, posée sur la page
  const thumb = httpsUrl(b.thumbnail_url);
  if (thumb) {
    let img = thumb;
    try { img = await ghostUploadImage(thumb, `posthumain-tv-${row.key}-${Date.now()}`); }
    catch (e) { console.warn("cover", String(e)); }
    patch.thumbnail_url = thumb; patch.feature_image = img;
    if (row.ghost_post_id && img !== thumb) {
      try {
        const cur = (await ghost(`/posts/${row.ghost_post_id}/?fields=id,updated_at`))?.posts?.[0];
        if (cur) await ghost(`/posts/${row.ghost_post_id}/`, { method: "PUT", body: JSON.stringify({ posts: [{ updated_at: cur.updated_at, feature_image: img }] }) });
      } catch (e) { console.warn("cover page", String(e)); }
    }
  }
  await update(row.key, patch);
  try {
    const r = await bunny(`/videos/fetch`, { method: "POST", body: JSON.stringify({ url: video_url, title: `${row.title} [${row.key}]` }) });
    if (r && r.success === false) throw new Error(r.message || "fetch_refused");
  } catch (e) {
    await update(row.key, { status: "error", error: `Bunny fetch: ${String(e).slice(0, 400)}` });
    return json({ error: "bunny_fetch_failed", detail: String(e).slice(0, 400) }, 502);
  }
  row = (await rowBy("key", row.key))!;
  return json({ ok: true, video: publicRow(row) });
}

// Retrait d'un docu (remplacé par une autre ligne) : page Ghost repassée en brouillon, sort du catalogue /tv,
// vidéo Bunny supprimée dans 7 jours par rotate (le MP4 reste dans la release GitHub). Le code est consommé.
async function actionRetire(b: any) {
  const got = await rowByCode(b);
  if (got instanceof Response) return got;
  const row = got;
  if (row.ghost_post_id) {
    const cur = (await ghost(`/posts/${row.ghost_post_id}/?fields=id,updated_at,status`))?.posts?.[0];
    if (cur && cur.status !== "draft") {
      await ghost(`/posts/${row.ghost_post_id}/`, { method: "PUT", body: JSON.stringify({ posts: [{ updated_at: cur.updated_at, status: "draft" }] }) });
    }
  }
  await update(row.key, {
    status: "retired", release_code: null, hold: false, youtube_claimed_at: null,
    bunny_delete_after: new Date(Date.now() + 7 * DAY).toISOString(),
  });
  return json({ ok: true, video: publicRow((await rowBy("key", row.key))!) });
}

// Page Ghost passée sur la vidéo YouTube (publique, sans l'étiquette d'exclusivité). Bunny supprimé sauf keepBunny.
async function promoteRow(row: VideoRow, yt: string, keepBunny: boolean, extra: Record<string, unknown> = {}) {
  if (!row.ghost_post_id) throw new Error("pas_de_page_ghost");
  const cur = (await ghost(`/posts/${row.ghost_post_id}/?include=tags&fields=id,updated_at`))?.posts?.[0];
  if (!cur) throw new Error("page_ghost_introuvable");
  const tags = (cur.tags || []).filter((t: any) => t.name !== EXCLUSIVE_TAG).map((t: any) => ({ id: t.id }));
  await ghost(`/posts/${row.ghost_post_id}/`, {
    method: "PUT",
    body: JSON.stringify({ posts: [{ updated_at: cur.updated_at, lexical: promotedLexical(row, yt), visibility: "public", tags }] }),
  });
  let bunnyDeleted = false;
  if (!keepBunny && row.bunny_guid) {
    try { await bunny(`/videos/${row.bunny_guid}`, { method: "DELETE" }); bunnyDeleted = true; }
    catch (e) { console.warn("bunny delete", String(e)); }
  }
  await update(row.key, {
    status: "promoted", youtube_id: yt, promoted_at: new Date().toISOString(), error: null,
    ...(bunnyDeleted ? { bunny_deleted_at: new Date().toISOString() } : {}), ...extra,
  });
  return bunnyDeleted;
}

async function actionPromote(b: any) {
  const guid = str(b.guid, 64).replace(/^bn-/, "");
  const yt = str(b.youtube_id, 11);
  if (!guid || !/^[A-Za-z0-9_-]{11}$/.test(yt)) return json({ error: "guid_et_youtube_id_requis" }, 400);
  const row = await rowBy("bunny_guid", guid);
  if (!row) return json({ error: "inconnu" }, 404);
  if (row.status === "promoted") return json({ ok: true, already: true, video: publicRow(row) });
  if (!row.ghost_post_id) return json({ error: "pas_de_page_ghost" }, 409);
  let bunnyDeleted = false;
  try { bunnyDeleted = await promoteRow(row, yt, !!b.keep_bunny); }
  catch (e) { if (String(e).includes("page_ghost_introuvable")) return json({ error: "page_ghost_introuvable" }, 404); throw e; }
  return json({ ok: true, bunny_deleted: bunnyDeleted, video: publicRow((await rowBy("key", row.key))!) });
}

// ---------------------------------------------------------------------------
// Envoi sur YouTube et rotation FIFO (Jonathan, 18/12/2026 23:40). L'usine (n8n) fait l'envoi par Postiz.
const YT_RE = /^[A-Za-z0-9_-]{11}$/;
const GARDER = 20, BUNNY_SURSIS_J = 7, YT_ESSAIS = 3;

async function avantPremiere(): Promise<boolean> {
  const { data } = await db.from("vl_reglages").select("valeur").eq("cle", "formats").maybeSingle();
  const v = (data as any)?.valeur?.tv_avant_premiere;
  return typeof v === "boolean" ? v : true; // absent ou illisible : avant-première (comportement prévu depuis le début)
}

// Copie YouTube (20/12/2026) : Postiz refuse toute vidéo de plus de 1 Gio. La vidéo maîtresse d'un docu (15 Mbit/s, 1,6 Go
// pour 14 min) reste celle de Bunny ; le rendu fabrique une copie de moins de 1 Gio, la range dans la même release et la
// déclare ici (youtube_copy, jeton OIDC de GitHub Actions). L'envoi YouTube prend alors cette copie : même adresse
// (lien vidéo de n8n), seul l'identifiant de l'asset change. Sans copie (vidéo assez petite) : la vidéo maîtresse.
async function sourceYoutube(r: any): Promise<string> {
  const src = String(r.source_url || "");
  const job = String(r.ref || "").replace(/^(docu|long)-/, "");
  if (!job || !/[?&]asset=\d+/.test(src)) return src;
  const { data } = await db.from("tv_youtube_copies").select("asset_id").eq("job", job).maybeSingle();
  const id = (data as any)?.asset_id;
  return id ? src.replace(/([?&]asset=)\d+/, `$1${id}`) : src;
}

async function actionYoutubeCopy(b: any) {
  const job = str(b.job, 120).replace(/-+$/, "");
  if (!/^[a-z0-9][a-z0-9-]{5,119}$/.test(job)) return json({ error: "job_invalide" }, 400);
  const asset = b.asset_id == null || b.asset_id === "" ? null : Number(b.asset_id);
  if (asset !== null && !(Number.isSafeInteger(asset) && asset > 0)) return json({ error: "asset_invalide" }, 400);
  if (asset === null) {
    await db.from("tv_youtube_copies").delete().eq("job", job);
    return json({ ok: true, job, copie: null });
  }
  const size = Number(b.size) || null;
  const { error } = await db.from("tv_youtube_copies").upsert({ job, asset_id: asset, size, run: str(b.run, 300) || null, updated_at: new Date().toISOString() });
  if (error) return json({ error: "db", detail: error.message }, 500);
  return json({ ok: true, job, copie: asset });
}

async function actionYoutubeDue(_b: any) {
  const ap = await avantPremiere();
  const now = Date.now(), nowIso = new Date(now).toISOString();
  let q = db.from("tv_videos").select("*").eq("status", "live").eq("hold", false)
    .is("youtube_id", null).is("youtube_sent_at", null).lt("youtube_attempts", YT_ESSAIS)
    .not("source_url", "is", null).lte("published_at", new Date(now - 5 * 60_000).toISOString());
  if (ap) q = q.lte("exclusive_until", nowIso);
  const { data: cands } = await q.order("published_at", { ascending: true }).limit(5);
  let envoyer: any = null;
  for (const r of (cands || []) as any[]) {
    // réservation atomique : une seule exécution l'envoie (30 min de verrou)
    const { data: got } = await db.from("tv_videos")
      .update({ youtube_claimed_at: nowIso, updated_at: nowIso }).eq("key", r.key)
      .or(`youtube_claimed_at.is.null,youtube_claimed_at.lt.${new Date(now - 30 * 60_000).toISOString()}`)
      .is("youtube_sent_at", null).select("key");
    if (got && got.length) {
      envoyer = {
        key: r.key, title: r.title, excerpt: r.excerpt, description: r.description, theme: r.theme, series: r.series,
        source_url: await sourceYoutube(r), feature_image: r.feature_image, thumbnail_url: r.thumbnail_url, ghost_url: r.ghost_url,
        duration: r.duration, published_at: r.published_at,
      };
      break;
    }
  }
  const { data: att } = await db.from("tv_videos").select("key,title,youtube_sent_at").not("youtube_sent_at", "is", null)
    .is("youtube_id", null).gte("youtube_sent_at", new Date(now - 14 * DAY).toISOString()).order("youtube_sent_at");
  return json({ ok: true, avant_premiere: ap, garder: GARDER, envoyer, verifier: att || [] });
}

async function rotate(garder: number) {
  const lignes: string[] = [];
  const nowIso = new Date().toISOString();
  const { data: live } = await db.from("tv_videos").select("*").eq("status", "live").eq("hold", false)
    .lte("published_at", nowIso).order("published_at", { ascending: false });
  const trop = ((live || []) as VideoRow[]).slice(garder);
  let n = 0;
  for (const r of trop.reverse()) { // le plus ancien d'abord
    if (n >= 3) break;
    if (!r.youtube_id || !YT_RE.test(r.youtube_id)) continue; // pas encore vérifié sur YouTube : il reste sur Posthumain TV
    try {
      await promoteRow(r, r.youtube_id, true, { bunny_delete_after: new Date(Date.now() + BUNNY_SURSIS_J * DAY).toISOString() });
      lignes.push(`📼 « ${r.title} » : retiré de Posthumain TV, la page montre maintenant la vidéo YouTube (Bunny supprimé dans ${BUNNY_SURSIS_J} jours).`);
      n++;
    } catch (e) { lignes.push(`⚠️ Rotation « ${r.title} » : ${String(e).slice(0, 160)}`); }
  }
  const { data: del } = await db.from("tv_videos").select("*").in("status", ["promoted", "retired"]).is("bunny_deleted_at", null)
    .not("bunny_delete_after", "is", null).lte("bunny_delete_after", nowIso).limit(5);
  for (const r of (del || []) as VideoRow[]) {
    try {
      if (r.bunny_guid) await bunny(`/videos/${r.bunny_guid}`, { method: "DELETE" });
      await update(r.key, { bunny_deleted_at: new Date().toISOString() });
      lignes.push(r.status === "retired" ? `🗑️ « ${r.title} » (version remplacée) : vidéo supprimée de Bunny.` : `🗑️ « ${r.title} » : vidéo supprimée de Bunny (elle reste sur YouTube).`);
    } catch (e) { lignes.push(`⚠️ Suppression Bunny « ${r.title} » : ${String(e).slice(0, 160)}`); }
  }
  return { encore_sur_tv: (live || []).length - n, lignes };
}

async function actionYoutubeNote(b: any) {
  const lignes: string[] = [];
  const s = b.sent;
  if (s && typeof s === "object" && str(s.key, 40)) {
    const r = await rowBy("key", str(s.key, 40));
    if (r) {
      if (s.ok === true) {
        await update(r.key, { youtube_sent_at: new Date().toISOString(), youtube_error: null, youtube_claimed_at: null });
        lignes.push(`📤 « ${r.title} » envoyé sur YouTube (Postiz). La page posthumain.com garde la vidéo Posthumain TV.`);
      } else {
        const att = ((r as any).youtube_attempts || 0) + 1;
        await update(r.key, { youtube_attempts: att, youtube_error: str(s.error, 500) || "échec", youtube_claimed_at: null });
        lignes.push(`⚠️ Envoi YouTube de « ${r.title} » raté (essai ${att}/${YT_ESSAIS}) : ${str(s.error, 200)}`);
      }
    }
  }
  for (const f of Array.isArray(b.found) ? b.found.slice(0, 20) : []) {
    const key = str(f?.key, 40), yt = str(f?.youtube_id, 11);
    if (!key || !YT_RE.test(yt)) continue;
    const r = await rowBy("key", key);
    if (r && !r.youtube_id) {
      await update(key, { youtube_id: yt });
      lignes.push(`✅ « ${r.title} » est sur YouTube : https://youtu.be/${yt}`);
    }
  }
  let rot = null;
  if (b.rotate) {
    const g = Number.isFinite(Number(b.garder)) ? Math.max(5, Math.min(100, Math.round(Number(b.garder)))) : GARDER;
    rot = await rotate(g);
    lignes.push(...rot.lignes);
  }
  return json({ ok: true, lignes, encore_sur_tv: rot?.encore_sur_tv ?? null });
}

async function actionDue(b: any) {
  const ahead = Math.max(0, Math.min(60, Number(b.days_ahead) || 0));
  const { data } = await db.from("tv_videos").select("*").eq("status", "live")
    .lte("exclusive_until", new Date(Date.now() + ahead * DAY).toISOString()).order("exclusive_until");
  return json({
    ok: true,
    videos: ((data || []) as VideoRow[]).map((r) => ({
      ...publicRow(r), excerpt: r.excerpt, description: r.description, theme: r.theme, series: r.series,
      source_url: r.source_url, feature_image: r.feature_image,
    })),
  });
}

async function actionStatus(b: any) {
  const guid = str(b.guid, 64).replace(/^bn-/, ""), key = str(b.key, 40), ref = str(b.ref, 120);
  const r = guid ? await rowBy("bunny_guid", guid) : key ? await rowBy("key", key) : ref ? await rowBy("ref", ref) : null;
  if (guid || key || ref) return r ? json({ ok: true, video: publicRow(r) }) : json({ error: "inconnu" }, 404);
  const { data } = await db.from("tv_videos").select("*").order("created_at", { ascending: false }).limit(20);
  return json({ ok: true, videos: ((data || []) as VideoRow[]).map(publicRow) });
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  const url = new URL(req.url);
  const raw = await req.text();
  if (raw.length > 400_000) return json({ error: "too_large" }, 413);

  // Webhook Bunny : simple signal, on relit l'état chez Bunny avant d'agir
  if (url.searchParams.get("hook") === "bunny") {
    const ro = bunnyConfig().readOnlyKey;
    if (ro) {
      const sig = (req.headers.get("x-bunnystream-signature") || "").toLowerCase();
      if (!safeEqual(await hmacHex(ro, raw), sig)) return json({ error: "bad_signature" }, 401);
    }
    return json({ ok: true, sync: await runSync() });
  }

  let b: any;
  try { b = JSON.parse(raw || "{}"); } catch { return json({ error: "bad_json" }, 400); }
  if (b?.action === "sync") return json({ ok: true, sync: await runSync() });
  if (b?.action === "release") {
    try { return await actionRelease(b); } catch (e) { return json({ error: "internal", detail: String(e).slice(0, 500) }, 500); }
  }
  if (b?.action === "youtube_copy") {
    if (!(await githubRenderOk(req))) return json({ error: "unauthorized" }, 401);
    try { return await actionYoutubeCopy(b); } catch (e) { return json({ error: "internal", detail: String(e).slice(0, 500) }, 500); }
  }
  if (b?.action === "replace" || b?.action === "retire") {
    try { return b.action === "replace" ? await actionReplace(b) : await actionRetire(b); }
    catch (e) { return json({ error: "internal", detail: String(e).slice(0, 500) }, 500); }
  }

  const secret = env("TV_ADMIN_SECRET");
  if (!secret || !safeEqual(req.headers.get("x-tv-secret") || "", secret)) return json({ error: "unauthorized" }, 401);
  try {
    switch (b?.action) {
      case "create": return await actionCreate(b);
      case "promote": return await actionPromote(b);
      case "due": return await actionDue(b);
      case "status": return await actionStatus(b);
      case "youtube_due": return await actionYoutubeDue(b);
      case "youtube_note": return await actionYoutubeNote(b);
      case "rotate": {
        const g = Number.isFinite(Number(b.garder)) ? Math.max(5, Math.min(100, Math.round(Number(b.garder)))) : GARDER;
        return json({ ok: true, ...(await rotate(g)) });
      }
      default: return json({ error: "action_inconnue", actions: ["create", "status", "due", "promote", "youtube_due", "youtube_note", "rotate", "sync", "release", "replace", "retire", "youtube_copy"] }, 400);
    }
  } catch (e) {
    return json({ error: "internal", detail: String(e).slice(0, 500) }, 500);
  }
});
