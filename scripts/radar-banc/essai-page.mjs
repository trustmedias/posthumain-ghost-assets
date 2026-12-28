// Banc d'essai hors ligne de la salle du Radar (28/12/2026) : la VRAIE writinglab/app.js, un faux wl-radar en mémoire. Rien ne sort.
// NODE_PATH=<dossier de playwright> node scripts/radar-banc/essai-page.mjs [dossier des captures]   (tout doit être ✓)
import { createRequire } from 'node:module'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const { chromium, devices } = createRequire(import.meta.url)('playwright');
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..'), OUT = (process.argv[2] || path.join(os.tmpdir(), 'radar-banc')) + path.sep; fs.mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)); let ko = 0; const dit = (ok, t) => { if (!ok) ko++; console.log((ok ? '✓ ' : '✗ ') + t); };
const S = (id, titre, type, score, plus = {}) => ({ id, titre, type, score, url: '', angle: 'Un angle de deux lignes pour voir la carte telle qu’elle est en vrai, avec du texte.', source: type === 'premium' ? 'EVERGREEN' : 'Wired', choisir: false, priorite: 0, statut: 'new', cree: new Date().toISOString(), vote: false, actu_premium: false, format: 'actu', ...plus });
const app = fs.readFileSync(REPO + '/writinglab/app.js', 'utf8'), core = fs.readFileSync(REPO + '/shared/lab-core.js', 'utf8');
const essai = fs.readFileSync(REPO + '/scripts/correcteur-banc/essai.mjs', 'utf8'), html = essai.match(/body: (`<!doctype html>[\s\S]*?`)/)[1]; const page0 = new Function('return ' + html)();
async function lab({ mobile = false, chef = true, vide = false, quand = '2026-12-28T13:00:00+01:00' } = {}) {
  const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined }), ctx = await browser.newContext(mobile ? { ...devices['iPhone 13'] } : { viewport: { width: 1440, height: 900 } });
  await ctx.clock.install({ time: new Date(quand) }); await ctx.clock.resume();
  const erreurs = [], recus = [], me = { id: chef ? 'jonathan' : 'valisoa', nom: chef ? 'Jonathan' : 'Valisoa', role: chef ? 'chef' : 'journaliste', chef };
  let L = vide ? [S('a1', 'Une actu', 'actu', 50)] : [S('p1', 'Premier premium proposé', 'premium', 80, { angle: 'Premier premium proposé', rationale: 'Cible : c | Promesse : Il saura tout. Point de départ, à vérifier : FAIT : Un essai du 8 décembre <b>. ENQUÊTE : appeler le labo. | Convertisseur 8/10 : Je paierais.' }), S('p2', 'Deuxième premium proposé', 'premium', 70), S('a1', 'Un troisième pouce robotisé', 'actu', 54), S('a2', 'Giant ring built in orbit', 'actu', 44, { angle: "Un anneau géant assemblé en orbite" })], cours = '';
  const etat = () => ({ ok: true, chef, sujets: L.filter((x) => x.statut === 'new'), file: L.filter((x) => x.statut === 'new' && x.choisir), votes: [], ecartes: L.filter((x) => x.statut === 'skipped'), premium_en_cours: cours, at: new Date().toISOString() });
  const J = (o) => ({ contentType: 'application/json', body: JSON.stringify(o) });
  await ctx.route('**/*', (route) => { const u = route.request().url();
    if (u.startsWith('https://posthumain.com/writinglab/') && u.endsWith('/core.js')) return route.fulfill({ contentType: 'application/javascript; charset=utf-8', body: core });
    if (u.startsWith('https://posthumain.com/writinglab/') && u.endsWith('/app.js')) return route.fulfill({ contentType: 'application/javascript; charset=utf-8', body: app });
    if (u.startsWith('https://posthumain.com/writinglab/')) return route.fulfill({ contentType: 'text/html; charset=utf-8', body: page0 });
    if (u.endsWith('/core.js')) return route.fulfill({ contentType: 'application/javascript; charset=utf-8', body: core }); if (u.endsWith('/app.js')) return route.fulfill({ contentType: 'application/javascript; charset=utf-8', body: app });
    if (u.includes('/members/api/session')) return route.fulfill({ contentType: 'text/plain', body: 'a.b.c' });
    if (u.includes('/wl-etat')) return route.fulfill(J({ ok: true, me, equipe: [me], fiches: [], articles: [], messages: [], courrier: [], campagnes: [], prospects: [] }));
    if (u.includes('/wl-consent')) return route.fulfill(J({ ok: true, requis: false, signe: true }));
    if (u.includes('/wl-radar')) { const b = JSON.parse(route.request().postData() || '{}'), x = L.find((y) => y.id === b.id); recus.push(b);
      if (b.action === 'radar') return route.fulfill(J(etat()));
      if (b.action === 'choisir') { if (x.type === 'premium') L.forEach((y) => { if (y.type === 'premium') y.choisir = false; }); x.choisir = true; } if (b.action === 'decocher') x.choisir = false;
      if (b.action === 'ecarter') { x.statut = 'skipped'; x.choisir = false; } if (b.action === 'remettre') x.statut = 'new';
      if (b.action === 'imposer') { L.forEach((y) => { if (y.type === 'premium') y.choisir = false; }); L.push(S('m1', b.titre, b.type, 100, { choisir: true, source: '', angle: b.angle })); }
      if (b.action === 'autres_premiums') { L.forEach((y) => { if (y.type === 'premium' && !y.choisir) y.statut = 'skipped'; }); cours = new Date().toISOString(); setTimeout(() => { cours = ''; L.push(S('n1', 'Nouveau premium trouvé', 'premium', 90)); }, 1500); }
      return route.fulfill(J({ ok: true, sujet: x, file: etat().file })); }
    if (u.includes('/functions/v1/')) return route.fulfill(J({ ok: false, why: 'banc' })); return route.abort(); });
  const p = await ctx.newPage(); p.on('pageerror', (e) => erreurs.push(e.message)); await p.goto('https://posthumain.com/writinglab/#radar'); await p.waitForSelector('#wl .cz-t', { timeout: 20000 }); await sleep(600);
  return { browser, ctx, p, erreurs, recus, noms: (sel) => p.$$eval(sel, (l) => l.map((e) => e.textContent)) };
}
const clic = (p, sel) => p.evaluate((x) => { const e = document.querySelector(x); if (!e) throw new Error('absent : ' + x); e.click(); }, sel);
const texte = (p) => p.evaluate(() => document.querySelector('#wl .pb').innerText);
const photo = async (p, n) => { await p.evaluate(() => { const e = document.querySelector('#wl .pb .cz-t'); if (e) e.scrollIntoView({ block: 'start' }); }); await sleep(250); await p.screenshot({ path: OUT + n + '.png' }); };
for (const mobile of [false, true]) { const m = mobile ? 'tel' : 'ordi'; console.log(mobile ? '\nTéléphone' : 'Ordinateur');
  const L = await lab({ mobile }), p = L.p; let t = await texte(p);
  dit(/aucune enquête n’est écrite/i.test(t) && /aujourd’hui à 16 h/.test(t), 'lundi 13 h : l’écran dit ce qui part et quand');
  dit(t.indexOf('Le premium de la semaine') < t.indexOf('File de rédaction') && /File de rédaction \(0\)/i.test(t), 'le premium est à part, en premier'); dit(/passages du jour sont terminés/.test(t), 'après 12 h : l’écran dit qu’aucune actu ne part plus');
  dit((await p.$$('[data-act="rd-ecarter"]')).length === 4, 'un bouton « Écarter » sur chaque sujet'); await photo(p, m + '-1-choix');
  dit((await L.noms('#wl .rd-t')).some((x) => /^Un anneau géant assemblé en orbite$/.test(x)) && (await L.noms('#wl .rd-src')).includes('Giant ring built in orbit') && (await L.noms('#wl .rd-t')).includes('Premier premium proposé'), 'actu : le titre français en gros, la source dessous ; premium : inchangé');
  dit(/Le juge : 8\/10\. Je paierais\./.test(t) && /Il saura tout\./.test(t) && (await L.noms('#wl .rd-c details')).some((x) => /Un essai du 8 décembre <b>\..*appeler le labo/.test(x)), 'premium : avis du juge, promesse, fait de départ');
  dit(await p.evaluate(() => document.querySelector('#wl .pb').scrollWidth <= document.querySelector('#wl .pb').clientWidth + 1), 'rien ne déborde');
  await clic(p, '[data-act="rd-prendre"][data-id="p2"]'); await sleep(700); t = await texte(p); dit(/C’est réglé/.test(t) && /Deuxième premium/.test(t.split('Imposer')[0]) && /File de rédaction \(0\)/i.test(t), 'prendre le 2e : confirmé, pas mélangé à la file des actus'); await photo(p, m + '-2-retenu');
  await clic(p, '[data-act="rd-retirer"][data-id="p2"]'); await sleep(600); dit(/aucune enquête n’est écrite/i.test(await texte(p)), 'annuler le choix');
  await clic(p, '[data-act="rd-ecarter"][data-id="p1"]'); await sleep(600); await clic(p, '[data-act="rd-ecarter"][data-id="p2"]'); await sleep(600); await clic(p, '[data-act="rd-ecarter"][data-id="a1"]'); await sleep(600); t = await texte(p);
  dit(/rien ne sera écrit aujourd’hui à 16 h/.test(t) && /Sujets écartés \(3\)/i.test(t), 'tout écarté d’un clic : plus rien ne part'); await photo(p, m + '-3-ecartes');
  await clic(p, '[data-act="rd-remettre"][data-id="a1"]'); await sleep(600); dit(/Sujets écartés \(2\)/i.test(await texte(p)), 'remettre un sujet');
  await clic(p, '[data-act="rd-autres"]'); await sleep(400); await p.evaluate(() => { [...document.querySelectorAll('button')].filter((b) => /^Confirmer$/.test(b.textContent.trim()))[0].click(); }); await sleep(900);
  t = await texte(p); dit(/Recherche de nouveaux sujets/.test(t) && !(await p.$('[data-act="rd-autres"]')), 'd’autres sujets : attente affichée, bouton retiré'); await photo(p, m + '-4-attente');
  await sleep(900); await L.ctx.clock.fastForward(31000); await sleep(1200); dit(/Nouveau premium trouvé/.test(await texte(p)), 'les nouveaux sujets s’affichent tout seuls');
  await clic(p, '[data-act="rd-mien"]'); await sleep(600); dit(await p.$eval('#su-ty', (e) => e.value) === 'premium' && !(await p.$('[data-act="su-maintenant"]')) && /Retenir comme premium/.test(await texte(p)), 'imposer mon sujet : déjà réglé sur premium, sans le faux « maintenant »');
  await p.fill('#su-t', 'Mon enquête à moi'); await p.fill('#su-a', 'Mon angle'); await clic(p, '[data-act="su-file"]'); await sleep(800); t = await texte(p); dit(/C’est réglé/.test(t) && /Mon enquête à moi/.test(t) && !L.recus.some((b) => b.action === 'lancer_usine'), 'mon sujet est retenu, l’Usine n’est pas lancée à tort');
  dit(!L.erreurs.length, 'aucune erreur ' + L.erreurs.join(' | ')); await L.browser.close(); }
{ console.log('\nAutres cas'); let L = await lab({ chef: false }); dit(!(await L.p.$('[data-act="rd-ecarter"], [data-act="rd-prendre"], [data-act="rd-autres"], [data-act="rd-mien"]')) && /premium de la semaine/i.test(await texte(L.p)), 'journaliste : voit tout, aucun bouton'); await L.browser.close();
  L = await lab({ quand: '2026-12-29T07:50:00+01:00' }); let t = await texte(L.p); dit(/le mieux noté, aujourd’hui à 8 h 30/.test(t) && /écrira lundi à 16 h/.test(t), 'mardi 7 h 50 : prochaine actu à 8 h 30, premium lundi'); await L.browser.close();
  L = await lab({ vide: true }); dit(/rien ne sera écrit/.test(await texte(L.p)), 'aucun premium proposé : c’est dit'); await L.browser.close(); }
console.log(ko ? '\n' + ko + ' échec(s)' : '\nTout est ✓'); process.exit(ko ? 1 : 0);
