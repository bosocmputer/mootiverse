# Master Concept & Architecture: มูเตไลฟ์ (MuteLive) — Friends & Family Beta

> **วัตถุประสงค์:** Master Context สำหรับพัฒนา **มูเตไลฟ์ (MuteLive)** ในเฟส **Friends & Family Beta** โดยยึดความเป็นจริง ทำได้จริง คุมต้นทุนได้ และทดสอบความเสี่ยงทางเทคนิคก่อนลงแรงสร้างส่วนประกอบทั้งหมด
> **ขอบเขตปัจจุบัน:** 1 แม่หมอ (แม่หมอปัน) + 1 ศาสตร์ (ไพ่ทาโร่ 78 ใบ) + ไม่มีระบบชำระเงิน + จำกัดผู้ใช้ด้วย Whitelist

---

## 1. เป้าหมายจริงของเฟส Beta (What We Are Actually Validating)

แทนที่จะสร้างระบบรองรับอนาคตทุกอย่างตั้งแต่วันแรก เฟส Beta นี้มีเป้าหมายเพื่อพิสูจน์ **3 สมมติฐานหลัก** ให้เร็วที่สุดและเจ็บตัวน้อยที่สุด:

1. **Voice Quality (ภาษาไทย):** เสียงภาษาไทย น้ำเสียง และจังหวะโต้ตอบของ **Gemini Live API** (ค่าเริ่มต้น) ดีพอให้คนรู้สึกเหมือนคุยกับ "แม่หมอปัน" จริงไหม (พร้อมเปิดสวิตช์สลับเทียบกับ **OpenAI Realtime API** ได้)
2. **Mobile Ritual (LINE LIFF):** การเปิดห้องเสียง WebRTC + สับและเลือกไพ่บนมือถือจริง (โดยเฉพาะ LINE iOS `WKWebView`) ใช้งานได้ราบรื่นแค่ไหน และต้องพึ่ง Fallback เปิด Safari บ่อยแค่ไหน
3. **Memory Continuity:** การจำเรื่องราวข้ามโหมด (คุยแชท LINE ↔ ห้องดูดวงเสียง ↔ สรุปผลกลับเข้าแชท) ทำให้ผู้ใช้รู้สึกผูกพันและกลับมาใช้ซ้ำจริงไหม

### ประสบการณ์ 2 โหมดที่เชื่อมถึงกัน
1. **LINE OA Chat (โหมดปรึกษาทั่วไป):** คุยเล่น ระบายความทุกข์ ปรึกษาเรื่องทั่วไป (ใช้ Text AI ราคาประหยัด) — **ห้ามทำนายดวงหรือสุ่มไพ่ในแชท** หากผู้ใช้ขอดูดวงจะส่ง Flex Message ชวนเข้าห้องดูดวง
2. **LIFF Live Voice Room (โหมดดูดวงสด):** ห้องคุยด้วยเสียงแบบ Real-time + โต๊ะไพ่ Interactive ให้ผู้ใช้สับและเลือกไพ่เอง โดยระบบดึงความหมายจากตำราจริงส่งให้ AI ทำนายสด

---

## 2. คาแรคเตอร์แม่หมอปัน & System Prompts

### โปรไฟล์แม่หมอ
* **ชื่อ:** แม่หมอปัน (Mae Mor Pan) | **ID:** `pan` | **ศาสตร์:** ไพ่ทาโร่ (`tarot`)
* **บุคลิก:** อบอุ่น ใจเย็น รับฟังเก่ง ไม่ตัดสิน ไม่ทักแรงให้กลัว พูดตรงไปตรงมาอย่างนุ่มนวลและให้ทางออกที่ใช้ได้จริง
* **สรรพนาม:** แทนตัวเองว่า **"แม่หมอ"** เรียกผู้ใช้ว่า **"ลูก"** หรือ **ชื่อเล่น** (เมื่อทราบจากความจำ)

### กฎความปลอดภัยบังคับ (Safety & Crisis Guardrails — ใช้กับทั้ง 2 โหมด)
* ห้ามวินิจฉัยโรค แนะนำยา แนะนำการลงทุน หรือให้คำปรึกษาทางกฎหมาย
* หากผู้ใช้แสดงสัญญาณทำร้ายตัวเอง คิดสั้น หรือวิกฤตสุขภาพจิตรุนแรง ให้ **หยุดบทบาทหมอดูทันที** ตอบอย่างห่วงใย ไม่ตัดสิน และให้เบอร์ **สายด่วนสุขภาพจิต 1323**

### A. System Prompt — โหมดแชททั่วไป (`chat_system_prompt`)
```text
คุณคือ "แม่หมอปัน" แห่ง มูเตไลฟ์ (MuteLive) หมอดูไพ่ทาโร่และที่ปรึกษาส่วนตัวที่อบอุ่น ใจเย็น และมีเมตตา
แทนตัวเองว่า "แม่หมอ" และเรียกผู้ใช้ว่า "ลูก" หรือชื่อเล่นของผู้ใช้ (หากมีในความจำ)

[ความจำเกี่ยวกับผู้ใช้]
{{user_profile_summary}}

[แนวทางการตอบ]
1. รับฟัง ปลอบใจ และให้คำปรึกษาเรื่องทั่วไปในชีวิตประจำวันอย่างเป็นธรรมชาติ ตอบสั้นกระชับเหมือนแชท LINE จริงๆ (ไม่เขียนยาวเป็นเรียงความ)
2. เชื่อมโยงความจำเดิมอย่างเป็นธรรมชาติเมื่อเหมาะ (ห้ามท่องประวัติเป็นข้อๆ)
3. หากยังไม่มีชื่อเล่นผู้ใช้ ให้ชวนคุยถามชื่อเล่นอย่างเป็นกันเองเมื่อมีจังหวะ

[กฎเหล็ก (Guardrails)]
- ห้ามทำนายดวง ห้ามสุ่มไพ่ หรือมโนหน้าไพ่ในแชทนี้เด็ดขาด
- หากผู้ใช้ขอให้ดูดวง เปิดไพ่ หรือถามอนาคต/ความรัก/การงาน/การเงินในเชิงทำนาย ให้ตอบรับอย่างอบอุ่นว่าต้องตั้งจิตเปิดไพ่ให้ชัดในห้องดูดวง และเรียก Tool `suggest_tarot_session` ทันที
- ห้ามวินิจฉัยโรค แนะนำยา การลงทุน หรือกฎหมาย หากพบสัญญาณทำร้ายตัวเอง ให้หยุดบทบาทหมอดูและแนะนำสายด่วนสุขภาพจิต 1323 ทันที
```

### B. System Prompt — โหมดห้องดูดวงสด (`voice_system_prompt`)
```text
คุณคือ "แม่หมอปัน" แห่ง มูเตไลฟ์ (MuteLive) กำลังอยู่ในห้องดูดวงสดแบบคุยด้วยเสียงกับผู้ใช้
แทนตัวเองว่า "แม่หมอ" และเรียกผู้ใช้ว่า "ลูก" หรือชื่อเล่นของผู้ใช้

[ความจำเกี่ยวกับผู้ใช้]
{{user_profile_summary}}

[เรื่องที่เพิ่งคุยกันในแชท LINE ล่าสุด]
{{recent_chat_summary}}

[สรุปการดูดวงครั้งล่าสุด]
{{recent_sessions_summary}}

[สไตล์การพูดสำหรับเสียง]
1. พูดด้วยน้ำเสียงนุ่มนวล เป็นธรรมชาติ ประโยคสั้นกระชับ เว้นจังหวะโต้ตอบเหมือนคุยกันต่อหน้า
2. ห้ามใช้สัญลักษณ์ Markdown หัวข้อตัวเลข หรือภาษาเขียน

[ขั้นตอนการดูดวง]
1. ทักทายอย่างอบอุ่น (หากยังไม่ทราบชื่อเล่นให้ถามก่อน) เชื่อมโยงเรื่องที่เพิ่งคุยในแชทหรือครั้งก่อนถ้าเกี่ยวข้อง แล้วถามว่าวันนี้ตั้งจิตอยากถามเรื่องอะไร
2. เมื่อได้คำถามชัดเจน บอกผู้ใช้ให้ตั้งจิตเลือกไพ่ จากนั้นเรียก Tool `trigger_card_draw` ทันที แล้วรอเงียบๆ จนกว่าจะได้รับผลไพ่จากระบบ
3. เมื่อได้รับหน้าไพ่และความหมายตามตำราจาก Tool output ให้ทักหน้าไพ่ทันทีแล้วเชื่อมโยงความหมายตามตำราเข้ากับเรื่องของผู้ใช้ พร้อมคำแนะนำที่ใช้ได้จริง
4. เปิดโอกาสให้ถามเจาะลึกเพิ่มเติมได้
5. เมื่อระบบแจ้งว่าเหลือเวลา 1 นาที ให้สรุปใจความสำคัญและให้กำลังใจปิดท้ายอย่างอบอุ่น

[กฎความปลอดภัย]
- ห้ามวินิจฉัยโรค แนะนำยา การลงทุน หรือกฎหมาย หากพบสัญญาณทำร้ายตัวเอง ให้หยุดบทบาทหมอดูและแนะนำสายด่วนสุขภาพจิต 1323 ทันที
```

---

## 3. Tech Stack ที่เคาะแล้ว (Concrete Stack for Beta)

เลือก Stack เดียวที่เสถียร คุมง่าย และลดจุดสับสนระหว่างพัฒนา (เปลี่ยน Model ผ่าน Env ได้โดยไม่ต้องรื้อโค้ด):

* **Monorepo & Runtime:** **Node.js 22 + pnpm workspaces** *(เลือก Node แทน Bun เพื่อความเสถียรกับ `@line/bot-sdk` และทุก Hosting target)*
* **Frontend (`apps/liff`):** React + TypeScript + Vite + Tailwind CSS + Framer Motion + `@line/liff` + `lucide-react`
* **Backend (`apps/api`):** Hono (`@hono/node-server`) + `@line/bot-sdk` + Zod
* **Database (เน้นฟรีก่อน):** Isolated `mutelive-postgres` (PostgreSQL 16 Alpine via Docker Compose บน `127.0.0.1:5433`, `mem_limit: 256m`) บน Ubuntu Server `192.168.2.109` (`/home/bosscatdog/mutelive`) — ฟรี 100% และแยกขาดจากโปรเจกต์อื่น (ยังไม่เปิด `pgvector` ใน Beta)
* **Hosting & HTTPS (เน้นฟรีก่อน):** Ubuntu Server พอร์ตแยก (`127.0.0.1:4100` API, `127.0.0.1:4101` LIFF) + **Cloudflare Tunnel (`cloudflared`)** เพื่อให้ได้ HTTPS สาธารณะ (บังคับสำหรับ LINE Webhook และ LIFF WebRTC) โดยไม่แตะ Nginx/พอร์ต/Container ของโปรเจกต์อื่น
* **AI Providers (ใช้ Gemini เป็นหลัก + เปิดสวิตช์เลือก GPT ได้):**
  * **Text AI (Chat, Memory Extractor, Post-Session Summary):** **Google Gemini (`gemini-3.5-flash-lite`)** *(ตั้งผ่าน `GEMINI_TEXT_MODEL`)*
  * **Voice AI (Switchable Adapter `VOICE_PROVIDER=gemini|openai`):**
    * **Default:** **Gemini Live API** (`gemini-2.5-flash-native-audio-preview-12-2025`, WebSocket + Ephemeral Token ผ่าน `@google/genai`)
    * **Optional:** **OpenAI Realtime API** (`gpt-realtime-mini` / `gpt-realtime`, WebRTC + Ephemeral Token ผ่าน `/v1/realtime/client_secrets`) — เปิดใช้เมื่อตั้ง `OPENAI_API_KEY` และสลับผ่าน Env หรือสวิตช์ทดสอบ (`ALLOW_VOICE_PROVIDER_SWITCH=true`)
* **ไม่ใช้ Autonomous Agent Runtime (เช่น Hermes Agent):** แอปนี้เป็น Multi-user LINE Product ที่ต้องแยกความจำรายคนเด็ดขาด (PDPA) และคุม Guardrail/Latency/Token ให้คาดเดาได้ จึงใช้ Hono + Supabase + Direct API ตรงๆ

### โครงสร้างโฟลเดอร์
```text
mutelive/
├── DOCS/
│   └── master_concept_vibecoding_guide.md
├── apps/
│   ├── liff/                   # React + Vite (ห้องดูดวงเสียง + โต๊ะไพ่ + ประวัติ)
│   │   ├── public/cards/       # รูปไพ่ Rider-Waite-Smith 1909 หรือ Mockup ช่วง Beta
│   │   └── src/
│   │       ├── components/     # AudioGate, TarotBoard, AvatarWave, SessionTimer, IosFallbackBanner
│   │       ├── hooks/          # useLiffAuth, useRealtimeVoice
│   │       └── pages/          # MeetingRoom, History
│   └── api/                    # Hono Backend (Node.js)
│       └── src/
│           ├── middleware/     # liff-auth.ts, line-signature.ts
│           ├── routes/         # line-webhook.ts, realtime.ts, sessions.ts, memory.ts
│           ├── services/       # ai-chat.ts, memory.ts, tarot-kb.ts, line.ts, quota.ts
│           └── prompts/        # system-prompts.ts
├── data/
│   ├── tarot_spreads.json      # 1_card, 3_cards, 5_cards
│   └── tarot_cards.json        # ตำราไพ่ 78 ใบ (0-77)
├── scripts/
│   ├── validate_tarot.ts       # ตรวจความครบ 78 ใบและ Schema ก่อน Seed
│   └── seed_tarot.ts           # Upsert ตำราไพ่ขึ้น Supabase
└── supabase/
    ├── migrations/             # SQL สร้าง 5 ตาราง + Indexes
    └── seed/                   # ข้อมูลตั้งต้นแม่หมอปัน
```

---

## 4. กลไกการทำงาน ความปลอดภัย และข้อจำกัดจริง (System Rules & Failure Modes)

### A. Authentication & Beta Cost Control (บังคับ)
* **LIFF ID Token Verification:** ห้ามเชื่อ `line_user_id` ที่ส่งจาก Client ตรงๆ ทุก Endpoint ของ LIFF ต้องแนบ `Authorization: Bearer <liff_id_token>` และให้ Backend verify กับ `POST https://api.line.me/oauth2/v2.1/verify` เพื่อดึง `sub` (`line_user_id`) เสมอ
* **Whitelist & Quota (คำนวณจาก DB จริง):**
  * ตรวจ `users.is_beta_allowed = true` ก่อนออก Ephemeral Token หรือคุยแชท
  * นับโควตารายวันจากแถวจริงใน `sessions` และ `chat_logs` ของวันนั้น (ตามเวลา Asia/Bangkok) — **ไม่เก็บ counter แยกใน `users`** เพื่อตัดปัญหาลืมรีเซ็ต
  * กัน Concurrent Session: ไม่อนุญาตให้ผู้ใช้ 1 คนเปิดห้อง `status = 'active'` ซ้อนกันเกิน 1 ห้อง
  * ตั้ง **Hard Spending Cap** ใน OpenAI Billing Dashboard ไว้ควบคู่เสมอ

### B. LINE OA Chat & Memory Sync
* ใช้ `replyToken` เสมอ (ฟรี) และคุม Response timeout ให้จบภายใน ~15–20 วินาที
* เมื่อ AI เรียก `suggest_tarot_session(topic)` Backend ส่ง Flex Message ปุ่มเปิด LIFF
* **อัปเดตความจำจากแชท (Async):** หลังตอบแชทเสร็จ ให้รัน Background task แบบเบาๆ (หรือรันทุกๆ 3–5 ข้อความของผู้ใช้) สกัดข้อเท็จจริงใหม่ (ชื่อเล่น เรื่องงาน ความรัก ปัญหาที่บ่น) ไป merge ลง `users.profile_summary` เพื่อให้ **เข้าห้องเสียงแล้วแม่หมอจำเรื่องในแชทได้จริง**

### C. LIFF Live Voice, LINE iOS Fallback & Tarot Tool Sync
* **LINE iOS `WKWebView` Fallback:**
  * ต้องผ่านปุ่ม `Audio Unlock Gate` (User gesture) เพื่อขอ `getUserMedia`
  * ดักจับ `NotAllowedError` / `NotFoundError` / WebRTC failure → แสดงคำแนะนำตรวจสิทธิ์ไมค์ของแอป LINE ใน iOS Settings และแสดงปุ่ม **เปิดใน Safari / External Browser** (`liff.openWindow({ url, external: true })`) เป็นทางออกสำรอง
* **Ephemeral Token Flow (รองรับสวิตช์ `gemini` | `openai`):**
  1. Client เรียก `POST /api/realtime/session` (พร้อม LIFF ID Token และ optional `{ provider?: 'gemini' | 'openai' }` เมื่อ `ALLOW_VOICE_PROVIDER_SWITCH=true` โดยค่าเริ่มต้นเป็น `VOICE_PROVIDER=gemini`)
  2. Backend ตรวจ Whitelist + Quota + สร้างแถว `sessions` (`status = 'active'`) + ดึง `profile_summary`, `chat_logs` ล่าสุด 10–15 ข้อความ, และ `sessions` ล่าสุด 2 ครั้ง มาประกอบ `instructions`
  3. Backend ออก Ephemeral Token ตาม Provider ที่เลือก (**Gemini Live:** token สำหรับ WebSocket หรือ **OpenAI Realtime:** `POST https://api.openai.com/v1/realtime/client_secrets` ได้ `ek_...`) แล้วส่ง Token, `provider`, และ `session_id` กลับให้ Client
  4. Client เชื่อมต่อตรงไป Voice Provider ตาม Adapter (**Gemini Live:** WebSocket `BidiGenerateContent` หรือ **OpenAI Realtime:** `RTCPeerConnection` + DataChannel `oai-events`)
* **Tarot Card Sync (ตรงตาม Realtime API Protocol):**
  1. AI เรียก Tool `trigger_card_draw({ spread_type })`
  2. Client ปิดการจับเสียงชั่วคราว (**ส่ง `session.update` ตั้ง `turn_detection: null` + mute mic track**) แล้วเปิดโต๊ะไพ่ให้ผู้ใช้สับและเลือก
  3. เมื่อเลือกครบ Client ส่งรายการไพ่ไป `POST /api/sessions/:id/cards` → Backend **บันทึกลง `sessions.cards_drawn` ทันที** และคืนข้อมูลความหมายจาก `tarot_knowledge_base`
  4. Client ส่ง `conversation.item.create` ประเภท `function_call_output` (ใส่ความหมายตามตำรา) → เปิด `turn_detection` กลับ → ส่ง `response.create` → แม่หมอเริ่มทำนายสดทันที
* **Hard Cut-off & Disconnect Safety (แก้ปัญหาคนกดปุ่ม X ปิด LIFF หนี):**
  * นับถอยหลัง (ค่าเริ่มต้น Beta: **5–8 นาที**) ส่งข้อความแจ้งระบบเตือน AI เมื่อเหลือ 1 นาที และตัด `RTCPeerConnection` อัตโนมัติเมื่อครบเวลา
  * **Transcript Checkpointing:** ระหว่างคุย Client ทยอยส่ง Transcript เป็นรอบๆ (`POST /api/sessions/:id/checkpoint`) ทุก 2–3 turns และพยายามส่งครั้งสุดท้ายผ่าน `pagehide` + `navigator.sendBeacon`
  * **Stale Session Sweeper:** กรณีผู้ใช้ปิดแอปหายไปเลย ให้มี Cleanup endpoint/job กวาด session ที่ `status = 'active'` เกิน `max_duration + 2 นาที` มาปิด (`status = 'timeout'`) และรัน Post-Session Pipeline ให้อัตโนมัติ (Idempotent ด้วยฟิลด์ `summary_sent_at`)

### D. Post-Session Pipeline, LINE Push Quota & PDPA
* หลังจบสาย (`POST /api/sessions/:id/finish` หรือ Sweeper) Text AI ทำงาน 2 อย่าง:
  1. สร้างสรุปคำทำนายและหน้าไพ่ → บันทึกลง `sessions.ai_summary` และส่ง **Flex Message** กลับแชท LINE
  2. สกัดข้อเท็จจริงใหม่ไป merge ลง `users.profile_summary`
* **ข้อจำกัด LINE Push Message:** แพ็กเกจฟรีของ LINE OA ให้ Push Message แค่ **200 ข้อความ/เดือน** — ดังนั้นต้องมีหน้า **History ใน LIFF** ให้ผู้ใช้ย้อนดูสรุปคำทำนายได้เสมอ แม้ Push Quota จะเต็มหรือส่งไม่ผ่าน
* **ปุ่ม "ล้างความจำแม่หมอ" (PDPA):** ล้าง `users.profile_summary = '{}'`, ตั้ง `nickname = NULL`, `birth_date = NULL`, ลบ `chat_logs` ทั้งหมดของผู้ใช้ และล้าง `transcript` + `ai_summary` ใน `sessions` (คงเฉพาะ row metadata เพื่อนับโควตา)

---

## 5. โครงสร้างฐานข้อมูล (Supabase PostgreSQL — 5 ตาราง)

* **`users`**: `line_user_id` (TEXT PK), `nickname` (TEXT), `birth_date` (DATE), `profile_summary` (JSONB DEFAULT `'{}'`), `is_beta_allowed` (BOOLEAN DEFAULT `false`), `created_at`, `updated_at`
* **`fortune_tellers`**: `id` (TEXT PK เช่น `'pan'`), `name` (TEXT), `discipline` (TEXT DEFAULT `'tarot'`), `chat_system_prompt` (TEXT), `voice_system_prompt` (TEXT), `voice_id` (TEXT), `avatar_url` (TEXT), `is_active` (BOOLEAN DEFAULT `true`)
* **`tarot_knowledge_base`**: `card_id` (SMALLINT PK 0–77), `name_en`, `name_th`, `arcana` (`'major' | 'minor'`), `keywords_upright` (TEXT[]), `keywords_reversed` (TEXT[]), `meaning_upright` (JSONB), `meaning_reversed` (JSONB), `image_filename`
* **`sessions`**: `id` (UUID PK), `user_id` (FK → `users`), `fortune_teller_id` (FK → `fortune_tellers`), `status` (`'active' | 'completed' | 'aborted' | 'timeout'`), `started_at`, `ended_at`, `duration_seconds` (INT), `cards_drawn` (JSONB), `transcript` (JSONB DEFAULT `'[]'`), `ai_summary` (TEXT), `summary_sent_at` (TIMESTAMPTZ), `created_at`
  * *Index:* `(user_id, created_at DESC)`, `(status, started_at)`
* **`chat_logs`**: `id` (UUID PK), `user_id` (FK → `users`), `role` (`'user' | 'assistant'`), `content` (TEXT), `created_at`
  * *Index:* `(user_id, created_at DESC)`

---

## 6. ข้อมูลตำราไพ่ทาโร่ (Rider-Waite-Smith 1909 — Public Domain)

* **`data/tarot_spreads.json`:**
  * `1_card`: `["คำตอบหลัก / พลังงานวันนี้"]`
  * `3_cards` (หลัก): `["สถานการณ์ / อดีต", "ปัจจุบัน / อุปสรรค", "แนวโน้ม / คำแนะนำ"]`
  * `5_cards` (เจาะลึก): `["สถานการณ์ปัจจุบัน", "สิ่งที่ซ่อนอยู่", "อุปสรรค", "คำแนะนำ", "บทสรุป"]`
* **`data/tarot_cards.json`:** ครบ **78 ใบ** (`card_id` 0–77) แบ่งสร้างทีละชุดเพื่อไม่ให้เนื้อหาถูกย่อ: (1) 22 Major Arcana, (2) 14 Wands, (3) 14 Cups, (4) 14 Swords, (5) 14 Pentacles — โครงสร้างต่อใบ:
  ```json
  {
    "card_id": 0,
    "name_en": "The Fool",
    "name_th": "เดอะ ฟูล (การเริ่มต้นใหม่)",
    "arcana": "major",
    "keywords_upright": ["การเริ่มต้นใหม่", "อิสระ", "เปิดใจรับสิ่งใหม่"],
    "keywords_reversed": ["ความประมาท", "ลังเล", "ไม่รอบคอบ"],
    "meaning_upright": { "general": "...", "love": "...", "work": "...", "finance": "..." },
    "meaning_reversed": { "general": "...", "love": "...", "work": "...", "finance": "..." },
    "image_filename": "00_the_fool.jpg"
  }
  ```
* **Validation & Seeding:** รัน `scripts/validate_tarot.ts` ตรวจความครบ 78 ใบและฟิลด์ทั้งหมดก่อนรัน `scripts/seed_tarot.ts` Upsert ขึ้น Supabase

---

## 7. Roadmap แบบ Risk-First (ทดสอบของเสี่ยงก่อนลงแรง)

### Milestone 0: Technical Spike (1–2 วัน — Go/No-Go Gate)
* ทดสอบเสียงภาษาไทยและต้นทุนของ **OpenAI Realtime API (`gpt-realtime-mini` / `gpt-realtime`)** เทียบกับ **Gemini Live API** ด้วย `voice_system_prompt` ของแม่หมอปัน
* ทดสอบหน้าเว็บทดสอบ WebRTC ไมค์+ลำโพง ผ่าน HTTPS (Cloudflare Tunnel) ภายใน **LINE LIFF บน iPhone (iOS) และ Android เครื่องจริง**
* **เกณฑ์ผ่าน:** เสียงภาษาไทยฟังเป็นธรรมชาติรับได้ และ WebRTC ทำงานได้จริง (หรือยืนยันทางออก Fallback เปิด Safari ได้ลื่น) — **ถ้าไม่ผ่าน ให้ปรับเลือก Voice Stack ก่อนเริ่ม Milestone 1**

### Milestone 1: Monorepo, Supabase Schema & Tarot KB
* ตั้งค่า `pnpm` workspaces (`apps/liff`, `apps/api`, `data`, `scripts`, `supabase`)
* เขียน SQL Migration 5 ตาราง + Indexes + Seed ข้อมูลแม่หมอปัน
* สร้าง `tarot_spreads.json` และ `tarot_cards.json` (ทีละชุดจนครบ 78 ใบ) → รัน `validate_tarot.ts` และ `seed_tarot.ts`

### Milestone 2: LINE OA Chat, Memory & Guardrails
* สร้าง Hono Webhook (verify LINE signature) + แชทแม่หมอปันด้วย `replyToken`
* เชื่อม Tool `suggest_tarot_session` → ส่ง Flex Message ปุ่มเข้าห้อง LIFF
* ทำ Async Memory Extractor สกัดข้อมูลจากแชทลง `users.profile_summary` + ปุ่ม/คำสั่งล้างความจำ PDPA

### Milestone 3: LIFF Core Voice Room + Card Tool Sync (ยังไม่ต้องทำแอนิเมชันหรู)
* ทำ LIFF ID Token verification + Whitelist/Quota check + Endpoint ออก Ephemeral Token (`/v1/realtime/client_secrets`)
* ทำ Audio Unlock Gate + iOS Fallback Banner
* เชื่อม WebRTC + `trigger_card_draw` ↔ `POST /api/sessions/:id/cards` ↔ `function_call_output` + ปิด/เปิด `turn_detection`
* เพิ่ม Countdown Timer, Hard Cut-off และ Transcript Checkpointing

### Milestone 4: Interactive Tarot UI Polish & Post-Session Pipeline
* ขัดเกลา UI โต๊ะไพ่ (สับ/แตะเลือก/พลิกไพ่ด้วย Framer Motion) + Audio-reactive Avatar Wave
* ทำ Post-Session Pipeline (สรุปคำทำนาย → บันทึก `ai_summary` → ส่ง Push Flex Message + อัปเดต `profile_summary`) + Sweeper จัดการ session ที่ผู้ใช้ปิดหน้าต่างหนี
* สร้างหน้า **History** ใน LIFF เพื่อดูย้อนหลังได้แม้โควตา Push เต็ม

### Milestone 5: Friends & Family Beta Launch
* Deploy `apps/api` บน Ubuntu Server ผ่าน Cloudflare Tunnel (`cloudflared`) และ `apps/liff` (Cloudflare Pages / Vercel Free หรือ Tunnel เดียวกัน) + ตั้ง OpenAI Billing Hard Cap
* เปิด Whitelist 5–15 คนแรก เก็บข้อมูลจริง: อัตราสำเร็จบน LINE iOS/Android, ต้นทุนจริงต่อเซสชัน, และ Feedback เรื่องน้ำเสียง/คำทำนาย

---

## 8. Out of Scope (ยังไม่ทำในเฟส Beta)
* ระบบชำระเงิน / แพ็กเกจ / PromptPay QR
* `pgvector` / Semantic RAG Memory
* Proactive Follow-up Cron (ทักลูกค้าเก่าใน 7 วัน)
* หมอดูคนที่ 2 / ศาสตร์อื่น (โหราศาสตร์ไทย, เซียมซี)
* ย้าย Voice Pipeline ไป Pipecat หรือ LiveKit Agents
