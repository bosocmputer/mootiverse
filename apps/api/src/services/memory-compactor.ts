import { GoogleGenAI, ThinkingLevel } from "@google/genai";
import { getPool } from "../db/pool.js";
import { env } from "../env.js";
import { type AppSettings, getAppSettings } from "./admin.js";
import {
  buildLegacyFlatSummary,
  formatUserMemoryForPrompt,
  getBangkokDateIso,
  normalizeMemoryState,
  type UserRecord
} from "./memory.js";

let isBatchRunning = false;

async function isMemoryCompactionEnabled(): Promise<boolean> {
  const settings = (await getAppSettings()) as AppSettings & {
    enable_memory_compaction?: boolean;
  };
  if (typeof settings.enable_memory_compaction === "boolean") {
    return settings.enable_memory_compaction;
  }
  try {
    const res = await getPool().query<{ enable_memory_compaction: boolean }>(
      `select coalesce(enable_memory_compaction, true) as enable_memory_compaction
       from public.app_settings
       where id = 1`
    );
    return res.rows[0]?.enable_memory_compaction ?? true;
  } catch {
    return true;
  }
}

export async function compactUserMemory(
  lineUserId: string,
  options?: { force?: boolean }
): Promise<{
  compacted: boolean;
  beforeChars: number;
  afterChars: number;
  usedAi: boolean;
  reason?: string;
}> {
  const pool = getPool();
  const userRes = await pool.query<UserRecord>(
    `select
       line_user_id,
       nickname,
       birth_date::text as birth_date,
       profile_summary,
       is_beta_allowed,
       memory_state,
       memory_version,
       sessions_since_compaction,
       last_compacted_at::text as last_compacted_at,
       coalesce(memory_opt_out, false) as memory_opt_out
     from public.users
     where line_user_id = $1`,
    [lineUserId]
  );

  const user = userRes.rows[0];
  if (!user) {
    return {
      compacted: false,
      beforeChars: 0,
      afterChars: 0,
      usedAi: false,
      reason: "not_found"
    };
  }

  if (user.memory_opt_out) {
    return {
      compacted: false,
      beforeChars: 0,
      afterChars: 0,
      usedAi: false,
      reason: "opt_out"
    };
  }

  const beforeState = normalizeMemoryState(
    user.memory_state,
    user.profile_summary
  );
  const beforeChars = formatUserMemoryForPrompt({
    ...user,
    memory_state: beforeState
  }).length;

  const hasMemoryData =
    beforeState.activeTopics.length > 0 ||
    Object.keys(beforeState.coreProfile).length > 0 ||
    beforeState.lifeChapters.length > 0 ||
    beforeState.keyPeople.length > 0 ||
    beforeState.upcomingEvents.length > 0;

  if (!hasMemoryData && !options?.force && (user.sessions_since_compaction ?? 0) === 0) {
    return {
      compacted: false,
      beforeChars,
      afterChars: beforeChars,
      usedAi: false,
      reason: "empty"
    };
  }

  let candidateState = beforeState;
  let usedAi = false;

  const apiKey = env.GEMINI_API_KEY.trim();
  if (apiKey && hasMemoryData) {
    try {
      const ai = new GoogleGenAI({ apiKey });
      const thinkingConfig = env.GEMINI_TEXT_MODEL.includes("gemini-3")
        ? { thinkingLevel: ThinkingLevel.MINIMAL }
        : { thinkingBudget: 0 };

      const todayBangkok = getBangkokDateIso();
      const prompt = `คุณคือระบบบีบอัดความจำระยะยาวของลูกดวง (Memory Compactor)
วันที่ปัจจุบัน (Asia/Bangkok): ${todayBangkok}

ภารกิจ:
1. รวมและแก้ข้อมูลที่ขัดแย้งกัน โดยยึดข้อเท็จจริงล่าสุดเป็นหลัก
2. ย้ายเรื่องที่เก่ากว่า 60 วัน หรือเรื่องที่จบไปแล้วจาก activeTopics ไปสรุปสั้นๆ ใน lifeChapters (period เช่น "ธ.ค. 69", summary <= 120 ตัวอักษร, เก็บไม่เกิน 5 บท)
3. คงเฉพาะข้อมูลถาวรที่สำคัญไว้ใน coreProfile (ใช้เฉพาะคีย์: job, relationship, family, personality, interest, goal — ไม่เกินคีย์ละ 120 ตัวอักษร)
4. คงเรื่องที่ยังต้องติดตามช่วงนี้ไว้ใน activeTopics (ใช้เฉพาะคีย์: current_concern, job, love, finance, health, family, interest — ไม่เกิน 5 รายการ, updatedAt รูปแบบ YYYY-MM-DD, summary <= 140 ตัวอักษร)
5. รวมและลดข้อมูลซ้ำของ keyPeople (เก็บไม่เกิน 5 คน, name/relation <= 32 ตัวอักษร, note <= 100 ตัวอักษร)
6. จัดการ upcomingEvents: เก็บเฉพาะนัดหมายที่ยังไม่ผ่านไปเกิน 5 วันจาก ${todayBangkok} (สูงสุด 3 รายการ) หากเหตุการณ์ใดผ่านมาแล้วและสำคัญให้สรุปสั้นๆ ลง lifeChapters แล้วลบออกจาก upcomingEvents
7. ห้ามแต่งเรื่องหรือเดาข้อมูลที่ไม่มีในอินพุตเด็ดขาด และคงค่า remindedAt / checkedInAt เดิมของ event ที่ยังอยู่
8. ลบข้อมูลใดๆ ที่เป็นคำทำนายของหมอดู (เช่น "พลังกายอึด", "ไพ่บอกว่า...", "ระวังความล้าสะสม") หรือเรื่องใช้งานแอป/ทดสอบระบบ/สแกนลายมือ/เปิดไพ่ ออกจากความจำทันที

ความจำปัจจุบัน:
${JSON.stringify({
  coreProfile: beforeState.coreProfile,
  activeTopics: beforeState.activeTopics,
  lifeChapters: beforeState.lifeChapters,
  keyPeople: beforeState.keyPeople,
  upcomingEvents: beforeState.upcomingEvents
})}

ตอบกลับเป็น JSON ตามสคีมานี้เท่านั้น:
{
  "coreProfile": { "<key>": "<value>" },
  "activeTopics": [{ "key": "<key>", "summary": "<text>", "updatedAt": "YYYY-MM-DD" }],
  "lifeChapters": [{ "period": "<short period>", "summary": "<text>" }],
  "keyPeople": [{ "name": "<name>", "relation": "<relation>", "note": "<note>", "updatedAt": "YYYY-MM-DD" }],
  "upcomingEvents": [{ "id": "<id>", "title": "<title>", "eventDate": "YYYY-MM-DD", "note": "<optional note>", "remindedAt": null, "checkedInAt": null }]
}`;

      const response = await ai.models.generateContent({
        model: env.GEMINI_TEXT_MODEL,
        contents: prompt,
        config: {
          responseMimeType: "application/json",
          temperature: 0.1,
          maxOutputTokens: 600,
          thinkingConfig
        }
      });

      const rawText = response.text?.trim();
      if (rawText) {
        const parsed = JSON.parse(rawText) as Record<string, unknown>;
        candidateState = normalizeMemoryState({
          ...parsed,
          openPredictions: beforeState.openPredictions,
          predictionStats: beforeState.predictionStats,
          stylePreferences: beforeState.stylePreferences
        });
        usedAi = true;
      }
    } catch (err) {
      console.error(`[MemoryCompactor] AI compaction fallback for ${lineUserId}:`, err);
    }
  }

  const afterState = normalizeMemoryState({
    ...candidateState,
    openPredictions: beforeState.openPredictions,
    predictionStats: beforeState.predictionStats,
    stylePreferences: beforeState.stylePreferences
  });
  const flatSummary = buildLegacyFlatSummary(afterState);

  await pool.query(
    `update public.users
     set
       memory_state = $2::jsonb,
       profile_summary = $3::jsonb,
       sessions_since_compaction = 0,
       last_compacted_at = now(),
       memory_version = coalesce(memory_version, 0) + 1,
       updated_at = now()
     where line_user_id = $1`,
    [lineUserId, JSON.stringify(afterState), JSON.stringify(flatSummary)]
  );

  const afterChars = formatUserMemoryForPrompt({
    ...user,
    memory_state: afterState,
    profile_summary: flatSummary
  }).length;

  return {
    compacted: true,
    beforeChars,
    afterChars,
    usedAi
  };
}

export async function runMemoryCompactionBatch(limit = 5): Promise<{
  scanned: number;
  compacted: number;
  errors: number;
}> {
  if (isBatchRunning) {
    return { scanned: 0, compacted: 0, errors: 0 };
  }

  isBatchRunning = true;
  let scanned = 0;
  let compacted = 0;
  let errors = 0;

  try {
    const enabled = await isMemoryCompactionEnabled();
    if (!enabled) {
      return { scanned: 0, compacted: 0, errors: 0 };
    }

    const safeLimit = Math.max(1, Math.min(50, Math.floor(limit)));
    const pool = getPool();
    const res = await pool.query<{ line_user_id: string }>(
      `select line_user_id
       from public.users
       where coalesce(memory_opt_out, false) = false
         and (
           coalesce(sessions_since_compaction, 0) >= 5
           or (
             coalesce(sessions_since_compaction, 0) >= 1
             and (last_compacted_at is null or last_compacted_at < now() - interval '7 days')
           )
           or length(coalesce(memory_state::text, '')) > 1500
         )
       order by coalesce(sessions_since_compaction, 0) desc, last_compacted_at asc nulls first
       limit $1`,
      [safeLimit]
    );

    scanned = res.rows.length;
    for (const row of res.rows) {
      try {
        const result = await compactUserMemory(row.line_user_id);
        if (result.compacted) {
          compacted += 1;
        }
      } catch (err) {
        errors += 1;
        console.error(
          `[MemoryCompactor] Failed compacting user ${row.line_user_id}:`,
          err
        );
      }
    }

    return { scanned, compacted, errors };
  } finally {
    isBatchRunning = false;
  }
}
