-- Switch daily morning horoscope to Opt-out with 5-day silent auto-pause,
-- and track which face-down card slot (1-3) the user tapped.
alter table public.users
  alter column daily_horoscope_enabled set default true;

alter table public.users
  add column if not exists consecutive_ignored_daily_pushes integer not null default 0;

update public.users
set daily_horoscope_enabled = true,
    updated_at = now()
where is_beta_allowed = true
  and coalesce(notifications_enabled, true) = true;

alter table public.user_daily_horoscopes
  add column if not exists chosen_slot smallint check (chosen_slot in (1, 2, 3));
