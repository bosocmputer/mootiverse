import { Hono } from "hono";
import { z } from "zod";
import { isAdminLineUser } from "../env.js";
import { requireLiffAuth } from "../middleware/liff-auth.js";
import {
  getAdminOverview,
  getAdminUserMemoryDetail,
  resetUserDailyQuota,
  setUserBetaAllowed,
  updateAppSettings
} from "../services/admin.js";
import {
  pruneCompanionChatLogs,
  pruneOldChatLogs
} from "../services/memory.js";
import {
  compactUserMemory,
  runMemoryCompactionBatch
} from "../services/memory-compactor.js";
import { cleanupExpiredPalmImages } from "../services/palm-storage.js";
import { sendDailyHoroscopeToUser } from "../services/retention.js";
import {
  ALLOWED_GEMINI_VOICES,
  GEMINI_VOICE_OPTIONS,
  generateVoicePreviewWav
} from "../services/voice-session.js";

const updateSettingsSchema = z
  .object({
    auto_allow_new_users: z.boolean().optional(),
    daily_chat_limit: z.number().int().min(1).max(500).optional(),
    daily_session_limit: z.number().int().min(1).max(50).optional(),
    global_daily_session_limit: z.number().int().min(1).max(1000).optional(),
    max_session_seconds: z.number().int().min(30).max(1200).optional(),
    companion_max_session_seconds: z.number().int().min(60).max(900).optional(),
    gemini_voice: z
      .enum(["Sulafat", "Despina", "Vindemiatrix", "Kore", "Leda", "Aoede"])
      .optional(),
    companion_voice: z
      .enum(["Sulafat", "Despina", "Vindemiatrix", "Kore", "Leda", "Aoede"])
      .optional(),
    enable_affective_dialog: z.boolean().optional(),
    enable_daily_horoscope_push: z.boolean().optional(),
    enable_followup_push: z.boolean().optional(),
    enable_birthday_push: z.boolean().optional(),
    enable_memory_compaction: z.boolean().optional(),
    enable_feedback_learning: z.boolean().optional()
  })
  .refine((v) => Object.keys(v).length > 0, {
    message: "At least one setting field must be provided."
  });

const updateBetaSchema = z.object({
  allowed: z.boolean()
});

export const adminRoutes = new Hono<{
  Variables: {
    lineUserId: string;
    lineUserName: string;
  };
}>();

adminRoutes.use("/admin/*", requireLiffAuth, async (c, next) => {
  const lineUserId = c.get("lineUserId");
  if (!isAdminLineUser(lineUserId)) {
    return c.json({ error: "Admin access required." }, 403);
  }
  await next();
});

adminRoutes.get("/admin/overview", async (c) => {
  try {
    const overview = await getAdminOverview();
    return c.json({
      ...overview,
      voiceOptions: GEMINI_VOICE_OPTIONS
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return c.json({ error: `Failed to load admin overview: ${msg}` }, 500);
  }
});

adminRoutes.patch("/admin/settings", async (c) => {
  let rawBody: unknown = {};
  try {
    rawBody = await c.req.json();
  } catch {
    return c.json({ error: "Invalid JSON body." }, 400);
  }

  const parsed = updateSettingsSchema.safeParse(rawBody);
  if (!parsed.success) {
    return c.json({ error: "Invalid settings payload." }, 400);
  }

  try {
    const settings = await updateAppSettings(parsed.data);
    return c.json({ ok: true, settings });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return c.json({ error: `Failed to update settings: ${msg}` }, 500);
  }
});

adminRoutes.patch("/admin/users/:lineUserId/beta", async (c) => {
  const targetUserId = c.req.param("lineUserId").trim();
  if (!targetUserId) {
    return c.json({ error: "Missing lineUserId." }, 400);
  }

  let rawBody: unknown = {};
  try {
    rawBody = await c.req.json();
  } catch {
    return c.json({ error: "Invalid JSON body." }, 400);
  }

  const parsed = updateBetaSchema.safeParse(rawBody);
  if (!parsed.success) {
    return c.json({ error: "Invalid beta toggle payload." }, 400);
  }

  try {
    const updated = await setUserBetaAllowed(targetUserId, parsed.data.allowed);
    if (!updated) {
      return c.json({ error: "User not found." }, 404);
    }
    return c.json({ ok: true, lineUserId: targetUserId, allowed: parsed.data.allowed });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return c.json({ error: `Failed to update user beta status: ${msg}` }, 500);
  }
});

adminRoutes.post("/admin/users/:lineUserId/reset-quota", async (c) => {
  const targetUserId = c.req.param("lineUserId").trim();
  if (!targetUserId) {
    return c.json({ error: "Missing lineUserId." }, 400);
  }

  try {
    const quotaResetAt = await resetUserDailyQuota(targetUserId);
    if (!quotaResetAt) {
      return c.json({ error: "User not found." }, 404);
    }
    return c.json({ ok: true, lineUserId: targetUserId, quotaResetAt });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return c.json({ error: `Failed to reset user quota: ${msg}` }, 500);
  }
});

adminRoutes.post("/admin/retention/test-daily", async (c) => {
  try {
    await sendDailyHoroscopeToUser(c.get("lineUserId"), { forcePicker: true });
    return c.json({ ok: true });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return c.json({ error: `ส่งการ์ดทดสอบเข้า LINE ไม่สำเร็จ: ${msg}` }, 500);
  }
});

adminRoutes.get("/admin/voice-preview", async (c) => {
  const voice = (c.req.query("voice") ?? "").trim();
  if (!ALLOWED_GEMINI_VOICES.has(voice)) {
    return c.json({ error: "Invalid voice name." }, 400);
  }

  try {
    const wav = await generateVoicePreviewWav(voice);
    return new Response(new Uint8Array(wav), {
      status: 200,
      headers: {
        "Content-Type": "audio/wav",
        "Cache-Control": "private, max-age=86400"
      }
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return c.json({ error: `สร้างตัวอย่างเสียงไม่สำเร็จ: ${msg}` }, 500);
  }
});

adminRoutes.post("/admin/palm-images/cleanup", async (c) => {
  try {
    const result = await cleanupExpiredPalmImages(30);
    return c.json({
      ok: true,
      ...result
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return c.json({ error: `ล้างรูปลายมือที่หมดอายุไม่สำเร็จ: ${msg}` }, 500);
  }
});

adminRoutes.post("/admin/memory/compact", async (c) => {
  try {
    const result = await runMemoryCompactionBatch(10);
    return c.json({
      ok: true,
      ...result
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return c.json({ error: `ย่อยความจำระบบไม่สำเร็จ: ${msg}` }, 500);
  }
});

adminRoutes.get("/admin/users/:lineUserId/memory", async (c) => {
  const targetUserId = c.req.param("lineUserId").trim();
  if (!targetUserId) {
    return c.json({ error: "Missing lineUserId." }, 400);
  }

  try {
    const detail = await getAdminUserMemoryDetail(targetUserId);
    if (!detail) {
      return c.json({ error: "User not found." }, 404);
    }
    return c.json(detail);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return c.json({ error: `โหลดความจำผู้ใช้ไม่สำเร็จ: ${msg}` }, 500);
  }
});

adminRoutes.post("/admin/users/:lineUserId/memory/compact", async (c) => {
  const targetUserId = c.req.param("lineUserId").trim();
  if (!targetUserId) {
    return c.json({ error: "Missing lineUserId." }, 400);
  }

  try {
    const result = await compactUserMemory(targetUserId, { force: true });
    if (result.reason === "not_found") {
      return c.json({ error: "User not found." }, 404);
    }
    return c.json({
      ok: true,
      ...result
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return c.json({ error: `ย่อยความจำผู้ใช้ไม่สำเร็จ: ${msg}` }, 500);
  }
});

adminRoutes.post("/admin/memory/prune-logs", async (c) => {
  try {
    const deletedCount = await pruneOldChatLogs(180, 20);
    return c.json({
      ok: true,
      deletedCount
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return c.json({ error: `ล้างประวัติแชตเก่าไม่สำเร็จ: ${msg}` }, 500);
  }
});

adminRoutes.post("/admin/companion/prune-logs", async (c) => {
  try {
    const deletedCount = await pruneCompanionChatLogs(30);
    return c.json({
      ok: true,
      deletedCount,
      retentionDays: 30
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return c.json({ error: `ล้างแชตมุมพักใจไม่สำเร็จ: ${msg}` }, 500);
  }
});
