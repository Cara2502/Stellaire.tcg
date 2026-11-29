-- ============================================================
-- Stellaire TCG — mise à jour 2.4 : onglet Admin et sécurité
--
--   1. Maintenance pilotée par les comptes admins (plus de mot de passe séparé)
--   2. Statistiques admin enrichies : joueurs actifs, liste des joueurs
--   3. Sécurité : la sauvegarde (tcg_save) compte aussi les mauvais mots de
--      passe et bloque après 8 essais, comme la connexion
--   4. Suppression de l'ancienne fonction set_maintenance (remplacée)
-- On peut relancer ce fichier sans risque.
-- ============================================================


-- ---------- Vérification commune : « ce compte est-il un admin avec le bon mot de passe ? » ----------
create or replace function public.est_admin(p_key text, p_hash text)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
begin
  if lower(p_key) <> all (array['cara25', 'ronflex']) then
    return false;
  end if;
  return coalesce(public.tcg_login(lower(p_key), p_hash)->>'status', '') = 'ok';
end;
$$;
-- Utilisée seulement par les fonctions ci-dessous, pas depuis le site
revoke all on function public.est_admin(text, text) from public, anon, authenticated;


-- ---------- 1. Maintenance ----------
create or replace function public.admin_maintenance(p_key text, p_hash text, p_on boolean, p_message text)
returns text
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.est_admin(p_key, p_hash) then
    return 'denied';
  end if;
  insert into public.site_config (key, value, updated_at)
  values ('maintenance', jsonb_build_object('on', coalesce(p_on, false), 'message', left(coalesce(p_message, ''), 140)), now())
  on conflict (key) do update set value = excluded.value, updated_at = now();
  return 'ok';
end;
$$;

revoke all on function public.admin_maintenance(text, text, boolean, text) from public;
grant execute on function public.admin_maintenance(text, text, boolean, text) to anon, authenticated;

drop function if exists public.set_maintenance(text, boolean, text);


-- ---------- 2. Statistiques admin ----------
create or replace function public.admin_stats(p_key text, p_hash text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_today   date := (now() at time zone 'Europe/Paris')::date;
  v_semaine text := to_char(now() at time zone 'Europe/Paris', 'IYYY-"W"IW');
begin
  if not public.est_admin(p_key, p_hash) then
    return jsonb_build_object('status', 'denied');
  end if;

  return jsonb_build_object(
    'status',         'ok',
    'visites_jour',   coalesce((select n from public.visites where jour = v_today), 0),
    'visites_7j',     coalesce((select sum(n) from public.visites where jour > v_today - 7), 0),
    'visites_30j',    coalesce((select sum(n) from public.visites where jour > v_today - 30), 0),
    'visites_par_jour', coalesce((
        select jsonb_agg(jsonb_build_object('jour', d::date, 'n', coalesce(v.n, 0)) order by d)
        from generate_series((v_today - 13)::timestamp, v_today::timestamp, interval '1 day') as d
        left join public.visites v on v.jour = d::date
      ), '[]'::jsonb),
    'comptes',        (select count(*) from public.tcg_saves),
    'actifs_jour',    (select count(*) from public.tcg_saves where updated_at > now() - interval '24 hours'),
    'actifs_7j',      (select count(*) from public.tcg_saves where updated_at > now() - interval '7 days'),
    'discord_lies',   (select count(*) from public.tcg_saves where discord_user is not null),
    'etoile_joueurs', (select count(*) from public.classement_etoile where semaine = v_semaine),
    'joueurs', coalesce((
        select jsonb_agg(j order by j.derniere_activite desc nulls last)
        from (
          select s.pseudo,
                 coalesce(c.cartes, 0) as cartes,
                 coalesce(c.shinys, 0) as shinys,
                 s.updated_at as derniere_activite,
                 s.discord_user is not null as discord,
                 (s.locked_until is not null and s.locked_until > now()) as bloque
          from public.tcg_saves s
          left join public.classement c on lower(c.pseudo) = s.pseudo_key
          limit 500
        ) j
      ), '[]'::jsonb)
  );
end;
$$;

revoke all on function public.admin_stats(text, text) from public;
grant execute on function public.admin_stats(text, text) to anon, authenticated;


-- ---------- 3. Sauvegarde : mêmes protections que la connexion ----------
create or replace function public.tcg_save(p_key text, p_hash text, p_data jsonb)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  r public.tcg_saves;
begin
  if p_data is null or pg_column_size(p_data) > 300000 then
    return 'invalid';
  end if;
  select * into r from public.tcg_saves where pseudo_key = p_key;
  if not found then
    return 'not_found';
  end if;
  if r.locked_until is not null and r.locked_until > now() then
    return 'locked';
  end if;
  if r.pass_hash <> p_hash then
    update public.tcg_saves
       set locked_until = case when fails + 1 >= 8 then now() + interval '10 minutes' else null end,
           fails = case when fails + 1 >= 8 then 0 else fails + 1 end
     where pseudo_key = p_key;
    return 'bad_password';
  end if;
  update public.tcg_saves set data = p_data, fails = 0, updated_at = now() where pseudo_key = p_key;
  return 'ok';
end;
$$;
