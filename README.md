# Stellaire TCG

Site de cartes Pokémon à collectionner (projet de fan, non officiel).
En ligne : https://stellairetcg.vercel.app

## Organisation des fichiers

| Fichier | Contenu |
| --- | --- |
| `index.html` | La page (onglets, boutons, fenêtres) |
| `css/style.css` | Tout le style du site |
| `js/config.js` | Réglages et petites fonctions d'aide |
| `js/pokemon-data.js` | Noms et types des 1025 Pokémon |
| `js/pokedex.js` | Raretés, valeur des cartes, images |
| `js/state.js` | Sauvegarde du joueur |
| `js/cards.js` | Boosters, révélation des cartes, classeur, missions |
| `js/packs.js` | Boosters spéciaux (type, région, Shiny) |
| `js/battles.js` | Équipes et Arène |
| `js/achievements.js` | Succès et titres |
| `js/profile.js` | Profil, icône, favoris |
| `js/etoile.js` | Classement de rapidité Étoile filante |
| `js/minigames.js` | Mini-jeux |
| `js/accounts.js` | Comptes joueurs |
| `js/cloud.js` | Supabase : classement, sauvegarde en ligne, maintenance |
| `js/stats.js` | Statistiques réservées aux admins |
| `js/demo.js` | Outils du site de démo (jamais visibles sur le vrai site) |
| `js/ui.js` | Onglets, compteurs, boutique |
| `js/admin.js` | Accès créateur caché |
| `js/main.js` | Démarrage du site |
| `supabase/` | Mises à jour de la base de données à coller dans le SQL Editor de Supabase |

Les fichiers `js/` sont chargés dans l'ordre écrit en bas de `index.html`.

Développé par Cara25, Ronflex, Claude et Gemini.
Pokémon et les noms des Pokémon sont des marques de Nintendo, Creatures Inc., GAME FREAK inc. et The Pokémon Company.
