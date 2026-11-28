/* Posthumain — /offrir/ : landing des abonnements cadeaux.
   - Monte le gabarit #phg-tpl dans un Shadow DOM attaché à #phg : le thème du site (et sa règle du mode clair
     « html.white-mode body * { … !important } ») ne peut plus rien casser. Feuille : offrir.css (attribut data-css).
   - Mode clair / sombre : suit la classe « white-mode » de <html> posée par le bouton lune du site, en direct.
   - Bloc d'offres 3 mois / 6 mois / 1 an (?pack=3|6|12 présélectionne, liens des encarts mail et web),
     carte cadeau en direct, atelier « carte à imprimer » (window.print).
   - Bouton d'achat : ouvre la page cadeau native de Ghost (#/portal/gift) et clique la durée choisie dans l'iframe Portal
     (même origine). Repose sur les libellés de Portal « 3 mois », « 6 mois », « 1 an » (relevés le 28/11/2026) :
     si Portal les change, la page cadeau s'ouvre quand même, sans présélection.
   - Fenêtre cadeau de Ghost : feuille #ph-gift-fix injectée dans l'iframe Portal (comme le style « terminal » du
     Code injection du site, qui ne connaît pas encore les éléments du cadeau) :
       · mobile : les deux boutons « Envoyer directement par e-mail / Je le partagerai moi-même » ne pouvaient pas passer
         à la ligne et élargissaient la colonne à ~470 px : champs hors de l'écran (bug natif de Ghost, libellés français) ;
       · fonds blancs du parcours cadeau passés au sombre du Portal du site (l'aperçu de l'e-mail reste blanc : c'est un e-mail).
     Purement visuel : rien ne touche aux formulaires, aux boutons ni au paiement de Ghost.
   - Prix = ceux que Ghost calcule depuis le tier Posthumain (6,90 €/mois, 69 €/an) : à mettre à jour dans
     offrir/page.html et offrir/encart.html si le prix du tier change. */
(function () {
  'use strict';
  var host = document.getElementById('phg'), tpl = document.getElementById('phg-tpl');
  if (!host || !tpl || host.shadowRoot) return;

  // ------------------------------------------------------------------ coquille isolée
  var R = host.attachShadow({ mode: 'open' });
  var css = host.getAttribute('data-css') || '';
  if (!css) { var me = document.currentScript && document.currentScript.src; if (me) css = me.replace(/offrir\.js(\?.*)?$/, 'offrir.css'); }
  R.innerHTML = '<link rel="stylesheet" href="' + css + '">';
  R.appendChild(tpl.content.cloneNode(true));
  var root = R.querySelector('.root');
  root.style.visibility = 'hidden';
  var lk = R.querySelector('link');
  var montrer = function () { root.style.visibility = ''; };
  lk.addEventListener('load', montrer); lk.addEventListener('error', montrer); setTimeout(montrer, 2500);

  function mode() { host.setAttribute('data-mode', document.documentElement.classList.contains('white-mode') ? 'light' : 'dark'); }
  mode();
  new MutationObserver(mode).observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });

  // ------------------------------------------------------------------ offres
  var P = {
    3: { lab: '3 mois', dur: '3 MOIS', price: '20,70 €' },
    6: { lab: '6 mois', dur: '6 MOIS', price: '41,40 €' },
    12: { lab: '1 an', dur: '1 AN', price: '69 €' }
  };
  var pack = 12;
  var q = new URLSearchParams(location.search).get('pack');
  if (P[q]) pack = +q;
  var $ = function (s) { return R.querySelector(s); };
  var setText = function (sel, v) { R.querySelectorAll(sel).forEach(function (e) { e.textContent = v; }); };

  function render() {
    R.querySelectorAll('.offer').forEach(function (o) {
      var on = +o.dataset.m === pack; o.classList.toggle('on', on); o.querySelector('input').checked = on;
    });
    var p = P[pack];
    $('[data-buy]').textContent = 'Offrir ' + p.lab + ' · ' + p.price;
    setText('[data-c=sticky]', p.lab + ' · ' + p.price);
    $('[data-card=hero] [data-c=dur]').textContent = p.dur;
    $('#phg-dur').value = String(pack);
    syncCard();
  }
  R.querySelectorAll('.offer input').forEach(function (i) { i.addEventListener('change', function () { pack = +i.value; render(); }); });

  function syncCard() {
    var to = ($('#phg-to').value || '').trim() || '…';
    var from = ($('#phg-from').value || '').trim() || '…';
    var msg = ($('#phg-msg').value || '').trim();
    var d = P[$('#phg-dur').value] || P[12];
    setText('[data-c=to]', to); setText('[data-c=from]', from);
    var card = $('#phg-print');
    card.querySelector('[data-c=dur]').textContent = d.dur;
    var m = card.querySelector('[data-c=msg]'); m.textContent = msg; m.style.display = msg ? '' : 'none';
  }
  ['#phg-to', '#phg-from', '#phg-msg'].forEach(function (s) { $(s).addEventListener('input', syncCard); });
  $('#phg-dur').addEventListener('change', function (e) { pack = +e.target.value; render(); });
  $('[data-print]').addEventListener('click', function () { try { window.print(); } catch (e) { /* rien */ } });

  // ------------------------------------------------------------------ fenêtre cadeau de Ghost (Portal)
  var GIFT_CSS =
    '.gh-portal-gift-checkout-left{background:#0f0f0f!important;min-width:0!important;max-width:100%}' +
    '.gh-portal-gift-checkout-subtitle,.gh-portal-gift-checkout-label{color:#a3a3a3!important}' +
    '.gh-portal-gift-duration-switch{background:#1a1a1a!important;max-width:100%}' +
    '.gh-portal-gift-duration-switch .gh-portal-btn{white-space:normal!important;flex:1 1 0!important;min-width:0!important;height:auto!important;' +
      'min-height:40px;padding:8px 10px!important;line-height:1.25!important;justify-content:center;text-align:center}' +
    '.gh-portal-gift-duration-switch .gh-portal-btn.active{background:#00f170!important;color:#04120a!important}' +
    '.gh-portal-gift-checkout-tier-item{background:#151515!important;border-color:#2a2a2a!important;color:#ebebeb!important}' +
    '.gh-portal-gift-checkout-tier-name,.gh-portal-gift-checkout-tier-price{color:#fff!important}' +
    '.gh-portal-gift-checkout-tier-description{color:#a3a3a3!important}' +
    '.gh-portal-gift-checkout-tier-item span{color:#d6d6d6}' +
    '.gh-portal-gift-checkout-tier-item svg path{stroke:#00f170!important}' +
    '.gh-portal-gift-checkout-cta-wrapper{background:linear-gradient(0deg,#0f0f0f 78%,rgba(15,15,15,0) 100%)!important}' +
    '@media (max-width:860px){.gh-portal-gift-checkout{grid-template-columns:minmax(0,1fr)!important}}';
  function habillerPortal() {
    try {
      var f = document.querySelector('iframe[title="portal-popup"]');
      var d = f && f.contentDocument;
      if (!d || !d.head || d.getElementById('ph-gift-fix')) return;
      var s = d.createElement('style'); s.id = 'ph-gift-fix'; s.textContent = GIFT_CSS; d.head.appendChild(s);
    } catch (e) { /* jamais bloquant */ }
  }
  new MutationObserver(habillerPortal).observe(document.body, { childList: true, subtree: true });
  setInterval(habillerPortal, 800);

  function openGift(btn) {
    var label = P[pack].lab;
    if (!/(^|\.)posthumain\.com$/.test(location.hostname)) { location.href = 'https://posthumain.com/offrir/?pack=' + pack; return; }
    btn.setAttribute('aria-busy', 'true'); var old = btn.textContent; btn.textContent = 'Ouverture…';
    location.hash = '#/portal/gift';
    var n = 0, t = setInterval(function () {
      n++;
      try {
        habillerPortal();
        var f = document.querySelector('iframe[title="portal-popup"]'), d = f && f.contentDocument;
        var b = d && Array.prototype.find.call(d.querySelectorAll('button'), function (x) { return x.textContent.trim() === label; });
        if (b) { b.click(); done(); }
      } catch (e) { /* rien */ }
      if (n > 40) done();
    }, 150);
    function done() { clearInterval(t); btn.removeAttribute('aria-busy'); btn.textContent = old; }
  }
  $('[data-buy]').addEventListener('click', function (e) { openGift(e.currentTarget); });

  // ------------------------------------------------------------------ barre mobile + retour au bloc d'offres
  var sticky = $('#phg-sticky');
  new IntersectionObserver(function (es) {
    es.forEach(function (en) { sticky.classList.toggle('show', !en.isIntersecting && en.boundingClientRect.top < 0); });
  }).observe($('[data-buy]'));
  R.querySelectorAll('[data-top]').forEach(function (a) {
    a.addEventListener('click', function (e) { e.preventDefault(); $('#phg-offres').scrollIntoView({ behavior: 'smooth' }); });
  });

  render();
})();
