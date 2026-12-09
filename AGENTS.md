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
- **Security & Git Hygiene:**
  - ห้าม Commit `.env*`, `apps/api/uploads/`, `apps/api/logs/`, `*.key`, `*.pem`, `*.sqlite`, `*.db` หรือใส่ IP/LINE User ID จริงลงในเอกสาร
