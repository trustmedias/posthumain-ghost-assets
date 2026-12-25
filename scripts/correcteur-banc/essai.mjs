// Banc d'essai hors ligne du Correcteur (25/12/2026) : la VRAIE writinglab/app.js, un faux wl-relecture en mémoire. Rien ne sort.
// Vérifie qu'un graphique se refait en tâche de fond : fenêtre fermée ou lab quitté, rien n'est perdu.
// Il faut Playwright (avec son Chromium). Puis : node scripts/correcteur-banc/essai.mjs   (tout doit être ✓).
import { createRequire } from 'node:module';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const { chromium, devices } = createRequire(import.meta.url)('playwright');
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..'), OUT = path.join(os.tmpdir(), 'correcteur-banc') + path.sep; fs.mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let ko = 0; const dit = (ok, t) => { if (!ok) ko++; console.log((ok ? '✓ ' : '✗ ') + t); };
const SVG = (c) => `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="450"><rect width="800" height="450" fill="${c}"/></svg>`;
function neuf() {
  return { id: 7, post_id: 'a'.repeat(24), titre: 'Article d’essai', statut: 'prete', auto: false, created_at: new Date().toISOString(), meta: { titre: 'Article d’essai', statut: 'draft', editeur: 'https://x.test', apercu: 'https://x.test' },
    blocs: [{ i: 0, t: 'p', md: 'Un paragraphe.' }, { i: 1, t: 'p', md: 'Deux paragraphes.' }, { i: 2, t: 'protege', genre: 'graphique', src: 'https://img.test/avant.svg', legende: 'Ancienne légende' }],
    resultat: { resume: 'Bilan.', corrections: [{ bloc: 0, md: 'Un paragraphe corrigé.', categories: ['redaction'], resume: 'Première' }, { bloc: 1, md: 'Deux paragraphes corrigés.', categories: ['redaction'], resume: 'Seconde' }], insertions: [],
      graphiques: [{ bloc: 2, src: 'https://img.test/avant.svg', verdict: 'imprecision', note: 'Chiffre ancien.', a_corriger: 'Mettre à jour.', legende_corrigee: '', refaire: { titre: 'x' } }] }, graphes: [], appliquees: null };
}
async function lab(R, { mobile = false, etat = {} } = {}) {
  const browser = await chromium.launch(), ctx = await browser.newContext(mobile ? { ...devices['iPhone 13'] } : { viewport: { width: 1440, height: 860 } });
  const erreurs = [], recus = [];
  const core = fs.readFileSync(REPO + '/shared/lab-core.js', 'utf8'), app = fs.readFileSync(REPO + '/writinglab/app.js', 'utf8'), me = { id: 'jonathan', nom: 'Jonathan', role: 'chef', chef: true };
  const J = (o) => ({ contentType: 'application/json', body: JSON.stringify(o) });
  await ctx.route('**/*', async (route) => {
    const u = route.request().url();
    if (u.startsWith('https://posthumain.com/writinglab/')) return route.fulfill({ contentType: 'text/html; charset=utf-8', body: `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="wl-root"></div><script src="/core.js"></script><script src="/app.js"></script><script>window.WRITINGLAB_START({ root: document.getElementById('wl-root'), call: function(){ return Promise.resolve({ ok: false, why: 'banc' }); } });</script></body></html>` });
    if (u.endsWith('/core.js')) return route.fulfill({ contentType: 'application/javascript; charset=utf-8', body: core });
    if (u.endsWith('/app.js')) return route.fulfill({ contentType: 'application/javascript; charset=utf-8', body: app });
    if (u.includes('/members/api/session')) return route.fulfill({ contentType: 'text/plain', body: 'a.b.c' });
    if (u.includes('img.test')) return route.fulfill({ contentType: 'image/svg+xml', body: SVG(u.includes('apres') ? '#063' : '#333') });
    if (u.includes('/wl-etat')) return route.fulfill(J({ ok: true, me, equipe: [me], fiches: [], articles: [], messages: [], courrier: [], campagnes: [], prospects: [] }));
    if (u.includes('/wl-consent')) return route.fulfill(J({ ok: true, requis: false, signe: true }));
    if (u.includes('/wl-relecture')) {
      const b = JSON.parse(route.request().postData() || '{}'); recus.push(b);
      if (b.action === 'liste') return route.fulfill(J({ ok: true, relectures: [{ ...R, mode: null, nb: 2, graphes: R.graphes.map((g) => ({ k: g.k, statut: g.statut, erreur: g.erreur || null })) }], auto: { actif: false, jours: [], heure: '12:00', journalistes: [] } }));
      if (b.action === 'detail') return route.fulfill(J({ ok: true, relecture: R }));
      if (b.action === 'refaire_graphique') { R.graphes = [{ k: 0, statut: 'en_cours' }]; setTimeout(() => { R.graphes = etat.echec ? [{ k: 0, statut: 'erreur', erreur: 'panne d’essai' }] : [{ k: 0, statut: 'pret', src: 'https://img.test/apres.svg', legende: 'Légende du nouveau' }]; }, etat.duree || 5000); return route.fulfill(J({ ok: true })); }
      if (b.action === 'proposer_legende') { await sleep(2500); return route.fulfill(J(etat.refus ? { ok: false, why: 'la légende actuelle est bonne, rien à changer' } : { ok: true, legende: 'Légende proposée par l’essai' })); }
      if (b.action === 'valider') { R.statut = 'validee'; R.appliquees = { corrections: b.corrections, insertions: [], graphiques: b.graphiques, conflits: [] }; return route.fulfill(J({ ok: true, id: 7, appliquees: R.appliquees })); }
      return route.fulfill(J({ ok: true }));
    }
    if (u.includes('/functions/v1/')) return route.fulfill(J({ ok: false, why: 'banc' }));
    return route.abort();
  });
  const ouvrir = async (hash = '') => { const page = await ctx.newPage(); page.on('pageerror', (e) => erreurs.push(e.message)); await page.goto('https://posthumain.com/writinglab/' + hash); await page.waitForSelector('#wl .floor', { timeout: 15000 }); return page; };
  return { browser, ouvrir, erreurs, recus };
}
const relire = async (p) => { await p.evaluate(() => { location.hash = '#relecture-7'; }); await p.waitForSelector('.rl [data-rl="c-0"]', { timeout: 8000 }); };
const clic = (p, sel) => p.evaluate((x) => { const e = document.querySelector(x); if (!e) throw new Error('absent : ' + x); e.click(); }, sel);
for (const mobile of [false, true]) {
  console.log(mobile ? '\nTéléphone' : 'Ordinateur');
  { // 1. refaire, fermer, faire autre chose, revenir
    const R = neuf(), L = await lab(R, { mobile }), p = await L.ouvrir(); await relire(p);
    dit(true, 'le lien de la notification ouvre la bonne relecture');
    await clic(p, '[data-rl="c-1"]'); await clic(p, '[data-act="rl-refaire"]'); await p.waitForSelector('.fond.cours'); await sleep(400);
    dit(/quitter le lab/.test(await p.textContent('.fond.cours')) && /fermer cette fenêtre/.test(await p.textContent('.rl')), 'l’écran dit qu’on peut fermer ou quitter');
    dit(await p.evaluate(() => document.querySelector('.fond.cours').getBoundingClientRect().bottom <= document.querySelector('.rl-f').getBoundingClientRect().top), 'la pastille ne cache pas le bouton « Valider »');
    await p.screenshot({ path: OUT + (mobile ? 'tel' : 'ordi') + '-en-cours.png' });
    await clic(p, '[data-act="rl-fermer"]'); await sleep(300);
    dit(!(await p.$('.rl')) && !!(await p.$('.fond.cours')), 'fenêtre fermée : la pastille suit toujours');
    await p.screenshot({ path: OUT + (mobile ? 'tel' : 'ordi') + '-ferme.png' });
    await p.waitForSelector('.fond.ok [data-act="fond-voir"]', { timeout: 20000 }); dit(true, 'graphique prêt : pastille verte avec « Voir »');
    await p.screenshot({ path: OUT + (mobile ? 'tel' : 'ordi') + '-pret.png' });
    await clic(p, '[data-act="fond-voir"]'); await p.waitForSelector('.rl [data-rl="g-0"]');
    dit(!(await p.isChecked('[data-rl="c-1"]')) && await p.isChecked('[data-rl="c-0"]') && await p.isChecked('[data-rl="g-0"]'), '« Voir » rouvre avec les cases d’avant, nouveau graphique coché');
    await clic(p, '[data-act="rl-valider"]'); await sleep(500); await p.evaluate(() => { [...document.querySelectorAll('button')].filter((b) => /^Confirmer$/.test(b.textContent.trim()))[0].click(); }); await sleep(1500);
    const v = L.recus.filter((b) => b.action === 'valider')[0]; dit(v && JSON.stringify(v.corrections) === '[0]' && JSON.stringify(v.graphiques) === '[0]', 'seules les cases cochées partent dans Ghost, avec le graphique');
    dit(!/"7"/.test(await p.evaluate(() => localStorage.getItem('wl-rl-choix') || '')), 'choix effacés une fois validé'); dit(!L.erreurs.length, 'aucune erreur ' + L.erreurs.join(' | ')); await L.browser.close();
  }
  { // 2. quitter le lab pendant la refonte
    const R = neuf(), L = await lab(R, { mobile }), p = await L.ouvrir(); await relire(p); let alerte = false; p.on('dialog', (d) => { alerte = true; d.accept(); });
    await p.click('[data-rl="c-1"]'); await clic(p, '[data-act="rl-refaire"]'); await p.waitForSelector('.fond.cours'); await p.close({ runBeforeUnload: true }); await sleep(1500);
    dit(!alerte && p.isClosed(), 'quitter le lab : pas d’avertissement'); await sleep(4500);
    const p2 = await L.ouvrir('#relecture-7'); await p2.waitForSelector('.rl [data-rl="g-0"]', { timeout: 8000 });
    dit(!(await p2.isChecked('[data-rl="c-1"]')) && await p2.isChecked('[data-rl="g-0"]'), 'au retour : graphique prêt, cases gardées'); dit(!L.erreurs.length, 'aucune erreur ' + L.erreurs.join(' | ')); await L.browser.close();
  }
  { // 3. échec de la refonte, fenêtre fermée
    const R = neuf(), L = await lab(R, { mobile, etat: { echec: true } }), p = await L.ouvrir(); await relire(p); await clic(p, '[data-act="rl-refaire"]'); await p.waitForSelector('.fond.cours'); await clic(p, '[data-act="rl-fermer"]');
    await p.waitForSelector('.fond.ko', { timeout: 20000 }); dit(/panne d’essai/.test(await p.textContent('.fond.ko')), 'échec : la pastille le dit, avec « Rouvrir »'); await L.browser.close();
  }
  { // 4. légende proposée pendant que la fenêtre est fermée, puis refus
    const etat = {}, R = neuf(), L = await lab(R, { mobile, etat }), p = await L.ouvrir(); await relire(p); await clic(p, '[data-act="rl-leg-ia"]'); await sleep(300); await clic(p, '[data-act="rl-fermer"]');
    await p.waitForSelector('.fond.ok', { timeout: 8000 }); await clic(p, '[data-act="fond-voir"]'); await p.waitForSelector('#rl-leg-0');
    dit((await p.inputValue('#rl-leg-0')) === 'Légende proposée par l’essai', 'légende proposée fenêtre fermée : retrouvée au retour');
    etat.refus = true; await clic(p, '[data-act="rl-leg-ia"]'); await p.waitForSelector('.fond.ko', { timeout: 8000 });
    dit(/rien à changer/.test(await p.textContent('.fond.ko')) && (await p.inputValue('#rl-leg-0')) === 'Légende proposée par l’essai', 'rien à changer : dit clairement, rien n’est remplacé'); dit(!L.erreurs.length, 'aucune erreur ' + L.erreurs.join(' | ')); await L.browser.close();
  }
}
console.log('\n' + (ko ? ko + ' échec(s)' : 'Tout est bon') + ' · captures : ' + OUT); process.exit(ko ? 1 : 0);
