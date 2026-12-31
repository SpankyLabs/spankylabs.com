-- Bipolar: find any player by name, and get all their best times at once, to compare with them.
-- Everything here is already on the public leaderboards. Hidden players are never found. Safe to run again.

-- {"names": up to 8 that fit what was typed, the closest first}
create or replace function public.game_find(p_text text) returns jsonb
language sql stable security definer set search_path = '' as $$
  with wanted as (select upper(btrim(left(coalesce(p_text, ''), 16))) as t),
  found as (
    select p.name from public.game_players p, wanted w
    where w.t <> '' and not p.hidden and position(w.t in p.name) > 0
      and exists (select 1 from public.game_runs r where r.player = p.id)
    order by p.name <> w.t, position(w.t in p.name), length(p.name), p.name limit 8)
  select jsonb_build_object('names', coalesce((select jsonb_agg(f.name) from found f), '[]'::jsonb))
$$;

-- {"name", "times": {"level:version": ticks}}
create or replace function public.game_times(p_name text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce((select jsonb_build_object('name', p.name, 'times', coalesce((
      select jsonb_object_agg(r.level || ':' || r.stamp, r.ticks) from
        (select g.level, g.stamp, g.ticks from public.game_runs g where g.player = p.id order by g.created_at desc limit 500) r), '{}'::jsonb))
    from public.game_players p where p.name = upper(btrim(left(coalesce(p_name, ''), 16))) and not p.hidden), jsonb_build_object('error', 'gone'))
$$;

create index if not exists game_runs_player on public.game_runs (player);
revoke all on function public.game_find(text), public.game_times(text) from public, anon, authenticated;
grant execute on function public.game_find(text), public.game_times(text) to anon, authenticated;
