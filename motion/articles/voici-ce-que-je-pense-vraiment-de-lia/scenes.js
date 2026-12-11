/* Pack Motion — « Voici ce que je pense vraiment de l'IA » (édito, déc. 2026).
   Scènes sur mesure, appelées par les balises [motion chute|serpent|ascenseur|tunnel …] de l'article. */
(function () {
  'use strict';
  var M = window.PHMotion; if (!M) return;
  var uid = 0;

  // La Bourse dévisse : une courbe se trace derrière le texte, verte puis rouge.
  M.register('chute', function (s, api) {
    var id = 'phmg' + (++uid);
    var el = api.h('<svg style="left:0;top:0;width:100%;height:100%;--o:.9"><defs><linearGradient id="' + id + '" x1="0" x2="1" y1="0" y2="0">' +
      '<stop offset="0" stop-color="#00ff77"/><stop offset=".5" stop-color="#00ff77"/><stop offset="1" stop-color="#ff4d4d"/></linearGradient></defs>' +
      '<path class="g" fill="none" stroke="currentColor" stroke-opacity=".07" stroke-width="1"/>' +
      '<path class="w" fill="none" stroke="url(#' + id + ')" stroke-opacity=".16" stroke-width="14" stroke-linejoin="round" stroke-linecap="round"/>' +
      '<path class="c" fill="none" stroke="url(#' + id + ')" stroke-width="4" stroke-linejoin="round" stroke-linecap="round"/></svg>');
    var curve = el.querySelector('.c'), glow = el.querySelector('.w'), grid = el.querySelector('.g'), len = 0;
    var PTS = [[0, .16], [.06, .13], [.12, .2], [.19, .12], [.25, .18], [.31, .14], [.37, .27], [.43, .24], [.5, .43], [.56, .39], [.63, .58], [.7, .54], [.77, .74], [.84, .7], [.92, .88], [1, .93]];
    function draw() {
      var W = window.innerWidth, H = window.innerHeight;
      var dd = PTS.map(function (p, i) { return (i ? 'L' : 'M') + (p[0] * W).toFixed(1) + ',' + (p[1] * H).toFixed(1); }).join(' ');
      curve.setAttribute('d', dd); glow.setAttribute('d', dd);
      grid.setAttribute('d', [.25, .5, .75].map(function (y) { return 'M0,' + (y * H).toFixed(1) + 'H' + W; }).join(' '));
      len = curve.getTotalLength(); curve.setAttribute('stroke-dasharray', len.toFixed(1)); glow.setAttribute('stroke-dasharray', len.toFixed(1));
    }
    return {
      solo: el,
      enter: draw,
      update: function (p) { glow.setAttribute('stroke-dashoffset', (len * (1 - api.clamp((p - 0.12) / 0.7))).toFixed(1)); curve.setAttribute('stroke-dashoffset', (len * (1 - api.clamp((p - 0.12) / 0.7))).toFixed(1)); }
    };
  });

  // Le serpent qui se mord la queue : un vrai serpent (image du pack) qui tourne lentement derrière le texte.
  // L'image est sur fond noir ; le masque en luminance ne garde que le serpent.
  M.register('serpent', function (s, api) {
    var S = 'min(86vh,100vw)';
    var el = api.h('<div style="left:50%;top:50%;width:' + S + ';height:' + S + ';margin:calc(' + S + '/-2) 0 0 calc(' + S + '/-2);--o:.8;' +
      'background-size:contain;background-repeat:no-repeat;background-position:center;' +
      '-webkit-mask-size:contain;mask-size:contain;-webkit-mask-repeat:no-repeat;mask-repeat:no-repeat;-webkit-mask-position:center;mask-position:center;mask-mode:luminance"></div>');
    var loaded = false;
    return {
      solo: el,
      near: function () {
        if (loaded) return; loaded = true;
        var u = 'url("' + api.url('serpent.jpg') + '")';
        el.style.backgroundImage = u; el.style.webkitMaskImage = u; el.style.maskImage = u;
      },
      update: function (p) { el.style.transform = 'rotate(' + (p * 160 - 80).toFixed(1) + 'deg)'; }
    };
  });

  // L'ascenseur social : une cabine monte le long du bord, puis décroche.
  M.register('ascenseur', function (s, api) {
    var el = api.h('<div style="right:9px;top:18vh;width:14px;height:64vh;--o:.9">' +
      '<i style="position:absolute;left:6px;top:0;bottom:0;border-left:2px solid currentColor;opacity:.22"></i>' +
      '<b style="position:absolute;left:0;bottom:0;width:14px;height:18px;border:2px solid #00ff77;border-radius:2px;box-sizing:border-box;transition:border-color .3s ease"></b></div>');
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
        cab.style.borderColor = p >= 0.5 ? '#ff4d4d' : '#00ff77';
      }
    };
  });

  // Le bout du tunnel : on avance, et la lumière au fond faiblit.
  M.register('tunnel', function (s, api) {
    var N = 10, c = '', id = 'phmt' + (++uid);
    for (var i = 0; i < N; i++) c += '<circle r="10" fill="none" stroke="currentColor" stroke-width="1.3" vector-effect="non-scaling-stroke"/>';
    var el = api.h('<svg viewBox="-500 -500 1000 1000" preserveAspectRatio="xMidYMid slice" style="left:0;top:0;width:100%;height:100%;--o:.95">' +
      '<defs><radialGradient id="' + id + '"><stop offset="0" stop-color="#ffffff" stop-opacity=".95"/><stop offset=".3" stop-color="#d7ffe9" stop-opacity=".4"/><stop offset="1" stop-color="#d7ffe9" stop-opacity="0"/></radialGradient></defs>' +
      c + '<circle class="l" r="80" fill="url(#' + id + ')"/></svg>');
    var rings = el.querySelectorAll('circle:not(.l)'), light = el.querySelector('.l');
    return {
      solo: el,
      update: function (p) {
        var ph = (p * 2.4) % 1;
        for (var i = 0; i < rings.length; i++) {
          var k = i + ph;
          rings[i].setAttribute('r', (20 * Math.pow(1.52, k)).toFixed(1));
          rings[i].setAttribute('stroke-opacity', (api.clamp(k / 2) * api.clamp((N - k) / 2.5) * 0.46).toFixed(3));
        }
        light.setAttribute('r', (150 - 80 * p).toFixed(1));
        light.setAttribute('opacity', (0.95 - 0.62 * p).toFixed(2));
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
      '<div class="a" style="position:absolute;left:4%;top:56px;width:0;border-top:6px solid #00ff77;border-radius:3px"></div>' +
      '<div class="b" style="position:absolute;left:73%;top:56px;width:0;border-top:6px solid #ff4d4d;border-radius:3px"></div>' +
      '<i class="d" style="position:absolute;left:4%;top:49px;margin-left:-10px;border:10px solid #00ff77;border-radius:50%"></i>' +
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
        dot.style.borderColor = x > 73 ? '#ff4d4d' : '#00ff77';
      }
    };
  });

  // Les deux échelles : les barreaux disparaissent du haut vers le bas.
  M.register('echelles', function (s, api) {
    var f = api.figure(232), h = cap('Les deux échelles');
    [['27%', 'Le talent rare'], ['73%', 'Les études']].forEach(function (L) {
      h += '<div style="position:absolute;left:' + L[0] + ';top:30px;width:84px;height:168px;margin-left:-42px;box-sizing:border-box;border-left:3px solid currentColor;border-right:3px solid currentColor;opacity:.9">';
      for (var i = 0; i < 7; i++) h += '<i class="r" data-i="' + i + '" style="position:absolute;left:0;right:0;top:' + (10 + i * 23) + 'px;border-top:3px solid #00ff77"></i>';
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
          rungs[i].style.borderTopColor = t > k - 0.6 && k < 6 ? '#ff4d4d' : '#00ff77';
        }
      }
    };
  });

  // Qui capte la valeur : la part du travail recule, celle du capital grandit (schéma, sans chiffres).
  M.register('partage', function (s, api) {
    var f = api.figure(112);
    f.innerHTML = cap('Qui capte la valeur · schéma') +
      '<div style="position:absolute;left:0;top:30px"><b>TRAVAIL</b></div><div style="position:absolute;right:0;top:30px"><b>CAPITAL</b></div>' +
      '<div class="a" style="position:absolute;left:0;top:54px;width:62%;border-top:18px solid #00ff77"></div>' +
      '<div class="b" style="position:absolute;right:0;top:54px;width:38%;border-top:18px solid #ff4d4d"></div>' +
      '<div style="position:absolute;left:0;right:0;top:84px;opacity:.75">La part du travail recule, celle du capital grandit.</div>';
    var a = f.querySelector('.a'), b = f.querySelector('.b');
    return {
      update: function (p) {
        var wd = 62 - 30 * api.clamp((p - 0.3) / 0.38);
        a.style.width = wd.toFixed(2) + '%'; b.style.width = (100 - wd).toFixed(2) + '%';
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
    links.forEach(function (L) { svg += '<line class="k" x1="' + pts[L[0]][0].toFixed(0) + '" y1="' + pts[L[0]][1].toFixed(0) + '" x2="' + pts[L[1]][0].toFixed(0) + '" y2="' + pts[L[1]][1].toFixed(0) + '" stroke="#00ff77" stroke-width="1.6"/>'; });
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
