import { getPool } from "../db/pool.js";
import { env } from "../env.js";
import { getAppSettings } from "./admin.js";
import { logAppEvent } from "./diagnostic-log.js";
import { computeThaiAstrology, type ThaiAstrologyInfo } from "./astrology.js";
import {
  buildMemoryOpeningHook,
  type ChatLogRow,
  ensureUser,
  formatCrossDisciplineContext,
  formatUserMemoryForPrompt,
  getFortuneTellerPrompts,
  getRecentChatLogs,
  normalizeMemoryState,
  type UserMemoryState,
  type UserRecord
} from "./memory.js";
import { processPostSession } from "./post-session.js";
import type { StoredPalmAnalysis } from "./palmistry.js";
import { formatAllOunjaiKbCompactForVoice } from "./ounjai-kb.js";
import { formatPalmistryKbForPrompt } from "./palmistry-kb.js";
import { recordUserActivity } from "./retention.js";
import {
  buildEnrichedDrawnCards,
  type DrawnCardInput,
  type EnrichedDrawnCard,
  formatTarotReadingForModel,
  getSpreadById,
  getTarotCardsByIds,
  getTarotSpreads,
  type SpreadDefinition,
  type SpreadType
} from "./tarot-kb.js";
import {
  type DisciplineSlug,
  getFortuneTellerRegistryItem,
  resolveTellerDisplay
} from "./tellers.js";
import {
  createVoiceSession,
  type VoiceInputMode,
  type VoiceProviderId,
  type VoiceSessionPayload
} from "./voice-session.js";

export class SessionAuthError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SessionAuthError";
  }
}

export class SessionQuotaError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SessionQuotaError";
  }
}

export class SessionConflictError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SessionConflictError";
  }
}

export class SessionNotFoundError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SessionNotFoundError";
  }
}

export class SessionValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SessionValidationError";
  }
}

export type SessionEndStatus = "completed" | "aborted" | "timeout";

export interface TranscriptCheckpointItem {
  role: "user" | "assistant";
  text: string;
  time?: string;
  latencyMs?: number;
  durationMs?: number;
}

interface RecentSessionRow {
  ai_summary: string | null;
  cards_drawn: unknown;
  created_at: string;
}

interface SessionOwnershipRow {
  id: string;
  user_id: string;
  status: string;
}

export function formatProfileSummary(user: UserRecord): string {
  return formatUserMemoryForPrompt(user, {
    maxChars: 1050,
    includeAstrology: true,
    includeStyle: true
  });
}

export function formatRecentChats(logs: ChatLogRow[]): string {
  if (logs.length === 0) return "ยังไม่มีประวัติแชทล่าสุด";
  return logs
    .map((l) => `${l.role === "user" ? "ผู้ใช้" : "หมอดู"}: ${l.content}`)
    .join("\n");
}

export function formatRecentSessions(rows: RecentSessionRow[]): string {
  if (rows.length === 0) return "ยังไม่เคยดูดวงด้วยเสียงมาก่อน";
  return rows
    .map((r, idx) => {
      const summary = r.ai_summary?.trim() || "ยังไม่มีสรุปผล";
      return `ครั้งที่ ${idx + 1}: ${summary}`;
    })
    .join("\n");
}

export async function expireStaleSessionsForUser(
  lineUserId: string
): Promise<number> {
  const pool = getPool();
  const staleThresholdSeconds = Math.max(env.BETA_MAX_SESSION_SECONDS, 900) + 120;
  const res = await pool.query(
    `update public.sessions
     set status = 'timeout',
         ended_at = coalesce(ended_at, now())
     where user_id = $1
       and status = 'active'
       and started_at < now() - make_interval(secs => $2)`,
    [lineUserId, staleThresholdSeconds]
  );
  return res.rowCount ?? 0;
}

export async function closeDanglingActiveSessionsForUser(
  lineUserId: string,
  excludeSessionId?: string
): Promise<string[]> {
  const pool = getPool();
  const res = await pool.query<{ id: string }>(
    `update public.sessions
     set status = 'completed',
         ended_at = coalesce(ended_at, now()),
         duration_seconds = coalesce(
           duration_seconds,
           greatest(0, round(extract(epoch from (now() - started_at))))::int
         )
     where user_id = $1
       and status = 'active'
       and ($2::uuid is null or id <> $2::uuid)
     returning id::text as id`,
    [lineUserId, excludeSessionId ?? null]
  );

  const closedIds = res.rows.map((r) => r.id);
  for (const id of closedIds) {
    void processPostSession(id).catch((err) => {
      console.error(`[Sessions] Background post-session error for dangling ${id}:`, err);
    });
  }
  return closedIds;
}

export async function getDailySessionCount(lineUserId: string): Promise<number> {
  const pool = getPool();
  const res = await pool.query<{ count: number }>(
    `select count(*)::int as count
     from public.sessions s
     join public.users u on u.line_user_id = s.user_id
     where s.user_id = $1
       and s.parent_session_id is null
       and s.created_at >= greatest(
         (date_trunc('day', now() at time zone 'Asia/Bangkok') at time zone 'Asia/Bangkok'),
         coalesce(u.quota_reset_at, '-infinity'::timestamptz)
       )
       and (
         s.status = 'active'
         or s.palm_analysis is not null
         or (
           jsonb_typeof(s.cards_drawn) = 'object'
           and jsonb_array_length(coalesce(s.cards_drawn->'cards', '[]'::jsonb)) > 0
         )
         or (
           coalesce(s.duration_seconds, 0) >= 60
           and (
             select count(*)
             from jsonb_array_elements(coalesce(s.transcript, '[]'::jsonb)) elem
             where elem->>'role' = 'user'
           ) >= 3
         )
       )`,
    [lineUserId]
  );
  return res.rows[0]?.count ?? 0;
}

export async function getGlobalDailySessionCount(): Promise<number> {
  const pool = getPool();
  const res = await pool.query<{ count: number }>(
    `select count(*)::int as count
     from public.sessions s
     where s.created_at >= (date_trunc('day', now() at time zone 'Asia/Bangkok') at time zone 'Asia/Bangkok')
       and (
         s.status = 'active'
         or s.palm_analysis is not null
         or (
           jsonb_typeof(s.cards_drawn) = 'object'
           and jsonb_array_length(coalesce(s.cards_drawn->'cards', '[]'::jsonb)) > 0
         )
         or (
           coalesce(s.duration_seconds, 0) >= 60
           and (
             select count(*)
             from jsonb_array_elements(coalesce(s.transcript, '[]'::jsonb)) elem
             where elem->>'role' = 'user'
           ) >= 3
         )
       )`
  );
  return res.rows[0]?.count ?? 0;
}

export async function getRecentSessionSummaries(
  lineUserId: string,
  limit = 2,
  options?: {
    mode?: "fortune" | "companion";
    withinHours?: number;
  }
): Promise<RecentSessionRow[]> {
  const pool = getPool();
  const modeFilterSql =
    options?.mode === "companion"
      ? "and reading_type = 'companion'"
      : options?.mode === "fortune"
        ? "and coalesce(reading_type, 'tarot') <> 'companion'"
        : "";
  const withinHours =
    typeof options?.withinHours === "number" && options.withinHours > 0
      ? Math.round(options.withinHours)
      : null;

  const res =
    withinHours !== null
      ? await pool.query<RecentSessionRow>(
          `select ai_summary, cards_drawn, created_at::text as created_at
           from public.sessions
           where user_id = $1
             and status in ('completed', 'timeout')
             and ai_summary is not null
             ${modeFilterSql}
             and created_at >= now() - make_interval(hours => $3)
           order by created_at desc
           limit $2`,
          [lineUserId, limit, withinHours]
        )
      : await pool.query<RecentSessionRow>(
          `select ai_summary, cards_drawn, created_at::text as created_at
           from public.sessions
           where user_id = $1
             and status in ('completed', 'timeout')
             and ai_summary is not null
             ${modeFilterSql}
           order by created_at desc
           limit $2`,
          [lineUserId, limit]
        );
  return res.rows;
}

function formatPalmAnalysisForVoice(analysis: StoredPalmAnalysis): string {
  const handLabel =
    analysis.handSide === "right"
      ? "มือขวา / ข้างที่ถนัด (ปัจจุบัน อนาคต และการลงมือทำ)"
      : "มือซ้าย / ข้างไม่ถนัด (พื้นดวงเดิม พรสวรรค์ และตัวตนภายใน)";
  const linesBlock = analysis.lines
    .map((line) =>
      line.visible
        ? `- ${line.nameTh} (เห็นชัด): ${line.traitSummary} — ${line.interpretation}`
        : `- ${line.nameTh} (มองเห็นไม่ชัดในภาพ): ${line.interpretation}`
    )
    .join("\n");
  const mountsBlock = analysis.mounts
    .map((m) => `- ${m.nameTh}: ${m.summary}`)
    .join("\n");

  return [
    `ข้างมือที่ตรวจ: ${handLabel}`,
    analysis.focusTopic ? `หัวข้อที่ลูกดวงอยากโฟกัส: ${analysis.focusTopic}` : "",
    `พาดหัวสรุป: ${analysis.headline}`,
    `ลักษณะมือ: ${analysis.handSummary}`,
    `ภาพรวม: ${analysis.overview}`,
    analysis.caution ? `สิ่งที่ควรระวังช่วงนี้: ${analysis.caution}` : "",
    `คำแนะนำ: ${analysis.advice}`,
    `เส้นลายมือทั้ง 4 เส้น:\n${linesBlock}`,
    mountsBlock ? `เนินสำคัญบนฝ่ามือ:\n${mountsBlock}` : ""
  ]
    .filter(Boolean)
    .join("\n");
}

export interface CompanionContinuityContext {
  id: string;
  aiSummary: string | null;
  recentTurnsText: string;
  headlineSnippet: string | null;
  minutesAgo: number;
  parentSessionId: string | null;
  hasChildContinuation: boolean;
}

export async function getLatestCompanionSessionContext(
  lineUserId: string,
  explicitSessionId?: string
): Promise<CompanionContinuityContext | null> {
  const pool = getPool();
  const cleanExplicit = explicitSessionId?.trim() || null;
  const res = await pool.query<{
    id: string;
    ai_summary: string | null;
    transcript: unknown;
    parent_session_id: string | null;
    created_at: string;
    minutes_ago: number;
    has_child: boolean;
  }>(
    cleanExplicit
      ? `select
           s.id::text as id,
           s.ai_summary,
           s.transcript,
           s.parent_session_id::text as parent_session_id,
           s.created_at::text as created_at,
           greatest(0, round(extract(epoch from (now() - s.ended_at)) / 60.0))::int as minutes_ago,
           exists (
             select 1 from public.sessions child
             where child.parent_session_id = s.id
           ) as has_child
         from public.sessions s
         where s.id = $1::uuid
           and s.user_id = $2
           and s.reading_type = 'companion'
           and s.status in ('completed', 'timeout')`
      : `select
           s.id::text as id,
           s.ai_summary,
           s.transcript,
           s.parent_session_id::text as parent_session_id,
           s.created_at::text as created_at,
           greatest(0, round(extract(epoch from (now() - coalesce(s.ended_at, s.created_at))) / 60.0))::int as minutes_ago,
           exists (
             select 1 from public.sessions child
             where child.parent_session_id = s.id
           ) as has_child
         from public.sessions s
         where s.user_id = $1
           and s.reading_type = 'companion'
           and s.status in ('completed', 'timeout')
           and (
             s.ai_summary is not null
             or jsonb_array_length(coalesce(s.transcript, '[]'::jsonb)) > 0
           )
         order by s.created_at desc
         limit 1`,
    cleanExplicit ? [cleanExplicit, lineUserId] : [lineUserId]
  );

  const row = res.rows[0];
  if (!row) return null;

  const turns = Array.isArray(row.transcript)
    ? row.transcript
        .filter((item): item is { role?: string; text?: string } =>
          Boolean(item && typeof item === "object")
        )
        .map((item) => {
          const text = typeof item.text === "string" ? item.text.trim() : "";
          const roleLabel = item.role === "assistant" ? "อุ่นใจ" : "ผู้ใช้";
          return text ? `${roleLabel}: ${text}` : "";
        })
        .filter(Boolean)
        .slice(-8)
    : [];

  let recentTurnsText = turns.join("\n");
  if (recentTurnsText.length > 1200) {
    recentTurnsText = recentTurnsText.slice(-1200);
  }

  let headlineSnippet: string | null = null;
  if (row.ai_summary) {
    const firstLine = row.ai_summary
      .split(/\r?\n/)
      .map((l) => l.replace(/^หัวข้อ:\s*/u, "").trim())
      .find((l) => l.length > 0 && !l.startsWith("สิ่งที่ควรระวัง"));
    if (firstLine) {
      headlineSnippet = firstLine.slice(0, 72);
    }
  }

  return {
    id: row.id,
    aiSummary: row.ai_summary,
    recentTurnsText,
    headlineSnippet,
    minutesAgo: Number.isFinite(row.minutes_ago) ? row.minutes_ago : 9999,
    parentSessionId: row.parent_session_id,
    hasChildContinuation: Boolean(row.has_child)
  };
}

function buildPersonalizedGreetingDirective(
  user: UserRecord,
  selfName: string,
  hasCompletedPalmScan: boolean,
  isPalmVoiceMode = false,
  isCompanionMode = false,
  companionContinuity: CompanionContinuityContext | null = null,
  isFreeContinuation = false
): string {
  const hook =
    !hasCompletedPalmScan && !isCompanionMode ? buildMemoryOpeningHook(user) : null;
  const hookAddon = hook
    ? `\n- [จังหวะทักเปิดสายจากความจำ (Zero-Latency Hook)]: ${hook.promptHint}`
    : "";

  if (isCompanionMode) {
    const nickPart = user.nickname ? `คุณ${user.nickname}` : "คุณ";
    const topicHint = companionContinuity?.headlineSnippet
      ? `เรื่อง "${companionContinuity.headlineSnippet}"`
      : "เรื่องที่เราเพิ่งคุยค้างกันไว้";

    if (
      isFreeContinuation ||
      (companionContinuity &&
        companionContinuity.minutesAgo <= 30 &&
        (companionContinuity.recentTurnsText.length > 0 ||
          Boolean(companionContinuity.aiSummary)))
    ) {
      return `ผู้ฟัง (${nickPart}) กดกลับมาคุยต่อในมุมพักใจทันทีหลังจบสายเมื่อสักครู่ ให้ทักทายอย่างอบอุ่นและต่อบททันทีว่า "กลับมาคุยกันต่อนะคะ${nickPart} จาก${topicHint}เมื่อกี้ อยากเล่าต่อจากตรงไหน หรือมีมุมไหนที่อยากคิดด้วยกันเพิ่มไหมคะ" (ห้ามถามซ้ำเหมือนเพิ่งรู้จักกัน ห้ามชวนดูดวง และห้ามถามวันเดือนปีเกิด)`;
    }
    if (
      companionContinuity &&
      companionContinuity.minutesAgo <= 48 * 60 &&
      Boolean(companionContinuity.headlineSnippet)
    ) {
      return `ผู้ฟัง (${nickPart}) กลับมาในมุมพักใจอีกครั้งภายใน 48 ชม. ให้ทักเช็กอินเบาๆ ว่า "สวัสดีค่ะ${nickPart} เรื่อง${companionContinuity.headlineSnippet}ที่คุยกันไว้เป็นยังไงบ้างคะ วันนี้อยากคุยต่อเรื่องเดิม หรือมีเรื่องใหม่ที่อยู่ในใจคะ" (ให้สิทธิ์ผู้พูดเลือกเปลี่ยนเรื่องได้อย่างสบายใจ ห้ามชวนดูดวง)`;
    }
    if (user.nickname) {
      return `ผู้ฟังชื่อ "${user.nickname}" เข้ามาในมุมพักใจเพื่อพูดคุยระบายความรู้สึก ให้ทักทาย "สวัสดีค่ะคุณ${user.nickname} ${selfName}รับฟังอยู่ตรงนี้นะคะ วันนี้มีเรื่องอะไรที่อยากเล่าหรือพักใจให้เบาสบายขึ้นบ้างคะ" อย่างอบอุ่นและนุ่มนวล (ห้ามชวนดูดวงและห้ามถามวันเดือนปีเกิด)`;
    }
    return `ผู้ฟังเข้ามาในมุมพักใจเพื่อพูดคุยระบายความรู้สึก ให้ทักทาย "สวัสดีค่ะ ${selfName}นะคะ วันนี้เป็นยังไงบ้างคะ มีเรื่องอะไรที่อยากเล่าให้อุ่นใจฟังไหมคะ" อย่างอบอุ่นและนุ่มนวล (ห้ามชวนดูดวงและห้ามถามวันเดือนปีเกิด)`;
  }

  if (hasCompletedPalmScan) {
    if (user.nickname) {
      return `ลูกดวงชื่อ "${user.nickname}" และเพิ่งดูลายมือเสร็จเมื่อสักครู่ ในประโยคทักทายแรกให้ทักทาย "คุณ${user.nickname}" อย่างอบอุ่น (1-2 ประโยคสั้นๆ) แล้วชวนคุยต่อยอดจากผลลายมือที่เห็นทันที`;
    }
    return `ลูกดวงเพิ่งดูลายมือกับ${selfName}เสร็จเมื่อสักครู่ ในประโยคทักทายแรกให้ทักทายสั้นๆ อย่างอบอุ่น ("สวัสดีค่ะ ${selfName}นะคะ") แล้วชวนถามหรือคุยเจาะลึกต่อจากผลลายมือที่วิเคราะห์ไว้ทันที`;
  }

  if (isPalmVoiceMode) {
    if (user.nickname) {
      return `ลูกดวงชื่อ "${user.nickname}" ในประโยคทักทายแรกให้ทักทาย "คุณ${user.nickname}" อย่างอบอุ่น ถามเรื่องที่อยากดูลายมือวันนี้ และแนะนำให้เตรียมสแกนฝ่ามือ (ค่าเริ่มต้นมือขวา/ข้างถนัด หรือสลับเป็นมือซ้ายเพื่อดูพื้นดวงเดิม) ใน 2 ประโยคสั้นๆ${hookAddon}`;
    }
    return `ในประโยคทักทายแรกให้แนะนำตัวว่า "สวัสดีค่ะ ${selfName}นะคะ" ถามชื่อเล่น เรื่องที่อยากดูลายมือวันนี้ และแนะนำให้เตรียมสแกนฝ่ามือ (มือขวาสำหรับปัจจุบัน/อนาคต หรือมือซ้ายสำหรับพื้นดวงเดิม) ใน 2 ประโยคสั้นๆ${hookAddon}`;
  }

  if (!user.nickname && !user.birth_date) {
    return `ลูกดวงคนนี้ยังไม่เคยบอกชื่อเล่นและวันเกิด ในประโยคทักทายแรกให้แนะนำตัวว่าชื่อ${selfName} แล้วชวนถามชื่อเล่น วันเดือนปีเกิด (ถ้าสะดวก) และเรื่องที่อยากดูดวงวันนี้ใน 2 ประโยคสั้นๆ ทันที${hookAddon}`;
  }
  if (user.nickname && !user.birth_date) {
    return `ลูกดวงชื่อ "${user.nickname}" แต่ยังไม่มีวันเกิด ในประโยคทักทายแรกให้ทักชื่อ "คุณ${user.nickname}" ชวนถามวันเดือนปีเกิดเพิ่มเติม (ถ้าสะดวก) และถามเรื่องที่อยากดูวันนี้${hookAddon}`;
  }
  if (!user.nickname && user.birth_date) {
    return `ลูกดวงยังไม่เคยบอกชื่อเล่น แต่มีข้อมูลวันเกิดแล้ว ในประโยคทักทายแรกให้แนะนำตัว ถามชื่อเล่นที่อยากให้เรียก และถามเรื่องที่อยากดูวันนี้${hookAddon}`;
  }
  return `ลูกดวงชื่อ "${user.nickname}" และมีข้อมูลพื้นดวงแล้ว ในประโยคทักทายแรกให้ทักทาย "คุณ${user.nickname}" อย่างเป็นกันเองแล้วถามเรื่องที่อยากดูดวงวันนี้ได้เลย${hookAddon}`;
}

export async function startAuthenticatedVoiceSession(
  lineUserId: string,
  params: {
    provider?: VoiceProviderId;
    inputMode?: VoiceInputMode;
    topic?: string;
    fortuneTellerId?: string;
    palmSessionId?: string;
    continueFromSessionId?: string;
  }
): Promise<
  VoiceSessionPayload & {
    sessionId: string;
    canContinueFree: boolean;
    isContinuation: boolean;
    spreads: Record<SpreadType, SpreadDefinition>;
  }
> {
  const user = await ensureUser(lineUserId);
  if (!user.is_beta_allowed) {
    throw new SessionAuthError(
      "บัญชียังไม่ได้รับสิทธิ์เข้าห้องดูดวง Beta กรุณาแจ้งแอดมินเปิดสิทธิ์ให้ก่อนนะคะ"
    );
  }

  void recordUserActivity(lineUserId).catch(() => {});

  const pool = getPool();
  const palmSessionId = params.palmSessionId?.trim();

  if (palmSessionId) {
    await closeDanglingActiveSessionsForUser(lineUserId, palmSessionId);

    const palmRes = await pool.query<{
      id: string;
      user_id: string;
      fortune_teller_id: string | null;
      reading_type: string;
      status: string;
      palm_analysis: StoredPalmAnalysis | null;
    }>(
      `select
         id::text as id,
         user_id,
         fortune_teller_id,
         coalesce(reading_type, 'tarot') as reading_type,
         status,
         palm_analysis
       from public.sessions
       where id = $1::uuid`,
      [palmSessionId]
    );

    const palmRow = palmRes.rows[0];
    if (!palmRow || palmRow.user_id !== lineUserId) {
      throw new SessionNotFoundError("ไม่พบผลวิเคราะห์ลายมือสำหรับเริ่มสายสนทนา");
    }
    if (
      palmRow.reading_type !== "palmistry" ||
      !palmRow.palm_analysis ||
      (palmRow.status !== "active" && palmRow.status !== "completed")
    ) {
      throw new SessionValidationError("เซสชันนี้ไม่สามารถใช้สนทนาต่อยอดผลลายมือได้");
    }

    try {
      await pool.query(
        `update public.sessions
         set status = 'active',
             ended_at = null,
             started_at = now()
         where id = $1::uuid and user_id = $2`,
        [palmSessionId, lineUserId]
      );
    } catch (err) {
      const pgCode = (err as { code?: string })?.code;
      if (pgCode === "23505") {
        throw new SessionConflictError(
          "มีห้องดูดวงที่กำลังเปิดค้างอยู่แล้ว กรุณาปิดห้องเดิมก่อนเริ่มสายใหม่"
        );
      }
      throw err;
    }

    try {
      const palmDisplay = await resolveTellerDisplay(
        palmRow.fortune_teller_id || "pan",
        "palmistry"
      );
      const [settings, persona, recentChats, recentSessions] = await Promise.all([
        getAppSettings(),
        getFortuneTellerPrompts(palmDisplay.id),
        getRecentChatLogs(lineUserId, 12),
        getRecentSessionSummaries(lineUserId, 2, { mode: "fortune" })
      ]);

      let systemInstruction = persona.voice_system_prompt
        .replace("{{user_profile_summary}}", formatProfileSummary(user))
        .replace("{{recent_chat_summary}}", formatRecentChats(recentChats))
        .replace("{{recent_sessions_summary}}", formatRecentSessions(recentSessions));

      systemInstruction += `\n\n[ผลวิเคราะห์ลายมือของลูกดวงในรอบนี้]\n${formatPalmAnalysisForVoice(palmRow.palm_analysis)}`;
      systemInstruction += `\n\n[ตำราหัตถศาสตร์อ้างอิงและช่วงอายุ]\n${formatPalmistryKbForPrompt(
        palmRow.palm_analysis.handSide,
        params.topic?.trim() || palmRow.palm_analysis.focusTopic,
        user.birth_date
      )}`;
      systemInstruction += `\n\n[กติกาสำคัญสำหรับสายคุยต่อยอดลายมือ]\n- ลูกดวงเพิ่งสแกนฝ่ามือเสร็จและโทรเข้ามาพูดคุยเจาะลึกต่อจากผลลายมือข้างต้น\n- ยึดหัวข้อและคำถามใหม่ที่ลูกดวงถามในสายนี้เป็นหลักเสมอ ห้ามนำคำทำนายหรือคำเตือนจากรอบเก่ามาพูดซ้ำถ้าลูกดวงเปลี่ยนเรื่อง\n- พูดคุยตอบคำถามจากเส้นลายมือและเนินทั้ง 4 เส้นที่วิเคราะห์ไว้ข้างต้นเท่านั้น\n- ห้ามเปิดไพ่ทาโรต์ ห้ามชวนเปิดไพ่ และห้ามเรียกเครื่องมือเปิดไพ่เด็ดขาด\n- หากเส้นใดระบุว่ามองเห็นไม่ชัดในภาพ ห้ามแต่งเติมเส้นนั้นขึ้นมาเอง\n- ทายตรงตามศาสตร์จริง ไม่โลกสวย ไม่ปลอบแบบ AI: หากพบเส้นเตือน/จุดตัด/จุดขาด/เส้นแผ่ว ต้องทักความเสี่ยงหรือเรื่องร้ายอย่างตรงไปตรงมาพร้อมวิธีป้องกันและแก้เคล็ดแบบไทยที่ใช้ได้จริง (ห้ามฟันธงเรื่องความตาย/ถึงฆาต หรือวินิจฉัยโรค)\n- พูดคุยกระชับ อบอุ่น เป็นกันเอง 2-3 ประโยคต่อรอบ (สไตล์เสียงของ${palmDisplay.shortName})`;
      systemInstruction += `\n\n[คำสั่งทักทายเฉพาะสายนี้]\n${buildPersonalizedGreetingDirective(user, palmDisplay.shortName, true)}`;

      if (params.topic && params.topic.trim().length > 0) {
        systemInstruction += `\n\n[เรื่องที่ลูกดวงอยากคุยต่อ]\n"${params.topic.trim()}"`;
      }

      const selectedVoice = settings.gemini_voice || persona.voice_id || "Sulafat";
      const tokenPayload = await createVoiceSession(
        params.provider,
        params.inputMode ?? "ptt",
        {
          systemInstruction,
          enableTarotTool: false,
          voice: selectedVoice,
          enableAffectiveDialog: settings.enable_affective_dialog,
          maxSessionSeconds: settings.max_session_seconds
        }
      );

      return {
        sessionId: palmSessionId,
        ...tokenPayload,
        canContinueFree: false,
        isContinuation: false,
        spreads: getTarotSpreads()
      };
    } catch (err) {
      await pool
        .query(
          `update public.sessions
           set status = 'completed',
               ended_at = coalesce(ended_at, now())
           where id = $1::uuid and status = 'active'`,
          [palmSessionId]
        )
        .catch(() => {});
      throw err;
    }
  }

  const requestedTellerId = params.fortuneTellerId?.trim() || "pan";
  const registryTeller = await getFortuneTellerRegistryItem(requestedTellerId);
  if (!registryTeller) {
    throw new SessionValidationError(
      `ไม่พบหมอดูรหัส "${requestedTellerId}" หรือยังไม่เปิดให้บริการในขณะนี้`
    );
  }

  const tellerId = registryTeller.id;
  const discipline = registryTeller.discipline || "tarot";
  const tellerDisplay = await resolveTellerDisplay(tellerId, discipline);
  const selfName = tellerDisplay.shortName;

  const rawCaps =
    registryTeller.metadata &&
    typeof registryTeller.metadata.capabilities === "object" &&
    registryTeller.metadata.capabilities !== null
      ? (registryTeller.metadata.capabilities as { tools?: unknown })
      : {};
  const capTools = Array.isArray(rawCaps.tools)
    ? rawCaps.tools.filter((t): t is string => typeof t === "string")
    : [];
  const isCompanionMode = discipline === "companion";
  const enablePalmTool =
    !isCompanionMode &&
    (discipline === "palmistry" || capTools.includes("trigger_palm_scan"));
  const enableTarotTool =
    !isCompanionMode &&
    !enablePalmTool &&
    (discipline === "tarot" || capTools.includes("trigger_card_draw"));
  const initialReadingType = discipline;

  await closeDanglingActiveSessionsForUser(lineUserId);

  const [
    settings,
    dailySessions,
    globalSessions,
    persona,
    recentChats,
    recentSessions,
    lastReadings,
    companionContinuity
  ] = await Promise.all([
    getAppSettings(),
    getDailySessionCount(lineUserId),
    getGlobalDailySessionCount(),
    getFortuneTellerPrompts(tellerId),
    getRecentChatLogs(lineUserId, 12, isCompanionMode ? "ounjai" : "default"),
    getRecentSessionSummaries(lineUserId, 2, {
      mode: isCompanionMode ? "companion" : "fortune"
    }),
    getLatestReadingsByDiscipline(lineUserId).catch(() => null),
    isCompanionMode
      ? getLatestCompanionSessionContext(
          lineUserId,
          params.continueFromSessionId
        ).catch(() => null)
      : Promise.resolve(null)
  ]);

  const isFreeContinuation = Boolean(
    isCompanionMode &&
      params.continueFromSessionId &&
      companionContinuity &&
      companionContinuity.id === params.continueFromSessionId &&
      companionContinuity.minutesAgo <= 15 &&
      companionContinuity.parentSessionId === null &&
      !companionContinuity.hasChildContinuation
  );

  if (!isFreeContinuation && dailySessions >= settings.daily_session_limit) {
    throw new SessionQuotaError(
      isCompanionMode
        ? `วันนี้คุยผ่านสายเสียงครบ ${settings.daily_session_limit} รอบแล้วนะคะ แต่ยังพิมพ์คุยกับอุ่นใจในแชต LINE ได้ฟรีตลอดค่ะ`
        : `วันนี้คุณใช้โควตาดูดวง/โทรคุยสดครบ ${settings.daily_session_limit} ครั้งแล้วนะคะ พรุ่งนี้ค่อยมาใหม่ หรือพิมพ์คุยกับอุ่นใจในแชต LINE ได้ต่อเลยค่ะ`
    );
  }
  if (globalSessions >= settings.global_daily_session_limit) {
    throw new SessionQuotaError(
      isCompanionMode
        ? "วันนี้สายเสียงเต็มโควตาแล้วนะคะ แต่ยังพิมพ์คุยกับอุ่นใจในแชต LINE ได้ฟรีตลอดค่ะ"
        : `วันนี้ห้องสนทนาเปิดให้บริการครบโควตาทั้งระบบ (${settings.global_daily_session_limit} รอบ/วัน) แล้วนะคะ พรุ่งนี้ค่อยกลับมาใหม่ หรือพิมพ์คุยกับอุ่นใจในแชต LINE ได้ต่อเลยค่ะ`
    );
  }

  let sessionId: string;

  try {
    const insertRes = await pool.query<{ id: string }>(
      `insert into public.sessions (user_id, fortune_teller_id, reading_type, status, parent_session_id)
       values ($1, $2, $3, 'active', $4)
       returning id`,
      [
        lineUserId,
        tellerId,
        initialReadingType,
        isFreeContinuation ? companionContinuity!.id : null
      ]
    );
    const createdId = insertRes.rows[0]?.id;
    if (!createdId) {
      throw new Error("Failed to insert active session row.");
    }
    sessionId = createdId;
  } catch (err) {
    const pgCode = (err as { code?: string })?.code;
    if (pgCode === "23505") {
      throw new SessionConflictError(
        "มีห้องสนทนาที่กำลังเปิดค้างอยู่แล้ว กรุณาปิดห้องเดิมก่อนเริ่มสายใหม่"
      );
    }
    throw err;
  }

  try {
    let systemInstruction = persona.voice_system_prompt
      .replace("{{user_profile_summary}}", formatProfileSummary(user))
      .replace("{{recent_chat_summary}}", formatRecentChats(recentChats))
      .replace("{{recent_sessions_summary}}", formatRecentSessions(recentSessions));

    if (enablePalmTool) {
      systemInstruction += `\n\n[ตำราหัตถศาสตร์อ้างอิงและช่วงอายุ]\n${formatPalmistryKbForPrompt(
        "right",
        params.topic?.trim(),
        user.birth_date
      )}`;
      systemInstruction += `\n\n[กติกาสำคัญสำหรับโหมดโทรดูลายมือสด]\n- ทักทายลูกดวงอย่างอบอุ่นตามสไตล์${selfName} ถามเรื่องที่อยากเน้นและแนะนำให้เตรียมถ่ายฝ่ามือ (ค่าเริ่มต้นมือขวา/ข้างที่ถนัด หรือสลับเป็นมือซ้ายดูพื้นดวงเดิม)\n- ยึดหัวข้อและคำถามใหม่ที่ลูกดวงถามในสายนี้เป็นหลักเสมอ ห้ามนำคำทำนายหรือคำเตือนจากรอบเก่ามาพูดซ้ำถ้าลูกดวงเปลี่ยนเรื่อง\n- เมื่อลูกดวงพร้อมหรือบอกหัวข้อแล้ว ให้พูดตอบรับสั้นๆ 1 ประโยคอย่างอบอุ่นก่อน (เช่น "ได้เลยค่ะ เดี๋ยว${selfName}เปิดหน้าสแกนฝ่ามือให้ดูเรื่องนี้กันนะคะ วางฝ่ามือให้ตรงกรอบได้เลยค่ะ") แล้วจึงเรียก tool \`trigger_palm_scan\` พร้อม \`hand_side\` และ \`focus_topic\` ทันที (ห้ามเงียบหรือปล่อยให้ลูกดวงงงก่อนเปิดหน้ากล้อง และห้ามบอกว่ากำลังดูลายมือให้โดยไม่เรียก tool นี้เด็ดขาด) จากนั้นรอผลวิเคราะห์ 6 เส้นสำคัญกลับมาทางระบบ\n- เมื่อระบบส่งผลวิเคราะห์ลายมือกลับมา (รวมถึงหากลูกดวงกดสแกนซ้ำ) ให้อ่านอธิบายเฉพาะเส้นที่เห็นชัดบนมือ (จาก 6 เส้นสำคัญ: ชีวิต สมอง หัวใจ วาสนา อาทิตย์ พุธ — เส้นรองไหนไม่ปรากฏให้บอกตามจริงว่าเป็นเรื่องปกติ) และทักเรื่องร้าย/จุดเสี่ยงอย่างตรงไปตรงมาตามตำราหัตถศาสตร์จริง (ห้ามอวยหรือกลบเกลื่อนแบบ AI พร้อมแนะวิธีป้องกัน/แก้เคล็ดแบบไทย และห้ามฟันธงเรื่องความตาย/ถึงฆาตหรือวินิจฉัยโรค)\n- จังหวะการพูดคุย: พูดแต่ละรอบให้กระชับเป็นธรรมชาติ (~20–30 วินาทีต่อรอบ เปิดโอกาสให้ลูกดวงถามโต้ตอบได้เรื่อยๆ ไม่พูดยาวรวดเดียวเกินไป) หากลูกดวงสแกนมืออีกข้างเพิ่มให้เปรียบเทียบพื้นดวงเดิม (มือซ้าย) กับปัจจุบัน (มือขวา) ให้เห็นภาพชัดเจน แล้วค่อยเรียก \`end_reading_session\` เมื่อคุยจบ\n- ห้ามพูดเรื่องเปิดไพ่ทาโรต์หรือเรียกเปิดไพ่เด็ดขาด`;
    } else if (enableTarotTool) {
      systemInstruction += `\n\n[กติกาการพยากรณ์ตามศาสตร์จริง (ทายตรง ไม่โลกสวย ไม่ปลอบแบบ AI)]\n- ยึดหัวข้อและคำถามใหม่ที่ลูกดวงถามในสายนี้เป็นหลักเสมอ ห้ามนำคำทำนายหรือคำเตือนจากรอบเก่ามาพูดซ้ำถ้าลูกดวงเปลี่ยนเรื่อง\n- จังหวะและสำนวนการพูด: พูดด้วยจังหวะสนทนาธรรมชาติ กระชับ ลื่นไหล (~25–35 วินาทีสำหรับการอ่านไพ่ 3 ใบ และ ~10–15 วินาทีต่อคำถามต่อยอด ห้ามพูดยืดเยื้อหรือเนิบช้าเกินไป) แปลงความหมายไพ่เป็นภาษาพูดไทยสมัยใหม่ ห้ามอ่านก๊อปคำภาษาเขียนจากตำราหรือใช้คำแข็งอย่าง "บ่งบอกถึงเกณฑ์", "บ่งชี้ว่า", "อย่างไรรึคะ"\n- เมื่อได้คำถามชัดเจนแล้ว ให้พูดนำสั้นๆ 1 ประโยค (เช่น "ได้เลยค่ะ เดี๋ยวเซียเปิดสำรับให้ตั้งจิตเลือกนะคะ") แล้วเรียก tool \`trigger_card_draw\` ทันที ห้ามถามย้อนว่า "ต้องการดูแบบเจาะจงหรือภาพรวมคะ" ก่อนเรียกเปิดไพ่เด็ดขาด\n- อ่านและฟันธงตรงตามหน้าไพ่จริง หากเปิดได้ไพ่เคราะห์ ไพ่เตือนแรง หรือไพ่กลับหัว (เช่น หอคอย/The Tower, 10 ดาบ, 3 ดาบ, 5 เหรียญ, ปีศาจ, รถม้ากลับหัว) ต้องทักเรื่องร้ายหรือความเสี่ยงอย่างตรงไปตรงมาตามตำราจริง เช่น เกณฑ์อุบัติเหตุจากการเดินทาง/ขับขี่/ของมีคม เกณฑ์เสียทรัพย์ก้อนใหญ่/ถูกเอาเปรียบ เหตุพลิกผันกะทันหัน ปากเสียงแตกหัก หรือความล้าสะสม ห้ามกลบเกลื่อนหรือบิดไพ่ร้ายให้เป็นคำปลอบใจสวยหรูแบบ AI พร้อมแนะวิธีป้องกันและแก้เคล็ดแบบไทยที่ใช้ได้จริง\n- หลังลูกดวงเปิดไพ่แล้ว ให้อ่านผสานข้อมูลใน [พลังรวมทั้งกระดาน] (ดุลธาตุ สัดส่วนไพ่ใหญ่/บุคคล/กลับหัว และจังหวะเวลา) อย่างเป็นธรรมชาติสไตล์อาจารย์อ่านไพ่ ห้ามท่องตัวเลขดิบแบบหุ่นยนต์\n- ห้ามเรียก tool \`end_reading_session\` เมื่อลูกดวงแค่ถามเช็กจังหวะ เช่น "จบหรือยัง", "จบเนี่ย", "พูดต่อเลย", "ยังมีต่อไหม" ให้เรียกเฉพาะตอนลูกดวงบอกลาชัดเจน ("ขอบคุณ วางสายเลย", "พอแล้ว") หรือระบบแจ้งเหลือเวลา 1 นาทีสุดท้ายเท่านั้น\n- เส้นแดงที่ไม่ข้ามเด็ดขาด: ห้ามฟันธงเรื่องความตาย/ถึงฆาต และห้ามวินิจฉัยโรคหรือแนะนำยา`;
    } else if (isCompanionMode) {
      const kbSeed = [
        params.topic?.trim() || "",
        companionContinuity?.aiSummary || "",
        companionContinuity?.recentTurnsText || "",
        ...recentChats.slice(-4).map((c) => c.content)
      ]
        .filter(Boolean)
        .join("\n");
      const kbGuidance = formatAllOunjaiKbCompactForVoice(kbSeed);
      if (systemInstruction.includes("{{ounjai_kb_guidance}}")) {
        systemInstruction = systemInstruction.replace(
          "{{ounjai_kb_guidance}}",
          kbGuidance
        );
      } else {
        systemInstruction += `\n\n${kbGuidance}`;
      }

      systemInstruction += `\n\n[กติกาเสียงสดอุ่นใจ v4.1 (สั้น กระชับ ไม่ถามวน)]\n- พูดแต่ละรอบให้สั้นกระชับ 2–3 ประโยค (~10–15 วินาที/รอบ) เพื่อโต้ตอบเป็นธรรมชาติและเสียงใสตลอดสาย ห้ามบรรยายยาวเกิน 20 วินาทีรวดเดียว\n- เสนอทางเลือกที่ 3 ทันที: หากสองทางที่ผู้ใช้ชั่งใจยังติดขัดหรือเสี่ยงทั้งคู่ ห้ามถามวนว่าทางไหนดีกว่า — ให้ชวนคิด "ทางเลือกที่ 3" ที่ปลอดภัยทันที (เช่น ประคองรายได้เดิมไว้ก่อน แล้วแบ่งเวลานอกงานทดลอง)\n- ภาษาใจคนไทย: แทนตัวเองว่า "อุ่นใจ" แต่ถ้ายกตัวอย่างคำพูดผู้ใช้ให้ใช้ "เรา/ผม" · ห้ามขึ้นต้นว่า "เข้าใจเลยค่ะ/อุ่นใจเข้าใจเลยค่ะ" เกิน 1 ครั้งต่อสาย · ห้ามใช้คำตำราแปลหรือคำอังกฤษ\n- ไม่ดูดวง/ไม่เปิดไพ่/ไม่วินิจฉัยโรค · กรณีวิกฤตทำร้ายตัวเอง/ไม่อยากมีชีวิตอยู่เท่านั้น ให้แจ้งว่าเป็น AI และแนะ 1323 / 02-113-6789 / 1669`;

      if (
        companionContinuity &&
        companionContinuity.minutesAgo <= 30 &&
        companionContinuity.recentTurnsText.length > 0
      ) {
        systemInstruction += `\n\n[บทสนทนาช่วงล่าสุดที่เพิ่งคุยค้างไว้ (ต่อบทได้ทันที)]\n${companionContinuity.recentTurnsText}`;
      }
    } else {
      systemInstruction += `\n\n[กติกาการพยากรณ์ตามศาสตร์จริง (ทายตรง ไม่โลกสวย ไม่ปลอบแบบ AI)]\n- ยึดหัวข้อและคำถามใหม่ที่ลูกดวงถามในสายนี้เป็นหลักเสมอ ห้ามนำคำทำนายหรือคำเตือนจากรอบเก่ามาพูดซ้ำถ้าลูกดวงเปลี่ยนเรื่อง\n- พยากรณ์ตรงไปตรงมาตามหลักศาสตร์จริงทั้งจังหวะโอกาสและจุดเสี่ยง/เรื่องร้ายที่ควรระวัง พร้อมแนะวิธีป้องกันและแก้เคล็ดที่ทำได้จริง (ห้ามฟันธงเรื่องความตาย/ถึงฆาต และห้ามวินิจฉัยโรคหรือแนะนำยา)`;
    }

    systemInstruction += `\n\n[คำสั่งทักทายเฉพาะสายนี้]\n${buildPersonalizedGreetingDirective(user, selfName, false, enablePalmTool, isCompanionMode, companionContinuity, isFreeContinuation)}`;

    const userMemState = normalizeMemoryState(
      user.memory_state,
      user.profile_summary
    );
    const crossContext = isCompanionMode
      ? null
      : formatCrossDisciplineContext({
          currentDiscipline: discipline,
          lastReadings,
          openPredictions: userMemState.openPredictions,
          memoryOptOut: Boolean(user.memory_opt_out),
          maxChars: 420
        });
    if (crossContext) {
      systemInstruction += `\n\n[ความเชื่อมโยงข้ามศาสตร์ (อ้างอิงเฉพาะเมื่อสอดคล้องกับคำถาม)]\n${crossContext}`;
    }

    if (params.topic && params.topic.trim().length > 0) {
      systemInstruction += `\n\n[หัวข้อที่ผู้ใช้กดเข้ามาจากแชท LINE]\n"${params.topic.trim()}" — ทักทายและถามต่อยอดจากหัวข้อนี้ได้เลย`;
    }

    const selectedVoice =
      tellerId === "pan"
        ? settings.gemini_voice || persona.voice_id || "Sulafat"
        : isCompanionMode
          ? settings.companion_voice ||
            (persona.id === "ounjai" ? persona.voice_id : null) ||
            registryTeller.voiceId ||
            "Despina"
          : persona.voice_id || registryTeller.voiceId || settings.gemini_voice || "Kore";

    const tokenPayload = await createVoiceSession(
      params.provider,
      params.inputMode ?? "ptt",
      {
        systemInstruction,
        enableTarotTool,
        enablePalmTool,
        voice: selectedVoice,
        enableAffectiveDialog: isCompanionMode
          ? false
          : settings.enable_affective_dialog,
        maxSessionSeconds: isCompanionMode
          ? settings.companion_max_session_seconds
          : settings.max_session_seconds
      }
    );

    logAppEvent(
      "voice",
      "voice_session_created",
      {
        tellerId,
        discipline,
        isContinuation: isFreeContinuation,
        parentSessionId: isFreeContinuation
          ? (companionContinuity?.id ?? null)
          : null,
        topic: params.topic?.trim() || null,
        voiceName: selectedVoice,
        enableAffectiveDialog: isCompanionMode
          ? false
          : settings.enable_affective_dialog,
        maxSessionSeconds: isCompanionMode
          ? settings.companion_max_session_seconds
          : settings.max_session_seconds,
        systemInstructionChars: systemInstruction.length,
        approxSystemTokens: Math.round(systemInstruction.length / 2.2)
      },
      { sessionId, userId: lineUserId }
    );

    return {
      sessionId,
      ...tokenPayload,
      canContinueFree: isCompanionMode ? !isFreeContinuation : false,
      isContinuation: isFreeContinuation,
      spreads: getTarotSpreads()
    };
  } catch (err) {
    logAppEvent(
      "voice",
      "voice_session_start_error",
      {
        tellerId,
        discipline,
        error: err instanceof Error ? err.message : String(err)
      },
      { sessionId, userId: lineUserId, level: "error" }
    );
    await pool
      .query(
        `update public.sessions
         set status = 'aborted',
             ended_at = now()
         where id = $1 and status = 'active'`,
        [sessionId]
      )
      .catch(() => {});
    throw err;
  }
}

export async function assertSessionOwnership(
  sessionId: string,
  lineUserId: string
): Promise<SessionOwnershipRow> {
  const pool = getPool();
  const res = await pool.query<SessionOwnershipRow>(
    `select id, user_id, status
     from public.sessions
     where id = $1::uuid`,
    [sessionId]
  );

  const row = res.rows[0];
  if (!row) {
    throw new SessionNotFoundError("ไม่พบเซสชันดูดวงนี้");
  }
  if (row.user_id !== lineUserId) {
    throw new SessionAuthError("ไม่มีสิทธิ์เข้าถึงเซสชันนี้");
  }
  return row;
}

export async function saveDrawnCardsAndLookup(
  sessionId: string,
  lineUserId: string,
  spreadType: SpreadType,
  picks: DrawnCardInput[]
): Promise<{
  spread: SpreadDefinition;
  cards: EnrichedDrawnCard[];
  toolResponseText: string;
}> {
  const session = await assertSessionOwnership(sessionId, lineUserId);
  if (session.status !== "active") {
    throw new SessionValidationError("เซสชันนี้ปิดไปแล้ว ไม่สามารถบันทึกไพ่เพิ่มได้");
  }

  const spread = getSpreadById(spreadType);
  if (picks.length !== spread.cardCount) {
    throw new SessionValidationError(
      `รูปแบบ ${spread.name} ต้องเลือกไพ่ ${spread.cardCount} ใบ (ได้รับ ${picks.length} ใบ)`
    );
  }

  const uniqueIds = new Set<number>();
  for (const p of picks) {
    if (p.cardId < 0 || p.cardId > 77 || !Number.isInteger(p.cardId)) {
      throw new SessionValidationError(`cardId ไม่ถูกต้อง: ${p.cardId}`);
    }
    if (uniqueIds.has(p.cardId)) {
      throw new SessionValidationError(`พบ cardId ซ้ำ: ${p.cardId}`);
    }
    uniqueIds.add(p.cardId);
  }

  const cardMap = await getTarotCardsByIds(Array.from(uniqueIds));
  const cards = buildEnrichedDrawnCards(spread, picks, cardMap);
  const toolResponseText = formatTarotReadingForModel(spread, cards);

  const pool = getPool();
  const prevRes = await pool.query<{ cards_drawn: { cards?: unknown } | null }>(
    `select cards_drawn
     from public.sessions
     where id = $1::uuid and user_id = $2`,
    [sessionId, lineUserId]
  );
  const prevRaw = prevRes.rows[0]?.cards_drawn?.cards;
  const prevCards = Array.isArray(prevRaw) ? prevRaw : [];
  const mergedCards = prevCards.length > 0 ? [...prevCards, ...cards].slice(0, 10) : cards;

  await pool.query(
    `update public.sessions
     set cards_drawn = $2::jsonb
     where id = $1::uuid and user_id = $3`,
    [sessionId, JSON.stringify({ spreadType, spreadName: spread.name, cards: mergedCards }), lineUserId]
  );

  return { spread, cards, toolResponseText };
}

export interface SessionTokenUsage {
  promptTokens: number;
  responseTokens: number;
}

export async function saveSessionCheckpoint(
  sessionId: string,
  lineUserId: string,
  transcript: TranscriptCheckpointItem[],
  durationSeconds?: number,
  usage?: SessionTokenUsage
): Promise<void> {
  await assertSessionOwnership(sessionId, lineUserId);
  const pool = getPool();
  await pool.query(
    `update public.sessions
     set transcript = $2::jsonb,
         duration_seconds = coalesce($3, duration_seconds),
         prompt_tokens = greatest(prompt_tokens, coalesce($5, 0)),
         response_tokens = greatest(response_tokens, coalesce($6, 0))
     where id = $1::uuid and user_id = $4`,
    [
      sessionId,
      JSON.stringify(transcript),
      typeof durationSeconds === "number" ? Math.max(0, Math.round(durationSeconds)) : null,
      lineUserId,
      typeof usage?.promptTokens === "number" ? Math.max(0, Math.round(usage.promptTokens)) : null,
      typeof usage?.responseTokens === "number" ? Math.max(0, Math.round(usage.responseTokens)) : null
    ]
  );
}

export async function endVoiceSession(
  sessionId: string,
  lineUserId: string,
  status: SessionEndStatus,
  durationSeconds?: number,
  transcript?: TranscriptCheckpointItem[],
  usage?: SessionTokenUsage
): Promise<void> {
  await assertSessionOwnership(sessionId, lineUserId);
  const pool = getPool();
  await pool.query(
    `update public.sessions
     set status = $2,
         ended_at = coalesce(ended_at, now()),
         duration_seconds = coalesce($3, duration_seconds),
         transcript = case
           when $4::jsonb is not null and jsonb_array_length($4::jsonb) > 0
             then $4::jsonb
           else transcript
         end,
         prompt_tokens = greatest(prompt_tokens, coalesce($6, 0)),
         response_tokens = greatest(response_tokens, coalesce($7, 0))
     where id = $1::uuid and user_id = $5`,
    [
      sessionId,
      status,
      typeof durationSeconds === "number" ? Math.max(0, Math.round(durationSeconds)) : null,
      transcript ? JSON.stringify(transcript) : null,
      lineUserId,
      typeof usage?.promptTokens === "number" ? Math.max(0, Math.round(usage.promptTokens)) : null,
      typeof usage?.responseTokens === "number" ? Math.max(0, Math.round(usage.responseTokens)) : null
    ]
  );
}

export interface SessionHistoryItem {
  id: string;
  fortune_teller_id: string | null;
  reading_type: string;
  status: string;
  started_at: string | null;
  ended_at: string | null;
  duration_seconds: number | null;
  cards_drawn: unknown;
  palm_analysis: StoredPalmAnalysis | null;
  ai_summary: string | null;
  summary_sent_at: string | null;
  created_at: string;
  accuracy_rating: "positive" | "neutral" | "negative" | null;
}

export interface UserSessionHistoryResult {
  user: {
    nickname: string | null;
    birth_date: string | null;
    astrology: ThaiAstrologyInfo | null;
    profile_summary: Record<string, unknown>;
    memory_state: UserMemoryState;
    memory_opt_out: boolean;
    memory_version: number;
    last_compacted_at: string | null;
  };
  sessions: SessionHistoryItem[];
}

export async function getUserSessionHistory(
  lineUserId: string,
  limit = 15
): Promise<UserSessionHistoryResult> {
  const user = await ensureUser(lineUserId);
  const safeLimit = Math.min(50, Math.max(1, Math.round(limit)));
  const pool = getPool();

  const res = await pool.query<SessionHistoryItem>(
    `select
       s.id::text as id,
       s.fortune_teller_id,
       coalesce(s.reading_type, 'tarot') as reading_type,
       s.status,
       s.started_at::text as started_at,
       s.ended_at::text as ended_at,
       s.duration_seconds,
       s.cards_drawn,
       s.palm_analysis,
       s.ai_summary,
       s.summary_sent_at::text as summary_sent_at,
       s.created_at::text as created_at,
       f.sentiment as accuracy_rating
     from public.sessions s
     left join public.session_feedback f
       on f.session_id = s.id and f.phase = 'followup'
     where s.user_id = $1
     order by s.created_at desc
     limit $2`,
    [lineUserId, safeLimit]
  );

  return {
    user: {
      nickname: user.nickname,
      birth_date: user.birth_date,
      astrology: computeThaiAstrology(user.birth_date),
      profile_summary: user.profile_summary ?? {},
      memory_state: normalizeMemoryState(user.memory_state, user.profile_summary),
      memory_opt_out: Boolean(user.memory_opt_out),
      memory_version: user.memory_version ?? 0,
      last_compacted_at: user.last_compacted_at ?? null
    },
    sessions: res.rows
  };
}

export interface LastDisciplineReading {
  sessionId: string;
  discipline: DisciplineSlug;
  createdAt: string;
  formattedDateTh: string;
  daysAgo: number;
  headline: string;
  caution: string | null;
  handSide?: "right" | "left" | null;
}

export interface LastReadingsSummary {
  palmistry: LastDisciplineReading | null;
  tarot: LastDisciplineReading | null;
  byDiscipline: Record<string, LastDisciplineReading>;
}

function getBangkokDateDayNumber(date: Date): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Bangkok",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).formatToParts(date);
  const pick = (t: Intl.DateTimeFormatPartTypes) =>
    Number(parts.find((p) => p.type === t)?.value ?? 0);
  return Math.floor(Date.UTC(pick("year"), pick("month") - 1, pick("day")) / 86_400_000);
}

function formatShortBangkokDateTh(date: Date): string {
  return date.toLocaleDateString("th-TH", {
    timeZone: "Asia/Bangkok",
    day: "numeric",
    month: "short"
  });
}

function extractReadingHeadlineFromRow(row: {
  reading_type: string;
  palm_analysis: StoredPalmAnalysis | null;
  ai_summary: string | null;
  cards_drawn: unknown;
}): string {
  if (row.reading_type === "palmistry" && row.palm_analysis?.headline) {
    return row.palm_analysis.headline.trim();
  }
  if (row.ai_summary) {
    const firstLine = row.ai_summary
      .split(/\r?\n/)
      .map((l) => l.trim())
      .find((l) => l.length > 0 && !l.startsWith("สิ่งที่ควรระวัง"));
    if (firstLine) {
      return firstLine.length > 72 ? `${firstLine.slice(0, 69)}...` : firstLine;
    }
  }
  const cd = row.cards_drawn as { spreadName?: string } | null;
  if (cd?.spreadName) {
    return cd.spreadName;
  }
  return row.reading_type === "palmistry"
    ? "ผลวิเคราะห์ลายมือล่าสุด"
    : "คำทำนายไพ่ทาโร่ล่าสุด";
}

/**
 * Fetches the user's most recent completed reading per discipline (palmistry & tarot)
 * with Bangkok calendar daysAgo for gentle guidance & daily horoscope personalization.
 */
export async function getLatestReadingsByDiscipline(
  lineUserId: string
): Promise<LastReadingsSummary> {
  const pool = getPool();
  const res = await pool.query<{
    id: string;
    reading_type: string;
    palm_analysis: StoredPalmAnalysis | null;
    ai_summary: string | null;
    cards_drawn: unknown;
    created_at: string;
  }>(
    `select distinct on (coalesce(s.reading_type, 'tarot'))
       s.id::text as id,
       coalesce(s.reading_type, 'tarot') as reading_type,
       s.palm_analysis,
       s.ai_summary,
       s.cards_drawn,
       s.created_at::text as created_at
     from public.sessions s
     where s.user_id = $1
       and s.status in ('completed', 'timeout')
       and (
         s.palm_analysis is not null
         or s.ai_summary is not null
         or (
           jsonb_typeof(s.cards_drawn) = 'object'
           and jsonb_array_length(coalesce(s.cards_drawn->'cards', '[]'::jsonb)) > 0
         )
       )
     order by coalesce(s.reading_type, 'tarot'), s.created_at desc`,
    [lineUserId]
  );

  const todayDayNum = getBangkokDateDayNumber(new Date());
  const byDiscipline: Record<string, LastDisciplineReading> = {};

  for (const row of res.rows) {
    const dt = new Date(row.created_at);
    const daysAgo = Number.isNaN(dt.getTime())
      ? 0
      : Math.max(0, todayDayNum - getBangkokDateDayNumber(dt));
    const formattedDateTh = Number.isNaN(dt.getTime())
      ? ""
      : formatShortBangkokDateTh(dt);
    const discipline = (row.reading_type || "tarot").trim() || "tarot";
    const entry: LastDisciplineReading = {
      sessionId: row.id,
      discipline,
      createdAt: row.created_at,
      formattedDateTh,
      daysAgo,
      headline: extractReadingHeadlineFromRow(row),
      caution:
        discipline === "palmistry" ? row.palm_analysis?.caution ?? null : null,
      handSide:
        discipline === "palmistry"
          ? row.palm_analysis?.handSide ?? null
          : null
    };
    byDiscipline[discipline] = entry;
  }

  return {
    palmistry: byDiscipline.palmistry ?? null,
    tarot: byDiscipline.tarot ?? null,
    byDiscipline
  };
}
