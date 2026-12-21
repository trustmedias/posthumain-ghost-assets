// GUIDES — CAPTURES D'ÉCRAN OFFICIELLES, 2/3 (21/12/2026). Nœud « Captures — figures », avant « Charts a rendre ? ».
// Assemble les captures téléversées par « Ghost — upload capture » (une ligne par capture, même ordre que « Captures —
// recherche ») en figures Ghost. Sort TOUJOURS une seule ligne : celle de « Photos — figures », avec les captures en plus.
// Le rapport des photos y est remis d'aplomb : « Photos — recherche » note « retirée » tout marqueur de capture (elle ne les
// traite pas) ; ces lignes sont remplacées par ce qui est vraiment arrivé à chaque capture. « Prepare notif brouillon » lit ici.
let base = {};
try { base = $("Photos — figures").first().json || {}; } catch (e) { base = {}; }
const out = Object.assign({}, base, { captures: [], capturesReport: [] });
try {
  const esc = (s) => String(s || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  let src = [];
  try { src = $("Captures — recherche").all().map((i) => i.json || {}); } catch (e) { src = []; }
  const premier = src[0] || {};
  const rapport = Array.isArray(premier.capturesReport) ? premier.capturesReport.slice() : [];
  if (premier.noCapture !== true && src.length) {
    const ups = $input.all().map((i) => i.json || {});
    src.forEach((p, i) => {
      if (!p || !p.placeholder) return;
      const up = ups[i] || {}, url = up.images && up.images[0] && up.images[0].url;
      if (!url) { rapport.push("🖥️ " + p.placeholder + " retirée : téléversement Ghost impossible"); return; }
      const cap = String(p.caption || "").replace(/[ .]+$/, "");
      const figureHtml = '<figure class="kg-card kg-image-card kg-card-hascaption"><img src="' + esc(url) + '" class="kg-image" alt="' + esc(cap) + '" loading="lazy"' + (p.w && p.h ? ' width="' + p.w + '" height="' + p.h + '"' : '') + '><figcaption>' + esc(cap) + ' – © ' + esc(p.credit) + '</figcaption></figure>';
      out.captures.push({ placeholder: p.placeholder, figureHtml, url, source: p.source, page: p.page, credit: p.credit, caption: cap, lang: p.lang });
      rapport.unshift("🖥️ " + p.placeholder + " : capture officielle, " + cap + " (© " + p.credit + ", " + p.page + ")" + (p.lang && p.lang !== "fr" ? " — interface en « " + p.lang + " », à vérifier" : ""));
    });
  }
  out.capturesReport = rapport;
  const caps = (Array.isArray(premier.capturesMarkers) ? premier.capturesMarkers : []).map((m) => String(m).toUpperCase());
  if (caps.length) {
    const vise = (t) => { const u = String(t || "").toUpperCase(); return caps.some((m) => u.indexOf(m) !== -1); };
    out.photosDropped = (Array.isArray(base.photosDropped) ? base.photosDropped : []).filter((d) => !vise(d && d.placeholder));
    out.photosReport = (Array.isArray(base.photosReport) ? base.photosReport : []).filter((l) => !(String(l).indexOf("📷") === 0 && vise(l))).concat(rapport);
  }
} catch (e) { out.captures = []; }
return [{ json: out }];
