-- Migration 010: Palmistry mode support on sessions and session_feedback

alter table public.sessions
  add column if not exists reading_type text not null default 'tarot'
  check (reading_type in ('tarot', 'palmistry'));

alter table public.sessions
  add column if not exists palm_analysis jsonb;

do $$
declare
  c text;
begin
  select conname into c
  from pg_constraint
  where conrelid = 'public.session_feedback'::regclass
    and contype = 'c'
    and pg_get_constraintdef(oid) like '%mode%';

  if c is not null then
    execute format('alter table public.session_feedback drop constraint %I', c);
  end if;
end $$;

alter table public.session_feedback
  add constraint session_feedback_mode_check
  check (mode in ('voice', 'text', 'palm'));
