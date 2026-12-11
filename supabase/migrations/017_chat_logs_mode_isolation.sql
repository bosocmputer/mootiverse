-- Migration 017: Isolate chat_logs between default fortune-assistant mode and Ounjai companion mode
alter table public.chat_logs
  add column if not exists chat_mode text not null default 'default';

create index if not exists idx_chat_logs_user_mode_created
  on public.chat_logs (user_id, chat_mode, created_at desc);
