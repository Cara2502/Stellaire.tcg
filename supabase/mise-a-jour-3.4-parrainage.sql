-- ============================================================
-- Stellaire TCG — mise à jour 3.4 : parrainage
--
-- Un joueur partage son lien (…/?parrain=SonPseudo). Le nouveau joueur
-- qui crée son compte avec ce lien devient son « filleul » : ils
-- deviennent amis tout de suite. Quand le filleul atteint le niveau 5
-- (100 cartes différentes, Mégas comprises), chacun peut récupérer
-- 1 Booster Shiny, une seule fois.
--
-- Protections :
--  - on ne peut se lier qu'à un seul parrain, et seulement en débutant
--    (moins de 50 cartes différentes) ;
--  - pas soi-même, pas un parrain qui est déjà son propre filleul ;
--  - 20 filleuls au plus par parrain ;
--  - chaque récompense ne se récupère qu'une fois (noté ici, côté serveur).
--
-- Une nouvelle table, sécurité activée sans aucune règle : seules les
-- fonctions ci-dessous y touchent. Rien n'est supprimé ni modifié dans
-- les tables existantes (sauf l'ajout de l'amitié parrain ↔ filleul).
-- ============================================================

create table if not exists public.parrainages (
  filleul      text        primary key,           -- pseudo_key du nouveau joueur
  parrain      text        not null,              -- pseudo_key de celui qui l'a invité
  le           timestamptz not null default now(),
  filleul_recu boolean     not null default false, -- le filleul a récupéré son Booster Shiny
  parrain_recu boolean     not null default false  -- le parrain a récupéré le sien
);
create index if not exists parrainages_parrain on public.parrainages (parrain);
alter table public.parrainages enable row level security;
revoke all on table public.parrainages from anon, authenticated;

-- Niveau de dresseur d'une sauvegarde : 1 niveau toutes les 25 cartes différentes
-- (normales, Shiny et Mégas), comme dans le jeu (js/home.js, getTrainerLevel)
create or replace function public.niveau_dresseur(p_data jsonb)
returns integer
language sql
immutable
set search_path = public
as $$
  select 1 + ((select cartes from public.compter_cartes(p_data))
            + (select count(*)::int from jsonb_each(
                 case when jsonb_typeof(p_data->'megas') = 'object' then p_data->'megas' else '{}'::jsonb end
               ) as m(key, value)
               where jsonb_typeof(m.value) = 'number' and (m.value)::numeric >= 1)) / 25;
$$;
revoke all on function public.niveau_dresseur(jsonb) from public, anon, authenticated;

-- ---------- Se lier à un parrain ----------
create or replace function public.parrain_lier(p_key text, p_hash text, p_parrain text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_me      text := lower(p_key);
  v_parrain text := lower(trim(p_parrain));
  v_data    jsonb;
begin
  if not public.social_auth(v_me, p_hash) then return 'denied'; end if;
  if v_parrain is null or v_parrain = '' then return 'introuvable'; end if;
  if v_parrain = v_me then return 'soi'; end if;
  if not exists (select 1 from public.tcg_saves where pseudo_key = v_parrain) then return 'introuvable'; end if;
  if exists (select 1 from public.parrainages where filleul = v_me) then return 'deja'; end if;
  if exists (select 1 from public.parrainages where filleul = v_parrain and parrain = v_me) then return 'soi'; end if;
  select data into v_data from public.tcg_saves where pseudo_key = v_me;
  if (select cartes from public.compter_cartes(coalesce(v_data, '{}'::jsonb))) >= 50 then return 'trop_tard'; end if;
  if (select count(*) from public.parrainages where parrain = v_parrain) >= 20 then return 'plein'; end if;

  insert into public.parrainages (filleul, parrain) values (v_me, v_parrain) on conflict do nothing;
  -- Le parrain et le filleul deviennent amis
  if not exists (select 1 from public.amis where (de = v_me and vers = v_parrain) or (de = v_parrain and vers = v_me)) then
    insert into public.amis (de, vers, statut) values (v_parrain, v_me, 'ok') on conflict do nothing;
  else
    update public.amis set statut = 'ok' where (de = v_me and vers = v_parrain) or (de = v_parrain and vers = v_me);
  end if;
  return 'ok';
end;
$$;
revoke all on function public.parrain_lier(text, text, text) from public;
grant execute on function public.parrain_lier(text, text, text) to anon, authenticated;

-- ---------- Où j'en suis : mon parrain, mes filleuls ----------
create or replace function public.parrain_etat(p_key text, p_hash text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_me text := lower(p_key);
begin
  if not public.social_auth(v_me, p_hash) then return jsonb_build_object('status', 'denied'); end if;
  return jsonb_build_object(
    'status', 'ok',
    'mon_niveau', (select public.niveau_dresseur(s.data) from public.tcg_saves s where s.pseudo_key = v_me),
    'debutant', (select (select cartes from public.compter_cartes(s.data)) < 50 from public.tcg_saves s where s.pseudo_key = v_me),
    'parrain', (
      select jsonb_build_object('pseudo', s.pseudo, 'recu', p.filleul_recu)
      from public.parrainages p join public.tcg_saves s on s.pseudo_key = p.parrain
      where p.filleul = v_me),
    'filleuls', coalesce((
      select jsonb_agg(jsonb_build_object(
               'pseudo', s.pseudo,
               'niveau', public.niveau_dresseur(s.data),
               'recu', p.parrain_recu) order by p.le desc)
      from public.parrainages p join public.tcg_saves s on s.pseudo_key = p.filleul
      where p.parrain = v_me), '[]'::jsonb)
  );
end;
$$;
revoke all on function public.parrain_etat(text, text) from public;
grant execute on function public.parrain_etat(text, text) to anon, authenticated;

-- ---------- Récupérer une récompense ----------
-- p_filleul vide : ma récompense de filleul ; sinon : ma récompense de parrain pour ce filleul.
create or replace function public.parrain_recuperer(p_key text, p_hash text, p_filleul text default null)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_me     text := lower(p_key);
  v_niveau integer;
begin
  if not public.social_auth(v_me, p_hash) then return 'denied'; end if;
  if p_filleul is null or trim(p_filleul) = '' then
    select public.niveau_dresseur(data) into v_niveau from public.tcg_saves where pseudo_key = v_me;
    if coalesce(v_niveau, 0) < 5 then return 'trop_tot'; end if;
    update public.parrainages set filleul_recu = true where filleul = v_me and not filleul_recu;
  else
    select public.niveau_dresseur(data) into v_niveau from public.tcg_saves where pseudo_key = lower(trim(p_filleul));
    if coalesce(v_niveau, 0) < 5 then return 'trop_tot'; end if;
    update public.parrainages set parrain_recu = true
     where filleul = lower(trim(p_filleul)) and parrain = v_me and not parrain_recu;
  end if;
  return case when found then 'ok' else 'deja' end;
end;
$$;
revoke all on function public.parrain_recuperer(text, text, text) from public;
grant execute on function public.parrain_recuperer(text, text, text) to anon, authenticated;
