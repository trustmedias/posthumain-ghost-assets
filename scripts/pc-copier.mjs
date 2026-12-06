// Émission IA (06/12/2026) : recopie supabase/functions/_shared/pc.ts en « pc.ts » à côté de chaque fonction pc-*,
// puis vérifie que les copies sont identiques. Usage : node scripts/pc-copier.mjs  (sans argument : vérification seule avec --verifier)
import { readFileSync, writeFileSync } from "node:fs";
const FONCTIONS = ["pc-realisateur", "pc-public", "pc-regie", "pc-telegram"];
const src = readFileSync("supabase/functions/_shared/pc.ts", "utf8");
const verifier = process.argv.includes("--verifier");
let ko = 0;
for (const f of FONCTIONS) {
  const p = `supabase/functions/${f}/pc.ts`;
  let cur = ""; try { cur = readFileSync(p, "utf8"); } catch { /* absente */ }
  if (cur === src) continue;
  if (verifier) { console.error("✗ " + p + " n'est pas une copie à jour de _shared/pc.ts"); ko++; }
  else { writeFileSync(p, src); console.log("→ " + p); }
}
if (ko) process.exit(1);
console.log("✓ pc.ts identique dans " + FONCTIONS.join(", "));
