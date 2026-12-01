# Stellaire TCG

Site de cartes Pokémon à collectionner (projet de fan, non officiel).

- **Vrai site** : https://stellairetcg.vercel.app (branche `main`)
- **Site de démo** : https://stellairetcg-git-demo-nouveautes-cara2502.vercel.app (branche `demo/nouveautes`)
  avec le bouton 🧪 en bas à gauche (profil de test + outils, jamais sur le vrai site)

## Comment faire une modification

1. Modifier les fichiers sur la branche `demo/nouveautes`.
2. Vercel construit le site de démo tout seul : tester avec le bouton 🧪.
3. Quand tout est bon, fusionner `demo/nouveautes` dans `main` : le vrai site se met à jour.

## Organisation des fichiers

| Fichier | Contenu |
| --- | --- |
| `index.html` | La page (onglets, boutons, fenêtres) |
| `css/style.css` | Tout le style du site |
| `js/config.js` | Réglages (**taux de drop**), dates, utilitaires |
| `js/pokemon-data.js` | Noms et types des 1025 Pokémon |
| `js/pokedex.js` | Raretés, valeur des cartes, images |
| `js/state.js` | Sauvegarde du joueur, **missions du jour** et **quêtes de la semaine** |
| `js/cards.js` | Tirages, cartes, classeur, missions |
| `js/reveal.js` | Ouverture des boosters (×1 / ×5 / ×10), animations, récapitulatif |
| `js/packs.js` | Boosters spéciaux (type, région, Shiny) |
| `js/collection.js` | Classeur : recherche avancée, tri, **revente des doublons** (prix dans `SELL_VALUE`), amélioration automatique |
| `js/minigames.js` | Mini-jeux |
| `js/battles.js` | Équipes et Arène (adversaires, puissance, types) |
| `js/achievements.js` | Succès et titres |
| `js/profile.js` | Profil, icône, favoris, fenêtre « choisir une carte » |
| `js/ui.js` | Onglets, compteurs, boutique, messages |
| `js/accounts.js` | Comptes (pseudo + mot de passe, sans e-mail) |
| `js/cloud.js` | Supabase : sauvegarde en ligne, maintenance |
| `js/leaderboard.js` | Classement des collections |
| `js/etoile.js` | Classement de rapidité Étoile filante |
| `js/discord.js` | Lier Discord / récupérer son compte |
| `js/admin.js` | Onglet Admin (stats, joueurs, mot de passe oublié, outils) |
| `js/demo.js` | Boîte à outils du site de démo |
| `js/main.js` | Démarrage du site |
| `supabase/` | Mises à jour de la base (déjà appliquées, gardées comme historique) |

Les fichiers `js/` sont chargés dans l'ordre écrit en bas de `index.html`.

## Admins

Les comptes `cara25` et `ronflex`. Pour en changer : la liste `ADMIN_PSEUDOS` dans `js/admin.js`
**et** la fonction Supabase `est_admin` (voir `supabase/mise-a-jour-2.4-admin.sql`).

Développé par Cara25 et Ronflex.
Pokémon et les noms des Pokémon sont des marques de Nintendo, Creatures Inc., GAME FREAK inc. et The Pokémon Company.
