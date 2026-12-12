/* =============================================================================
 * POSTHUMAIN — sources/repli.js : sources repliables sur les articles du site (11/12/2026, idée de Jonathan)
 * -----------------------------------------------------------------------------
 * La liste des sources, interminable, cachait la fin de l'article et les commentaires. Elle est repliée par défaut ; un clic sur un
 * appel de note [N] l'ouvre, puis le navigateur saute à la source comme avant. Rien ne se referme tout seul : le lecteur referme
 * lui-même (barre, « Masquer les sources », ou « Reprendre la lecture » qui le ramène où il lisait, puis referme la liste).
 *
 * RIEN N'EST CHANGÉ DANS LES ARTICLES : ni l'Usine, ni Ghost, ni les mails, ni le Correcteur ne sont concernés. Le HTML servi garde
 * la liste entière et visible (moteurs de recherche, lecteurs sans JavaScript) ; ce script la replie dans la page du lecteur.
 * Sans danger par construction : au moindre doute, il ne touche à rien et la liste reste comme avant.
 *   - articles publiés à partir de DEPUIS seulement (les anciens ne changent pas) ;
 *   - seulement la liste standard : un <ol> enfant direct du contenu, avec des <li id="source-N"> ;
 *   - seulement si elle est entièrement SOUS l'écran au moment où le script passe (jamais de saut devant le lecteur : Core Web
 *     Vitals) ; arrivée sur une ancre, page rechargée ou retour arrière : on attend que le navigateur ait placé le lecteur ;
 *   - sources derrière un paywall : elles ne sont pas dans la page, rien à replier (paywall-sources.js propose l'abonnement) ;
 *   - article qui porte déjà sa propre liste repliable (carte <details class="ph-sources"> avec ses styles, l'édito du 11/12/2026) :
 *     rien à replier, le script lui apporte seulement ses gestes.
 * Chargement : <script src="https://cdn.jsdelivr.net/gh/trustmedias/posthumain-ghost-assets@<COMMIT>/sources/repli.js" defer></script>
 * Essai sur un ancien article : ajouter ?sources=repli à son adresse.
 * ========================================================================== */
(function () {
  'use strict';
  try {
    if (window.__phSources) return; window.__phSources = 1;
    var d = document, w = window;
    var DEPUIS = '2026-12-11';   // 🎛️ premier jour de publication concerné
    var MINI = 3;                // 🎛️ pas de repli pour une liste plus courte

    var CSS = [
      '.ph-sources{margin-top:18px}',
      '.ph-sources>summary{list-style:none;cursor:pointer;display:flex;align-items:center;gap:10px;padding:13px 16px;border:1px solid rgba(0,255,119,.38);border-radius:4px;font-size:15px;line-height:1.3;-webkit-user-select:none;user-select:none}',
      '.ph-sources>summary::-webkit-details-marker{display:none}',
      '.ph-sources>summary:hover{border-color:#00ff77}',
      '.ph-sources>summary i{font-style:normal;color:#00ff77;transition:transform .2s ease}',
      '.ph-sources[open]>summary i{transform:rotate(90deg)}',
      '.ph-sources>summary .ph-o,.ph-sources[open]>summary .ph-f{display:none}',
      '.ph-sources[open]>summary .ph-o{display:inline}',
      '.ph-sources>ol{margin-top:24px}',
      // Trait vert le long de la source visée : décollé du texte de 5 px (Jonathan, 11/12/2026 : il le touchait). Un pseudo-élément en
      // absolu, pas une ombre : une ombre colle forcément au bord du bloc. Aucune largeur ajoutée, rien ne bouge.
      '.ph-sources li{scroll-margin-top:90px;position:relative}',
      '.ph-sources li.ph-cible::before{content:"";position:absolute;left:-9px;top:0;bottom:0;border-left:4px solid #00ff77;animation:phsrc 2.4s ease-out forwards}',
      '@keyframes phsrc{0%,35%{opacity:1}100%{opacity:0}}',
      '.ph-sources button{font:inherit;font-size:13px;line-height:1.2;background:none;color:inherit;border:1px solid rgba(0,255,119,.38);border-radius:4px;padding:8px 12px;cursor:pointer}',
      '.ph-sources button:hover{border-color:#00ff77}',
      '.ph-sources .ph-retour{display:block;margin-top:10px}',
      '.ph-sources-fin{margin:22px 0 0;text-align:center}',
      'html.white-mode body .ph-sources>summary i{color:#00a34c!important}',
      '@media print{.ph-sources>summary,.ph-sources-fin,.ph-sources .ph-retour{display:none}}'
    ].join('');

    function boite(e) { return e && e.closest ? e.closest('details.ph-sources') : null; }
    function style() { if (d.getElementById('ph-sources-style')) return; var s = d.createElement('style'); s.id = 'ph-sources-style'; s.textContent = CSS; d.head.appendChild(s); }

    // ---------- 1. Replier la liste ----------
    function replier() {
      var B = d.body && d.body.classList;
      if (!B || !B.contains('post-template')) return false;
      var c = d.querySelector('.gh-content'); if (!c) return false;
      if (c.querySelector('details.ph-sources')) return false;                       // l'article porte déjà la sienne (avec ses styles)
      var forcer = /[?&]sources=repli\b/.test(w.location.search), m = d.querySelector('meta[property="article:published_time"]');
      if (!forcer && m && m.content && String(m.content).slice(0, 10) < DEPUIS) return false;
      var li = c.querySelector('ol > li[id^="source-"]'), ol = li && li.parentNode;
      if (!ol || ol.parentNode !== c) return false;                                  // pas la liste standard : on ne touche à rien
      var n = ol.querySelectorAll('li[id^="source-"]').length;
      if (n < MINI) return false;
      if (/^#source-/.test(w.location.hash)) return false;                           // le lecteur arrive sur une source : liste laissée ouverte
      if (ol.getBoundingClientRect().top <= w.innerHeight + 40) return false;        // dans l'écran ou au-dessus : rien ne doit sauter
      style();
      var det = d.createElement('details'); det.className = 'ph-sources';
      var sum = d.createElement('summary');
      sum.innerHTML = '<i>▸</i><span class="ph-f">Afficher les ' + n + ' sources</span><span class="ph-o">Masquer les sources</span>';
      det.appendChild(sum);
      ol.parentNode.insertBefore(det, ol); det.appendChild(ol);
      var fin = d.createElement('p'); fin.className = 'ph-sources-fin';
      fin.innerHTML = '<button type="button" data-ph-sources-fermer>▴ Masquer les sources</button>';
      det.appendChild(fin);
      return true;
    }

    // ---------- 2. Ouvrir au clic sur un appel de note, refermer à la demande ----------
    function montrer(cible, appel) {
      var b = boite(cible); if (!b) return false;
      if (!b.open) b.open = true;
      cible.classList.remove('ph-cible'); void cible.offsetWidth; cible.classList.add('ph-cible');
      if (appel) {
        // Un seul « Reprendre la lecture » à la fois (bug vu par Jonathan le 12/12/2026 : chaque clic sur un appel de note en laissait un de
        // plus, sous chaque source déjà visitée). Les anciens sont retirés AVANT de conduire le lecteur à la source : rien ne bouge sous ses yeux.
        [].forEach.call(b.querySelectorAll('.ph-retour'), function (x) { if (x.parentNode !== cible) { if (x.parentNode) x.parentNode._phAppel = null; x.parentNode.removeChild(x); } });
        cible._phAppel = appel;
        if (!cible.querySelector('.ph-retour')) {
          var r = d.createElement('button'); r.type = 'button'; r.className = 'ph-retour'; r.textContent = '↩ Reprendre la lecture';
          cible.appendChild(r);
        }
      }
      return true;
    }
    function clic(e) {
      try {
        var t = e.target; if (!t || !t.closest) return;
        var a = t.closest('a[href^="#source-"]');
        if (a) {
          // Source rangée dans la liste repliable : on l'ouvre et on y conduit le lecteur nous-mêmes, SANS écrire #source-N dans l'adresse.
          // Bug vu par Jonathan le 11/12/2026 : avec l'ancre dans l'adresse, recharger la page après être remonté renvoyait sur la source,
          // et sans le bouton « Reprendre la lecture ». Liste non repliable ou source absente (paywall) : comportement d'origine, intact.
          var c = d.getElementById(a.getAttribute('href').slice(1));
          if (c && montrer(c, a)) { e.preventDefault(); c.scrollIntoView({ block: 'start' }); }
          return;
        }
        var r = t.closest('.ph-retour');
        if (r) {
          var li = r.closest('li'), ap = li && li._phAppel, b = boite(r);
          if (ap && ap.scrollIntoView) ap.scrollIntoView({ block: 'center' });
          if (b) b.open = false;   // la liste est alors sous l'écran : rien ne bouge devant le lecteur
          if (li) li._phAppel = null;
          if (r.parentNode) r.parentNode.removeChild(r);   // le bouton a servi : il disparaît avec la liste refermée
          return;
        }
        var f = t.closest('[data-ph-sources-fermer]');
        if (f) { var bb = boite(f); if (bb) { bb.open = false; bb.scrollIntoView({ block: 'center' }); } }
      } catch (_) { /* jamais d'erreur sur un clic du lecteur */ }
    }
    function arrivee(ev) {
      try {
        if (!/^#source-[\w-]+$/.test(w.location.hash)) return;
        var nav = (w.performance && performance.getEntriesByType && performance.getEntriesByType('navigation')[0]) || {};
        if (!ev && nav.type && nav.type !== 'navigate') return;   // page rechargée ou retour arrière : on laisse le navigateur replacer le lecteur
        var c = d.getElementById(w.location.hash.slice(1));
        if (c && montrer(c, null)) c.scrollIntoView();
      } catch (_) { /* rien */ }
    }

    // Quand replier : tout de suite pour une arrivée normale en haut de page. Si le navigateur va déplacer le lecteur de lui-même (ancre
    // dans l'adresse : commentaires, source ; page rechargée ou retour arrière, dont il restaure la position), on attend qu'il l'ait fait,
    // puis la même règle s'applique : liste sous l'écran, sinon on n'y touche pas. Essai du 11/12/2026 : sans cette attente, une arrivée
    // sur l'ancre des commentaires repliait la liste AVANT le saut du navigateur (décalage mesuré 0,05).
    function essayer() { try { if (replier()) titre(); } catch (_) { /* la liste reste comme avant */ } }
    // La ligne « Sources principales » au-dessus de la liste fait doublon avec la barre « Afficher les N sources » (Jonathan, 12/12/2026).
    // Elle reste dans le HTML (mails, lecteurs sans JavaScript, outils qui lisent la carte des sources) ; sur le site, on la cache une fois
    // la liste repliée, seulement si elle est sous l'écran (rien ne bouge devant le lecteur). Impression : remise.
    function titre() {
      var c = d.querySelector('.gh-content'), b = c && c.querySelector('details.ph-sources'); if (!b || b.parentNode !== c) return;
      var p = b.previousElementSibling;
      while (p && w.getComputedStyle(p).display === 'none') p = p.previousElementSibling;
      if (!p || p.tagName !== 'P' || !/^\s*sources?\s+principales?\s*:?\s*$/i.test(p.textContent || '')) return;
      if (p.getBoundingClientRect().top <= w.innerHeight + 40) return;
      p.style.display = 'none'; p.setAttribute('data-ph-sources-titre', '');
    }
    function quand() {
      var nav = (w.performance && performance.getEntriesByType && performance.getEntriesByType('navigation')[0]) || {};
      var h = w.location.hash || '', tard = (h.length > 1 && h.indexOf('#/') !== 0) || (nav.type && nav.type !== 'navigate');
      if (!tard) return essayer();
      var apres = function () { setTimeout(essayer, 400); };
      if (d.readyState === 'complete') apres(); else w.addEventListener('load', apres);
    }
    function go() {
      try {
        var c = d.querySelector('.gh-content');
        if (c && c.querySelector('details.ph-sources')) { arrivee(); try { titre(); } catch (_) { /* rien */ } } else quand();   // liste déjà repliable dans l'article : seulement les gestes
      } catch (_) { /* la liste reste comme avant */ }
      d.addEventListener('click', clic);
      w.addEventListener('hashchange', arrivee);
      w.addEventListener('beforeprint', function () { try { var b = d.querySelector('details.ph-sources'); if (b) b.open = true; var t = d.querySelector('[data-ph-sources-titre]'); if (t) t.style.display = ''; } catch (_) { /* rien */ } });
    }
    if (d.readyState === 'loading') d.addEventListener('DOMContentLoaded', go); else go();
  } catch (_) { /* au moindre problème, la page reste comme avant */ }
})();
