// Parcours complet de la journaliste sur ordinateur.
import { serveur, ouvrirLab, ouvrirPanneau, lecteur, photo, sleep } from './banc.mjs';
const srv = serveur();
const { browser, page, erreurs } = await ouvrirLab(srv);
const R = []; const ok = (nom, c, info) => { R.push((c ? '✓ ' : '✗ ECHEC ') + nom + (info !== undefined ? '  → ' + JSON.stringify(info) : '')); };
const val = (sel) => page.$eval(sel, (e) => e.value);
const txt = (sel) => page.$eval(sel, (e) => e.textContent);
const rafraichir = async () => { await page.evaluate(() => { location.hash = '#revision'; }); await sleep(400); }; // render() du lab, comme un signal temps réel
try {
  await ouvrirPanneau(page);
  await page.click('[data-act="rv-ouvrir"]');
  await page.waitForSelector('#rv-iframe[src]');
  await page.waitForFunction(() => /se note tout seul/.test(document.querySelector('.rv-aide').textContent), null, { timeout: 8000 });
  ok('lecteur piloté', true);
  // 1. pause dans le lecteur → moment noté
  await lecteur(page).locator('#pp').click(); await sleep(2300); await lecteur(page).locator('#pp').click(); await sleep(400);
  const t1 = await val('#rv-t'); ok('pause du lecteur → moment noté', /^0:0[2-3]$/.test(t1), t1);
  // 2. texte tapé, puis rafraîchissement du lab : rien ne saute
  await page.fill('#rv-texte', 'La main gauche reste en l’air');
  await page.evaluate(() => { document.querySelector('#rv-iframe').__marque = 1; });
  await page.click('.rv-tk'); // le focus quitte la zone de texte
  await rafraichir();
  ok('rafraîchissement : texte gardé', (await val('#rv-texte')) === 'La main gauche reste en l’air', await val('#rv-texte'));
  ok('rafraîchissement : lecteur pas rechargé', await page.evaluate(() => document.querySelector('#rv-iframe').__marque === 1));
  ok('rafraîchissement : moment gardé', (await val('#rv-t')) === t1);
  // 3. sans type → refus poli ; avec type + Ctrl+Entrée → ajoutée, lecture reprise
  await page.click('[data-act="rv-save"]'); await sleep(200);
  ok('sans type : rien ajouté', srv.E.remarques.length === 0);
  await page.click('.rv-ty[data-id="anatomie"]');
  ok('type choisi visible', await page.$eval('.rv-ty[data-id="anatomie"]', (e) => e.classList.contains('on')));
  ok('texte gardé après le choix du type', (await val('#rv-texte')) === 'La main gauche reste en l’air');
  await page.focus('#rv-texte'); await page.keyboard.press('Control+Enter'); await sleep(500);
  ok('Ctrl+Entrée : remarque ajoutée', srv.E.remarques.length === 1 && srv.E.remarques[0].texte === 'La main gauche reste en l’air', srv.E.remarques[0]);
  ok('liste : 1 remarque', (await page.$$('.rv-m')).length === 1);
  ok('frise : 1 point', (await page.$$('.rv-dot')).length === 1);
  ok('formulaire vidé', (await val('#rv-texte')) === '');
  ok('lecture reprise après l’ajout', /Pause/.test(await txt('.rv-pp')), await txt('.rv-pp'));
  // 4. bouton Pause du lab, saut −5 s, +1 s
  await sleep(4200); await page.click('.rv-pp'); await sleep(500);
  const t2 = await val('#rv-t'); ok('pause par le bouton du lab → moment noté', /^0:0[6-9]$/.test(t2), t2);
  await page.click('[data-act="rv-saut"][data-id="-5"]'); await sleep(400);
  const t3 = await val('#rv-t'); ok('−5 s : le moment suit', /^0:0[1-4]$/.test(t3), t3);
  await page.click('[data-act="rv-saut"][data-id="1"]'); await sleep(400);
  ok('+1 s : le moment suit', (await val('#rv-t')) !== t3, await val('#rv-t'));
  // 5. moment tapé à la main
  await page.fill('#rv-t', '502'); await page.keyboard.press('Enter'); await sleep(200);
  ok('« 502 » = 5:02', (await val('#rv-t')) === '5:02', await val('#rv-t'));
  await page.fill('#rv-t', '1:02:05'); await page.keyboard.press('Tab'); await sleep(200);
  ok('« 1:02:05 » lu', (await val('#rv-t')) === '1:02:05', await val('#rv-t'));
  await page.fill('#rv-t', 'abc'); await page.keyboard.press('Tab'); await sleep(200);
  ok('saisie illisible : ancien moment gardé', (await val('#rv-t')) === '1:02:05', await val('#rv-t'));
  await page.fill('#rv-t', '5:02'); await page.keyboard.press('Tab');
  // 6. capture collée (grande image PNG) → réduite en JPEG
  await page.focus('#rv-texte');
  await page.evaluate(async () => {
    const c = document.createElement('canvas'); c.width = 3840; c.height = 2160; const g = c.getContext('2d');
    const im = g.createImageData(3840, 2160); for (let i = 0; i < im.data.length; i++) im.data[i] = (Math.random() * 255) | 0; g.putImageData(im, 0, 0);
    const b = await new Promise((r) => c.toBlob(r, 'image/png'));
    window.__poids = b.size;
    const dt = new DataTransfer(); dt.items.add(new File([b], 'Capture d’écran 2026-12-20.png', { type: 'image/png' }));
    document.querySelector('#rv-texte').dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
  });
  await page.waitForSelector('.rv-capv img', { timeout: 15000 });
  ok('capture collée : aperçu affiché', true, { poidsPng: await page.evaluate(() => window.__poids) });
  await page.fill('#rv-texte', 'Le lit est trop petit');
  await page.click('.rv-ty[data-id="proportions"]');
  ok('capture gardée après le choix du type', !!(await page.$('.rv-capv img')));
  await page.click('[data-act="rv-save"]'); await sleep(600);
  ok('remarque avec capture enregistrée', srv.E.remarques.length === 2 && srv.E.derniereCapture && srv.E.derniereCapture.type === 'image/jpeg' && srv.E.derniereCapture.octets < 4 * 1024 * 1024, srv.E.derniereCapture);
  ok('moment de la 2e remarque = 5:02', srv.E.remarques[1].t === 302, srv.E.remarques[1].t);
  await photo(page, '03-deux-remarques');
  // habillage : le thème du site force le fond vert et les coins carrés de tout <button> ; le bureau doit garder les siens
  const css = await page.evaluate(() => { const g = (sel, p) => { const e = document.querySelector(sel); return e ? getComputedStyle(e)[p] : 'absent'; };
    return { typeFond: g('.rv-ty:not(.on)', 'backgroundColor'), typeCoin: g('.rv-ty', 'borderTopLeftRadius'), tempsFond: g('.rv-time', 'backgroundColor'), tempsTexte: g('.rv-time', 'color'),
      pointCoin: g('.rv-dot', 'borderTopLeftRadius'), pointFond: g('.rv-dot', 'backgroundColor'), moment: g('#rv-t', 'color'), momentLarg: g('#rv-t', 'width'), texteFond: g('#rv-texte', 'backgroundColor') }; });
  ok('habillage : type non choisi pas vert, coins ronds', css.typeFond !== 'rgb(0, 255, 119)' && css.typeCoin === '10px', css);
  ok('habillage : heure d’une remarque = texte vert sur fond transparent', css.tempsFond === 'rgba(0, 0, 0, 0)' && css.tempsTexte === 'rgb(0, 255, 119)');
  ok('habillage : point de la frise rond et orange', css.pointCoin === '50%' && css.pointFond === 'rgb(255, 176, 32)');
  ok('habillage : moment en vert, 96 px', css.moment === 'rgb(0, 255, 119)' && css.momentLarg === '96px');
  await page.click('.rv-ty[data-id="son"]');
  ok('habillage : type choisi bien visible (fond vert)', (await page.$eval('.rv-ty.on', (e) => getComputedStyle(e).backgroundColor)) === 'rgb(0, 255, 119)' && (await page.$eval('.rv-ty.on', (e) => getComputedStyle(e).color)) === 'rgb(5, 23, 13)');
  await photo(page, '03b-type-choisi');
  await page.click('.rv-ty[data-id="son"]');
  ok('re-clic : type désélectionné', !(await page.$('.rv-ty.on')));
  // 7. modifier la première
  await page.click('.rv-m [data-act="rv-edit"]'); await sleep(200);
  ok('modification : formulaire rempli', (await val('#rv-texte')) === 'La main gauche reste en l’air' && !!(await page.$('.rv-mod')));
  await page.fill('#rv-texte', 'La main gauche reste en l’air, doigts collés');
  await page.click('[data-act="rv-save"]'); await sleep(500);
  ok('modification enregistrée, pas de doublon', srv.E.remarques.length === 2 && /doigts collés/.test(srv.E.remarques[0].texte));
  // 8. remarque en cours gardée : Échap ferme, la réouverture la retrouve
  await page.click('.rv-ty[data-id="son"]'); await page.fill('#rv-texte', 'Musique trop forte sur la voix'); await sleep(700);
  await page.keyboard.press('Escape'); await sleep(500);
  ok('Échap : écran fermé', !(await page.$('#wl .doc.open')));
  ok('panneau : « Continuer » et 2 remarques', /en cours · 2 remarques/.test(await txt('.rv-v .rv-st')) && /Continuer/.test(await txt('.rv-v .btn')), await txt('.rv-v .rv-st'));
  await page.click('[data-act="rv-ouvrir"]'); await page.waitForSelector('#rv-texte'); await sleep(500);
  ok('remarque en cours retrouvée', (await val('#rv-texte')) === 'Musique trop forte sur la voix' && await page.$eval('.rv-ty[data-id="son"]', (e) => e.classList.contains('on')), await val('#rv-texte'));
  // 9. aller revoir une autre remarque ne déplace pas le moment de celle en cours
  await page.waitForFunction(() => /se note tout seul/.test(document.querySelector('.rv-aide').textContent));
  const avant = await val('#rv-t');
  await page.click('.rv-m .rv-time'); await sleep(400);
  ok('revoir une autre remarque : moment en cours inchangé', (await val('#rv-t')) === avant, [avant, await val('#rv-t')]);
  // 10. clic sur la frise (formulaire vide) → moment
  await page.click('[data-act="rv-save"]'); await sleep(500);
  ok('3e remarque ajoutée', srv.E.remarques.length === 3);
  const b = await page.$eval('#rv-tl', (e) => { const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
  await page.mouse.click(b.x, b.y); await sleep(400);
  ok('clic au milieu de la frise → 7:05', /^7:0[4-6]$/.test(await val('#rv-t')), await val('#rv-t'));
  // 11. retirer
  await page.click('.rv-m:last-child [data-act="rv-del"]'); await page.click('.cfm-bg [data-cfm="1"]'); await sleep(500);
  ok('remarque retirée', srv.E.remarques.length === 2 && (await page.$$('.rv-m')).length === 2);
  // 12. panne réseau à l'ajout : la remarque reste dans le formulaire
  await page.fill('#rv-texte', 'Étiquette fausse'); await page.click('.rv-ty[data-id="texte"]');
  srv.E.panne = { une: true, rep: 'COUPE' };
  await page.click('[data-act="rv-save"]'); await sleep(600);
  ok('panne réseau : remarque gardée dans le formulaire', (await val('#rv-texte')) === 'Étiquette fausse' && srv.E.remarques.length === 2 && !(await page.$('[data-act="rv-save"][disabled]')));
  await page.click('[data-act="rv-save"]'); await sleep(500);
  ok('2e essai : ajoutée', srv.E.remarques.length === 3);
  // 13. envoyer (avec une remarque encore dans le formulaire → avertissement)
  await page.fill('#rv-texte', 'pas finie'); await page.click('.rv-ty[data-id="autre"]');
  await page.click('[data-act="rv-envoyer"]'); await sleep(300);
  ok('envoi : avertissement de la remarque non ajoutée', /PAS ajoutée/.test(await txt('.cfm-bg')), await txt('.cfm-bg .cfm-a'));
  await photo(page, '04-confirmer-envoi');
  await page.click('.cfm-bg [data-cfm="1"]'); await sleep(700);
  ok('révision envoyée, 12 pièces', srv.E.revisions[0].statut === 'envoyee' && srv.E.revisions[0].pieces === 12);
  ok('écran : plus de formulaire, carte « envoyée »', !(await page.$('#rv-texte')) && /12 pièces/.test(await txt('#rv-form')), await txt('#rv-form'));
  ok('écran : plus de boutons modifier', (await page.$$('[data-act="rv-edit"]')).length === 0);
  await photo(page, '05-envoyee');
  await page.keyboard.press('Escape'); await sleep(600);
  ok('panneau : « Voir » + envoyée', /envoyée/.test(await txt('.rv-v .rv-st')) && /Voir/.test(await txt('.rv-v .btn')), await txt('.rv-v .rv-st'));
  await photo(page, '06-panneau-envoyee');
  await page.click('[data-act="rv-voir"]'); await page.waitForSelector('.rv-m'); await sleep(400);
  ok('« Voir » : relecture, 3 remarques, sans formulaire', (await page.$$('.rv-m')).length === 3 && !(await page.$('#rv-texte')));
} catch (e) { ok('EXCEPTION ' + e.message.split('\n')[0], false); await photo(page, 'echec'); }
console.log(R.join('\n')); console.log('erreurs de page :', JSON.stringify(erreurs)); console.log('appels :', srv.E.appels.join(' '));
await browser.close();
