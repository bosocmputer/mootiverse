import fs from "node:fs";
import path from "node:path";
import { Hono } from "hono";
import { z } from "zod";
import { isDbConfigured } from "../db/pool.js";
import { env, repoRoot } from "../env.js";
import {
  createVoiceSession,
  getAvailableProviders,
  VoiceConfigError,
  VoiceUpstreamError
} from "../services/voice-session.js";

const sessionBodySchema = z
  .object({
    provider: z.enum(["gemini", "openai"]).optional(),
    inputMode: z.enum(["ptt", "handsfree"]).optional()
  })
  .optional();

const debugLogBodySchema = z.object({
  sessionId: z.string().max(64).optional(),
  event: z.string().min(1).max(64),
  data: z.record(z.unknown()).optional()
});

const debugLogFile = path.join(repoRoot, "apps/api/logs/voice-debug.log");

export const voiceRoutes = new Hono();

voiceRoutes.get("/health", (c) => {
  return c.json({
    ok: true,
    service: "mutelive-api",
    dbConfigured: isDbConfigured(),
    lineConfigured: Boolean(
      env.LINE_CHANNEL_SECRET.trim() && env.LINE_CHANNEL_ACCESS_TOKEN.trim()
    ),
    timestamp: new Date().toISOString()
  });
});

voiceRoutes.get("/voice/providers", async (c) => {
  return c.json(await getAvailableProviders());
});

voiceRoutes.post("/voice/debug-log", async (c) => {
  let rawBody: unknown;
  try {
    rawBody = await c.req.json();
  } catch {
    return c.json({ error: "Invalid JSON body." }, 400);
  }

  const parsed = debugLogBodySchema.safeParse(rawBody);
  if (!parsed.success) {
    return c.json({ error: "Invalid debug log payload." }, 400);
  }

  const entry = {
    ts: new Date().toISOString(),
    sessionId: parsed.data.sessionId ?? null,
    event: parsed.data.event,
    data: parsed.data.data ?? {}
  };

  try {
    fs.mkdirSync(path.dirname(debugLogFile), { recursive: true });
    fs.appendFileSync(debugLogFile, `${JSON.stringify(entry)}\n`, "utf-8");
    return c.json({ ok: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return c.json({ error: `Failed to write debug log: ${message}` }, 500);
  }
});

voiceRoutes.get("/voice/debug-log", (c) => {
  if (!fs.existsSync(debugLogFile)) {
    return c.json({ entries: [] });
  }

  try {
    const lines = fs
      .readFileSync(debugLogFile, "utf-8")
      .split("\n")
      .filter((line) => line.trim().length > 0)
      .slice(-100);

    const entries = lines.map((line) => {
      try {
        return JSON.parse(line) as unknown;
      } catch {
        return { raw: line };
      }
    });
    return c.json({ entries });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return c.json({ error: `Failed to read debug log: ${message}` }, 500);
  }
});

voiceRoutes.post("/voice/session", async (c) => {
  let rawBody: unknown = undefined;
  try {
    const text = await c.req.text();
    if (text.trim().length > 0) {
      rawBody = JSON.parse(text);
    }
  } catch {
    return c.json({ error: "Invalid JSON request body." }, 400);
  }

  const parsed = sessionBodySchema.safeParse(rawBody);
  if (!parsed.success) {
    return c.json(
      { error: "Invalid provider parameter. Expected 'gemini' or 'openai'." },
      400
    );
  }

  try {
    const session = await createVoiceSession(
      parsed.data?.provider,
      parsed.data?.inputMode ?? "ptt"
    );
    return c.json(session);
  } catch (error) {
    if (error instanceof VoiceConfigError) {
      return c.json({ error: error.message }, 400);
    }
    if (error instanceof VoiceUpstreamError) {
      return c.json({ error: error.message }, 502);
    }
    const message = error instanceof Error ? error.message : "Unexpected server error";
    return c.json({ error: message }, 500);
  }
});
