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

  // Le serpent qui se mord la queue : un anneau qui tourne sur lui-même.
  M.register('serpent', function (s, api) {
    var N = 30, R = 210, segs = '', rad = Math.PI / 180;
    for (var i = 0; i < N; i++) {
      var a0 = (i / N) * 328 * rad, a1 = ((i + 0.8) / N) * 328 * rad;
      segs += '<path d="M' + (R * Math.cos(a0)).toFixed(1) + ',' + (R * Math.sin(a0)).toFixed(1) + ' A' + R + ',' + R + ' 0 0 1 ' +
        (R * Math.cos(a1)).toFixed(1) + ',' + (R * Math.sin(a1)).toFixed(1) + '" stroke-opacity="' + (0.06 + 0.94 * i / N).toFixed(2) + '" stroke-width="' + (3 + 9 * i / N).toFixed(1) + '"/>';
    }
    var ah = 331 * rad;
    var el = api.h('<svg viewBox="-300 -300 600 600" style="left:50%;top:50%;width:min(80vh,94vw);height:min(80vh,94vw);margin:calc(min(80vh,94vw)/-2) 0 0 calc(min(80vh,94vw)/-2);--o:.6">' +
      '<g class="r" fill="none" stroke="#00ff77" stroke-linecap="round">' + segs +
      '<g transform="translate(' + (R * Math.cos(ah)).toFixed(1) + ',' + (R * Math.sin(ah)).toFixed(1) + ') rotate(421)"><path d="M-4,-15 L34,0 L-4,15 Z" fill="#00ff77" stroke="none"/></g></g></svg>');
    var ring = el.querySelector('.r');
    return {
      solo: el,
      update: function (p) { ring.setAttribute('transform', 'rotate(' + (p * 520).toFixed(1) + ')'); }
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
})();
