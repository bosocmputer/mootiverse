-- Formula A: Opt-in morning daily horoscope + Global 1-push/day cap + Weekly caution tracking
ALTER TABLE public.users
  ALTER COLUMN daily_horoscope_enabled SET DEFAULT false;

ALTER TABLE public.users
  ADD COLUMN IF NOT EXISTS last_push_sent_date date;

ALTER TABLE public.users
  ADD COLUMN IF NOT EXISTS last_weekly_caution_sent_date date;

UPDATE public.users
SET last_push_sent_date = last_daily_sent_date
WHERE last_daily_sent_date IS NOT NULL
  AND last_push_sent_date IS NULL;
