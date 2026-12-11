// motion-sync — recopie le pack Motion d'un article depuis la branche main du dépôt vers le bucket public « motion ».
// POST { slug } → lit motion/articles/<slug>/manifest.json sur main, puis dépose chaque fichier dans motion/<slug>/.
// Sécurité : la seule source est la branche main de ce dépôt (jamais un commit ni une URL donnés par l'appelant),
// donc rien n'entre dans le bucket sans être passé par une fusion sur main.
import { createClient } from "jsr:@supabase/supabase-js@2";

const REPO = "trustmedias/posthumain-ghost-assets";
const TYPES: Record<string, string> = {
  js: "text/javascript; charset=utf-8", json: "application/json; charset=utf-8", css: "text/css; charset=utf-8",
  svg: "image/svg+xml", png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp", avif: "image/avif",
  gif: "image/gif", mp4: "video/mp4", webm: "video/webm",
};
const json = (o: unknown, status = 200) =>
  new Response(JSON.stringify(o), { status, headers: { "Content-Type": "application/json; charset=utf-8" } });

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") return json({ erreur: "POST attendu" }, 405);
  const { slug } = await req.json().catch(() => ({}));
  if (!/^[a-z0-9-]{1,120}$/.test(slug || "")) return json({ erreur: "slug invalide" }, 400);
  // raw.githubusercontent.com/…/main/… garde l'ancien fichier en cache environ 5 minutes après une fusion : une synchro lancée
  // juste après recopiait l'ancien pack (11/12/2026, le tunnel refait n'apparaissait pas). On demande donc à GitHub le commit en
  // tête de main, puis on lit les fichiers À CE COMMIT (adresse figée, jamais périmée). La source reste main et seulement main ;
  // si GitHub ne répond pas, on retombe sur l'adresse « main ».
  let ref = "main";
  try {
    const t = await fetch(`https://api.github.com/repos/${REPO}/commits/main`, { headers: { Accept: "application/vnd.github.sha", "User-Agent": "posthumain-motion-sync" }, signal: AbortSignal.timeout(8000) });
    const sha = t.ok ? (await t.text()).trim() : "";
    if (/^[0-9a-f]{40}$/.test(sha)) ref = sha;
  } catch (_) { /* repli sur main */ }
  const base = `https://raw.githubusercontent.com/${REPO}/${ref}/motion/articles/${slug}/`;
  const man = await fetch(base + "manifest.json", { cache: "no-store" });
  if (!man.ok) return json({ erreur: "manifest introuvable sur main", statut: man.status }, 404);
  const { files = [] } = await man.json();
  const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const fichiers: unknown[] = [];
  for (const f of (files as unknown[]).slice(0, 60)) {
    // "nom.ext" = fichier du dossier de l'article ; { name, url } = image à aller chercher ailleurs (https seulement)
    const name = typeof f === "string" ? f : (f as { name: string }).name;
    const url = typeof f === "string" ? base + f : (f as { url: string }).url;
    const type = TYPES[String(name).split(".").pop()!.toLowerCase()];
    if (!/^[\w.-]+(\/[\w.-]+)*$/.test(name) || name.includes("..") || !type || !/^https:\/\//.test(url)) {
      fichiers.push({ name, erreur: "refusé (nom, type ou adresse)" });
      continue;
    }
    const r = await fetch(url, { cache: "no-store" });
    if (!r.ok) { fichiers.push({ name, erreur: "téléchargement " + r.status }); continue; }
    const buf = new Uint8Array(await r.arrayBuffer());
    if (buf.length > 8_000_000) { fichiers.push({ name, erreur: "plus de 8 Mo" }); continue; }
    const { error } = await sb.storage.from("motion").upload(`${slug}/${name}`, buf, { contentType: type, upsert: true, cacheControl: "300" });
    fichiers.push({ name, octets: buf.length, erreur: error?.message });
  }
  // version : à mettre dans la balise de configuration (pack="scenes.js?v=<version>") pour que les lecteurs reçoivent tout de suite le nouveau pack
  return json({ slug, version: ref.slice(0, 7), fichiers });
});
