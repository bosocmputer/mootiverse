import { GoogleGenAI, ThinkingLevel } from "@google/genai";
import { getPool } from "../db/pool.js";
import { env } from "../env.js";
import { getAppSettings } from "./admin.js";
import { computeThaiAstrology } from "./astrology.js";
import {
  getBangkokDateInfo,
  getExistingDailyHoroscopeForUser,
  getPersonalizedDailyCautionForUser,
  revealDailyHoroscopeCardForUser
} from "./daily-horoscope.js";
import {
  buildBirthdayFlexMessage,
  buildDailyHoroscopeFlexMessage,
  buildDailyHoroscopePickFlexMessage,
  buildFollowUpFlexMessage,
  buildUpcomingEventNudgeFlexMessage,
  buildWeeklyCautionFlexMessage,
  type LineFlexMessage,
  pushLineMessages
} from "./line.js";
import { logAppEvent } from "./diagnostic-log.js";
import {
  extractThaiEventTimeMinutes,
  normalizeMemoryState,
  type UpcomingEventItem
} from "./memory.js";
import { getLatestReadingsByDiscipline } from "./sessions.js";

export interface UserNotificationPrefs {
  notifications_enabled: boolean;
  daily_horoscope_enabled: boolean;
}

export interface RetentionStats {
  dailySubscribers: number;
  notificationsActive: number;
  followupsSentMonth: number;
  pausedByTwoStrike: number;
}

let retentionTickRunning = false;

/**
 * Records active user engagement and resets consecutive-ignored push counters.
 */
export async function recordUserActivity(lineUserId: string): Promise<void> {
  const pool = getPool();
  await pool.query(
    `update public.users
     set last_user_activity_at = now(),
         consecutive_ignored_pushes = 0,
         consecutive_ignored_daily_pushes = 0,
         updated_at = now()
     where line_user_id = $1`,
    [lineUserId]
  );
}

export async function getUserNotificationPrefs(
  lineUserId: string
): Promise<UserNotificationPrefs> {
  const pool = getPool();
  const res = await pool.query<UserNotificationPrefs>(
    `select
       coalesce(notifications_enabled, true) as notifications_enabled,
       coalesce(daily_horoscope_enabled, false) as daily_horoscope_enabled
     from public.users
     where line_user_id = $1`,
    [lineUserId]
  );
  return (
    res.rows[0] ?? {
      notifications_enabled: true,
      daily_horoscope_enabled: false
    }
  );
}

export async function setUserNotificationPrefs(
  lineUserId: string,
  patch: Partial<UserNotificationPrefs>
): Promise<UserNotificationPrefs> {
  const pool = getPool();
  const enableDaily = patch.daily_horoscope_enabled === true;
  const res = await pool.query<UserNotificationPrefs>(
    `update public.users
     set
       notifications_enabled = coalesce($2, notifications_enabled),
       daily_horoscope_enabled = coalesce($3, daily_horoscope_enabled),
       consecutive_ignored_daily_pushes = case
         when $4 then 0
         else consecutive_ignored_daily_pushes
       end,
       updated_at = now()
     where line_user_id = $1
     returning
       coalesce(notifications_enabled, true) as notifications_enabled,
       coalesce(daily_horoscope_enabled, false) as daily_horoscope_enabled`,
    [
      lineUserId,
      typeof patch.notifications_enabled === "boolean"
        ? patch.notifications_enabled
        : null,
      typeof patch.daily_horoscope_enabled === "boolean"
        ? patch.daily_horoscope_enabled
        : null,
      enableDaily
    ]
  );
  return (
    res.rows[0] ?? {
      notifications_enabled: true,
      daily_horoscope_enabled: false
    }
  );
}

async function fetchUserDailyMeta(lineUserId: string): Promise<{
  nickname: string | null;
  birth_date: string | null;
  daily_horoscope_enabled: boolean;
}> {
  const pool = getPool();
  const userRes = await pool.query<{
    nickname: string | null;
    birth_date: string | null;
    daily_horoscope_enabled: boolean;
  }>(
    `select
       nickname,
       birth_date::text as birth_date,
       coalesce(daily_horoscope_enabled, false) as daily_horoscope_enabled
     from public.users
     where line_user_id = $1`,
    [lineUserId]
  );
  return (
    userRes.rows[0] ?? {
      nickname: null,
      birth_date: null,
      daily_horoscope_enabled: false
    }
  );
}

export async function buildDailyHoroscopeMessageForUser(
  lineUserId: string,
  options?: { forcePicker?: boolean }
): Promise<LineFlexMessage> {
  const [user, lastReadings] = await Promise.all([
    fetchUserDailyMeta(lineUserId),
    getLatestReadingsByDiscipline(lineUserId).catch(() => ({
      palmistry: null,
      tarot: null
    }))
  ]);
  const astro = computeThaiAstrology(user.birth_date);

  if (!options?.forcePicker) {
    const existing = await getExistingDailyHoroscopeForUser(
      lineUserId,
      undefined,
      user.birth_date
    );
    if (existing) {
      return buildDailyHoroscopeFlexMessage({
        horoscope: existing,
        nickname: user.nickname,
        zodiacTh: astro?.zodiacTh ?? null,
        dailyHoroscopeEnabled: user.daily_horoscope_enabled,
        latestPalmDaysAgo: lastReadings.palmistry?.daysAgo ?? null,
        liffUrl: env.PUBLIC_LIFF_URL
      });
    }
  }

  const dateInfo = getBangkokDateInfo();
  const personalCaution = await getPersonalizedDailyCautionForUser(lineUserId, {
    dateIso: dateInfo.dateIso
  });
  return buildDailyHoroscopePickFlexMessage({
    dateInfo,
    personalCaution,
    nickname: user.nickname,
    zodiacTh: astro?.zodiacTh ?? null,
    dailyHoroscopeEnabled: user.daily_horoscope_enabled
  });
}

export async function revealDailyHoroscopeMessageForUser(
  lineUserId: string,
  chosenSlot: 1 | 2 | 3
): Promise<LineFlexMessage> {
  const [user, { horoscope, alreadyDrawn }, lastReadings] = await Promise.all([
    fetchUserDailyMeta(lineUserId),
    revealDailyHoroscopeCardForUser({
      lineUserId,
      chosenSlot
    }),
    getLatestReadingsByDiscipline(lineUserId).catch(() => ({
      palmistry: null,
      tarot: null
    }))
  ]);
  const astro = computeThaiAstrology(user.birth_date);
  const resolvedHoroscope = user.birth_date
    ? (await getExistingDailyHoroscopeForUser(
        lineUserId,
        horoscope.dateIso,
        user.birth_date
      )) ?? horoscope
    : horoscope;

  return buildDailyHoroscopeFlexMessage({
    horoscope: resolvedHoroscope,
    nickname: user.nickname,
    zodiacTh: astro?.zodiacTh ?? null,
    dailyHoroscopeEnabled: user.daily_horoscope_enabled,
    latestPalmDaysAgo: lastReadings.palmistry?.daysAgo ?? null,
    liffUrl: env.PUBLIC_LIFF_URL,
    alreadyDrawnNote: alreadyDrawn
  });
}

export async function sendDailyHoroscopeToUser(
  lineUserId: string,
  options?: { forcePicker?: boolean }
): Promise<void> {
  const message = await buildDailyHoroscopeMessageForUser(lineUserId, options);
  const res = await pushLineMessages(lineUserId, [message]);
  if (!res.sent) {
    throw new Error(res.error || "Failed to push daily horoscope message.");
  }
}

export async function getRetentionStats(): Promise<RetentionStats> {
  const pool = getPool();
  const [usersRes, followupRes] = await Promise.all([
    pool.query<{
      daily_subscribers: number;
      notifications_active: number;
      paused_by_two_strike: number;
    }>(
      `select
         count(*) filter (
           where is_beta_allowed = true
             and coalesce(notifications_enabled, true) = true
             and coalesce(daily_horoscope_enabled, false) = true
             and coalesce(consecutive_ignored_daily_pushes, 0) < 2
         )::int as daily_subscribers,
         count(*) filter (
           where is_beta_allowed = true and coalesce(notifications_enabled, true) = true
         )::int as notifications_active,
         count(*) filter (
           where is_beta_allowed = true
             and coalesce(notifications_enabled, true) = true
             and coalesce(consecutive_ignored_pushes, 0) >= 2
         )::int as paused_by_two_strike
       from public.users`
    ),
    pool.query<{ count: number }>(
      `select count(*)::int as count
       from public.sessions
       where followup_sent_at >= (date_trunc('month', now() at time zone 'Asia/Bangkok') at time zone 'Asia/Bangkok')`
    )
  ]);

  const uRow = usersRes.rows[0];
  return {
    dailySubscribers: uRow?.daily_subscribers ?? 0,
    notificationsActive: uRow?.notifications_active ?? 0,
    followupsSentMonth: followupRes.rows[0]?.count ?? 0,
    pausedByTwoStrike: uRow?.paused_by_two_strike ?? 0
  };
}

function extractPrimaryCardLabel(cardsDrawn: unknown): string | null {
  if (!cardsDrawn || typeof cardsDrawn !== "object") return null;
  const rawCards = (cardsDrawn as { cards?: unknown }).cards;
  if (!Array.isArray(rawCards) || rawCards.length === 0) return null;
  const first = rawCards[0] as {
    nameTh?: string;
    nameEn?: string;
    orientationLabel?: string;
  };
  const name = (first?.nameTh || first?.nameEn || "").trim();
  if (!name) return null;
  const orient = first?.orientationLabel?.trim();
  return orient ? `${name} (${orient})` : name;
}

function extractPalmContextLabel(palmAnalysis: unknown): string | null {
  if (!palmAnalysis || typeof palmAnalysis !== "object") return null;
  const obj = palmAnalysis as {
    headline?: unknown;
    handSide?: unknown;
  };
  const headline =
    typeof obj.headline === "string" && obj.headline.trim().length > 0
      ? obj.headline.trim()
      : "";
  const handLabel =
    obj.handSide === "left" ? "มือซ้าย" : obj.handSide === "right" ? "มือขวา" : "";
  if (headline && handLabel) return `${handLabel} · ${headline}`;
  return headline || (handLabel ? `ดูลายมือ (${handLabel})` : null);
}

async function generateFollowUpText(params: {
  nickname: string | null;
  aiSummary: string;
  readingType: string;
  contextLabel: string | null;
}): Promise<string> {
  const greetingName = params.nickname?.trim()
    ? `สวัสดีค่ะคุณ${params.nickname.trim()}`
    : "สวัสดีค่ะ";
  const isPalm = params.readingType === "palmistry";
  const contextNote = params.contextLabel
    ? isPalm
      ? `จากรอบสแกนลายมือ (${params.contextLabel})`
      : `ตอนนั้นได้ไพ่${params.contextLabel}`
    : isPalm
      ? "จากรอบสแกนลายมือครั้งล่าสุด"
      : "จากรอบเปิดไพ่ครั้งล่าสุด";
  const fallback = `${greetingName} ทีม Mootiverse (มูติเวิร์ส) แวะมาถามไถ่เบาๆ นะคะ ${contextNote} ไม่แน่ใจว่าช่วงนี้เรื่องที่ดูกันไว้คืบหน้าหรือสบายใจขึ้นบ้างหรือยัง พิมพ์เล่าให้ฟังในแชตนี้ได้เสมอนะคะ`;

  const apiKey = env.GEMINI_API_KEY.trim();
  if (!apiKey) return fallback;

  try {
    const ai = new GoogleGenAI({ apiKey });
    const sessionKindDesc = isPalm
      ? "สแกนดูลายมือ (หัตถศาสตร์) กับหมอดูคำออย"
      : "เปิดไพ่ทาโร่กับเซีย (Seer)";
    const prompt = [
      `คุณคือนักพยากรณ์และผู้ดูแลลูกดวงประจำ "Mootiverse (มูติเวิร์ส)" กำลังทักถามไถ่ลูกดวงอย่างอบอุ่นหลัง${sessionKindDesc}ไปแล้ว 5-7 วัน`,
      `สรรพนามเรียก: ${params.nickname?.trim() ? `คุณ${params.nickname.trim()}` : "ละสรรพนามอย่างสุภาพ ห้ามพูดคำว่า ค่ะคุณ ลอยๆ"}`,
      params.contextLabel
        ? isPalm
          ? `หัวข้อลายมือรอบนั้น: ${params.contextLabel}`
          : `ไพ่เด่นรอบนั้น: ${params.contextLabel}`
        : "",
      `สรุปเรื่องที่เคยดูไว้: ${params.aiSummary.slice(0, 450)}`,
      "",
      "เขียนข้อความทักถามไถ่ 2 ประโยคสั้น อบอุ่น เป็นกันเอง เหมือนคนรู้จักถามไถ่ด้วยความห่วงใย ไม่กดดัน ไม่ขายของ และห้ามใช้ Markdown"
    ]
      .filter(Boolean)
      .join("\n");

    const thinkingConfig = env.GEMINI_TEXT_MODEL.includes("gemini-3")
      ? { thinkingLevel: ThinkingLevel.MINIMAL }
      : { thinkingBudget: 0 };

    const response = await ai.models.generateContent({
      model: env.GEMINI_TEXT_MODEL,
      contents: prompt,
      config: {
        temperature: 0.7,
        maxOutputTokens: 220,
        thinkingConfig
      }
    });

    const text = (response.text ?? "")
      .replace(/\*\*/g, "")
      .replace(/[#_`~]/g, "")
      .replace(/\s+/g, " ")
      .trim();
    return text.slice(0, 320) || fallback;
  } catch (err) {
    console.warn(
      "[Retention] Follow-up copy generation failed, using fallback:",
      err instanceof Error ? err.message : String(err)
    );
    return fallback;
  }
}

async function runMorningHoroscopeTick(dateIso: string): Promise<void> {
  const pool = getPool();
  const usersRes = await pool.query<{
    line_user_id: string;
    nickname: string | null;
    birth_date: string | null;
    consecutive_ignored_daily_pushes: number;
  }>(
    `select
       line_user_id,
       nickname,
       birth_date::text as birth_date,
       coalesce(consecutive_ignored_daily_pushes, 0)::int as consecutive_ignored_daily_pushes
     from public.users
     where is_beta_allowed = true
       and coalesce(notifications_enabled, true) = true
       and coalesce(daily_horoscope_enabled, false) = true
       and coalesce(consecutive_ignored_daily_pushes, 0) < 2
       and (companion_mode_updated_at is null or companion_mode_updated_at < now() - interval '12 hours')
       and (last_daily_sent_date is null or last_daily_sent_date < $1::date)
       and (last_push_sent_date is null or last_push_sent_date < $1::date)
       and not exists (
         select 1
         from public.user_daily_horoscopes h
         where h.user_id = public.users.line_user_id
           and h.horoscope_date = $1::date
       )
     order by updated_at asc
     limit 50`,
    [dateIso]
  );

  if (usersRes.rows.length === 0) return;

  const dateInfo = getBangkokDateInfo();
  for (const user of usersRes.rows) {
    const astro = computeThaiAstrology(user.birth_date);
    const personalCaution = await getPersonalizedDailyCautionForUser(user.line_user_id, {
      dateIso
    });
    const isFinalBeforePause = user.consecutive_ignored_daily_pushes >= 1;
    const flex = buildDailyHoroscopePickFlexMessage({
      dateInfo,
      personalCaution,
      nickname: user.nickname,
      zodiacTh: astro?.zodiacTh ?? null,
      dailyHoroscopeEnabled: true,
      isFinalBeforePause
    });

    const pushRes = await pushLineMessages(user.line_user_id, [flex]);
    if (pushRes.sent) {
      await pool.query(
        `update public.users
         set last_daily_sent_date = $2::date,
             last_push_sent_date = $2::date,
             consecutive_ignored_daily_pushes = coalesce(consecutive_ignored_daily_pushes, 0) + 1,
             updated_at = now()
         where line_user_id = $1`,
        [user.line_user_id, dateIso]
      );
    } else if (pushRes.error) {
      console.warn(
        `[Retention] Daily horoscope push skipped for ${user.line_user_id}: ${pushRes.error}`
      );
    }
  }
}

async function runWeeklyCautionTick(todayIso: string): Promise<void> {
  const pool = getPool();
  const usersRes = await pool.query<{
    line_user_id: string;
    nickname: string | null;
    birth_date: string | null;
  }>(
    `select
       line_user_id,
       nickname,
       birth_date::text as birth_date
     from public.users
     where is_beta_allowed = true
       and coalesce(notifications_enabled, true) = true
       and (
         coalesce(daily_horoscope_enabled, false) = false
         or coalesce(consecutive_ignored_daily_pushes, 0) >= 2
       )
       and coalesce(consecutive_ignored_pushes, 0) < 2
       and (last_push_sent_date is null or last_push_sent_date < $1::date)
       and (
         last_weekly_caution_sent_date is null
         or last_weekly_caution_sent_date <= ($1::date - interval '6 days')
       )
       and (birth_date is not null or last_user_activity_at is not null)
     order by updated_at asc
     limit 30`,
    [todayIso]
  );

  if (usersRes.rows.length === 0) return;

  const dateInfo = getBangkokDateInfo();
  for (const user of usersRes.rows) {
    const astro = computeThaiAstrology(user.birth_date);
    const personalCaution = await getPersonalizedDailyCautionForUser(user.line_user_id, {
      dateIso: todayIso,
      isWeekly: true
    });
    const flex = buildWeeklyCautionFlexMessage({
      personalCaution,
      formattedDateTh: dateInfo.formattedDateTh,
      nickname: user.nickname,
      zodiacTh: astro?.zodiacTh ?? null,
      liffUrl: env.PUBLIC_LIFF_URL
    });

    const pushRes = await pushLineMessages(user.line_user_id, [flex]);
    if (pushRes.sent) {
      await pool.query(
        `update public.users
         set last_weekly_caution_sent_date = $2::date,
             last_push_sent_date = $2::date,
             consecutive_ignored_pushes = coalesce(consecutive_ignored_pushes, 0) + 1,
             updated_at = now()
         where line_user_id = $1`,
        [user.line_user_id, todayIso]
      );
    } else if (pushRes.error) {
      console.warn(
        `[Retention] Weekly caution push skipped for ${user.line_user_id}: ${pushRes.error}`
      );
    }
  }
}

async function runBirthdayTick(
  month: number,
  day: number,
  year: number,
  todayIso: string
): Promise<void> {
  const pool = getPool();
  const usersRes = await pool.query<{
    line_user_id: string;
    nickname: string | null;
    birth_date: string | null;
  }>(
    `select
       line_user_id,
       nickname,
       birth_date::text as birth_date
     from public.users
     where is_beta_allowed = true
       and coalesce(notifications_enabled, true) = true
       and birth_date is not null
       and extract(month from birth_date) = $1
       and extract(day from birth_date) = $2
       and coalesce(last_birthday_sent_year, 0) < $3
     limit 30`,
    [month, day, year]
  );

  for (const user of usersRes.rows) {
    const astro = computeThaiAstrology(user.birth_date);
    const flex = buildBirthdayFlexMessage({
      nickname: user.nickname,
      zodiacLabel: astro?.label ?? null,
      liffUrl: env.PUBLIC_LIFF_URL
    });

    const pushRes = await pushLineMessages(user.line_user_id, [flex]);
    if (pushRes.sent) {
      await pool.query(
        `update public.users
         set last_birthday_sent_year = $2,
             last_push_sent_date = $3::date,
             updated_at = now()
         where line_user_id = $1`,
        [user.line_user_id, year, todayIso]
      );
    }
  }
}

async function runFollowUpTick(todayIso: string): Promise<void> {
  const pool = getPool();
  const candidates = await pool.query<{
    session_id: string;
    line_user_id: string;
    nickname: string | null;
    ai_summary: string;
    cards_drawn: unknown;
    reading_type: string | null;
    palm_analysis: unknown;
  }>(
    `select distinct on (u.line_user_id)
       s.id::text as session_id,
       u.line_user_id,
       u.nickname,
       s.ai_summary,
       s.cards_drawn,
       s.reading_type,
       s.palm_analysis
     from public.users u
     join public.sessions s on s.user_id = u.line_user_id
     where u.is_beta_allowed = true
       and coalesce(u.notifications_enabled, true) = true
       and coalesce(u.consecutive_ignored_pushes, 0) < 2
       and (u.last_push_sent_date is null or u.last_push_sent_date < $1::date)
       and (u.last_followup_sent_at is null or u.last_followup_sent_at < now() - interval '7 days')
       and s.status in ('completed', 'timeout')
       and coalesce(s.reading_type, 'tarot') <> 'companion'
       and s.ai_summary is not null
       and s.followup_sent_at is null
       and s.created_at between now() - interval '7 days' and now() - interval '5 days'
       and coalesce(u.last_user_activity_at, s.created_at) < now() - interval '48 hours'
     order by u.line_user_id, s.created_at desc
     limit 15`,
    [todayIso]
  );

  for (const row of candidates.rows) {
    const readingType = (row.reading_type ?? "").trim() || "tarot";
    const contextLabel =
      readingType === "palmistry"
        ? extractPalmContextLabel(row.palm_analysis)
        : extractPrimaryCardLabel(row.cards_drawn);
    const messageText = await generateFollowUpText({
      nickname: row.nickname,
      aiSummary: row.ai_summary,
      readingType,
      contextLabel
    });

    const flex = buildFollowUpFlexMessage({
      sessionId: row.session_id,
      messageText,
      cardSummaryLabel: contextLabel
        ? readingType === "palmistry"
          ? `สแกนลายมือรอบนั้น: ${contextLabel}`
          : `ไพ่เด่นรอบนั้น: ${contextLabel}`
        : null,
      readingType,
      liffUrl: env.PUBLIC_LIFF_URL
    });

    const pushRes = await pushLineMessages(row.line_user_id, [flex]);
    if (pushRes.sent) {
      await Promise.all([
        pool.query(
          `update public.sessions
           set followup_sent_at = now()
           where id = $1::uuid`,
          [row.session_id]
        ),
        pool.query(
          `update public.users
           set last_followup_sent_at = now(),
               last_push_sent_date = $2::date,
               consecutive_ignored_pushes = coalesce(consecutive_ignored_pushes, 0) + 1,
               updated_at = now()
           where line_user_id = $1`,
          [row.line_user_id, todayIso]
        )
      ]);
    } else if (pushRes.error) {
      console.warn(
        `[Retention] Follow-up push skipped for ${row.line_user_id}: ${pushRes.error}`
      );
    }
  }
}

const MS_PER_DAY = 24 * 60 * 60 * 1000;

function parseIsoDayUtcMs(iso: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso.trim());
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  const ms = Date.UTC(y, mo - 1, d);
  const dt = new Date(ms);
  if (
    dt.getUTCFullYear() !== y ||
    dt.getUTCMonth() !== mo - 1 ||
    dt.getUTCDate() !== d
  ) {
    return null;
  }
  return ms;
}

export function classifyUpcomingEventNudge(
  event: UpcomingEventItem,
  todayIso: string,
  options?: { nowMinuteOfDay?: number; inDigestWindow?: boolean }
): "pre_event" | "post_event" | null {
  const evMs = parseIsoDayUtcMs(event.eventDate);
  const todayMs = parseIsoDayUtcMs(todayIso);
  if (evMs === null || todayMs === null) return null;

  const diffDays = Math.round((evMs - todayMs) / MS_PER_DAY);
  const inDigestWindow = options?.inDigestWindow ?? true;
  const eventTimeMin = extractThaiEventTimeMinutes(event.title, event.note);

  if (diffDays === -2 && !event.checkedInAt) {
    return inDigestWindow ? "post_event" : null;
  }

  if (!event.remindedAt) {
    if (eventTimeMin !== null) {
      if (diffDays !== 0) return null;
      if (options?.nowMinuteOfDay === undefined) {
        return "pre_event";
      }
      const startMin = Math.max(0, eventTimeMin - 30);
      const endMin = Math.min(23 * 60 + 59, eventTimeMin + 5);
      return options.nowMinuteOfDay >= startMin &&
        options.nowMinuteOfDay <= endMin
        ? "pre_event"
        : null;
    }
    if ((diffDays === 1 || diffDays === 0) && inDigestWindow) {
      return "pre_event";
    }
  }
  return null;
}

async function runUpcomingEventNudgeTick(
  todayIso: string,
  nowMinuteOfDay: number,
  inDigestWindow: boolean
): Promise<void> {
  const pool = getPool();
  // User-requested appointment reminders deduplicate per-event via remindedAt / checkedInAt,
  // so they intentionally bypass the 1-push/day cap used by automated morning horoscopes.
  const candidates = await pool.query<{
    line_user_id: string;
    nickname: string | null;
    birth_date: string | null;
    memory_state: unknown;
    profile_summary: Record<string, unknown> | null;
  }>(
    `select
       line_user_id,
       nickname,
       birth_date::text as birth_date,
       memory_state,
       profile_summary
     from public.users
     where is_beta_allowed = true
       and coalesce(notifications_enabled, true) = true
       and coalesce(memory_opt_out, false) = false
       and jsonb_typeof(memory_state->'upcomingEvents') = 'array'
       and jsonb_array_length(memory_state->'upcomingEvents') > 0
     order by updated_at asc
     limit 30`
  );

  for (const row of candidates.rows) {
    const state = normalizeMemoryState(
      row.memory_state,
      row.profile_summary,
      todayIso
    );
    if (state.upcomingEvents.length === 0) continue;

    let targetIndex = -1;
    let nudgeKind: "pre_event" | "post_event" | null = null;
    for (let i = 0; i < state.upcomingEvents.length; i += 1) {
      const kind = classifyUpcomingEventNudge(state.upcomingEvents[i]!, todayIso, {
        nowMinuteOfDay,
        inDigestWindow
      });
      if (kind) {
        targetIndex = i;
        nudgeKind = kind;
        break;
      }
    }

    if (targetIndex < 0 || !nudgeKind) continue;
    const ev = state.upcomingEvents[targetIndex]!;
    const evDateInfo = getBangkokDateInfo(
      new Date(`${ev.eventDate}T12:00:00+07:00`)
    );
    const preCaution =
      nudgeKind === "pre_event"
        ? await getPersonalizedDailyCautionForUser(row.line_user_id, {
            dateIso: todayIso
          }).catch(() => null)
        : null;

    const flex = buildUpcomingEventNudgeFlexMessage({
      kind: nudgeKind,
      nickname: row.nickname,
      eventTitle: ev.title,
      eventDateTh: evDateInfo.formattedDateTh,
      cautionNote: preCaution?.caution ?? null,
      liffUrl: env.PUBLIC_LIFF_URL
    });

    const pushRes = await pushLineMessages(row.line_user_id, [flex]);
    const eventTimeMin = extractThaiEventTimeMinutes(ev.title, ev.note);
    logAppEvent(
      "retention",
      "event_nudge_push",
      {
        eventId: ev.id,
        eventDate: ev.eventDate,
        eventTimeMin,
        nudgeKind,
        sent: pushRes.sent,
        error: pushRes.error ?? null
      },
      {
        userId: row.line_user_id,
        level: pushRes.error ? "warn" : "info"
      }
    );
    if (pushRes.sent) {
      const stampedAt = new Date().toISOString();
      const updatedEvents = state.upcomingEvents.map((item, idx) => {
        if (idx !== targetIndex) return item;
        return nudgeKind === "pre_event"
          ? { ...item, remindedAt: stampedAt }
          : { ...item, checkedInAt: stampedAt };
      });
      const nextState = {
        ...state,
        upcomingEvents: updatedEvents
      };
      await pool.query(
        `update public.users
         set memory_state = $2::jsonb,
             updated_at = now()
         where line_user_id = $1`,
        [row.line_user_id, JSON.stringify(nextState)]
      );
    } else if (pushRes.error) {
      console.warn(
        `[Retention] Event nudge skipped for ${row.line_user_id}: ${pushRes.error}`
      );
    }
  }
}

/**
 * Periodic retention scheduler checking Bangkok wall-clock windows:
 * - 07:30-08:59: Opt-in daily horoscope + personalized caution (2-day auto-pause)
 * - Mon 08:00-08:59: Weekly personalized caution push (for daily opt-outs / paused users)
 * - 08:30-09:59: Annual birthday card
 * - 08:00-10:30 & 19:00-20:30: Pre-event / post-event milestone nudges (bypasses 1-push/day cap via per-event remindedAt/checkedInAt)
 * - 19:30-20:30: 5-day post-reading personalized follow-up (max 1/week, 2-strike auto-pause)
 * Automated daily/weekly/followup pushes share a global 1-push/day cap per user.
 */
export async function runRetentionTick(): Promise<void> {
  if (retentionTickRunning) return;
  retentionTickRunning = true;

  try {
    const [settings, nowBkk] = await Promise.all([
      getAppSettings(),
      Promise.resolve(getBangkokDateInfo())
    ]);

    const inMorningWindow =
      (nowBkk.hour === 7 && nowBkk.minute >= 30) || nowBkk.hour === 8;
    if (settings.enable_daily_horoscope_push && inMorningWindow) {
      await runMorningHoroscopeTick(nowBkk.dateIso);
    }

    if (settings.enable_followup_push && nowBkk.weekdayIndex === 1 && nowBkk.hour === 8) {
      await runWeeklyCautionTick(nowBkk.dateIso);
    }

    const inBirthdayWindow =
      (nowBkk.hour === 8 && nowBkk.minute >= 30) || nowBkk.hour === 9;
    if (settings.enable_birthday_push && inBirthdayWindow) {
      await runBirthdayTick(nowBkk.month, nowBkk.day, nowBkk.year, nowBkk.dateIso);
    }

    const inEventNudgeWindow =
      nowBkk.hour === 8 ||
      nowBkk.hour === 9 ||
      (nowBkk.hour === 10 && nowBkk.minute <= 30) ||
      nowBkk.hour === 19 ||
      (nowBkk.hour === 20 && nowBkk.minute <= 30);
    if (settings.enable_followup_push) {
      await runUpcomingEventNudgeTick(
        nowBkk.dateIso,
        nowBkk.hour * 60 + nowBkk.minute,
        inEventNudgeWindow
      );
    }

    const inEveningWindow =
      (nowBkk.hour === 19 && nowBkk.minute >= 30) ||
      (nowBkk.hour === 20 && nowBkk.minute <= 30);
    if (settings.enable_followup_push && inEveningWindow) {
      await runFollowUpTick(nowBkk.dateIso);
    }
  } finally {
    retentionTickRunning = false;
  }
}
