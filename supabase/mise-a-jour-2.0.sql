-- ============================================================
-- Stellaire TCG — mise à jour 2.0 de la base Supabase
--
-- À faire UNE fois : Supabase → SQL Editor → New query →
-- coller tout ce fichier → Run.
-- On peut le relancer sans risque (il ne supprime aucune donnée).
--
-- Ajoute :
--   1. l'icône et le titre des joueurs dans le classement
--   2. le classement de rapidité « Étoile filante » (par semaine)
--   3. le compteur de visites
--   4. les statistiques réservées aux admins (cara25 et ronflex)
-- ============================================================


-- ---------- 1. Icône + titre dans le classement ----------
alter table public.classement add column if not exists avatar text;
alter table public.classement add column if not exists titre text;


-- ---------- 2. Classement Étoile filante ----------
create table if not exists public.classement_etoile (
  pseudo_key  text        not null,              -- pseudo en minuscules
  pseudo      text        not null,              -- pseudo affiché
  semaine     text        not null,              -- ex. "2026-W48" (semaine du lundi au dimanche)
  meilleur_ms integer     not null check (meilleur_ms between 100 and 5000),
  avatar      text        check (avatar is null or avatar ~ '^[0-9]{1,4}_[NS]$'),
  maj         timestamptz not null default now(),
  primary key (pseudo_key, semaine)
);

alter table public.classement_etoile enable row level security;

-- Tout le monde peut LIRE le classement…
drop policy if exists "lecture publique" on public.classement_etoile;
create policy "lecture publique" on public.classement_etoile for select using (true);
-- …mais personne ne peut écrire directement : seule la fonction ci-dessous écrit,
-- après avoir vérifié le pseudo et le mot de passe du joueur.

create or replace function public.etoile_soumettre(p_key text, p_hash text, p_ms integer, p_avatar text default null)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_login   jsonb;
  v_semaine text := to_char(now() at time zone 'Europe/Paris', 'IYYY-"W"IW');
begin
  if p_ms is null or p_ms < 100 or p_ms > 5000 then
    return 'invalid';
  end if;

  -- Même vérification que la connexion au compte
  v_login := public.tcg_login(p_key, p_hash)::jsonb;
  if coalesce(v_login->>'status', '') <> 'ok' then
    return 'auth';
  end if;

  if p_avatar is not null and p_avatar !~ '^[0-9]{1,4}_[NS]$' then
    p_avatar := null;
  end if;

  insert into public.classement_etoile (pseudo_key, pseudo, semaine, meilleur_ms, avatar)
  values (lower(p_key), left(coalesce(v_login->>'pseudo', p_key), 24), v_semaine, p_ms, p_avatar)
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


-- ---------- 3. Compteur de visites ----------
create table if not exists public.visites (
  jour date    primary key,
  n    integer not null default 0
);

-- Sécurité activée sans aucune règle : personne ne lit ni n'écrit directement
alter table public.visites enable row level security;

create or replace function public.compter_visite()
returns void
language sql
security definer
set search_path = public
as $$
  insert into public.visites (jour, n)
  values ((now() at time zone 'Europe/Paris')::date, 1)
  on conflict (jour) do update set n = public.visites.n + 1;
$$;

revoke all on function public.compter_visite() from public;
grant execute on function public.compter_visite() to anon, authenticated;


-- ---------- 4. Statistiques (admins uniquement) ----------
-- Pour changer les admins : modifier la liste ci-dessous (pseudos en minuscules)
-- ET la liste ADMIN_PSEUDOS dans js/stats.js.
create or replace function public.admin_stats(p_key text, p_hash text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_login jsonb;
  v_today date := (now() at time zone 'Europe/Paris')::date;
begin
  if lower(p_key) <> all (array['cara25', 'ronflex']) then
    return jsonb_build_object('status', 'forbidden');
  end if;

  v_login := public.tcg_login(p_key, p_hash)::jsonb;
  if coalesce(v_login->>'status', '') <> 'ok' then
    return jsonb_build_object('status', 'auth');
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
    'joueurs',        (select count(*) from public.classement),
    'cartes_moyenne', coalesce((select round(avg(cartes)) from public.classement), 0),
    'top',            coalesce((
        select jsonb_agg(t)
        from (select pseudo, cartes, shinys from public.classement order by cartes desc, shinys desc limit 5) t
      ), '[]'::jsonb),
    'etoile_joueurs', (select count(*) from public.classement_etoile
                       where semaine = to_char(now() at time zone 'Europe/Paris', 'IYYY-"W"IW'))
  );
end;
$$;

revoke all on function public.admin_stats(text, text) from public;
grant execute on function public.admin_stats(text, text) to anon, authenticated;
