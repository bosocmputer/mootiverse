-- MuteLive Initial Schema (PostgreSQL 16)
-- Isolated Beta schema for 5 core tables + FK & partial indexes

create extension if not exists pgcrypto;

create table if not exists public.users (
  line_user_id text primary key,
  nickname text,
  birth_date date,
  profile_summary jsonb not null default '{}'::jsonb,
  is_beta_allowed boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.fortune_tellers (
  id text primary key,
  name text not null,
  discipline text not null default 'tarot',
  chat_system_prompt text not null,
  voice_system_prompt text not null,
  voice_id text not null,
  avatar_url text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.tarot_knowledge_base (
  card_id smallint primary key check (card_id between 0 and 77),
  name_en text not null unique,
  name_th text not null,
  arcana text not null check (arcana in ('major', 'minor')),
  keywords_upright text[] not null,
  keywords_reversed text[] not null,
  meaning_upright jsonb not null,
  meaning_reversed jsonb not null,
  image_filename text not null unique
);

create table if not exists public.sessions (
  id uuid primary key default gen_random_uuid(),
  user_id text not null references public.users (line_user_id) on delete cascade,
  fortune_teller_id text not null references public.fortune_tellers (id),
  status text not null default 'active' check (status in ('active', 'completed', 'aborted', 'timeout')),
  started_at timestamptz not null default now(),
  ended_at timestamptz,
  duration_seconds integer check (duration_seconds is null or duration_seconds >= 0),
  cards_drawn jsonb not null default '[]'::jsonb,
  transcript jsonb not null default '[]'::jsonb,
  ai_summary text,
  summary_sent_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.chat_logs (
  id uuid primary key default gen_random_uuid(),
  user_id text not null references public.users (line_user_id) on delete cascade,
  role text not null check (role in ('user', 'assistant')),
  content text not null,
  created_at timestamptz not null default now()
);

-- Foreign key & query indexes
create index if not exists sessions_user_id_created_at_idx
  on public.sessions (user_id, created_at desc);

create index if not exists sessions_fortune_teller_id_idx
  on public.sessions (fortune_teller_id);

-- Partial index for stale session sweeper
create index if not exists sessions_active_started_at_idx
  on public.sessions (started_at)
  where status = 'active';

-- Enforce at most 1 active live session per user at DB level
create unique index if not exists sessions_one_active_per_user_idx
  on public.sessions (user_id)
  where status = 'active';

create index if not exists chat_logs_user_id_created_at_idx
  on public.chat_logs (user_id, created_at desc);
