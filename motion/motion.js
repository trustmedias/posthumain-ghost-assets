/*! Posthumain Motion — lecture animée des articles tagués #motion.
 *  Mode d'emploi et liste des effets : motion/README.md
 *  Rien ne s'exécute sans le tag interne #motion (classe « tag-hash-motion » du body). */
(function () {
  'use strict';
  var w = window, d = document;
  if (w.PHMotion) return;
  var script = d.currentScript;
  var q = new URLSearchParams(location.search);
  var BUCKET = 'https://jfmzhndapfmvdhphuwfm.supabase.co/storage/v1/object/public/motion/';
  var API = w.PHMotion = { version: '1.4.0', fx: {}, _score: [] };
  API.register = function (name, factory) { API.fx[name] = factory; };
  API.score = function (lines) { API._score = API._score.concat(lines || []); };

  function clamp(x) { return x < 0 ? 0 : x > 1 ? 1 : x; }

  // ---------- 1. Faut-il animer cette page, sur cet appareil ? ----------
  function gate() {
    var m = q.get('motion');
    if (m === 'off') return false;
    var forced = m === 'on' || (script && script.getAttribute('data-force') !== null);
    if (!forced && !d.body.classList.contains('tag-hash-motion')) return false;
    if (m === 'on') return true;
    if (!w.CSS || !CSS.supports || !CSS.supports('width', 'clamp(1px,2px,3px)') || !w.requestAnimationFrame) return false;
    if (w.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches) return false;
    var n = navigator, c = n.connection;
    if (c && c.saveData) return false;
    if (n.deviceMemory && n.deviceMemory < 3) return false;          // vieux Android
    if (n.hardwareConcurrency && n.hardwareConcurrency < 4) return false;
    var ios = /iP(hone|ad|od)/.test(n.userAgent) && /OS (\d+)_/.exec(n.userAgent);
    if (ios && +ios[1] < 15) return false;                            // vieux iPhone
    return true;
  }

  // ---------- 2. Balises ----------
  // [motion card kind=stat value="-5" unit="%" label="…"]  → { fx:'card', o:{…} }
  function parse(txt) {
    var m = /^\s*\[\s*motion(-config)?\b([^\]]*)\]\s*$/.exec(String(txt || '').replace(/[“”«»]/g, '"').replace(/ /g, ' '));
    if (!m) return null;
    var o = {}, fx = '', re = /([\w-]+)=("[^"]*"|'[^']*'|\S+)|([\w-]+)/g, t;
    while ((t = re.exec(m[2]))) {
      if (t[1]) o[t[1]] = t[2].replace(/^["']|["']$/g, '');
      else if (!fx && !/^\d+$/.test(t[3])) fx = t[3];
    }
    return { config: !!m[1], fx: o.fx || o.type || fx, o: o };
  }
  function isMarker(e) {
    return e.classList.contains('ph-motion') || e.classList.contains('phm-card') || e.classList.contains('phm-fig') || e.id === 'phm-stage' ||
      /^(SCRIPT|STYLE)$/.test(e.tagName) || (e.children.length === 1 && e.querySelector('.ph-motion') && !e.textContent.replace(/\[[^\]]*\]/g, '').trim());
  }
  function topChild(n, root) { while (n.parentElement && n.parentElement !== root) n = n.parentElement; return n; }
  // Paywall et blocs de vente (11/12/2026) : un effet ne touche QUE du texte d'article (paragraphes, intertitres, listes, citations,
  // images). Tout le reste (paywall, amorces, encarts, cartes d'abonnement, prompts, sources verrouillées, cartes HTML) n'est jamais
  // une cible : il est sauté, et rien ne s'étend au-delà du paywall.
  var STOP = '.gh-post-upgrade-cta';
  var KEEP = STOP + ',[data-ph-teaser-full],[data-ph-teaser-cut],[data-ph-encart],[data-ph-prompt],[data-ph-source],.kg-cta-card,.kg-signup-card,.kg-button-card,.kg-product-card';
  function eligible(e) {
    if (e.tagName === 'FIGURE') return /kg-image-card|kg-gallery-card/.test(e.className);
    return /^(P|H2|H3|H4|UL|OL|BLOCKQUOTE)$/.test(e.tagName) && !e.matches(KEEP) && !e.closest(KEEP) && !e.querySelector(KEEP);
  }
  function targetsFrom(start, o) {
    var out = [], e = start, span = +o.span || 1;
    while (e) {
      if (e.matches(STOP) || e.querySelector(STOP)) break;
      if (!isMarker(e) && eligible(e)) {
        if (o.until ? (out.length && e.matches(o.until)) : out.length >= span) break;
        out.push(e);
      }
      e = e.nextElementSibling;
    }
    return out;
  }

  // ---------- 3. Styles ----------
  var CSS_TXT = [
    '.ph-motion{display:none!important}',
    '.phm{--b:#0f0f0f;--f:#f4f4f4;--a:#00ff77;--r:#ff4d4d;--pn:rgba(15,15,15,.8)}',
    'html.white-mode .phm{--b:#fff;--f:#111;--a:#00a34c;--r:#d92626;--pn:rgba(255,255,255,.88)}',
    // margin:0 : le thème donne une marge haute à chaque enfant du contenu (56 px sur ordinateur), ce qui décalait toute la scène vers le bas
    // et laissait une bande sans image en haut de l'écran : invisible sur fond noir, un trait net en mode clair (11/12/2026).
    '#phm-stage{position:fixed;left:0;top:0;width:100vw;height:100vh;margin:0!important;z-index:-1;pointer-events:none;overflow:hidden;contain:strict;color:var(--f)}',
    'html.white-mode body #phm-stage,html.white-mode body #phm-stage *{background-color:transparent!important}',
    '#phm-stage>*{position:absolute;opacity:0;transition:opacity .9s ease;will-change:opacity,transform}',
    '#phm-stage>.phm-on{opacity:var(--o,1)}',
    // le haut de l'image de fond se fond dans la page (demande de Jonathan : pas de bord net en mode clair)
    '.phm-bd{left:0;top:0;width:100%;height:100%;background-size:cover;background-position:center;transform:scale(calc(1.04 + var(--p,0)*.1));-webkit-mask-image:linear-gradient(to bottom,transparent 3%,#000 30%);mask-image:linear-gradient(to bottom,transparent 3%,#000 30%)}',
    '.phm-bd:after{content:"";position:absolute;left:0;top:0;right:0;bottom:0;background:var(--b);opacity:var(--veil,.62)}',
    '.phm-fl{width:var(--s,220px);height:auto}',
    '.phm-over{background-color:var(--pn)!important;box-shadow:0 0 0 12px var(--pn);border-radius:2px;transition:background-color .6s ease,box-shadow .6s ease}',
    '.phm-pan{transition:background-color .6s ease,box-shadow .6s ease}',
    // cartes
    '.phm-card{box-sizing:border-box;border:1px solid rgba(0,255,119,.3);border-left:3px solid var(--a);background:rgba(0,255,119,.06);padding:14px 16px;border-radius:4px;font-family:"Fira Mono",Menlo,Consolas,monospace;color:var(--f);opacity:0;transform:translate3d(0,26px,0);transition:opacity .6s ease,transform .8s cubic-bezier(.2,.8,.2,1)}',
    // grid-column : dans un thème en grille (gh-canvas), une carte absolue se repère sinon sur la colonne du texte
    '.phm-card.phm-side{position:absolute;margin:0;grid-column:1/-1!important;transform:translate3d(40px,0,0) rotate(2deg)}',
    '.phm-card.phm-side.phm-left{transform:translate3d(-40px,0,0) rotate(-2deg)}',
    '.phm-card.phm-flow{margin:1.3em 0}',
    '.phm-card.phm-in{opacity:1;transform:none}',
    // carte de marge qui accompagne le lecteur (1.4.0) : décalage vertical par transformation seulement, sans transition pendant le suivi
    '.phm-card.phm-side.phm-in{transform:translate3d(0,var(--y,0px),0)}',
    '.phm-card.phm-suit{transition:opacity .6s ease!important}',
    '.phm-card.phm-alert{border-color:rgba(255,77,77,.32);border-left-color:var(--r);background:rgba(255,77,77,.06)}',
    '.phm-k{font-size:11px;letter-spacing:.09em;text-transform:uppercase;opacity:.62;margin-bottom:8px;line-height:1.3}',
    '.phm-v{font-size:40px;line-height:1;font-weight:700;color:var(--a);letter-spacing:-.02em;white-space:nowrap}',
    '.phm-alert .phm-v{color:var(--r)}',
    '.phm-l{font-size:13px;line-height:1.4;margin-top:9px;opacity:.88}',
    '.phm-card img{display:block;width:100%;height:auto;border-radius:2px;margin-bottom:10px}',
    '.phm-bar{display:flex;height:14px;border-radius:2px;overflow:hidden;margin:4px 0 8px}',
    '.phm-bar i{display:block;height:100%;flex:0 0 50%;transition:flex-basis 1.2s cubic-bezier(.2,.8,.2,1) .25s}',
    '.phm-bar i:first-child{background:var(--r)}.phm-bar i:last-child{background:var(--a)}',
    '.phm-leg{display:flex;justify-content:space-between;font-size:12px;line-height:1.3}',
    '.phm-leg b{font-weight:700}',
    '.phm-dots{display:flex;flex-wrap:wrap;gap:7px;margin:4px 0 2px}',
    '.phm-dots i{width:16px;height:16px;border-radius:50%;border:1px solid var(--f);opacity:.3;transition:opacity .4s ease,background-color .4s ease,border-color .4s ease;transition-delay:calc(var(--i)*90ms + .2s)}',
    '.phm-in .phm-dots i.phm-lit{opacity:1;background:var(--r);border-color:var(--r)}',
    'html.white-mode body .phm-card,html.white-mode body .phm-card *{background-color:transparent!important;color:#111!important}',
    'html.white-mode body .phm-card{background-color:rgba(0,163,76,.07)!important}',
    'html.white-mode body .phm-card .phm-v{color:#00843d!important}',
    'html.white-mode body .phm-card.phm-alert .phm-v{color:#d92626!important}',
    'html.white-mode body .phm-bar i:first-child,html.white-mode body .phm-in .phm-dots i.phm-lit{background-color:#d92626!important}',
    'html.white-mode body .phm-bar i:last-child{background-color:#00a34c!important}',
    'html.white-mode body .phm-over{background-color:rgba(255,255,255,.88)!important}',
    // figures posées dans le fil du texte
    '.phm-fig{position:relative;box-sizing:border-box;margin:1.9em 0;color:var(--f);font-family:"Fira Mono",Menlo,Consolas,monospace;font-size:12px;line-height:1.35;opacity:0;transform:translate3d(0,20px,0);transition:opacity .7s ease,transform .9s cubic-bezier(.2,.8,.2,1)}',
    '.phm-fig.phm-in{opacity:1;transform:none}',
    '.phm-lock{margin:1.6em 0}',
    '.phm-lk{display:block;text-decoration:none!important;color:var(--f)!important;border:1px dashed var(--a);border-left:3px solid var(--a);background:rgba(0,255,119,.07);padding:16px 18px;border-radius:4px;cursor:pointer}',
    '.phm-lk .phm-k{font-size:11px;letter-spacing:.09em;text-transform:uppercase;opacity:.75;margin-bottom:10px;line-height:1.3}',
    '.phm-lk .phm-v{font-size:40px;line-height:1;font-weight:700;color:var(--a);white-space:nowrap}',
    '.phm-mask{display:inline-block;vertical-align:baseline;width:1.9em;height:.78em;border-radius:4px;background:var(--a);filter:blur(7px);opacity:.8}',
    '.phm-lk .phm-l{font-size:13px;line-height:1.4;margin-top:10px;opacity:.9}',
    '.phm-ls{font-size:13px;line-height:1.4;margin-top:12px;padding-top:11px;border-top:1px solid rgba(0,255,119,.25);font-weight:700;color:var(--a)}',
    'html.white-mode body .phm-lock,html.white-mode body .phm-lock *{background-color:transparent!important;color:#111!important}',
    'html.white-mode body .phm-lk{background-color:rgba(0,163,76,.07)!important}',
    'html.white-mode body .phm-lk .phm-v,html.white-mode body .phm-ls,html.white-mode body .phm-ls b{color:#00843d!important}',
    'html.white-mode body .phm-mask{background-color:#00a34c!important}',
    '.phm-fig svg{display:block;width:100%;height:100%;overflow:visible}',
    '.phm-cap{letter-spacing:.09em;text-transform:uppercase;opacity:.6;font-size:11px}',
    'html.white-mode body .phm-fig,html.white-mode body .phm-fig *{background-color:transparent!important}',
    // intertitres numérotés + barre de lecture
    // Numéro et filet posés EN ABSOLU dans les marges de l'intertitre : en bloc, ils ajoutaient ~40 px à chaque intertitre au moment
    // où le moteur démarre, donc un décalage de toute la page pour un lecteur déjà descendu (CLS mesuré le 11/12/2026).
    '.phm-h{position:relative}',
    '.phm-h:before{content:attr(data-phm-n);position:absolute;left:0;bottom:100%;margin-bottom:10px;font:700 12px/1 "Fira Mono",Menlo,Consolas,monospace;letter-spacing:.16em;color:#00ff77;opacity:0;transform:translate3d(-16px,0,0);transition:opacity .6s ease,transform .7s cubic-bezier(.2,.8,.2,1)}',
    '.phm-h:after{content:"";position:absolute;left:0;top:100%;margin-top:9px;width:64px;height:2px;background:#00ff77;transform-origin:0 50%;transform:scaleX(0);transition:transform .9s cubic-bezier(.2,.8,.2,1) .15s}',
    '.phm-h.phm-in:before{opacity:1;transform:none}',
    '.phm-h.phm-in:after{transform:scaleX(1)}',
    'html.white-mode .phm-h:before{color:#00843d}html.white-mode .phm-h:after{background:#00a34c}',
    '#phm-prog{position:fixed;left:0;top:0;width:100%;height:3px;background:#00ff77;transform-origin:0 50%;transform:scaleX(0);z-index:9999;pointer-events:none}',
    // texte
    '.phm-fade{opacity:0;transform:translate3d(var(--dx,0),var(--dy,22px),0);transition:opacity .7s ease,transform .8s cubic-bezier(.2,.8,.2,1)}',
    '.phm-fade.phm-in{opacity:1;transform:none}',
    '.phm-ev .phm-w{display:inline-block;opacity:0;filter:blur(6px);transform:translate3d(0,10px,0);transition:opacity .5s ease,filter .5s ease,transform .6s ease;transition-delay:calc(var(--i)*12ms)}',
    '.phm-ev.phm-in .phm-w{opacity:1;filter:none;transform:none}',
    '.phm-ev.phm-gone .phm-w{opacity:0;filter:blur(8px);transform:translate3d(0,-20px,0);transition-delay:calc(var(--i)*7ms)}',
    '.phm-hl .phm-w{opacity:clamp(.26,calc((var(--p,0) - var(--t))*9 + .26),1)}',
    '.phm-st{position:relative;white-space:nowrap;opacity:calc(1 - var(--k,0)*.5)}',
    '.phm-st:after{content:"";position:absolute;left:-2px;right:-2px;top:55%;height:2px;background:#ff4d4d;transform-origin:0 50%;transform:scaleX(var(--k,0))}',
    '.phm-dim>*{transition:opacity .7s ease,transform .7s ease}',
    '.phm-dim.phm-focus>*:not(.phm-ft){opacity:.13}',
    '.phm-dim.phm-focus>.phm-ft{transform:scale(1.035)}',
    // Le paywall a toujours la priorité : dès qu'il entre dans l'écran, plus aucun fond, voile ni estompage.
    '.phm-pw.phm-dim.phm-focus>*{opacity:1!important;transform:none!important}',
    '.phm-pw #phm-stage>*{opacity:0!important;transition:opacity .4s ease!important}',
    '.phm-pw .phm-over{background-color:transparent!important;box-shadow:none!important}',
    '.phm-fail .phm-w,.phm-fail .phm-fade,.phm-fail .phm-card,.phm-fail>*{opacity:1!important;filter:none!important;transform:none!important}'
  ].join('\n');

  // ---------- 4. Outils communs aux effets ----------
  function words(el) {
    if (el._phmW) return el._phmW;
    var tw = d.createTreeWalker(el, NodeFilter.SHOW_TEXT, null), nodes = [], n, out = [];
    while ((n = tw.nextNode())) if (n.nodeValue.trim()) nodes.push(n);
    nodes.forEach(function (node) {
      var frag = d.createDocumentFragment();
      node.nodeValue.split(/(\s+)/).forEach(function (part) {
        if (!part) return;
        if (/^\s+$/.test(part)) { frag.appendChild(d.createTextNode(part)); return; }
        var s = d.createElement('span'); s.className = 'phm-w'; s.textContent = part; frag.appendChild(s); out.push(s);
      });
      node.parentNode.replaceChild(frag, node);
    });
    out.forEach(function (s, i) { s.style.setProperty('--i', i); s.style.setProperty('--t', (i / Math.max(1, out.length)).toFixed(3)); });
    return (el._phmW = out);
  }
  function fmt(v, dec, plus) {
    var s = Math.abs(v).toFixed(dec).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
    return (v < 0 ? '−' : plus ? '+' : '') + s;
  }
  function countUp(el, raw, unit) {
    var str = String(raw).replace(',', '.').replace('−', '-'), v = parseFloat(str), plus = /^\+/.test(str);
    var dec = (str.split('.')[1] || '').length, t0 = 0, D = 1000;
    if (isNaN(v)) { el.textContent = raw + (unit || ''); return; }
    function step(t) {
      if (!t0) t0 = t;
      var k = clamp((t - t0) / D); k = 1 - Math.pow(1 - k, 3);
      el.textContent = fmt(v * k, dec, plus) + (unit ? ' ' + unit : '');
      if (k < 1) requestAnimationFrame(step);
    }
    requestAnimationFrame(step);
  }

  // ---------- 5. Effets de base ----------
  var cards = [];
  var BASE = {
    // Apparition simple.  dir=up|left|right
    fade: function (s) {
      s.els.forEach(function (e) {
        e.classList.add('phm-fade');
        if (s.o.dir === 'left') { e.style.setProperty('--dx', '-40px'); e.style.setProperty('--dy', '0px'); }
        if (s.o.dir === 'right') { e.style.setProperty('--dx', '40px'); e.style.setProperty('--dy', '0px'); }
      });
      return { line: 0.78, enter: function () { s.els.forEach(function (e) { e.classList.add('phm-in'); }); } };
    },
    // Le texte se condense à l'arrivée, s'évapore en sortant par le haut, revient si on remonte.
    evaporate: function (s) {
      s.els.forEach(function (e) { words(e); e.classList.add('phm-ev'); });
      return {
        always: true, line: 0.76,
        update: function (p, m) {
          var inn = m.top < m.vh * m.line, gone = m.bottom < m.vh * 0.18;
          s.els.forEach(function (e) { e.classList.toggle('phm-in', inn); e.classList.toggle('phm-gone', gone); });
        }
      };
    },
    // Les mots s'allument au fil de la lecture.
    words: function (s) {
      s.els.forEach(function (e) { words(e); e.classList.add('phm-hl'); });
      return { always: true, update: function (p, m) { s.els.forEach(function (e) { e.style.setProperty('--p', (clamp((m.vh * m.line - m.top) / Math.max(1, m.bottom - m.top)) * 1.12).toFixed(3)); }); } };
    },
    // Des mots sont barrés un à un.  words="Écrire|coder|…"
    strike: function (s) {
      var terms = String(s.o.words || '').split('|').filter(Boolean), spans = [];
      s.els.forEach(function (el) {
        terms.forEach(function (term) {
          var tw = d.createTreeWalker(el, NodeFilter.SHOW_TEXT, null), n;
          while ((n = tw.nextNode())) {
            var i = n.nodeValue.indexOf(term);
            if (i < 0 || (n.parentNode.classList && n.parentNode.classList.contains('phm-st'))) continue;
            var mid = n.splitText(i); mid.splitText(term.length);
            var sp = d.createElement('span'); sp.className = 'phm-st'; sp.textContent = term;
            mid.parentNode.replaceChild(sp, mid); spans.push(sp); break;
          }
        });
      });
      return {
        always: true,
        update: function (p, m) {
          if (!spans.length) return;
          // Le premier mot barré arrive à hauteur des yeux : tout est barré 20 % d'écran plus haut (avant : fin du geste en haut de l'écran).
          var q = clamp((m.vh * (+s.o.at || 0.64) - spans[0].getBoundingClientRect().top) / (m.vh * 0.2)), n = spans.length;
          spans.forEach(function (sp, i) { sp.style.setProperty('--k', clamp((q - i * (0.7 / n)) / 0.3).toFixed(3)); });
        }
      };
    },
    // Image de fond plein écran pendant le passage.  img=… veil=0.62 span=n
    backdrop: function (s, api) {
      var el = api.h('<div class="phm-bd"></div>'), loaded = false;
      if (s.o.veil) el.style.setProperty('--veil', s.o.veil);
      return {
        near: function () { if (!loaded && s.o.img) { loaded = true; var im = new Image(); im.onload = function () { el.style.backgroundImage = 'url("' + im.src + '")'; }; im.src = api.url(s.o.img); } },
        solo: el,
        update: function (p) { el.style.setProperty('--p', p.toFixed(3)); }
      };
    },
    // Élément qui flotte derrière le texte.  img=… x=70 y=30 size=220 speed=0.5 rot=8 opacity=0.5
    float: function (s, api) {
      var el = api.h('<img class="phm-fl" alt="" decoding="async">'), o = s.o, loaded = false;
      el.style.left = (o.x || 70) + '%'; el.style.top = (o.y || 30) + '%';
      el.style.setProperty('--s', (o.size || 220) + 'px'); el.style.setProperty('--o', o.opacity || 0.5);
      return {
        near: function () { if (!loaded) { loaded = true; el.src = api.url(o.img); } },
        enter: function () { el.classList.add('phm-on'); }, leave: function () { el.classList.remove('phm-on'); },
        update: function (p, m) { el.style.transform = 'translate3d(-50%,' + ((0.5 - p) * (+o.speed || 0.5) * m.vh).toFixed(1) + 'px,0) rotate(' + ((p - 0.5) * (+o.rot || 8)).toFixed(2) + 'deg)'; }
      };
    },
    // Carte qui entre par le côté (ordinateur) ou sous le paragraphe (téléphone).
    // kind=stat value=… unit=… | kind=bar a=53 b=47 la=… lb=… | kind=dots on=6 of=10 | kind=image img=…
    card: function (s, api) {
      var o = s.o, el = d.createElement('div'), h = '', done = false;
      el.className = 'phm phm-card' + (o.tone === 'alert' ? ' phm-alert' : '');
      el.setAttribute('aria-hidden', 'true');
      function esc(x) { var t = d.createElement('i'); t.textContent = x || ''; return t.innerHTML; }
      if (o.title) h += '<div class="phm-k">' + esc(o.title) + '</div>';
      if (o.kind === 'bar') h += '<div class="phm-bar"><i></i><i></i></div><div class="phm-leg"><span><b>' + esc(o.a) + ' %</b> ' + esc(o.la) + '</span><span>' + esc(o.lb) + ' <b>' + esc(o.b) + ' %</b></span></div>';
      else if (o.kind === 'dots') { h += '<div class="phm-dots">'; for (var i = 0; i < (+o.of || 10); i++) h += '<i style="--i:' + i + '"' + (i < +o.on ? ' class="phm-lit"' : '') + '></i>'; h += '</div>'; }
      else if (o.kind === 'image') h += '<img alt="" loading="lazy" decoding="async" src="' + esc(api.url(o.img)) + '">';
      else h += '<div class="phm-v">' + esc(o.value) + (o.unit ? ' ' + esc(o.unit) : '') + '</div>';
      if (o.label) h += '<div class="phm-l">' + esc(o.label) + '</div>';
      el.innerHTML = h;
      var rec = { el: el, s: s, run: 0 }, cy = 0;
      cards.push(rec);
      var shown = false;
      function show() {
        shown = true; el.classList.add('phm-in');
        if (done) return; done = true;
        if (o.kind === 'bar') { var b = el.querySelectorAll('.phm-bar i'); b[0].style.flexBasis = o.a + '%'; b[1].style.flexBasis = o.b + '%'; }
        else if (!o.kind || o.kind === 'stat') countUp(el.querySelector('.phm-v'), o.value, o.unit);
      }
      // Un chiffre ne part que lorsque la carte elle-même arrive à hauteur des yeux (at=0.64 par défaut).
      return {
        always: true,
        update: function (p, m) {
          var r = el.getBoundingClientRect(), c = (r.top + r.bottom) / 2;
          if (!shown && c < m.vh * (+o.at || 0.64) && r.bottom > 0) show();
          else if (shown && r.top > m.vh * 0.96) { shown = false; el.classList.remove('phm-in'); }
          // Suivi (1.4.0, idée de Jonathan) : dans la marge, quand la voie est libre (rec.run, calculé par layout), la carte reste à hauteur
          // des yeux pendant que le texte défile, puis lâche et repart avec la page. follow=0 sur la balise pour l'interdire.
          var y = 0;
          if (rec.run > 0 && shown) y = Math.max(0, Math.min(rec.run, m.vh * 0.24 - (r.top - cy)));
          if (y !== cy) { cy = y; el.style.setProperty('--y', y.toFixed(1) + 'px'); el.classList.toggle('phm-suit', y > 0); }
        }
      };
    },
    // Carte verrouillée, posée sous le paragraphe, pour le lecteur NON abonné d'un article à paywall (11/12/2026, Jonathan : l'expérience
    // doit servir le paywall). Elle annonce un chiffre de la partie payante SANS le contenir : un masque, jamais la valeur (un chiffre
    // flouté se lirait dans le code de la page). Un clic vaut un clic sur le bouton du paywall. Abonné payant ou article sans paywall : rien.
    // unit="%" title="…" label="…"
    lock: function (s, api) {
      var pw = d.querySelector(STOP); if (!pw) return {};
      function esc(x) { var t = d.createElement('i'); t.textContent = x || ''; return t.innerHTML; }
      var o = s.o, f = api.figure(0); f.style.height = 'auto'; f.classList.add('phm-lock'); f.removeAttribute('aria-hidden');
      f.innerHTML = '<a class="phm-lk" href="#" role="button"><div class="phm-k">🔒 Chiffre réservé aux abonnés' + (o.title ? ' · ' + esc(o.title) : '') + '</div>' +
        '<div class="phm-v"><span class="phm-mask" role="img" aria-label="chiffre masqué"></span>' + (o.unit ? ' ' + esc(o.unit) : '') + '</div>' +
        (o.label ? '<div class="phm-l">' + esc(o.label) + '</div>' : '') +
        '<div class="phm-ls">La suite de cette expérience interactive est réservée aux abonnés <b>→</b></div></a>';
      f.firstChild.addEventListener('click', function (e) {
        e.preventDefault();
        var b = pw.querySelector('a.gh-btn,button,a');
        if (b && b.click) b.click(); else pw.scrollIntoView({ behavior: 'smooth', block: 'center' });
      });
      return {};
    },
    // Tout s'efface autour du paragraphe.
    focus: function (s, api) {
      api.root.classList.add('phm-dim');
      s.els.forEach(function (e) { e.classList.add('phm-ft'); });
      return { always: true, update: function (p, m) { var on = m.center > 0.66; if (on !== s._f) { s._f = on; api.root.classList.toggle('phm-focus', on); } } };
    }
  };
  // Intertitre : numéro et filet qui se tracent (posé sur tous les h2 par [motion-config titles=1]).
  BASE.title = function (s) {
    var h = s.els[0]; h.classList.add('phm-h'); if (s.o.n) h.setAttribute('data-phm-n', s.o.n);
    return { line: 0.82, enter: function () { h.classList.add('phm-in'); } };
  };
  for (var k in BASE) if (!API.fx[k]) API.fx[k] = BASE[k];

  // ---------- 6. Mise en place ----------
  function start() {
    if (!gate()) return;
    var st = d.createElement('style'); st.textContent = CSS_TXT; d.head.appendChild(st);

    // balises en cartes HTML (.ph-motion) ou en paragraphes [motion …]
    var raw = [].slice.call(d.querySelectorAll('.ph-motion'));
    [].forEach.call(d.querySelectorAll('.gh-content p, .post-content p, article p'), function (p) {
      if (/^\s*\[\s*motion/.test(p.textContent) && parse(p.textContent)) { p.classList.add('ph-motion'); if (raw.indexOf(p) < 0) raw.push(p); }
    });
    if (!raw.length) return;
    var n0 = raw[0]; while (n0.parentElement && n0.parentElement.children.length === 1) n0 = n0.parentElement;
    var root = raw[0].closest('.gh-content,.post-content,.c-content') || n0.parentElement;
    var conf = {}, marks = [];
    // data-motion : la balise peut être rangée dans un attribut (div vide), pour ne laisser aucun texte dans l'extrait, le flux RSS ou la recherche
    raw.forEach(function (m) { var r = parse(m.getAttribute('data-motion') || m.textContent); if (!r) return; if (r.config) for (var a in r.o) conf[a] = r.o[a]; else marks.push({ m: m, r: r }); });
    var slug = conf.slug || location.pathname.replace(/\/+$/, '').split('/').pop();
    var base = conf.base || (script && script.getAttribute('data-base')) || (BUCKET + slug + '/');
    if (base.slice(-1) !== '/') base += '/';
    function url(x) { return /^(https?:)?\/\//.test(x) ? x : base + x; }

    function build() {
      if (getComputedStyle(root).position === 'static') root.style.position = 'relative';
      root.style.isolation = 'isolate';
      var stage = d.createElement('div'); stage.id = 'phm-stage'; stage.className = 'phm'; stage.setAttribute('aria-hidden', 'true');
      root.appendChild(stage);   // en dernier : ne touche pas aux règles :first-child du thème
      var scenes = [];
      // partition éventuelle du pack : lignes [motion … at="début du paragraphe"]
      API._score.forEach(function (line) {
        var r = parse(line); if (!r || !r.o.at) return;
        var kids = root.children, at = r.o.at.trim();
        for (var i = 0; i < kids.length; i++) if (!isMarker(kids[i]) && kids[i].textContent.trim().indexOf(at) === 0) { marks.push({ start: kids[i], r: r }); break; }
      });
      function make(fx, o, els) {
        var factory = API.fx[fx]; if (!factory || !els.length) return;
        var s = { fx: fx, o: o, els: els, on: false };
        var api = {
          root: root, stage: stage, url: url, clamp: clamp,
          h: function (html) { var t = d.createElement('div'); t.innerHTML = html; var e = t.firstElementChild; stage.appendChild(e); return e; },
          over: function (on) { els.forEach(function (e) { e.classList.add('phm', 'phm-pan'); e.classList.toggle('phm-over', on); }); },
          // bloc de hauteur fixe posé sous le passage : la scène s'anime alors selon la position de ce bloc
          figure: function (hgt) {
            var f = d.createElement('div'); f.className = 'phm phm-fig'; f.setAttribute('aria-hidden', 'true'); f.style.height = hgt + 'px';
            var last = els[els.length - 1];
            // Core Web Vitals : un bloc ne s'insère dans le texte que SOUS l'écran du lecteur. Dans l'écran ou au-dessus (lecteur déjà
            // descendu : rechargement, retour en arrière, défilement avant la fin du chargement), la figure est abandonnée pour cette
            // lecture : mieux vaut une figure en moins qu'une page qui saute.
            if (!sous(last)) { s.skip = true; return f; }
            last.parentNode.insertBefore(f, last.nextSibling); s.els = [f]; s.fig = f; return f;
          }
        };
        try {
          s.h = factory(s, api) || {}; s._over = api.over;
          // ligne de déclenchement : où le haut du passage doit arriver dans l'écran (0 = haut, 1 = bas)
          s.line = +o.at || s.h.line || (s.fig ? 0.84 : 0.66);
          scenes.push(s);
        } catch (err) { /* une scène ratée ne bloque pas les autres */ }
      }
      marks.forEach(function (mk) { var t = targetsFrom(mk.start || topChild(mk.m, root).nextElementSibling, mk.r.o); if (t.length) make(mk.r.fx, mk.r.o, t); });
      if (conf.titles) [].filter.call(root.querySelectorAll('h2'), function (h) { return !h.closest(KEEP) && !h.closest('.ph-motion'); }).forEach(function (h, i) { make('title', { n: (i < 9 ? '0' : '') + (i + 1) }, [h]); });
      var prog = null;
      if (conf.progress) { prog = d.createElement('div'); prog.id = 'phm-prog'; prog.setAttribute('aria-hidden', 'true'); d.body.appendChild(prog); }

      // vrai si ce qui suit e commence sous l'écran : y insérer un bloc ne déplace rien de visible
      function sous(e) { return e.getBoundingClientRect().bottom > w.innerHeight; }
      // placement des cartes : marge si la place existe, sinon sous le paragraphe
      function layout() {
        var W = d.documentElement.clientWidth, rr = root.getBoundingClientRect();
        cards.forEach(function (c) {
          var t = c.s.els[c.s.els.length - 1], r = t.getBoundingClientRect(), o = c.s.o;
          var right = W - r.right, left = r.left, side = o.side === 'left' ? 'left' : 'right';
          if ((side === 'right' ? right : left) < 300) side = side === 'right' ? 'left' : 'right';
          var room = side === 'right' ? right : left;
          if (room >= 300) {
            var cw = Math.min(260, room - 92);   // 28 de marge + 40 de course d'entrée + 24 de bord
            c.el.classList.remove('phm-flow'); c.el.classList.add('phm-side'); c.el.classList.toggle('phm-left', side === 'left');
            if (c.el.parentNode !== root) root.appendChild(c.el);
            c.el.style.width = cw + 'px';
            c.el.style.top = (r.top - rr.top + 4) + 'px';
            c.el.style.left = (side === 'right' ? r.right - rr.left + 28 : r.left - rr.left - cw - 28) + 'px';
          } else {
            c.el.classList.remove('phm-side', 'phm-left'); c.el.classList.add('phm-flow');
            c.el.style.width = ''; c.el.style.top = ''; c.el.style.left = '';
            // même règle que les figures : jamais d'insertion dans l'écran du lecteur ni au-dessus (la carte attend, ou est abandonnée)
            if (t.nextElementSibling !== c.el) { if (r.bottom > w.innerHeight) t.parentNode.insertBefore(c.el, t.nextSibling); else if (c.el.parentNode) c.el.parentNode.removeChild(c.el); }
          }
        });
        // Course libre de chaque carte de marge : jusqu'à la carte suivante du même côté, la fin de la section (prochain intertitre)
        // ou le paywall, et jamais plus de 90 % d'un écran. Moins de 140 px de voie libre : la carte ne suit pas.
        var vh = w.innerHeight, pwl = d.querySelector(STOP), fin = (pwl ? pwl.getBoundingClientRect().top - rr.top : rr.height) - 24;
        var marge = cards.filter(function (c) { c.run = 0; return c.el.classList.contains('phm-side'); });
        marge.forEach(function (c) { c.y0 = parseFloat(c.el.style.top) || 0; c.hh = c.el.offsetHeight; });
        marge.sort(function (a, b) { return a.y0 - b.y0; });
        marge.forEach(function (c, i) {
          var lim = fin, n, e = c.s.els[c.s.els.length - 1].nextElementSibling, g = c.el.classList.contains('phm-left');
          for (n = i + 1; n < marge.length; n++) if (marge[n].el.classList.contains('phm-left') === g) { lim = Math.min(lim, marge[n].y0 - 28); break; }
          for (; e; e = e.nextElementSibling) if (e.tagName === 'H2') { lim = Math.min(lim, e.getBoundingClientRect().top - rr.top - 16); break; }
          var run = Math.min(vh * 0.9, lim - (c.y0 + c.hh));
          if (run >= 140 && c.s.o.follow !== '0') c.run = run;
        });
      }
      layout();

      var ticking = false, dead = false;
      var pw = d.querySelector(STOP), guard = false;
      function frame() {
        ticking = false; if (dead) return;
        try {
          var vh = w.innerHeight, i, s, rr = prog && root.getBoundingClientRect();
          if (pw) { var pr = pw.getBoundingClientRect(), g = pr.top < vh * 0.92 && pr.bottom > 0; if (g !== guard) { guard = g; root.classList.toggle('phm-pw', g); } }
          if (prog) prog.style.transform = 'scaleX(' + clamp((vh * 0.5 - rr.top) / rr.height).toFixed(4) + ')';
          for (i = 0; i < scenes.length; i++) { s = scenes[i]; s._t = s.els[0].getBoundingClientRect().top; s._b = s.els[s.els.length - 1].getBoundingClientRect().bottom; }
          for (i = 0; i < scenes.length; i++) {
            s = scenes[i];
            var hgt = s._b - s._t, p = clamp((vh - s._t) / (vh + hgt));
            var line = s.line;
            var m = { vh: vh, top: s._t, bottom: s._b, line: line, read: clamp((vh * line - s._t) / (vh * 0.42 + hgt)), center: 1 - Math.min(1, Math.abs((s._t + s._b) / 2 - vh / 2) / (vh * 0.5 + hgt / 2)) };
            var near = s._b > -vh && s._t < vh * 2;
            // une scène de fond (solo) ne s'allume que quand son passage occupe le milieu de l'écran
            var on = s.h.solo ? (s._t < vh * (+s.o.at || 0.68) && s._b > vh * 0.3) : (s._t < vh * line && s._b > vh * 0.1);
            s._c = m.center;
            if (near && s.h.near) s.h.near();
            if (on && !s.on) { s.on = true; if (s.fig) s.fig.classList.add('phm-in'); if (s.h.enter) s.h.enter(); }
            if ((on || (s.h.always && near)) && s.h.update) s.h.update(p, m);
            if (!on && s.on) { s.on = false; if (s.h.leave) s.h.leave(s._t >= vh * line ? -1 : 1); }
          }
          // une seule scène de fond visible à la fois : celle qui est la plus au centre
          var best = null;
          for (i = 0; i < scenes.length; i++) { s = scenes[i]; if (s.h.solo && s.on && (!best || s._c > best._c)) best = s; }
          for (i = 0; i < scenes.length; i++) {
            s = scenes[i]; if (!s.h.solo) continue;
            var vis = s === best;
            if (vis !== !!s._vis) { s._vis = vis; s.h.solo.classList.toggle('phm-on', vis); if (s.h.panel !== false) s._over(vis); }
          }
        } catch (err) { dead = true; root.classList.add('phm-fail'); }
      }
      function tick() { if (!ticking) { ticking = true; requestAnimationFrame(frame); } }
      w.addEventListener('scroll', tick, { passive: true });
      var rt; function relayout() { clearTimeout(rt); rt = setTimeout(function () { layout(); tick(); }, 150); }
      w.addEventListener('resize', relayout);
      w.addEventListener('load', relayout);
      if (w.ResizeObserver) new ResizeObserver(relayout).observe(root);
      tick();
      API.scenes = scenes; API.refresh = relayout;
    }

    if (conf.pack) {
      var sc = d.createElement('script'); sc.src = url(conf.pack); sc.async = true;
      var went = false, go = function () { if (!went) { went = true; build(); } };
      sc.onload = go; sc.onerror = go; setTimeout(go, 4000);
      d.head.appendChild(sc);
    } else build();
  }

  if (d.readyState === 'loading') d.addEventListener('DOMContentLoaded', start); else start();
})();
