/* Pack Motion — « Comment j’ai créé Trust My Science (en caleçon), affronté le COVID long… et fini par fonder Posthumain »
   (article du 16/05/2025, animé le 11/12/2026 à la demande de Jonathan : « c'est une histoire très importante, fais des trucs sur mesure »).
   Scènes propres à l'histoire, appelées par les balises [motion etoiles|compteur|seul|bilan|journee|boum|brume|net|annee|nuit|balance|
   cordes|frise|final] de l'article, et les trois effets de texte de l'édito du 11/12/2026 (dissolution, effondre, surligne), recopiés
   tels quels en fin de fichier avec leurs garde-fous (lettres hors du flux : rien de ce qui s'anime ne compte dans la mise en page).
   Tous les chiffres montrés viennent du texte ou du tableau de l'article ; aucune donnée n'est ajoutée.
   Couleurs : var(--a) (vert) et var(--r) (rouge), que le moteur adapte au mode clair. Jamais de couleur de fond (le mode clair du site
   les efface) : traits, bordures et ombres portées vers l'intérieur pour les aplats. */
(function () {
  'use strict';
  var M = window.PHMotion; if (!M) return;
  var d = document, FOCUS_DEBUT = 0.4;
  var st = d.createElement('style');
  st.textContent = [
    // ciel étoilé de la première partie
    '.tms-st{left:0;top:0;width:100%;height:100%;--o:.9}',
    '.tms-st i{position:absolute;width:0;height:0;border:1px solid currentColor;border-radius:50%}',
    '.tms-st i.g{border-width:1.5px;border-color:var(--a)}',
    '.tms-st svg{position:absolute;left:0;top:0;width:100%;height:100%;max-width:none;overflow:visible}',
    '.tms-st .cn{fill:none;stroke:var(--a);stroke-width:1.2px;stroke-linejoin:round;opacity:.5}',
    // brume du COVID long : des halos sans fond (ombres portées), qui dérivent
    '.tms-fog{left:0;top:0;width:100%;height:100%;--o:1}',
    '.tms-fog i{position:absolute;width:1px;height:1px;border-radius:50%;box-shadow:0 0 110px 80px rgba(190,196,202,.1);will-change:transform}',
    'html.white-mode .tms-fog i{box-shadow:0 0 110px 80px rgba(90,96,102,.12)}',
    // figures
    '.tms-n{position:absolute;left:0;top:24px;font-size:clamp(34px,9.5vw,58px);font-weight:700;line-height:1;color:var(--a);white-space:nowrap}',
    '.tms-tr{position:absolute;left:0;right:0;top:94px;border-top:2px solid currentColor;opacity:.22}',
    '.tms-fi{position:absolute;left:0;right:0;top:92px;border-top:6px solid var(--a);border-radius:3px;transform-origin:0 50%;transform:scaleX(0);will-change:transform}',
    '.tms-yl{position:absolute;top:106px;white-space:nowrap;opacity:.4;transition:opacity .3s ease}.tms-yl.on{opacity:1}',
    '.tms-rw{position:absolute;left:0;right:0;height:20px;display:flex;align-items:center;gap:8px;--k:0}',
    '.tms-rw .l{flex:0 0 78px;opacity:.7;white-space:nowrap}',
    '.tms-rw .t{flex:1;position:relative;height:10px}',
    '.tms-rw .t i{position:absolute;left:0;top:0;bottom:0;box-sizing:border-box;border:1.5px solid var(--a);box-shadow:inset 0 0 0 9px var(--a);border-radius:2px;transform-origin:0 50%;transform:scaleX(var(--k));will-change:transform}',
    '.tms-rw .v{flex:0 0 74px;text-align:right;font-weight:700;white-space:nowrap;opacity:calc(.25 + var(--k)*.75)}',
    '.tms-ch{position:absolute;left:0;right:0;top:26px;display:flex;flex-wrap:wrap;gap:7px}',
    '.tms-ch span{border:1.5px solid currentColor;border-radius:3px;padding:4px 8px;opacity:.38;white-space:nowrap;transition:opacity .3s ease,border-color .3s ease}',
    '.tms-ch span i{font-style:normal;opacity:0;color:var(--a);transition:opacity .3s ease}',
    '.tms-ch span.on{opacity:1;border-color:var(--a)}.tms-ch span.on i{opacity:1}',
    '.tms-pd{position:absolute;left:0;right:0;bottom:0}.tms-pd b{font-size:15px;color:var(--a)}.tms-pd b.r{color:var(--r)}',
    '.tms-hr{position:absolute;top:28px;width:3.3%;height:30px;box-sizing:border-box;border:1.5px solid currentColor;border-radius:2px;opacity:.28;transition:opacity .2s ease,box-shadow .2s ease,border-color .2s ease}',
    '.tms-hr.on{opacity:1;border-color:var(--r);box-shadow:inset 0 0 0 16px var(--r)}',
    '.tms-mo{position:absolute;top:28px;width:7.2%;height:30px;box-sizing:border-box;border:1.5px solid currentColor;border-radius:2px;text-align:center;line-height:27px;font-style:normal;transition:opacity .35s ease,box-shadow .35s ease,border-color .35s ease}',
    '.tms-mo.on{opacity:.42;border-style:dashed;box-shadow:inset 0 0 0 16px rgba(160,166,172,.3)}',
    '.tms-dc{position:absolute;width:8.2%;height:15px;box-sizing:border-box;border:1.5px dashed var(--r);border-radius:2px;opacity:0;transform:scale(.4);transition:opacity .2s ease,transform .3s cubic-bezier(.2,1.4,.4,1)}',
    '.tms-dc.on{opacity:1;transform:none}',
    '.tms-pv{position:absolute;left:50%;top:44px;height:74px;border-left:2px solid currentColor;opacity:.3}',
    '.tms-pv:after{content:"";position:absolute;left:-22px;width:42px;bottom:0;border-top:2px solid currentColor}',
    '.tms-be{position:absolute;left:12%;right:12%;top:44px;border-top:2px solid currentColor;transform-origin:50% 0;transform:rotate(var(--t,0deg));will-change:transform}',
    '.tms-be span{position:absolute;top:12px;font-weight:700;font-size:13px;transform:rotate(calc(var(--t,0deg)*-1))}',
    '.tms-be .a{left:0;transform-origin:0 0}.tms-be .b{right:0;transform-origin:100% 0;transition:color .4s ease}.tms-be.ko .b{color:var(--r)}',
    '.tms-rl{position:absolute;left:5px;top:36px;bottom:16px;border-left:2px solid currentColor;opacity:.22}',
    '.tms-rf{position:absolute;left:5px;top:36px;bottom:16px;border-left:2px solid var(--a);transform-origin:50% 0;transform:scaleY(0);will-change:transform}',
    '.tms-ev{position:absolute;left:0;right:0;padding-left:26px;white-space:nowrap;opacity:.35;transition:opacity .35s ease,color .35s ease}',
    '.tms-ev i{position:absolute;left:0;top:2px;width:8px;height:8px;border:2px solid currentColor;border-radius:50%;transition:border-color .35s ease,box-shadow .35s ease}',
    '.tms-ev b{display:inline-block;min-width:92px}',
    '.tms-ev.on{opacity:1}.tms-ev.on i{border-color:var(--a);box-shadow:inset 0 0 0 5px var(--a)}.tms-ev.fin.on{color:var(--a)}',
    'html.white-mode body .tms-ev.fin.on,html.white-mode body .tms-ev.fin.on b{color:#00a34c!important}',
    // « boum » : deux ondes rouges partent du mot, qui rougit. Rien ne bouge dans le texte.
    '.tms-bo{position:relative;transition:color .3s ease}.tms-bo.go{color:var(--r)}',
    'html.white-mode body .tms-bo.go{color:#d92626!important}',
    '.tms-bo>i{position:absolute;left:50%;top:50%;width:12px;height:12px;margin:-7px 0 0 -7px;border:2px solid var(--r);border-radius:50%;opacity:0;pointer-events:none}',
    'html.white-mode body .tms-bo>i{background-color:transparent!important}',
    '.tms-bo.go>i{animation:tmsbo 1s ease-out 1}.tms-bo.go>i+i{animation-delay:.22s}',
    '@keyframes tmsbo{0%{opacity:.9;transform:scale(1)}100%{opacity:0;transform:scale(15)}}',
    '@media (prefers-reduced-motion:reduce){.tms-bo.go>i{animation:none}}',
    // cordes du ring autour des deux citations de combat
    '.tms-rg{position:relative}',
    '.tms-rg>.co{position:absolute;left:-18px;right:-18px;top:-12px;bottom:-12px;pointer-events:none}',
    '@media (max-width:700px){.tms-rg>.co{left:-11px;right:-11px}}',
    '.tms-rg>.co i{position:absolute;left:0;right:0;border-top:2px solid var(--a);transform:scaleX(var(--k,0));will-change:transform}',
    '.tms-rg>.co i:nth-child(1){top:0;transform-origin:0 50%}.tms-rg>.co i:nth-child(2){top:6px;transform-origin:0 50%;opacity:.45}',
    '.tms-rg>.co i:nth-child(3){bottom:6px;transform-origin:100% 50%;opacity:.45}.tms-rg>.co i:nth-child(4){bottom:0;transform-origin:100% 50%}',
    'html.white-mode body .tms-rg>.co,html.white-mode body .tms-rg>.co i{background-color:transparent!important}',
    // texte qui sort du brouillard : flou tant qu'il est bas dans l'écran, net à hauteur des yeux
    '.tms-nt{will-change:filter}',
    '.phm-fail .tms-nt{filter:none!important}',
    // mot de la fin (repris de l'édito)
    '.phm-fin{position:relative}',
    // max-width:none : le thème du site plafonne tout svg à 100 % de son parent ; le cadre perdait alors sa marge de droite et le texte
    // dépassait du trait (vu par Jonathan le 11/12/2026 sur téléphone et sur fenêtre étroite).
    '.phm-fin .fr{position:absolute;left:-18px;top:-14px;width:calc(100% + 36px);max-width:none;height:calc(100% + 28px);max-height:none;pointer-events:none;overflow:visible}',
    '@media (max-width:700px){.phm-fin .fr{left:-11px;width:calc(100% + 22px)}}',
    // mode clair : le site peint tout en blanc, y compris ce cadre posé par-dessus le texte, qui le cachait
    'html.white-mode body .phm-fin .fr,html.white-mode body .phm-fin .fr *{background-color:transparent!important}',
    '.phm-fin .hl{text-decoration:underline;text-decoration-color:transparent;text-decoration-thickness:3px;text-underline-offset:5px;transition:color .5s ease,text-decoration-color .5s ease}',
    '.phm-fin .hl.on{color:var(--a);text-decoration-color:var(--a)}',
    // Lien du mot de la fin : un halo doux qui respire, puis reste légèrement allumé. Avant : une ombre nette qui grossissait autour du
    // lien, soit un rectangle qui pulse (Jonathan, 11/12/2026 : « moche, je veux plus soft, plus estompé »). Ici, uniquement du flou.
    '.phm-fin a{transition:text-shadow 1.2s ease}',
    '.phm-fin a.pl{text-shadow:0 0 12px rgba(0,255,119,.45);animation:phmpl 2.8s ease-in-out 3}',
    '@keyframes phmpl{0%,100%{text-shadow:0 0 12px rgba(0,255,119,.45)}50%{text-shadow:0 0 6px rgba(0,255,119,.95),0 0 22px rgba(0,255,119,.8),0 0 44px rgba(0,255,119,.45)}}',
    'html.white-mode body .phm-fin a.pl{text-shadow:0 0 12px rgba(0,163,76,.5)}',
    '@media (prefers-reduced-motion:reduce){.phm-fin a.pl{animation:none}}',
    // effets dans le texte (repris de l'édito)
    '.phm-tx{position:relative}',
    '.phm-dv{display:inline-block;position:relative}',
    '.phm-dv.phm-dp{display:inline}',
    '.phm-dg{position:absolute;left:0;top:0;white-space:nowrap;display:none;pointer-events:none;-webkit-user-select:none;user-select:none}',
    '.phm-dv.on>.phm-dg{display:block}',
    '.phm-dv.on>.phm-do{visibility:hidden}',
    'html.white-mode body .phm-tx .phm-dg{background-color:transparent!important}',
    '.phm-dl{--q:clamp(0,calc((var(--k,0) - var(--d,0))*var(--g,1)),1)}',
    // dissolution : chaque lettre part en poussière vers le haut, avec quelques grains verts
    '.phm-dis .phm-dv.on .phm-dl{display:inline-block;transform:translate(calc(var(--x)*var(--q)),calc(var(--y)*var(--q))) rotate(calc(var(--rt)*var(--q))) scale(calc(1 - var(--q)*.45));opacity:calc(1 - var(--q)*1.25)}',
    '.phm-dis .phm-dp{opacity:calc(1 - var(--k,0)*1.25)}',
    '.phm-dis .phm-dv.off{opacity:0}',
    '.phm-dis .phm-dv.on:after{content:"";position:absolute;left:50%;top:45%;width:2px;height:2px;border-radius:50%;pointer-events:none;color:var(--a);box-shadow:-.9em .1em 0 0,-.35em -.3em 0 0,.2em .2em 0 0,.7em -.15em 0 0,1.1em .25em 0 0;transform:translate(calc(var(--sx,6px)*var(--k,0)),calc(var(--k,0)*-2.1em)) scale(calc(.6 + var(--k,0)*.8));opacity:calc(var(--k,0)*(1 - var(--k,0))*3.6)}',
    // effondrement : les lettres de la formule se décrochent et pendent, en rouge
    '.phm-ef .phm-dv.on .phm-dl{display:inline-block;transform-origin:0 100%;transform:translate(0,calc(var(--y)*var(--q))) rotate(calc(var(--rt)*var(--q)));transition:color .45s ease}',
    '.phm-ef.rg .phm-dv.on .phm-dl{color:var(--r)}',
    'html.white-mode body .phm-ef.rg .phm-dv.on .phm-dl{color:#d92626!important}',
    // surlignage : un trait de feutre se tire sous la formule, d'un seul geste même sur deux lignes
    '.phm-sl{background-image:linear-gradient(rgba(0,255,119,.34),rgba(0,255,119,.34));background-repeat:no-repeat;background-position:0 88%;background-size:calc(var(--p,0)*100%) .52em}',
    'html.white-mode body .phm-tx .phm-sl{background-color:transparent!important;background-image:linear-gradient(rgba(0,163,76,.3),rgba(0,163,76,.3))!important;background-repeat:no-repeat!important;background-position:0 88%!important;background-size:calc(var(--p,0)*100%) .52em!important}',
    '.phm-fail .phm-dv,.phm-fail .phm-dl{opacity:1!important;transform:none!important}',
    '.phm-fail .phm-do{visibility:visible!important}',
    '.phm-fail .phm-dg{display:none!important}'
  ].join('');
  d.head.appendChild(st);

  function cap(t) { return '<div class="phm-cap" style="position:absolute;left:0;top:0">' + t + '</div>'; }
  function fmt(n) { return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ' '); }
  function suite(seed) { return function () { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; }; }
  function pas(x, n) { return Math.round(x * n) / n; }

  // ---------- Fonds ----------

  // 1. « La tête dans les étoiles » : un ciel derrière les premiers paragraphes, et la Grande Ourse qui se trace à mesure qu'on lit.
  M.register('etoiles', function (s, api) {
    var r = suite(2016), h = '<div class="tms-st">', i;
    var G = [[58, 20], [66, 15], [73, 18], [80, 24], [81, 36], [91, 39], [93, 27]];
    for (i = 0; i < 64; i++) h += '<i style="left:' + (r() * 100).toFixed(1) + '%;top:' + (r() * 100).toFixed(1) + '%;opacity:' + (0.22 + r() * 0.55).toFixed(2) + '"></i>';
    G.forEach(function (g) { h += '<i class="g" style="left:' + g[0] + '%;top:' + g[1] + '%"></i>'; });
    h += '<svg viewBox="0 0 100 100" preserveAspectRatio="none"><path class="cn" pathLength="1" stroke-dasharray="1" stroke-dashoffset="1" vector-effect="non-scaling-stroke" d="M' +
      G.map(function (g) { return g[0] + ' ' + g[1]; }).join(' L') + ' L' + G[3][0] + ' ' + G[3][1] + '"/></svg></div>';
    var el = api.h(h), cn = el.querySelector('.cn'), vu = -1;
    return {
      solo: el,
      update: function (p) {
        var k = pas(api.clamp((p - 0.22) / 0.5), 100);
        el.style.transform = 'translate3d(0,' + ((0.5 - p) * 46).toFixed(1) + 'px,0)';
        if (k !== vu) { vu = k; cn.setAttribute('stroke-dashoffset', (1 - k).toFixed(2)); }
      }
    };
  });

  // 2. La brume du COVID long : des halos gris dérivent derrière les paragraphes de la maladie.
  M.register('brume', function (s, api) {
    var r = suite(2020), h = '<div class="tms-fog">', V = [], i;
    for (i = 0; i < 7; i++) { h += '<i style="left:' + (5 + r() * 90).toFixed(1) + '%;top:' + (12 + r() * 76).toFixed(1) + '%"></i>'; V.push((r() - 0.5) * 2); }
    var el = api.h(h + '</div>'), B = el.querySelectorAll('i');
    return {
      solo: el,
      update: function (p) {
        var w = window.innerWidth;
        for (var j = 0; j < B.length; j++) B[j].style.transform = 'translate3d(' + ((p - 0.5) * V[j] * w * 0.3).toFixed(1) + 'px,' + ((0.5 - p) * 30 * (j % 2 ? 1 : -1)).toFixed(1) + 'px,0)';
      }
    };
  });

  // ---------- Figures posées dans le fil du texte ----------

  // 3. De 1 à plus d'un million : le compteur suit les paliers du tableau de l'article (échelle logarithmique entre deux paliers).
  M.register('compteur', function (s, api) {
    var V = [1, 50000, 300000, 800000, 1100000], L = ['2016', 'fin 2016', '2017', '2018', '2020'];
    var f = api.figure(128), h = cap('Abonnés Facebook') + '<div class="tms-n">1</div><div class="tms-tr"></div><div class="tms-fi"></div>';
    L.forEach(function (l, i) { h += '<span class="tms-yl" style="left:' + (i * 25) + '%;transform:translateX(' + (i === 0 ? '0' : i === 4 ? '-100%' : '-50%') + ')">' + l + '</span>'; });
    f.innerHTML = h;
    var n = f.querySelector('.tms-n'), fi = f.querySelector('.tms-fi'), Y = f.querySelectorAll('.tms-yl'), vu = -1;
    return {
      update: function (p) {
        var t = pas(api.clamp((p - 0.3) / 0.3), 200); if (t === vu) return; vu = t;
        var x = t * 4, i = Math.min(3, Math.floor(x)), u = x - i, v = Math.exp(Math.log(V[i]) + (Math.log(V[i + 1]) - Math.log(V[i])) * u);
        n.textContent = fmt(t >= 1 ? V[4] : v < 1000 ? v : Math.round(v / 1000) * 1000);
        fi.style.transform = 'scaleX(' + t.toFixed(3) + ')';
        for (var j = 0; j < 5; j++) Y[j].classList.toggle('on', x >= j - 0.001);
      }
    };
  });

  // 4. Sept postes, une personne : chaque poste cité dans le paragraphe s'allume, toujours avec le même nom.
  M.register('seul', function (s, api) {
    var R = ['Page Facebook', 'Blog', 'Développement', 'Modération', 'Planification', 'Visuels', 'Correction'];
    var f = api.figure(window.innerWidth < 700 ? 204 : 138), h = cap('Qui s’en occupe ?') + '<div class="tms-ch">';
    R.forEach(function (r) { h += '<span>' + r + ' <i>· moi</i></span>'; });
    f.innerHTML = h + '</div><div class="tms-pd"><b class="n">0</b> postes · <b>1</b> personne</div>';
    var C = f.querySelectorAll('.tms-ch span'), n = f.querySelector('.n'), vu = -1;
    return {
      update: function (p) {
        var k = Math.round(api.clamp((p - 0.3) / 0.3) * R.length); if (k === vu) return; vu = k;
        for (var j = 0; j < C.length; j++) C[j].classList.toggle('on', j < k);
        n.textContent = k;
      }
    };
  });

  // 5. Le tableau de l'article en barres : visiteurs par mois, année après année (valeurs du tableau, à l'échelle).
  M.register('bilan', function (s, api) {
    var R = [['2016 (déb.)', 5000], ['2016 (fin)', 100000], ['2017', 1000000], ['2018', 2000000], ['2020', 3000000]];
    var f = api.figure(162), h = cap('Visiteurs par mois (approx.)');
    R.forEach(function (r, i) { h += '<div class="tms-rw" style="top:' + (28 + i * 26) + 'px"><span class="l">' + r[0] + '</span><span class="t"><i style="width:' + Math.max(1.2, r[1] / 30000).toFixed(1) + '%"></i></span><span class="v">' + fmt(r[1]) + '</span></div>'; });
    f.innerHTML = h;
    var B = f.querySelectorAll('.tms-rw'), vu = -1;
    return {
      update: function (p) {
        var t = pas(api.clamp((p - 0.3) / 0.32), 100); if (t === vu) return; vu = t;
        for (var i = 0; i < B.length; i++) B[i].style.setProperty('--k', api.clamp((t - i * 0.14) / 0.42).toFixed(2));
      }
    };
  });

  // 6. Une journée à l'apogée : 24 heures, dont 18 de travail (le paragraphe dit « 15 à 18 heures »).
  M.register('journee', function (s, api) {
    var f = api.figure(108), h = cap('Une journée, à l’apogée'), i;
    for (i = 0; i < 24; i++) h += '<i class="tms-hr" style="left:' + (i * 100 / 24).toFixed(2) + '%"></i>';
    f.innerHTML = h + '<div class="tms-pd">jusqu’à <b class="n r">0</b> h de travail sur 24, week-ends et jours fériés inclus</div>';
    var C = f.querySelectorAll('.tms-hr'), n = f.querySelector('.n'), vu = -1;
    return {
      update: function (p) {
        var k = Math.round(api.clamp((p - 0.3) / 0.28) * 18); if (k === vu) return; vu = k;
        for (var j = 0; j < 24; j++) C[j].classList.toggle('on', j < k);
        n.textContent = k;
      }
    };
  });

  // 7. Une année entière : douze mois à partir de mars 2020, qui s'embrument un à un.
  M.register('annee', function (s, api) {
    var Mo = ['M', 'A', 'M', 'J', 'J', 'A', 'S', 'O', 'N', 'D', 'J', 'F'], f = api.figure(108), h = cap('À partir de mars 2020');
    Mo.forEach(function (m, i) { h += '<i class="tms-mo" style="left:' + (i * 100 / 12).toFixed(2) + '%">' + m + '</i>'; });
    f.innerHTML = h + '<div class="tms-pd"><b class="n r">0</b> mois dans le brouillard</div>';
    var C = f.querySelectorAll('.tms-mo'), n = f.querySelector('.n'), vu = -1;
    return {
      update: function (p) {
        var k = Math.round(api.clamp((p - 0.3) / 0.3) * 12); if (k === vu) return; vu = k;
        for (var j = 0; j < 12; j++) C[j].classList.toggle('on', j < k);
        n.textContent = k;
      }
    };
  });

  // 8. « 50 articles en une nuit » : cinquante brouillons de machine tombent pendant qu'un seul article humain s'écrit.
  M.register('nuit', function (s, api) {
    var f = api.figure(200), h = cap('En une nuit'), i;
    for (i = 0; i < 50; i++) h += '<i class="tms-dc" style="left:' + ((i % 10) * 10.2) + '%;top:' + (28 + Math.floor(i / 10) * 21) + 'px"></i>';
    f.innerHTML = h + '<div style="position:absolute;left:0;top:136px"><b class="n" style="font-size:15px;color:var(--r)">0</b> articles publiés par des machines</div>' +
      '<div class="tms-tr" style="top:172px"></div><div class="tms-fi" style="top:170px"></div><div style="position:absolute;left:0;top:182px">côté rédaction : un article, relu et sourcé</div>';
    var C = f.querySelectorAll('.tms-dc'), n = f.querySelector('.n'), fi = f.querySelector('.tms-fi'), vu = -1;
    return {
      update: function (p) {
        var t = pas(api.clamp((p - 0.3) / 0.3), 100); if (t === vu) return; vu = t;
        var k = Math.round(t * 50);
        for (var j = 0; j < 50; j++) C[j].classList.toggle('on', j < k);
        n.textContent = k; fi.style.transform = 'scaleX(' + t.toFixed(2) + ')';
      }
    };
  });

  // 9. Le dilemme : une balance qui hésite, puis penche du côté de « lâcher ».
  M.register('balance', function (s, api) {
    var f = api.figure(132);
    f.innerHTML = cap('Le dilemme') + '<div class="tms-pv"></div><div class="tms-be"><span class="a">Résister</span><span class="b">Lâcher</span></div>';
    var be = f.querySelector('.tms-be'), vu = 99;
    return {
      update: function (p) {
        var t = api.clamp((p - 0.26) / 0.36), e = t * t * (3 - 2 * t), a = pas(-5 + 12 * e + Math.sin(t * Math.PI * 3) * 2.2 * (1 - t), 10);
        if (a === vu) return; vu = a;
        be.style.setProperty('--t', a.toFixed(1) + 'deg'); be.classList.toggle('ko', a > 4);
      }
    };
  });

  // 10. Presque neuf ans en sept dates, toutes tirées de l'article : le fil descend et allume chaque étape.
  M.register('frise', function (s, api) {
    var E = [['2016', 'Création de Trust My Science'], ['2019-2020', 'L’apogée'], ['Mars 2020', 'COVID long'], ['2022', 'Léger renouveau'], ['2023', 'Raz-de-marée IA'], ['Avril 2025', 'Cession'], ['Ensuite', 'Posthumain']];
    var f = api.figure(34 + E.length * 30), h = cap('Presque neuf ans, en sept dates') + '<div class="tms-rl"></div><div class="tms-rf"></div>';
    E.forEach(function (e, i) { h += '<div class="tms-ev' + (i === E.length - 1 ? ' fin' : '') + '" style="top:' + (30 + i * 30) + 'px"><i></i><b>' + e[0] + '</b> ' + e[1] + '</div>'; });
    f.innerHTML = h;
    var rf = f.querySelector('.tms-rf'), R = f.querySelectorAll('.tms-ev'), vu = -1;
    return {
      update: function (p) {
        var t = pas(api.clamp((p - 0.24) / 0.4), 100); if (t === vu) return; vu = t;
        rf.style.transform = 'scaleY(' + t.toFixed(2) + ')';
        for (var i = 0; i < R.length; i++) R[i].classList.toggle('on', t >= i / (R.length - 1) - 0.01);
      }
    };
  });

  // ---------- Dans le texte ----------

  // 11. « boum » : le mot en gras rougit et lance deux ondes, une seule fois par passage. Le texte ne bouge pas.
  M.register('boum', function (s, api) {
    var b = null;
    [].forEach.call(s.els[0].querySelectorAll('strong,b'), function (x) { if (!b && /boum/i.test(x.textContent)) b = x; });
    if (!b) return {};
    s.els[0].classList.add('phm');
    b.classList.add('tms-bo');
    var o = d.createElement('i'), o2 = d.createElement('i'); o.setAttribute('aria-hidden', 'true'); o2.setAttribute('aria-hidden', 'true'); b.appendChild(o); b.appendChild(o2);
    return {
      line: 0.6,
      enter: function () { b.classList.add('go'); },
      leave: function (dir) { if (dir < 0) b.classList.remove('go'); }
    };
  });

  // 12. Le texte sort du brouillard : flou tant que le paragraphe est bas dans l'écran, net quand il arrive à hauteur des yeux.
  //     On ne lit jamais du flou : à la moitié de l'écran, tout est net.
  M.register('net', function (s, api) {
    s.els.forEach(function (e) { e.classList.add('tms-nt'); });
    var vu = -1;
    return {
      always: true,
      update: function (p, m) {
        var b = pas(3.4 * api.clamp((m.top - m.vh * 0.52) / (m.vh * 0.3)), 5); if (b === vu) return; vu = b;
        s.els.forEach(function (e) { e.style.filter = b > 0 ? 'blur(' + b.toFixed(1) + 'px)' : ''; });
      }
    };
  });

  // 13. Les cordes du ring : deux filets verts se tendent au-dessus et au-dessous de la citation.
  M.register('cordes', function (s, api) {
    var q = s.els[0], c = d.createElement('span'), vu = -1;
    q.classList.add('phm', 'tms-rg'); c.className = 'co'; c.setAttribute('aria-hidden', 'true'); c.innerHTML = '<i></i><i></i><i></i><i></i>'; q.appendChild(c);
    return {
      line: 0.78,
      update: function (p, m) {
        var k = pas(api.clamp((m.vh * 0.74 - m.top) / (m.vh * 0.26)), 50); if (k === vu) return; vu = k;
        c.style.setProperty('--k', k.toFixed(2));
      },
      leave: function (dir) { if (dir < 0) { vu = 0; c.style.setProperty('--k', 0); } }
    };
  });

  // 14. Mot de la fin : cadre qui se trace autour du dernier paragraphe (repris de l'édito).
  M.register('final', function (s, api) {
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
        var t = api.clamp((m.vh * 0.66 - m.top) / (m.vh * 0.24)), e = t >= 1 ? hl.length + 1 : Math.floor(api.clamp((t - 0.35) / 0.6) * (hl.length + 0.999));
        rect.setAttribute('stroke-dashoffset', (1 - t).toFixed(3));
        if (e === etat) return; etat = e;
        for (var i = 0; i < hl.length; i++) hl[i].classList.toggle('on', i < e);
        if (lien) lien.classList.toggle('pl', e > hl.length);
      },
      leave: function (dir) { if (dir < 0) { rect.setAttribute('stroke-dashoffset', 1); etat = -1; hl.forEach(function (x) { x.classList.remove('on'); }); if (lien) lien.classList.remove('pl'); } }
    };
  });

  // ================= Effets dans le texte : dissolution, effondrement, surlignage =================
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
  M.register('dissolution', function (s, api) {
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
          if (ft) g = api.clamp((m.vh * FOCUS_DEBUT - ft.getBoundingClientRect().top) / (m.vh * 0.16));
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
            var w = o.w[i], k = api.clamp((Y0 - w._j - (r.top + o.off[i])) / (Y0 - w._j - Y1));
            if (g > 0) k = Math.max(k, api.clamp((g * (hh + 90) - o.off[i] - w._j) / 70));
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
  });

  // Effondrement : les lettres d'une formule (le gras, ou words="…") se décrochent une à une et restent pendues, en rouge.
  // Pour ce qui s'effondre dans le texte : un prix, un revenu, une valeur. Part à hauteur des yeux, donc après lecture.
  M.register('effondre', function (s, api) {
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
        var k = Math.round(api.clamp((m.vh * (+s.o.at || 0.5) - W[0].getBoundingClientRect().top) / (m.vh * 0.2)) * 50) / 50;
        if (k === vu) return; vu = k;
        W.forEach(function (w) { if (k > 0) { if (!w._l) lettres(w, accroche(w)); allume(w, k); } else eteins(w); });
        E.forEach(function (el) { el.classList.toggle('rg', k > 0.45); });
      }
    };
  });

  // Surlignage : un trait de feutre vert se tire sous la formule (le gras, ou words="…") pendant qu'on la lit, et y reste.
  M.register('surligne', function (s, api) {
    var F = [];
    s.els.forEach(function (el) { el.classList.add('phm', 'phm-tx'); formules(el, s.o).forEach(function (f) { f.classList.add('phm-sl'); F.push(f); }); });
    if (!F.length) return {};
    var vu = -1;
    return {
      always: true,
      update: function (p, m) {
        var k = Math.round(api.clamp((m.vh * (+s.o.at || 0.6) - F[0].getBoundingClientRect().top) / (m.vh * 0.16)) * 50) / 50;
        if (k === vu) return; vu = k;
        F.forEach(function (f, i) { f.style.setProperty('--p', api.clamp(k * (1 + i * 0.5) - i * 0.5).toFixed(2)); });
      }
    };
  });
})();
