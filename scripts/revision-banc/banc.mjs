// Banc d'essai hors ligne du bureau « 🎬 Révision vidéo » du Writinglab (audit du 20/12/2026) : la VRAIE writinglab/app.js dans un
// navigateur, un faux serveur wl-revision en mémoire (mêmes règles que supabase/functions/wl-revision/index.ts) et un faux lecteur
// Bunny qui parle player.js avec le vrai receveur de la bibliothèque. Rien ne sort : aucune requête ne quitte la machine.
// Il faut Playwright (avec son Chromium) et, une fois : npm install --no-save --prefix scripts/revision-banc player.js@0.1.0
// Puis : node scripts/revision-banc/essai-journaliste.mjs   et   node scripts/revision-banc/essai-cas.mjs   (tout doit être ✓).
// Les captures d'écran vont dans le dossier temporaire du système (revision-banc/).
import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const { chromium, devices } = createRequire(import.meta.url)('playwright');
const ICI = path.dirname(fileURLToPath(import.meta.url)), REPO = path.resolve(ICI, '../..');
const PJ_FICHIER = path.join(ICI, 'node_modules/player.js/dist/player-0.1.0.min.js');
if (!fs.existsSync(PJ_FICHIER)) { console.error('player.js manque. Lancez : npm install --no-save --prefix scripts/revision-banc player.js@0.1.0'); process.exit(1); }
const PJ = fs.readFileSync(PJ_FICHIER, 'utf8');
const OUT = path.join(os.tmpdir(), 'revision-banc') + path.sep; fs.mkdirSync(OUT, { recursive: true });
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const LECTEUR = (dur) => `<!doctype html><meta charset="utf-8"><body style="margin:0;background:#123;color:#fff;font:20px sans-serif;display:flex;align-items:center;justify-content:center;height:100vh">
<button id="pp" style="font-size:28px">▶</button><span id="t" style="margin-left:16px">0.0</span>
<script>${PJ}</script><script>
var t = 0, joue = false, dur = ${dur}, R = new playerjs.Receiver();
function maj(){ document.getElementById('t').textContent = t.toFixed(1); document.getElementById('pp').textContent = joue ? '⏸' : '▶'; }
setInterval(function(){ if (joue) { t = Math.min(dur, t + 0.25 * (window.VIT || 1)); R.emit('timeupdate', { seconds: t, duration: dur }); if (t >= dur) { joue = false; R.emit('ended'); } maj(); } }, 250);
R.on('play', function(){ joue = true; R.emit('play'); maj(); });
R.on('pause', function(){ joue = false; R.emit('pause'); maj(); });
R.on('getPaused', function(cb){ cb(!joue); });
R.on('getCurrentTime', function(cb){ cb(t); });
R.on('setCurrentTime', function(v){ t = Number(v) || 0; R.emit('timeupdate', { seconds: t, duration: dur }); maj(); });
R.on('getDuration', function(cb){ cb(dur); });
document.getElementById('pp').onclick = function(){ joue = !joue; R.emit(joue ? 'play' : 'pause'); maj(); };
setTimeout(function(){ R.ready(); }, window.RETARD || 150);
</script>`;

// ---------- faux serveur wl-revision (mêmes règles que index.ts, en mémoire) ----------
const DEJA = 'cette vidéo est déjà publiée ou en route vers la publication : elle ne se corrige plus';
export function serveur(opts = {}) {
  const T = [{ id: 'anatomie', emoji: '🖐️', nom: 'Main, doigts ou corps déformé' }, { id: 'traversee', emoji: '👻', nom: 'Quelqu’un ou quelque chose traverse un objet' },
    { id: 'proportions', emoji: '📏', nom: 'Mauvaise taille ou proportion (lit, corps, objet)' }, { id: 'sens', emoji: '🤔', nom: 'Le plan ne colle pas à ce que dit la voix' },
    { id: 'regression', emoji: '⏪', nom: 'Plan remplacé ou moins bien qu’avant' }, { id: 'texte', emoji: '🔢', nom: 'Texte, chiffre ou étiquette faux' },
    { id: 'vide', emoji: '🧊', nom: 'Image figée, vide ou trop petite' }, { id: 'personnage', emoji: '🎭', nom: 'Personnage qui change ou ne ressemble pas' },
    { id: 'son', emoji: '🔊', nom: 'Voix, musique ou bruitage' }, { id: 'autre', emoji: '💬', nom: 'Autre' }];
  const E = { moi: opts.moi || 'valisoa', chef: !!opts.chef, types: T, bareme: { docu: 12, long: 7 }, acces: ['valisoa'], payees: new Set(opts.payees || []),
    videos: opts.videos || [{ ref: 'docu-20261217-1952-x', guid: 'g2', titre: 'Et si les antibiotiques cessaient de marcher ?', duree: 851, statut: 'ready' }],
    revisions: opts.revisions || [], remarques: opts.remarques || [], seq: 100, appels: [], retard: opts.retard || 30, panne: null };
  const mmss = (t) => { const s = Math.floor(t), m = Math.floor(s / 60), r = s % 60; return m + ':' + String(r).padStart(2, '0'); };
  const forme = (r) => ({ id: r.id, t: r.t, mmss: mmss(r.t), type: r.type, texte: r.texte || '', capture: r.capture ? 'https://exemple.test/capture.jpg' : '', statut: r.statut || 'a_traiter', reponse: r.reponse || '', credits: r.credits || 0, accord: r.accord || '' });
  const compte = (id) => { const l = E.remarques.filter((m) => m.revision_id === id); return { n: l.length, faites: l.filter((m) => m.statut === 'corrigee').length, refusees: l.filter((m) => m.statut === 'pas_retenue').length,
    accords: l.filter((m) => m.statut === 'attente_accord').length, credits: l.filter((m) => m.statut === 'attente_accord').reduce((a, m) => a + (m.credits || 0), 0) }; };
  const NOMS = { valisoa: 'Valisoa Rasolofo', jonathan: 'Jonathan Paiano' };
  function traiter(b) {
    E.appels.push(b.action);
    if (E.panne) { const p = E.panne; if (p.une) E.panne = null; return p.rep; }
    const moi = E.moi;
    if (b.action === 'etat') return { ok: true, droits: { voir: true, chef: E.chef }, moi, types: E.types, bareme: E.bareme, max: 100, acces: E.chef ? E.acces : undefined,
      equipe: E.chef ? [{ id: 'valisoa', nom: 'Valisoa Rasolofo' }] : undefined,
      videos: E.videos.filter((v) => v.statut === 'ready').map((v) => ({ ref: v.ref, guid: v.guid, titre: v.titre, kind: /^long-/.test(v.ref) ? 'long' : 'docu', limite: v.limite, duree: v.duree, statut: v.statut, paye: E.payees.has(v.ref) })),
      revisions: E.revisions.filter((r) => E.chef || r.membre === moi).slice().reverse().map((r) => ({ ...r, ...compte(r.id), nom: NOMS[r.membre] || r.membre })) };
    if (b.action === 'ouvrir') {
      let rev = null, reprise = 0;
      if (b.revision_id) { rev = E.revisions.find((r) => r.id === b.revision_id); if (!rev || (rev.membre !== moi && !E.chef)) return { ok: false, why: 'révision introuvable' }; }
      const ref = rev ? rev.ref : b.ref, guid = rev ? rev.bunny_guid : b.guid, v = E.videos.find((x) => x.ref === ref);
      const enLigne = !!(v && ['ready', 'live'].includes(v.statut));
      if (!rev) {
        if (!v) return { ok: false, why: 'vidéo introuvable' };
        if (v.statut === 'live') return { ok: false, why: DEJA };
        const miennes = E.revisions.filter((r) => r.ref === ref && r.membre === moi).reverse();
        rev = miennes.find((r) => r.bunny_guid === guid);
        if (!rev) {
          if (!enLigne || guid !== v.guid) return { ok: false, why: 'cette version n’est plus en ligne : rouvrez la liste' };
          const br = miennes.find((r) => r.statut === 'en_cours');
          if (br) { br.bunny_guid = guid; rev = br; reprise = E.remarques.filter((m) => m.revision_id === br.id).length; }
          else { rev = { id: ++E.seq, ref, bunny_guid: guid, kind: 'docu', titre: v.titre, membre: moi, statut: 'en_cours', pieces: 0 }; E.revisions.push(rev); }
        }
      }
      return { ok: true, revision: { ...rev }, mienne: rev.membre === moi, auteur: NOMS[rev.membre] || rev.membre, lecteur: enLigne ? 'https://iframe.mediadelivery.net/embed/1/' + v.guid + '?token=x&expires=9' : '',
        version: !enLigne ? 'absente' : v.guid === rev.bunny_guid ? 'revue' : 'nouvelle', reprise, paye: E.payees.has(ref), duree: enLigne ? v.duree : null,
        remarques: E.remarques.filter((m) => m.revision_id === rev.id).map(forme), types: E.types, max: 100 };
    }
    if (b.action === 'remarque') {
      const rev = E.revisions.find((r) => r.id === b.revision_id); if (!rev || rev.membre !== moi) return { ok: false, why: 'révision introuvable' };
      if (rev.statut !== 'en_cours') return { ok: false, why: 'révision déjà envoyée : elle ne se modifie plus' };
      if (E.videos.some((v) => v.ref === rev.ref && v.statut === 'live')) return { ok: false, why: DEJA };
      if (!E.types.some((t) => t.id === b.type)) return { ok: false, why: 'type de bug inconnu' };
      let m = b.id ? E.remarques.find((x) => x.id === b.id) : null;
      if (!m) { m = { id: ++E.seq, revision_id: rev.id, statut: 'a_traiter' }; E.remarques.push(m); }
      m.t = Math.round(b.t * 100) / 100; m.type = b.type; m.texte = String(b.texte || '').trim();
      if (b.capture) { m.capture = true; E.derniereCapture = { type: b.capture.type, octets: Math.round(b.capture.data.length * 0.75), nom: b.capture.nom }; } else if (b.sans_capture) m.capture = false;
      return { ok: true, remarque: forme(m) };
    }
    if (b.action === 'retirer') { E.remarques = E.remarques.filter((m) => m.id !== b.id); return { ok: true, id: b.id }; }
    if (b.action === 'envoyer') {
      const rev = E.revisions.find((r) => r.id === b.revision_id); if (!rev) return { ok: false, why: 'révision introuvable' };
      const n = E.remarques.filter((m) => m.revision_id === rev.id).length; if (!n) return { ok: false, why: 'ajoutez au moins une remarque avant d’envoyer' };
      if (E.videos.some((v) => v.ref === rev.ref && v.statut === 'live')) return { ok: false, why: DEJA };
      let pieces = 0; if (!E.chef && !E.payees.has(rev.ref)) { pieces = E.bareme.docu; E.payees.add(rev.ref); }
      rev.statut = 'envoyee'; rev.pieces = pieces; rev.envoyee_le = new Date().toISOString();
      return { ok: true, pieces, n };
    }
    if (b.action === 'accord') {
      if (!E.chef) return { ok: false, why: 'réservé au rédacteur en chef' };
      const m = E.remarques.find((x) => x.id === b.id); if (!m || m.statut !== 'attente_accord') return { ok: false, why: 'cette remarque n’attend plus d’accord' };
      m.accord = b.oui ? 'oui' : 'non'; m.statut = b.oui ? 'a_traiter' : 'pas_retenue'; if (!b.oui) m.reponse = (m.reponse || '') + ' Clip non refait : décision du rédacteur en chef.';
      const rev = E.revisions.find((r) => r.id === m.revision_id), reste = E.remarques.some((x) => x.revision_id === rev.id && ['a_traiter', 'attente_accord'].includes(x.statut));
      if (!reste) rev.statut = 'traitee';
      return { ok: true, id: m.id, statut: m.statut, accord: m.accord, reponse: m.reponse || '', revision_statut: rev.statut };
    }
    if (b.action === 'reglages') { E.reglagesRecus = b; if (b.types) E.types = b.types.concat([{ id: 'autre', emoji: '💬', nom: 'Autre' }]); if (b.bareme) E.bareme = b.bareme; if (b.acces) E.acces = b.acces; return { ok: true }; }
    return { ok: false, why: 'action inconnue' };
  }
  return { E, traiter };
}

export async function ouvrirLab(srv, { mobile = false, pjRetard = 0, pjPanne = false, lecteurRetard = 150 } = {}) {
  const browser = await chromium.launch();
  const ctx = await browser.newContext(mobile ? { ...devices['iPhone 13'] } : { viewport: { width: 1440, height: 860 }, deviceScaleFactor: 1 });
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write']).catch(() => {});
  const page = await ctx.newPage();
  const erreurs = [];
  page.on('pageerror', (e) => erreurs.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|net::ERR/.test(m.text())) erreurs.push('console: ' + m.text()); });
  const core = fs.readFileSync(REPO + '/shared/lab-core.js', 'utf8'), app = fs.readFileSync(REPO + '/writinglab/app.js', 'utf8');
  const me = srv.E.chef ? { id: 'jonathan', nom: 'Jonathan Paiano', role: 'chef', chef: true } : { id: 'valisoa', nom: 'Valisoa Rasolofo', role: 'redaction' };
  await ctx.route('**/*', async (route) => {
    const u = route.request().url();
    if (u === 'https://posthumain.com/writinglab/') return route.fulfill({ contentType: 'text/html; charset=utf-8', body: `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><style>/* règles du thème du site posthumain.com qui touchent le lab (relevées le 20/12/2026) */
a{color:rgb(0,255,119)!important;text-decoration:none!important}
.gh-btn,button{border:none;padding:10px 20px;font-weight:bold;text-transform:uppercase;box-shadow:rgb(0,255,119) 0 0 6px;font-family:"Fira Mono",monospace!important;background-color:rgb(0,255,119)!important;color:rgb(6,6,6)!important;border-radius:0!important}
input,textarea,select{padding:8px 10px;box-shadow:rgba(0,255,119,.376) 0 0 4px;background-color:rgb(15,15,15)!important;color:rgb(0,255,119)!important;border:1px solid rgb(0,255,119)!important;font-family:"Fira Mono",monospace!important;border-radius:0!important}</style>
<body><div id="wl-root"></div>
<script src="/core.js"></script><script src="/app.js"></script><script>window.WRITINGLAB_START({ root: document.getElementById('wl-root'), call: function(){ return Promise.resolve({ ok: false, why: 'banc' }); } });</script></body></html>` });
    if (u.endsWith('/core.js')) return route.fulfill({ contentType: 'application/javascript; charset=utf-8', body: core });
    if (u.endsWith('/app.js')) return route.fulfill({ contentType: 'application/javascript; charset=utf-8', body: app });
    if (u.includes('/members/api/session')) return route.fulfill({ contentType: 'text/plain', body: 'a.b.c' });
    if (u.includes('/functions/v1/wl-etat')) return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ ok: true, me, equipe: [me], fiches: [], articles: [], messages: [], courrier: [], campagnes: [], prospects: [] }) });
    if (u.includes('/functions/v1/wl-revision')) { const b = JSON.parse(route.request().postData() || '{}'); await sleep(srv.E.retard); const r = srv.traiter(b); if (r === 'COUPE') return route.abort(); return route.fulfill({ contentType: 'application/json', body: JSON.stringify(r) }); }
    if (u.includes('player.js@0.1.0')) { if (pjPanne) return route.abort(); if (pjRetard) await sleep(pjRetard); return route.fulfill({ contentType: 'application/javascript', body: PJ }); }
    if (u.includes('iframe.mediadelivery.net/embed/')) return route.fulfill({ contentType: 'text/html; charset=utf-8', body: LECTEUR(851).replace('window.RETARD || 150', String(lecteurRetard)) });
    if (u.includes('exemple.test/capture.jpg')) return route.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="64" height="40"><rect width="64" height="40" fill="#284"/></svg>' });
    if (u.includes('/functions/v1/wl-consent')) return route.fulfill({ contentType: 'application/json', body: '{"ok":true,"requis":false,"signe":true}' });
    if (u.includes('/functions/v1/')) return route.fulfill({ contentType: 'application/json', body: '{"ok":false,"why":"banc"}' });
    return route.abort();
  });
  await page.goto('https://posthumain.com/writinglab/');
  await page.waitForSelector('#wl .floor', { timeout: 15000 });
  return { browser, ctx, page, erreurs };
}
export const lecteur = (page) => page.frameLocator('#rv-iframe');
export async function ouvrirPanneau(page) { await page.evaluate(() => { location.hash = '#revision'; }); await page.waitForSelector('#wl .panel .rv-v, #wl .panel .rv-h', { timeout: 8000 }); }
export async function photo(page, nom) { await page.screenshot({ path: OUT + nom + '.png' }); return OUT + nom + '.png'; }
