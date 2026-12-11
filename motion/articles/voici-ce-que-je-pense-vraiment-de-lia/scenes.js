/* Pack Motion — « Voici ce que je pense vraiment de l'IA » (édito, déc. 2026).
   Scènes sur mesure, appelées par les balises [motion ouverture|filigrane|chute|serpent|ascenseur|tunnel|tremplin|echelles|partage|cerveau|convergence] de l'article.
   Couleurs : toujours var(--a) (vert) et var(--r) (rouge), que le moteur adapte au mode clair. Dans la scène, jamais de couleur de fond
   (le mode clair du site les efface) : traits et bordures seulement. */
(function () {
  'use strict';
  var M = window.PHMotion; if (!M) return;
  var uid = 0, d = document;
  var st = d.createElement('style');
  st.textContent = [
        // sortie du tunnel en mode clair : l'image sombre est inversée (fond clair, traits foncés), sinon c'est une tache noire sur la page
    'html.white-mode #phm-stage .phm-tn .e{filter:invert(1) hue-rotate(180deg)}',
    // serpent clair sur fond blanc : on le fonce pour qu'il reste lisible
    'html.white-mode #phm-stage .phm-snake{filter:brightness(.45) saturate(1.5)}',
    '.phm-ow{position:absolute;white-space:nowrap;font-family:"Fira Mono",Menlo,Consolas,monospace;font-weight:700;letter-spacing:.04em;line-height:1;will-change:transform}',
    // Discrets : à .3 ils gênaient la lecture (Jonathan, 11/12/2026). Encore plus légers sur téléphone, où ils passent sous le texte.
    '.phm-ow b{font-weight:700;opacity:calc(.12 - var(--k,0)*.085)}',
    '.phm-ow i{position:absolute;left:-3%;right:-3%;top:50%;border-top:.085em solid var(--r);transform-origin:0 50%;transform:scaleX(var(--k,0))}',
    '.phm-ow i{opacity:.4}',
    '@media (max-width:700px){.phm-ow b{opacity:calc(.085 - var(--k,0)*.06)}.phm-ow i{opacity:.3}}',
    '.phm-fl span{position:absolute;left:50%;top:0;white-space:nowrap;font-family:"Fira Mono",Menlo,Consolas,monospace;font-weight:700;font-size:clamp(30px,9.4vw,150px);line-height:1;opacity:.075;will-change:transform,letter-spacing}',
    '@media (max-width:700px){.phm-fl span{opacity:.055}}'
  ].join('');
  d.head.appendChild(st);
  function esc(x) { var t = d.createElement('i'); t.textContent = x || ''; return t.innerHTML; }

  // Ouverture : les savoir-faire en grandes lettres dérivent derrière les premiers paragraphes, chacun à sa vitesse, puis sont barrés
  // un à un et s'effacent à mesure qu'on descend. C'est la thèse de l'article, montrée avant d'être dite.
  M.register('ouverture', function (s, api) {
    // mot, gauche %, haut %, taille, vitesse de dérive
    var W = [['ÉCRIRE', 5, 9, 1, 0.9], ['CODER', 63, 19, 0.82, 1.5], ['COMPOSER', 42, 66, 1.08, 0.7], ['MONTER', 3, 57, 0.9, 1.3], ['PLAIDER', 57, 41, 1, 1.1],
      ['DIAGNOSTIQUER', 8, 83, 0.78, 1.6], ['TRADUIRE', 29, 29, 0.7, 0.8], ['DESSINER', 68, 77, 0.88, 1.2], ['ENSEIGNER', 20, 47, 0.74, 1.4], ['ANALYSER', 50, 4, 0.7, 1]];
    var h = '<div style="left:0;top:0;width:100%;height:100%;--o:1">';
    W.forEach(function (w) { h += '<span class="phm-ow" style="left:' + w[1] + '%;top:' + w[2] + '%;font-size:calc(' + w[3] + ' * clamp(26px,6.4vw,92px))"><b>' + w[0] + '</b><i></i></span>'; });
    var el = api.h(h + '</div>'), sp = el.querySelectorAll('.phm-ow');
    return {
      solo: el,
      update: function (p) {
        var vh = window.innerHeight;
        for (var i = 0; i < sp.length; i++) {
          var k = api.clamp((p - 0.34 - i * 0.045) / 0.07);
          sp[i].style.transform = 'translate3d(0,' + ((0.5 - p) * W[i][4] * vh * 0.55 + k * 26).toFixed(1) + 'px,0) rotate(' + (k * (i % 2 ? 2.2 : -2.2)).toFixed(2) + 'deg)';
          sp[i].style.setProperty('--k', k.toFixed(2));
        }
      }
    };
  });

  // Filigrane : un mot géant derrière SON paragraphe (il le suit à l'écran), dont les lettres se resserrent.  text="ILLETTRISME 2.0"
  // Ancré au paragraphe et très discret : au centre de l'écran et à .17, il arrivait avant son paragraphe et gênait la lecture (11/12/2026).
  M.register('filigrane', function (s, api) {
    var el = api.h('<div class="phm-fl" style="left:0;top:0;width:100%;height:100%;--o:1"><span>' + esc(s.o.text) + '</span></div>'), sp = el.firstChild;
    return {
      solo: el,
      update: function (p, m) {
        var y = (m.top + m.bottom) / 2;
        sp.style.letterSpacing = (0.5 - 0.44 * api.clamp(p * 1.7)).toFixed(3) + 'em';
        sp.style.transform = 'translate(-50%,' + y.toFixed(1) + 'px) translateY(-50%) scale(' + (0.9 + p * 0.22).toFixed(3) + ')';
      }
    };
  });

  // Le serpent qui se mord la queue : un vrai serpent (image du pack, fond TRANSPARENT) qui tourne lentement derrière le texte.
  // Pas de masque CSS : Safari ne connaît pas mask-mode:luminance et montrait le carré noir de l'image en mode clair (11/12/2026).
  M.register('serpent', function (s, api) {
    var S = 'min(86vh,100vw)';
    var el = api.h('<div class="phm-snake" style="left:50%;top:50%;width:' + S + ';height:' + S + ';margin:calc(' + S + '/-2) 0 0 calc(' + S + '/-2);--o:.8;' +
      'background-size:contain;background-repeat:no-repeat;background-position:center"></div>');
    var loaded = false;
    return {
      solo: el,
      near: function () { if (loaded) return; loaded = true; el.style.backgroundImage = 'url("' + api.url('serpent.webp') + '")'; },
      update: function (p) { el.style.transform = 'rotate(' + (p * 160 - 80).toFixed(1) + 'deg)'; }
    };
  });

  // L'ascenseur social : une cabine monte le long du bord, puis décroche.
  M.register('ascenseur', function (s, api) {
    var el = api.h('<div style="right:9px;top:18vh;width:14px;height:64vh;--o:.9">' +
      '<i style="position:absolute;left:6px;top:0;bottom:0;border-left:2px solid currentColor;opacity:.22"></i>' +
      '<b style="position:absolute;left:0;bottom:0;width:14px;height:18px;border:2px solid var(--a);border-radius:2px;box-sizing:border-box;transition:border-color .3s ease"></b></div>');
    var cab = el.querySelector('b'), H = 0;
    return {
      enter: function () { H = window.innerHeight * 0.64 - 18; el.classList.add('phm-on'); },
      leave: function () { el.classList.remove('phm-on'); },
      update: function (p) {
        var y, t;
        if (p < 0.5) { t = p / 0.5; y = (1 - Math.pow(1 - t, 2)) * 0.86 * H; }
        else if (p < 0.6) { t = (p - 0.5) / 0.1; y = (1 - t * t) * 0.86 * H; }
        else y = 0;
        cab.style.transform = 'translate3d(0,' + (-y).toFixed(1) + 'px,0)';
        cab.style.borderColor = p >= 0.5 ? 'var(--r)' : 'var(--a)';
      }
    };
  });

  // Le bout du tunnel (2e version, 11/12/2026). La première était laide et agressive, et sa lumière blanche au fond évoquait la mort
  // (Jonathan : « bonne idée, à améliorer drastiquement »). Ici : un vrai tunnel en perspective (voûtes et lignes de fuite, traits
  // fins et peu contrastés) dans lequel on avance lentement en descendant, et au bout, pas de lumière : la sortie grandit et laisse
  // voir ce qui attend dehors (image tunnel.jpg). Une seule couche bouge par transformation : léger pour un téléphone.
  M.register('tunnel', function (s, api) {
    var N = 14, arcs = '', i;
    // section du tunnel : deux murs droits et une voûte
    for (i = 0; i < N; i++) arcs += '<path d="M-1,1 L-1,-0.15 A1,1 0 0 1 1,-0.15 L1,1 Z" fill="none" stroke-width="1.2" vector-effect="non-scaling-stroke" style="stroke:var(--a)"/>';
    var fuites = [[-1, 1], [1, 1], [-1, -0.15], [1, -0.15], [-0.71, -0.86], [0.71, -0.86], [0, -1.15]].map(function (q) {
      return '<line x1="0" y1="0" x2="' + (q[0] * 60) + '" y2="' + (q[1] * 60) + '" stroke-width="1" vector-effect="non-scaling-stroke" stroke-opacity=".09" style="stroke:var(--a)"/>';
    }).join('');
    var S = 'max(118vh,118vw)';
    var el = api.h('<div class="phm-tn" style="left:0;top:0;width:100%;height:100%;--o:1">' +
      '<div class="e" style="position:absolute;left:50%;top:54%;width:' + S + ';height:' + S + ';margin:calc(' + S + '/-2) 0 0 calc(' + S + '/-2);background-size:cover;background-position:50% 58%;' +
      '-webkit-mask-image:radial-gradient(closest-side,#000 52%,transparent 96%);mask-image:radial-gradient(closest-side,#000 52%,transparent 96%);opacity:0;transform:scale(.1);will-change:transform,opacity"></div>' +
      '<svg viewBox="-10 -10 20 20" preserveAspectRatio="xMidYMid slice" style="position:absolute;left:0;top:4%;width:100%;height:100%;overflow:visible">' + fuites + arcs + '</svg></div>');
    var fin = el.querySelector('.e'), A = el.querySelectorAll('path'), loaded = false;
    return {
      solo: el,
      near: function () { if (loaded) return; loaded = true; fin.style.backgroundImage = 'url("' + api.url('tunnel.jpg') + '")'; },
      update: function (p) {
        var ph = (p * 3) % 1, e = p * p * (3 - 2 * p), k, j;
        for (j = 0; j < A.length; j++) {
          k = j + ph; // chaque voûte avance d'un rang puis laisse sa place : on marche vers le fond
          A[j].setAttribute('transform', 'scale(' + (0.42 * Math.pow(1.33, k)).toFixed(3) + ')');
          A[j].setAttribute('stroke-opacity', (api.clamp(k / 3) * api.clamp((N - k) / 4) * 0.27).toFixed(3)); // brume au fond, fondu au bord
        }
        fin.style.transform = 'scale(' + (0.1 + 0.92 * e).toFixed(3) + ')';
        fin.style.opacity = api.clamp(p * 3.2).toFixed(2);
      }
    };
  });

  // ---------- Figures posées dans le fil du texte ----------
  function cap(t) { return '<div class="phm-cap" style="position:absolute;left:0;top:0">' + t + '</div>'; }

  // La fenêtre du tremplin : 2024 → 2027, puis tout le monde sait faire.
  M.register('tremplin', function (s, api) {
    var f = api.figure(132);
    f.innerHTML = cap('La fenêtre du tremplin') +
      '<div style="position:absolute;left:4%;right:4%;top:58px;border-top:2px solid currentColor;opacity:.25"></div>' +
      '<div class="a" style="position:absolute;left:4%;top:56px;width:0;border-top:6px solid var(--a);border-radius:3px"></div>' +
      '<div class="b" style="position:absolute;left:73%;top:56px;width:0;border-top:6px solid var(--r);border-radius:3px"></div>' +
      '<i class="d" style="position:absolute;left:4%;top:49px;margin-left:-10px;border:10px solid var(--a);border-radius:50%"></i>' +
      '<div style="position:absolute;left:73%;top:22px;transform:translateX(-50%);text-align:center;white-space:nowrap"><b>2027</b> · il se referme</div>' +
      '<div style="position:absolute;left:4%;top:80px"><b>2024</b><br>le tremplin s’ouvre</div>' +
      '<div style="position:absolute;right:4%;top:80px;text-align:right"><b>2028</b><br>à la portée de tous</div>';
    var a = f.querySelector('.a'), b = f.querySelector('.b'), dot = f.querySelector('.d');
    return {
      update: function (p) {
        var x = 4 + 92 * api.clamp((p - 0.3) / 0.38);
        a.style.width = (Math.min(x, 73) - 4).toFixed(2) + '%';
        b.style.width = Math.max(0, x - 73).toFixed(2) + '%';
        dot.style.left = x.toFixed(2) + '%';
        dot.style.borderColor = x > 73 ? 'var(--r)' : 'var(--a)';
      }
    };
  });

  // Les deux échelles : les barreaux disparaissent du haut vers le bas.
  M.register('echelles', function (s, api) {
    var f = api.figure(232), h = cap('Les deux échelles');
    [['27%', 'Le talent rare'], ['73%', 'Les études']].forEach(function (L) {
      h += '<div style="position:absolute;left:' + L[0] + ';top:30px;width:84px;height:168px;margin-left:-42px;box-sizing:border-box;border-left:3px solid currentColor;border-right:3px solid currentColor;opacity:.9">';
      for (var i = 0; i < 7; i++) h += '<i class="r" data-i="' + i + '" style="position:absolute;left:0;right:0;top:' + (10 + i * 23) + 'px;border-top:3px solid var(--a)"></i>';
      h += '</div><div style="position:absolute;left:' + L[0] + ';top:206px;transform:translateX(-50%);white-space:nowrap">' + L[1] + '</div>';
    });
    f.innerHTML = h;
    var rungs = f.querySelectorAll('.r');
    return {
      update: function (p) {
        var t = api.clamp((p - 0.28) / 0.4) * 7.4;
        for (var i = 0; i < rungs.length; i++) {
          var k = +rungs[i].getAttribute('data-i');
          rungs[i].style.opacity = k === 6 ? 1 : api.clamp(1 - (t - k)).toFixed(2);
          rungs[i].style.borderTopColor = t > k - 0.6 && k < 6 ? 'var(--r)' : 'var(--a)';
        }
      }
    };
  });

  // Qui capte la valeur : la part du travail recule, celle du capital grandit (schéma, sans chiffres).
  M.register('partage', function (s, api) {
    var f = api.figure(112);
    f.innerHTML = cap('Qui capte la valeur · schéma') +
      '<div style="position:absolute;left:0;top:30px"><b>TRAVAIL</b></div><div style="position:absolute;right:0;top:30px"><b>CAPITAL</b></div>' +
      '<div class="a" style="position:absolute;left:0;top:54px;width:62%;border-top:18px solid var(--a)"></div>' +
      '<div class="b" style="position:absolute;right:0;top:54px;width:38%;border-top:18px solid var(--r)"></div>' +
      '<div style="position:absolute;left:0;right:0;top:84px;opacity:.75">La part du travail recule, celle du capital grandit.</div>';
    var a = f.querySelector('.a'), b = f.querySelector('.b');
    return {
      update: function (p) {
        var wd = 62 - 30 * api.clamp((p - 0.3) / 0.38);
        a.style.width = wd.toFixed(2) + '%'; b.style.width = (100 - wd).toFixed(2) + '%';
      }
    };
  });

  // Deux scénarios, une seule arrivée : la bulle éclate ou l'IA tient ses promesses, les deux trajectoires se rejoignent.
  M.register('convergence', function (s, api) {
    var f = api.figure(166), tr = ' fill="none" stroke-width="3" stroke-linecap="round" pathLength="1" stroke-dasharray="1" stroke-dashoffset="1" style="stroke:var(--a)"/>';
    f.innerHTML = cap('Deux scénarios, une seule arrivée') +
      '<svg viewBox="0 0 600 130" preserveAspectRatio="none" style="position:absolute;left:0;top:34px;width:100%;height:120px">' +
      '<path d="M168,22 C340,22 380,65 520,65"' + tr + '<path d="M168,108 C340,108 380,65 520,65"' + tr + '</svg>' +
      '<div style="position:absolute;left:0;top:44px;width:27%"><b>La bulle éclate</b></div>' +
      '<div style="position:absolute;left:0;top:116px;width:27%"><b>L’IA tient ses promesses</b></div>' +
      '<i class="d" style="position:absolute;left:86.7%;top:94px;margin:-8px 0 0 -8px;border:8px solid var(--a);border-radius:50%;opacity:0;transition:opacity .3s ease"></i>' +
      '<div class="z" style="position:absolute;right:0;top:112px;white-space:nowrap;opacity:0;transition:opacity .4s ease"><b>La majorité perd</b></div>';
    var P = f.querySelectorAll('path'), dot = f.querySelector('.d'), z = f.querySelector('.z'), fin = null;
    return {
      update: function (p) {
        var t = api.clamp((p - 0.2) / 0.25), off = (1 - t).toFixed(3), now = t >= 1;
        P[0].setAttribute('stroke-dashoffset', off); P[1].setAttribute('stroke-dashoffset', off);
        if (now !== fin) { fin = now; dot.style.opacity = now ? 1 : 0; dot.style.borderColor = 'var(--r)'; z.style.opacity = now ? 1 : 0; P[0].style.stroke = P[1].style.stroke = now ? 'var(--r)' : 'var(--a)'; }
      }
    };
  });

  // Le cerveau qui travaille moins : les connexions s'éteignent (schéma d'après l'étude du MIT Media Lab).
  M.register('cerveau', function (s, api) {
    var f = api.figure(236), seed = 7, N = 18, pts = [], links = [], i, j;
    function rnd() { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }
    for (i = 0; i < N; i++) { var a = rnd() * 6.283, r = Math.sqrt(rnd()); pts.push([300 + Math.cos(a) * r * 235, 118 + Math.sin(a) * r * 84]); }
    for (i = 0; i < N; i++) for (j = i + 1; j < N; j++) { var dx = pts[i][0] - pts[j][0], dy = pts[i][1] - pts[j][1]; if (dx * dx + dy * dy < 150 * 150) links.push([i, j, rnd()]); }
    links.sort(function (x, y) { return x[2] - y[2]; });
    var svg = '<svg viewBox="0 0 600 220" preserveAspectRatio="xMidYMid meet" style="position:absolute;left:0;top:14px;height:222px">';
    links.forEach(function (L) { svg += '<line class="k" x1="' + pts[L[0]][0].toFixed(0) + '" y1="' + pts[L[0]][1].toFixed(0) + '" x2="' + pts[L[1]][0].toFixed(0) + '" y2="' + pts[L[1]][1].toFixed(0) + '" style="stroke:var(--a)" stroke-width="1.6"/>'; });
    pts.forEach(function (P) { svg += '<circle cx="' + P[0].toFixed(0) + '" cy="' + P[1].toFixed(0) + '" r="5" fill="currentColor"/>'; });
    f.innerHTML = svg + '</svg><div class="phm-cap x" style="position:absolute;left:0;top:0;transition:opacity .3s ease">Sans outil · connexions denses</div>';
    var L = f.querySelectorAll('.k'), cx = f.querySelector('.x'), keep = 5, late = false;
    return {
      update: function (p) {
        var t = api.clamp((p - 0.28) / 0.4), cut = t * (L.length - keep) * 1.05;
        for (var n = 0; n < L.length; n++) L[n].setAttribute('stroke-opacity', n >= L.length - keep ? 0.75 : (api.clamp(n + 1 - cut) * 0.75).toFixed(2));
        if ((t > 0.6) !== late) { late = t > 0.6; cx.textContent = late ? 'Avec ChatGPT · connexions les plus faibles' : 'Sans outil · connexions denses'; }
      }
    };
  });
})();
