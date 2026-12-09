# Mootiverse (มูติเวิร์ส)

> **Thai AI Spiritual & Fortune-Telling Platform on LINE OA & LINE LIFF**  
> แพลตฟอร์มดูดวงและที่ปรึกษาทางจิตวิญญาณด้วย AI บน LINE Official Account และ LINE LIFF ที่ผสาน **การโทรคุยสดด้วยเสียงแบบเรียลไทม์ (Real-time AI Voice)**, **หัตถศาสตร์ไทยคลาสสิก 6 เส้นด้วย Computer Vision**, **ไพ่ทาโรต์ 78 ใบแบบ Elemental Dignity**, **ดวงรายวันและโหราศาสตร์ไทย**, และ **ระบบความจำระยะยาวส่วนบุคคล (Long-Term Memory Engine)**

> [!NOTE]
> **บันทึกเรื่องชื่อโปรเจกต์ (`MuteLive` ➔ `Mootiverse`):**  
> โปรเจกต์นี้เริ่มต้นพัฒนาภายใต้ชื่อ **`MuteLive`** ก่อนที่ทีมจะเปลี่ยนชื่อแบรนด์เป็น **`Mootiverse`** (และเปลี่ยนชื่อ GitHub Repository เป็น `bosocmputer/mootiverse`) โดยยังคงใช้ชื่อ `mutelive` ในระบบภายในเพื่อความเสถียรของโครงสร้างพื้นฐาน:
> - **Brand & GitHub Repo:** `Mootiverse` (`https://github.com/bosocmputer/mootiverse`)
> - **Local Workspace Folder:** `MuteLive`
> - **pnpm Packages:** `@mutelive/api`, `@mutelive/liff`
> - **Docker & DB Identifiers:** `mutelive-api`, `mutelive-postgres`, `mutelive-cloudflared`, `mutelive-net`, `mutelive_pgdata`, DB `mutelive`

---

## สารบัญ (Table of Contents)

1. [ภาพรวมระบบและหมอดู AI (Overview & Personas)](#1-ภาพรวมระบบและหมอดู-ai-overview--personas)
2. [Tech Stack](#2-tech-stack)
3. [สถาปัตยกรรมและโครงสร้างพื้นฐาน (Infrastructure & Architecture)](#3-สถาปัตยกรรมและโครงสร้างพื้นฐาน-infrastructure--architecture)
4. [หลักการทำงานของทุกระบบย่อย (Core Systems Deep Dive)](#4-หลักการทำงานของทุกระบบย่อย-core-systems-deep-dive)
   - [4.1 LINE OA Webhook, AI Chat & Rich Menu](#41-line-oa-webhook-ai-chat--rich-menu)
   - [4.2 ห้องคุยสด Real-Time AI Voice Room](#42-ห้องคุยสด-real-time-ai-voice-room)
   - [4.3 ระบบดูลายมือหัตถศาสตร์ไทย 6 เส้น (Palmistry Engine)](#43-ระบบดูลายมือหัตถศาสตร์ไทย-6-เส้น-palmistry-engine)
   - [4.4 ระบบไพ่ทาโรต์ 78 ใบ (Master Tarot Synthesis Engine)](#44-ระบบไพ่ทาโรต์-78-ใบ-master-tarot-synthesis-engine)
   - [4.5 โหราศาสตร์ไทย, ดวงรายวัน, Onboarding พ.ศ. และการ์ดแชร์ 9:16](#45-โหราศาสตร์ไทย-ดวงรายวัน-onboarding-พศ-และการ์ดแชร์-916)
   - [4.6 ระบบความจำระยะยาว, สรุปผลเข้า LINE & Retention](#46-ระบบความจำระยะยาว-สรุปผลเข้า-line--retention)
   - [4.7 ความปลอดภัย, PDPA, โควตา, Cost Control & Admin Console](#47-ความปลอดภัย-pdpa-โควตา-cost-control--admin-console)
5. [โครงสร้างโฟลเดอร์และฐานข้อมูล (Repository & Database Schema)](#5-โครงสร้างโฟลเดอร์และฐานข้อมูล-repository--database-schema)
6. [สรุป API Endpoints หลัก](#6-สรุป-api-endpoints-หลัก)
7. [การตั้งค่า Environment Variables](#7-การตั้งค่า-environment-variables)
8. [การพัฒนาและทดสอบบนเครื่อง Local](#8-การพัฒนาและทดสอบบนเครื่อง-local)
9. [การ Deploy ขึ้น Production (Docker + Cloudflare Tunnel)](#9-การ-deploy-ขึ้น-production-docker--cloudflare-tunnel)

---

## 1. ภาพรวมระบบและหมอดู AI (Overview & Personas)

Mootiverse (ชื่อแพ็กเกจภายใน `@mutelive/*`) ถูกออกแบบมาให้ผู้ใช้ในประเทศไทยเข้าถึงการดูดวงได้ทันทีภายใน **LINE** โดยไม่ต้องติดตั้งแอปใหม่ รองรับทั้ง **แชทบน LINE OA**, **LINE LIFF WebApp แบบ Full/Tall Sheet**, **โทรคุยสดด้วยเสียงแบบ Low-Latency**, และ **โหมดไม่ต้องโทร (สแกนลายมือ / พิมพ์ถามไพ่)**

### หมอดู AI ประจำแพลตฟอร์ม
| บทบาท | ศาสตร์ที่เชี่ยวชาญ | ลักษณะเด่น |
| :--- | :--- | :--- |
| **หมอดูคำออย (Khamoi)** | หัตถศาสตร์ไทยคลาสสิก (ดูลายมือ 6 เส้น & 9 เนิน) และคุยสด | น้ำเสียงอบอุ่น เป็นกันเอง อ่านลายมือจริงบนภาพ ไม่เดาสุ่ม ยึดถือหลักความซื่อสัตย์ (เส้นไหนไม่ชัดจะระบุตรงๆ) และคำนวณช่วงวัยตามปี พ.ศ. |
| **เซีย (Seer)** | ไพ่ทาโรต์ 78 ใบ (Master Tarot Synthesis) | ตีความเชิงลึกด้วย Elemental Dignity, ความสัมพันธ์ Major/Minor/Court, เลขซ้ำ (Numerology), และไทม์ไลน์ตามธาตุ |

---

## 2. Tech Stack

| เลเยอร์ | เทคโนโลยีหลัก |
| :--- | :--- |
| **Monorepo & Runtime** | `pnpm@11.2.2` Workspaces, Node.js `>= 22.0.0`, TypeScript `5.8` |
| **Frontend (`@mutelive/liff`)** | React 19, Vite 6, Tailwind CSS v4, `@line/liff`, `lucide-react`, `@mediapipe/tasks-vision` (`HandLandmarker`), Web Audio API (`AudioContext` + `DynamicsCompressorNode`), HTML5 Canvas |
| **Backend (`@mutelive/api`)** | Hono 4 (`@hono/node-server`), PostgreSQL (`pg`), `zod`, `@google/genai`, Server Static SPA (`apps/liff/dist`) |
| **AI & Voice Providers** | Google Gemini Live Native Audio (`gemini-2.5-flash-native-audio-preview-12-2025`), Google Gemini Text/Vision (`gemini-3.5-flash-lite` / Vision), OpenAI Realtime API (`gpt-realtime-mini`, Optional Switchable) |
| **Database** | PostgreSQL 16 (`postgres:16-alpine`), Sequential SQL Migrations (`001` – `013`) |
| **Infrastructure** | Docker Multi-stage Build, Docker Compose (`mutelive-net`), Cloudflare Tunnel (`cloudflared`) |

---

## 3. สถาปัตยกรรมและโครงสร้างพื้นฐาน (Infrastructure & Architecture)

ระบบ Production รันอยู่บน **Isolated Docker Network (`mutelive-net`)** ที่ผูกพอร์ตเฉพาะ `127.0.0.1` ภายในเครื่องโฮสต์ และเปิดรับทราฟฟิกจากอินเทอร์เน็ตผ่าน **Cloudflare Tunnel (`mutelive-cloudflared`)** เท่านั้น ทำให้ไม่ต้องเปิดพอร์ต Inbound บน Firewall ของเครื่องเซิร์ฟเวอร์

```mermaid
flowchart LR
    subgraph Client["Client Layer (LINE Ecosystem)"]
        LINEAPP["LINE App<br/>(OA Chat / Rich Menu / Flex)"]
        LIFF["LINE LIFF SPA<br/>(MediaPipe + WebAudio + Canvas)"]
    end

    subgraph Edge["Cloudflare Edge"]
        CFT["Cloudflare HTTPS & Tunnel"]
    end

    subgraph DockerHost["Docker Compose Stack (mutelive-net bridge)"]
        CFD["mutelive-cloudflared<br/>(128m RAM / 0.25 CPU)"]
        API["mutelive-api (Hono :4100)<br/>512m RAM / 0.75 CPU<br/>Static LIFF + REST/Webhook + Schedulers"]
        PG[("mutelive-postgres<br/>Postgres 16 :5432<br/>256m RAM / 0.5 CPU<br/>TZ=Asia/Bangkok")]
        DISK[("Host Volumes<br/>./uploads & ./logs")]
    end

    subgraph CloudAI["External AI & Messaging APIs"]
        GEMLIVE["Gemini Live WebSocket<br/>(Ephemeral Token Direct Stream)"]
        GEMTEXT["Gemini Text / Vision / STT"]
        OPENAI["OpenAI Realtime<br/>(Optional Voice Provider)"]
        LINEMSG["LINE Messaging API<br/>& LINE Login Verify"]
    end

    LINEAPP <-->|"HTTPS Webhook / Push"| CFT
    LIFF <-->|"HTTPS REST + LIFF ID Token"| CFT
    CFT <--> CFD
    CFD -->|"http://api:4100"| API
    API <--> PG
    API <--> DISK
    API <-->|"Text, Vision, STT, Ephemeral Token"| GEMTEXT
    API <-->|"Reply / Push / Profile"| LINEMSG
    LIFF <-->|"Direct Audio WebSocket (No Server Key)"| GEMLIVE
    LIFF -.->|"Optional Provider Switch"| OPENAI
```

### Multi-Stage Docker & Container Limits
- **Build Stage (`builder` in `Dockerfile`):** ใช้ `node:22-alpine` + `pnpm --frozen-lockfile` เพื่อ build `@mutelive/liff` (`VITE_LIFF_ID` ถูก bake เข้าสู่ static bundle) และคอมไพล์ TypeScript ของ `@mutelive/api`
- **Runner Stage (`runner`):** ติดตั้งเฉพาะ `--prod` dependencies คัดลอก `apps/api/dist`, `apps/liff/dist`, และ `data/` เท่านั้น โดยมี `HEALTHCHECK` ยิง `GET http://127.0.0.1:4100/api/health` ทุก 30 วินาที
- **Static + API Unified Origin:** `apps/api/src/index.ts` เสิร์ฟทั้ง `/api/*` และไฟล์ Static จาก `apps/liff/dist` บน Origin เดียวกัน ลดปัญหา CORS และ Latency ใน LINE LIFF

### Background Periodic Schedulers (`apps/api/src/index.ts`)
เมื่อ API Server เริ่มทำงาน จะตั้ง Timer แบบ Non-blocking (`.unref()`) 4 ตัวอัตโนมัติ:
1. **Palm Image PDPA Cleanup (`cleanupExpiredPalmImages(30)`):** รันตอน Startup และทุก **6 ชั่วโมง** เพื่อลบรูปฝ่ามือบนดิสก์ที่อายุเกิน 30 วัน
2. **Stale Session & Deferred Summary Sweeper (`sweepStaleSessions()`):** รันทุก **30 วินาที** เพื่อปิด Session ที่หลุด/ค้าง และผลักสรุปผลดูดวงเข้า LINE Chat สำหรับ Session ที่ครบกำหนด
3. **Retention & Daily Nudge Tick (`runRetentionTick()`):** รันทุก **5 นาที** สำหรับตรวจจับรอบส่งดวงรายวัน 5 วันหลังดูดวง (Follow-up) และอวยพรวันเกิด
4. **Long-Term Memory Compaction (`runMemoryCompactionBatch(5)`):** รันทุก **30 นาที** เพื่อบีบอัด Memory ของผู้ใช้ที่มี Session สะสมให้กระชับและไม่เกินงบ Token

---

## 4. หลักการทำงานของทุกระบบย่อย (Core Systems Deep Dive)

### 4.1 LINE OA Webhook, AI Chat & Rich Menu
- **ไฟล์หลัก:** `apps/api/src/routes/line-webhook.ts`, `apps/api/src/services/ai-chat.ts`, `apps/api/src/services/line.ts`
- **ความปลอดภัย Webhook:** ตรวจสอบ `x-line-signature` ด้วย HMAC-SHA256 กับ `LINE_CHANNEL_SECRET` ก่อนประมวลผลทุก Event
- **AI Chat Routing:** ข้อความจากผู้ใช้จะเข้าสู่ Gemini Text Model พร้อม Context ของโปรไฟล์/ความจำ และ Tool Calling เพื่อแนะนำและส่ง **LINE Flex Message Card** เปิดเข้าสู่ห้องที่เหมาะสม (โทรคุยสด, ดูลายมือ, ถามไพ่ทาโรต์, หรือรับดวงรายวัน)
- **Interactive Postback Handling:** รองรับปุ่มกดในแชท เช่น เลือกไพ่ดวงรายวัน (`action=daily_pick&slot=1..3`), กดให้คะแนนหลังดูดวง (`action=session_fb` / `action=followup_fb`)
- **Rich Menu Pipeline:** สร้างภาพ Rich Menu ด้วย React/Canvas script (`scripts/render_rich_menu.tsx`) และอัปโหลดผูกกับ LINE OA ผ่าน `scripts/setup_rich_menu.ts`

---

### 4.2 ห้องคุยสด Real-Time AI Voice Room
- **ไฟล์หลัก:** `apps/api/src/routes/voice.ts`, `apps/api/src/services/voice-session.ts`, `apps/api/src/services/voice-stt.ts`, `apps/liff/src/hooks/useVoiceRoom.ts`, `useGeminiLive.ts`, `useOpenAIRealtime.ts`, `apps/liff/src/lib/audio-pcm.ts`

```mermaid
sequenceDiagram
    actor User as ผู้ใช้ (LINE LIFF)
    participant API as mutelive-api
    participant DB as PostgreSQL
    participant GL as Gemini Live API

    User->>API: POST /api/voice/session (LIFF ID Token)
    API->>DB: ตรวจสอบ Beta Allowlist, โควตารายวัน, โควตารวม
    API->>DB: ดึง Memory State + โปรไฟล์โหราศาสตร์ไทย
    API->>GL: ขอ Ephemeral Token (ตั้ง System Prompt + Tools + Compression)
    GL-->>API: Ephemeral Token (อายุจำกัด)
    API-->>User: Token + Session Config + Voice Settings
    User->>GL: เปิด WebSocket คุยเสียง PCM 16kHz↔24kHz โดยตรง
    Note over User,GL: Gemini Live (contextWindowCompression: 9000→5500 tokens)
    User->>API: POST /api/sessions/:id/transcribe (WAV ช่วงพูดจบ)
    API-->>User: ข้อความไทยแม่นยำ (Dual-Path STT Bubble)
    GL-->>User: Tool Call (trigger_palm_scan / trigger_card_draw / end_reading_session)
    User->>API: POST /api/sessions/:id/end
    API->>DB: บันทึก Transcript, Token Usage, ตั้งเวลาส่งสรุปเข้า LINE
```

**กลไกสำคัญของระบบเสียง:**
1. **Ephemeral Token Security:** Client ไม่เคยถือ `GEMINI_API_KEY` หรือ `OPENAI_API_KEY` เซิร์ฟเวอร์จะออก Token ชั่วคราวที่ล็อก Model, Voice, System Instruction, Affective Dialog และ Tools ไว้แล้วเท่านั้น
2. **Long-Call Voice Stability (`contextWindowCompression`):** เปิด `contextWindowCompression` ที่ `triggerTokens: "9000"` และ `slidingWindow.targetTokens: "5500"` บน Gemini Live เพื่อป้องกันอาการเสียงหมอดูแหบ/แตกหรือเพี้ยนเมื่อคุยต่อเนื่องหลายนาที
3. **Dual-Path Thai STT (`voice-stt.ts` + `/api/sessions/:id/transcribe`):** เสียงพูดของผู้ใช้ถูกอัปโหลดเป็น WAV สั้นๆ เข้า Gemini Transcription Pipeline แยกต่างหาก เพื่อให้ Bubble ข้อความฝั่งผู้ใช้ในหน้าจอเป็นภาษาไทยที่ถูกต้องตรงคำพูดจริง พร้อมระบบ Sanitize ข้อความ Live ASR
4. **`PcmPlaybackQueue` WebAudio Pipeline (`audio-pcm.ts`):** จัดการเล่นเสียง PCM 24kHz แบบไร้รอยต่อ ผ่าน Soft Dynamics Compressor (`threshold: -16dB`, `ratio: 2.2`), Peak Limiter (`-1.5dB`, `ratio: 12`), และ AGC ที่จำกัด Gain สูงสุดไม่เกิน `1.18x` พร้อม Noise Gate (`chunkRms > 0.012`) เพื่อไม่ให้เสียงพูดปลายประโยคพร่าหรือแตก
5. **Dual Voice Control & Tool Fallback:** รองรับทั้งโหมด **กดค้างเพื่อพูด (Push-to-Talk)** และ **เปิดไมค์คุยต่อเนื่อง (Hands-Free)** รวมถึงตัวจับคำพูดกรณี AI ประกาศจะเปิดหน้าสแกน/จับไพ่แต่ลืมเรียก Tool Function ระบบฝั่ง Client จะเปิดบอร์ดให้โดยอัตโนมัติ

---

### 4.3 ระบบดูลายมือหัตถศาสตร์ไทย 6 เส้น (Palmistry Engine)
- **ไฟล์หลัก:** `apps/liff/src/lib/palm-detector.ts`, `apps/liff/src/lib/palm-canvas.ts`, `apps/api/src/services/palmistry.ts`, `apps/api/src/services/palmistry-kb.ts`, `apps/api/src/services/palm-storage.ts`, `apps/liff/src/components/PalmCameraModal.tsx`, `PalmReaderMode.tsx`, `InCallPalmBoard.tsx`, `HandSelectCards.tsx`

```mermaid
flowchart TD
    A["1. Auto-Scan Camera Only<br/>เลือกมือซ้าย | มือขวา + MediaPipe 21 Landmarks<br/>เช็กความชัด / แสง / ความนิ่ง / กางมือ"] --> B["2. Handedness Check (Client + Server)<br/>2D Cross-Product Rotation-Invariant<br/>กัน Error มือซ้าย/ขวาสลับข้าง"]
    B --> C["3. Dual-Pass Preprocessing<br/>Smart Crop + Auto-Gamma Color<br/>+ 8x8 CLAHE Crease Map (Feathered palmBox)"]
    C --> D["4. 6-Line Viterbi DP Valley Snapping<br/>Life / Head / Heart / Fate / Sun / Mercury<br/>+ Confidence Gating เส้นรอง"]
    D --> E["5. Dual-Image Gemini Vision + Master KB<br/>ส่งภาพสี + ภาพ CLAHE ขาวดำ + ตำรา <=2200 chars<br/>+ Dual-Agreement Honesty & Hand-Side Rules"]
    E --> F["6. Ref-Style Hairline Diagram & Visual Sync<br/>วาดเส้น Hairline + ขอบดำซ้ายขวา + Callouts ไม่ตัดกัน<br/>PUT /api/sessions/:id/palm-image ให้ภาพตรงกันทุกจอ"]
    F --> G["7. Display & PDPA Storage<br/>LIFF Result + 9:16 Share Card + LINE Flex 4:3<br/>เก็บ Disk ส่วนตัว ลบอัตโนมัติใน 30 วัน"]
```

**หลักการทำงานเชิงลึกของหัตถศาสตร์:**
1. **Auto-Scan Only UX:** ผู้ใช้เลือกข้างมือแบบเป็นธรรมชาติ (`มือซ้าย` อยู่ฝั่งซ้าย | `มือขวา` อยู่ฝั่งขวา แนะนำเป็นค่าเริ่มต้น ให้นิ้วโป้งชี้เข้าด้านในแบบหงายฝ่ามือจริง) ระบบกล้องสแกนอัตโนมัติเมื่อภาพนิ่งและคมชัด ไม่ใช้ปุ่มอัปโหลดรูปจากอัลบั้มเพื่อคุมคุณภาพรอยลายมือ
2. **Rotation-Invariant Handedness Parity:** ทั้ง Client (`palm-detector.ts`) และ Server (`inferPalmSideFromLandmarkPoints` ใน `palmistry.ts`) คำนวณ 2D Cross-Product ของเวกเตอร์จากจุดฐานฝ่ามือไปยังโคนนิ้วชี้และนิ้วก้อยเทียบกับตำแหน่งหัวแม่มือ ทำให้ตรวจข้างซ้าย/ขวาได้แม่นยำแม้ผู้ใช้เอียงกล้อง
3. **Dual-Pass Image & 8×8 CLAHE Crease Map:** แปลงภาพฝ่ามือเป็น 2 เวอร์ชันคู่กัน — ภาพสีที่ปรับ Gamma อัตโนมัติ และภาพขาวดำ **CLAHE (Contrast Limited Adaptive Histogram Equalization 8×8)** พร้อม **Feathered `palmBox` mask** ที่ขอบภาพเพื่อเน้นร่องลายมือเล็กๆ ให้เด่นชัดโดยไม่เกิดขอบดำเทียม
4. **6-Line Viterbi Dynamic Programming + Confidence Gating:** จับจุด Landmark สำคัญแล้วใช้ Viterbi DP วิ่งตามหุบความเข้มร่องมือสำหรับ **6 เส้นหลัก**:
   - **เส้นชีวิต (Life)** `#34D399` | **เส้นสมอง (Head)** `#60A5FA` | **เส้นหัวใจ (Heart)** `#F87171`
   - **เส้นวาสนา (Fate)** `#C084FC` | **เส้นอาทิตย์ (Sun)** `#FB923C` | **เส้นพุธ (Mercury)** `#F472B6`
   - สำหรับเส้นรอง (`fate`, `sun`, `mercury`) ใช้เกณฑ์ Valley Strength ที่เข้มงวดและ **Dual-Agreement Honesty Gating** ระหว่างระบบตรวจจับบนเครื่องกับ Gemini Vision: หากไม่ปรากฏชัดจริงบนภาพ จะไม่ลากเส้นมั่วและจะระบุในคำทำนายอย่างซื่อสัตย์
5. **Master Palmistry KB (`palmistry-kb.ts`):** รวบรวมตำราหัตถศาสตร์ไทยคลาสสิก 6 เส้น, 9 เนินหลัก (ศุกร์, พฤหัส, เสาร์, อาทิตย์, พุธ, อังคารสูง/ต่ำ, จันทร์, ราหู), ธาตุมือ 4 ธาตุ, เครื่องหมายสำคัญ และสูตรนับช่วงวัยบนเส้น (`computeCurrentAgeBangkok`) บีบอัดตาม Topic ที่ผู้ใช้ถามให้ไม่เกิน `2200` ตัวอักษรโดยไม่ตัดประโยคทิ้งกลางคัน
6. **Ref-Style Visual Parity Across Channels:** `renderAnnotatedPalmArtifact` วาดภาพลายมือแบบเส้น Hairline คมชัด พร้อมขอบดำ `#0B0712` ซ้าย-ขวาและเส้นปะ Callout ที่จัดเรียงไม่ให้ทับซ้อนกัน แล้วส่งซิงก์กลับเซิร์ฟเวอร์ผ่าน `PUT /api/sessions/:id/palm-image` ก่อนส่ง LINE Flex (`flushLineSummary`) ทำให้ภาพที่แสดงบน **LIFF**, **การ์ดแชร์ 9:16**, **ประวัติย้อนหลัง**, และ **LINE Chat Flex Hero (4:3)** เป็นภาพเดียวกัน 100%

---

### 4.4 ระบบไพ่ทาโรต์ 78 ใบ (Master Tarot Synthesis Engine)
- **ไฟล์หลัก:** `apps/api/src/services/tarot-kb.ts`, `apps/api/src/services/text-tarot.ts`, `data/tarot_cards.json`, `data/tarot_spreads.json`, `apps/liff/src/components/TarotBoard.tsx`, `TextTarotMode.tsx`
- **ฐานข้อมูลไพ่ครบ 78 ใบ:** Major Arcana 22 ใบ + Minor Arcana 56 ใบ ตรวจสอบความสมบูรณ์ด้วย `pnpm tarot:validate` และ Seed ลงตาราง `tarot_knowledge_base` ด้วย `pnpm tarot:seed`
- **การสังเคราะห์ไพ่ขั้นสูง (`tarot-kb.ts`):**
  - วิเคราะห์ **Elemental Dignity** (ปฏิกิริยาเสริม/หักล้างกันระหว่างธาตุ ไฟ-น้ำ-ลม-ดิน ของไพ่ข้างเคียง)
  - วิเคราะห์สัดส่วน **Major / Minor / Court / Reversed Cards**
  - จับคู่ **Numerology** (เลขซ้ำข้ามชุด เช่น 3 เหรียญ + 3 ดาบ)
  - ประเมินช่วงเวลาของเหตุการณ์ตาม **Classical Element Timing** (ไฟ=วัน/สัปดาห์, ลม=สัปดาห์/เดือน, น้ำ=เดือน, ดิน=ฤดู/ปี)
- **2 รูปแบบการเล่น:** เล่นระหว่างโทรคุยสดกับหมอดู (`TarotBoard.tsx`) หรือพิมพ์ถามแบบไม่โทร (`TextTarotMode.tsx`) พร้อมระบบถามต่อ (Follow-up) ใน Session เดิม

---

### 4.5 โหราศาสตร์ไทย, ดวงรายวัน, Onboarding พ.ศ. และการ์ดแชร์ 9:16
- **ไฟล์หลัก:** `apps/api/src/services/astrology.ts`, `daily-horoscope.ts`, `apps/liff/src/components/ProfileOnboardingModal.tsx`, `ShareCardModal.tsx`, `apps/liff/src/lib/share-card-canvas.ts`
- **Mandatory One-Time Profile Onboarding (`ProfileOnboardingModal.tsx`):**
  - ผู้ใช้ที่เข้าสู่ระบบครั้งแรกหรือยังไม่มี `nickname` / `birth_date` จะถูกพาเข้าสู่ Modal กรอก **ชื่อเล่น** และ **วัน/เดือน/ปีเกิด (ปฏิทิน พ.ศ. 3 ช่องเลือก)** พร้อมตัวอย่างวันเกิดตามโหราศาสตร์ไทย ราศี และอายุคำนวณสด และข้อความแจ้งสิทธิ์ PDPA ก่อนบันทึกผ่าน `PATCH /api/sessions/profile`
- **Thai Astrology & Daily Horoscope:**
  - คำนวณวันเกิดตามปฏิทินไทย, ราศี, และสีมงคลประจำวันตามหลักทักษา (แยกสีมงคลส่วนตัวเมื่อผู้ใช้มีวันเกิด)
  - สร้างดวงรายวันพร้อม "สิ่งที่ควรระวัง" (`daily_caution` ใน Migration `011`) และคำแนะนำเฉพาะบุคคล
  - รองรับระบบ **Opt-Out** หยุดส่งอัตโนมัติหากผู้ใช้ไม่ตอบสนองติดต่อกัน 5 วัน
- **9:16 Share Card Generator (`share-card-canvas.ts`):**
  - เรนเดอร์การ์ดความละเอียด `1080×1920` บน HTML5 Canvas ฝั่ง Client สำหรับสรุปผล **ดวงรายวัน**, **ไพ่ทาโรต์**, **วิเคราะห์ลายมือ**, และ **เส้นทางดวงชะตา (`My Destiny Journey`)** พร้อมปุ่มแชร์/บันทึกลงคลังภาพทันที

---

### 4.6 ระบบความจำระยะยาว (Long-Term Memory Engine V2), สรุปผลเข้า LINE & Retention
- **ไฟล์หลัก:** `apps/api/src/services/memory.ts`, `memory-learning.ts`, `memory-compactor.ts`, `post-session.ts`, `retention.ts`, `apps/liff/src/App.tsx`, `apps/liff/src/components/HistoryPanel.tsx`

```mermaid
flowchart TD
    subgraph Ingest["1. Capture & Extraction (LINE Chat / Voice / Tarot / Palmistry)"]
        IN1["บทสนทนา + ผลฟีดแบ็กผู้ใช้"] --> EX["Memory Extractor + Sensitive-Data Guard<br/>สกัด Fact · keyPeople · upcomingEvents<br/>ตรวจจับ 'คลี่คลายแล้ว' & คำสั่ง 'ลืมเรื่องนี้'"]
        IN1 --> LR["Feedback Style Learner<br/>เรียนรู้โทนเสียงและความละเอียดที่ชอบ"]
    end

    subgraph Store["2. Cognitive JSONB Store (PostgreSQL users.memory_state)"]
        DB["coreProfile (<=6) · activeTopics (<=5)<br/>lifeChapters (<=5) · keyPeople (<=5)<br/>upcomingEvents (<=3) · openPredictions (<=3)"]
        CP["Memory Compactor (ทุก 30 นาที)<br/>รวมข้อมูลซ้ำ · ย้ายเรื่องจบเข้า lifeChapters<br/>คง openPredictions แยกขาด (Prediction ≠ Fact)"]
        DB <--> CP
    end

    subgraph Activate["3. Wow Activation, Cross-Discipline & PDPA Control Plane"]
        HK["Zero-Latency Opening Hook + Cross-Discipline Thread<br/>เชื่อมโยงลายมือ ↔ ไพ่ทาโรต์ ↔ ดวงรายวัน (<=420 chars)"]
        UI["Memory Moment Strip + My Destiny Journey UI<br/>บอกที่มา · กด 'คลี่คลายแล้ว' / เช็ก 'ตรงจริง' · การ์ดแชร์ 9:16"]
        ND["Proactive Pre/Post-Event LINE Nudge<br/>ทักก่อนวันสำคัญ -1d/0d พร้อมสีมงคล<br/>+ ถามผลหลังวันสำคัญ +2d"]
    end

    EX --> DB
    LR --> DB
    DB --> HK
    DB --> UI
    DB --> ND
```

- **Cognitive Memory Architecture บน PostgreSQL JSONB (ไม่ต้องพึ่ง Vector/Graph DB เพิ่ม):**
  - `coreProfile` *(สูงสุด 6 คีย์)*: ข้อเท็จจริงถาวร (`job`, `relationship`, `family`, `personality`, `interest`, `goal`)
  - `activeTopics` *(สูงสุด 5 เรื่อง)*: ประเด็นที่กำลังติดตามพร้อม Bi-Temporal Lifecycle (`active` ➔ `resolved` ➔ `lifeChapters`) และหมดอายุอัตโนมัติหลัง 75 วัน
  - `lifeChapters` *(สูงสุด 5 บท)*: บันทึกบทชีวิตช่วงเดือนที่จบ/คลี่คลายแล้ว
  - `keyPeople` *(สูงสุด 5 คน)*: คนสำคัญที่ลูกดวงเอ่ยถึง (`name`, `relation`, `note`, `updatedAt`) ทำให้เรียกชื่อต่อได้ทันทีโดยไม่ต้องอธิบายซ้ำ
  - `upcomingEvents` *(สูงสุด 3 นัด)*: วันนัด/เหตุการณ์สำคัญที่มีวันที่จริง (`title`, `eventDate`, `remindedAt`, `checkedInAt`)
  - `openPredictions` *(สูงสุด 3 ข้อ)* + `predictionStats`: สมุดบันทึกคำทำนายที่มีกรอบเวลา แยกขาดจาก Fact ชีวิตจริง เพื่อให้ผู้ใช้กดตรวจผล (`ตรงจริง` / `ใกล้เคียง` / `ยังไม่เกิด` ผ่าน `POST /api/sessions/memory/verify-prediction`) แล้วเก็บสถิติความแม่นส่วนตัวพร้อมย้ายคำทำนายที่เกิดจริงเข้า `lifeChapters`
  - `stylePreferences`: โทนเสียงและความละเอียดที่เรียนรู้จาก Feedback (`memory-learning.ts`) หรือให้ผู้ใช้เลือกเอง
- **Cross-Discipline Destiny Thread (`formatCrossDisciplineContext`):** ผสานจุดเด่นจากผลลายมือล่าสุด ↔ ผลไพ่ทาโรต์ล่าสุด ↔ คำทำนายที่รอตรวจผล ภายใต้เพดาน `<= 420 chars` เข้าไปในทั้งห้องไพ่ทาโรต์, สแกนลายมือ, และคุยสดทางเสียง โดยยังคงกฎให้คำถามรอบปัจจุบันมีความสำคัญสูงสุดเสมอ
- **My Destiny Journey & 9:16 Journey Share Card (`HistoryPanel.tsx` & `share-card-canvas.ts`):** แสดงการ์ดตัวตนดวงชะตา, สถิติดูดวงสะสม & ความแม่นย้อนหลัง, Timeline เส้นทางชีวิต, และปุ่มสร้างการ์ด `1080×1920` (9:16) สำหรับแชร์ลง Story ได้ทันที
- **Zero-Latency Opening Hook (`buildMemoryOpeningHook`):** คำนวณ 1 ประเด็นที่สำคัญและสดที่สุดตั้งแต่ออก Ephemeral Token (`sessions.ts`) และ Chat Prompt (`ai-chat.ts`) โดยเรียงลำดับความสำคัญ: `upcomingEvents` (`-2d` ถึง `+3d`) ➔ `activeTopics` ล่าสุด ➔ `keyPeople` ภายใต้ Prompt Budget ที่เข้มงวด (`<= 1,050–1,300 chars`) เพื่อไม่เพิ่ม Latency ในสายเสียง
- **Anti-Creepy Provenance & User Control Plane (`HistoryPanel.tsx` & `App.tsx`):**
  - แสดง **Memory Moment Strip** 1 บรรทัดในห้องดูดวงพร้อมที่มา (เช่น *"อัปเดต 8 ธ.ค."*) เพื่อความโปร่งใส ไม่ให้ความรู้สึกล้ำเส้น
  - ผู้ใช้กดปุ่ม **`คลี่คลายแล้ว`** (`POST /api/sessions/memory/resolve-topic`) เพื่อย้ายเรื่องที่จบเข้า `lifeChapters` ใน 1 แตะ, สั่งในแชท/เสียงว่า *"ไม่ต้องจำเรื่องนี้"* (`forget_requests`), ลบรายข้อทุกหมวด, หรือเปิด `memory_opt_out` เพื่อปิดการบันทึกทันที
  - **Sensitive-Data Guard & Fact/Prediction Isolation:** ห้ามเก็บข้อมูลวินิจฉัยโรค/เลขบัตร และห้ามนำคำทำนายของหมอดูมาปะปนกับข้อเท็จจริงชีวิต
- **Proactive LINE Retention (`retention.ts` & `line.ts`):**
  - **Pre-Event & Post-Event Nudges (`classifyUpcomingEventNudge`):** ส่งกำลังใจพร้อมสีเสื้อมงคลก่อน/ในวันนัดสำคัญ (`-1d`/`0d`) และทักถามผลหลังผ่านมา 2 วัน (`+2d`) จำกัดสูงสุด 1 ครั้งต่อเหตุการณ์และเคารพ Opt-out
  - **Deferred LINE Summary Push (`post-session.ts` & `session-summary.ts`):** รอ `syncSessionPalmImage` เสร็จก่อนผลัก Flex Card สรุปผลเข้าแชท
  - **5-Day Follow-up & Birthday Push:** ทักถามความคืบหน้าหลังดูดวง 5 วัน พร้อมปุ่ม Feedback และอวยพรวันเกิดตรงตามฐานข้อมูล

---

### 4.7 ความปลอดภัย, PDPA, โควตา, Cost Control & Admin Console
- **ไฟล์หลัก:** `apps/api/src/middleware/liff-auth.ts`, `apps/api/src/services/admin.ts`, `feedback.ts`, `routes/admin.ts`, `apps/liff/src/components/AdminPanel.tsx`, `SessionFeedbackCard.tsx`
- **LIFF ID Token Authentication:** ทุก Protected API Route ตรวจสอบ `Authorization: Bearer <LIFF_ID_TOKEN>` กับ LINE Login API (`LINE_LOGIN_CHANNEL_ID`) รองรับโหมด dev fallback เฉพาะใน Environment พัฒนา
- **PDPA Controls:**
  - ผู้ใช้ดู แก้ไข ลบความจำรายข้อ หรือล้างความจำทั้งหมด (`DELETE /api/sessions/memory`) และเปิด/ปิด `memory_opt_out` ได้เองในหน้า **สมุดบันทึกดวง (`HistoryPanel`)**
  - รูปฝ่ามือถูกลบเมื่อครบ 30 วัน หรือผู้ใช้กดลบเองได้ทันที (`DELETE /api/sessions/:id/palm/image`)
- **Quota & Budget Guard:**
  - ควบคุมโควตาแชทต่อวัน (`BETA_DAILY_CHAT_LIMIT`), จำนวนรอบดูดวงต่อคนต่อวัน (`daily_session_limit`), ระยะเวลาสูงสุดต่อสาย (`max_session_seconds`), และเพดานรวมทั้งระบบต่อวัน (`global_daily_session_limit`) พร้อมบันทึก `prompt_tokens` และ `response_tokens` ทุก Session
- **Admin Console (`AdminPanel.tsx`):** จำกัดสิทธิ์ตาม `ADMIN_LINE_USER_IDS` ใช้จัดการ Beta Allowlist, รีเซ็ตโควตารายคน, เปลี่ยนเสียง Gemini Live, เปิด/ปิด Affective Dialog, ทดสอบส่งดวงรายวัน, และสั่ง Compaction/Cleanup ด้วยมือ

---

## 5. โครงสร้างโฟลเดอร์และฐานข้อมูล (Repository & Database Schema)

### โครงสร้างโปรเจกต์
```text
MuteLive/
├── apps/
│   ├── api/                  # Hono REST API, LINE Webhook, AI Services & Static Server
│   │   └── src/
│   │       ├── db/           # PostgreSQL connection pool
│   │       ├── middleware/   # LIFF ID Token verification
│   │       ├── prompts/      # Persona prompts
│   │       ├── routes/       # admin, line-webhook, sessions, voice
│   │       └── services/     # palmistry, tarot-kb, voice-session, memory, retention, line ฯลฯ
│   └── liff/                 # React + Vite + Tailwind + MediaPipe LINE LIFF App
│       └── src/
│           ├── components/   # PalmCameraModal, PalmReaderMode, TarotBoard, AdminPanel ฯลฯ
│           ├── hooks/        # useVoiceRoom, useGeminiLive, useOpenAIRealtime, useLiffEnv
│           └── lib/          # palm-detector, palm-canvas, audio-pcm, share-card-canvas ฯลฯ
├── assets/                   # แบรนด์, รูป LINE OA และ Rich Menu
├── data/                     # tarot_cards.json (78 ใบ), tarot_spreads.json, tarot_sets/
├── DOCS/                     # เอกสารสถาปัตยกรรมและแนวคิด
├── scripts/                  # สคริปต์ deploy_ubuntu.sh, seed/validate tarot, rich menu, verify_*
├── supabase/migrations/      # SQL migrations 001 – 013
├── Dockerfile                # Multi-stage Node 22 Alpine build
├── docker-compose.yml        # Local PostgreSQL 16 (port 5433)
└── env.template              # แม่แบบตัวแปรแวดล้อม
```

### ลำดับ Database Migrations (`supabase/migrations/`)
| Migration | รายละเอียดสำคัญ |
| :--- | :--- |
| `001_initial_schema.sql` | สร้าง 5 ตารางหลัก (`users`, `fortune_tellers`, `tarot_knowledge_base`, `sessions`, `chat_messages`) และ Index เริ่มต้น |
| `002_admin_and_quota.sql` | เพิ่มข้อมูลโปรไฟล์ LINE (`display_name`, `picture_url`), `quota_reset_at` และตาราง `app_settings` |
| `003_voice_setting.sql` | เพิ่ม `gemini_voice` ให้แอดมินสลับเสียง Gemini Live ได้ |
| `004_affective_dialog.sql` | เพิ่ม toggle `enable_affective_dialog` สำหรับน้ำเสียงเชิงอารมณ์ |
| `005_budget_and_cost.sql` | เพิ่ม `global_daily_session_limit` และเก็บ `prompt_tokens`, `response_tokens` ใน `sessions` |
| `006_retention_and_daily.sql` | เพิ่มตาราง `daily_horoscope_cache` และ Flag การแจ้งเตือน 5-day follow-up / วันเกิด |
| `007_user_daily_horoscope.sql` | ตาราง `user_daily_horoscopes` เก็บดวงรายวันเฉพาะบุคคลตามวันเวลาไทย |
| `008_daily_optout_and_pick.sql` | เปลี่ยนเป็นระบบ Opt-out พร้อมติดตามช่องไพ่ที่เลือก (`chosen_slot 1-3`) และ Auto-pause เมื่อเพิกเฉย 5 วัน |
| `009_session_feedback.sql` | ตาราง `session_feedback` เก็บผลความพึงพอใจทั้งหลังจบทันที (`immediate`) และหลัง 5 วัน (`followup`) |
| `010_palmistry_mode.sql` | เพิ่ม `reading_type` (`tarot` \| `palmistry`) และ `palm_analysis` JSONB |
| `011_daily_horoscope_caution.sql` | เพิ่มคอลัมน์ `daily_caution` ในดวงรายวัน |
| `012_user_memory_engine.sql` | เพิ่ม `memory_state`, `memory_version`, Compaction counters, และ `memory_opt_out` (PDPA) |
| `013_multi_discipline_extensibility.sql` | ปรับ `reading_type` และ `mode` เป็น Generic Slug (`^[a-z][a-z0-9_]{1,31}$`) เพื่อรองรับศาสตร์ใหม่ในอนาคต |

---

## 6. สรุป API Endpoints หลัก

| กลุ่ม | Endpoint | หน้าที่ |
| :--- | :--- | :--- |
| **Health & Voice** | `GET /api/health`<br/>`GET /api/voice/providers`<br/>`POST /api/voice/session`<br/>`POST/GET /api/voice/debug-log` | ตรวจสถานะระบบ, รายการ Voice Provider, ออก Ephemeral Token เพื่อเริ่มโทรคุยสด และบันทึก Log ดีบักเสียง |
| **LINE Webhook** | `POST /api/line/webhook` | รับ Messaging/Postback Webhook จาก LINE OA พร้อมตรวจ HMAC Signature |
| **User & Profile** | `GET /api/sessions/me`<br/>`PATCH /api/sessions/profile`<br/>`GET /api/sessions/history`<br/>`GET /api/sessions/daily` | ดึงสถานะสิทธิ์/โควตา/การดูครั้งล่าสุด, อัปเดตชื่อเล่นและวันเกิด, ดึงประวัติ, ดึงดวงรายวัน & สีมงคล |
| **Tarot & Text** | `GET /api/tellers`<br/>`POST /api/sessions/start`<br/>`POST /api/sessions/:id/cards`<br/>`POST /api/sessions/:id/text/start`<br/>`POST /api/sessions/:id/text/followup` | รายชื่อหมอดู, เริ่ม Session, บันทึกไพ่ที่เปิด, และถาม-ตอบไพ่ทาโรต์แบบพิมพ์ข้อความ |
| **Palmistry** | `POST /api/sessions/palm/analyze`<br/>`POST /api/sessions/:id/palm/analyze`<br/>`POST /api/sessions/:id/palm/followup`<br/>`PUT /api/sessions/:id/palm-image`<br/>`GET /api/palm-images/:filename`<br/>`DELETE /api/sessions/:id/palm/image` | วิเคราะห์ลายมือ (Standalone หรือระหว่างโทร), ถามต่อจากผลลายมือ, ซิงก์ภาพเส้นที่วาดแล้ว, ดึง/ลบรูปฝ่ามือ |
| **Session Lifecycle & STT** | `POST /api/sessions/:id/checkpoint`<br/>`POST /api/sessions/:id/transcribe`<br/>`POST /api/sessions/:id/feedback`<br/>`POST /api/sessions/:id/end`<br/>`POST /api/sessions/:id/send-summary` | เซฟ Transcript ชั่วคราว, ถอดเสียง WAV ภาษาไทย, ส่ง Feedback, ปิด Session และบังคับส่งสรุปเข้า LINE |
| **Memory (PDPA & V2)** | `GET /api/sessions/memory`<br/>`POST /api/sessions/memory/resolve-topic`<br/>`POST /api/sessions/memory/verify-prediction`<br/>`DELETE /api/sessions/memory`<br/>`DELETE /api/sessions/memory/item`<br/>`PATCH /api/sessions/memory/preferences` | ดูความจำทั้งหมด, ปิดเรื่องที่คลี่คลายแล้วเข้า `lifeChapters`, ยืนยันผลคำทำนาย (`hit`/`partial`/`missed`), ล้างความจำทั้งหมด, ลบรายข้อทุกหมวดรวม `openPredictions`, ตั้งค่าโทน/Opt-out |
| **Admin** | `GET /api/admin/overview`<br/>`PATCH /api/admin/settings`<br/>`PATCH /api/admin/users/:lineUserId/beta`<br/>`POST /api/admin/users/:lineUserId/reset-quota`<br/>`POST /api/admin/palm-images/cleanup`<br/>`POST /api/admin/memory/compact` | จัดการระบบ, อนุมัติผู้ใช้ Beta, รีเซ็ตโควตา, สั่งทำความสะอาดรูปและบีบอัดความจำ |

---

## 7. การตั้งค่า Environment Variables

คัดลอก `env.template` เป็น `.env` ที่ Root ของโปรเจกต์ แล้วกรอกค่าจริง (**ห้าม Commit ไฟล์ `.env` ขึ้น Git เด็ดขาด**):

```bash
cp env.template .env
```

| ตัวแปร | ค่าเริ่มต้น / ตัวอย่าง | คำอธิบาย |
| :--- | :--- | :--- |
| `NODE_ENV` | `development` | โหมดการทำงาน (`development` \| `production`) |
| `HOST` / `PORT` | `127.0.0.1` / `4100` | Address และ Port ของ `@mutelive/api` (Production ใช้ `0.0.0.0:4100`) |
| `PUBLIC_APP_URL` / `PUBLIC_API_URL` | `https://<your-domain>` | URL สาธารณะสำหรับ Webhook และลิงก์ภาพ Flex Message |
| `PUBLIC_LIFF_URL` | `https://liff.line.me/<YOUR_LIFF_ID>` | URL ของ LINE LIFF App |
| `VITE_LIFF_ID` | `<YOUR_LIFF_ID>` | LIFF ID ที่ใช้ Build เข้า Vite Frontend |
| `LINE_CHANNEL_SECRET` | `<YOUR_CHANNEL_SECRET>` | Secret ของ LINE Messaging API สำหรับตรวจ Signature |
| `LINE_CHANNEL_ACCESS_TOKEN` | `<YOUR_CHANNEL_ACCESS_TOKEN>` | Token สำหรับ Reply/Push ข้อความเข้า LINE |
| `LINE_LOGIN_CHANNEL_ID` | `<YOUR_LINE_LOGIN_CHANNEL_ID>` | Channel ID สำหรับ Verify LIFF ID Token |
| `VOICE_PROVIDER` | `gemini` | Provider เสียงเริ่มต้น (`gemini` \| `openai`) |
| `ALLOW_VOICE_PROVIDER_SWITCH` | `true` | อนุญาตให้สลับ Provider ราย Session หรือไม่ |
| `GEMINI_API_KEY` | `<YOUR_GEMINI_API_KEY>` | API Key ของ Google Gemini (ใช้กับ Live, Vision, Text, STT) |
| `GEMINI_TEXT_MODEL` | `gemini-3.5-flash-lite` | โมเดลสำหรับแชท, วิเคราะห์ข้อความ, และสรุปผล |
| `GEMINI_LIVE_MODEL` | `gemini-2.5-flash-native-audio-preview-12-2025` | โมเดลเสียงเรียลไทม์ Native Audio |
| `GEMINI_LIVE_VOICE` | `Aoede` | เสียงเริ่มต้นของ Gemini Live |
| `OPENAI_API_KEY` | *(Optional)* | API Key สำหรับ OpenAI Realtime Voice |
| `OPENAI_REALTIME_MODEL` / `VOICE` | `gpt-realtime-mini` / `coral` | โมเดลและเสียงฝั่ง OpenAI |
| `DATABASE_URL` | `postgresql://mutelive:mutelive_local_dev@127.0.0.1:5433/mutelive` | Connection String ของ PostgreSQL 16 |
| `BETA_DAILY_CHAT_LIMIT` | `30` | จำกัดข้อความแชทต่อวันต่อคน |
| `BETA_DAILY_SESSION_LIMIT` | `2` | จำกัดจำนวนรอบดูดวงต่อวันต่อคน |
| `BETA_MAX_SESSION_SECONDS` | `180` | ระยะเวลาสูงสุดต่อสาย (วินาที, ช่วง 30–600) |
| `BETA_AUTO_ALLOW_NEW_USERS` | `false` | เปิดรับผู้ใช้ใหม่อัตโนมัติโดยไม่ต้องอนุมัติ Beta |
| `ADMIN_LINE_USER_IDS` | `<LINE_UID_1>,<LINE_UID_2>` | รายชื่อ `line_user_id` ที่มีสิทธิ์เข้าหน้า Admin |

---

## 8. การพัฒนาและทดสอบบนเครื่อง Local

### สิ่งที่ต้องมี (Prerequisites)
- Node.js `>= 22.0.0`
- `pnpm@11.2.2` (`corepack enable`)
- Docker Desktop (สำหรับรัน PostgreSQL 16 ที่พอร์ต `5433`)

### ขั้นตอนรัน Local Development
```bash
# 1. ติดตั้ง Dependencies ทั้ง Workspace
pnpm install

# 2. สร้างและตั้งค่า .env
cp env.template .env

# 3. สตาร์ท PostgreSQL 16 (รันบน 127.0.0.1:5433 ไม่ชนพอร์ต 5432)
docker compose up -d postgres

# 4. รัน SQL Migrations ตามลำดับ 001 ถึง 013
for f in supabase/migrations/*.sql; do
  psql "$DATABASE_URL" -f "$f"
done

# 5. ตรวจสอบและ Seed ข้อมูลไพ่ทาโรต์ 78 ใบ
pnpm tarot:validate
pnpm tarot:seed

# 6. รันเซิร์ฟเวอร์ API และ LIFF Frontend (เปิดแยก 2 Terminal)
pnpm dev:api
pnpm dev:liff
```

### ชุดคำสั่ง Build, Typecheck & Verification Scripts
```bash
# ตรวจสอบ Type และ Build Production Bundle
pnpm typecheck
pnpm build

# ทดสอบระบบเฉพาะทางใน scripts/
pnpm --filter @mutelive/api exec tsx ../../scripts/verify_palmistry_api.ts
pnpm --filter @mutelive/api exec tsx ../../scripts/verify_tarot_synthesis.ts
pnpm --filter @mutelive/api exec tsx ../../scripts/verify_voice_stt.ts
pnpm --filter @mutelive/api exec tsx ../../scripts/verify_memory_engine.ts
pnpm --filter @mutelive/api exec tsx ../../scripts/verify_daily_and_extensibility.ts
```

---

## 9. การ Deploy ขึ้น Production (Docker + Cloudflare Tunnel)

สคริปต์ `scripts/deploy_ubuntu.sh` รองรับการ Deploy แบบ Zero-Exposed-Port ไปยังเซิร์ฟเวอร์ Ubuntu:

1. **Sync Source Code:** ใช้ `rsync --delete` ส่งเฉพาะโค้ดขึ้นเซิร์ฟเวอร์ โดยตัด `.env`, `node_modules`, `apps/api/uploads`, `apps/api/logs`, `*.key`, `*.pem` ออกทั้งหมด (ไม่เขียนทับไฟล์ความลับหรือข้อมูลผู้ใช้บนเซิร์ฟเวอร์)
2. **Generate Stack (`docker-compose.yml`):** สร้างชุด Container ภายใต้ Network `mutelive-net` ได้แก่:
   - `mutelive-postgres` (PostgreSQL 16, Volume `mutelive_pgdata`)
   - `mutelive-api` (Build จาก `Dockerfile`, Mount `./logs` และ `./uploads`, ผูก `127.0.0.1:4100`)
   - `mutelive-cloudflared` (ทำงานเมื่อมี `cloudflared.env` บนเซิร์ฟเวอร์ เชื่อม Tunnel ตรงเข้า `api:4100`)
3. **Health Verification:** Build ใหม่ด้วย `docker compose up -d --no-deps --build --force-recreate api` แล้วตรวจสอบสถานะด้วย `curl -fsS http://127.0.0.1:4100/api/health`

```bash
# ตัวอย่างการ Deploy (ระบุโฮสต์ปลายทางผ่าน Environment Variable)
MUTELIVE_UBUNTU_HOST=<user>@<server-ip> ./scripts/deploy_ubuntu.sh
```
