-- Enable affective dialog toggle for expressive emotional voice responses
alter table public.app_settings
  add column if not exists enable_affective_dialog boolean not null default true;
