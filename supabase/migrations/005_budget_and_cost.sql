-- Add global daily session cap and per-session AI token usage tracking
alter table public.app_settings
  add column if not exists global_daily_session_limit integer not null default 50;

alter table public.sessions
  add column if not exists prompt_tokens integer not null default 0,
  add column if not exists response_tokens integer not null default 0;
