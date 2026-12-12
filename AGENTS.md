# Mootiverse (เดิมชื่อ MuteLive) — Project Guidelines

## 1. Naming & Infrastructure Invariant
- **แบรนด์และ GitHub:** `Mootiverse` (`https://github.com/bosocmputer/mootiverse`)
- **โฟลเดอร์เครื่อง Local / แพ็กเกจ / Infra:** ยังคงใช้ชื่อเดิม `MuteLive` (`@mutelive/api`, `@mutelive/liff`, Docker network `mutelive-net`, containers `mutelive-api`, `mutelive-postgres`, `mutelive-cloudflared`, DB `mutelive`)
- **ห้าม** refactor เปลี่ยนชื่อแพ็กเกจ, Docker container/volume, หรือชื่อ database จาก `mutelive` เป็น `mootiverse` โดยไม่ได้รับคำสั่งตรงจากผู้ใช้ เพื่อไม่ให้กระทบระบบ Production

## 2. Core Product & Engineering Guardrails
- **Palmistry (ดูลายมือ 6 เส้น):**
  - ใช้โหมด **Auto-Scan Only** (กล้องจับอัตโนมัติผ่าน MediaPipe) ไม่เปิดปุ่มอัปโหลดรูปจากอัลบั้ม/ถ่ายมือเพื่อคุมคุณภาพร่องลายมือ
  - การวางปุ่มเลือกข้างมือต้องตรงกับฝ่ามือหงายจริง: **`มือซ้าย` อยู่ฝั่งซ้าย | `มือขวา` อยู่ฝั่งขวา (แนะนำ)** และต้องตรวจ handedness ให้ตรงกันทั้ง client และ server (`inferPalmSideFromLandmarkPoints`)
  - วาดเส้นแบบ Ref-Style Hairline 6 เส้น (`ชีวิต`, `สมอง`, `หัวใจ`, `วาสนา`, `อาทิตย์`, `พุธ`) พร้อมส่งซิงก์ภาพกลับผ่าน `PUT /api/sessions/:id/palm-image` ก่อนส่ง LINE Flex เพื่อให้ภาพตรงกันทุกช่องทาง และคงกฎ Honesty Gating (เส้นรองไม่ชัดห้ามเดาลากเส้นมั่ว)
- **Voice & Onboarding:**
  - Gemini Live ต้องคง `contextWindowCompression` และ soft limiter ใน `PcmPlaybackQueue` เพื่อป้องกันเสียงหมอดูแหบเมื่อคุยต่อเนื่องหลายนาที
  - ผู้ใช้ที่ยังไม่มี `nickname` หรือ `birth_date` (พ.ศ.) ต้องผ่าน One-Time Onboarding (`ProfileOnboardingModal`)
  - ค่าตั้งต้นเสียง Gemini Live: ใช้ `contextWindowCompression` ที่ `7500 / 4200` tokens และ `PcmPlaybackQueue.initialBufferSec = 0.24` เพื่อลดเสียงขาดและเสียงแหบบนเน็ตมือถือ · คง `app-events.jsonl` และ `voice-debug.log` (ซ่อน User ID เหลือท้าย 6 หลัก) สำหรับไล่ดูสาเหตุจริง
  - **Ounjai (มุมพักใจ):**
    - แยกขาดจากโหมดดูดวงและนัดหมายดูดวง: ไม่แสดงแถบ Memory Moment นัดหมาย, ไม่ใช้คำอย่าง "ดูดวง/สมุดบันทึกดวง" (ใช้ชื่อ **สมุดบันทึก** ทั้งบน Rich Menu และหน้า UI), และไม่แสดงปุ่ม `1323` หรือลิงก์ `checkin.dmh.go.th` ในหน้า/การ์ดปกติ (เก็บ Crisis Guardrail ซ่อนไว้เฉพาะตรวจพบสัญญาณทำร้ายตัวเองจริงเท่านั้น)
    - ให้ **พิมพ์คุยในแชต LINE** เป็นทางเลือกหลัก (Hero CTA), สายเสียงใช้โหมด **Tap-to-Talk** (`tapToTalk`), ใช้เสียง `Despina` โดยปิด `enableAffectiveDialog` เฉพาะโหมด companion, คิดโควตาต่อสาย `7 นาที` + ต่อฟรี `7 นาที` (`parent_session_id`) โดยรวมข้อความทั้ง 2 ช่วงส่งการ์ดสรุป LINE เพียงใบเดียว และห้ามเขียนปัญหาสัญญาณ/เทคนิคลงในการ์ดสรุป
    - ข้อความ UI และบทสนทนาของอุ่นใจต้องใช้ภาษาพูดคนไทยที่เป็นธรรมชาติ หลีกเลี่ยงคำเทคนิค (`เสียงใสใหม่`, `1 ช่วง`, `ครับ/ค่ะ`) หรือคำตำราจิตวิทยาแปล
- **Reminders (แจ้งเตือนนัดหมาย):**
  - ใช้สูตร **Smart 1-Push** (1 Push ต่อ 1 นัด): นัดที่ระบุเวลาเตือนก่อนเวลานัด `15–30 นาที` (ตรวจทุก 5 นาทีตลอด 24 ชม.) ส่วนนัดที่ไม่ระบุเวลาเตือนรอบเช้า `08:00–10:30 น.` และต้องแสดงช่วงเวลาเตือนตรงตามจริงบนการ์ด LINE
- **Security & Git Hygiene:**
  - ห้าม Commit `.env*`, `apps/api/uploads/`, `apps/api/logs/`, `*.key`, `*.pem`, `*.sqlite`, `*.db` หรือใส่ IP/LINE User ID จริงลงในเอกสาร
