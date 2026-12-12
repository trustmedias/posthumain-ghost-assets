/* Pack Motion — « Voici ce que je pense vraiment de l'IA » (édito, déc. 2026).
   Scènes sur mesure, appelées par les balises [motion ouverture|filigrane|chute|serpent|ascenseur|tunnel|tremplin|echelles|partage|cerveau|convergence|
   apprentissage|foule|aspiration|maree|humain|prompt|grille|final] de l'article, et trois effets dans le texte lui-même
   (dissolution, effondre, surligne : fin du fichier), identiques au téléphone et à l'ordinateur.
   Couleurs : toujours var(--a) (vert) et var(--r) (rouge), que le moteur adapte au mode clair. Dans la scène, jamais de couleur de fond
   (le mode clair du site les efface) : traits et bordures seulement. */
(function () {
  'use strict';
  var M = window.PHMotion; if (!M) return;
  var uid = 0, d = document;
  var st = d.createElement('style');
  st.textContent = [
    // serpent clair sur fond blanc : on le fonce pour qu'il reste lisible
    'html.white-mode #phm-stage .phm-snake{filter:brightness(.45) saturate(1.5)}',
    // À .8 on n'arrivait plus à lire le texte par-dessus (Jonathan, 11/12/2026) : le serpent reste un filigrane.
    // Encore baissé le 12/12/2026 (Jonathan : à un moment, on lit difficilement le texte) : .3 → .2, téléphone .22 → .14.
    '.phm-snake{--o:.2}@media (max-width:700px){.phm-snake{--o:.14}}',
    '.phm-ow{position:absolute;white-space:nowrap;font-family:"Fira Mono",Menlo,Consolas,monospace;font-weight:700;letter-spacing:.04em;line-height:1;will-change:transform}',
    // Discrets : à .3 ils gênaient la lecture (Jonathan, 11/12/2026). Encore plus légers sur téléphone, où ils passent sous le texte.
    '.phm-ow b{font-weight:700;opacity:calc(.12 - var(--k,0)*.085)}',
    '.phm-ow i{position:absolute;left:-3%;right:-3%;top:50%;border-top:.085em solid var(--r);transform-origin:0 50%;transform:scaleX(var(--k,0))}',
    // barre rouge adoucie le 11/12/2026 (Jonathan : le mot est assez estompé, mais la barre ressort trop) : de .4 à .22
    '.phm-ow i{opacity:.22}',
    // Téléphone et tablette tenue droite : pas de marges, les mots passent SOUS le texte, dont le voile en cache déjà les quatre
    // cinquièmes. Ils y sont donc nettement plus marqués qu'à l'ordinateur (Jonathan, 11/12/2026 : à .085 on ne les voyait plus).
    '@media (max-width:700px),(max-width:1100px) and (orientation:portrait){.phm-ow b{opacity:calc(.34 - var(--k,0)*.22)}.phm-ow i{opacity:.5}}',
    '.phm-fl span{position:absolute;left:50%;top:0;white-space:nowrap;font-family:"Fira Mono",Menlo,Consolas,monospace;font-weight:700;font-size:clamp(30px,9.4vw,150px);line-height:1;opacity:.075;will-change:transform,letter-spacing}',
    '@media (max-width:700px){.phm-fl span{opacity:.055}}',
    // ascenseur (2e version) : --w = largeur de la cabine, --c = sa couleur du moment
    '.phm-asc{--w:16px;--c:var(--a);width:var(--w);top:13vh;height:74vh}',
    '.phm-asc i{position:absolute;display:block}',
    '.phm-asc .rl{top:0;bottom:0;left:-6px;border-left:1px solid currentColor;opacity:.16}.phm-asc .rr{top:0;bottom:0;right:-6px;border-left:1px solid currentColor;opacity:.16}',
    '.phm-asc .tk{left:-10px;right:-10px;border-top:1px solid currentColor;opacity:.13}',
    '.phm-asc .fl{left:-16px;right:-16px;bottom:-2px;border-top:2px solid currentColor;opacity:.4}.phm-asc.ko .fl{border-top-color:var(--r);opacity:.9}',
    '.phm-asc .cb{left:50%;top:0;height:100%;margin-left:-1px;border-left:2px solid var(--c);opacity:.55;transform-origin:50% 0;will-change:transform}',
    '.phm-asc .cab{position:absolute;left:0;bottom:0;width:var(--w);height:calc(var(--w)*1.3);box-sizing:border-box;border:2px solid var(--c);border-radius:3px;transform-origin:0 100%;will-change:transform}',
    '.phm-asc .cab .dr{left:50%;top:0;bottom:0;border-left:1px solid var(--c);opacity:.7}',
    '.phm-asc .cab .wn{top:16%;height:28%;width:24%;border:1px solid var(--c);opacity:.6;box-sizing:border-box}',
    '.phm-asc .cab .lt{left:28%;right:28%;top:-8px;border-top:3px solid var(--c)}',
    '.phm-asc .deb{left:50%;bottom:0;width:6px;height:6px;box-sizing:border-box;border:1px solid var(--r);opacity:0;will-change:transform}',
    '@media (max-width:700px){.phm-asc .cab .wn{display:none}}',
    '.phm-asc.gd{--w:56px}.phm-asc.gd .deb{width:9px;height:9px}',
    '.phm-asc:not(.gd) .rl{left:-4px}.phm-asc:not(.gd) .rr{right:-4px}.phm-asc:not(.gd) .tk{left:-4px;right:-4px}.phm-asc:not(.gd) .fl{left:-8px;right:-5px}',
    // mot de la fin : cadre qui se trace autour du paragraphe, mots qui s'allument, lien qui bat. Rien ne change la mise en page.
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
    // figures dessinées dans le fil du texte
    // pas de vector-effect ici : avec pathLength, les tirets seraient comptés en pixels d'écran et le trait ne se tracerait plus juste
    '.phm-fig .dz{fill:none;stroke-linecap:round;stroke-linejoin:round}',
    '.phm-fig .fd{transition:opacity .45s ease}',
    // bonshommes : tête, corps, bras sous la tête, jambes ; bras levés quand ils ont sauté (avant : un trait sous les pieds, illisible)
    '.phm-fig .pp{position:absolute;width:18px;margin-left:-9px;height:40px;will-change:transform;--c:currentColor;opacity:.45;transition:opacity .3s ease}',
    '.phm-fig .pp.up{--c:var(--a);opacity:1}',
    '.phm-fig .pp svg{display:block;width:18px;height:40px;overflow:visible;fill:none;stroke:var(--c);stroke-width:2;stroke-linecap:round;stroke-linejoin:round}',
    '.phm-fig .pp .bh{opacity:0}.phm-fig .pp.up .bh{opacity:1}.phm-fig .pp.up .bb{opacity:0}',
    '.phm-fig .pt{position:absolute;left:0;top:0;width:7px;height:7px;margin:-3.5px 0 0 -3.5px;box-sizing:border-box;border:3.5px solid var(--a);border-radius:50%;opacity:0;will-change:transform}',
    '.phm-fig .br{position:absolute;bottom:0;border-left:3px solid var(--r);transform-origin:50% 100%;transform:scaleY(0);will-change:transform}',
    '.phm-fig .cl{position:absolute;width:8%;height:22px;box-sizing:border-box;border:1.5px solid var(--a);border-radius:2px;opacity:0;transform:scale(.4);transition:opacity .25s ease,transform .35s cubic-bezier(.2,1.4,.4,1)}',
    '.phm-fig .cl.on{opacity:1;transform:none}.phm-fig .cl.ia{border-style:dashed}',
    '.phm-fig .tm{position:absolute;left:0;right:0;top:26px;bottom:0;box-sizing:border-box;border:1px solid var(--a);border-radius:5px;padding:30px 14px 0;font-size:13px;line-height:1.5}',
    '.phm-fig .tm:before{content:"";position:absolute;left:10px;top:9px;width:7px;height:7px;border:1px solid currentColor;border-radius:50%;opacity:.5;box-shadow:12px 0 0 -1px transparent}',
    '.phm-fig .tm .ln{display:block;height:0;margin:9px 0 0;border-top:2px solid currentColor;opacity:0;transform-origin:0 50%;transform:scaleX(.2);transition:opacity .2s ease,transform .3s ease}',
    '.phm-fig .tm .ln.on{opacity:.38;transform:none}',
    '.phm-fig .tm .cu{display:inline-block;width:8px;height:1em;vertical-align:-2px;border-left:8px solid var(--a);box-sizing:border-box;animation:phmcu 1s steps(2) infinite}',
    '@keyframes phmcu{50%{opacity:0}}@media (prefers-reduced-motion:reduce){.phm-fig .tm .cu{animation:none}}',
    // --- Effets DANS le texte (11/12/2026, Jonathan : trop d'effets pareils, le texte apparaît ou disparaît, et presque rien sur téléphone) ---
    // Mots en blocs, lettres en blocs seulement pendant l'effet (largeur du mot figée à ce moment-là : rien ne bouge autour).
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
    '.phm-fail .phm-dg{display:none!important}',
    // mise en avant du dernier paragraphe : ce qui le suit (le mot de la fin) se rallume dès qu'il entre vraiment dans l'écran
    '.phm-dim.phm-focus>.phm-fs.phm-fs{opacity:1}',
    // Les trois scénarios de la conclusion (12/12/2026, Jonathan : « ils sont trop discrets, c'est comme s'ils étaient du texte parmi
    // d'autres »). Une étiquette « SCÉNARIO N · … » posée DANS l'espace au-dessus du paragraphe et un trait vert dans la marge gauche, qui se
    // remplit à la lecture. Tout est en position absolue (aucune hauteur ajoutée, aucun saut) ; le texte du paragraphe n'est pas touché.
    // Aéré le 12/12/2026 (Jonathan : l'étiquette collait au paragraphe du dessus) : l'espace au-dessus du scénario (72 px) est posé par la
    // carte de configuration de l'article, présente dès le premier affichage (aucun saut) ; l'étiquette se place dans le bas de cet espace.
    '.phm-scn{position:relative}',
    '.phm-scn:before{content:attr(data-scn);position:absolute;left:0;top:-30px;font-family:"Fira Mono",Menlo,Consolas,monospace;font-size:12px;line-height:1;font-weight:700;letter-spacing:.12em;text-transform:uppercase;white-space:nowrap;color:var(--a);opacity:calc(.35 + var(--k,0)*.65);pointer-events:none}',
    '.phm-scn:after{content:"";position:absolute;left:-14px;top:.2em;bottom:.2em;width:3px;border-radius:2px;background:var(--a);transform-origin:50% 0;transform:scaleY(var(--k,0));pointer-events:none}',
    '@media (max-width:700px){.phm-scn:after{left:-10px;width:2px}}',
    '.phm-fail .phm-scn:after{transform:none}'
  ].join('');
  d.head.appendChild(st);
  function esc(x) { var t = d.createElement('i'); t.textContent = x || ''; return t.innerHTML; }

  // Ouverture : les savoir-faire en grandes lettres dérivent derrière les premiers paragraphes, chacun à sa vitesse, puis sont barrés
  // un à un et s'effacent à mesure qu'on descend. C'est la thèse de l'article, montrée avant d'être dite.
  M.register('ouverture', function (s, api) {
    // mot, gauche %, haut %, taille, vitesse de dérive
    var W = [['ÉCRIRE', 5, 9, 1, 0.9], ['CODER', 63, 19, 0.82, 1.5], ['COMPOSER', 42, 66, 1.08, 0.7], ['MONTER', 3, 57, 0.9, 1.3], ['PLAIDER', 57, 41, 1, 1.1],
      ['DIAGNOSTIQUER', 8, 83, 0.78, 1.6], ['TRADUIRE', 29, 29, 0.7, 0.8], ['DESSINER', 68, 77, 0.88, 1.2], ['ENSEIGNER', 20, 47, 0.74, 1.4], ['ANALYSER', 50, 4, 0.7, 1],
      ['CONSEILLER', 54, 91, 0.72, 1.15], ['CALCULER', 72, 58, 0.7, 0.95]];   // deux de plus le 11/12/2026, quand la liste de l'article s'est allongée
    var h = '<div style="left:0;top:0;width:100%;height:100%;--o:1">';
    W.forEach(function (w) { h += '<span class="phm-ow" style="left:' + w[1] + '%;top:' + w[2] + '%;font-size:calc(' + w[3] + ' * clamp(26px,6.4vw,92px))"><b>' + w[0] + '</b><i></i></span>'; });
    var el = api.h(h + '</div>'), sp = el.querySelectorAll('.phm-ow');
    return {
      solo: el,
      update: function (p) {
        var vh = window.innerHeight;
        for (var i = 0; i < sp.length; i++) {
          var k = api.clamp((p - 0.34 - i * 0.04) / 0.07);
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
    var el = api.h('<div class="phm-snake" style="left:50%;top:50%;width:' + S + ';height:' + S + ';margin:calc(' + S + '/-2) 0 0 calc(' + S + '/-2);' +
      'background-size:contain;background-repeat:no-repeat;background-position:center"></div>');
    var loaded = false;
    return {
      solo: el,
      near: function () { if (loaded) return; loaded = true; el.style.backgroundImage = 'url("' + api.url('serpent.webp') + '")'; },
      update: function (p) { el.style.transform = 'rotate(' + (p * 160 - 80).toFixed(1) + 'deg)'; }
    };
  });

  // La dégringolade des marchés : une courbe de cours se trace derrière le texte, du vert au rouge, à mesure qu'on lit.
  // (Supprimée par erreur le 11/12/2026 dans une retouche du filigrane, alors que l'article la demandait toujours : remise.)
  M.register('chute', function (s, api) {
    var id = 'phmg' + (++uid);
    // Opacité baissée le 12/12/2026 (Jonathan : la courbe verte, trop pétante, gênait la lecture) : .9 → .5.
    var el = api.h('<svg style="left:0;top:0;width:100%;height:100%;--o:.5"><defs><linearGradient id="' + id + '" x1="0" x2="1" y1="0" y2="0">' +
      '<stop offset="0" style="stop-color:var(--a)"/><stop offset=".5" style="stop-color:var(--a)"/><stop offset="1" style="stop-color:var(--r)"/></linearGradient></defs>' +
      '<path class="g" fill="none" stroke="currentColor" stroke-opacity=".07" stroke-width="1"/>' +
      '<path class="w" fill="none" stroke="url(#' + id + ')" stroke-opacity=".16" stroke-width="14" stroke-linejoin="round" stroke-linecap="round"/>' +
      '<path class="c" fill="none" stroke="url(#' + id + ')" stroke-width="4" stroke-linejoin="round" stroke-linecap="round"/></svg>');
    var curve = el.querySelector('.c'), glow = el.querySelector('.w'), grid = el.querySelector('.g'), len = 0;
    var PTS = [[0, .16], [.06, .13], [.12, .2], [.19, .12], [.25, .18], [.31, .14], [.37, .27], [.43, .24], [.5, .43], [.56, .39], [.63, .58], [.7, .54], [.77, .74], [.84, .7], [.92, .88], [1, .93]];
    function draw() {
      var W = window.innerWidth, H = window.innerHeight;
      var dd = PTS.map(function (q, i) { return (i ? 'L' : 'M') + (q[0] * W).toFixed(1) + ',' + (q[1] * H).toFixed(1); }).join(' ');
      curve.setAttribute('d', dd); glow.setAttribute('d', dd);
      grid.setAttribute('d', [.25, .5, .75].map(function (y) { return 'M0,' + (y * H).toFixed(1) + 'H' + W; }).join(' '));
      len = curve.getTotalLength(); curve.setAttribute('stroke-dasharray', len.toFixed(1)); glow.setAttribute('stroke-dasharray', len.toFixed(1));
    }
    return {
      solo: el,
      enter: draw,
      update: function (p) { var o = (len * (1 - api.clamp((p - 0.12) / 0.7))).toFixed(1); glow.setAttribute('stroke-dashoffset', o); curve.setAttribute('stroke-dashoffset', o); }
    };
  });

  // L'ascenseur social (2e version, 11/12/2026). Jonathan : « trop à droite et trop petit sur ordinateur, on ne le voit pas », et
  // « quand il arrive en bas, il faudrait qu'il se casse, qu'il tombe sur le côté ». Sur ordinateur, une vraie cabine (portes, hublots,
  // câble, étages) dans la marge GAUCHE, tout près du texte (la droite est prise par les cartes de chiffres). Sur téléphone, plus
  // grosse qu'avant, au bord droit. Elle monte, cale, le câble casse, elle tombe, s'écrase et bascule sur le flanc ; des éclats volent.
  M.register('ascenseur', function (s, api) {
    var h = '<div class="phm-asc" style="--o:1"><i class="rl"></i><i class="rr"></i>';
    [20, 40, 60, 80].forEach(function (y) { h += '<i class="tk" style="top:' + y + '%"></i>'; });
    h += '<i class="fl"></i><i class="cb"></i><div class="cab"><i class="lt"></i><i class="dr"></i><i class="wn" style="left:13%"></i><i class="wn" style="right:13%"></i></div>';
    for (var n = 0; n < 6; n++) h += '<i class="deb"></i>';
    var el = api.h(h + '</div>');   // pas de texte (« HORS SERVICE » retiré le 11/12/2026, Jonathan : inutile, le dessin suffit)
    var cab = el.querySelector('.cab'), cable = el.querySelector('.cb'), deb = el.querySelectorAll('.deb');
    var SH = 0, H = 0, etat = -1;
    // éclats : direction, hauteur, rotation
    var D = [[-1.5, 1.9, -200], [1.2, 2.4, 260], [-0.5, 2.9, 140], [2.1, 1.5, -320], [0.4, 3.3, 90], [-2.4, 1.2, 380]];
    function place() {
      var r = s.els[0].getBoundingClientRect(), gd = r.left >= 150;
      el.classList.toggle('gd', gd);
      if (gd) { el.style.left = Math.round(r.left - 56 - 44) + 'px'; el.style.right = 'auto'; } else { el.style.left = 'auto'; el.style.right = '5px'; }
      SH = window.innerHeight * 0.74; H = SH - (gd ? 56 : 16) * 1.3;
    }
    window.addEventListener('resize', place);
    return {
      enter: function () { place(); el.classList.add('phm-on'); },
      leave: function () { el.classList.remove('phm-on'); },
      update: function (p) {
        var y, t, x = 0, rot = 0, e, lc;
        if (p < 0.46) { e = 0; t = p / 0.46; y = (1 - Math.pow(1 - t, 2)) * 0.86 * H; }
        else if (p < 0.5) { e = 1; t = (p - 0.46) / 0.04; y = 0.86 * H + Math.sin(t * 31) * 2.5; x = Math.sin(t * 47) * 2; }   // elle cale et tremble
        else if (p < 0.58) { e = 2; t = (p - 0.5) / 0.08; y = (1 - t * t) * 0.86 * H; }                                        // chute libre
        else { e = 3; t = api.clamp((p - 0.58) / 0.06); y = 0; rot = -84 * (t < 0.6 ? Math.pow(t / 0.6, 2) * 1.07 : 1.07 - 0.07 * (t - 0.6) / 0.4); } // elle bascule, dépasse, se pose
        cab.style.transform = 'translate3d(' + x.toFixed(1) + 'px,' + (-y).toFixed(1) + 'px,0) rotate(' + rot.toFixed(1) + 'deg)';
        // le câble suit la cabine, puis casse et remonte en fouettant
        lc = e < 2 ? (H - y) / SH : 0.86 * H / SH * 0 + (0.14 * H / SH) * (1 - 0.6 * api.clamp((p - 0.5) / 0.04));
        cable.style.transform = 'scaleY(' + Math.max(0.01, lc).toFixed(4) + ')' + (e >= 2 ? ' rotate(' + (Math.sin(p * 260) * 7 * (1 - api.clamp((p - 0.5) / 0.1))).toFixed(1) + 'deg)' : '');
        var q = (p - 0.58) / 0.1, g = SH * 0.11;
        for (var i = 0; i < deb.length; i++) {
          if (q <= 0 || q >= 1) { deb[i].style.opacity = 0; continue; }
          deb[i].style.opacity = (1 - q).toFixed(2);
          deb[i].style.transform = 'translate3d(' + (D[i][0] * g * q).toFixed(1) + 'px,' + (-(D[i][1] * q - 3.1 * q * q) * g).toFixed(1) + 'px,0) rotate(' + (D[i][2] * q).toFixed(0) + 'deg)';
        }
        if (e !== etat) {
          etat = e;
          el.style.setProperty('--c', e ? 'var(--r)' : 'var(--a)');
          el.classList.toggle('ko', e >= 2);
        }
      }
    };
  });

  // Le bout du tunnel (4e version, 11/12/2026), tout en dessin. La 1re était laide et sa lumière blanche évoquait la mort ; la 2e
  // montrait une image au bout, qui se pixelisait en grossissant ; la 3e y mettait une ville et un œil rouge (Jonathan : « ça n'a rien
  // à voir, bizarre »). Ici, uniquement le tunnel, et rien au bout : un tunnel de machine, fait de voûtes en fil de fer reliées par
  // des nœuds comme un réseau, où des impulsions de données filent le long des parois. On avance en lisant, et au fond il n'y a pas
  // de lumière : le noir grandit et avale le tunnel, voûte après voûte. Des traits seulement, nets à toutes les tailles.
  // Traits adoucis d'un bon tiers le 11/12/2026 (Jonathan : « ça perturbe trop la lecture »).
  M.register('tunnel', function (s, api) {
    var N = 14, arcs = '', i, ARC = 'M-1,1 L-1,-0.15 A1,1 0 0 1 1,-0.15 L1,1 Z';
    var Q = [[-1, 1], [1, 1], [-1, -0.15], [1, -0.15], [-0.71, -0.86], [0.71, -0.86], [0, -1.15]], fuites = '', flux = '', noeuds = '';
    Q.forEach(function (q, n) {
      var L = ' x1="0" y1="0" x2="' + (q[0] * 60) + '" y2="' + (q[1] * 60) + '" vector-effect="non-scaling-stroke" style="stroke:var(--a)"';
      fuites += '<line' + L + ' stroke-width="1" stroke-opacity=".06"/>';
      flux += '<line class="fx"' + L + ' stroke-width="1.6" stroke-linecap="round" stroke-opacity=".3" stroke-dasharray="' + (16 + n * 3) + ' ' + (130 + n * 37) + '"/>';
      // un nœud là où chaque ligne de fuite croise la voûte : trait de longueur nulle à bout rond, donc un point de taille fixe à l'écran
      // (un cercle grossirait avec la voûte et finirait en grosse pastille au premier plan)
      noeuds += '<path d="M' + q[0] + ',' + q[1] + ' l0.0001,0" fill="none" stroke-width="4" stroke-linecap="round" stroke-opacity=".4" vector-effect="non-scaling-stroke" style="stroke:var(--a)"/>';
    });
    for (i = 0; i < N; i++) arcs += '<g class="v"><path d="' + ARC + '" fill="none" stroke-width="1.2" stroke-opacity=".18" vector-effect="non-scaling-stroke" style="stroke:var(--a)"/>' + noeuds + '</g>';
    var el = api.h('<div class="phm-tn" style="left:0;top:0;width:100%;height:100%;--o:1">' +
      '<svg viewBox="-10 -10 20 20" preserveAspectRatio="xMidYMid slice" style="position:absolute;left:0;top:4%;width:100%;height:100%;overflow:visible">' + fuites + flux + arcs +
      // le fond : la même voûte, pleine, de la couleur de la page ; elle grandit et recouvre tout ce qui est derrière elle
      '<g class="ex"><path d="' + ARC + '" style="fill:var(--b,#0f0f0f)"/><path d="' + ARC + '" fill="none" stroke-width="1" stroke-opacity=".22" vector-effect="non-scaling-stroke" style="stroke:var(--a)"/></g></svg></div>');
    var A = el.querySelectorAll('.v'), F = el.querySelectorAll('.fx'), ex = el.querySelector('.ex'), clair = null;
    return {
      solo: el,
      panel: false,   // pas de voile derrière le texte : sur téléphone il couvrait tout l'écran et cachait le tunnel ; les traits sont fins, le texte reste lisible
      update: function (p) {
        // mode clair : le site peint chaque paragraphe en blanc opaque ; on rend ceux du passage translucides, sinon le tunnel ne se voit qu'entre les lignes
        var wm = d.documentElement.classList.contains('white-mode'); if (wm !== clair) { clair = wm; api.over(wm); }
        var ph = (p * 4) % 1, e = p * p * (3 - 2 * p), k, j;
        for (j = 0; j < A.length; j++) {
          k = j + ph; // chaque voûte avance d'un rang puis laisse sa place : on marche vers le fond
          A[j].setAttribute('transform', 'scale(' + (0.42 * Math.pow(1.33, k)).toFixed(3) + ')');
          A[j].setAttribute('opacity', (api.clamp(k / 3) * api.clamp((N - k) / 4)).toFixed(3)); // brume au fond, fondu au bord
        }
        for (j = 0; j < F.length; j++) F[j].setAttribute('stroke-dashoffset', (-p * (1700 + j * 260)).toFixed(0)); // les données filent vers nous
        ex.setAttribute('transform', 'scale(' + (0.4 + 5.2 * e * e).toFixed(3) + ')');   // le noir gagne lentement, puis de plus en plus vite
      }
    };
  });

  // Le mot de la fin (11/12/2026, Jonathan : « déçu qu'il n'y ait pas un effet de mise en évidence sur le mot pour finir, sans
  // publicité ; autant se servir du motion pour attirer l'attention dessus, avec un bon seuil »). Quand le paragraphe arrive à hauteur
  // des yeux : un cadre vert se trace autour de lui, les mots donnés (words="…|…") s'allument et se soulignent l'un après l'autre,
  // puis un halo doux respire trois fois autour du lien. Le cadre est posé en absolu dans le paragraphe : aucune hauteur ajoutée, aucun saut de page.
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
    // « vous abonner » (12/12/2026, Jonathan) : un visiteur garde le choix (inscription gratuite ou offres payantes) ; un inscrit GRATUIT déjà
    // connecté arrive directement sur les offres payantes (#/portal/account/plans, comme « Débloquer le prompt »), sans quitter l'article.
    // Statut lu sur /members/api/member/ ; au moindre doute (pas connecté, erreur), le lien reste tel quel.
    if (lien && /#\/portal\/signup/.test(lien.getAttribute('href') || '')) {
      try {
        fetch('/members/api/member/', { credentials: 'same-origin' }).then(function (r) { return r.ok && r.status !== 204 ? r.json() : null; })
          .then(function (m) { if (m && m.email && m.paid === false) lien.setAttribute('href', '#/portal/account/plans'); }).catch(function () {});
      } catch (_) { /* lien inchangé */ }
    }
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

  // Mise en avant du dernier paragraphe (« j'ai peur ») : remplace l'effet focus du moteur pour cet article (11/12/2026).
  // Trois retours de Jonathan le même soir, d'où ces seuils :
  // 1. « l'encart de promo en bas n'apparaît pas » : le mot de la fin se rallume seul, un peu après le début de la mise en avant
  //    (le moteur le laissait estompé pendant que son cadre se traçait) ;
  // 2. « ça prend trop de scroll pour redonner de la luminosité » : la page se rallume quand le mot de la fin arrive au tiers haut
  //    de l'écran, ou quand le paragraphe mis en avant sort par le haut ;
  // 3. « il se met en évidence beaucoup trop tôt, on n'arrive pas à lire les deux paragraphes du dessus » : la mise en avant ne
  //    commence que quand le paragraphe est monté à 40 % de l'écran (FOCUS_DEBUT), donc quand ceux du dessus ont été lus.
  var FOCUS_DEBUT = 0.4;
  M.register('focus', function (s, api) {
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

  // L'étiquette d'un des trois scénarios de la conclusion : [motion scenario n=1 t="Le krach"] (styles .phm-scn plus haut).
  M.register('scenario', function (s, api) {
    var n = Math.max(1, Math.min(3, parseInt(s.o.n, 10) || 1)), t = String(s.o.t || '').slice(0, 40), el = s.els[0];
    if (!el) return {};
    el.classList.add('phm', 'phm-scn', 'n' + n);
    el.setAttribute('data-scn', 'Scénario ' + n + (t ? ' · ' + t : ''));
    var vu = -1;
    return {
      always: true,
      update: function (p, m) {
        var r = el.getBoundingClientRect(), k = Math.round(api.clamp((m.vh * 0.85 - r.top) / Math.max(1, r.height + m.vh * 0.25)) * 50) / 50;
        if (k === vu) return; vu = k; el.style.setProperty('--k', k);
      }
    };
  });

  // Trois scénarios, une seule arrivée (deux jusqu'au 12/12/2026) : la bulle éclate, on freine l'IA (12/12/2026, Jonathan : une vraie stagnation est impossible, seulement un frein décidé) ou elle tient ses promesses ; les trois
  // trajectoires se rejoignent.
  M.register('convergence', function (s, api) {
    var f = api.figure(166), tr = ' fill="none" stroke-width="3" stroke-linecap="round" pathLength="1" stroke-dasharray="1" stroke-dashoffset="1" style="stroke:var(--a)"/>';
    f.innerHTML = cap('Trois scénarios, une seule arrivée') +
      '<svg viewBox="0 0 600 130" preserveAspectRatio="none" style="position:absolute;left:0;top:34px;width:100%;height:120px">' +
      '<path d="M168,22 C340,22 380,65 520,65"' + tr + '<path d="M168,65 L520,65"' + tr + '<path d="M168,108 C340,108 380,65 520,65"' + tr + '</svg>' +
      '<div style="position:absolute;left:0;top:44px;width:27%"><b>La bulle éclate</b></div>' +
      '<div style="position:absolute;left:0;top:85px;width:27%"><b>On freine</b></div>' +
      '<div style="position:absolute;left:0;top:116px;width:27%"><b>L’IA tient ses promesses</b></div>' +
      '<i class="d" style="position:absolute;left:86.7%;top:94px;margin:-8px 0 0 -8px;border:8px solid var(--a);border-radius:50%;opacity:0;transition:opacity .3s ease"></i>' +
      '<div class="z" style="position:absolute;right:0;top:112px;white-space:nowrap;opacity:0;transition:opacity .4s ease"><b>La majorité perd</b></div>';
    var P = f.querySelectorAll('path'), dot = f.querySelector('.d'), z = f.querySelector('.z'), fin = null;
    return {
      update: function (p) {
        var t = api.clamp((p - 0.2) / 0.25), off = (1 - t).toFixed(3), now = t >= 1;
        for (var i = 0; i < P.length; i++) P[i].setAttribute('stroke-dashoffset', off);
        if (now !== fin) { fin = now; dot.style.opacity = now ? 1 : 0; dot.style.borderColor = 'var(--r)'; z.style.opacity = now ? 1 : 0; for (var j = 0; j < P.length; j++) P[j].style.stroke = now ? 'var(--r)' : 'var(--a)'; }
      }
    };
  });

  // ---------- Dessins du 11/12/2026 ----------
  // Rythme : rien ne bouge avant que la figure soit montée d'un bon quart d'écran (p > .25), le temps de finir le paragraphe au-dessus.
  // Jonathan : « pas assez de vraies animations, souvent ce ne sont que des chiffres sur le côté ; il manque des choses qui se
  // dessinent, qui apparaissent, à l'intérieur du texte ». Chaque figure illustre une phrase de l'article, avec ses mots à lui,
  // sans aucun chiffre qui n'y soit pas. Tout bouge par transform / opacity ou par le tracé d'un trait (pas de mise en page).
  function trait(d, c, extra) { return '<path class="dz" d="' + d + '" pathLength="1" stroke-dasharray="1" stroke-dashoffset="1" style="stroke:var(--' + c + ')"' + (extra || '') + '/>'; }

  // Des années contre dix secondes : la courbe d'apprentissage se trace lentement, puis un trait rouge monte d'un coup au même niveau.
  M.register('apprentissage', function (s, api) {
    var f = api.figure(172);
    f.innerHTML = cap('Écrire à ce niveau') +
      '<div style="position:absolute;right:0;top:20px;opacity:.7;text-align:right">un texte propre, structuré et sans faute</div>' +
      '<svg viewBox="0 0 600 120" preserveAspectRatio="none" style="position:absolute;left:0;top:34px;width:100%;height:112px;stroke-width:2.5">' +
      '<line x1="10" y1="12" x2="592" y2="12" stroke="currentColor" stroke-opacity=".3" stroke-dasharray="4 6" vector-effect="non-scaling-stroke"/>' +
      trait('M10,112 C150,111 190,94 262,86 S380,62 440,46 S540,16 588,12', 'a') + trait('M10,112 L26,12', 'r') + '</svg>' +
      '<i class="d" style="position:absolute;left:98%;top:45px;margin:-7px 0 0 -7px;border:7px solid var(--a);border-radius:50%;opacity:0;transition:opacity .3s ease"></i>' +
      '<div class="fd a" style="position:absolute;left:46%;top:112px;opacity:0"><b>Moi</b> · des années</div>' +
      '<div class="fd b" style="position:absolute;left:7%;top:62px;opacity:0;color:var(--r)"><b>N’importe qui</b> · dix secondes</div>' +
      '<div style="position:absolute;left:0;top:152px;opacity:.55">Le temps qu’il faut pour y arriver.</div>';
    var P = f.querySelectorAll('path'), la = f.querySelector('.a'), lb = f.querySelector('.b'), dot = f.querySelector('.d'), e1 = null, e2 = null;
    return {
      update: function (p) {
        var t1 = api.clamp((p - 0.28) / 0.24), t2 = api.clamp((p - 0.54) / 0.05);
        P[0].setAttribute('stroke-dashoffset', (1 - t1).toFixed(3)); P[1].setAttribute('stroke-dashoffset', (1 - t2).toFixed(3));
        if ((t1 > 0.45) !== e1) { e1 = t1 > 0.45; la.style.opacity = e1 ? 1 : 0; }
        if ((t1 >= 1) !== (dot.style.opacity === '1')) dot.style.opacity = t1 >= 1 ? 1 : 0;
        if ((t2 > 0.5) !== e2) { e2 = t2 > 0.5; lb.style.opacity = e2 ? 1 : 0; }
      }
    };
  });

  // Le tremplin vu de la foule : un premier saute et dépasse tout le monde, puis tous montent au même niveau, et plus personne ne dépasse.
  M.register('foule', function (s, api) {
    var f = api.figure(190), N = 13, PI = 3, h = cap('L’avantage') +
      '<div style="position:absolute;left:0;right:0;top:50px;border-top:1px dashed currentColor;opacity:.3"></div>' +
      '<div class="fd lv" style="position:absolute;right:0;top:32px;opacity:.75">au-dessus du lot</div>';
    for (var i = 0; i < N; i++) h += '<i class="pp" style="left:' + (4 + i * 7.66).toFixed(2) + '%;top:100px"><svg viewBox="0 0 18 40"><circle cx="9" cy="6" r="5"/><path d="M9,11 V25 M9,25 L4,38 M9,25 L14,38"/><path class="bb" d="M2,22 L9,15 L16,22"/><path class="bh" d="M2,8 L9,16 L16,8"/></svg></i>';
    f.innerHTML = h + '<div class="fd tx" style="position:absolute;left:0;right:0;top:152px">Seuls montent ceux qui sautent les premiers.</div>';
    var P = f.querySelectorAll('.pp'), lv = f.querySelector('.lv'), tx = f.querySelector('.tx'), fin = null;
    function ease(t) { return t * t * (3 - 2 * t); }
    return {
      update: function (p) {
        var tous = 0;
        for (var i = 0; i < N; i++) {
          var k = ease(api.clamp(i === PI ? (p - 0.26) / 0.1 : (p - 0.42 - ((i * 5) % N) * 0.008) / 0.1));
          P[i].style.transform = 'translate3d(0,' + (-52 * k).toFixed(1) + 'px,0)';
          P[i].classList.toggle('up', k > 0.4); if (k > 0.97) tous++;
        }
        var now = tous === N;
        if (now !== fin) {
          fin = now;
          lv.textContent = now ? 'le nouveau plancher' : 'au-dessus du lot';
          tx.textContent = now ? 'Un avantage auquel tout le monde accède cesse d’être un avantage.' : 'Seuls montent ceux qui sautent les premiers.';
        }
      }
    };
  });

  // Le mécanisme : le savoir-faire des métiers cités dans le paragraphe quitte ceux qui l'avaient et va se loger dans les modèles.
  // Mêmes métiers que la phrase de l'article (11/12/2026 : « experts Excel » était trop précis, liste allongée).
  M.register('aspiration', function (s, api) {
    var f = api.figure(256), L = ['vidéastes', 'rédacteurs', 'développeurs', 'graphistes', 'traducteurs', 'juristes', 'comptables', 'assistants'], h = cap('Où part le savoir-faire'), svg = '', i, k;
    // repère du schéma : 100 × 100 sur la zone située sous le titre (haut 30 px, hauteur 180 px)
    var Y = L.map(function (x, n) { return 8 + n * 12; }), C = L.map(function (x, n) { return [[35, Y[n]], [53, Y[n]], [52, 50], [70, 50]]; });
    L.forEach(function (x, n) {
      h += '<div class="lb" style="position:absolute;left:0;width:32%;text-align:right;top:' + (30 + Y[n] * 1.8 - 9) + 'px;white-space:nowrap">' + x + '</div>';
      svg += '<path d="M' + C[n][0] + ' C' + C[n][1] + ' ' + C[n][2] + ' ' + C[n][3] + '" fill="none" stroke-width="1" stroke-opacity=".3" vector-effect="non-scaling-stroke" style="stroke:var(--a)"/>';
    });
    h += '<svg viewBox="0 0 100 100" preserveAspectRatio="none" style="position:absolute;left:0;top:30px;width:100%;height:180px">' + svg + '</svg>' +
      '<div style="position:absolute;left:70%;right:0;top:84px;height:72px;box-sizing:border-box;border:2px solid var(--a);border-radius:4px;overflow:hidden">' +
      '<i class="nv" style="position:absolute;left:0;right:0;bottom:0;height:0;border-top:68px solid var(--a);opacity:.22;transform-origin:50% 100%;transform:scaleY(0)"></i>' +
      '<div style="position:absolute;left:0;right:0;top:26px;text-align:center"><b>LES MODÈLES</b></div></div>' +
      '<div class="fd z" style="position:absolute;left:0;right:0;top:216px;opacity:0">La valeur atterrit chez ceux qui possèdent ces modèles.</div>';
    for (i = 0; i < L.length * 3; i++) h += '<i class="pt"></i>';
    f.innerHTML = h;
    var pts = f.querySelectorAll('.pt'), lbs = f.querySelectorAll('.lb'), nv = f.querySelector('.nv'), z = f.querySelector('.z'), W = 0, fin = null;
    function bez(c, t, a) { var u = 1 - t; return u * u * u * c[0][a] + 3 * u * u * t * c[1][a] + 3 * u * t * t * c[2][a] + t * t * t * c[3][a]; }
    return {
      enter: function () { W = f.clientWidth; },
      update: function (p) {
        var t = api.clamp((p - 0.27) / 0.33), vivant = t > 0 && t < 1;
        if (!W) W = f.clientWidth;
        for (var n = 0; n < pts.length; n++) {
          var c = C[n % L.length], ph = (t * 4 + (n % L.length) * 0.19 + Math.floor(n / L.length) / 3) % 1;
          pts[n].style.opacity = vivant ? (ph < 0.12 ? ph / 0.12 : ph > 0.88 ? (1 - ph) / 0.12 : 1).toFixed(2) : 0;
          if (vivant) pts[n].style.transform = 'translate3d(' + (bez(c, ph, 0) / 100 * W).toFixed(1) + 'px,' + (30 + bez(c, ph, 1) * 1.8).toFixed(1) + 'px,0)';
        }
        for (k = 0; k < lbs.length; k++) lbs[k].style.opacity = (1 - 0.68 * api.clamp(t * 1.5 - k * 0.1)).toFixed(2);
        nv.style.transform = 'scaleY(' + t.toFixed(3) + ')';
        if ((t >= 1) !== fin) { fin = t >= 1; z.style.opacity = fin ? 1 : 0; }
      }
    };
  });

  // Un musicien, et la marée : sa barre verte au milieu, puis les morceaux artificiels qui poussent partout autour.
  M.register('maree', function (s, api) {
    var f = api.figure(186), N = 49, MID = 24, seed = 11, h = cap('Un musicien, et la marée') + '<div style="position:absolute;left:0;right:0;top:30px;height:96px;border-bottom:1px solid currentColor">', O = [], i;
    function rnd() { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }
    for (i = 0; i < N; i++) {
      var o = rnd(), hh = i === MID ? 46 : Math.round(34 + rnd() * 62);
      O.push(o);
      h += '<i class="br" style="left:' + (1 + i * 2).toFixed(1) + '%;height:' + hh + 'px' + (i === MID ? ';border-left-color:var(--a);transform:none' : '') + '"></i>';
    }
    f.innerHTML = h + '</div><div style="position:absolute;left:' + (1 + MID * 2) + '%;top:132px;transform:translateX(-50%);white-space:nowrap"><b>lui</b></div>' +
      '<div class="fd z" style="position:absolute;left:0;right:0;top:150px;opacity:0">Des dizaines de milliers de nouveaux morceaux artificiels par jour.</div>';
    var B = f.querySelectorAll('.br'), z = f.querySelector('.z'), fin = null;
    return {
      update: function (p) {
        var t = api.clamp((p - 0.27) / 0.31) * 1.22;
        for (var n = 0; n < N; n++) if (n !== MID) B[n].style.transform = 'scaleY(' + api.clamp((t - O[n]) / 0.2).toFixed(3) + ')';
        if ((t > 0.5) !== fin) { fin = t > 0.5; z.style.opacity = fin ? 1 : 0; }
      }
    };
  });

  // Ce que les machines nous prennent : un personnage se dessine ; la révolution industrielle barre ses muscles, l'IA barre sa tête.
  M.register('humain', function (s, api) {
    var f = api.figure(214);
    f.innerHTML = cap('Ce que la machine remplace') +
      '<svg viewBox="0 0 200 220" preserveAspectRatio="xMinYMin meet" style="position:absolute;left:0;top:34px;width:150px;height:165px;stroke-width:3.4">' +
      '<g class="tete">' + trait('M100,12 a22,22 0 1 0 0.01,0', 'a') + '</g>' +
      '<g class="corps">' + trait('M100,56 L100,132', 'a') + trait('M100,132 L74,200', 'a') + trait('M100,132 L126,200', 'a') + '</g>' +
      '<g class="bras">' + trait('M100,78 L62,100 L50,72', 'a') + trait('M100,78 L138,100 L150,72', 'a') + '</g>' +
      trait('M36,112 L164,62', 'r', ' data-x="b"') + trait('M70,56 L130,12', 'r', ' data-x="t"') + '</svg>' +
      '<div class="fd l1" style="position:absolute;left:168px;right:0;top:92px;opacity:0"><b>Révolution industrielle</b><br>elle a remplacé nos muscles</div>' +
      '<div class="fd l2" style="position:absolute;left:168px;right:0;top:40px;opacity:0"><b>Il nous restait notre tête.</b></div>' +
      '<div class="fd l3" style="position:absolute;left:168px;right:0;top:150px;opacity:0;color:var(--r)"><b>L’IA</b><br>celle-ci remplace notre tête</div>';
    var P = f.querySelectorAll('.tete path,.corps path,.bras path'), xb = f.querySelector('[data-x="b"]'), xt = f.querySelector('[data-x="t"]');
    var bras = f.querySelectorAll('.bras path'), tete = f.querySelector('.tete path'), l1 = f.querySelector('.l1'), l2 = f.querySelector('.l2'), l3 = f.querySelector('.l3'), a = null, b = null;
    return {
      update: function (p) {
        var t0 = api.clamp((p - 0.25) / 0.13), t1 = api.clamp((p - 0.41) / 0.07), t2 = api.clamp((p - 0.53) / 0.07), i;
        for (i = 0; i < P.length; i++) P[i].setAttribute('stroke-dashoffset', (1 - api.clamp(t0 * 1.6 - i * 0.1)).toFixed(3));
        xb.setAttribute('stroke-dashoffset', (1 - t1).toFixed(3)); xt.setAttribute('stroke-dashoffset', (1 - t2).toFixed(3));
        if ((t1 > 0.5) !== a) { a = t1 > 0.5; for (i = 0; i < bras.length; i++) { bras[i].style.stroke = a ? 'var(--r)' : 'var(--a)'; bras[i].style.opacity = a ? 0.45 : 1; } l1.style.opacity = a ? 1 : 0; l2.style.opacity = a ? 1 : 0; }
        if ((t2 > 0.5) !== b) { b = t2 > 0.5; tete.style.stroke = b ? 'var(--r)' : 'var(--a)'; tete.style.opacity = b ? 0.45 : 1; l3.style.opacity = b ? 1 : 0; if (a) l2.style.opacity = b ? 0.35 : 1; }
      }
    };
  });

  // Demander, pas faire : une demande se tape lettre par lettre, la réponse tombe toute faite.
  M.register('prompt', function (s, api) {
    var f = api.figure(208), Q = 'rédige-moi une super dissertation sur l’illettrisme', h = cap('Illettrisme 2.0') + '<div class="tm"><span style="color:var(--a)">&gt;</span> <span class="q"></span><i class="cu"></i>';
    [92, 100, 84, 97, 61].forEach(function (wd) { h += '<i class="ln" style="width:' + wd + '%"></i>'; });
    f.innerHTML = h + '<div class="fd z" style="margin-top:14px;opacity:0;color:var(--r)"><b>Appris à demander, pas à faire.</b></div></div>';
    var q = f.querySelector('.q'), ln = f.querySelectorAll('.ln'), z = f.querySelector('.z'), nq = -1, nl = -1;
    return {
      update: function (p) {
        var a = Math.round(api.clamp((p - 0.27) / 0.2) * Q.length), b = Math.round(api.clamp((p - 0.49) / 0.09) * (ln.length + 1));
        if (a !== nq) { nq = a; q.textContent = Q.slice(0, a); }
        if (b !== nl) { nl = b; for (var i = 0; i < ln.length; i++) ln[i].classList.toggle('on', i < b); z.style.opacity = b > ln.length ? 1 : 0; }
      }
    };
  });

  // Cinq images par semaine, puis cinquante : la grille se remplit.
  M.register('grille', function (s, api) {
    var f = api.figure(206), h = cap('Images par semaine'), i;
    for (i = 0; i < 50; i++) h += '<i class="cl' + (i < 5 ? ' on' : ' ia') + '" style="left:' + ((i % 10) * 10.2) + '%;top:' + (30 + Math.floor(i / 10) * 28) + 'px"></i>';
    f.innerHTML = h + '<div style="position:absolute;left:0;right:0;top:176px"><b class="n" style="font-size:16px">5</b> <span class="w">· l’artiste seul</span></div>';
    var C = f.querySelectorAll('.cl'), n = f.querySelector('.n'), wd = f.querySelector('.w'), vu = 5;
    return {
      update: function (p) {
        // Jonathan (11/12/2026) : « elle se déclenche trop vite, on n'est pas encore dessus ». Elle attend que la grille soit au milieu de l'écran.
        var k = 5 + Math.round(api.clamp((p - 0.38) / 0.22) * 45);
        if (k === vu) return;
        for (var j = 5; j < 50; j++) C[j].classList.toggle('on', j < k);
        vu = k; n.textContent = k; wd.textContent = k > 5 ? '· avec l’IA, la main toujours à la pâte' : '· l’artiste seul';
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
