// GUIDES — CAPTURES D'ÉCRAN OFFICIELLES, 1/3 (21/12/2026, Jonathan : « montrer de vraies captures issues de guides officiels,
// 2 ou 3 images de plus, que pour les guides, concentrées dans les parties guide ; ma journaliste validera »).
// Nœud « Captures — recherche », juste après « Photos — figures ». La rédaction d'un guide déclare une capture comme une photo
// ([[PHOTO_n]] dans l'étape, "capture": true, pages officielles où elle figure). « Photos — recherche » refuse toute capture
// d'écran (elle ne garde que des photos) : ce nœud reprend celles qu'elle a laissées, les cherche sur les pages OFFICIELLES
// données (domaines de l'éditeur seulement), les fait juger à l'œil (bon écran, lisible, rien de privé) et sort une ligne par
// capture pour « Ghost — upload capture ». Sans capture : une ligne { noCapture: true }.
// Sans danger : un marqueur non servi est retiré par « Photos — insertion », comme toute photo introuvable. Ne bloque jamais.
const rapport = [], marqueurs = [];
const rien = () => [{ json: { noCapture: true, capturesReport: rapport, capturesMarkers: marqueurs } }];
try {
  const T0 = Date.now(), DELAI = 150000, reste = () => DELAI - (Date.now() - T0);
  const MAX_CAPTURES = 3, MAX_PAGES = 3, MAX_ESSAIS = 6, MIN_OCTETS = 12 * 1024, MAX_OCTETS = 3.6 * 1024 * 1024, MIN_LARGEUR = 480;
  const MODELES = ["claude-opus-5-5", "claude-sonnet-4-6"];
  const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0 Safari/537.36";
  const http = (o) => this.helpers.httpRequest(o);
  let base = {}, art = {}, cfg = {};
  try { base = $("Photos — figures").first().json || {}; } catch (e) { base = {}; }
  try { art = $("Parse article JSON").first().json.art || {}; } catch (e) { art = {}; }
  try { cfg = $("Config usine").first().json || {}; } catch (e) { cfg = {}; }
  const key = String(cfg.POSTHUMAIN_ANTHROPIC_KEY || "");
  const html = String(art.html || "");
  // Dans le champ photos, une capture s'écrit « CAPTURE:[[PHOTO_n]] » : « Photos — recherche » ne la prend alors pas pour une photo (ni recherche, ni place).
  const marqueur = (s) => { let t = String(s || "").trim().toUpperCase(); if (t.indexOf("CAPTURE:") === 0) t = t.slice(8).trim(); return (t.indexOf("[[PHOTO_") === 0 && t.slice(-2) === "]]" && /^[0-9]+$/.test(t.slice(8, -2))) ? t : ""; };
  const deja = new Set((Array.isArray(base.photos) ? base.photos : []).map((p) => marqueur(p && p.placeholder)));
  const toutes = (Array.isArray(art.photos) ? art.photos : []).filter((p) => p && (p.capture === true || String(p.kind || "").toLowerCase() === "capture" || String(p.placeholder || "").trim().toUpperCase().indexOf("CAPTURE:") === 0) && marqueur(p.placeholder) && html.toUpperCase().indexOf(marqueur(p.placeholder)) !== -1 && !deja.has(marqueur(p.placeholder)));
  toutes.forEach((p) => { if (marqueurs.indexOf(marqueur(p.placeholder)) === -1) marqueurs.push(marqueur(p.placeholder)); });
  const specs = toutes.slice(0, MAX_CAPTURES);
  toutes.slice(MAX_CAPTURES).forEach((p) => rapport.push("🖥️ " + marqueur(p.placeholder) + " retirée : plafond de " + MAX_CAPTURES + " captures"));
  if (!specs.length) return rien();
  if (!key) { rapport.push("🖥️ captures ignorées (clé Anthropic absente)"); return rien(); }

  const P = (u) => { const m = String(u || "").match(/^(https?):[/][/]([^/?#]+)([^?#]*)([?][^#]*)?/i); return m ? { proto: m[1].toLowerCase(), host: m[2].toLowerCase(), path: m[3] || "/" } : null; };
  const domaine = (u) => { const x = P(u); return x ? x.host.replace(/^www[.]/, "").replace(/:[0-9]+$/, "") : ""; };
  const abs = (u, page) => {
    let s = String(u || "").trim().split("&amp;").join("&"); const d = s.indexOf("#"); if (d >= 0) s = s.slice(0, d);
    if (!s || /^(data|javascript|mailto|tel|blob):/i.test(s)) return "";
    if (/^https?:[/][/]/i.test(s)) return P(s) ? s : "";
    const b = P(page); if (!b) return "";
    if (s.indexOf("//") === 0) return b.proto + ":" + s;
    if (s[0] === "/") return b.proto + "://" + b.host + s;
    if (s.indexOf("..") !== -1 || /^[a-z][a-z0-9+.-]*:/i.test(s)) return "";
    return b.proto + "://" + b.host + b.path.replace(/[^/]*$/, "") + s;
  };
  const officiel = (u, spec) => {
    const d = domaine(u); if (!d) return false;
    const md = (Array.isArray(spec.maker_domains) ? spec.maker_domains : []).map((x) => domaine(String(x).indexOf("//") === -1 ? "https://" + String(x) : String(x))).filter(Boolean);
    return md.some((m) => d === m || d.slice(-(m.length + 1)) === "." + m);
  };
  const attr = (tag, a) => { const i = tag.toLowerCase().indexOf(" " + a + "="); if (i < 0) return ""; const k = i + a.length + 2, q = tag[k]; if (q !== String.fromCharCode(34) && q !== String.fromCharCode(39)) return ""; const j = tag.indexOf(q, k + 1); return j < 0 ? "" : tag.slice(k + 1, j); };
  const MAUVAIS = /[.](svg|gif|ico)([?]|$)|^data:|logo|icon|avatar|sprite|favicon|placeholder|gravatar|emoji|badge|author|profile|pixel|spacer|1x1/i;
  const images = (h, page) => {
    const out = [], vus = new Set(); let i = 0; const low = h.toLowerCase();
    while (out.length < 40) {
      const a = low.indexOf("<img", i); if (a < 0) break; const z = h.indexOf(">", a); if (z < 0) break; i = z + 1;
      const tag = h.slice(a, z + 1).split(String.fromCharCode(10)).join(" ");
      let u = attr(tag, "data-src") || attr(tag, "src");
      const ss = attr(tag, "srcset") || attr(tag, "data-srcset");
      if (ss) { const parts = ss.split(",").map((x) => x.trim().split(" ")[0]).filter(Boolean); if (parts.length) u = parts[parts.length - 1]; }
      u = abs(u, page); if (!u || MAUVAIS.test(u) || vus.has(u)) continue;
      vus.add(u); out.push({ url: u, alt: attr(tag, "alt"), page });
    }
    return out;
  };
  const type = (buf) => {
    if (!buf || buf.length < 32) return null;
    if (buf[0] === 0xFF && buf[1] === 0xD8 && buf[2] === 0xFF) return { mime: "image/jpeg", ext: "jpg" };
    if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4E && buf[3] === 0x47) return { mime: "image/png", ext: "png" };
    if (buf.toString("ascii", 0, 4) === "RIFF" && buf.toString("ascii", 8, 12) === "WEBP") return { mime: "image/webp", ext: "webp" };
    return null;
  };
  const taille = (buf, mime) => {
    try {
      if (mime === "image/png") return { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) };
      if (mime === "image/webp") {
        const c = buf.toString("ascii", 12, 16);
        if (c === "VP8X") return { w: 1 + buf.readUIntLE(24, 3), h: 1 + buf.readUIntLE(27, 3) };
        if (c === "VP8 ") return { w: buf.readUInt16LE(26) & 0x3fff, h: buf.readUInt16LE(28) & 0x3fff };
        if (c === "VP8L") { const b = buf.readUInt32LE(21); return { w: (b & 0x3fff) + 1, h: ((b >> 14) & 0x3fff) + 1 }; }
      }
      if (mime === "image/jpeg") {
        let i = 2;
        while (i + 9 < buf.length) {
          if (buf[i] !== 0xFF) { i++; continue; }
          const m = buf[i + 1];
          if (m >= 0xC0 && m <= 0xCF && m !== 0xC4 && m !== 0xC8 && m !== 0xCC) return { w: buf.readUInt16BE(i + 7), h: buf.readUInt16BE(i + 5) };
          i += 2 + buf.readUInt16BE(i + 2);
        }
      }
    } catch (e) {}
    return { w: 0, h: 0 };
  };
  const page = async (u) => { const r = await http({ method: "GET", url: u, headers: { "User-Agent": UA, Accept: "text/html,application/xhtml+xml" }, timeout: 15000, json: false, encoding: "text" }); return typeof r === "string" ? r : String((r && r.body) || r || ""); };
  const image = async (c) => {
    const r = await http({ method: "GET", url: c.url, headers: { "User-Agent": UA, Accept: "image/png,image/jpeg,image/webp,image/*;q=0.8" }, timeout: 15000, json: false, encoding: "arraybuffer" });
    const brut = (r && r.body !== undefined && !(r instanceof ArrayBuffer) && !Buffer.isBuffer(r)) ? r.body : r;
    const buf = Buffer.isBuffer(brut) ? brut : Buffer.from(brut);
    const t = type(buf); if (!t) throw new Error("pas une image");
    if (buf.length < MIN_OCTETS || buf.length > MAX_OCTETS) throw new Error("taille");
    const d = taille(buf, t.mime); if (d.w && d.w < MIN_LARGEUR) throw new Error("trop petite");
    return Object.assign({}, c, { buf, mime: t.mime, ext: t.ext, w: d.w, h: d.h });
  };
  const JUGE = 'You check SCREENSHOTS before they are published inside a French step-by-step guide. For each numbered candidate image, answer strictly from what you see. Return ONLY a JSON object: {"items":[{"n":1,"screenshot":true,"match":"yes","readable":true,"lang":"fr","private":false,"watermark":false,"caption":"..."}],"best":1}. "screenshot": true only for a real capture of a software or web interface (not a photo, not a marketing illustration, not a diagram, not a logo). "match": "yes" only if it shows the exact screen or setting described in WANTED; "partial" or "no" otherwise. "readable": true if the labels can be read without zooming on a phone. "lang": language of the interface: "fr", "en" or "other". "private": true if a real person name, an email address, a phone number or a face is visible. "watermark": true if a third-party watermark or overlaid promotional text is present. "caption": one short French sentence saying what the screen shows and where to look, no final period, no brand praise. "best": the number of the best candidate that has screenshot true, match yes, readable true, private false and watermark false (prefer lang fr), or null if none.';
  const juger = async (cands, spec) => {
    const content = [{ type: "text", text: "WANTED: " + String(spec.show || spec.caption || "").slice(0, 400) + " — product: " + String(spec.object || spec.maker || "").slice(0, 120) }];
    cands.forEach((c, i) => { content.push({ type: "text", text: "Candidate " + (i + 1) + (c.alt ? " (alt: " + String(c.alt).slice(0, 120) + ")" : "") }); content.push({ type: "image", source: { type: "base64", media_type: c.mime, data: c.buf.toString("base64") } }); });
    for (const model of MODELES) {
      try {
        const r = await http({ method: "POST", url: "https://api.anthropic.com/v1/messages", headers: { "x-api-key": key, "anthropic-version": "2023-06-01", "content-type": "application/json" }, body: { model, max_tokens: 2000, system: JUGE, messages: [{ role: "user", content }] }, json: true, timeout: Math.max(15000, Math.min(90000, reste() - 5000)) });
        const txt = ((r && r.content) || []).filter((b) => b && b.type === "text").map((b) => b.text).join(" ");
        const a = txt.indexOf("{"), z = txt.lastIndexOf("}"); if (a < 0 || z <= a) continue;
        const j = JSON.parse(txt.slice(a, z + 1));
        const bons = (Array.isArray(j.items) ? j.items : []).filter((x) => x && x.screenshot === true && String(x.match || "").toLowerCase() === "yes" && x.readable === true && x.private !== true && x.watermark !== true && cands[Number(x.n) - 1]);
        bons.sort((x, y) => (Number(y.n) === Number(j.best) ? 1 : 0) - (Number(x.n) === Number(j.best) ? 1 : 0) || (String(y.lang) === "fr" ? 1 : 0) - (String(x.lang) === "fr" ? 1 : 0));
        return bons.map((x) => ({ c: cands[Number(x.n) - 1], lang: String(x.lang || ""), caption: String(x.caption || "").trim() }));
      } catch (e) { continue; }
    }
    return null;
  };
  let slug = "guide";
  try { slug = String(art.title || "").normalize("NFD").replace(/[^a-zA-Z0-9]+/g, "-").toLowerCase().replace(/^-+|-+$/g, "").slice(0, 50) || "guide"; } catch (e) {}
  const une = async (spec) => {
    const tag = marqueur(spec.placeholder);
    let cands = [];
    const directe = abs(spec.image_url, "");
    if (directe && officiel(directe, spec)) cands.push({ url: directe, alt: "", page: directe });
    const pages = (Array.isArray(spec.page_urls) ? spec.page_urls : []).map((u) => String(u)).filter((u) => /^https:[/][/]/i.test(u) && officiel(u, spec)).slice(0, MAX_PAGES);
    if (!pages.length && !cands.length) return { tag, pourquoi: "aucune page officielle donnée" };
    const lus = await Promise.allSettled(pages.map((u) => page(u)));
    lus.forEach((r, i) => { if (r.status === "fulfilled" && r.value) cands = cands.concat(images(r.value, pages[i])); });
    if (!cands.length) return { tag, pourquoi: "aucune image sur la page officielle" };
    const charges = (await Promise.allSettled(cands.slice(0, MAX_ESSAIS * 2).map((c) => image(c)))).filter((r) => r.status === "fulfilled").map((r) => r.value).sort((a, b) => (b.w || 0) - (a.w || 0)).slice(0, MAX_ESSAIS);
    if (!charges.length) return { tag, pourquoi: "images illisibles ou trop petites" };
    if (reste() < 25000) return { tag, pourquoi: "temps écoulé" };
    const bons = await juger(charges, spec);
    if (!bons) return { tag, pourquoi: "contrôle à l'œil indisponible" };
    if (!bons.length) return { tag, pourquoi: "aucune capture ne montre l'écran attendu (" + charges.length + " examinée(s))" };
    return { tag, spec, bons };
  };
  const res = await Promise.all(specs.map((s) => une(s).catch((e) => ({ tag: marqueur(s.placeholder), pourquoi: "erreur : " + String((e && e.message) || e).slice(0, 100) }))));
  const prises = new Set(), choix = [];
  for (const r of res) {
    if (!r.bons) { rapport.push("🖥️ " + r.tag + " retirée : " + r.pourquoi); continue; }
    const b = r.bons.find((x) => !prises.has(x.c.url));
    if (!b) { rapport.push("🖥️ " + r.tag + " retirée : même capture qu'une autre étape"); continue; }
    prises.add(b.c.url); choix.push({ tag: r.tag, spec: r.spec, b });
  }
  if (!choix.length) return rien();
  const crypto = require("crypto");
  const [id, secret] = String(cfg.POSTHUMAIN_GHOST_ADMIN_KEY || "").split(":");
  const now = Math.floor(Date.now() / 1000), enc = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
  const h1 = enc({ alg: "HS256", typ: "JWT", kid: id }), h2 = enc({ iat: now, exp: now + 300, aud: "/admin/" });
  const token = h1 + "." + h2 + "." + crypto.createHmac("sha256", Buffer.from(secret, "hex")).update(h1 + "." + h2).digest("base64url");
  const ghostUrl = String(cfg.POSTHUMAIN_GHOST_URL || "").replace(/[/]$/, "");
  const out = [];
  for (const x of choix) {
    const c = x.b.c, n = x.tag.slice(8, -2), fileName = "capture-" + slug + "-" + n + "." + c.ext;
    let bin;
    try { bin = await this.helpers.prepareBinaryData(c.buf, fileName, c.mime); }
    catch (e) { bin = { data: c.buf.toString("base64"), mimeType: c.mime, fileName, fileExtension: c.ext }; }
    bin.fileName = fileName; bin.mimeType = c.mime;
    const credit = String(x.spec.maker || "").trim() || domaine(c.page || c.url);
    const caption = (x.b.caption || String(x.spec.caption || "")).replace(/[ .]+$/, "");
    out.push({ json: { noCapture: false, placeholder: x.tag, fileName, mime: c.mime, w: c.w, h: c.h, source: c.url, page: c.page, credit, caption, lang: x.b.lang, token, ghostUrl, capturesReport: rapport, capturesMarkers: marqueurs }, binary: { data: bin } });
  }
  return out;
} catch (e) {
  rapport.push("🖥️ captures abandonnées : " + String((e && e.message) || e).slice(0, 120));
  return rien();
}
