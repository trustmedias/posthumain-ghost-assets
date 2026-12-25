// Writinglab — 🎬 Révision vidéo : règles pures (testées hors ligne, sans Supabase ni Bunny). Voir index.ts.
// deno-lint-ignore-file no-explicit-any

export const MAX_REMARQUES = 100;      // Jonathan : « jusqu'à 100 remarques, ça m'étonnerait qu'il y en ait plus »
export const TEXTE_MAX = 1200;
export const CAPTURE_MAX = 4 * 1024 * 1024;

export type TypeBug = { id: string; emoji: string; nom: string };

// Liste des types : réglage revision_types (JSON) ; on garde seulement des entrées propres, « autre » toujours présent en dernier.
export function typesPropres(v: unknown): TypeBug[] {
  let l: any[] = [];
  try { l = typeof v === "string" ? JSON.parse(v) : Array.isArray(v) ? v : []; } catch { l = []; }
  const vus = new Set<string>();
  const out: TypeBug[] = [];
  for (const x of Array.isArray(l) ? l : []) {
    const id = String(x?.id || "").toLowerCase().replace(/[^a-z0-9_-]/g, "").slice(0, 24);
    const nom = String(x?.nom || "").trim().slice(0, 80);
    if (!id || !nom || vus.has(id)) continue;
    vus.add(id);
    out.push({ id, emoji: String(x?.emoji || "•").slice(0, 8), nom });
  }
  if (!vus.has("autre")) out.push({ id: "autre", emoji: "💬", nom: "Autre" });
  else out.push(...out.splice(out.findIndex((t) => t.id === "autre"), 1));
  return out.slice(0, 30);
}

export function bareme(v: unknown): { docu: number; long: number } {
  let o: any = {};
  try { o = typeof v === "string" ? JSON.parse(v) : (v || {}); } catch { o = {}; }
  const n = (x: unknown, d: number) => { const k = Math.round(Number(x)); return Number.isFinite(k) && k >= 0 && k <= 200 ? k : d; };
  return { docu: n(o.docu, 12), long: n(o.long, 7) };
}

export function acces(v: unknown): string[] {
  let l: any = [];
  try { l = typeof v === "string" ? JSON.parse(v) : v; } catch { l = []; }
  return Array.isArray(l) ? [...new Set(l.map((x) => String(x || "").trim()).filter(Boolean))].slice(0, 20) : [];
}

// Type de vidéo d'après la ligne tv_videos : « docu-<job> » = documentaire Posthumain TV ; « long-<job> » = version longue YouTube.
export function genre(ref: string): "docu" | "long" { return /^long-/.test(ref) ? "long" : "docu"; }
export function jobDe(ref: string): string { return ref.replace(/^(docu|long)-/, ""); }

// Quelles vidéos sont « à revoir » ? Une vidéo le reste tant que sa version n'est pas définitive. Une fois partie sur YouTube
// (youtube_id), elle ne peut plus être remplacée : plus rien n'est à corriger, elle quitte la liste (25/12/2026, Jonathan :
// un documentaire corrigé, publié et envoyé sur YouTube « apparaît encore comme à corriger » ; la liste montrait tout ce qui
// était en ligne depuis moins de 60 jours). Exception : la personne y a un brouillon qui contient au moins une remarque ;
// il reste accessible, rien de ce qu'elle a écrit n'est perdu. Un brouillon vide ne retient pas la vidéo.
export function aRevoir<V extends { ref: string; youtube_id?: string | null }>(videos: V[], miennes: { ref: string; statut: string; n?: number }[]): V[] {
  return videos.filter((v) => !v.youtube_id || miennes.some((r) => r.ref === v.ref && r.statut === "en_cours" && (Number(r.n) || 0) > 0));
}

// Remarque reçue de la page : temps en secondes (0 à la durée de la vidéo + 1 s), type connu, texte nettoyé.
export function remarquePropre(b: any, types: TypeBug[], duree: number | null): { t: number; type: string; texte: string } | string {
  const t = Math.round(Number(b?.t) * 100) / 100;
  if (!Number.isFinite(t) || t < 0) return "moment de la vidéo manquant";
  if (duree && t > duree + 1) return "ce moment dépasse la fin de la vidéo";
  const type = String(b?.type || "");
  if (!types.some((x) => x.id === type)) return "type de bug inconnu";
  const texte = String(b?.texte || "").replace(/\r/g, "").replace(/[ \t]+\n/g, "\n").trim().slice(0, TEXTE_MAX);
  if (type === "autre" && !texte) return "décrivez le problème en quelques mots";
  return { t, type, texte };
}

// Pièces : clé « revision:<ref>:<membre> » de wl_pieces → la ref payée à ce membre (vide si la clé n'est pas à lui).
export function refPayee(ficheId: string, membre: string): string {
  const m = /^revision:(.+):([^:]+)$/.exec(ficheId);
  return m && m[2] === membre ? m[1] : "";
}

// Clip payant refusé par le rédacteur en chef : la réponse de l'atelier (ce qu'il proposait) est gardée, la décision ajoutée.
export function apresRefus(reponse: unknown): string {
  const r = String(reponse || "").trim();
  return ((r ? r.replace(/[\s.]+$/, "") + ". " : "") + "Clip non refait : décision du rédacteur en chef.").slice(0, 1500);
}

// m:ss (ou h:mm:ss) pour l'affichage et le compte rendu.
export function mmss(t: number): string {
  const s = Math.max(0, Math.floor(Number(t) || 0)), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60;
  return (h ? h + ":" + String(m).padStart(2, "0") : String(m)) + ":" + String(r).padStart(2, "0");
}

// Lien d'embed Bunny signé (« Embed view token authentication » : SHA256_HEX(clé + guid + expiration)), lecture contrôlée par player.js.
export async function embedSigne(o: { lib: string; guid: string; cle: string; hote?: string; ttl?: number; maintenant?: number }): Promise<string> {
  const p = new URLSearchParams({ autoplay: "false", preload: "true", responsive: "true", playsinline: "true" });
  if (o.cle) {
    const exp = Math.floor((o.maintenant ?? Date.now()) / 1000) + (o.ttl ?? 6 * 3600);
    const h = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(o.cle + o.guid + exp));
    p.set("token", Array.from(new Uint8Array(h)).map((b) => b.toString(16).padStart(2, "0")).join(""));
    p.set("expires", String(exp));
  }
  return `https://${o.hote || "iframe.mediadelivery.net"}/embed/${o.lib}/${o.guid}?${p}`;
}
