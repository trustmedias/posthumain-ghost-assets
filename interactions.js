/* =============================================================================
 * POSTHUMAIN — interactions.js
 * Fonctions interactives des articles (web uniquement, l'email reste en texte).
 * -----------------------------------------------------------------------------
 * Chargé en UNE ligne dans Ghost Admin → Settings → Code injection → Site Footer :
 *   <script src="https://cdn.jsdelivr.net/gh/trustmedias/posthumain-ghost-assets@<COMMIT>/interactions.js" defer></script>
 *   Épinglé par commit complet depuis le 30/11/2026 (avant : @main, que les navigateurs gardaient en cache 7 jours).
 *   Une évolution ne se voit qu'après avoir changé ce commit (sauvegarde du Code injection d'abord, cf. CLAUDE.md).
 *
 * Autonome : injecte son propre CSS, aucune dépendance.
 *
 * 1. ENCARTS PROMPT  —  <div class="ph-prompt" data-ph-prompt="Libellé">…</div>
 *    Dans l'article (carte HTML Ghost), le prompt est écrit en TEXTE simple avec
 *    des styles inline : c'est ce que reçoit l'email (pas de bloc code en email).
 *    Sur le site, ce script le transforme en encart « terminal » avec bouton
 *    Copier → Copié. Les [CROCHETS] à remplacer sont surlignés.
 *    Format attendu (écrit par l'usine n8n / les skills) :
 *      <!--kg-card-begin: html-->
 *      <div class="ph-prompt" data-ph-prompt="Prompt · Caution non rendue" style="…">
 *        <p data-ph-label style="…"><strong>Prompt à copier</strong></p>
 *        <p style="…">Tu es…<br>Ligne 2…</p>
 *      </div>
 *      <!--kg-card-end: html-->
 *
 * 2. BLOCS CODE  —  toute carte code Ghost (<pre><code>) reçoit le même habillage
 *    terminal + bouton Copier (le langage s'affiche en libellé). Exclus : schémas
 *    en caractères de dessin, blocs au « langage » libre, et tout ce qui est dans
 *    un élément [data-ph-nocopy].
 *
 * 3. ANCIENS ARTICLES  —  les paragraphes « <strong>Demande à copier</strong> :
 *    <em>« … »</em> » (format utilisé jusqu'au 15/10/2026) sont aussi convertis,
 *    sans retoucher les articles dans Ghost.
 *
 * 4. ÉTIQUETTE « VIDÉO »  —  sur TOUTES les pages (accueil, catégories, « latest »,
 *    articles liés…), chaque carte d'article qui mène à une page Vidéos
 *    (lien /videos/…, versions longues YouTube) reçoit une pastille rouge
 *    « ▶ VIDÉO » en haut à droite de sa miniature, pour qu'on ne la prenne pas
 *    pour un article. Pur CSS (pseudo-élément en position absolue) : aucun
 *    décalage de mise en page, marche aussi pour les cartes chargées ensuite.
 *
 * 6. VERROU DES PROMPTS (30/11/2026, Jonathan)  —  pour qui n'est pas abonné premium, chaque prompt d'article
 *    ne montre que son début, qui s'assombrit vers le noir, puis « 🔒 La suite de ce prompt est réservée aux
 *    abonnés premium ». Le reste n'est plus dans la page affichée (rien à sélectionner) ; le bouton Copier reste
 *    en haut à droite mais ouvre la fenêtre d'abonnement (même composant que les sources verrouillées). Abonné
 *    premium : prompt entier et copie normale. Statut lu sur /members/api/member/ (mémorisé dans le navigateur
 *    pour ne pas faire clignoter le prompt des abonnés). Verrou VISUEL : le texte reste dans le code HTML de la
 *    page ; le vrai verrou (prompt envoyé aux seuls abonnés par Ghost) est posé par l'Usine sur les nouveaux
 *    articles : la carte data-ph-prompt-amorce (début, pour les non-abonnés) remplace alors ce verrou.
 *
 * 7. PASTILLE « SUJET PROPOSÉ PAR LES LECTEURS » (01/12/2026, Jonathan)  —  tout article portant l'étiquette
 *    interne #propose-par-lecteurs (posée par l'Usine sur les sujets gagnants du vote posthumain.com/vote) reçoit,
 *    en bas à gauche de sa couverture, un petit bloc « terminal » (option C choisie par Jonathan) :
 *    « > vote_des_lecteurs · novembre 2026 », « Ce sujet, nos lecteurs l'ont choisi▌ » et un bouton « Proposez le vôtre → »
 *    qui mène à /vote. Posée PAR-DESSUS l'image (position absolue
 *    dans <picture>, déjà un bloc) : aucun décalage de mise en page. Le mois vient de la fonction Supabase « vote »
 *    (action « lecteurs ») ; tant qu'il n'est pas connu, ou si elle ne répond pas, la pastille s'affiche sans mois.
 *
 * Copie : API Clipboard, sinon repli textarea + execCommand (iOS ancien,
 * navigateurs intégrés Facebook / Instagram), sinon le texte est sélectionné
 * et le bouton invite à copier à la main. Un évènement « ph:copy » est émis
 * sur document à chaque copie (pour une future mesure d'usage).
 * ========================================================================== */
(function () {
  "use strict";

  if (window.__phInteractions) return;
  window.__phInteractions = true;

  var ROOT_SELECTOR = ".gh-content, .post-content, .article-content";
  var COPIED_MS = 2200;

  /* --- CSS ------------------------------------------------------------------ */
  var CSS = [
    ".ph-term{position:relative;margin:2em 0;background:#0b0f0d;border:1px solid rgba(0,255,119,.28);border-radius:6px;overflow:hidden;box-shadow:0 10px 30px rgba(0,0,0,.35);color:#e6efe9;font-size:16px;line-height:1.6;max-width:100%;box-sizing:border-box}",
    ".ph-term *{box-sizing:border-box}",
    ".ph-term-head{display:flex;align-items:center;gap:10px;min-height:46px;padding:0 6px 0 14px;background:#131915;border-bottom:1px solid rgba(0,255,119,.16)}",
    ".ph-term-dots{display:flex;gap:6px;flex:0 0 auto}",
    ".ph-term-dots i{display:block;width:10px;height:10px;border-radius:50%;background:#2a332e}",
    ".ph-term-dots i:first-child{background:#00ff77;opacity:.85}",
    ".ph-term-label{flex:1 1 auto;min-width:0;padding:9px 0;line-height:1.35;white-space:normal;overflow-wrap:anywhere;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,\"Liberation Mono\",monospace;font-size:12px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:#00ff77}",
    ".ph-term-copy{flex:0 0 auto;display:inline-flex!important;align-items:center;justify-content:center;gap:7px;min-width:44px;min-height:36px!important;height:auto!important;margin:5px 0!important;padding:0 12px!important;background:rgba(0,255,119,.10)!important;border:1px solid rgba(0,255,119,.4)!important;border-radius:4px!important;box-shadow:none!important;color:#00ff77!important;font:700 12.5px/1 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace!important;letter-spacing:.06em!important;text-transform:uppercase!important;cursor:pointer;-webkit-tap-highlight-color:transparent;touch-action:manipulation;transition:background .15s,color .15s,border-color .15s}",
    ".ph-term-copy:hover{background:rgba(0,255,119,.2)!important}",
    ".ph-term-copy:focus-visible{outline:2px solid #00ff77;outline-offset:2px}",
    ".ph-term-copy svg{width:15px;height:15px;flex:0 0 auto}",
    ".ph-term-copy .ph-ic-ok{display:none}",
    ".ph-term-copy.is-copied,.ph-term-copy.is-copied:hover{background:#00ff77!important;border-color:#00ff77!important;color:#060606!important;transition:none!important}",
    ".ph-term-copy.is-copied .ph-ic-copy{display:none}",
    ".ph-term-copy.is-copied .ph-ic-ok{display:block}",
    ".ph-term-copy.is-manual{background:transparent!important;color:#e6efe9!important;border-color:rgba(255,255,255,.3)!important}",
    ".ph-term-body{margin:0;padding:16px 18px 18px;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,\"Liberation Mono\",monospace;font-size:14.5px;line-height:1.65;color:#e6efe9;white-space:normal;overflow-wrap:anywhere;word-break:normal}",
    ".ph-term-body p{margin:0 0 .9em!important;padding:0!important;font:inherit!important;color:inherit!important;background:none!important;border:0!important}",
    ".ph-term-body p:last-child{margin-bottom:0!important}",
    ".ph-term-body strong,.ph-term-body b{color:#fff}",
    ".ph-term-body ul,.ph-term-body ol{margin:0 0 .9em;padding-left:1.4em}",
    ".ph-term-body li{margin:0 0 .25em;font:inherit}",
    ".ph-term--prompt .ph-term-body>:first-child::before{content:\"> \";color:#00ff77;font-weight:700}",
    ".ph-term-ph{color:#ffd166;background:rgba(255,209,102,.10);border-radius:3px;padding:0 2px}",
    ".ph-term pre{margin:0!important;padding:16px 18px!important;background:transparent!important;border:0!important;border-radius:0!important;max-width:100%;overflow-x:auto;-webkit-overflow-scrolling:touch;font-size:14px!important;line-height:1.6!important;color:#e6efe9!important}",
    ".ph-term pre code{background:transparent!important;padding:0!important;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,\"Liberation Mono\",monospace!important;font-size:inherit!important;color:inherit!important;white-space:pre}",
    ".ph-term-live{position:absolute!important;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}",
    "@media(max-width:600px){.ph-term{margin:1.6em 0;border-radius:4px}.ph-term-body{padding:14px 14px 16px;font-size:14px}.ph-term pre{padding:14px!important;font-size:13px!important}.ph-term-copy{min-height:40px}.ph-term-label{font-size:11px}}",
    "@media(prefers-reduced-motion:reduce){.ph-term-copy{transition:none}}",
    ".ph-term.is-verrou .ph-term-body{padding-bottom:0}",
    ".ph-verrou-debut{margin:0!important;user-select:none;-webkit-user-select:none}",
    ".ph-verrou{margin:14px -18px 0;padding:16px 18px 18px;border-top:1px solid rgba(0,255,119,.28);background:linear-gradient(180deg,rgba(11,15,13,0),#0b0f0d 30%);text-align:center;font-family:inherit}",
    ".ph-verrou-txt{display:block;margin:0 0 12px;color:#fff;font-weight:700;font-size:14.5px;line-height:1.45}",
    ".ph-verrou-btn{display:inline-block;padding:12px 18px;background:#00ff77!important;color:#060606!important;-webkit-text-fill-color:#060606!important;font-weight:700;font-size:15px;line-height:1.2;text-decoration:none!important;border:0;border-radius:4px}",
    ".ph-verrou-btn:hover{background:#46ff9a!important}",
    ".ph-verrou-co{display:block;margin-top:10px;font-size:13px;color:#b4b4b4}",
    ".ph-verrou-co a{color:#e6efe9!important;text-decoration:underline}",
    "@media(max-width:600px){.ph-verrou{margin:14px -14px 0;padding:14px}}",
    // Mode clair du site (html.white-mode : « body * { fond blanc ; texte noir !important } ») : versions claires, plus spécifiques.
    "html.white-mode body .ph-verrou{background:#fff!important;border-top:1px solid rgba(0,112,60,.35)!important}",
    "html.white-mode body .ph-verrou-txt{background:transparent!important;color:#060606!important;-webkit-text-fill-color:#060606!important}",
    "html.white-mode body .ph-verrou-co{background:transparent!important;color:#4a4a4a!important;-webkit-text-fill-color:#4a4a4a!important}",
    "html.white-mode body .ph-verrou-co a{background:transparent!important;color:var(--white-accent,#00703c)!important;-webkit-text-fill-color:var(--white-accent,#00703c)!important}",
    "html.white-mode body a.ph-verrou-btn{background:var(--white-accent,#00703c)!important;color:#fff!important;-webkit-text-fill-color:#fff!important}",
    "html.white-mode body a.ph-verrou-btn:hover{background:#004f27!important}",
    "@media print{.ph-term{box-shadow:none;background:#fff;color:#000;border-color:#999}.ph-term-head{display:none}.ph-term-body,.ph-term pre{color:#000!important}}"
  ].join("");

  var ICON_COPY = '<svg class="ph-ic-copy" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1"/></svg>';
  var ICON_OK = '<svg class="ph-ic-ok" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>';

  function injectCSS() {
    if (document.getElementById("ph-interactions-style")) return;
    var s = document.createElement("style");
    s.id = "ph-interactions-style";
    s.textContent = CSS;
    (document.head || document.documentElement).appendChild(s);
  }

  /* --- Copie fiable --------------------------------------------------------- */
  function legacyCopy(text) {
    var ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    // 16px : évite le zoom iOS ; hors écran mais sélectionnable
    ta.style.cssText = "position:fixed;top:0;left:0;width:1px;height:1px;padding:0;border:0;opacity:0;font-size:16px;";
    document.body.appendChild(ta);
    var ok = false;
    try {
      ta.focus({ preventScroll: true });
    } catch (e) { ta.focus(); }
    ta.select();
    try { ta.setSelectionRange(0, text.length); } catch (e) {}
    try { ok = document.execCommand("copy"); } catch (e) { ok = false; }
    document.body.removeChild(ta);
    return ok;
  }

  function copyText(text) {
    if (navigator.clipboard && window.isSecureContext) {
      return navigator.clipboard.writeText(text).then(
        function () { return true; },
        function () { return legacyCopy(text); }
      );
    }
    return Promise.resolve(legacyCopy(text));
  }

  function selectNode(node) {
    try {
      var sel = window.getSelection();
      var r = document.createRange();
      r.selectNodeContents(node);
      sel.removeAllRanges();
      sel.addRange(r);
    } catch (e) {}
  }

  /* --- Texte à copier ------------------------------------------------------- */
  function textOf(el) {
    // innerText respecte <br> et paragraphes ; repli textContent si non rendu
    var t = (typeof el.innerText === "string" && el.innerText) ? el.innerText : el.textContent;
    return t
      .replace(/ /g, " ")
      .replace(/[ \t]+\n/g, "\n")
      .replace(/\n{3,}/g, "\n\n")
      .trim();
  }

  /* --- Surlignage des [CROCHETS] ------------------------------------------- */
  function highlightPlaceholders(root) {
    var walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, null, false);
    var nodes = [];
    var n;
    while ((n = walker.nextNode())) {
      if (/\[[^\]\n]{1,80}\]/.test(n.nodeValue)) nodes.push(n);
    }
    nodes.forEach(function (node) {
      var frag = document.createDocumentFragment();
      var parts = node.nodeValue.split(/(\[[^\]\n]{1,80}\])/);
      parts.forEach(function (p) {
        if (!p) return;
        if (/^\[[^\]\n]{1,80}\]$/.test(p)) {
          var sp = document.createElement("span");
          sp.className = "ph-term-ph";
          sp.textContent = p;
          frag.appendChild(sp);
        } else {
          frag.appendChild(document.createTextNode(p));
        }
      });
      node.parentNode.replaceChild(frag, node);
    });
  }

  /* --- Construction d'un encart --------------------------------------------- */
  var liveRegion = null;
  function announce(msg) {
    if (!liveRegion) {
      liveRegion = document.createElement("div");
      liveRegion.className = "ph-term-live";
      liveRegion.setAttribute("aria-live", "polite");
      document.body.appendChild(liveRegion);
    }
    liveRegion.textContent = "";
    setTimeout(function () { liveRegion.textContent = msg; }, 30);
  }

  function makeShell(label, kind) {
    var box = document.createElement("div");
    box.className = "ph-term ph-term--" + kind;
    box.setAttribute("data-ph-enhanced", "1");

    var head = document.createElement("div");
    head.className = "ph-term-head";
    head.innerHTML = '<span class="ph-term-dots" aria-hidden="true"><i></i><i></i><i></i></span>';

    var lab = document.createElement("span");
    lab.className = "ph-term-label";
    lab.textContent = label;
    head.appendChild(lab);

    var btn = document.createElement("button");
    btn.type = "button";
    btn.className = "ph-term-copy";
    btn.setAttribute("aria-label", kind === "code" ? "Copier le code" : "Copier le prompt");
    btn.innerHTML = ICON_COPY + ICON_OK + '<span class="ph-term-copy-txt">Copier</span>';
    head.appendChild(btn);

    box.appendChild(head);
    return { box: box, btn: btn };
  }

  function wireCopy(btn, target, kind) {
    var timer = null;
    var txt = btn.querySelector(".ph-term-copy-txt");
    function reset() {
      btn.classList.remove("is-copied", "is-manual");
      txt.textContent = "Copier";
    }
    btn.addEventListener("click", function (e) {
      if (btn.closest(".is-verrou")) { e.preventDefault(); ouvrirVerrou(); return; } // prompt verrouillé : proposer l'abonnement
      var text = textOf(target);
      copyText(text).then(function (ok) {
        clearTimeout(timer);
        if (ok) {
          btn.classList.remove("is-manual");
          btn.classList.add("is-copied");
          txt.textContent = "Copié";
          announce(kind === "code" ? "Code copié" : "Prompt copié");
          try {
            document.dispatchEvent(new CustomEvent("ph:copy", { detail: { kind: kind, length: text.length, label: btn.parentNode.querySelector(".ph-term-label").textContent } }));
          } catch (e) {}
        } else {
          selectNode(target);
          btn.classList.add("is-manual");
          txt.textContent = "Texte sélectionné";
          announce("Texte sélectionné, utilisez Copier");
        }
        timer = setTimeout(reset, COPIED_MS);
      });
    });
  }

  /* 1. Encarts prompt écrits par l'usine ------------------------------------ */
  function enhancePrompt(el) {
    if (el.getAttribute("data-ph-enhanced")) return;
    var label = (el.getAttribute("data-ph-prompt") || "").trim() || "Prompt à copier";
    var shell = makeShell(label, "prompt");

    var body = document.createElement("div");
    body.className = "ph-term-body";
    Array.prototype.slice.call(el.childNodes).forEach(function (c) {
      if (c.nodeType === 1 && c.hasAttribute("data-ph-label")) return; // libellé email
      if (c.nodeType === 1) c.removeAttribute("style");
      if (c.nodeType === 1) Array.prototype.forEach.call(c.querySelectorAll("[style]"), function (x) { x.removeAttribute("style"); });
      body.appendChild(c);
    });
    highlightPlaceholders(body);
    shell.box.appendChild(body);
    wireCopy(shell.btn, body, "prompt");
    el.parentNode.replaceChild(shell.box, el);
    inscrire(shell.box, body);
  }

  /* 2. Cartes code Ghost ---------------------------------------------------- */
  function enhanceCode(pre) {
    if (pre.closest(".ph-term") || pre.closest("[data-ph-nocopy]")) return;
    var code = pre.querySelector("code") || pre;
    // Pas de bouton Copier sur ce qui n'est pas du code : schéma en caractères de dessin
    // (┌─┐…) ou bloc dont le « langage » est un libellé libre (ex. « Schéma simplifié »).
    var raw = ((code.className || "").match(/language-(\S+)/) || [])[1] || "";
    if (/[\u2500-\u259F]/.test(pre.textContent) || (raw && !/^[\w+#.-]+$/.test(raw))) return;
    var lang = raw;
    var label = lang ? (lang === "prompt" || lang === "text" || lang === "plaintext" ? "Prompt à copier" : lang) : "Code";
    var shell = makeShell(label, "code");
    var host = pre.parentNode && pre.parentNode.classList && pre.parentNode.classList.contains("kg-code-card") ? pre.parentNode : pre;
    host.parentNode.insertBefore(shell.box, host);
    shell.box.appendChild(pre);
    if (host !== pre) {
      // carte Ghost avec légende éventuelle : on la garde sous l'encart
      var cap = host.querySelector("figcaption");
      if (cap) shell.box.parentNode.insertBefore(cap, shell.box.nextSibling);
      host.parentNode.removeChild(host);
    }
    wireCopy(shell.btn, code, "code");
    if (label === "Prompt à copier") inscrire(shell.box, code); // carte code d'un prompt : même verrou
  }

  /* 3. Ancien format « <strong>Demande à copier</strong> : <em>« … »</em> » -- */
  var LEGACY_LABEL = /(demande|prompt|cadre|requ[eê]te|commande|message|consigne)[^]{0,40}(à copier|à coller)\s*:?\s*$/i;
  function enhanceLegacy(p) {
    if (p.closest(".ph-term")) return;
    var first = p.firstElementChild;
    if (!first || !/^(STRONG|B)$/.test(first.tagName)) return;
    // le <strong> doit ouvrir le paragraphe
    var before = "";
    for (var n = p.firstChild; n && n !== first; n = n.nextSibling) before += n.textContent;
    if (before.trim()) return;
    var labelTxt = first.textContent.trim();
    if (!LEGACY_LABEL.test(labelTxt)) return;
    var em = p.querySelector("em, i");
    if (!em) return;
    var promptTxt = em.textContent.trim().replace(/^[«"“]\s*/, "").replace(/\s*[»"”]$/, "");
    if (promptTxt.length < 40) return;

    // texte d'intro entre le libellé et le prompt (« en début de conversation : »)
    var intro = "";
    for (var k = first.nextSibling; k && k !== em; k = k.nextSibling) intro += k.textContent;
    intro = intro.replace(/^\s*:?\s*/, "").replace(/\s*:?\s*$/, "").trim();
    var after = "";
    for (var a = em.nextSibling; a; a = a.nextSibling) after += a.textContent;
    after = after.trim();

    var label = labelTxt.replace(/\s*:?\s*$/, "");
    var shell = makeShell(intro ? label + " · " + intro : label, "prompt");
    var body = document.createElement("div");
    body.className = "ph-term-body";
    var bp = document.createElement("p");
    bp.textContent = promptTxt;
    body.appendChild(bp);
    highlightPlaceholders(body);
    shell.box.appendChild(body);
    wireCopy(shell.btn, body, "prompt");
    inscrire(shell.box, body);

    p.parentNode.insertBefore(shell.box, p);
    if (after) {
      var ap = document.createElement("p");
      ap.textContent = after;
      shell.box.parentNode.insertBefore(ap, shell.box.nextSibling);
    }
    p.parentNode.removeChild(p);
  }

  /* --- 4. Étiquette « VIDÉO » sur les cartes (toutes les pages) ------------- */
  var VIDEO_BADGE_CSS = [
    "a.gh-card-link[href*=\"/videos/\"] .gh-card-image{position:relative}",
    "a.gh-card-link[href*=\"/videos/\"] .gh-card-image::after{content:\"\\25B6\\FE0E\\00A0\\00A0VID\\00C9O\";position:absolute;top:8px;right:8px;z-index:2;padding:5px 8px 4px 7px;border-radius:4px;background:#ff0033;color:#fff;font:700 11px/1 \"Fira Mono\",ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;letter-spacing:.08em;text-transform:uppercase;box-shadow:0 2px 10px rgba(0,0,0,.45);pointer-events:none;white-space:nowrap}",
    "@media(max-width:600px){a.gh-card-link[href*=\"/videos/\"] .gh-card-image::after{top:6px;right:6px;padding:4px 6px 3px 5px;font-size:10px}}",
    "@media print{a.gh-card-link[href*=\"/videos/\"] .gh-card-image::after{display:none}}"
  ].join("");
  function injectVideoBadge() {
    if (document.getElementById("ph-video-badge-style")) return;
    var s = document.createElement("style");
    s.id = "ph-video-badge-style";
    s.textContent = VIDEO_BADGE_CSS;
    (document.head || document.documentElement).appendChild(s);
  }
  try { injectVideoBadge(); } catch (e) {}

  /* --- 5. Encart vidéo dans les articles : moins large sur ordinateur ------- */
  // 17/10/2026 (Jonathan) : sur ordinateur (≥ 768 px), l'encart vidéo (.ph-video, posé par n8n) ne prend plus toute
  // la largeur du texte : 10 % de marge de chaque côté. Mobile et email inchangés (l'email n'exécute pas ce script).
  // Pur CSS, la carte elle-même n'est pas modifiée : son padding:0 en ligne est seulement remplacé ici.
  // 19/10/2026 (Jonathan) : la ligne vide du bas de la carte (<td height="28">) sert à l'email ; sur le site elle
  // s'ajoutait à la marge du paragraphe suivant (56 px). On l'aplatit sur le site seulement : il reste la marge du
  // paragraphe, comme partout. Seules la première et la dernière ligne du tableau extérieur sont visées.
  var VIDEO_CARD_CSS = "@media(min-width:768px){.gh-content .ph-video,.post-content .ph-video,.article-content .ph-video{padding:0 10%!important;box-sizing:border-box}}"
    + ".ph-video>table>tbody>tr:last-child>td[height]{height:0!important;line-height:0!important;font-size:0!important;padding:0!important}"
    // 19/10/2026 (Jonathan) : en haut, 20 px au lieu des 8 px de l'email : la carte reste proche de la phrase qui l'annonce.
    + ".ph-video>table>tbody>tr:first-child>td[height]{height:20px!important;line-height:20px!important;font-size:0!important;padding:0!important}";
  function injectVideoCardWidth() {
    if (document.getElementById("ph-video-card-style")) return;
    var s = document.createElement("style");
    s.id = "ph-video-card-style";
    s.textContent = VIDEO_CARD_CSS;
    (document.head || document.documentElement).appendChild(s);
  }
  try { injectVideoCardWidth(); } catch (e) {}

  /* --- 7. Pastille « Sujet proposé par les lecteurs » sur la couverture --- */
  // 01/12/2026 (Jonathan) : montre dès l'ouverture de l'article que le sujet a été choisi par les lecteurs, et invite à en
  // proposer un (renvoi vers /vote : vote réservé aux abonnés premium, la page /vote propose l'abonnement aux autres).
  // S'ajoute à la carte de vote de fin d'article. « une prochaine enquête », jamais « la prochaine » : le vote choisit une
  // des prochaines enquêtes, pas toutes. Mode clair du site prévu (html.white-mode force fond blanc / texte noir).
  var LECTEURS_CLASSE = "tag-hash-propose-par-lecteurs";
  var LECTEURS_FN = "https://jfmzhndapfmvdhphuwfm.supabase.co/functions/v1/vote";
  var LECTEURS_URL = "https://posthumain.com/vote/?ref=article-lecteurs";
  var MOIS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
  // 01/12/2026 (Jonathan) : option C choisie, petit bloc « terminal » dans le style des cartes de vote (monospace, vert sur noir).
  var LECTEURS_CSS = [
    ".ph-lect-hote{position:relative!important;display:block}",
    ".ph-lect-hote a.ph-lect{position:absolute;left:16px;bottom:16px;z-index:3;display:block;max-width:calc(100% - 32px);box-sizing:border-box;padding:10px 14px 11px;border-radius:4px;background:#020806!important;border:1px solid #00f170!important;box-shadow:0 0 18px rgba(0,241,112,.18);text-decoration:none!important;text-align:left;font-family:'Fira Mono',Menlo,Consolas,monospace!important}",
    ".ph-lect-hote a.ph-lect span{background:transparent!important;font-family:inherit!important}",
    ".ph-lect-hote a.ph-lect .ph-lect-a{display:block;color:#00f170!important;-webkit-text-fill-color:#00f170!important;font-size:12.5px;line-height:1.35}",
    ".ph-lect-hote a.ph-lect .ph-lect-t{display:block;margin-top:2px;color:#ffffff!important;-webkit-text-fill-color:#ffffff!important;font-size:15px;font-weight:700;line-height:1.35}",
    ".ph-lect-hote a.ph-lect .ph-lect-cur{display:inline-block;width:.55em;height:1em;margin-left:3px;vertical-align:-2px;background:#00f170!important;animation:phLectCur 1s steps(1) infinite}",
    ".ph-lect-hote a.ph-lect .ph-lect-b{display:inline-block;margin-top:8px;padding:5px 10px;border-radius:4px;background:#00f170!important;color:#04120a!important;-webkit-text-fill-color:#04120a!important;font-size:12.5px;font-weight:700;line-height:1.3}",
    ".ph-lect-hote a.ph-lect:hover .ph-lect-b,.ph-lect-hote a.ph-lect:focus-visible .ph-lect-b{background:#3dffa0!important}",
    ".ph-lect-hote a.ph-lect:focus-visible{outline:2px solid #00f170;outline-offset:2px}",
    ".ph-lect-hote a.ph-lect .ph-lect-lm{display:none}",
    "@keyframes phLectCur{50%{opacity:0}}",
    "@media(prefers-reduced-motion:reduce){.ph-lect-hote a.ph-lect .ph-lect-cur{animation:none}}",
    // petit téléphone : bloc resserré (la phrase disparaît, l'étiquette dit « choisi_par_les_lecteurs ») pour ne pas cacher l'image
    "@media(max-width:360px){.ph-lect-hote a.ph-lect .ph-lect-a{font-size:9.5px!important;white-space:nowrap}}",
    "@media(max-width:480px){.ph-lect-hote a.ph-lect .ph-lect-t{display:none}.ph-lect-hote a.ph-lect .ph-lect-ld{display:none}.ph-lect-hote a.ph-lect .ph-lect-lm{display:inline}}",
    "@media(max-width:600px){.ph-lect-hote a.ph-lect{left:8px;bottom:8px;max-width:calc(100% - 16px);padding:7px 10px 8px}.ph-lect-hote a.ph-lect .ph-lect-a{font-size:10.5px}.ph-lect-hote a.ph-lect .ph-lect-t{font-size:12.5px;margin-top:1px}.ph-lect-hote a.ph-lect .ph-lect-b{margin-top:6px;padding:4px 8px;font-size:11px}}",
    // mode clair du site (palette claire des cartes de vote ; règles plus spécifiques que « body * »)
    "html.white-mode body .ph-lect-hote a.ph-lect{background:#f4f6f3!important;border-color:#00813e!important;box-shadow:0 4px 16px rgba(0,0,0,.18)}",
    "html.white-mode body .ph-lect-hote a.ph-lect .ph-lect-a{color:#00813e!important;-webkit-text-fill-color:#00813e!important;background:transparent!important}",
    "html.white-mode body .ph-lect-hote a.ph-lect .ph-lect-t{color:#070908!important;-webkit-text-fill-color:#070908!important;background:transparent!important}",
    "html.white-mode body .ph-lect-hote a.ph-lect .ph-lect-cur{background:#00813e!important}",
    "html.white-mode body .ph-lect-hote a.ph-lect .ph-lect-b{background:#00c95d!important;color:#04120a!important;-webkit-text-fill-color:#04120a!important}",
    "@media print{.ph-lect-hote a.ph-lect{display:none}}"
  ].join("");
  function moisLecteurs(mois) {
    var m = /^(\d{4})-(\d{2})$/.exec(String(mois || "")); if (!m) return "";
    var nom = MOIS[Number(m[2]) - 1]; if (!nom) return "";
    return nom + " " + m[1];
  }
  function pastilleLecteurs() {
    var B = document.body;
    if (!B || !B.classList.contains("post-template") || !B.classList.contains(LECTEURS_CLASSE)) return;
    var fig = document.querySelector(".gh-article-image");
    var hote = fig && (fig.querySelector("picture") || fig.querySelector("img") && fig.querySelector("img").parentNode);
    if (!hote || hote.querySelector(".ph-lect")) return;
    if (!document.getElementById("ph-lect-style")) {
      var st = document.createElement("style"); st.id = "ph-lect-style"; st.textContent = LECTEURS_CSS;
      (document.head || document.documentElement).appendChild(st);
    }
    hote.classList.add("ph-lect-hote");
    var a = document.createElement("a");
    a.className = "ph-lect"; a.href = LECTEURS_URL;
    a.setAttribute("aria-label", "Sujet choisi par nos lecteurs : proposez le vôtre sur la page de vote");
    a.innerHTML = '<span class="ph-lect-a">&gt; <span class="ph-lect-ld">vote_des_lecteurs</span><span class="ph-lect-lm">choisi_par_les_lecteurs</span><span class="ph-lect-m"></span></span>' +
      '<span class="ph-lect-t">Ce sujet, nos lecteurs l’ont choisi<span class="ph-lect-cur" aria-hidden="true"></span></span>' +
      '<span class="ph-lect-b">Proposez le vôtre →</span>';
    hote.appendChild(a);
    // le mois du vote (mémorisé pour la session : une seule demande par visite)
    var poser = function (liste) {
      try {
        var chemin = location.pathname.replace(/\/?$/, "/"), pid = (document.querySelector("[data-post-id]") || {}).getAttribute && document.querySelector("[data-post-id]").getAttribute("data-post-id");
        var x = (liste || []).filter(function (t) { return (t.chemin && String(t.chemin).replace(/\/?$/, "/") === chemin) || (pid && t.post_id === pid); })[0];
        var txt = x && moisLecteurs(x.mois); if (txt) a.querySelector(".ph-lect-m").textContent = " · " + txt;
      } catch (e) {}
    };
    var cle = "ph-lecteurs-v1", memo = null;
    try { memo = JSON.parse(sessionStorage.getItem(cle) || "null"); } catch (e) {}
    if (memo && Date.now() - memo.t < 3600000) { poser(memo.l); return; }
    try {
      fetch(LECTEURS_FN, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "lecteurs" }) })
        .then(function (r) { return r.ok ? r.json() : null; })
        .then(function (d) { if (!d || !d.ok) return; try { sessionStorage.setItem(cle, JSON.stringify({ t: Date.now(), l: d.articles || [] })); } catch (e) {} poser(d.articles); })
        .catch(function () {});
    } catch (e) {}
  }
  try { pastilleLecteurs(); } catch (e) {}
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", function () { try { pastilleLecteurs(); } catch (e) {} });

  /* --- 6. Verrou des prompts pour les non-abonnés premium ------------------- */
  // Débloquer = page des offres (mensuel / annuel) SANS l'offre gratuite, comme « Débloquer les sources » des articles premium :
  // la classe « posthumain-paid-paywall » sur <html> fait injecter par le footer du site (injectHideFreePlanIntoPortal) une règle
  // qui cache la carte gratuite DANS la fenêtre du Portal. Posée au clic, retirée quand le Portal se ferme.
  var SIGNUP_URL = "#/portal/signup", SIGNIN_URL = "#/portal/signin", PLANS_URL = "#/portal/account/plans";
  var VERROUS = [];
  var paye = null; // null : pas encore su ; true / false ensuite
  var memo = function (v) { try { if (v === undefined) return localStorage.getItem("ph-paye"); localStorage.setItem("ph-paye", v ? "1" : "0"); } catch (e) { return null; } };
  var surArticle = function () { var b = document.body; return !!(b && (b.classList.contains("post-template") || b.classList.contains("post"))); };
  function inscrire(box, body) {
    if (!surArticle()) return;
    var v = { box: box, body: body, html: null };
    VERROUS.push(v);
    if (paye === true || (paye === null && memo() === "1")) return; // abonné (ou mémorisé comme tel) : prompt entier
    verrouiller(v);
  }
  // Début du prompt : ~35 % des mots (6 à 16), qui s'assombrissent vers le noir ; le reste n'est plus dans la page affichée.
  function verrouiller(v) {
    if (v.html !== null) return;
    var mots = textOf(v.body).split(/\s+/).filter(Boolean);
    if (mots.length < 4) return;
    v.html = v.body.innerHTML;
    var k = Math.max(6, Math.min(16, Math.round(mots.length * 0.35)));
    if (k >= mots.length) k = Math.max(3, Math.floor(mots.length / 2));
    var debut = mots.slice(0, k), f = Math.max(3, Math.round(k * 0.7)), d = k - f;
    var pas = function (i) { return (i + 1) / f; };
    var p = document.createElement("p");
    p.className = "ph-verrou-debut";
    debut.forEach(function (m, i) {
      if (i) p.appendChild(document.createTextNode(" "));
      var sp = document.createElement("span");
      sp.textContent = m;
      if (i >= d) { sp.setAttribute("data-ph-fondu", pas(i - d).toFixed(3)); teinter(sp); }
      p.appendChild(sp);
    });
    var pan = document.createElement("div");
    pan.className = "ph-verrou";
    pan.innerHTML = '<span class="ph-verrou-txt">🔒 La suite de ce prompt est réservée aux abonnés premium.</span>'
      + '<a class="ph-verrou-btn" href="' + SIGNUP_URL + '">Débloquer le prompt</a>'
      + '<span class="ph-verrou-co">Déjà abonné ? <a href="' + SIGNIN_URL + '">Se connecter</a></span>';
    v.body.innerHTML = "";
    v.body.appendChild(p);
    v.body.appendChild(pan);
    v.box.classList.add("is-verrou");
  }
  // Fondu vers le fond : vers le noir en mode sombre, vers le blanc en mode clair (html.white-mode). En style en ligne !important,
  // sinon la règle du mode clair (« body * { color … !important } ») l'écrase ; recalculé quand le lecteur change de mode.
  var clair = function () { return document.documentElement.classList.contains("white-mode"); };
  function teinter(sp) {
    var t = +sp.getAttribute("data-ph-fondu") || 0, c = clair() ? Math.round(6 + (238 - 6) * t) : Math.round(230 - (230 - 30) * t);
    var v = "rgb(" + c + "," + Math.min(255, c + 4) + "," + Math.min(255, c + 2) + ")";
    sp.style.setProperty("color", v, "important");
    sp.style.setProperty("-webkit-text-fill-color", v, "important");
  }
  try {
    new MutationObserver(function () { Array.prototype.forEach.call(document.querySelectorAll("[data-ph-fondu]"), teinter); })
      .observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
  } catch (e) {}
  function deverrouiller(v) {
    if (v.html === null) return;
    v.body.innerHTML = v.html;
    v.html = null;
    v.box.classList.remove("is-verrou");
  }
  // Inscrit gratuit déjà connecté : la page des offres payantes de son compte (le lien d'inscription ne s'ouvre pas pour lui).
  var membreConnecte = false, classePosee = false;
  function versAbonnement(e) {
    var a = e.target.closest && e.target.closest("a.ph-verrou-btn, a.ph-srcm-btn--primary");
    if (!a || !(a.closest(".ph-verrou") || a.closest(".ph-srcm-card[data-ph-prompt-fenetre]"))) return;
    var html = document.documentElement;
    if (!html.classList.contains("posthumain-paid-paywall")) { html.classList.add("posthumain-paid-paywall"); classePosee = true; }
    a.setAttribute("href", membreConnecte ? PLANS_URL : SIGNUP_URL);
  }
  document.addEventListener("click", versAbonnement, true);
  window.addEventListener("hashchange", function () { // Portal refermé : l'offre gratuite redevient visible ailleurs sur l'article
    if (classePosee && !/^#\/portal/.test(location.hash)) { document.documentElement.classList.remove("posthumain-paid-paywall"); classePosee = false; }
  });
  function statutMembre() {
    if (!VERROUS.length || paye !== null) return;
    fetch("/members/api/member/", { credentials: "same-origin" })
      .then(function (r) { return r.status === 200 ? r.json() : null; })
      .catch(function () { return null; })
      .then(function (m) {
        paye = !!(m && m.paid);
        membreConnecte = !!m;
        memo(paye);
        VERROUS.forEach(paye ? deverrouiller : verrouiller);
      });
  }
  // Fenêtre d'abonnement : même composant visuel que les sources verrouillées (paywall-sources.js, classes ph-srcm-*).
  var SRCM_CSS = [
    ".ph-srcm-overlay{position:fixed;inset:0;z-index:99999;display:flex;align-items:center;justify-content:center;padding:24px;background:rgba(5,5,5,.78);backdrop-filter:blur(4px);-webkit-backdrop-filter:blur(4px);opacity:0;visibility:hidden;transition:opacity .22s ease,visibility .22s ease}",
    ".ph-srcm-overlay.is-open{opacity:1;visibility:visible}",
    ".ph-srcm-card{position:relative;width:100%;max-width:440px;background:#0f0f0f;border:1px solid rgba(0,255,119,.28);border-radius:0;padding:38px 32px 32px;box-shadow:0 24px 70px rgba(0,0,0,.6),0 0 0 1px rgba(0,255,119,.06) inset;text-align:center;transform:translateY(14px) scale(.98);transition:transform .22s ease;font-family:inherit}",
    ".ph-srcm-overlay.is-open .ph-srcm-card{transform:translateY(0) scale(1)}",
    ".ph-srcm-close{position:absolute;top:12px;right:14px;width:34px;height:34px;display:flex;align-items:center;justify-content:center;padding:0;line-height:1;background:none;border:none;cursor:pointer;color:#888;font-size:24px;border-radius:0;transition:color .15s,background .15s}",
    ".ph-srcm-close:hover{color:#fff;background:rgba(255,255,255,.06)}",
    ".ph-srcm-badge{display:inline-flex;align-items:center;gap:7px;margin-bottom:18px;padding:6px 13px;background:rgba(0,255,119,.10);border:1px solid rgba(0,255,119,.35);border-radius:0;color:#00ff77;font-size:12px;font-weight:700;letter-spacing:.08em;text-transform:uppercase}",
    ".ph-srcm-badge svg{width:13px;height:13px}",
    ".ph-srcm-title{margin:0 0 10px;color:#fff;font-size:22px;line-height:1.25;font-weight:800}",
    ".ph-srcm-text{margin:0 0 26px;color:#b4b4b4;font-size:15px;line-height:1.55}",
    ".ph-srcm-text b{color:#e8e8e8}",
    ".ph-srcm-card,.ph-srcm-card *{box-sizing:border-box}",
    ".ph-srcm-btn{display:block;width:100%;padding:14px 20px;margin-top:10px;border-radius:0;cursor:pointer;font-size:15px;font-weight:700;font-family:inherit;text-decoration:none;border:1px solid transparent;transition:transform .12s ease,background .15s ease,border-color .15s ease}",
    ".ph-srcm-btn:active{transform:translateY(1px)}",
    ".ph-srcm-btn--primary{background:#00ff77;color:#060606!important}",
    ".ph-srcm-btn--primary:hover{background:#46ff9a}",
    ".ph-srcm-btn--ghost{background:transparent;color:#cfcfcf;border-color:rgba(255,255,255,.16)}",
    ".ph-srcm-btn--ghost:hover{color:#fff;border-color:rgba(255,255,255,.32)}",
    ".ph-srcm-btn--ghost b{color:#fff}",
    "@media(max-width:480px){.ph-srcm-card{padding:34px 22px 26px}.ph-srcm-title{font-size:20px}}",
    "html.white-mode body .ph-srcm-overlay{background:rgba(20,20,20,.55)!important}",
    "html.white-mode body .ph-srcm-card{background:#fff!important;border-color:rgba(0,112,60,.35)!important}",
    "html.white-mode body .ph-srcm-badge{background:rgba(0,112,60,.08)!important;color:var(--white-accent,#00703c)!important;border-color:rgba(0,112,60,.35)!important}",
    "html.white-mode body .ph-srcm-badge svg{background:transparent!important}",
    "html.white-mode body .ph-srcm-title,html.white-mode body .ph-srcm-text b{background:transparent!important;color:#060606!important}",
    "html.white-mode body .ph-srcm-text{background:transparent!important;color:#4a4a4a!important}",
    "html.white-mode body .ph-srcm-close{background:transparent!important;color:#777!important}",
    "html.white-mode body a.ph-srcm-btn--primary{background:var(--white-accent,#00703c)!important;color:#fff!important;-webkit-text-fill-color:#fff!important}",
    "html.white-mode body a.ph-srcm-btn--ghost{background:#fff!important;color:#333!important;border-color:rgba(0,0,0,.2)!important}",
    "html.white-mode body a.ph-srcm-btn--ghost b{background:transparent!important;color:#060606!important}"
  ].join("");
  var fenetre = null;
  function fermerVerrou() { if (fenetre) fenetre.classList.remove("is-open"); document.removeEventListener("keydown", echap); }
  function echap(e) { if (e.key === "Escape") fermerVerrou(); }
  function ouvrirVerrou() {
    if (!fenetre) {
      if (!document.getElementById("ph-srcm-style")) { var st = document.createElement("style"); st.id = "ph-srcm-style"; st.textContent = SRCM_CSS; document.head.appendChild(st); }
      fenetre = document.createElement("div");
      fenetre.className = "ph-srcm-overlay";
      fenetre.setAttribute("role", "dialog");
      fenetre.setAttribute("aria-modal", "true");
      fenetre.setAttribute("aria-label", "Prompt réservé aux abonnés");
      fenetre.innerHTML = '<div class="ph-srcm-card" data-ph-prompt-fenetre>'
        + '<button class="ph-srcm-close" aria-label="Fermer">&times;</button>'
        + '<span class="ph-srcm-badge"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>Prompt verrouillé</span>'
        + '<h2 class="ph-srcm-title">Ce prompt est réservé aux abonnés</h2>'
        + '<p class="ph-srcm-text">Les prompts <b>prêts à copier</b> de nos articles font partie de l’abonnement premium Posthumain.</p>'
        + '<a class="ph-srcm-btn ph-srcm-btn--primary" href="' + SIGNUP_URL + '">Débloquer le prompt &mdash; S’abonner</a>'
        + '<a class="ph-srcm-btn ph-srcm-btn--ghost" href="' + SIGNIN_URL + '">Déjà abonné&nbsp;? <b>Se connecter</b></a>'
        + '</div>';
      document.body.appendChild(fenetre);
      fenetre.addEventListener("click", function (e) {
        if (e.target === fenetre || e.target.classList.contains("ph-srcm-close") || e.target.closest(".ph-srcm-btn")) fermerVerrou();
      });
    }
    fenetre.offsetHeight;
    fenetre.classList.add("is-open");
    document.addEventListener("keydown", echap);
    try { document.dispatchEvent(new CustomEvent("ph:verrou", { detail: { quoi: "prompt" } })); } catch (e) {}
  }

  /* --- Lancement ------------------------------------------------------------ */
  function run() {
    var roots = document.querySelectorAll(ROOT_SELECTOR);
    if (!roots.length) return;
    var any = false;
    Array.prototype.forEach.call(roots, function (root) {
      var prompts = root.querySelectorAll(".ph-prompt, [data-ph-prompt]");
      var pres = root.querySelectorAll("pre");
      var paras = root.querySelectorAll("p > strong:first-child, p > b:first-child");
      if (prompts.length || pres.length || paras.length) any = true;
      if (!any) return;
      injectCSS();
      Array.prototype.forEach.call(prompts, function (el) { try { enhancePrompt(el); } catch (e) {} });
      Array.prototype.forEach.call(pres, function (el) { try { enhanceCode(el); } catch (e) {} });
      Array.prototype.forEach.call(paras, function (s) { try { enhanceLegacy(s.parentNode); } catch (e) {} });
    });
    try { statutMembre(); } catch (e) {}
  }

  window.PHInteractions = { refresh: run };

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", run);
  else run();
})();
