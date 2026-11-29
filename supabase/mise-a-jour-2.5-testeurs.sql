-- ============================================================
-- Stellaire TCG — mise à jour 2.5 : testeurs du site de démo
--
-- Les admins (onglet Admin) nomment des testeurs. Seuls les testeurs
-- et les admins peuvent entrer sur le site de démo.
-- On peut relancer ce fichier sans risque.
-- ============================================================

create table if not exists public.testeurs (
  pseudo_key text        primary key references public.tcg_saves (pseudo_key) on delete cascade,
  ajoute_par text        not null,
  ajoute_le  timestamptz not null default now()
);

-- Sécurité activée sans aucune règle : seules les fonctions ci-dessous y touchent
alter table public.testeurs enable row level security;


-- Liste des testeurs (admins uniquement)
create or replace function public.admin_testeurs(p_key text, p_hash text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.est_admin(p_key, p_hash) then
    return jsonb_build_object('status', 'denied');
  end if;
  return jsonb_build_object('status', 'ok', 'testeurs', coalesce((
    select jsonb_agg(jsonb_build_object('pseudo', s.pseudo, 'ajoute_par', t.ajoute_par, 'ajoute_le', t.ajoute_le) order by t.ajoute_le desc)
    from public.testeurs t join public.tcg_saves s on s.pseudo_key = t.pseudo_key
  ), '[]'::jsonb));
end;
$$;

-- Nommer un testeur (le compte doit exister)
create or replace function public.admin_testeur_ajouter(p_key text, p_hash text, p_cible text)
returns text
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.est_admin(p_key, p_hash) then
    return 'denied';
  end if;
  if not exists (select 1 from public.tcg_saves where pseudo_key = lower(p_cible)) then
    return 'not_found';
  end if;
  insert into public.testeurs (pseudo_key, ajoute_par)
  values (lower(p_cible), lower(p_key))
  on conflict (pseudo_key) do nothing;
  return 'ok';
end;
$$;

-- Retirer un testeur
create or replace function public.admin_testeur_retirer(p_key text, p_hash text, p_cible text)
returns text
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.est_admin(p_key, p_hash) then
    return 'denied';
  end if;
  delete from public.testeurs where pseudo_key = lower(p_cible);
  return 'ok';
end;
$$;

-- Le site de démo demande : « ce compte a-t-il le droit d'entrer ? »
create or replace function public.acces_demo(p_key text, p_hash text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_login jsonb;
begin
  if public.est_admin(p_key, p_hash) then
    return 'ok';
  end if;
  v_login := public.tcg_login(lower(p_key), p_hash)::jsonb;
  if coalesce(v_login->>'status', '') <> 'ok' then
    return 'auth';
  end if;
  if exists (select 1 from public.testeurs where pseudo_key = lower(p_key)) then
    return 'ok';
  end if;
  return 'denied';
end;
$$;

revoke all on function public.admin_testeurs(text, text) from public;
revoke all on function public.admin_testeur_ajouter(text, text, text) from public;
revoke all on function public.admin_testeur_retirer(text, text, text) from public;
revoke all on function public.acces_demo(text, text) from public;
grant execute on function public.admin_testeurs(text, text) to anon, authenticated;
grant execute on function public.admin_testeur_ajouter(text, text, text) to anon, authenticated;
grant execute on function public.admin_testeur_retirer(text, text, text) to anon, authenticated;
grant execute on function public.acces_demo(text, text) to anon, authenticated;
