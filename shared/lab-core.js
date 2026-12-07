/* Posthumain — briques communes des labs (shared/lab-core.js), 22/10/2026.
   Writinglab et Videolab partagent ici tout ce qui ne dépend pas de leur métier : échappement et liens sûrs, jeton du membre
   Ghost, appels aux fonctions Supabase, boutons « occupés » (anti double-clic), fenêtre de confirmation, toasts, mode
   clair/sombre, défilement conservé, retour sur l'onglet, et la porte de couloir qui mène d'un lab à l'autre.
   Une amélioration faite ici profite aux deux labs.

   Comment il arrive dans la page : le webhook n8n de chaque lab renvoie son application en la faisant précéder de ce
   fichier, lu sur la branche main (aucune exécution n8n de plus, toujours à jour, pas de version à épingler).
   Les styles sont fournis en morceaux (PHLab.cssParts) que chaque lab insère à leur place dans sa propre feuille : ils
   passent ainsi par sa feuille claire dérivée (PHTheme.deriverClair) comme le reste.

   API (window.PHLab) :
     esc(s), url(u)                         échappement HTML ; lien http(s) seulement, sinon « # »
     jeton() / jetonPerime()                jeton du membre Ghost, gardé 2 min (une requête de moins par appel)
     supa(url, body)                        appel d'une fonction Supabase ; ne rejette jamais ({ ok:false, why } en cas de coupure)
     occupe(opts)                           boutons qui travaillent : roue, aria-busy, désactivés, barre en haut du lab
     confirmer(root, msg, opts)             fenêtre de confirmation (Promise<boolean>) ; Échap = annuler, Entrée = valider
     toast(root, texte, mauvais)            message en bas d'écran
     theme(opts)                            mode clair/sombre du lab, branché sur shared/theme-mode.js
     lireDefilement / remettreDefilement    garder le défilement horizontal (plan, tableaux) d'un rendu à l'autre
     auRetour(fn, delai)                    relecture au retour sur l'onglet, seulement si la page n'a rien reçu depuis « delai »
     porteSVG(opts)                         flèche de couloir façon RPG (lien vers l'autre lab), à placer dans le plan SVG
     infobulle(opts)                        infobulle des éléments data-tip="titre|ligne|ligne" (data-tip-act : la ligne d'action)
     dictee(opts)                           dictée vocale dans un champ (texte provisoire gardé à l'arrêt, erreurs claires,
                                            mise en forme facultative avec champ grisé pendant ce temps)
     cssParts(R, pal)                       styles partagés : { occupe, confirmer, toast, porte, tip }
     premium(R, pal)                        habillage premium commun (04/12/2026) : { css, clair } ; charge les polices */
(function () {
  'use strict';
  var L = window.PHLab = window.PHLab || {};
  if (L.core) return;
  L.core = 1;

  // ---------- texte et liens ----------
  L.esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  // liens venus des données (sources trouvées par l'IA, mails…) : http(s) seulement, jamais « javascript: »
  L.url = function (u) { u = String(u || '').trim(); return /^https?:\/\//i.test(u) ? L.esc(u) : '#'; };

  // ---------- jeton du membre Ghost (partagé avec shared/lab-boot.js s'il l'a déjà défini) ----------
  if (!L.jeton) {
    var J = { t: '', at: 0, p: null };
    L.jeton = function () {
      if (J.t && Date.now() - J.at < 120000) return Promise.resolve(J.t);
      if (J.p) return J.p;
      J.p = fetch('/members/api/session', { credentials: 'same-origin' }).then(function (r) { return r.ok ? r.text() : ''; })
        .then(function (t) { J.p = null; if (t) { J.t = t; J.at = Date.now(); } return t; }, function () { J.p = null; return ''; });
      return J.p;
    };
    L.jetonPerime = function () { J.at = 0; };
  }

  // ---------- fonctions Supabase ----------
  // une coupure réseau revient comme { ok:false } : chaque appelant affiche son message au lieu de rester muet
  L.supa = function (url, body) {
    return L.jeton().then(function (t) {
      body = body || {}; body.token = t;
      return fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then(function (r) {
        if (r.status === 401) L.jetonPerime(); // jeton expiré : on en redemande un au prochain appel
        return r.json().catch(function () { return { ok: false, why: 'réponse illisible (' + r.status + ')' }; });
      });
    }).then(function (r) { return r; }, function () { return { ok: false, why: 'connexion perdue, réessayez' }; });
  };

  // ---------- boutons « occupés » ----------
  // opts : root() → racine du lab ; sel : éléments suivis ; cle(el) → clé d'un élément ; classe : classe de chargement de la
  // racine (barre en haut) ; desactiver : désactiver les <button> occupés (sauf data-off).
  // Repris du Videolab (meilleur) : un garde en phase de capture refuse tout clic sur un élément encore occupé (même s'il a été
  // redessiné entre-temps), et tant qu'un appel est en cours, les éléments redessinés (panneau, fiche…) retrouvent leur roue.
  L.occupe = function (opts) {
    var pend = {}, nVis = 0, nCles = 0, garde = false, obs = null;
    function brancher() {
      var r = opts.root(); if (!r) return;
      if (!garde) {
        garde = true;
        r.addEventListener('click', function (e) {
          var n = e.target && e.target.closest && e.target.closest(opts.sel);
          if (n && n.classList.contains('ld')) { e.stopPropagation(); e.preventDefault(); } // déjà en cours : pas de double clic
        }, true);
      }
      if (!obs && window.MutationObserver) {
        obs = new MutationObserver(function () { if (nCles) peindre(); });
        obs.observe(r, { childList: true, subtree: true });
      }
    }
    function peindre() {
      var r = opts.root(); if (!r) return;
      if (opts.classe) r.classList.toggle(opts.classe, nVis > 0);
      var ns = r.querySelectorAll(opts.sel);
      for (var k = 0; k < ns.length; k++) {
        var b = ns[k], on = !!pend[opts.cle(b)];
        if (on) { b.classList.add('ld'); if (opts.desactiver && b.tagName === 'BUTTON') b.disabled = true; b.setAttribute('aria-busy', 'true'); }
        else if (b.classList.contains('ld')) { b.classList.remove('ld'); b.removeAttribute('aria-busy'); if (opts.desactiver && b.tagName === 'BUTTON' && !b.hasAttribute('data-off')) b.disabled = false; }
      }
    }
    return {
      debut: function (cle, visible) { brancher(); if (cle) { pend[cle] = (pend[cle] || 0) + 1; nCles++; } if (visible) nVis++; peindre(); },
      fin: function (cle, visible) { if (cle) { nCles--; if (!--pend[cle]) delete pend[cle]; } if (visible) nVis--; peindre(); },
      peindre: peindre,
      enCours: function () { return nVis > 0; }
    };
  };

  // ---------- fenêtre de confirmation ----------
  // msg : « Titre\n\nDétail ». opts.ok : libellé du bouton (sinon deviné : Envoyer, Insérer, Lancer, Préparer, Archiver, Confirmer) ;
  // opts.danger : forcer l'alerte rouge (sinon devinée : archiver, abandonner, ne plus, supprimer).
  L.confirmer = function (root, msg, opts) {
    opts = opts || {};
    return new Promise(function (resolve) {
      var parts = String(msg).split('\n\n'), titre = parts.shift(), detail = parts.join('\n\n');
      var danger = opts.danger != null ? !!opts.danger : /archiv|abandon|ne plus|supprim/i.test(titre);
      var ok = opts.ok || (/^Envoyer/i.test(titre) ? 'Envoyer' : /^Insérer/i.test(titre) ? 'Insérer' : /^Lancer/i.test(titre) ? 'Lancer' : /^Préparer/i.test(titre) ? 'Préparer' : /archiv/i.test(titre) ? 'Archiver' : 'Confirmer');
      L.masquerInfobulles();
      var bg = document.createElement('div'); bg.className = 'cfm-bg';
      bg.innerHTML = '<div class="cfm' + (danger ? ' danger' : '') + '" role="dialog" aria-modal="true"><div class="cfm-ic">' + (danger ? '⚠️' : '✅') + '</div><div class="cfm-t">' + L.esc(titre) + '</div>' + (detail ? '<div class="cfm-d">' + L.esc(detail).replace(/\n/g, '<br>') + '</div>' : '') +
        '<div class="cfm-a"><button type="button" class="btn" data-cfm="0">Annuler</button><button type="button" class="btn ' + (danger ? 'red' : 'go') + '" data-cfm="1">' + L.esc(ok) + '</button></div></div>';
      var fin = function (v) { document.removeEventListener('keydown', kd, true); bg.classList.remove('on'); setTimeout(function () { if (bg.parentNode) bg.parentNode.removeChild(bg); }, 180); resolve(v); };
      var kd = function (e) { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); fin(false); } else if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); fin(true); } };
      bg.addEventListener('click', function (e) { var b = e.target.closest('[data-cfm]'); if (b) { e.stopPropagation(); fin(b.getAttribute('data-cfm') === '1'); } else if (e.target === bg) fin(false); });
      document.addEventListener('keydown', kd, true);
      root.appendChild(bg); requestAnimationFrame(function () { bg.classList.add('on'); var b = bg.querySelector('[data-cfm="1"]'); if (b) b.focus(); });
    });
  };

  // ---------- toasts ----------
  L.toast = function (root, t, bad) {
    if (!root) return;
    var el = root.querySelector('.toast');
    if (!el) { el = document.createElement('div'); el.className = 'toast'; el.setAttribute('role', 'status'); el.setAttribute('aria-live', 'polite'); root.appendChild(el); }
    el.textContent = t; el.className = 'toast on' + (bad ? ' bad' : '');
    clearTimeout(el._phlT); el._phlT = setTimeout(function () { el.className = 'toast' + (bad ? ' bad' : ''); }, bad ? 6000 : 3500);
  };

  // ---------- mode clair / sombre ----------
  // Même réglage que tout posthumain.com (cookie tlj_theme, piloté par shared/theme-mode.js). opts : root() ; classe (ex.
  // « wl-clair ») ; feuille : id de la feuille claire dérivée ; change() : appelé quand le mode change (repeindre la barre…).
  L.theme = function (opts) {
    function clair() {
      if (window.PHTheme) return PHTheme.get() === 'light';
      try { return /(?:^|;\s*)tlj_theme=white/.test(document.cookie); } catch (e) { return false; }
    }
    function dispo() { return !!document.getElementById(opts.feuille); }
    function appliquer() { var r = opts.root(); if (r) r.classList.toggle(opts.classe, clair() && dispo()); }
    function basculer() {
      if (window.PHTheme) PHTheme.toggle();
      else { try { document.cookie = 'tlj_theme=' + (clair() ? 'dark' : 'white') + '; path=/; max-age=31536000; SameSite=Strict'; } catch (e) { /* cookies bloqués */ } }
      appliquer(); try { if (opts.change) opts.change(); } catch (e) { /* rien */ }
    }
    function brancher() { appliquer(); if (window.PHTheme) PHTheme.onChange(function () { appliquer(); try { if (opts.change) opts.change(); } catch (e) { /* rien */ } }); }
    return { clair: clair, dispo: dispo, appliquer: appliquer, basculer: basculer, brancher: brancher };
  };

  // ---------- défilement ----------
  L.lireDefilement = function (w, sels) { var o = {}; (sels || []).forEach(function (q) { var e = w.querySelector(q); if (e) o[q] = e.scrollLeft; }); return o; };
  L.remettreDefilement = function (w, o) { Object.keys(o || {}).forEach(function (q) { var e = w.querySelector(q); if (e && o[q]) e.scrollLeft = o[q]; }); };

  // ---------- retour sur l'onglet ----------
  // fn() n'est appelée au retour sur l'onglet que si derniere() (date du dernier chargement, en ms) a plus de « delai » ms :
  // chaque relecture coûte une exécution n8n.
  L.auRetour = function (fn, derniere, delai) {
    document.addEventListener('visibilitychange', function () { if (!document.hidden && Date.now() - (derniere() || 0) > delai) fn(); });
  };

  // ---------- porte de couloir (navigation d'un lab à l'autre, façon RPG) ----------
  // opts : x, y (pointe de la flèche, dans les coordonnées du plan), dir ('droite' | 'gauche'), href, titre (« Aller au Videolab »),
  // sous (petite ligne), taille (échelle). Un vrai lien <a> dans le SVG : clic, Entrée au clavier, clic molette.
  L.porteSVG = function (o) {
    // dessinée autour de la pointe (0,0) puis placée et mise à l'échelle du plan (taille : 1 = plan d'environ 1600 de large)
    var g = o.dir === 'gauche' ? -1 : 1, k = o.taille || 1;
    var fl = 'M' + (-g * 46) + ' -13 L' + (-g * 18) + ' -13 L' + (-g * 18) + ' -24 L0 0 L' + (-g * 18) + ' 24 L' + (-g * 18) + ' 13 L' + (-g * 46) + ' 13 Z';
    var tx = -g * 58, anc = g > 0 ? 'end' : 'start';
    return '<a class="phl-porte" href="' + L.esc(o.href) + '" aria-label="' + L.esc(o.titre) + '"><title>' + L.esc(o.titre) + '</title>' +
      '<g transform="translate(' + o.x + ' ' + o.y + ') scale(' + k + ')">' +
      '<rect class="phl-porte-zone" x="' + (g > 0 ? -250 : -10) + '" y="-30" width="260" height="60" rx="10"/>' +
      '<g class="phl-porte-fl"><path class="phl-porte-halo" d="' + fl + '"/><path class="phl-porte-f" d="' + fl + '"/></g>' +
      '<text class="phl-porte-t" x="' + tx + '" y="1" text-anchor="' + anc + '">' + L.esc(o.titre) + '</text>' +
      (o.sous ? '<text class="phl-porte-s" x="' + tx + '" y="16" text-anchor="' + anc + '">' + L.esc(o.sous) + '</text>' : '') + '</g></a>';
  };

  // ---------- infobulle ----------
  // Éléments data-tip="titre|ligne|ligne" (+ data-tip-act : ligne d'action en vert). Placée près de la souris sans sortir de l'écran.
  // opts : root() ; defaut : ligne d'action par défaut ; bloque() facultatif (true = pas d'infobulle). Retourne { suivre(e), masquer() }
  // à brancher sur mousemove / mouseleave.
  // 23/10/2026 : une infobulle ne reste jamais collée ni au-dessus d'une fenêtre.
  //  - Elle disparaît au toucher, au défilement, à Échap et à chaque clic (le clic ouvre souvent une fenêtre) ; après un toucher
  //    (souris émulée par l'écran tactile), elle s'efface seule au bout de 2 s.
  //  - Elle ne s'affiche pas tant qu'une fenêtre modale ([aria-modal="true"]) est ouverte, sauf sur un élément de cette fenêtre.
  //  - Empilement : l'infobulle passe AU-DESSUS de tout (tipZ, 2147483100) : comme elle n'apparaît que sur un élément de la
  //    fenêtre ouverte (jamais derrière une fenêtre), elle doit être lisible devant le voile flouté de cette fenêtre.
  L.masquerInfobulles = function () { var l = document.querySelectorAll('.tip.on'); for (var i = 0; i < l.length; i++) l[i].classList.remove('on'); };
  L.infobulle = function (opts) {
    var tactile = 0, minuteur = null;
    function masquer() { clearTimeout(minuteur); var r = opts.root(), t = r && r.querySelector('.tip'); if (t) t.classList.remove('on'); }
    function fenetreSans(el) {
      var r = opts.root(), l = r ? r.querySelectorAll('[aria-modal="true"]') : [];
      for (var i = 0; i < l.length; i++) if (l[i].getClientRects().length && !l[i].contains(el)) return true;
      return false;
    }
    document.addEventListener('touchstart', function () { tactile = Date.now(); masquer(); }, { capture: true, passive: true });
    window.addEventListener('scroll', masquer, { capture: true, passive: true });
    document.addEventListener('click', masquer, true);
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') masquer(); }, true);
    function suivre(e) {
      var r = opts.root(); if (!r) return;
      var el = e.target && e.target.closest && e.target.closest('[data-tip]'), t = r.querySelector('.tip');
      if (!el || (opts.bloque && opts.bloque()) || fenetreSans(el)) { if (t) t.classList.remove('on'); return; }
      if (!t) { t = document.createElement('div'); t.className = 'tip'; r.appendChild(t); }
      var parts = String(el.getAttribute('data-tip')).split('|');
      var html = '<b>' + L.esc(parts[0]) + '</b>' + parts.slice(1).filter(Boolean).map(function (x) { return '<span>' + L.esc(x) + '</span>'; }).join('') + '<span class="go" style="margin-top:4px">' + (el.getAttribute('data-tip-act') || opts.defaut || '') + '</span>';
      if (t.innerHTML !== html) t.innerHTML = html;
      var w = t.offsetWidth || 260, h = t.offsetHeight || 80, x = e.clientX + 16, y = e.clientY + 16;
      if (x + w > window.innerWidth - 8) x = e.clientX - w - 16;
      if (y + h > window.innerHeight - 8) y = e.clientY - h - 16;
      t.style.left = Math.max(8, x) + 'px'; t.style.top = Math.max(8, y) + 'px'; t.classList.add('on');
      clearTimeout(minuteur); if (Date.now() - tactile < 1500) minuteur = setTimeout(masquer, 2000);
    }
    return { suivre: suivre, masquer: masquer };
  };

  // ---------- dictée vocale ----------
  // Reprise du Writinglab (la plus complète) : à l'arrêt, le dernier morceau encore « provisoire » est gardé (sinon les derniers
  // mots se perdent), le champ se grise tout de suite, erreurs de micro expliquées, puis mise en forme facultative (ex. Claude
  // Haiku) avec un garde de 12 s ; en cas d'échec, le texte brut reste. Rien ne part tout seul : on relit puis on envoie.
  // opts : champ() → <textarea> ; lang() ; brouillon(txt) : garder le brouillon ; etat(on) : la dictée démarre / s'arrête ;
  // verrou(on) : griser le champ pendant la mise en forme ; toast(t, mauvais) ; miseEnForme(dit) → Promise<texte|''> (facultatif) ;
  // formaterActif() → faux pour sauter la mise en forme (réglage).
  L.dictee = function (o) {
    var SR = window.SpeechRecognition || window.webkitSpeechRecognition || null;
    var st = { rec: null, actif: false, mef: false, garde: null };
    var dire = function (t, bad) { if (o.toast) o.toast(t, bad); };
    function verrou(on) { st.mef = on; if (o.verrou) o.verrou(on); }
    function etat(on) { st.actif = on; if (o.etat) o.etat(on); }
    function formater(base, dit) {
      verrou(true);
      var fin = function (txt) {
        verrou(false);
        var el = o.champ(); if (!el) return;
        if (txt) { el.value = (base + txt).replace(/^\s+/, ''); if (o.brouillon) o.brouillon(el.value); }
        el.focus(); el.setSelectionRange(el.value.length, el.value.length);
      };
      var garde = setTimeout(function () { fin(''); }, 12000); // jamais plus de 12 s de champ bloqué
      Promise.resolve().then(function () { return o.miseEnForme(dit); }).then(function (t) { clearTimeout(garde); if (st.mef) fin(t || ''); }, function () { clearTimeout(garde); if (st.mef) fin(''); });
    }
    function demarrer() {
      if (!SR) { dire('La dictée n’est pas disponible dans ce navigateur.', true); return; }
      var ta = o.champ(); if (!ta) return;
      var base = ta.value ? ta.value.replace(/\s*$/, ' ') : '', fini = '', enCours = '', fait = false;
      var rec = new SR(); rec.lang = (o.lang && o.lang()) || 'fr-FR'; rec.continuous = true; rec.interimResults = true;
      rec.onresult = function (ev) {
        var interim = '';
        if (fait) return;
        for (var i = ev.resultIndex; i < ev.results.length; i++) { var t = ev.results[i][0].transcript; if (ev.results[i].isFinal) fini += t; else interim += t; }
        enCours = interim;
        var txt = (base + fini + interim).replace(/^\s+/, '');
        var el = o.champ(); if (el) { el.value = txt; el.scrollTop = el.scrollHeight; }
        if (o.brouillon) o.brouillon((base + fini).replace(/^\s+/, ''));
      };
      rec.onerror = function (ev) { if (ev.error === 'not-allowed' || ev.error === 'service-not-allowed') dire('Autorisez le micro pour posthumain.com dans le navigateur.', true); else if (ev.error !== 'no-speech' && ev.error !== 'aborted') dire('Dictée interrompue (' + ev.error + ').', true); };
      var terminer = function () {
        if (fait) return; fait = true; clearTimeout(st.garde);
        st.rec = null; etat(false);
        var dit = (fini + ' ' + enCours).replace(/\s+/g, ' ').trim();
        var el = o.champ();
        if (el) { el.value = (base + dit).replace(/^\s+/, ''); if (o.brouillon) o.brouillon(el.value); }
        if (dit && o.miseEnForme && (!o.formaterActif || o.formaterActif())) formater(base, dit); else { verrou(false); if (el) el.focus(); }
      };
      rec.onend = terminer;
      rec.terminer = terminer;
      try { rec.start(); } catch (e) { dire('Impossible de lancer la dictée.', true); return; }
      st.rec = rec; etat(true);
    }
    // arrêt : le champ se grise TOUT DE SUITE, puis le texte part dès que le navigateur rend la main (au plus 1,2 s d'attente)
    function arreter() {
      var rec = st.rec; etat(false);
      if (rec) { verrou(true); try { rec.stop(); } catch (e) {} st.garde = setTimeout(function () { try { rec.abort(); } catch (e) {} if (rec.terminer) rec.terminer(); }, 1200); }
    }
    return { dispo: !!SR, demarrer: demarrer, arreter: arreter, basculer: function () { if (st.actif) arreter(); else demarrer(); },
      actif: function () { return st.actif; }, enMiseEnForme: function () { return st.mef; } };
  };

  // ---------- styles partagés ----------
  // R : racine du lab (« #wl ») ; pal : couleurs du lab. Chaque morceau est inséré à sa place dans la feuille du lab, ce qui
  // garde l'ordre des règles (et donc le rendu) exactement identique, et le fait passer par sa feuille claire dérivée.
  /* Habillage « premium » commun des labs (04/12/2026, demande de Jonathan : une interface plus pro, moins « faite par Claude
     Code »). Une couche de style posée PAR-DESSUS la feuille du lab : elle ne touche ni au HTML ni au code, seulement à l'aspect
     (barre du haut, menu, boutons, champs, panneaux, fiches, fenêtres, messages). Préfixe « R:not(#phx) » : assez fort pour passer
     devant les anciennes règles et les styles du thème Ghost qui fuyaient (titres en Fira Mono 25 px, boutons verts carrés),
     dans les deux modes. Couleurs en variables CSS : la feuille claire dérivée les ignore, la version claire est donnée à part.
     Utilisation : var P = PHL.premium('#wl', { acc, accRgb, clair: 'wl-clair' }) ; P.css à la fin de la feuille sombre,
     P.clair à la fin de la feuille claire. Le Videolab pourra l'adopter de la même façon. */
  L.polices = function () {
    try {
      if (document.getElementById('phl-polices')) return;
      var l = document.createElement('link'); l.id = 'phl-polices'; l.rel = 'stylesheet';
      l.href = 'https://fonts.googleapis.com/css2?family=Inter:opsz,wght@14..32,400..800&family=JetBrains+Mono:wght@500..800&family=Newsreader:opsz,wght@6..72,400..700&display=swap';
      document.head.appendChild(l);
    } catch (e) { /* polices de secours */ }
  };
  L.premium = function (R, p) {
    p = p || {};
    var P = R + ':not(#phx)', PC = R + '.' + (p.clair || 'clair') + ':not(#phx)';
    var acc = p.acc || '#00ff77', rgb = p.accRgb || '0,255,119';
    var SOMBRE = [
      "§{--x-bg0:#07080a;--x-bg1:#0c0e11;--x-bg2:#111317;--x-bg3:#171a1f;--x-field:#0b0d10;--x-s1:rgba(255,255,255,.028);--x-s2:rgba(255,255,255,.05);--x-s3:rgba(255,255,255,.085);--x-l1:rgba(255,255,255,.065);--x-l2:rgba(255,255,255,.11);--x-l3:rgba(255,255,255,.2);--x-tx:#eceef1;--x-tx2:rgba(236,238,241,.68);--x-tx3:rgba(236,238,241,.44);--x-acc:@A;--x-accs:rgba(@R,.12);--x-accl:rgba(@R,.42);--x-acct:#c6ffe0;--x-accon:#03140a;--x-amb:#ffbe5c;--x-ambs:rgba(255,190,92,.1);--x-ambl:rgba(255,190,92,.32);--x-ambt:#ffd99c;--x-red:#ff5f73;--x-reds:rgba(255,95,115,.1);--x-redl:rgba(255,95,115,.34);--x-redt:#ffadb8;--x-glass:rgba(10,11,14,.72);--x-hi:inset 0 1px 0 rgba(255,255,255,.055);--x-sh1:inset 0 1px 0 rgba(255,255,255,.04),0 1px 2px rgba(0,0,0,.45);--x-sh2:inset 0 1px 0 rgba(255,255,255,.05),0 18px 40px -16px rgba(0,0,0,.75),0 2px 6px rgba(0,0,0,.35);--x-sh3:0 0 0 1px rgba(255,255,255,.06),0 50px 120px -30px rgba(0,0,0,.85),0 20px 40px -20px rgba(0,0,0,.6);--x-glow:0 0 0 1px rgba(@R,.55),0 10px 28px -8px rgba(@R,.55),inset 0 1px 0 rgba(255,255,255,.4);--x-aur1:rgba(@R,.085);--x-aur2:rgba(110,130,255,.07);--x-veil:rgba(3,4,6,.6);--x-font:'Inter',ui-sans-serif,system-ui,-apple-system,'Segoe UI',sans-serif;--x-mono:'JetBrains Mono',ui-monospace,Menlo,Consolas,monospace;--x-serif:'Newsreader',Georgia,'Iowan Old Style',serif;--x-ease:cubic-bezier(.2,.8,.2,1)}",
      "§{background:radial-gradient(900px 520px at 8% -12%,var(--x-aur1),transparent 62%) fixed,radial-gradient(900px 640px at 100% -10%,var(--x-aur2),transparent 60%) fixed,var(--x-bg0)!important;color:var(--x-tx)!important;font-family:var(--x-font)!important;font-feature-settings:'cv11','ss01','ss03','tnum' 0;-webkit-font-smoothing:antialiased;-moz-osx-font-smoothing:grayscale;letter-spacing:-.006em}",
      "§ ::selection{background:rgba(@R,.28)}",
      "§ ::-webkit-scrollbar{width:11px;height:11px}§ ::-webkit-scrollbar-track{background:transparent}§ ::-webkit-scrollbar-thumb{background:var(--x-s3);border-radius:99px;border:3px solid transparent;background-clip:padding-box}§ ::-webkit-scrollbar-thumb:hover{background:var(--x-l3);background-clip:padding-box;border:3px solid transparent}",
      "§ a{color:var(--x-acct)}",
      "§ .top{background:var(--x-glass)!important;backdrop-filter:saturate(1.7) blur(20px)!important;-webkit-backdrop-filter:saturate(1.7) blur(20px)!important;border-bottom:1px solid var(--x-l1)!important;padding:11px 22px!important;gap:16px!important}",
      "§ .logo{font-family:var(--x-mono)!important;font-size:14px!important;letter-spacing:.28em!important;font-weight:800!important;background:linear-gradient(92deg,var(--x-acc) 0%,#8dffc6 55%,#e6fff2 100%);-webkit-background-clip:text;background-clip:text;color:transparent!important;-webkit-text-fill-color:transparent;text-shadow:none!important;filter:drop-shadow(0 0 14px rgba(@R,.28))}",
      "§ .logo small{-webkit-text-fill-color:var(--x-tx3);color:var(--x-tx3)!important;font-family:var(--x-font)!important;letter-spacing:.01em!important;font-weight:500!important;font-size:11.5px!important;margin-top:2px;filter:none}",
      "§ .clock{font-family:var(--x-mono)!important;font-size:17px!important;font-weight:600!important;color:var(--x-tx)!important;font-variant-numeric:tabular-nums;padding:5px 10px;border-radius:10px;background:var(--x-s1);border:1px solid var(--x-l1)}",
      "§ .chip{background:var(--x-s1)!important;border:1px solid var(--x-l1)!important;color:var(--x-tx2)!important;padding:6px 12px!important;font-size:12.5px!important;font-weight:500!important;transition:background .15s,border-color .15s,color .15s,transform .1s!important;box-shadow:var(--x-hi)}",
      "§ .chip:hover{background:var(--x-s2)!important;border-color:var(--x-l2)!important;color:var(--x-tx)!important}§ .chip:active{transform:scale(.97)}",
      "§ .chip.art{background:var(--x-ambs)!important;border-color:var(--x-ambl)!important;color:var(--x-ambt)!important}",
      "§ .chip.hot{background:var(--x-accs)!important;border-color:var(--x-accl)!important;color:var(--x-acct)!important}",
      "§ .chip.warn{background:var(--x-ambs)!important;border-color:var(--x-ambl)!important;color:var(--x-ambt)!important}",
      "§ .tabs{padding:12px 22px 10px!important}",
      "§.wl-colle .tabs{background:var(--x-glass)!important;border-bottom-color:var(--x-l1)!important;box-shadow:0 16px 34px -18px rgba(0,0,0,.7)!important;backdrop-filter:saturate(1.7) blur(20px)!important;-webkit-backdrop-filter:saturate(1.7) blur(20px)!important}",
      "§ .tabs-in{gap:2px!important;padding:4px!important;border-radius:14px!important;background:var(--x-s1)!important;border:1px solid var(--x-l1)!important;box-shadow:var(--x-hi)}",
      "§ .tab{position:relative;padding:8px 17px!important;border-radius:10px!important;color:var(--x-tx3)!important;font-weight:600!important;font-size:14px!important;letter-spacing:-.01em;border:1px solid transparent!important;transition:background .18s,color .18s,box-shadow .18s!important}",
      "§ .tab:hover{color:var(--x-tx)!important;background:var(--x-s1)!important}",
      "§ .tab.sel{color:var(--x-tx)!important;background:var(--x-s3)!important;border-color:var(--x-l2)!important;box-shadow:var(--x-sh1)}",
      "§ .tab.sel::after{content:'';position:absolute;left:28%;right:28%;bottom:-5px;height:2px;border-radius:2px;background:var(--x-acc);box-shadow:0 0 10px var(--x-acc)}",
      "§ .tab .n{background:var(--x-acc)!important;color:var(--x-accon)!important;box-shadow:0 0 12px rgba(@R,.5)}",
      "§ .wrap{padding:0 22px 70px!important}",
      "§ .btn{border-radius:10px!important;border:1px solid var(--x-l2)!important;background:linear-gradient(180deg,var(--x-s3),var(--x-s1))!important;color:var(--x-tx)!important;-webkit-text-fill-color:currentColor!important;font-family:var(--x-font)!important;font-weight:600!important;font-size:13.5px!important;line-height:1.2!important;padding:8px 14px!important;box-shadow:var(--x-sh1)!important;text-transform:none!important;letter-spacing:-.005em!important;transition:background .15s,border-color .15s,box-shadow .2s,transform .08s,filter .15s!important}",
      "§ .btn:hover{border-color:var(--x-l3)!important;background:linear-gradient(180deg,var(--x-s3),var(--x-s2))!important}",
      "§ .btn:active{transform:translateY(1px)}",
      "§ .btn:focus-visible,§ .tab:focus-visible,§ .chip:focus-visible,§ .fnav-b:focus-visible{outline:2px solid rgba(@R,.75)!important;outline-offset:2px}",
      "§ .btn.go{background:linear-gradient(180deg,rgba(255,255,255,.22),rgba(255,255,255,0) 60%),var(--x-acc)!important;color:var(--x-accon)!important;border-color:transparent!important;font-weight:700!important;box-shadow:var(--x-glow)!important}",
      "§ .btn.go:hover{filter:brightness(1.06) saturate(1.05);box-shadow:0 0 0 1px rgba(@R,.7),0 14px 34px -8px rgba(@R,.65),inset 0 1px 0 rgba(255,255,255,.45)!important}",
      "§ .btn.amber{background:var(--x-ambs)!important;border-color:var(--x-ambl)!important;color:var(--x-ambt)!important}",
      "§ .btn.red{background:var(--x-reds)!important;border-color:var(--x-redl)!important;color:var(--x-redt)!important}",
      "§ .btn.small{padding:5px 10px!important;font-size:12.5px!important;border-radius:8px!important}",
      "§ .btn[disabled]{opacity:.42!important;box-shadow:none!important;filter:grayscale(.3);transform:none!important}",
      "§ label.f{color:var(--x-tx2)!important;font-size:12.5px!important;font-weight:600!important;letter-spacing:.005em;margin:12px 0 6px!important}",
      "§ input.in,§ textarea.in,§ select.in{background:var(--x-field)!important;color:var(--x-tx)!important;-webkit-text-fill-color:var(--x-tx)!important;border:1px solid var(--x-l2)!important;border-radius:12px!important;padding:11px 13px!important;box-shadow:inset 0 1px 2px rgba(0,0,0,.25)!important;transition:border-color .15s,box-shadow .15s!important}",
      "§ input.in:hover,§ textarea.in:hover,§ select.in:hover{border-color:var(--x-l3)!important}",
      "§ input.in:focus,§ textarea.in:focus,§ select.in:focus{border-color:rgba(@R,.65)!important;box-shadow:0 0 0 4px rgba(@R,.13),inset 0 1px 2px rgba(0,0,0,.2)!important}",
      "§ input.in::placeholder,§ textarea.in::placeholder{color:var(--x-tx3)!important;-webkit-text-fill-color:var(--x-tx3)!important}",
      "§ .floor{border:1px solid var(--x-l1)!important;border-radius:20px!important;background:var(--x-s1)!important;box-shadow:var(--x-sh2)}",
      "§ .hint{color:var(--x-tx3)!important}",
      "§ .muted{color:var(--x-tx3)!important}",
      "§ .wrap h3,§ .panel h3,§ .clsr h3{display:flex;align-items:center;gap:10px;font-family:var(--x-font)!important;font-size:11.5px!important;font-weight:700!important;letter-spacing:.13em!important;text-transform:uppercase!important;line-height:1.3!important;color:var(--x-tx3)!important;-webkit-text-fill-color:var(--x-tx3)!important;margin:28px 0 12px!important;text-shadow:none!important;background:none!important}",
      "§ .wrap h3::after,§ .panel h3::after,§ .clsr h3::after{content:'';flex:1 1 auto;height:1px;background:linear-gradient(90deg,var(--x-l2),transparent)}",
      "§ .panel p,§ .wrap p,§ .clsr p{font-family:var(--x-font)!important;font-size:14.5px!important;font-weight:400!important;line-height:1.6!important;letter-spacing:-.003em!important;color:var(--x-tx2)!important;text-shadow:none!important}",
      "§ .card,§ .box,§ .q,§ .ct,§ .col,§ .dossier{border:1px solid var(--x-l1)!important;background:linear-gradient(180deg,var(--x-s2),var(--x-s1))!important;border-radius:16px!important;box-shadow:var(--x-sh1)}",
      "§ .card{padding:14px 15px!important;transition:border-color .2s,transform .25s var(--x-ease),box-shadow .25s!important}",
      "§ .card:hover{border-color:var(--x-l2)!important;transform:translateY(-2px);box-shadow:var(--x-sh2)}",
      "§ .card .em,§ .ph2 .em{background:linear-gradient(180deg,var(--x-s3),var(--x-s1))!important;border:1px solid var(--x-l2)!important;box-shadow:var(--x-sh1)}",
      "§ .card .em{border-radius:12px!important}",
      "§ .card .s{color:var(--x-tx3)!important}",
      "§ .box.warn{border-color:var(--x-ambl)!important;background:var(--x-ambs)!important}",
      "§ .box.iv,§ .q.keep{border-color:var(--x-accl)!important;background:var(--x-accs)!important}",
      "§ .ar{border:1px solid var(--x-l1)!important;background:var(--x-bg2)!important;border-radius:18px!important;box-shadow:var(--x-sh1);transition:border-color .2s,transform .25s var(--x-ease),box-shadow .25s!important}",
      "§ .ar:hover{border-color:var(--x-l2)!important;transform:translateY(-2px);box-shadow:var(--x-sh2)}",
      "§ .ar.sel{border-color:var(--x-accl)!important;box-shadow:0 0 0 3px rgba(@R,.18),var(--x-sh2)!important}",
      "§ .ar .b .me{color:var(--x-tx3)!important}",
      "§ .tag{border-radius:6px!important;font-weight:600!important;font-size:11px!important;padding:2px 8px!important;letter-spacing:.01em}",
      "§ .panelbg,§ .clsr-bg{background:var(--x-veil)!important;backdrop-filter:blur(5px);-webkit-backdrop-filter:blur(5px)}",
      "§ .panel,§ .clsr{background:linear-gradient(180deg,var(--x-bg2),var(--x-bg1) 40%)!important;border-left:1px solid var(--x-l1)!important;box-shadow:-50px 0 100px -30px rgba(0,0,0,.8)!important;transition:transform .42s var(--x-ease)!important}",
      "@media (min-width:720px){§ .panel,§ .clsr{top:10px!important;bottom:10px!important;right:10px!important;border-radius:22px!important;border:1px solid var(--x-l2)!important;box-shadow:var(--x-sh3)!important;transform:translateX(calc(100% + 24px))}§ .panel.open,§ .clsr.open{transform:none}}",
      "§ .ph2{background:linear-gradient(180deg,var(--x-bg2) 72%,transparent)!important;padding:20px 20px 16px!important}",
      "§ .ph2 .em{width:54px!important;height:54px!important;border-radius:16px!important}",
      "§ .ph2 .nm{font-size:20px!important;font-weight:700!important;letter-spacing:-.022em!important;color:var(--x-tx)!important}",
      "§ .ph2 .st{color:var(--x-tx3)!important}",
      "§ .ph2 .x,§ .dtop .x,§ .clsr-top .x{width:36px;height:36px;display:grid!important;place-items:center;padding:0!important;border-radius:11px;background:var(--x-s2);border:1px solid var(--x-l1);color:var(--x-tx2)!important;font-size:18px!important;line-height:1!important;transition:background .15s,color .15s}",
      "§ .ph2 .x:hover,§ .dtop .x:hover,§ .clsr-top .x:hover{background:var(--x-s3);color:var(--x-tx)!important}",
      "§ .pb{padding:0 20px 60px!important}",
      "§ .dcard{background:linear-gradient(180deg,#fdfcf9,#f4f1ea)!important;border-radius:14px!important;padding:12px 14px 12px 16px!important;box-shadow:inset 0 1px 0 rgba(255,255,255,.9),0 0 0 1px rgba(0,0,0,.05),0 14px 30px -14px rgba(0,0,0,.65),0 2px 5px rgba(0,0,0,.25)!important;overflow:hidden;transition:transform .25s var(--x-ease),box-shadow .25s!important}",
      "§ .dcard::before{content:'';position:absolute;left:0;top:0;bottom:0;width:3px;background:#c9bfa9}",
      "§ .dcard.a::before{background:#f0a020}§ .dcard.b::before{background:#4f86e8}§ .dcard.g::before{background:#12b862}",
      "§ .dcard.g{box-shadow:inset 0 1px 0 rgba(255,255,255,.9),0 0 0 1px rgba(18,184,98,.45),0 0 0 4px rgba(@R,.14),0 14px 30px -14px rgba(0,0,0,.65)!important}",
      "§ .dcard:hover{transform:translateY(-2px)!important;box-shadow:inset 0 1px 0 rgba(255,255,255,.9),0 0 0 1px rgba(0,0,0,.06),0 22px 40px -16px rgba(0,0,0,.75)!important}",
      "§ .dcard .ti{letter-spacing:-.012em}",
      "§ .doc{background:rgba(4,5,7,.8)!important;backdrop-filter:blur(12px) saturate(1.2)!important;-webkit-backdrop-filter:blur(12px) saturate(1.2)!important}",
      "§ .dtop{background:var(--x-glass)!important;backdrop-filter:saturate(1.7) blur(20px);-webkit-backdrop-filter:saturate(1.7) blur(20px);border-bottom:1px solid var(--x-l1)!important;padding:10px 18px!important}",
      "§ .dtop .nm{letter-spacing:-.015em}§ .dtop .st{color:var(--x-tx3)!important}",
      "§ .fnav{background:var(--x-glass)!important;border-bottom:1px solid var(--x-l1)!important;backdrop-filter:saturate(1.7) blur(20px)!important;-webkit-backdrop-filter:saturate(1.7) blur(20px)!important}",
      "§ button.fnav-b,§ .fnav-b{background:var(--x-s1)!important;border:1px solid var(--x-l1)!important;border-radius:999px!important;color:var(--x-tx2)!important;-webkit-text-fill-color:currentColor!important;font:600 13px var(--x-font)!important;padding:6px 13px!important;box-shadow:none!important;text-transform:none!important;letter-spacing:-.005em!important;transition:background .15s,color .15s,border-color .15s!important}",
      "§ button.fnav-b:hover{background:var(--x-s2)!important;color:var(--x-tx)!important}",
      "§ button.fnav-b.on{background:var(--x-accs)!important;border-color:var(--x-accl)!important;color:var(--x-acct)!important}",
      "§ .paper{background:#fcfbf8!important;border-radius:20px!important;box-shadow:0 0 0 1px rgba(0,0,0,.04),0 50px 120px -30px rgba(0,0,0,.85),0 20px 40px -20px rgba(0,0,0,.55)!important;padding:42px 50px 46px!important;font-family:var(--x-serif)!important;font-size:17.5px!important}",
      "@media (max-width:640px){§ .paper{padding:26px 20px 30px!important;border-radius:16px!important;margin-left:8px!important;margin-right:8px!important}}",
      "§ .paper .kick{font-family:var(--x-font)!important;font-size:11px!important;letter-spacing:.16em!important;color:#8a7f69!important}",
      "§ .paper h1{font-family:var(--x-serif)!important;font-size:31px!important;line-height:1.15!important;font-weight:600!important;letter-spacing:-.018em!important;color:#14110b!important;-webkit-text-fill-color:#14110b!important}",
      "§ .paper h2{font-family:var(--x-font)!important;font-size:11.5px!important;line-height:1.3!important;letter-spacing:.14em!important;font-weight:800!important;color:#0a7a45!important;-webkit-text-fill-color:#0a7a45!important;border-top:1px solid #ebe5d8!important;padding-top:18px!important;margin:30px 0 10px!important}",
      "§ .paper .meta,§ .paper label,§ .paper .lead,§ .paper .warn,§ .paper .cc-bar,§ .paper .fs-d{font-family:var(--x-font)!important}",
      "§ .paper .lead{background:#f3efe6!important;border:1px solid #e9e2d3;border-radius:12px!important;padding:12px 14px!important}",
      "§ .paper .warn{border-radius:0 12px 12px 0!important}",
      "§ .paper input.pin,§ .paper textarea.pin{border:1px solid #e0d8c7!important;border-radius:12px!important;padding:11px 13px!important;box-shadow:inset 0 1px 2px rgba(60,40,10,.05)!important;transition:border-color .15s,box-shadow .15s}",
      "§ .paper input.pin:focus,§ .paper textarea.pin:focus{outline:none!important;border-color:#12a05a!important;box-shadow:0 0 0 4px rgba(18,160,90,.14)!important}",
      "§ .paper .acts{gap:10px!important}",
      "§ .paper .acts button,§ .paper button.pb2{border-radius:11px!important;border:1px solid #ddd4c2!important;background:linear-gradient(180deg,#fff,#f8f5ef)!important;box-shadow:inset 0 1px 0 #fff,0 1px 2px rgba(60,40,10,.08)!important;transition:transform .08s,box-shadow .15s,border-color .15s!important}",
      "§ .paper .acts button:hover,§ .paper button.pb2:hover{border-color:#c6baa1!important;box-shadow:inset 0 1px 0 #fff,0 4px 12px -4px rgba(60,40,10,.18)!important}",
      "§ .paper .acts button:active{transform:translateY(1px)}",
      "§ .paper .acts button.go{background:linear-gradient(180deg,#17b465,#0a8a4c)!important;border-color:#0a7a45!important;color:#fff!important;-webkit-text-fill-color:#fff!important;box-shadow:inset 0 1px 0 rgba(255,255,255,.28),0 8px 20px -8px rgba(10,122,69,.6)!important}",
      "§ .paper .acts button.go:hover{filter:brightness(1.05)}",
      // boutons .btn sur la feuille papier (07/12/2026) : la feuille est claire dans les deux modes, or « § .btn » leur donnait le texte
      // clair du mode sombre (gris sur blanc, illisible dans le Studio). Même dessin que « .paper .acts button », texte foncé.
      "§ .paper .btn{background:linear-gradient(180deg,#fff,#f8f5ef)!important;border:1px solid #d6ccb8!important;color:#1f1a12!important;-webkit-text-fill-color:#1f1a12!important;box-shadow:inset 0 1px 0 #fff,0 1px 2px rgba(60,40,10,.08)!important}",
      "§ .paper .btn:hover{background:linear-gradient(180deg,#fff,#f3eee4)!important;border-color:#b9ad92!important}",
      "§ .paper .btn.go{background:linear-gradient(180deg,#17b465,#0a8a4c)!important;border-color:#0a7a45!important;color:#fff!important;-webkit-text-fill-color:#fff!important;box-shadow:inset 0 1px 0 rgba(255,255,255,.28),0 8px 20px -8px rgba(10,122,69,.6)!important}",
      "§ .paper .btn.go:hover{filter:brightness(1.05)}",
      "§ .paper .btn.amber{background:#fff4dc!important;border-color:#e8c98a!important;color:#7a4b00!important;-webkit-text-fill-color:#7a4b00!important}",
      "§ .paper .btn.red{background:#fff3f5!important;border-color:#e6b8c0!important;color:#a3122a!important;-webkit-text-fill-color:#a3122a!important}",
      "§ .paper .prop,§ .paper .wl-trb-box,§ .paper .cc-pop{border-radius:14px!important}",
      "§ .paper .tag{border-radius:6px!important}",
      "§ .prep,§ .cs,§ .rl,§ .cfm{background:linear-gradient(180deg,var(--x-bg3),var(--x-bg2))!important;border:1px solid var(--x-l2)!important;border-radius:22px!important;box-shadow:var(--x-sh3)!important}",
      "§ .cfm-bg{backdrop-filter:blur(8px)!important;-webkit-backdrop-filter:blur(8px)!important}",
      "§ .cfm{padding:26px 24px 20px!important}",
      "§ .cfm-ic{width:48px;height:48px;display:grid;place-items:center;margin:0 auto 10px;border-radius:15px;background:var(--x-accs);border:1px solid var(--x-accl);font-size:22px!important}",
      "§ .cfm.danger .cfm-ic{background:var(--x-reds);border-color:var(--x-redl)}",
      "§ .cfm-t{font-size:18px!important;font-weight:700!important;letter-spacing:-.02em!important;color:var(--x-tx)!important}",
      "§ .cfm-d{color:var(--x-tx2)!important}",
      "§ .toast{background:var(--x-glass)!important;backdrop-filter:saturate(1.6) blur(18px);-webkit-backdrop-filter:saturate(1.6) blur(18px);border:1px solid var(--x-l2)!important;border-radius:14px!important;box-shadow:var(--x-sh3)!important;color:var(--x-tx)!important;font-weight:500;padding:12px 18px!important}",
      "§ .fond{background:var(--x-glass)!important;border:1px solid var(--x-l2)!important;border-radius:16px!important;box-shadow:var(--x-sh3)!important;backdrop-filter:saturate(1.6) blur(18px)!important;-webkit-backdrop-filter:saturate(1.6) blur(18px)!important}",
      "§ .fond.ok{border-color:var(--x-accl)!important}§ .fond.ko{border-color:var(--x-redl)!important}",
      "§ .bub{border-radius:16px!important;background:var(--x-s2)!important;border:1px solid var(--x-l1)!important;box-shadow:var(--x-sh1);padding:10px 13px!important;line-height:1.5}",
      "§ .bub.me{background:var(--x-accs)!important;border-color:var(--x-accl)!important;border-bottom-right-radius:6px!important}",
      "§ .bub.bot{background:var(--x-ambs)!important;border-color:var(--x-ambl)!important;border-left:3px solid var(--x-amb)!important}",
      "§ .composer{background:linear-gradient(0deg,var(--x-bg0) 70%,transparent)!important}",
      "§ .feed .it{border-bottom-color:var(--x-l1)!important}",
      "§ button.clsr-h{background:var(--x-glass)!important;backdrop-filter:blur(16px);-webkit-backdrop-filter:blur(16px);border-color:var(--x-l2)!important;box-shadow:var(--x-sh2)!important;border-radius:14px 0 0 14px!important}",
      "§ .clsr-top{border-bottom-color:var(--x-l1)!important}",
      "@media (prefers-reduced-motion:reduce){§ .card,§ .ar,§ .dcard,§ .btn,§ .panel,§ .clsr{transition:none!important}§ .card:hover,§ .ar:hover,§ .dcard:hover{transform:none!important}}",
      "§ .floor svg rect[stroke=\"rgba(243,236,224,.16)\"]{stroke:rgba(255,255,255,.1);stroke-width:2px}",
      "§ .floor svg .roomname{letter-spacing:.22em;fill:rgba(236,238,241,.36)}",
      "§ .floor svg .lbl{font-family:var(--x-font);font-weight:700;letter-spacing:-.01em}",
      "§ .floor svg .lbl2{font-family:var(--x-font);fill:rgba(236,238,241,.55)}",
      "§ .qbox input,§ .qbox input.in{padding-left:42px!important}",
      "§ .seg{gap:3px;padding:3px;border-radius:13px!important;border:1px solid var(--x-l1)!important;background:var(--x-s1)!important;box-shadow:var(--x-hi);overflow:visible!important}",
      "§ .seg button{border-radius:10px!important;color:var(--x-tx3)!important;-webkit-text-fill-color:currentColor!important;font-weight:600!important;font-family:var(--x-font)!important;transition:background .18s,color .18s,box-shadow .18s!important}",
      "§ .seg button:hover{color:var(--x-tx)!important;background:var(--x-s1)!important}",
      "§ .seg button.on{background:var(--x-s3)!important;color:var(--x-tx)!important;box-shadow:var(--x-sh1)!important}",
      "§ .seg button.on .n{background:var(--x-acc)!important;color:var(--x-accon)!important}",
      "§ .ar .ph{background:linear-gradient(135deg,var(--x-bg3),var(--x-bg1))!important}",
      "§ .ar .b{padding:12px 14px 14px!important}§ .ar .b .ti{letter-spacing:-.012em;line-height:1.32}"
    ];
    var CLAIR = [
      "§§{--x-bg0:#f3f1ec;--x-bg1:#fbfaf7;--x-bg2:#ffffff;--x-bg3:#ffffff;--x-field:#ffffff;--x-s1:rgba(24,20,12,.028);--x-s2:rgba(24,20,12,.045);--x-s3:rgba(24,20,12,.075);--x-l1:rgba(24,20,12,.08);--x-l2:rgba(24,20,12,.13);--x-l3:rgba(24,20,12,.24);--x-tx:#15171a;--x-tx2:rgba(21,23,26,.7);--x-tx3:rgba(21,23,26,.48);--x-acc:#0b9a52;--x-accs:rgba(11,154,82,.1);--x-accl:rgba(11,154,82,.38);--x-acct:#08713c;--x-accon:#ffffff;--x-ambs:rgba(214,138,10,.1);--x-ambl:rgba(214,138,10,.34);--x-ambt:#8a5600;--x-amb:#d68a0a;--x-reds:rgba(200,30,60,.08);--x-redl:rgba(200,30,60,.3);--x-redt:#a3122a;--x-glass:rgba(251,250,247,.78);--x-hi:inset 0 1px 0 rgba(255,255,255,.8);--x-sh1:inset 0 1px 0 rgba(255,255,255,.9),0 1px 2px rgba(40,30,15,.08);--x-sh2:inset 0 1px 0 rgba(255,255,255,.9),0 18px 40px -18px rgba(40,30,15,.28),0 2px 6px rgba(40,30,15,.06);--x-sh3:0 0 0 1px rgba(24,20,12,.06),0 50px 110px -30px rgba(40,30,15,.35),0 18px 36px -18px rgba(40,30,15,.2);--x-glow:0 0 0 1px rgba(11,154,82,.6),0 10px 24px -8px rgba(11,154,82,.45),inset 0 1px 0 rgba(255,255,255,.3);--x-aur1:rgba(11,154,82,.07);--x-aur2:rgba(90,110,230,.05);--x-veil:rgba(30,24,14,.32)}",
      "§§ .logo{background:linear-gradient(92deg,#078a47,#0bb35f 60%,#3fcf86)!important;-webkit-background-clip:text!important;background-clip:text!important;filter:none!important}",
      "§§ .tab.sel::after{box-shadow:none}",
      "§§ .tab .n{box-shadow:none}",
      "§§ .btn.go{background:linear-gradient(180deg,rgba(255,255,255,.18),rgba(255,255,255,0) 60%),var(--x-acc)!important;color:#fff!important}",
      "§§ .doc{background:rgba(40,32,20,.35)!important}",
      "§§ .paper{box-shadow:0 0 0 1px rgba(24,20,12,.06),0 40px 100px -30px rgba(40,30,15,.35)!important}",
      "§§ .floor svg rect[stroke=\"rgba(243,236,224,.16)\"]{stroke:rgba(24,20,12,.12)}",
      "§§ .floor svg .roomname{fill:rgba(21,23,26,.4)}§§ .floor svg .lbl2{fill:rgba(21,23,26,.58)}",
      "§§ .dcard{box-shadow:0 0 0 1px rgba(24,20,12,.08),0 10px 24px -14px rgba(40,30,15,.35)!important}",
      "§§ ::-webkit-scrollbar-thumb{background:rgba(24,20,12,.16);background-clip:padding-box}"
    ];
    L.polices();
    function rendre(t, pre) { return t.split('§§').join(PC).split('§').join(pre).split('@A').join(acc).split('@R').join(rgb); }
    return { css: rendre(SOMBRE.join('\n'), P), clair: rendre(CLAIR.join('\n'), P) };
  };

  L.cssParts = function (R, p) {
    p = p || {};
    var acc = p.acc || '#00ff77', rgb = p.accRgb || '0,255,119', tx = p.txtRgb || '243,236,224', pre = p.prefixe || 'wl';
    var occupe = R + ' .ld{position:relative!important;color:transparent!important;pointer-events:none!important' + (p.ldOpacite ? ';opacity:' + p.ldOpacite : '') + '}' +
      R + " .ld::after{content:'';position:absolute;left:50%;top:50%;width:16px;height:16px;margin:-8px 0 0 -8px;border-radius:50%;border:2.5px solid rgba(" + rgb + ',.25);border-top-color:' + acc + ';animation:' + pre + 'spin .7s linear infinite}' +
      (p.ldPapier ? R + ' .paper .ld::after{border-color:rgba(0,0,0,.18);border-top-color:' + p.ldPapier + '}' : '') +
      '@keyframes ' + pre + 'spin{to{transform:rotate(360deg)}}' +
      R + '.' + pre + "-loading .top::after{content:'';position:absolute;left:0;right:0;bottom:-1px;height:2px;background:linear-gradient(90deg,transparent," + acc + ',transparent);background-size:40% 100%;background-repeat:no-repeat;animation:' + pre + 'bar 1.1s ease-in-out infinite}' +
      '@keyframes ' + pre + 'bar{from{background-position:-40% 0}to{background-position:140% 0}}';
    var confirmer = R + ' .cfm-bg{position:fixed;inset:0;z-index:' + (p.cfmZ || 70) + ';display:flex;align-items:center;justify-content:center;padding:16px;background:' + (p.voile || 'rgba(5,4,3,.62)') + ';backdrop-filter:blur(3px);opacity:0;transition:opacity .18s}' + R + ' .cfm-bg.on{opacity:1}' +
      R + ' .cfm{width:min(440px,100%);background:' + (p.fondCarte || '#14110c') + ';border:1px solid rgba(' + rgb + ',.35);border-radius:18px;padding:22px 22px 18px;box-shadow:0 30px 80px rgba(0,0,0,.6);transform:translateY(8px) scale(.98);transition:transform .18s}' + R + ' .cfm-bg.on .cfm{transform:none}' +
      R + ' .cfm.danger{border-color:rgba(255,80,80,.45)}' + R + ' .cfm-ic{font-size:26px;margin-bottom:8px}' + R + ' .cfm-t{font-weight:700;font-size:16.5px;line-height:1.35}' +
      R + ' .cfm-d{margin-top:10px;font-size:13.5px;line-height:1.55;color:rgba(' + tx + ',.7)}' + R + ' .cfm-a{display:flex;justify-content:flex-end;gap:8px;margin-top:18px}' +
      // boutons de la fenêtre protégés du thème du site (« .gh-btn, button » en vert majuscule !important) quand le lab ne le
      // fait pas déjà pour ses .btn (le Videolab : son « Annuler » ressemblait à « Confirmer »)
      (p.cfmBoutons ? R + ' .cfm-a .btn{font:600 14px Inter,system-ui,sans-serif!important;text-transform:none!important;letter-spacing:normal!important;box-shadow:none!important;text-shadow:none!important;border-radius:10px!important;padding:8px 14px!important;border:1px solid rgba(' + rgb + ',.35)!important;background:rgba(' + rgb + ',.08)!important;color:' + (p.txtBtn || '#bfffdc') + '!important;-webkit-text-fill-color:currentColor!important;cursor:pointer}' +
        R + ' .cfm-a .btn.go{background:' + acc + '!important;color:#04130b!important;border-color:' + acc + '!important;font-weight:700!important}' +
        R + ' .cfm-a .btn.red{background:rgba(255,61,90,.12)!important;color:#ffb3c0!important;border-color:rgba(255,61,90,.45)!important}' : '');
    var toast = R + ' .toast{position:fixed;left:50%;bottom:22px;transform:translateX(-50%) translateY(30px);z-index:' + (p.toastZ || 20) + ';background:' + (p.fondToast || '#16120d') + ';border:1px solid rgba(' + rgb + ',.4);color:' + (p.txtToast || '#e8fff2') + ';padding:11px 16px;border-radius:12px;box-shadow:0 14px 40px rgba(0,0,0,.5);opacity:0;pointer-events:none;transition:all .25s;max-width:92vw;font-size:14px}' +
      R + ' .toast.on{opacity:1;transform:translateX(-50%) translateY(0)}' + R + ' .toast.bad{border-color:rgba(255,61,90,.55);color:#ffd1d9}';
    var porte = R + ' .phl-porte{cursor:pointer;outline:none}' + R + ' .phl-porte-zone{fill:transparent;stroke:transparent;stroke-width:2;transition:fill .2s,stroke .2s}' +
      R + ' .phl-porte:hover .phl-porte-zone,' + R + ' .phl-porte:focus-visible .phl-porte-zone{fill:rgba(' + rgb + ',.07);stroke:rgba(' + rgb + ',.35)}' +
      R + ' .phl-porte-f{fill:' + acc + ';stroke:rgba(0,0,0,.35);stroke-width:1.5}' + R + ' .phl-porte-halo{fill:' + acc + ';opacity:.35;transform-box:fill-box;transform-origin:center;animation:phlporte 1.6s ease-in-out infinite}' +
      R + ' .phl-porte-fl{animation:phlpousse 1.6s ease-in-out infinite}' +
      R + ' .phl-porte-t{font:800 15px ui-monospace,"JetBrains Mono",monospace;letter-spacing:.06em;fill:' + acc + '}' + R + ' .phl-porte-s{font:600 10.5px Inter,system-ui,sans-serif;fill:rgba(' + tx + ',.6)}' +
      '@keyframes phlporte{0%,100%{opacity:.15;transform:scale(1)}50%{opacity:.55;transform:scale(1.35)}}@keyframes phlpousse{0%,100%{transform:translateX(0)}50%{transform:translateX(' + (p.porteDir === 'gauche' ? -5 : 5) + 'px)}}' +
      '@media (prefers-reduced-motion:reduce){' + R + ' .phl-porte-halo,' + R + ' .phl-porte-fl{animation:none}}' +
      // mode clair (racine « #wl.wl-clair », « #vl.vl-clair ») : vert profond lisible sur le papier
      R + '.' + pre + '-clair .phl-porte-t{fill:#0a7a45}' + R + '.' + pre + '-clair .phl-porte-s{fill:rgba(31,26,18,.62)}' +
      R + '.' + pre + '-clair .phl-porte-f,' + R + '.' + pre + '-clair .phl-porte-halo{fill:#0fb565}' + R + '.' + pre + '-clair .phl-porte-f{stroke:rgba(10,60,30,.35)}';
    var tip = R + ' .tip{position:fixed;z-index:' + (p.tipZ || 2147483100) + ';pointer-events:none;max-width:300px;padding:10px 12px;border-radius:12px;background:' + (p.fondTip || '#f8f4ea') + ';color:' + (p.encreTip || '#1f1a12') + ';font-size:13px;line-height:1.4;box-shadow:0 12px 40px rgba(0,0,0,.5);opacity:0;transition:opacity .12s}' + R + ' .tip.on{opacity:1}' +
      R + ' .tip b{display:block;font-size:13.5px;margin-bottom:3px;color:' + (p.encreTip || '#1f1a12') + '!important;font-weight:700}' + R + ' .tip span{display:block;color:' + (p.douxTip || '#5c5444') + '!important}' + R + ' .tip span.go{color:' + (p.goTip || '#1f6b45') + '!important;font-weight:600}';
    return { occupe: occupe, confirmer: confirmer, toast: toast, porte: porte, tip: tip };
  };
})();
