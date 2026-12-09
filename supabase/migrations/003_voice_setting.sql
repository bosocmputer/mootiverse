-- Add selectable Gemini Live voice column to app_settings
alter table public.app_settings
  add column if not exists gemini_voice text not null default 'Sulafat';
