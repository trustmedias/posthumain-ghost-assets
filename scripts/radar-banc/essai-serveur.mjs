// Banc d'essai hors ligne de wl-radar (28/12/2026) : le VRAI index.ts, faux Airtable, fausse base, fausse Usine, jeton signé ici.
// deno run -A scripts/radar-banc/essai-serveur.mjs   (tout doit être ✓). Rien ne sort : toute adresse inconnue est refusée.
for (const [k, v] of Object.entries({ SUPABASE_URL: "https://base.test", SUPABASE_SERVICE_ROLE_KEY: "x", AIRTABLE_TOKEN: "t", TV_ADMIN_SECRET: "sec", GHOST_ADMIN_API_KEY: "ab:" + "cd".repeat(32) })) Deno.env.set(k, v);
let ko = 0; const dit = (ok, t) => { if (!ok) ko++; console.log((ok ? "✓ " : "✗ ") + t); };
const cle = await crypto.subtle.generateKey({ name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-512" }, true, ["sign", "verify"]);
const jwk = { ...(await crypto.subtle.exportKey("jwk", cle.publicKey)), kid: "k" };
const b64 = (x) => btoa(typeof x === "string" ? x : String.fromCharCode(...x)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const jeton = async (sub) => { const a = b64(JSON.stringify({ alg: "RS512", kid: "k" })) + "." + b64(JSON.stringify({ sub, exp: Date.now() / 1000 + 600, iss: "https://posthumain.com/members/api" })); return a + "." + b64(new Uint8Array(await crypto.subtle.sign("RSASSA-PKCS1-v1_5", cle.privateKey, new TextEncoder().encode(a)))); };
let R, reglages, usine, appels, panne = false;
const rec = (n, f) => ({ id: "rec" + String(n).padStart(14, "0"), fields: { Status: "new", CreatedAt: new Date(Date.now() - 3600e3).toISOString(), ...f } });
const neuf = () => { usine = 200; appels = []; reglages = {}; R = [
  rec(1, { Title: "Premium A", Type: "premium", Source: "EVERGREEN", Score: 70, Rationale: "motif A" }), rec(2, { Title: "Premium B", Type: "premium", Source: "EVERGREEN", Score: 67 }),
  rec(3, { Title: "Actu C", Type: "actu", Score: 54, Rationale: "motif C" }), rec(4, { Title: "Actu D", Type: "actu", Score: 46 }),
  rec(5, { Title: "Vote", Type: "premium", Choisir: true, URL: "https://posthumain.com/vote?tour=2027-01", Score: 100 }), rec(6, { Title: "Rédigé", Type: "actu", Status: "drafted" })]; };
const J = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { "content-type": "application/json" } });
const filtre = (f) => R.filter((x) => { const g = x.fields, v = String(g.URL || "").startsWith("https://posthumain.com/vote");
  if (f === "{Status}='new'") return g.Status === "new";
  if (f === "AND({Choisir}=1,{Status}='new')") return g.Choisir && g.Status === "new";
  if (f === "AND({Status}='new',{Type}='premium',NOT({Choisir}))") return g.Status === "new" && g.Type === "premium" && !g.Choisir;
  if (f.startsWith("AND(LEFT({URL}")) return v && ["new", "skipped"].includes(g.Status);
  if (f.startsWith("AND({Status}='skipped',FIND('[écarté depuis le Radar le '")) return g.Status === "skipped" && String(g.Rationale || "").includes("[écarté depuis le Radar le ");
  if (f.startsWith("AND({Type}='actu',OR({Status}='drafted'")) return g.Type === "actu" && ["drafted", "approved", "published"].includes(g.Status);
  throw new Error("formule inconnue du banc : " + f); });
globalThis.fetch = async (u, o = {}) => {
  const url = new URL(typeof u === "string" ? u : u.url), m = (o.method || u.method || "GET").toUpperCase(), corps = o.body ? JSON.parse(o.body) : null;
  if (url.pathname.endsWith("jwks.json")) return J({ keys: [jwk] });
  if (url.hostname === "base.test") {
    if (url.pathname.endsWith("/wl_equipe")) return J([{ id: "jonathan", nom: "Jonathan", email: "chef@test.fr", role: "chef", actif: true }, { id: "valisoa", nom: "Valisoa", email: "j@test.fr", role: "journaliste", actif: true }]);
    if (url.pathname.endsWith("/wl_reglages")) { if (m === "POST") { for (const x of [].concat(corps)) reglages[x.cle] = x.valeur; return new Response(null, { status: 201 }); } const c = (url.searchParams.get("cle") || "").replace("eq.", ""); return J(c in reglages ? [{ valeur: reglages[c] }] : []); }
    if (url.pathname.endsWith("/vote_propositions")) return panne ? J({ message: "panne" }, 500) : J([{ titre: "Lire dans les  pensées ?", detail: "Neuralink", created_at: "2026-12-01", membre_nom: "Secret" }]);
    if (url.pathname.endsWith("/vote_sujets")) return J([{ id: 7, titre: "Implants" }, { id: 8, titre: "Agents" }]);
    if (url.pathname.endsWith("/vote_votes")) return J([{ cible_id: 7 }, { cible_id: 7 }, { cible_id: 8 }]);
    if (url.pathname.endsWith("/vote_tours")) return J([{ gagnant_titre: "Télépathie", gagnant_votes: 9, test: false }, { gagnant_titre: "Essai", gagnant_votes: 1, test: true }]);
    return J([]);
  }
  if (url.hostname === "api.airtable.com" && url.pathname.endsWith("/ConvLeaderboard")) return J({ records: [{ fields: { Title: "Récent", ConvJ14: 0, PublishedAt: new Date(Date.now() - 3 * 864e5).toISOString() } }, { fields: { Title: "Ancien", ConvJ14: 6, PublishedAt: new Date(Date.now() - 90 * 864e5).toISOString() } }] });
  if (url.hostname === "api.airtable.com") {
    const id = url.pathname.split("/")[4];
    if (m === "POST") { const n = rec(50 + R.length, {}); Object.assign(n.fields, corps.fields); R.push(n); return J(n); }
    if (id) { const x = R.find((y) => y.id === id); if (!x) return J({ error: "NOT_FOUND" }, 404); if (m === "PATCH") Object.assign(x.fields, corps.fields); return J(structuredClone(x)); }
    return J({ records: structuredClone(filtre(url.searchParams.get("filterByFormula"))) });
  }
  if (url.hostname === "the-last-journal.ghost.io" && /tag:premium\+status:\[draft,scheduled,published\]/.test(url.searchParams.get("filter"))) return J({ posts: [{ title: "Télépathie, brouillon", status: "draft", created_at: "2026-12-02T10:00:00Z" }] });
  if (url.pathname === "/webhook/posthumain-radar-premium") { appels.push(new Headers(o.headers).get("x-tv-secret")); if (usine === 0) throw new Error("réseau"); return J({}, usine); }
  throw new Error("adresse non prévue : " + url);
};
let gere; Deno.serve = (...a) => { gere = a.find((x) => typeof x === "function"); return {}; };
await import("../../supabase/functions/wl-radar/index.ts");
const chef = await jeton("chef@test.fr"), jour = await jeton("j@test.fr");
const ap = async (b, token = chef) => await (await gere(new Request("https://f.test", { method: "POST", body: JSON.stringify({ token, ...b }) }))).json();
const id = (n) => rec(n, {}).id, f = (n) => R.find((x) => x.id === id(n)).fields;
neuf();
let r = await ap({ action: "radar" }); dit(r.ok && r.sujets.length === 4 && r.votes.length === 1 && !r.ecartes.length && r.premium_en_cours === "", "lecture : 4 sujets, le vote à part, rien d'écarté");
r = await ap({ action: "ecarter", id: id(3) }); dit(r.ok && f(3).Status === "skipped" && /^motif C \[écarté depuis le Radar le \d\d\/\d\d\]$/.test(f(3).Rationale), "actu écartée, trace : " + f(3).Rationale);
r = await ap({ action: "radar" }); dit(r.ecartes.length === 1 && r.sujets.length === 3, "elle passe dans les sujets écartés");
r = await ap({ action: "ecarter", id: id(3) }); dit(!r.ok, "deux fois : refusé (" + r.why + ")");
r = await ap({ action: "remettre", id: id(3) }); dit(r.ok && f(3).Status === "new" && f(3).Choisir === false && f(3).Rationale === "motif C", "remise : simple proposition, trace retirée");
r = await ap({ action: "ecarter", id: id(6) }); dit(!r.ok && f(6).Status === "drafted", "sujet déjà rédigé : refusé");
await ap({ action: "choisir", id: id(1) }); r = await ap({ action: "choisir", id: id(2) }); dit(f(1).Choisir === false && f(2).Choisir === true && f(5).Choisir === true, "un seul premium retenu, le sujet du public n'est pas touché");
r = await ap({ action: "choisir", id: id(4) }); dit(f(4).Choisir === true && f(2).Choisir === true, "choisir une actu ne décoche pas le premium");
r = await ap({ action: "imposer", titre: "Mon premium à moi", type: "premium" }); let mien = R.at(-1); dit(r.ok && f(2).Choisir === false && mien.fields.Choisir === true, "imposer un premium : il prend la place du sujet proposé");
await ap({ action: "choisir", id: id(1) }); const ordre = R.filter((x) => x.fields.Choisir && x.fields.Type === "premium" && !x.fields.URL).sort((a, b) => (b.fields.Priorite || 0) - (a.fields.Priorite || 0) || b.fields.Score - a.fields.Score);
dit(ordre[0].id === id(1) && mien.fields.Choisir === true, "changer d'avis ensuite : le dernier choisi passe devant, le sujet imposé reste en réserve");
await ap({ action: "imposer", titre: "Encore un autre premium", type: "premium" }); const o2 = R.filter((x) => x.fields.Choisir && x.fields.Type === "premium" && !x.fields.URL).sort((a, b) => (b.fields.Priorite || 0) - (a.fields.Priorite || 0) || b.fields.Score - a.fields.Score); dit(o2[0].fields.Title === "Encore un autre premium", "imposer après coup : le dernier imposé passe devant");
neuf(); r = await ap({ action: "ecarter", id: id(5) }); dit(r.ok && f(5).Status === "skipped" && !f(5).Rationale, "sujet du public : comme avant"); r = await ap({ action: "remettre", id: id(5) }); dit(f(5).Choisir === true, "sujet du public remis : coché, comme avant");
neuf(); await ap({ action: "choisir", id: id(2) }); r = await ap({ action: "autres_premiums" }); dit(r.ok && r.ecartes === 1 && f(1).Status === "skipped" && f(2).Status === "new" && f(3).Status === "new" && f(5).Status === "new" && appels[0] === "sec", "d'autres sujets : seul le premium non retenu sort, actus et vote intacts, Usine appelée avec le secret");
r = await ap({ action: "radar" }); dit(!!r.premium_en_cours, "recherche annoncée en cours"); r = await ap({ action: "autres_premiums" }); dit(!r.ok && appels.length === 1, "deux clics : une seule recherche");
R.push(rec(20, { Title: "Neuf", Type: "premium", Source: "EVERGREEN", Score: 80, CreatedAt: new Date(Date.now() + 1000).toISOString() })); r = await ap({ action: "radar" }); dit(r.premium_en_cours === "", "nouveaux sujets arrivés : fin de l'attente");
for (const [c, n] of [[404, "webhook absent"], [0, "réseau coupé"]]) { neuf(); usine = c; r = await ap({ action: "autres_premiums" }); dit(!r.ok && f(1).Status === "new" && f(1).Rationale === "motif A" && f(2).Status === "new" && !reglages.radar_premium_lance_le, n + " : tout est remis en place, on peut réessayer (" + r.why + ")"); }
neuf(); for (const a of ["ecarter", "remettre", "autres_premiums", "choisir"]) { r = await ap({ action: a, id: id(1) }, jour); dit(!r.ok && f(1).Status === "new", "journaliste, " + a + " : refusé"); }
r = await ap({ action: "radar" }, "faux.jeton.x"); dit(!r.ok, "jeton invalide : refusé");
const mat = async (sec) => await (await gere(new Request("https://f.test", { method: "POST", headers: sec ? { "x-tv-secret": sec } : {}, body: JSON.stringify({ action: "matiere_premium" }) }))).json();
neuf(); dit(!(await mat("")).ok && !(await mat("faux")).ok, "matière du Radar premium : secret exigé");
r = await mat("sec"); dit(r.ok && r.voeux[0].t === "Lire dans les pensées ?" && !JSON.stringify(r).includes("Secret") && r.sujets[0].votes === 2 && r.gagnants.length === 1 && r.actus[0].t === "Rédigé", "matière : souhaits sans nom de lecteur, votes, actus déjà parues");
dit(r.ecrits.length === 1 && r.ecrits[0].t === "Télépathie, brouillon", "matière : un premium encore en brouillon compte comme déjà écrit");
dit(r.resultats[0].partiel === true && r.resultats[1].partiel === false && r.resultats[1].payants === 6, "matière : premium de moins de 14 jours marqué partiel");
panne = true; r = await mat("sec"); panne = false; dit(r.ok && !r.voeux.length && r.actus.length === 1, "matière : une lecture en panne ne vide pas les autres");
console.log(ko ? "\n" + ko + " échec(s)" : "\nTout est ✓"); Deno.exit(ko ? 1 : 0);
