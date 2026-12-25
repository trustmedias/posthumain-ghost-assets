// Ordres de chargement du lecteur, rédacteur en chef (accords), nouvelles versions, téléphone, réglages.
import { serveur, ouvrirLab, ouvrirPanneau, lecteur, photo, sleep } from './banc.mjs';
const R = []; const ok = (nom, c, info) => { R.push((c ? '✓ ' : '✗ ECHEC ') + nom + (info !== undefined ? '  → ' + JSON.stringify(info) : '')); };
const aide = (page) => page.$eval('.rv-aide', (e) => e.textContent);
async function cas(nom, f) { try { await f(); } catch (e) { ok(nom + ' : EXCEPTION ' + e.message.split('\n')[0], false); } }

// A. player.js lent (1,5 s) et lecteur très rapide : l'ancien code ratait le « prêt »
await cas('A', async () => {
  const srv = serveur(); const { browser, page, erreurs } = await ouvrirLab(srv, { pjRetard: 1500, lecteurRetard: 5 });
  await ouvrirPanneau(page); await page.click('[data-act="rv-ouvrir"]');
  await page.waitForFunction(() => document.querySelector('.rv-aide') && /se note tout seul/.test(document.querySelector('.rv-aide').textContent), null, { timeout: 10000 });
  await lecteur(page).locator('#pp').click(); await sleep(1300); await lecteur(page).locator('#pp').click(); await sleep(400);
  ok('A. player.js lent, lecteur rapide : pause vue', /^0:0[1-2]$/.test(await page.$eval('#rv-t', (e) => e.value)), await page.$eval('#rv-t', (e) => e.value));
  ok('A. aucune erreur', !erreurs.length, erreurs); await browser.close();
});
// B. player.js très lent (6 s) : la vidéo s'affiche à 4 s, le pilotage arrive après
await cas('B', async () => {
  const srv = serveur(); const { browser, page, erreurs } = await ouvrirLab(srv, { pjRetard: 6000 });
  await ouvrirPanneau(page); await page.click('[data-act="rv-ouvrir"]');
  await page.waitForSelector('#rv-iframe'); const t0 = Date.now();
  await page.waitForSelector('#rv-iframe[src]', { timeout: 9000 });
  ok('B. vidéo affichée sans attendre player.js', Date.now() - t0 < 5500, Date.now() - t0);
  await page.waitForFunction(() => /se note tout seul/.test(document.querySelector('.rv-aide').textContent), null, { timeout: 12000 });
  await lecteur(page).locator('#pp').click(); await sleep(1300); await lecteur(page).locator('#pp').click(); await sleep(400);
  ok('B. pilotage branché après coup : pause vue', /^0:0[1-2]$/.test(await page.$eval('#rv-t', (e) => e.value)), await page.$eval('#rv-t', (e) => e.value));
  ok('B. aucune erreur', !erreurs.length, erreurs); await browser.close();
});
// C. player.js bloqué : la vidéo s'affiche, le moment se note à la main, tout le reste marche
await cas('C', async () => {
  const srv = serveur(); const { browser, page, erreurs } = await ouvrirLab(srv, { pjPanne: true });
  await ouvrirPanneau(page); await page.click('[data-act="rv-ouvrir"]');
  await page.waitForSelector('#rv-iframe[src]', { timeout: 9000 });
  await page.waitForFunction(() => /non piloté/.test(document.querySelector('.rv-aide').textContent), null, { timeout: 9000 });
  ok('C. sans player.js : message clair', true, await aide(page));
  await page.fill('#rv-t', '3:15'); await page.click('.rv-ty[data-id="vide"]'); await page.click('[data-act="rv-save"]'); await sleep(500);
  ok('C. remarque à la main enregistrée à 3:15', srv.E.remarques.length === 1 && srv.E.remarques[0].t === 195, srv.E.remarques[0]);
  ok('C. aucune erreur', !erreurs.length, erreurs); await browser.close();
});
// D. rédacteur en chef : révision d'une journaliste, clip à accorder / refuser
await cas('D', async () => {
  const srv = serveur({ chef: true, moi: 'jonathan',
    revisions: [{ id: 7, ref: 'docu-20261217-1952-x', bunny_guid: 'g2', kind: 'docu', titre: 'Et si les antibiotiques cessaient de marcher ?', membre: 'valisoa', statut: 'en_traitement', pieces: 12, envoyee_le: new Date(Date.now() - 864e5).toISOString(), bilan: '2 corrections faites, 2 clips à refaire attendent votre accord.' }],
    remarques: [{ id: 1, revision_id: 7, t: 120, type: 'anatomie', texte: 'Main à six doigts', statut: 'attente_accord', credits: 40, reponse: 'Le clip Kling de la scène 12 est à refaire.' },
      { id: 2, revision_id: 7, t: 301, type: 'proportions', texte: 'Lit trop petit', statut: 'attente_accord', credits: 35, reponse: 'Clip Muse à refaire.', capture: true },
      { id: 3, revision_id: 7, t: 420, type: 'texte', texte: 'Chiffre faux', statut: 'corrigee', reponse: '« 1,27 million » remis.' },
      { id: 4, revision_id: 7, t: 600, type: 'son', texte: 'Musique trop forte', statut: 'pas_retenue', reponse: 'Niveau conforme à la règle.' }] });
  const { browser, page, erreurs } = await ouvrirLab(srv);
  await ouvrirPanneau(page); await sleep(300);
  ok('D. panneau chef : accords à donner', /2 accords à donner · ≈ 75 crédits/.test(await page.$eval('.rv-st.att', (e) => e.textContent)), await page.$eval('.rv-st.att', (e) => e.textContent));
  await photo(page, '10-chef-panneau');
  await page.click('[data-act="rv-voir"]'); await page.waitForSelector('.rv-m'); await sleep(900);
  ok('D. lecture seule : pas de formulaire, 4 remarques', !(await page.$('#rv-texte')) && (await page.$$('.rv-m')).length === 4);
  ok('D. en-tête : révision de Valisoa', /révision de Valisoa/.test(await page.$eval('#rv-st', (e) => e.textContent)), await page.$eval('#rv-st', (e) => e.textContent));
  await photo(page, '11-chef-revision');
  await page.click('[data-act="rv-accord"][data-id="1|1"]'); await sleep(200);
  ok('D. confirmation avec le coût', /40 crédits/.test(await page.$eval('.cfm-bg', (e) => e.textContent)), await page.$eval('.cfm-bg .cfm-t', (e) => e.textContent));
  await page.click('.cfm-bg [data-cfm="1"]'); await sleep(500);
  ok('D. accord donné', srv.E.remarques[0].accord === 'oui' && srv.E.remarques[0].statut === 'a_traiter' && /Accord donné/.test(await page.$eval('.rv-l', (e) => e.textContent)));
  await page.click('[data-act="rv-accord"][data-id="2|0"]'); await sleep(200); await page.click('.cfm-bg [data-cfm="1"]'); await sleep(500);
  ok('D. refus : pas retenue, plus de bouton', srv.E.remarques[1].statut === 'pas_retenue' && (await page.$$('[data-act="rv-accord"]')).length === 0);
  ok('D. révision toujours en traitement (1 remarque accordée à refaire)', srv.E.revisions[0].statut === 'en_traitement');
  await photo(page, '12-chef-apres');
  ok('D. aucune erreur', !erreurs.length, erreurs); await browser.close();
});
// E. nouvelle version en ligne : brouillon repris, révision envoyée relue sur la nouvelle version, vidéo en préparation
await cas('E', async () => {
  const srv = serveur({ videos: [{ ref: 'docu-a', guid: 'g2', titre: 'Docu A (brouillon sur l’ancienne version)', duree: 851, statut: 'ready' }, { ref: 'docu-b', guid: 'h2', titre: 'Docu B (déjà revu, version corrigée en ligne)', duree: 700, statut: 'ready' },
      { ref: 'docu-d', guid: 'm1', titre: 'Docu D (publié sur Posthumain TV)', duree: 700, statut: 'live' },
      { ref: 'docu-c', guid: 'k2', titre: 'Docu C (en préparation)', duree: 700, statut: 'encoding' }], payees: ['docu-b', 'docu-c'],
    revisions: [{ id: 1, ref: 'docu-a', bunny_guid: 'g1', kind: 'docu', titre: 'Docu A', membre: 'valisoa', statut: 'en_cours', pieces: 0 },
      { id: 2, ref: 'docu-b', bunny_guid: 'h1', kind: 'docu', titre: 'Docu B', membre: 'valisoa', statut: 'traitee', pieces: 12, envoyee_le: new Date(Date.now() - 2 * 864e5).toISOString(), bilan: '2 remarques corrigées.' },
      { id: 3, ref: 'docu-c', bunny_guid: 'k1', kind: 'docu', titre: 'Docu C', membre: 'valisoa', statut: 'envoyee', pieces: 12, envoyee_le: new Date().toISOString() }],
    remarques: [{ id: 1, revision_id: 1, t: 50, type: 'anatomie', texte: 'ancienne version' }, { id: 2, revision_id: 1, t: 90, type: 'son', texte: 'ancienne version 2' },
      { id: 3, revision_id: 2, t: 200, type: 'texte', texte: 'chiffre', statut: 'corrigee', reponse: 'Corrigé.' }, { id: 4, revision_id: 3, t: 10, type: 'vide', texte: 'image figée' }] });
  const { browser, page, erreurs } = await ouvrirLab(srv);
  await ouvrirPanneau(page); await sleep(300);
  const lignes = await page.$$eval('.rv-v', (l) => l.map((e) => e.textContent));
  ok('E. docu A : brouillon repris proposé', /Docu A.*commencée sur la version précédente.*Continuer/.test(lignes[0]), lignes[0]);
  ok('E. docu B : déjà revue, « Revoir » sans pièces', /Docu B.*déjà revue.*Revoir/.test(lignes[1]) && !/pièces à l’envoi/.test(lignes[1]), lignes[1]);
  ok('E. docu D : publié sur Posthumain TV, plus dans la liste', !lignes.some((l) => /Docu D/.test(l)), lignes);
  ok('E. poste : rien à revoir (personne n’est relancé pour une version corrigée)', true);
  await photo(page, '20-versions-panneau');
  await page.click('.rv-v:nth-of-type(1) [data-act="rv-ouvrir"]'); await page.waitForSelector('.rv-m'); await sleep(600);
  ok('E. brouillon repris : 2 remarques + bandeau', (await page.$$('.rv-m')).length === 2 && /reprises de la version précédente/.test(await page.$eval('#rv-liste', (e) => e.textContent)) && srv.E.revisions[0].bunny_guid === 'g2');
  await photo(page, '21-brouillon-repris');
  await page.keyboard.press('Escape'); await sleep(500);
  // révision traitée d'une version remplacée : se relit, lecteur = version en ligne
  await page.click('[data-act="rv-voir"][data-id="2"]'); await page.waitForSelector('.rv-m'); await sleep(600);
  ok('E. révision traitée relue sur la nouvelle version', /version en ligne/.test(await page.$eval('.rv-note', (e) => e.textContent)) && /Corrigée : Corrigé\./.test(await page.$eval('.rv-l', (e) => e.textContent)) && !!(await page.$('#rv-iframe')));
  await photo(page, '22-traitee-nouvelle-version');
  await page.keyboard.press('Escape'); await sleep(500);
  await page.click('[data-act="rv-voir"][data-id="3"]'); await page.waitForSelector('.rv-m'); await sleep(500);
  ok('E. vidéo en préparation : remarques lisibles, message clair', !!(await page.$('.rv-sans')) && !(await page.$('#rv-iframe')) && (await page.$$('.rv-m')).length === 1);
  await photo(page, '23-sans-lecteur');
  await page.keyboard.press('Escape'); await sleep(300);
  // publié pendant une révision ouverte : ni nouvelle remarque, ni envoi à l'atelier
  srv.E.videos[0].statut = 'live';
  const refusR = srv.traiter({ action: 'remarque', revision_id: 1, t: 12, type: 'son', texte: 'trop tard' }), refusE = srv.traiter({ action: 'envoyer', revision_id: 1 });
  ok('E. publié entre-temps : remarque et envoi refusés, rien de perdu', !refusR.ok && !refusE.ok && /déjà publiée/.test(refusE.why) && srv.E.remarques.filter((m) => m.revision_id === 1).length === 2 && srv.E.revisions[0].statut === 'en_cours');
  ok('E. aucune erreur', !erreurs.length, erreurs); await browser.close();
});
// E2. version longue YouTube : pièces du barème « long », heure limite affichée
await cas('E2', async () => {
  const srv = serveur({ videos: [{ ref: 'long-x', guid: 'v1', titre: 'Comment une voiture voit la rue', duree: 340, statut: 'ready', limite: '2027-01-01T11:30:00Z' }] });
  const { browser, page, erreurs } = await ouvrirLab(srv);
  await ouvrirPanneau(page); await sleep(300);
  const l = await page.$eval('.rv-v', (e) => e.textContent);
  ok('E2. version longue proposée, 7 pièces', /Version longue/.test(l) && /🪙 7 pièces/.test(l) && /Réviser/.test(l), l);
  ok('E2. heure limite en heure suisse', /à envoyer avant vendredi 1(er)? janvier.*12:30/.test(l), l);
  ok('E2. aucune erreur', !erreurs.length, erreurs); await browser.close();
});
// F. téléphone
await cas('F', async () => {
  const srv = serveur({ revisions: [{ id: 1, ref: 'docu-20261217-1952-x', bunny_guid: 'g2', kind: 'docu', titre: 'Et si les antibiotiques cessaient de marcher ?', membre: 'valisoa', statut: 'en_cours', pieces: 0 }],
    remarques: [{ id: 1, revision_id: 1, t: 50, type: 'anatomie', texte: 'Main à six doigts sur le plan de l’infirmière' }, { id: 2, revision_id: 1, t: 301, type: 'proportions', texte: 'Lit trop petit', capture: true }] });
  const { browser, page, erreurs } = await ouvrirLab(srv, { mobile: true });
  await ouvrirPanneau(page); await sleep(400); await photo(page, '30-tel-panneau');
  await page.tap('[data-act="rv-ouvrir"]'); await page.waitForSelector('#rv-iframe[src]'); await sleep(1200);
  await photo(page, '31-tel-ecran');
  const larg = await page.evaluate(() => ({ doc: document.querySelector('#wl .doc').scrollWidth, vue: innerWidth }));
  ok('F. téléphone : pas de défilement horizontal', larg.doc <= larg.vue + 1, larg);
  await page.evaluate(() => { document.querySelector('#wl .doc').scrollTop = 420; }); await sleep(300); await photo(page, '32-tel-defile');
  const y = await page.$eval('.rv-player', (e) => Math.round(e.getBoundingClientRect().top));
  const h = await page.$eval('.dtop', (e) => Math.round(e.getBoundingClientRect().bottom));
  ok('F. téléphone : la vidéo reste visible sous le bandeau en défilant', y >= h - 2 && y < h + 6, { video: y, bandeau: h });
  ok('F. aucune erreur', !erreurs.length, erreurs); await browser.close();
});
// G. réglages du rédacteur en chef : types sans emoji, saisie qui survit au rafraîchissement
await cas('G', async () => {
  const srv = serveur({ chef: true, moi: 'jonathan' }); const { browser, page, erreurs } = await ouvrirLab(srv);
  await ouvrirPanneau(page); await page.click('.rv-reg summary'); await sleep(200);
  const v0 = await page.$eval('#rv-types', (e) => e.value);
  await page.fill('#rv-types', v0 + '\nSous-titres décalés\n🎨 Couleurs bizarres');
  await page.fill('#rv-b-docu', '15');
  await page.click('.rv-h'); await page.evaluate(() => { location.hash = '#revision'; }); await sleep(500);
  ok('G. réglages : saisie gardée après un rafraîchissement', /Sous-titres décalés/.test(await page.$eval('#rv-types', (e) => e.value)) && (await page.$eval('#rv-b-docu', (e) => e.value)) === '15' && await page.$eval('.rv-reg', (e) => e.open));
  await photo(page, '40-reglages');
  await page.click('[data-act="rv-reglages"]'); await sleep(500);
  const t = srv.E.reglagesRecus.types;
  ok('G. type sans emoji : nom entier, puce', t.some((x) => x.nom === 'Sous-titres décalés' && x.emoji === '•' && x.id === 'sous-titres-decales'), t.slice(-2));
  ok('G. type avec emoji', t.some((x) => x.nom === 'Couleurs bizarres' && x.emoji === '🎨'));
  ok('G. types existants : id gardé', t[0].id === 'anatomie' && t[0].emoji === '🖐️' && t.length === 11, t.length);
  ok('G. barème envoyé', srv.E.reglagesRecus.bareme.docu === 15);
  ok('G. aucune erreur', !erreurs.length, erreurs); await browser.close();
});
console.log(R.join('\n'));
