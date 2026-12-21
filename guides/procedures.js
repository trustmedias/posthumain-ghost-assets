/* =============================================================================
 * POSTHUMAIN — guides/procedures.js : les procédures des guides, mises en forme sur le site (21/12/2026, demande de Jonathan)
 * -----------------------------------------------------------------------------
 * « Quand c'est que du texte pour un guide, c'est dur. Il faut que les gens voient : ah tiens, une procédure, et qu'ils puissent la
 * suivre facilement, avec des pastilles, comme dans les PDF de procédures des journalistes. Un truc simple, pas du HTML partout,
 * et sans casser la mise en page des mails. »
 *
 * RIEN N'EST CHANGÉ DANS LES ARTICLES. Une procédure s'écrit avec de simples intertitres : « Étape 1 : Faites ceci », « Étape 2 : … »
 * (des <h3>, numérotés dans l'ordre à partir de 1 ; convention donnée à l'Usine par le nœud n8n « Guide pratique — consignes »).
 * Dans le mail, dans le RSS et sans JavaScript, c'est un texte normal. Sur le site, ce script reconnaît la suite d'étapes et la met en
 * forme : pastille numérotée, « Étape 2 sur 6 », bouton « Marquer comme faite » (gardé dans le navigateur du lecteur, rien n'est
 * envoyé), et petites pastilles pour les listes numérotées d'une étape.
 * Sans danger par construction : au moindre doute, il ne touche à rien.
 *   - articles publiés à partir de DEPUIS seulement (les anciens ne changent pas ; ?guide=procedures pour essayer sur l'un d'eux) ;
 *   - seulement une vraie suite : au moins MINI intertitres « Étape N » de même niveau, enfants directs du contenu, numérotés 1, 2, 3… ;
 *   - une étape n'est mise en forme que SOUS l'écran du lecteur, ou au-dessus avec la page recalée d'autant (Core Web Vitals : rien ne
 *     saute devant lui) ; l'étape qu'il a sous les yeux en arrivant reste en texte simple ;
 *   - derrière un paywall, les étapes ne sont pas dans la page : rien à mettre en forme, et le total « sur N » n'est pas affiché.
 * Chargement : <script src="https://cdn.jsdelivr.net/gh/trustmedias/posthumain-ghost-assets@<COMMIT>/guides/procedures.js" defer></script>
 * ========================================================================== */
(function () {
  'use strict';
  try {
    if (window.__phGuides) return; window.__phGuides = 1;
    var d = document, w = window;
    var DEPUIS = '2026-12-21';   // 🎛️ premier jour de publication concerné
    var MINI = 2;                // 🎛️ une « procédure » a au moins deux étapes
    var RX = /^\s*[ÉEée]tape\s+(\d{1,2})\s*(?:[:.\u2013\u2014-]\s*|\s+)(?=\S)/i;
    var CLE = 'ph-guide';

    var CSS = [
      // En-tête d'étape : l'intertitre lui-même (son id et ses ancres restent), devenu une carte à pastille. Angles carrés (charte du site).
      '.gh-content>.ph-etape{display:flex;align-items:flex-start;gap:14px;padding:14px 16px;border:1px solid rgba(0,255,119,.34);border-left:3px solid #00ff77;background:rgba(0,255,119,.06);scroll-margin-top:90px}',
      '.ph-etape .ph-et-n{flex:0 0 auto;width:40px;height:40px;display:flex;align-items:center;justify-content:center;background:#00ff77;color:#060606;-webkit-text-fill-color:#060606;font-size:20px;line-height:1;font-weight:700}',
      '.ph-etape .ph-et-x{flex:1 1 auto;min-width:0}',
      '.ph-etape .ph-et-k{display:block;font-size:11px;line-height:1.2;letter-spacing:.14em;text-transform:uppercase;font-weight:400;color:#00ff77;margin:1px 0 5px}',
      '.ph-etape .ph-et-t{display:block;font-size:.88em;line-height:1.3}',
      // Étape faite : la pastille se vide et porte une coche, le titre s'efface un peu. Aucune hauteur ne change.
      '.ph-etape.ph-fait{background:transparent;border-left-color:rgba(0,255,119,.34)}',
      '.ph-etape.ph-fait .ph-et-n{background:transparent;color:#00ff77;-webkit-text-fill-color:#00ff77;box-shadow:inset 0 0 0 2px #00ff77}',
      '.ph-etape.ph-fait .ph-et-t{opacity:.6}',
      // Bouton de fin d'étape (un <div>, pas un <p> : les encarts du site comptent les paragraphes)
      '.gh-content>.ph-et-fin{margin-top:18px}',
      // Le thème impose à tout <button> un fond vert plein (!important) : ici, un bouton discret, à case à cocher.
      '.gh-content .ph-et-fin button{font:inherit;font-size:13px!important;line-height:1.2;font-weight:400;text-transform:none;letter-spacing:0;background:transparent!important;color:#cfcfcf!important;-webkit-text-fill-color:#cfcfcf;border:1px solid rgba(0,255,119,.38);box-shadow:none;padding:8px 12px 8px 10px;cursor:pointer;display:inline-flex;align-items:center;gap:9px;text-align:left;-webkit-appearance:none;appearance:none}',
      '.ph-et-fin button::before{content:"";flex:0 0 auto;display:block;width:14px;height:14px;overflow:hidden;box-sizing:border-box;border:1px solid #00ff77;font-size:11px;line-height:14px}',
      '.gh-content .ph-et-fin button:hover{border-color:#00ff77;color:#fff!important;-webkit-text-fill-color:#fff}',
      '.gh-content .ph-et-fin button[aria-pressed="true"]{color:#00ff77!important;-webkit-text-fill-color:#00ff77}',
      '.ph-et-fin button[aria-pressed="true"]::before{content:"\\2713";border:0;background:#00ff77;color:#060606;-webkit-text-fill-color:#060606;font-size:11px;line-height:14px;text-align:center;font-weight:700}',
      // Liste numérotée d'une étape : petites pastilles
      '.gh-content>ol.ph-et-ol{list-style:none;padding-left:0;counter-reset:phet}',
      'ol.ph-et-ol>li{counter-increment:phet;position:relative;padding-left:38px}',
      'ol.ph-et-ol>li::before{content:counter(phet);position:absolute;left:0;top:.12em;width:24px;height:24px;box-sizing:border-box;border:1px solid #00ff77;color:#00ff77;font-size:13px;line-height:22px;text-align:center;font-weight:700}',
      // Mode clair du site (html.white-mode force « body * { fond blanc ; texte noir !important } ») : versions claires, plus spécifiques.
      'html.white-mode body .gh-content>.ph-etape{background:#eef8f2!important;border-color:rgba(0,112,60,.32)!important;border-left-color:#00703c!important}',
      'html.white-mode body .ph-etape .ph-et-x,html.white-mode body .ph-etape .ph-et-t,html.white-mode body .ph-etape .ph-et-t *{background:transparent!important}',
      'html.white-mode body .ph-etape .ph-et-n{background:#00703c!important;color:#fff!important;-webkit-text-fill-color:#fff!important}',
      'html.white-mode body .ph-etape .ph-et-k{background:transparent!important;color:#00703c!important;-webkit-text-fill-color:#00703c!important}',
      'html.white-mode body .gh-content>.ph-etape.ph-fait{background:#fff!important}',
      'html.white-mode body .ph-etape.ph-fait .ph-et-n{background:#fff!important;color:#00703c!important;-webkit-text-fill-color:#00703c!important;box-shadow:inset 0 0 0 2px #00703c}',
      'html.white-mode body .gh-content .ph-et-fin button{background:#fff!important;color:#333!important;-webkit-text-fill-color:#333!important;border-color:rgba(0,112,60,.45)!important}',
      'html.white-mode body .gh-content .ph-et-fin button[aria-pressed="true"]{color:#00703c!important;-webkit-text-fill-color:#00703c!important}',
      'html.white-mode body .ph-et-fin button::before{border-color:#00703c}',
      'html.white-mode body .ph-et-fin button[aria-pressed="true"]::before{background:#00703c;color:#fff;-webkit-text-fill-color:#fff}',
      'html.white-mode body ol.ph-et-ol>li::before{border-color:#00703c;color:#00703c}',
      '@media(max-width:480px){.gh-content>.ph-etape{gap:12px;padding:12px 13px}.ph-etape .ph-et-n{width:36px;height:36px;font-size:18px}}',
      '@media print{.ph-et-fin{display:none}}'
    ].join('');
    function style() { if (d.getElementById('ph-guides-style')) return; var s = d.createElement('style'); s.id = 'ph-guides-style'; s.textContent = CSS; d.head.appendChild(s); }

    // ---------- Mémoire du lecteur (son navigateur seulement) ----------
    function lire() { try { return JSON.parse(w.localStorage.getItem(CLE) || '{}') || {}; } catch (_) { return {}; } }
    function ecrire(o) { try { w.localStorage.setItem(CLE, JSON.stringify(o)); } catch (_) { /* navigation privée : la coche tient le temps de la page */ } }
    var PAGE = w.location.pathname;
    function faites(g) { var o = lire(); return (o[PAGE] && o[PAGE][g]) || []; }
    function noter(g, n, oui) {
      var o = lire(), p = o[PAGE] || (o[PAGE] = {}), l = (p[g] || []).filter(function (x) { return x !== n; });
      if (oui) l.push(n);
      if (l.length) p[g] = l; else delete p[g];
      if (!Object.keys(p).length) delete o[PAGE];
      var k = Object.keys(o); if (k.length > 40) delete o[k[0]];   // jamais plus de 40 articles en mémoire
      ecrire(o);
    }

    // ---------- 1. Reconnaître les procédures ----------
    // Une procédure = des intertitres de même niveau, enfants directs du contenu, « Étape 1 », « Étape 2 »… dans l'ordre.
    function procedures(c) {
      var out = [], cur = null, kids = c.children, i, e, m;
      for (i = 0; i < kids.length; i++) {
        e = kids[i];
        if (!/^H[234]$/.test(e.tagName)) continue;
        m = RX.exec(e.textContent || '');
        var n = m ? parseInt(m[1], 10) : 0;
        if (cur && n === cur.pas.length + 1 && e.tagName === cur.tag) { cur.pas.push(e); continue; }
        if (cur && cur.pas.length >= MINI) out.push(cur);
        cur = (n === 1) ? { tag: e.tagName, pas: [e] } : null;
      }
      if (cur && cur.pas.length >= MINI) out.push(cur);
      return out;
    }
    // Fin d'une étape : dernier bloc avant le prochain intertitre de niveau égal ou supérieur, un trait, le paywall ou les sources.
    function corps(h) {
      var niv = parseInt(h.tagName.slice(1), 10), l = [], e = h.nextElementSibling;
      while (e) {
        if (/^H[1-6]$/.test(e.tagName) && parseInt(e.tagName.slice(1), 10) <= niv) break;
        if (e.tagName === 'HR' || e.tagName === 'DETAILS' || e.tagName === 'ASIDE' || e.tagName === 'SECTION' || e.tagName === 'FOOTER') break;
        if (e.querySelector && e.querySelector('li[id^="source-"]')) break;
        if (e.tagName === 'P' && /^\s*sources?\s+principales?\s*:?\s*$/i.test(e.textContent || '')) break;
        if (e.classList && (e.classList.contains('gh-post-upgrade-cta') || e.classList.contains('ph-sources'))) break;
        l.push(e); e = e.nextElementSibling;
      }
      return l;
    }

    // ---------- 2. Mettre une étape en forme ----------
    function poser(h, g, n, total) {
      if (h.classList.contains('ph-etape')) return;
      // « Étape N : » doit tenir dans le premier morceau de texte de l'intertitre ; sinon on ne touche à rien.
      var t = h.firstChild; while (t && t.nodeType !== 3 && t.firstChild) t = t.firstChild;
      if (!t || t.nodeType !== 3) return;
      var m = RX.exec(t.nodeValue || ''); if (!m) return;
      var bloc = corps(h);
      t.nodeValue = t.nodeValue.slice(m[0].length);
      var pas = d.createElement('span'); pas.className = 'ph-et-n'; pas.setAttribute('aria-hidden', 'true'); pas.textContent = String(n);
      var x = d.createElement('span'); x.className = 'ph-et-x';
      var k = d.createElement('span'); k.className = 'ph-et-k'; k.textContent = 'Étape ' + n + (total ? ' sur ' + total : '');
      var ti = d.createElement('span'); ti.className = 'ph-et-t';
      while (h.firstChild) ti.appendChild(h.firstChild);
      x.appendChild(k); x.appendChild(ti); h.appendChild(pas); h.appendChild(x);
      h.classList.add('ph-etape'); h.setAttribute('data-ph-etape', g + ':' + n);
      bloc.forEach(function (e) { if (e.tagName === 'OL' && !e.querySelector('li[id^="source-"]')) e.classList.add('ph-et-ol'); });
      var fin = d.createElement('div'); fin.className = 'ph-et-fin';
      fin.innerHTML = '<button type="button" data-ph-etape-fait="' + g + ':' + n + '" aria-pressed="false"></button>';
      var apres = bloc.length ? bloc[bloc.length - 1] : h;
      apres.parentNode.insertBefore(fin, apres.nextSibling);
      etat(h, fin.firstChild, faites(g).indexOf(n) >= 0);
    }
    function etat(h, b, oui) {
      h.classList.toggle('ph-fait', !!oui);
      var p = h.querySelector('.ph-et-n'), n = (h.getAttribute('data-ph-etape') || ':').split(':')[1];
      if (p) p.textContent = oui ? '✓' : n;
      if (b) { b.setAttribute('aria-pressed', oui ? 'true' : 'false'); b.textContent = oui ? 'Étape ' + n + ' faite' : 'Marquer l’étape ' + n + ' comme faite'; }
    }
    function clic(e) {
      try {
        var b = e.target && e.target.closest ? e.target.closest('[data-ph-etape-fait]') : null; if (!b) return;
        var id = b.getAttribute('data-ph-etape-fait'), h = d.querySelector('[data-ph-etape="' + id + '"]'); if (!h) return;
        var oui = b.getAttribute('aria-pressed') !== 'true', p = id.split(':');
        etat(h, b, oui); noter(p[0], parseInt(p[1], 10), oui);
      } catch (_) { /* jamais d'erreur sur un clic du lecteur */ }
    }

    // ---------- 3. Quand : jamais sous les yeux du lecteur ----------
    function passer() {
      var B = d.body && d.body.classList; if (!B || !B.contains('post-template')) return;
      var c = d.querySelector('.gh-content'); if (!c) return;
      var forcer = /[?&]guide=procedures\b/.test(w.location.search), mt = d.querySelector('meta[property="article:published_time"]');
      if (!forcer && mt && mt.content && String(mt.content).slice(0, 10) < DEPUIS) return;
      var P = procedures(c); if (!P.length) return;
      style();
      var mur = !!d.querySelector('.gh-post-upgrade-cta'), attente = [];
      P.forEach(function (p, gi) {
        p.pas.forEach(function (h, k) {
          var total = mur ? 0 : p.pas.length, g = 'p' + gi, n = k + 1;
          var r = h.getBoundingClientRect(), bl = corps(h), bas = bl.length ? bl[bl.length - 1].getBoundingClientRect().bottom : r.bottom;
          if (r.top > w.innerHeight + 40) poser(h, g, n, total);                       // sous l'écran : tout de suite
          else if (bas < -40) recale(function () { poser(h, g, n, total); });           // au-dessus : on recale la page d'autant
          else attente.push({ h: h, g: g, n: n, total: total });                       // sous ses yeux : plus tard, quand il l'aura quittée
        });
      });
      if (attente.length) plusTard(attente);
    }
    // Mise en forme au-dessus de l'écran : le premier bloc visible ne doit pas bouger (les navigateurs sans ancrage du défilement, Safari).
    function recale(fn) {
      var c = d.querySelector('.gh-content'), ref = null, i, k = c ? c.children : [];
      for (i = 0; i < k.length; i++) { if (k[i].getBoundingClientRect().bottom > 0) { ref = k[i]; break; } }
      var y0 = ref ? ref.getBoundingClientRect().top : 0;
      fn();
      if (ref) { var dy = ref.getBoundingClientRect().top - y0; if (Math.abs(dy) >= 1) w.scrollBy(0, dy); }
    }
    function plusTard(l) {
      var t = null;
      function voir() {
        t = null;
        l = l.filter(function (o) {
          if (!o.h.isConnected) return false;
          var r = o.h.getBoundingClientRect(), bl = corps(o.h), bas = bl.length ? bl[bl.length - 1].getBoundingClientRect().bottom : r.bottom;
          if (r.top > w.innerHeight + 40) { poser(o.h, o.g, o.n, o.total); return false; }
          if (bas < -40) { recale(function () { poser(o.h, o.g, o.n, o.total); }); return false; }
          return true;
        });
        if (!l.length) w.removeEventListener('scroll', sur);
      }
      function sur() { if (!t) t = setTimeout(voir, 250); }
      w.addEventListener('scroll', sur, { passive: true });
    }
    function essayer() { try { passer(); } catch (_) { /* l'article reste comme avant */ } }
    function quand() {
      var nav = (w.performance && performance.getEntriesByType && performance.getEntriesByType('navigation')[0]) || {};
      var h = w.location.hash || '', tard = (h.length > 1 && h.indexOf('#/') !== 0) || (nav.type && nav.type !== 'navigate');
      if (!tard) return essayer();
      var apres = function () { setTimeout(essayer, 400); };   // ancre, page rechargée, retour arrière : le navigateur place d'abord le lecteur
      if (d.readyState === 'complete') apres(); else w.addEventListener('load', apres);
    }
    function go() { quand(); d.addEventListener('click', clic); }
    if (d.readyState === 'loading') d.addEventListener('DOMContentLoaded', go); else go();
  } catch (_) { /* au moindre problème, la page reste comme avant */ }
})();
