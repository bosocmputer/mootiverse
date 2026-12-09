-- Store personalized daily tarot reading per user & Bangkok date
create table if not exists public.user_daily_horoscopes (
  horoscope_date date not null,
  user_id text not null references public.users (line_user_id) on delete cascade,
  card_id smallint not null references public.tarot_knowledge_base (card_id),
  orientation text not null check (orientation in ('upright', 'reversed')),
  daily_message text not null,
  lucky_tip text not null,
  created_at timestamptz not null default now(),
  primary key (horoscope_date, user_id)
);
