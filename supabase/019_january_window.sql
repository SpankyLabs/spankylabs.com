-- Posting reopens until the end of January 31, 2027, US Central, and voting runs through the end of 2027 (Eric, 2027-01-02).
-- The round started in 2026, so its rows keep year = 2026.
create or replace function public.posting_open(y int) returns boolean
language sql stable set search_path = '' as $$
  select y = 2026 and now() < timestamptz '2027-02-01 00:00:00 America/Chicago'
$$;

create or replace function public.voting_open() returns boolean
language sql stable set search_path = '' as $$
  select now() < timestamptz '2028-01-01 00:00:00 America/Chicago'
$$;
