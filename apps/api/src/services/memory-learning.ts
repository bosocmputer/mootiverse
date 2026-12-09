import { GoogleGenAI, ThinkingLevel } from "@google/genai";
import { getPool } from "../db/pool.js";
import { env } from "../env.js";
import { type AppSettings, getAppSettings } from "./admin.js";
import {
  normalizeMemoryState,
  type StyleDetailLevel,
  type StyleTone,
  updateUserStylePreferences,
  type UserStylePreferences
} from "./memory.js";

export interface FeedbackLearningInput {
  lineUserId: string;
  phase: "immediate" | "followup";
  mode: "voice" | "text" | "palm";
  sentiment: "positive" | "neutral" | "negative";
  reasonTags?: string[];
  comment?: string | null;
}

interface GeminiStyleExtractionPayload {
  tone?: StyleTone | null;
  detailLevel?: StyleDetailLevel | null;
  focusBias?: string | null;
  avoidNotes?: string | null;
}

async function isFeedbackLearningEnabled(): Promise<boolean> {
  const settings = (await getAppSettings()) as AppSettings & {
    enable_feedback_learning?: boolean;
  };
  if (typeof settings.enable_feedback_learning === "boolean") {
    return settings.enable_feedback_learning;
  }
  try {
    const res = await getPool().query<{ enable_feedback_learning: boolean }>(
      `select coalesce(enable_feedback_learning, true) as enable_feedback_learning
       from public.app_settings
       where id = 1`
    );
    return res.rows[0]?.enable_feedback_learning ?? true;
  } catch {
    return true;
  }
}

export function deriveStylePatchFromFeedback(params: {
  sentiment: "positive" | "neutral" | "negative";
  reasonTags?: string[];
  comment?: string | null;
}): Partial<UserStylePreferences> | null {
  const tags = Array.isArray(params.reasonTags)
    ? params.reasonTags.map((t) => t.trim()).filter(Boolean)
    : [];
  const comment = typeof params.comment === "string" ? params.comment.trim() : "";
  const combined = `${tags.join(" ")} ${comment}`.trim();

  const patch: Partial<UserStylePreferences> = {};
  let hasMatchedSignal = false;

  const hasDirectCue =
    /ไม่อ้อม|ชัดเจน|ตรงประเด็น|ตรงใจ|ตรงมาก|กว้าง|คลุมเครือ|ไม่ชัด|ฟันธง/u.test(
      combined
    ) ||
    (combined.includes("ตรง") && !combined.includes("ไม่ตรง")) ||
    tags.some((t) => t === "ตรง" || t === "ชัด" || t === "กว้าง");

  const hasWarmCue =
    /อบอุ่น|อ่อนโยน|สบายใจ|ใจฟู|นุ่มนวล|ให้กำลังใจ|ดุเกิน/u.test(combined);

  if (hasDirectCue && !hasWarmCue) {
    patch.tone = "direct_candid";
    patch.focusBias = "ชอบคำทำนายที่ชัดเจน ตรงประเด็น และระบุจุดระวังชัด";
    hasMatchedSignal = true;
  } else if (hasWarmCue && !hasDirectCue) {
    patch.tone = "warm_gentle";
    hasMatchedSignal = true;
  }

  const hasConciseCue =
    /ยาวไป|ยาวเกิน|กระชับ|สั้นลง|ยืดเยื้อ|วกวน|เกริ่นนาน/u.test(combined);
  const hasDetailedCue =
    /สั้นไป|สั้นเกิน|ละเอียด|เจาะลึก|ขยายความ|น้อยไป/u.test(combined);

  if (hasConciseCue && !hasDetailedCue) {
    patch.detailLevel = "concise";
    patch.avoidNotes = "ไม่ชอบคำอธิบายหรือเกริ่นนำยาวเกินไป";
    hasMatchedSignal = true;
  } else if (hasDetailedCue && !hasConciseCue) {
    patch.detailLevel = "detailed";
    hasMatchedSignal = true;
  }

  if (hasMatchedSignal) {
    patch.confidence = params.sentiment === "positive" ? 0.8 : 0.72;
    return patch;
  }

  if (params.sentiment === "positive") {
    return { confidence: 0.78 };
  }

  return null;
}

async function extractStyleWithAi(params: {
  phase: "immediate" | "followup";
  mode: "voice" | "text" | "palm";
  sentiment: "positive" | "neutral" | "negative";
  reasonTags?: string[];
  comment: string;
}): Promise<Partial<UserStylePreferences> | null> {
  const apiKey = env.GEMINI_API_KEY.trim();
  if (!apiKey) return null;

  const ai = new GoogleGenAI({ apiKey });
  const thinkingConfig = env.GEMINI_TEXT_MODEL.includes("gemini-3")
    ? { thinkingLevel: ThinkingLevel.MINIMAL }
    : { thinkingBudget: 0 };

  const prompt = `วิเคราะห์ความชอบด้านสไตล์การดูดวงของผู้ใช้จากฟีดแบ็กนี้ (ห้ามเดาเกินข้อมูล):
- โหมด: ${params.mode} (${params.phase})
- ความรู้สึก: ${params.sentiment}
- แท็ก: ${JSON.stringify(params.reasonTags ?? [])}
- ความเห็น: ${params.comment}

ตอบกลับเป็น JSON เท่านั้น:
{
  "tone": "warm_gentle" | "balanced" | "direct_candid" | null,
  "detailLevel": "concise" | "balanced" | "detailed" | null,
  "focusBias": "<สิ่งที่ผู้ใช้ชอบให้เน้น สั้นๆ <= 80 ตัวอักษร หรือ null>",
  "avoidNotes": "<สิ่งที่ผู้ใช้ไม่ชอบให้พูด/ทำ สั้นๆ <= 100 ตัวอักษร หรือ null>"
}`;

  const response = await ai.models.generateContent({
    model: env.GEMINI_TEXT_MODEL,
    contents: prompt,
    config: {
      responseMimeType: "application/json",
      temperature: 0.1,
      maxOutputTokens: 160,
      thinkingConfig
    }
  });

  const rawText = response.text?.trim();
  if (!rawText) return null;

  let parsed: GeminiStyleExtractionPayload;
  try {
    parsed = JSON.parse(rawText) as GeminiStyleExtractionPayload;
  } catch {
    return null;
  }

  const patch: Partial<UserStylePreferences> = {};
  if (
    parsed.tone === "warm_gentle" ||
    parsed.tone === "balanced" ||
    parsed.tone === "direct_candid"
  ) {
    patch.tone = parsed.tone;
  }
  if (
    parsed.detailLevel === "concise" ||
    parsed.detailLevel === "balanced" ||
    parsed.detailLevel === "detailed"
  ) {
    patch.detailLevel = parsed.detailLevel;
  }
  if (typeof parsed.focusBias === "string" && parsed.focusBias.trim()) {
    patch.focusBias = parsed.focusBias.trim().slice(0, 80);
  }
  if (typeof parsed.avoidNotes === "string" && parsed.avoidNotes.trim()) {
    patch.avoidNotes = parsed.avoidNotes.trim().slice(0, 100);
  }

  return Object.keys(patch).length > 0 ? patch : null;
}

export async function learnFromSessionFeedback(
  params: FeedbackLearningInput
): Promise<boolean> {
  try {
    const enabled = await isFeedbackLearningEnabled();
    if (!enabled) {
      return false;
    }

    const userRes = await getPool().query<{
      memory_state: unknown;
      profile_summary: Record<string, unknown> | null;
      memory_opt_out: boolean;
    }>(
      `select memory_state, profile_summary, coalesce(memory_opt_out, false) as memory_opt_out
       from public.users
       where line_user_id = $1`,
      [params.lineUserId]
    );

    const userRow = userRes.rows[0];
    if (!userRow || userRow.memory_opt_out) {
      return false;
    }

    const currentState = normalizeMemoryState(
      userRow.memory_state,
      userRow.profile_summary
    );
    const existingStyle = currentState.stylePreferences;

    const deterministicPatch = deriveStylePatchFromFeedback({
      sentiment: params.sentiment,
      reasonTags: params.reasonTags,
      comment: params.comment
    });

    const patch: Partial<UserStylePreferences> = deterministicPatch
      ? { ...deterministicPatch }
      : {};

    const cleanComment =
      typeof params.comment === "string" ? params.comment.trim() : "";

    if (cleanComment.length >= 8 && env.GEMINI_API_KEY.trim()) {
      const aiPatch = await extractStyleWithAi({
        phase: params.phase,
        mode: params.mode,
        sentiment: params.sentiment,
        reasonTags: params.reasonTags,
        comment: cleanComment
      }).catch(() => null);

      if (aiPatch) {
        if (!patch.tone && aiPatch.tone) {
          patch.tone = aiPatch.tone;
        }
        if (!patch.detailLevel && aiPatch.detailLevel) {
          patch.detailLevel = aiPatch.detailLevel;
        }
        if (aiPatch.focusBias) {
          patch.focusBias = aiPatch.focusBias;
        }
        if (aiPatch.avoidNotes) {
          patch.avoidNotes = aiPatch.avoidNotes;
        }
      }
    }

    const hasConcreteStyleField = Boolean(
      patch.tone || patch.detailLevel || patch.focusBias || patch.avoidNotes
    );
    const hasExistingStyle = Boolean(
      existingStyle.tone ||
        existingStyle.detailLevel ||
        existingStyle.focusBias ||
        existingStyle.avoidNotes
    );

    if (!hasConcreteStyleField && !(hasExistingStyle && patch.confidence !== undefined)) {
      return false;
    }

    if (params.sentiment === "positive" && typeof existingStyle.confidence === "number") {
      patch.confidence = Math.min(
        0.95,
        Math.max(existingStyle.confidence + 0.08, patch.confidence ?? 0.78)
      );
    }

    await updateUserStylePreferences(params.lineUserId, patch, "auto");
    return true;
  } catch (err) {
    console.error("[MemoryLearning] Failed to learn from session feedback:", err);
    return false;
  }
}
