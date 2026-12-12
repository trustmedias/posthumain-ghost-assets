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
  var API = w.PHMotion = { version: '1.6.2', fx: {}, _score: [] };
  API.register = function (name, factory) { API.fx[name] = factory; };
  API.score = function (lines) { API._score = API._score.concat(lines || []); };

  function clamp(x) { return x < 0 ? 0 : x > 1 ? 1 : x; }

  // ---------- 1. Faut-il animer cette page, sur cet appareil ? ----------
  function gate() {
    var m = q.get('motion');
    if (m === 'off') return false;
    var forced = m === 'on' || (script && script.getAttribute('data-force') !== null) || !!d.getElementById('ph-motion-essai');
    if (!forced && !d.body.classList.contains('tag-hash-motion')) return false;
    if (m === 'on' || d.getElementById('ph-motion-essai')) return true;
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
    '.phm-card.phm-flow{margin:1.3em 0 0}',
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
    '.phm-fig{position:relative;box-sizing:border-box;margin:1.9em 0 0;color:var(--f);font-family:"Fira Mono",Menlo,Consolas,monospace;font-size:12px;line-height:1.35;opacity:0;transform:translate3d(0,20px,0);transition:opacity .7s ease,transform .9s cubic-bezier(.2,.8,.2,1)}',
    '.phm-fig.phm-in{opacity:1;transform:none}',
    '.phm-lock{margin:1.6em 0 0}',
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
    '.phm-fail .phm-w,.phm-fail .phm-fade,.phm-fail .phm-card,.phm-fail>*{opacity:1!important;filter:none!important;transform:none!important}',
    // ----- bibliothèque de scènes (1.5.0) : figures en flux, sans couleur de fond (le mode clair du site les efface) -----
    '.phl .phm-cap{margin:0 0 10px}',
    '.phl-n{font-size:clamp(34px,9.5vw,58px);font-weight:700;line-height:1;color:var(--a);white-space:nowrap;margin:0 0 14px}',
    '.phl-rail{position:relative;height:6px;margin:0 0 8px}',
    '.phl-rail:before{content:"";position:absolute;left:0;right:0;top:2px;border-top:2px solid currentColor;opacity:.22}',
    '.phl-rail i{position:absolute;left:0;right:0;top:0;border-top:6px solid var(--a);border-radius:3px;transform-origin:0 50%;transform:scaleX(0);will-change:transform}',
    '.phl-ja{position:relative;height:17px}',
    '.phl-ja span{position:absolute;top:0;white-space:nowrap;opacity:.4;transition:opacity .3s ease}.phl-ja span.on{opacity:1}',
    '.phl-rw{display:flex;align-items:center;gap:8px;min-height:20px;margin:0 0 6px;--k:0}',
    '.phl-rw:last-child{margin-bottom:0}',
    '.phl-rw .l{flex:0 0 var(--lw,78px);opacity:.7;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
    '.phl-rw .t{flex:1 1 40px;position:relative;height:10px}',
    '.phl-rw .t i{position:absolute;left:0;top:0;bottom:0;box-sizing:border-box;border:1.5px solid var(--a);box-shadow:inset 0 0 0 9px var(--a);border-radius:2px;transform-origin:0 50%;transform:scaleX(var(--k));will-change:transform}',
    '.phl-rw .v{flex:0 0 var(--vw,74px);text-align:right;font-weight:700;white-space:nowrap;opacity:calc(.25 + var(--k)*.75)}',
    '.phl-pile .phl-rw{flex-wrap:wrap;row-gap:3px;margin-bottom:10px}.phl-pile .phl-rw .l{flex:0 0 100%;white-space:normal}',
    '.phl-gr{display:grid;gap:4px;margin:0 0 10px}',
    '.phl-gr i{box-sizing:border-box;height:30px;border:1.5px solid currentColor;border-radius:2px;opacity:.28;font-style:normal;text-align:center;line-height:27px;overflow:hidden;transition:opacity .25s ease,box-shadow .25s ease,border-color .25s ease}',
    '.phl-gr i.on{opacity:1;border-color:var(--a);box-shadow:inset 0 0 0 16px var(--a)}',
    '.phl-al .phl-gr i.on{border-color:var(--r);box-shadow:inset 0 0 0 16px var(--r)}',
    '.phl-bru .phl-gr i{opacity:1}',
    '.phl-bru .phl-gr i.on{opacity:.42;border-style:dashed;border-color:currentColor;box-shadow:inset 0 0 0 16px rgba(160,166,172,.3)}',
    '.phl-gr.pt{gap:6px 2%}',
    '.phl-gr.pt i{height:15px;border-style:dashed;border-color:var(--a);opacity:0;transform:scale(.4);transition:opacity .2s ease,transform .3s cubic-bezier(.2,1.4,.4,1)}',
    '.phl-gr.pt i.on{opacity:1;transform:none;box-shadow:none}',
    '.phl-al .phl-gr.pt i,.phl-al .phl-gr.pt i.on{border-color:var(--r);box-shadow:none}',
    '.phl-pd{line-height:1.45}.phl-pd b{font-size:15px;color:var(--a)}',
    '.phl-al .phl-n,.phl-al .phl-pd b,.phl-bru .phl-pd b{color:var(--r)}',
    '.phl-al .phl-rail i{border-top-color:var(--r)}',
    '.phl-al .phl-rw .t i{border-color:var(--r);box-shadow:inset 0 0 0 9px var(--r)}',
    '.phl-ch{display:flex;flex-wrap:wrap;gap:7px;margin:0 0 12px}',
    '.phl-ch span{box-sizing:border-box;max-width:100%;border:1.5px solid currentColor;border-radius:3px;padding:4px 8px;opacity:.38;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;transition:opacity .3s ease,border-color .3s ease}',
    '.phl-ch span i{font-style:normal;opacity:0;color:var(--a);transition:opacity .3s ease}',
    '.phl-ch span.on{opacity:1;border-color:var(--a)}.phl-ch span.on i{opacity:1}',
    '.phl-al .phl-ch span.on{border-color:var(--r)}.phl-al .phl-ch span i{color:var(--r)}',
    '.phl-bal{position:relative;height:100px}',
    '.phl-pv{position:absolute;left:50%;top:12px;height:74px;border-left:2px solid currentColor;opacity:.3}',
    '.phl-pv:after{content:"";position:absolute;left:-22px;width:42px;bottom:0;border-top:2px solid currentColor}',
    '.phl-be{position:absolute;left:12%;right:12%;top:12px;border-top:2px solid currentColor;transform-origin:50% 0;transform:rotate(var(--t,0deg));will-change:transform}',
    '.phl-be span{position:absolute;top:12px;max-width:48%;font-weight:700;font-size:13px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;transform:rotate(calc(var(--t,0deg)*-1));transition:color .4s ease}',
    '.phl-be .a{left:0;transform-origin:0 0}.phl-be .b{right:0;transform-origin:100% 0}',
    '.phl-be.ka .a,.phl-be.kb .b{color:var(--a)}.phl-al .phl-be.ka .a,.phl-al .phl-be.kb .b{color:var(--r)}',
    '.phl-fr{position:relative}',
    '.phl-fr:before{content:"";position:absolute;left:5px;top:6px;bottom:6px;border-left:2px solid currentColor;opacity:.22}',
    '.phl-rf{position:absolute;left:5px;top:6px;bottom:6px;border-left:2px solid var(--a);transform-origin:50% 0;transform:scaleY(0);will-change:transform}',
    '.phl-ev{position:relative;display:flex;gap:10px;padding:0 0 13px 26px;line-height:1.35;opacity:.35;transition:opacity .35s ease,color .35s ease}',
    '.phl-ev:last-child{padding-bottom:0}',
    '.phl-ev>i{position:absolute;left:0;top:2px;width:8px;height:8px;border:2px solid currentColor;border-radius:50%;transition:border-color .35s ease,box-shadow .35s ease}',
    '.phl-ev>b{flex:0 0 var(--dw,92px);white-space:nowrap}',
    '.phl-ev.on{opacity:1}.phl-ev.on>i{border-color:var(--a);box-shadow:inset 0 0 0 5px var(--a)}.phl-ev.fin.on{color:var(--a)}',
    // mode clair : le site force tout texte en noir ; les couleurs qui portent le sens sont redonnées ici
    'html.white-mode body .phl-n,html.white-mode body .phl-pd b,html.white-mode body .phl-ch span.on i,html.white-mode body .phl-ev.fin.on,html.white-mode body .phl-ev.fin.on *,html.white-mode body .phl-be.ka .a,html.white-mode body .phl-be.kb .b{color:#00843d!important}',
    'html.white-mode body .phl-al .phl-n,html.white-mode body .phl-al .phl-pd b,html.white-mode body .phl-bru .phl-pd b,html.white-mode body .phl-al .phl-ch span.on i,html.white-mode body .phl-al .phl-be.ka .a,html.white-mode body .phl-al .phl-be.kb .b{color:#d92626!important}',
    // fonds
    '.phl-st{left:0;top:0;width:100%;height:100%;--o:.9}',
    '.phl-st i{position:absolute;width:0;height:0;border:1px solid currentColor;border-radius:50%}',
    '.phl-st i.g{border-width:1.5px;border-color:var(--a)}',
    '.phl-st svg{position:absolute;left:0;top:0;width:100%;height:100%;max-width:none;overflow:visible}',
    '.phl-st .cn{fill:none;stroke:var(--a);stroke-width:1.2px;stroke-linejoin:round;opacity:.5}',
    '.phl-fog{left:0;top:0;width:100%;height:100%;--o:1}',
    '.phl-fog i{position:absolute;width:1px;height:1px;border-radius:50%;box-shadow:0 0 110px 80px rgba(190,196,202,.1);will-change:transform}',
    'html.white-mode .phl-fog i{box-shadow:0 0 110px 80px rgba(90,96,102,.12)}',
    '.phl-wm span{position:absolute;left:50%;top:0;white-space:nowrap;font-family:"Fira Mono",Menlo,Consolas,monospace;font-weight:700;font-size:clamp(30px,9.4vw,150px);line-height:1;opacity:.075;will-change:transform,letter-spacing}',
    '@media (max-width:700px){.phl-wm span{opacity:.055}}',
    '#phm-stage>svg{max-width:none}',
    // onde : deux ondes partent du mot, qui change de couleur. Rien ne bouge dans le texte.
    '.phl-on{position:relative;transition:color .3s ease}.phl-on.go{color:var(--r)}.phl-on.ok.go{color:var(--a)}',
    'html.white-mode body .phl-on.go{color:#d92626!important}html.white-mode body .phl-on.ok.go{color:#00843d!important}',
    '.phl-on>i{position:absolute;left:50%;top:50%;width:12px;height:12px;margin:-7px 0 0 -7px;border:2px solid var(--r);border-radius:50%;opacity:0;pointer-events:none}',
    '.phl-on.ok>i{border-color:var(--a)}',
    'html.white-mode body .phl-on>i{background-color:transparent!important}',
    '.phl-on.go>i{animation:phlon 1s ease-out 1}.phl-on.go>i+i{animation-delay:.22s}',
    '@keyframes phlon{0%{opacity:.9;transform:scale(1)}100%{opacity:0;transform:scale(15)}}',
    '@media (prefers-reduced-motion:reduce){.phl-on.go>i{animation:none}}',
    // filets : deux traits se tendent au-dessus et au-dessous d'une citation
    '.phl-rg{position:relative}',
    '.phl-rg>.co{position:absolute;left:-18px;right:-18px;top:-12px;bottom:-12px;pointer-events:none}',
    '@media (max-width:700px){.phl-rg>.co{left:-11px;right:-11px}}',
    '.phl-rg>.co i{position:absolute;left:0;right:0;border-top:2px solid var(--a);transform:scaleX(var(--k,0));will-change:transform}',
    '.phl-rg>.co i:nth-child(1){top:0;transform-origin:0 50%}.phl-rg>.co i:nth-child(2){top:6px;transform-origin:0 50%;opacity:.45}',
    '.phl-rg>.co i:nth-child(3){bottom:6px;transform-origin:100% 50%;opacity:.45}.phl-rg>.co i:nth-child(4){bottom:0;transform-origin:100% 50%}',
    'html.white-mode body .phl-rg>.co,html.white-mode body .phl-rg>.co i{background-color:transparent!important}',
    // net : le texte sort du flou en arrivant à hauteur des yeux
    '.phl-nt{will-change:filter}',
    '.phm-fail .phl-nt{filter:none!important}',
    // mise en avant (focus) : ce qui suit le paragraphe mis en avant se rallume seul
    '.phm-dim.phm-focus>.phm-fs.phm-fs{opacity:1}',
    // scène dessinée sur mesure : le dessin vit dans un arbre isolé, sa boîte garde ses proportions
    '.phl-sc{max-width:560px}',
    // scène dessinée : enfermée dans sa boîte (rien ne dépasse, rien n'agit sur la mise en page autour)
    '.phl-sch{position:relative;height:0;overflow:hidden;contain:layout paint style}',
    '.phl-scf{position:absolute;overflow:hidden;contain:strict;pointer-events:none}',
    // cadre du dernier paragraphe, et effets dans les mots (dissolution, effondre, surligne)
    '.phm-fin{position:relative}',
    '.phm-fin .fr{position:absolute;left:-18px;top:-14px;width:calc(100% + 36px);max-width:none;height:calc(100% + 28px);max-height:none;pointer-events:none;overflow:visible}',
    '@media (max-width:700px){.phm-fin .fr{left:-11px;width:calc(100% + 22px)}}',
    'html.white-mode body .phm-fin .fr,html.white-mode body .phm-fin .fr *{background-color:transparent!important}',
    '.phm-fin .hl{text-decoration:underline;text-decoration-color:transparent;text-decoration-thickness:3px;text-underline-offset:5px;transition:color .5s ease,text-decoration-color .5s ease}',
    '.phm-fin .hl.on{color:var(--a);text-decoration-color:var(--a)}',
    '.phm-fin a{transition:text-shadow 1.2s ease}',
    '.phm-fin a.pl{text-shadow:0 0 12px rgba(0,255,119,.45);animation:phmpl 2.8s ease-in-out 3}',
    '@keyframes phmpl{0%,100%{text-shadow:0 0 12px rgba(0,255,119,.45)}50%{text-shadow:0 0 6px rgba(0,255,119,.95),0 0 22px rgba(0,255,119,.8),0 0 44px rgba(0,255,119,.45)}}',
    'html.white-mode body .phm-fin a.pl{text-shadow:0 0 12px rgba(0,163,76,.5)}',
    '@media (prefers-reduced-motion:reduce){.phm-fin a.pl{animation:none}}',
    '.phm-tx{position:relative}',
    '.phm-dv{display:inline-block;position:relative}',
    '.phm-dv.phm-dp{display:inline}',
    '.phm-dg{position:absolute;left:0;top:0;white-space:nowrap;display:none;pointer-events:none;-webkit-user-select:none;user-select:none}',
    '.phm-dv.on>.phm-dg{display:block}',
    '.phm-dv.on>.phm-do{visibility:hidden}',
    'html.white-mode body .phm-tx .phm-dg{background-color:transparent!important}',
    '.phm-dl{--q:clamp(0,calc((var(--k,0) - var(--d,0))*var(--g,1)),1)}',
    '.phm-dis .phm-dv.on .phm-dl{display:inline-block;transform:translate(calc(var(--x)*var(--q)),calc(var(--y)*var(--q))) rotate(calc(var(--rt)*var(--q))) scale(calc(1 - var(--q)*.45));opacity:calc(1 - var(--q)*1.25)}',
    '.phm-dis .phm-dp{opacity:calc(1 - var(--k,0)*1.25)}',
    '.phm-dis .phm-dv.off{opacity:0}',
    '.phm-dis .phm-dv.on:after{content:"";position:absolute;left:50%;top:45%;width:2px;height:2px;border-radius:50%;pointer-events:none;color:var(--a);box-shadow:-.9em .1em 0 0,-.35em -.3em 0 0,.2em .2em 0 0,.7em -.15em 0 0,1.1em .25em 0 0;transform:translate(calc(var(--sx,6px)*var(--k,0)),calc(var(--k,0)*-2.1em)) scale(calc(.6 + var(--k,0)*.8));opacity:calc(var(--k,0)*(1 - var(--k,0))*3.6)}',
    '.phm-ef .phm-dv.on .phm-dl{display:inline-block;transform-origin:0 100%;transform:translate(0,calc(var(--y)*var(--q))) rotate(calc(var(--rt)*var(--q)));transition:color .45s ease}',
    '.phm-ef.rg .phm-dv.on .phm-dl{color:var(--r)}',
    'html.white-mode body .phm-ef.rg .phm-dv.on .phm-dl{color:#d92626!important}',
    '.phm-sl{background-image:linear-gradient(rgba(0,255,119,.34),rgba(0,255,119,.34));background-repeat:no-repeat;background-position:0 88%;background-size:calc(var(--p,0)*100%) .52em}',
    'html.white-mode body .phm-tx .phm-sl{background-color:transparent!important;background-image:linear-gradient(rgba(0,163,76,.3),rgba(0,163,76,.3))!important;background-repeat:no-repeat!important;background-position:0 88%!important;background-size:calc(var(--p,0)*100%) .52em!important}',
    '.phm-fail .phm-dv,.phm-fail .phm-dl{opacity:1!important;transform:none!important}',
    '.phm-fail .phm-do{visibility:visible!important}',
    '.phm-fail .phm-dg{display:none!important}'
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

  // ---------- 5 bis. Bibliothèque de scènes (1.5.0, 12/12/2026) ----------
  // Demande de Jonathan : que le bouton du Writinglab atteigne le niveau des deux articles animés à la main (l'édito du 11/12/2026 et
  // « Comment j'ai créé Trust My Science »). Leurs scènes sont reprises ici, GÉNÉRALISÉES : plus rien de propre à un article, tout ce
  // qui est montré (chiffres, dates, mots, libellés) vient de la balise. Mode d'emploi de chaque scène : motion/README.md.
  // Un pack d'article peut toujours redéfinir une scène du même nom (PHMotion.register) : c'est le pack qui gagne.
  var LIB = {}, uid = 0, FOCUS_DEBUT = 0.4;
  function esc(x) { var t = d.createElement('i'); t.textContent = x == null ? '' : x; return t.innerHTML; }
  function liste(v, max) { return String(v == null ? '' : v).split('|').map(function (x) { return x.trim(); }).filter(Boolean).slice(0, max || 12); }
  function num(v) { var n = parseFloat(String(v).replace(/[\s  ]/g, '').replace(',', '.').replace('−', '-')); return isNaN(n) ? null : n; }
  function decs(v) { return (String(v).replace(/[\s  ]/g, '').split(/[.,]/)[1] || '').length; }
  function valeurs(v, max) { var bruts = liste(v, max), V = bruts.map(num); return V.some(function (x) { return x === null; }) ? null : { V: V, dec: Math.max.apply(null, bruts.map(decs).concat(0)), n: V.length }; }
  function cap(t) { return t ? '<div class="phm-cap">' + esc(t) + '</div>' : ''; }
  function suite(seed) { seed = seed % 2147483647 || 7; return function () { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; }; }
  function graine(t) { var h = 7, i; t = String(t || ''); for (i = 0; i < t.length; i++) h = (h * 31 + t.charCodeAt(i)) % 2147483647; return h; }
  function pas(x, n) { return Math.round(x * n) / n; }
  function ton(o) { return o.tone === 'alert' ? ' phl-al' : o.tone === 'brume' ? ' phl-bru' : ''; }
  // Figure posée dans le fil du texte, à hauteur libre : son contenu est en flux (il peut passer à la ligne sur téléphone). Comme toute
  // figure, elle n'est insérée que SOUS l'écran du lecteur (api.figure), donc sans décalage visible.
  function flux(api, cls, html) { var f = api.figure(0); f.style.height = 'auto'; f.className += ' phl' + (cls ? ' ' + cls : ''); f.innerHTML = html; return f; }
  // « {n} » dans une légende : l'endroit où s'écrit le nombre animé ; sans cela, le nombre vient en tête.
  function legende(label, cls) {
    if (!label) return '';
    var t = esc(label), b = '<b class="n' + (cls || '') + '">0</b>';
    return '<div class="phl-pd">' + (t.indexOf('{n}') >= 0 ? t.replace('{n}', b) : b + ' ' + t) + '</div>';
  }

  // ----- Figures -----

  // Compteur : un nombre court d'une valeur à l'autre en passant par chaque palier, sous lui un fil qui se remplit et les repères
  // (dates, étapes). Échelle logarithmique entre deux paliers quand les ordres de grandeur s'envolent (de 1 à un million).
  // values="1|50000|300000|800000|1100000" labels="2016|fin 2016|2017|2018|2020" title="Abonnés Facebook" unit= tone=alert
  LIB.compteur = function (s, api) {
    var o = s.o, D = valeurs(o.values, 6); if (!D || D.n < 2) return {};
    var V = D.V, n = D.n, L = liste(o.labels, 6), min = Math.min.apply(null, V), max = Math.max.apply(null, V);
    var log = min > 0 && max / min >= 50, unit = o.unit ? ' ' + o.unit : '', h = '';
    if (L.length === n) {
      // sur un écran étroit, des repères trop longs se chevaucheraient : on ne garde alors que le premier et le dernier
      var serre = L.join('').length * 7.3 + (n - 1) * 12 > (s.els[0].offsetWidth || 320);
      h = '<div class="phl-ja">' + L.map(function (l, i) {
        return '<span style="left:' + (i * 100 / (n - 1)).toFixed(1) + '%;transform:translateX(' + (i === 0 ? '0' : i === n - 1 ? '-100%' : '-50%') + ')' + (serre && i > 0 && i < n - 1 ? ';display:none' : '') + '">' + esc(l) + '</span>';
      }).join('') + '</div>';
    }
    var f = flux(api, 'phl-cpt' + ton(o), cap(o.title) + '<div class="phl-n">' + esc(fmt(V[0], D.dec) + unit) + '</div><div class="phl-rail"><i></i></div>' + h);
    var nb = f.querySelector('.phl-n'), fi = f.querySelector('.phl-rail i'), Y = f.querySelectorAll('.phl-ja span'), vu = -1;
    return {
      update: function (p) {
        var t = pas(clamp((p - 0.3) / 0.3), 200); if (t === vu) return; vu = t;
        var x = t * (n - 1), i = Math.min(n - 2, Math.floor(x)), u = x - i, a = V[i], b = V[i + 1];
        var v = t >= 1 ? V[n - 1] : u < 0.001 ? a : log ? Math.exp(Math.log(a) + (Math.log(b) - Math.log(a)) * u) : a + (b - a) * u;
        // en route, un nombre entier s'arrondit à deux chiffres significatifs (pas de 483 271 qui défile) ; aux paliers, la valeur exacte
        if (!D.dec && t < 1 && u >= 0.001 && Math.abs(v) >= 100) { var m = Math.pow(10, Math.floor(Math.log(Math.abs(v)) / Math.LN10) - 1); v = Math.round(v / m) * m; }
        nb.textContent = fmt(v, D.dec) + unit;
        fi.style.transform = 'scaleX(' + t.toFixed(3) + ')';
        for (var j = 0; j < Y.length; j++) Y[j].classList.toggle('on', x >= j - 0.001);
      }
    };
  };

  // Barres : une série de valeurs à l'échelle, une ligne par valeur, qui se remplissent l'une après l'autre (un tableau en image).
  // labels="2016|2017|2018" values="100000|1000000|2000000" title="Visiteurs par mois" unit= tone=alert
  LIB.barres = function (s, api) {
    var o = s.o, D = valeurs(o.values, 7), L = liste(o.labels, 7);
    if (!D || D.n < 2 || L.length !== D.n || Math.min.apply(null, D.V) < 0) return {};
    var max = Math.max.apply(null, D.V) || 1, unit = o.unit ? ' ' + o.unit : '';
    var T = D.V.map(function (v) { return fmt(v, D.dec) + unit; });
    var lw = Math.max.apply(null, L.map(function (l) { return l.length; })) * 7.3 + 4, vw = Math.max.apply(null, T.map(function (t) { return t.length; })) * 7.3 + 4;
    var pile = lw + vw > (s.els[0].offsetWidth || 320) * 0.56;   // libellés longs : le nom passe au-dessus de sa barre
    var h = cap(o.title);
    D.V.forEach(function (v, i) { h += '<div class="phl-rw"><span class="l">' + esc(L[i]) + '</span><span class="t"><i style="width:' + Math.max(1.2, v / max * 100).toFixed(1) + '%"></i></span><span class="v">' + esc(T[i]) + '</span></div>'; });
    var f = flux(api, 'phl-bar' + ton(o) + (pile ? ' phl-pile' : ''), h);
    f.style.setProperty('--lw', Math.ceil(lw) + 'px'); f.style.setProperty('--vw', Math.ceil(vw) + 'px');
    var B = f.querySelectorAll('.phl-rw'), vu = -1, pasr = Math.min(0.14, 0.58 / B.length);
    return {
      update: function (p) {
        var t = pas(clamp((p - 0.3) / 0.32), 100); if (t === vu) return; vu = t;
        for (var i = 0; i < B.length; i++) B[i].style.setProperty('--k', clamp((t - i * pasr) / 0.42).toFixed(2));
      }
    };
  };

  // Grille : « on » cases sur « of » se remplissent une à une pendant qu'un nombre compte (18 heures sur 24, 12 mois, 50 articles).
  // on=18 of=24 title="Une journée" label="jusqu’à {n} h de travail sur 24" cells="M|A|M|…" tone=alert|brume cols=10
  // Jusqu'à 24 cases : grandes cases pleines ; au-delà (100 au plus) : petites cases en pointillé qui tombent.
  LIB.grille = function (s, api) {
    var o = s.o, of = Math.round(num(o.of)), on = Math.round(num(o.on));
    if (!(of >= 2 && of <= 100) || !(on >= 0 && on <= of)) return {};
    var C = liste(o.cells, 100), petit = of > 24, lettres = !petit && C.length === of && of <= 12;
    var cols = Math.max(2, Math.min(of, Math.round(num(o.cols)) || (petit ? 10 : of))), h = cap(o.title) + '<div class="phl-gr' + (petit ? ' pt' : '') + '" style="grid-template-columns:repeat(' + cols + ',1fr)">', i;
    for (i = 0; i < of; i++) h += '<i>' + (lettres ? esc(C[i]) : '') + '</i>';
    var f = flux(api, 'phl-gri' + ton(o), h + '</div>' + legende(o.label));
    var K = f.querySelectorAll('.phl-gr i'), nb = f.querySelector('.n'), vu = -1;
    return {
      update: function (p) {
        var k = Math.round(clamp((p - 0.3) / 0.3) * on); if (k === vu) return; vu = k;
        for (var j = 0; j < of; j++) K[j].classList.toggle('on', j < k);
        if (nb) nb.textContent = k;
      }
    };
  };

  // Puces : les éléments d'une énumération s'allument un à un, avec une mention répétée si on veut (« · moi ») et un compteur.
  // items="Blog|Développement|Modération" mark="· moi" title="Qui s’en occupe ?" label="{n} postes · 1 personne" tone=alert
  LIB.puces = function (s, api) {
    var o = s.o, R = liste(o.items, 12); if (R.length < 2) return {};
    var f = flux(api, 'phl-pu' + ton(o), cap(o.title) + '<div class="phl-ch">' + R.map(function (r) { return '<span>' + esc(r) + (o.mark ? ' <i>' + esc(o.mark) + '</i>' : '') + '</span>'; }).join('') + '</div>' + legende(o.label));
    var C = f.querySelectorAll('.phl-ch span'), nb = f.querySelector('.n'), vu = -1;
    return {
      update: function (p) {
        var k = Math.round(clamp((p - 0.3) / 0.3) * R.length); if (k === vu) return; vu = k;
        for (var j = 0; j < C.length; j++) C[j].classList.toggle('on', j < k);
        if (nb) nb.textContent = k;
      }
    };
  };

  // Balance : deux options pesées ; le fléau hésite puis penche du côté de « win » (b par défaut).
  // a="Résister" b="Lâcher" title="Le dilemme" win=a|b tone=alert
  LIB.balance = function (s, api) {
    var o = s.o; if (!o.a || !o.b) return {};
    var sens = o.win === 'a' ? -1 : 1;
    var f = flux(api, 'phl-ba' + ton(o), cap(o.title) + '<div class="phl-bal"><div class="phl-pv"></div><div class="phl-be"><span class="a">' + esc(o.a) + '</span><span class="b">' + esc(o.b) + '</span></div></div>');
    var be = f.querySelector('.phl-be'), vu = 99;
    return {
      update: function (p) {
        var t = clamp((p - 0.26) / 0.36), e = t * t * (3 - 2 * t), a = pas(-5 + 12 * e + Math.sin(t * Math.PI * 3) * 2.2 * (1 - t), 10);
        if (a === vu) return; vu = a;
        be.style.setProperty('--t', (a * sens).toFixed(1) + 'deg'); be.classList.toggle(sens > 0 ? 'kb' : 'ka', a > 4);
      }
    };
  };

  // Frise : des dates et ce qui s'y passe ; un fil descend et allume chaque étape. La dernière est mise en couleur.
  // dates="2016|Mars 2020|2023" events="Création|COVID long|Raz-de-marée IA" title="Neuf ans, en sept dates"
  LIB.frise = function (s, api) {
    var o = s.o, D = liste(o.dates, 8), E = liste(o.events, 8); if (D.length < 3 || E.length !== D.length) return {};
    var h = cap(o.title) + '<div class="phl-fr"><div class="phl-rf"></div>';
    D.forEach(function (x, i) { h += '<div class="phl-ev' + (i === D.length - 1 ? ' fin' : '') + '"><i></i><b>' + esc(x) + '</b><span>' + esc(E[i]) + '</span></div>'; });
    var f = flux(api, 'phl-fri' + ton(o), h + '</div>');
    f.style.setProperty('--dw', Math.ceil(Math.max.apply(null, D.map(function (x) { return x.length; })) * 7.3 + 8) + 'px');
    var bloc = f.querySelector('.phl-fr'), rf = f.querySelector('.phl-rf'), R = f.querySelectorAll('.phl-ev'), vu = -1, seuils = null, larg = 0;
    return {
      update: function (p) {
        var t = pas(clamp((p - 0.24) / 0.4), 100); if (t === vu) return; vu = t;
        // seuil de chaque étape : la place de son point le long du fil (les lignes n'ont pas toutes la même hauteur sur téléphone)
        if (!seuils || larg !== bloc.offsetWidth) { larg = bloc.offsetWidth; var H = Math.max(1, bloc.offsetHeight - 12); seuils = [].map.call(R, function (r) { return clamp(r.offsetTop / H); }); }
        rf.style.transform = 'scaleY(' + t.toFixed(2) + ')';
        for (var i = 0; i < R.length; i++) R[i].classList.toggle('on', t >= seuils[i] - 0.01);
      }
    };
  };

  // ----- Fonds -----

  // Ciel étoilé derrière le passage ; une constellation s'y trace à mesure qu'on lit (constellation=0 pour s'en passer).
  LIB.etoiles = function (s, api) {
    var r = suite(graine(s.els[0].textContent)), h = '<div class="phl-st">', i, trace = s.o.constellation !== '0';
    var G = [[58, 20], [66, 15], [73, 18], [80, 24], [81, 36], [91, 39], [93, 27]];
    for (i = 0; i < 64; i++) h += '<i style="left:' + (r() * 100).toFixed(1) + '%;top:' + (r() * 100).toFixed(1) + '%;opacity:' + (0.22 + r() * 0.55).toFixed(2) + '"></i>';
    if (trace) {
      G.forEach(function (g) { h += '<i class="g" style="left:' + g[0] + '%;top:' + g[1] + '%"></i>'; });
      h += '<svg viewBox="0 0 100 100" preserveAspectRatio="none"><path class="cn" pathLength="1" stroke-dasharray="1" stroke-dashoffset="1" vector-effect="non-scaling-stroke" d="M' +
        G.map(function (g) { return g[0] + ' ' + g[1]; }).join(' L') + ' L' + G[3][0] + ' ' + G[3][1] + '"/></svg>';
    }
    var el = api.h(h + '</div>'), cn = el.querySelector('.cn'), vu = -1;
    return {
      solo: el,
      update: function (p) {
        var k = pas(clamp((p - 0.22) / 0.5), 100);
        el.style.transform = 'translate3d(0,' + ((0.5 - p) * 46).toFixed(1) + 'px,0)';
        if (cn && k !== vu) { vu = k; cn.setAttribute('stroke-dashoffset', (1 - k).toFixed(2)); }
      }
    };
  };

  // Brume : des halos gris dérivent derrière le passage (maladie, flou, incertitude).
  LIB.brume = function (s, api) {
    var r = suite(graine(s.els[0].textContent)), h = '<div class="phl-fog">', V = [], i;
    for (i = 0; i < 7; i++) { h += '<i style="left:' + (5 + r() * 90).toFixed(1) + '%;top:' + (12 + r() * 76).toFixed(1) + '%"></i>'; V.push((r() - 0.5) * 2); }
    var el = api.h(h + '</div>'), B = el.querySelectorAll('i');
    return {
      solo: el,
      update: function (p) {
        var W = w.innerWidth;
        for (var j = 0; j < B.length; j++) B[j].style.transform = 'translate3d(' + ((p - 0.5) * V[j] * W * 0.3).toFixed(1) + 'px,' + ((0.5 - p) * 30 * (j % 2 ? 1 : -1)).toFixed(1) + 'px,0)';
      }
    };
  };

  // Filigrane : un mot géant, très discret, derrière SON paragraphe (il le suit à l'écran), dont les lettres se resserrent.
  // text="ILLETTRISME 2.0"
  LIB.filigrane = function (s, api) {
    if (!s.o.text) return {};
    var el = api.h('<div class="phl-wm" style="left:0;top:0;width:100%;height:100%;--o:1"><span>' + esc(s.o.text) + '</span></div>'), sp = el.firstChild;
    return {
      solo: el,
      update: function (p, m) {
        var y = (m.top + m.bottom) / 2;
        sp.style.letterSpacing = (0.5 - 0.44 * clamp(p * 1.7)).toFixed(3) + 'em';
        sp.style.transform = 'translate(-50%,' + y.toFixed(1) + 'px) translateY(-50%) scale(' + (0.9 + p * 0.22).toFixed(3) + ')';
      }
    };
  };

  // Courbe : une courbe de cours se trace derrière le texte à mesure qu'on lit. dir=down (par défaut) : elle dégringole, du vert au
  // rouge ; dir=up : elle grimpe, en vert.
  LIB.courbe = function (s, api) {
    var id = 'phmg' + (++uid), haut = s.o.dir === 'up';
    var el = api.h('<svg style="left:0;top:0;width:100%;height:100%;--o:.9"><defs><linearGradient id="' + id + '" x1="0" x2="1" y1="0" y2="0">' +
      '<stop offset="0" style="stop-color:var(--a)"/><stop offset=".5" style="stop-color:var(--a)"/><stop offset="1" style="stop-color:var(--' + (haut ? 'a' : 'r') + ')"/></linearGradient></defs>' +
      '<path class="g" fill="none" stroke="currentColor" stroke-opacity=".07" stroke-width="1"/>' +
      '<path class="w" fill="none" stroke="url(#' + id + ')" stroke-opacity=".16" stroke-width="14" stroke-linejoin="round" stroke-linecap="round"/>' +
      '<path class="c" fill="none" stroke="url(#' + id + ')" stroke-width="4" stroke-linejoin="round" stroke-linecap="round"/></svg>');
    var curve = el.querySelector('.c'), glow = el.querySelector('.w'), grid = el.querySelector('.g'), len = 0;
    var PTS = [[0, .16], [.06, .13], [.12, .2], [.19, .12], [.25, .18], [.31, .14], [.37, .27], [.43, .24], [.5, .43], [.56, .39], [.63, .58], [.7, .54], [.77, .74], [.84, .7], [.92, .88], [1, .93]];
    function draw() {
      var W = w.innerWidth, H = w.innerHeight;
      var dd = PTS.map(function (q, i) { return (i ? 'L' : 'M') + (q[0] * W).toFixed(1) + ',' + ((haut ? 1.06 - q[1] : q[1]) * H).toFixed(1); }).join(' ');
      curve.setAttribute('d', dd); glow.setAttribute('d', dd);
      grid.setAttribute('d', [.25, .5, .75].map(function (y) { return 'M0,' + (y * H).toFixed(1) + 'H' + W; }).join(' '));
      len = curve.getTotalLength(); curve.setAttribute('stroke-dasharray', len.toFixed(1)); glow.setAttribute('stroke-dasharray', len.toFixed(1));
    }
    return {
      solo: el,
      enter: draw,
      update: function (p) { var o = (len * (1 - clamp((p - 0.12) / 0.7))).toFixed(1); glow.setAttribute('stroke-dashoffset', o); curve.setAttribute('stroke-dashoffset', o); }
    };
  };

  // ----- Dans le texte -----

  // Onde : un mot (le premier gras du paragraphe, ou words="…") change de couleur et lance deux ondes, une fois par passage. Le texte
  // ne bouge pas. Pour un choc, une rupture, une annonce. Rouge par défaut ; tone=ok : vert.
  LIB.onde = function (s, api) {
    var b = formules(s.els[0], { words: liste(s.o.words, 1)[0] })[0];
    if (!b) return {};
    s.els[0].classList.add('phm');
    b.classList.add('phl-on'); if (s.o.tone === 'ok') b.classList.add('ok');
    var o = d.createElement('i'), o2 = d.createElement('i'); o.setAttribute('aria-hidden', 'true'); o2.setAttribute('aria-hidden', 'true'); b.appendChild(o); b.appendChild(o2);
    return {
      line: 0.6,
      enter: function () { b.classList.add('go'); },
      leave: function (dir) { if (dir < 0) b.classList.remove('go'); }
    };
  };

  // Net : le texte sort du brouillard : flou tant que le paragraphe est bas dans l'écran, net quand il arrive à hauteur des yeux.
  // On ne lit jamais du flou : à la moitié de l'écran, tout est net.
  LIB.net = function (s, api) {
    s.els.forEach(function (e) { e.classList.add('phl-nt'); });
    var vu = -1;
    return {
      always: true,
      update: function (p, m) {
        var b = pas(3.4 * clamp((m.top - m.vh * 0.52) / (m.vh * 0.3)), 5); if (b === vu) return; vu = b;
        s.els.forEach(function (e) { e.style.filter = b > 0 ? 'blur(' + b.toFixed(1) + 'px)' : ''; });
      }
    };
  };

  // Filets : deux traits verts se tendent au-dessus et au-dessous d'une citation (ou d'un paragraphe) quand elle arrive à hauteur des yeux.
  LIB.filets = function (s, api) {
    var q = s.els[0], c = d.createElement('span'), vu = -1;
    q.classList.add('phm', 'phl-rg'); c.className = 'co'; c.setAttribute('aria-hidden', 'true'); c.innerHTML = '<i></i><i></i><i></i><i></i>'; q.appendChild(c);
    return {
      line: 0.78,
      update: function (p, m) {
        var k = pas(clamp((m.vh * 0.74 - m.top) / (m.vh * 0.26)), 50); if (k === vu) return; vu = k;
        c.style.setProperty('--k', k.toFixed(2));
      },
      leave: function (dir) { if (dir < 0) { vu = 0; c.style.setProperty('--k', 0); } }
    };
  };

  // Cadre : un cadre vert se trace autour d'un paragraphe (le mot de la fin), les mots donnés (words="…|…") s'allument et se soulignent
  // l'un après l'autre, puis un halo doux respire autour de son lien s'il en a un. Posé en absolu : aucune hauteur ajoutée.
  LIB.cadre = function (s, api) {
    var p = s.els[0], mots = (s.o.words || '').split('|').filter(Boolean), hl = [], lien = p.querySelector('a'), etat = -1;
    p.classList.add('phm', 'phm-fin');
    mots.forEach(function (m) {
      var w = d.createTreeWalker(p, NodeFilter.SHOW_TEXT, null), n;
      while ((n = w.nextNode())) {
        var i = n.nodeValue.indexOf(m); if (i < 0) continue;
        var mid = n.splitText(i); mid.splitText(m.length);
        var sp = d.createElement('span'); sp.className = 'hl'; sp.textContent = m; mid.parentNode.replaceChild(sp, mid); hl.push(sp); break;
      }
    });
    var box = d.createElement('span'); box.setAttribute('aria-hidden', 'true');
    box.innerHTML = '<svg class="fr"><rect x="1" y="1" rx="7" style="width:calc(100% - 2px);height:calc(100% - 2px);stroke:var(--a)" fill="none" stroke-width="2" pathLength="1" stroke-dasharray="1" stroke-dashoffset="1"/></svg>';
    var fr = box.firstChild, rect = fr.firstChild; p.appendChild(fr);
    return {
      line: 0.72,
      update: function (q, m) {
        // le cadre commence quand le haut du paragraphe passe aux deux tiers de l'écran et se ferme un quart d'écran plus haut
        var t = clamp((m.vh * 0.66 - m.top) / (m.vh * 0.24)), e = t >= 1 ? hl.length + 1 : Math.floor(clamp((t - 0.35) / 0.6) * (hl.length + 0.999));
        rect.setAttribute('stroke-dashoffset', (1 - t).toFixed(3));
        if (e === etat) return; etat = e;
        for (var i = 0; i < hl.length; i++) hl[i].classList.toggle('on', i < e);
        if (lien) lien.classList.toggle('pl', e > hl.length);
      },
      leave: function (dir) { if (dir < 0) { rect.setAttribute('stroke-dashoffset', 1); etat = -1; hl.forEach(function (x) { x.classList.remove('on'); }); if (lien) lien.classList.remove('pl'); } }
    };
  };
  LIB['final'] = LIB.cadre;

  // Mise en avant d'un paragraphe : tout s'estompe autour de lui. Réglée avec Jonathan sur l'édito du 11/12/2026 : elle ne commence
  // que lorsque le paragraphe est monté à 40 % de l'écran (ceux du dessus ont été lus), ce qui le suit se rallume seul en entrant
  // dans l'écran, et la page entière se rallume dès que le paragraphe suivant (ou le cadre de fin) arrive dans le haut de l'écran.
  LIB.focus = function (s, api) {
    api.root.classList.add('phm-dim');
    s.els.forEach(function (e) { e.classList.add('phm-ft'); });
    // Ce qui suit le paragraphe mis en avant, jusqu'au mot de la fin compris (11/12/2026 : deux paragraphes de conclusion ajoutés entre
    // « j'ai peur » et l'encart). Cherché au premier passage : la classe phm-fin n'est posée qu'après la création de cette scène.
    var suite = null;
    function chercher() {
      var out = [], e = s.els[s.els.length - 1].nextElementSibling, n = 0;
      while (e && n++ < 12 && out.length < 5) {
        if (!e.classList.contains('ph-motion') && e.getClientRects().length) { out.push(e); if (e.classList.contains('phm-fin')) return out; }
        e = e.nextElementSibling;
      }
      return out.slice(0, 1);
    }
    // filet : si le lecteur saute loin d'un coup (lien, ancre), le moteur n'appelle plus la scène ; on rallume alors la page ici
    window.addEventListener('scroll', function () {
      if (!s._f) return;
      var r = s.els[0].getBoundingClientRect(), vh = window.innerHeight;
      if (r.bottom < -vh || r.top > vh * 2) { s._f = false; api.root.classList.remove('phm-focus'); }
    }, { passive: true });
    return {
      always: true,
      update: function (p, m) {
        if (!suite) suite = chercher();
        var c = (m.top + m.bottom) / 2, on = m.top < m.vh * FOCUS_DEBUT && c > m.vh * 0.18, prete = m.top < m.vh * (FOCUS_DEBUT - 0.08);
        var dern = suite[suite.length - 1];
        // la page se rallume quand le mot de la fin arrive là où son cadre se trace (seul derrière le paragraphe : au tiers haut)
        if (dern && dern.getBoundingClientRect().top < m.vh * (suite.length > 1 ? 0.6 : 0.32)) on = false;
        if (on !== s._f) { s._f = on; api.root.classList.toggle('phm-focus', on); }
        // chaque paragraphe qui suit se rallume seul en entrant dans l'écran, un peu après le début de la mise en avant
        suite.forEach(function (e) { var v = prete && e.getBoundingClientRect().top < m.vh * 0.8; if (v !== e._v) { e._v = v; e.classList.toggle('phm-fs', v); } });
      }
    };
  };

  // ----- Effets dans les mots : dissolution, effondrement, surlignage -----
  // Ils vivent dans les mots eux-mêmes, donc pareils au téléphone et à l'ordinateur. Aucun n'ajoute ni ne retire de hauteur.
  function alea(a, b) { return a + Math.random() * (b - a); }
  // Découpe en mots, chacun en bloc en ligne (sa largeur ne change pas, donc aucune ligne ne bouge ; passer de texte à bloc au moment
  // de l'effet déplaçait les boîtes de 4 px et comptait comme un saut de page, mesuré le 11/12/2026).
  // Piège : entre deux morceaux collés sans espace (« délai » en gras + « . », « [ » + « 1 » + « ] »), le navigateur s'autorise un
  // retour à la ligne dès que l'un des deux est un bloc (vu : « ]. » seul en début de ligne). Donc, à chaque collage : la ponctuation
  // qui suit un mot en gras ou en italique entre dans ce mot ; dans tous les autres cas (liens, appels de note) les deux morceaux
  // restent du texte ordinaire (classe phm-dp), qui s'estompe sans bouger. Les espaces insécables ne coupent pas (« 20 % », « mot »).
  // Un mot composé se coupe après son trait d'union, comme dans le texte d'origine.
  var LET = /[0-9A-Za-z\u00C0-\u024F]/;
  function mots(el) {
    var tw = d.createTreeWalker(el, NodeFilter.SHOW_TEXT, null), n, T = [], out = [], par = [];
    while ((n = tw.nextNode())) {
      var liste = []; par.push({ node: n, liste: liste });
      n.nodeValue.split(/([ \t\n\r]+)/).forEach(function (part) {
        if (!part) return;
        var sp = /^[ \t\n\r]+$/.test(part);
        (sp ? [part] : (part.match(/[^-]+-?|-/g) || [part])).forEach(function (x, j) { var t = { t: x, sp: sp, node: n, suite: j > 0 }; liste.push(t); T.push(t); });
      });
    }
    for (var i = 1; i < T.length; i++) {
      var A = T[i - 1], B = T[i];
      if (A.sp || B.sp || B.suite || A.vide) continue;
      var pa = A.node.parentNode;
      if (!LET.test(B.t) && !A.inl && pa !== el && pa !== B.node.parentNode && !(pa.closest && pa.closest('a'))) { A.t += B.t; B.vide = true; }
      else { A.inl = true; B.inl = true; }
    }
    par.forEach(function (o) {
      if (!o.liste.length) return;
      var frag = d.createDocumentFragment();
      o.liste.forEach(function (t) {
        if (t.vide) return;
        if (t.sp) { frag.appendChild(d.createTextNode(t.t)); return; }
        var sp = d.createElement('span'); sp.className = t.inl ? 'phm-dv phm-dp' : 'phm-dv'; sp._p = !!t.inl; sp._t = t.t;
        if (t.inl) sp.textContent = t.t;
        else { var o2 = d.createElement('span'); o2.className = 'phm-do'; o2.textContent = t.t; sp.appendChild(o2); }
        frag.appendChild(sp); out.push(sp);
      });
      o.node.parentNode.replaceChild(frag, o.node);
    });
    return out;
  }
  // Garde-fou : un mot en bloc est parfois un rien plus large que le même mot en texte ; à certaines largeurs d'écran, le dernier mot
  // d'une ligne ne tient alors plus et le paragraphe gagne une ligne (vu à 517 px). Dans ce cas la découpe est défaite et le paragraphe
  // reste tel quel, sans effet : jamais une ligne de plus ou de moins à cause d'une animation.
  function sansBouger(el, f) {
    var h = el.offsetHeight, avant = el.innerHTML, r = f();
    if (el.offsetHeight !== h) { el.innerHTML = avant; return null; }
    return r;
  }
  // La ponctuation collée juste après une formule entre dans la formule (sinon elle pourrait partir seule à la ligne suivante).
  function colle(f) {
    var nx = f.nextSibling, m = nx && nx.nodeType === 3 && /^[^\s0-9A-Za-z\u00C0-\u024F]+/.exec(nx.nodeValue);
    if (!m || !f.lastChild || f.lastChild.nodeType !== 3) return;
    f.lastChild.nodeValue += m[0]; nx.nodeValue = nx.nodeValue.slice(m[0].length);
  }
  // Les lettres d'un mot, créées au dernier moment dans un calque posé PAR-DESSUS le mot, hors du flux (11/12/2026). Le mot lui-même
  // (.phm-do) ne change jamais : il est seulement rendu invisible pendant que ses lettres bougent. Avant, les lettres remplaçaient
  // le texte du mot et sa largeur était figée à la main : sur le site (Fira Mono, lignes pleines au dixième de pixel près), un mot
  // redevenu libre était un rien plus large, la ligne ne tenait plus et le paragraphe gagnait une ligne pour de bon. Mesuré sur
  // l'aperçu à 390 px : +27 px sur deux paragraphes, CLS 0,92 en descendant l'article. Désormais rien de ce qui s'anime ne compte
  // dans la mise en page.
  function lettres(w, f) {
    var cs = Array.from(w._t), g = d.createElement('span'); g.className = 'phm-dg'; g.setAttribute('aria-hidden', 'true');
    cs.forEach(function (c, i) { var l = d.createElement('span'); l.className = 'phm-dl'; l.textContent = c; f(l, i, cs.length); g.appendChild(l); });
    w.appendChild(g); w._l = true;
  }
  function allume(w, k) {
    if (!w._on) { w._on = true; w.classList.add('on'); }
    w.style.setProperty('--k', k);
  }
  function eteins(w) { if (w._on || w._p) { w._on = false; w.classList.remove('on'); w.style.removeProperty('--k'); } }
  // Les formules visées : words="a|b" sur la balise, sinon le gras du paragraphe.
  function formules(el, o) {
    var out = [];
    if (o.words) String(o.words).split('|').filter(Boolean).forEach(function (term) {
      var tw = d.createTreeWalker(el, NodeFilter.SHOW_TEXT, null), n;
      while ((n = tw.nextNode())) {
        var i = n.nodeValue.indexOf(term); if (i < 0) continue;
        var mid = n.splitText(i); mid.splitText(term.length);
        var sp = d.createElement('span'); sp.textContent = term; mid.parentNode.replaceChild(sp, mid); out.push(sp); break;
      }
    });
    else [].forEach.call(el.querySelectorAll('strong,b'), function (b) { out.push(b); });
    return out;
  }
  // Bas du bandeau collé en haut de l'écran (0 s'il n'y en a pas) : le texte doit avoir fini de se dissoudre avant de passer dessous.
  function bandeau() {
    try {
      var e = d.elementFromPoint(window.innerWidth / 2, 6), b = 0;
      while (e && e !== d.body && e !== d.documentElement) {
        var p = getComputedStyle(e).position;
        if (p === 'fixed' || p === 'sticky') { b = e.getBoundingClientRect().bottom; break; }
        e = e.parentElement;
      }
      return b > 0 && b < window.innerHeight * 0.3 ? b : 0;
    } catch (err) { return 0; }
  }

  // Dissolution (idée de Jonathan, 11/12/2026) : le paragraphe se lit normalement ; quand il arrive dans le haut de l'écran, ses
  // lettres partent en poussière, ligne après ligne. Si on remonte, il se reforme. Ce qu'on a mis des années à apprendre s'évapore
  // sous les yeux du lecteur. Lié au défilement, sans minuterie : rien ne se dissout tant qu'on lit.
  // Zone de dissolution (11/12/2026, Jonathan : « il se dissout alors qu'il est tout en haut, il faudrait un peu avant ») : une ligne
  // commence à partir vers le quart haut de l'écran et a disparu à 8 % du haut (avant : de 15 % au bord).
  // avec=focus : le paragraphe accompagne la mise en avant du dernier paragraphe (Jonathan : « il se dissolvait dans le noir, on ne
  // le voyait jamais »). Il reste allumé tant que la page est estompée, et se dissout de haut en bas dès qu'on descend un peu,
  // où qu'il soit dans l'écran ; il a fini avant que la page se rallume.
  LIB.dissolution = function (s, api) {
    var P = [];
    s.els.forEach(function (el) {
      var w = sansBouger(el, function () { return mots(el); });
      if (!w) return;
      el.classList.add('phm', 'phm-tx', 'phm-dis');
      w.forEach(function (x) { x._j = alea(0, 22); x.style.setProperty('--sx', alea(-10, 16).toFixed(0) + 'px'); });
      P.push({ el: el, w: w, k: [], off: null, h: -1, etat: 0 });
    });
    if (!P.length) return {};
    var cle = '', Y0 = 0, Y1 = 0, avec = s.o.avec === 'focus', ft = null;
    function grain(l) {
      var dd = alea(0, 0.42);
      l.style.setProperty('--d', dd.toFixed(2)); l.style.setProperty('--g', (1 / (1 - dd)).toFixed(2));
      l.style.setProperty('--x', alea(-12, 20).toFixed(0) + 'px'); l.style.setProperty('--y', alea(-36, -12).toFixed(0) + 'px');
      l.style.setProperty('--rt', alea(-42, 42).toFixed(0) + 'deg');
    }
    return {
      always: true,
      update: function (p, m) {
        var c = window.innerWidth + 'x' + m.vh;
        if (c !== cle) { cle = c; Y1 = bandeau() + Math.max(10, m.vh * 0.08); Y0 = Y1 + Math.max(120, m.vh * 0.19); P.forEach(function (o) { o.off = null; }); }
        var g = 0;
        if (avec) {
          ft = ft || api.root.querySelector('.phm-ft');
          if (ft) g = clamp((m.vh * FOCUS_DEBUT - ft.getBoundingClientRect().top) / (m.vh * 0.16));
          var lit = api.root.classList.contains('phm-focus');
          if (lit !== s._lit) { s._lit = lit; P.forEach(function (o) { o.el.classList.toggle('phm-fs', lit); }); }
        }
        P.forEach(function (o) {
          var r = o.el.getBoundingClientRect(), i, n = o.w.length;
          // loin sous la ligne : tout est intact ; loin au-dessus : tout est parti. On ne recalcule rien.
          if (r.top > Y0 + 30 && g <= 0) { if (o.etat !== 1) { o.etat = 1; for (i = 0; i < n; i++) { eteins(o.w[i]); o.w[i].classList.remove('off'); o.k[i] = 0; } } return; }
          if (r.bottom < Y1 - 40) { if (o.etat !== 2) { o.etat = 2; for (i = 0; i < n; i++) { eteins(o.w[i]); o.w[i].classList.add('off'); o.k[i] = 1; } } return; }
          o.etat = 0;
          var hh = Math.round(r.height);
          if (!o.off || o.h !== hh) { o.h = hh; o.off = o.w.map(function (x) { return x.offsetTop; }); }
          var nk = [], ch = [];
          for (i = 0; i < n; i++) {
            var w = o.w[i], k = clamp((Y0 - w._j - (r.top + o.off[i])) / (Y0 - w._j - Y1));
            if (g > 0) k = Math.max(k, clamp((g * (hh + 90) - o.off[i] - w._j) / 70));
            k = Math.round(k * 40) / 40;
            nk[i] = k; if (k !== o.k[i]) ch.push(i);
          }
          ch.forEach(function (i) {
            var w = o.w[i], k = nk[i]; o.k[i] = k;
            if (k > 0 && k < 1 && w._p) { w.classList.remove('off'); w.style.setProperty('--k', k); }
            else if (k > 0 && k < 1) { if (!w._l) lettres(w, grain); w.classList.remove('off'); allume(w, k); }
            else { eteins(w); w.classList.toggle('off', k >= 1); }
          });
        });
      }
    };
  };

  // Effondrement : les lettres d'une formule (le gras, ou words="…") se décrochent une à une et restent pendues, en rouge.
  // Pour ce qui s'effondre dans le texte : un prix, un revenu, une valeur. Part à hauteur des yeux, donc après lecture.
  LIB.effondre = function (s, api) {
    var W = [];
    var E = [];
    s.els.forEach(function (el) {
      var w = sansBouger(el, function () { var x = []; formules(el, s.o).forEach(function (f) { colle(f); x = x.concat(mots(f).filter(function (y) { return !y._p; })); }); return x; });
      if (w && w.length) { el.classList.add('phm', 'phm-tx', 'phm-ef'); E.push(el); W = W.concat(w); }
    });
    if (!W.length) return {};
    var tot = 0, vu = 0; W.forEach(function (w) { w._n0 = tot; tot += Array.from(w._t).length; });
    function accroche(w) {
      return function (l, i) {
        var dd = (w._n0 + i) / Math.max(1, tot) * 0.62;
        l.style.setProperty('--d', dd.toFixed(3)); l.style.setProperty('--g', (1 / (1 - dd)).toFixed(2));
        // la formule s'affaisse comme une courbe qui plonge : chaque lettre tombe un peu plus bas que la précédente, et penche
        var t = (w._n0 + i) / Math.max(1, tot - 1);
        l.style.setProperty('--y', (2 + 13 * Math.pow(t, 1.35) + alea(-1, 1)).toFixed(1) + 'px'); l.style.setProperty('--rt', (2 + 9 * t + alea(-3, 3)).toFixed(0) + 'deg');
      };
    }
    return {
      always: true,
      update: function (p, m) {
        var k = Math.round(clamp((m.vh * (+s.o.at || 0.5) - W[0].getBoundingClientRect().top) / (m.vh * 0.2)) * 50) / 50;
        if (k === vu) return; vu = k;
        W.forEach(function (w) { if (k > 0) { if (!w._l) lettres(w, accroche(w)); allume(w, k); } else eteins(w); });
        E.forEach(function (el) { el.classList.toggle('rg', k > 0.45); });
      }
    };
  };

  // Surlignage : un trait de feutre vert se tire sous la formule (le gras, ou words="…") pendant qu'on la lit, et y reste.
  LIB.surligne = function (s, api) {
    var F = [];
    s.els.forEach(function (el) { el.classList.add('phm', 'phm-tx'); formules(el, s.o).forEach(function (f) { f.classList.add('phm-sl'); F.push(f); }); });
    if (!F.length) return {};
    var vu = -1;
    return {
      always: true,
      update: function (p, m) {
        var k = Math.round(clamp((m.vh * (+s.o.at || 0.6) - F[0].getBoundingClientRect().top) / (m.vh * 0.16)) * 50) / 50;
        if (k === vu) return; vu = k;
        F.forEach(function (f, i) { f.style.setProperty('--p', clamp(k * (1 + i * 0.5) - i * 0.5).toFixed(2)); });
      }
    };
  };
  // ----- Scène dessinée, sur mesure (1.6.0, 12/12/2026) -----
  // Demande de Jonathan : un bouton « sur mesure » qui atteigne le niveau des scènes de l'édito (l'ascenseur, le tunnel), avec un test de
  // sécurité. Une scène sur mesure n'est PAS un programme : c'est un DESSIN (SVG) et sa feuille de style, rangés dans un fichier JSON du
  // bucket de l'article (configuration : scenes="fichier.json"). Le moteur l'installe dans un arbre isolé (shadow DOM : son style ne
  // touche pas la page, celui de la page ne le touche pas) et ne fait que trois choses pour l'animer :
  //   --k   variable CSS de 0 à 1 : l'avancée de la lecture (figure : pendant qu'elle traverse l'écran ; fond : le long de son passage) ;
  //   data-on="0.4"       l'élément reçoit la classe « on » quand k atteint 0.4 ;
  //   data-count="1200"   le texte de l'élément compte jusqu'à 1200 (data-from, data-a et data-b : départ et fenêtre de k, data-unit).
  // Tout le reste est du CSS, typiquement une animation en pause que k fait avancer :
  //   animation: chute 1s linear both paused; animation-delay: calc(var(--k) * -1s);
  // Sécurité : le serveur (wl-motion, scenes.ts) n'enregistre qu'un dessin reconstruit balise par balise depuis une liste fermée. Le moteur
  // refait le même tri ici, pour qu'un fichier trafiqué ne puisse rien : aucune balise ni attribut hors liste, aucun gestionnaire
  // d'événement, aucune adresse (ni url() ni @import), aucune fonction CSS hors liste. Au moindre doute, la scène n'est pas construite.
  var SC_BALISES = { svg: 1, g: 1, path: 1, circle: 1, ellipse: 1, rect: 1, line: 1, polyline: 1, polygon: 1, text: 1, tspan: 1, defs: 1, lineargradient: 1, radialgradient: 1, stop: 1, clippath: 1, mask: 1, div: 1, span: 1, b: 1, i: 1 };
  var SC_ATTRS = /^(class|id|d|x|y|x1|y1|x2|y2|cx|cy|r|rx|ry|dx|dy|width|height|points|viewbox|preserveaspectratio|fill|stroke|stroke-width|stroke-linecap|stroke-linejoin|stroke-dasharray|stroke-dashoffset|stroke-miterlimit|pathlength|opacity|fill-opacity|stroke-opacity|fill-rule|clip-rule|transform|text-anchor|dominant-baseline|font-size|font-weight|letter-spacing|vector-effect|offset|stop-color|stop-opacity|gradientunits|gradienttransform|clippathunits|maskunits|clip-path|mask|style|aria-hidden|data-on|data-count|data-from|data-a|data-b|data-unit)$/;
  var SC_FONCTIONS = { calc: 1, 'var': 1, min: 1, max: 1, clamp: 1, rotate: 1, rotatex: 1, rotatey: 1, translate: 1, translatex: 1, translatey: 1, translate3d: 1, scale: 1, scalex: 1, scaley: 1, skewx: 1, skewy: 1, matrix: 1, rgb: 1, rgba: 1, hsl: 1, hsla: 1, 'cubic-bezier': 1, steps: 1, blur: 1, 'drop-shadow': 1, 'linear-gradient': 1, 'radial-gradient': 1, url: 1,
    translatez: 1, rotatez: 1, opacity: 1, brightness: 1, saturate: 1, grayscale: 1, polygon: 1, circle: 1, ellipse: 1, inset: 1, not: 1, is: 1, where: 1, 'nth-child': 1, 'nth-of-type': 1, media: 1, and: 1 };
  // une valeur (attribut ou CSS) est sûre si elle n'échappe rien, ne ferme rien, et n'appelle que des fonctions connues ; url() seulement
  // pour désigner un élément du dessin lui-même (dégradé, masque) : url(#identifiant)
  function scSur(v) {
    v = String(v);
    if (/[\\<>]|javascript:|expression|:host|!\s*important/i.test(v)) return false;
    var re = /([a-z-]+)\s*\(/gi, m;
    while ((m = re.exec(v))) if (!SC_FONCTIONS[m[1].toLowerCase()]) return false;
    return !/url\s*\((?!\s*#[\w-]+\s*\))/i.test(v);
  }
  function scCss(css) {
    css = String(css || '');
    // mêmes refus que le serveur (refusCss) : ni commentaire, ni animation sans fin, ni position fixe
    if (css.length > 12000 || !scSur(css) || /\/\*/.test(css) || /\binfinite\b/i.test(css) || /position\s*:\s*(fixed|sticky)/i.test(css)) return null;
    var re = /@([a-z-]+)/gi, m;
    while ((m = re.exec(css))) if (m[1].toLowerCase() !== 'keyframes' && m[1].toLowerCase() !== 'media') return null;
    return css;
  }
  // Reconstruit le dessin dans un fragment, élément par élément. Rien n'est jamais inséré tel quel.
  function scDessin(html) {
    if (!w.DOMParser || String(html || '').length > 24000) return null;
    var doc = new DOMParser().parseFromString('<body>' + html + '</body>', 'text/html'), frag = d.createDocumentFragment(), nb = 0, ko = false;
    (function copier(de, vers) {
      [].forEach.call(de.childNodes, function (n) {
        if (ko) return;
        if (n.nodeType === 3) { vers.appendChild(d.createTextNode(n.nodeValue)); return; }
        if (n.nodeType !== 1) return;
        if (!SC_BALISES[n.localName.toLowerCase()] || ++nb > 600) { ko = true; return; }
        var e = d.createElementNS(n.namespaceURI, n.localName);
        [].forEach.call(n.attributes, function (a) { if (SC_ATTRS.test(a.name.toLowerCase()) && scSur(a.value)) e.setAttribute(a.name, a.value); else ko = true; });
        vers.appendChild(e); copier(n, e);
      });
    })(doc.body, frag);
    return ko || !nb ? null : frag;
  }
  var SC_BASE = ':host{display:block;overflow:hidden;contain:layout paint style;font-family:"Fira Mono",Menlo,Consolas,monospace;font-size:12px;line-height:1.3}' +
    '.sc{position:absolute;left:0;top:0;width:100%;height:100%;overflow:hidden}.sc>svg{display:block;width:100%;height:100%;overflow:hidden}' +
    '*{box-sizing:border-box}text{fill:currentColor;font-family:inherit}';
  LIB.scene = function (s, api) {
    var def = (API.dessins || {})[s.o.id], fond = def && def.kind === 'fond';
    if (!def || !d.body.attachShadow) return {};
    var css = scCss(def.css), dessin = scDessin(def.html);
    if (css === null || !dessin) return {};
    var W = Math.min(640, Math.max(160, +def.w || 320)), H = Math.min(W * 1.4, Math.max(60, +def.h || 200)), hote, bloc;
    if (fond) {
      // derrière le texte : opacité d'ensemble plafonnée, pour que le texte reste lisible quoi que contienne le dessin
      hote = bloc = api.h('<div class="phl-scf" style="left:0;top:0;width:100%;height:100%;--o:' + Math.min(0.5, Math.max(0.12, +def.o || 0.34)) + '"></div>');
    } else {
      bloc = api.figure(0); bloc.style.height = 'auto'; bloc.className += ' phl phl-sc';
      bloc.innerHTML = cap(def.title) + '<div class="phl-sch"></div>';
      hote = bloc.lastChild; hote.style.paddingTop = (H / W * 100).toFixed(2) + '%';
    }
    var racine = hote.attachShadow({ mode: 'open' }), st = d.createElement('style'), sc = d.createElement('div');
    st.textContent = SC_BASE + css; sc.className = 'sc'; sc.appendChild(dessin);
    racine.appendChild(st); racine.appendChild(sc);
    var seuils = [].map.call(sc.querySelectorAll('[data-on]'), function (e) { return { e: e, v: clamp(parseFloat(e.getAttribute('data-on')) || 0) }; });
    var comptes = [].map.call(sc.querySelectorAll('[data-count]'), function (e) {
      var brut = e.getAttribute('data-count'), a = clamp(parseFloat(e.getAttribute('data-a')) || 0), b = e.getAttribute('data-b');
      return { e: e, v: num(brut) || 0, de: num(e.getAttribute('data-from')) || 0, dec: decs(brut), a: a, b: Math.max(a + 0.01, b === null ? 1 : clamp(parseFloat(b))), u: e.getAttribute('data-unit') ? ' ' + e.getAttribute('data-unit') : '' };
    });
    var vu = -1;
    function poser(k) {
      if (k === vu) return; vu = k;
      hote.style.setProperty('--k', k);
      for (var i = 0; i < seuils.length; i++) seuils[i].e.classList.toggle('on', k >= seuils[i].v - 0.0005);
      for (i = 0; i < comptes.length; i++) { var c = comptes[i], t = clamp((k - c.a) / (c.b - c.a)); c.e.textContent = fmt(c.de + (c.v - c.de) * (t * (2 - t)), c.dec) + c.u; }
    }
    poser(0);
    var h = {
      line: fond ? undefined : 0.9,
      enter: function () { sc.classList.add('go'); },
      leave: function (dir) { if (dir < 0) sc.classList.remove('go'); },
      update: function (p) { poser(pas(fond ? clamp(p * 1.12) : clamp((p - 0.2) / 0.44), 250)); }
    };
    if (fond) h.solo = hote;
    return h;
  };

  for (var kl in LIB) API.fx[kl] = LIB[kl];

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
            // Jamais contre un encart du site (interview, cadeau) déjà posé sous ce paragraphe : quand le moteur démarre après lui
            // (pack ou fichier de dessins à charger), la figure est abandonnée plutôt que glissée entre le texte et l'encart.
            var voisin = last.nextElementSibling;
            if (voisin && voisin.matches && voisin.matches('[data-ph-encart],#ph-offrir-encart')) { s.skip = true; return f; }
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

    function suite() {
      if (conf.pack) {
        var sc = d.createElement('script'); sc.src = url(conf.pack); sc.async = true;
        var went = false, go = function () { if (!went) { went = true; build(); } };
        sc.onload = go; sc.onerror = go; setTimeout(go, 4000);
        d.head.appendChild(sc);
      } else build();
    }
    // Scènes dessinées (sur mesure) : un fichier JSON du bucket de l'article, et de lui seul (jamais une adresse libre). Dans l'aperçu
    // du Writinglab, elles sont fournies dans la page (<script type="application/json" id="ph-motion-essai">).
    var essai = d.getElementById('ph-motion-essai');
    if (essai) { try { API.dessins = (JSON.parse(essai.textContent) || {}).scenes || {}; } catch (e) { API.dessins = {}; } suite(); }
    else if (conf.scenes && /^[\w.-]+\.json(\?v=[\w.-]+)?$/.test(conf.scenes) && /^[a-z0-9-]+$/.test(slug) && w.fetch) {
      var parti = false, apres = function () { if (!parti) { parti = true; suite(); } };
      setTimeout(apres, 4000);
      fetch(BUCKET + slug + '/' + conf.scenes).then(function (r) { return r.ok ? r.json() : {}; }).then(function (j) { API.dessins = (j && j.scenes) || {}; apres(); }, apres);
    } else suite();
  }

  if (d.readyState === 'loading') d.addEventListener('DOMContentLoaded', start); else start();
})();
