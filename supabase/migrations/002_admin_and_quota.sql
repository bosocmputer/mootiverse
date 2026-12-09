-- MuteLive Milestone 5: Admin settings, LINE display profiles, and per-user quota reset

alter table public.users add column if not exists display_name text;
alter table public.users add column if not exists picture_url text;
alter table public.users add column if not exists quota_reset_at timestamptz;

create table if not exists public.app_settings (
  id smallint primary key default 1 check (id = 1),
  auto_allow_new_users boolean not null default false,
  daily_chat_limit integer not null default 30 check (daily_chat_limit between 1 and 500),
  daily_session_limit integer not null default 2 check (daily_session_limit between 1 and 50),
  max_session_seconds integer not null default 420 check (max_session_seconds between 30 and 1200),
  updated_at timestamptz not null default now()
);

insert into public.app_settings (id)
values (1)
on conflict (id) do nothing;
