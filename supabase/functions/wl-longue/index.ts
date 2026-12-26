// Writinglab — wl-longue : les versions longues YouTube à faire relire (25/12/2026, Jonathan). Aucune IA.
// L'usine (n8n) rend la version longue avant sa sortie, la dépose ici, et la reprend le jour J, corrigée ou non.
//   GET  ?d=AAAA-MM-JJ                       → { depot } : une version longue de ce jour est-elle déjà déposée ? (public, rien de sensible)
//   GET  ?docu=AAAA-MM-JJ                    → { depot } : le documentaire de ce jour est-il déjà rendu et envoyé à Posthumain TV ?
//   POST sync                                → fait avancer les encodages, ménage (pg_cron « writinglab-longues-sync »)
//   POST remplacer { ref, code, video_url }  → l'atelier remplace la vidéo par la version corrigée (code de la ligne)
// Avec l'en-tête x-tv-secret (même secret que tv-video, déjà connu de n8n) :
//   POST deposer   { job, sortie, titre, video_url, rendu, plan }  → vidéo envoyée chez Bunny (lecteur du lab)
//   POST reprendre { sortie }                → { trouve, job, rendu, plan, revision } et la révision se ferme
// video_url : lien signé de GitHub, valable quelques minutes ; jamais gardé en base.
// deno-lint-ignore-file no-explicit-any
import { createClient } from "npm:@supabase/supabase-js@2.45.4";
import { bilanRevision, estDate, estJob, limiteDe, renduPropre } from "./longue.ts";

const env = (k: string) => (Deno.env.get(k) || "").trim();
const db = createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), { auth: { persistSession: false } });
const out = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });
const egal = (a: string, b: string) => { if (!a || a.length !== b.length) return false; let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0; };
const https = (v: unknown) => { try { const u = new URL(String(v || "")); return u.protocol === "https:" ? u.toString() : ""; } catch { return ""; } };
const maj = async (ref: string, patch: Record<string, unknown>) => {
  const { error } = await db.from("wl_longues").update({ ...patch, updated_at: new Date().toISOString() }).eq("ref", ref);
  if (error) throw new Error(error.message);
};
const ligne = async (ref: string) => { const { data } = await db.from("wl_longues").select("*").eq("ref", ref).limit(1); return data && data[0]; };

async function bunny(path: string, init: RequestInit = {}): Promise<any> {
  const lib = env("BUNNY_STREAM_LIBRARY_ID"), cle = env("BUNNY_STREAM_API_KEY");
  if (!lib || !cle) throw new Error("bunny non configuré");
  const r = await fetch(`https://video.bunnycdn.com/library/${lib}${path}`, { ...init, signal: AbortSignal.timeout(20000),
    headers: { AccessKey: cle, Accept: "application/json", ...(init.body ? { "Content-Type": "application/json" } : {}) } });
  const t = await r.text();
  if (!r.ok) throw new Error(`bunny ${r.status} : ${t.slice(0, 160)}`);
  try { return t ? JSON.parse(t) : null; } catch { return null; }
}
const supprimer = async (guid: string) => { try { await bunny(`/videos/${guid}`, { method: "DELETE" }); } catch (e) { if (!String(e).includes("bunny 404")) throw e; } };

// Marque unique dans le titre Bunny : c'est par elle que la vidéo est retrouvée après l'envoi (Bunny ne rend pas toujours l'identifiant).
const marque = (r: any) => `[${r.ref}#${String(r.code).slice(0, 6)}]`;
async function envoyerBunny(r: any, url: string) {
  const x = await bunny("/videos/fetch", { method: "POST", body: JSON.stringify({ url, title: `Relecture : ${r.titre} ${marque(r)}` }) });
  if (x && x.success === false) throw new Error(x.message || "envoi refusé");
}

async function avancer(r: any): Promise<string> {
  try {
    if (["fetching", "encoding"].includes(r.status)) {
      if (!r.bunny_guid) {
        const l = await bunny("/videos?page=1&itemsPerPage=100&orderBy=date");
        const v = (l?.items || []).find((x: any) => typeof x?.title === "string" && x.title.includes(marque(r)));
        if (!v) {
          if (Date.now() - Date.parse(r.updated_at) > 2 * 3600_000) { await maj(r.ref, { status: "error", error: "Bunny n’a jamais reçu la vidéo" }); return "error"; }
          return "fetching";
        }
        r = { ...r, bunny_guid: v.guid };
        await db.from("wl_longues").update({ bunny_guid: v.guid, bunny_library_id: env("BUNNY_STREAM_LIBRARY_ID"), status: "encoding" }).eq("ref", r.ref);
      }
      const v = await bunny(`/videos/${r.bunny_guid}`);
      if (v?.status === 5 || v?.status === 6) { await maj(r.ref, { status: "error", error: `encodage Bunny en échec (${v.status})` }); return "error"; }
      if (!(v?.status === 4 && Number(v.length) > 0)) return "encoding";
      await maj(r.ref, { status: "ready", duration: Math.round(Number(v.length)), error: null, attempts: 0 });
      r = { ...r, status: "ready" };
    }
    if (r.replaced_guid && r.status === "ready") { if (r.replaced_guid !== r.bunny_guid) await supprimer(r.replaced_guid); await maj(r.ref, { replaced_guid: null }); }
    if (r.bunny_guid && Date.parse(r.sortie + "T00:00:00Z") < Date.now() - 15 * 864e5) { await supprimer(r.bunny_guid); await maj(r.ref, { status: "supprimee" }); return "supprimee"; }
    return r.status;
  } catch (e) {
    await db.from("wl_longues").update({ attempts: (r.attempts || 0) + 1, error: String(e).slice(0, 300) }).eq("ref", r.ref);
    return "retry";
  }
}
async function sync() {
  const { data } = await db.from("wl_longues").select("*").neq("status", "supprimee").lt("attempts", 60).order("sortie", { ascending: false }).limit(12);
  const res: Record<string, string> = {};
  for (const r of data || []) res[r.ref] = await avancer(r);
  return res;
}

async function deposer(b: any) {
  const url = https(b.video_url), titre = String(b.titre || "").trim().slice(0, 300), rendu = renduPropre(b.rendu);
  if (!estJob(b.job) || !estDate(b.sortie) || !titre || !url) return out({ ok: false, why: "job, sortie, titre et video_url requis" }, 400);
  if (!rendu) return out({ ok: false, why: "réponse du rendu incomplète (version longue 16:9 absente)" }, 400);
  const ref = "long-" + b.job;
  const deja = await ligne(ref);
  if (deja) return out({ ok: true, deja: true, ref, status: deja.status, limite: deja.limite });
  // un autre rendu pour la même sortie (échec repris) : le nouveau remplace l'ancien dans la liste
  await db.from("wl_longues").update({ status: "retiree", updated_at: new Date().toISOString() }).eq("sortie", b.sortie).in("status", ["fetching", "encoding", "ready", "error"]);
  const { data, error } = await db.from("wl_longues").insert({ ref, job: b.job, sortie: b.sortie, titre, limite: limiteDe(b.sortie), rendu, plan: String(b.plan || "").slice(0, 60) || null }).select();
  if (error) return out({ ok: false, why: error.message }, 500);
  try { await envoyerBunny(data![0], url); }
  catch (e) { await maj(ref, { status: "error", error: String(e).slice(0, 300) }); return out({ ok: false, why: String(e).slice(0, 200), ref }, 502); }
  return out({ ok: true, ref, status: "fetching", limite: data![0].limite });
}

async function remplacer(b: any) {
  const r = await ligne(String(b.ref || "")), url = https(b.video_url);
  if (!r || !egal(String(b.code || ""), String(r.code))) return out({ ok: false, why: "ref ou code inconnu" }, 401);
  if (!url) return out({ ok: false, why: "video_url requis" }, 400);
  if (r.prise_le) return out({ ok: false, why: "déjà partie à la publication" }, 409);
  if (["retiree", "supprimee"].includes(r.status)) return out({ ok: false, why: "version retirée" }, 409);
  // nouvelle marque (le code change) : la recherche chez Bunny ne peut pas retomber sur l'ancienne vidéo
  const code = crypto.randomUUID().replace(/-/g, "");
  await maj(r.ref, { code, status: "fetching", bunny_guid: null, replaced_guid: r.bunny_guid || r.replaced_guid || null, duration: null, attempts: 0, error: null });
  try { await envoyerBunny({ ...r, code }, url); }
  catch (e) { // l'ancienne version reste regardable
    await maj(r.ref, { status: r.bunny_guid ? "ready" : "error", bunny_guid: r.bunny_guid, replaced_guid: r.replaced_guid, duration: r.duration, error: String(e).slice(0, 300) });
    return out({ ok: false, why: String(e).slice(0, 200) }, 502);
  }
  return out({ ok: true, ref: r.ref, status: "fetching" });
}

async function reprendre(b: any) {
  if (!estDate(b.sortie)) return out({ ok: false, why: "sortie requise" }, 400);
  const { data } = await db.from("wl_longues").select("*").eq("sortie", b.sortie).neq("status", "retiree").order("created_at", { ascending: false }).limit(1);
  const r = data && data[0];
  if (!r || !r.rendu) return out({ ok: true, trouve: false });
  if (!r.prise_le) await maj(r.ref, { prise_le: new Date().toISOString() });
  const { data: revs } = await db.from("wl_revisions").select("id,statut,membre").eq("ref", r.ref);
  const l = [];
  for (const x of revs || []) { const { count } = await db.from("wl_remarques").select("id", { count: "exact", head: true }).eq("revision_id", x.id); l.push({ statut: x.statut, membre: x.membre, n: count || 0 }); }
  return out({ ok: true, trouve: true, job: r.job, rendu: r.rendu, plan: r.plan, revision: bilanRevision(l) });
}

Deno.serve(async (req) => {
  try {
    if (req.method === "GET") {
      const q = new URL(req.url).searchParams, docu = q.get("docu");
      if (docu !== null) { // documentaire de ce jour déjà rendu et envoyé à Posthumain TV ? (n8n, rendu en avance, 26/12/2026)
        if (!estDate(docu)) return out({ ok: false, why: "docu=AAAA-MM-JJ" }, 400);
        const { data, error } = await db.from("tv_videos").select("status").eq("sortie", docu).like("ref", "docu-%").not("status", "in", "(retired,error)").limit(1);
        if (error) return out({ ok: false }, 500);
        return out({ ok: true, docu, depot: !!(data && data.length) });
      }
      const d = q.get("d");
      if (!estDate(d)) return out({ ok: false, why: "d=AAAA-MM-JJ" }, 400);
      const { data, error } = await db.from("wl_longues").select("status").eq("sortie", d).not("status", "in", "(retiree,error)").limit(1);
      if (error) return out({ ok: false }, 500);
      return out({ ok: true, d, depot: !!(data && data.length) });
    }
    if (req.method !== "POST") return out({ ok: false, why: "méthode" }, 405);
    const b = await req.json().catch(() => ({}));
    if (b.action === "sync") return out({ ok: true, sync: await sync() });
    if (b.action === "remplacer") return await remplacer(b);
    const s = env("TV_ADMIN_SECRET");
    if (!s || !egal(req.headers.get("x-tv-secret") || "", s)) return out({ ok: false, why: "non autorisé" }, 401);
    if (b.action === "deposer") return await deposer(b);
    if (b.action === "reprendre") return await reprendre(b);
    return out({ ok: false, why: "action inconnue" }, 400);
  } catch (e) { return out({ ok: false, why: String((e as any)?.message || e).slice(0, 300) }, 500); }
});
