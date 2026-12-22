// Banc d'essai hors ligne de la page Posthumain TV (posthumain-tv.js) : fonds sans texte, chargement, mémoire (21/12/2026).
// Vraie page, faux serveurs (Ghost Content API, tv-admin, images). À rejouer avant toute évolution du haut de page ou de
// la fiche : node scripts/tv-banc/essai-page.mjs   (tout doit être ✓)
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const ICI = path.dirname(fileURLToPath(import.meta.url));
const JS = fs.readFileSync(path.join(ICI, '../../posthumain-tv.js'), 'utf8');
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
const FOND = 'https://posthumain-clips-fr.b-cdn.net/fonds-miniature/';
const meta = (o) => `<div class="ph-video-meta" ${Object.entries(o).map(([k, v]) => `data-${k}="${v}"`).join(' ')} hidden></div>`;
const POSTS = [
  { id: 'p1', title: 'Et si les antibiotiques cessaient de marcher ?', url: 'https://posthumain.com/videos/a/', feature_image: 'https://posthumain.com/content/images/2026/12/docu.jpg', custom_excerpt: 'Docu', published_at: new Date().toISOString(),
    html: meta({ source: 'bunny', bunny: '782049/aaaaaaaa-1111-2222-3333-444444444444', exclusive: '1', theme: 'vivant', series: 'etsi', duration: '851' }) },
  { id: 'p2', title: 'Parler sans bouger les lèvres : l’implant qui lit les mots', url: 'https://posthumain.com/videos/b/', feature_image: 'https://posthumain.com/content/images/2026/10/implant.jpg', custom_excerpt: 'Implant', published_at: '2026-10-21T16:00:00.000Z',
    html: meta({ youtube: 'AAAAAAAAAAA', theme: 'cerveau', series: 'comment', duration: '420' }) },
  { id: 'p3', title: 'Comment on fabrique une puce', url: 'https://posthumain.com/videos/c/', feature_image: 'https://posthumain.com/content/images/2026/10/puce.jpg', custom_excerpt: 'Puce', published_at: '2026-10-17T16:00:00.000Z',
    html: meta({ youtube: 'BBBBBBBBBBB', theme: 'ia', series: 'comment', duration: '400' }) },
  { id: 'p4', title: 'Sans fond déclaré', url: 'https://posthumain.com/videos/d/', feature_image: 'https://posthumain.com/content/images/2026/10/sans.jpg', custom_excerpt: 'Sans', published_at: '2026-10-13T16:00:00.000Z',
    html: meta({ youtube: 'CCCCCCCCCCC', theme: 'ia', series: '', duration: '380' }) },
];
const P_JOUR = { id: 'p5', title: 'Titre changé depuis (rattaché par le jour)', url: 'https://posthumain.com/videos/e/', feature_image: 'https://posthumain.com/content/images/2026/10/jour.jpg', custom_excerpt: 'Jour', published_at: '2026-10-19T16:45:00.000Z',
  html: meta({ youtube: 'DDDDDDDDDDD', theme: 'ia', series: 'comment', duration: '410' }) };
const P_DOUBLE = [1, 2].map((n) => ({ id: 'p6' + n, title: 'Deux vidéos le même jour ' + n, url: 'https://posthumain.com/videos/f' + n + '/', feature_image: 'https://posthumain.com/content/images/2026/10/double' + n + '.jpg', custom_excerpt: 'Double', published_at: '2026-10-15T1' + (5 + n) + ':00:00.000Z',
  html: meta({ youtube: 'EEEEEEEEEE' + n, theme: 'ia', series: '', duration: '400' }) }));
const FONDS_JOUR = [
  { url: FOND + '20261019-1540-comment-une-ia-ecrit-abc.jpg', titre: 'Le titre d’origine', bn: '', yt: '' },
  { url: FOND + '20261015-1540-comment-on-repere-abc.jpg', titre: 'Autre titre d’origine', bn: '', yt: '' },
  { url: FOND + '20261013-0949-a-abc.jpg', titre: 'A', bn: '', yt: '' }, { url: FOND + '20261013-1338-b-abc.jpg', titre: 'B', bn: '', yt: '' },
];
const FONDS = [
  { url: FOND + 'docu-abc.jpg', titre: 'Autre titre', bn: 'aaaaaaaa-1111-2222-3333-444444444444', yt: '' },            // par identifiant Bunny
  { url: FOND + 'implant-abc.jpg', titre: "Parler sans bouger les lèvres : l'implant qui lit les mots", bn: '', yt: '' }, // par titre (apostrophe différente)
  { url: FOND + 'puce-abc.jpg', titre: '', bn: '', yt: 'BBBBBBBBBBB' },                                                   // par identifiant YouTube
  { url: 'https://ailleurs.example/x.jpg', titre: 'Sans fond déclaré', bn: '', yt: '' },                                  // autre hôte : refusé
];
const PJ = ['../revision-banc/node_modules/player.js/dist/player-0.1.0.js'].map((f) => path.join(ICI, f)).find((f) => fs.existsSync(f));
const page_ = (carte) => `<!doctype html><html><head><meta charset="utf-8"><script data-key="k" data-api="https://ghost.test/ghost/api/content/"></script></head>
<body><h1>Posthumain TV</h1>${carte}<script src="https://posthumain.com/posthumain-tv.js"></script></body></html>`;
const HTML = `<!doctype html><html><head><meta charset="utf-8"><script data-key="k" data-api="https://ghost.test/ghost/api/content/"></script></head>
<body><div id="ph-catalogue"></div><script src="https://posthumain.com/posthumain-tv.js"></script></body></html>`;

let ok = 0, ko = 0;
const check = (nom, cond, detail) => { if (cond) { ok++; console.log('  ✓ ' + nom); } else { ko++; console.log('  ✗ ' + nom, detail !== undefined ? JSON.stringify(detail) : ''); } };

async function ouvrir(browser, { listeFonds = FONDS, fonds = 'ok', delai = 0, artCasse = false, viewport = { width: 1280, height: 800 }, stockage = null, stock = null, posts = POSTS, apiDelai = 0, apiPanne = false, url = 'https://posthumain.com/tv/', attendre = '#phc .phc-hero-art img', html = HTML } = {}) {
  const ctx = await browser.newContext({ viewport });
  const page = await ctx.newPage();
  const erreurs = [];
  page.on('pageerror', (e) => erreurs.push(String(e)));
  let appelsFonds = 0, appelsApi = 0;
  await page.route('**/*', async (route) => {
    const u = route.request().url();
    if (u.split('?')[0] === 'https://posthumain.com/tv/') return route.fulfill({ contentType: 'text/html', body: html });
    if (u === 'https://posthumain.com/posthumain-tv.js') return route.fulfill({ contentType: 'application/javascript', body: JS });
    if (u.startsWith('https://ghost.test/ghost/api/content/posts/')) {
      appelsApi++;
      if (apiDelai) await new Promise((r) => setTimeout(r, apiDelai));
      if (apiPanne) return route.fulfill({ status: 503, body: 'x' });
      return route.fulfill({ json: { posts: typeof posts === 'function' ? posts() : posts } });
    }
    if (u.startsWith('https://ghost.test/ghost/api/content/tiers/')) return route.fulfill({ json: { tiers: [] } });
    if (u.includes('/functions/v1/tv-admin')) {
      const b = JSON.parse(route.request().postData() || '{}');
      if (b.action === 'top') return route.fulfill({ json: { ok: true, top: [] } });
      if (b.action === 'fonds') {
        appelsFonds++;
        if (delai) await new Promise((r) => setTimeout(r, delai));
        if (fonds === 'panne') return route.fulfill({ status: 500, body: 'x' });
        if (fonds === 'coupe') return route.abort();
        return route.fulfill({ json: { ok: true, fonds: listeFonds } });
      }
      return route.fulfill({ status: 403, json: { error: 'forbidden' } });
    }
    if (u.startsWith(FOND)) return artCasse ? route.fulfill({ status: 404, body: '' }) : route.fulfill({ contentType: 'image/png', body: PNG });
    if (/\.(jpg|png)(\?|$)/.test(u)) return route.fulfill({ contentType: 'image/png', body: PNG });
    if (u.includes('/members/api/session')) return route.fulfill({ status: 200, contentType: 'text/plain', body: 'jeton' });
    if (u.includes('/members/api/')) return route.fulfill({ status: 204, body: '' });
    if (u.includes('/functions/v1/tv-play')) return route.fulfill({ json: { url: 'https://iframe.mediadelivery.net/embed/782049/aaaaaaaa-1111-2222-3333-444444444444', expires: 0 } });
    if (u.startsWith('https://iframe.mediadelivery.net/')) return route.fulfill({ contentType: 'text/html', body: '<!doctype html><body style="background:#000">lecteur</body>' });
    if (u.startsWith('https://assets.mediadelivery.net/playerjs/')) return PJ ? route.fulfill({ contentType: 'application/javascript', body: fs.readFileSync(PJ, 'utf8') }) : route.abort();
    if (u.includes('/functions/v1/')) return route.fulfill({ json: {} });
    return route.abort();
  });
  const depot = Object.assign({}, stock || {}, stockage ? { 'ph-tv-fonds': stockage } : {});
  if (Object.keys(depot).length) await ctx.addInitScript((d) => { try { for (const k in d) localStorage.setItem(k, d[k]); } catch (e) {} }, depot);
  const t0 = Date.now();
  await page.goto(url, { waitUntil: 'commit' });
  if (attendre) await page.locator(attendre).first().waitFor({ state: 'attached', timeout: 15000 });
  return { ctx, page, erreurs, appels: () => appelsFonds, appelsApi: () => appelsApi, ms: Date.now() - t0 };
}
// la page vit dans un DOM fantôme (attachShadow) : tout passe par les sélecteurs de Playwright, qui le traversent
const hero = (page) => page.locator('#phc .phc-hero-art img').first().getAttribute('src');
const attendreHero = async (page, test, ms = 8000) => {
  const fin = Date.now() + ms;
  while (Date.now() < fin) { if (test(await hero(page))) return true; await page.waitForTimeout(100); }
  return false;
};
const ouvrirFiche = async (page, id) => {
  await page.locator('#phc .phc-card[data-open="' + id + '"]').first().click();
  const img = page.locator('#phc .phc-sheet-art img').first();
  await img.waitFor({ state: 'attached', timeout: 5000 });
  return [await img.getAttribute('src'), await img.getAttribute('data-full')];
};
const fermerFiche = async (page) => {
  await page.locator('#phc .phc-sheet [data-close]').first().click();
  await page.locator('#phc .phc-sheet').waitFor({ state: 'detached', timeout: 5000 }).catch(() => {});
};

const browser = await chromium.launch();
try {
  console.log('Fonds disponibles');
  let t = await ouvrir(browser);
  check('haut de page : image sans texte du docu (identifiant Bunny)', (await hero(t.page)) === FOND + 'docu-abc.jpg', await hero(t.page));
  const cartes = await t.page.locator('#phc .phc-thumb img').evaluateAll((l) => l.map((i) => i.getAttribute('src')));
  check('catalogue : les cartes gardent la miniature avec titre', cartes.length >= 4 && cartes.every((s) => !s.includes('fonds-miniature')), cartes.slice(0, 4));
  const arts = await t.page.locator('#phc [data-art-de]').count();
  check('une seule image sans texte au départ (le haut de page)', arts === 1, arts);
  await t.ctx.close();

  t = await ouvrir(browser);
  let f = await ouvrirFiche(t.page, 'AAAAAAAAAAA');
  check('fiche : image sans texte trouvée par le titre (apostrophe et accents différents)', f[0] === FOND + 'implant-abc.jpg', f);
  check('fiche : la miniature reste en secours (data-full)', /implant\.jpg$/.test(f[1]), f);
  await fermerFiche(t.page);
  f = await ouvrirFiche(t.page, 'BBBBBBBBBBB');
  check('fiche : image sans texte trouvée par l’identifiant YouTube', f[0] === FOND + 'puce-abc.jpg', f);
  await fermerFiche(t.page);
  f = await ouvrirFiche(t.page, 'CCCCCCCCCCC');
  check('fiche sans fond déclaré (ou fond d’un autre hôte) : miniature habituelle', /size\/w1200\/2026\/10\/sans\.jpg$/.test(f[0]), f);
  check('aucune erreur de la page', t.erreurs.length === 0, t.erreurs);
  const garde = await t.page.evaluate(() => JSON.parse(localStorage.getItem('ph-tv-fonds') || 'null'));
  check('liste gardée dans le navigateur, sans l’autre hôte', garde && garde.l.length === 3, garde && garde.l.length);
  await t.ctx.close();

  console.log('Titre changé depuis le rendu : rattachement par le jour');
  const P13 = { id: 'p7', title: 'Seule vidéo du 13, deux fonds ce jour-là', url: 'https://posthumain.com/videos/g/', feature_image: 'https://posthumain.com/content/images/2026/10/treize.jpg', custom_excerpt: 'Treize', published_at: '2026-10-13T16:00:00.000Z',
    html: meta({ youtube: 'FFFFFFFFFFF', theme: 'ia', series: '', duration: '400' }) };
  t = await ouvrir(browser, { posts: [P_JOUR, P13].concat(P_DOUBLE), listeFonds: FONDS_JOUR });
  f = await ouvrirFiche(t.page, 'DDDDDDDDDDD');
  check('une seule vidéo YouTube et un seul fond ce jour-là : image sans texte', f[0] === FOND + '20261019-1540-comment-une-ia-ecrit-abc.jpg', f);
  await fermerFiche(t.page);
  f = await ouvrirFiche(t.page, 'EEEEEEEEEE1');
  check('deux vidéos le même jour : pas de rattachement, miniature habituelle', /double1\.jpg$/.test(f[0]), f);
  await fermerFiche(t.page);
  f = await ouvrirFiche(t.page, 'FFFFFFFFFFF');
  check('deux fonds le même jour : pas de rattachement, miniature habituelle', /treize\.jpg$/.test(f[0]), f);
  check('rattachement par le jour : aucune erreur', t.erreurs.length === 0, t.erreurs);
  await t.ctx.close();

  console.log('Pannes : la page ne casse jamais');
  for (const [nom, opt] of [['tv-admin en erreur 500', { fonds: 'panne' }], ['tv-admin injoignable', { fonds: 'coupe' }]]) {
    t = await ouvrir(browser, opt);
    const h = await hero(t.page);
    check(nom + ' : miniature habituelle en haut de page', /size\/w1200\/2026\/12\/docu\.jpg$/.test(h), h);
    check(nom + ' : aucune erreur de la page', t.erreurs.length === 0, t.erreurs);
    await t.ctx.close();
  }
  t = await ouvrir(browser, { delai: 3000 });
  let h = await hero(t.page);
  check('liste lente (3 s) : la page s’affiche sans attendre, avec la miniature', /docu\.jpg$/.test(h), h);
  await attendreHero(t.page, (x) => x === FOND + 'docu-abc.jpg');
  h = await hero(t.page);
  check('liste lente : l’image sans texte remplace la miniature à son arrivée', h === FOND + 'docu-abc.jpg', h);
  check('liste lente : aucune erreur de la page', t.erreurs.length === 0, t.erreurs);
  await t.ctx.close();

  t = await ouvrir(browser, { artCasse: true });
  await attendreHero(t.page, (x) => /docu\.jpg$/.test(x));
  h = await hero(t.page);
  check('image sans texte introuvable (404) : retour à la miniature', /2026\/12\/docu\.jpg$/.test(h), h);
  await t.ctx.close();

  console.log('Mémoire du navigateur');
  const frais = JSON.stringify({ t: Date.now(), l: FONDS.slice(0, 3) });
  t = await ouvrir(browser, { stockage: frais, fonds: 'panne' });
  check('liste récente en mémoire : image sans texte tout de suite, sans appel', (await hero(t.page)) === FOND + 'docu-abc.jpg' && t.appels() === 0, [await hero(t.page), t.appels()]);
  await t.ctx.close();
  const vieux = JSON.stringify({ t: Date.now() - 13 * 3600000, l: [FONDS[0]] });
  t = await ouvrir(browser, { stockage: vieux });
  check('liste ancienne : servie tout de suite, puis rafraîchie', (await hero(t.page)) === FOND + 'docu-abc.jpg', await hero(t.page));
  await t.page.waitForTimeout(600);
  check('liste ancienne : un appel de rafraîchissement', t.appels() === 1, t.appels());
  await t.ctx.close();
  t = await ouvrir(browser, { stockage: '{pas du json' });
  check('mémoire abîmée : la page s’affiche quand même', (await hero(t.page)) === FOND + 'docu-abc.jpg' && t.erreurs.length === 0, [await hero(t.page), t.erreurs]);
  await t.ctx.close();

  console.log('Chargement : voile, squelettes, catalogue gardé en mémoire');
  t = await ouvrir(browser, { apiDelai: 1500, attendre: '#phc .phc-sk' });
  check('première visite : squelettes affichés sans attendre Ghost', t.ms < 1200 && (await t.page.locator('#phc .phc-sk').count()) >= 10, [t.ms, await t.page.locator('#phc .phc-sk').count()]);
  check('la coque (logo, onglets) est déjà là', (await t.page.locator('#phc .phc-top').count()) === 1 && (await t.page.locator('#phc .phc-tabs button').count()) === 3);
  await t.page.waitForFunction(() => document.documentElement.classList.contains('phtv-pret'), null, { timeout: 3000 }).catch(() => {});
  check('le voile de l’en-tête est retiré dès que l’application couvre l’écran', await t.page.evaluate(() => document.documentElement.classList.contains('phtv-pret')));
  await t.page.locator('#phc .phc-hero-art img').first().waitFor({ state: 'attached', timeout: 8000 });
  check('catalogue arrivé : plus aucun squelette', (await t.page.locator('#phc .phc-sk').count()) === 0, await t.page.locator('#phc .phc-sk').count());
  const garde2 = await t.page.evaluate(() => JSON.parse(localStorage.getItem('phc-cat') || 'null'));
  check('catalogue gardé dans le navigateur (sans l’image sans texte, qui a sa propre liste)', garde2 && garde2.v.length === 4 && garde2.v.every((v) => !('art' in v)), garde2 && garde2.v.length);
  check('première visite : aucune erreur', t.erreurs.length === 0, t.erreurs);
  await t.ctx.close();

  const cat = JSON.stringify({ t: Date.now(), v: garde2.v });
  t = await ouvrir(browser, { stock: { 'phc-cat': cat }, stockage: frais, apiDelai: 3000 });
  check('visite suivante : catalogue et image sans texte affichés sans attendre Ghost (3 s)', t.ms < 1500 && (await hero(t.page)) === FOND + 'docu-abc.jpg', [t.ms, await hero(t.page)]);
  check('visite suivante : jamais de squelette', (await t.page.locator('#phc .phc-sk').count()) === 0);
  await t.ctx.close();

  const NOUVEAU = { id: 'p9', title: 'Dévier un astéroïde', url: 'https://posthumain.com/videos/z/', feature_image: 'https://posthumain.com/content/images/2027/02/asteroide.jpg', custom_excerpt: 'Astéroïde', published_at: new Date().toISOString(),
    html: meta({ source: 'bunny', bunny: '782049/bbbbbbbb-1111-2222-3333-444444444444', exclusive: '1', theme: 'espace', series: '', duration: '800' }) };
  t = await ouvrir(browser, { stock: { 'phc-cat': cat }, stockage: frais, apiDelai: 700, posts: [NOUVEAU].concat(POSTS) });
  await t.page.locator('#phc .phc-card[data-open="bn-bbbbbbbb-1111-2222-3333-444444444444"]').first().waitFor({ state: 'attached', timeout: 6000 }).catch(() => {});
  check('catalogue changé chez Ghost : le nouveau documentaire apparaît tout seul', (await t.page.locator('#phc .phc-card[data-open="bn-bbbbbbbb-1111-2222-3333-444444444444"]').count()) >= 1);
  check('catalogue changé : aucune erreur', t.erreurs.length === 0, t.erreurs);
  await t.ctx.close();

  t = await ouvrir(browser, { stock: { 'phc-cat': cat }, stockage: frais, apiDelai: 700, posts: [NOUVEAU].concat(POSTS), url: 'https://posthumain.com/tv/?v=bn-bbbbbbbb-1111-2222-3333-444444444444' });
  await t.page.locator('#phc .phc-sheet').waitFor({ state: 'attached', timeout: 6000 }).catch(() => {});
  check('lien direct vers un documentaire tout neuf (absent de la mémoire) : sa fiche s’ouvre à l’arrivée du catalogue', (await t.page.locator('#phc .phc-sheet h3').first().textContent().catch(() => '')) === 'Dévier un astéroïde');
  await t.ctx.close();

  t = await ouvrir(browser, { stock: { 'phc-cat': cat }, stockage: frais, apiDelai: 1500, posts: [NOUVEAU].concat(POSTS) });
  await ouvrirFiche(t.page, 'AAAAAAAAAAA');
  await t.page.waitForTimeout(2200);
  check('fiche ouverte pendant la relecture : rien ne bouge dessous', (await t.page.locator('#phc .phc-rows .phc-card[data-open="bn-bbbbbbbb-1111-2222-3333-444444444444"]').count()) === 0 && (await t.page.locator('#phc .phc-sheet').count()) === 1);
  await fermerFiche(t.page);
  await t.page.waitForTimeout(200);
  check('fiche fermée : le catalogue frais s’applique', (await t.page.locator('#phc .phc-rows .phc-card[data-open="bn-bbbbbbbb-1111-2222-3333-444444444444"]').count()) >= 1);
  check('relecture pendant une fiche : aucune erreur', t.erreurs.length === 0, t.erreurs);
  await t.ctx.close();

  t = await ouvrir(browser, { stock: { 'phc-cat': cat }, stockage: frais, apiPanne: true });
  await t.page.waitForTimeout(500);
  check('Ghost en panne, catalogue en mémoire : la page reste affichée', (await t.page.locator('#phc .phc-card').count()) >= 4 && t.erreurs.length === 0, t.erreurs);
  await t.ctx.close();
  t = await ouvrir(browser, { apiPanne: true, attendre: '#phc .phc-loading' });
  check('Ghost en panne, rien en mémoire : message clair, pas d’écran vide', /n'a pas pu se charger/.test(await t.page.locator('#phc .phc-loading').first().textContent()) && t.erreurs.length === 0, t.erreurs);
  await t.ctx.close();
  t = await ouvrir(browser, { stock: { 'phc-cat': '{abîmé' } });
  check('mémoire du catalogue abîmée : chargement normal', (await hero(t.page)) === FOND + 'docu-abc.jpg' && t.erreurs.length === 0, t.erreurs);
  await t.ctx.close();

  console.log('Économie du téléphone');
  t = await ouvrir(browser);
  const etat = () => t.page.locator('#phc .phc-hero-art img').first().evaluate((i) => getComputedStyle(i).animationPlayState);
  check('haut de page visible : image animée', (await etat()) === 'running', await etat());
  await ouvrirFiche(t.page, 'AAAAAAAAAAA');
  check('fiche ouverte : animation du haut de page en pause', (await etat()) === 'paused', await etat());
  await fermerFiche(t.page);
  check('fiche fermée : animation reprise', (await etat()) === 'running', await etat());
  await t.ctx.close();
  t = await ouvrir(browser, { viewport: { width: 900, height: 420 } });
  await t.page.locator('#phc').first().evaluate((r) => { r.scrollTop = 5000; });
  await t.page.waitForTimeout(500);
  const bas = await t.page.locator('#phc #phc-hero').first().evaluate((h) => h.getBoundingClientRect().bottom);
  check('haut de page défilé hors de l’écran : animation en pause', bas <= 0 && (await etat()) === 'paused', [bas, await etat()]);
  await t.page.locator('#phc').first().evaluate((r) => { r.scrollTop = 0; });
  await t.page.waitForTimeout(500);
  check('retour en haut : animation reprise', (await etat()) === 'running', await etat());
  await t.ctx.close();

  console.log('Rangées à la souris, titre, barres de défilement');
  const DIX = Array.from({ length: 10 }, (_, i) => ({ id: 'r' + i, title: i ? 'Vidéo numéro ' + i : 'Et si les antibiotiques cessaient de marcher ?', url: 'https://posthumain.com/videos/r' + i + '/', feature_image: 'https://posthumain.com/content/images/2026/12/r' + i + '.jpg', custom_excerpt: 'Résumé', published_at: new Date(Date.now() - i * 864e5).toISOString(),
    html: meta({ youtube: 'RRRRRRRRRR' + i, theme: 'ia', series: 'comment', duration: '400' }) }));
  t = await ouvrir(browser, { posts: DIX });
  const rang = t.page.locator('#phc .phc-rows .phc-rail').first();
  const piste = rang.locator('.phc-track');
  const droite = rang.locator('.phc-fl-d'), gauche = rang.locator('.phc-fl-g');
  await t.page.waitForTimeout(200);
  check('rangée qui déborde : flèche de droite prête, pas de flèche de gauche au départ', (await droite.evaluate((b) => b.classList.contains('phc-fl-on'))) && !(await gauche.evaluate((b) => b.classList.contains('phc-fl-on'))));
  check('flèche invisible tant qu’on ne survole pas la rangée', (await droite.evaluate((b) => getComputedStyle(b).opacity)) === '0');
  await piste.hover();
  await t.page.waitForTimeout(350);
  check('survol de la rangée : la flèche apparaît', (await droite.evaluate((b) => getComputedStyle(b).opacity)) === '1' && (await droite.evaluate((b) => getComputedStyle(b).display)) === 'flex');
  await droite.click();
  await t.page.waitForTimeout(900);
  const x1 = await piste.evaluate((e) => e.scrollLeft);
  check('clic sur la flèche : la rangée avance, sans ouvrir de fiche', x1 > 200 && (await t.page.locator('#phc .phc-sheet').count()) === 0, x1);
  check('après avoir avancé : la flèche de gauche apparaît', await gauche.evaluate((b) => b.classList.contains('phc-fl-on')));
  for (let k = 0; k < 6; k++) { if (await droite.evaluate((b) => b.classList.contains('phc-fl-on'))) { await droite.click(); await t.page.waitForTimeout(700); } }
  check('au bout de la rangée : plus de flèche de droite', !(await droite.evaluate((b) => b.classList.contains('phc-fl-on'))));
  await gauche.click(); await t.page.waitForTimeout(900);
  check('flèche de gauche : la rangée recule', (await piste.evaluate((e) => e.scrollLeft)) < (await piste.evaluate((e) => e.scrollWidth - e.clientWidth)) - 100);
  check('largeur du texte du haut : la moitié de l’écran (plus confiné à gauche)', (await t.page.locator('#phc .phc-hero-copy').first().evaluate((e) => e.getBoundingClientRect().width)) >= 600);
  check('barre de défilement fine et sombre (fiche et page)', (await t.page.locator('#phc').first().evaluate((e) => getComputedStyle(e).scrollbarWidth)) === 'thin');
  check('rangées à la souris : aucune erreur', t.erreurs.length === 0, t.erreurs);
  await t.ctx.close();
  t = await ouvrir(browser, { posts: DIX.slice(0, 2) });
  await t.page.waitForTimeout(200);
  check('rangée qui tient dans l’écran : aucune flèche', (await t.page.locator('#phc .phc-fl.phc-fl-on').count()) === 0, await t.page.locator('#phc .phc-fl.phc-fl-on').count());
  await t.ctx.close();

  console.log('Lecteur : rien ne reste accroché après la lecture');
  if (!PJ) console.log('    (player.js absent : npm install --no-save --prefix scripts/revision-banc player.js@0.1.0 pour cet essai)');
  else {
    t = await ouvrir(browser);
    for (let k = 0; k < 3; k++) {
      await t.page.locator('#phc .phc-hero [data-play]').first().click();
      await t.page.locator('#phc .phc-player iframe').first().waitFor({ state: 'attached', timeout: 6000 });
      await t.page.waitForFunction(() => !!window.playerjs, null, { timeout: 6000 });
      await t.page.waitForTimeout(250);
      await t.page.locator('#phc .phc-player [data-stop]').first().click();
      await t.page.locator('#phc .phc-player iframe').first().waitFor({ state: 'detached', timeout: 6000 });
    }
    // un message quelconque arrive encore sur la fenêtre (un autre lecteur, une extension) : les anciens lecteurs sont muets
    await t.page.evaluate(() => { window.postMessage(JSON.stringify({ context: 'player.js', event: 'timeupdate', value: { seconds: 1, duration: 2 } }), '*'); window.postMessage('bonjour', '*'); });
    await t.page.waitForTimeout(300);
    check('3 lectures puis retour : aucune erreur, même quand un message arrive ensuite', t.erreurs.length === 0, t.erreurs);
    check('3 lectures puis retour : plus aucun lecteur dans la page', (await t.page.locator('#phc .phc-player iframe').count()) === 0);
    await t.ctx.close();
  }

  console.log('Non-abonné et page d’accueil');
  t = await ouvrir(browser, { html: page_(''), attendre: '#phc .phc-wall' });
  await t.page.waitForFunction(() => document.documentElement.classList.contains('phtv-pret'), null, { timeout: 3000 }).catch(() => {});
  check('non-abonné : écran d’abonnement, voile retiré, aucune erreur', await t.page.evaluate(() => document.documentElement.classList.contains('phtv-pret')) && t.erreurs.length === 0, t.erreurs);
  await t.ctx.close();
  t = await ouvrir(browser, { html: page_('<div id="ph-tv-landing"></div>'), attendre: '#phc .phl-hero' });
  await t.page.waitForFunction(() => document.documentElement.classList.contains('phtv-pret'), null, { timeout: 3000 }).catch(() => {});
  check('page d’accueil /tv/home : affichée, voile retiré, aucune erreur', await t.page.evaluate(() => document.documentElement.classList.contains('phtv-pret')) && t.erreurs.length === 0, t.erreurs);
  await t.ctx.close();

  // Bandeau des chiffres (22/12/2026, Jonathan : une case seule et un grand vide sur téléphone) : jamais de case vide
  for (const [w, cols] of [[320, 2], [390, 2], [510, 2], [700, 2], [768, 4], [1280, 4]]) {
    t = await ouvrir(browser, { html: page_('<div id="ph-tv-landing"></div>'), attendre: '#phc .phl-stats', viewport: { width: w, height: 800 } });
    const g = await t.page.locator('#phc .phl-stats').evaluate((e) => {
      const r = e.getBoundingClientRect(), c = [...e.children].map((x) => x.getBoundingClientRect());
      const premier = c.filter((x) => Math.abs(x.top - c[0].top) < 2).length;
      return { cases: c.length, premier, plein: c.reduce((s, x) => s + x.width * x.height, 0) / (r.width * r.height), deborde: [...e.querySelectorAll('b,span')].some((x) => x.scrollWidth > x.clientWidth + 1 && getComputedStyle(x).display !== 'inline') };
    });
    check(`page d’accueil ${w} px : chiffres sur ${cols} colonnes, aucune case vide`, g.premier === cols && g.plein > 0.96 && !g.deborde, g);
    if (process.env.CAPTURE && (w === 390 || w === 1280)) await t.page.locator('#phc .phl-stats').screenshot({ path: `${process.env.CAPTURE}/stats-${w}.png` });
    await t.ctx.close();
  }

  console.log('Téléphone');
  t = await ouvrir(browser, { viewport: { width: 390, height: 844 } });
  check('téléphone : image sans texte en haut de page', (await hero(t.page)) === FOND + 'docu-abc.jpg', await hero(t.page));
  check('téléphone : aucune erreur de la page', t.erreurs.length === 0, t.erreurs);
  await t.ctx.close();
} finally { await browser.close(); }
console.log(ko ? `\n${ko} contrôle(s) en échec sur ${ok + ko}` : `\nTout est bon (${ok} contrôles).`);
process.exit(ko ? 1 : 0);
