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
