-- ============================================================
-- Stellaire TCG — sécurité du classement, ÉTAPE 1 / 2
--
-- Ajoute une fonction qui enregistre le score d'un joueur APRÈS avoir
-- vérifié son pseudo et son mot de passe. Le site 2.0 l'utilise.
-- Ne change rien pour l'ancienne version du site.
-- On peut la relancer sans risque.
-- ============================================================

create or replace function public.classement_soumettre(
  p_key    text,
  p_hash   text,
  p_cartes integer,
  p_shinys integer,
  p_avatar text default null,
  p_titre  text default null
)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_login  jsonb;
  v_pseudo text;
  v_id     bigint;
begin
  -- Même vérification que la connexion au compte
  v_login := public.tcg_login(p_key, p_hash)::jsonb;
  if coalesce(v_login->>'status', '') <> 'ok' then
    return 'auth';
  end if;
  v_pseudo := left(coalesce(nullif(v_login->>'pseudo', ''), p_key), 24);

  -- Valeurs possibles uniquement
  p_cartes := least(greatest(coalesce(p_cartes, 0), 0), 2050);
  p_shinys := least(greatest(coalesce(p_shinys, 0), 0), 1025);
  if p_avatar is not null and p_avatar !~ '^[0-9]{1,4}_[NS]$' then
    p_avatar := null;
  end if;
  p_titre := left(p_titre, 40);

  select id into v_id
  from public.classement
  where lower(pseudo) = lower(v_pseudo)
  order by cartes desc
  limit 1;

  if v_id is null then
    insert into public.classement (pseudo, cartes, shinys, avatar, titre)
    values (v_pseudo, p_cartes, p_shinys, p_avatar, p_titre);
  else
    -- Un score ne peut que monter (comme avant)
    update public.classement
    set cartes = greatest(cartes, p_cartes),
        shinys = greatest(shinys, p_shinys),
        avatar = p_avatar,
        titre  = p_titre
    where id = v_id;
  end if;

  return 'ok';
end;
$$;

revoke all on function public.classement_soumettre(text, text, integer, integer, text, text) from public;
grant execute on function public.classement_soumettre(text, text, integer, integer, text, text) to anon, authenticated;
