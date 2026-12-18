-- ============================================================
-- Stellaire TCG — mise à jour 3.3 : classement de la semaine qui tourne
--
-- Chaque semaine (lundi → dimanche, heure de Paris), le classement porte
-- sur UN mini-jeu, à tour de rôle :
--   Étoile filante (meilleur temps)  →  Pluie de météores (meilleur score)
--   →  Constellation (plus longue suite)  →  Étoile filante  → …
-- La semaine du lundi 14 décembre 2026 est celle de l'Étoile filante.
--
-- Une nouvelle table et deux fonctions. Rien n'est supprimé : l'ancien
-- classement « classement_etoile » reste en place pour le site officiel.
-- Sécurité : lecture pour tout le monde, écriture uniquement par la
-- fonction semaine_soumettre, après vérification du mot de passe.
-- ============================================================

-- ---------- Le jeu d'une semaine ----------
create or replace function public.jeu_de_la_semaine(p_jour date default (now() at time zone 'Europe/Paris')::date)
returns text
language sql
stable
as $$
  select (array['star', 'rain', 'seq'])[1 + mod(mod((date_trunc('week', p_jour)::date - date '2026-12-14') / 7, 3) + 3, 3)];
$$;
grant execute on function public.jeu_de_la_semaine(date) to anon, authenticated;

-- ---------- Le tableau ----------
create table if not exists public.classement_semaine (
  pseudo_key  text        not null,              -- pseudo en minuscules
  pseudo      text        not null,              -- pseudo affiché
  semaine     text        not null,              -- ex. "2026-W51"
  jeu         text        not null check (jeu in ('star', 'rain', 'seq')),
  score       integer     not null check (score between 0 and 100000), -- ms (étoile), points (pluie), astres (constellation)
  avatar      text        check (avatar is null or avatar ~ '^[0-9]{1,4}_[NS]$'),
  maj         timestamptz not null default now(),
  primary key (pseudo_key, semaine)
);
create index if not exists classement_semaine_semaine on public.classement_semaine (semaine, score);

alter table public.classement_semaine enable row level security;
drop policy if exists "lecture publique" on public.classement_semaine;
create policy "lecture publique" on public.classement_semaine for select using (true);
revoke insert, update, delete, truncate, references, trigger on table public.classement_semaine from anon, authenticated;
grant select on table public.classement_semaine to anon, authenticated;

-- ---------- Envoyer son meilleur score de la semaine ----------
create or replace function public.semaine_soumettre(p_key text, p_hash text, p_jeu text, p_score integer, p_avatar text default null)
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
  v_jeu     text := public.jeu_de_la_semaine();
begin
  -- Seul le jeu de la semaine compte
  if p_jeu is distinct from v_jeu then
    return 'wrong_game';
  end if;
  -- Scores impossibles refusés :
  --  étoile : moins de 200 ms, on ne peut pas voir l'étoile ET la toucher
  --  pluie  : même en attrapant tout avec le combo ×3, on reste vers 500-600 points
  --  constellation : au-delà de 60 astres d'affilée, ce n'est plus de la mémoire humaine
  if p_score is null
     or (v_jeu = 'star' and (p_score < 200 or p_score > 5000))
     or (v_jeu = 'rain' and (p_score < 1 or p_score > 700))
     or (v_jeu = 'seq'  and (p_score < 1 or p_score > 60)) then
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

  insert into public.classement_semaine (pseudo_key, pseudo, semaine, jeu, score, avatar)
  values (v_key, v_pseudo, v_semaine, v_jeu, p_score, p_avatar)
  on conflict (pseudo_key, semaine) do update
    set score  = case when v_jeu = 'star'
                      then least(public.classement_semaine.score, excluded.score)
                      else greatest(public.classement_semaine.score, excluded.score) end,
        pseudo = excluded.pseudo,
        avatar = excluded.avatar,
        maj    = now();

  return 'ok';
end;
$$;
revoke all on function public.semaine_soumettre(text, text, text, integer, text) from public;
grant execute on function public.semaine_soumettre(text, text, text, integer, text) to anon, authenticated;

-- ---------- Reprendre les temps déjà faits cette semaine (Étoile filante) ----------
insert into public.classement_semaine (pseudo_key, pseudo, semaine, jeu, score, avatar, maj)
select pseudo_key, pseudo, semaine, 'star', meilleur_ms, avatar, maj
from public.classement_etoile
where semaine = to_char(now() at time zone 'Europe/Paris', 'IYYY-"W"IW')
  and public.jeu_de_la_semaine() = 'star'
on conflict (pseudo_key, semaine) do nothing;
