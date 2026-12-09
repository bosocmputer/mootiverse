-- Migration 013: Multi-discipline extensibility, generic reading payload, and fortune teller metadata

-- 1. Replace hardcoded reading_type CHECK constraint on public.sessions with generic slug validation
do $$
declare
  r record;
begin
  for r in
    select conname
    from pg_constraint
    where conrelid = 'public.sessions'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) like '%reading_type%'
  loop
    execute format('alter table public.sessions drop constraint if exists %I', r.conname);
  end loop;
end $$;

alter table public.sessions
  add constraint sessions_reading_type_slug_check
  check (reading_type ~ '^[a-z][a-z0-9_]{1,31}$');

-- 2. Replace hardcoded mode CHECK constraint on public.session_feedback with generic slug validation
do $$
declare
  r record;
begin
  for r in
    select conname
    from pg_constraint
    where conrelid = 'public.session_feedback'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) like '%mode%'
  loop
    execute format('alter table public.session_feedback drop constraint if exists %I', r.conname);
  end loop;
end $$;

alter table public.session_feedback
  add constraint session_feedback_mode_slug_check
  check (mode ~ '^[a-z][a-z0-9_]{1,31}$');

-- 3. Generic JSONB payload column for future disciplines (horary, numerology, astrology, etc.)
alter table public.sessions
  add column if not exists reading_payload jsonb;

-- 4. Metadata registry column on public.fortune_tellers + backfill for pan & seer
alter table public.fortune_tellers
  add column if not exists metadata jsonb not null default '{}'::jsonb;

update public.fortune_tellers
set
  metadata = coalesce(metadata, '{}'::jsonb) || $pan_meta${
    "badge": "หัตถศาสตร์ · ดูลายมือ",
    "cadence_badge": "แนะนำทุก 1–3 เดือน",
    "best_for": "เช็กพื้นดวง โครงสร้างชีวิต สุขภาพ & จุดเปลี่ยน",
    "recommended_cadence": "เส้นลายมือค่อยๆ เปลี่ยนทุก 1–3 เดือน (สลับข้างมือหรือคุยเรื่องใหม่ได้ตลอด)",
    "description": "สแกนฝ่ามือวิเคราะห์ 4 เส้นหลัก พร้อมขีดเส้นอธิบายทีละเส้นและโทรคุยสดต่อได้",
    "capabilities": {
      "voice": true,
      "silent": true,
      "tools": ["trigger_palm_scan"]
    }
  }$pan_meta$::jsonb,
  updated_at = now()
where id = 'pan';

update public.fortune_tellers
set
  metadata = coalesce(metadata, '{}'::jsonb) || $seer_meta${
    "badge": "ไพ่ทาโร่ 78 ใบ",
    "cadence_badge": "รายสัปดาห์ · คำถามใหม่",
    "best_for": "คำถามเฉพาะหน้า ตัดสินใจเรื่องงาน เงิน ความรัก",
    "recommended_cadence": "เหมาะเมื่อมีคำถามใหม่หรือเช็กรายสัปดาห์ (เรื่องเดิมไม่ควรถามซ้ำถี่ในวันเดียว)",
    "description": "ผู้หยั่งรู้แห่งมูติเวิร์ส — เปิดไพ่ทาโร่ 78 ใบ สนทนาสดและพิมพ์ถามเจาะลึก",
    "capabilities": {
      "voice": true,
      "silent": true,
      "tools": ["trigger_card_draw"]
    }
  }$seer_meta$::jsonb,
  updated_at = now()
where id = 'seer';

-- 5. Index for per-discipline session queries and admin analytics
create index if not exists idx_sessions_reading_type_created
  on public.sessions (reading_type, created_at desc);
