/* Posthumain — encarts automatiques des articles gratuits (web), placés comme le fait un plugin de publicité.
   Deux encarts, chacun entre DEUX paragraphes de texte, jamais ailleurs :
     1. « Offrez Posthumain » (offrir/encart.html), jusqu'à Noël (CADEAU_JUSQUAU) ;
     2. « Interview » (encarts/interview.html) : une de nos dernières interviews de chercheurs — photo validée par la journaliste dans
        le Writinglab, nom, fonction, citation mot pour mot — avec un bouton vers l'enquête PREMIUM où elle se trouve. La liste vient
        de la fonction Supabase wl-portrait, qui ne renvoie que des articles publiés et réservés aux abonnés : jamais un article gratuit.
        Abonné payant : le titre devient « Vous avez peut-être manqué cette interview » (il ne rate rien, mais ne l'a peut-être pas vue).
   Règles de placement (Jonathan, 28/11/2026) :
     - articles gratuits seulement : jamais sur un premium ni un actu premium, jamais sur une page ;
     - après le sommaire (« Dans cet article : » + sa liste), au plus tôt après le 3e paragraphe qui le suit (MIN_PARAGRAPHES) ;
     - jamais à côté d'une image, d'un graphique, d'un titre, d'un autre encart, ni dans ou près des sources ;
     - les deux encarts ne se touchent jamais : au moins ECART paragraphes de texte entre eux ;
     - pas de place qui respecte tout ça → pas d'encart (jamais de placement forcé). Un seul emplacement : l'encart cadeau le prend.
   Chaque encart est rendu dans un Shadow DOM (le mode clair du thème ne peut pas le casser), loin sous la ligne de flottaison (CLS intact).
   Chargement : <script src="https://cdn.jsdelivr.net/gh/trustmedias/posthumain-ghost-assets@<COMMIT>/encarts/articles.js" defer></script> */
(function () {
  'use strict';
  var MIN_PARAGRAPHES = 3;            // 🎛️ paragraphes de texte au moins entre le sommaire et le premier encart
  var ECART = 5;                      // 🎛️ paragraphes de texte au moins entre deux encarts
  var CADEAU_JUSQUAU = '2026-12-26';  // 🎛️ l'encart « Offrez Posthumain pour Noël » s'arrête tout seul ce jour-là
  var INTERVIEWS = 'https://jfmzhndapfmvdhphuwfm.supabase.co/functions/v1/wl-portrait';
  var SRC = (document.currentScript && document.currentScript.src) || '';
  var BASE = SRC.replace(/encarts\/articles\.js(\?.*)?$/, '');
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var texte = function (u) { return fetch(u).then(function (r) { return r.ok ? r.text() : ''; }).catch(function () { return ''; }); };
  var sansCommentaires = function (h) { return String(h || '').replace(/<!--[\s\S]*?-->/g, '').trim(); };

  // Emplacements possibles : après un paragraphe de texte suivi d'un autre paragraphe de texte.
  function emplacements(c) {
    var kids = Array.prototype.slice.call(c.children);
    var txt = function (e) { return (e.textContent || '').replace(/\s+/g, ' ').trim(); };
    var estTexte = function (e) {
      if (!e || e.tagName !== 'P' || e.className) return false;
      if (e.querySelector('img,picture,video,iframe,svg,figure,table,script,style')) return false;
      var t = txt(e); return t.length >= 60 && !/:\s*$/.test(t);
    };
    var debut = 0, fin = kids.length, i, k;
    for (i = 0; i < kids.length - 1; i++) if (kids[i].tagName === 'P' && /^dans cet article/i.test(txt(kids[i])) && /^(UL|OL)$/.test(kids[i + 1].tagName)) { debut = i + 2; break; }
    for (i = debut; i < kids.length; i++) { k = kids[i]; if (k.tagName === 'HR' || (/^(P|H2|H3|H4)$/.test(k.tagName) && /^sources\b/i.test(txt(k)))) { fin = i; break; } }
    var vus = 0, out = [];
    for (i = debut; i < fin - 1; i++) { if (!estTexte(kids[i])) continue; vus++; if (vus >= MIN_PARAGRAPHES && estTexte(kids[i + 1])) out.push({ apres: kids[i], rang: vus }); }
    return out;
  }
  function poser(apres, id, html) {
    if (!html || !apres || !apres.parentNode || document.getElementById(id)) return null;
    var host = document.createElement('div');
    host.id = id; host.setAttribute('data-ph-encart', id.replace(/^ph-encart-/, ''));
    host.style.cssText = 'display:block;margin:8px 0;background:transparent';
    var R = host.attachShadow({ mode: 'open' });
    R.innerHTML = '<style>:host{all:initial;display:block}a{-webkit-tap-highlight-color:transparent}</style>' + html;
    apres.parentNode.insertBefore(host, apres.nextSibling);
    return R;
  }
  function suivre(R, utm) {
    Array.prototype.forEach.call(R.querySelectorAll('a[href^="https://posthumain.com/"],a[href^="https://www.posthumain.com/"]'), function (a) {
      if (a.href.indexOf('utm_') < 0) a.href = a.href + (a.href.indexOf('?') < 0 ? '?' : '&') + utm;
    });
  }
  // Interview du jour pour cet article : jamais celle de la page en cours ; tourne selon le jour et l'article.
  function choisir(liste) {
    var ici = location.pathname.replace(/\/+$/, '');
    var l = (liste || []).filter(function (e) { try { return e && e.photo && e.citation && e.nom && new URL(e.url).pathname.replace(/\/+$/, '') !== ici; } catch (er) { return false; } });
    if (!l.length) return null;
    var h = 0, s = ici + '|' + Math.floor(Date.now() / 864e5), i; for (i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
    return l[h % l.length];
  }
  function go() {
    var B = document.body && document.body.classList;
    if (!B || !B.contains('post-template') || B.contains('tag-premium') || B.contains('tag-actu-premium')) return;
    var c = document.querySelector('.gh-content');
    if (!c || c.querySelector('.gh-post-upgrade-cta,[data-ph-teaser-full],[data-ph-teaser-cut],.kg-gated-block')) return;
    if (document.getElementById('ph-offrir-encart') || document.getElementById('ph-encart-cadeau') || document.getElementById('ph-encart-interview')) return;
    var places = emplacements(c); if (!places.length) return;
    var cadeau = new Date().toISOString().slice(0, 10) < CADEAU_JUSQUAU;
    var p1 = places[0], p2 = null, i;
    for (i = 1; i < places.length; i++) if (places[i].rang >= p1.rang + ECART) { p2 = places[i]; break; }
    var pCadeau = cadeau ? p1 : null, pInterview = cadeau ? p2 : p1;

    if (pCadeau) texte(BASE + 'offrir/encart.html').then(function (h) {
      var R = poser(pCadeau.apres, 'ph-encart-cadeau', sansCommentaires(h));
      if (R) suivre(R, 'utm_source=posthumain&utm_medium=encart_article&utm_campaign=offrir_noel');
    });
    if (pInterview) Promise.all([
      fetch(INTERVIEWS).then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; }),
      texte(BASE + 'encarts/interview.html'),
      fetch('/members/api/member/', { credentials: 'same-origin' }).then(function (r) { return r.status === 200 ? r.json() : null; }).catch(function () { return null; })
    ]).then(function (v) {
      var e = choisir(v[0] && v[0].encarts), gabarit = sansCommentaires(v[1]), payant = !!(v[2] && v[2].paid);
      if (!e || !gabarit) return;
      var champs = { BANDEAU: payant ? 'Vous avez peut-être manqué cette interview' : 'Ce que vous ratez sans l’abonnement premium',
        PIED: payant ? 'Incluse dans votre abonnement premium.' : 'Nos interviews de chercheurs sont réservées aux abonnés premium.',
        URL: e.url, PHOTO: e.photo, NOM: e.nom, FONCTION: e.fonction || '', CITATION: e.citation, TITRE: e.titre || '' };
      var html = gabarit.replace(/\{\{([A-Z]+)\}\}/g, function (m, k) { return champs[k] == null ? '' : esc(champs[k]); });
      var R = poser(pInterview.apres, 'ph-encart-interview', html);
      if (R) suivre(R, 'utm_source=posthumain&utm_medium=encart_interview&utm_campaign=interviews');
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', go); else go();
})();
