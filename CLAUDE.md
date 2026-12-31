# Consignes pour Claude — dépôt posthumain-ghost-assets

## Writinglab : employés (postes IA) et fonctionnalités (capacités)

**Pour ajouter un employé ou une fonctionnalité au Writinglab : une entrée dans `shared/wl-catalogue.json`,
puis lancer le test. Ne jamais coder un poste ou une action en dur ailleurs** : ni dans `writinglab/app.js`,
ni dans `supabase/functions/wl-tel`, ni dans n8n.

1. Modifier `shared/wl-catalogue.json` (poste dans `postes`, capacité dans `capacites`).
2. `node scripts/wl-catalogue.mjs --ecrire` : recopie dans app.js, dans `supabase/functions/wl-tel/catalogue.ts` et dans
   `supabase/functions/wl-kb/catalogue.ts` (extrait).
3. `node scripts/wl-catalogue.mjs` : le test doit afficher ✓.
4. Commit et push, puis redéployer **wl-tel** avec `index.ts`, `equipe.ts`, `catalogue.ts` et `kb.ts` (et **wl-kb**, mêmes
   fichiers, si les domaines de connaissances ont changé).

Un poste déclaré obtient automatiquement :

- son ☎️ et sa 🎙️ dictée ;
- sa fiche de poste pour l'IA et sa place dans l'aiguillage ;
- ses bulles d'activité et ses droits ;
- son bureau sur le plan (ou « Autres postes ») et un panneau ;
- sa base de connaissances si son champ `connaissances` désigne un domaine (onglet de Paramètres → 📚 Base de connaissances) ;
- son bouton ⓘ « Qui fait quoi » (rôle, capacités avec exemples, aiguillage), généré depuis le catalogue.

Base de connaissances : un domaine = une entrée dans `connaissances` du catalogue (`id`, `nom`, `emoji`, `aide`, `defaut`) ;
chaque poste déclare `connaissances` (id ou `null`). `supabase/functions/_shared/kb.ts` est copié tel quel en `wl-tel/kb.ts` et
`wl-kb/kb.ts` (et aussi `wl-mails/kb.ts`, `wl-relecture/kb.ts`) : modifier toutes les copies ensemble.

## Writinglab : l'état du lab (fonction `wl-etat`) et le forfait n8n

- **Chaque exécution n8n compte dans le forfait** (objectif : rester sous 2 000 par mois pour revenir au forfait Starter, 2 500). Ne jamais
  faire passer par n8n une lecture que Supabase peut servir, ni une vérification périodique : pg_cron + fonction Supabase d'abord.
- L'état affiché par la page (articles en cours, fiches, interphone, courrier, prospection) est lu dans Supabase par `wl-etat`
  (27/11/2026) : `etat.ts` est la copie fidèle des nœuds « État — assembler » et « État — canal » du workflow n8n « Writinglab ».
  La page (`lireEtat` dans app.js) appelle `wl-etat` et ne retombe sur n8n (mode `etat`) que si Supabase ne répond pas : toute évolution
  de l'état se fait dans `etat.ts`, et la branche n8n doit rester identique tant qu'elle sert de secours.
- Contrôle sans sortir de données (secret du tic du Correcteur) : action `empreinte { membre }` → nombre d'éléments et empreintes par
  liste, à comparer à l'état d'une exécution n8n. Tests hors ligne : `deno test supabase/functions/wl-etat/etat_test.ts`.
- Déploiement : `index.ts`, `etat.ts`, `equipe.ts` (copie de `wl-db/equipe.ts`).

## Writinglab : l'Interphone (fonction `wl-interphone`, 11/12/2026)

- Jonathan : « hyper lent, ça charge à chaque message, tout saute, on ne peut ni réagir ni répondre ». Sur le modèle de la messagerie
  d'Unlinkit : citation, réactions et suppression sont SUR LA LIGNE de `wl_messages` (`reply_to_id`, `reply_nom`, `reply_extrait`,
  `reactions` = `{ membre: emoji }`, `supprime_le`), migration `20261211170000_wl_interphone_reponses_reactions.sql`.
- La page écrit par `wl-interphone` (jeton Ghost du membre, comme wl-etat) : `envoyer` rend aussitôt le message enregistré (pushs confiés
  à wl-db en tâche de fond, jamais attendus), `lire { depuis }` rend les seuls messages changés (curseur `updated_at`, champ `maj`),
  `reagir` (fonction SQL `wl_message_reagir`, ligne verrouillée), `supprimer` (ses propres messages ; texte, fichier et citations effacés).
  n8n (mode `ecrire`) ne sert plus qu'en secours si la fonction ne répond pas. Un changement de message (sonnette `wl_signal`, kind
  `message`, ou diffusion « nouveau ») ne relit QUE les messages (`ipSync`), jamais tout le lab.
- Le fil se met à jour en place (`ipPoser` / `ipListe` dans app.js) : chaque élément du fil porte un `data-key`, seules les bulles qui
  changent sont refaites ; ne jamais revenir à `c.innerHTML = chatListe()` (c'est ce qui faisait sauter le fil). Le message en attente est
  posé à sa place dans le fil et remplacé au même endroit. Liens signés des pièces jointes gardés 50 min (`ipLiens`).
- Réactions : `IP_EMOJIS` (app.js) = `EMOJIS` (`wl-interphone/interphone.ts`) = liste de `wl_message_reagir()` ; le test le vérifie.
  Gestes : survol (☺, ↩), appui long (téléphone) ou clic droit (ordinateur) sur une bulle = menu (réactions, Répondre, Copier, Retirer).
- Champ d'écriture : grandit avec le texte jusqu'à 40 % de l'écran puis défile (`ipAjuster`). « X écrit… » est posé par-dessus le bas du
  fil (aucune hauteur ajoutée : il ne fait plus sauter le fil).
- L'état (`wl-etat/etat.ts`) envoie `maj`, `cite`, `reactions` et écarte les messages retirés ; la branche n8n de secours fait pareil par
  le nœud « État — interphone » (source `n8n/writinglab-etat-interphone.js`).
- Déploiement : `index.ts`, `interphone.ts`, `equipe.ts` (copie de wl-db/equipe.ts), `verify_jwt` désactivé.
  Tests : `deno test --allow-read supabase/functions/wl-interphone/interphone_test.ts`.

## Writinglab : 🎬 Révision vidéo (fonction `wl-revision`, 20/12/2026)

- Jonathan : sa journaliste regarde le dernier rendu d'un docu, met sur pause à chaque défaut, choisit un type, précise ; elle envoie la
  révision (pièces versées à l'envoi, une fois par vidéo) ; un atelier Claude quotidien corrige et répond remarque par remarque. AUCUNE IA
  dans le lab. Tables `wl_revisions`, `wl_remarques` ; réglages `revision_acces`, `revision_bareme`, `revision_types` (`wl_reglages`).
  L'atelier suit `docs/revision-video.md` du dépôt `posthumain-motion` et lit la vue `wl_revisions_a_traiter` (la règle vit dans la vue).
- **Une vidéo remplacée garde sa ligne `tv_videos` (même `ref`) mais change de `bunny_guid`, et l'ancienne vidéo Bunny est supprimée.**
  Donc : le lecteur montre toujours la version EN LIGNE ; un brouillon commencé sur la version d'avant est repris sur la nouvelle à
  l'ouverture (jamais perdu) ; une révision envoyée se relit par son id (`ouvrir { revision_id }`, bouton « Voir »), le rédacteur en chef
  lit celles de toute l'équipe (lecture seule).
- **Les remarques du rédacteur en chef valent accord** (29/12/2026, Jonathan : « il faut absolument que ça parte seul quand ça vient de moi ») :
  colonne `accord_auto` de la vue `wl_revisions_a_traiter` (rôle `chef` de `wl_equipe`), et déclencheur `wl_remarques_accord_chef` qui
  transforme tout `attente_accord` d'une telle remarque en `a_traiter` + `accord = oui` (jusqu'à 750 crédits par révision). L'accord
  ci-dessous ne concerne donc que les remarques des journalistes.
- **Clip IA payant** (remarque d'une journaliste) : l'atelier ne lance rien ; il pose la remarque en `attente_accord` avec `credits` ; le rédacteur en chef accorde ou
  refuse dans le bureau (action `accord`) ; accordée, elle redevient `a_traiter` (`accord = oui`) et l'atelier la reprend. Une révision
  `en_traitement` restée plus de 3 heures avec une remarque `a_traiter` est reprise au passage suivant (`prise_le`) : rien ne reste bloqué.
- **Liste « À revoir »** (25/12/2026, Jonathan : « c'est la publication sur Posthumain TV qui clôt la révision pour les docus ; pour le
  reste, ça reste YouTube ») : un docu y reste jusqu'à sa publication sur Posthumain TV (la suite est automatique, on ne le refait pas
  pour YouTube), une version longue jusqu'à YouTube. Règle unique : `definitive` dans `revision.ts` (testée), qui refuse aussi
  d'ouvrir, d'ajouter une remarque ou d'envoyer. Les révisions envoyées se relisent toujours. Les shorts n'entrent pas dans ce bureau.
- **Docu rendu dès qu'il est prêt** (26/12/2026, Jonathan : « l'usine rend chaque docu la veille, ma journaliste n'a aucun temps pour les
  réviser ») : l'usine essaie chaque matin de J-7 à J-1 ; `tv_videos.sortie` (posée à l'insertion) dit qu'il est déjà rendu (`wl-longue`
  `?docu=AAAA-MM-JJ`). Le ✅ de Jonathan programme la page à sa date (`tv-video` `release`), jamais avant, et ferme la révision. Limite
  affichée dans le bureau : 12:30 la veille de la sortie. Trajet : `docs/docu-en-avance.md` du dépôt posthumain-motion.
- **Versions longues YouTube** (25/12/2026, Jonathan : « il faut aussi que les versions longues passent par elle ») : l'usine les rend
  jusqu'à 3 jours avant leur sortie et les dépose par la fonction `wl-longue` (table `wl_longues`, jamais `tv_videos` : rien de ce qui
  publie les documentaires ne doit les voir). La vue `wl_videos` réunit les deux ; wl-revision ne lit qu'elle. Révision à envoyer avant
  12:30 le jour de la sortie (`limite`) ; à 15:40 l'usine reprend la vidéo (`prise_le`). Trajet complet : `docs/version-longue-relue.md` du
  dépôt posthumain-motion. pg_cron « writinglab-longues-sync » (n'appelle rien quand il n'y a rien à faire). Déploiement de `wl-longue` :
  `index.ts`, `longue.ts`, `verify_jwt` désactivé. Tests : `deno test supabase/functions/wl-longue/longue_test.ts`.
- Page (`app.js`, bloc « Révision vidéo ») — ne pas défaire :
  - l'écran de révision n'est JAMAIS repeint par un rafraîchissement du lab (`rvPeindre` ne pose l'écran qu'une fois par ouverture) :
    le lecteur ne se recharge pas, le texte en cours ne saute pas ; seuls `rvMaj('form' | 'liste' | 'pied' | 'barre' | 'tete')` redessinent ;
  - le lecteur (iframe) n'est chargé qu'APRÈS player.js : dans l'autre ordre, son « prêt » était perdu et la pause n'était jamais vue ;
    sans player.js (4 s), la vidéo s'affiche quand même et le moment se note à la main ;
  - les champs portent la classe `in` (jamais `pin`, réservée aux feuilles `.paper`) ; le style du site Ghost s'applique sinon ;
  - la remarque en cours d'écriture est gardée dans le navigateur (`wl-rv-b`) ; les captures sont réduites à 1600 px en JPEG avant l'envoi
    (collées avec Ctrl+V ou choisies) ; la confirmation `PHL.confirmer` sépare titre et détail par une ligne vide.
- Banc d'essai hors ligne (vraie `app.js`, faux serveur, faux lecteur qui parle player.js) : `scripts/revision-banc/` ; le rejouer avant
  toute évolution de l'écran : `node scripts/revision-banc/essai-journaliste.mjs` et `node scripts/revision-banc/essai-cas.mjs` (tout doit être ✓).
- Déploiement : `index.ts`, `socle.ts` (seul fichier qui lit l'environnement), `revision.ts`, `equipe.ts` (copie de wl-db/equipe.ts),
  `verify_jwt` désactivé. Tests : `deno test supabase/functions/wl-revision/revision_test.ts`.
- La procédure de la journaliste (`writinglab/procedures/revision-video.html` → PDF) est épinglée par commit dans `PROCEDURES` (app.js) :
  la changer = refaire le PDF, pousser, puis mettre le nouveau commit dans l'adresse.

## Writinglab : ⚡ Speedy vidéo (27/12/2026)

- Bouton sous chaque article PUBLIÉ, rédacteur en chef seul (`spBouton` / `spLancer` dans app.js) : crée une ligne `vl_speedy` par la fonction
  Supabase `vl-speedy` et ouvre `/videolab/#speedy=<id>`. Script, tournage et montage vivent dans le dépôt `posthumain-motion`
  (`docs/speedy.md`) : rien d'autre ici, aucune IA ni n8n appelés par le lab.

## Posthumain TV : la page /tv (`posthumain-tv.js`, fonction `tv-admin`, 21/12/2026)

- **Mise en ligne de la page** : `posthumain-tv.js` est figé par commit dans le pied des pages Ghost `/tv` et `/tv/home`. Ne plus le
  changer à la main : pousser, puis `update tv_settings set value = '{"commit":"<sha complet>","voile":true}' where key = 'page'`
  et appeler `tv-admin` `seo_sync` (public, lancé aussi toutes les heures). tv-admin range d'abord l'ancien Code injection dans
  `site_sauvegardes` (clé `page-tv`, `page-tv-home`), sinon il n'écrit pas. Retour arrière : ancien commit et `voile:false`.
- **Voile de chargement** (Jonathan : « on voit la page Ghost derrière le temps que tout charge ») : constante `VOILE` de `seo.ts`, posée
  dans l'en-tête de la page (fond sombre et roue dès le premier octet, comme /podcast). Le script pose `phtv-pret` sur `<html>` dès que
  l'application couvre l'écran ; sans script, le voile se lève seul au bout de 12 s. Le voile n'est posé que sur une page qui charge le script.
- **Démarrage** : la coque et des squelettes s'affichent tout de suite ; le catalogue de la dernière visite (navigateur, `phc-cat`) se
  dessine sans attendre, puis il est relu chez Ghost et redessiné seulement s'il a changé, jamais pendant une lecture ou une fiche
  ouverte. Un lien direct `?v=` vers un documentaire tout neuf s'ouvre à l'arrivée du catalogue frais.
- **Image sans texte** (Jonathan : en haut de la page et dans la fiche, la miniature SANS le titre, déjà écrit en dessous ; le catalogue
  garde les miniatures avec titre) : le rendu (dépôt posthumain-motion, `scripts/fond-miniature.sh`) dépose le fond sur Bunny et le
  déclare (fonction `tv-fond`, table `tv_fonds`) ; `tv-admin` action publique `fonds` ; la page rattache par identifiant Bunny ou
  YouTube, sinon par le titre, sinon par le jour (une seule vidéo YouTube et un seul fond ce jour-là : les titres YouTube changent
  après coup). Sans fond, ou image introuvable : la miniature (`data-full`). Rien dans n8n, `tv-video` non touchée.
- **Économie des téléphones** : les animations lentes (image du haut, mosaïque de /tv/home) sont en pause dès qu'on ne les voit pas
  (lecteur ou fiche ouverts, bloc défilé hors de l'écran) ; à l'arrêt d'une vidéo Bunny, le lecteur player.js est rendu muet et
  détaché (il garde sinon un écouteur par vidéo regardée). Toute nouvelle animation : `transform` / `opacity`, et en pause hors écran.
- **Mise en page** (21/12/2026, Jonathan : « le titre est confiné à gauche, 4 lignes alors qu'il tiendrait sur 2 ») : le titre du haut
  de page s'étale (26 caractères par ligne, toute la largeur sur téléphone, la moitié de l'écran sur ordinateur) : 2 lignes de 390 à
  2 400 px pour le titre du docu antibiotiques. Rangées : flèches dans les marges, à la souris seulement (`rail()`, `majFleches`), visibles
  au survol et seulement s'il reste à voir de ce côté. Barres de défilement fines et sombres partout dans l'application.
- Banc d'essai hors ligne (vraie page, faux serveurs) : `node scripts/tv-banc/essai-page.mjs` (tout doit être ✓ ; l'essai du lecteur
  demande `npm install --no-save --prefix scripts/revision-banc player.js@0.1.0`). Serveur : `deno run -A supabase/tests/tv-admin.test.ts`.
- Déploiement de `tv-admin` : `index.ts`, `seo.ts`, `shared.ts`, `verify_jwt` désactivé. **`shared.ts` en ligne est une version plus ancienne
  que celle du dépôt** (sans la vignette YouTube de `promotedLexical`, que tv-admin n'utilise pas) : la reprendre telle quelle en ligne.

## Writinglab : recherche des chercheurs à interviewer (11/12/2026)

- Plainte de la journaliste : « le lab trouve peu de chercheurs ». Le nœud n8n « Claude — contacts (vivier) » (après « Claude — préparer »,
  source `n8n/writinglab-claude-contacts.js`) demande 6 à 8 personnes en trois cercles (auteurs cités, autres équipes qui publient sur le
  sujet, voix indépendantes et francophones), 8 recherches web, et écarte la liste `exclure` envoyée par la page (fiches de l'article
  et personnes déjà proposées). Une personne pertinente sans adresse publiée reste proposée.
- La page prépare les mails des 3 meilleures (adresses publiées d'abord) ; les autres restent dans « 🔭 Autres chercheurs trouvés » de la
  fenêtre Interviews (gardées 7 jours dans le navigateur, `wl-pistes-v1`), avec « ➕ Préparer le mail » et « 🔎 Chercher d'autres
  chercheurs » (nouvelle recherche qui n'en redonne aucun).
- **Pas toujours les mêmes** (la journaliste : « il propose trop souvent les mêmes personnes ; à force, elles vont se dire qu'elles ne
  travaillent pas pour nous ») : la page envoie aussi `deja`, les personnes déjà sollicitées pour d'AUTRES articles (`dejaAilleurs`).
  L'Assistant ne les remet plus dans `contacts` ; seules celles qui travaillent précisément sur le sujet de l'article reviennent, à
  part, dans `deja_interroges` (2 au plus). La page les montre sous « 💡 Déjà interrogés pour d'autres articles » (« Avez-vous pensé
  à … ? », avec l'article d'origine et si la personne avait répondu) : jamais de mail préparé d'office pour elles, la journaliste décide.

## Writinglab : les mails d'interview (15/12/2026)

- **Premier mail** (nœuds n8n « Claude — préparer », constante `PREMIER_MAIL`, et « Mail — statut de l'article ») : il s'ouvre sur le travail
  de la personne, puis la demande, les questions, et Posthumain en une seule phrase à la fin. Pas d'argumentaire, pas de résumé de l'article.
  Le fait précis de l'ouverture vient de `pourquoi`, trouvé par la recherche (`n8n/writinglab-claude-contacts.js`) : jamais inventé.
  Échéance d'office : un jour précis, 3 jours ouvrés plus tard (jamais « 48 heures » : règle anti-spam).
- **Tri des messages reçus** (`supabase/functions/_shared/reponse.ts`, règles fixes, sans IA) : la personne a-t-elle répondu à nos
  questions ? Notre propre mail recopié dessous est d'abord retiré, puis : la moitié des questions recopiées ou numérotées, chacune suivie
  d'un vrai texte, ou le téléphone, ou un texte LIBRE (ni numéro, ni question recopiée) qui parle du sujet : 120 mots et la moitié des
  questions touchées, ou 200 mots et une seule (`sujets` : deux mots importants de la question dans sa réponse ; français et anglais). Colonnes `wl_fiches.reponse_tri` (`repondu`, `a_verifier`, `pas_de_reponse` ; null =
  fiche d'avant, traitée comme avant) et `reponse_tri_par`. Appelé par `wl-db` à chaque message rangé (jamais bloquant) et par `wl-tel`
  `reponse_tri` quand un membre tranche dans la fiche. Les réponses automatiques sont repérées avant, par la relève n8n.
- **Remerciement** : au passage à `repondu`, `mailMerci` le prépare dans le fil (colonnes `suite_*`, texte fixe), à valider comme toute
  réponse. Il dit que les propos peuvent paraître tels quels et que l'article reste modifiable. Une relecture promise (mails d'avant le
  11/12/2026) est tenue : autre texte, et un avertissement dans la fiche. Le mail des passages (`wl-citations`) le remplace s'il attend encore.
- Déploiement : `wl-db`, `wl-tel`, `wl-citations`, `wl-etat` importent `../_shared/reponse.ts` (code épinglé par commit, lu sur GitHub).
  Tests : `deno test supabase/functions/_shared/reponse_test.ts`.

## Writinglab : pièces « à vérifier » et confiance par journaliste (16/12/2026)

- Jonathan : un chercheur répond souvent de son adresse personnelle, c'est reconnaissable ; mais une personne malintentionnée pourrait créer
  une adresse au nom du chercheur et se répondre. Donc : reconnaître le nom ne suffit jamais seul, c'est un RÉGLAGE PAR JOURNALISTE.
- `_shared/identite.ts` (`memePersonne`, calcul de texte, sans IA) : le nom du contact ou son identifiant d'origine est-il dans l'adresse ?
  Au moindre doute, non. Réglé sur les contacts du lab au 16/12/2026 (79 adresses, 6 156 croisements entre personnes : aucun faux oui).
- `_shared/confiance.ts` : codes `nom`, `autre`, `telephone`, `webmail`, `courte` ; réglage `confiance_pieces` de `wl_reglages`
  (`{ membre: [codes] }`, vide par défaut). Posé chez le Comptable (« 🛡️ Confiance par journaliste », rédacteur en chef seul, action
  `confiance` de `wl-push`), lu par `recompenser` dans `wl-db`. L'adresse de l'équipe est toujours à vérifier. Le motif garde la trace
  (« validé d'office (confiance) : … ») et le rédacteur en chef reste prévenu à chaque gain.
- Déploiement : `wl-db`, `wl-push`. Tests : `deno test --allow-read supabase/functions/_shared/identite_test.ts`.

## Writinglab : le Correcteur (relecture des brouillons, fonction `wl-relecture`)

- Reprend la relecture du lundi (skill `posthumain-revision:revise-article` + audit des sources + audit des graphiques) en
  traitement par lot Anthropic ; `tic` toutes les 2 min (pg_cron « writinglab-relecture-tic », secret `relecture_cron_secret`).
- Le texte du skill est recopié AUTOMATIQUEMENT dans `wl_reglages` (`relecture_skill`, `relecture_guide`, `relecture_skill_version`)
  par la GitHub Action du dépôt privé `claude-posthumain-article-corrector` à chaque fusion sur main (action `skill_maj`, secret
  `relecture_skill_secret`) : GitHub est la seule source, ne jamais le modifier à la main ni le mettre dans ce dépôt public.
- **Modèle de la relecture : Opus 5.6, recherches web plafonnées** (21/12/2026, idée de Jonathan : Opus 5.6 pour vérifier les faits,
  croiser les sources et retirer les tics d'IA, Opus 5.5 pour écrire ; « j'ai pas envie d'augmenter les coûts »). Deux réglages de
  `wl_reglages`, lus au lancement et notés sur la relecture (`meta.modele`, `meta.recherches`), sans redéploiement : `relecture_modele`
  (`claude-opus-5-5` ou `claude-opus-5-6` ; absent = 5.5) et `relecture_recherches` (1 à 15 ; absent = 15). Retour arrière = supprimer
  ces lignes. **Plafonds choisis par Jonathan le 22/12/2026 : 7 pour les actus, 11 pour les enquêtes premium** (tag `premium` ;
  réglage `relecture_recherches_premium`, absent = celui des actus). Repère : sur 45 relectures, Opus 5.5 faisait 5 recherches en
  moyenne, 10 au plus, et plus de 6 une fois sur quatre ; une recherche de plus coûte environ 3 centimes. Même tarif (4 $ / 20 $), mais Opus 5.6 cherche plus (sa documentation le dit). Essai sur le même brouillon (guide
  « premier employé IA ») : 5.5 = 4 recherches, 20 corrections, 1,50 € ; 5.6 sans plafond = 15 recherches (le maximum), 29 corrections,
  1,80 € ; 5.6 plafonné à 6 = 31 corrections, 1,40 €, dont une erreur dangereuse que 5.5 n'avait pas vue. Une seule mesure : comparer
  le coût moyen des relectures à celui d'avant (1,27 € sur 30 jours) avant de toucher au plafond. Essai d'un autre réglage sur un
  article (secret du tic, sans notification, lancé même si une relecture existe) : action `essai { post_id, modele, recherches }`.
  Sur un article déjà corrigé ou publié, rejouer plutôt la relecture d'origine sur le texte qu'elle avait lu : `essai_rejouer { id,
  modele, recherches }` (22/12/2026 ; écarter la ligne d'essai une fois lue).
  Pour savoir si les corrections en plus sont JUSTES et pas seulement nombreuses : `essai_duel { ancien, nouveau }` envoie deux
  relectures du même texte au juge des comparaisons, à l'aveugle (ligne `wl_comparaisons` sous un post_id « duel:… », verdict
  « ia » = nouveau, « journaliste » = ancien ; à écarter une fois lue). Pour un duel honnête, rejouer les DEUX le même jour.
  **Résultat des 5 duels du 22/12/2026** (guide premier employé IA, actu OpenAI, implant cérébral, robots sur Internet, peur d'oublier
  de penser ; juge Opus 5.5, à l'aveugle, Opus 5.6 placé 3 fois en A et 2 fois en B) : Opus 5.6 gagne les 5 ; note globale 8,1 contre
  6,7 en moyenne, faits 8,3 contre 6,7 ; 7 erreurs corrigées par lui seul (0 pour 5.5), 2 erreurs introduites, légères et de style
  (6 pour 5.5, dont des faits périmés laissés en place). **Coût : +31 % sur ces 5 textes (5,81 € → 7,62 €), +44 % sur les 4 actus** :
  il ouvre les 35 pages permises à chaque fois (5.5 : 13 à 27). Le levier de coût est donc le nombre de pages, pas les recherches.
  Graphiques, conversion en actu premium, juge des comparaisons et légendes restent sur Opus 5.5. L'Usine (écriture) aussi : Opus 5.6
  écrit plus court, et la consigne officielle pour l'allonger coûte 15 à 25 % de plus.
- Graphiques refaits : skill `generate-charts` de l'Usine (Skills API, version latest), en appel direct en tâche de fond (pas de lot),
  avec Opus 5.5 (`MODELE_GRAPHIQUE`, environ 1,40 € par graphique). Sonnet 5.5 essayé puis refusé le 26/11/2026 (« 1,9 millions », échelle
  moins bien calée) : ne pas rebasculer sans essai comparé à l'œil. Essai sans risque sur une relecture d'essai (secret du tic) :
  action `essai_graphique { id, k }`.
- **Légende d'un graphique : jamais du texte libre de l'IA** (25/12/2026, Jonathan : « il m'a inséré sa réponse, genre je ne peux pas corriger
  cette légende ») : `proposer_legende` reçoit la légende dans un champ à part (outil `rendre_legende`, `lireReponseLegende` dans `blocs.ts`),
  et l'IA peut répondre « rien à changer », affiché en message sans rien proposer. Elle compare à la légende lue DANS l'article. Un graphique
  refait arrive avec sa propre légende : tant qu'il attend la validation, le lab le dit au lieu de réécrire celle de l'ancienne image. L'audit
  classe « juste » un graphique exact même si des chiffres plus récents existent (avant : « peut rester » et « à remplacer » à la fois).
- **Refaire un graphique et partir** (25/12/2026, Jonathan : « j'aimerais pouvoir refaire le graphique, faire autre chose en même temps ou
  quitter ») : la refonte se faisait déjà sur le serveur (30 à 50 s), mais l'écran ne le disait pas et fermer perdait les cases cochées. Une
  pastille `fond({ libre: true })` suit l'avancement dans tout le lab (`rlGrapheEnFond`), sans avertissement quand on quitte ; `voir` ajoute le
  bouton « Voir ». Les choix (cases, titre, légendes en cours) sont gardés dans le navigateur (`wl-rl-choix`), effacés une fois la relecture
  validée ou écartée. La notification ouvre directement la relecture (`#relecture-<id>`). Une légende demandée se retrouve aussi au retour,
  mais il faut garder le lab ouvert (appel direct). Banc : `node scripts/correcteur-banc/essai.mjs` (tout doit être ✓).
- Relecture automatique (`relecture_auto` : `actif`, `jours`, `heure`) : les jours cochés, de l'heure réglée jusqu'à 19 h (au moins 4 h), chaque `tic`
  lance la relecture des brouillons du jour créés depuis plus de 20 minutes et pas encore relus (27/11/2026 : avant, 4 h seulement après l'heure).
  Seulement les articles de l'Usine : post présent dans `usine_rapports` ou dans un événement « brouillon » de `usine_evenements` ; un article
  écrit à la main ne se relit qu'à la demande.
- Rien n'est écrit dans Ghost sans validation humaine (rédacteur en chef, ou journaliste les jours ouverts, voir ci-dessous) ; seul le Lexical est envoyé (blocs protégés intacts).
- **👩‍💻 Validation par la journaliste** (26/11/2026) : `relecture_auto.journalistes` = jours (0–6, heure de Zurich) dont les relectures
  s'ouvrent aussi aux journalistes (vide par défaut = rédacteur en chef seul). Les enquêtes premium (tag `premium`, `meta.premium`) leur sont
  ouvertes quel que soit le jour (21/12/2026 : celle de la semaine est relue le lundi, elle restait cachée à la journaliste). Elles ont alors `liste`, `detail`, `valider` (jamais `tout`),
  `refaire_graphique`, `appliquer_graphique` sur ces relectures-là, et la notification « prête ». Jamais : lancer, écarter, convertir en actu
  premium, réglages, coûts, comparaisons. Droits vérifiés côté serveur (`pourJournaliste`) ; `validee_par` garde qui a validé.
  Tests hors ligne : `deno test supabase/functions/wl-relecture/blocs_test.ts`.
- **🔗 Liens des sources** (08/12/2026, `liens.ts`) : au lancement de chaque relecture, le lab ouvre lui-même chaque lien de la carte des
  sources depuis Supabase (Europe), sans cache et sans IA (le web_fetch d'Anthropic sert des copies en cache : le 08/12, LégisQuébec en
  panne avait été jugé « ok »). Signaler, jamais bloquer : plafond 25 s, toute erreur = relecture sans vérification. Pas de fausse alerte :
  401/403/429/451/999 = « protégé » (jamais mort) ; 404/410 = page introuvable, 5xx ou pas de réponse = site en panne, seulement après
  DEUX échecs à 3 s d'écart. L'adresse d'ARRIVÉE compte (15/12/2026, lien du BLS) : une source qui mène à une page d'accueil est « accueil », à corriger, même si
  le site refuse ensuite les robots ; `verdictsLiens` interdit alors « vérifiée » dans l'audit. Essai libre : `diag_liens { urls }`. Les liens morts sont donnés au Correcteur (il propose un remplaçant, lui-même revérifié à la fin) et affichés
  dans l'écran de validation (« 🔗 Liens qui ne s'ouvrent pas »). Diagnostic gratuit (secret du tic) : action `diag_liens { post_id }`.
  Tests hors ligne : `deno test supabase/functions/wl-relecture/liens_test.ts`.
- **📄 PDF : jamais un gros** (22/12/2026, `liens.ts`, bloc « PDF ») : premier jour sur Opus 5.6, la relecture de l'actu « robots et
  panneaux solaires » a échoué (« prompt is too long: 1005094 tokens > 1000000 »). Le plafond `max_content_tokens` de web_fetch ne vaut
  que pour le TEXTE : un PDF entre entier dans la requête, pages en images comprises (documentation d'Anthropic ; 500 Ko = environ
  125 000 tokens), et un rapport annuel la remplit à lui seul. Cause très probable, non prouvée : un lot en erreur ne rend pas la liste
  des pages ouvertes. Trois protections : 1. le lab note quelles sources sont des PDF et leur poids (`pdf`, `poids` dans `meta.liens`)
  et le dit au Correcteur (`notePdfPourIA`) ; 2. règle du contrat (`REGLE_PDF`) : PDF courts seulement, jamais plus de 2 Mo
  (`PDF_MAX_OCTETS`), 2 par relecture, sinon la page web qui donne le fait (verdict « ok » permis s'il est écrit dans la note) ;
  3. si l'erreur arrive quand même, la relecture repart UNE fois, du début, sans aucun PDF (`reessayerSansPdf`, `meta.sans_pdf`,
  `meta.erreur_1`). `resultat.stats.pdf` = nombre de PDF ouverts. À savoir : une relecture en erreur n'est PAS relancée par
  l'automatique (l'article compte comme déjà tenté ce jour-là) : bouton « Relire ».
- **Vega commande le Correcteur** (31/12/2026, demande de Jonathan) : son assistant (os.posthumain.com, dépôt `posthumanos`, fonction
  `vega-ateliers`) envoie `vega` (sa connexion Supabase) à la place de `token` ; la base confirme avec `vega_chief` que c'est le rédacteur en
  chef. Gestes permis : `GESTES_VEGA`. Vega lit aussi `wl_relectures` (`resultat`, `graphes`, `blocs`, `meta`) : garder ces noms, ou
  adapter `vega-ateliers/logic.ts` en même temps.
- Déploiement : `index.ts`, `blocs.ts`, `premium.ts`, `comparaison.ts`, `equipe.ts`, `kb.ts`, `liens.ts` (copies identiques à celles de wl-tel).
- **⚖️ IA contre la journaliste** (25/11/2026, `comparaison.ts`, table `wl_comparaisons`) : mesure si le Correcteur relit aussi bien que la
  journaliste les articles de l'Usine. Chaîne À PART des relectures : la version d'origine vient de l'historique Ghost (`post_revisions`,
  raison `initial_revision`), le Correcteur la relit à l'aveugle (même requête qu'une relecture), puis un juge compare les deux relectures
  sous les noms A / B, en alternance d'une comparaison à l'autre (il ne sait pas laquelle vient de l'IA). Une comparaison n'écrit jamais dans Ghost, ne refait aucun
  graphique et n'apparaît jamais dans « Prêtes à valider ». Suivi par le même `tic`, après les relectures et sans pouvoir les bloquer ;
  contrôle du lundi matin réglable (`comparaison_auto` dans `wl_reglages`, désactivé par défaut). Page : section du bureau du Correcteur
  et bouton « ⚖️ Comparer à la journaliste » des articles publiés. Tests hors ligne : `deno test supabase/functions/wl-relecture/comparaison_test.ts`.
  Diagnostic gratuit de l'historique d'un article (secret du tic) : action `diag_revisions`.

Champs d'aide obligatoires (le test échoue sinon) : sur chaque poste `aide` (une phrase pour les humains), `exemples`
(au moins 2 phrases à dire au ☎️) et `aiguillage` (ce qu'on lui transmet) ; sur chaque capacité `nom`, `aide`, `fournir`
et `exemples`. Les stations du plan sans IA (Courrier, Marbre, Radar, Votes) et les bureaux humains (chef, journaliste)
ont leur aide dans `stations`.

Une nouvelle action `api('…')` dans app.js doit être l'exécuteur d'une capacité, ou figurer dans `interne`
avec sa raison, sinon le test échoue. De même, toute action de `wl-tel` est l'exécuteur d'une capacité ou figure dans `interne_tel`.

Exemple complet (poste « Documentaliste » + capacité « dossier_archives ») et description de tous les
champs : **`CONTRIBUTING-writinglab.md`**.

## Writinglab : mails marketing (bureau Marketing → ✉️ Mails marketing)

Un type de mail = une entrée dans `shared/wl-mails.json` (gabarit, blocs ou emplacements éditables, consignes de l'IA, réglages,
canal d'envoi). Pour une source déjà gérée (`ghost_automation` : mail d'une automation Ghost ; `n8n_gabarit` : gabarit HTML figé
d'un workflow n8n), aucun code : `node scripts/wl-catalogue.mjs --ecrire` recopie la déclaration dans `writinglab/app.js`
(marqueurs MAILS-DEBUT/MAILS-FIN) et `supabase/functions/wl-mails/types.ts`, puis le test doit afficher ✓ ; redéployer **wl-mails**
avec `index.ts`, `lexique.ts`, `types.ts`, `equipe.ts` et `kb.ts` (copie de `_shared/kb.ts`, à garder identique). La capacité
☎️ `mails_marketing` prend ses valeurs de `"@types_mails"` (liste résolue par le script).

- Serveur : `supabase/functions/wl-mails` (rédacteur en chef vérifié côté serveur ; `config` en lecture publique pour n8n).
  Conversion Lexical ⇄ blocs testée hors ligne : `deno test supabase/functions/wl-mails/lexique_test.ts`.
- Ghost exige un jeton de personnel (secret Supabase `GHOST_STAFF_API_KEY`) pour les automations et les aperçus/tests de mails.
- n8n lit les réglages à chaque passage avec repli sur les valeurs d'origine : « Série de bienvenue (leads Meta) »
  (O2KTg4ei7beStC6g) et le nœud « Grand Format » du workflow « Best-of premium mensuel » (dSPO5tEWq09YPvk1, déclencheur quotidien
  9h45 avec arrêt silencieux hors du jour réglé). Le gabarit HTML du Grand Format ne se modifie jamais depuis le lab.
- Page (27/10/2026) : le panneau Marketing ne montre que des cartes ; l'édition se fait dans un **studio plein écran** (`mlStudio` dans
  app.js) : texte directement éditable sur une feuille blanche (même grammaire **gras** / *italique* / [lien](url) que `lexique.ts`),
  aperçu exact de Ghost rafraîchi seul ~1 s après chaque modification, onglets Écrire · Aperçu (téléphone) · Julien · Envoi · Versions.
- Historique : table `wl_mails_versions` (versions, sauvegarde de l'automation Ghost avant chaque écriture) ; réglages : `wl_reglages`
  (clé `mails:<type>`).

## Encarts des articles : cadeau et interview (28/11/2026)

- `encarts/articles.js` place les encarts dans les articles GRATUITS, comme un plugin de publicité : toujours entre deux paragraphes de
  texte, après le sommaire et au plus tôt après le 3e paragraphe, jamais près d'une image, d'un titre, d'un autre encart ou des sources,
  jamais sur un premium ni un actu premium ; au moins 5 paragraphes entre deux encarts ; pas de place = pas d'encart. Ne jamais forcer.
  Core Web Vitals (29/11/2026) : jamais d'insertion dans l'écran du lecteur ni au-dessus (emplacement sauté au profit du suivant, `vu()`
  dans articles.js) ; images à taille fixe ; script `defer` hors du chemin critique. Mesuré : CLS 0 à 375 px, y compris lecteur déjà descendu.
- **Tag interne `#sans-encarts`** (11/12/2026) : un article qui le porte ne reçoit aucun encart automatique (ni cadeau ni interview) ;
  `articles.js` le lit dans les classes du body (`tag-hash-sans-encarts`). Rien à faire côté Usine.
- Ordre (28/11/2026) : 1. interview (première place, après le 3e paragraphe : elle ne doit pas arriver trop tard) ; 2. cadeau, 5 paragraphes
  plus loin ; 3. une 2e interview d'un AUTRE chercheur, seulement dans les articles longs (`LONG` = 16 paragraphes de texte), vers les deux
  tiers. Jamais plus de 2 interviews. Sans interview à montrer (ou liste muette après `ATTENTE`), le cadeau prend la première place.
- **Abonnés premium : moins d'encarts** (16/12/2026, Jonathan : « ils voient tous les encarts, ça peut les saouler ; on pousse moins la pub pour
  eux ») : pas d'interview en haut, une seule vers les deux tiers (articles courts compris), choisie parmi celles qu'ils ont MANQUÉES :
  ni un article premium déjà ouvert, ni un encart vu `VUES_MAX` (3) fois. Mémoire dans leur navigateur (`localStorage` « ph-itw » : `lus`,
  `vus`), rien n'est envoyé. Rien à montrer = pas d'encart. Le cadeau reste pour eux jusqu'au 25/12 (les non-abonnés voient la promo à sa
  place), seulement dans les articles assez longs pour les deux.
  Le brief n'est pas concerné. Anonymes et inscrits gratuits : rien ne change.
- En service sur TOUS les articles gratuits depuis le 28/11/2026 : dernière ligne du Code injection (footer) du site, script épinglé par
  commit complet (`…@<COMMIT>/encarts/articles.js`). Une évolution du script ne se voit sur le site qu'après avoir changé ce commit.
- Avant toute modification du Code injection : sauvegarder l'ancienne version complète dans la table Supabase `site_sauvegardes`
  (`cle`, `sha256`, `contenu`) et vérifier que l'empreinte correspond à ce que Ghost renvoie ; puis écrire ancienne version + ajout.
  Outil (11/12/2026) : fonction `site-sauvegarde` (rédacteur en chef seulement, `{ token, cle, motif }`) : Supabase lit le réglage dans
  Ghost et le range avec son empreinte ; elle n'écrit jamais dans Ghost. Déploiement : `index.ts`, `equipe.ts`, `verify_jwt` désactivé.
- Brief du soir (29/11/2026) : l'encart interview est aussi en bas du brief, juste avant la signature (nœud n8n « Publie les briefs » du
  workflow « Posthumain — Radar + Usine articles », source `n8n/usine-publie-briefs.js`). L'encart est FABRIQUÉ par `wl-portrait`
  (GET `?rendu=mail&exclure=…&ref=…`, `remplirEncart` dans portrait.ts, gabarit lu au commit déployé) : toute évolution se fait dans le
  dépôt + redéploiement de wl-portrait, sans toucher au nœud. Deux cartes : gratuits (marqueur `data-ph-brief-cta`, status:free) et abonnés
  (`data-ph-brief-itw-paye`, status:-free) ; secours sans ces cartes si le ciblage échoue ; jamais une enquête déjà mise en avant dans le brief.
- **Rayons** (29/11/2026) : 5 grands rayons (`RAYONS` dans `wl-portrait/portrait.ts`, seule source : slugs des tags Ghost → rayon) — IA & numérique,
  Santé & vivant, Travail, argent & société, Sécurité & pouvoir, Planète & sciences. Un article prend les rayons de ses tags (classes `tag-…` du
  body côté site, tags Ghost des articles du brief côté mail) ; une interview a un rayon principal et un secondaire facultatif (`wl_portraits.rayon`,
  `rayon2`, `rayon_par`), classée selon ce dont le chercheur parle (le fond, pas le décor) : l'IA propose (`proposerRayons`, aussi en tâche de fond
  pour les interviews sans rayon), la journaliste corrige dans le studio photo (pastilles). Ordre : rayon principal de l'article, puis secondaire,
  puis les autres À DÉFAUT (choix de Jonathan : jamais d'article sans encart pour cause de rayon). La liste publique envoie `rayons` (table tag →
  rayon) ; ajouter un tag au vocabulaire de l'Usine = l'ajouter dans `RAYONS`.
- **Gabarits des mails : jamais de nom de police entre guillemets** (30/11/2026) : Ghost transforme `font-family:'Fira Mono'` en CSS invalide
  dans le mail, et Gmail / Outlook (nouveau) jettent alors TOUT le style de l'élément (bouton bleu souligné, marges perdues). Écrire
  `font-family:Menlo,Consolas,monospace` ; le site remet Fira Mono (`policeSite` dans articles.js).
- Encart cadeau : `offrir/encart.html` (source unique mail + web), arrêt automatique à la date `CADEAU_JUSQUAU`.
- Encart interview : gabarit `encarts/interview.html` (tables + styles en ligne, prévu aussi pour les mails), données de la fonction
  Supabase `wl-portrait` (GET public). Il ne renvoie QUE vers un article premium publié contenant l'interview, jamais vers un gratuit.
- **Encart interview allégé** (16/12/2026, Jonathan : trop long, répétitif, « ça fait peur de regarder ce qu'il y a dedans ») : les trois lignes
  vertes « > TIRÉ DE NOTRE ENQUÊTE PREMIUM », « > NOTRE QUESTION » et « > SA RÉPONSE » (ou « EXTRAIT DE L'INTERVIEW ») sont retirées du
  gabarit, rien d'autre : titre de l'enquête, « Nous avons interrogé : », question et réponse restent. Ne pas les remettre ; pour alléger
  encore, enlever du texte sans toucher aux tables (compatibilité des logiciels de mail). Ce qui suit décrit le reste de l'encart.
- Contenu de l'encart interview (28/11/2026) : le contexte d'abord. Bloc teinté de vert « > TIRÉ DE NOTRE ENQUÊTE PREMIUM » (ou ARTICLE
  PREMIUM) avec le titre en gros (29/11/2026 : trop discret avant), puis « Nous avons interrogé : », photo, nom,
  fonction, puis « > NOTRE QUESTION » (colonne `question` de `wl_portraits`) et le début de sa réponse, coupé avant ce que le lecteur veut
  savoir, « 🔒 La suite de sa réponse est réservée aux abonnés premium » (carte vert foncé bordée de vert qui se pose sur la fin du fondu :
  marge négative + ombre là où c'est pris en charge, simplement en dessous ailleurs) et le bouton « Lire toute sa réponse → ». La question est une
  version d'encart COURTE et percutante (≤ 120 caractères, `QUESTION_MAX`) de celle envoyée, en français, même sens et rien de plus :
  proposée par l'IA des coupes (`accroches`, liste `questions`), relue et modifiable par la journaliste (29/11/2026 : les questions telles
  quelles étaient trop longues, pas vendeuses). Sa RÉPONSE n'est jamais reformulée, seulement coupée, AU BORD DE LA RÉVÉLATION (29/11/2026, Jonathan :
  « trop tard » puis « trop tôt ») : le chercheur entre dans sa réponse, coupe juste avant l'élément le plus fort (chiffre clé, mot qui tranche,
  conclusion, conseil décisif), souvent au milieu de la phrase qui annonce sa chute. L'IA dit aussi à quelle question répond chaque passage. Sans question,
  le bloc QUESTION du gabarit est retiré et l'encart montre « > EXTRAIT DE L'INTERVIEW ».
- Fondu (29/11/2026) : les ~60 % derniers mots de sa réponse (5 à 18) s'assombrissent jusqu'à presque noir (`citationFondue`, portrait.ts : une couleur pleine par
  mot, pas de dégradé CSS, pour les mails). Champ `{{CITATION_HTML}}` du gabarit, seul champ non échappé ; le site le reçoit tout fait
  (`citation_html` de la liste publique).
- Propos rapportés (29/11/2026) : un entretien publié au style indirect (souvent par téléphone, « Selon lui, … ») n'a pas de citation entre
  « » assez longue. L'outil photo propose alors les phrases publiées (`phrases`, portrait.ts) ; le serveur décide seul : entre guillemets
  seulement ses mots exacts (passage publié entre « », ou sa réponse écrite), sinon phrase publiée mot pour mot affichée SANS guillemets
  (colonne `rapporte` de `wl_portraits`, champs OUVRE/FERME du gabarit vides).
- Photo du chercheur : choisie et validée par la journaliste dans la fiche du Writinglab (« Encart interview » → outil photo, capacité
  `portrait` du catalogue). Rien n'est publié sans la case « c'est bien la bonne personne ». La citation de l'encart est vérifiée mot
  pour mot par le serveur (`portrait.ts`). Le contact est prévenu dans le mail de relecture des citations (`wl-citations`,
  `MENTION_PHOTO_FR` / `MENTION_PHOTO_EN`) ; « Retirer la photo » supprime l'image et l'encart dès qu'il le demande.
- Pièces : la première photo validée d'une fiche (contact qui a répondu) rapporte 1 pièce à la personne qui l'a validée ; calcul dans
  `wl-db` (action `piece_photo`, clé `photo:<fiche_id>` dans `wl_pieces`), jamais dans la page. Le rédacteur en chef est prévenu.
- `wl-portrait` : table `wl_portraits`, bucket public `portraits`. Déploiement : `index.ts`, `portrait.ts`, `equipe.ts`
  (copie identique). Tests hors ligne : `deno test supabase/functions/wl-portrait/portrait_test.ts`.
- Photo des encarts (30/11/2026) : jamais la photo 400 px du bucket (~45 Ko) mais sa vignette 144 × 144 JPEG (~5 Ko, `vignette()` de portrait.ts,
  transformation d’images de Supabase Storage, `format=origin` pour rester en JPEG : pas de WebP, illisible dans Outlook classique).
- **Quel encart montrer : test qui apprend tout seul** (01/12/2026, Jonathan : « que ce soient petit à petit ceux qui convertissent qui
  soient montrés le plus souvent »). Tirage de Thompson (bandit, `portrait.ts` : `cumuler`, `forces`, `tirage`) sur « abonnements par
  affichage » = clics/affichage × abonnements/clic, demi-vie 30 jours. Le RAYON reste prioritaire : le tirage ne départage que les interviews
  de même rang. Clics/affichage : SITE seulement (vu = encart à moitié visible 1 s, lecteurs non abonnés, `mesurer` dans articles.js,
  sendBeacon texte brut → wl-portrait `stat`) ; les ouvertures d'un brief ne disent pas qui a vu l'encart. Abonnements/clic : tous les clics.
  Liste publique : chaque interview porte `b` (paramètres du tirage), le site tire à chaque page vue ; le brief tire côté serveur.
- Attribution : les liens portent `?ref=site-interview-<fiche>` (site) et `?ref=brief-interview-<fiche>` (carte non-abonnés du brief) ; Ghost
  garde ce `ref` comme source de l'abonnement (seul champ d'attribution exposé par l'API : pas les utm). Relevé `stats_maj` toutes les 3 h
  (pg_cron « writinglab-encarts-releve », secret `encarts_cron_secret`) : clics des liens des briefs (API links : jeton de personnel
  `GHOST_STAFF_API_KEY`, la clé d'intégration reçoit 403) et événements d'abonnement. Tables `wl_encart_stats` (jour, fiche, canal,
  vus, clics), `wl_encart_conversions` ; bilan : vue `wl_encart_bilan`. Pas de n8n.
- Suivi dans le Writinglab : bureau du rédacteur en chef → « 📈 Encarts interview » (`docEncarts` dans app.js, action `bilan` de wl-portrait,
  rédacteur en chef vérifié côté serveur) : totaux, par interview vus / clics / clics du brief / abonnements, et « chances d'être choisie »
  (part des tirages de Thompson gagnés, tous rayons confondus).

## Prompts réservés aux abonnés premium (30/11/2026)

- Pour qui n'est pas abonné premium (anonyme ou inscrit gratuit), tout prompt d'article ne montre que son début (~35 % des mots, 6 à 16),
  en fondu vers le noir, puis « 🔒 La suite de ce prompt est réservée aux abonnés premium » + « Débloquer le prompt ». Le bouton Copier
  reste en haut à droite et ouvre la fenêtre d'abonnement (même composant que les sources verrouillées, classes `ph-srcm-*`).
- Verrou VISUEL dans `interactions.js` (section 6, `inscrire` / `verrouiller` / `statutMembre`) : vaut pour tous les articles existants,
  mais le texte reste dans le code HTML. Statut lu sur `/members/api/member/` (`paid`), mémorisé (`localStorage` « ph-paye ») pour ne pas
  faire clignoter le prompt des abonnés. Les briefs ne contiennent pas les articles : rien à verrouiller dans les mails.
- Vrai verrou (nouveaux articles, Usine) : chaque prompt en deux cartes Ghost, l'amorce pour non-abonnés et le prompt entier pour
  `status:-free` ; Ghost n'envoie la carte payante qu'aux abonnés (vérifié le 30/11/2026 sur la carte vote).
- Mode clair du site (`html.white-mode`, qui force « body * { fond blanc ; texte noir !important } ») : toujours prévoir la version claire
  (règles `html.white-mode body …` plus spécifiques) ; le fondu des mots est en style en ligne !important, vers le blanc en mode clair,
  recalculé quand le lecteur change de mode.
- « Débloquer le prompt » ouvre les offres (mensuel / annuel) SANS l'offre gratuite, comme « Débloquer les sources » : au clic, la classe
  `posthumain-paid-paywall` sur `<html>` ; le footer du site (`injectHideFreePlanIntoPortal`, Code injection) injecte alors dans la fenêtre du
  Portal la règle qui cache `.gh-portal-product-card.free`. Classe retirée quand le Portal se ferme. Inscrit gratuit connecté : `#/portal/account/plans`.
- `interactions.js` est épinglé par commit complet dans le footer depuis le 30/11/2026 (comme articles.js) : changer le commit après
  chaque évolution, avec la sauvegarde du Code injection d'abord.

## Crédit « © Posthumain » des couvertures (01/12/2026)

- La légende de couverture de Ghost (`feature_image_caption`) n'est plus remplie : dans les mails, Ghost met 32 px de vide sous la
  légende. Le nœud n8n « Construit le post Ghost » ne l'envoie plus ; ne pas la remettre (ni dans un autre chemin de création).
- Le crédit est posé SUR l'image par `interactions.js` (section 5 bis, `CREDIT_CSS`) : collé au coin bas gauche comme un onglet,
  fond vert foncé semi-transparent, sans bordure, articles du site seulement (pas les mails). Pseudo-élément absolu : pas de CLS.
- Les 292 anciennes légendes « © Posthumain » ont été vidées dans Ghost (liste dans `site_sauvegardes`, clé
  `ghost_feature_image_caption`, pour revenir en arrière). Les légendes écrites à la main (crédit d'agence, phrase) restent.

## Interviews dans les actus premium (28/11/2026)

- Dans une ACTU PREMIUM (tag `actu-premium`), les réponses de la personne interviewée ne se lisent qu'APRÈS le paywall, dans
  « La stratégie Posthumain » : c'est ce que l'abonnement débloque. Avant le paywall : la mention du début d'article (mode `chapo`)
  et au plus UN rappel sans citation, de préférence peu avant le paywall. Jamais plus de deux évocations avant le paywall.
- La section est mise en avant par son nom : la mention du début dit toujours que les réponses se lisent dans « La stratégie
  Posthumain » ; le rappel la nomme dans 2 articles sur 3 (tirage stable par article, pour ne pas devenir mécanique). Elle n'est nommée
  que si l'article a bien ce titre. But : que le lecteur associe cette section à ce qui a le plus de valeur.
- Règle portée par le nœud n8n « Claude — actu premium » (workflow « Posthumain — Writinglab (la rédaction) », juste après
  « Claude — canal ») : source `n8n/writinglab-claude-actu-premium.js`, à recopier dans le nœud si elle change. Elle ajoute un principe
  à la consigne de l'Assistant (pas de filtre après coup) et ne bloque jamais : sans paywall ou sans paragraphe après lui, rien ne change.
- Enquêtes premium et articles gratuits : placement des citations inchangé.

## Sources repliables (11/12/2026)

- Idée de Jonathan : la liste des sources, interminable, cache la fin de l'article et les commentaires (aucun commentaire reçu). Elle est
  donc REPLIÉE par défaut ; un clic sur un appel de note `[N]` l'ouvre puis le navigateur saute à la source comme avant. Rien ne se
  referme tout seul (il craint les bugs) : le lecteur referme par la barre, par « Masquer les sources » en bas de liste, ou par
  « ↩ Reprendre la lecture », qui le ramène à l'appel de note puis referme la liste (elle est alors sous l'écran : rien ne saute).
- **En service par `sources/repli.js`, dernière ligne du Code injection (footer), épinglé par commit complet.** Rien n'est changé dans
  les articles : ni l'Usine, ni Ghost, ni les mails, ni le Correcteur, ni `wl-motion` ne voient de différence. Le HTML servi garde la
  liste entière et visible (moteurs de recherche, lecteurs sans JavaScript) ; le script la replie dans la page du lecteur. NE PAS
  faire produire un `<details>` par l'Usine : c'est ce qui casserait les outils qui lisent la carte des sources.
- Sans danger par construction, au moindre doute il ne touche à rien : articles publiés à partir de `DEPUIS` (11/12/2026 ; les anciens ne
  changent pas, `?sources=repli` pour essayer sur l'un d'eux) ; seulement la liste standard (`<ol>` enfant direct du contenu, `<li
  id="source-N">`, au moins `MINI` = 3) ; seulement si elle est entièrement SOUS l'écran (Core Web Vitals) ; arrivée sur une ancre, page
  rechargée ou retour arrière : il attend que le navigateur ait placé le lecteur (sans cela, une arrivée sur l'ancre des commentaires
  donnait un décalage de 0,05) ; sources derrière un paywall : pas dans la page, `paywall-sources.js` garde la main.
- Essais (page d'essai, 1440 et 390 px) : 18 cas, CLS 0 partout. Toute évolution : rejouer ces cas avant de changer le commit du footer.
- 12/12/2026 (commit e438a12 dans le footer, sauvegarde `site_sauvegardes` id 23) : un seul « ↩ Reprendre la lecture » à la fois (chaque clic sur
  un appel de note en laissait un de plus, vu par Jonathan) ; la ligne « Sources principales » est cachée sur le site une fois la liste
  repliée (doublon avec la barre), seulement sous l'écran, remise à l'impression. Elle reste dans le HTML : mails, lecteurs sans JavaScript
  et outils qui repèrent la carte des sources (Correcteur, `wl-motion`). Ne pas la retirer de l'Usine ni des skills : la liste des mails
  n'aurait plus de titre.
- Clic sur un appel de note : le script ouvre la liste et y conduit le lecteur lui-même, SANS écrire `#source-N` dans l'adresse (bug vu
  par Jonathan le 11/12/2026 : avec l'ancre, recharger la page après être remonté renvoyait sur la source, sans le bouton « Reprendre la
  lecture »). Liste non repliée (ancien article) ou source absente (paywall) : saut d'ancre d'origine, inchangé.
- L'édito « Voici ce que je pense vraiment de l'IA » (premier essai) porte sa propre carte `<details class="ph-sources">` avec ses styles
  (carte « web seulement », la liste d'origine restant en carte « e-mail seulement ») ; le script du site le reconnaît, ne replie rien
  et lui apporte seulement ses gestes. Ne pas reproduire ce montage ailleurs.

## Guides : procédures à suivre étape par étape (21/12/2026)

- Jonathan : « si on fait un guide, les gens doivent vraiment pouvoir le suivre et faire un truc concret, étape par étape » ; et sur le
  site, « que ça reconnaisse là où on guide la personne, avec des pastilles, comme les PDF de procédures des journalistes ; un truc
  simple, pas du HTML partout, et sans casser la mise en page des mails ».
- **Une seule convention, aucun HTML particulier** : chaque étape d'une procédure s'ouvre par un `<h3>` « Étape N : action », numérotées
  dans l'ordre à partir de 1 ; une suite de clics dans une étape = `<ol>` simple. Plusieurs procédures : chacune repart de « Étape 1 : »
  sous son `<h2>`. Dans le mail, le RSS et sans JavaScript, c'est un texte normal : rien à faire côté Ghost ni côté mails.
- **Les règles sont dans les skills, dans leurs dépôts** (21/12/2026, Jonathan : « il faut que ça soit écrit dans leur dépôt,
  ces skills-là sont automatiquement mises à jour pour l'Usine ; ce sont aussi celles que j'installe via les plugins ») : écriture =
  section « Guide pratique — la procédure pas à pas » de `write-enquete-premium` (dépôt `claude-ghost-posthumain-investigator`,
  plugin 1.5.0) : chaque étape vérifiée sur l'aide officielle du moment (jamais un menu, un bouton ou un prix de mémoire ; ce qui
  n'a pas pu être vérifié est dit dans la phrase), disponibilité France / Belgique / Suisse / Canada, date de vérification écrite,
  consignes prêtes à copier, procédure derrière le paywall, captures officielles. Actus et guides gratuits = mêmes règles, sous-section
  « Procédure pas à pas » de `write-article` (dépôt `claude-ghost-redactor`, plugin 1.8.0 ; sans budget pour vérifier sur l'aide
  officielle, pas de procédure : le nœud n8n ne donne des pages en plus qu'aux premiums). Relecture = §12 du guide de révision de
  `revise-article` (dépôt `claude-posthumain-article-corrector`, 0.7.8). Une règle de guide se change LÀ, jamais dans n8n ni dans
  `wl_reglages` : la fusion sur main la pousse à l'Usine (Skills API), au Correcteur (`relecture_skill`, `relecture_guide`) et aux plugins.
- **Usine** : nœud n8n « Guide pratique — consignes » (workflow « Posthumain — Radar + Usine articles », entre « Budget & sortie unique »
  et « Claude — recherche + redaction », source `n8n/usine-guide-pratique.js`, à recopier dans le nœud si elle change). Pour un PREMIUM
  dont `Radar.Format = guide` seulement, il ne fait que deux choses : dire au rédacteur que la section du skill s'applique, et lui
  donner 17 pages web_fetch de 8 000 tokens (au lieu de 7 × 5 000 : c'est un réglage de la requête, pas une règle d'écriture).
  Tout autre article repart tel quel ; à la moindre erreur aussi (il ne bloque jamais).
- **Site** : `guides/procedures.js`, dernière ligne du Code injection (footer), épinglé par commit complet. Il reconnaît une suite d'au
  moins 2 intertitres « Étape 1, 2, 3… » de même niveau, enfants directs du contenu, et pose : carte à pastille numérotée, « Étape 2 sur 6 »
  (sans le total s'il y a un paywall dans la page), bouton « Marquer l'étape comme faite » (mémoire du navigateur, `localStorage`
  « ph-guide », rien n'est envoyé), petites pastilles sur les `<ol>` de l'étape. Articles publiés à partir de `DEPUIS` (21/12/2026 ;
  `?guide=procedures` pour essayer sur un ancien). Mode clair prévu ; le thème impose un fond vert à tout `<button>` : garder les
  règles `.gh-content .ph-et-fin button`.
- Core Web Vitals : une étape n'est mise en forme que sous l'écran, ou au-dessus avec la page recalée ; celle que le lecteur a sous les
  yeux en arrivant (page rechargée, ancre) reste en texte simple jusqu'à ce qu'il l'ait quittée. Essais du 21/12/2026 sur une vraie
  page (390, 768, 1100 et 1860 px, sombre et clair, arrivée en haut / au milieu des étapes / sous les étapes, avec et sans paywall) :
  CLS 0 partout, aucun décalage du texte lu. Le bouton est un `<div>`, jamais un `<p>` : les encarts (`articles.js`) ne se posent
  qu'entre deux paragraphes, donc jamais contre lui. Toute évolution : rejouer ces cas avant de changer le commit du footer.

- **Correcteur** : les intertitres `<h3>` et les listes sont des blocs MODIFIABLES pour lui (images et cartes : protégées). Un seul
  « Étape N : » réécrit et la procédure n'est plus reconnue par le site. La règle est dans son skill (§0 et §12 du guide de révision,
  inventaire et vérification du SKILL.md) : début « Étape N : » et numérotation intacts, étapes ni fusionnées ni raccourcies, menus /
  boutons / prix changés seulement sur preuve de la page officielle de l'éditeur, captures laissées en place. Rien dans
  `relecture_lundi` (la section E posée à 15 h 40 le 21/12 en a été retirée le soir même, doublon).
  C'est une consigne, pas un verrou : à durcir dans `blocs.ts` (refuser une correction qui retire « Étape N : ») si elle ne suffit pas.

## Guides : captures d'écran officielles dans les étapes (21/12/2026)

- Jonathan : « montrer de vraies captures d'écran issues de guides officiels ; pas de chez nous, trop complexe ; 2-3 images de plus,
  que pour les guides, concentrées dans les parties guide ; ma journaliste validera, comme pour les images normales ».
- **Rédaction** (règle 5 de la section « Guide pratique » du skill d'enquête) : une capture se déclare comme une photo, `[[PHOTO_n]]` seul sur sa ligne
  DANS l'étape, avec `capture: true`, `show`, `caption`, `maker`, `maker_domains`, `page_urls` (pages officielles où elle figure) et
  `image_url` si connue. 3 au plus, une par étape, aucune avant le paywall ; avec des captures, une seule vraie photo, placée avant.
- **Usine** (workflow « Posthumain — Radar + Usine articles », cinq nœuds, aucun nœud existant modifié) : « Photos — recherche » refuse
  toute capture (son contrôle ne garde que `photo` ou `render`) et laisse le marqueur. « Captures — recherche »
  (`n8n/usine-captures-recherche.js`, après « Photos — figures ») reprend ces marqueurs : pages et images des DOMAINES DE L'ÉDITEUR
  seulement (`maker_domains`, https), 6 images au plus par capture, contrôle à l'œil (vraie capture d'interface, écran exact, lisible,
  rien de privé, pas de filigrane ; français préféré, autre langue signalée), jamais la même image pour deux étapes, 150 s au plus.
  Puis « Captures à téléverser ? », « Ghost — upload capture » (copie de « Ghost — upload photo »), « Captures — figures »
  (`…-figures.js` : rend la ligne de « Photos — figures » + `captures`), et « Captures — insertion » (`…-insertion.js`, entre
  « Construit le post Ghost » et « Photos — insertion ») qui remplace le marqueur par la figure, crédit « © éditeur ».
- **Sans danger par construction** : les captures n'ont pas de marqueur à elles. Un marqueur non servi (page absente, contrôle en
  panne, nœud en erreur) est retiré par « Photos — insertion » comme toute photo introuvable. Essais hors ligne du 21/12/2026 (17 cas,
  dont le vrai « Photos — insertion » à la suite) : `/home/claude/guide/essai-captures.js` de la session.
- **Ni recherche inutile ni faux rapport** (21/12/2026, Jonathan : « pourquoi ça fait un coup inutile, pourquoi le rapport est faux ? ») :
  dans le champ photos, la capture s'écrit `"placeholder": "CAPTURE:[[PHOTO_n]]"` (le marqueur du texte reste `[[PHOTO_n]]`). « Photos —
  recherche » ne lui trouve alors pas de description : elle ne lance ni recherche ni contrôle et ne lui donne aucune de ses 2 places.
  Elle note seulement « retirée : marqueur sans description » ; « Captures — figures » retire ces lignes de `photosReport` /
  `photosDropped` et met à leur place ce qui est arrivé à chaque capture. « Prepare notif brouillon » (Telegram et Marbre) lit donc
  le rapport dans « Captures — figures » (source `n8n/usine-prepare-notif-brouillon.js`, deux références changées).
- Choix de Jonathan : sources officielles seulement pour commencer (tutoriels de sites tiers refusés) ; une seule vraie photo dans un
  guide qui a des captures. Le contrôle ne sait pas si l'interface a changé depuis la capture : la journaliste le vérifie.

## Writinglab : la salle du Radar (28/12/2026)

- Jonathan : « je vois les sujets premium proposés, je peux même pas les écarter ni en avoir un autre, je suis bloqué là ; le sujet part tout
  seul si j'utilise pas mon Telegram ». Tout se fait désormais depuis le lab (`panelRadar`, `rdPremium` dans app.js ; fonction `wl-radar`).
- **Pas de validation, pas d'enquête** (28/12/2026, 16 h 27, après une enquête « jouets IA » écrite sans son accord : « si je les valide pas avant
  16 h, elles ne sont pas faites, tout simplement ») : le passage du lundi à 16 h (nœud « Meilleur candidat ») n'écrit QUE le premium coché ;
  sans case cochée il n'écrit rien et le dit (Telegram et Alertes). Ne jamais remettre de repli sur le n°1. Un sujet validé à la main n'est
  plus écarté par l'anti-doublon. Seule exception, confirmée par lui le 28/12/2026 : l'enquête du public (vote), cochée d'office, part toute seule.
- **Actus : le titre français d'abord**, celui de la source dessous (`rdTitre`, `rdInverse` dans app.js).
- **Trouver les sujets premium** (28/12/2026, « ça trouve pas non plus des bons sujets ») : le générateur inventait sans rien lire, à partir de
  nos anciens succès. « 🧪 Lab — matière du Radar premium » (action `matiere_premium` de wl-radar, secret serveur) lui donne les souhaits écrits
  par les abonnés sur /vote et leurs votes, tous nos premiums lus dans Ghost, brouillons compris (Airtable en oubliait), le résultat de TOUS les premiums de 7 mois (zéros compris) et les actus gratuites parues ;
  « Radar premium — guide pratique » (`n8n/radar-guide-pratique.js`) REMPLACE sa consigne : 6 recherches web d'abord, 5 sujets sur 8 qui
  fascinent, 1 guide, chaque sujet porté par un fait daté. Le juge (`n8n/radar-convertisseur-complements.js`) accepte la fascination comme
  raison de payer, voit ces faits, et recale un premium qui étire une actu gratuite. L'ancienne consigne (« Evergreen — prépare la demande »)
  ne sert plus qu'en secours. Pour changer le choix des sujets : ces deux fichiers.
- **Ce qui lui est montré** : les 5 mieux notés par le juge, à partir de 6/10 (`n8n/radar-injecte.js`, nœud « Evergreen — injecte sujets de
  fond », réécrit). Les anciens quotas (3 sujets, 1 bascule, 1 révélation, 1 hors IA) jetaient de bons sujets ; ils n'ont plus de raison
  d'être depuis que rien ne part sans validation. « Parse scores -> records » (`n8n/radar-parse-scores.js`) garde la note du juge et le titre
  tels quels (il ramenait un 8/10 à 34) et met le fait de départ dans la promesse : la carte du lab l'affiche (`rdAvis`), la rédaction le reçoit.
- **« 💎 Le premium de la semaine » est à part de la file des actus**, et dit toujours ce qui partira et quand (proposé le dimanche à 18 h,
  écrit le lundi à 16 h, publié le dimanche suivant à 9 h). Un seul retenu à la fois : `retenirPremium` décoche les autres propositions du
  Radar ; un sujet imposé à la main reste en réserve, derrière (champ `Priorite`, lu par « Meilleur candidat »). Un premium ne part jamais
  « maintenant » : /usine n'écrit que des actus.
- **Écarter** : tous les sujets, d'un clic, sans confirmation ; ils se remettent depuis « 🗑️ Sujets écartés » (8 jours). Trace
  `[écarté depuis le Radar le JJ/MM]` dans `Rationale`, retirée quand on remet. Un sujet écarté n'est plus reproposé par le Radar premium.
- **« 🔄 Proposer d'autres sujets »** (action `autres_premiums`) : écarte les premiums non retenus puis appelle le webhook n8n
  « 🧪 Lab — Radar premium (webhook) » (`posthumain-radar-premium`, en-tête x-tv-secret) ; 1 exécution, 5 à 7 minutes, une fois par quart
  d'heure ; Usine muette = tout est remis en place. Dans n8n, l'horaire du dimanche et ce webhook passent par le nœud NEUTRE
  « ⏰ Radar premium — dimanche 18:00 » : cinq nœuds lisent ce nom, ne pas le renommer. « Archiver anciens candidats » ne touche alors
  qu'aux premiums (les actus du matin servent encore au passage de 12 h).
- **Redites** : le 27/12 le Radar a reproposé « ChatGPT médecin », écrit le 10/11. Le juge ne voyait que 120 titres mélangés et 6 premiums, et
  l'anti-doublon Haiku 10 (il était 12e). « Radar premium — guide pratique » lit maintenant TOUS les premiums écrits (`premiumsEcrits`) et
  « Convertisseur — compléments » les donne au juge et à la contre-épreuve : une redite est notée 2 au plus.
- Bancs hors ligne, à rejouer avant toute évolution (tout doit être ✓) : `deno run -A scripts/radar-banc/essai-serveur.mjs` (vrai
  `index.ts`) et `node scripts/radar-banc/essai-page.mjs` (vraie `app.js`, ordinateur et téléphone).

## Radar premium : sujets écartés, contre-épreuve, guide pratique (21/12/2026)

- Jonathan, devant les propositions du 20/12/2026 (comparatif des abonnements IA, « où vivre dans 5 ans ») : « c'est vraiment de la
  merde, il va falloir trouver pourquoi ». Trois causes, trois corrections, dans le workflow n8n « Posthumain — Radar + Usine articles »,
  sur le chemin des jours premium seulement. **Six nœuds ajoutés, aucun nœud existant modifié** : les gros nœuds (« Evergreen — prépare
  la demande », « — vivier », « — injecte sujets de fond », 12 à 25 Ko chacun) ne peuvent être réécrits qu'en entier par l'outil n8n ;
  les compléments sont donc AJOUTÉS à leurs consignes par de petits nœuds, dont la source est dans `n8n/`. Si un jour on réécrit un
  gros nœud, y fondre son complément et retirer le petit nœud.
- **Sujets écartés** (`n8n/radar-convertisseur-complements.js`, nœud « Convertisseur — compléments », avant « Claude — Convertisseur ») :
  le Convertisseur ne recevait que les sujets publiés ; il a reproposé deux sujets déjà écartés. Il reçoit toute la liste des 45 jours
  (`skippedTitles`, 300 au plus : le 20/12 les deux versions déjà vues de « où vivre » étaient 145e et 185e).
- **Contre-épreuve** (`n8n/radar-contre-epreuve-prepare.js`, `…-verdict.js`, nœuds « Contre-épreuve — prépare », « Contre-épreuve
  nécessaire ? », « Claude — contre-épreuve », « Contre-épreuve — verdict », entre le Convertisseur et « Evergreen — injecte sujets de
  fond ») : le Convertisseur notait ses propres remplacements, toujours 7, le seuil (14 sujets de suite). Ils sont rejugés par un
  SECOND appel, même consigne, présentés comme des sujets de la rédaction ; c'est cette note qui décide. Second appel en panne : ils
  restent sous le seuil, et « injecte » applique sa règle (le moins mauvais est proposé mais ne part jamais seul, alerte Telegram).
  Un appel Opus de plus par Radar premium, seulement s'il y a des remplacements.
- **Guide pratique** (`n8n/radar-guide-pratique.js`, nœud « Radar premium — guide pratique », avant « Claude — idées evergreen ») :
  la règle du 27/10/2026 (un premium est d'abord une enquête) et le test « Claude le fait déjà ? » écartaient tout guide, alors que le
  guide « travailleur 2.0 » a fait 4 payants. UN des 8 sujets proposés est un guide pratique sur un outil ou un usage récent ; le
  Convertisseur (complément 3) le juge sur : vraiment nouveau, résultat concret, faisable depuis la France. Un seul, jamais deux. La
  relance éventuelle (« Evergreen — tri ») repart de « prépare la demande », sans ce complément. Le format `guide` est posé par le
  scoring quand l'angle l'annonce ; l'Usine prend alors le chemin « Guides : procédures » ci-dessus.
- Essais hors ligne sur l'exécution réelle du 20/12/2026 (21 cas, dont le vrai nœud « injecte » nourri par la sortie du verdict) :
  `/home/claude/guide/essai-radar.js` de la session du 21/12 ; non versé au dépôt (il lit des sorties d'exécution privées).
  Premier passage réel : dimanche 27/12/2026 à 18 h.
- Reste à corriger à la source, dans « Prepare brief redaction » : le cadrage premium (`Lecteur cible (IMPOSÉ)`, `Promesse à tenir`)
  n'est plus appliqué, parce que le Radar écrit « Promesse (action) : » et que la lecture attend « Promesse : ».

## Articles animés au défilement : Motion (11/12/2026)

- Idée de Jonathan : un article qui porte le tag interne `#motion` s'anime au défilement (cartes de chiffres, mots barrés, fonds,
  schémas). Moteur `motion/motion.js` (effets génériques, garde-fous vieux téléphones), packs sur mesure par article dans
  `motion/articles/<slug>/` copiés dans le bucket Supabase `motion` par la fonction `motion-sync`. Tout est décrit dans `motion/README.md`.
- Le moteur n'est PAS dans le Code injection du site : chaque article animé porte sa propre carte chargeur, épinglée par commit
  (un article déjà transformé garde sa version du moteur). Ne l'ajouter au footer que si Jonathan le demande.
- **Paywall d'abord** : un effet ne touche que du texte d'article ; paywall, amorces, encarts, cartes d'abonnement, prompts et sources
  verrouillées ne sont jamais animés ni estompés, rien ne s'étend au-delà du paywall, et tout fond s'efface quand il entre dans l'écran.
  Ghost ne sert pas ce qui suit le paywall à un non-abonné : configuration et chargeur se posent donc TOUT EN HAUT de l'article.
- **Bouton « ✨ Transformer en article animé »** (onglet Articles du Writinglab, rédacteur en chef seul, capacité `article_motion` du
  Correcteur) : fonction `wl-motion`. L'IA (Opus 5.5) choisit où poser les effets et les scènes de la bibliothèque ; `motion.ts` refuse tout
  chiffre ou mot absent du paragraphe ; seul le Lexical est écrit (blocs existants intacts), avec le tag. Table `wl_motion`
  (`lexical_avant` = l'article sans Motion). « Retirer » enlève exactement ce qui a été posé. Un article publié change tout de suite.
  Une mise en scène faite à la main (`[motion-config … pack=…]`, colonne `sur_mesure`) ne se remplace ni ne se retire depuis le lab.
- **Bibliothèque de scènes** (12/12/2026, Jonathan : « si le bouton est trop loin de ce qu'on a fait à la main, je ne l'utiliserai
  jamais ; généralise d'abord le code avant de le mettre dans la bibliothèque »). Les scènes des deux articles animés à la main sont dans
  le moteur 1.5.0, généralisées (tout vient de la balise, liste dans `motion/README.md`) : figures `compteur`, `barres`, `grille`,
  `puces`, `balance`, `frise` ; fonds `etoiles`, `brume`, `courbe`, `filigrane` ; dans les mots `surligne`, `effondre`, `onde`,
  `dissolution`, `net`, `filets`, `cadre`, et le `focus` réglé sur l'édito. Le bouton les propose toutes (`OUTIL`, `systeme`).
  Contrôle (`normaliserPlan`) : un nombre, une date ou un mot montré est TOUJOURS recopié du texte. Du paragraphe visé pour les cartes
  et les effets dans les mots ; du passage (`portee` : la section, tableau et liste compris) pour compteur, barres, grille, balance ; de
  la zone (`large`) pour la frise. Un paragraphe gratuit ne voit jamais le texte payant. Une formule (`words`) doit tenir dans un seul
  morceau de texte (pas à cheval sur un gras ou un lien), sinon le moteur ne la retrouverait pas. Un paragraphe porte au plus deux
  effets, de familles différentes (mots / figure ou carte / fond). Les citations sont des cibles (`words`, `filets`).
  Ajouter une scène : dans `motion.js` (LIB), le README, puis `PLAFONDS`, `OUTIL`, `systeme` et le contrôle dans `motion.ts`, avec son test.
- **Essai sans écriture** : action `essai { post_id, deja? }` de `wl-motion` (rédacteur en chef) : le plan que le bouton proposerait,
  sans toucher à Ghost ni à `wl_motion` (coût d'un appel à l'IA). Marche aussi sur un article animé à la main.
- **🎨 Scènes sur mesure** (12/12/2026, Jonathan : « il faudrait aussi un bouton sur mesure, avec ensuite un test de sécurité et de
  conformité par rapport à la page, par rapport à Ghost et puis toutes les balises », au niveau des scènes de l'édito : l'ascenseur).
  Sur un article déjà animé par le bouton (jamais sur une mise en scène faite à la main), l'IA DESSINE 4 à 6 scènes propres à
  l'article : un SVG et sa feuille de style, JAMAIS de programme (effet `scene` du moteur 1.6.0, `motion/README.md`). Tout est dans
  `wl-motion/scenes.ts`. Trois contrôles, dans cet ordre, et rien n'est appliqué sans le clic du rédacteur en chef sur l'aperçu :
  1. **Sécurité** (serveur, `normaliserScenes`) : le dessin est lu par un lecteur strict et RÉÉCRIT depuis une liste fermée de balises,
     d'attributs et de fonctions CSS (le texte de l'IA n'est jamais enregistré tel quel) ; tout nombre montré vient du passage ; une
     scène immobile, mal cadrée, trop haute dans l'article ou sans place est écartée. Le moteur refait le même tri à la lecture.
  2. **Conformité sur la page** (navigateur du rédacteur en chef, `moConformite` dans app.js, entre les marqueurs CONFORMITE-DEBUT /
     CONFORMITE-FIN) : la vraie page de l'article est chargée dans des cadres, sans et avec les scènes, en ordinateur, téléphone,
     téléphone mode clair (et « abonné » si une scène est dans la partie payante : il faut alors un compte abonné payant) : 15
     contrôles par vue (scènes construites, texte identique bloc pour bloc, aucune hauteur changée avant ni après lecture complète,
     pas de saut de page, paywall / abonnement / prompts / sources intacts, encarts du site aussi nombreux et ni estompés ni collés
     à un dessin, rien sous le paywall, aucune erreur du moteur, aucun serveur nouveau contacté). Il tolère ce que le site fait tout
     seul : l'interview des encarts est tirée au sort (encarts comptés, pas comparés un à un), les commentaires poussent le bas de
     page (seuls les sauts DANS l'article comptent), les autres scripts ont leurs erreurs. Mesures d'audience coupées pendant le
     test (sendBeacon, pixel, scripts de statistiques) : un test n'est pas une lecture. Safari ne mesure pas les sauts de page : ils
     sont alors relevés pas à pas pendant la lecture (`defiler`), et l'écran le dit. Toute évolution se rejoue au banc avec des cas
     qui DOIVENT échouer (dessin trafiqué, paragraphe changé, encart estompé, saut, serveur extérieur, erreur du moteur).
  3. **Conformité Ghost** (serveur, `sm_appliquer`) : scènes recontrôlées contre l'article du moment ; AVANT d'écrire, l'article sans
     Motion doit se retrouver identique bloc pour bloc dans la copie (`conformeLexical` : balises bien formées, effet connu, chacune
     devant un paragraphe, configuration et chargeur une seule fois et avant le paywall, cartes web seulement) ; APRÈS, Ghost est relu
     (Lexical, HTML rendu, tags) : au moindre écart (`conformeRendu`), l'article et ses tags sont REMIS comme avant et c'est dit.
  Actions : `sm_proposer` (tâche de fond ; un article long est dessiné par deux appels en parallèle, une moitié chacun, parce qu'un
  seul appel pour six dessins dépasserait le temps de la fonction ; proposition dans `wl_motion_essais`, rien dans Ghost), `sm_lire`,
  `sm_appliquer { essai_id, rapport }`, `sm_ecarter`. Les dessins appliqués : `motion/p-<post_id>/sm-<empreinte>.json` dans le
  bucket, déclaré dans la configuration (`slug=p-… scenes="…"`). « Augmenter » garde les scènes ; « Refaire » et « Tout enlever » les
  enlèvent (le second vide aussi le dossier). Une nouvelle proposition appliquée remplace les scènes sur mesure précédentes.
  **Dessin contre un encart du site** (12/12/2026, vu en essayant le test de conformité sur la vraie page, article TMS, AVANT
  toute mise en service : aucun article n'a encore reçu de scènes sur mesure). Deux ordres de chargement, deux gardes :
  encart déjà posé quand le moteur démarre → le moteur 1.6.1 abandonne la figure (branché, `MOTEUR_COMMIT`) ; figure posée pendant
  que `articles.js` attend la liste des interviews → l'encart se glissait entre le paragraphe et elle, parce que la place était
  choisie avant l'attente : `articles.js` revérifie désormais sa place au moment de poser (`pris`) et prend la suivante.
  En service depuis le 12/12/2026 : Code injection passé au commit 544442a d'`articles.js` (sauvegarde `site_sauvegardes` id 22,
  empreinte vérifiée ; relu après écriture), encarts vérifiés sur trois articles gratuits.
  Banc d'essai hors ligne de toute la chaîne (sans IA ni Ghost) : voir les tests `scenes_test.ts` ; toute évolution du moteur ou de
  `moConformite` se rejoue sur un article d'essai avant de changer `MOTEUR_COMMIT`.
- **Deux temps** (11/12/2026, Jonathan : un premier jet doit rester léger et peu coûteux, certains articles n'ont besoin que de ça) :
  1. « ✨ Générer un aperçu Motion » = action `transformer`, niveau `leger` (une douzaine d'effets) ; 2. « ➕ Augmenter les effets » =
  action `augmenter`, niveau `riche` : les effets déjà posés sont relus DANS l'article (`existants`) et gardés, l'IA en ajoute jusqu'à
  `cibleRiche` (environ un effet pour 95 mots, référence : l'édito du 11/12/2026, 48 effets pour 4 500 mots). Un échec d'« Augmenter »
  laisse l'article animé comme avant. « 🗑 Tout enlever » = action `retirer` : cartes, tag et fichiers du bucket `motion/<slug>/`.
- **Core Web Vitals** : le moteur n'insère un bloc (figure, carte sous le paragraphe sur téléphone, carte verrouillée) que SOUS l'écran
  du lecteur, jamais dedans ni au-dessus, et n'ajoute aucune hauteur aux intertitres. Mesuré le 11/12/2026 : CLS 0 au chargement
  (avant cette règle, 0,26 à 0,72 pour un lecteur déjà descendu). Toute nouvelle scène : `transform` / `opacity` seulement.
- `motion-sync` lit le pack au commit en tête de main et rend `version` ; mettre `pack="scenes.js?v=<version>"` dans la configuration
  de l'article pour que les lecteurs reçoivent tout de suite un pack modifié (le bucket garde 5 minutes de cache).
- **Encart du mail** : carte « e-mail seulement » tout en haut de l'article, vert vif et texte noir. Depuis le 12/12/2026 (Jonathan) : « ▶ ARTICLE
  IMMERSIF », puis « Il s'anime à mesure que vous le lisez : ouvrez-le dans votre navigateur → (encore plus immersif sur ordinateur) »
  (`encartMail`, table et styles en ligne, police sans guillemets). Envoyé à TOUS les inscrits, même sur un article payant (`segmentMail`) :
  l'inscrit gratuit le voit avant le paywall du mail, c'est un argument pour s'abonner. Ghost l'envoie avec l'article : ni l'Usine ni n8n ne
  sont concernés, et un article sans `#motion` n'en a pas. Le lien est `/p/<uuid>/`, que Ghost redirige vers l'adresse définitive une fois
  l'article publié. Les articles déjà animés gardent l'ancien encart (« Expérience interactive ») tant qu'on ne les retransforme pas.
- **Pastille « Article immersif » sur le paywall du site** (12/12/2026, `interactions.js` section 7, en service au commit 9991406, sauvegarde
  `site_sauvegardes` id 24) : sur tout article portant `#motion`, une pastille verte avec un point qui clignote se pose à cheval sur le haut
  de l'encart d'abonnement de Ghost (`.gh-post-upgrade-cta-content`). Position absolue : ni hauteur ni position de l'encart changées. Rien à
  faire dans les articles : le tag suffit, y compris pour les articles animés à la main.
- **Carte verrouillée avant le paywall** (11/12/2026, Jonathan : l'expérience doit servir le paywall, mais sa peur est qu'un chiffre
  payant fuite ou soit inventé) : effet `lock` du moteur, posé par `wl-motion` sous l'avant-dernier paragraphe gratuit. Elle annonce un
  chiffre de la partie payante SANS sa valeur : un masque, le titre et la légende d'une carte de chiffre déjà contrôlée, puis « La suite
  de cette expérience interactive est réservée aux abonnés » (pas de nombre d'animations). `verrou` dans `motion.ts` écarte toute carte
  dont le titre ou la légende porte un nombre, en chiffres ou en lettres ; aucune carte sûre = pas de carte. Ne jamais mettre la valeur
  dans la page, même floutée. Visible du seul lecteur qui voit le paywall ; un clic vaut un clic sur le bouton du paywall.
- Les balises posées par le lab sont dans l'attribut `data-motion` d'un div vide (aucun texte dans l'extrait, le RSS ou la recherche).
- **Pas d'espace en plus sous l'en-tête** (12/12/2026, vu par Jonathan) : les cartes invisibles du haut (configuration, chargeur) faisaient
  du premier paragraphe un « suivant » pour la règle du thème `.gh-content > * + *` : 56 px de plus entre l'en-tête et le texte. La carte de
  configuration porte donc `STYLE_TETE` (`motion.ts`), qui rend au premier vrai bloc sa marge d'origine dès le premier affichage. Absente du
  texte de l'article (extrait, recherche) et des mails. Posée aussi à la main sur les deux articles animés (TMS publié, édito brouillon) :
  écart revenu à 40 px, comme un article normal. Toute nouvelle carte en tête d'article : rejouer cette mesure.
- **Pas d'espace en plus sous les blocs animés** (12/12/2026, vu par Jonathan) : le contenu de l'article est une grille, les marges ne s'y
  fondent pas. La marge basse des figures (1,9 em) s'ajoutait aux 28 px du paragraphe suivant : 51 px dessous contre 23 au-dessus. Moteur
  1.6.2 : marge basse à 0 (figures, scènes, cartes sous le paragraphe, carte verrouillée). Les deux articles faits à la main (TMS, édito)
  sont passés du moteur 1.4.0 au 1.6.2 le 12/12/2026 (chargeur changé, rien d'autre) après comparaison sur la page, 1280 et 390 px :
  mêmes effets construits, même hauteur, aucune erreur. Un article ne profite d'une nouvelle version du moteur qu'en changeant son chargeur.
- Déploiement de `wl-motion` : `index.ts`, `motion.ts`, `scenes.ts`, `equipe.ts` (copie identique), `verify_jwt` désactivé. Changer le moteur des
  prochains articles = `MOTEUR_COMMIT` dans `motion.ts` puis redéploiement. Tests : `deno test supabase/functions/wl-motion/motion_test.ts supabase/functions/wl-motion/scenes_test.ts`.
