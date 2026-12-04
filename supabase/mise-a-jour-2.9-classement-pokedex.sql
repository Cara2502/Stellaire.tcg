-- ============================================================
-- Stellaire TCG — mise à jour 2.9 : classement par Pokédex
--
-- Lecture seule : pour chaque joueur du classement, nombre de
-- Pokémon différents (normal ou Shiny) entre p_debut et p_fin
-- (une région, ou 1 → 1025 pour tout le Pokédex). Top 50.
-- ============================================================

create or replace function public.classement_pokedex(p_debut integer default 1, p_fin integer default 1025)
returns table (pseudo text, avatar text, titre text, n integer)
language sql
stable
security definer
set search_path = public
as $$
  select c.pseudo, c.avatar, c.titre, x.n::integer
    from (
      select s.pseudo_key, count(distinct split_part(e.key, '_', 1)::integer) as n
        from public.tcg_saves s,
             jsonb_each_text(case when jsonb_typeof(s.data -> 'collection') = 'object' then s.data -> 'collection' else '{}'::jsonb end) e
       where e.key ~ '^\d{1,4}_[NS]$'
         and e.value ~ '^\d{1,6}$' and e.value::integer > 0
         and split_part(e.key, '_', 1)::integer between greatest(1, p_debut) and least(1025, p_fin)
       group by s.pseudo_key
    ) x
    join public.classement c on lower(c.pseudo) = x.pseudo_key
   order by x.n desc, c.pseudo
   limit 50;
$$;

revoke all on function public.classement_pokedex(integer, integer) from public;
grant execute on function public.classement_pokedex(integer, integer) to anon, authenticated;
