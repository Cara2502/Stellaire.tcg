-- ============================================================
-- Stellaire TCG — mise à jour 2.3 : récupération de compte
--
--   1. Un admin (cara25, ronflex) peut donner un nouveau mot de passe
--      à un joueur qui a oublié le sien.
--   2. Un joueur peut lier son compte Discord, puis s'en servir pour
--      choisir un nouveau mot de passe s'il oublie le sien.
--
-- Rappel : les mots de passe ne sont jamais enregistrés, seulement une
-- empreinte calculée par le site (64 caractères). On ne peut donc pas
-- « retrouver » un mot de passe, seulement en mettre un nouveau.
-- On peut relancer ce fichier sans risque.
-- ============================================================


-- ---------- 1. Réinitialisation par un admin ----------
create or replace function public.admin_reinitialiser_mdp(
  p_key text, p_hash text, p_cible text, p_nouveau_hash text
)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_login jsonb;
begin
  if lower(p_key) <> all (array['cara25', 'ronflex']) then
    return 'forbidden';
  end if;
  v_login := public.tcg_login(lower(p_key), p_hash)::jsonb;
  if coalesce(v_login->>'status', '') <> 'ok' then
    return 'auth';
  end if;
  if p_nouveau_hash is null or p_nouveau_hash !~ '^[0-9a-f]{64}$' then
    return 'invalid';
  end if;

  update public.tcg_saves
  set pass_hash = p_nouveau_hash, fails = 0, locked_until = null
  where pseudo_key = lower(p_cible);
  if not found then
    return 'not_found';
  end if;
  return 'ok';
end;
$$;

revoke all on function public.admin_reinitialiser_mdp(text, text, text, text) from public;
grant execute on function public.admin_reinitialiser_mdp(text, text, text, text) to anon, authenticated;


-- ---------- 2. Connexion Discord ----------
-- Identifiant de la connexion Discord (géré par Supabase Auth) lié au compte.
-- Un compte Discord ne peut être lié qu'à un seul compte du jeu.
alter table public.tcg_saves add column if not exists discord_user uuid;
create unique index if not exists tcg_saves_discord_user_key on public.tcg_saves (discord_user);

-- Lier : le joueur doit être connecté à Discord ET donner son mot de passe du jeu
create or replace function public.discord_lier(p_key text, p_hash text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid   uuid := auth.uid();
  v_login jsonb;
begin
  if v_uid is null then
    return 'no_session';
  end if;
  v_login := public.tcg_login(lower(p_key), p_hash)::jsonb;
  if coalesce(v_login->>'status', '') <> 'ok' then
    return 'auth';
  end if;
  if exists (select 1 from public.tcg_saves where discord_user = v_uid and pseudo_key <> lower(p_key)) then
    return 'deja_lie_ailleurs';
  end if;
  update public.tcg_saves set discord_user = v_uid where pseudo_key = lower(p_key);
  return 'ok';
end;
$$;

-- Délier (avec le mot de passe du jeu)
create or replace function public.discord_delier(p_key text, p_hash text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_login jsonb;
begin
  v_login := public.tcg_login(lower(p_key), p_hash)::jsonb;
  if coalesce(v_login->>'status', '') <> 'ok' then
    return 'auth';
  end if;
  update public.tcg_saves set discord_user = null where pseudo_key = lower(p_key);
  return 'ok';
end;
$$;

-- Quel compte du jeu est lié au Discord connecté ?
create or replace function public.discord_mon_compte()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  r     record;
begin
  if v_uid is null then
    return jsonb_build_object('status', 'no_session');
  end if;
  select pseudo_key, pseudo into r from public.tcg_saves where discord_user = v_uid;
  if not found then
    return jsonb_build_object('status', 'not_linked');
  end if;
  return jsonb_build_object('status', 'ok', 'pseudo_key', r.pseudo_key, 'pseudo', r.pseudo);
end;
$$;

-- Nouveau mot de passe grâce à Discord
create or replace function public.discord_recuperer(p_key text, p_nouveau_hash text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    return 'no_session';
  end if;
  if p_nouveau_hash is null or p_nouveau_hash !~ '^[0-9a-f]{64}$' then
    return 'invalid';
  end if;
  update public.tcg_saves
  set pass_hash = p_nouveau_hash, fails = 0, locked_until = null
  where pseudo_key = lower(p_key) and discord_user = v_uid;
  if not found then
    return 'not_linked';
  end if;
  return 'ok';
end;
$$;

revoke all on function public.discord_lier(text, text) from public;
revoke all on function public.discord_delier(text, text) from public;
revoke all on function public.discord_mon_compte() from public;
revoke all on function public.discord_recuperer(text, text) from public;
grant execute on function public.discord_lier(text, text) to anon, authenticated;
grant execute on function public.discord_delier(text, text) to anon, authenticated;
grant execute on function public.discord_mon_compte() to anon, authenticated;
grant execute on function public.discord_recuperer(text, text) to anon, authenticated;
