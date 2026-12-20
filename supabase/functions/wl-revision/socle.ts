// Writinglab — wl-revision : le socle. Seul fichier qui lit l'environnement de la fonction : accès Supabase, lecteur Bunny signé,
// pushs confiés à wl-db. Réglages attendus : SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, BUNNY_STREAM_LIBRARY_ID,
// BUNNY_STREAM_TOKEN_KEY, BUNNY_STREAM_EMBED_HOST, TV_ADMIN_SECRET.
import { createClient } from "npm:@supabase/supabase-js@2.45.4";
import { embedSigne } from "./revision.ts";

export const env = (k: string) => (Deno.env.get(k) || "").trim();
export const db = createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), { auth: { persistSession: false } });

// Lien du lecteur Bunny, signé 6 heures (bibliothèque de la fonction, sinon celle notée sur la ligne de la vidéo).
export function lecteurSigne(guid: string, libLigne: string): Promise<string> {
  return embedSigne({ lib: env("BUNNY_STREAM_LIBRARY_ID") || libLigne, guid, cle: env("BUNNY_STREAM_TOKEN_KEY"), hote: env("BUNNY_STREAM_EMBED_HOST") || undefined });
}

// Pushs : confiés à wl-db (même liste d'abonnés), en tâche de fond, jamais attendus.
export function pousser(to: string[], title: string, message: string) {
  const s = env("TV_ADMIN_SECRET"); if (!s || !to.length) return;
  const p = fetch(env("SUPABASE_URL") + "/functions/v1/wl-db", { method: "POST", signal: AbortSignal.timeout(20000), headers: { "Content-Type": "application/json", "x-tv-secret": s },
    body: JSON.stringify({ action: "push", to, title, message, ancre: "revision" }) }).then(() => {}).catch(() => {});
  // deno-lint-ignore no-explicit-any
  try { (globalThis as any).EdgeRuntime?.waitUntil(p); } catch (_) { /* rien */ }
}
