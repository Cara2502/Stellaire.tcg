-- ============================================================
-- Stellaire TCG — mise à jour 2.8 : effacer les alertes déjà vues
--
-- Un admin peut supprimer une alerte de sauvegarde d'un joueur
-- (p_quand = date exacte de l'alerte), ou toutes ses alertes
-- (p_quand vide). Rien d'autre n'est modifié.
-- ============================================================

create or replace function public.admin_alertes_effacer(p_key text, p_hash text, p_cible text, p_quand timestamptz default null)
returns text
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.est_admin(p_key, p_hash) then
    return 'denied';
  end if;
  delete from public.journal_suspect
   where pseudo_key = lower(p_cible)
     and (p_quand is null or quand = p_quand);
  return 'ok';
end;
$$;

revoke all on function public.admin_alertes_effacer(text, text, text, timestamptz) from public;
grant execute on function public.admin_alertes_effacer(text, text, text, timestamptz) to anon, authenticated;
