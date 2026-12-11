// Writinglab — Interphone : règles pures (sans base ni réseau), partagées par wl-interphone et ses tests.
// deno-lint-ignore-file no-explicit-any

// Réactions proposées (une par membre et par message). Identiques à la liste de public.wl_message_reagir() et à IP_EMOJIS de
// writinglab/app.js : changer la liste = une migration ET ces deux endroits (le test le vérifie pour app.js).
export const EMOJIS = ["👍", "❤️", "😂", "😮", "🙏", "✅"];

export function nettoyerTexte(t: unknown) {
  return String(t == null ? "" : t).replace(/\r\n?/g, "\n").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "").trim().slice(0, 4000);
}

// Extrait d'un message cité : 140 caractères au plus, sur une ligne ; un fichier sans texte est cité par son nom.
export function extrait(texte: unknown, fichier?: unknown) {
  const t = String(texte || "").replace(/\s+/g, " ").trim();
  if (!t) return fichier ? "📎 " + String(fichier).slice(0, 120) : "";
  return t.length > 140 ? t.slice(0, 139).replace(/\s+\S*$/, "") + "…" : t;
}

function reactionsPropres(v: any): Record<string, string> {
  const o: Record<string, string> = {};
  if (v && typeof v === "object" && !Array.isArray(v)) for (const [k, e] of Object.entries(v)) if (typeof e === "string" && EMOJIS.includes(e)) o[k] = e;
  return o;
}

// Forme d'un message pour la page : la même que celle de l'état (wl-etat, etat.ts), avec en plus « maj » (curseur de lecture)
// et « supprime » (pour que les pages ouvertes le retirent).
export function forme(r: any, url = "") {
  return {
    id: r.id, auteur: r.auteur, nom: r.nom, texte: r.texte || "", article_id: r.article_id || "", article_titre: r.article_titre || "",
    le: r.created_at || r.createdAt, maj: r.updated_at || r.updatedAt,
    fichier: r.fichier_path ? { nom: r.fichier_nom || "fichier", type: r.fichier_type || "", taille: Number(r.fichier_taille) || 0, categorie: r.categorie || "autres", url } : null,
    cite: r.reply_to_id ? { id: r.reply_to_id, nom: r.reply_nom || "", extrait: r.reply_extrait || "" } : null,
    reactions: reactionsPropres(r.reactions),
    supprime: !!r.supprime_le,
  };
}
