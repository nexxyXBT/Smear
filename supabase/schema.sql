-- Smear Stack Leaderboard Schema for Supabase
-- Run this once in the Supabase SQL Editor

create table if not exists public.smear_scores (
  id uuid primary key default gen_random_uuid(),
  player_key text not null unique,
  telegram_id bigint,
  username text not null check (char_length(username) between 1 and 32),
  best_height integer not null default 0 check (best_height >= 0 and best_height <= 9999),
  best_streak integer not null default 0 check (best_streak >= 0),
  shavings_grams integer not null default 0 check (shavings_grams >= 0),
  erased_percent numeric(5,2) not null default 0,
  updated_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create index if not exists idx_smear_scores_rank
  on public.smear_scores (best_height desc, best_streak desc, updated_at asc);

alter table public.smear_scores enable row level security;

drop policy if exists "Public can read smear leaderboard" on public.smear_scores;
create policy "Public can read smear leaderboard"
  on public.smear_scores
  for select
  using (true);

create or replace function public.upsert_smear_score(
  p_player_key text,
  p_telegram_id bigint,
  p_username text,
  p_height integer,
  p_streak integer,
  p_shavings_grams integer,
  p_erased_percent numeric
)
returns table (
  player_key text,
  username text,
  best_height integer,
  best_streak integer,
  erased_percent numeric,
  is_new_best boolean
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_prev integer;
begin
  select s.best_height into v_prev
  from public.smear_scores s
  where s.player_key = p_player_key;

  if v_prev is null then
    insert into public.smear_scores (
      player_key, telegram_id, username, best_height, best_streak, shavings_grams, erased_percent
    )
    values (
      p_player_key,
      p_telegram_id,
      left(trim(p_username), 32),
      p_height,
      p_streak,
      p_shavings_grams,
      p_erased_percent
    );
    return query
      select s.player_key, s.username, s.best_height, s.best_streak, s.erased_percent, true
      from public.smear_scores s where s.player_key = p_player_key;
  elsif p_height > v_prev then
    update public.smear_scores s
    set
      username = left(trim(p_username), 32),
      best_height = p_height,
      best_streak = greatest(s.best_streak, p_streak),
      shavings_grams = p_shavings_grams,
      erased_percent = p_erased_percent,
      updated_at = now()
    where s.player_key = p_player_key;
    return query
      select s.player_key, s.username, s.best_height, s.best_streak, s.erased_percent, true
      from public.smear_scores s where s.player_key = p_player_key;
  else
    return query
      select s.player_key, s.username, s.best_height, s.best_streak, s.erased_percent, false
      from public.smear_scores s where s.player_key = p_player_key;
  end if;
end;
$$;

grant execute on function public.upsert_smear_score(text, bigint, text, integer, integer, integer, numeric)
  to anon, authenticated;
