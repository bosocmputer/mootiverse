-- In-character 1-tap session feedback (post-reading & 5-day follow-up)
create table if not exists public.session_feedback (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.sessions (id) on delete cascade,
  user_id text not null references public.users (line_user_id) on delete cascade,
  phase text not null check (phase in ('immediate', 'followup')),
  mode text not null default 'voice' check (mode in ('voice', 'text')),
  sentiment text not null check (sentiment in ('positive', 'neutral', 'negative')),
  reason_tags text[] not null default '{}',
  comment text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (session_id, phase)
);

create index if not exists session_feedback_created_idx
  on public.session_feedback (created_at desc);

create index if not exists session_feedback_user_idx
  on public.session_feedback (user_id, created_at desc);
