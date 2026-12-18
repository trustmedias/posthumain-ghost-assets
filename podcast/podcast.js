/* Posthumain — page /podcast : l'émission où des IA rivales débattent de l'actu (06/12/2026).
   Tout passe par la fonction Supabase « pc-public » (aucune exécution n8n). Identité vérifiée côté serveur
   (jeton membre Ghost + statut lu dans Ghost) : cette page n'affiche que ce que le serveur autorise.
   LECTEUR : l'émission est une suite de petits fichiers audio datés par le serveur. Chaque page les joue à l'heure prévue (Web Audio) :
   tout le monde entend la même chose au même moment ; une réplique peut démarrer avant la fin de la précédente (coupure, chevauchement)
   et les rires de fond sont joués plus bas (volume donné par le serveur). Les replays utilisent le même moteur sur une horloge virtuelle.
   ÉCOUTE LIMITÉE : sans compte 3 min (compteur de ce navigateur), compte gratuit 10 min (compteur du serveur), premium tout ;
   la conclusion n'arrive jamais aux non-premium (le serveur n'envoie ni son audio ni son texte). */
(function () {
  'use strict';
  var API = 'https://jfmzhndapfmvdhphuwfm.supabase.co/functions/v1/pc-public';
  if (document.getElementById('phpc-app')) return;

  // ---------------------------------------------------------------- coquille plein écran (Shadow DOM)
  var ICI = (document.currentScript && document.currentScript.src) || '';
  // logo du site (17/12/2026, Jonathan : « le logo Posthumain du site, puis /podcast en plus petit »), taille fixe : aucun saut au chargement
  var LOGO = 'https://storage.ghost.io/c/ff/1a/ff1a0836-0870-4803-888c-ae1b8c48d937/content/images/2025/04/tlj-logo-icon-work-in-prog-5.png';
  var CSS = ICI ? ICI.replace(/podcast\.js(\?.*)?$/, 'podcast.css') : 'https://cdn.jsdelivr.net/gh/trustmedias/posthumain-ghost-assets@main/podcast/podcast.css';
  var host = document.createElement('div'); host.id = 'phpc-app'; document.body.appendChild(host);
  var sh = host.attachShadow({ mode: 'open' });
  var MODE = window.PHTheme ? window.PHTheme.get() : (document.documentElement.classList.contains('white-mode') ? 'light' : 'dark');
  host.setAttribute('data-mode', MODE);
  sh.innerHTML = '<style>:host{all:initial;position:fixed;inset:0;z-index:3999000;display:block;overflow:hidden;background:#0f0f0f;color:#e6ebe7;font:16px/1.55 Inter,system-ui,-apple-system,sans-serif;visibility:visible}:host([data-mode="light"]){background:#f4f6f3;color:#1a1f1c}' +
    '.pc-coque{position:absolute;inset:0;overflow:auto;-webkit-overflow-scrolling:touch;overscroll-behavior:contain;opacity:0;transition:opacity .2s}.pc-coque.pret{opacity:1}' +
    // roue de chargement (17/12/2026, Jonathan : « écran noir 1 à 2 s, on dirait que c'est cassé ») : même roue, au même endroit, que celle
    // de l'en-tête (head.html), posée PAR-DESSUS la coque invisible : elle ne prend aucune place et s'efface quand la page se montre
    '.pc-charge{position:absolute;inset:0;pointer-events:none;transition:opacity .25s}.pc-charge i{position:absolute;left:50%;top:50%;width:54px;height:54px;margin:-27px 0 0 -27px;box-sizing:border-box;border-radius:50%;border:3px solid rgba(0,241,112,.16);border-top-color:#00f170;box-shadow:0 0 18px rgba(0,241,112,.35),inset 0 0 12px rgba(0,241,112,.12);animation:pc-tour .9s linear infinite}' +
    '.pc-charge span{position:absolute;left:0;right:0;top:calc(50% + 48px);text-align:center;font:600 11px/1 Menlo,Consolas,monospace;letter-spacing:.26em;text-transform:uppercase;color:#00f170;opacity:.75}' +
    ':host([data-mode="light"]) .pc-charge i{border-color:rgba(0,150,72,.18);border-top-color:#00a650;box-shadow:0 0 14px rgba(0,166,80,.28)}:host([data-mode="light"]) .pc-charge span{color:#00843f}' +
    '.pc-charge.fini{opacity:0}@keyframes pc-tour{to{transform:rotate(360deg)}}@media (prefers-reduced-motion:reduce){.pc-charge i{animation-duration:2.4s}}</style>' +
    '<link rel="stylesheet" href="' + CSS + '">' +
    '<div class="pc-coque"><header class="pc-barre"><a class="pc-marque" href="/" aria-label="Retour sur posthumain.com"><img src="' + LOGO + '" alt="Posthumain" width="34" height="34"><b>/podcast</b></a>' +
    '<div class="pc-actions"><span id="pc-compte"></span><button type="button" class="pc-mode" data-act="mode"></button></div></header>' +
    '<nav class="pc-onglets" role="tablist" aria-label="Sections de l’émission"></nav>' +
    '<main class="pc-page" id="pc"><div class="pc-carte"><div class="pc-squelette" style="width:40%"></div><div class="pc-squelette"></div><div class="pc-squelette" style="width:70%"></div></div></main></div>' +
    '<div class="pc-charge" aria-hidden="true"><i></i><span>Connexion au plateau</span></div>';
  var coque = sh.querySelector('.pc-coque'), root = sh.getElementById('pc'), nav = sh.querySelector('.pc-onglets');
  var lienCss = sh.querySelector('link');
  // la page n'apparaît qu'une fois DESSINÉE avec ses données (10/12/2026, Jonathan : « gros souci de CLS au chargement : la barre de menu
  // grandit et l'encart devient grand ») : avant, elle se montrait dès la feuille de style chargée, avec un squelette de 130 px et un menu
  // vide, puis tout sautait à l'arrivée des données (encart de 130 à 830 px, menu de 13 à 63 px). Le voile sombre de l'en-tête
  // (podcast/head.html) couvre l'attente ; serveur lent : le squelette se montre quand même au bout de 3,5 s.
  var montre = false, cssPret = false, dessinPret = false;
  function montrer() {
    if (montre) return; montre = true; coque.classList.add('pret');
    var ch = sh.querySelector('.pc-charge'); if (ch) { ch.classList.add('fini'); setTimeout(function () { if (ch.parentNode) ch.parentNode.removeChild(ch); }, 400); }
    try { document.documentElement.classList.add('phpc-pret'); } catch (e) { /* rien */ } // la roue de l'en-tête s'arrête aussi (elle tournait derrière)
  }
  function montrerSiPret() { if (cssPret && dessinPret) requestAnimationFrame(function () { requestAnimationFrame(montrer); }); }
  new Promise(function (ok) { lienCss.addEventListener('load', ok); lienCss.addEventListener('error', ok); }).then(function () { cssPret = true; montrerSiPret(); setTimeout(montrer, 3500); });
  setTimeout(montrer, 6000);
  var SOLEIL = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><circle cx="12" cy="12" r="4.2" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M12 2.5v2.2M12 19.3v2.2M2.5 12h2.2M19.3 12h2.2M5.3 5.3l1.6 1.6M17.1 17.1l1.6 1.6M5.3 18.7l1.6-1.6M17.1 6.9l1.6-1.6" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>';
  var LUNE = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M20 14.6A8.2 8.2 0 0 1 9.4 4a8.2 8.2 0 1 0 10.6 10.6z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>';
  function majMode(m) { MODE = m; host.setAttribute('data-mode', m); var b = sh.querySelector('.pc-mode'); if (!b) return; b.innerHTML = m === 'light' ? LUNE : SOLEIL; b.setAttribute('aria-label', m === 'light' ? 'Passer en mode sombre' : 'Passer en mode clair'); b.title = b.getAttribute('aria-label'); }
  majMode(MODE); if (window.PHTheme) window.PHTheme.onChange(majMode);

  // ---------------------------------------------------------------- outils
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  var JOURS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
  var MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
  function dateTxt(iso) { var d = new Date(iso); return JOURS[d.getDay()] + ' ' + d.getDate() + ' ' + MOIS[d.getMonth()]; }
  function heureTxt(iso) { var d = new Date(iso); return String(d.getHours()).padStart(2, '0') + ' h ' + String(d.getMinutes()).padStart(2, '0'); }
  function duree(ms) { var s = Math.max(0, Math.round(ms / 1000)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); }
  var LS = { get: function (k) { try { return localStorage.getItem(k); } catch (e) { return null; } }, set: function (k, v) { try { localStorage.setItem(k, v); } catch (e) { /* stockage fermé */ } } };
  var toastT = null;
  function toast(m, err) { var t = sh.querySelector('.pc-toast'); if (!t) { t = document.createElement('div'); t.className = 'pc-toast'; t.setAttribute('role', 'status'); coque.appendChild(t); } t.className = 'pc-toast' + (err ? ' err' : ''); t.textContent = m; clearTimeout(toastT); toastT = setTimeout(function () { if (t.parentNode) t.parentNode.removeChild(t); }, 3800); }
  function occupe(b, oui) { if (!b) return; b.classList.toggle('charge', !!oui); b.disabled = !!oui; }

  // ---------------------------------------------------------------- jeton membre Ghost (2 min) et appels
  var jeton = { v: null, t: 0 };
  function lireJeton() {
    if (jeton.t && Date.now() - jeton.t < 120000) return Promise.resolve(jeton.v);
    return fetch('/members/api/session', { credentials: 'same-origin' }).then(function (r) { return r.ok ? r.text() : ''; }).catch(function () { return ''; })
      .then(function (t) { jeton = { v: t && t.split('.').length === 3 ? t : null, t: Date.now() }; return jeton.v; });
  }
  function api(action, corps) {
    return lireJeton().then(function (t) {
      var b = Object.assign({ action: action }, corps || {}), h = { 'Content-Type': 'application/json' };
      if (t) h.Authorization = 'Bearer ' + t;
      // délai maximal (audit du 07/12/2026) : une requête restée en suspens (réseau mobile qui décroche) bloquait tous les
      // rafraîchissements suivants jusqu'au rechargement de la page
      var ctl = window.AbortController ? new AbortController() : null, tm = ctl ? setTimeout(function () { ctl.abort(); }, action === 'vocal' ? 70000 : 15000) : 0;
      return fetch(API, { method: 'POST', headers: h, body: JSON.stringify(b), signal: ctl ? ctl.signal : undefined }).then(function (r) { clearTimeout(tm); return r.json().catch(function () { return { ok: false, why: 'Réponse illisible du serveur.' }; }); }, function (err) { clearTimeout(tm); throw err; });
    }).catch(function () { return { ok: false, why: 'Connexion impossible : vérifiez votre réseau.' }; });
  }

  // ---------------------------------------------------------------- état
  // icônes au trait, carrées (plus d'emojis : Jonathan, 06/12, « ça fait trop Claude, pas post-humain »)
  var ICO = {
    chat: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="square"><path d="M4 5h12v9H9l-4 3.5V14H4z"/><path d="M18 9h2v8.5h-1.5V20l-3-2.5H10"/></svg>',
    direct: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="square" stroke-linejoin="miter"><rect x="9" y="2.5" width="6" height="12"/><path d="M5 11v1a7 7 0 0 0 14 0v-1M12 19v3M8 22h8"/></svg>',
    questions: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="square" stroke-linejoin="miter"><path d="M3 4h18v13H8l-5 4z"/><path d="M8 9h8M8 12.5h5"/></svg>',
    emissions: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="square" stroke-linejoin="miter"><path d="M3 13v6h4v-6H4.5A7.5 7.5 0 0 1 12 5.5 7.5 7.5 0 0 1 19.5 13H17v6h4v-6a9 9 0 0 0-18 0z"/></svg>',
    plateau: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="square" stroke-linejoin="miter"><rect x="5" y="5" width="14" height="14"/><rect x="9.5" y="9.5" width="5" height="5"/><path d="M9 2v3M15 2v3M9 19v3M15 19v3M2 9h3M2 15h3M19 9h3M19 15h3"/></svg>'
  };
  ICO.faq = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="square" stroke-linejoin="miter"><rect x="3" y="3" width="18" height="18"/><path d="M9.5 9.2a2.6 2.6 0 0 1 5 .9c0 1.7-2.5 2.2-2.5 3.9M12 16.8v.4"/></svg>';
  var ONGLETS = [['direct', ICO.direct, 'En direct'], ['questions', ICO.questions, 'Questions'], ['emissions', ICO.emissions, 'Émissions'], ['plateau', ICO.plateau, 'Le plateau'], ['apropos', ICO.faq, 'À propos']];
  var S = { d: null, onglet: (location.hash.replace('#', '') || 'direct'), emissions: null, citerPrenom: LS.get('phpc-nom') === '1', voixAntenne: LS.get('phpc-voix') === '1', vocal: null, enreg: null, texte: LS.get('phpc-q') || '', artChoisi: LS.get('phpc-art') || '', fenetre: null, nouvellesQ: 0, derniereVueQ: 0, tgOffre: (function () { try { return sessionStorage.getItem('phpc-tg') === '1'; } catch (e) { return false; } })() };
  if (!ONGLETS.some(function (o) { return o[0] === S.onglet; })) S.onglet = 'direct';
  function perso(id) { return ((S.d && S.d.plateau) || []).find(function (p) { return p.id === id; }) || (id === 'jonathan' ? { id: 'jonathan', nom: 'Jonathan', couleur: '#ffb020', marque: 'humain' } : id === 'auditeur' ? { id: 'auditeur', nom: 'Auditeur en ligne', couleur: '#ffb020', marque: 'humain' } : { id: id, nom: id, emoji: '🤖', couleur: '#888' }); }
  function role() { return (S.d && S.d.role) || 'visiteur'; }

  // ---------------------------------------------------------------- suivi des conversions (07/12/2026)
  // Une arrivée par visite avec sa provenance (?ref= des liens de l'émission, ?utm_source=, site d'où l'on vient), puis chaque clic sur
  // un bouton d'abonnement ou de compte gratuit (quel mur, secondes écoutées). Identifiant aléatoire du navigateur, jamais d'IP ; rattaché
  // au compte dès que la personne est connectée. La régie recoupe avec les abonnements Ghost (Studio → Conversions).
  var SUIVI = (function () {
    var vid = LS.get('phpc-vid'), src = '', neuf = false;
    if (!vid || vid.length < 12) { vid = (Date.now().toString(36) + Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2)).slice(0, 24); LS.set('phpc-vid', vid); }
    try { src = sessionStorage.getItem('phpc-src') || ''; } catch (e) { src = ''; }
    if (!src) {
      neuf = true;
      try { var q = new URLSearchParams(location.search); src = q.get('ref') || q.get('utm_source') || ''; } catch (e) { src = ''; }
      if (!src && document.referrer) { try { var hote = new URL(document.referrer).hostname.replace(/^www\./, ''); src = /(^|\.)posthumain\.com$|\.ghost\.io$/.test(hote) ? 'site' : hote; } catch (e) { src = ''; } }
      src = String(src || 'direct').toLowerCase().replace(/[^a-z0-9._-]/g, '').slice(0, 40) || 'direct';
      try { sessionStorage.setItem('phpc-src', src); } catch (e) { /* stockage fermé */ }
    }
    return { vid: vid, src: src, neuf: neuf };
  })();
  var API_SUIVI = 'https://jfmzhndapfmvdhphuwfm.supabase.co/functions/v1/pc-suivi'; // fonction à part : jamais sur le chemin du direct
  function suivre(corps) {
    if (S.d && S.d.redaction) return; // la rédaction ne compte pas (le serveur vérifie aussi, testeurs compris)
    lireJeton().then(function (t) {
      var h = { 'Content-Type': 'application/json' }; if (t) h.Authorization = 'Bearer ' + t;
      return fetch(API_SUIVI, { method: 'POST', headers: h, keepalive: true, body: JSON.stringify(Object.assign({ action: 'suivi', vid: SUIVI.vid, source: SUIVI.src, role: role() }, corps)) });
    }).catch(function () { /* le suivi ne gêne jamais l'écoute */ });
  }
  function suivreClic(bouton, payant) {
    var e = S.d && S.d.emission, em = P.replay ? P.replay.id : e && e.id, r = role();
    var sec = r === 'visiteur' ? Number(LS.get(cleAnon()) || 0) : r === 'gratuit' && S.d && S.d.ecoute ? Number(S.d.ecoute.deja_s || 0) + (P.ecouteS || 0) : 0;
    suivre({ type: 'clic', bouton: bouton, cible: payant ? 'abonnement' : 'compte', emission_id: em || null, secondes: Math.round(sec) });
  }
  function lierSuivi() { // une fois par navigateur et par statut : le visiteur qui vient de créer son compte, l'inscrit qui vient de s'abonner
    var r = role(); if (r === 'visiteur' || (S.d && S.d.redaction)) return;
    var k = SUIVI.vid + '|' + r; if (LS.get('phpc-lie') === k) return;
    LS.set('phpc-lie', k); suivre({ type: 'lier' });
  }
  function arriveeSuivi() { if (!SUIVI.neuf || SUIVI.arrive) return; SUIVI.arrive = true; suivre({ type: 'arrivee' }); } // une par visite, statut connu

  // ---------------------------------------------------------------- lecteur (Web Audio)
  var P = { ctx: null, sortie: null, sources: {}, tampons: {}, segs: [], replay: null, lecture: false, decalage: 0, posBase: 0, ctxBase: 0, tic: null, ecouteS: 0, dernierTic: 0, conclusionVue: false, silence: null };
  function maintenant() {
    if (P.replay) return P.replay.t0 + P.posBase + (P.ctx && P.lecture ? (P.ctx.currentTime - P.ctxBase) * 1000 : 0);
    return Date.now() + P.decalage;
  }
  function silenceIOS() {
    // garde la session audio ouverte (sinon iOS coupe le son de Web Audio quand l'écran se verrouille)
    if (P.silence) return P.silence.play().catch(function () {});
    var n = 8000, buf = new Uint8Array(44 + n), dv = new DataView(buf.buffer);
    var w = function (o, s) { for (var i = 0; i < s.length; i++) buf[o + i] = s.charCodeAt(i); };
    w(0, 'RIFF'); dv.setUint32(4, 36 + n, true); w(8, 'WAVEfmt '); dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, 1, true); dv.setUint32(24, 8000, true); dv.setUint32(28, 8000, true); dv.setUint16(32, 1, true); dv.setUint16(34, 8, true); w(36, 'data'); dv.setUint32(40, n, true);
    for (var i = 44; i < buf.length; i++) buf[i] = 128;
    var s = ''; for (var k = 0; k < buf.length; k++) s += String.fromCharCode(buf[k]);
    P.silence = new Audio('data:audio/wav;base64,' + btoa(s)); P.silence.loop = true; P.silence.setAttribute('playsinline', ''); P.silence.volume = 0.01;
    return P.silence.play().catch(function () {});
  }
  function tampon(url) {
    if (!P.tampons[url]) P.tampons[url] = fetch(url).then(function (r) { if (!r.ok) throw new Error('audio ' + r.status); return r.arrayBuffer(); })
      .then(function (ab) { return new Promise(function (ok, ko) { P.ctx.decodeAudioData(ab, ok, ko); }); })
      .catch(function () { delete P.tampons[url]; return null; });
    return P.tampons[url];
  }
  function toutArreter() { Object.keys(P.sources).forEach(function (id) { try { P.sources[id].src.stop(); } catch (e) { /* déjà fini */ } }); P.sources = {}; P.lances = {}; }
  function planifier() {
    if (!P.lecture || !P.ctx) return;
    var now = maintenant();
    P.segs.forEach(function (s) {
      if (!s.url || s.verrou || !s.debut) return;
      var deb = Date.parse(s.debut), fin = deb + Number(s.duree || 0);
      var deja = P.sources[s.id];
      if (deja && deja.deb !== deb && deja.quand > P.ctx.currentTime + 0.05) { try { deja.src.stop(); } catch (e) { /* rien */ } delete P.sources[s.id]; deja = null; if (P.lances) delete P.lances[s.id]; restaurer(s.id); } // reprogrammé avant d'avoir commencé
      // une réplique déjà entendue ne se rejoue jamais (07/12/2026, Jonathan : « une réplique d'Opus s'est répétée ») : quand une
      // intervention s'insère, le serveur peut décaler une réplique que cette page avait déjà commencée ; une fois finie, elle repartait
      if (deja || (P.lances && P.lances[s.id]) || fin < now - 150 || deb - now > 40000) return;
      tampon(s.url).then(function (b) {
        if (!b || !P.lecture || P.sources[s.id]) return;
        var t = maintenant(), quand = P.ctx.currentTime + (deb - t) / 1000, off = 0;
        if (quand < P.ctx.currentTime) { off = (t - deb) / 1000; quand = P.ctx.currentTime; }
        if (!s.fond) { SY.lignes++; if (off > 1 && Date.now() - (P.reprise || 0) > 20000 && s._recu > deb + 500) { SY.retards++; SY.max_ms = Math.max(SY.max_ms, Math.round(off * 1000)); } } // en retard alors que la page écoutait sans interruption
        if (off >= b.duration - 0.05) return;
        var src = P.ctx.createBufferSource(), g = P.ctx.createGain();
        src.buffer = b; g.gain.value = Math.max(0, Math.min(2, Number(s.volume || 1) * Number(s.gain || 1)));
        if (s.origine === 'auditeur') { // un auditeur au micro : son de téléphone (bande 300–3400 Hz), comme un appel à la radio
          var hp = P.ctx.createBiquadFilter(), lp = P.ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 300; lp.type = 'lowpass'; lp.frequency.value = 3400;
          src.connect(hp); hp.connect(lp); lp.connect(g);
        } else src.connect(g);
        g.connect(P.sortie);
        src.start(quand, off);
        P.lances = P.lances || {}; P.lances[s.id] = true;
        P.sources[s.id] = { src: src, deb: deb, quand: quand, g: g, v: g.gain.value };
        couperPar(s); garder(s);
        src.onended = function () { if (P.sources[s.id] && P.sources[s.id].src === src) delete P.sources[s.id]; };
      });
    });
    // 16/12/2026 (Jonathan : « mon iPhone chauffe ») : chaque réplique décodée pèse ~1 Mo par 10 s et restait en mémoire jusqu'à la fin
    // (des centaines de Mo pour une émission de 20 min) : on ne garde que les sons à venir ou finis depuis moins de 20 s
    var utiles = {};
    P.segs.forEach(function (s) { if (s.url && s.debut && Date.parse(s.debut) + Number(s.duree || 0) > now - 20000) utiles[s.url] = 1; });
    Object.keys(P.tampons).forEach(function (u) { if (!utiles[u]) delete P.tampons[u]; });
  }
  // coupure de parole (07/12/2026) : quand une IA coupe la parole, la voix coupée baisse vite, comme quelqu'un qui se fait
  // interrompre et lâche sa phrase (jamais un arrêt sec). Marche dans les deux sens : la coupeuse programmée après ou avant la coupée.
  // 16/12/2026 (Jonathan : « Opus a été muté trop tôt avant Fable, 2-3 s de silence ») : une voix baissée ou tue À CAUSE d'une autre
  // réplique retrouve son volume si cette réplique est reprogrammée avant d'avoir commencé (le serveur l'a décalée) ; sinon elle se
  // taisait à l'ancienne heure, pour une voix qui n'arrivait plus.
  function restaurer(id) {
    Object.keys(P.sources).forEach(function (k) {
      var e = P.sources[k]; if (!e || !e.g || (e.tuePar !== id && e.baissePar !== id)) return;
      try { var t = P.ctx.currentTime; e.g.gain.cancelScheduledValues(t); e.g.gain.setValueAtTime(e.v, t); } catch (x) { /* rien */ }
      e.tue = e.baisse = false; e.tuePar = e.baissePar = null;
    });
  }
  function baisser(e, t, par) {
    if (!e || !e.g || e.baisse) return; e.baisse = true; e.baissePar = par;
    var pr = e.g.gain, t0 = Math.max(P.ctx.currentTime, t + 0.35);
    try { pr.setValueAtTime(e.v, t0); pr.linearRampToValueAtTime(e.v * 0.22, t0 + 0.32); } catch (x) { /* rien */ }
  }
  function couperPar(s) {
    if (s.fond) return;
    var deb = Date.parse(s.debut), fin = deb + Number(s.duree || 0), q = P.ctx.currentTime;
    P.segs.forEach(function (o) {
      if (o.fond || o.id === s.id || !o.debut || o.voix === s.voix) return;
      var od = Date.parse(o.debut), of = od + Number(o.duree || 0);
      if (s.coupe && od < deb && of > deb) baisser(P.sources[o.id], q + (deb - maintenant()) / 1000, s.id); // s coupe o
      if (o.coupe && od > deb && od < fin) baisser(P.sources[s.id], q + (od - maintenant()) / 1000, o.id);  // o coupera s
    });
  }
  // GARDE « jamais deux voix en même temps » (10/12/2026, Jonathan : « je n'ai pas envie que ça bugue chez tout le monde ») : dernier
  // filet, dans la page elle-même, quoi que dise le programme reçu. Si deux voix doivent se recouvrir plus qu'une coupure de parole
  // voulue (GARDE_MS de voix superposée, mesurée sur la parole et non sur le fichier), celle qui a commencé la première se tait
  // en douceur une seconde après le départ de l'autre : on n'entend jamais deux IA parler ensemble plus de deux secondes.
  // Génériques et couche de fond (rires) hors jeu. Chaque intervention est comptée (SY.gardes) et remonte au serveur.
  var GARDE_MS = 2000; // 🎛️ 10/12/2026, Jonathan : 1,5 s ne laissait pas assez de marge au-dessus des coupures de parole voulues (0,95 s au plus)
  function taire(e, t, par) {
    if (!e || !e.g || e.tue) return; e.tue = true; e.tuePar = par;
    var t0 = Math.max(P.ctx.currentTime, t);
    try { e.g.gain.cancelScheduledValues(t0); e.g.gain.setTargetAtTime(0, t0, 0.15); } catch (x) { /* rien */ }
  }
  function voixDe(s) { var d = Date.parse(s.debut), p = s.parole; return Array.isArray(p) && p.length === 2 && p[1] > p[0] ? [d + Number(p[0]), d + Number(p[1])] : [d, d + Math.max(0, Number(s.duree || 0) - 250)]; }
  function garder(s) {
    if (s.fond || s.generique || s.origine === 'jingle' || !P.sources[s.id]) return;
    var a = voixDe(s), q = P.ctx.currentTime, now = maintenant();
    P.segs.forEach(function (o) {
      if (o.fond || o.generique || o.origine === 'jingle' || o.id === s.id || !o.debut || !P.sources[o.id]) return;
      var b = voixDe(o);
      if (Math.min(a[1], b[1]) - Math.max(a[0], b[0]) <= GARDE_MS) return;
      var premiere = b[0] <= a[0] ? o : s, seconde = premiere === o ? s : o;
      if (P.sources[premiere.id].tue) return;
      taire(P.sources[premiere.id], q + (voixDe(seconde)[0] - now) / 1000 + 1, seconde.id);
      SY.gardes = (SY.gardes || 0) + 1;
    });
  }
  function creerCtx() {
    var AC = window.AudioContext || window.webkitAudioContext; P.ctx = new AC(); P.sortie = P.ctx.createGain(); if (Object.keys(MUETS).length) P.sortie.gain.value = 0; P.sortie.connect(P.ctx.destination);
    try { P.an = P.ctx.createAnalyser(); P.an.fftSize = 512; P.sortie.connect(P.an); } catch (e) { P.an = null; }
  }
  // Son relancé après le micro (08/12/2026, Jonathan : sur iPhone, après une question enregistrée, le son revenait à ~40 % même volume au
  // maximum, jusqu'au rechargement). iOS passe la page en mode « appel » (micro + haut-parleur) pendant l'enregistrement et y laisse le son
  // de l'émission ensuite. Remède : au premier toucher qui suit la fin du micro (Terminer, Annuler, Envoyer…), la session repasse en
  // « lecture » et le moteur audio de l'émission est recréé DANS ce toucher (Safari n'autorise le son que pendant le geste lui-même).
  // L'émission reprend là où en est le direct (ou la réécoute), sans recharger la page : la question en cours n'est jamais perdue.
  function relancerSon() {
    P.aRelancer = false;
    try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch (e) { /* Safari ancien */ }
    if (!P.ctx) return;
    var vieux = P.ctx, joue = P.lecture, now = maintenant();
    if (P.replay && joue) { P.posBase += (vieux.currentTime - P.ctxBase) * 1000; }
    Object.keys(P.sources).forEach(function (id) { try { P.sources[id].src.stop(); } catch (e) { /* fini */ } }); P.sources = {};
    if (P.lances) P.segs.forEach(function (sg) { if (Date.parse(sg.debut) + Number(sg.duree || 0) > now) delete P.lances[sg.id]; }); // celle en cours reprend où en est le direct
    try { creerCtx(); } catch (e) { P.ctx = vieux; return; }
    if (P.replay) { P.ctxBase = P.ctx.currentTime; if (!joue) P.ctxBase = 0; }
    if (joue) { try { P.ctx.resume(); } catch (e) { /* rien */ } silenceIOS(); planifier(); } else { try { P.ctx.suspend(); } catch (e) { /* rien */ } }
    try { if (vieux.state !== 'closed') vieux.close().catch(function () {}); } catch (e) { /* rien */ }
  }
  function demarrer(btn) {
    try {
      if (!P.ctx) creerCtx();
    } catch (e) { toast('Votre navigateur ne peut pas lire l’émission.', true); return; }
    silenceIOS();
    occupe(btn, true);
    P.ctx.resume().then(function () {
      occupe(btn, false);
      if (P.replay) P.ctxBase = P.ctx.currentTime;
      P.lecture = true; P.dernierTic = Date.now(); P.reprise = Date.now(); planifier(); dessiner(); sceneBoucle();
      if ('mediaSession' in navigator) {
        try { navigator.mediaSession.metadata = new window.MediaMetadata({ title: (S.d && S.d.emission && S.d.emission.titre) || (S.d && S.d.nom) || 'L’émission', artist: 'Posthumain', album: (S.d && S.d.nom) || '' }); } catch (e) { /* rien */ }
        navigator.mediaSession.setActionHandler('pause', function () { arreter(); dessiner(); });
        navigator.mediaSession.setActionHandler('play', function () { demarrer(); });
      }
    });
  }
  function arreter() {
    if (P.replay && P.ctx && P.lecture) P.posBase += (P.ctx.currentTime - P.ctxBase) * 1000;
    P.lecture = false; toutArreter();
    if (P.ctx) P.ctx.suspend().catch(function () {});
    if (P.silence) P.silence.pause();
  }
  function sauter(posMs) { var lisait = P.lecture; if (lisait) arreter(); P.posBase = Math.max(0, posMs); if (lisait) demarrer(); else dessiner(); }

  // ---------------------------------------------------------------- écoute limitée
  function cleAnon() { var e = S.d && S.d.emission; return 'phpc-ecoute-' + (P.replay ? 'r' + P.replay.id : e ? e.id : 0); }
  function compterEcoute() {
    var t = Date.now(), dt = Math.min(2, (t - P.dernierTic) / 1000); P.dernierTic = t;
    if (!P.lecture || role() === 'premium' || !enParole()) return;
    var lim = S.d && S.d.ecoute ? S.d.ecoute.limite_s : 0;
    if (role() === 'visiteur') {
      var n = Number(LS.get(cleAnon()) || 0) + dt; LS.set(cleAnon(), String(n));
      if (lim && n >= lim) { arreter(); fenetre('compte'); dessiner(); }
    } else if (role() === 'gratuit') {
      P.ecouteS += dt;
      if (P.ecouteS >= 30) {
        var s = Math.round(P.ecouteS); P.ecouteS = 0;
        var em = P.replay ? P.replay.id : S.d.emission && S.d.emission.id;
        api('ecoute', { emission_id: em, s: s }).then(function (r) { if (r && r.bloque) { arreter(); S.d.ecoute.bloque = true; fenetre('premium'); recharger(); } });
      }
    }
  }
  function enParole() { var now = maintenant(); return P.segs.some(function (s) { if (s.fond || !s.debut) return false; var d = Date.parse(s.debut); return now >= d && now < d + Number(s.duree || 0) && s.url; }); }
  function segmentCourant() {
    var now = maintenant(), cur = null;
    P.segs.forEach(function (s) { if (s.fond || !s.debut) return; var d = Date.parse(s.debut); if (now >= d && now < d + Number(s.duree || 0) + 250) cur = s; });
    return cur;
  }
  // réactions de fond en cours : { voix: type } (rire, désaccord, impatience, approbation, surprise, hésitation, agacement, colère)
  function reactions() { var now = maintenant(), m = {}; P.segs.forEach(function (s) { if (!s.fond || !s.debut) return; var d = Date.parse(s.debut); if (now >= d && now < d + Number(s.duree || 0)) m[s.voix] = s.reaction || 'rire'; }); return m; }

  // ---------------------------------------------------------------- fenêtres (verrous, abonnement, Grand Manitou)
  // même fenêtre que la page de vote : titre, phrase, avantages et prix de l'offre premium (Ghost), un seul bouton vers les offres payantes
  function aboHTML(titre, sous) {
    var o = (S.offre && S.offre[0]) || null, dev = function (c) { return c === 'EUR' ? '€' : c; }, px = function (n) { return (n / 100).toFixed(2).replace('.', ',').replace(',00', ''); };
    var av = (o && o.avantages && o.avantages.length ? o.avantages.slice(0, 5) : ['Toutes les enquêtes premium en entier']).filter(function (a) { return !/\btv\b|documentaire/i.test(String(a)); });
    av.push('L’émission en entier, la conclusion comprise, et vos questions en direct au plateau');
    var prix = o && o.mensuel ? 'Dès ' + px(o.mensuel) + ' ' + dev(o.devise) + ' par mois' + (o.annuel ? ', ou ' + px(o.annuel) + ' ' + dev(o.devise) + ' par an' : '') + '. Sans engagement.' : 'Sans engagement.';
    var v = role() === 'visiteur';
    return '<h2 class="pc-h2">' + esc(titre) + '</h2><p class="pc-gris">' + esc(sous) + '</p><ul class="pc-avantages">' + av.map(function (a) { return '<li>' + esc(a) + '</li>'; }).join('') + '</ul><p class="pc-prix">' + esc(prix) + '</p>' +
      (v ? '<a class="pc-btn" href="#/portal/signup" data-portal="signup" data-payant>S’abonner</a><a class="pc-lien" href="#/portal/signin" data-portal="signin">Déjà un compte, gratuit ou premium ? Me connecter</a>' : '<a class="pc-btn" href="#/portal/account/plans" data-portal="account/plans" data-payant>Passer premium</a>');
  }
  // Telegram après la friction (08/12/2026, Jonathan) : la page garde « questions réservées aux abonnés premium » ; le non-abonné écrit sa
  // question, clique sur Envoyer, voit l'encart d'abonnement. C'est seulement quand il le ferme (ou revient du Portal sans s'abonner) que le
  // bloc Telegram devient l'offre « envoyez votre question par Telegram », mise en avant : une réaction à son geste, deux chances de le garder.
  function offrirTelegram() {
    if (role() === 'premium' || !(S.d && S.d.telegram && S.d.telegram.bot)) return;
    S.tgOffre = true; S.tgAnim = true; try { sessionStorage.setItem('phpc-tg', '1'); } catch (e) { /* stockage fermé */ }
    clearTimeout(S.tTg); S.tTg = setTimeout(function () { S.tgAnim = false; }, 2500);
    dessiner();
    var b = sh.querySelector('.pc-tg.offre');
    if (b) setTimeout(function () { b.scrollIntoView({ behavior: 'smooth', block: 'center' }); }, 80);
    else toast('Pas encore abonné ? Posez votre question au bot Telegram (onglet Questions).');
  }
  function fenetre(type) {
    var avant = S.fenetre; S.fenetre = type;
    var f = sh.querySelector('.pc-voile'); if (f) f.parentNode.removeChild(f);
    if (!type) { if (avant === 'question' && !S.versPortail) offrirTelegram(); return; }
    var h = '';
    if (type === 'compte') h = '<p class="pc-kicker">Écoute gratuite</p><h2 class="pc-h2">On vous garde la suite</h2><p>Créez votre compte gratuit Posthumain pour continuer d’écouter l’émission.</p>' +
      '<a class="pc-btn" href="#/portal/signup" data-portal="signup">Créer mon compte gratuit</a><a class="pc-lien" href="#/portal/signin" data-portal="signin">J’ai déjà un compte : me connecter</a>';
    var ABO = {
      premium: ['La suite et la conclusion vous attendent', 'Pour écouter l’émission en entier, la conclusion comprise, passez premium.'],
      conclusion: ['Le verdict du plateau est réservé aux abonnés premium', 'Chaque IA tranche, la réponse de chercheur la plus forte, parfois Fable : c’est la partie que l’abonnement débloque.'],
      question: [role() === 'visiteur' ? 'Abonnez-vous pour poser votre question' : 'Votre compte gratuit ne permet pas de poser une question', 'Les questions au plateau sont réservées aux abonnés premium.' + (S.texte.trim() ? ' Votre question reste ici : vous la retrouverez après votre abonnement.' : '')],
      vocal: [role() === 'visiteur' ? 'Abonnez-vous pour poser votre question de vive voix' : 'Les questions vocales sont réservées aux abonnés premium', 'Enregistrez votre question, et si vous le voulez, c’est votre voix que tout le monde entendra à l’antenne. Une exclusivité des abonnés premium.'],
      manitou: ['Invoquer Fable est réservé aux abonnés premium', 'Le plus gros modèle d’Anthropic, invoqué rarement parce qu’il coûte une fortune : c’est un privilège d’abonné.'],
      gestes: ['Le plateau vous répond en direct', 'Poser vos questions, invoquer Fable, réclamer Jonathan : c’est réservé aux abonnés premium.'],
    };
    if (ABO[type]) h = aboHTML(ABO[type][0], ABO[type][1]);
    if (type === 'chat') h = '<p class="pc-kicker">Chat en direct</p><h2 class="pc-h2">Rejoignez la discussion</h2><p>Le chat est ouvert à tous les membres de Posthumain, gratuitement. Créez votre compte en quelques secondes pour réagir avec les autres auditeurs.</p>' +
      '<a class="pc-btn" href="#/portal/signup" data-portal="signup">Créer mon compte gratuit</a><a class="pc-lien" href="#/portal/signin" data-portal="signin">J’ai déjà un compte : me connecter</a>';
    if (type === 'manitou-go') h = '<p class="pc-kicker">Invocation</p><h2 class="pc-h2">Invoquer Fable</h2><p class="pc-gris">Le plus gros modèle d’Anthropic : il parle peu, tranche net… et coûte une fortune. Une seule invocation par émission : soyez inspiré.</p>' +
      '<div class="pc-form"><label for="pc-manitou-q">Votre question (facultative)</label><textarea id="pc-manitou-q" maxlength="280" placeholder="Sans question, il tranchera le débat en cours."></textarea></div>' +
      '<button type="button" class="pc-btn" data-act="manitou-go">Invoquer</button>';
    if (type === 'fiche') { var fi = FICHES[S.fiche]; if (!fi) { S.fenetre = null; return; }
      h = ficheContenu(fi.a, true) + (fi.choisir && S.onglet === 'questions' && (fi.a.id) ? '<button type="button" class="pc-btn secondaire" data-act="fiche-choisir" data-id="' + esc(fi.a.id) + '">Poser une question sur cet article</button>' : ''); }
    var v = document.createElement('div'); v.className = 'pc-voile'; v.setAttribute('role', 'dialog'); v.setAttribute('aria-modal', 'true');
    v.innerHTML = '<div class="pc-fenetre' + (type === 'fiche' ? ' pc-fiche' : '') + '"><button type="button" class="pc-x" data-act="fermer" aria-label="Fermer">✕</button>' + h + '</div>';
    coque.appendChild(v);
  }

  // ---------------------------------------------------------------- rendu
  function compteHTML() {
    var r = role();
    if (S.d && S.d.redaction) return '<span class="pc-statut" title="Vous voyez aussi les émissions de test">Rédaction</span>';
    if (r === 'premium') return '<a class="pc-statut" href="#/portal/account" data-portal="account">Premium</a>';
    if (r === 'gratuit') return '<a class="pc-btn-mini" href="#/portal/account/plans" data-portal="account/plans" data-payant>Passer premium</a>';
    return '<a class="pc-btn-mini" href="#/portal/signup" data-portal="signup" data-payant>S’abonner</a><a class="pc-lien" href="#/portal/signin" data-portal="signin">Connexion</a>';
  }
  function ongletsHTML() {
    return ONGLETS.map(function (o) { return '<button type="button" role="tab" class="pc-onglet' + (S.onglet === o[0] ? ' on' : '') + '" aria-selected="' + (S.onglet === o[0]) + '" data-onglet="' + o[0] + '"><span class="i" aria-hidden="true">' + o[1] + '</span><span>' + o[2] + '</span>' + (o[0] === 'questions' && S.nouvellesQ ? '<span class="pt"></span>' : '') + '</button>'; }).join('');
  }
  // ---------------------------------------------------------------- le plateau (refait le 06/12/2026, style Posthumain : carré, néon, Matrix)
  // Jonathan : « un plateau podcast, on voit qui prend la parole, ils lèvent la main, le micro devant eux, les informations qui se
  // transfèrent… » puis « le faisceau est coupé à mi-chemin, ça fait pas faisceau… trop rudimentaire, pas post-humain : design carré, à la
  // Matrix, néon ». Caméra fixe, CSS + SVG + une petite pluie de caractères (canvas). Un projecteur de poursuite suit l'orateur depuis le
  // plafond ; la parole passe d'une IA à l'autre en flux de données complet ; sièges en têtes de robots avec monogramme ; réactions en
  // icônes emoji au trait (fil de fer). Celui qui parle s'allume au rythme réel de sa voix (analyseur Web Audio, --niv).
  var SC = { cle: '', cur: null, prec: null, raf: 0, niv: 0, pluie: 0 };
  // réactions de fond : étiquette affichée au-dessus de la voix (plus d'emojis : Jonathan, « ça fait trop Claude »)
  var TAG = { rire: 'HA HA', desaccord: 'NON…', impatience: 'ATTENDS', approbation: 'OUI', surprise: 'QUOI ?!', hesitation: 'HMM…', agacement: 'PFF', colere: 'STOP !' };
  // réactions en icônes « emoji au trait » (07/12/2026, Jonathan : « des textes toujours les mêmes, c'est con : garde les emojis, mais
  // stylisés en wireframe ») : visage-sphère avec un méridien et un équateur fins (fil de fer), expression au néon.
  var FIL = '<circle cx="12" cy="12" r="9.5"/><path class="w" d="M4.6 6.6c4.4 1.9 10.4 1.9 14.8 0M6.4 19.7c3.5 1.4 7.7 1.4 11.2 0M12 2.5v2.2M12 19.3v2.2"/>';
  var ICO_R = {
    rire: FIL + '<path d="M7.2 10.2 8.9 8.5l1.7 1.7M13.4 10.2l1.7-1.7 1.7 1.7"/><path class="p" d="M7 13.2h10a5 5 0 0 1-10 0z"/><path class="l" d="M4.4 11v3M19.6 11v3"/>',
    desaccord: FIL + '<path d="M7.5 9.5h3M13.5 9.5h3"/><path d="M8.3 17c2.2-1.8 5.2-1.8 7.4 0"/><path class="l" d="M.8 8.5v7M23.2 8.5v7"/>',
    impatience: '<path d="M6 2.5h12M6 21.5h12"/><path d="M7.5 2.5c0 5.2 9 5 9 9.5s-9 4.3-9 9.5M16.5 2.5c0 5.2-9 5-9 9.5s9 4.3 9 9.5"/><path class="p" d="M10 19.5h4l-2-2.6z"/><path class="w" d="M9.5 6.5h5"/>',
    approbation: '<path d="M7.5 11v9.5h-4V11z"/><path d="M7.5 11 11.4 4c1.6 0 2.7 1.1 2.3 2.8L13 10h5.3a2 2 0 0 1 2 2.4l-1.3 6.3a2.2 2.2 0 0 1-2.1 1.8H7.5"/><path class="w" d="M10 13.5h7M10 16.5h6"/>',
    surprise: FIL + '<path d="M6.8 6.6 9.2 5.4M17.2 6.6l-2.4-1.2"/><circle class="p" cx="9" cy="10" r="1.3"/><circle class="p" cx="15" cy="10" r="1.3"/><circle cx="12" cy="16" r="2.3"/>',
    hesitation: FIL + '<path d="M7 7.6l3 .6M14.2 7.2l2.8-1.4"/><rect class="p" x="9.6" y="9.6" width="1.8" height="1.8"/><rect class="p" x="15.6" y="9.6" width="1.8" height="1.8"/><path d="M8.2 16.2c1-1.1 2.1-1.1 3.1 0s2.1 1.1 3.1 0 1.6-.9 2.2-.4"/>',
    agacement: FIL + '<path d="M6.8 10.6a2.2 2.2 0 0 1 4.4 0M12.8 10.6a2.2 2.2 0 0 1 4.4 0"/><rect class="p" x="8.2" y="8.3" width="1.6" height="1.6"/><rect class="p" x="14.2" y="8.3" width="1.6" height="1.6"/><path d="M8.8 16.4l6.4-1.2"/>',
    colere: FIL + '<path d="M6.6 7.6l3.8 1.6M17.4 7.6l-3.8 1.6"/><rect class="p" x="8.2" y="10.4" width="1.8" height="1.8"/><rect class="p" x="14" y="10.4" width="1.8" height="1.8"/><path d="M8.4 17.2c2.2-1.6 5-1.6 7.2 0"/><path class="l" d="M3 3.5l2 2M21 3.5l-2 2M12 .6v1.8"/>',
    coupe: '<circle cx="6.5" cy="17.5" r="3"/><circle cx="17.5" cy="17.5" r="3"/><path d="M8.6 15.3 19 3.5M15.4 15.3 5 3.5"/><path class="w" d="M2 12h20"/>',
    bloque: '<rect x="5" y="10.5" width="14" height="10.5"/><path d="M8 10.5V7.5a4 4 0 0 1 8 0v3"/><path class="p" d="M12 14.5v3"/><path class="w" d="M5 15.7h14"/>',
  };
  function icoReaction(t) { return ICO_R[t] ? '<svg viewBox="0 0 24 24" aria-hidden="true">' + ICO_R[t] + '</svg>' : ''; }
  function monogramme(p) {
    var n = String((p && p.nom) || '?').trim(), caps = n.match(/[A-Z]/g);
    if (n.length <= 3) return n.toUpperCase();
    return caps && caps.length >= 2 ? caps.slice(0, 2).join('') : n.slice(0, 2).toUpperCase();
  }
  // têtes de robots (07/12/2026, Jonathan : « au lieu de vulgaires carrés, des têtes de robots, style Matrix / Animatrix, en lisant
  // toujours OP à l'intérieur ») : casque à pans coupés au trait néon, visière où s'affiche le monogramme, grille de bouche qui bouge
  // avec la voix, oreilles, cou, circuits ; un cimier différent par maison (antenne, double antenne, étoile, aileron, couronne pour Fable).
  // yeux de manga dans la visière (07/12/2026, Jonathan) : pendant une émotion, le monogramme laisse place aux yeux (^ ^ quand elle
  // rit, O O surprise, > < quand elle s'emporte…) et la tête bouge selon l'émotion ; puis le monogramme revient.
  var YEUX = {
    rire: '<path d="M17.5 31l3.5-4.5 3.5 4.5M35.5 31l3.5-4.5 3.5 4.5"/>',
    joie: '<path d="M17.5 30.5a3.5 3.5 0 0 1 7 0M35.5 30.5a3.5 3.5 0 0 1 7 0"/>',
    surprise: '<circle cx="21" cy="28.5" r="3.4"/><circle cx="39" cy="28.5" r="3.4"/><circle class="p" cx="21" cy="28.5" r="1"/><circle class="p" cx="39" cy="28.5" r="1"/>',
    colere: '<path d="M17 25l7 2.6M43 25l-7 2.6"/><rect class="p" x="19.4" y="28.6" width="3.2" height="3"/><rect class="p" x="37.4" y="28.6" width="3.2" height="3"/>',
    vif: '<path d="M17.5 26l7 2.5-7 2.5M42.5 26l-7 2.5 7 2.5"/>',
    plat: '<path d="M17.5 28.5h7M35.5 28.5h7"/>',
    lasse: '<path d="M17.5 27.4h7M35.5 27.4h7"/><path class="p" d="M18.6 27.4h4.8a2.4 2.4 0 0 1-4.8 0zM36.6 27.4h4.8a2.4 2.4 0 0 1-4.8 0z"/>',
    doute: '<path d="M35.5 25.2l7-1.6"/><rect class="p" x="19.4" y="27.6" width="3.2" height="3"/><rect class="p" x="37.4" y="27.6" width="3.2" height="3"/>',
    malice: '<path d="M17.5 30l3.5-3 3.5 3"/><rect class="p" x="37.4" y="27" width="3.2" height="3.2"/>',
    chuchote: '<rect class="p" x="20" y="28" width="2" height="2"/><rect class="p" x="38" y="28" width="2" height="2"/>',
  };
  // émotion (réaction de fond ou balise du début de la réplique) → yeux
  var EMO_YEUX = { rire: 'rire', joie: 'joie', approbation: 'joie', surprise: 'surprise', colere: 'colere', vif: 'vif', desaccord: 'plat', impatience: 'plat', agacement: 'lasse', lasse: 'lasse', hesitation: 'doute', doute: 'doute', malice: 'malice', chuchote: 'chuchote' };
  function teteRobot(p, i) {
    var f = p.role === 'manitou' ? 'couronne' : p.role === 'maitre' ? 'antenne' : ({ gpt: 'double', gemini: 'etoile', deepseek: 'aileron' })[p.id] || ['double', 'etoile', 'aileron', 'antenne'][i % 4];
    var cimier = {
      antenne: '<path class="sc-rb-ant" d="M30 12V3.5"/><circle class="sc-rb-pointe" cx="30" cy="3" r="2.2"/>',
      double: '<path class="sc-rb-ant" d="M22 12 18 4M38 12l4-8"/><rect class="sc-rb-pointe" x="16.4" y="2" width="3.2" height="3.2"/><rect class="sc-rb-pointe d" x="40.4" y="2" width="3.2" height="3.2"/>',
      etoile: '<path class="sc-rb-ant" d="M30 12V8"/><path class="sc-rb-pointe" d="M30 0.5 31.6 4.4 35.5 6 31.6 7.6 30 11.5 28.4 7.6 24.5 6 28.4 4.4Z"/>',
      aileron: '<path class="sc-rb-crete" d="M22 12 25 4H35L38 12"/><path class="sc-rb-ant" d="M27 7H33M26 10H34"/>',
      couronne: '<path class="sc-rb-crete" d="M17 12 15 3 22.5 8 30 1 37.5 8 45 3 43 12"/><circle class="sc-rb-pointe" cx="30" cy="1.6" r="1.6"/><ellipse class="sc-rb-aureole" cx="30" cy="6" rx="21" ry="3.2"/>',
    }[f];
    var bouche = ''; for (var k = 0; k < 5; k++) bouche += '<rect x="' + (23 + k * 3) + '" y="41" width="1.8" height="5.5" style="animation-delay:' + (-k * 0.09).toFixed(2) + 's"/>';
    // trois poses dessinées (07/12/2026, Jonathan : « dessine deux versions de plus, 3/4 gauche et 3/4 droite, et affiche-les brièvement ») :
    // de face, 3/4 droite (joue gauche visible, une seule oreille, cimier et cou décalés) et son miroir. Le visage (visière, yeux, bouche)
    // est commun : il glisse et se resserre du côté où la tête se tourne.
    var face = cimier +
      '<path class="sc-rb-oreille" d="M3 23H8V39H3ZM52 23H57V39H52Z"/><path class="sc-rb-circuit" d="M5 27V35M55 27V35"/>' +
      '<path class="sc-rb-cou" d="M23 52H37L35 60H25Z"/><path class="sc-rb-circuit" d="M25.5 55H34.5M26 57.5H34"/>' +
      '<path class="sc-rb-tete" d="M15 12H45L52 19V44L45 52H15L8 44V19Z"/>' +
      '<path class="sc-rb-circuit" d="M12 38V44L16 48M48 38V44L44 48M15 15H21L23 17M45 15H39L37 17"/><circle class="sc-rb-nd" cx="23" cy="17" r=".9"/><circle class="sc-rb-nd" cx="37" cy="17" r=".9"/>';
    var troisQuarts = '<g transform="translate(4 0)">' + cimier + '</g>' +
      '<path class="sc-rb-oreille" d="M1.5 21.5H8V40.5H1.5Z"/><path class="sc-rb-circuit" d="M4.6 25.5V36.5M3 31H6.5"/>' +
      '<path class="sc-rb-cou" d="M26 52H40L38 60H28Z"/><path class="sc-rb-circuit" d="M28.5 55H37.5M29 57.5H37"/>' +
      '<path class="sc-rb-tete" d="M13 12H46L52.5 18.5V44.5L46 52H13L7 44V20Z"/>' +
      '<path class="sc-rb-cote" d="M13 12 7 20V44L13 52H17.5V12Z"/><path class="sc-rb-arete" d="M17.5 12.5V51.5"/>' +
      '<path class="sc-rb-circuit" d="M10.2 24V40M10.2 32H14.5M48.5 38V44L45 47.5M21 15H26L28 17M47 15H42L40 17"/><circle class="sc-rb-nd" cx="28" cy="17" r=".9"/><circle class="sc-rb-nd" cx="40" cy="17" r=".9"/>';
    return '<svg class="sc-rb" viewBox="0 0 60 64" aria-hidden="true">' +
      '<g class="sc-pose p-face">' + face + '</g><g class="sc-pose p-d">' + troisQuarts + '</g><g class="sc-pose p-g" transform="matrix(-1 0 0 1 60 0)">' + troisQuarts + '</g>' +
      '<g class="sc-visage"><path class="sc-rb-visiere" d="M10.5 20H49.5L47 37H13Z"/><path class="sc-rb-reflet" d="M14 22H28"/>' +
      Object.keys(YEUX).map(function (k) { return '<g class="sc-yeux y-' + k + '">' + YEUX[k] + '</g>'; }).join('') +
      '<g class="sc-rb-bouche">' + bouche + '</g></g></svg>';
  }
  var MAIN = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M18 11V6a2 2 0 0 0-4 0M14 10V4a2 2 0 0 0-4 0v2M10 10.5V6a2 2 0 0 0-4 0v8M18 8a2 2 0 1 1 4 0v6a8 8 0 0 1-8 8h-2c-2.8 0-4.5-.86-6-2.34l-3.6-3.6a2 2 0 0 1 2.83-2.82L7 15"/></svg>';
  function scenePlaces(l) {
    var k = l.length, out = {};
    l.forEach(function (p, i) {
      var t = k === 1 ? 0.5 : i / (k - 1), a = Math.PI * (1.16 + 0.68 * t); // arc du fond de la table, de gauche à droite
      var x = 50 + 38 * Math.cos(a), y = 61 + 9 * Math.sin(a);
      out[p.id] = { x: x, y: y, s: 0.9 + (y - 52) / 9 * 0.14 };
    });
    return out;
  }
  // Fable a son siège à la table comme les autres (Jonathan, 06/12 : « pas comme si c'était le dieu »), au bout de la rangée ;
  // le maître de cérémonie au centre
  function sceneSieges() {
    var tous = (S.d && S.d.plateau) || [], m = tous.filter(function (p) { return p.role === 'maitre'; })[0];
    var l = tous.filter(function (p) { return p.role !== 'maitre' && p.role !== 'manitou'; }).concat(tous.filter(function (p) { return p.role === 'manitou'; }));
    if (m) l.splice(Math.floor(l.length / 2), 0, m);
    return l;
  }
  // Jonathan en régie : sa photo de profil Ghost (servie par pc-public), monogramme à défaut
  function photoJonathan() { return (S.d && S.d.jonathan && S.d.jonathan.photo) || ''; }
  function sceneHTML() {
    var l = sceneSieges(), pos = scenePlaces(l), ph = photoJonathan();
    SC.pos = pos; SC.cle = l.map(function (p) { return p.id; }).join(',');
    // graduations autour de la table (comme une console holographique)
    var ticks = '';
    for (var i = 0; i < 72; i++) { var a = i / 72 * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), r1 = i % 6 ? 0.965 : 0.93; ticks += 'M' + (50 + 38 * c).toFixed(2) + ' ' + (72 + 13.5 * s).toFixed(2) + 'L' + (50 + 38 * r1 * c).toFixed(2) + ' ' + (72 + 13.5 * r1 * s).toFixed(2); }
    var barres = ''; for (var b = 0; b < 21; b++) barres += '<i style="--k:' + (0.25 + Math.abs(Math.sin(b * 1.7)) * 0.75).toFixed(2) + ';animation-delay:' + (-b * 0.11).toFixed(2) + 's"></i>';
    var enOnde = !!(S.d && S.d.emission && S.d.emission.statut === 'direct') || !!P.replay;
    var h = '<div class="sc ' + (enOnde ? 'sc-direct' : 'sc-off') + '" data-n="' + l.length + '" aria-label="Le plateau de l’émission">' +
      '<canvas class="sc-pluie" aria-hidden="true"></canvas><div class="sc-sol"></div><div class="sc-horizon"></div>' +
      '<div class="sc-coin a"></div><div class="sc-coin b"></div><div class="sc-coin c"></div><div class="sc-coin d"></div>' +
      '<div class="sc-hud" aria-hidden="true"><span class="sc-rec">' + (enOnde ? 'REC' : 'STANDBY') + '</span><span class="sc-tc">' + (enOnde ? '00:00:00' : '--:--:--') + '</span></div>' +
      '<div class="sc-aud" hidden><svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="square"><circle cx="9" cy="8" r="3.2"/><path d="M3 20c0-3.6 2.7-6 6-6s6 2.4 6 6"/><path d="M16 5.2a3 3 0 0 1 0 5.6M18 14.4c1.9.8 3 2.8 3 5.6"/></svg><b>0</b><span>en ligne</span></div>' +
      '<div class="sc-onair"><span>' + (enOnde ? 'ON AIR' : 'OFF AIR') + '</span></div>' +
      // hors antenne : le compte à rebours de la prochaine émission, dans la fenêtre du plateau (07/12/2026, Jonathan)
      '<div class="sc-attente" aria-live="off"><span class="sc-at-l">Prochaine émission</span><b class="sc-at-c" id="pc-compte-rebours">--:--:--</b><span class="sc-at-d"></span></div>' +
      '<div class="sc-lampe" aria-hidden="true"></div><div class="sc-projo" aria-hidden="true"></div><div class="sc-flaque" aria-hidden="true"></div>' +
      '<svg class="sc-svg" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><defs>' +
        '<linearGradient id="scrim" x1="0" x2="1">' + l.map(function (p, i) { return '<stop offset="' + (l.length > 1 ? i / (l.length - 1) : 0.5) + '" stop-color="' + esc(p.couleur) + '"/>'; }).join('') + '</linearGradient>' +
        '<pattern id="scgr" width="3" height="1.2" patternUnits="userSpaceOnUse"><path d="M3 0H0V1.2" class="sc-gr"/></pattern></defs>' +
        '<ellipse cx="50" cy="76" rx="41" ry="15" class="sc-ombre"/>' +
        '<ellipse cx="50" cy="72" rx="38" ry="13.5" class="sc-table"/><ellipse cx="50" cy="72" rx="38" ry="13.5" fill="url(#scgr)" class="sc-trame"/>' +
        '<ellipse cx="50" cy="72" rx="38" ry="13.5" class="sc-rimg" stroke="url(#scrim)"/><ellipse cx="50" cy="72" rx="38" ry="13.5" class="sc-rim" stroke="url(#scrim)"/>' +
        '<path d="' + ticks + '" class="sc-ticks"/><ellipse cx="50" cy="72" rx="25" ry="8.2" class="sc-rim2"/><ellipse cx="50" cy="72" rx="13" ry="4.3" class="sc-rim3"/>' +
        '</svg><svg class="sc-fxpx" aria-hidden="true"><defs><filter id="scflou" x="-20%" y="-50%" width="140%" height="200%"><feGaussianBlur stdDeviation="2.5"/></filter></defs><g class="sc-fx"></g></svg>' +
      '<div class="sc-onde" aria-hidden="true">' + barres + '</div>';
    l.forEach(function (p, i) {
      var q = pos[p.id];
      h += '<div class="sc-siege' + (p.role === 'manitou' ? ' fable' : '') + '" data-perso="' + esc(p.id) + '" style="--c:' + esc(p.couleur || '#00f170') + ';left:' + q.x.toFixed(2) + '%;top:' + q.y.toFixed(2) + '%;--s:' + q.s.toFixed(3) + '">' +
        '<span class="sc-main" aria-hidden="true">' + MAIN + '</span><span class="sc-bulle" aria-hidden="true"></span>' +
        '<span class="sc-av"><span class="sc-halo"></span>' + teteRobot(p, i) + '<b class="sc-mono' + (monogramme(p).length > 2 ? ' long' : '') + '">' + esc(monogramme(p)) + '</b><i class="sc-balai"></i></span>' +
        '<span class="sc-micro" aria-hidden="true"><i></i></span>' +
        '<span class="sc-plaque"><b>' + esc(p.nom) + '</b><small>' + esc(p.marque || '') + '</small></span>' +
        '<span class="sc-vu" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></span></div>';
    });
    // la régie : Jonathan, avec sa vraie voix ; toujours visible (en veille), elle s'allume quand il prend la parole
    h += '<div class="sc-regie"><span class="sc-regie-ph">' + (ph ? '<img src="' + esc(ph) + '" alt="" width="40" height="40" loading="lazy">' : '<b>JP</b>') + '<i class="sc-balai"></i></span>' +
      '<span class="sc-regie-t"><b>Jonathan</b><span class="sc-regie-st">régie · en veille</span><span class="sc-vu"><i></i><i></i><i></i><i></i><i></i></span></span></div><div class="sc-carte"></div></div>';
    return h;
  }
  // le nom d'un autre membre du plateau a-t-il déjà été prononcé dans la réplique en cours ? (texte au rythme de la voix)
  function nomDit(cur, voix) {
    try { var n = (perso(voix) || {}).nom; if (!n) return false; var t = String(texteDit(cur) || '').toLowerCase(), m = n.toLowerCase(), i = t.indexOf(m);
      return i >= 0 && !/[a-zà-ÿ0-9]/.test(t.charAt(i - 1) || ' ') && !/[a-zà-ÿ0-9]/.test(t.charAt(i + m.length) || ' '); } catch (e) { return false; }
  }
  function majScene() {
    var sc = root.querySelector('.sc'); if (!sc) return;
    if (SC.cle !== sceneSieges().map(function (p) { return p.id; }).join(',')) { var tmp = document.createElement('div'); tmp.innerHTML = sceneHTML(); sc.parentNode.replaceChild(tmp.firstChild, sc); sc = root.querySelector('.sc'); }
    pluie(sc);
    var now = maintenant(), cur = segmentCourant(), rs = reactions();
    // la prochaine réplique : main levée un peu avant, et « coupe la parole » si elle démarre avant la fin de celle en cours
    var suiv = null;
    P.segs.forEach(function (s) { if (s.fond || !s.debut || s === cur) return; var d = Date.parse(s.debut); if (d > now - 100 && (!suiv || d < Date.parse(suiv.debut))) suiv = s; });
    var finCur = cur ? Date.parse(cur.debut) + Number(cur.duree || 0) : 0, dSuiv = suiv ? Date.parse(suiv.debut) - now : 1e9;
    var leve = suiv && suiv.voix !== (cur && cur.voix) && dSuiv < 2600 ? suiv.voix : null, coupe = leve && cur && Date.parse(suiv.debut) < finCur - 120;
    var parle = cur && !cur.verrou && !cur.generique ? cur.voix : null; // pendant le générique, personne ne parle
    [].forEach.call(sc.querySelectorAll('.sc-siege'), function (el) {
      var id = el.getAttribute('data-perso');
      el.classList.toggle('parle', parle === id);
      el.classList.toggle('leve', leve === id);
      el.classList.toggle('coupe', !!coupe && leve === id);
      Object.keys(TAG).forEach(function (t) { el.classList.toggle('r-' + t, rs[id] === t); });
      el.classList.toggle('rit', !!rs[id]);
      // émotion visible : la réaction de fond d'abord, sinon celle du début de sa réplique (les 3 premières secondes seulement)
      var emo = rs[id] || (parle === id && cur && cur.emo && now - Date.parse(cur.debut) < 3200 ? cur.emo : '');
      if ((el.getAttribute('data-emo') || '') !== emo) { el.setAttribute('data-emo', emo); var yk = EMO_YEUX[emo] || ''; if (yk) el.setAttribute('data-yeux', yk); else el.removeAttribute('data-yeux'); }
      el.classList.toggle('bloque', parle === id && !!cur.refus);
      var b = el.querySelector('.sc-bulle'), bt = parle === id && cur.refus ? 'bloque' : coupe && leve === id ? 'coupe' : rs[id] ? (ICO_R[rs[id]] ? rs[id] : 'rire') : '';
      if ((b.getAttribute('data-t') || '') !== bt) { b.innerHTML = icoReaction(bt); b.classList.toggle('on', !!bt); b.setAttribute('data-t', bt); b.setAttribute('title', bt === 'bloque' ? 'Bloqué' : bt === 'coupe' ? 'Coupe !' : TAG[bt] || ''); }
      // celui qui parle se tourne vers celui qui va répondre
      var q = SC.pos && SC.pos[id], v = leve && SC.pos && SC.pos[leve];
      // (07/12/2026) : par les poses dessinées, plus par une rotation 3D. « d » = 3/4 droite = la tête regarde vers la DROITE de l'écran
      // (joue gauche visible, visage décalé à droite) ; « g » = son miroir. Celui qui va répondre se tourne aussi vers celui qui parle.
      // celui qui parle ne devine pas l'avenir (08/12/2026, Jonathan : « Gemini s'est tourné vers GPT avant qu'il lève la main ») : il se
      // tourne vers le suivant quand celui-ci lève la main, ou quand il l'interpelle lui-même (son nom vient d'être dit dans la réplique)
      var vers = suiv && cur && suiv.voix !== cur.voix && SC.pos ? SC.pos[suiv.voix] : null;
      var interpelle = !!(vers && parle === id && nomDit(cur, suiv.voix));
      var vis = parle === id && q && (v || interpelle) ? (v || vers) : leve === id && q && SC.pos && parle && SC.pos[parle] ? SC.pos[parle] : null;
      var pose = vis ? (vis.x > q.x ? 'd' : 'g') : '';
      if ((el.getAttribute('data-pose') || '') !== pose) { if (pose) el.setAttribute('data-pose', pose); else el.removeAttribute('data-pose'); }
    });
    var enOnde = !!(S.d && S.d.emission && S.d.emission.statut === 'direct') || !!P.replay;
    var au = sc.querySelector('.sc-aud'), na = S.d && S.d.emission && !P.replay ? S.d.emission.auditeurs : undefined;
    if (au) { au.hidden = !(na > 0); if (na > 0) { var nb = au.querySelector('b'), ns = String(na); if (nb.textContent !== ns) { nb.textContent = ns; au.classList.remove('pop'); void au.offsetWidth; au.classList.add('pop'); } au.querySelector('span').textContent = na > 1 ? (enOnde ? 'en ligne' : 'en attente') : (enOnde ? 'en ligne' : 'en attente'); } }
    sc.classList.toggle('sc-direct', enOnde); sc.classList.toggle('sc-off', !enOnde);
    var oa = sc.querySelector('.sc-onair span'), oat = enOnde ? 'ON AIR' : 'OFF AIR'; if (oa && oa.textContent !== oat) oa.textContent = oat;
    var rc = sc.querySelector('.sc-rec'), rct = enOnde ? 'REC' : 'STANDBY'; if (rc && rc.textContent !== rct) rc.textContent = rct;
    sc.classList.toggle('sc-son', !!(P.lecture && P.an)); // sinon le plateau « parle » sur une animation (aperçu muet)
    var p = parle ? pc(parle) : null; sc.style.setProperty('--pc', (p && p.couleur) || '#00f170');
    sc.classList.toggle('sc-parole', !!parle);
    var rg = sc.querySelector('.sc-regie'); rg.classList.toggle('on', parle === 'jonathan'); rg.classList.toggle('leve', leve === 'jonathan');
    var st = rg.querySelector('.sc-regie-st'), stt = parle === 'jonathan' ? 'en direct de la régie' : leve === 'jonathan' ? 'prend la parole…' : 'régie · en veille';
    if (st.textContent !== stt) st.textContent = stt;
    var ca = sc.querySelector('.sc-carte'), qtxt = cur && cur.generique && !cur.verrou ? '♪ Générique' : cur && cur.origine === 'question' ? 'Question d’un auditeur' : cur && cur.origine === 'troll' ? 'Tentative de troll' : cur && cur.origine === 'manitou' ? 'Fable est invoqué' : cur && cur.origine === 'chat' ? 'L’animateur lit le chat' : cur && cur.origine === 'auditeur' ? 'Auditeur en ligne' + (cur.qui ? ' · ' + cur.qui : '') : '';
    if (ca.textContent !== qtxt) { ca.textContent = qtxt; ca.classList.toggle('on', !!qtxt); ca.classList.toggle('troll', !!cur && cur.origine === 'troll'); }
    // compteur de l'émission (coin du cadre)
    var tc = sc.querySelector('.sc-tc'), e = S.d && S.d.emission, t0 = P.replay ? P.replay.t0 : e && (e.debut_reel || e.debut) ? Date.parse(e.debut_reel || e.debut) : 0;
    if (tc && enOnde) { var ms = t0 ? Math.max(0, now - t0) : 0, s2 = Math.floor(ms / 1000); tc.textContent = String(Math.floor(s2 / 3600)).padStart(2, '0') + ':' + String(Math.floor(s2 / 60) % 60).padStart(2, '0') + ':' + String(s2 % 60).padStart(2, '0'); }
    projecteur(sc, parle);
    // la parole passe : un flux de données de l'ancien orateur vers le nouveau
    var orateur = parle && parle !== 'jonathan' ? parle : null;
    if (orateur && orateur !== SC.cur) { SC.prec = SC.cur; SC.cur = orateur; if (SC.prec) faisceau(sc, SC.prec, SC.cur); }
  }
  // projecteur de poursuite : accroché au plafond (au centre), il pivote vers celui qui parle et éclaire le sol sous lui.
  // Calculé en pixels (le cadre change de proportions entre téléphone et ordinateur) ; les transitions CSS font le mouvement.
  function projecteur(sc, id) {
    var pr = sc.querySelector('.sc-projo'), fl = sc.querySelector('.sc-flaque'); if (!pr || !fl) return;
    var cible = id && SC.pos && SC.pos[id] ? SC.pos[id] : null; // Jonathan n'est pas à la table : c'est sa régie qui s'allume
    if (!cible) { pr.classList.remove('on'); fl.classList.remove('on'); return; }
    var w = sc.clientWidth, h = sc.clientHeight, x0 = w / 2, y0 = -h * 0.04, x1 = cible.x / 100 * w, y1 = (cible.y + 3) / 100 * h;
    var dx = x1 - x0, dy = y1 - y0, L = Math.sqrt(dx * dx + dy * dy) + h * 0.06, ang = Math.atan2(dx, dy) * 180 / Math.PI;
    pr.style.height = L.toFixed(0) + 'px'; pr.style.transform = 'translateX(-50%) rotate(' + (-ang).toFixed(2) + 'deg)';
    fl.style.left = cible.x.toFixed(2) + '%'; fl.style.top = (cible.y + 6.5).toFixed(2) + '%';
    pr.classList.add('on'); fl.classList.add('on');
  }
  function pointDe(sc, id) {
    if (SC.pos && SC.pos[id]) return { x: SC.pos[id].x, y: SC.pos[id].y - 7 };
    return null;
  }
  // la parole passe : une ligne de données tracée en entier de l'un à l'autre (dégradé de la couleur de l'un vers celle de l'autre),
  // une impulsion lumineuse qui la parcourt, des paquets qui voyagent, un éclat à l'arrivée ; puis tout s'éteint (1,7 s).
  // Dessinée en PIXELS (calque à part, sans étirement) : l'ancien faisceau, dans un repère étiré avec « non-scaling-stroke », avait des
  // tirets faussés et paraissait coupé à mi-chemin (Jonathan, 06/12).
  var FLUX_N = 0;
  function faisceau(sc, de, vers) {
    var A = pointDe(sc, de), B = pointDe(sc, vers), g = sc.querySelector('.sc-fx'), svg = sc.querySelector('.sc-fxpx'); if (!A || !B || !g || !svg) return;
    var W = sc.clientWidth, H = sc.clientHeight; svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H);
    var a = { x: A.x / 100 * W, y: A.y / 100 * H }, b = { x: B.x / 100 * W, y: B.y / 100 * H };
    var ca = pc(de).couleur || '#00f170', cb = pc(vers).couleur || '#00f170', id = 'scfl' + (++FLUX_N);
    var mx = (a.x + b.x) / 2, my = Math.min(a.y, b.y) - H * 0.09 - Math.abs(a.x - b.x) * 0.16;
    var d = 'M' + a.x.toFixed(1) + ' ' + a.y.toFixed(1) + ' Q' + mx.toFixed(1) + ' ' + my.toFixed(1) + ' ' + b.x.toFixed(1) + ' ' + b.y.toFixed(1);
    var ns = 'http://www.w3.org/2000/svg', grp = document.createElementNS(ns, 'g'); grp.setAttribute('class', 'sc-flux');
    var paquets = ''; for (var k = 0; k < 5; k++) paquets += '<rect x="-2" y="-2" width="4" height="4" class="sc-flux-p" style="animation-delay:' + (0.1 + k * 0.07) + 's"><animateMotion dur="0.75s" begin="' + (0.1 + k * 0.07).toFixed(2) + 's" fill="freeze" path="' + d + '"/></rect>';
    grp.innerHTML = '<defs><linearGradient id="' + id + '" gradientUnits="userSpaceOnUse" x1="' + a.x.toFixed(2) + '" y1="' + a.y.toFixed(2) + '" x2="' + b.x.toFixed(2) + '" y2="' + b.y.toFixed(2) + '"><stop offset="0" stop-color="' + esc(ca) + '"/><stop offset="1" stop-color="' + esc(cb) + '"/></linearGradient></defs>' +
      '<path d="' + d + '" pathLength="1" class="sc-flux-g" stroke="url(#' + id + ')" filter="url(#scflou)"/>' +
      '<path d="' + d + '" pathLength="1" class="sc-flux-l" stroke="url(#' + id + ')"/>' +
      '<path d="' + d + '" pathLength="1" class="sc-flux-c"/>' + paquets +
      '<rect x="' + (b.x - 9).toFixed(1) + '" y="' + (b.y - 9).toFixed(1) + '" width="18" height="18" class="sc-flux-e" style="stroke:' + esc(cb) + '"/>';
    g.appendChild(grp);
    setTimeout(function () { if (grp.parentNode) grp.parentNode.removeChild(grp); }, 1800);
    while (g.childNodes.length > 3) g.removeChild(g.firstChild);
  }
  function pc(id) { return perso(id); }
  // pluie de caractères façon Matrix derrière le plateau : très discrète, ~14 images/s, arrêtée quand la page est cachée
  function pluie(sc) {
    var cv = sc.querySelector('.sc-pluie'); if (!cv || cv._ok) return; cv._ok = true;
    var ctx = cv.getContext('2d'); if (!ctx) return;
    var CH = 'アイウエオカキクケコサシスセソタチツテトナニヌネノハヒフヘホマミムメモヤユヨラリルレロワ0123456789POSTHUMAIN<>/=+*', taille = 12, cols = [], w = 0, h = 0, dpr = Math.min(2, window.devicePixelRatio || 1);
    var calibrer = function () { w = cv.clientWidth; h = cv.clientHeight; if (!w || !h) return; cv.width = w * dpr; cv.height = h * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0); var n = Math.ceil(w / taille); cols = []; for (var i = 0; i < n; i++) cols.push(Math.random() * -h / taille); };
    calibrer();
    var calme = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    // 16/12/2026 : scène hors de l'écran = pluie et animations en pause ; sans son, la pluie tourne trois fois moins vite
    var vu = true, tic = 0;
    try { var io = new IntersectionObserver(function (es) { vu = es[0].isIntersecting; sc.classList.toggle('horsvue', !vu); }); io.observe(sc); } catch (e) { /* vieux navigateur : toujours vu */ }
    var image = function () {
      if (!cv.isConnected) { clearInterval(SC.pluie); return; }
      if (document.hidden || !vu || (!P.lecture && (tic++ % 3))) return;
      if (cv.clientWidth !== w || cv.clientHeight !== h) calibrer();
      ctx.globalCompositeOperation = 'destination-out'; ctx.fillStyle = 'rgba(0,0,0,.14)'; ctx.fillRect(0, 0, w, h);
      ctx.globalCompositeOperation = 'source-over'; ctx.font = '600 ' + (taille - 1) + 'px "Fira Mono", ui-monospace, monospace';
      var clair = MODE === 'light';
      for (var i = 0; i < cols.length; i++) {
        var y = cols[i] * taille; if (Math.random() > 0.55) continue;
        ctx.fillStyle = Math.random() > 0.94 ? (clair ? 'rgba(0,90,40,.9)' : '#d9ffe9') : (clair ? 'rgba(0,129,62,.55)' : 'rgba(0,241,112,.75)');
        ctx.fillText(CH.charAt(Math.floor(Math.random() * CH.length)), i * taille, y);
        cols[i] += 1; if (y > h && Math.random() > 0.96) cols[i] = Math.random() * -12;
      }
    };
    clearInterval(SC.pluie);
    if (calme) { for (var k = 0; k < 40; k++) image(); return; }
    SC.pluie = setInterval(image, 72);
  }
  // niveau réel de la voix (analyseur Web Audio) : l'orateur pulse au rythme de ce qu'on entend
  function sceneBoucle() {
    cancelAnimationFrame(SC.raf);
    var buf = P.an ? new Uint8Array(P.an.fftSize) : null;
    var tour = function () {
      var sc = root.querySelector('.sc');
      if (sc && P.an && P.lecture) {
        P.an.getByteTimeDomainData(buf);
        var s = 0; for (var i = 0; i < buf.length; i++) { var v = (buf[i] - 128) / 128; s += v * v; }
        var n = Math.min(1, Math.sqrt(s / buf.length) * 4.2); SC.niv = SC.niv * 0.6 + n * 0.4;
        // 16/12/2026 : le niveau restyle toute la scène ; ~25 fois par seconde au plus, et seulement s'il a vraiment bougé
        var tn = Date.now(); if (!SC.nivT || tn - SC.nivT > 40) { SC.nivT = tn; if (Math.abs(SC.niv - (SC.nivVu || 0)) > 0.02) { SC.nivVu = SC.niv; sc.style.setProperty('--niv', SC.niv.toFixed(2)); } }
      }
      if (P.lecture && S.onglet === 'direct') { var tt = Date.now(); if (!SC.stT || tt - SC.stT > 70) { SC.stT = tt; majSousTitre(); } } // le sous-titre s'écrit en douceur
      if (P.lecture) SC.raf = requestAnimationFrame(tour);
      else if (sc) sc.style.setProperty('--niv', '0');
    };
    SC.raf = requestAnimationFrame(tour);
  }
  function plateauHTML(classe) {
    var cur = segmentCourant(), rs = reactions();
    var l = ((S.d && S.d.plateau) || []).slice();
    if (cur && cur.voix === 'jonathan' && !l.some(function (p) { return p.id === 'jonathan'; })) l.push(perso('jonathan'));
    return '<div class="pc-plateau ' + (classe || '') + '">' + l.map(function (p) {
      var parle = cur && cur.voix === p.id && !cur.generique;
      return '<div class="pc-av' + (parle ? ' parle' : '') + (rs[p.id] ? ' rit r-' + rs[p.id] : '') + (p.role === 'manitou' ? ' manitou' : '') + '" style="--c:' + esc(p.couleur || '#00f170') + '" data-perso="' + esc(p.id) + '"><div class="rond">' + (p.id === 'jonathan' && photoJonathan() ? '<img src="' + esc(photoJonathan()) + '" alt="" width="62" height="62">' : '<b>' + esc(monogramme(p)) + '</b>') + '</div><div class="nom">' + esc(p.nom) + '</div><div class="mq">' + esc(p.marque || '') + '</div><span class="pc-ondes"><i></i><i></i><i></i><i></i></span></div>';
    }).join('') + '</div>';
  }
  function sommaireHTML(e) {
    var cur = segmentCourant(), bloc = cur ? cur.bloc : -1;
    var debutBloc = {};
    if (P.replay) P.segs.forEach(function (s) { if (!s.fond && s.debut && debutBloc[s.bloc] == null) debutBloc[s.bloc] = Date.parse(s.debut) - P.replay.t0; });
    return '<ol class="pc-sommaire">' + (e.sommaire || []).map(function (b, i) {
      var cl = b.bloc === bloc ? 'cours' : (bloc >= 0 && b.bloc < bloc ? 'fait' : '');
      var k = b.article ? ficheCle(b.article, false) : '', fa = k ? ' data-fiche="' + k + '"' : '';
      var corps = '<span class="n">' + String(i + 1).padStart(2, '0') + '</span><span class="tt">' + esc(b.titre) + '</span>' + (b.verrou ? '<span class="cad">▣ premium</span>' : '');
      if (P.replay && debutBloc[b.bloc] != null && !b.verrou) return '<li class="' + cl + '"' + fa + '><button type="button" class="saut" data-act="chapitre" data-pos="' + debutBloc[b.bloc] + '">' + corps + '</button>' + ficheBouton(k, b.article && b.article.titre) + '</li>';
      return '<li class="' + cl + (b.verrou ? ' verrou' : '') + '"' + fa + '>' + corps + ficheBouton(k, b.article && b.article.titre) + '</li>';
    }).join('') + '</ol>';
  }
  function sousTitreHTML() {
    var cur = segmentSousTitre();
    // cadre de hauteur FIXE (08/12/2026, Jonathan : « le texte pousse tout ce qui est en bas, bonjour le CLS ») : une ligne pour le nom,
    // puis 3 lignes de texte au téléphone et sur tablette, 2 sur ordinateur ; le texte va à la ligne entre les mots et, quand il déborde,
    // les premières lignes montent hors du cadre (majSousTitre garde la dernière ligne visible). Rien ne bouge autour.
    if (!P.lecture) return '<div class="pc-sous-titre vide"><span class="qui">&nbsp;</span><span class="st-t">Touchez « Écouter » pour rejoindre le plateau.</span></div>';
    if (!cur) return '<div class="pc-sous-titre vide"><span class="qui">&nbsp;</span><span class="st-t">…</span></div>';
    var p = perso(cur.voix);
    if (cur.generique && !cur.verrou) return '<div class="pc-sous-titre"><span class="qui">♪ générique</span><span class="st-t">' + esc((S.d && S.d.nom) || 'Le Plateau') + '</span></div>';
    if (cur.verrou) return '<div class="pc-sous-titre"><span class="qui">// accès premium</span><span class="st-t">' + (cur.conclusion ? 'La conclusion est réservée aux abonnés premium.' : 'La suite est réservée aux abonnés premium.') + '</span></div>';
    return '<div class="pc-sous-titre" style="--c:' + esc(p.couleur || '#00f170') + '"><span class="qui">' + esc(p.nom) + (cur.origine === 'auditeur' && cur.qui ? ' · ' + esc(cur.qui) : '') + (cur.refus ? ' · bloqué' : '') + '</span><span class="st-t">' + esc(texteDit(cur)) + '</span></div>';
  }
  // Sous-titre qui s'écrit pendant que la voix parle (07/12/2026, Jonathan : « le texte apparaît d'un coup, on le lit avant qu'elle l'ait
  // dit, ça casse le réalisme ») : il démarre 2 s après la voix et s'écrit à vitesse constante, un peu plus vite que la parole (85 % de
  // sa durée). Il garde sa place jusqu'à ce que le suivant commence à s'écrire : pendant les 2 s de décalage de la réplique suivante, la
  // phrase en cours finit de s'écrire (« on n'arrivait jamais à lire les derniers mots »). Durée de parole mesurée par le serveur
  // (parole), sinon celle du fichier.
  var ST_DECALAGE = 2000, ST_VITESSE = 0.85;
  function parleDe(s) { var p = Array.isArray(s.parole) && s.parole.length === 2 ? s.parole : [0, Math.max(500, Number(s.duree || 0) - 250)]; return { debut: Date.parse(s.debut) + Number(p[0]), duree: Math.max(800, Number(p[1]) - Number(p[0])) }; }
  function segmentSousTitre() {
    var now = maintenant(), cur = segmentCourant(), l = [];
    P.segs.forEach(function (s) {
      if (s.fond || !s.debut || s.verrou || s.generique || !s.texte) return;
      var d = parleDe(s), ecrit = d.debut + ST_DECALAGE, fini = ecrit + d.duree * ST_VITESSE; // écrit, puis lisible encore 1,5 s
      if (now >= ecrit && now < fini + 1500) l.push({ s: s, ecrit: ecrit, fini: fini });
    });
    l.sort(function (a, b) { return a.ecrit - b.ecrit; });
    var dern = l[l.length - 1], prec = l[l.length - 2], choisi = dern ? dern.s : null;
    // la phrase précédente n'a pas fini de s'écrire : elle garde la place jusqu'au bout (au plus 1,5 s de plus), la suivante attend
    if (prec && now < prec.fini && now - dern.ecrit < 1500) choisi = prec.s;
    // ce qui est en train de jouer et n'a pas de texte à écrire (générique, accès premium) passe devant ; sinon la phrase en cours d'écriture
    if (cur && (cur.verrou || cur.generique)) return cur;
    return choisi || (cur && Date.parse(cur.debut) + ST_DECALAGE > now ? null : cur);
  }
  function texteDit(s) {
    var t = String(s.texte || ''); if (!t) return '…';
    var d = parleDe(s), x = (maintenant() - d.debut - ST_DECALAGE) / (d.duree * ST_VITESSE);
    if (x <= 0) return '\u00a0';
    if (x >= 1) return t;
    return t.slice(0, Math.max(1, Math.round(t.length * x)));
  }
  function gestesHTML() {
    var r = role(), d = S.d || {}, e = d.emission;
    if (!e || e.statut !== 'direct' || P.replay) return '';
    if (r !== 'premium') return '<div class="pc-gestes"><button type="button" class="pc-geste" data-act="aller-questions">Poser une question au plateau</button><button type="button" class="pc-geste manitou" data-act="abo" data-id="manitou">Invoquer Fable</button></div><p class="pc-astuce">Les questions en direct, l’invocation de Fable et le vote « on veut Jonathan » sont réservés aux abonnés premium.</p>';
    var reste = d.regles ? d.regles.manitou_restant : 0;
    return '<div class="pc-gestes"><button type="button" class="pc-geste" data-act="aller-questions">Poser une question</button>' +
      (d.regles && d.regles.manitou ? '<button type="button" class="pc-geste manitou" data-act="manitou"' + (reste ? '' : ' disabled') + '>' + (reste ? 'Invoquer Fable' : 'Fable déjà invoqué') + '</button>' : '') +
      '<button type="button" class="pc-geste" data-act="vote-jonathan">On veut Jonathan !</button></div>';
  }
  // 🧪 mode test (06/12/2026) : seule la rédaction voit une émission de test, avec ce bandeau ; le public ne la voit pas du tout
  function bandeauTest(e) {
    if (!S.d || !S.d.redaction) return '';
    if (e && e.test) return '<div class="pc-test"><b>// Émission de test</b> · seule la rédaction la voit et l’entend. Le public ne voit rien.</div>';
    if (S.d.mode_test) return '<div class="pc-test"><b>// Mode test activé</b> · les émissions restent privées à la rédaction jusqu’à ce que vous le coupiez dans le Studio.</div>';
    return '';
  }
  function pidPresence() {
    try { var v = sessionStorage.getItem('phpc-pid'); if (!v) { v = (Date.now().toString(36) + Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2)).slice(0, 24); sessionStorage.setItem('phpc-pid', v); } return v; }
    catch (x) { if (!S.pid) S.pid = (Date.now().toString(36) + Math.random().toString(36).slice(2)).slice(0, 24); return S.pid; }
  }
  function chatPlace(cote) { return C.ouvert && !P.replay && (cote || !duo()) ? '<div class="pc-chat-place"></div>' : ''; }
  // ordinateur (07/12/2026, Jonathan) : pendant l'émission, un panneau à droite (Chat | Poser une question) : on écrit et on pose sa
  // question sans quitter le plateau ni couper le son. Téléphone : le chat sous le plateau, et une barre « Retour au plateau » partout ailleurs.
  function duo() { return S.onglet === 'direct' && !P.replay && (coque.clientWidth || window.innerWidth) >= 1100 && !!(S.d && S.d.emission && (S.d.emission.statut === 'direct' || S.d.emission.statut === 'prete')); }
  function coteHTML() {
    var q = S.cote === 'question';
    return '<div class="pc-cote-onglets" role="tablist"><button type="button" role="tab" class="pc-cote-o' + (q ? '' : ' on') + '" aria-selected="' + !q + '" data-act="cote" data-id="chat">' + ICO.chat + 'Chat en direct</button>' +
      '<button type="button" role="tab" class="pc-cote-o' + (q ? ' on' : '') + '" aria-selected="' + q + '" data-act="cote" data-id="question">' + ICO.questions + 'Poser une question</button></div>' +
      (q ? '<div class="pc-cote-q">' + vueQuestions() + '</div>' : (C.ouvert ? chatPlace(true) : '<p class="pc-gris pc-cote-vide">Le chat ouvre quelques minutes avant l’émission.</p>'));
  }
  function retourHTML() { // ailleurs que sur le plateau, pendant l'écoute ou le direct : revenir d'un geste, le son ne s'arrête jamais
    var e = S.d && S.d.emission;
    if (S.onglet === 'direct' || !(P.lecture || (e && e.statut === 'direct'))) return '';
    return '<button type="button" class="pc-retour" data-act="onglet" data-id="direct"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="square"><path d="M15 5 8 12l7 7"/></svg>Retour au plateau<span class="pc-retour-l"><i></i>' + (P.lecture ? 'vous écoutez' : 'en direct') + '</span></button>';
  }
  // « Être prévenu » (08/12/2026, Jonathan : la promotion du canal Telegram était incomplète) : hors antenne et en réécoute, le canal
  // Posthumain prévient de chaque émission (annonce, rappel 15 min avant, début)
  function prevenuHTML() {
    var t = S.d && S.d.telegram; if (!t || !t.canal) return '';
    return '<div class="pc-prevenu"><a class="pc-btn pc-tg-canal" href="https://t.me/' + esc(String(t.canal).replace(/^@/, '')) + '" target="_blank" rel="noopener">🔔 Suivre le canal Posthumain</a>' +
      '<p class="pc-petit">Pour être prévenu sur Telegram : un rappel 15 minutes avant chaque émission, puis un message quand elle commence.</p></div>';
  }
  function vueDirect() {
    var d = S.d || {}, e = d.emission;
    if (P.replay) {
      var r = P.replay, pos = Math.min(r.total, maintenant() - r.t0);
      return bandeauTest(P.replay.test ? { test: true } : null) + '<section class="pc-carte"><p class="pc-kicker">Replay · ' + esc(dateTxt(r.date + 'T12:00:00')) + '</p><h1 class="pc-h1">' + esc(r.titre || d.nom) + '</h1>' +
        sceneHTML() + sousTitreHTML() +
        '<button type="button" class="pc-ecouter' + (P.lecture ? ' pause' : '') + '" data-act="lecture">' + (P.lecture ? '⏸ Pause' : '▶ Écouter') + ' <span class="pc-petit">' + duree(pos) + ' / ' + duree(r.total) + '</span></button>' +
        sommaireHTML(r) + prevenuHTML() + '<p class="pc-astuce"><button type="button" class="pc-btn secondaire" data-act="quitter-replay" style="min-height:40px">← Revenir au direct</button></p></section>';
    }
    if (!e || e.statut !== 'direct') {
      var pr = d.prochaine;
      return bandeauTest(e) + '<section class="pc-carte"><p class="pc-kicker">' + esc(d.nom || 'L’émission') + '</p><h1 class="pc-h1">' + esc(d.sous_titre || '') + '</h1>' +
        (pr ? '<p class="pc-gris" style="margin:10px 0 0">Prochaine émission : <b>' + esc(dateTxt(pr.debut)) + ' à ' + esc(heureTxt(pr.debut)) + '</b></p>' + (pr.apercu ? '<p class="pc-petit pc-apercu">Aperçu rédaction : le public ne voit pas encore cette date (mode test ou émissions automatiques coupées).</p>' : '') + (e && e.statut !== 'direct' ? '<p class="pc-petit">Le plateau se prépare…</p>' : '')
          : '<p class="pc-gris" style="margin:10px 0 0">Pas d’émission prévue pour l’instant. Réécoutez les précédentes dans « Émissions ».</p>') +
        sceneHTML() +
        // Écouter AVANT le début (07/12/2026, Jonathan : « je n'ai pas entendu le générique, je n'avais pas pressé Écouter ») : pendant la
        // préparation on peut déjà toucher Écouter ; le son part tout seul avec l'émission, générique compris
        (e && (e.statut === 'preparation' || e.statut === 'prete') ? '<button type="button" class="pc-ecouter' + (P.lecture ? ' pause' : '') + '" data-act="lecture">' + (P.lecture ? '<span class="ic">✓</span> Son prêt : il démarre avec l’émission' : '<span class="ic">▶</span> Écouter dès le début') + '</button>' +
          '<p class="pc-petit">' + (P.lecture ? 'Gardez cette page ouverte : vous entendrez le générique. Touchez à nouveau pour couper.' : 'Touchez maintenant : le son démarrera tout seul, générique compris.') + '</p>' : '') +
        '<p class="pc-petit">Des IA de maisons rivales débattent des articles publiés la veille sur Posthumain. Vous pouvez leur poser vos questions en direct.</p>' + prevenuHTML() + '</section>' +
        chatPlace() +
        '<section class="pc-carte"><h2 class="pc-h2">Posez votre question d’avance</h2><p class="pc-gris">Les questions reçues avant l’émission sont lues à l’antenne.</p><button type="button" class="pc-btn secondaire" data-act="aller-questions">Écrire au plateau</button></section>';
    }
    return bandeauTest(e) + '<section class="pc-carte"><p class="pc-direct">' + (e.test ? 'EN DIRECT · TEST' : 'EN DIRECT') + '</p><h1 class="pc-h1" style="margin-top:8px">' + esc(e.titre || d.nom) + '</h1>' +
      sceneHTML() + sousTitreHTML() +
      '<button type="button" class="pc-ecouter' + (P.lecture ? ' pause' : '') + '" data-act="lecture">' + (P.lecture ? '<span class="ic">■</span> Couper le son' : '<span class="ic">▶</span> Écouter le direct') + '</button>' +
      (role() !== 'premium' && d.ecoute && d.ecoute.bloque ? '<p class="pc-astuce">Votre écoute gratuite est terminée pour cette émission.</p>' : '') +
      gestesHTML() + (C.ouvert ? '</section>' + chatPlace() + '<section class="pc-carte pc-suite">' : '') + sommaireHTML(e) + '<p class="pc-astuce">Gardez cette page ouverte : sur téléphone, verrouiller l’écran peut couper le son.</p></section>';
  }
  // Onglet Questions (06/12/2026, Jonathan) : 1. on choisit l'article (vignette, une ligne), il se verrouille ; 2. on écrit sa question.
  // Tout le monde peut préparer sa question ; à l'envoi, un non-abonné voit la même fenêtre d'abonnement que la page de vote.
  function chargerArticles(force) {
    if (S.artsCharge || (!force && S.arts && Date.now() - S.arts.at < 300000)) return;
    S.artsCharge = true;
    api('articles').then(function (r) { S.artsCharge = false; if (r && r.ok) { S.arts = { at: Date.now(), l: r.articles || [], closes: r.closes || [], pour: r.pour, prochaine: r.prochaine };
      // bascule automatique : quelques minutes avant la fin du direct, les questions passent à la prochaine émission (articles du jour)
      clearTimeout(S.artsBascule); if (r.bascule_ms) S.artsBascule = setTimeout(function () { chargerArticles(true); }, Math.min(r.bascule_ms + 1500, 2147483000)); S.offre = r.offre || S.offre; if (S.artChoisi && !S.arts.l.some(function (x) { return x.id === S.artChoisi; })) S.artChoisi = ''; if (S.onglet === 'questions') dessiner(); } });
  }
  // ---------------------------------------------------------------- conversion MP3 dans le navigateur (07/12/2026, Jonathan)
  // Les fonctions Supabase ne peuvent pas convertir l'audio (pas de ffmpeg, 2 s de calcul par requête) : c'est l'appareil de la
  // personne qui encode SA question en MP3 (44,1 kHz mono 64 kb/s) avant l'envoi. Lisible partout (iPhone compris) et collé dans le
  // fichier de réécoute. lamejs (LGPL, non modifié) est chargé à la demande, version figée ; sans lui, on garde l'enregistrement du navigateur.
  var LAME_URL = 'https://cdn.jsdelivr.net/npm/@breezystack/lamejs@1.2.7/dist/lamejs.iife.js', lameP = null;
  function chargerLame() {
    if (window.lamejs) return Promise.resolve(true);
    if (lameP) return lameP;
    lameP = new Promise(function (ok) {
      var s = document.createElement('script'); s.src = LAME_URL; s.async = true; s.crossOrigin = 'anonymous';
      s.onload = function () { ok(!!window.lamejs); }; s.onerror = function () { lameP = null; ok(false); };
      document.head.appendChild(s); setTimeout(function () { ok(!!window.lamejs); }, 10000);
    });
    return lameP;
  }
  // morceaux de son brut (Float32, fréquence du micro) → MP3 44,1 kHz mono ; gain appliqué sans jamais saturer
  function versMp3(morceaux, frequence, gain) {
    var n = 0, i; for (i = 0; i < morceaux.length; i++) n += morceaux[i].length;
    var brut = new Float32Array(n), o = 0, crete = 0; for (i = 0; i < morceaux.length; i++) { brut.set(morceaux[i], o); o += morceaux[i].length; }
    for (i = 0; i < n; i++) { var a = Math.abs(brut[i]); if (a > crete) crete = a; }
    var g = Math.min(gain || 1, crete > 0 ? 0.97 / crete : 1), dst = 44100, pas = frequence / dst, m = Math.floor(n / pas), s16 = new Int16Array(m);
    for (i = 0; i < m; i++) { var x = i * pas, i0 = Math.floor(x), f = x - i0, v0 = brut[i0] || 0, v1 = i0 + 1 < n ? brut[i0 + 1] : v0, v = (v0 + (v1 - v0) * f) * g; v = v > 1 ? 1 : v < -1 ? -1 : v; s16[i] = v < 0 ? v * 0x8000 : v * 0x7fff; }
    var enc = new window.lamejs.Mp3Encoder(1, dst, 64), parts = [];
    for (i = 0; i < m; i += 1152) { var b = enc.encodeBuffer(s16.subarray(i, i + 1152)); if (b.length) parts.push(new Uint8Array(b)); }
    var fin = enc.flush(); if (fin.length) parts.push(new Uint8Array(fin));
    return new Blob(parts, { type: 'audio/mpeg' });
  }
  // ---------------------------------------------------------------- question VOCALE (06/12/2026, Jonathan)
  // Abonnés premium : on enregistre (40 s au plus), le navigateur mesure s'il y a bien une voix (énergie dans la bande de la parole,
  // 300–3400 Hz), le serveur garde l'audio tel quel et le transcrit SANS remise en forme ; le texte brut revient dans le champ, à corriger
  // si besoin. Case « Diffuser ma voix à l'antenne » : décochée d'office, mémorisée une fois cochée. Non-abonnés : fenêtre d'abonnement.
  // Longueurs (16/12/2026, Jonathan : la question dictée était coupée par le champ, sans rapport avec l'audio, et rien n'affichait la
  // limite) : une question écrite a sa limite (700 caractères ≈ 40 s de parole), une question dictée n'est jamais coupée (sa limite suit
  // la durée d'enregistrement, longueur_vocale). Les deux limites sont écrites sur la page, et le compteur passe au rouge s'il déborde.
  function regle(k, defaut) { var g = S.d && S.d.regles; return (g && Number(g[k])) || defaut; }
  function vocalMax() { return regle('vocal_max_s', 40); }
  function maxQuestion() { return S.vocal ? regle('longueur_vocale', 880) : regle('longueur_max', 700); }
  function compteurTxt(n) { var m = maxQuestion(); return n + ' / ' + m + ' caractères' + (n > m ? ' : raccourcissez un peu' : ''); }
  var MICRO = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="square" aria-hidden="true"><rect x="9" y="2.5" width="6" height="12"/><path d="M5 11v1a7 7 0 0 0 14 0v-1M12 19v3"/></svg>';
  // Micro (07/12/2026, Jonathan) : un seul geste pour commencer, un pour finir. « Poser ma question à voix haute » enregistre tout de
  // suite, avec le choix du micro (mémorisé), l'onde qui défile et l'état (« on vous entend »), qui servent de test : un autre micro
  // choisi = l'enregistrement repart dessus. Une pause n'affiche jamais « aucun son » une fois la voix entendue.
  // Détection de la voix : énergie entre 80 et 4 000 Hz (avant : 300–3 400 Hz, qui ratait les voix graves, dont l'essentiel est sous 300 Hz).
  function vocalHTML() {
    var E = S.enreg;
    if (E && E.etat === 'ouverture') return '<div class="pc-vocal"><span class="pc-rec-attente"></span><span class="pc-petit">Ouverture du micro… (autorisez-le si le navigateur le demande)</span></div>';
    if (E && E.etat === 'enreg') return '<div class="pc-vocal rec"><div class="pc-vocal-tete"><span class="pc-rec-pt"></span><span class="pc-rec-t" id="pc-rec-t">0:00 / 0:' + vocalMax() + '</span><span class="pc-mic-etat" id="pc-mic-etat">Parlez…</span></div>' +
      '<canvas class="pc-onde" id="pc-onde" width="640" height="84" aria-hidden="true"></canvas>' + micsHTML(E) + (P.lecture ? '<p class="pc-petit pc-mic-nom">🔇 Le son de l’émission est coupé le temps de l’enregistrement, il revient à la fin.</p>' : '') +
      '<div class="ligne2"><button type="button" class="pc-btn" data-act="vocal-stop">Terminer</button><button type="button" class="pc-lien" data-act="vocal-recommencer">Recommencer</button><button type="button" class="pc-lien" data-act="vocal-annuler">Annuler</button></div></div>';
    if (E && E.etat === 'envoi') return '<div class="pc-vocal"><span class="pc-rec-attente"></span><span class="pc-petit">Transcription de votre question…</span></div>';
    if (S.vocal) return '<div class="pc-vocal ok"><audio controls preload="metadata" src="' + esc(S.vocal.url) + '"></audio><div class="ligne"><button type="button" class="pc-lien" data-act="vocal-refaire">Réenregistrer</button><button type="button" class="pc-lien" data-act="vocal-oublier">Supprimer l’enregistrement</button></div>' +
      (S.vocal.audible ? '<p class="pc-astuce">Votre question est transcrite ci-dessous, telle quelle : corrigez-la si besoin, elle aide les IA à bien la comprendre.</p>' : '<p class="pc-astuce err">On vous entend mal : votre voix ne pourra pas passer à l’antenne, mais le plateau lira votre question écrite.</p>') + '</div>';
    return '<button type="button" class="pc-btn secondaire pc-micro-btn" data-act="vocal">' + MICRO + '<span>Poser ma question à voix haute</span></button><p class="pc-astuce" style="margin-top:6px">' + vocalMax() + ' secondes au plus. Ou écrivez-la (' + regle('longueur_max', 700) + ' caractères au plus) :</p>';
  }
  function micsHTML(E) {
    var l = E.micros || [];
    if (l.length < 2) return l.length ? '<p class="pc-petit pc-mic-nom">Micro : ' + esc(l[0].label || 'micro par défaut') + '</p>' : '';
    return '<label class="pc-mic-sel"><span>Micro</span><select id="pc-mic">' + l.map(function (m, i) { return '<option value="' + esc(m.deviceId) + '"' + (m.deviceId === E.micro ? ' selected' : '') + '>' + esc(m.label || ('Micro ' + (i + 1))) + '</option>'; }).join('') + '</select></label>';
  }
  function majFormVocal() { var f = root.querySelector('.pc-vocal, .pc-micro-btn'); if (!f) return dessiner(); var t = document.createElement('div'); t.innerHTML = vocalHTML(); var nx = f.classList.contains('pc-micro-btn') ? f.nextElementSibling : null; f.parentNode.replaceChild(t.firstChild, f); if (nx && nx.classList.contains('pc-astuce') && !S.vocal && S.enreg) nx.remove(); }
  function fermerMicro(E) {
    if (!E) return; clearInterval(E.tic);
    try { if (E.rec && E.rec.state !== 'inactive') { E.annule = true; E.rec.stop(); } } catch (e) { /* rien */ }
    try { E.flux.getTracks().forEach(function (t) { t.stop(); }); } catch (e) { /* rien */ }
    try { if (E.ctx && E.ctx.state !== 'closed') E.ctx.close().catch(function () {}); } catch (e) { /* rien */ }
  }
  // mesure d'un tic de 50 ms : niveau, et voix ou non (énergie surtout entre 80 et 4 000 Hz)
  function mesureVoix(an, td, fd, b0, b1) {
    an.getFloatTimeDomainData(td); var s2 = 0; for (var i = 0; i < td.length; i++) s2 += td[i] * td[i]; var rms = Math.sqrt(s2 / td.length);
    an.getByteFrequencyData(fd); var tot = 0, bande = 0; for (var k = 1; k < fd.length; k++) { tot += fd[k]; if (k >= b0 && k <= b1) bande += fd[k]; }
    return { rms: rms, voix: rms > 0.008 && tot > 0 && bande / tot > 0.6 };
  }
  // Son de l'émission coupé pendant qu'on s'enregistre (07/12/2026, Jonathan : « sans écouteurs, le micro écoute le podcast ») : une
  // simple baisse du volume général de la page, qui ne touche ni à la lecture ni au calage ; remis à la fin, quoi qu'il arrive (fin,
  // annulation, erreur, page cachée). Le Studio du Writinglab demande la même chose aux pages /podcast ouvertes (BroadcastChannel).
  var MUETS = {};
  function sourdine(cle, oui) {
    if (oui) MUETS[cle] = Date.now(); else delete MUETS[cle];
    var muet = Object.keys(MUETS).some(function (k) { return Date.now() - MUETS[k] < 240000; }); // jamais muet plus de 4 min (filet)
    if (P.ctx && P.sortie) { try { var g = P.sortie.gain, t = P.ctx.currentTime; g.cancelScheduledValues(t); g.setValueAtTime(g.value, t); g.linearRampToValueAtTime(muet ? 0 : 1, t + (muet ? 0.12 : 0.25)); } catch (e) { P.sortie.gain.value = muet ? 0 : 1; } }
  }
  setInterval(function () { if (Object.keys(MUETS).length) sourdine('_verif', false); }, 30000); // filet : une sourdine oubliée finit par tomber
  try { var BC = new BroadcastChannel('posthumain-plateau'); BC.onmessage = function (ev) { var d = ev && ev.data; if (d && d.type === 'sourdine') sourdine('studio', !!d.muet); }; } catch (e) { /* navigateur sans BroadcastChannel */ }
  // ouvre le micro (choisi, ou retenu la dernière fois) et enregistre tout de suite
  function enregistrer(deviceId) {
    if (S.enreg && S.enreg.etat !== 'enreg') return;
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || !window.MediaRecorder) { toast('Votre navigateur ne permet pas d’enregistrer : écrivez votre question.', true); return; }
    chargerLame(); // pendant que la personne parle
    fermerMicro(S.enreg);
    var voulu = deviceId || LS.get('phpc-micro') || '';
    S.enreg = { etat: 'ouverture' }; majFormVocal();
    // 16/12/2026 (Jonathan : « on entend une demi-seconde le podcast au début de l'enregistrement ») : le son de l'émission est coupé
    // DÈS le toucher, et l'enregistrement ne démarre qu'une fois la baisse finie (300 ms au moins après) ; l'écran dit « Parlez… » à ce moment-là
    sourdine('question', true);
    try { if (navigator.audioSession) navigator.audioSession.type = 'play-and-record'; } catch (e) { /* Safari ancien */ }
    var contraintes = function (id) { return { audio: { deviceId: id ? { exact: id } : undefined, echoCancellation: true, noiseSuppression: true, autoGainControl: true } }; };
    navigator.mediaDevices.getUserMedia(contraintes(voulu)).catch(function (err) {
      if (voulu && err && (err.name === 'OverconstrainedError' || err.name === 'NotFoundError')) { LS.set('phpc-micro', ''); return navigator.mediaDevices.getUserMedia(contraintes('')); } // micro retenu débranché : celui par défaut
      throw err;
    }).then(function (flux) {
      var AC = window.AudioContext || window.webkitAudioContext, ctx = new AC(), an = ctx.createAnalyser(); an.fftSize = 1024;
      var source = ctx.createMediaStreamSource(flux); source.connect(an);
      try { ctx.resume(); } catch (e) { /* rien */ }
      var piste = flux.getAudioTracks()[0], reglage = piste && piste.getSettings ? piste.getSettings() : {};
      var types = ['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus'], type = types.filter(function (t) { return MediaRecorder.isTypeSupported(t); })[0] || '';
      var rec = new MediaRecorder(flux, type ? { mimeType: type, audioBitsPerSecond: 64000 } : undefined), morceaux = [];
      var ouv = S.enreg, att = Math.max(0, (MUETS.question || Date.now()) + 300 - Date.now());
      setTimeout(function () {
      if (S.enreg !== ouv) { try { flux.getTracks().forEach(function (t) { t.stop(); }); } catch (e) { /* rien */ } try { if (ctx.state !== 'closed') ctx.close().catch(function () {}); } catch (e) { /* rien */ } return; } // annulé pendant l'attente
      var E = S.enreg = { etat: 'enreg', flux: flux, ctx: ctx, rec: rec, micro: reglage.deviceId || voulu || '', micros: [], debut: Date.now(), voix: 0, son: 0, somme: 0, n: 0, pcm: [], frequence: ctx.sampleRate, hist: [] };
      if (E.micro) LS.set('phpc-micro', E.micro);
      navigator.mediaDevices.enumerateDevices().then(function (ds) { if (S.enreg !== E) return; E.micros = ds.filter(function (d) { return d.kind === 'audioinput' && d.deviceId !== 'communications'; }); majFormVocal(); }).catch(function () { /* rien */ });
      // son brut, pour la conversion MP3 (le nœud muet évite tout retour du micro dans les haut-parleurs)
      var proc = ctx.createScriptProcessor ? ctx.createScriptProcessor(4096, 1, 1) : null, muet = ctx.createGain(); muet.gain.value = 0;
      if (proc) { proc.onaudioprocess = function (ev) { if (S.enreg === E && E.etat === 'enreg') E.pcm.push(new Float32Array(ev.inputBuffer.getChannelData(0))); }; source.connect(proc); proc.connect(muet); muet.connect(ctx.destination); }
      var td = new Float32Array(an.fftSize), fd = new Uint8Array(an.frequencyBinCount), hz = ctx.sampleRate / an.fftSize, b0 = Math.max(1, Math.floor(80 / hz)), b1 = Math.ceil(4000 / hz);
      E.tic = setInterval(function () {
        if (S.enreg !== E) return;
        var m = mesureVoix(an, td, fd, b0, b1), now = Date.now();
        if (m.rms > 0.004) { E.son += 0.05; E.dernierSon = now; }
        if (m.voix) { E.vu = now; E.voix += 0.05; E.somme += m.rms; E.n++; }
        dessinerOnde(m.rms, m.voix);
        var st = sh.getElementById('pc-mic-etat');
        if (st) {
          var txt, cl;
          if (E.vu && now - E.vu < 1500) { txt = '✓ On vous entend'; cl = 'ok'; }
          else if (E.vu) { txt = '✓ On vous entend (pause)'; cl = 'ok pause'; } // une pause n'est pas un souci
          else if (E.dernierSon && now - E.dernierSon < 1500) { txt = 'Son capté : parlez un peu plus près'; cl = 'moyen'; }
          else if (now - E.debut > 3000) { txt = 'Aucun son : choisissez un autre micro ou vérifiez qu’il n’est pas coupé'; cl = 'ko'; }
          else { txt = 'Parlez…'; cl = ''; }
          if (st.textContent !== txt) { st.textContent = txt; st.className = 'pc-mic-etat ' + cl; }
        }
        var sec = (now - E.debut) / 1000, vm = vocalMax(), reste = Math.ceil(vm - sec), t = sh.getElementById('pc-rec-t');
        if (t) { t.textContent = Math.floor(sec / 60) + ':' + String(Math.floor(sec % 60)).padStart(2, '0') + ' / 0:' + vm + (reste <= 10 ? ' · encore ' + Math.max(0, reste) + ' s' : ''); t.classList.toggle('fin', reste <= 10); }
        if (sec >= vm) arreterEnreg();
      }, 50);
      rec.ondataavailable = function (ev) { if (ev.data && ev.data.size) morceaux.push(ev.data); };
      rec.onstop = function () {
        clearInterval(E.tic); if (S.enreg === E || !S.enreg || S.enreg.etat !== 'enreg') sourdine('question', false);
        try { flux.getTracks().forEach(function (t) { t.stop(); }); } catch (e) { /* rien */ }
        try { if (ctx.state !== 'closed') ctx.close().catch(function () {}); } catch (e) { /* rien */ }
        if (E.annule) return; // annulé, recommencé ou autre micro choisi : rien n'est envoyé
        var duree = Date.now() - E.debut, blob = new Blob(morceaux, { type: rec.mimeType || type || 'audio/webm' }), mp3 = false;
        if (duree < 1500) { S.enreg = null; majFormVocal(); toast('Trop court : maintenez l’enregistrement le temps de poser votre question.', true); return; }
        // on ne bloque que s'il n'y a vraiment aucun son : pour le reste, la transcription du serveur tranche
        if (E.son < 0.5) { S.enreg = null; majFormVocal(); toast('Aucun son capté : choisissez un autre micro et réessayez.', true); return; }
        var moy = E.n ? E.somme / E.n : 0.05, gain = Math.max(0.6, Math.min(3, 0.08 / (moy || 0.05))); // volume ramené à celui des IA
        E.etat = 'envoi'; majFormVocal();
        chargerLame().then(function (lame) {
          // MP3 encodé ici, volume déjà ramené à celui des IA (gain 1 ensuite) ; sinon l'enregistrement du navigateur, gain appliqué à l'écoute
          if (lame && E.pcm.length) { try { blob = versMp3(E.pcm, E.frequence, gain); mp3 = true; gain = 1; } catch (e) { mp3 = false; } }
          var fr = new FileReader();
          fr.onload = function () {
            var b64 = String(fr.result || '').split(',')[1] || '';
            api('vocal', { audio: b64, mime: blob.type, duree_ms: duree, mesure: { voix_s: Math.round(E.voix * 10) / 10, son_s: Math.round(E.son * 10) / 10, rms: Math.round(moy * 10000) / 10000, gain: Math.round(gain * 100) / 100 } }).then(function (r) {
              S.enreg = null;
              if (!r || !r.ok) { if (r && (r.why === 'premium' || r.why === 'connexion')) fenetre('vocal'); else toast((r && r.why) || 'Envoi de l’enregistrement impossible.', true); majFormVocal(); return; }
              S.vocal = r; if (r.texte) { S.texte = r.texte; LS.set('phpc-q', S.texte); }
              dessiner();
            });
          };
          fr.readAsDataURL(blob);
        });
      };
      rec.start(250); majFormVocal();
      }, att);
    }).catch(function () { fermerMicro(S.enreg); S.enreg = null; sourdine('question', false); P.aRelancer = true; majFormVocal(); toast('Micro refusé ou introuvable : autorisez le micro pour ce site, ou écrivez votre question.', true); });
  }
  // onde qui défile (les 6 dernières secondes, une barre toutes les 50 ms) : verte quand c'est une voix
  function dessinerOnde(rms, voix) {
    var E = S.enreg; if (!E) return;
    E.hist = E.hist || []; E.hist.push([rms, voix]); if (E.hist.length > 120) E.hist.shift();
    var cv = sh.getElementById('pc-onde'); if (!cv) return;
    var c = cv.getContext('2d'), w = cv.width, h = cv.height, n = 120, bw = w / n; c.clearRect(0, 0, w, h);
    c.fillStyle = 'rgba(128,128,128,.28)'; c.fillRect(0, h / 2 - 0.5, w, 1);
    for (var k = 0; k < E.hist.length; k++) {
      var v = E.hist[k], a = Math.min(1, Math.sqrt(v[0]) * 3.2), bh = Math.max(1.5, a * (h - 6)), x = w - (E.hist.length - k) * bw;
      c.fillStyle = v[1] ? '#00c25a' : (v[0] > 0.004 ? '#c99a2e' : '#6f7d75');
      c.fillRect(x + 1, (h - bh) / 2, Math.max(1, bw - 2), bh);
    }
  }
  function annulerMicro() { fermerMicro(S.enreg); S.enreg = null; sourdine('question', false); majFormVocal(); }
  function couperPistes(E) { try { if (E && E.flux) E.flux.getTracks().forEach(function (t) { t.stop(); }); } catch (e) { /* rien */ } try { if (E && E.ctx && E.ctx.state !== 'closed') E.ctx.close().catch(function () {}); } catch (e) { /* rien */ } } // le micro tout à fait libéré avant de relancer le son
  function arreterEnreg(geste) { var E = S.enreg; if (E && E.etat === 'enreg' && E.rec && E.rec.state !== 'inactive') { E.rec.stop(); if (geste) { couperPistes(E); relancerSon(); } else P.aRelancer = true; } } // fin automatique (durée max) : au prochain toucher
  function vignette(u) { return u ? String(u).replace(/\/content\/images\/(?!size\/)/, '/content/images/size/w300/') : ''; }
  // ---------------------------------------------------------------- fiche d'un article (09/12/2026, Jonathan : « on ne voit qu'un début de titre,
  // aucun moyen de savoir de quoi parle l'article ») : sur ordinateur, une bulle au survol, placée là où elle tient (jamais hors de l'écran,
  // jamais par-dessus la souris) ; partout, un bouton ⓘ ouvre la fiche (titre complet, sous-titre, lien vers l'article dans un nouvel onglet).
  // La bulle et la fiche flottent au-dessus de la page (position fixe) : rien ne bouge dans la mise en page.
  var FICHES = {};
  function ficheCle(a, choisir) { if (!a || !a.titre) return ''; var k = 'f' + String(a.id || a.url || a.titre).replace(/[^a-z0-9]/gi, '').slice(-24); FICHES[k] = { a: a, choisir: !!choisir }; return k; }
  function ficheContenu(a, grande) {
    var url = a.url ? String(a.url) : '';
    return (a.image ? '<div class="pc-fiche-img"><img src="' + esc(vignette(a.image).replace('/size/w300/', grande ? '/size/w600/' : '/size/w300/')) + '" alt="" loading="lazy"></div>' : '') +
      '<p class="pc-fiche-k">' + (a.premium ? '<span class="pc-pastille prem">premium</span> ' : '') + 'Article Posthumain</p>' +
      '<p class="pc-fiche-t">' + esc(a.titre) + '</p>' + (a.sous_titre ? '<p class="pc-fiche-s">' + esc(a.sous_titre) + '</p>' : '') +
      (url ? '<a class="pc-fiche-l" href="' + esc(url) + '" target="_blank" rel="noopener">Lire l’article <span aria-hidden="true">↗</span></a>' : '');
  }
  function ficheBouton(k, nom) { return k ? '<button type="button" class="pc-i" data-act="fiche" data-fiche="' + k + '" aria-label="Voir l’article' + (nom ? ' « ' + esc(nom) + ' »' : '') + '">i</button>' : ''; }
  var BULLE = { el: null, cible: null, t: 0, survol: window.matchMedia && window.matchMedia('(hover: hover) and (pointer: fine)').matches };
  function bulleCacher() { clearTimeout(BULLE.t); BULLE.cible = null; if (BULLE.el) BULLE.el.classList.remove('on'); }
  function bulleMontrer(cible, x) {
    var f = FICHES[cible.getAttribute('data-fiche')]; if (!f) return;
    if (!BULLE.el) {
      BULLE.el = document.createElement('div'); BULLE.el.className = 'pc-bulle'; BULLE.el.setAttribute('role', 'tooltip'); coque.appendChild(BULLE.el);
      BULLE.el.addEventListener('mouseenter', function () { clearTimeout(BULLE.t); });
      BULLE.el.addEventListener('mouseleave', function () { BULLE.t = setTimeout(bulleCacher, 180); });
    }
    BULLE.cible = cible; BULLE.el.innerHTML = ficheContenu(f.a, false);
    var r = cible.getBoundingClientRect(), W = window.innerWidth, H = window.innerHeight, w = Math.min(340, W - 16);
    BULLE.el.style.width = w + 'px'; BULLE.el.style.left = '0px'; BULLE.el.style.top = '-9999px'; BULLE.el.classList.add('on');
    var h = BULLE.el.offsetHeight, gauche = Math.max(8, Math.min((x == null ? r.left : x - 40), W - w - 8));
    var dessous = r.bottom + 8 + h <= H - 8 || r.top - 8 - h < 8; // en dessous si ça tient, sinon au-dessus
    BULLE.el.style.left = Math.round(gauche) + 'px'; BULLE.el.style.top = Math.round(dessous ? Math.min(r.bottom + 8, H - h - 8) : r.top - 8 - h) + 'px';
  }
  function vueQuestions() {
    var d = S.d || {}, r = role(), e = d.emission, A = S.arts;
    if (!A) chargerArticles();
    if (A && A.pour === 'direct' && !(e && e.statut === 'direct')) chargerArticles(true); // le direct vient de finir
    var direct = A ? A.pour === 'direct' : !!(e && e.statut === 'direct'), finit = !direct && !!(e && e.statut === 'direct');
    var h = '<section class="pc-carte"><h2 class="pc-h2">Posez votre question au plateau</h2><p class="pc-gris" style="margin-top:4px">' + (direct ? 'Sur un des articles débattus en ce moment : la question passe à l’antenne pendant le direct.' : finit ? 'L’émission se termine : les questions pour ce direct sont closes. Vous pouvez déjà en poser une pour la prochaine émission' + (A && A.prochaine && A.prochaine.debut ? ', ' + esc(dateTxt(A.prochaine.debut)) + ' à ' + esc(heureTxt(A.prochaine.debut)) : '') + ', sur les articles du jour ci-dessous.' : 'Sur un des articles du jour : les IA y répondront à la prochaine émission' + (A && A.prochaine && A.prochaine.debut ? ', ' + esc(dateTxt(A.prochaine.debut)) + ' à ' + esc(heureTxt(A.prochaine.debut)) : '') + '.') + '</p>';
    // le direct qui se termine : ses articles restent visibles mais grisés, impossibles à choisir
    if (A && A.closes && A.closes.length) h += '<div class="pc-closes"><p class="pc-etape ferme"><span>✕</span>Débattus ce soir · questions closes</p>' + A.closes.map(function (x) {
      var k = ficheCle(x, false);
      return '<div class="pc-art-l"><div class="pc-art ferme" aria-disabled="true" data-fiche="' + k + '">' + (x.image ? '<img src="' + esc(vignette(x.image)) + '" alt="" width="46" height="46" loading="lazy">' : '<span class="pc-art-ph">//</span>') + '<span class="t">' + esc(x.titre) + '</span><span class="pc-pastille">clos</span></div>' + ficheBouton(k, x.titre) + '</div>';
    }).join('') + '</div>';
    h += '<p class="pc-etape"><span>1</span>' + (A && A.closes && A.closes.length ? 'Pour la prochaine émission : choisissez l’article' : 'Choisissez l’article') + '</p>';
    if (!A) h += '<div class="pc-squelette"></div><div class="pc-squelette" style="width:80%"></div>';
    else if (!A.l.length) h += '<p class="pc-gris">Pas encore d’article à commenter.</p>';
    else {
      var choisi = A.l.filter(function (x) { return x.id === S.artChoisi; })[0];
      h += '<div class="pc-arts' + (choisi ? ' choisi' : '') + '" role="radiogroup" aria-label="Article concerné">' + (choisi ? [choisi] : A.l).map(function (x) {
        var k = ficheCle(x, !choisi);
        return '<div class="pc-art-l"><button type="button" class="pc-art' + (choisi ? ' on' : '') + '" role="radio" aria-checked="' + (!!choisi) + '" data-act="art" data-id="' + esc(x.id) + '" data-fiche="' + k + '">' +
          (x.image ? '<img src="' + esc(vignette(x.image)) + '" alt="" width="46" height="46" loading="lazy">' : '<span class="pc-art-ph">//</span>') +
          '<span class="t">' + esc(x.titre) + '</span>' + (x.premium ? '<span class="pc-pastille prem">premium</span>' : '') + (choisi ? '<span class="ok" aria-hidden="true">✓</span>' : '') + '</button>' + ficheBouton(k, x.titre) + '</div>';
      }).join('') + '</div>' + (choisi ? '<button type="button" class="pc-lien pc-changer" data-act="art-changer">Changer d’article</button>' : '');
      if (choisi) {
        h += '<p class="pc-etape"><span>2</span>Votre question</p><div class="pc-form">' + vocalHTML() +
          '<label for="pc-q" class="pc-sr">Votre question</label><textarea id="pc-q" maxlength="' + maxQuestion() + '" placeholder="Une question, une objection, une vanne pour une IA…">' + esc(S.texte) + '</textarea>' +
          // décochée d'office ; une fois cochée, elle le reste (mémorisée sur cet appareil). Décochée : jamais nommé à l'antenne
          (S.vocal && S.vocal.audible ? '<label class="pc-case"><input type="checkbox" id="pc-voix"' + (S.voixAntenne ? ' checked' : '') + '><span>Diffuser ma voix à l’antenne (sinon, le plateau lit ma question)</span></label>' : '') +
          '<label class="pc-case"><input type="checkbox" id="pc-nom"' + (S.citerPrenom ? ' checked' : '') + '><span>Le plateau peut citer mon prénom' + (d.pseudo ? ' (« une question de ' + esc(d.pseudo) + ' »)' : '') + '</span></label>' +
          '<div class="ligne"><span class="pc-petit pc-compteur' + (S.texte.length > maxQuestion() ? ' trop' : '') + '" id="pc-compteur">' + compteurTxt(S.texte.length) + '</span><button type="button" class="pc-btn" data-act="envoyer"' + (S.texte.trim().length < 8 || S.texte.length > maxQuestion() ? ' disabled' : '') + '>Envoyer au plateau</button></div>' +
          '<p class="pc-astuce">' + (r === 'premium' ? 'Sans cette case, votre question est lue sans votre nom. Deux IA vérifient chaque question avant l’antenne. ' + ((d.regles && d.regles.questions_max) || 3) + ' questions par émission au plus.' : 'Les questions au plateau sont réservées aux abonnés premium.') + '</p></div>';
      }
    }
    // Telegram bien visible (07/12/2026, Jonathan : « le logo, tout le monde le reconnaît à vue d'œil »). Le logo est le fichier officiel
    // servi par telegram.org (usage autorisé pour les boutons vers Telegram) ; s'il ne se charge pas, l'image disparaît et le texte reste.
    if (d.telegram && d.telegram.bot) {
      var tgBot = 'https://t.me/' + esc(d.telegram.bot) + '?start=question', tgCanal = d.telegram.canal ? 'https://t.me/' + esc(String(d.telegram.canal).replace(/^@/, '')) : '';
      h += '<div class="pc-tg' + (r !== 'premium' && S.tgOffre ? ' offre' + (S.tgAnim ? ' arrive' : '') : '') + '"><img class="pc-tg-logo" src="https://telegram.org/img/t_logo.svg" width="40" height="40" alt="Telegram" loading="lazy" onerror="this.remove()">' +
        (r !== 'premium' && S.tgOffre
          ? '<div class="pc-tg-c"><b>Pas encore abonné ? Envoyez votre question par Telegram</b><p>Le bot Posthumain est ouvert à tous, même sans compte : ' + (S.texte.trim() ? 'le bouton copie votre question, il ne reste qu’à la coller dans Telegram' : 'écrivez-lui votre question') + '. Deux IA la vérifient, puis elle rejoint la file du direct. Les questions des abonnés premium passent en priorité.</p>'
          : '<div class="pc-tg-c"><b>Aussi sur Telegram</b><p>Posez ' + (r === 'premium' ? 'aussi vos questions' : 'votre question') + ' au bot' + (tgCanal ? ', et suivez le canal Posthumain pour être prévenu de chaque émission' : '') + '.</p>') +
        '</div><div class="pc-tg-bas"><div class="pc-tg-b">' + (r !== 'premium' && S.tgOffre ? '<a class="pc-btn pc-tg-offre" href="' + tgBot + '" target="_blank" rel="noopener" data-act="tg-question">' + (S.texte.trim() ? 'Copier ma question et ouvrir Telegram' : 'Écrire au bot Telegram') + '</a>' : '') +
        (tgCanal ? '<a class="pc-btn pc-tg-canal" href="' + tgCanal + '" target="_blank" rel="noopener">Suivre le canal Posthumain</a>' : '') + (r !== 'premium' && S.tgOffre ? '' : '<a class="pc-btn secondaire" href="' + tgBot + '" target="_blank" rel="noopener">Écrire au bot</a>') +
        (r !== 'premium' || d.telegram.lie ? '' : '<button type="button" class="pc-btn secondaire" data-act="relier-telegram">Relier mon compte</button>') + '</div>' +
        (r !== 'visiteur' && d.telegram.lie ? '<p class="pc-tg-ok">✓ compte relié' + (r === 'premium' ? ' : vos questions envoyées au bot passent en priorité' : '') + '</p>' : r === 'premium' ? '<p class="pc-petit">Reliez votre compte : vos questions envoyées au bot passeront en priorité.</p>' : '') +
        '</div></div>';
    }
    h += '</section><section class="pc-carte"><h2 class="pc-h2">La file</h2>';
    var qs = d.questions || [];
    if (!qs.length) h += '<p class="pc-gris">Aucune question pour l’instant.</p>';
    else h += '<ul class="pc-file">' + qs.slice().reverse().map(function (q) {
      var biffee = q.statut === 'ecartee' || q.statut === 'troll';
      var pas = { attente: ['en vérification', ''], acceptee: ['dans la file', 'ok'], antenne: ['à l’antenne', 'antenne'], repondue: ['répondue', 'ok'], ecartee: ['écartée', ''], troll: ['troll repéré', ''] }[q.statut] || [q.statut, ''];
      return '<li class="pc-q' + (biffee ? ' biffee' : '') + (q.moi ? ' moi' : '') + '"><div class="h"><b>' + esc(q.pseudo) + '</b>' + (q.source === 'telegram' ? '<span class="pc-pastille">Telegram</span>' : '') + (q.premium ? '<span class="pc-pastille prem">premium</span>' : '') + (q.vocal ? '<span class="pc-pastille">' + (q.voix ? 'voix à l’antenne' : 'vocale') + '</span>' : '') + '<span class="pc-pastille ' + pas[1] + '">' + esc(pas[0]) + '</span></div>' +
        '<div class="t">' + (q.texte ? esc(q.texte) : '<i>question masquée</i>') + '</div>' + (q.article ? '<div class="pc-petit">sur « ' + esc(q.article) + ' »</div>' : '') + (biffee ? '<div class="raison">' + esc(q.statut === 'troll' ? 'Tentative de troll repérée par les deux IA' : 'Écartée : ' + (q.raison || 'modération')) + '</div>' : '') + '</li>';
    }).join('') + '</ul>';
    return h + '</section>';
  }
  function vueEmissions() {
    if (!S.emissions) { chargerEmissions(); return '<section class="pc-carte"><div class="pc-squelette"></div><div class="pc-squelette" style="width:60%"></div></section>'; }
    if (!S.emissions.length) return '<section class="pc-carte"><h2 class="pc-h2">Les émissions</h2><p class="pc-gris">Les replays apparaîtront ici après la première émission.</p></section>';
    return '<section><p class="pc-kicker">Replays</p><div class="pc-liste">' + S.emissions.map(function (e) {
      return '<button type="button" class="pc-em" data-act="replay" data-id="' + e.id + '"><span class="play">▶</span><span><span class="d">' + esc(dateTxt(e.date + 'T12:00:00')) + (e.duree_ms ? ' · ' + Math.round(e.duree_ms / 60000) + ' min' : '') + '</span><span class="ti" style="display:block">' + (e.test ? '[TEST] ' : '') + esc(e.titre || 'Émission') + '</span>' +
        '<span class="pc-petit">' + esc((e.sommaire || []).filter(function (b) { return !b.conclusion; }).map(function (b) { return b.titre; }).slice(0, 3).join(' · ')) + '</span></span></button>';
    }).join('') + '</div></section>';
  }
  function vuePlateau() {
    var d = S.d || {};
    return '<section class="pc-carte"><p class="pc-kicker">Le plateau</p><h1 class="pc-h1">' + esc(d.nom || '') + '</h1><p class="pc-gris">' + esc(d.sous_titre || '') + '. Chaque voix est jouée par le vrai modèle qu’elle représente : quand une IA se bloque, c’est un vrai blocage.</p></section>' +
      ((d.plateau || []).map(function (p) {
        return '<section class="pc-carte pc-perso" style="--c:' + esc(p.couleur || '#00f170') + '"><div class="rond"><b>' + esc(monogramme(p)) + '</b></div><div><div class="nm">' + esc(p.nom) + '</div><div class="mq">' + esc(p.marque) + (p.role === 'maitre' ? ' · maître de cérémonie' : p.role === 'manitou' ? ' · invoqué rarement · surnommé « le Grand Manitou »' : '') + '</div><p>' + esc(p.caractere) + '</p><p class="df">Son défaut : ' + esc(p.defaut) + '</p></div></section>';
      }).join('')) +
      '<section class="pc-carte"><h2 class="pc-h2">Les règles du jeu</h2><p>L’émission parle des articles publiés la veille sur posthumain.com. Les IA se charrient, se coupent la parole et traitent le fond sérieusement. Sans compte, vous écoutez le début ; avec un compte gratuit, une bonne partie ; la conclusion et les questions en direct sont réservées aux abonnés premium.</p>' +
      (d.jours ? '<p class="pc-gris">Diffusion : ' + esc(d.jours.map(function (j) { return JOURS[j]; }).join(' et ')) + ' à ' + esc(String(d.heure || '').replace(':', ' h ')) + '.</p>' : '') + '</section>';
  }
  // ---------------------------------------------------------------- À PROPOS (06/12/2026, dictée par Jonathan) : la page qui présente
  // le Plateau (son idée, comment ça marche, le casting, pourquoi c'est réservé aux abonnés, les IA peuvent se tromper) + FAQ.
  // Adresse à partager : posthumain.com/podcast/#apropos (newsletter de lancement, médias). Le plateau en direct sert d'illustration.
  function vueApropos() {
    var d = S.d || {}, ps = d.plateau || [], r = role(), ph = photoJonathan();
    var quand = d.jours && d.jours.length ? 'Chaque ' + d.jours.map(function (j) { return JOURS[j]; }).join(' et ') + ' à ' + esc(String(d.heure || '20:00').replace(':', ' h ')) : 'En direct';
    var etapes = [
      ['La matière', 'Les articles publiés la veille sur Posthumain : enquêtes, actus, interviews de chercheurs.'],
      ['La préparation', 'Les IA lisent les articles, préparent leurs angles et leurs piques. Aucun texte n’est écrit par un humain.'],
      ['Le direct', quand + ' : une vingtaine de minutes de débat, avec coupures de parole, désaccords et fous rires.'],
      ['Vous intervenez', 'Vos questions passent à l’antenne, écrites ou de vive voix : si vous le voulez, c’est votre voix que tout le monde entend. Les abonnés premium peuvent aussi invoquer Fable ou réclamer Jonathan.'],
    ];
    var casting = ps.map(function (p) {
      return '<div class="ap-perso" style="--c:' + esc(p.couleur || '#00f170') + '"><span class="ap-mono">' + esc(monogramme(p)) + '</span><b>' + esc(p.nom) + '</b><small>' + esc(p.marque || '') + (p.role === 'maitre' ? ' · animateur' : p.role === 'manitou' ? ' · invoqué rarement' : '') + '</small><p>' + esc(p.caractere || '') + '</p></div>';
    }).join('');
    var Q = [
      ['Ce sont vraiment des IA ?', '<p>Oui. Chaque réplique est écrite pendant l’émission par le vrai modèle qu’elle représente, puis lue par une voix de synthèse. Quand une IA refuse de répondre ou se bloque, c’est un vrai blocage.</p><p>La seule voix humaine, c’est celle de Jonathan, quand il intervient depuis la régie.</p>'],
      ['Les IA peuvent-elles se tromper ?', '<p>Oui. Elles peuvent mal retenir un chiffre, confondre deux choses ou affirmer quelque chose avec trop d’assurance. Ce qui fait foi, ce sont les articles de Posthumain, sourcés et relus : l’émission est une discussion autour d’eux, pas une source.</p>'],
      ['Pourquoi c’est réservé aux abonnés premium ?', '<p>Parce que ce n’est pas gratuit pour nous : chaque émission fait travailler plusieurs grands modèles d’IA et des voix de synthèse. C’est grâce aux abonnements que nous pouvons proposer ce genre d’expérience.</p><p>Sans compte, vous écoutez les premières minutes ; avec un compte gratuit, un peu plus. L’émission en entier, la conclusion, les questions au plateau et l’invocation de Fable sont pour les abonnés premium.</p>'],
      ['Comment poser une question ?', '<p>Dans l’onglet Questions : choisissez l’article, puis écrivez votre question ou enregistrez-la à voix haute (abonnés premium). Si vous cochez la case prévue, c’est votre voix que l’on entend à l’antenne, comme un appel à la radio ; sinon, le plateau lit votre question.</p><p>Ensuite, envoyez. Pendant le direct, elle passe à l’antenne ; sinon, elle est gardée pour la prochaine émission. Dans les toutes dernières minutes du direct, les questions sont closes.</p><p>Pas abonné premium ? Posez votre question à notre bot Telegram (lien dans l’onglet Questions) : il est ouvert à tous, même sans compte, et les questions des abonnés premium y passent en priorité.</p><p>Deux IA vérifient chaque question. Votre prénom n’est cité que si vous cochez la case prévue.</p>'],
      ['Qui est Fable ?', '<p>Le modèle le plus puissant d’Anthropic… et le plus cher. Il n’intervient que rarement : les autres IA le surnomment entre elles « le Grand Manitou ». Un abonné premium peut l’invoquer une fois par émission.</p>'],
      ['Où réécouter les émissions ?', '<p>Dans l’onglet Émissions, juste après chaque direct.</p>'],
    ];
    var cta = r === 'premium'
      ? '<button type="button" class="pc-btn" data-act="onglet" data-id="direct">Rejoindre le plateau</button><button type="button" class="pc-btn secondaire" data-act="onglet" data-id="questions">Poser une question</button>'
      : '<button type="button" class="pc-btn" data-act="abo" data-id="premium">Devenir premium</button><button type="button" class="pc-btn secondaire" data-act="onglet" data-id="direct">Écouter le début</button>';
    return '<article class="ap">' +
      // 1. l'ouverture
      '<section class="ap-hero pc-carte"><p class="pc-kicker">Une expérience Posthumain</p>' +
        '<h1 class="ap-titre">Des IA rivales débattent de l’actualité.<br><em>En direct.</em></h1>' +
        '<p class="ap-chapo">' + esc(d.nom || 'Le Plateau') + ' réunit autour d’une même table les intelligences artificielles d’Anthropic, d’OpenAI, de Google et de DeepSeek. Elles décortiquent les articles de Posthumain, se contredisent, se charrient… et répondent à vos questions.</p>' +
        '<div class="ap-cta">' + cta + '</div>' + sceneHTML() + '</section>' +
      // 2. l'idée de Jonathan
      '<section class="ap-idee pc-carte"><p class="pc-kicker">L’idée</p>' +
        '<p class="ap-devise"><span>Explorer.</span> <span>Comprendre.</span> <span>Tester.</span></p>' +
        '<p>C’est l’esprit de Posthumain depuis le premier jour : faire des expériences avec les IA plutôt que d’en parler de loin. Le Plateau en est une, volontairement avant-gardiste.</p>' +
        '<div class="ap-frise"><div><b>Plus naturelles</b><span>Elles parlent comme nous.</span></div><div><b>Plus rapides</b><span>Elles répondent en direct.</span></div><div><b>Plus intelligentes</b><span>Elles argumentent.</span></div><div><b>Moins d’erreurs</b><span>À chaque génération.</span></div></div>' +
        '<blockquote class="ap-citation"><p>Les IA s’expriment de plus en plus naturellement, de plus en plus vite, avec de moins en moins d’erreurs. Peut-être qu’un jour, elles nous dépasseront sur tous les plans. Ce jour-là, entendre des IA dans un podcast sera devenu parfaitement normal. J’ai voulu voir dès maintenant à quoi ça ressemble.</p>' +
        '<footer>' + (ph ? '<img src="' + esc(ph) + '" alt="" width="44" height="44" loading="lazy">' : '') + '<span><b>Jonathan Paiano</b>fondateur de Posthumain</span></footer></blockquote></section>' +
      // 3. comment ça marche
      '<section class="pc-carte"><p class="pc-kicker">Comment ça marche</p><ol class="ap-etapes">' + etapes.map(function (e, i) { return '<li><span class="n">' + String(i + 1).padStart(2, '0') + '</span><b>' + e[0] + '</b><p>' + e[1] + '</p></li>'; }).join('') + '</ol></section>' +
      // 4. le casting
      (casting ? '<section class="pc-carte"><p class="pc-kicker">Le casting</p><h2 class="pc-h2">Une IA, une maison, un caractère</h2><div class="ap-casting">' + casting + '</div></section>' : '') +
      // 5. avertissement
      '<section class="ap-alerte"><b>Ce sont des IA.</b> Elles peuvent faire des erreurs dans leurs propos. Les articles de Posthumain, sourcés et relus, font foi.</section>' +
      // 6. le coût, les abonnés, merci
      '<section class="ap-soutien pc-carte"><p class="pc-kicker">Pourquoi c’est réservé aux abonnés</p><h2 class="pc-h2">Une expérience qui a un coût</h2>' +
        '<p>Chaque émission fait travailler plusieurs grands modèles d’IA et des voix de synthèse. Ce n’est pas gratuit pour Posthumain. C’est grâce aux abonnements que nous pouvons proposer des expériences comme celle-ci, sans publicité.</p>' +
        '<p class="ap-merci">À celles et ceux qui sont abonnés : merci. C’est vous qui rendez le Plateau possible.</p>' +
        (r !== 'premium' ? '<button type="button" class="pc-btn" data-act="abo" data-id="premium" style="width:100%;margin-top:6px">Soutenir l’expérience : passer premium</button>' : '') + '</section>' +
      // 7. FAQ
      '<section class="pc-carte"><p class="pc-kicker">Questions fréquentes</p><div class="pc-faq">' + Q.map(function (q, i) { return '<details class="pc-faq-q"><summary><span class="n">' + String(i + 1).padStart(2, '0') + '</span>' + q[0] + '</summary><div class="pc-faq-r">' + q[1] + '</div></details>'; }).join('') + '</div></section>' +
      '</article>';
  }
  function dessiner() { dessiner0(); try { majAttentes(); majHaut(); } catch (e) { /* jamais bloquant */ } if (!dessinPret) { dessinPret = true; montrerSiPret(); } }
  // hauteur de ce qui reste collé en haut (barre, et menu d'onglets sur ordinateur) : le panneau de droite se colle juste dessous
  function majHaut() { var bh = sh.querySelector('.pc-barre'), h = (bh ? bh.offsetHeight : 56) + (window.innerWidth >= 860 && nav ? nav.offsetHeight : 0); if (coque && coque.style.getPropertyValue('--h-haut') !== h + 'px') coque.style.setProperty('--h-haut', h + 'px'); }
  function dessiner0() {
    var z = sh.getElementById('pc-compte'); if (z) z.innerHTML = compteHTML();
    nav.innerHTML = ongletsHTML();
    var ae = sh.activeElement;
    if (ae && (ae.id === 'pc-q' || ae.id === 'pc-manitou-q' || ae.id === 'pc-chat-in')) { majCompteur(); return; } // jamais sous les doigts
    var chPos = C.el && C.el.parentNode ? { haut: chatFil().scrollTop, bas: chatEnBas() } : null;
    if (chPos) C.el.parentNode.removeChild(C.el); // le chat sort avant le redessin, intact (position notée : un bloc détaché l'oublie)
    var deux = duo(); root.classList.toggle('pc-duo-on', deux);
    var cq = root.querySelector('.pc-cote-q'), cqHaut = cq ? cq.scrollTop : 0;
    root.innerHTML = retourHTML() + (S.onglet === 'questions' ? vueQuestions() : S.onglet === 'emissions' ? vueEmissions() : S.onglet === 'plateau' ? vuePlateau() : S.onglet === 'apropos' ? vueApropos() :
      deux ? '<div class="pc-duo"><div class="pc-duo-g">' + vueDirect() + '</div><aside class="pc-cote" aria-label="Chat et questions">' + coteHTML() + '</aside></div>' : vueDirect());
    placerChat(chPos);
    if (cqHaut) { var cq2 = root.querySelector('.pc-cote-q'); if (cq2) cq2.scrollTop = cqHaut; }
    majRebours();
  }
  function majSousTitre(st, tmp) {
    st = st || root.querySelector('.pc-sous-titre'); if (!st) return;
    var hs = sousTitreHTML(); if (st._h === hs) return; st._h = hs; // 16/12/2026 : rien à refaire si le sous-titre n'a pas changé (appelé ~14 fois par seconde)
    tmp = tmp || document.createElement('div'); tmp.innerHTML = hs; var n = tmp.firstChild;
    if (n && (st.innerHTML !== n.innerHTML || st.className !== n.className)) { st.innerHTML = n.innerHTML; st.className = n.className; st.setAttribute('style', n.getAttribute('style') || ''); }
    var tx = st.querySelector('.st-t'); if (tx && tx.scrollHeight > tx.clientHeight) tx.scrollTop = tx.scrollHeight; // la dernière ligne toujours visible
  }
  function majVivant() { // toutes les 300 ms : avatars, sous-titres, sommaire (sans redessiner les formulaires)
    if (S.onglet !== 'direct') return;
    majScene();
    var pl = root.querySelector('.pc-plateau'), st = root.querySelector('.pc-sous-titre'), so = root.querySelector('.pc-sommaire'), bt = root.querySelector('.pc-ecouter .pc-petit');
    var tmp = document.createElement('div');
    // 16/12/2026 : le HTML n'est relu (et comparé) que s'il a changé depuis le dernier passage, au lieu de 3 fois par seconde
    if (pl) { var hp = plateauHTML(); if (pl._h !== hp) { pl._h = hp; tmp.innerHTML = hp; if (tmp.firstChild && pl.innerHTML !== tmp.firstChild.innerHTML) pl.innerHTML = tmp.firstChild.innerHTML; } }
    if (st) majSousTitre(st, tmp);
    if (so) { var hm = sommaireHTML(P.replay || (S.d && S.d.emission) || {}); if (so._h !== hm) { so._h = hm; tmp.innerHTML = hm; if (tmp.firstChild && so.innerHTML !== tmp.firstChild.innerHTML) so.innerHTML = tmp.firstChild.innerHTML; } }
    if (bt && P.replay) bt.textContent = duree(Math.min(P.replay.total, maintenant() - P.replay.t0)) + ' / ' + duree(P.replay.total);
  }
  function majRebours() {
    var el = root.querySelector('#pc-compte-rebours'); if (!el) return;
    var pr = S.d && S.d.prochaine, sc = root.querySelector('.sc'), tc = sc && sc.querySelector('.sc-tc'), dt = sc && sc.querySelector('.sc-at-d'), txt, hud;
    if (!pr) { txt = 'Bientôt'; hud = '--:--:--'; if (dt && !dt.textContent) dt.textContent = 'Date annoncée très bientôt'; }
    else {
      var ms = Date.parse(pr.debut) - (Date.now() + P.decalage);
      if (dt) { var dq = new Date(pr.debut), dd = JOURS[dq.getDay()].slice(0, 3) + '. ' + dq.getDate() + ' ' + ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'][dq.getMonth()] + ' · ' + String(dq.getHours()).padStart(2, '0') + ':' + String(dq.getMinutes()).padStart(2, '0'); if (dt.textContent !== dd) dt.textContent = dd; }
      if (ms <= 0) { txt = 'Ça commence…'; hud = 'T-00:00:00'; }
      else {
        var s = Math.floor(ms / 1000), j = Math.floor(s / 86400), hh = Math.floor(s % 86400 / 3600), mm = Math.floor(s % 3600 / 60), ss = s % 60;
        var hms = String(hh).padStart(2, '0') + ':' + String(mm).padStart(2, '0') + ':' + String(ss).padStart(2, '0');
        txt = (j ? j + ' j ' : '') + hms; hud = 'T-' + (j ? j + 'J ' : '') + hms;
      }
    }
    // heure de départ passée mais émission encore en préparation (07/12/2026, Jonathan : « ça commence… depuis 4 minutes ») : le direct
    // démarre dès que les premières répliques sont prêtes, pas à l'heure pile
    var st = S.d && S.d.emission && S.d.emission.statut;
    if (pr && Date.parse(pr.debut) <= Date.now() + P.decalage && (st === 'preparation' || st === 'prete')) {
      txt = st === 'prete' ? 'Ça commence…' : 'En préparation…';
      // un clin d'œil vrai, sans rien dire de la fabrication (phrase choisie par Jonathan le 07/12/2026)
      if (dt) { var dtx = 'Le plateau relit ses notes\u00a0: début dans quelques minutes'; /* espace insécable : jamais « : » en début de ligne */ if (dt.textContent !== dtx) dt.textContent = dtx; }
    }
    if (el.textContent !== txt) el.textContent = txt;
    void hud; // hors antenne, le coin du cadre ne montre que STANDBY : le compte à rebours est au centre
  }
  function majCompteur() { var t = sh.getElementById('pc-q'), c = sh.getElementById('pc-compteur'), b = root.querySelector('[data-act="envoyer"]'), trop = !!t && t.value.length > maxQuestion(); if (t && c) { c.textContent = compteurTxt(t.value.length); c.classList.toggle('trop', trop); } if (t && b) b.disabled = t.value.trim().length < 8 || trop; majAttentes(); }
  // ---------------------------------------------------------------- délais d'envoi visibles (08/12/2026, Jonathan : « les personnes ne comprennent
  // pas pourquoi elles n'arrivent pas à envoyer ; le bouton doit devenir plus foncé ») : après un message du chat ou une question, le bouton
  // d'envoi s'assombrit et affiche le compte à rebours donné par le serveur (qui applique la même règle) ; au maximum de questions, il le dit.
  // Les réactions restent instantanées à l'écran, mais une seule part au serveur toutes les 1,3 s (les autres clics ne coûtent rien).
  var ATT = { q: Number(LS.get('phpc-att-q')) || 0, chat: Number(LS.get('phpc-att-c')) || 0, reac: 0 };
  function attendre(k, sec) { if (!(Number(sec) > 0)) return; ATT[k] = Date.now() + Number(sec) * 1000; LS.set(k === 'q' ? 'phpc-att-q' : 'phpc-att-c', String(ATT[k])); majAttentes(); }
  function resteS(k) { return Math.max(0, Math.ceil((ATT[k] - Date.now()) / 1000)); }
  function questionsPleines() { var g = S.d && S.d.regles; return role() === 'premium' && !!g && !!g.questions_max && Number(g.mes_questions || 0) >= Number(g.questions_max); }
  function majAttentes() {
    var b = root.querySelector('[data-act="envoyer"]');
    if (b && !b.classList.contains('charge')) {
      if (!b.hasAttribute('data-l')) b.setAttribute('data-l', b.textContent);
      var rq = role() === 'premium' ? resteS('q') : 0, plein = questionsPleines();
      var lib = plein ? 'Maximum atteint pour cette émission' : rq ? 'Prochaine question dans ' + rq + ' s' : b.getAttribute('data-l');
      if (b.textContent !== lib) b.textContent = lib;
      b.classList.toggle('attente', !!(plein || rq));
      if (plein || rq) b.disabled = true; else { var tq = sh.getElementById('pc-q'); b.disabled = !!tq && (tq.value.trim().length < 8 || tq.value.length > maxQuestion()); }
    }
    var go = C.el && C.el.querySelector('.pc-chat-go');
    if (go && !C.envoi) {
      if (!go.hasAttribute('data-h')) go.setAttribute('data-h', go.innerHTML);
      var rc = resteS('chat'), h = rc ? '<span class="pc-chat-rebours">' + rc + '</span>' : go.getAttribute('data-h');
      if (go.innerHTML !== h) go.innerHTML = h;
      go.classList.toggle('attente', !!rc); go.disabled = !!rc;
      go.setAttribute('aria-label', rc ? 'Prochain message dans ' + rc + ' secondes' : 'Envoyer');
    }
  }

  // ---------------------------------------------------------------- chat en direct (07/12/2026, Jonathan)
  // Tous les membres écrivent (gratuits compris) ; les visiteurs sont invités à créer leur compte gratuit.
  // Fluide même avec des centaines de messages (même principe que l'interphone du Writinglab) : le fil garde 600 messages en mémoire
  // mais n'en met qu'une fenêtre dans la page (≈ 120) ; on remonte → on ajoute les plus anciens (puis on les demande au serveur) ;
  // on lit plus haut → les nouveaux attendent derrière la pastille « ↓ N nouveaux ». Pas d'appel en plus : le chat arrive avec l'état (5 s).
  // Le bloc du chat n'est jamais redessiné : il est déplacé tel quel d'un affichage à l'autre (défilement et saisie conservés).
  var C = { em: null, msgs: [], de: 0, a: 0, dernier: 0, plus: false, charge: false, nouveaux: 0, masques: {}, el: null, ouvert: false, reacs: [], max: 140 };
  var CH_MEM = 600, CH_FEN = 120, CH_MAXDOM = 320;
  function chatEl() {
    if (C.el) return C.el;
    var el = document.createElement('section'); el.className = 'pc-carte pc-chat';
    el.innerHTML = '<div class="pc-chat-tete"><p class="pc-kicker">Chat en direct</p><span class="pc-chat-info"></span></div>' +
      '<div class="pc-chat-cadre"><div class="pc-chat-fil" role="log" aria-live="polite" aria-label="Messages du chat" tabindex="0"><p class="pc-chat-vide">Soyez le premier à réagir.</p></div>' +
      '<button type="button" class="pc-chat-nouv" data-act="chat-bas" hidden></button></div>' +
      '<div class="pc-chat-reacs" role="group" aria-label="Réagir en un clic"></div>' +
      '<form class="pc-chat-form" autocomplete="off"><input id="pc-chat-in" type="text" enterkeyhint="send" maxlength="140" placeholder="Réagissez au débat…" aria-label="Votre message (pour une question au plateau : onglet Questions)"><button type="submit" class="pc-chat-go" aria-label="Envoyer"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="square"><path d="M3 11.5 21 3l-6.5 18-3-7.5z"/><path d="m11.5 13.5 4-4"/></svg></button></form>' +
      '<div class="pc-chat-astuce" hidden></div>' +
      '<label class="pc-chat-nom"><input type="checkbox" id="pc-chat-nom"> Afficher mon prénom</label>' +
      '<details class="pc-chat-i"><summary><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="9.5"/><path d="M12 10.5V17M12 7v.5" stroke-linecap="square"/></svg>Comment le plateau lit le chat</summary>' +
      '<p><b>Le chat sert à réagir ; les questions se posent dans l’onglet Questions.</b> C’est la file officielle : celles auxquelles le plateau répond vraiment, et elles passent toujours en premier.</p>' +
      '<p>L’animateur jette un œil au chat de temps en temps et résume l’ambiance. <b>Les messages des abonnés premium sont prioritaires</b> : il peut les citer à l’antenne, et s’il remarque une de leurs questions, il y répond d’un mot ou les invite à la poser dans l’onglet Questions. Les messages des membres gratuits nourrissent l’ambiance générale, sans être cités.</p>' +
      '<p>140 caractères, pas de lien. Personne n’est jamais nommé à l’antenne.</p></details>';
    var fil = el.querySelector('.pc-chat-fil');
    fil.addEventListener('scroll', chatDefile, { passive: true });
    C.el = el; return el;
  }
  function chatFil() { return C.el && C.el.querySelector('.pc-chat-fil'); }
  function chatEnBas(f) { f = f || chatFil(); return !f || f.scrollHeight - f.scrollTop - f.clientHeight < 70; }
  function chatItem(m) {
    var d = document.createElement('div'); d.className = 'pc-cm' + (m.moi ? ' moi' : ''); d.setAttribute('data-id', m.id);
    d.innerHTML = '<b class="pc-cm-n' + (m.prem ? ' prem' : '') + '">' + (m.prem ? '<i class="pc-badge-p" title="Abonné premium"><svg viewBox="0 0 12 12" width="9" height="9"><path d="M6 .8 7.5 4.3l3.7.3-2.8 2.4.9 3.7L6 8.7 2.7 10.7l.9-3.7L.8 4.6l3.7-.3z" fill="currentColor"/></svg>PREMIUM</i>' : '') + esc(m.p) + '</b> <span>' + esc(m.t) + '</span>';
    return d;
  }
  function chatRendre() { // la fenêtre du bas : les CH_FEN derniers messages
    var f = chatFil(); if (!f) return;
    C.a = C.msgs.length; C.de = Math.max(0, C.a - CH_FEN);
    var frag = document.createDocumentFragment();
    for (var i = C.de; i < C.a; i++) frag.appendChild(chatItem(C.msgs[i]));
    f.innerHTML = ''; if (!C.msgs.length) f.innerHTML = '<p class="pc-chat-vide">Soyez le premier à réagir.</p>'; else f.appendChild(frag);
    f.scrollTop = f.scrollHeight; C.nouveaux = 0; chatPastille();
  }
  function chatPastille() {
    var b = C.el && C.el.querySelector('.pc-chat-nouv'); if (!b) return;
    b.hidden = !C.nouveaux; b.textContent = '↓ ' + C.nouveaux + (C.nouveaux > 1 ? ' nouveaux messages' : ' nouveau message');
  }
  function chatAjouter(l, deMoi) {
    var f = chatFil(); if (!f || !l.length) return;
    var vus = {}; C.msgs.slice(-80).forEach(function (m) { vus[m.id] = 1; });
    l = l.filter(function (m) { return !vus[m.id] && !C.masques[m.id]; }); if (!l.length) return;
    var bas = chatEnBas(f) || deMoi;
    C.msgs = C.msgs.concat(l);
    if (C.msgs.length > CH_MEM) { var k = C.msgs.length - CH_MEM; C.msgs = C.msgs.slice(k); C.de = Math.max(0, C.de - k); C.a = Math.max(0, C.a - k); C.plus = true; }
    if (!bas) { C.nouveaux += l.length; chatPastille(); return; }
    if (C.a < C.msgs.length - l.length) { chatRendre(); return; } // on avait laissé des messages derrière la pastille
    var v = f.querySelector('.pc-chat-vide'); if (v) v.remove();
    var frag = document.createDocumentFragment(); l.forEach(function (m) { frag.appendChild(chatItem(m)); }); f.appendChild(frag);
    C.a = C.msgs.length;
    while (C.a - C.de > CH_FEN + 40 && f.firstElementChild) { f.removeChild(f.firstElementChild); C.de++; } // la page ne grossit jamais
    f.scrollTop = f.scrollHeight; requestAnimationFrame(function () { f.scrollTop = f.scrollHeight; }); // tailles réservées des messages : recalées au rendu
  }
  function chatDefile() {
    var f = chatFil(); if (!f) return;
    if (C.nouveaux && chatEnBas(f)) { if (C.a < C.msgs.length) chatRendre(); else { C.nouveaux = 0; chatPastille(); } }
    if (f.scrollTop > 120) return;
    if (C.de > 0) { // les plus anciens, déjà en mémoire
      var n = Math.min(40, C.de), h0 = f.scrollHeight, frag = document.createDocumentFragment();
      for (var i = C.de - n; i < C.de; i++) frag.appendChild(chatItem(C.msgs[i]));
      f.insertBefore(frag, f.firstChild); C.de -= n; f.scrollTop += f.scrollHeight - h0;
      while (C.a - C.de > CH_MAXDOM && f.lastElementChild) { f.removeChild(f.lastElementChild); C.a--; } // trop loin du bas : on retire le bas (la pastille ramène)
      return;
    }
    if (!C.plus || C.charge || !C.msgs.length) return;
    C.charge = true; var em = C.em;
    api('chat_avant', { avant: C.msgs[0].id }).then(function (r) {
      C.charge = false; if (C.em !== em || !r || !r.ok) return;
      var l = (r.messages || []).filter(function (m) { return !C.masques[m.id]; }); C.plus = !!r.plus; if (!l.length) return;
      var h0 = f.scrollHeight, frag = document.createDocumentFragment(); l.forEach(function (m) { frag.appendChild(chatItem(m)); });
      f.insertBefore(frag, f.firstChild); C.msgs = l.concat(C.msgs); C.a += l.length; f.scrollTop += f.scrollHeight - h0;
      if (C.msgs.length > CH_MEM + 200) { /* lecture très ancienne : on garde tout tant que la personne remonte, la fenêtre suit */ }
    });
  }
  function chatMasquer(ids) {
    var f = chatFil(), nouv = false;
    (ids || []).forEach(function (id) { if (C.masques[id]) return; C.masques[id] = 1; nouv = true; });
    if (!nouv) return;
    var avant = C.msgs.length; C.msgs = C.msgs.filter(function (m) { return !C.masques[m.id]; });
    if (!f || avant === C.msgs.length) return;
    var bas = chatEnBas(f); f.querySelectorAll('.pc-cm').forEach(function (n) { if (C.masques[n.getAttribute('data-id')]) n.remove(); });
    var dom = f.querySelectorAll('.pc-cm'), pos = {}; C.msgs.forEach(function (m, i) { pos[m.id] = i; });
    if (!dom.length) { C.de = C.a = C.msgs.length; } else { C.de = pos[dom[0].getAttribute('data-id')] || 0; C.a = (pos[dom[dom.length - 1].getAttribute('data-id')] || 0) + 1; }
    if (bas) f.scrollTop = f.scrollHeight;
  }
  function chatRecevoir(ch, em) {
    if (!ch || !ch.ouvert || P.replay) { C.ouvert = false; if (C.el) C.el.hidden = true; return; }
    chatEl(); C.ouvert = true; C.el.hidden = false; C.max = ch.max || 140; C.el.querySelector('#pc-chat-in').maxLength = C.max;
    if (C.em !== em) { C.em = em; C.msgs = []; C.masques = {}; C.dernier = 0; C.nouveaux = 0; C.plus = false; }
    if (ch.reactions && C.reacs.join() !== ch.reactions.join()) {
      C.reacs = ch.reactions;
      C.el.querySelector('.pc-chat-reacs').innerHTML = ch.reactions.map(function (r) { return '<button type="button" class="pc-reac" data-act="reac" data-r="' + esc(r) + '" aria-label="Réagir ' + esc(r) + '">' + esc(r) + '</button>'; }).join('');
    }
    var cb = C.el.querySelector('#pc-chat-nom'); if (cb) { cb.checked = !!S.citerPrenom; cb.parentNode.hidden = role() === 'visiteur'; }
    C.el.querySelector('.pc-chat-info').textContent = role() === 'visiteur' ? 'membres' : '';
    chatMasquer(ch.masques);
    if (ch.dernier != null && !C.dernier) { C.msgs = (ch.messages || []).filter(function (m) { return !C.masques[m.id]; }); C.plus = !!ch.plus; C.dernier = ch.dernier; chatRendre(); return; }
    if (ch.dernier) C.dernier = Math.max(C.dernier, ch.dernier);
    chatAjouter(ch.messages || []);
    var rc = ch.reactions_recues || {}, tot = 0; Object.keys(rc).forEach(function (k) { var n = Math.min(rc[k], 6); for (var i = 0; i < n && tot < 14; i++, tot++) setTimeout(flotter.bind(null, k), Math.random() * 4200); });
  }
  function flotter(r) { // une réaction monte au-dessus du plateau
    var sc = root.querySelector('.sc'); if (!sc || document.hidden) return;
    var n = document.createElement('span'); n.className = 'pc-flotte'; n.textContent = r;
    n.style.left = (8 + Math.random() * 84) + '%'; n.style.setProperty('--dx', (Math.random() * 40 - 20).toFixed(0) + 'px');
    sc.appendChild(n); setTimeout(function () { n.remove(); }, 2600);
  }
  // le bloc suit les redessins : on le replace dans son emplacement, défilement et saisie intacts
  function placerChat(pos) {
    if (!C.el) return;
    var place = root.querySelector('.pc-chat-place');
    if (!place || !C.ouvert) { if (C.el.parentNode) C.el.parentNode.removeChild(C.el); return; }
    var f = chatFil();
    if (!pos) pos = C.el.parentNode ? { haut: f.scrollTop, bas: chatEnBas(f) } : { bas: true };
    place.replaceWith(C.el);
    f.scrollTop = pos.bas ? f.scrollHeight : pos.haut;
  }
  function chatEnvoyer() {
    var inp = C.el && C.el.querySelector('#pc-chat-in'); if (!inp) return;
    if (role() === 'visiteur') { inp.blur(); fenetre('chat'); return; }
    var t = inp.value.trim(); if (t.length < 2) return;
    if (C.envoi) return; C.envoi = true;
    var go = C.el.querySelector('.pc-chat-go'); go.disabled = true;
    if (resteS('chat')) { majAttentes(); return; }
    api('chat', { texte: t, citer_prenom: !!S.citerPrenom }).then(function (r) {
      C.envoi = false; go.disabled = false;
      if (r && r.attente_s) attendre('chat', r.attente_s); else majAttentes();
      if (r && r.ok) { inp.value = ''; if (r.message) chatAjouter([r.message], true); astuceQuestion(t); return; }
      if (r && r.attente_s) return; // le bouton affiche déjà le compte à rebours
      if (r && r.why === 'connexion') { fenetre('chat'); return; }
      toast((r && r.why) || 'Message non envoyé.', true);
    });
  }
  // une question dans le chat : on rappelle, sans bloquer, que les vraies réponses du plateau passent par l'onglet Questions,
  // et on propose de l'y envoyer telle quelle (texte prérempli)
  function astuceQuestion(t) {
    var a = C.el && C.el.querySelector('.pc-chat-astuce'); if (!a) return;
    if (!/\?\s*$/.test(t) || t.length < 25) { a.hidden = true; return; }
    S.chatQ = t; a.hidden = false;
    a.innerHTML = '<span>Une question pour le plateau ? Dans le chat, l’animateur y jettera peut-être un œil ; pour une vraie réponse, posez-la dans Questions.</span><button type="button" class="pc-btn-mini" data-act="chat-vers-q">La poser officiellement →</button>';
    clearTimeout(S.tAstuce); S.tAstuce = setTimeout(function () { a.hidden = true; }, 15000);
  }
  function reagir(r, btn) {
    if (role() === 'visiteur') { fenetre('chat'); return; }
    flotter(r); if (btn) { btn.classList.remove('pop'); void btn.offsetWidth; btn.classList.add('pop'); }
    if (Date.now() < ATT.reac) return; // l'animation suffit : rien ne part au serveur
    ATT.reac = Date.now() + 1300;
    api('chat', { type: 'reaction', texte: r }); // trop rapide : le serveur ignore, rien à afficher
  }

  // ---------------------------------------------------------------- chargement et rafraîchissement
  var enCharge = false;
  // compteur de synchronisation (08/12/2026) : sur chaque téléphone, les répliques arrivées après leur heure (« retards ») et celles
  // déjà jouées puis déplacées plus tard par le serveur (« décalées » : entendues trop tôt) ; envoyé avec la présence, toutes les 30 s.
  var SY = { lignes: 0, retards: 0, decalees: 0, max_ms: 0, gardes: 0 };
  // fenetre = la réponse couvre tout ce qui est à venir (direct, rechargement partiel) : une réplique à venir qui n'y est plus a été
  // retirée par le serveur (recalée plus tard, test n° 11 du 08/12/2026) ; absente DEUX fois de suite (un cache du serveur peut avoir
  // 1,5 s de retard) et pas encore commencée, elle quitte la page, et son son programmé d'avance est annulé.
  function retirerAbsentes(liste) {
    var vus = {}; liste.forEach(function (s) { vus[s.id] = 1; }); var now = maintenant();
    P.segs = P.segs.filter(function (s) {
      if (vus[s.id] || Date.parse(s.debut) <= now + 300) { s._absent = 0; return true; }
      s._absent = (s._absent || 0) + 1; if (s._absent < 2) return true;
      var src = P.sources[s.id]; if (src && P.ctx && src.quand > P.ctx.currentTime + 0.05) { try { src.src.stop(); } catch (e) { /* rien */ } delete P.sources[s.id]; } else if (src) return true;
      if (P.lances) delete P.lances[s.id];
      return false;
    });
  }
  function fusionner(liste, fenetre) { if (fenetre) retirerAbsentes(liste); var m = {}; P.segs.forEach(function (s) { m[s.id] = s; }); liste.forEach(function (s) {
    var v = m[s.id]; s._recu = v && v._recu ? v._recu : maintenant();
    if (v && v.debut !== s.debut && P.lances && P.lances[s.id] && Date.parse(v.debut) < maintenant() && Date.parse(s.debut) - Date.parse(v.debut) > 500 && !s.fond) SY.decalees++; // déjà entendue à l'ancienne heure
    m[s.id] = s; }); P.segs = Object.keys(m).map(function (k) { return m[k]; }).sort(function (a, b) { return Date.parse(a.debut) - Date.parse(b.debut); }); var lim = maintenant() - 300000; P.segs = P.segs.filter(function (s) { return Date.parse(s.debut) + Number(s.duree || 0) > lim; }); }
  function recharger() {
    if (enCharge) return Promise.resolve(); enCharge = true;
    var depuis = P.segs.length && !P.replay ? Date.now() + P.decalage - 20000 : null;
    var corps = depuis ? { depuis: depuis } : {};
    // présence (07/12/2026) : toutes les 30 s, si la page est vue ou si l'on écoute → le compteur d'auditeurs du plateau
    var em0 = S.d && S.d.emission;
    if (em0 && (em0.statut === 'direct' || em0.statut === 'prete') && (P.lecture || !document.hidden) && Date.now() - (S.presenceAt || 0) > 29000) { corps.presence = pidPresence(); S.presenceAt = Date.now(); if (P.lecture) corps.synchro = SY; }
    if (C.dernier && S.d && S.d.emission && C.em === S.d.emission.id) corps.chat_depuis = C.dernier;
    if (S.frais) { corps.frais = true; S.frais = false; }
    return api('etat', corps).then(function (r) {
      enCharge = false;
      // réseau instable : ce qui est déjà programmé continue de jouer, on réessaie au tour suivant (jamais de coupure pour ça)
      if (!r || !r.ok) { S.ratés = (S.ratés || 0) + 1; if (!S.d) root.innerHTML = '<section class="pc-carte"><p>' + esc((r && r.why) || 'Chargement impossible.') + '</p><button type="button" class="pc-btn" data-act="recharger">Réessayer</button></section>'; else if (S.ratés === 2) toast('Connexion instable : le son continue, on se reconnecte…'); return; }
      if (S.ratés >= 2) toast('Reconnecté.'); S.ratés = 0;
      P.decalage = Date.parse(r.serveur) - Date.now();
      var avant = S.d, nbAvant = avant ? (avant.questions || []).length : 0;
      var emChange = !avant || !avant.emission || !r.emission || avant.emission.id !== r.emission.id || avant.emission.statut !== r.emission.statut;
      S.d = r;
      arriveeSuivi(); lierSuivi();
      if (!P.replay) { if (emChange) P.segs = []; fusionner(r.segments || [], !!depuis && !emChange); }
      var chAvant = C.ouvert; chatRecevoir(r.chat, r.emission && r.emission.id);
      if (chAvant !== C.ouvert) emChange = true; // le chat ouvre ou ferme : on redessine pour lui faire (ou retirer) sa place
      if (S.onglet !== 'questions' && (r.questions || []).length > nbAvant && avant) S.nouvellesQ += (r.questions.length - nbAvant);
      var e = r.emission, cur = segmentCourant();
      if (P.lecture && cur && cur.verrou && cur.conclusion && !P.conclusionVue) { P.conclusionVue = true; fenetre('conclusion'); }
      if (P.lecture && r.ecoute && r.ecoute.bloque && role() === 'gratuit' && S.fenetre !== 'premium') { arreter(); fenetre('premium'); }
      if (emChange || !P.lecture || S.onglet !== 'direct') dessiner(); else { nav.innerHTML = ongletsHTML(); var z = sh.getElementById('pc-compte'); if (z) z.innerHTML = compteHTML(); var g = root.querySelector('.pc-gestes'); if (g) { var tmp = document.createElement('div'); tmp.innerHTML = gestesHTML(); if (tmp.firstChild) g.innerHTML = tmp.firstChild.innerHTML; } }
      if (P.lecture) planifier();
      void e;
    });
  }
  function chargerEmissions() { if (S.emChargement) return; S.emChargement = true; api('emissions').then(function (r) { S.emChargement = false; S.emissions = r && r.ok ? r.emissions : []; if (S.onglet === 'emissions') dessiner(); }); }
  function ouvrirReplay(id, btn) {
    occupe(btn, true);
    api('replay', { id: id }).then(function (r) {
      occupe(btn, false);
      if (!r || !r.ok) { toast((r && r.why) || 'Replay indisponible.', true); return; }
      arreter();
      var segs = (r.segments || []).slice().sort(function (a, b) { return Date.parse(a.debut) - Date.parse(b.debut); });
      if (!segs.length) { toast('Ce replay est vide.', true); return; }
      var t0 = Date.parse(segs[0].debut), fin = segs.reduce(function (m, s) { return Math.max(m, Date.parse(s.debut) + Number(s.duree || 0)); }, t0);
      P.replay = { id: id, t0: t0, total: fin - t0, titre: r.emission.titre, date: r.emission.date, sommaire: r.emission.sommaire, test: !!r.emission.test };
      P.segs = segs; P.posBase = 0; P.conclusionVue = false;
      S.d.ecoute = r.ecoute;
      S.onglet = 'direct'; location.hash = 'direct'; dessiner();
    });
  }

  // ---------------------------------------------------------------- interactions
  var payantPose = false;
  if (BULLE.survol) {
    sh.addEventListener('mouseover', function (ev) {
      var c = ev.target.closest && ev.target.closest('[data-fiche]:not(.pc-i)');
      if (!c) { if (BULLE.cible && !(BULLE.el && BULLE.el.contains(ev.target))) { clearTimeout(BULLE.t); BULLE.t = setTimeout(bulleCacher, 180); } return; }
      if (c === BULLE.cible) { clearTimeout(BULLE.t); return; }
      clearTimeout(BULLE.t); var x = ev.clientX;
      BULLE.t = setTimeout(function () { if (c.isConnected) bulleMontrer(c, x); }, BULLE.cible ? 60 : 280);
    });
    sh.addEventListener('mouseout', function (ev) { var c = ev.target.closest && ev.target.closest('[data-fiche]'); if (c && !(ev.relatedTarget && c.contains(ev.relatedTarget))) { clearTimeout(BULLE.t); BULLE.t = setTimeout(function () { if (!BULLE.el || !BULLE.el.matches(':hover')) bulleCacher(); }, 180); } });
    coque.addEventListener('scroll', bulleCacher, { passive: true }); window.addEventListener('resize', bulleCacher);
  }
  sh.addEventListener('click', function (ev) {
    if (P.aRelancer && !(S.enreg && S.enreg.etat === 'enreg')) relancerSon(); // fin de micro sans geste : ce toucher relance le son
    var a = ev.target.closest && ev.target.closest('a[data-portal]');
    if (a) { ev.preventDefault(); var dp = a.getAttribute('data-portal'); if (dp === 'signup' || dp === 'account/plans') suivreClic(S.fenetre || 'entete', a.hasAttribute('data-payant')); S.versPortail = S.fenetre === 'question'; fenetre(null); S.apresPortail = S.versPortail; S.versPortail = false; if (a.hasAttribute('data-payant')) { var hr = document.documentElement; if (!hr.classList.contains('posthumain-paid-paywall')) { hr.classList.add('posthumain-paid-paywall'); payantPose = true; } } location.hash = '#/portal/' + a.getAttribute('data-portal'); return; }
    var o = ev.target.closest && ev.target.closest('[data-onglet]');
    if (o) { S.onglet = o.getAttribute('data-onglet'); if (S.onglet === 'questions') { S.nouvellesQ = 0; chargerArticles(); } history.replaceState(null, '', '#' + S.onglet); dessiner(); coque.scrollTop = 0; return; }
    var b = ev.target.closest && ev.target.closest('[data-act]'); if (!b) return;
    var act = b.getAttribute('data-act');
    if (act === 'mode') { if (window.PHTheme) window.PHTheme.toggle(); else majMode(MODE === 'light' ? 'dark' : 'light'); return; }
    if (act === 'fermer') { fenetre(null); return; }
    if (act === 'fiche') { ev.preventDefault(); ev.stopPropagation(); bulleCacher(); S.fiche = b.getAttribute('data-fiche'); fenetre('fiche'); return; }
    if (act === 'fiche-choisir') { fenetre(null); S.artChoisi = b.getAttribute('data-id'); LS.set('phpc-art', S.artChoisi); dessiner(); setTimeout(function () { var t = sh.getElementById('pc-q'); if (t) t.focus(); }, 30); return; }
    if (act === 'tg-question') { var tq = String(S.texte || '').trim(); if (tq && navigator.clipboard) navigator.clipboard.writeText(tq).then(function () { toast('Question copiée : collez-la au bot.'); }, function () { /* copie refusée : le bot s'ouvre quand même */ }); return; } // pas de preventDefault : le lien ouvre Telegram
    if (act === 'reac') { reagir(b.getAttribute('data-r'), b); return; }
    if (act === 'chat-bas') { chatRendre(); return; }
    if (act === 'chat-vers-q') {
      var aq = C.el && C.el.querySelector('.pc-chat-astuce'); if (aq) aq.hidden = true;
      if (role() !== 'premium') { fenetre('question'); return; }
      if (S.chatQ && !String(S.texte || '').trim()) S.texte = S.chatQ; S.nouvellesQ = 0; chargerArticles(); // sa question reprise telle quelle (il choisit l'article, puis envoie)
      if (duo()) S.cote = 'question'; else { S.onglet = 'questions'; history.replaceState(null, '', '#questions'); }
      dessiner(); var tq2 = sh.getElementById('pc-q'); if (tq2) { tq2.focus({ preventScroll: !!duo() }); majCompteur(); }
      return;
    }
    if (act === 'recharger') { recharger(); return; }
    if (act === 'lecture') {
      if (P.lecture) { arreter(); dessiner(); return; }
      if (role() === 'visiteur' && S.d && S.d.ecoute && Number(LS.get(cleAnon()) || 0) >= S.d.ecoute.limite_s) { fenetre('compte'); return; }
      if (role() === 'gratuit' && S.d && S.d.ecoute && S.d.ecoute.bloque) { fenetre('premium'); return; }
      demarrer(b); return;
    }
    if (act === 'chapitre') { sauter(Number(b.getAttribute('data-pos')) || 0); return; }
    if (act === 'replay') { ouvrirReplay(Number(b.getAttribute('data-id')), b); return; }
    if (act === 'quitter-replay') { arreter(); P.replay = null; P.segs = []; recharger(); return; }
    if (act === 'art') { S.artChoisi = b.getAttribute('data-id'); LS.set('phpc-art', S.artChoisi); dessiner(); setTimeout(function () { var t = sh.getElementById('pc-q'); if (t) t.focus(); }, 30); return; }
    if (act === 'art-changer') { S.artChoisi = ''; LS.set('phpc-art', ''); dessiner(); return; }
    if (act === 'onglet') { S.onglet = b.getAttribute('data-id') || 'direct'; history.replaceState(null, '', '#' + S.onglet); dessiner(); coque.scrollTop = 0; return; }
    if (act === 'cote') { S.cote = b.getAttribute('data-id'); if (S.cote === 'question') { S.nouvellesQ = 0; chargerArticles(); } dessiner(); return; }
    if (act === 'aller-questions' && duo()) { S.cote = 'question'; S.nouvellesQ = 0; chargerArticles(); dessiner(); var tq = sh.getElementById('pc-q'); if (tq) tq.focus({ preventScroll: true }); return; }
    if (act === 'aller-questions') { S.onglet = 'questions'; S.nouvellesQ = 0; history.replaceState(null, '', '#questions'); dessiner(); var t = sh.getElementById('pc-q'); if (t) t.focus(); return; }
    if (act === 'vocal') { if (role() !== 'premium') { fenetre('vocal'); return; } enregistrer(); return; }
    if (act === 'vocal-stop') { arreterEnreg(true); return; }
    if (act === 'vocal-recommencer') { var E0 = S.enreg; enregistrer(E0 && E0.micro); return; }
    if (act === 'vocal-annuler') { annulerMicro(); relancerSon(); return; }
    if (act === 'vocal-refaire') { S.vocal = null; dessiner(); enregistrer(); return; }
    if (act === 'vocal-oublier') { S.vocal = null; dessiner(); return; }
    if (act === 'envoyer') {
      var q = sh.getElementById('pc-q');
      S.texte = q ? q.value : ''; LS.set('phpc-q', S.texte);
      if (role() !== 'premium') { fenetre('question'); return; }
      occupe(b, true);
      var vo = S.vocal ? { url: S.vocal.url, type: S.vocal.type, duree_ms: S.vocal.duree_ms, audible: S.vocal.audible, gain: S.vocal.gain, jeton: S.vocal.jeton, transcription: S.vocal.texte } : null;
      api('question', { texte: S.texte, citer_prenom: !!S.citerPrenom, article_id: S.artChoisi, vocal: vo, voix_antenne: !!(vo && vo.audible && S.voixAntenne) }).then(function (r) {
        occupe(b, false);
        if (r && (r.why === 'trop_tard' || r.why === 'article')) { toast(r.message, true); S.artChoisi = ''; LS.set('phpc-art', ''); chargerArticles(true); return; } // le texte reste
        if (r && r.attente_s) attendre('q', r.attente_s);
        if (!r || !r.ok) { if (r && (r.why === 'premium' || r.why === 'connexion')) fenetre('question'); else toast((r && r.why) || 'Envoi impossible.', true); majAttentes(); return; }
        S.texte = ''; LS.set('phpc-q', ''); S.vocal = null;
        if (S.d && S.d.regles && r.direct) S.d.regles.mes_questions = Number(S.d.regles.mes_questions || 0) + 1;
        toast(r.statut === 'acceptee' ? (r.direct ? '✓ Votre question est dans la file du direct.' : '✓ Gardée pour la prochaine émission.') : r.statut === 'troll' ? 'Le plateau a vu votre message…' : '✕ Écartée : ' + (r.raison || 'modération'), r.statut === 'ecartee');
        var t2 = sh.getElementById('pc-q'); if (t2) t2.value = '';
        if (sh.activeElement && sh.activeElement.blur) sh.activeElement.blur();
        recharger();
      });
      return;
    }
    if (act === 'manitou') { fenetre('manitou-go'); return; }
    if (act === 'abo') { chargerArticles(); fenetre(b.getAttribute('data-id') || 'gestes'); return; }
    if (act === 'manitou-go') {
      var mq = sh.getElementById('pc-manitou-q'); occupe(b, true);
      api('manitou', { texte: mq ? mq.value : '', citer_prenom: !!S.citerPrenom }).then(function (r) {
        occupe(b, false); fenetre(null);
        toast(r && r.ok ? (r.statut === 'acceptee' ? '✓ Fable a été invoqué. Écoutez bien…' : '✕ Invocation écartée : ' + (r.raison || 'modération')) : (r && r.why) || 'Invocation impossible.', !(r && r.ok && r.statut === 'acceptee'));
        recharger();
      });
      return;
    }
    if (act === 'vote-jonathan') {
      occupe(b, true);
      api('vote_jonathan').then(function (r) { occupe(b, false); toast(r && r.ok ? (r.deja ? 'Vous avez déjà voté. ' : '✓ Vote compté ! ') + r.votes + ' / ' + r.seuil + ' pour appeler Jonathan.' : (r && r.why) || 'Vote impossible.', !(r && r.ok)); });
      return;
    }
    if (act === 'relier-telegram') {
      occupe(b, true);
      api('telegram_code').then(function (r) { occupe(b, false); if (r && r.ok) { window.open(r.lien, '_blank', 'noopener'); toast('Ouvrez Telegram et touchez « Démarrer ».'); } else toast((r && r.why) || 'Impossible pour l’instant.', true); });
    }
  });
  sh.addEventListener('input', function (ev) { if (ev.target && ev.target.id === 'pc-q') { S.texte = ev.target.value; majCompteur(); } });
  sh.addEventListener('change', function (ev) {
    if (ev.target && ev.target.id === 'pc-chat-nom') { S.citerPrenom = !!ev.target.checked; LS.set('phpc-nom', S.citerPrenom ? '1' : ''); }
    if (ev.target && ev.target.id === 'pc-nom') { S.citerPrenom = !!ev.target.checked; LS.set('phpc-nom', S.citerPrenom ? '1' : ''); }
    if (ev.target && ev.target.id === 'pc-mic') { LS.set('phpc-micro', ev.target.value); enregistrer(ev.target.value); return; } // autre micro : on rouvre le test dessus
    if (ev.target && ev.target.id === 'pc-voix') { S.voixAntenne = !!ev.target.checked; LS.set('phpc-voix', S.voixAntenne ? '1' : ''); } // décochée d'office, mémorisée une fois cochée
  });
  sh.addEventListener('focusout', function () { setTimeout(function () { var ae = sh.activeElement; if (!ae || (ae.id !== 'pc-q' && ae.id !== 'pc-nom')) nav.innerHTML = ongletsHTML(); }, 50); });
  window.addEventListener('hashchange', function () {
    if (/^#\/portal/.test(location.hash)) return;
    var apres = S.apresPortail, payant = payantPose; S.apresPortail = false;
    if (payant) { document.documentElement.classList.remove('posthumain-paid-paywall'); payantPose = false; jeton.t = 0; S.frais = true; } // statut relu tout de suite dans Ghost (il vient peut-être de s'abonner)
    if (apres || payant) recharger().then(function () { if (apres) offrirTelegram(); }); // pas abonné en revenant du Portal : l'offre Telegram
  });
  sh.addEventListener('keydown', function (ev) { if (ev.key === 'Escape' && S.fenetre) fenetre(null); });
  sh.addEventListener('animationend', function (ev) { var t = ev.target; if (t && t.classList && t.classList.contains('pop')) t.classList.remove('pop'); }); // une réaction anime son seul bouton, une fois
  var duoAvant = null; // passage téléphone ⇄ ordinateur : le panneau de droite apparaît ou disparaît
  window.addEventListener('resize', function () { clearTimeout(S.tRes); S.tRes = setTimeout(function () { try { majHaut(); } catch (e) { /* rien */ } var d2 = duo(); if (d2 !== duoAvant) { duoAvant = d2; dessiner(); } }, 200); });
  sh.addEventListener('submit', function (ev) { if (ev.target && ev.target.classList.contains('pc-chat-form')) { ev.preventDefault(); chatEnvoyer(); } });
  sh.addEventListener('focusin', function (ev) { if (ev.target && ev.target.id === 'pc-chat-in' && role() === 'visiteur') { ev.target.blur(); fenetre('chat'); } });

  // ---------------------------------------------------------------- horloges
  setInterval(function () { if (P.lecture) { planifier(); compterEcoute(); } majVivant(); majRebours(); majAttentes(); }, 300);
  (function boucle() {
    var e = S.d && S.d.emission, direct = e && e.statut === 'direct';
    var salle = !direct && C.ouvert && !document.hidden && S.onglet === 'direct'; // salle d'attente : le chat vit déjà
    // rythme du direct donné par le serveur (5 s, espacé quand la salle se remplit) ; onglet caché sans écoute : inutile de suivre de près ;
    // hors antenne : toutes les 20 s à l'approche d'une émission, toutes les 60 s sinon (chaque appel est compté par l'hébergeur)
    var pr = S.d && S.d.prochaine, proche = (e && (e.statut === 'prete' || e.statut === 'preparation')) || (pr && pr.debut && Date.parse(pr.debut) - Date.now() < 30 * 60000);
    var rythme = Math.max(4, Math.min(20, Number(S.d && S.d.rythme_s) || 5)) * 1000;
    var arme = !direct && P.lecture && e && (e.statut === 'prete' || e.statut === 'preparation'); // son prêt : on guette le début de près
    var delai = !S.d ? 1500 : P.replay ? 30000 : arme ? 4000 : direct ? (document.hidden && !P.lecture ? 20000 : rythme) : salle ? 8000 : document.hidden ? (proche ? 60000 : 180000) : (proche ? 20000 : 60000); // 1er état pas encore arrivé : on réessaie vite
    setTimeout(function () { (P.replay ? Promise.resolve() : recharger()).then(boucle, boucle); }, delai);
  })();
  document.addEventListener('visibilitychange', function () { if (!document.hidden) P.reprise = Date.now(); if (!document.hidden && !P.replay) recharger(); });
  recharger();
  chargerArticles(); // articles du jour et offre premium (fenêtres d'abonnement), gardés 5 min par le serveur
})();
