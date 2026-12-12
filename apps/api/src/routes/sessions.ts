import { Hono } from "hono";
import { z } from "zod";
import { env, isAdminLineUser } from "../env.js";
import { requireLiffAuth } from "../middleware/liff-auth.js";
import { replyCompanionChat } from "../services/companion.js";
import {
  buildCompanionQuickReply,
  buildOunjaiLineSender,
  pushLineMessages
} from "../services/line.js";
import { getAppSettings } from "../services/admin.js";
import { logAppEvent } from "../services/diagnostic-log.js";
import { computeThaiAstrology } from "../services/astrology.js";
import {
  getExistingDailyHoroscopeForUser,
  getLuckyColorsForDate,
  getPersonalizedDailyCautionForUser
} from "../services/daily-horoscope.js";
import { upsertSessionFeedback } from "../services/feedback.js";
import {
  buildMemoryMomentSummary,
  deleteUserMemoryItem,
  ensureUser,
  getUserMemoryOverview,
  resolveActiveTopicToChapter,
  setUserChatMode,
  setUserMemoryOptOut,
  updateUserProfile,
  updateUserStylePreferences,
  verifyOpenPrediction,
  wipeUserMemoryPdpa
} from "../services/memory.js";
import {
  processPostSession,
  pushStoredSessionSummaryToLine
} from "../services/post-session.js";
import { readPalmImageFile } from "../services/palm-storage.js";
import {
  analyzePalmAndCreateSession,
  analyzePalmForExistingVoiceSession,
  askPalmFollowUp,
  deleteSessionPalmImage,
  replaceSessionPalmImage,
  type AnalyzePalmParams,
  PalmValidationError
} from "../services/palmistry.js";
import {
  assertSessionOwnership,
  endVoiceSession,
  expireStaleSessionsForUser,
  getDailySessionCount,
  getGlobalDailySessionCount,
  getLatestReadingsByDiscipline,
  getUserSessionHistory,
  saveDrawnCardsAndLookup,
  saveSessionCheckpoint,
  SessionAuthError,
  SessionConflictError,
  SessionNotFoundError,
  SessionQuotaError,
  SessionValidationError,
  startAuthenticatedVoiceSession
} from "../services/sessions.js";
import {
  askTextTarotFollowUp,
  startTextTarotSession
} from "../services/text-tarot.js";
import {
  DISCIPLINE_SLUG_REGEX,
  getActiveFortuneTellers,
  TELLER_ID_REGEX
} from "../services/tellers.js";
import {
  MAX_STT_AUDIO_BYTES,
  transcribeThaiVoiceTurn
} from "../services/voice-stt.js";
import {
  VoiceConfigError,
  VoiceUpstreamError
} from "../services/voice-session.js";

const startSessionSchema = z
  .object({
    provider: z.enum(["gemini", "openai"]).optional(),
    inputMode: z.enum(["ptt", "handsfree"]).optional(),
    topic: z.string().max(200).optional(),
    fortuneTellerId: z.string().trim().regex(TELLER_ID_REGEX).optional(),
    palmSessionId: z.string().uuid().optional(),
    continueFromSessionId: z.string().uuid().optional()
  })
  .optional();

const SPREAD_TYPES_ZOD = z.enum([
  "1_card",
  "3_cards",
  "5_cards",
  "10_cards",
  "love_couple",
  "zodiac_forecast"
]);

const cardsBodySchema = z.object({
  spreadType: SPREAD_TYPES_ZOD,
  picks: z
    .array(
      z.object({
        cardId: z.number().int().min(0).max(77),
        orientation: z.enum(["upright", "reversed"])
      })
    )
    .min(1)
    .max(10)
});

const textStartBodySchema = z.object({
  spreadType: SPREAD_TYPES_ZOD,
  question: z.string().trim().min(2).max(300),
  fortuneTellerId: z.string().trim().regex(TELLER_ID_REGEX).optional(),
  picks: z
    .array(
      z.object({
        cardId: z.number().int().min(0).max(77),
        orientation: z.enum(["upright", "reversed"])
      })
    )
    .min(1)
    .max(10),
  specialContext: z
    .object({
      partnerName: z.string().trim().max(40).optional(),
      partnerBirthDate: z.string().trim().max(20).optional(),
      relationshipStatus: z.string().trim().max(40).optional(),
      forecastPeriod: z.enum(["monthly", "yearly"]).optional(),
      zodiacSign: z.string().trim().max(30).optional()
    })
    .optional()
});

const textFollowUpBodySchema = z.object({
  message: z.string().trim().min(1).max(300)
});

const transcriptItemSchema = z.object({
  role: z.enum(["user", "assistant"]),
  text: z.string(),
  time: z.string().optional(),
  latencyMs: z.number().optional(),
  durationMs: z.number().optional()
});

const usageSchema = z
  .object({
    promptTokens: z.number().int().nonnegative().max(5_000_000),
    responseTokens: z.number().int().nonnegative().max(5_000_000)
  })
  .optional();

const checkpointBodySchema = z.object({
  transcript: z.array(transcriptItemSchema).max(200),
  durationSeconds: z.number().nonnegative().optional(),
  usage: usageSchema
});

const endSessionBodySchema = z.object({
  status: z.enum(["completed", "aborted", "timeout"]).default("completed"),
  durationSeconds: z.number().nonnegative().optional(),
  transcript: z.array(transcriptItemSchema).max(200).optional(),
  usage: usageSchema,
  awaitSummary: z.boolean().optional()
});

const feedbackBodySchema = z.object({
  phase: z.enum(["immediate", "followup"]).default("immediate"),
  mode: z.string().trim().regex(DISCIPLINE_SLUG_REGEX).optional(),
  sentiment: z.enum(["positive", "neutral", "negative"]),
  reasonTags: z.array(z.string().trim().min(1).max(40)).max(6).optional(),
  comment: z.string().max(400).nullable().optional()
});

const palmPointTupleSchema = z.tuple([z.number(), z.number()]);

const palmLandmarksSchema = z.object({
  palmBox: z.tuple([z.number(), z.number(), z.number(), z.number()]).optional(),
  points: z.array(palmPointTupleSchema).max(21).optional()
});

const palmTracedLinesSchema = z.object({
  life: z.array(palmPointTupleSchema).max(24).optional(),
  head: z.array(palmPointTupleSchema).max(24).optional(),
  heart: z.array(palmPointTupleSchema).max(24).optional(),
  fate: z.array(palmPointTupleSchema).max(24).optional(),
  sun: z.array(palmPointTupleSchema).max(24).optional(),
  mercury: z.array(palmPointTupleSchema).max(24).optional()
});

const palmAnalyzeBodySchema = z.object({
  imageBase64: z.string().min(16).max(3_200_000),
  mimeType: z.enum(["image/jpeg", "image/png", "image/webp"]).optional(),
  creaseMapImageBase64: z.string().max(1_800_000).optional(),
  annotatedImageBase64: z.string().max(1_200_000).optional(),
  handSide: z.enum(["right", "left"]).default("right"),
  focusTopic: z.string().trim().max(200).optional(),
  landmarks: palmLandmarksSchema.optional(),
  tracedLines: z
    .union([
      palmTracedLinesSchema,
      z.string().transform((str, ctx) => {
        try {
          return JSON.parse(str) as unknown;
        } catch {
          ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Invalid tracedLines JSON" });
          return z.NEVER;
        }
      }).pipe(palmTracedLinesSchema)
    ])
    .optional()
});

function normalizeDeclaredMime(
  rawType?: string | null
): "image/jpeg" | "image/png" | "image/webp" | undefined {
  if (!rawType) return undefined;
  const lower = rawType.trim().toLowerCase();
  if (lower === "image/jpg" || lower === "image/jpeg") return "image/jpeg";
  if (lower === "image/png") return "image/png";
  if (lower === "image/webp") return "image/webp";
  return undefined;
}

function parseOptionalJsonField<T>(
  rawValue: FormDataEntryValue | null,
  schema: z.ZodType<T>
): { ok: true; value: T | undefined } | { ok: false } {
  if (typeof rawValue !== "string" || rawValue.trim().length === 0) {
    return { ok: true, value: undefined };
  }
  try {
    const parsedJson = JSON.parse(rawValue) as unknown;
    const checked = schema.safeParse(parsedJson);
    if (!checked.success) return { ok: false };
    return { ok: true, value: checked.data };
  } catch {
    return { ok: false };
  }
}

const palmFollowUpBodySchema = z.object({
  message: z.string().trim().min(1).max(300)
});

function handleSessionError(
  c: { json: (data: unknown, status?: number) => Response },
  err: unknown
): Response {
  if (err instanceof PalmValidationError) {
    return c.json(
      {
        error: err.message,
        code: err.code,
        tip: err.tip,
        ...(err.detectedHand ? { detectedHand: err.detectedHand } : {})
      },
      422
    );
  }
  if (err instanceof SessionAuthError) {
    return c.json({ error: err.message }, 403);
  }
  if (err instanceof SessionQuotaError) {
    return c.json({ error: err.message }, 429);
  }
  if (err instanceof SessionConflictError) {
    return c.json({ error: err.message }, 409);
  }
  if (err instanceof SessionNotFoundError) {
    return c.json({ error: err.message }, 404);
  }
  if (err instanceof SessionValidationError || err instanceof VoiceConfigError) {
    return c.json({ error: err.message }, 400);
  }
  if (err instanceof VoiceUpstreamError) {
    return c.json({ error: err.message }, 502);
  }
  const message = err instanceof Error ? err.message : "Unexpected server error";
  return c.json({ error: message }, 500);
}

export const sessionRoutes = new Hono<{
  Variables: { lineUserId: string; lineUserName: string };
}>();

sessionRoutes.get("/tellers", async (c) => {
  try {
    const tellers = await getActiveFortuneTellers();
    return c.json({ tellers });
  } catch (err) {
    return handleSessionError(
      c as unknown as { json: (data: unknown, status?: number) => Response },
      err
    );
  }
});

sessionRoutes.use("/sessions/*", requireLiffAuth);

sessionRoutes.post("/sessions/start", async (c) => {
  let rawBody: unknown = undefined;
  try {
    const text = await c.req.text();
    if (text.trim().length > 0) {
      rawBody = JSON.parse(text);
    }
  } catch {
    return c.json({ error: "Invalid JSON body." }, 400);
  }

  const parsed = startSessionSchema.safeParse(rawBody);
  if (!parsed.success) {
    return c.json({ error: "Invalid session start parameters." }, 400);
  }

  try {
    const lineUserId = c.get("lineUserId");
    const result = await startAuthenticatedVoiceSession(lineUserId, {
      provider: parsed.data?.provider,
      inputMode: parsed.data?.inputMode,
      topic: parsed.data?.topic,
      fortuneTellerId: parsed.data?.fortuneTellerId,
      palmSessionId: parsed.data?.palmSessionId,
      continueFromSessionId: parsed.data?.continueFromSessionId
    });
    return c.json(result);
  } catch (err) {
    return handleSessionError(
      c as unknown as { json: (data: unknown, status?: number) => Response },
      err
    );
  }
});

sessionRoutes.post("/sessions/:id/cards", async (c) => {
  const sessionId = c.req.param("id");
  const uuidCheck = z.string().uuid().safeParse(sessionId);
  if (!uuidCheck.success) {
    return c.json({ error: "Invalid session ID format." }, 400);
  }

  let rawBody: unknown;
  try {
    rawBody = await c.req.json();
  } catch {
    return c.json({ error: "Invalid JSON body." }, 400);
  }

  const parsed = cardsBodySchema.safeParse(rawBody);
  if (!parsed.success) {
    return c.json({ error: "Invalid tarot picks payload." }, 400);
  }

  try {
    const lineUserId = c.get("lineUserId");
    const result = await saveDrawnCardsAndLookup(
      sessionId,
      lineUserId,
      parsed.data.spreadType,
      parsed.data.picks
    );
    return c.json(result);
  } catch (err) {
    return handleSessionError(
      c as unknown as { json: (data: unknown, status?: number) => Response },
      err
    );
  }
});

sessionRoutes.post("/sessions/:id/checkpoint", async (c) => {
  const sessionId = c.req.param("id");
  if (!z.string().uuid().safeParse(sessionId).success) {
    return c.json({ error: "Invalid session ID format." }, 400);
  }

  let rawBody: unknown;
  try {
    rawBody = await c.req.json();
  } catch {
    return c.json({ error: "Invalid JSON body." }, 400);
  }

  const parsed = checkpointBodySchema.safeParse(rawBody);
  if (!parsed.success) {
    return c.json({ error: "Invalid checkpoint payload." }, 400);
  }

  try {
    const lineUserId = c.get("lineUserId");
    await saveSessionCheckpoint(
      sessionId,
      lineUserId,
      parsed.data.transcript,
      parsed.data.durationSeconds,
      parsed.data.usage
    );
    return c.json({ ok: true });
  } catch (err) {
    return handleSessionError(
      c as unknown as { json: (data: unknown, status?: number) => Response },
      err
    );
  }
});

sessionRoutes.post("/sessions/:id/feedback", async (c) => {
  const sessionId = c.req.param("id");
  if (!z.string().uuid().safeParse(sessionId).success) {
    return c.json({ error: "Invalid session ID format." }, 400);
  }

  let rawBody: unknown;
  try {
    rawBody = await c.req.json();
  } catch {
    return c.json({ error: "Invalid JSON body." }, 400);
  }

  const parsed = feedbackBodySchema.safeParse(rawBody);
  if (!parsed.success) {
    return c.json({ error: "Invalid feedback payload." }, 400);
  }

  try {
    const lineUserId = c.get("lineUserId");
    const result = await upsertSessionFeedback({
      sessionId,
      lineUserId,
      phase: parsed.data.phase,
      mode: parsed.data.mode,
      sentiment: parsed.data.sentiment,
      reasonTags: parsed.data.reasonTags,
      comment: parsed.data.comment
    });
    if (!result.saved) {
      return c.json({ error: "Session not found." }, 404);
    }
    return c.json({ ok: true });
  } catch (err) {
    return handleSessionError(
      c as unknown as { json: (data: unknown, status?: number) => Response },
      err
    );
  }
});

sessionRoutes.post("/sessions/:id/end", async (c) => {
  const sessionId = c.req.param("id");
  if (!z.string().uuid().safeParse(sessionId).success) {
    return c.json({ error: "Invalid session ID format." }, 400);
  }

  let rawBody: unknown = {};
  try {
    const text = await c.req.text();
    if (text.trim().length > 0) {
      rawBody = JSON.parse(text);
    }
  } catch {
    return c.json({ error: "Invalid JSON body." }, 400);
  }

  const parsed = endSessionBodySchema.safeParse(rawBody);
  if (!parsed.success) {
    return c.json({ error: "Invalid session end payload." }, 400);
  }

  try {
    const lineUserId = c.get("lineUserId");
    await endVoiceSession(
      sessionId,
      lineUserId,
      parsed.data.status,
      parsed.data.durationSeconds,
      parsed.data.transcript,
      parsed.data.usage
    );
    logAppEvent(
      "sessions",
      "session_ended_route",
      {
        status: parsed.data.status,
        durationSeconds: parsed.data.durationSeconds ?? null,
        turns: parsed.data.transcript?.length ?? 0,
        awaitSummary: Boolean(parsed.data.awaitSummary)
      },
      { sessionId, userId: lineUserId }
    );
    if (parsed.data.awaitSummary) {
      const postRes = await processPostSession(sessionId, { skipLinePush: true }).catch((postErr) => {
        console.error(`[Sessions] Awaited post-session error for ${sessionId}:`, postErr);
        return null;
      });
      return c.json({
        ok: true,
        summary: postRes?.summary
          ? {
              headline: postRes.headline ?? "",
              overview: postRes.summary,
              advice: postRes.advice ?? ""
            }
          : null
      });
    }
    void processPostSession(sessionId, { skipLinePush: true }).catch((postErr) => {
      console.error(`[Sessions] Background post-session error for ${sessionId}:`, postErr);
    });
    return c.json({ ok: true });
  } catch (err) {
    return handleSessionError(
      c as unknown as { json: (data: unknown, status?: number) => Response },
      err
    );
  }
});

sessionRoutes.get("/sessions/history", async (c) => {
  try {
    const lineUserId = c.get("lineUserId");
    const history = await getUserSessionHistory(lineUserId, 15);
    return c.json(history);
  } catch (err) {
    return handleSessionError(
      c as unknown as { json: (data: unknown, status?: number) => Response },
      err
    );
  }
});

sessionRoutes.get("/sessions/daily", async (c) => {
  try {
    const lineUserId = c.get("lineUserId");
    const user = await ensureUser(lineUserId);
    const astro = computeThaiAstrology(user.birth_date);
    const [existing, personalCaution] = await Promise.all([
      getExistingDailyHoroscopeForUser(lineUserId, undefined, user.birth_date),
      getPersonalizedDailyCautionForUser(lineUserId)
    ]);
    const lucky = getLuckyColorsForDate(undefined, user.birth_date);
    return c.json({
      drawn: Boolean(existing),
      horoscope: existing,
      dateInfo: lucky.dateInfo,
      personalCaution,
      luckyColors: lucky.luckyColors,
      luckyColorsTitle: lucky.luckyColorsTitle,
      isPersonalizedColors: lucky.isPersonalizedColors,
      nickname: user.nickname,
      astrology: astro
    });
  } catch (err) {
    return handleSessionError(
      c as unknown as { json: (data: unknown, status?: number) => Response },
      err
    );
  }
});

const deleteMemoryItemSchema = z.object({
  section: z.enum([
    "coreProfile",
    "activeTopics",
    "lifeChapters",
    "stylePreferences",
    "keyPeople",
    "upcomingEvents",
    "openPredictions"
  ]),
  key: z.string().trim().min(1).max(64)
});

const resolveTopicSchema = z.object({
  key: z.string().trim().min(1).max(60),
  outcomeNote: z.string().trim().max(100).optional()
});

const verifyPredictionSchema = z.object({
  id: z.string().trim().min(1).max(64),
  verdict: z.enum(["hit", "partial", "missed"]),
  note: z.string().trim().max(80).optional()
});

const updateMemoryPreferencesSchema = z
  .object({
    tone: z.enum(["warm_gentle", "balanced", "direct_candid"]).optional(),
    detailLevel: z.enum(["concise", "balanced", "detailed"]).optional(),
    memoryOptOut: z.boolean().optional()
  })
  .refine(
    (v) =>
      v.tone !== undefined ||
      v.detailLevel !== undefined ||
      v.memoryOptOut !== undefined,
    {
      message: "At least one preference field must be provided."
    }
  );

sessionRoutes.get("/sessions/memory", async (c) => {
  try {
    const lineUserId = c.get("lineUserId");
    const overview = await getUserMemoryOverview(lineUserId);
    return c.json(overview);
  } catch (err) {
    return handleSessionError(
      c as unknown as { json: (data: unknown, status?: number) => Response },
      err
    );
  }
});

sessionRoutes.delete("/sessions/memory", async (c) => {
  try {
    const lineUserId = c.get("lineUserId");
    const counts = await wipeUserMemoryPdpa(lineUserId);
    return c.json({ ok: true, ...counts });
  } catch (err) {
    return handleSessionError(
      c as unknown as { json: (data: unknown, status?: number) => Response },
      err
    );
  }
});

sessionRoutes.delete("/sessions/memory/item", async (c) => {
  let rawBody: unknown = {};
  try {
    rawBody = await c.req.json();
  } catch {
    return c.json({ error: "Invalid JSON body." }, 400);
  }

  const parsed = deleteMemoryItemSchema.safeParse(rawBody);
  if (!parsed.success) {
    return c.json({ error: "ข้อมูลรายการความจำที่ต้องการลบไม่ถูกต้อง" }, 400);
  }

  try {
    const lineUserId = c.get("lineUserId");
    await ensureUser(lineUserId);
    const state = await deleteUserMemoryItem(
      lineUserId,
      parsed.data.section,
      parsed.data.key
    );
    return c.json({ ok: true, state });
  } catch (err) {
    return handleSessionError(
      c as unknown as { json: (data: unknown, status?: number) => Response },
      err
    );
  }
});

sessionRoutes.post("/sessions/memory/resolve-topic", async (c) => {
  let rawBody: unknown = {};
  try {
    rawBody = await c.req.json();
  } catch {
    return c.json({ error: "Invalid JSON body." }, 400);
  }

  const parsed = resolveTopicSchema.safeParse(rawBody);
  if (!parsed.success) {
    return c.json({ error: "ข้อมูลหัวข้อที่ต้องการปิดเรื่องไม่ถูกต้อง" }, 400);
  }

  try {
    const lineUserId = c.get("lineUserId");
    await ensureUser(lineUserId);
    const state = await resolveActiveTopicToChapter(
      lineUserId,
      parsed.data.key,
      parsed.data.outcomeNote
    );
    return c.json({ ok: true, state });
  } catch (err) {
    return handleSessionError(
      c as unknown as { json: (data: unknown, status?: number) => Response },
      err
    );
  }
});

sessionRoutes.post("/sessions/memory/verify-prediction", async (c) => {
  let rawBody: unknown = {};
  try {
    rawBody = await c.req.json();
  } catch {
    return c.json({ error: "Invalid JSON body." }, 400);
  }

  const parsed = verifyPredictionSchema.safeParse(rawBody);
  if (!parsed.success) {
    return c.json({ error: "ข้อมูลการตรวจสอบผลคำทำนายไม่ถูกต้อง" }, 400);
  }

  try {
    const lineUserId = c.get("lineUserId");
    await ensureUser(lineUserId);
    const state = await verifyOpenPrediction(
      lineUserId,
      parsed.data.id,
      parsed.data.verdict,
      parsed.data.note
    );
    return c.json({ ok: true, state });
  } catch (err) {
    return handleSessionError(
      c as unknown as { json: (data: unknown, status?: number) => Response },
      err
    );
  }
});

sessionRoutes.patch("/sessions/memory/preferences", async (c) => {
  let rawBody: unknown = {};
  try {
    rawBody = await c.req.json();
  } catch {
    return c.json({ error: "Invalid JSON body." }, 400);
  }

  const parsed = updateMemoryPreferencesSchema.safeParse(rawBody);
  if (!parsed.success) {
    return c.json({ error: "ข้อมูลการตั้งค่าสไตล์ความจำไม่ถูกต้อง" }, 400);
  }

  try {
    const lineUserId = c.get("lineUserId");
    await ensureUser(lineUserId);

    if (parsed.data.memoryOptOut !== undefined) {
      await setUserMemoryOptOut(lineUserId, parsed.data.memoryOptOut);
    }

    if (
      parsed.data.tone !== undefined ||
      parsed.data.detailLevel !== undefined
    ) {
      await updateUserStylePreferences(
        lineUserId,
        {
          ...(parsed.data.tone !== undefined ? { tone: parsed.data.tone } : {}),
          ...(parsed.data.detailLevel !== undefined
            ? { detailLevel: parsed.data.detailLevel }
            : {})
        },
        "user"
      );
    }

    const overview = await getUserMemoryOverview(lineUserId);
    return c.json({ ok: true, ...overview });
  } catch (err) {
    return handleSessionError(
      c as unknown as { json: (data: unknown, status?: number) => Response },
      err
    );
  }
});

const updateProfileSchema = z
  .object({
    nickname: z.string().max(40).nullable().optional(),
    birth_date: z.string().max(20).nullable().optional()
  })
  .refine((v) => v.nickname !== undefined || v.birth_date !== undefined, {
    message: "At least one profile field must be provided."
  });

sessionRoutes.get("/sessions/me", async (c) => {
  try {
    const lineUserId = c.get("lineUserId");
    const user = await ensureUser(lineUserId);
    await expireStaleSessionsForUser(lineUserId);
    const [settings, used, globalUsed, lastReadings] = await Promise.all([
      getAppSettings(),
      getDailySessionCount(lineUserId),
      getGlobalDailySessionCount(),
      getLatestReadingsByDiscipline(lineUserId).catch(() => ({
        palmistry: null,
        tarot: null,
        byDiscipline: {}
      }))
    ]);
    const limit = settings.daily_session_limit;
    const globalLimit = settings.global_daily_session_limit;
    return c.json({
      lineUserId,
      isAdmin: isAdminLineUser(lineUserId),
      isBetaAllowed: user.is_beta_allowed,
      user: {
        nickname: user.nickname,
        birth_date: user.birth_date,
        astrology: computeThaiAstrology(user.birth_date)
      },
      quota: {
        used,
        limit,
        remaining: Math.max(0, limit - used),
        exhausted: used >= limit
      },
      globalQuota: {
        used: globalUsed,
        limit: globalLimit,
        exhausted: globalUsed >= globalLimit
      },
      lastReadings,
      memoryOptOut: Boolean(user.memory_opt_out),
      memoryMoment: buildMemoryMomentSummary(user)
    });
  } catch (err) {
    return handleSessionError(
      c as unknown as { json: (data: unknown, status?: number) => Response },
      err
    );
  }
});

sessionRoutes.patch("/sessions/profile", async (c) => {
  let rawBody: unknown = {};
  try {
    rawBody = await c.req.json();
  } catch {
    return c.json({ error: "Invalid JSON body." }, 400);
  }

  const parsed = updateProfileSchema.safeParse(rawBody);
  if (!parsed.success) {
    return c.json({ error: "ข้อมูลโปรไฟล์ไม่ถูกต้อง" }, 400);
  }

  let normalizedBirthDate: string | null | undefined = parsed.data.birth_date;
  if (typeof normalizedBirthDate === "string") {
    const trimmed = normalizedBirthDate.trim();
    if (trimmed === "") {
      normalizedBirthDate = null;
    } else {
      const astro = computeThaiAstrology(trimmed);
      const year = Number(trimmed.slice(0, 4));
      const todayIso = new Date().toISOString().slice(0, 10);
      if (!astro || year < 1900 || trimmed > todayIso) {
        return c.json(
          { error: "รูปแบบวันเกิดไม่ถูกต้อง (กรุณาระบุปี ค.ศ. 1900 ถึงปัจจุบัน)" },
          400
        );
      }
      normalizedBirthDate = trimmed;
    }
  }

  try {
    const lineUserId = c.get("lineUserId");
    await ensureUser(lineUserId);
    const updated = await updateUserProfile(lineUserId, {
      nickname: parsed.data.nickname,
      birth_date: normalizedBirthDate
    });
    return c.json({
      ok: true,
      user: {
        nickname: updated.nickname,
        birth_date: updated.birth_date,
        astrology: computeThaiAstrology(updated.birth_date)
      }
    });
  } catch (err) {
    return handleSessionError(
      c as unknown as { json: (data: unknown, status?: number) => Response },
      err
    );
  }
});

const companionChatBodySchema = z.object({
  message: z.string().trim().min(1).max(1200),
  history: z
    .array(
      z.object({
        role: z.enum(["user", "assistant"]),
        text: z.string().max(1500)
      })
    )
    .max(20)
    .optional()
});

sessionRoutes.post("/sessions/companion/chat", async (c) => {
  let rawBody: unknown = {};
  try {
    rawBody = await c.req.json();
  } catch {
    return c.json({ error: "Invalid JSON body." }, 400);
  }

  const parsed = companionChatBodySchema.safeParse(rawBody);
  if (!parsed.success) {
    return c.json({ error: "กรุณาพิมพ์ข้อความความยาวไม่เกิน 1,200 ตัวอักษร" }, 400);
  }

  try {
    const lineUserId = c.get("lineUserId");
    const result = await replyCompanionChat(lineUserId, parsed.data);
    return c.json(result);
  } catch (err) {
    return handleSessionError(
      c as unknown as { json: (data: unknown, status?: number) => Response },
      err
    );
  }
});

sessionRoutes.post("/sessions/companion/enter-line", async (c) => {
  try {
    const lineUserId = c.get("lineUserId");
    const user = await ensureUser(lineUserId);
    if (!user.is_beta_allowed) {
      throw new SessionAuthError(
        "บัญชียังไม่ได้รับสิทธิ์เข้าห้องสนทนา Beta กรุณาแจ้งแอดมินเปิดสิทธิ์ให้ก่อนนะคะ"
      );
    }

    await setUserChatMode(user.line_user_id, "ounjai", { resetTurnCount: true });

    const cleanNick = user.nickname?.trim();
    const ounjaiSender = buildOunjaiLineSender(env.PUBLIC_APP_URL);
    void pushLineMessages(user.line_user_id, [
      {
        type: "text",
        sender: ounjaiSender,
        text: `สวัสดีค่ะ${cleanNick ? `คุณ${cleanNick}` : ""} อุ่นใจอยู่ตรงนี้นะคะ ห้องแชต LINE สลับมาเป็นโหมดมุมพักใจให้แล้ว พิมพ์เล่าเรื่องที่อยู่ในใจออกมาได้เลยค่ะ (ไม่มีการดูดวง)`,
        quickReply: buildCompanionQuickReply(env.PUBLIC_LIFF_URL, false)
      }
    ]).catch(() => {});

    return c.json({ ok: true, mode: "ounjai" });
  } catch (err) {
    return handleSessionError(
      c as unknown as { json: (data: unknown, status?: number) => Response },
      err
    );
  }
});

sessionRoutes.post("/sessions/text/start", async (c) => {
  let rawBody: unknown = {};
  try {
    rawBody = await c.req.json();
  } catch {
    return c.json({ error: "Invalid JSON body." }, 400);
  }

  const parsed = textStartBodySchema.safeParse(rawBody);
  if (!parsed.success) {
    return c.json({ error: "ข้อมูลคำถามหรือหน้าไพ่ไม่ถูกต้อง" }, 400);
  }

  try {
    const lineUserId = c.get("lineUserId");
    const result = await startTextTarotSession(lineUserId, parsed.data);
    void processPostSession(result.sessionId, { skipLinePush: true }).catch((postErr) => {
      console.error(
        `[Sessions] Background text post-session error for ${result.sessionId}:`,
        postErr
      );
    });
    return c.json(result);
  } catch (err) {
    return handleSessionError(
      c as unknown as { json: (data: unknown, status?: number) => Response },
      err
    );
  }
});

sessionRoutes.post("/sessions/:id/text/followup", async (c) => {
  const sessionId = c.req.param("id");
  if (!z.string().uuid().safeParse(sessionId).success) {
    return c.json({ error: "Invalid session ID format." }, 400);
  }

  let rawBody: unknown = {};
  try {
    rawBody = await c.req.json();
  } catch {
    return c.json({ error: "Invalid JSON body." }, 400);
  }

  const parsed = textFollowUpBodySchema.safeParse(rawBody);
  if (!parsed.success) {
    return c.json({ error: "กรุณาพิมพ์คำถามเพิ่มเติมไม่เกิน 300 ตัวอักษร" }, 400);
  }

  try {
    const lineUserId = c.get("lineUserId");
    const result = await askTextTarotFollowUp(
      sessionId,
      lineUserId,
      parsed.data.message
    );
    return c.json(result);
  } catch (err) {
    return handleSessionError(
      c as unknown as { json: (data: unknown, status?: number) => Response },
      err
    );
  }
});

async function parsePalmAnalyzeRequest(c: {
  req: {
    header: (name: string) => string | undefined;
    formData: () => Promise<FormData>;
    json: () => Promise<unknown>;
  };
  json: (data: unknown, status?: number) => Response;
}): Promise<{ ok: true; data: AnalyzePalmParams } | { ok: false; response: Response }> {
  const contentType = (c.req.header("content-type") ?? "").toLowerCase();

  if (contentType.includes("multipart/form-data")) {
    let formData: FormData;
    try {
      formData = await c.req.formData();
    } catch {
      return { ok: false, response: c.json({ error: "Invalid multipart form data." }, 400) };
    }

    const rawHandSide = formData.get("handSide");
    const handSideParsed = z
      .enum(["right", "left"])
      .default("right")
      .safeParse(typeof rawHandSide === "string" && rawHandSide ? rawHandSide : undefined);
    if (!handSideParsed.success) {
      return { ok: false, response: c.json({ error: "ข้อมูลข้างมือไม่ถูกต้อง" }, 400) };
    }

    const rawFocus = formData.get("focusTopic");
    const focusParsed = z
      .string()
      .trim()
      .max(200)
      .optional()
      .safeParse(typeof rawFocus === "string" && rawFocus.trim() ? rawFocus : undefined);
    if (!focusParsed.success) {
      return { ok: false, response: c.json({ error: "หัวข้อที่โฟกัสยาวเกินกำหนด" }, 400) };
    }

    const landmarksCheck = parseOptionalJsonField(
      formData.get("landmarks"),
      palmLandmarksSchema
    );
    const tracedLinesCheck = parseOptionalJsonField(
      formData.get("tracedLines"),
      palmTracedLinesSchema
    );
    if (!landmarksCheck.ok || !tracedLinesCheck.ok) {
      return { ok: false, response: c.json({ error: "ข้อมูลพิกัดเส้นลายมือไม่ถูกต้อง" }, 400) };
    }

    const imageEntry =
      formData.get("image") ?? formData.get("file") ?? formData.get("photo");
    const base64Entry = formData.get("imageBase64");
    const creaseMapEntry = formData.get("creaseMapImage");
    const creaseMapBase64Entry = formData.get("creaseMapImageBase64");
    const annotatedEntry = formData.get("annotatedImage");
    const annotatedBase64Entry = formData.get("annotatedImageBase64");

    let creaseMapImageBuffer: Buffer | undefined;
    let creaseMapImageBase64: string | undefined;
    if (
      creaseMapEntry &&
      typeof creaseMapEntry !== "string" &&
      typeof (creaseMapEntry as Blob).arrayBuffer === "function"
    ) {
      const buf = Buffer.from(await (creaseMapEntry as Blob).arrayBuffer());
      if (buf.length > 0 && buf.length <= 2 * 1024 * 1024) {
        creaseMapImageBuffer = buf;
      }
    } else if (
      typeof creaseMapBase64Entry === "string" &&
      creaseMapBase64Entry.trim().length >= 16 &&
      creaseMapBase64Entry.length <= 1_800_000
    ) {
      creaseMapImageBase64 = creaseMapBase64Entry;
    }

    let annotatedImageBuffer: Buffer | undefined;
    let annotatedImageBase64: string | undefined;
    if (
      annotatedEntry &&
      typeof annotatedEntry !== "string" &&
      typeof (annotatedEntry as Blob).arrayBuffer === "function"
    ) {
      const buf = Buffer.from(await (annotatedEntry as Blob).arrayBuffer());
      if (buf.length > 0) {
        annotatedImageBuffer = buf;
      }
    } else if (
      typeof annotatedBase64Entry === "string" &&
      annotatedBase64Entry.trim().length >= 16
    ) {
      annotatedImageBase64 = annotatedBase64Entry;
    }

    if (
      imageEntry &&
      typeof imageEntry !== "string" &&
      typeof (imageEntry as Blob).arrayBuffer === "function"
    ) {
      const blob = imageEntry as Blob;
      const imageBuffer = Buffer.from(await blob.arrayBuffer());
      const rawMime = formData.get("mimeType");
      const declaredMime =
        normalizeDeclaredMime(typeof rawMime === "string" ? rawMime : null) ??
        normalizeDeclaredMime(blob.type);

      return {
        ok: true,
        data: {
          imageBuffer,
          mimeType: declaredMime,
          creaseMapImageBuffer,
          creaseMapImageBase64,
          annotatedImageBuffer,
          annotatedImageBase64,
          handSide: handSideParsed.data,
          focusTopic: focusParsed.data,
          landmarks: landmarksCheck.value,
          tracedLines: tracedLinesCheck.value
        }
      };
    }

    if (typeof base64Entry === "string" && base64Entry.trim().length >= 16) {
      const rawMime = formData.get("mimeType");
      return {
        ok: true,
        data: {
          imageBase64: base64Entry,
          mimeType: normalizeDeclaredMime(typeof rawMime === "string" ? rawMime : null),
          creaseMapImageBuffer,
          creaseMapImageBase64,
          annotatedImageBuffer,
          annotatedImageBase64,
          handSide: handSideParsed.data,
          focusTopic: focusParsed.data,
          landmarks: landmarksCheck.value,
          tracedLines: tracedLinesCheck.value
        }
      };
    }

    return { ok: false, response: c.json({ error: "ไม่พบไฟล์รูปภาพฝ่ามือในคำขอ" }, 400) };
  }

  let rawBody: unknown = {};
  try {
    rawBody = await c.req.json();
  } catch {
    return { ok: false, response: c.json({ error: "Invalid JSON body." }, 400) };
  }

  const parsed = palmAnalyzeBodySchema.safeParse(rawBody);
  if (!parsed.success) {
    return { ok: false, response: c.json({ error: "ข้อมูลภาพฝ่ามือไม่ถูกต้อง" }, 400) };
  }
  return { ok: true, data: parsed.data };
}

sessionRoutes.post("/sessions/palm/analyze", async (c) => {
  const parsedReq = await parsePalmAnalyzeRequest(
    c as unknown as Parameters<typeof parsePalmAnalyzeRequest>[0]
  );
  if (!parsedReq.ok) {
    return parsedReq.response;
  }

  try {
    const lineUserId = c.get("lineUserId");
    const result = await analyzePalmAndCreateSession(lineUserId, parsedReq.data);
    void processPostSession(result.sessionId, { skipLinePush: true }).catch((postErr) => {
      console.error(
        `[Sessions] Background palm post-session error for ${result.sessionId}:`,
        postErr
      );
    });
    return c.json(result);
  } catch (err) {
    return handleSessionError(
      c as unknown as { json: (data: unknown, status?: number) => Response },
      err
    );
  }
});

sessionRoutes.post("/sessions/:id/palm/analyze", async (c) => {
  const sessionId = c.req.param("id");
  if (!z.string().uuid().safeParse(sessionId).success) {
    return c.json({ error: "Invalid session ID format." }, 400);
  }

  const parsedReq = await parsePalmAnalyzeRequest(
    c as unknown as Parameters<typeof parsePalmAnalyzeRequest>[0]
  );
  if (!parsedReq.ok) {
    return parsedReq.response;
  }

  try {
    const lineUserId = c.get("lineUserId");
    const result = await analyzePalmForExistingVoiceSession(
      sessionId,
      lineUserId,
      parsedReq.data
    );
    return c.json(result);
  } catch (err) {
    return handleSessionError(
      c as unknown as { json: (data: unknown, status?: number) => Response },
      err
    );
  }
});

sessionRoutes.post("/sessions/:id/palm/followup", async (c) => {
  const sessionId = c.req.param("id");
  if (!z.string().uuid().safeParse(sessionId).success) {
    return c.json({ error: "Invalid session ID format." }, 400);
  }

  let rawBody: unknown = {};
  try {
    rawBody = await c.req.json();
  } catch {
    return c.json({ error: "Invalid JSON body." }, 400);
  }

  const parsed = palmFollowUpBodySchema.safeParse(rawBody);
  if (!parsed.success) {
    return c.json({ error: "กรุณาพิมพ์คำถามเพิ่มเติมไม่เกิน 300 ตัวอักษร" }, 400);
  }

  try {
    const lineUserId = c.get("lineUserId");
    const result = await askPalmFollowUp(
      sessionId,
      lineUserId,
      parsed.data.message
    );
    return c.json(result);
  } catch (err) {
    return handleSessionError(
      c as unknown as { json: (data: unknown, status?: number) => Response },
      err
    );
  }
});

sessionRoutes.put("/sessions/:id/palm-image", async (c) => {
  const sessionId = c.req.param("id");
  if (!z.string().uuid().safeParse(sessionId).success) {
    return c.json({ error: "Invalid session ID format." }, 400);
  }

  const contentType = (c.req.header("content-type") ?? "").toLowerCase();
  let imageBuffer: Buffer | null = null;

  try {
    if (contentType.includes("multipart/form-data")) {
      const formData = await c.req.formData();
      const entry = formData.get("annotatedImage");
      if (
        entry &&
        typeof entry !== "string" &&
        typeof (entry as Blob).arrayBuffer === "function"
      ) {
        imageBuffer = Buffer.from(await (entry as Blob).arrayBuffer());
      } else if (typeof entry === "string" && entry.trim().length > 0) {
        const clean = entry.trim().replace(/^data:image\/[^;]+;base64,/i, "").replace(/\s+/g, "");
        if (clean.length <= 900_000 && /^[A-Za-z0-9+/]+={0,2}$/.test(clean)) {
          imageBuffer = Buffer.from(clean, "base64");
        }
      }
    } else if (contentType.includes("image/jpeg")) {
      imageBuffer = Buffer.from(await c.req.raw.arrayBuffer());
    } else {
      const body = (await c.req.json().catch(() => null)) as {
        annotatedImageBase64?: unknown;
      } | null;
      if (typeof body?.annotatedImageBase64 === "string") {
        const clean = body.annotatedImageBase64
          .trim()
          .replace(/^data:image\/[^;]+;base64,/i, "")
          .replace(/\s+/g, "");
        if (clean.length > 0 && clean.length <= 900_000 && /^[A-Za-z0-9+/]+={0,2}$/.test(clean)) {
          imageBuffer = Buffer.from(clean, "base64");
        }
      }
    }
  } catch {
    return c.json({ error: "ไม่สามารถอ่านข้อมูลรูปภาพที่ส่งมาได้" }, 400);
  }

  if (!imageBuffer || imageBuffer.length === 0) {
    return c.json({ error: "ไม่พบข้อมูลรูปภาพ JPEG ในคำขอ" }, 400);
  }

  try {
    const lineUserId = c.get("lineUserId");
    const result = await replaceSessionPalmImage(sessionId, lineUserId, imageBuffer);
    return c.json({ ok: true, palmImageUrl: result.palmImageUrl });
  } catch (err) {
    return handleSessionError(
      c as unknown as { json: (data: unknown, status?: number) => Response },
      err
    );
  }
});

sessionRoutes.post("/sessions/:id/send-summary", async (c) => {
  const sessionId = c.req.param("id");
  if (!z.string().uuid().safeParse(sessionId).success) {
    return c.json({ error: "Invalid session ID format." }, 400);
  }

  try {
    const lineUserId = c.get("lineUserId");
    await assertSessionOwnership(sessionId, lineUserId);
    const result = await pushStoredSessionSummaryToLine(sessionId);
    logAppEvent(
      "sessions",
      "send_summary_route",
      {
        sent: result.sent,
        alreadySent: Boolean(result.alreadySent),
        reason: result.reason ?? null,
        lineError: result.lineError ?? null
      },
      {
        sessionId,
        userId: lineUserId,
        level: result.lineError ? "warn" : "info"
      }
    );
    return c.json({ ok: true, ...result });
  } catch (err) {
    return handleSessionError(
      c as unknown as { json: (data: unknown, status?: number) => Response },
      err
    );
  }
});

sessionRoutes.post("/sessions/:id/transcribe", async (c) => {
  const sessionId = c.req.param("id");
  if (!z.string().uuid().safeParse(sessionId).success) {
    return c.json({ error: "Invalid session ID format." }, 400);
  }

  let formData: FormData;
  try {
    formData = await c.req.formData();
  } catch {
    return c.json({ error: "Invalid multipart form data." }, 400);
  }

  const audioEntry = formData.get("audio") ?? formData.get("file");
  if (
    !audioEntry ||
    typeof audioEntry === "string" ||
    typeof (audioEntry as Blob).arrayBuffer !== "function"
  ) {
    return c.json({ error: "ไม่พบไฟล์เสียงในคำขอ" }, 400);
  }

  const buffer = Buffer.from(await (audioEntry as Blob).arrayBuffer());
  if (buffer.length === 0 || buffer.length > MAX_STT_AUDIO_BYTES) {
    return c.json({ error: "ขนาดไฟล์เสียงไม่ถูกต้อง" }, 400);
  }

  try {
    const lineUserId = c.get("lineUserId");
    const result = await transcribeThaiVoiceTurn(sessionId, lineUserId, buffer);
    return c.json({ text: result.text });
  } catch (err) {
    return handleSessionError(
      c as unknown as { json: (data: unknown, status?: number) => Response },
      err
    );
  }
});

sessionRoutes.get("/palm-images/:filename", async (c) => {
  const filename = c.req.param("filename");
  const buffer = await readPalmImageFile(filename);
  if (!buffer) {
    return c.json({ error: "Not found" }, 404);
  }
  return new Response(new Uint8Array(buffer), {
    status: 200,
    headers: {
      "Content-Type": "image/jpeg",
      "Cache-Control": "private, max-age=86400",
      "X-Content-Type-Options": "nosniff"
    }
  });
});

sessionRoutes.delete("/sessions/:id/palm/image", async (c) => {
  const sessionId = c.req.param("id");
  if (!z.string().uuid().safeParse(sessionId).success) {
    return c.json({ error: "Invalid session ID format." }, 400);
  }

  try {
    const lineUserId = c.get("lineUserId");
    await deleteSessionPalmImage(sessionId, lineUserId);
    return c.json({ ok: true });
  } catch (err) {
    return handleSessionError(
      c as unknown as { json: (data: unknown, status?: number) => Response },
      err
    );
  }
});
