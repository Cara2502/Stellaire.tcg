-- ============================================================
-- Stellaire TCG — sécurité du classement, ÉTAPE 2 / 2
--
-- ⚠️ À lancer SEULEMENT quand la version 2.0 du site est en ligne
-- (branche main). Avant, l'ancien site ne pourrait plus enregistrer
-- les scores.
--
-- Active la protection du tableau « classement » :
--   - tout le monde peut toujours LIRE le classement ;
--   - plus personne ne peut le modifier ou l'effacer directement ;
--   - les scores passent uniquement par la fonction classement_soumettre
--     (étape 1), qui vérifie le mot de passe du joueur.
-- On peut la relancer sans risque. Pour annuler :
--   alter table public.classement disable row level security;
-- ============================================================

alter table public.classement enable row level security;

drop policy if exists "lecture publique" on public.classement;
create policy "lecture publique" on public.classement for select using (true);
