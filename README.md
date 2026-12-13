# Stellaire TCG

Site de cartes Pokémon à collectionner (projet de fan, non officiel et gratuit).

- **Vrai site** : https://stellairetcg.vercel.app (branche `main`)
- **Site de test** : https://stellairetcg-git-demo-nouveautes-cara2502.vercel.app (branche `demo/nouveautes`)
- **Réécriture** : https://stellairetcg-git-reborn-cara2502.vercel.app (branche `reborn`)

Sur les sites de test, on joue avec un profil de test séparé (bouton « Démo » en bas à gauche) :
rien n'est envoyé sur les vrais comptes ni dans le classement.

## Comment faire une modification

1. Modifier les fichiers sur la branche de test.
2. Vercel construit le site de test tout seul (`node outils/build.mjs`).
3. Quand tout est bon, fusionner dans `main` : le vrai site se met à jour.

## Organisation des fichiers

Le code est en modules JavaScript natifs, sans outil de compilation. Chaque page est un fichier,
chargé la première fois qu'on l'ouvre.

| Dossier | Contenu |
| --- | --- |
| `index.html` | La coquille de la page (barre du haut, menu, barre du bas) |
| `app/main.js`, `app/boot.js` | Démarrage du site |
| `app/core/` | Le socle : réglages (**taux de drop** dans `config.js`), sauvegarde du joueur (`store.js`), affichage, fenêtres, navigation, sons |
| `app/data/` | Les 1025 Pokémon, les raretés, les 94 cartes Méga |
| `app/game/` | Les règles : stats, tirages, boutique, missions, succès, classeur, combats |
| `app/ui/` | Les morceaux d'interface partagés : cartes, ouverture des boosters, fiche d'une carte, atelier, écran de combat |
| `app/views/` | Une page par fichier : Accueil, Ouvrir, Boutique, Classeur, Mini-jeux, Arène, Missions, Classement, Amis, Profil, Admin |
| `app/games/` | Un mini-jeu par fichier |
| `app/net/` | Tout ce qui parle au serveur : comptes, sauvegarde en ligne, colis, amis, Discord, site de test |
| `styles/` | Le style du site (une feuille par grande partie) |
| `img/`, `fonts/`, `icons/` | Images, polices, icônes de l'appli |
| `sw.js` | Appli installable et jeu hors ligne |
| `outils/build.mjs` | Prépare le site pour la mise en ligne (lancé par Vercel) |
| `supabase/` | Mises à jour de la base (déjà appliquées, gardées comme historique) |

Le détail (règles du projet, pièges, décisions de design) est dans `AGENTS.md`.

## Admins

Les comptes `cara25` et `ronflex`. Pour en changer : la liste `ADMIN_PSEUDOS` dans
`app/net/accounts.js` **et** la fonction Supabase `est_admin` (voir `supabase/mise-a-jour-2.4-admin.sql`).

Développé par Cara25 et Ronflex.
Pokémon et les noms des Pokémon sont des marques de Nintendo, Creatures Inc., GAME FREAK inc. et The Pokémon Company.
