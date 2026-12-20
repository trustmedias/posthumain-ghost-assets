// Writinglab — wl-revision : 🎬 Révision vidéo (20/12/2026, Jonathan : « ma rédactrice voit le dernier rendu du documentaire, met sur
// pause, choisit le type de bug, précise, et ça part dans une file ; un atelier Claude les traite au moment opportun ; elle gagne des
// pièces par documentaire révisé ; le moins de crédit IA et API possible »). AUCUN appel à l'IA ici. Les remarques sont rangées dans
// Supabase (wl_revisions, wl_remarques) ; l'atelier quotidien (tâche programmée Claude, abonnement et non API) les lit en SQL,
// corrige la vidéo (procédure docs/revision-video.md du dépôt posthumain-motion) et marque chaque remarque.
//
// Actions (corps JSON, toujours avec { token } = jeton d'identité du membre Ghost, comme wl-interphone) :
//   etat                                     droits, types de bugs, barème, vidéos à revoir, révisions (les siennes ; toutes pour le chef)
//   ouvrir   { ref, guid }                   ouvre (ou reprend) SA révision de cette version + lecteur Bunny signé (6 h) + remarques
//   remarque { revision_id, id?, t, type, texte, capture?: { nom, type, data(base64) }, sans_capture? }   ajoute ou modifie (≤ 100)
//   retirer  { id }                          retire une de ses remarques (révision pas encore envoyée)
//   envoyer  { revision_id }                 envoie la révision : statut « envoyee », pièces gagnées (barème), le chef est prévenu
//   reglages { acces?, types?, bareme? }     rédacteur en chef seulement
// Accès : rédacteur en chef, et les membres actifs listés dans revision_acces (wl_reglages). Une vidéo = une ligne tv_videos (ref
// « docu-<job> », plus tard « long-<job> ») avec sa vidéo Bunny encodée ; un nouveau rendu (tv-video replace) = une nouvelle version.
// Secrets : SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, BUNNY_STREAM_LIBRARY_ID, BUNNY_STREAM_TOKEN_KEY, BUNNY_STREAM_EMBED_HOST,
// TV_ADMIN_SECRET (pushs confiés à wl-db). Déploiement : index.ts, revision.ts, equipe.ts (copie de wl-db/equipe.ts), verify_jwt
// désactivé. Tests : deno test supabase/functions/wl-revision/revision_test.ts
// deno-lint-ignore-file no-explicit-any
import { createClient } from "npm:@supabase/supabase-js@2.45.4";
import { equipe, type Membre } from "./equipe.ts";
import { acces, bareme, CAPTURE_MAX, embedSigne, genre, jobDe, MAX_REMARQUES, mmss, remarquePropre, typesPropres } from "./revision.ts";

const env = (k: string) => (Deno.env.get(k) || "").trim();
const db = createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), { auth: { persistSession: false } });
const SITE = "https://posthumain.com";
const ORIGINES = ["https://posthumain.com", "https://www.posthumain.com"];
const BUCKET = "writinglab";

function cors(req: Request) {
  const o = req.headers.get("origin") || "";
  return { "Access-Control-Allow-Origin": ORIGINES.includes(o) ? o : ORIGINES[0], "Access-Control-Allow-Methods": "POST, OPTIONS", "Access-Control-Allow-Headers": "content-type", "Vary": "Origin" };
}
const b64u = (s: string) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(s.length / 4) * 4, "=")), (c) => c.charCodeAt(0));

// ---------- qui appelle ? (copie du contrôle de wl-interphone : mêmes refus) ----------
let jwksCache: { at: number; keys: any[] } | null = null;
async function membre(token: string): Promise<{ moi?: Membre; refus?: string }> {
  const parts = String(token || "").split(".");
  if (parts.length !== 3) return { refus: "non connecté" };
  let header: any, payload: any;
  try { header = JSON.parse(new TextDecoder().decode(b64u(parts[0]))); payload = JSON.parse(new TextDecoder().decode(b64u(parts[1]))); } catch { return { refus: "jeton illisible" }; }
  const hashes: Record<string, string> = { RS256: "SHA-256", RS384: "SHA-384", RS512: "SHA-512" };
  if (!hashes[header.alg]) return { refus: "algorithme refusé" };
  if (!jwksCache || Date.now() - jwksCache.at > 3600e3) {
    const r = await fetch(SITE + "/members/.well-known/jwks.json", { signal: AbortSignal.timeout(8000) }).catch(() => null);
    if (!r || !r.ok) return { refus: "clés du site injoignables" };
    jwksCache = { at: Date.now(), keys: (await r.json()).keys || [] };
  }
  const jwk = jwksCache.keys.find((k: any) => !header.kid || k.kid === header.kid);
  if (!jwk) return { refus: "clé inconnue" };
  let ok = false;
  try {
    const key = await crypto.subtle.importKey("jwk", { kty: jwk.kty, n: jwk.n, e: jwk.e, alg: header.alg, ext: true }, { name: "RSASSA-PKCS1-v1_5", hash: hashes[header.alg] }, false, ["verify"]);
    ok = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, b64u(parts[2]), new TextEncoder().encode(parts[0] + "." + parts[1]));
  } catch { return { refus: "vérification impossible" }; }
  if (!ok) return { refus: "signature fausse" };
  if (!payload.exp || payload.exp * 1000 < Date.now()) return { refus: "jeton expiré" };
  if (payload.iss && !/^https:\/\/(posthumain\.com|the-last-journal\.ghost\.io)\//.test(String(payload.iss))) return { refus: "émetteur inconnu" };
  const email = String(payload.sub || "").toLowerCase();
  const moi = (await equipe(db)).find((m) => m.email === email);
  if (!moi) return { refus: "accès réservé" };
  if (!moi.actif) return { refus: "accès désactivé : demandez au rédacteur en chef de réactiver votre compte" };
  return { moi };
}

// ---------- réglages ----------
async function reglages() {
  const { data } = await db.from("wl_reglages").select("cle,valeur").in("cle", ["revision_acces", "revision_types", "revision_bareme"]);
  const m: Record<string, string> = {};
  for (const r of data || []) m[r.cle] = r.valeur;
  return { acces: acces(m.revision_acces), types: typesPropres(m.revision_types), bareme: bareme(m.revision_bareme) };
}
const peutVoir = (moi: Membre, R: { acces: string[] }) => moi.chef || R.acces.includes(moi.id);

// ---------- vidéos à revoir : documentaires (et plus tard versions longues) dont la vidéo Bunny est encodée ----------
async function videos() {
  const depuis = new Date(Date.now() - 60 * 864e5).toISOString();
  const { data } = await db.from("tv_videos").select("ref,bunny_guid,bunny_library_id,title,status,duration,created_at,updated_at,published_at")
    .in("status", ["ready", "live"]).not("bunny_guid", "is", null).not("ref", "is", null).gte("created_at", depuis)
    .order("created_at", { ascending: false }).limit(8);
  return (data || []).filter((v: any) => /^(docu|long)-/.test(String(v.ref || "")));
}

async function liens(paths: string[]) {
  const m = new Map<string, string>();
  const p = paths.filter(Boolean);
  if (p.length) { const { data } = await db.storage.from(BUCKET).createSignedUrls(p, 3600); for (const d of data || []) if (d.path) m.set(d.path, d.signedUrl); }
  return m;
}
function formeRemarque(r: any, url: string) {
  return { id: r.id, t: Number(r.t), mmss: mmss(Number(r.t)), type: r.type, texte: r.texte || "", capture: r.capture_path ? url || "" : "", statut: r.statut, reponse: r.reponse || "", le: r.created_at };
}

async function revisionsDe(moi: Membre) {
  let q = db.from("wl_revisions").select("id,ref,bunny_guid,kind,titre,membre,statut,envoyee_le,traitee_le,pieces,bilan,created_at,updated_at").order("created_at", { ascending: false }).limit(30);
  if (!moi.chef) q = q.eq("membre", moi.id);
  const { data } = await q;
  const revs = data || [];
  const ids = revs.map((r: any) => r.id);
  const compte: Record<number, { n: number; faites: number; refusees: number }> = {};
  if (ids.length) {
    const { data: rm } = await db.from("wl_remarques").select("revision_id,statut").in("revision_id", ids);
    for (const x of rm || []) {
      const c = compte[x.revision_id] = compte[x.revision_id] || { n: 0, faites: 0, refusees: 0 };
      c.n++; if (x.statut === "corrigee") c.faites++; if (x.statut === "pas_retenue") c.refusees++;
    }
  }
  return revs.map((r: any) => ({ ...r, ...(compte[r.id] || { n: 0, faites: 0, refusees: 0 }) }));
}

async function etat(moi: Membre) {
  const R = await reglages();
  if (!peutVoir(moi, R)) return { ok: true, droits: { voir: false, chef: false } };
  const [vs, revs, eq] = await Promise.all([videos(), revisionsDe(moi), equipe(db)]);
  return {
    ok: true, droits: { voir: true, chef: moi.chef }, moi: moi.id, types: R.types, bareme: R.bareme, max: MAX_REMARQUES,
    acces: moi.chef ? R.acces : undefined,
    equipe: moi.chef ? eq.filter((m) => m.actif && !m.chef).map((m) => ({ id: m.id, nom: m.nom })) : undefined,
    videos: vs.map((v: any) => ({ ref: v.ref, guid: v.bunny_guid, titre: v.title, kind: genre(v.ref), duree: v.duration, statut: v.status, le: v.updated_at || v.created_at })),
    revisions: revs.map((r: any) => ({ ...r, nom: (eq.find((m) => m.id === r.membre) || { nom: r.membre }).nom })),
  };
}

async function maRevision(moi: Membre, id: number) {
  const { data } = await db.from("wl_revisions").select("*").eq("id", id).limit(1);
  const r = data && data[0];
  if (!r) throw new Error("révision introuvable");
  if (r.membre !== moi.id) throw new Error("ce n’est pas votre révision");
  return r;
}

async function ouvrir(moi: Membre, b: any) {
  const R = await reglages();
  if (!peutVoir(moi, R)) throw new Error("accès réservé : demandez au rédacteur en chef");
  const ref = String(b.ref || ""), guid = String(b.guid || "");
  const { data: v0 } = await db.from("tv_videos").select("ref,bunny_guid,bunny_library_id,title,status,duration").eq("ref", ref).limit(1);
  const v = v0 && v0[0];
  // Le chef peut rouvrir une ancienne révision (autre version) en lecture : on accepte un guid qui n'est plus celui de la ligne
  // seulement si une révision existe déjà pour lui ; sinon, seule la version en ligne s'ouvre.
  if (!v) throw new Error("vidéo introuvable");
  let { data: r0 } = await db.from("wl_revisions").select("*").eq("ref", ref).eq("bunny_guid", guid).eq("membre", moi.id).limit(1);
  let rev = r0 && r0[0];
  if (!rev) {
    if (guid !== v.bunny_guid || !["ready", "live"].includes(v.status)) throw new Error("cette version n’est plus en ligne : rouvrez la liste");
    const { data: ins, error } = await db.from("wl_revisions").upsert({ ref, bunny_guid: guid, job: jobDe(ref), kind: genre(ref), titre: String(v.title || "").slice(0, 300), membre: moi.id },
      { onConflict: "ref,bunny_guid,membre", ignoreDuplicates: false }).select();
    if (error) throw new Error(error.message);
    rev = ins && ins[0];
  }
  const lib = env("BUNNY_STREAM_LIBRARY_ID") || String(v.bunny_library_id || "");
  const url = await embedSigne({ lib, guid, cle: env("BUNNY_STREAM_TOKEN_KEY"), hote: env("BUNNY_STREAM_EMBED_HOST") || undefined });
  const { data: rm } = await db.from("wl_remarques").select("*").eq("revision_id", rev.id).order("t");
  const m = await liens((rm || []).map((x: any) => x.capture_path));
  return { ok: true, revision: rev, lecteur: url, duree: v.duration || null, remarques: (rm || []).map((x: any) => formeRemarque(x, m.get(x.capture_path) || "")), types: R.types, max: MAX_REMARQUES };
}

function slug(s: string) {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-zA-Z0-9._-]+/g, "-").replace(/^-+|-+$/g, "").slice(-60) || "capture";
}

async function remarque(moi: Membre, b: any) {
  const rev = await maRevision(moi, Number(b.revision_id) || 0);
  if (rev.statut !== "en_cours") throw new Error("révision déjà envoyée : elle ne se modifie plus");
  const R = await reglages();
  const { data: v0 } = await db.from("tv_videos").select("duration").eq("ref", rev.ref).limit(1);
  const p = remarquePropre(b, R.types, (v0 && v0[0] && v0[0].duration) || null);
  if (typeof p === "string") throw new Error(p);
  const id = Number(b.id) || 0;
  let ancien: any = null;
  if (id) {
    const { data } = await db.from("wl_remarques").select("*").eq("id", id).eq("revision_id", rev.id).limit(1);
    ancien = data && data[0];
    if (!ancien) throw new Error("remarque introuvable");
  } else {
    const { count } = await db.from("wl_remarques").select("id", { count: "exact", head: true }).eq("revision_id", rev.id);
    if ((count || 0) >= MAX_REMARQUES) throw new Error(`${MAX_REMARQUES} remarques au plus par vidéo`);
  }
  const row: Record<string, unknown> = { revision_id: rev.id, t: p.t, type: p.type, texte: p.texte, updated_at: new Date().toISOString() };
  const f = b.capture && typeof b.capture === "object" && b.capture.data ? b.capture : null;
  if (f) {
    const bytes = Uint8Array.from(atob(String(f.data)), (c) => c.charCodeAt(0));
    if (!bytes.length || bytes.length > CAPTURE_MAX) throw new Error("capture vide ou trop lourde (4 Mo au plus)");
    const type = /^image\/(png|jpeg|webp)$/.test(String(f.type)) ? String(f.type) : "image/jpeg";
    const path = `revisions/${rev.id}/${crypto.randomUUID().slice(0, 8)}-${slug(String(f.nom || "capture"))}`;
    const up = await db.storage.from(BUCKET).upload(path, bytes, { contentType: type, upsert: false });
    if (up.error) throw new Error(up.error.message);
    row.capture_path = path;
    if (ancien?.capture_path) await db.storage.from(BUCKET).remove([ancien.capture_path]).catch(() => {});
  } else if (b.sans_capture && ancien?.capture_path) {
    row.capture_path = null;
    await db.storage.from(BUCKET).remove([ancien.capture_path]).catch(() => {});
  }
  const q = id ? db.from("wl_remarques").update(row).eq("id", id).select() : db.from("wl_remarques").insert(row).select();
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  await db.from("wl_revisions").update({ updated_at: new Date().toISOString() }).eq("id", rev.id);
  const r = data && data[0];
  const m = await liens([r.capture_path]);
  return { ok: true, remarque: formeRemarque(r, m.get(r.capture_path) || "") };
}

async function retirer(moi: Membre, b: any) {
  const id = Number(b.id) || 0;
  const { data } = await db.from("wl_remarques").select("id,revision_id,capture_path").eq("id", id).limit(1);
  const r = data && data[0];
  if (!r) return { ok: true, id };
  const rev = await maRevision(moi, r.revision_id);
  if (rev.statut !== "en_cours") throw new Error("révision déjà envoyée : elle ne se modifie plus");
  if (r.capture_path) await db.storage.from(BUCKET).remove([r.capture_path]).catch(() => {});
  const { error } = await db.from("wl_remarques").delete().eq("id", id);
  if (error) throw new Error(error.message);
  return { ok: true, id };
}

// Pushs : confiés à wl-db (même liste d'abonnés), en tâche de fond.
function pousser(to: string[], title: string, message: string) {
  const secret = env("TV_ADMIN_SECRET"); if (!secret || !to.length) return;
  const p = fetch(env("SUPABASE_URL") + "/functions/v1/wl-db", { method: "POST", signal: AbortSignal.timeout(20000), headers: { "Content-Type": "application/json", "x-tv-secret": secret },
    body: JSON.stringify({ action: "push", to, title, message, ancre: "revision" }) }).then(() => {}).catch(() => {});
  try { (globalThis as any).EdgeRuntime?.waitUntil(p); } catch (_) { /* rien */ }
}

async function envoyer(moi: Membre, b: any) {
  const rev = await maRevision(moi, Number(b.revision_id) || 0);
  if (rev.statut !== "en_cours") return { ok: true, deja: true, pieces: rev.pieces };
  const { count } = await db.from("wl_remarques").select("id", { count: "exact", head: true }).eq("revision_id", rev.id);
  const n = count || 0;
  if (!n) throw new Error("ajoutez au moins une remarque avant d’envoyer");
  const R = await reglages();
  // Pièces dès l'envoi (choix de Jonathan, 20/12/2026), une seule fois par vidéo et par personne (clé « revision:<ref>:<membre> »,
  // fiche_id unique dans wl_pieces) : une nouvelle version du même docu ne se paie pas deux fois. Le rédacteur en chef n'en gagne pas.
  let pieces = 0;
  if (!moi.chef) {
    const montant = rev.kind === "long" ? R.bareme.long : R.bareme.docu;
    if (montant > 0) {
      const { data: ins } = await db.from("wl_pieces").upsert({ membre: moi.id, fiche_id: `revision:${rev.ref}:${moi.id}`, montant, statut: "acquis",
        motif: `🎬 révision vidéo envoyée (${n} remarque${n > 1 ? "s" : ""})`, article_titre: String(rev.titre || "").slice(0, 300) }, { onConflict: "fiche_id", ignoreDuplicates: true }).select();
      if (ins && ins.length) pieces = montant;
    }
  }
  const { error } = await db.from("wl_revisions").update({ statut: "envoyee", envoyee_le: new Date().toISOString(), pieces, updated_at: new Date().toISOString() }).eq("id", rev.id).eq("statut", "en_cours");
  if (error) throw new Error(error.message);
  const chefs = (await equipe(db)).filter((m) => m.chef && m.actif && m.id !== moi.id).map((m) => m.id);
  pousser(chefs, "🎬 Révision de " + moi.nom, `« ${String(rev.titre || "").slice(0, 80)} » : ${n} remarque${n > 1 ? "s" : ""}, l’atelier la traite au prochain passage.`);
  if (pieces) pousser([moi.id], "🪙 +" + pieces + " pièces !", "Merci pour la révision de « " + String(rev.titre || "").slice(0, 80) + " ».");
  return { ok: true, pieces, n };
}

async function changerReglages(moi: Membre, b: any) {
  if (!moi.chef) throw new Error("réservé au rédacteur en chef");
  const eq = await equipe(db, true);
  const lignes: { cle: string; valeur: string }[] = [];
  if (b.acces !== undefined) {
    const ok = new Set(eq.filter((m) => m.actif).map((m) => m.id));
    lignes.push({ cle: "revision_acces", valeur: JSON.stringify(acces(b.acces).filter((x) => ok.has(x))) });
  }
  if (b.types !== undefined) {
    const t = typesPropres(b.types);
    if (t.length < 2) throw new Error("gardez au moins un type en plus de « Autre »");
    lignes.push({ cle: "revision_types", valeur: JSON.stringify(t) });
  }
  if (b.bareme !== undefined) lignes.push({ cle: "revision_bareme", valeur: JSON.stringify(bareme(b.bareme)) });
  for (const l of lignes) {
    const { error } = await db.from("wl_reglages").upsert({ ...l, updated_at: new Date().toISOString() }, { onConflict: "cle" });
    if (error) throw new Error(error.message);
  }
  return { ok: true, ...(await reglages()) };
}

Deno.serve(async (req) => {
  const h = { ...cors(req), "Content-Type": "application/json", "Cache-Control": "no-store" };
  const out = (v: unknown, s = 200) => new Response(JSON.stringify(v), { status: s, headers: h });
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: h });
  if (req.method !== "POST") return out({ ok: false, why: "méthode" }, 405);
  let b: any; try { b = JSON.parse((await req.text()).slice(0, 7_000_000) || "{}"); } catch { return out({ ok: false, why: "requête illisible" }, 400); }
  const qui = await membre(String(b?.token || "")).catch(() => ({ refus: "contrôle impossible" } as any));
  if (!qui.moi) return out({ ok: false, refus: true, why: qui.refus || "accès réservé" }, 403);
  try {
    if (b.action === "etat") return out(await etat(qui.moi));
    if (b.action === "ouvrir") return out(await ouvrir(qui.moi, b));
    if (b.action === "remarque") return out(await remarque(qui.moi, b));
    if (b.action === "retirer") return out(await retirer(qui.moi, b));
    if (b.action === "envoyer") return out(await envoyer(qui.moi, b));
    if (b.action === "reglages") return out(await changerReglages(qui.moi, b));
    return out({ ok: false, why: "action inconnue" }, 400);
  } catch (e) {
    return out({ ok: false, why: String((e as Error)?.message || e).slice(0, 200) }, 400);
  }
});
