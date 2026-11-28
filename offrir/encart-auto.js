/* Posthumain — insertion automatique de l'encart « Offrez Posthumain » dans les articles (web uniquement).
   Comme un plugin de publicité : l'encart (offrir/encart.html, source unique mail + web) est placé entre
   deux paragraphes de texte, jamais ailleurs. Règles voulues par Jonathan (28/11/2026) :
     - articles gratuits seulement : jamais sur un premium ni un actu premium (tags premium / actu-premium,
       ou présence d'un paywall dans la page) ; jamais sur une page ;
     - après le sommaire (« Dans cet article : » + sa liste), et au plus tôt après le 3e paragraphe qui le suit
       (MIN_PARAGRAPHES) ;
     - entre DEUX paragraphes de texte : jamais à côté d'une image, d'un graphique, d'un titre ou sous-titre,
       d'un autre encart (cartes Ghost, blocs HTML), ni dans ou près des sources (arrêt au premier <hr>
       ou au paragraphe « Sources ») ;
     - pas de place qui respecte tout ça → pas d'encart (jamais de placement forcé).
   L'encart est rendu dans un Shadow DOM : le mode clair du thème (html.white-mode body * { … !important })
   ne peut pas le casser. Placé loin sous la ligne de flottaison : pas d'effet sur le CLS mesuré au chargement.
   Chargement : <script src="https://cdn.jsdelivr.net/gh/trustmedias/posthumain-ghost-assets@<COMMIT>/offrir/encart-auto.js" defer></script>
   (Code injection de l'article pour un essai, ou Code injection du site pour tous les articles). */
(function () {
  'use strict';
  var MIN_PARAGRAPHES = 3;   // 🎛️ paragraphes de texte au moins entre le sommaire et l'encart
  var UTM = 'utm_source=posthumain&utm_medium=encart_article&utm_campaign=offrir_noel';

  function go() {
    var B = document.body && document.body.classList;
    if (!B || !B.contains('post-template')) return;
    if (B.contains('tag-premium') || B.contains('tag-actu-premium')) return;
    if (document.getElementById('ph-offrir-encart')) return;
    var c = document.querySelector('.gh-content');
    if (!c || c.querySelector('.gh-post-upgrade-cta,[data-ph-teaser-full],[data-ph-teaser-cut],.kg-gated-block')) return;

    var kids = Array.prototype.slice.call(c.children);
    var txt = function (e) { return (e.textContent || '').replace(/\s+/g, ' ').trim(); };
    var estTexte = function (e) {
      if (!e || e.tagName !== 'P' || e.className) return false;
      if (e.querySelector('img,picture,video,iframe,svg,figure,table,script,style')) return false;
      var t = txt(e);
      return t.length >= 60 && !/:\s*$/.test(t);
    };

    // départ : juste après la liste du sommaire (« Dans cet article : » + UL/OL)
    var debut = 0;
    for (var i = 0; i < kids.length - 1; i++) {
      if (kids[i].tagName === 'P' && /^dans cet article/i.test(txt(kids[i])) && /^(UL|OL)$/.test(kids[i + 1].tagName)) { debut = i + 2; break; }
    }
    // arrêt : premier séparateur ou début des sources
    var fin = kids.length;
    for (var j = debut; j < kids.length; j++) {
      var k = kids[j];
      if (k.tagName === 'HR' || (/^(P|H2|H3|H4)$/.test(k.tagName) && /^sources\b/i.test(txt(k)))) { fin = j; break; }
    }

    var vus = 0, apres = null;
    for (var n = debut; n < fin - 1; n++) {
      if (!estTexte(kids[n])) continue;
      vus++;
      if (vus >= MIN_PARAGRAPHES && estTexte(kids[n + 1])) { apres = kids[n]; break; }
    }
    if (!apres) return;

    var ici = (document.currentScript && document.currentScript.src) || SRC;
    var url = ici.replace(/encart-auto\.js(\?.*)?$/, 'encart.html');
    fetch(url).then(function (r) { return r.ok ? r.text() : ''; }).then(function (html) {
      if (!html || document.getElementById('ph-offrir-encart') || !apres.parentNode) return;
      html = html.replace(/<!--[\s\S]*?-->/g, '').trim();
      var host = document.createElement('div');
      host.id = 'ph-offrir-encart';
      host.setAttribute('data-ph-encart', 'offrir');
      host.style.cssText = 'display:block;margin:8px 0;background:transparent';
      var R = host.attachShadow({ mode: 'open' });
      R.innerHTML = '<style>:host{all:initial;display:block}a{-webkit-tap-highlight-color:transparent}</style>' + html;
      Array.prototype.forEach.call(R.querySelectorAll('a[href*="posthumain.com/offrir"]'), function (a) {
        a.href = a.href + (a.href.indexOf('?') < 0 ? '?' : '&') + UTM;
      });
      apres.parentNode.insertBefore(host, apres.nextSibling);
    }).catch(function () { /* jamais bloquant */ });
  }
  var SRC = (document.currentScript && document.currentScript.src) || '';
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', go); else go();
})();
