-- ============================================================
-- Stellaire TCG — mise à jour 2.6 : sécurité
--
-- À faire UNE fois : Supabase → SQL Editor → New query →
-- coller tout ce fichier → Run. On peut le relancer sans risque :
-- il ne supprime aucune donnée et aucun compte.
-- Les deux sites (officiel et test) continuent de marcher, même
-- avant la mise à jour du code.
--
--   1. Classement : le serveur recompte les cartes lui-même à partir
--      de la sauvegarde en ligne, au lieu de croire les chiffres
--      envoyés par le navigateur.
--   2. Personne ne peut plus prendre la place d'un autre joueur dans
--      les classements avec un pseudo presque identique.
--   3. Étoile filante : un temps plus rapide que 200 ms est refusé.
--   4. Journal des sauvegardes suspectes (énorme gain de cartes d'un
--      coup), visible dans l'onglet Admin. Rien n'est bloqué.
--   5. Les tableaux ne peuvent plus être modifiés directement depuis
--      le site : tout passe par les fonctions qui vérifient le mot de passe.
-- ============================================================


-- ---------- 1. Recompte du classement ----------

-- Compte les cartes d'une sauvegarde, avec les mêmes règles que le site
-- (clé « 25_N » / « 25_S », numéro 1 à 1025, au moins 1 exemplaire).
create or replace function public.compter_cartes(p_data jsonb)
returns table (cartes integer, shinys integer)
language sql
immutable
set search_path = public
as $$
  select count(*)::int,
         count(*) filter (where right(c.key, 2) = '_S')::int
  from jsonb_each(
         case when jsonb_typeof(p_data->'collection') = 'object'
              then p_data->'collection' else '{}'::jsonb end
       ) as c(key, value)
  where case when c.key ~ '^[0-9]{1,4}_[NS]$' and jsonb_typeof(c.value) = 'number'
             then split_part(c.key, '_', 1)::int between 1 and 1025
                  and (c.value)::numeric >= 1
             else false end;
$$;

revoke all on function public.compter_cartes(jsonb) from public, anon, authenticated;

-- Vrai si la sauvegarde contient bien cette carte (pour l'icône du joueur)
create or replace function public.possede_carte(p_data jsonb, p_carte text)
returns boolean
language sql
immutable
set search_path = public
as $$
  select case when p_carte ~ '^[0-9]{1,4}_[NS]$'
                   and jsonb_typeof(p_data->'collection'->p_carte) = 'number'
              then (p_data->'collection'->>p_carte)::numeric >= 1
              else false end;
$$;

revoke all on function public.possede_carte(jsonb, text) from public, anon, authenticated;


-- Même nom et mêmes paramètres qu'avant (l'ancien site continue de marcher),
-- mais p_cartes et p_shinys ne sont plus utilisés : la sauvegarde en ligne fait foi.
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
  v_key    text := lower(p_key);
  v_login  jsonb;
  v_pseudo text;
  v_data   jsonb;
  v_cartes integer;
  v_shinys integer;
  v_id     bigint;
begin
  v_login := public.tcg_login(v_key, p_hash)::jsonb;
  if coalesce(v_login->>'status', '') <> 'ok' then
    return 'auth';
  end if;
  v_data := coalesce(v_login->'data', '{}'::jsonb);

  -- Le nom affiché doit correspondre au compte (sinon on affiche la clé du compte)
  v_pseudo := left(coalesce(v_login->>'pseudo', ''), 24);
  if lower(v_pseudo) <> v_key then
    v_pseudo := v_key;
  end if;

  select c.cartes, c.shinys into v_cartes, v_shinys
  from public.compter_cartes(v_data) c;

  if p_avatar is not null and not public.possede_carte(v_data, p_avatar) then
    p_avatar := null;
  end if;
  p_titre := left(p_titre, 40);

  select id into v_id
  from public.classement
  where lower(pseudo) = v_key
  order by cartes desc
  limit 1;

  if v_id is null then
    insert into public.classement (pseudo, cartes, shinys, avatar, titre)
    values (v_pseudo, v_cartes, v_shinys, p_avatar, p_titre);
  else
    -- Le score suit la sauvegarde : il peut aussi baisser
    -- (par exemple après le nettoyage d'une triche)
    update public.classement
    set pseudo = v_pseudo,
        cartes = v_cartes,
        shinys = v_shinys,
        avatar = p_avatar,
        titre  = p_titre
    where id = v_id;
  end if;

  return 'ok';
end;
$$;

revoke all on function public.classement_soumettre(text, text, integer, integer, text, text) from public;
grant execute on function public.classement_soumettre(text, text, integer, integer, text, text) to anon, authenticated;


-- ---------- 2. Création de compte : la clé doit correspondre au pseudo ----------
-- Avant, on pouvait créer (sans passer par le site) un compte « CARA25 »
-- au nom affiché « Cara25 », et écraser la ligne de Cara25 dans le classement.
create or replace function public.tcg_register(p_key text, p_pseudo text, p_hash text, p_data jsonb)
returns text
language plpgsql
security definer
set search_path = public
as $$
begin
  p_pseudo := btrim(p_pseudo);
  if p_key is null or p_pseudo is null
     or length(p_key) < 2 or length(p_key) > 24
     or p_key <> lower(p_key)
     or lower(p_pseudo) <> p_key
     or p_pseudo ~ '[[:cntrl:]<>&"''`]'
     or p_hash is null or p_hash !~ '^[0-9a-f]{64}$'
     or p_data is null or jsonb_typeof(p_data) <> 'object'
     or pg_column_size(p_data) > 300000 then
    return 'invalid';
  end if;
  insert into public.tcg_saves(pseudo_key, pseudo, pass_hash, data)
  values (p_key, p_pseudo, p_hash, p_data)
  on conflict (pseudo_key) do nothing;
  if found then return 'ok'; end if;
  return 'exists';
end;
$$;

revoke all on function public.tcg_register(text, text, text, jsonb) from public;
grant execute on function public.tcg_register(text, text, text, jsonb) to anon, authenticated;


-- ---------- 3. Étoile filante ----------
create or replace function public.etoile_soumettre(p_key text, p_hash text, p_ms integer, p_avatar text default null)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_key     text := lower(p_key);
  v_login   jsonb;
  v_pseudo  text;
  v_semaine text := to_char(now() at time zone 'Europe/Paris', 'IYYY-"W"IW');
begin
  -- En dessous de 200 ms : impossible de voir l'étoile ET de la toucher
  if p_ms is null or p_ms < 200 or p_ms > 5000 then
    return 'invalid';
  end if;

  v_login := public.tcg_login(v_key, p_hash)::jsonb;
  if coalesce(v_login->>'status', '') <> 'ok' then
    return 'auth';
  end if;

  v_pseudo := left(coalesce(v_login->>'pseudo', ''), 24);
  if lower(v_pseudo) <> v_key then
    v_pseudo := v_key;
  end if;

  if p_avatar is not null and not public.possede_carte(coalesce(v_login->'data', '{}'::jsonb), p_avatar) then
    p_avatar := null;
  end if;

  insert into public.classement_etoile (pseudo_key, pseudo, semaine, meilleur_ms, avatar)
  values (v_key, v_pseudo, v_semaine, p_ms, p_avatar)
  on conflict (pseudo_key, semaine) do update
    set meilleur_ms = least(public.classement_etoile.meilleur_ms, excluded.meilleur_ms),
        pseudo      = excluded.pseudo,
        avatar      = excluded.avatar,
        maj         = now();

  return 'ok';
end;
$$;

revoke all on function public.etoile_soumettre(text, text, integer, text) from public;
grant execute on function public.etoile_soumettre(text, text, integer, text) to anon, authenticated;


-- ---------- 4. Journal des sauvegardes suspectes ----------
-- La sauvegarde est toujours écrite (on ne veut jamais faire perdre sa
-- progression à un joueur honnête) ; un énorme gain d'un coup est noté
-- pour que les admins puissent vérifier.
create table if not exists public.journal_suspect (
  id          bigint      generated by default as identity primary key,
  pseudo_key  text        not null,
  quand       timestamptz not null default now(),
  cartes_avant integer    not null,
  cartes_apres integer    not null,
  shinys_avant integer    not null,
  shinys_apres integer    not null
);
create index if not exists journal_suspect_pseudo on public.journal_suspect (pseudo_key, quand desc);

-- Sécurité activée sans aucune règle : seules les fonctions y touchent
alter table public.journal_suspect enable row level security;
revoke all on table public.journal_suspect from anon, authenticated;

create or replace function public.tcg_save(p_key text, p_hash text, p_data jsonb)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  r        public.tcg_saves;
  v_avant  record;
  v_apres  record;
begin
  if p_data is null or jsonb_typeof(p_data) <> 'object' or pg_column_size(p_data) > 300000 then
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

  select * into v_avant from public.compter_cartes(r.data);
  select * into v_apres from public.compter_cartes(p_data);
  -- Seuils larges : 10 boosters ouverts d'un coup = 60 cartes au maximum
  if v_apres.cartes - v_avant.cartes > 100 or v_apres.shinys - v_avant.shinys > 25 then
    insert into public.journal_suspect (pseudo_key, cartes_avant, cartes_apres, shinys_avant, shinys_apres)
    values (p_key, v_avant.cartes, v_apres.cartes, v_avant.shinys, v_apres.shinys);
  end if;

  update public.tcg_saves set data = p_data, fails = 0, updated_at = now() where pseudo_key = p_key;
  return 'ok';
end;
$$;

revoke all on function public.tcg_save(text, text, jsonb) from public;
grant execute on function public.tcg_save(text, text, jsonb) to anon, authenticated;


-- Statistiques admin : même chose qu'avant + nombre d'alertes par joueur (30 jours)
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
                 (s.locked_until is not null and s.locked_until > now()) as bloque,
                 (select count(*) from public.journal_suspect js
                   where js.pseudo_key = s.pseudo_key and js.quand > now() - interval '30 days') as alertes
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


-- ---------- 5. Pas d'écriture directe dans les tableaux ----------
-- La sécurité (RLS) bloquait déjà les écritures ; on retire en plus les
-- droits eux-mêmes, par précaution. Le site garde la LECTURE des
-- classements et du mode maintenance.
revoke insert, update, delete, truncate, references, trigger
  on table public.classement, public.classement_etoile, public.site_config
  from anon, authenticated;
revoke all on table public.tcg_saves, public.testeurs, public.visites, public.admin_secret
  from anon, authenticated;


-- ---------- 6. Remettre le classement à jour une fois ----------
-- Recalcule tout le monde depuis les sauvegardes (corrige les faux scores).
update public.classement k
set cartes = c.cartes, shinys = c.shinys
from public.tcg_saves s
cross join lateral public.compter_cartes(s.data) c
where s.pseudo_key = lower(k.pseudo)
  and (k.cartes <> c.cartes or k.shinys <> c.shinys);
