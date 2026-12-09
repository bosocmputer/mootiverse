-- Long-Term Structured User Memory Engine, Compaction, Self-Learning & Opt-Out
alter table public.users
  add column if not exists memory_state jsonb not null default '{}'::jsonb;

alter table public.users
  add column if not exists memory_version integer not null default 0;

alter table public.users
  add column if not exists sessions_since_compaction integer not null default 0;

alter table public.users
  add column if not exists last_compacted_at timestamptz;

alter table public.users
  add column if not exists memory_opt_out boolean not null default false;

alter table public.app_settings
  add column if not exists enable_memory_compaction boolean not null default true;

alter table public.app_settings
  add column if not exists enable_feedback_learning boolean not null default true;

create index if not exists idx_users_memory_compaction
  on public.users (sessions_since_compaction, last_compacted_at)
  where memory_opt_out = false;
