import { GoogleGenAI, ThinkingLevel } from "@google/genai";
import { getPool } from "../db/pool.js";
import { env } from "../env.js";
import {
  assertSessionOwnership,
  SessionQuotaError,
  SessionValidationError
} from "./sessions.js";

export const MAX_STT_AUDIO_BYTES = 2 * 1024 * 1024; // 2 MB
export const MIN_STT_WAV_BYTES = 44;
export const MAX_STT_REQUESTS_PER_SESSION = 40;
const STT_RATE_WINDOW_MS = 60 * 60 * 1000;

const sessionSttTimestamps = new Map<string, number[]>();

const FOREIGN_SCRIPT_RE =
  /[\u0400-\u052F\u0590-\u05FF\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\u0900-\u0D7F\u1100-\u11FF\u3040-\u30FF\u3130-\u318F\u3400-\u9FFF\uAC00-\uD7AF\uFB50-\uFDFF\uFE70-\uFEFF]+/gu;
const SILENCE_SENTINEL_RE = /^\[?(?:SILENCE|NOISE|INAUDIBLE|EMPTY)\]?$/iu;

function extractSttUsage(usageMetadata?: {
  promptTokenCount?: number;
  candidatesTokenCount?: number;
  thoughtsTokenCount?: number;
  totalTokenCount?: number;
}): { promptTokens: number; responseTokens: number } {
  const promptTokens = Math.max(0, Math.round(usageMetadata?.promptTokenCount ?? 0));
  const rawCandidates = usageMetadata?.candidatesTokenCount ?? 0;
  const rawThoughts = usageMetadata?.thoughtsTokenCount ?? 0;
  const rawTotal = usageMetadata?.totalTokenCount ?? 0;
  const responseTokens = Math.max(
    0,
    Math.round(
      rawCandidates + rawThoughts > 0
        ? rawCandidates + rawThoughts
        : Math.max(0, rawTotal - promptTokens)
    )
  );
  return { promptTokens, responseTokens };
}

function buildSttThinkingConfig(model: string) {
  return model.includes("gemini-3")
    ? { thinkingLevel: ThinkingLevel.MINIMAL }
    : { thinkingBudget: 0 };
}

/**
 * Validates that the incoming buffer is a safe, non-empty RIFF/WAVE payload <= 2MB.
 */
export function validateWavAudioBuffer(buffer: Buffer): void {
  if (!buffer || buffer.length < MIN_STT_WAV_BYTES) {
    throw new SessionValidationError("ไฟล์เสียงสั้นเกินไปหรือไม่ถูกต้อง");
  }
  if (buffer.length > MAX_STT_AUDIO_BYTES) {
    throw new SessionValidationError("ไฟล์เสียงมีขนาดใหญ่เกิน 2 MB");
  }
  const riff = buffer.subarray(0, 4).toString("ascii");
  const wave = buffer.subarray(8, 12).toString("ascii");
  if (riff !== "RIFF" || wave !== "WAVE") {
    throw new SessionValidationError("รูปแบบไฟล์เสียงต้องเป็น WAV เท่านั้น");
  }
}

/**
 * Cleans Gemini STT output: drops [SILENCE], quotes/markdown, and non-Thai/non-Latin noise.
 */
export function sanitizeThaiSttOutput(raw: string): string {
  let cleaned = raw
    .trim()
    .replace(/^```[\s\S]*?\n|```$/g, "")
    .replace(/^["'`“”‘’]+|["'`“”‘’]+$/g, "")
    .trim();

  if (!cleaned || SILENCE_SENTINEL_RE.test(cleaned)) {
    return "";
  }

  cleaned = cleaned
    .replace(FOREIGN_SCRIPT_RE, "")
    .replace(/[ \t]+([,.;:!?])/g, "$1")
    .replace(/\s+/g, " ")
    .trim();

  if (!cleaned || SILENCE_SENTINEL_RE.test(cleaned) || !/[\p{L}\p{N}]/u.test(cleaned)) {
    return "";
  }
  return cleaned;
}

function recordAndCheckSessionSttRate(sessionId: string, now = Date.now()): void {
  const cutoff = now - STT_RATE_WINDOW_MS;
  const recent = (sessionSttTimestamps.get(sessionId) ?? []).filter((ts) => ts > cutoff);
  if (recent.length >= MAX_STT_REQUESTS_PER_SESSION) {
    sessionSttTimestamps.set(sessionId, recent);
    throw new SessionQuotaError("ส่งเสียงถอดข้อความครบโควตาของรอบสนทนานี้แล้วนะคะ");
  }
  recent.push(now);
  sessionSttTimestamps.set(sessionId, recent);
}

/**
 * Transcribes a single PTT voice turn accurately in Thai with fortune-telling domain vocabulary.
 */
export async function transcribeThaiVoiceTurn(
  sessionId: string,
  lineUserId: string,
  wavBuffer: Buffer
): Promise<{ text: string; usage: { promptTokens: number; responseTokens: number } }> {
  await assertSessionOwnership(sessionId, lineUserId);
  validateWavAudioBuffer(wavBuffer);
  recordAndCheckSessionSttRate(sessionId);

  const apiKey = env.GEMINI_API_KEY.trim();
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY is not configured.");
  }

  const model = env.GEMINI_TEXT_MODEL.trim() || "gemini-2.5-flash";
  const ai = new GoogleGenAI({ apiKey });

  const prompt = [
    "ถอดข้อความเสียงพูดภาษาไทยต่อไปนี้ให้ตรงตามคำพูดจริงที่สุด (ห้ามตอบคำถาม ห้ามแปล ห้ามแต่งคำเพิ่ม ห้ามสรุปความ)",
    "บริบทคำศัพท์ที่พบบ่อย: มูติเวิร์ส, หมอดูคำออย, หมอดูเซีย, ดูลายมือ, มือซ้าย, มือขวา, เส้นชีวิต, เส้นสมอง, เส้นหัวใจ, เส้นวาสนา, ไพ่ทาโร่, ทำบุญ, บริจาคทาน, แก้เคล็ด, การงาน, การเงิน, ความรัก, สุขภาพ, โชคลาภ",
    "กติกา:",
    "- ตอบเฉพาะข้อความภาษาไทยที่ผู้พูดพูดจริง (ทับศัพท์ภาษาอังกฤษได้เฉพาะคำที่พูดเป็นภาษาอังกฤษจริง)",
    "- ห้ามใช้อักษรภาษาอาหรับ เบงกาลี จีน เกาหลี หรืออักษรต่างชาติอื่น",
    "- หากมีแต่เสียงเงียบ เสียงรบกวน หรือฟังไม่ออกเลย ให้ตอบคำเดียวว่า [SILENCE]"
  ].join("\n");

  const response = await ai.models.generateContent({
    model,
    contents: [
      {
        role: "user",
        parts: [
          {
            inlineData: {
              mimeType: "audio/wav",
              data: wavBuffer.toString("base64")
            }
          },
          { text: prompt }
        ]
      }
    ],
    config: {
      temperature: 0.1,
      maxOutputTokens: 256,
      thinkingConfig: buildSttThinkingConfig(model)
    }
  });

  const text = sanitizeThaiSttOutput(response.text ?? "");
  const usage = extractSttUsage(response.usageMetadata);

  if (usage.promptTokens > 0 || usage.responseTokens > 0) {
    const pool = getPool();
    void pool
      .query(
        `update public.sessions
         set prompt_tokens = prompt_tokens + $2,
             response_tokens = response_tokens + $3
         where id = $1::uuid`,
        [sessionId, usage.promptTokens, usage.responseTokens]
      )
      .catch(() => {});
  }

  return { text, usage };
}
