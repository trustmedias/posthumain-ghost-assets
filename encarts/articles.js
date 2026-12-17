/* Posthumain — encarts automatiques des articles gratuits (web), placés comme le fait un plugin de publicité.
   Jusqu'à trois encarts, chacun entre DEUX paragraphes de texte, jamais ailleurs, dans cet ordre :
     1. « Interview » (encarts/interview.html) : une de nos dernières interviews de chercheurs. Le contexte d'abord : l'enquête pour
        laquelle nous l'avons interrogé, sa photo (validée par la journaliste dans le Writinglab), son nom, sa fonction, LA QUESTION que
        nous lui avons posée, puis le début de sa réponse mot pour mot, coupé avant ce que le lecteur veut savoir — avec un bouton vers
        l'article PREMIUM où se lit la suite. La liste vient
        de la fonction Supabase wl-portrait, qui ne renvoie que des articles publiés et réservés aux abonnés : jamais un article gratuit.
        Abonné payant : le titre devient « Vous avez peut-être manqué cette interview » (il ne rate rien, mais ne l'a peut-être pas vue).
        Elle passe EN PREMIER (28/11/2026) : c'est elle qui vend l'abonnement toute l'année, elle ne doit pas arriver trop tard.
     2. « Offrez Posthumain » (offrir/encart.html), jusqu'à Noël (CADEAU_JUSQUAU) ; pour les non-abonnés, jusqu'au 24/12 à minuit,
        l'encart promo de Noël (encarts/noel.html, PROMO_JUSQUAU) prend sa place.
     3. Une 2e interview, d'un AUTRE chercheur (et si possible d'un autre article), seulement dans les articles longs (LONG paragraphes), vers les deux tiers.
   Abonnés premium (16/12/2026, Jonathan : « ils voient tous les encarts, ça peut les saouler ») : pas d'interview en haut ; une seule, vers
   les deux tiers de l'article, et seulement parmi celles qu'ils ont manquées : ni un article premium déjà ouvert, ni un encart déjà vu
   VUES_MAX fois (mémoire du navigateur, rien n'est envoyé). Plus rien à montrer → pas d'encart. L'encart cadeau garde sa place jusqu'à Noël.
   Quelle interview (01/12/2026) : rayon de l'article d'abord, puis tirage de Thompson sur les mesures (vus, clics, abonnements) de wl-portrait.
   Règles de placement (Jonathan, 28/11/2026) :
     - articles gratuits seulement : jamais sur un premium ni un actu premium, jamais sur une page ;
     - jamais sur un article qui porte le tag interne #sans-encarts ;
     - après le sommaire (« Dans cet article : » + sa liste), au plus tôt après le 3e paragraphe qui le suit (MIN_PARAGRAPHES) ;
     - jamais à côté d'une image, d'un graphique, d'un titre, d'un autre encart, ni dans ou près des sources ;
     - deux encarts ne se touchent jamais : au moins ECART paragraphes de texte entre eux ;
     - pas de place qui respecte tout ça → pas d'encart (jamais de placement forcé). Les encarts sont servis dans l'ordre ci-dessus :
       s'il n'y a pas d'interview à montrer, l'encart cadeau prend la première place.
   Chaque encart est rendu dans un Shadow DOM (le mode clair du thème ne peut pas le casser), et JAMAIS là où le lecteur voit déjà le texte
   (29/11/2026, Core Web Vitals) : un emplacement dans l'écran ou au-dessus est sauté au profit du suivant, plus bas → aucun décalage visible (CLS).
   Chargement : <script src="https://cdn.jsdelivr.net/gh/trustmedias/posthumain-ghost-assets@<COMMIT>/encarts/articles.js" defer></script> */
(function () {
  'use strict';
  var MIN_PARAGRAPHES = 3;            // 🎛️ paragraphes de texte au moins entre le sommaire et le premier encart
  var ECART = 5;                      // 🎛️ paragraphes de texte au moins entre deux encarts
  var LONG = 16;                      // 🎛️ paragraphes de texte au moins pour qu'un article reçoive une 2e interview
  var VUES_MAX = 3;                   // 🎛️ abonnés premium : un même encart interview n'est plus proposé après ce nombre de vues
  var ATTENTE = 4000;                 // 🎛️ ms : si la liste des interviews ne répond pas, on place le reste sans elle
  var CADEAU_JUSQUAU = '2026-12-26';  // 🎛️ l'encart « Offrez Posthumain pour Noël » s'arrête tout seul ce jour-là
  // 🎛️ promo de Noël (10/12/2026, Jonathan : 1 € par mois pendant 3 mois ou 49 € la 1re année, jusqu'au 24/12 à minuit) : les lecteurs
  // NON abonnés voient l'encart promo (encarts/noel.html) à la place de l'encart cadeau ; les abonnés gardent l'encart cadeau.
  // Date de Zurich : la promo s'arrête à minuit heure suisse, pas à minuit UTC.
  var PROMO_JUSQUAU = '2026-12-25';
  var jourZurich = function () { try { return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Zurich' }).format(new Date()); } catch (e) { return new Date().toISOString().slice(0, 10); } };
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
    for (i = debut; i < fin; i++) { if (!estTexte(kids[i])) continue; vus++; if (vus >= MIN_PARAGRAPHES && i < fin - 1 && estTexte(kids[i + 1])) out.push({ apres: kids[i], suivant: kids[i + 1], rang: vus }); }
    out.total = vus;   // paragraphes de texte de l'article (hors sommaire et sources)
    return out;
  }
  // Les gabarits sont écrits pour les mails : police sans guillemets (Ghost casse les noms de police entre guillemets dans les mails).
  // Sur le site, on remet la police du thème, Fira Mono, en tête.
  var policeSite = function (h) { return String(h || '').replace(/font-family:Menlo,Consolas,monospace/g, "font-family:'Fira Mono',Menlo,Consolas,monospace"); };
  function poser(apres, id, html) {
    html = policeSite(html);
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
      if (a.href.indexOf('utm_') < 0 && a.href.indexOf('ref=') < 0) a.href = a.href + (a.href.indexOf('?') < 0 ? '?' : '&') + utm;
    });
  }
  // Mesure (01/12/2026, lecteurs non abonnés) : encart vu (moitié visible pendant 1 s) et clic, envoyés en arrière-plan à wl-portrait
  // (sendBeacon, texte brut : pas de requête préalable, rien qui bloque la page). Les abonnements, eux, sont lus dans Ghost : le lien
  // porte ?ref=site-interview-<fiche>, la source que Ghost note sur l'abonnement.
  var signal = function (t, id) {
    try { var c = JSON.stringify({ action: 'stat', t: t, id: id }); if (!(navigator.sendBeacon && navigator.sendBeacon(INTERVIEWS, new Blob([c], { type: 'text/plain' })))) fetch(INTERVIEWS, { method: 'POST', body: c, keepalive: true }).catch(function () {}); } catch (er) {}
  };
  // signal : (t, id) avec t = « vu » ou « clic ». Non-abonnés : envoyé à wl-portrait. Abonnés : noté seulement dans leur navigateur.
  function mesurer(host, R, id, signal) {
    var clique = false;
    R.addEventListener('click', function (ev) { var a = ev.target && ev.target.closest && ev.target.closest('a'); if (a && !clique) { clique = true; signal('clic', id); } });
    if (!('IntersectionObserver' in window)) return;
    var minuteur = 0, io = new IntersectionObserver(function (es) {
      var visible = es[es.length - 1].intersectionRatio >= 0.5;
      if (visible && !minuteur) minuteur = setTimeout(function () { io.disconnect(); signal('vu', id); }, 1000);
      if (!visible && minuteur) { clearTimeout(minuteur); minuteur = 0; }
    }, { threshold: [0, 0.5] });
    io.observe(host);
  }
  // Mémoire des abonnés premium, dans leur navigateur : articles premium ouverts (« lus ») et encarts vus (« vus » : { fiche: nombre }).
  var memoire = function () { try { var m = JSON.parse(localStorage.getItem('ph-itw') || '{}') || {}; return { lus: Array.isArray(m.lus) ? m.lus : [], vus: m.vus && typeof m.vus === 'object' ? m.vus : {} }; } catch (er) { return { lus: [], vus: {} }; } };
  var retenir = function (m) { try { localStorage.setItem('ph-itw', JSON.stringify({ lus: m.lus.slice(-300), vus: m.vus })); } catch (er) {} };
  var chemin = function (u) { try { return new URL(u, location.href).pathname.replace(/\/+$/, ''); } catch (er) { return ''; } };
  function noterLu() { var m = memoire(), ici = chemin(location.href); if (m.lus.indexOf(ici) < 0) { m.lus.push(ici); retenir(m); } }
  function noterVu(t, id) { if (t !== 'vu') return; var m = memoire(); m.vus[id] = (Number(m.vus[id]) || 0) + 1; retenir(m); }
  // Interviews manquées : celles du rayon de l'article d'abord, mais chaque vue fait reculer d'un rang, pour ne pas revoir toujours la
  // même (le tirage « qui fait s'abonner » n'a pas de sens pour un abonné).
  function manquees(liste, rayons) {
    var m = memoire(), n = function (e) { return Number(m.vus[e.id]) || 0; };
    return liste.filter(function (e) { return m.lus.indexOf(chemin(e.url)) < 0 && n(e) < VUES_MAX; })
      .map(function (e) { return { e: e, s: score(e, rayons) - n(e), n: n(e), h: Math.random() }; })
      .sort(function (x, y) { return y.s - x.s || x.n - y.n || x.h - y.h; }).map(function (x) { return x.e; });
  }
  // Tirage de Thompson (même méthode que wl-portrait/portrait.ts) : e.b = [a_clic, b_clic, a_abo, b_abo] calculés par le serveur
  // d'après les affichages, clics et abonnements de chaque interview. Un tirage par page vue : les plus convaincantes sortent le plus souvent.
  function gamma(k) {
    if (k < 1) return gamma(k + 1) * Math.pow(Math.random() || 1e-12, 1 / k);
    var d = k - 1 / 3, c = 1 / Math.sqrt(9 * d), x, v, u;
    for (;;) {
      do { u = 0; while (u === 0) u = Math.random(); x = Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * Math.random()); v = 1 + c * x; } while (v <= 0);
      v = v * v * v; u = Math.random();
      if (u < 1 - 0.0331 * x * x * x * x || Math.log(u) < 0.5 * x * x + d * (1 - v + Math.log(v))) return d * v;
    }
  }
  var beta = function (a, b) { var x = gamma(a), y = gamma(b); return x / (x + y); };
  var tirage = function (b) { b = b && b.length === 4 && b.every(function (n) { return n > 0; }) ? b : [1, 80, 1, 30]; return beta(b[0], b[1]) * beta(b[2], b[3]); };
  // Interviews à montrer dans cet article, dans l'ordre : jamais celle de la page en cours, jamais deux fois la même personne ;
  // d'abord celles du rayon de l'article (29/11/2026 : rayons de ses tags, table envoyée par wl-portrait), par leur rayon principal puis
  // secondaire, puis les autres à défaut ; à rang de rayon égal, tirage de Thompson (01/12/2026) : celles qui font s'abonner passent devant.
  function rayonsArticle(table) {
    var out = [];
    Array.prototype.forEach.call(document.body.classList, function (c) { var r = c.indexOf('tag-') === 0 && table[c.slice(4)]; if (r && out.indexOf(r) < 0) out.push(r); });
    return out;
  }
  function score(e, rayons) { return e.rayon && rayons.indexOf(e.rayon) >= 0 ? 2 : e.rayon2 && rayons.indexOf(e.rayon2) >= 0 ? 1 : 0; }
  function ordre(liste, rayons) {
    var ici = location.pathname.replace(/\/+$/, ''), vus = {};
    return (liste || []).filter(function (e) { try { return e && e.photo && e.citation && e.nom && new URL(e.url).pathname.replace(/\/+$/, '') !== ici; } catch (er) { return false; } })
      .map(function (e) { return { e: e, t: tirage(e.b), s: score(e, rayons) }; }).sort(function (x, y) { return y.s - x.s || y.t - x.t; }).map(function (x) { return x.e; })
      .filter(function (e) { var n = e.nom.toLowerCase(); if (vus[n]) return false; vus[n] = 1; return true; });
  }
  var auPlus = function (p, ms) { return Promise.race([p, new Promise(function (ok) { setTimeout(function () { ok(null); }, ms); })]); };
  function go() {
    var B = document.body && document.body.classList;
    if (!B || !B.contains('post-template')) return;
    if (B.contains('tag-premium') || B.contains('tag-actu-premium')) {
      // article premium ouvert en entier (pas de paywall à l'écran) : son interview n'est plus « manquée »
      if (!document.querySelector('.gh-post-upgrade-cta')) noterLu();
      return;
    }
    // Tag interne « #sans-encarts » sur l'article (11/12/2026, Jonathan) : aucun encart automatique, ni cadeau ni interview.
    if (B.contains('tag-hash-sans-encarts') || B.contains('tag-hash-sans-encart')) return;
    var c = document.querySelector('.gh-content');
    if (!c || c.querySelector('.gh-post-upgrade-cta,[data-ph-teaser-full],[data-ph-teaser-cut],.kg-gated-block')) return;
    if (document.querySelector('#ph-offrir-encart,[data-ph-encart]')) return;
    var places = emplacements(c); if (!places.length) return;
    var cadeau = new Date().toISOString().slice(0, 10) < CADEAU_JUSQUAU, promo = jourZurich() < PROMO_JUSQUAU;
    Promise.all([
      auPlus(fetch(INTERVIEWS).then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; }), ATTENTE),
      texte(BASE + 'encarts/interview.html'),
      cadeau ? texte(BASE + 'offrir/encart.html') : '',
      auPlus(fetch('/members/api/member/', { credentials: 'same-origin' }).then(function (r) { return r.status === 200 ? r.json() : null; }).catch(function () { return null; }), ATTENTE),
      promo ? texte(BASE + 'encarts/noel.html') : ''
    ]).then(function (v) {
      var gabarit = String(v[1] || ''), htmlCadeau = sansCommentaires(v[2]), payant = !!(v[3] && v[3].paid), htmlPromo = payant ? '' : sansCommentaires(v[4]);
      var rayons = rayonsArticle((v[0] && v[0].rayons) || {}), l = gabarit.trim() ? ordre(v[0] && v[0].encarts, rayons) : [];
      if (payant) l = manquees(l, rayons);
      // Ce qu'on a à montrer, dans l'ordre ; chaque encart prend la première place libre à ECART paragraphes du précédent.
      var suite = [];
      if (l[0] && !payant) suite.push({ id: 'ph-encart-interview', e: l[0], ou: 'haut' });
      if (htmlPromo) suite.push({ id: 'ph-encart-noel', html: htmlPromo, suivi: 'ref=site-encart-noel' });
      else if (htmlCadeau && !payant) suite.push({ id: 'ph-encart-cadeau', html: htmlCadeau });
      // 2e interview : un autre chercheur, et de préférence d'un autre article premium (01/12/2026 : un article peut avoir plusieurs
      // interviews, une fiche par chercheur ; deux encarts vers le même article seraient redondants). À défaut, le même article.
      var url0 = l[0] && l[0].url, deux = l.slice(1).filter(function (e) { return e.url !== url0; })[0] || l[1];
      if (payant) {
        // le cadeau à sa place habituelle, seulement s'il laisse la sienne à l'interview du bas
        var bas = Math.ceil(places.total * 2 / 3), haut = MIN_PARAGRAPHES + ECART;
        if (htmlCadeau && (!l[0] || bas >= haut + ECART)) suite.push({ id: 'ph-encart-cadeau', html: htmlCadeau, min: haut });
        if (l[0]) suite.push({ id: 'ph-encart-interview', e: l[0], ou: 'bas', min: bas });
      }
      else if (deux && places.total >= LONG) suite.push({ id: 'ph-encart-interview-2', e: deux, ou: 'bas', min: Math.ceil(places.total * 2 / 3) });
      var rang = -1e9, k = 0, H = window.innerHeight || document.documentElement.clientHeight || 800;
      // déjà sous les yeux du lecteur (ou au-dessus, s'il a fait défiler pendant le chargement) : pas d'insertion là
      var vu = function (e) { return e.getBoundingClientRect().bottom < H + 200; };
      // Les emplacements ont été choisis AVANT d'attendre la liste des interviews. Entre-temps, un autre script a pu poser quelque
      // chose à cet endroit (12/12/2026 : une figure d'article animé, moteur Motion) : l'encart se serait glissé entre le paragraphe
      // et elle. Un emplacement ne vaut donc que si le paragraphe suivant est toujours son voisin direct ; sinon, le suivant.
      var pris = function (p) { return p.apres.nextElementSibling !== p.suivant; };
      suite.forEach(function (x) {
        var min = Math.max(rang + ECART, x.min || 0);
        while (k < places.length && (places[k].rang < min || vu(places[k].apres) || pris(places[k]))) k++;
        if (k >= places.length) return;
        var place = places[k]; rang = place.rang; k++;
        if (!x.e) { var Rc = poser(place.apres, x.id, x.html); if (Rc) suivre(Rc, x.suivi || 'utm_source=posthumain&utm_medium=encart_article&utm_campaign=offrir_noel'); return; }
        var e = x.e, q = String(e.question || '').trim(), genre = e.genre === 'article' ? 'article premium' : 'enquête'; // actu premium : « article premium », enquête premium : « enquête »
        var champs = { BANDEAU: payant ? 'Vous avez peut-être manqué cette interview' : 'Ce que vous ratez sans l’abonnement premium',
          URL: e.url, GENRE: (genre === 'enquête' ? 'enquête premium' : genre).toUpperCase(), TITRE: e.titre || '', PHOTO: e.photo, NOM: e.nom, FONCTION: e.fonction || '', QUESTION: q,
          LIBELLE: q ? '> SA RÉPONSE' : '> EXTRAIT DE L’INTERVIEW',
          // sa réponse en fondu vers le noir, fabriquée (et échappée) par wl-portrait ; repli : texte simple
          CITATION_HTML: e.citation_html || esc((e.rapporte ? '' : '«\u00a0') + e.citation + (e.rapporte ? '' : '\u00a0»')),
          SUITE: payant ? (q ? 'Sa réponse complète' : 'L’interview complète') + ' est dans l’' + genre + ', incluse dans votre abonnement.'
            : '🔒 La suite ' + (q ? 'de sa réponse' : 'de l’interview') + ' est réservée aux abonnés premium.',
          BOUTON: q ? 'Lire toute sa réponse →' : 'Lire l’interview →', PIED: 'Interview exclusive, réalisée pour Posthumain.' };
        var g = sansCommentaires(q ? gabarit : gabarit.replace(/<!--QUESTION-DEBUT-->[\s\S]*?<!--QUESTION-FIN-->/g, ''));
        var R = poser(place.apres, x.id, g.replace(/\{\{([A-Z_]+)\}\}/g, function (m, c2) { return champs[c2] == null ? '' : c2 === 'CITATION_HTML' ? champs[c2] : esc(champs[c2]); }));
        if (R) { suivre(R, 'ref=site-interview-' + String(e.id || '').replace(/[^a-z0-9]/gi, '')); if (e.id) mesurer(R.host, R, e.id, payant ? noterVu : signal); }
      });
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', go); else go();
})();
