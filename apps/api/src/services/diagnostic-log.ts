import fs from "node:fs";
import path from "node:path";
import { repoRoot } from "../env.js";

export type DiagnosticLogLevel = "info" | "warn" | "error";

const APP_EVENTS_LOG_FILE = path.join(repoRoot, "apps/api/logs/app-events.jsonl");

export function maskUserId(userId?: string | null): string | null {
  const clean = userId?.trim();
  if (!clean) return null;
  if (clean.length <= 6) return `...${clean}`;
  return `...${clean.slice(-6)}`;
}

/**
 * Appends a structured JSONL diagnostic event to `apps/api/logs/app-events.jsonl`
 * with masked user identifiers so operational issues can be traced quickly without
 * risking crashes or leaking PII/secrets.
 */
export function logAppEvent(
  scope: string,
  event: string,
  data: Record<string, unknown> = {},
  opts?: {
    sessionId?: string | null;
    userId?: string | null;
    level?: DiagnosticLogLevel;
  }
): void {
  const level: DiagnosticLogLevel = opts?.level ?? "info";
  const record = {
    ts: new Date().toISOString(),
    level,
    scope,
    event,
    sessionId: opts?.sessionId ?? null,
    userSuffix: maskUserId(opts?.userId),
    data
  };

  if (level === "error") {
    console.error(`[${scope}] ${event}`, JSON.stringify(record.data));
  } else if (level === "warn") {
    console.warn(`[${scope}] ${event}`, JSON.stringify(record.data));
  }

  try {
    fs.mkdirSync(path.dirname(APP_EVENTS_LOG_FILE), { recursive: true });
    fs.appendFileSync(APP_EVENTS_LOG_FILE, `${JSON.stringify(record)}\n`, "utf-8");
  } catch {
    // Logging must never disrupt runtime request handling
  }
}
