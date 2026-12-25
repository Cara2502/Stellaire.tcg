# Stellaire TCG — contexte du projet pour l'assistant IA (Antigravity, Copilot, etc.)

> Même contenu que `.github/copilot-instructions.md` : si tu modifies l'un, modifie l'autre.

Lis ce fichier en entier avant de toucher au code. Réponds en **français**, simplement :
la personne qui te parle (Ronflex) n'est pas développeur et suit souvent depuis son téléphone.

## Le projet

Site fan de collection de cartes Pokémon (boosters, classeur, missions, mini-jeux, Arène,
classement), créé par **Cara25** (dépôt `Cara2502/Stellaire.tcg`, public). Ronflex l'aide.
Admins du jeu : `cara25` et `ronflex` (liste `ADMIN_PSEUDOS` dans `js/admin.js`, doit
correspondre à la fonction SQL `est_admin`).

- **Site officiel** : https://stellairetcg.vercel.app → branche `main`
- **Site de test** : https://stellairetcg-git-demo-nouveautes-cara2502.vercel.app → branche `demo/nouveautes`
- Hébergement **Vercel** (déploiement automatique à chaque push), base **Supabase**
  (projet `fswqpmseixnhsncgvkhx`).

## Règles à respecter absolument

1. **Ne modifie rien sans qu'on te le demande.**
2. **Il n'existe que 2 branches** : `main` (officiel) et `demo/nouveautes` (test). N'en crée pas d'autres.
3. **Toute modification se fait d'abord sur `demo/nouveautes`.** On ne pousse sur `main` que
   quand Ronflex le dit explicitement pour ce changement.
4. **Les nouveaux mini-jeux restent sur le site de test** : `main` garde les ANCIENS mini-jeux.
   Pour mettre `main` à jour (procédure utilisée jusqu'ici) :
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
   Ne jamais l'afficher ni la committer. La clé Supabase dans `js/cloud.js` est la clé
   publique « publishable » (normal qu'elle soit visible).
7. **Vérifier les visuels soi-même** (navigateur intégré, format téléphone) avant de pousser,
   sans demander à Ronflex de faire des tests. En local, le service worker (`sw.js`) garde
   d'anciens fichiers : le désactiver pour prévisualiser.
8. Messages de commit en français, clairs.

## Architecture (site statique ; au déploiement, `outils/versionner.mjs` minifie avec esbuild)

Sur Vercel : `npm install` puis `node outils/versionner.mjs`, qui copie le site dans `public/`,
minifie chaque js/css (noms globaux gardés), les regroupe en `js/jeu.js` et `css/jeu.css`, et ajoute les `?v=`. Les sources ne
changent pas. Miniatures des Méga (`img/mega/mini/`) : `python3 outils/miniatures-mega.py`.
Images des Pokémon : voir « Images des Pokémon (22/12) » plus bas.

`index.html` + `css/style.css` + scripts classiques `js/*.js` chargés **dans l'ordre** (portée
globale partagée, pas de modules) : config, pokemon-data, pokedex, stats, state, cards,
minigames, sons, ui, ui-kit, admin, accounts, cloud, leaderboard, packs, boutique, battles, achievements,
profile, etoile, discord, demo, pwa, main. Un nouveau fichier doit être ajouté dans
`index.html` ET dans la liste `SITE_FILES` de `sw.js`.

- `config.js` : taux de rareté, `DEMO_MODE` (vrai en local ou sur une adresse `-git-…vercel.app`),
  boosters gratuits (+2 toutes les 2 h, gardés jusqu'à 6 : `FREE_BOOSTER_CAP`), `BOOSTER_SIZE = 6`, constantes des mini-jeux.
- `pokedex.js` : les 1025 Pokémon, raretés, descriptions (`buildLore`, ~880 textes différents).
- `stats.js` : stats des cartes (PV/ATQ/DÉF/VIT selon rareté + types), niveaux 1→10 (+12 %/niveau),
  amélioration avec doublons ou essences + pièces (`upgradeCard`, `getUpgradeCost`), `getCardPower`, `cardKeyToCard`.
- `state.js` : état du joueur, remises à zéro (2 h / jour / semaine), `sanitizeState` (TOUTE
  sauvegarde passe par là : chaque nouveau champ doit y être ajouté), `let state` à la fin.
- `cards.js` : `buildCardElement` (cartes **Vitrine**, textes préparés une fois par Pokémon),
  tirages (`poolOfRarity` : Pokémon de chaque rareté triés une seule fois, `RARITY_LOW_TO_HIGH`),
  missions, style Full Art, `TYPE_GLOW_COLORS` et `attachCardTilt` (carte qu'on incline).
- `packs.js` : boosters de type / région / Shiny (1 500) / Légendaire (4 000), tirages.
  `ouvrir.js` : l'onglet Ouvrir. `boutique.js` : la Boutique (cartes du jour, boosters rares).
- `battles.js` : Arène, 6 dresseurs + Entraînement libre, 1 essai par dresseur et par jour,
  duels au tour par tour selon les stats.
- `colisee.js` (+ `css/colisee.css`, base : `supabase/mise-a-jour-3.5-arene.sql`) : **le Colisée** (25/12), onglet « Joueurs »
  de l'Arène (les 6 dresseurs restent dans l'onglet « Dresseurs »). On attaque l'équipe de défense (3 cartes) d'un joueur
  proche en trophées, même hors ligne. Le SERVEUR calcule le combat (`arene_simuler`, mêmes règles que `simulateFight` de
  `fight.js` : changer les deux ensemble), le site ne fait que le rejouer. 5 combats par jour, revanche pendant 3 jours,
  6 ligues (0 / 200 / 500 / 900 / 1400 / 2000), saison = le mois, trophées divisés par 5 au changement de saison,
  récompense par ligue (`CL_LEAGUES`) après 5 combats. Site de test et site officiel séparés (`p_test`). Dresseurs du jeu
  quand il manque des joueurs. Tant que le fichier SQL n'est pas lancé : « Le Colisée ouvre bientôt ».
  Si les raretés, les stats ou les types changent : relancer `node outils/arene-cartes.mjs`, puis le fichier SQL.
- `minigames.js` : (démo) Étoile Filante, Pluie de Météores (45 s, 3 niveaux, −1 si on touche le vide),
  Constellation (sans limite ; 6 → 8 → 10 astres sur le plateau), Silhouette Mystère, Coffre Astral.
- `etoile.js` : **classement de la semaine qui tourne** (Étoile → Pluie → Constellation, `getWeeklyGame`,
  semaine du 14/12/2026 = Étoile). Table `classement_semaine` + RPC `semaine_soumettre`
  (supabase/mise-a-jour-3.3). Le site officiel (`main`) garde `classement_etoile`.
- `parrainage.js` (CSS en bas de `css/salon.css`, base : `supabase/mise-a-jour-3.4-parrainage.sql`) : lien
  `https://stellairetcg.vercel.app/?parrain=Pseudo` (gardé dans `localStorage` puis lié tout seul une fois le compte
  créé, `parrain_lier`), bouton doré « Inviter » dans la rangée d'amis du Social. Filleul au niveau 5 (calculé par le
  serveur, `niveau_dresseur`) = 1 Booster Shiny chacun, une fois. Seulement en débutant (< 50 cartes), 20 filleuls max,
  parrain et filleul deviennent amis. Site de test : récompenses notées dans `state.parrainRecus`, pas dans la base.
- Aperçu du lien (Discord, WhatsApp…) : balises `og:` de `index.html`, image `img/partage.jpg` (1200 × 630).
- **Cadre fixe** (`css/cadre.css`, 16/12) : la page entière ne défile jamais (`html, body` sans
  défilement, tous les onglets dans `NO_SCROLL_TABS`). Pages à liste (Admin, Amis, Missions,
  Classement) : haut fixe (titre, recherche, filtres) et UNE zone qui défile au-dessus de la barre
  du bas. Barre du haut (téléphone) : à gauche la **carte de dresseur** `#trainerCard` (icône, pseudo,
  niveau + barre, `renderTrainerCard` dans profile.js ; touche = ton Profil, invité = Mon compte ; plus de logo
  « STELLAIRE »), à droite les pièces. Sur une sous-page, le bouton retour `#ecBack` la remplace.
- **Navigation (16/12)** : barre du bas = Accueil, Classeur, Boosters, Jouer, **Social** (onglet
  `friends`, groupe `social` ; il accueillera plus tard le marché aux enchères et la discussion).
  Le Profil n'est plus dans la barre : il s'ouvre par la carte de dresseur (groupe `me`). Admin :
  bouton doré bouclier `#appbarAdmin` dans la barre du haut (admins seulement, `.admin-only`),
  groupe `admin` ; le retour du haut n'apparaît que dans les pages de l'Admin (`admShow`).
- **Amis « le salon »** (`social.js` + `css/salon.css`, 16/12) : en haut, la rangée d'amis en ronds
  (« + » = tiroir Ajouter un ami + demandes envoyées ; anneau doré = il t'a proposé un échange, vert =
  joue en ce moment) ; « Pour toi » = échanges reçus en grand avec les vraies cartes (`tradePostHTML`)
  puis demandes d'amis ; « Récemment » = propositions en attente + derniers échanges. Fiche d'un ami :
  cartes, Shiny, « que tu n'as pas » (chargé à part). Le choix d'un échange (3 étapes) est inchangé.
- **Marché « la vitrine »** (`js/marche.js`, CSS en bas de `css/salon.css`, base : `supabase/mise-a-jour-3.1-marche.sql`, 16/12) :
  Social a deux pastilles en haut, Amis · Marché (+ bouton doré « Vendre »). Vitrine = grille de 2 cartes
  avec prix et temps restant (rouge sous 1 h), filtres Tout / Shiny / Légendaires / Bientôt fini / Mes
  enchères / Mes ventes. Règles : on vend un DOUBLON contre des pièces (durée 1 h, 6 h, 24 h ou 3 j) ; la
  carte est mise de côté ; les pièces de celui qui est en tête aussi, rendues s'il est dépassé
  (`marche_recu`, appelé avec `social_etat`) ; à la fin, carte au gagnant et prix − 5 % au vendeur ;
  personne n'a enchéri = la carte revient. Enchère dans les 2 dernières minutes = +2 min. Prochaine
  enchère minimum = prix + 5 % arrondi à 10 (`marcheMin`, même calcul que `marche_minimum`). Site de test :
  ventes « test » séparées.
- **Messages** (`js/messages.js`, CSS en bas de `css/salon.css`, base : `supabase/mise-a-jour-3.2-messages.sql`, 16/12) :
  3e pastille de Social (point doré = non lus, comptés dans la pastille de Social). Liste : les
  discussions (dernier message, heure, nombre de non lus), puis « Tes autres amis ». Discussion = grand
  tiroir (`openChat(pseudo, { vente })`), nouveaux messages chargés toutes les 6 s tant qu'il est ouvert.
  On n'écrit qu'à ses amis ; 500 caractères max ; 10 messages / 30 s max. Une vente du Marché peut être
  jointe (« Écrire à … » dans le tiroir d'une vente, si le vendeur est un ami) ; « Envoyer un message »
  dans la fiche d'un ami.
- **Essences** (`js/stats.js` `ESSENCES` / `RARITY_ESSENCE`, 16/12) : grise (Commune), verte (Peu
  commune), bleue (Rare, Shiny R ×2), violette (Ultra Rare, Shiny SR ×2), dorée (Légendaire, Mythique ×2,
  Shiny UR ×2, Shiny Stellaire ×3). Recycler un doublon donne ses pièces + ses essences
  (`state.essences`). Monter une carte : chaque « doublon » demandé = un doublon de la carte (pris
  d'abord) ou ses essences. Icônes provisoires `.ess-ic` (cristal CSS) en attendant les images de
  Ronflex (`img/icones/essence-<couleur>.webp`). Maître de l'Arène passé au niveau 6 (simulé : ~15 %
  après 2 mois de jeu régulier, ~50 % après 3).
- **Ordinateur** (`css/bureau.css` chargé en dernier + `js/bureau.js`, 16/12) : tout est dans
  `@media (min-width: 1024px)`, rien ne change sur téléphone. Pas de barre du haut : `bureau.js` déplace
  la carte de dresseur (`#trainerCard`) en haut du menu de gauche (`.side-me`) et `.appbar-right` en bas
  (`.side-wallet` : pièces, boosters, cadeau ; bouclier Admin et bouton compte cachés). Classeur ouvert
  sur 2 pages (18 pochettes, `bxSpread()`, reliure `.pc-spine`) ; Jouer en grille 3 × 2 d'affiches ;
  Mini-jeux sur une ligne ; Messages en 2 colonnes (liste + discussion, `openChat(p, { host })`) ;
  Admin : les 3 portes côte à côte. Tremblements corrigés : `vpSettle` (ui.js) ne tourne que sur écran
  tactile, et l'inclinaison des cartes mesure la carte au repos (`.tilt-measure`).
- **Succès en médailles** (`renderAchievements` dans achievements.js, CSS dans `css/salon.css`) :
  mur d'hexagones (or = obtenue, or brillant = à récupérer, gris qui se remplit d'or = en cours) ;
  toucher une médaille ouvre un tiroir (progrès, récompense, titre, « Récupérer »).
- `accounts.js` / `cloud.js` : comptes pseudo + mot de passe (empreinte PBKDF2 côté client),
  sauvegarde en ligne via fonctions Supabase `tcg_*`, mode maintenance (`site_config`).
  Fenêtre « Mon compte » (`#accountModal`, icône en haut à droite et Réglages › Compte, CSS en fin
  de `css/profil.css`) : connecté = qui je suis (touche → Profil), sauvegarde en ligne, Discord,
  Admin, Se déconnecter (`renderAccountProfile`) ; invité = Connexion (2 champs) + Discord.
  Point doré sur l'icône (`.is-unsaved`) si la sauvegarde en ligne ne marche pas.
- `admin.js` (+ `css/admin.css`) : onglet Admin « les trois portes » (choisi le 16/12). Accueil :
  bandeau rouge des joueurs à regarder + 3 portes (Le site, Les joueurs, Boîte à outils) ; chaque
  porte ouvre une page (`admShow`, le bouton retour du haut revient à l'accueil). Le site :
  chiffres + barres 14 jours, interrupteur de maintenance (`admSyncMaint`, appelé par
  `applyMaintenance` de cloud.js), testeurs. Les joueurs : recherche + tris. Boîte à outils :
  `ADM_TOOLS` (26 outils en 6 familles de couleur, `testOnly`/`realOnly`). **Fiche joueur**
  (`openAdminPlayer`, feuille `.st-sheet`, mêmes lignes que les Réglages) : en-tête bannière,
  derniers boosters, puis petites pages Cadeau (colis), Tirages (`openLog` ; les anciennes
  sauvegardes n'ont que `dropLog`), Collection, Chiffres, Alertes, Mot de passe ; Testeur,
  copier la sauvegarde, remise à zéro. Plus d'atelier des styles.
- `demo.js` : uniquement sur le site de test. Écran d'accès (admins + testeurs, RPC `acces_demo`),
  on y joue avec un **profil de test séparé** (jamais envoyé en ligne ni au classement),
  boîte à outils 🧪 (ressources infinies…). La maintenance ne ferme jamais le site de test.
- **Interface « Écrin »** (`css/ecrin.css`, chargé en dernier) : 1 écran = 1 chose à faire, un
  seul bouton or, couleurs nuit / blanc cassé / or. Menu : Accueil, Classeur, Booster (centre),
  Jouer, Profil (`NAV_GROUPS` dans `ui.js`). Jouer (`view-play`) et Profil sont des sommaires
  (`HUB_GROUPS`) : leurs pages ont un bouton retour (`#ecBack`) au lieu d'onglets.
- `fond.js` (CSS « Fond » dans `css/ecrin.css`, 22/12) : fond de l'appli **« le classeur géant »** (choisi par Ronflex) :
  un immense classeur penché qui défile sans fin derrière tout le site (dans `.space-bg`). Tout est dessiné une seule fois
  dans une image (canvas), posée deux fois l'une sous l'autre et glissée par `transform` : ne jamais remettre des
  centaines d'éléments ici. Pokémon possédés = cadre de la couleur de leur rareté (or pour Légendaire / Mythique), les
  autres = ombre + numéro ; `fondRefresh` après une ouverture. En pause derrière un écran plein (`body.no-scroll`).
  `body` est transparent (la couleur est sur `html`) pour laisser voir `.space-bg`.
- **Combats « duel » et Tour « dix mondes » (22/12, choisis par Ronflex)** : `fight.js` (`playFight`, classes `.du-*` dans
  `css/jouer.css`) coupe l'écran en deux par une ligne de lumière (en biais sur téléphone, presque verticale sur ordinateur),
  un décor par côté : `bg` (dresseur ou étage) pour l'adversaire, `TYPE_DECORS` pour toi. Attaques en `transform` / `opacity`
  seulement (`duAttack`, `duImpact`, `duPush`) ; « Passer » coupe l'attente (`ftWait`). `tower.js` : un décor de bannière par
  étage (`TOWER_WORLDS`), dans l'ombre tant qu'il n'est pas atteint, l'étage en cours en grand avec l'équipe à battre.
- **Déchirure du booster (22/12, refaite)** : tout est dessiné dans des canvas à la taille de l'image (128 × 192) : le devant,
  un fond sombre (`.ov-pack-back`, DERRIÈRE les cartes) et la bande du haut qui s'enroule en suivant le doigt
  (`rvInitTear` → `pack._tear.draw(p, dir, lift)`). Les cartes attendent dans l'emballage, à leur place finale : c'est
  l'emballage qui glisse vers le bas (`rvDeckOut`), elles ne sortent jamais de l'écran. Images `img/emballages/` : l'intérieur
  doit être **opaque** (sinon on voit les cartes à travers). Une image remplacée doit changer de nom ou de dossier (copie gardée par `sw.js`).
- **Images des Pokémon (22/12)** : miniatures 240 px (`img/pokemon/<n°>.webp`, `shiny/`) et pixel art 96 px (`img/pokemon/mini/`)
  SUR LE SITE, fabriquées par `python3 outils/miniatures-pokemon.py 1025`. Ne plus passer par wsrv.nl (il répondait « introuvable »
  pour une trentaine de Pokémon : cartes vides). Seules les grandes (475 px, `getSpriteUrl`) viennent de jsDelivr, puis GitHub, avec la
  miniature affichée dessous. Toute `<img>` de Pokémon créée en JS : `attachSpriteFallback` (autre source, nouveaux essais,
  réparation au retour du réseau, dessin forcé sur Safari). Le booster d'ouverture passe par `rvLoadArt` (chargé d'avance, dessin de secours).
- **Fluidité (22/12)** : à la mise en ligne, `outils/versionner.mjs` regroupe tous les JS en `js/jeu.js` et tous les CSS en
  `css/jeu.css` (ordre d'`index.html` ; pas de `typeof X` au chargement sur une constante d'un fichier suivant). Pas de
  `backdrop-filter` (il recalcule le flou à chaque image, le fond bouge). `vpSettle` : iPhone / iPad seulement.
- **Ouverture rapide (22/12)** : un toucher n'importe où ouvre, un toucher = une carte (les petites se retournent toutes
  seules), un toucher pendant une animation la termine (`rvRush`, `rvWait` interruptible) ; « Passer » s'arrête à la
  grosse carte, 2e appui = récapitulatif ; « Ouvrir encore » montre un nouveau booster, à déchirer soi-même. On n'attend que les miniatures.
- `home.js` : accueil Écrin (bonjour, booster à ouvrir, collection, rappel des récompenses,
  vitrine). Au lancement, le jeu ouvre l'**accueil**.
- Section **Jouer** (`jouer.js` + `css/jouer.css`) : liste de 6 lignes illustrées (`img/jouer/`) : Arène,
  Expéditions, La Tour, Missions, Mini-jeux, Classement ; une seule info par ligne, dorée si quelque chose
  attend. Jouer, Arène, Tour et Expéditions tiennent dans l'écran et ne défilent pas (`jFit`, `NO_SCROLL_TABS`).
  **Missions, quêtes de la semaine et succès** sont regroupés dans l'onglet Missions.
- `profile.js` : profil avec **bannière** (`state.profile.banner`, images `img/bannieres/`),
  vitrine de 3 cartes favorites, stats. `collection.js` : classeur (tri, recherche avancée « type:feu »,
  « atq>100 », « shiny »…, recyclage des doublons (pièces + essences), « Tout améliorer »).
- `reveal.js` (+ `css/ouverture.css`) : ouverture des boosters « classique » (17/12) : on déchire le booster au
  doigt (ou d'un toucher), le paquet sort, on retourne les cartes une à une (la meilleure en dernier) et on les
  lance sur le côté. Grosse carte (Ultra Rare et +) = lumière qui fuit par ses bords, puis montée
  blanc → bleu → violet → or → prisme jusqu'à sa rareté, éclair, rayons, bannière. ×5/×10 : seules les grosses
  cartes passent une à une, le reste va au récapitulatif. Dos unique en pixel art `img/dos/stellaire.png`,
  boosters opaques `img/emballages/<booster>.webp` (copies de `img/boosters/`). Fluidité : on n'anime que
  transform/opacity (`rvMove`), toutes les images sont décodées avant de pouvoir déchirer. `fight.js` : combat **automatique** 3 contre 3
  (`simulateFight` calcule tout, `playFight` le rejoue en ×1/×2/×4 ou saute au résultat, `ftShowResult` = écran
  de fin). `battles.js` : l'**Arène stratège** (6 dresseurs, 1 essai chacun par jour ; on range ses 3 Pokémon
  face à l'équipe adverse, ▲ Fort / ▼ Faible selon les types). `tower.js` : **La Tour** (10 étages, 1 montée
  par jour, bonus entre les étages, encaisser ou tout perdre à moitié, `state.tower`). `expeditions.js` :
  **Expéditions** (5 lieux `img/lieux/`, 3 Pokémon pendant 1/4/8 h, résultat tiré au retour, `state.expeditions`).
- `mega-cards.js` (+ `css/mega-cards.css`) : les 94 cartes **Méga** (`MEGA_CARDS`, codes M01…M94,
  illustrations `img/mega/Mxx.webp`, pas de Shiny). Rangées à part dans `state.megas`
  ({ "M02": 1 }), jamais dans `state.collection`. Taux dans `config.js` (`MEGA_CHANCE` 2 % par
  booster, `MEGA_CHANCE_LEGEND` 10 %) : au plus 1 Méga par booster, à la place de la plus petite
  carte (`addMegaLuck`) ; 1 fois sur 2 parmi celles qui manquent (`pickMega`, aussi pour les Expéditions). Album « Méga » dans le Classeur, révélée en prisme à l'ouverture.
  **Site de test seulement** pour l'instant : avant `main`, vérifier la sauvegarde en ligne et le
  classement côté Supabase (champ `megas`).
- Style des cartes du jeu : **Vitrine** (choisi par Ronflex le 14/12) : le Pokémon sur un décor
  CSS aux couleurs de ses types, bandeau sombre en bas, cadre de la couleur de la rareté
  (`buildVitrineInner`, CSS en fin de `css/refonte.css`). Méga au même style (cadre prisme,
  fil prisme au-dessus du nom, pas de sceau). L'atelier des styles de l'Admin a été retiré
  (16/12). Toute carte : pas d'animation permanente dans les listes (voir `css/refonte.css`).
  La fiche d'une carte s'incline sous le doigt (`attachCardTilt`).
- `sons.js` : sons de l'ouverture des boosters fabriqués par Web Audio (aucun fichier), même
  réglage `mgSoundOn` que les mini-jeux ; bouton 🔊 sur l'écran d'ouverture.
- Classement : podium des 3 premiers construit à partir des lignes affichées (`lbBuildPodium`,
  fin de `leaderboard.js`).
- `gifts.js` : boîte aux lettres de colis envoyés par les admins (pièces, boosters, cartes,
  niveaux, en plus ou en moins), appliqués par le jeu du joueur (`tcg_cadeaux`).
- `ui-kit.js` : menus et confirmations sur mesure. `pwa.js` + `sw.js` : appli installable.
- `supabase/*.sql` : historique des mises à jour de la base (fonctions SECURITY DEFINER + RLS).
  2.6 = sécurité (classement recompté par le serveur, journal des sauvegardes suspectes),
  2.7 = fiche joueur et colis (`admin_joueur`, `admin_cadeau_envoyer`, `admin_cadeau_annuler`,
  `tcg_cadeaux`, table `cadeaux`).
- `img/` : images générées avec PixelLab (pixel art) : `boosters/` (standard, shiny, legend,
  `type-<type sans accent>`, `region-<1..9>`), `arene/`, `icones/`, `bannieres/` (profil),
  `fullart/` (décors du style Full Art).

## Pièges connus

- Dans les cartes, les tailles internes sont en `cqw` (la carte `.tcg-card` est un conteneur).
  **N'utilise jamais `cqw` sur `.tcg-card` elle-même** (il viserait l'écran → énorme cadre).
- Les noms de classes CSS sont globaux : vérifier qu'un nom n'existe pas déjà
  (ex. `.picker-item` appartient au sélecteur du profil, la boutique utilise `.pack-picker`).
- Une `url()` mise dans une variable CSS depuis le JS doit être une adresse complète.
- Après un changement, l'appli installée peut garder l'ancienne version : recharger 1-2 fois.

## Décisions de design

- Design du site : sombre, « verre » (variables dans `:root` de `style.css`).
  Refonte de décembre 2026 dans `css/refonte.css` (chargée en dernier) : polices Gabarito
  (titres, chiffres, boutons) et Nunito (textes), en-têtes d'écran sans bandeau, Accueil en vitrine.
  Navigation : Accueil · Boosters · Classeur · Jouer (Mini-jeux, Arène, Missions) · Dresseurs
  (Classement, Amis) ; le Profil s'ouvre par l'avatar. Les récompenses à récupérer s'affichent
  dans le cadeau de la barre du haut (plus de bandeau qui surgit).
- Cartes : style **Obsidienne** (verre noir, coins coupés, néon de la couleur de la rareté),
  format 5/7, niveau + stats + description sur la carte.
- **Tous les styles de cartes gardent les coins coupés** (en haut à gauche et en bas à droite).
- Style **Full Art** codé : `buildCardElement(carte, { style: "fullart" })`. Illustrations = rendus
  **Pokémon HOME** (`getHomeSpriteUrl`, pokedex.js : les 1025, Shinys compris). Décor choisi par
  `fullArtBackground()` (cards.js) selon le numéro du Pokémon : `img/fullart/<type>.png` et
  `<type>-2..4`, `legendaire-1..3`, `mythique-1..3`, `shiny` et `shiny-2..4`. Plus affiché nulle part
  depuis le retrait de l'atelier (16/12) ; gardé pour de futures ressorties.
- Combats : chaque adversaire a son décor `img/arene/fond-<id>.png` (sinon ciel étoilé).
- Profil **« la scène »** (`renderProfile` / `renderProfileStage` / `psFit` dans `js/profile.js`, `css/profil.css`,
  choisi par Ronflex le 16/12) : la bannière du joueur sert de décor, ses 3 cartes favorites y sont debout (la
  vedette `favorites[0]` au milieu, les deux autres penchées et plus sombres) avec leur reflet au sol ; puis
  3 chiffres (cartes, Shiny, Méga) et 3 boutons (Amis, Succès, Vitrine) ; sans défilement. Tout le reste
  (bannière, icône, compte, installer, « Tes chiffres », titre, bio, Discord, Admin) est dans `#profileSettings`,
  déplacé dans une feuille « Réglages » par la roue dentée (`openProfileSettings`) puis remis en place.
  Réglages (`.st-*` dans `css/profil.css`) : groupes Ton profil (Bannière, Icône, Titre, Bio, avec un aperçu à
  droite), Ton compte (Compte, Discord, Installer, Admin), Tes chiffres ; Titre, Bio, Discord et Installer sont des
  petites pages dans la même feuille (`stShow(page)`, bouton retour). `renderProfileSettings` remplit les aperçus.
  Le choix d'une carte de la vitrine montre les vraies cartes (`openCardPicker({ cards: true })`) ; le choix de
  l'icône montre les icônes rondes telles qu'elles seront (`openCardPicker({ avatars: true })`).
- Icônes de profil rondes (`avatarHTML`, `avatarHead` dans `js/profile.js`) : la TÊTE du Pokémon est au centre.
  `js/avatar-heads.js` donne, pour les 1025, le centre et la taille de la tête sur l'illustration officielle
  (placés à la main) ; le rond montre 1,9 × la tête. Sans donnée : l'ancien cadrage (zoom ×1,32).
- Barre du bas trop haute au lancement sur iPhone (`vpSettle` dans `js/ui.js`) : elle ne se recale qu'après un vrai
  défilement ; `vpSettle` rallonge la page un instant (`#vpPad`), la fait défiler d'1 pixel puis remet tout. Lancé au
  chargement, à chaque changement de page et quand la taille visible change (pages sans défilement seulement).
- Mini-jeux **« les orbes »** (`renderMinigames` / `mjFit` dans `js/minigames.js`, `css/minijeux.css`, choisi par
  Ronflex le 16/12) : chaque jeu dans une boule de cristal avec son décor (`img/minijeux/*.webp`, images faites par
  Ronflex), une seule info (les essais), le Coffre Astral en bas ; sans défilement. Record, médaille et pièces des
  médailles sont sur l'écran de lancement du jeu.
- Accueil **« orbite »** (`js/home.js`, `css/accueil.css`, choisi par Ronflex le 15/12, « Toi au centre ») :
  bonjour en haut, puis ton avatar au centre dans l'anneau doré du niveau (« Niv. 18 ») et 8 raccourcis
  en cercle (Classeur, Boutique, Missions, Arène, Mini-jeux, Classement, Amis, Expéditions), une couleur
  chacun, pastille rouge quand quelque chose attend. Niveau de dresseur = 1 + cartes différentes / 25
  (normales, Shiny, Méga), calculé, jamais enregistré (`getTrainerLevel`). Rien ne défile (`homeFit`).
- Classeur **« pochettes »** (`js/classeur.js`, `css/classeur.css`, choisi par Ronflex le 15/12) :
  3 albums en onglets (Pokédex = normales, Shiny, Méga), sur la même ligne que filtres, « … » et loupe.
  Pages de 9 pochettes (3 × 3, Ronflex refuse le 2 × 2), reliure en haut pour donner toute la largeur
  aux cartes. Région par région (« Kanto 019 – 027 », cartes possédées sur la page à droite du titre) ; images des pages voisines chargées à l'avance (`bxPrefetch`) ; on tourne les pages en
  glissant, avec les flèches ou au clavier. Toucher le titre de la page ouvre le choix de la région.
  Loupe, « Filtres et tri » (Afficher, Tri, Rareté, Type, Région) et « … » (Améliorer / Recycler).
  Rien ne défile : la taille des pochettes suit la hauteur de l'écran (`pcFit`).
- Boosters rares : Légendaire = 5 cartes (4 Ultra Rare + 1 Légendaire / Mythique), Shiny = 5 cartes
  toutes Shiny, la dernière Shiny SR ou mieux (`LEGEND_PACK_SIZE`, `SHINY_PACK_SIZE` dans `packs.js`).
- Boutique **« L'éventail »** (`js/boutique.js`, `css/boutique.css`, choisie par Ronflex le 15/12) :
  2 onglets. **Cartes du jour** : 5 cartes par joueur (Commune, Peu commune, Rare, Ultra Rare +
  un « coup de cœur » Légendaire / Mythique / Shiny), tirées une fois par jour en priorité parmi
  celles qui manquent (`state.shopCards`), prix selon la rareté (`SHOP_CARD_PRICES` : 100 → 75 000).
  **Boosters rares** : Légendaire et Shiny, un de chaque tous les 2 jours (`legendPackDay`,
  `shinyPackDay`). Les boosters Standard, de type et de région ne s'achètent plus. Grand éventail
  qu'on fait glisser, cases de prix dessous, barre d'achat en bas ; appui long à partir de 3 500.
  Écran « C'est à toi ! » après l'achat. Améliorer / Recycler sont dans le Classeur.
- Onglet Ouvrir **« Épuré »** (`js/ouvrir.js`, `css/ouvrir.css`, choisi par Ronflex le 15/12) :
  tout sur un écran. 3 mots en haut (Standard, Légendaire, Shiny + leur nombre ; « Autres » seulement
  si le joueur a encore des boosters de type / région), un grand booster sur une lueur de sa couleur,
  le nombre, la double barre dorée des 2 gratuits (il y tient), un grand bouton, ×1 / ×5 / ×10 dessous.
  Légendaire / Shiny à 0 : le bouton mène au rayon de la Boutique.
- Boutique et Ouvrir **ne défilent pas** (demandé par Ronflex) : la page est bloquée
  (`body[data-tab]` dans style.css) et chacune prend pile la hauteur libre (`cpFit`, `opFit`).
- Designs gardés pour de futures **ressorties** de cartes : **Full Art**, **Aquarelle**,
  **Constellation**. Maquettes et CSS dans `_maquettes/designs-cartes/` (dossier hors Git,
  sur l'ordinateur de Ronflex).

## État actuel (14 décembre 2026)

- Branche `reborn` (exception aux 2 branches, demandée par Ronflex) : copie du site de test,
  repartie de zéro le 14/12 après le rejet de la réécriture, puis grand nettoyage du code (code
  mort, Halo, page d'aperçu, polices et image inutilisées, ~1 800 lignes de CSS mortes ou écrasées).
  C'est la base de la future version officielle : https://stellairetcg-git-reborn-cara2502.vercel.app

- Le site de test (`demo/nouveautes`) a beaucoup d'avance sur l'officiel : accueil, classeur,
  ouverture des boosters, combats, mini-jeux, interface, fiche joueur admin.
- Attention : le 1er décembre, une autre session a réécrit l'historique de `demo/nouveautes`
  (repartie de `main`). Ne jamais réécrire l'historique d'une branche partagée sans prévenir.
- Le site officiel a été mis en **maintenance** par un admin le 30/11.
- Pistes en attente : mise à jour 2.7 de la base à installer, nouveautés à valider avant de les
  mettre sur l'officiel, remise à zéro de fin de bêta avec récompenses pour les bêta-testeurs,
  ressorties de cartes avec les designs gardés.
