# Posthumain Motion — articles animés au défilement

Un article s'anime s'il porte le **tag interne `#motion`** et contient des **balises `[motion …]`**.
Sans le tag, sans balise, sur un vieux téléphone ou en lecture « mouvement réduit », l'article se lit normalement.

## Les pièces

| Quoi | Où |
|---|---|
| Moteur + effets de base | `motion/motion.js` (ce dépôt, servi par jsDelivr, épinglé par commit) |
| Pack d'un article (scènes sur mesure, images) | source : `motion/articles/<slug>/` ; servi par le bucket Supabase public `motion/<slug>/` |
| Recopie du pack vers le bucket | fonction Supabase `motion-sync` (POST `{ "slug": "…" }`, lit la branche **main** uniquement) |

## Écrire une balise

Dans Ghost, une **carte HTML** juste avant le paragraphe visé :

```html
<div class="ph-motion" style="display:none">[motion card kind=stat value="-27" unit="%" title="Nvidia" label="en un mois"]</div>
```

- La balise s'applique au paragraphe qui suit. `span=3` : aux 3 éléments suivants. `until=h2` : jusqu'au prochain intertitre.
- Plusieurs balises peuvent viser le même paragraphe (les mettre à la suite).
- Mettre ces cartes en « web seulement » ; le `display:none` les cache de toute façon dans les mails.
- Mode rapide : un paragraphe ordinaire contenant seulement `[motion …]` marche aussi, mais il se voit dans les mails et sans JavaScript.

En tête d'article, une balise de réglage (facultative) :

```html
<div class="ph-motion" style="display:none">[motion-config slug=mon-article pack=scenes.js]</div>
```

`slug` : dossier du pack (par défaut, le slug de l'URL). `pack` : fichier JS de scènes sur mesure à charger. `base` : autre adresse de pack.
`titles=1` : numérote et souligne tous les intertitres. `progress=1` : barre de lecture en haut de l'écran.

## Quand un effet se déclenche

Un effet part quand le haut du paragraphe arrive à hauteur des yeux, pas dès qu'il entre dans l'écran.
La ligne se règle par balise avec `at=` (0 = haut de l'écran, 1 = bas) :

| Effet | Ligne par défaut |
|---|---|
| scènes sur mesure | 0.66 |
| `strike` | 0.64, mesuré sur le premier mot barré ; tout est barré 20 % d'écran plus haut |
| `words` | 0.66 : la ligne allumée suit la ligne des yeux |
| apparitions (`fade`, `evaporate`) | 0.76 – 0.78 |
| fonds (`backdrop`, scènes `solo`) | 0.68 |
| cartes et chiffres (`card`) | 0.64, mesuré sur le centre de la carte elle-même |
| figures | 0.84 pour apparaître, puis animation liée au défilement autour du milieu de l'écran |

## Effets de base

| Balise | Effet | Options |
|---|---|---|
| `fade` | le paragraphe apparaît en glissant | `dir=up\|left\|right` |
| `evaporate` | le texte se condense à l'arrivée, s'évapore en sortant, revient si on remonte | |
| `words` | les mots s'allument au fil de la lecture | |
| `strike` | des mots sont barrés un à un | `words="mot 1\|mot 2"` |
| `card` | carte qui entre par la marge (ordinateur) ou sous le paragraphe (téléphone) | `kind=stat value= unit=` · `kind=bar a= b= la= lb=` · `kind=dots on= of=` · `kind=image img=` ; `title=` `label=` `tone=alert` `side=left` |
| `backdrop` | image de fond plein écran pendant le passage | `img=` `veil=0.62` `span=` |
| `float` | image qui flotte derrière le texte | `img=` `x=` `y=` `size=` `speed=` `rot=` `opacity=` |
| `focus` | tout s'efface autour du paragraphe | |
| `title` | numéro et filet qui se tracent sur un intertitre (automatique sur tous les `h2` avec `titles=1`) | |

`img=` : nom de fichier du pack (bucket) ou adresse complète.

## Bibliothèque de scènes (1.5.0, 12/12/2026)

Les scènes écrites à la main pour l'édito du 11/12/2026 et pour « Comment j'ai créé Trust My Science » sont dans le moteur,
**généralisées** : plus rien de propre à un article, tout ce qui est montré vient de la balise. Elles servent aussi bien à la main
que par le bouton du Writinglab (`wl-motion`, qui contrôle chaque chiffre, mot et date contre le texte de l'article).
Listes : valeurs séparées par `|`. `tone=alert` : en rouge. Un pack d'article peut redéfinir une scène du même nom.

**Figures** (bloc posé sous le paragraphe, à hauteur libre, inséré seulement sous l'écran du lecteur ; animé par le défilement) :

| Balise | Ce qu'elle montre | Options |
|---|---|---|
| `compteur` | un nombre qui court de palier en palier, un fil qui se remplit, des repères | `values="1\|50000\|1100000"` (2 à 6) `labels="2016\|2017\|2020"` `title=` `unit=` `tone=alert` |
| `barres` | une série de valeurs à l'échelle, une ligne par valeur | `labels="…"` `values="…"` (2 à 7) `title=` `unit=` `tone=alert` |
| `grille` | « on » cases sur « of » qui se remplissent, et un nombre qui compte | `on=18 of=24` (of ≤ 100) `label="jusqu’à {n} h sur 24"` `title=` `tone=alert\|brume` `cells="L\|M\|M"` `cols=` |
| `puces` | les éléments d'une énumération qui s'allument un à un | `items="a\|b\|c"` `mark="· moi"` `label="{n} postes"` `title=` `tone=alert` |
| `balance` | deux options pesées, le fléau penche vers l'une | `a=` `b=` `win=a\|b` `title=` `tone=alert` |
| `frise` | des dates et ce qui s'y passe, un fil qui descend | `dates="…"` `events="…"` (3 à 8) `title=` |

`{n}` dans `label` : la place du nombre animé. Jusqu'à 24 cases, la grille montre de grandes cases pleines ; au-delà, de petites cases
en pointillé qui tombent.

**Fonds** (derrière le texte, un seul visible à la fois ; `span=2` pour couvrir deux paragraphes) :

| Balise | Fond | Options |
|---|---|---|
| `etoiles` | ciel étoilé, une constellation s'y trace | `constellation=0` |
| `brume` | halos gris qui dérivent | |
| `courbe` | courbe de cours qui se trace | `dir=down` (dégringole, vert puis rouge) ou `dir=up` |
| `filigrane` | un mot géant, très discret, derrière son paragraphe | `text="MOT"` |

**Dans les mots** (aucune hauteur ajoutée ni retirée ; `words="…"` : recopié d'un seul morceau de texte, sinon le gras du paragraphe) :

| Balise | Effet | Options |
|---|---|---|
| `surligne` | un trait de feutre vert se tire sous la formule | `words="a\|b"` |
| `effondre` | les lettres de la formule se décrochent et pendent, en rouge | `words=` |
| `onde` | un mot change de couleur et lance deux ondes | `words="mot"` `tone=ok` (vert) |
| `dissolution` | le paragraphe part en poussière, lettre par lettre, en quittant l'écran | `avec=focus` |
| `net` | le paragraphe sort du flou en arrivant sous les yeux | |
| `filets` | deux traits se tendent autour d'une citation | |
| `cadre` | un cadre se trace autour du dernier paragraphe, des mots s'y soulignent (alias `final`) | `words="a\|b"` |
| `focus` | tout s'estompe autour du paragraphe (version réglée sur l'édito : départ à 40 % de l'écran, la suite se rallume seule) | |

Essais du 12/12/2026 (article Trust My Science rejoué avec les seules scènes de la bibliothèque, 390 et 1440 px, mode clair
compris) : 55 scènes construites, aucune erreur, hauteurs des paragraphes identiques avant, pendant et après le défilement,
CLS 0,001. Toute nouvelle scène : couleurs `var(--a)` / `var(--r)`, pas de couleur de fond, `transform` / `opacity` seulement.

## Scène dessinée (1.6.0, 12/12/2026) : `[motion scene id=sm1 kind=figure]`

Une scène propre à UN article, sans programme : un dessin SVG et sa feuille de style, que le moteur anime avec la lecture. C'est ce que
pose le bouton « 🎨 Scènes sur mesure » du Writinglab (fonction `wl-motion`, `scenes.ts`). Les dessins de l'article sont dans UN fichier
du bucket, `motion/p-<identifiant de l'article>/sm-<empreinte>.json`, déclaré dans la configuration :
`[motion-config titles=1 progress=1 slug=p-… scenes="sm-….json"]`. Le moteur ne charge que ce fichier-là, dans ce dossier-là (jamais
une adresse libre) ; fichier absent ou illisible : la scène n'est pas construite, l'article reste intact.

- `kind=figure` : le dessin se pose sous le paragraphe (`viewBox="0 0 320 H"`, H entre 110 et 260, largeur du texte, 560 px au plus).
  `kind=fond` : derrière le texte, plein écran (`viewBox="0 0 100 100"`, opacité plafonnée à 0,5, `span=2`).
- Le moteur ne fait que trois choses : la variable CSS `--k` va de 0 à 1 pendant que la scène traverse l'écran ; `data-on="0.4"` pose
  la classe `on` à partir de ce seuil ; `data-count="1200"` fait compter un `<text>` (`data-from`, `data-a`, `data-b`, `data-unit`).
  Une animation suit la lecture ainsi : `animation: chute 1s linear both paused; animation-delay: calc(var(--k) * -1s)`.
- Le dessin vit dans un shadow DOM, enfermé dans sa boîte (`contain`, `overflow:hidden`) : son CSS ne peut rien toucher de la page.
- Sécurité, deux fois : le serveur n'enregistre qu'un dessin relu balise par balise et réécrit depuis une liste fermée ; le moteur refait
  le même tri à la lecture (`SC_BALISES`, `SC_ATTRS`, `SC_FONCTIONS`). Refusés : toute balise hors SVG simple (`script`, `style`,
  `image`, `use`, `a`, `foreignObject`, `animate`…), tout attribut `on…` ou `href`, `url()` sauf `url(#identifiant)`, `@import`,
  `@font-face`, commentaires, barres obliques inversées, `:host`, `!important`, `infinite`, `position:fixed`. Les deux listes doivent
  rester identiques (`scenes.ts` ↔ `motion.js`).
- 1.6.1 : une figure n'est jamais glissée entre un paragraphe et un encart du site déjà posé sous lui (le moteur peut démarrer après
  les encarts quand il attend un pack ou le fichier des dessins) : elle est abandonnée pour cette lecture. Dans l'autre sens, les encarts
  évitent d'eux-mêmes les figures déjà en place (`articles.js` ne se pose qu'entre deux paragraphes nus).
- 1.6.2 : plus d'espace en trop SOUS les blocs posés par le moteur (figures, scènes, cartes sous le paragraphe sur téléphone, carte
  verrouillée). Le contenu des articles est une grille : les marges ne s'y fondent pas, la marge basse du bloc (1,9 em) s'ajoutait à celle
  que le thème donne au paragraphe suivant (28 px), soit environ 51 px sous une figure contre 23 au-dessus (vu par Jonathan le 12/12/2026).
  Marge basse à 0 : l'espace sous le bloc est celui du thème, comme entre deux paragraphes.
- Aperçu sans rien écrire : un `<script type="application/json" id="ph-motion-essai">{"scenes":{…}}</script>` dans la page fournit les
  dessins et force le moteur (c'est ce que fait le test de conformité du Writinglab).

## Scène sur mesure (pack)

`motion/articles/<slug>/scenes.js` :

```js
PHMotion.register('maScene', function (scene, api) {
  var el = api.h('<div style="left:0;top:0;width:100%;height:100%">…</div>'); // posé dans le fond fixe
  return {
    solo: el,                       // fond : le moteur l'affiche seul, quand le passage est au milieu de l'écran
    enter: function () {}, leave: function () {},
    update: function (p, m) {}      // p : 0 → 1 pendant la traversée de l'écran ; m.read, m.center, m.vh
  };
});
```

Figure dans le fil du texte (bloc de hauteur fixe posé sous le paragraphe, réservé au chargement) :

```js
PHMotion.register('maFigure', function (scene, api) {
  var f = api.figure(180);          // hauteur en px ; f est un <div> à remplir (HTML ou SVG)
  f.innerHTML = '…';
  return { update: function (p) {} }; // p suit la traversée de l'écran par la figure
});
```

Puis `[motion maScene span=2]` dans l'article. Lister les fichiers dans `manifest.json`
(`"scenes.js"`, ou `{ "name": "photo.webp", "url": "https://…" }` pour une image à aller chercher), fusionner sur main, lancer `motion-sync`.

## Garde-fous

- Pas d'animation si : `prefers-reduced-motion`, économie de données, moins de 3 Go de mémoire ou de 4 cœurs déclarés, iOS < 15.
- `?motion=off` coupe tout ; `?motion=on` force (essais).
- Aucune insertion au-dessus du lecteur : les cartes sont posées au chargement, les fonds sont fixes (pas de CLS).
- Une erreur dans une scène remet tout le texte en clair (classe `phm-fail`).
- Mode clair (`html.white-mode`) : couleurs prévues, à vérifier à l'œil sur chaque nouvel effet.

## Mise en service sur le site

Une ligne dans le Code injection (footer), épinglée par commit complet, après sauvegarde dans `site_sauvegardes` :

```html
<script>if(document.body.classList.contains('tag-hash-motion')){var s=document.createElement('script');s.src='https://cdn.jsdelivr.net/gh/trustmedias/posthumain-ghost-assets@<COMMIT>/motion/motion.js';s.defer=true;document.head.appendChild(s)}</script>
```

## Paywall et blocs de vente (1.2.0)

Un article premium animé doit vendre l'abonnement, jamais le gêner :

- un effet ne prend pour cible que du texte d'article (paragraphes, intertitres, listes, citations, images). Paywall, amorces,
  encarts, cartes d'abonnement, prompts et sources verrouillées ne sont jamais animés, estompés ni numérotés ;
- rien ne s'étend au-delà du paywall (`.gh-post-upgrade-cta`), même avec `span=` ou `until=` ;
- dès que le paywall entre dans l'écran, fonds, voiles et estompage s'effacent (classe `phm-pw`) ;
- Ghost n'envoie pas ce qui suit le paywall à un lecteur non abonné : les balises placées après n'existent pas pour lui.
  La configuration et le chargeur doivent donc être AVANT le paywall (tout en haut de l'article).

## Balise dans un attribut (1.2.1)

`<div class="ph-motion" data-motion='[motion card kind=stat value="-5" unit="%"]' style="display:none"></div>` vaut la même balise
écrite en texte. C'est la forme posée par le bouton « ✨ Motion » du Writinglab (fonction `wl-motion`) : un div vide ne laisse aucun
texte dans l'extrait automatique de Ghost, le flux RSS ou la recherche.

## Carte verrouillée avant le paywall (1.3.0)

`[motion lock unit="%" title="Salariés surveillés" label="Part de ceux qui se disent stressés"]` pose, sous le paragraphe visé, une
carte « 🔒 Chiffre réservé aux abonnés » : un masque à la place de la valeur, ce que le chiffre mesure, puis « La suite de cette
expérience interactive est réservée aux abonnés → ». **La valeur n'est jamais dans la balise ni dans la page** (un chiffre flouté se
lirait dans le code). Affichée seulement au lecteur qui voit le paywall ; un clic vaut un clic sur le bouton du paywall. Le bouton
du Writinglab la pose tout seul, à partir d'une carte de chiffre de la partie payante dont le titre et la légende sont sans chiffre.

## Mode clair et scène plein écran (1.3.1)

- La scène (`#phm-stage`) est en `margin:0!important` : le thème donne une marge haute à chaque enfant du contenu, ce qui la décalait
  de 56 px et laissait un bord net en haut de l'écran en mode clair.
- Le haut d'une image de fond (`backdrop`) se fond dans la page (masque en dégradé).
- Dans un pack : couleurs `var(--a)` / `var(--r)` (adaptées au mode clair), jamais de couleur de fond dans la scène (le mode clair du
  site les efface : traits et bordures seulement), et toute image qui tourne ou flotte est à fond TRANSPARENT (WebP ou PNG). Pas de
  `mask-mode:luminance` : Safari ne le connaît pas et montre le fond de l'image.

## Publier un pack sans attendre le cache

`motion-sync` lit les fichiers au commit en tête de `main` (et non à l'adresse « main », en cache 5 minutes chez GitHub) et rend
`version`. Le bucket sert chaque fichier avec 5 minutes de cache : pour que les lecteurs reçoivent tout de suite un pack modifié,
changer la balise de configuration de l'article en `pack="scenes.js?v=<version>"`.

## Cartes qui suivent le lecteur (1.4.0)

Sur ordinateur, une carte de marge (chiffre, barres, points) accompagne le lecteur : elle reste à hauteur des yeux pendant que le
texte défile, puis lâche et repart avec la page. Elle ne suit que si la voie est libre : jusqu'à la carte suivante du même côté, la
fin de la section (prochain intertitre) ou le paywall, et jamais plus de 90 % d'un écran ; moins de 140 px de voie libre, elle ne
bouge pas. Décalage par `transform` seulement (aucun saut de page). `follow=0` sur la balise l'interdit. Sur téléphone, la carte est
sous son paragraphe et ne suit pas.

## Core Web Vitals (1.3.2)

Mesuré le 11/12/2026 (Chrome, 390 px et 1440 px, lecteur en haut de page ou déjà descendu) : CLS 0 au chargement.

- Tout ce qui s'anime est en `transform` / `opacity`, sur une couche fixe derrière le texte : aucun effet sur la mise en page.
- Un bloc (figure, carte sous le paragraphe sur téléphone, carte verrouillée) ne s'insère dans le texte que SOUS l'écran du lecteur.
  Dans l'écran ou au-dessus, il est abandonné pour cette lecture. Avant cette règle, un lecteur déjà descendu (rechargement, retour
  en arrière) subissait un CLS de 0,26 à 0,72.
- Numéro et filet des intertitres en absolu dans leurs marges (ils n'ajoutent aucune hauteur).
- Dans une figure, préférer `transform` à `width` / `left` : ces derniers comptent comme un (minuscule) décalage.
- Le texte de l'article reste dans le HTML servi par Ghost, intact : rien n'est caché ni ajouté pour les moteurs.
