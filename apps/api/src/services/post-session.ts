import { GoogleGenAI, ThinkingLevel } from "@google/genai";
import { getPool } from "../db/pool.js";
import { env } from "../env.js";
import { logAppEvent } from "./diagnostic-log.js";
import {
  buildSessionSummaryFlexMessage,
  type LineFlexMessage,
  pushLineMessages,
  type SessionSummaryFlexCard,
  type SessionSummaryPalmLine
} from "./line.js";
import {
  type ExtractedMemory,
  getBangkokDateIso,
  incrementSessionsSinceCompaction,
  mergeUserMemory
} from "./memory.js";
import { resolveTellerDisplay } from "./tellers.js";

interface PalmAnalysisLineRow {
  id?: unknown;
  nameTh?: unknown;
  color?: unknown;
  visible?: unknown;
  traitSummary?: unknown;
  interpretation?: unknown;
}

interface PalmAnalysisRow {
  handSide?: unknown;
  focusTopic?: unknown;
  headline?: unknown;
  overview?: unknown;
  caution?: unknown;
  advice?: unknown;
  handSummary?: unknown;
  palmImageUrl?: unknown;
  lines?: unknown;
}

interface PostSessionDbRow {
  id: string;
  user_id: string;
  parent_session_id: string | null;
  fortune_teller_id: string | null;
  reading_type: string | null;
  palm_analysis: PalmAnalysisRow | null;
  status: string;
  transcript: unknown;
  cards_drawn: unknown;
  ai_summary: string | null;
  summary_sent_at: string | null;
  duration_seconds: number | null;
  nickname: string | null;
  birth_date: string | null;
  profile_summary: Record<string, unknown> | null;
  memory_opt_out: boolean;
}

interface ParsedTranscriptItem {
  role: string;
  text: string;
}

interface PostSessionAiPayload {
  headline?: string;
  summary?: string;
  caution?: string;
  advice?: string;
  memory_updates?: ExtractedMemory;
}

export interface PostSessionOptions {
  skipLinePush?: boolean;
}

export interface PostSessionResult {
  processed: boolean;
  reason?: "not_found" | "already_processed" | "empty_session" | "missing_api_key";
  headline?: string;
  summary?: string;
  caution?: string;
  advice?: string;
  memoryUpdated?: boolean;
  lineSent?: boolean;
  lineError?: string;
  flexMessage?: LineFlexMessage;
}

export interface SweepStaleSessionsResult {
  sweptCount: number;
  sessionIds: string[];
}

const SYSTEM_MARKER_RE = /\[(?:ระบบ|เริ่มสนทนา)[^\]]*\]\s*/gu;
const inFlightPostSessions = new Map<string, Promise<PostSessionResult>>();

function parseStoredSummaryText(raw: string | null): {
  headline: string;
  summary: string;
  caution: string;
  advice: string;
} {
  if (!raw || !raw.trim()) {
    return { headline: "", summary: "", caution: "", advice: "" };
  }
  let headline = "";
  let caution = "";
  let advice = "";
  const overviewLines: string[] = [];
  for (const line of raw.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    if (trimmed.startsWith("หัวข้อ:") && !headline) {
      headline = trimmed.slice("หัวข้อ:".length).trim();
      continue;
    }
    if (trimmed.startsWith("สิ่งที่ควรระวัง:") && !caution) {
      caution = trimmed.slice("สิ่งที่ควรระวัง:".length).trim();
      continue;
    }
    if (trimmed.startsWith("คำแนะนำ:") && !advice) {
      advice = trimmed.slice("คำแนะนำ:".length).trim();
      continue;
    }
    overviewLines.push(trimmed);
  }
  return {
    headline,
    summary: overviewLines.join("\n") || raw.trim(),
    caution,
    advice
  };
}

function normalizeTranscript(raw: unknown): ParsedTranscriptItem[] {
  if (!Array.isArray(raw)) return [];
  const items: ParsedTranscriptItem[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const obj = item as Record<string, unknown>;
    const rawText = typeof obj.text === "string" ? obj.text : "";
    const text = rawText.replace(SYSTEM_MARKER_RE, "").trim();
    if (!text) continue;
    const role = obj.role === "assistant" ? "assistant" : "user";
    items.push({ role, text });
  }
  return items;
}

function normalizeDrawnCards(raw: unknown): {
  spreadName: string;
  cards: SessionSummaryFlexCard[];
} {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return { spreadName: "", cards: [] };
  }
  const obj = raw as Record<string, unknown>;
  const spreadName =
    typeof obj.spreadName === "string" ? obj.spreadName.trim() : "";
  const rawCards = Array.isArray(obj.cards) ? obj.cards : [];
  const cards: SessionSummaryFlexCard[] = [];
  for (const entry of rawCards) {
    if (!entry || typeof entry !== "object") continue;
    const card = entry as Record<string, unknown>;
    cards.push({
      positionLabel:
        typeof card.positionLabel === "string" ? card.positionLabel : undefined,
      nameTh: typeof card.nameTh === "string" ? card.nameTh : undefined,
      nameEn: typeof card.nameEn === "string" ? card.nameEn : undefined,
      orientation:
        card.orientation === "reversed"
          ? "reversed"
          : card.orientation === "upright"
            ? "upright"
            : undefined,
      orientationLabel:
        typeof card.orientationLabel === "string"
          ? card.orientationLabel
          : undefined,
      imageFilename:
        typeof card.imageFilename === "string" ? card.imageFilename : undefined,
      keywords: Array.isArray(card.keywords)
        ? card.keywords
            .filter((k): k is string => typeof k === "string" && k.trim().length > 0)
            .slice(0, 3)
        : undefined
    });
  }
  return { spreadName, cards };
}

function formatCardsForPrompt(
  spreadName: string,
  cards: SessionSummaryFlexCard[]
): string {
  if (cards.length === 0) return "ยังไม่ได้เปิดไพ่";
  const lines = cards.map((c, idx) => {
    const pos = c.positionLabel || `ใบที่ ${idx + 1}`;
    const name = c.nameTh || c.nameEn || "ไม่ทราบชื่อไพ่";
    const orientation = c.orientationLabel ? ` (${c.orientationLabel})` : "";
    return `- ${pos}: ${name}${orientation}`;
  });
  return spreadName ? `รูปแบบไพ่: ${spreadName}\n${lines.join("\n")}` : lines.join("\n");
}

/**
 * Generates an AI session summary, extracts user memory updates, and sends
 * a LINE Flex summary card once per non-empty session.
 */
export async function processPostSession(
  sessionId: string,
  options: PostSessionOptions = {}
): Promise<PostSessionResult> {
  const existingPromise = inFlightPostSessions.get(sessionId);
  if (existingPromise) {
    return existingPromise;
  }
  const job = processPostSessionInternal(sessionId, options).finally(() => {
    inFlightPostSessions.delete(sessionId);
  });
  inFlightPostSessions.set(sessionId, job);
  return job;
}

function extractPalmSummaryFields(palmAnalysis: PalmAnalysisRow): {
  headline: string;
  overview: string;
  caution: string;
  advice: string;
  spreadName: string;
  palmImageUrl: string | null;
  palmLines: SessionSummaryPalmLine[];
} {
  const headline =
    typeof palmAnalysis.headline === "string" && palmAnalysis.headline.trim().length > 0
      ? palmAnalysis.headline.trim().slice(0, 80)
      : "ผลสแกนดูลายมือ";
  const overview =
    typeof palmAnalysis.overview === "string" && palmAnalysis.overview.trim().length > 0
      ? palmAnalysis.overview.trim()
      : typeof palmAnalysis.handSummary === "string" && palmAnalysis.handSummary.trim().length > 0
        ? palmAnalysis.handSummary.trim()
        : "หมอดูคำออยวิเคราะห์ลายมือครบทุกเส้นสำคัญบนฝ่ามือเรียบร้อยแล้วนะคะ";
  const caution =
    typeof palmAnalysis.caution === "string" ? palmAnalysis.caution.trim() : "";
  const advice =
    typeof palmAnalysis.advice === "string" ? palmAnalysis.advice.trim() : "";
  const palmImageUrl =
    typeof palmAnalysis.palmImageUrl === "string" && palmAnalysis.palmImageUrl.trim().length > 0
      ? palmAnalysis.palmImageUrl.trim()
      : null;

  const handLabel =
    palmAnalysis.handSide === "left"
      ? "หัตถศาสตร์ · มือซ้าย"
      : palmAnalysis.handSide === "right"
        ? "หัตถศาสตร์ · มือขวา"
        : "หัตถศาสตร์ · ดูลายมือ";
  const focusTopic =
    typeof palmAnalysis.focusTopic === "string" ? palmAnalysis.focusTopic.trim() : "";
  const spreadName = focusTopic ? `${handLabel} · ${focusTopic}` : handLabel;

  const rawLines = Array.isArray(palmAnalysis.lines) ? palmAnalysis.lines : [];
  const visibleLines: SessionSummaryPalmLine[] = [];
  const hiddenLines: SessionSummaryPalmLine[] = [];
  for (const entry of rawLines) {
    if (!entry || typeof entry !== "object") continue;
    const line = entry as PalmAnalysisLineRow;
    const id = typeof line.id === "string" ? line.id.trim() : undefined;
    const nameTh = typeof line.nameTh === "string" ? line.nameTh.trim() : "";
    const color = typeof line.color === "string" ? line.color.trim() : undefined;
    const traitSummary =
      typeof line.traitSummary === "string" && line.traitSummary.trim().length > 0
        ? line.traitSummary.trim()
        : typeof line.interpretation === "string"
          ? line.interpretation.trim()
          : "";
    if (nameTh && traitSummary) {
      if (line.visible === false) {
        hiddenLines.push({ id, nameTh, color, visible: false, traitSummary });
      } else {
        visibleLines.push({ id, nameTh, color, visible: true, traitSummary });
      }
    }
  }
  const palmLines: SessionSummaryPalmLine[] = [...visibleLines, ...hiddenLines].slice(0, 6);

  return { headline, overview, caution, advice, spreadName, palmImageUrl, palmLines };
}

async function claimSummarySendSlot(sessionId: string): Promise<boolean> {
  const pool = getPool();
  const claimRes = await pool.query<{ id: string }>(
    `update public.sessions
     set summary_sent_at = now()
     where id = $1::uuid
       and summary_sent_at is null
     returning id::text as id`,
    [sessionId]
  );
  return (claimRes.rowCount ?? 0) > 0;
}

async function hasContinuationChild(sessionId: string): Promise<boolean> {
  const pool = getPool();
  const res = await pool.query<{ exists_flag: boolean }>(
    `select exists(
       select 1 from public.sessions where parent_session_id = $1::uuid
     ) as exists_flag`,
    [sessionId]
  );
  return Boolean(res.rows[0]?.exists_flag);
}

async function releaseSummarySendSlot(sessionId: string): Promise<void> {
  const pool = getPool();
  await pool
    .query(
      `update public.sessions
       set summary_sent_at = null
       where id = $1::uuid`,
      [sessionId]
    )
    .catch(() => {});
}

async function pushSessionSummaryOnce(
  sessionId: string,
  lineUserId: string,
  flexMessage: LineFlexMessage,
  logLabel: string
): Promise<{ lineSent: boolean; lineError?: string }> {
  const claimed = await claimSummarySendSlot(sessionId);
  if (!claimed) {
    return { lineSent: false };
  }

  const pushRes = await pushLineMessages(lineUserId, [flexMessage]);
  if (pushRes.sent) {
    return { lineSent: true };
  }

  await releaseSummarySendSlot(sessionId);
  if (pushRes.error) {
    console.warn(
      `[PostSession] LINE ${logLabel} push skipped/failed for session ${sessionId}: ${pushRes.error}`
    );
  }
  return { lineSent: false, lineError: pushRes.error };
}

/**
 * Sends a deferred LINE Flex summary card for a session once (idempotent via summary_sent_at).
 * Rebuilds the Flex payload from stored DB analysis/summary without re-running Gemini,
 * or triggers full post-session generation if summary is not generated yet.
 */
export async function pushStoredSessionSummaryToLine(
  sessionId: string
): Promise<{
  sent: boolean;
  alreadySent?: boolean;
  reason?: string;
  lineError?: string;
}> {
  const pool = getPool();
  const res = await pool.query<PostSessionDbRow>(
    `select
       s.id::text as id,
       s.user_id,
       s.parent_session_id::text as parent_session_id,
       s.fortune_teller_id,
       s.reading_type,
       s.palm_analysis,
       s.status,
       s.transcript,
       s.cards_drawn,
       s.ai_summary,
       s.summary_sent_at::text as summary_sent_at,
       s.duration_seconds,
       u.nickname,
       u.birth_date::text as birth_date,
       u.profile_summary,
       coalesce(u.memory_opt_out, false) as memory_opt_out
     from public.sessions s
     join public.users u on u.line_user_id = s.user_id
     where s.id = $1::uuid`,
    [sessionId]
  );

  const row = res.rows[0];
  if (!row) {
    return { sent: false, reason: "not_found" };
  }
  if (row.summary_sent_at) {
    return { sent: false, alreadySent: true };
  }
  if (await hasContinuationChild(sessionId)) {
    logAppEvent(
      "post-session",
      "line_summary_push",
      { action: "skipped", reason: "superseded_by_continuation" },
      { sessionId, userId: row.user_id }
    );
    return { sent: false, reason: "superseded_by_continuation" };
  }

  if (
    row.reading_type === "palmistry" &&
    row.palm_analysis &&
    typeof row.palm_analysis === "object"
  ) {
    const tellerDisplay = await resolveTellerDisplay(
      row.fortune_teller_id,
      row.reading_type
    );
    const {
      headline,
      overview,
      caution,
      advice,
      spreadName,
      palmImageUrl,
      palmLines
    } = extractPalmSummaryFields(row.palm_analysis);

    const flexMessage = buildSessionSummaryFlexMessage({
      sessionId,
      readingType: "palmistry",
      headline,
      spreadName,
      summary: overview,
      caution: caution || undefined,
      advice,
      tellerName: tellerDisplay.name,
      tellerAvatarPath: tellerDisplay.avatarPath,
      palmLines,
      palmImageUrl,
      liffUrl: env.PUBLIC_LIFF_URL,
      assetBaseUrl: env.PUBLIC_APP_URL
    });

    const sendRes = await pushSessionSummaryOnce(
      sessionId,
      row.user_id,
      flexMessage,
      "palmistry"
    );
    logAppEvent(
      "post-session",
      "line_summary_push",
      {
        readingType: "palmistry",
        action: sendRes.lineSent ? "sent" : "failed",
        error: sendRes.lineError ?? null
      },
      {
        sessionId,
        userId: row.user_id,
        level: sendRes.lineError ? "warn" : "info"
      }
    );
    return { sent: sendRes.lineSent, lineError: sendRes.lineError };
  }

  if (row.ai_summary && row.ai_summary.trim().length > 0) {
    const tellerDisplay = await resolveTellerDisplay(
      row.fortune_teller_id,
      row.reading_type
    );
    const resolvedReadingType =
      row.reading_type?.trim() || tellerDisplay.discipline || "tarot";
    const isPalmWithoutAnalysis = resolvedReadingType === "palmistry";
    const existing = parseStoredSummaryText(row.ai_summary);
    const { spreadName, cards } = normalizeDrawnCards(row.cards_drawn);
    const transcript = normalizeTranscript(row.transcript);
    const userTurns = transcript.filter((item) => item.role === "user").length;

    if (cards.length === 0 && userTurns < 3 && !row.parent_session_id) {
      logAppEvent(
        "post-session",
        "line_summary_push",
        {
          readingType: resolvedReadingType,
          action: "skipped",
          reason: "below_threshold",
          userTurns
        },
        { sessionId, userId: row.user_id }
      );
      return { sent: false, reason: "below_threshold" };
    }

    const flexMessage = buildSessionSummaryFlexMessage({
      sessionId,
      readingType: resolvedReadingType,
      headline: existing.headline,
      spreadName: isPalmWithoutAnalysis ? "หัตถศาสตร์ · สนทนาเสียง" : spreadName,
      summary: existing.summary,
      caution: existing.caution || undefined,
      advice: existing.advice,
      tellerName: tellerDisplay.name,
      tellerAvatarPath: tellerDisplay.avatarPath,
      cards: isPalmWithoutAnalysis ? [] : cards,
      liffUrl: env.PUBLIC_LIFF_URL,
      assetBaseUrl: env.PUBLIC_APP_URL
    });

    const sendRes = await pushSessionSummaryOnce(
      sessionId,
      row.user_id,
      flexMessage,
      isPalmWithoutAnalysis ? "palmistry-voice-only" : resolvedReadingType
    );
    logAppEvent(
      "post-session",
      "line_summary_push",
      {
        readingType: resolvedReadingType,
        action: sendRes.lineSent ? "sent" : "failed",
        error: sendRes.lineError ?? null
      },
      {
        sessionId,
        userId: row.user_id,
        level: sendRes.lineError ? "warn" : "info"
      }
    );
    return { sent: sendRes.lineSent, lineError: sendRes.lineError };
  }

  const postRes = await processPostSession(sessionId, { skipLinePush: false });
  return {
    sent: Boolean(postRes.lineSent),
    reason: postRes.reason,
    lineError: postRes.lineError
  };
}

async function extractPalmistrySessionMemory(params: {
  palmAnalysis: PalmAnalysisRow;
  transcript: ParsedTranscriptItem[];
  nickname: string | null;
  birthDate: string | null;
  profileSummary: Record<string, unknown> | null;
}): Promise<ExtractedMemory | null> {
  const apiKey = env.GEMINI_API_KEY.trim();
  if (!apiKey) return null;

  const focusTopic =
    typeof params.palmAnalysis.focusTopic === "string"
      ? params.palmAnalysis.focusTopic.trim()
      : "";
  const userTranscriptLines = params.transcript
    .filter((item) => item.role === "user")
    .map((item) => item.text.trim())
    .filter(
      (text) =>
        text.length > 0 &&
        !/^ส่งภาพมือ(?:ขวา|ซ้าย)ให้คำออยดูลายมือ(?:\s*\(โฟกัส:[^)]*\))?$/u.test(text)
    )
    .slice(-10);

  if (userTranscriptLines.length === 0) {
    return null;
  }

  const todayBangkok = getBangkokDateIso();
  const prompt = [
    `สกัดเฉพาะข้อเท็จจริงชีวิตจริงที่ลูกดวงบอกเองในข้อความผู้ใช้เท่านั้น (วันที่ปัจจุบัน Asia/Bangkok: ${todayBangkok})`,
    "ห้ามเดา ห้ามแต่งเรื่อง ห้ามบันทึกคำทำนายของหมอดู (Prediction ≠ Fact) ห้ามเก็บข้อมูลวินิจฉัยโรคเชิงการแพทย์หรือเลขประจำตัว/รหัสผ่าน และห้ามบันทึกเรื่องใช้งานแอป/สแกนลายมือ/เปิดไพ่/ทดสอบระบบ",
    "หากผู้ใช้บอกวันเกิดเป็นปี พ.ศ. ให้แปลงเป็น ค.ศ. (พ.ศ. ลบ 543) ในรูปแบบ YYYY-MM-DD (ถ้าไม่ทราบรอบปีที่แน่ชัดให้ใส่ null)",
    "หากผู้ใช้เอ่ยถึงคนสำคัญ (ชื่อ/ความสัมพันธ์) ให้ใส่ใน key_people, หากระบุวันนัดสำคัญที่มีวันที่จริงชัดเจนให้ใส่ใน upcoming_events, หากบอกว่าเรื่องเก่าคลี่คลายแล้วให้ใส่ใน resolved_topics, หากสั่งให้ลืมเรื่องใดให้ใส่ใน forget_requests",
    `ความจำเดิมของลูกดวง: ${JSON.stringify({
      nickname: params.nickname,
      birth_date: params.birthDate,
      profile_summary: params.profileSummary ?? {}
    })}`,
    focusTopic ? `หัวข้อที่ผู้ใช้สนใจในรอบนี้: ${focusTopic}` : "",
    `ข้อความที่ผู้ใช้พูดหรือพิมพ์:\n${userTranscriptLines.join("\n")}`,
    "",
    "ตอบเป็น JSON เท่านั้น ตามโครงสร้างนี้:",
    JSON.stringify({
      has_updates: false,
      nickname: null,
      birth_date: null,
      facts: {
        "<เลือกใช้เฉพาะคีย์: current_concern | job | love | finance | health | family | interest | relationship | goal>":
          "<รายละเอียดภาษาไทยสั้นกระชับ>"
      },
      key_people: [{ name: "", relation: "", note: "" }],
      upcoming_events: [{ title: "", event_date: "YYYY-MM-DD", note: "" }],
      resolved_topics: [],
      forget_requests: []
    })
  ]
    .filter(Boolean)
    .join("\n");

  const ai = new GoogleGenAI({ apiKey });
  const thinkingConfig = env.GEMINI_TEXT_MODEL.includes("gemini-3")
    ? { thinkingLevel: ThinkingLevel.MINIMAL }
    : { thinkingBudget: 0 };

  const response = await ai.models.generateContent({
    model: env.GEMINI_TEXT_MODEL,
    contents: prompt,
    config: {
      responseMimeType: "application/json",
      temperature: 0.1,
      maxOutputTokens: 360,
      thinkingConfig
    }
  });

  const rawText = response.text?.trim();
  if (!rawText) return null;

  let parsed: ExtractedMemory;
  try {
    parsed = JSON.parse(rawText) as ExtractedMemory;
  } catch {
    return null;
  }

  if (!parsed || !parsed.has_updates) {
    return null;
  }

  return parsed;
}

async function processPostSessionInternal(
  sessionId: string,
  options: PostSessionOptions = {}
): Promise<PostSessionResult> {
  const pool = getPool();
  const res = await pool.query<PostSessionDbRow>(
    `select
       s.id::text as id,
       s.user_id,
       s.parent_session_id::text as parent_session_id,
       s.fortune_teller_id,
       s.reading_type,
       s.palm_analysis,
       s.status,
       s.transcript,
       s.cards_drawn,
       s.ai_summary,
       s.summary_sent_at::text as summary_sent_at,
       s.duration_seconds,
       u.nickname,
       u.birth_date::text as birth_date,
       u.profile_summary,
       coalesce(u.memory_opt_out, false) as memory_opt_out
     from public.sessions s
     join public.users u on u.line_user_id = s.user_id
     where s.id = $1::uuid`,
    [sessionId]
  );

  const row = res.rows[0];
  if (!row) {
    return { processed: false, reason: "not_found" };
  }

  if (row.summary_sent_at) {
    if (
      row.reading_type === "palmistry" &&
      row.palm_analysis &&
      typeof row.palm_analysis === "object"
    ) {
      const palm = extractPalmSummaryFields(row.palm_analysis);
      return {
        processed: false,
        reason: "already_processed",
        headline: palm.headline,
        summary: palm.overview || undefined,
        caution: palm.caution || undefined,
        advice: palm.advice || undefined
      };
    }
    const existing = parseStoredSummaryText(row.ai_summary);
    return {
      processed: false,
      reason: "already_processed",
      headline: existing.headline,
      summary: existing.summary || undefined,
      caution: existing.caution || undefined,
      advice: existing.advice || undefined
    };
  }

  if (
    row.reading_type === "palmistry" &&
    row.palm_analysis &&
    typeof row.palm_analysis === "object"
  ) {
    const tellerDisplay = await resolveTellerDisplay(
      row.fortune_teller_id,
      row.reading_type
    );
    const { headline, overview, caution, advice, spreadName, palmImageUrl, palmLines } =
      extractPalmSummaryFields(row.palm_analysis);

    if (!row.ai_summary || row.ai_summary.trim().length === 0) {
      const storedSummary = [
        headline ? `หัวข้อ: ${headline}` : "",
        overview,
        caution ? `สิ่งที่ควรระวัง: ${caution}` : "",
        advice ? `คำแนะนำ: ${advice}` : ""
      ]
        .filter((line) => line.length > 0)
        .join("\n");

      await pool.query(
        `update public.sessions
         set ai_summary = $2
         where id = $1::uuid
           and ai_summary is null`,
        [sessionId, storedSummary]
      );
    }

    const flexMessage = buildSessionSummaryFlexMessage({
      sessionId,
      readingType: "palmistry",
      headline,
      spreadName,
      summary: overview,
      caution: caution || undefined,
      advice,
      tellerName: tellerDisplay.name,
      tellerAvatarPath: tellerDisplay.avatarPath,
      palmLines,
      palmImageUrl,
      liffUrl: env.PUBLIC_LIFF_URL,
      assetBaseUrl: env.PUBLIC_APP_URL
    });

    let lineSent = false;
    let lineError: string | undefined;

    if (!options.skipLinePush) {
      const sendRes = await pushSessionSummaryOnce(
        sessionId,
        row.user_id,
        flexMessage,
        "palmistry"
      );
      lineSent = sendRes.lineSent;
      lineError = sendRes.lineError;
    }

    let memoryUpdated = false;
    if (!row.memory_opt_out) {
      try {
        const extracted = await extractPalmistrySessionMemory({
          palmAnalysis: row.palm_analysis,
          transcript: normalizeTranscript(row.transcript),
          nickname: row.nickname,
          birthDate: row.birth_date,
          profileSummary: row.profile_summary
        });
        if (extracted) {
          memoryUpdated = await mergeUserMemory(row.user_id, extracted);
        }
      } catch (memErr) {
        console.warn(
          `[PostSession] Palmistry memory extraction error for session ${sessionId}:`,
          memErr instanceof Error ? memErr.message : String(memErr)
        );
      }
      await incrementSessionsSinceCompaction(row.user_id).catch((err) => {
        console.warn(
          `[PostSession] Failed to increment compaction counter for ${row.user_id}:`,
          err instanceof Error ? err.message : String(err)
        );
      });
    }

    return {
      processed: true,
      headline,
      summary: overview,
      caution: caution || undefined,
      advice,
      memoryUpdated,
      lineSent,
      lineError,
      flexMessage
    };
  }

  if (row.ai_summary && row.ai_summary.trim().length > 0) {
    const existing = parseStoredSummaryText(row.ai_summary);
    return {
      processed: false,
      reason: "already_processed",
      headline: existing.headline,
      summary: existing.summary || undefined,
      caution: existing.caution || undefined,
      advice: existing.advice || undefined
    };
  }

  const transcript = normalizeTranscript(row.transcript);
  const { spreadName, cards } = normalizeDrawnCards(row.cards_drawn);

  const tellerDisplay = await resolveTellerDisplay(
    row.fortune_teller_id,
    row.reading_type
  );
  const resolvedReadingType =
    row.reading_type?.trim() || tellerDisplay.discipline || "tarot";
  const isPalmWithoutAnalysis = resolvedReadingType === "palmistry";
  const isCompanionSession = resolvedReadingType === "companion";
  const tellerLabel = tellerDisplay.name;
  const selfName = tellerDisplay.shortName;

  let effectiveTranscript = transcript;
  let mergedParentTurns = 0;
  if (isCompanionSession && row.parent_session_id) {
    const parentRes = await pool.query<{ transcript: unknown }>(
      `select transcript from public.sessions where id = $1::uuid`,
      [row.parent_session_id]
    );
    const parentTranscript = normalizeTranscript(parentRes.rows[0]?.transcript);
    if (parentTranscript.length > 0) {
      mergedParentTurns = parentTranscript.length;
      effectiveTranscript = [...parentTranscript, ...transcript];
    }
  }

  const assistantTurns = effectiveTranscript.filter(
    (item) => item.role === "assistant"
  ).length;
  const userTurns = effectiveTranscript.filter((item) => item.role === "user").length;
  const hasMeaningfulSession =
    cards.length > 0 ||
    (assistantTurns > 0 &&
      (row.duration_seconds === null ||
        row.duration_seconds >= 15 ||
        Boolean(isCompanionSession && row.parent_session_id)));

  if (!hasMeaningfulSession) {
    return { processed: false, reason: "empty_session" };
  }

  const apiKey = env.GEMINI_API_KEY.trim();
  if (!apiKey) {
    return { processed: false, reason: "missing_api_key" };
  }

  const transcriptText =
    effectiveTranscript.length > 0
      ? effectiveTranscript
          .slice(-45)
          .map((item) =>
            `${item.role === "assistant" ? tellerLabel : isCompanionSession ? "ผู้ฟัง" : "ลูกดวง"}: ${item.text}`
          )
          .join("\n")
      : "(ไม่มีข้อความสนทนา)";

  const todayBangkok = getBangkokDateIso();
  const prompt = (
    isCompanionSession
      ? [
          `ช่วยสรุปบทสนทนาจาก "มุมพักใจ (${tellerLabel})" ให้เป็นรูปธรรม อ่อนโยน และต่อยอดในรอบถัดไปได้จริง (ห้ามสรุปเชิงวินิจฉัยโรคหรือเก็บข้อมูลวิกฤตสุขภาพจิตตาม PDPA) (วันนี้ ${todayBangkok})`,
          `บทสนทนา:\n${transcriptText}`,
          "",
          "ตอบเป็น JSON เท่านั้น ตามโครงสร้างนี้:",
          JSON.stringify({
            headline:
              "หัวข้อสั้นๆ ตรงเรื่องจริงที่คุย เช่น 'ชั่งใจทางเลือกงานและภาระครอบครัว'",
            summary: `สรุปสถานการณ์จริง ประเด็นที่กำลังชั่งใจ ข้อจำกัดสำคัญ (เช่น การเงิน เวลา ครอบครัว) และมุมมองหรือทางเลือกที่ได้คลี่คลายร่วมกัน 2-3 ประโยคด้วยน้ำเสียงอบอุ่นสไตล์${tellerLabel} เพื่อช่วยต่อยอดในรอบถัดไปได้จริง (ไม่มีการดูดวง ไม่วินิจฉัยโรค)`,
            caution: "",
            advice:
              "ก้าวเล็กๆ ที่จับต้องได้และไม่เพิ่มภาระเงินหรือเวลา 1-2 ประโยคที่เชื่อมโยงตรงกับเรื่องที่คุยในสายนี้ (ห้ามเขียนคำปลอบกว้างๆ ซ้ำซากอย่าง 'พักผ่อนในมุมสงบ' หรือ 'ทำกิจกรรมเล็กๆ น้อยๆ' หากไม่ได้คุยเรื่องนั้นจริง)"
          }),
          "กติกา PDPA Sensitive-Data Guard: สามารถสรุปบริบทชีวิตจริงเรื่องงาน การเงิน เวลา ครอบครัว และทางเลือกที่ได้คิดร่วมกันได้ แต่ห้ามวินิจฉัยโรค ห้ามเก็บอาการซึมเศร้า/วิกฤตสุขภาพจิต/การใช้ยา/ความคิดทำร้ายตัวเอง ลงใน headline, summary หรือ advice เด็ดขาด และห้ามพูดเรื่องการดูดวงหรือไพ่",
          "กติกาความสะอาดของบันทึก: ห้ามกล่าวถึงปัญหาทางเทคนิค สัญญาณขัดข้อง เสียงขาด/แหบ หรือการทดสอบระบบลงใน headline, summary หรือ advice เด็ดขาด ให้สรุปเฉพาะเรื่องราวชีวิต ความรู้สึก และทางเลือกของผู้ใช้เท่านั้น"
        ]
      : isPalmWithoutAnalysis
      ? [
          `ช่วยสรุปบทสนทนาจากสายเสียงห้องดูลายมือของ '${tellerLabel}' (ยังไม่ได้สแกนภาพฝ่ามือในรอบนี้) และสกัดข้อมูลสำคัญของลูกดวงเพื่อจำไว้ในครั้งถัดไป (วันนี้ ${todayBangkok})`,
          `ความจำเดิมของลูกดวง: ${JSON.stringify({
            nickname: row.nickname,
            birth_date: row.birth_date,
            profile_summary: row.profile_summary ?? {}
          })}`,
          `บทสนทนา:\n${transcriptText}`,
          "",
          "ตอบเป็น JSON เท่านั้น ตามโครงสร้างนี้:",
          JSON.stringify({
            headline: "หัวข้อสรุปสั้นๆ 1 บรรทัดไม่เกิน 40 ตัวอักษร เช่น 'ปรึกษาเรื่องงาน เตรียมพร้อมสแกนลายมือ'",
            summary: `สรุปประเด็นที่คุยกัน 2-3 ประโยค ภาษาไทยสุภาพอบอุ่นสไตล์${tellerLabel} (ไม่ต้องขึ้นต้นด้วยคำว่า สวัสดี)`,
            caution:
              "สิ่งที่ควรระวังช่วงนี้ 1-2 ประโยคสั้นๆ ตามเรื่องที่ลูกดวงเล่า (เช่น การเดินทาง/การเงิน/อารมณ์/ความไม่ประมาท) หรือใส่ \"\" ถ้าไม่มีจุดเตือนเฉพาะ",
            advice:
              "คำแนะนำเชิงปฏิบัติหรือกำลังใจสั้นๆ 1-2 ประโยคที่สอดคล้องกับเรื่องที่ลูกดวงเล่า",
            memory_updates: {
              nickname: "ชื่อเล่นใหม่ถ้าเพิ่งรู้ ไม่งั้น null",
              birth_date: "YYYY-MM-DD (ค.ศ. ถ้าผู้ใช้บอกปี พ.ศ. ให้ลบ 543 เช่น 2538 -> 1995) ถ้าเพิ่งรู้วันเกิดจริง ไม่งั้น null",
              facts: {
                "<เลือกใช้เฉพาะคีย์: current_concern | job | love | finance | health | family | interest | relationship | goal>":
                  "<ข้อเท็จจริงสั้นกระชับที่ผู้ใช้พูดเอง (ถ้ามี)>"
              },
              key_people: [{ name: "", relation: "", note: "" }],
              upcoming_events: [{ title: "", event_date: "YYYY-MM-DD", note: "" }],
              resolved_topics: [],
              forget_requests: []
            }
          }),
          "กติกา: อย่าเดาวันเกิดหรือข้อเท็จจริงที่ไม่ได้พูด ห้ามบันทึกคำทำนายของหมอดูหรือข้อมูลการแพทย์อ่อนไหวลงใน facts/key_people/upcoming_events (แยก Fact ออกจาก Prediction ขาด) ห้ามแต่งเรื่องว่ามีการเปิดไพ่หรือวิเคราะห์เส้นลายมือหากยังไม่มีการสแกนฝ่ามือในบทสนทนา ถ้าไม่มีข้อมูลใหม่ให้ใส่ facts เป็น {} และ array ว่าง"
        ]
      : [
          `ช่วยสรุปผลการดูดวงจากเซสชันกับ '${tellerLabel}' และสกัดข้อมูลสำคัญของลูกดวงเพื่อจำไว้ในครั้งถัดไป (วันนี้ ${todayBangkok})`,
          `ความจำเดิมของลูกดวง: ${JSON.stringify({
            nickname: row.nickname,
            birth_date: row.birth_date,
            profile_summary: row.profile_summary ?? {}
          })}`,
          `ไพ่ที่เปิด:\n${formatCardsForPrompt(spreadName, cards)}`,
          `บทสนทนา:\n${transcriptText}`,
          "",
          "ตอบเป็น JSON เท่านั้น ตามโครงสร้างนี้:",
          JSON.stringify({
            headline: "หัวข้อสรุปสั้นๆ 1 บรรทัดไม่เกิน 40 ตัวอักษร เช่น 'เสน่ห์แรง โอกาสใหม่ใกล้เข้ามา'",
            summary: `สรุปคำทำนายและประเด็นหลัก 2-4 ประโยค ภาษาไทยอ่านง่ายสไตล์${tellerLabel}`,
            caution:
              "สิ่งที่ควรระวังช่วงนี้ 1-2 ประโยคสั้นๆ จากหน้าไพ่หรือเรื่องที่คุยอย่างตรงไปตรงมา (เช่น การเดินทาง/อุบัติเหตุเล็กน้อย/การเงินรั่วไหล/เอกสารสัญญา/อารมณ์คนรอบข้าง) หากไม่มีจุดเตือนเด่นให้แนะนำความไม่ประมาทอย่างสั้นกระชับ (ห้ามทักความตายหรือวินิจฉัยโรค)",
            advice:
              "คำแนะนำเชิงปฏิบัติ 1-2 ประโยคที่ทำตามได้จริง พร้อมทริคเสริมดวงหรือวิธีแก้เคล็ดที่สอดคล้องกับธาตุ/หน้าไพ่ที่เปิดได้ในรอบนี้ (ปรับให้หลากหลายเข้ากับเรื่องที่ดู ไม่ใช่ใช้คำเดิมซ้ำทุกรอบ)",
            memory_updates: {
              nickname: "ชื่อเล่นใหม่ถ้าเพิ่งรู้ ไม่งั้น null",
              birth_date: "YYYY-MM-DD (ค.ศ. ถ้าผู้ใช้บอกปี พ.ศ. ให้ลบ 543 เช่น 2538 -> 1995) ถ้าเพิ่งรู้วันเกิดจริง ไม่งั้น null",
              facts: {
                "<เลือกใช้เฉพาะคีย์: current_concern | job | love | finance | health | family | interest | relationship | goal>":
                  "<ข้อเท็จจริงสั้นกระชับที่ผู้ใช้พูดเอง (ถ้ามี)>"
              },
              key_people: [{ name: "", relation: "", note: "" }],
              upcoming_events: [{ title: "", event_date: "YYYY-MM-DD", note: "" }],
              resolved_topics: [],
              forget_requests: [],
              new_prediction:
                cards.length > 0
                  ? {
                      discipline: resolvedReadingType,
                      summary: "<สรุปคำทำนายหลัก 1 ข้อสั้นๆ <= 100 ตัวอักษร ถ้ามีจุดทายชัด ไม่งั้น null>",
                      target_window: "<กรอบเวลา เช่น ช่วง 1 เดือนนี้ หรือ ไม่ระบุ>"
                    }
                  : null
            }
          }),
          "กติกา: อย่าเดาวันเกิดหรือข้อเท็จจริงที่ไม่ได้พูด (ถ้าผู้ใช้บอกแค่วัน/เดือนแต่ไม่บอกปีเกิด อย่าเดาปี ให้ใส่ null) ห้ามแต่งเรื่องว่ามีการเปิดไพ่หากไพ่ที่เปิดระบุว่า 'ยังไม่ได้เปิดไพ่' | สำหรับ memory_updates ให้สกัดเฉพาะข้อเท็จจริงส่วนตัว คนสำคัญ วันนัดจริง เรื่องที่จบแล้ว และคำสั่งให้ลืมที่ลูกดวงเล่าเองในบทสนทนาเท่านั้น ห้ามนำคำทำนายจากหน้าไพ่ของหมอดู ข้อมูลโรคอ่อนไหว หรือเรื่องการใช้งานแอปมาใส่ใน facts/key_people/upcoming_events เด็ดขาด (คำทำนายให้แยกไว้ใน new_prediction เท่านั้น หรือใส่ null หากยังไม่มี) ถ้าไม่มีข้อมูลชีวิตใหม่ให้ใส่ {} และ array ว่าง"
        ]
  ).join("\n");

  const ai = new GoogleGenAI({ apiKey });
  const thinkingConfig = env.GEMINI_TEXT_MODEL.includes("gemini-3")
    ? { thinkingLevel: ThinkingLevel.MINIMAL }
    : { thinkingBudget: 0 };

  const response = await ai.models.generateContent({
    model: env.GEMINI_TEXT_MODEL,
    contents: prompt,
    config: {
      responseMimeType: "application/json",
      temperature: 0.3,
      maxOutputTokens: 780,
      thinkingConfig
    }
  });

  const rawText = response.text?.trim() ?? "";
  let parsed: PostSessionAiPayload = {};
  if (rawText) {
    try {
      parsed = JSON.parse(rawText) as PostSessionAiPayload;
    } catch {
      parsed = { summary: rawText.slice(0, 800) };
    }
  }

  const headline =
    typeof parsed.headline === "string" && parsed.headline.trim().length > 0
      ? parsed.headline.trim().slice(0, 80)
      : "";
  const summary =
    typeof parsed.summary === "string" && parsed.summary.trim().length > 0
      ? parsed.summary.trim()
      : isCompanionSession
        ? `${tellerLabel}บันทึกกำลังใจและเรื่องที่ได้คุยกันวันนี้ไว้เรียบร้อยแล้วนะคะ พักใจเมื่อไรแวะมาคุยได้เสมอค่ะ`
        : isPalmWithoutAnalysis
          ? `${tellerLabel}บันทึกบทสนทนาในครั้งนี้ไว้เรียบร้อยแล้วนะคะ หากพร้อมสแกนดูลายมือสามารถกลับมาสแกนได้เสมอค่ะ`
          : `${tellerLabel}บันทึกการเปิดไพ่และคำแนะนำในครั้งนี้ไว้เรียบร้อยแล้วนะคะ`;
  void selfName;
  const caution =
    !isCompanionSession && typeof parsed.caution === "string" && parsed.caution.trim().length > 0
      ? parsed.caution.trim()
      : "";
  const advice =
    typeof parsed.advice === "string" && parsed.advice.trim().length > 0
      ? parsed.advice.trim()
      : "";
  const storedSummary = [
    headline ? `หัวข้อ: ${headline}` : "",
    summary,
    caution ? `สิ่งที่ควรระวัง: ${caution}` : "",
    advice ? `คำแนะนำ: ${advice}` : ""
  ]
    .filter((line) => line.length > 0)
    .join("\n");

  await pool.query(
    `update public.sessions
     set ai_summary = $2
     where id = $1::uuid
       and ai_summary is null`,
    [sessionId, storedSummary]
  );

  logAppEvent(
    "post-session",
    "summary_generated",
    {
      readingType: resolvedReadingType,
      parentSessionId: row.parent_session_id,
      mergedParentTurns,
      childTurns: transcript.length,
      totalTurns: effectiveTranscript.length,
      userTurns,
      headlineChars: headline.length
    },
    { sessionId, userId: row.user_id }
  );

  let memoryUpdated = false;
  if (
    !isCompanionSession &&
    !row.memory_opt_out &&
    parsed.memory_updates &&
    typeof parsed.memory_updates === "object"
  ) {
    try {
      memoryUpdated = await mergeUserMemory(row.user_id, parsed.memory_updates);
    } catch (memErr) {
      console.warn(
        `[PostSession] Memory merge failed for session ${sessionId}:`,
        memErr instanceof Error ? memErr.message : String(memErr)
      );
    }
  }
  if (!isCompanionSession) {
    await incrementSessionsSinceCompaction(row.user_id).catch((err) => {
      console.warn(
        `[PostSession] Failed to increment compaction counter for ${row.user_id}:`,
        err instanceof Error ? err.message : String(err)
      );
    });
  }

  const flexMessage = buildSessionSummaryFlexMessage({
    sessionId,
    readingType: resolvedReadingType,
    headline,
    spreadName: isCompanionSession
      ? "บันทึกกำลังใจ & สิ่งที่ได้คลี่คลาย"
      : isPalmWithoutAnalysis
        ? "หัตถศาสตร์ · สนทนาเสียง"
        : spreadName,
    summary,
    caution: caution || undefined,
    advice,
    tellerName: tellerLabel,
    tellerAvatarPath: tellerDisplay.avatarPath,
    cards: isPalmWithoutAnalysis || isCompanionSession ? [] : cards,
    liffUrl: env.PUBLIC_LIFF_URL,
    assetBaseUrl: env.PUBLIC_APP_URL
  });

  const supersededByChild = await hasContinuationChild(sessionId);
  const shouldPushToLine =
    !options.skipLinePush &&
    !supersededByChild &&
    (cards.length > 0 || userTurns >= 3);

  let lineSent = false;
  let lineError: string | undefined;

  if (shouldPushToLine) {
    const sendRes = await pushSessionSummaryOnce(
      sessionId,
      row.user_id,
      flexMessage,
      isCompanionSession
        ? "companion"
        : isPalmWithoutAnalysis
          ? "palmistry-voice-only"
          : resolvedReadingType
    );
    lineSent = sendRes.lineSent;
    lineError = sendRes.lineError;
  }

  logAppEvent(
    "post-session",
    "line_summary_push",
    {
      readingType: resolvedReadingType,
      action: shouldPushToLine ? (lineSent ? "sent" : "failed") : "skipped",
      reason: options.skipLinePush
        ? "skip_option"
        : supersededByChild
          ? "superseded_by_continuation"
          : cards.length === 0 && userTurns < 3
            ? "below_threshold"
            : null,
      error: lineError ?? null
    },
    {
      sessionId,
      userId: row.user_id,
      level: lineError ? "warn" : "info"
    }
  );

  return {
    processed: true,
    headline,
    summary,
    caution: caution || undefined,
    advice,
    memoryUpdated,
    lineSent,
    lineError,
    flexMessage
  };
}

/**
 * Closes active sessions that exceeded max lifetime + grace period and runs
 * post-session summarization so dangling sessions never block new rooms.
 */
export async function sweepStaleSessions(
  options: { maxAgeSeconds?: number; skipLinePush?: boolean } = {}
): Promise<SweepStaleSessionsResult> {
  const maxAgeSeconds = Math.max(
    60,
    Math.round(options.maxAgeSeconds ?? env.BETA_MAX_SESSION_SECONDS + 120)
  );
  const pool = getPool();

  // Close idle silent-text readings (duration_seconds is null, cards already drawn, older than 600s)
  const idleTextExpired = await pool.query<{ id: string }>(
    `update public.sessions
     set status = 'completed',
         ended_at = coalesce(ended_at, now())
     where status = 'active'
       and duration_seconds is null
       and jsonb_typeof(cards_drawn) = 'object'
       and jsonb_array_length(coalesce(cards_drawn->'cards', '[]'::jsonb)) > 0
       and started_at < now() - interval '600 seconds'
     returning id::text as id`
  );

  // Close stale voice sessions exceeding max lifetime + grace period
  const voiceExpired = await pool.query<{ id: string }>(
    `update public.sessions
     set status = 'timeout',
         ended_at = coalesce(ended_at, now()),
         duration_seconds = coalesce(
           duration_seconds,
           greatest(0, round(extract(epoch from (now() - started_at))))::int
         )
     where status = 'active'
       and started_at < now() - make_interval(secs => $1)
     returning id::text as id`,
    [maxAgeSeconds]
  );

  const sessionIds = [
    ...idleTextExpired.rows.map((row) => row.id),
    ...voiceExpired.rows.map((row) => row.id)
  ];

  for (const id of sessionIds) {
    try {
      await processPostSession(id, { skipLinePush: options.skipLinePush });
    } catch (err) {
      console.error(`[Sweeper] Failed post-session for ${id}:`, err);
    }
  }

  // Safety net: push deferred LINE summaries for recently ended sessions (>= 3m, <= 2h)
  // if the user closed the LIFF webview before triggering /send-summary.
  if (!options.skipLinePush) {
    const deferredDue = await pool.query<{ id: string }>(
      `select s.id::text as id
       from public.sessions s
       where s.status in ('completed', 'timeout')
         and s.summary_sent_at is null
         and s.ended_at is not null
         and s.ended_at < now() - interval '3 minutes'
         and s.ended_at > now() - interval '2 hours'
         and (s.palm_analysis is not null or s.ai_summary is not null)
         and not exists (
           select 1 from public.sessions child where child.parent_session_id = s.id
         )
         and (
           s.palm_analysis is not null
           or s.parent_session_id is not null
           or (
             jsonb_typeof(s.cards_drawn) = 'object'
             and jsonb_array_length(coalesce(s.cards_drawn->'cards', '[]'::jsonb)) > 0
           )
           or (
             select count(*)
             from jsonb_array_elements(
               case when jsonb_typeof(s.transcript) = 'array' then s.transcript else '[]'::jsonb end
             ) as el
             where el->>'role' = 'user'
           ) >= 3
         )
       order by s.ended_at asc
       limit 10`
    );

    for (const row of deferredDue.rows) {
      try {
        await pushStoredSessionSummaryToLine(row.id);
      } catch (err) {
        console.error(`[Sweeper] Failed deferred summary push for ${row.id}:`, err);
      }
    }
  }

  return {
    sweptCount: sessionIds.length,
    sessionIds
  };
}
