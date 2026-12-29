-- Bipolar: the fastest whole games, each player's best times on every main level added up, for spankylabs.com/play/100.
-- Added up here once a minute at most, however many people look, so no player is missed when a level gets crowded.
-- Which levels count is in game_facts, under 'game'. Needs 014 and 015. Safe to run again.

create table if not exists public.game_top (
  id      int primary key check (id = 1),
  made_at timestamptz not null,
  body    jsonb not null
);
alter table public.game_top enable row level security;
revoke all on public.game_top from public, anon, authenticated;

-- {"levels", "maker": his ticks or null, "whole": the ten fastest others, "part": the ten others who are furthest along}
create or replace function public.game_add_up() returns jsonb
language sql stable set search_path = '' as $$
  with levels as materialized (
    select g.level, g.stamp from public.game_facts a cross join jsonb_array_elements_text(a.facts -> 'levels') l join public.game_facts g on g.level = l
    where a.level = 'game'),
  sums as materialized (
    select r.player, count(*)::int as done, sum(r.ticks) as ticks, max(r.created_at) as since
    from levels l join public.game_runs r on r.level = l.level and r.stamp = l.stamp group by r.player),
  named as (select p.name, s.done, s.ticks, s.since, s.done = (select count(*) from levels) as is_whole
    from sums s join public.game_players p on p.id = s.player where not p.hidden)
  select jsonb_build_object(
    'levels', (select count(*) from levels),
    'maker', (select n.ticks from named n where n.name = 'SPANKYMCCRACKEN' and n.is_whole),
    'whole', coalesce((select jsonb_agg(jsonb_build_object('name', w.name, 'ticks', w.ticks) order by w.ticks, w.since) from
      (select * from named n where n.is_whole and n.name <> 'SPANKYMCCRACKEN' order by n.ticks, n.since limit 10) w), '[]'::jsonb),
    'part', coalesce((select jsonb_agg(jsonb_build_object('name', w.name, 'done', w.done) order by w.done desc, w.ticks) from
      (select * from named n where not n.is_whole and n.name <> 'SPANKYMCCRACKEN' order by n.done desc, n.ticks limit 10) w), '[]'::jsonb))
$$;

create or replace function public.game_totals() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare kept public.game_top;
begin
  select * into kept from public.game_top where id = 1;
  -- Only one visitor at a time adds up again. Everyone else gets what is there.
  if kept.id is null or (kept.made_at < now() - interval '1 minute' and pg_try_advisory_xact_lock(1605202601)) then
    insert into public.game_top as t (id, made_at, body) values (1, now(), public.game_add_up())
    on conflict (id) do update set made_at = excluded.made_at, body = excluded.body returning * into kept;
  end if;
  return kept.body;
end $$;

revoke all on function public.game_add_up(), public.game_totals() from public, anon, authenticated;
grant execute on function public.game_totals() to anon, authenticated;
