# Stellaire TCG — contexte du projet pour l'assistant IA (Antigravity, Copilot, etc.)

> Même contenu que `.github/copilot-instructions.md` : si tu modifies l'un, modifie l'autre.

Lis ce fichier en entier avant de toucher au code. Réponds en **français**, simplement :
la personne qui te parle (Ronflex) n'est pas développeur et suit souvent depuis son téléphone.

## Le projet

Site fan de collection de cartes Pokémon (boosters, classeur, missions, mini-jeux, Arène,
classement, amis et échanges), créé par **Cara25** (dépôt `Cara2502/Stellaire.tcg`, public).
Ronflex l'aide. Admins du jeu : `cara25` et `ronflex` (liste `ADMIN_PSEUDOS` dans
`app/net/accounts.js`, doit correspondre à la fonction SQL `est_admin`).

- **Site officiel** : https://stellairetcg.vercel.app → branche `main`
- **Site de test** : https://stellairetcg-git-demo-nouveautes-cara2502.vercel.app → branche `demo/nouveautes`
- **Réécriture** : https://stellairetcg-git-reborn-cara2502.vercel.app → branche `reborn`
  (tout le code réécrit de zéro en décembre 2026, avec la direction artistique « Estampe »
  reprise de Kirameki, l'autre projet de Ronflex : voir « Décisions de design »)
- Hébergement **Vercel** (déploiement automatique à chaque push), base **Supabase**
  (projet `fswqpmseixnhsncgvkhx`).

## Règles à respecter absolument

1. **Ne modifie rien sans qu'on te le demande.**
2. **Il n'existe que 2 branches** : `main` (officiel) et `demo/nouveautes` (test). N'en crée pas d'autres.
   (Exception demandée par Ronflex : la branche `reborn`, la réécriture complète du jeu, tant
   qu'elle n'a pas remplacé `demo/nouveautes`.)
3. **Toute modification se fait d'abord sur `demo/nouveautes`.** On ne pousse sur `main` que
   quand Ronflex le dit explicitement pour ce changement.
4. **Les nouveaux mini-jeux restent sur le site de test** : `main` garde les ANCIENS mini-jeux.
   Depuis la réécriture, chaque mini-jeu est un fichier de `app/games/` : pour garder les anciens
   sur `main`, garder ces fichiers-là. Ancienne procédure (avant la réécriture, branches
   `main` / `demo/nouveautes` actuelles) :
   - `main` est un ancêtre de `demo/nouveautes` → `git checkout main && git merge --ff-only demo/nouveautes`
   - puis remettre les anciens mini-jeux depuis le commit `4a0e78e` : le fichier `js/minigames.js`,
     la section `<section id="view-minigames">` de `index.html`, le bloc CSS « Mini-jeux »
     (entre les titres « Mini-jeux » et « Arène et équipes » de `css/style.css`) et les
     constantes `SEQ_LENGTHS … RAIN_SIZE_PX` de `js/config.js` ; commit, push `main`
   - puis sur la démo : `git checkout demo/nouveautes && git merge -s ours main` (garde les
     nouveaux mini-jeux de la démo), push.
5. **Base de données** : ne jamais demander ni utiliser la clé `service_role`. Expliquer tout
   changement SQL avant de le lancer. Confirmer avant toute suppression définitive.
6. **Secrets** : la clé PixelLab est dans `../.env` (variable `PixellabAPI`), hors du dépôt.
   Ne jamais l'afficher ni la committer. La clé Supabase dans `app/net/api.js` (avant la
   réécriture : `js/cloud.js`) est la clé publique « publishable » (normal qu'elle soit visible).
7. **Vérifier les visuels soi-même** (navigateur intégré, format téléphone) avant de pousser,
   sans demander à Ronflex de faire des tests. En local (http), le service worker (`sw.js`)
   n'est pas installé : rien à désactiver.
8. Messages de commit en français, clairs.

## Architecture (branche `reborn`)

Site statique en **modules JavaScript natifs** (`import` / `export`), sans outil de compilation.
`index.html` ne contient que la coquille (barre du haut, menu, barre du bas) : chaque page est un
fichier de `app/views/`, chargé à la première visite. Aucun script ni style « en ligne » dans le
HTML (la règle de sécurité CSP l'interdit) : les boutons portent des `data-…` et un seul écouteur
par page s'en occupe.

Mise en ligne : Vercel lance `node outils/build.mjs`, qui fabrique `public/` (seuls les fichiers
du jeu), range `app/` et `styles/` dans `public/b/<empreinte>/` (gardés en mémoire par les
téléphones jusqu'à la mise en ligne suivante) et met à jour `index.html` et `sw.js`.
**Un nouveau fichier n'a besoin d'être déclaré nulle part.**

- `app/main.js` : démarrage (barre du haut, pastilles, remises à zéro, première page).
  `app/boot.js` : tout ce qui peut attendre (comptes, sauvegarde en ligne, site de test, colis, amis).
- `app/core/` : le socle.
  - `config.js` : tous les réglages (taux de rareté, prix, tailles des boosters, mini-jeux, régions),
    dates (jour, semaine, créneau de 2 h), `DEMO_MODE` (vrai partout sauf sur l'adresse officielle).
  - `store.js` : l'état du joueur (`state`), `sanitizeState` (TOUTE sauvegarde passe par là : chaque
    nouveau champ doit y être ajouté), remises à zéro (`applyResets`), enregistrement différé.
    **Après une modification : `commit("sujet", …)`** (sujets : `coins`, `boosters`, `collection`,
    `goals`, `shop`, `teams`, `profile`, `account`, `social`, `site`, `minigames`, `battles`). Les
    pages abonnées à ces sujets se redessinent seules.
  - `dom.js` : `html\`…\`` (texte toujours protégé, `raw()` pour du HTML sûr), `render`, `on`
    (écouteur délégué), `icon("nom")`, `fmt` (nombres), `plural`.
  - `ui.js` : fenêtres (`openSheet`), questions (`confirmDialog`), plein écran (`openStage`),
    messages (`toast`), onglets (`seg`, `bindSeg`). Le bouton Retour du téléphone ferme la fenêtre.
  - `router.js` : les pages (`PAGES`), le menu, les sous-onglets, les pastilles (`setBadges`),
    les feuilles de style à la demande (`css: ["arena"]`).
  - `sound.js` : sons fabriqués par Web Audio (aucun fichier), réglage `stellaire_mg_sound`.
- `app/data/` : `names.js` (noms et types des 1025 Pokémon), `dex.js` (cartes, raretés, images,
  descriptions, `cardFromKey`), `rarity.js` (raretés, types, couleurs), `megas.js` (les 94 Méga).
- `app/game/` : les règles, sans affichage.
  - `stats.js` (PV/ATQ/DÉF/VIT, niveaux 1→10, puissance), `packs.js` (tirages, boosters spéciaux,
    achats), `economy.js` (pièces, récompenses, missions, quêtes, succès et titres, amélioration,
    revente), `collection.js` (classeur : recherche « type:feu », « atq>100 », tris, plans
    d'amélioration et de revente), `battle.js` (moteur des combats de l'Arène).
- `app/ui/` : les morceaux d'interface partagés.
  - `card.js` : **la** fabrique de cartes (`cardHTML`, style Néon, Méga comprises ;
    `cardDetailsHTML` = stats et description, affichées sous la carte dans sa fiche ;
    `cardBackHTML` = le dos, en CSS). `pack.js` : **l'**emballage d'un booster (`packHTML` : illustration
    en petit dessin SVG façon page de manga de Kirameki, trois cases en biais avec un Pokémon du
    booster en grand dans chacune, bande crème avec kanji et nom).
    `reveal.js` : ouverture des boosters (déchirer, carte par carte ou en grille, récapitulatif).
    Comme Kirameki : cartes ordinaires déjà face visible, belles cartes de dos qui se retournent en
    deux temps (une seule face à la fois, animation de `transform` seulement : pas de vraie 3D) ;
    images décodées pendant qu'on déchire ; site caché sous l'écran plein.
    `card-sheet.js` : fiche d'une carte. `atelier.js` : Améliorer / Revendre en lot.
    `picker.js` : choisir une carte. `avatar.js` : icônes, bannières, titres.
    `account-sheet.js` : fenêtre Mon compte. `combat.js` + `combat-fx.js` : écran de combat.
    `demo-tools.js` : boîte à outils du site de test.
- `app/views/` : une page par fichier, toutes sur le même modèle
  `export const view = { topics, mount(root), update(), show(), hide(), tick() }`.
  `home` (Accueil : vitrine puis lignes numérotées 一 二 三 comme Kirameki), `open` (Boosters :
  carrousel de TOUS les boosters du jeu, sceaux, prix, Ouvrir / ×N ou « Acheter et ouvrir » ;
  plus de page Boutique), `inventory` (Inventaire, 2e onglet de Boosters : les boosters gagnés
  ou achetés, à ouvrir), `binder` (Classeur), `minigames`,
  `arena`, `missions` (missions, quêtes, succès), `leaderboard`, `friends`, `profile`,
  `admin` (+ `admin-player`, `admin-shared`).
- `app/games/` : un mini-jeu par fichier (`star`, `chest`, `sequence`, `rain`, `quiz`) + `common.js`.
- `app/net/` : tout ce qui parle au serveur.
  - `api.js` (appels Supabase par `fetch`, ne lève jamais d'erreur), `accounts.js` (comptes pseudo +
    mot de passe, empreinte PBKDF2 côté client), `session.js` (connexion, déconnexion), `sync.js`
    (sauvegarde en ligne : on relit toujours avant d'écrire, fusion sans perte), `gifts.js` (colis
    des admins), `site.js` (maintenance, visites, vérification admin), `demo.js` (site de test :
    écran d'accès, profil de test séparé jamais envoyé en ligne), `discord.js` (lier / récupérer
    son compte ; seul endroit qui charge la bibliothèque Supabase), `social.js` (amis, échanges),
    `star.js` (classement Étoile filante), `pwa.js` (appli installable).
- `styles/` : `base.css` (variables, police, coquille), `ui.css` (boutons, fenêtres, onglets,
  sceaux, soleil et vagues…), `card.css` (cartes), `pack.css` (emballage des boosters et page
  Boosters), `reveal.css` (ouverture), `views.css` (Accueil, Inventaire, Classeur, Missions, Profil) ; chargées à la demande : `play.css` (mini-jeux), `arena.css`, `social.css`,
  `admin.css`.
- `sw.js` : jeu disponible hors ligne. Page d'accueil : réseau d'abord. Code (`/b/…`) : copie d'abord.
- `supabase/*.sql` : historique des mises à jour de la base (fonctions SECURITY DEFINER + RLS).
  Les noms et paramètres des fonctions n'ont pas changé avec la réécriture.
- `img/` : `vagues.svg` (motif de vagues seigaiha du style Estampe) ; images générées avec PixelLab
  (pixel art) : `arene/`, `bannieres/` (profil), `mega/` (illustrations Méga `Mxx.webp`), `fullart/`.
  `boosters/`, `icones/` et `dos-carte.webp` ne sont plus affichés sur `reborn` (remplacés par
  l'emballage CSS, les sceaux kanji et le dos en CSS) mais gardés.
- `icons/`, `favicon.svg`, `apple-touch-icon.png` : le sceau 星 (soleil vermillon) ; les PNG sont
  dessinés par un petit script Python (Pillow + police Hiragino Mincho du Mac).
- Images des Pokémon : chargées depuis les sprites PokeAPI (jsDelivr), jamais copiées dans le dépôt.

Compatibilité à ne jamais casser : les clés du navigateur (`stellaire_tcg_save_v1`,
`stellaire_tcg_accounts_v1`, `stellaire_collection_prefs_v1`…), la forme de la sauvegarde
(300 000 octets max) et le calcul de l'empreinte du mot de passe. Un joueur doit retrouver son
compte et sa collection à l'identique.

## Pièges connus

- Dans les cartes, les tailles internes sont en `cqw` (la carte `.card` est un conteneur).
  **N'utilise jamais `cqw` sur `.card` elle-même** (il viserait l'écran → énorme cadre).
- Les noms de classes CSS sont globaux : chaque page a son préfixe (`hm-` Accueil, `op-` Ouvrir,
  `iv-` Inventaire, `bx-` Classeur, `at-` Atelier, `ms-` Missions, `pr-` Profil, `mg-` mini-jeux,
  `ar-` / `cb-` Arène et combat, `lb-` / `fr-` classement et amis, `ad-` admin).
- Dans le CSS, les images et polices s'écrivent avec une adresse complète depuis la racine
  (`/fonts/…`, `/img/…`), car les feuilles de style sont publiées dans `/b/<empreinte>/styles/`.
- Jamais de `onclick="…"` ni de `<script>` dans le HTML : la règle CSP les bloque.
- Après une mise en ligne, l'appli installée peut garder l'ancienne version : recharger 1 fois.

## Décisions de design

- **Branche `reborn` : direction artistique « Estampe », reprise de Kirameki** (l'autre projet de
  Ronflex, https://kirameki-tcg.vercel.app, dossier `AnimeBoosters`) et adaptée à Pokémon, à sa
  demande (« reprends la même DA »). Encre `#0f0d10`, surfaces `#161317` / `#1c191d`, papier
  `#f3eadc`, un seul accent vermillon `#e9452a` (variables dans `:root` de `styles/base.css`,
  les anciens noms `--gold`… pointent dessus). Fond à trame de points, aucun flou ni verre.
  Une seule police : **Bricolage Grotesque** (fichier `fonts/`, licence OFL) ; les kanji en
  Mincho du système. Bouton principal = pilule crème posée sur un pied vermillon ; titres de page
  suivis de leur kanji en vermillon (`data-jp`) ; soleil rouge + vagues (`.sun`, `.waves`) derrière
  les scènes ; sceaux kanji ronds (barre du bas 家 集 開 遊 友, raretés, types, régions,
  mini-jeux). Tables des kanji dans `app/data/rarity.js`.
  Navigation : Accueil · Classeur · Boosters · Jouer (Mini-jeux, Arène, Missions) · Dresseurs
  (Classement, Amis). Boosters a deux onglets : « Boosters » (carrousel de tous les boosters,
  achat et ouverture au même endroit, comme demandé par Ronflex le 14/12) et « Inventaire ».
  Plus de page Boutique. Le Profil s'ouvre par l'avatar. Les récompenses à récupérer s'affichent dans le cadeau de la
  barre du haut. **Pour tout choix visuel, regarder d'abord comment Kirameki le fait.**
- Avant ça, Ronflex avait refusé toutes les directions proposées par l'assistant (dix directions,
  puis la maquette « Carbone ») : ne pas en inventer d'autres, rester sur Kirameki.
- Cartes (`reborn`) : style **Néon** de Kirameki (illustration pleine carte : le Pokémon devant un
  soleil de la couleur de son type, au-dessus des vagues ; un ou deux tubes de néon de la couleur
  de la rareté ; sceau kanji de la rareté en haut à droite), format 5/7, **coins coupés gardés**.
  Sur la carte : type, nom, niveau, puissance, rareté, région, numéro ; stats et description
  dans la fiche, sous la carte. Le style « Halo » a été rejeté. Sur `demo/nouveautes` et `main` :
  style Obsidienne.
- **Tous les styles de cartes gardent les coins coupés** (en haut à gauche et en bas à droite).
- Pas d'animation permanente sur les cartes dans les listes (fluidité sur téléphone).
- Combats : chaque adversaire a son décor `img/arene/fond-<id>.png` (sinon ciel étoilé).
- Classeur : 3 albums (Pokédex, Shiny, Méga), défilement continu, région par région ; seules les
  cartes proches de l'écran sont dessinées.
- Boosters : ordre du carrousel Légendaire, Standard (choisi au départ), Shiny, 18 types, 9 régions ;
  seuls les boosters proches du milieu sont dessinés. Pastille ×N sur ceux qu'on a en stock.
- Petites cartes (≤ 200 px : Classeur, grilles) : sans flou ni reflets (trop lourd sur téléphone).
- Designs gardés pour de futures **ressorties** de cartes : **Full Art**, **Aquarelle**,
  **Constellation**. Maquettes et CSS dans `_maquettes/designs-cartes/` (dossier hors Git,
  sur l'ordinateur de Ronflex). Le style Full Art n'est pas encore repris dans la réécriture.

## État actuel (14 décembre 2026)

- Le 13/12, Ronflex a fait supprimer `reborn` (« c'est cata »), puis l'a fait recréer le 14/12
  depuis la réécriture (commit `655ae4e`) avec la direction artistique de Kirameki.
- Le compte `onrex` est celui de Ronflex sur **Kirameki** ; sur Stellaire, son compte est `Ronflex`.
- La branche `reborn` contient la réécriture complète. Elle n'a pas encore remplacé
  `demo/nouveautes` ni `main` : c'est à Ronflex de le décider après l'avoir essayée.
- Les connexions aux vrais comptes n'ont pas pu être essayées par l'assistant (il ne saisit
  jamais de mot de passe) : à vérifier par un admin avant de mettre la réécriture sur `main`.
- Les Méga restent réservées au site de test : avant `main`, vérifier la sauvegarde en ligne et le
  classement côté Supabase (champ `megas`).
- Ne jamais réécrire l'historique d'une branche partagée sans prévenir.
- Le site officiel a été mis en **maintenance** par un admin le 30/11.
- Pistes en attente : mise à jour 2.7 de la base à installer, remise à zéro de fin de bêta avec
  récompenses pour les bêta-testeurs, ressorties de cartes avec les designs gardés, refonte des
  règles de combat (mise en pause par Ronflex).
