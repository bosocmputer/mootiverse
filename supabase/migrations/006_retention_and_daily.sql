-- LINE Retention, Daily Horoscope + Lucky Shirt Color, Smart 5-day Follow-up, and Birthday Push
alter table public.users
  add column if not exists notifications_enabled boolean not null default true,
  add column if not exists daily_horoscope_enabled boolean not null default false,
  add column if not exists last_user_activity_at timestamptz,
  add column if not exists last_daily_sent_date date,
  add column if not exists last_followup_sent_at timestamptz,
  add column if not exists last_birthday_sent_year integer,
  add column if not exists consecutive_ignored_pushes integer not null default 0;

alter table public.sessions
  add column if not exists followup_sent_at timestamptz;

alter table public.app_settings
  add column if not exists enable_daily_horoscope_push boolean not null default true,
  add column if not exists enable_followup_push boolean not null default true,
  add column if not exists enable_birthday_push boolean not null default true;

create table if not exists public.daily_horoscope_cache (
  horoscope_date date primary key,
  card_id smallint not null references public.tarot_knowledge_base (card_id),
  orientation text not null check (orientation in ('upright', 'reversed')),
  daily_message text not null,
  lucky_tip text not null,
  created_at timestamptz not null default now()
);

create index if not exists users_daily_horoscope_idx
  on public.users (last_daily_sent_date)
  where daily_horoscope_enabled = true and is_beta_allowed = true;
