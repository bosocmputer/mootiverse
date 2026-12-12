import { getPool } from "../db/pool.js";
import { env } from "../env.js";
import { getFeedbackAnalytics, type FeedbackSummaryStats } from "./feedback.js";
import {
  getLineOaQuota,
  getLineUserProfile,
  type LineOaQuotaInfo
} from "./line.js";
import { getPalmStorageStats, type PalmStorageStats } from "./palm-storage.js";
import { getRetentionStats, type RetentionStats } from "./retention.js";
import {
  formatUserMemoryForPrompt,
  normalizeMemoryState,
  type UserMemoryState
} from "./memory.js";

export interface AppSettings {
  auto_allow_new_users: boolean;
  daily_chat_limit: number;
  daily_session_limit: number;
  global_daily_session_limit: number;
  max_session_seconds: number;
  companion_max_session_seconds: number;
  gemini_voice: string;
  companion_voice: string;
  enable_affective_dialog: boolean;
  enable_daily_horoscope_push: boolean;
  enable_followup_push: boolean;
  enable_birthday_push: boolean;
  enable_memory_compaction: boolean;
  enable_feedback_learning: boolean;
}

export interface AiCostPeriod {
  promptTokens: number;
  responseTokens: number;
  estimatedUsd: number;
  estimatedThb: number;
}

export interface AiCostSummary {
  exchangeRateThb: number;
  today: AiCostPeriod;
  month: AiCostPeriod;
}

export interface AdminMemoryStats {
  usersWithMemory: number;
  usersWithStylePref: number;
  usersOptedOut: number;
  pendingCompactionCount: number;
  compactedUsersCount: number;
  avgMemoryChars: number;
  maxMemoryChars: number;
  chatLogsTotal: number;
  companionChatLogsTotal: number;
  lastCompactedAt: string | null;
}

export interface AdminUserMemoryDetail {
  lineUserId: string;
  displayName: string | null;
  nickname: string | null;
  memoryOptOut: boolean;
  memoryVersion: number;
  sessionsSinceCompaction: number;
  lastCompactedAt: string | null;
  state: UserMemoryState;
  renderedChars: number;
}

export type DailyOpenStatus = "opened" | "pending" | "not_sent" | "opted_out";

export interface AdminDailyTrackerItem {
  line_user_id: string;
  display_name: string | null;
  nickname: string | null;
  daily_horoscope_enabled: boolean;
  sent_today: boolean;
  status: DailyOpenStatus;
  chosen_slot: number | null;
  card_name_th: string | null;
  drawn_at: string | null;
}

export interface AdminDailyTracker {
  dateIso: string;
  sentToday: number;
  openedToday: number;
  pendingToday: number;
  notSentToday: number;
  optedOutCount: number;
  openRatePct: number;
  items: AdminDailyTrackerItem[];
}

export interface AdminUserItem {
  line_user_id: string;
  display_name: string | null;
  picture_url: string | null;
  nickname: string | null;
  is_beta_allowed: boolean;
  quota_reset_at: string | null;
  created_at: string;
  sessions_today: number;
  total_sessions: number;
  active_sessions: number;
  chats_today: number;
  memory_chars: number;
  memory_version: number;
  sessions_since_compaction: number;
  memory_opt_out: boolean;
  style_tone: string | null;
  last_compacted_at: string | null;
  daily_status_today: DailyOpenStatus;
}

export interface AdminOverviewResponse {
  settings: AppSettings;
  lineQuota: LineOaQuotaInfo;
  aiCost: AiCostSummary;
  retention: RetentionStats;
  feedback: FeedbackSummaryStats;
  palmStorage: PalmStorageStats;
  memoryStats: AdminMemoryStats;
  dailyTracker: AdminDailyTracker;
  stats: {
    totalUsers: number;
    allowedUsers: number;
    sessionsToday: number;
    globalSessionsToday: number;
    totalSessions: number;
    palmSessionsToday: number;
    tarotSessionsToday: number;
    palmSessionsTotal: number;
    tarotSessionsTotal: number;
    disciplineBreakdown: Record<string, { today: number; total: number }>;
    chatsToday: number;
    companionChatsToday: number;
    companionChatsTotal: number;
    companionActiveUsers: number;
    companionSessionsToday: number;
    companionSessionsTotal: number;
  };
  users: AdminUserItem[];
}

const USD_TO_THB = 34.5;

function computeAiCostPeriod(args: {
  totalPrompt: number;
  totalResponse: number;
  voicePrompt: number;
  voiceResponse: number;
}): AiCostPeriod {
  const textPrompt = Math.max(0, args.totalPrompt - args.voicePrompt);
  const textResponse = Math.max(0, args.totalResponse - args.voiceResponse);
  // Calibrated from production promptTokensDetails (~95% text @ $0.50/1M + ~5% audio @ $3.00/1M = $0.625/1M in; $12/1M audio out)
  const usd =
    (args.voicePrompt / 1_000_000) * 0.625 +
    (args.voiceResponse / 1_000_000) * 12.0 +
    (textPrompt / 1_000_000) * 0.3 +
    (textResponse / 1_000_000) * 2.5;
  return {
    promptTokens: Math.round(args.totalPrompt),
    responseTokens: Math.round(args.totalResponse),
    estimatedUsd: Math.round(usd * 10000) / 10000,
    estimatedThb: Math.round(usd * USD_TO_THB * 100) / 100
  };
}

const SETTINGS_CACHE_TTL_MS = 5_000;
let cachedSettings: { value: AppSettings; expiresAt: number } | null = null;

function envDefaultSettings(): AppSettings {
  return {
    auto_allow_new_users: env.BETA_AUTO_ALLOW_NEW_USERS,
    daily_chat_limit: env.BETA_DAILY_CHAT_LIMIT,
    daily_session_limit: env.BETA_DAILY_SESSION_LIMIT,
    global_daily_session_limit: 50,
    max_session_seconds: env.BETA_MAX_SESSION_SECONDS,
    companion_max_session_seconds: 420,
    gemini_voice: "Sulafat",
    companion_voice: "Despina",
    enable_affective_dialog: true,
    enable_daily_horoscope_push: true,
    enable_followup_push: true,
    enable_birthday_push: true,
    enable_memory_compaction: true,
    enable_feedback_learning: true
  };
}

export async function getAppSettings(): Promise<AppSettings> {
  const now = Date.now();
  if (cachedSettings && now < cachedSettings.expiresAt) {
    return cachedSettings.value;
  }

  try {
    const pool = getPool();
    let res;
    try {
      res = await pool.query<AppSettings>(
        `select
           auto_allow_new_users,
           daily_chat_limit,
           daily_session_limit,
           coalesce(global_daily_session_limit, 50) as global_daily_session_limit,
           max_session_seconds,
           coalesce(companion_max_session_seconds, 420) as companion_max_session_seconds,
           coalesce(nullif(trim(gemini_voice), ''), 'Sulafat') as gemini_voice,
           coalesce(nullif(trim(companion_voice), ''), 'Despina') as companion_voice,
           coalesce(enable_affective_dialog, true) as enable_affective_dialog,
           coalesce(enable_daily_horoscope_push, true) as enable_daily_horoscope_push,
           coalesce(enable_followup_push, true) as enable_followup_push,
           coalesce(enable_birthday_push, true) as enable_birthday_push,
           coalesce(enable_memory_compaction, true) as enable_memory_compaction,
           coalesce(enable_feedback_learning, true) as enable_feedback_learning
         from public.app_settings
         where id = 1`
      );
    } catch (colErr) {
      const pgCode = (colErr as { code?: string })?.code;
      if (pgCode !== "42703") throw colErr;
      const fallbackRes = await pool.query<AppSettings>(
        `select
           auto_allow_new_users,
           daily_chat_limit,
           daily_session_limit,
           coalesce(global_daily_session_limit, 50) as global_daily_session_limit,
           max_session_seconds,
           coalesce(nullif(trim(gemini_voice), ''), 'Sulafat') as gemini_voice,
           coalesce(enable_affective_dialog, true) as enable_affective_dialog,
           coalesce(enable_daily_horoscope_push, true) as enable_daily_horoscope_push,
           coalesce(enable_followup_push, true) as enable_followup_push,
           coalesce(enable_birthday_push, true) as enable_birthday_push,
           coalesce(enable_memory_compaction, true) as enable_memory_compaction,
           coalesce(enable_feedback_learning, true) as enable_feedback_learning
         from public.app_settings
         where id = 1`
      );
      const baseRow = fallbackRes.rows[0];
      res = {
        rows: baseRow
          ? [
              {
                ...baseRow,
                companion_max_session_seconds: 420,
                companion_voice: "Despina"
              }
            ]
          : []
      };
    }
    const row = res.rows[0] ?? envDefaultSettings();
    cachedSettings = {
      value: row,
      expiresAt: now + SETTINGS_CACHE_TTL_MS
    };
    return row;
  } catch {
    return envDefaultSettings();
  }
}

export async function updateAppSettings(
  patch: Partial<AppSettings>
): Promise<AppSettings> {
  const pool = getPool();
  await pool.query(
    `insert into public.app_settings (id) values (1) on conflict (id) do nothing`
  );

  const res = await pool.query<AppSettings>(
    `update public.app_settings
     set
       auto_allow_new_users = coalesce($1, auto_allow_new_users),
       daily_chat_limit = coalesce($2, daily_chat_limit),
       daily_session_limit = coalesce($3, daily_session_limit),
       max_session_seconds = coalesce($4, max_session_seconds),
       companion_max_session_seconds = coalesce($13, companion_max_session_seconds),
       gemini_voice = coalesce($5, gemini_voice),
       companion_voice = coalesce($14, companion_voice),
       enable_affective_dialog = coalesce($6, enable_affective_dialog),
       global_daily_session_limit = coalesce($7, global_daily_session_limit),
       enable_daily_horoscope_push = coalesce($8, enable_daily_horoscope_push),
       enable_followup_push = coalesce($9, enable_followup_push),
       enable_birthday_push = coalesce($10, enable_birthday_push),
       enable_memory_compaction = coalesce($11, enable_memory_compaction),
       enable_feedback_learning = coalesce($12, enable_feedback_learning),
       updated_at = now()
     where id = 1
     returning
       auto_allow_new_users,
       daily_chat_limit,
       daily_session_limit,
       coalesce(global_daily_session_limit, 50) as global_daily_session_limit,
       max_session_seconds,
       coalesce(companion_max_session_seconds, 420) as companion_max_session_seconds,
       coalesce(nullif(trim(gemini_voice), ''), 'Sulafat') as gemini_voice,
       coalesce(nullif(trim(companion_voice), ''), 'Despina') as companion_voice,
       coalesce(enable_affective_dialog, true) as enable_affective_dialog,
       coalesce(enable_daily_horoscope_push, true) as enable_daily_horoscope_push,
       coalesce(enable_followup_push, true) as enable_followup_push,
       coalesce(enable_birthday_push, true) as enable_birthday_push,
       coalesce(enable_memory_compaction, true) as enable_memory_compaction,
       coalesce(enable_feedback_learning, true) as enable_feedback_learning`,
    [
      typeof patch.auto_allow_new_users === "boolean"
        ? patch.auto_allow_new_users
        : null,
      typeof patch.daily_chat_limit === "number" ? patch.daily_chat_limit : null,
      typeof patch.daily_session_limit === "number"
        ? patch.daily_session_limit
        : null,
      typeof patch.max_session_seconds === "number"
        ? patch.max_session_seconds
        : null,
      typeof patch.gemini_voice === "string" && patch.gemini_voice.trim().length > 0
        ? patch.gemini_voice.trim()
        : null,
      typeof patch.enable_affective_dialog === "boolean"
        ? patch.enable_affective_dialog
        : null,
      typeof patch.global_daily_session_limit === "number"
        ? patch.global_daily_session_limit
        : null,
      typeof patch.enable_daily_horoscope_push === "boolean"
        ? patch.enable_daily_horoscope_push
        : null,
      typeof patch.enable_followup_push === "boolean"
        ? patch.enable_followup_push
        : null,
      typeof patch.enable_birthday_push === "boolean"
        ? patch.enable_birthday_push
        : null,
      typeof patch.enable_memory_compaction === "boolean"
        ? patch.enable_memory_compaction
        : null,
      typeof patch.enable_feedback_learning === "boolean"
        ? patch.enable_feedback_learning
        : null,
      typeof patch.companion_max_session_seconds === "number"
        ? patch.companion_max_session_seconds
        : null,
      typeof patch.companion_voice === "string" && patch.companion_voice.trim().length > 0
        ? patch.companion_voice.trim()
        : null
    ]
  );

  const updated = res.rows[0] ?? envDefaultSettings();
  cachedSettings = {
    value: updated,
    expiresAt: Date.now() + SETTINGS_CACHE_TTL_MS
  };
  return updated;
}

export async function getAdminOverview(): Promise<AdminOverviewResponse> {
  const [settings, lineQuota, retention, feedback, palmStorage, costRes, disciplineRes, dailyRes, usersRes] = await Promise.all([
    getAppSettings(),
    getLineOaQuota(),
    getRetentionStats(),
    getFeedbackAnalytics(),
    getPalmStorageStats(),
    getPool().query<{
      global_sessions_today: number;
      today_prompt_tokens: number;
      today_response_tokens: number;
      today_voice_prompt_tokens: number;
      today_voice_response_tokens: number;
      month_prompt_tokens: number;
      month_response_tokens: number;
      month_voice_prompt_tokens: number;
      month_voice_response_tokens: number;
      chat_logs_total: number;
      companion_chats_today: number;
      companion_chats_total: number;
      companion_active_users: number;
    }>(
      `with bkk_bounds as (
         select
           (date_trunc('day', now() at time zone 'Asia/Bangkok') at time zone 'Asia/Bangkok') as today_start,
           (date_trunc('month', now() at time zone 'Asia/Bangkok') at time zone 'Asia/Bangkok') as month_start
       )
       select
         count(*) filter (
           where s.created_at >= b.today_start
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
             )
         )::int as global_sessions_today,
         coalesce(sum(s.prompt_tokens) filter (where s.created_at >= b.today_start), 0)::double precision as today_prompt_tokens,
         coalesce(sum(s.response_tokens) filter (where s.created_at >= b.today_start), 0)::double precision as today_response_tokens,
         coalesce(sum(case when s.duration_seconds is not null then s.prompt_tokens else 0 end) filter (where s.created_at >= b.today_start), 0)::double precision as today_voice_prompt_tokens,
         coalesce(sum(case when s.duration_seconds is not null then s.response_tokens else 0 end) filter (where s.created_at >= b.today_start), 0)::double precision as today_voice_response_tokens,
         coalesce(sum(s.prompt_tokens) filter (where s.created_at >= b.month_start), 0)::double precision as month_prompt_tokens,
         coalesce(sum(s.response_tokens) filter (where s.created_at >= b.month_start), 0)::double precision as month_response_tokens,
         coalesce(sum(case when s.duration_seconds is not null then s.prompt_tokens else 0 end) filter (where s.created_at >= b.month_start), 0)::double precision as month_voice_prompt_tokens,
         coalesce(sum(case when s.duration_seconds is not null then s.response_tokens else 0 end) filter (where s.created_at >= b.month_start), 0)::double precision as month_voice_response_tokens,
         (select count(*)::int from public.chat_logs) as chat_logs_total,
         (select count(*)::int from public.chat_logs where chat_mode = 'ounjai' and role = 'user' and created_at >= (date_trunc('day', now() at time zone 'Asia/Bangkok') at time zone 'Asia/Bangkok')) as companion_chats_today,
         (select count(*)::int from public.chat_logs where chat_mode = 'ounjai') as companion_chats_total,
         (select count(*)::int from public.users where active_chat_mode = 'ounjai' and companion_mode_updated_at >= now() - interval '3 hours') as companion_active_users
       from public.sessions s
       cross join bkk_bounds b
       where s.created_at >= least(b.today_start, b.month_start)`
    ),
    getPool().query<{
      discipline: string;
      today: number;
      total: number;
    }>(
      `with bkk_bounds as (
         select
           (date_trunc('day', now() at time zone 'Asia/Bangkok') at time zone 'Asia/Bangkok') as today_start
       )
       select
         coalesce(nullif(trim(s.reading_type), ''), 'tarot') as discipline,
         count(*) filter (
           where s.created_at >= b.today_start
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
             )
         )::int as today,
         count(*)::int as total
       from public.sessions s
       cross join bkk_bounds b
       group by coalesce(nullif(trim(s.reading_type), ''), 'tarot')`
    ),
    getPool().query<{
      today_iso: string;
      line_user_id: string;
      display_name: string | null;
      nickname: string | null;
      daily_horoscope_enabled: boolean;
      sent_today: boolean;
      has_opened: boolean;
      sent_date_matches: boolean;
      chosen_slot: number | null;
      card_name_th: string | null;
      drawn_at: string | null;
    }>(
      `with bkk_today as (
         select (now() at time zone 'Asia/Bangkok')::date as today_date
       )
       select
         b.today_date::text as today_iso,
         u.line_user_id,
         u.display_name,
         u.nickname,
         coalesce(u.daily_horoscope_enabled, false) as daily_horoscope_enabled,
         (u.last_daily_sent_date = b.today_date or d.user_id is not null) as sent_today,
         (d.user_id is not null) as has_opened,
         (u.last_daily_sent_date = b.today_date) as sent_date_matches,
         d.chosen_slot,
         t.name_th as card_name_th,
         d.created_at::text as drawn_at
       from public.users u
       cross join bkk_today b
       left join public.user_daily_horoscopes d
         on d.user_id = u.line_user_id
        and d.horoscope_date = b.today_date
       left join public.tarot_knowledge_base t
         on t.card_id = d.card_id
       order by u.created_at desc`
    ),
    getPool().query<
      Omit<AdminUserItem, "memory_chars" | "style_tone" | "daily_status_today"> & {
        birth_date: string | null;
        memory_state: unknown;
        profile_summary: Record<string, unknown> | null;
        palm_sessions_today: number;
        tarot_sessions_today: number;
        palm_sessions_total: number;
        tarot_sessions_total: number;
      }
    >(
      `select
         u.line_user_id,
         u.display_name,
         u.picture_url,
         u.nickname,
         u.birth_date::text as birth_date,
         u.is_beta_allowed,
         u.quota_reset_at::text as quota_reset_at,
         u.created_at::text as created_at,
         u.memory_state,
         u.profile_summary,
         coalesce(u.memory_version, 0)::int as memory_version,
         coalesce(u.sessions_since_compaction, 0)::int as sessions_since_compaction,
         coalesce(u.memory_opt_out, false) as memory_opt_out,
         u.last_compacted_at::text as last_compacted_at,
         coalesce(sc.sessions_today, 0)::int as sessions_today,
         coalesce(sc.palm_sessions_today, 0)::int as palm_sessions_today,
         coalesce(sc.tarot_sessions_today, 0)::int as tarot_sessions_today,
         coalesce(sc.total_sessions, 0)::int as total_sessions,
         coalesce(sc.palm_sessions_total, 0)::int as palm_sessions_total,
         coalesce(sc.tarot_sessions_total, 0)::int as tarot_sessions_total,
         coalesce(sc.active_sessions, 0)::int as active_sessions,
         coalesce(cc.chats_today, 0)::int as chats_today
       from public.users u
       left join lateral (
         select
           count(*) filter (
             where s.created_at >= greatest(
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
             )
           ) as sessions_today,
           count(*) filter (
             where coalesce(s.reading_type, 'tarot') = 'palmistry'
               and s.created_at >= greatest(
                 (date_trunc('day', now() at time zone 'Asia/Bangkok') at time zone 'Asia/Bangkok'),
                 coalesce(u.quota_reset_at, '-infinity'::timestamptz)
               )
               and (
                 s.status = 'active'
                 or s.palm_analysis is not null
                 or (
                   coalesce(s.duration_seconds, 0) >= 60
                   and (
                     select count(*)
                     from jsonb_array_elements(coalesce(s.transcript, '[]'::jsonb)) elem
                     where elem->>'role' = 'user'
                   ) >= 3
                 )
               )
           ) as palm_sessions_today,
           count(*) filter (
             where coalesce(s.reading_type, 'tarot') = 'tarot'
               and s.created_at >= greatest(
                 (date_trunc('day', now() at time zone 'Asia/Bangkok') at time zone 'Asia/Bangkok'),
                 coalesce(u.quota_reset_at, '-infinity'::timestamptz)
               )
               and (
                 s.status = 'active'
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
               )
           ) as tarot_sessions_today,
           count(*) as total_sessions,
           count(*) filter (where coalesce(s.reading_type, 'tarot') = 'palmistry') as palm_sessions_total,
           count(*) filter (where coalesce(s.reading_type, 'tarot') = 'tarot') as tarot_sessions_total,
           count(*) filter (where s.status = 'active') as active_sessions
         from public.sessions s
         where s.user_id = u.line_user_id
       ) sc on true
       left join lateral (
         select
           count(*) filter (
             where c.role = 'user'
               and c.created_at >= greatest(
                 (date_trunc('day', now() at time zone 'Asia/Bangkok') at time zone 'Asia/Bangkok'),
                 coalesce(u.quota_reset_at, '-infinity'::timestamptz)
               )
           ) as chats_today
         from public.chat_logs c
         where c.user_id = u.line_user_id
       ) cc on true
       order by u.created_at desc`
    )
  ]);

  const sevenDaysAgoMs = Date.now() - 7 * 24 * 60 * 60 * 1000;
  let usersWithMemory = 0;
  let usersWithStylePref = 0;
  let usersOptedOut = 0;
  let pendingCompactionCount = 0;
  let compactedUsersCount = 0;
  let totalMemoryChars = 0;
  let memoryCharsCount = 0;
  let maxMemoryChars = 0;
  let lastCompactedAt: string | null = null;
  let lastCompactedMs = -1;

  const dailyDateIso =
    dailyRes.rows[0]?.today_iso ??
    new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Bangkok" }).format(new Date());
  const dailyStatusMap = new Map<string, DailyOpenStatus>();
  let dailySentToday = 0;
  let dailyOpenedToday = 0;
  let dailyPendingToday = 0;
  let dailyNotSentToday = 0;
  let dailyOptedOutCount = 0;

  const dailyTrackerItems: AdminDailyTrackerItem[] = dailyRes.rows.map((row) => {
    let status: DailyOpenStatus;
    if (row.has_opened) {
      status = "opened";
      dailyOpenedToday += 1;
    } else if (!row.daily_horoscope_enabled) {
      status = "opted_out";
      dailyOptedOutCount += 1;
    } else if (row.sent_date_matches) {
      status = "pending";
      dailyPendingToday += 1;
    } else {
      status = "not_sent";
      dailyNotSentToday += 1;
    }

    if (row.sent_today) {
      dailySentToday += 1;
    }

    dailyStatusMap.set(row.line_user_id, status);

    return {
      line_user_id: row.line_user_id,
      display_name: row.display_name,
      nickname: row.nickname,
      daily_horoscope_enabled: row.daily_horoscope_enabled,
      sent_today: row.sent_today,
      status,
      chosen_slot: row.chosen_slot ?? null,
      card_name_th: row.card_name_th ?? null,
      drawn_at: row.drawn_at ?? null
    };
  });

  const users: AdminUserItem[] = usersRes.rows.map(
    ({
      birth_date,
      memory_state,
      profile_summary,
      palm_sessions_today: _pst,
      tarot_sessions_today: _tst,
      palm_sessions_total: _psTot,
      tarot_sessions_total: _tsTot,
      ...rest
    }) => {
      const state = normalizeMemoryState(memory_state, profile_summary);
      const hasStructuredMemory =
        Object.keys(state.coreProfile).length > 0 ||
        state.activeTopics.length > 0 ||
        state.lifeChapters.length > 0;
      const hasStylePref = Boolean(
        state.stylePreferences.tone ||
          state.stylePreferences.detailLevel ||
          state.stylePreferences.focusBias ||
          state.stylePreferences.avoidNotes
      );
      const hasMemory = hasStructuredMemory || hasStylePref;

      if (hasMemory) usersWithMemory += 1;
      if (hasStylePref) usersWithStylePref += 1;
      if (rest.memory_opt_out) usersOptedOut += 1;

      if (rest.last_compacted_at) {
        compactedUsersCount += 1;
        const ms = Date.parse(rest.last_compacted_at);
        if (Number.isFinite(ms) && ms > lastCompactedMs) {
          lastCompactedMs = ms;
          lastCompactedAt = rest.last_compacted_at;
        }
      }

      const rawSerializedLen =
        memory_state && typeof memory_state === "object"
          ? JSON.stringify(memory_state).length
          : 0;
      const lastCompMs = rest.last_compacted_at
        ? Date.parse(rest.last_compacted_at)
        : Number.NaN;
      const isPendingCompaction =
        !rest.memory_opt_out &&
        (rest.sessions_since_compaction >= 5 ||
          (rest.sessions_since_compaction >= 1 &&
            (!rest.last_compacted_at ||
              !Number.isFinite(lastCompMs) ||
              lastCompMs < sevenDaysAgoMs)) ||
          rawSerializedLen > 1500);
      if (isPendingCompaction) {
        pendingCompactionCount += 1;
      }

      const memoryChars =
        hasMemory && !rest.memory_opt_out
          ? formatUserMemoryForPrompt({
              line_user_id: rest.line_user_id,
              nickname: rest.nickname,
              birth_date,
              profile_summary: profile_summary ?? {},
              is_beta_allowed: rest.is_beta_allowed,
              memory_state: state,
              memory_opt_out: false
            }).length
          : 0;

      if (memoryChars > 0) {
        totalMemoryChars += memoryChars;
        memoryCharsCount += 1;
        if (memoryChars > maxMemoryChars) {
          maxMemoryChars = memoryChars;
        }
      }

      return {
        ...rest,
        memory_chars: memoryChars,
        style_tone: state.stylePreferences.tone ?? null,
        daily_status_today: dailyStatusMap.get(rest.line_user_id) ?? "not_sent"
      };
    }
  );

  // Backfill missing LINE display names/avatars up to 10 users per call.
  const missingProfiles = users.filter((u) => !u.display_name).slice(0, 10);
  if (missingProfiles.length > 0) {
    const pool = getPool();
    await Promise.all(
      missingProfiles.map(async (u) => {
        const profile = await getLineUserProfile(u.line_user_id);
        if (!profile) return;
        u.display_name = profile.displayName;
        u.picture_url = profile.pictureUrl ?? null;
        await pool
          .query(
            `update public.users
             set display_name = $2,
                 picture_url = coalesce($3, picture_url),
                 updated_at = now()
             where line_user_id = $1`,
            [u.line_user_id, profile.displayName, profile.pictureUrl ?? null]
          )
          .catch(() => {});
      })
    );
  }

  const backfilledNames = new Map<string, string | null>();
  for (const u of users) {
    backfilledNames.set(u.line_user_id, u.display_name);
  }
  const dailyStatusRank: Record<DailyOpenStatus, number> = {
    opened: 0,
    pending: 1,
    not_sent: 2,
    opted_out: 3
  };
  for (const item of dailyTrackerItems) {
    const syncedName = backfilledNames.get(item.line_user_id);
    if (syncedName !== undefined) {
      item.display_name = syncedName;
    }
  }
  dailyTrackerItems.sort((a, b) => {
    const rankDiff = dailyStatusRank[a.status] - dailyStatusRank[b.status];
    if (rankDiff !== 0) return rankDiff;
    if (a.status === "opened" && b.status === "opened") {
      const aMs = a.drawn_at ? Date.parse(a.drawn_at) : 0;
      const bMs = b.drawn_at ? Date.parse(b.drawn_at) : 0;
      return bMs - aMs;
    }
    return 0;
  });

  let allowedUsers = 0;
  let sessionsToday = 0;
  let totalSessions = 0;
  let palmSessionsToday = 0;
  let tarotSessionsToday = 0;
  let palmSessionsTotal = 0;
  let tarotSessionsTotal = 0;
  let chatsToday = 0;

  for (const row of usersRes.rows) {
    if (row.is_beta_allowed) allowedUsers += 1;
    sessionsToday += row.sessions_today;
    totalSessions += row.total_sessions;
    palmSessionsToday += row.palm_sessions_today;
    tarotSessionsToday += row.tarot_sessions_today;
    palmSessionsTotal += row.palm_sessions_total;
    tarotSessionsTotal += row.tarot_sessions_total;
    chatsToday += row.chats_today;
  }

  const costRow = costRes.rows[0];
  const disciplineBreakdown: Record<string, { today: number; total: number }> = {};
  for (const row of disciplineRes.rows) {
    disciplineBreakdown[row.discipline] = {
      today: row.today,
      total: row.total
    };
  }

  return {
    settings,
    lineQuota,
    retention,
    feedback,
    palmStorage,
    dailyTracker: {
      dateIso: dailyDateIso,
      sentToday: dailySentToday,
      openedToday: dailyOpenedToday,
      pendingToday: dailyPendingToday,
      notSentToday: dailyNotSentToday,
      optedOutCount: dailyOptedOutCount,
      openRatePct:
        dailySentToday > 0
          ? Math.round((dailyOpenedToday / dailySentToday) * 100)
          : 0,
      items: dailyTrackerItems
    },
    memoryStats: {
      usersWithMemory,
      usersWithStylePref,
      usersOptedOut,
      pendingCompactionCount,
      compactedUsersCount,
      avgMemoryChars:
        memoryCharsCount > 0 ? Math.round(totalMemoryChars / memoryCharsCount) : 0,
      maxMemoryChars,
      chatLogsTotal: costRow?.chat_logs_total ?? 0,
      companionChatLogsTotal: costRow?.companion_chats_total ?? 0,
      lastCompactedAt
    },
    aiCost: {
      exchangeRateThb: USD_TO_THB,
      today: computeAiCostPeriod({
        totalPrompt: costRow?.today_prompt_tokens ?? 0,
        totalResponse: costRow?.today_response_tokens ?? 0,
        voicePrompt: costRow?.today_voice_prompt_tokens ?? 0,
        voiceResponse: costRow?.today_voice_response_tokens ?? 0
      }),
      month: computeAiCostPeriod({
        totalPrompt: costRow?.month_prompt_tokens ?? 0,
        totalResponse: costRow?.month_response_tokens ?? 0,
        voicePrompt: costRow?.month_voice_prompt_tokens ?? 0,
        voiceResponse: costRow?.month_voice_response_tokens ?? 0
      })
    },
    stats: {
      totalUsers: users.length,
      allowedUsers,
      sessionsToday,
      globalSessionsToday: costRow?.global_sessions_today ?? sessionsToday,
      totalSessions,
      palmSessionsToday,
      tarotSessionsToday,
      palmSessionsTotal,
      tarotSessionsTotal,
      disciplineBreakdown,
      chatsToday,
      companionChatsToday: costRow?.companion_chats_today ?? 0,
      companionChatsTotal: costRow?.companion_chats_total ?? 0,
      companionActiveUsers: costRow?.companion_active_users ?? 0,
      companionSessionsToday: disciplineBreakdown.companion?.today ?? 0,
      companionSessionsTotal: disciplineBreakdown.companion?.total ?? 0
    },
    users
  };
}

export async function setUserBetaAllowed(
  lineUserId: string,
  allowed: boolean
): Promise<boolean> {
  const pool = getPool();
  const res = await pool.query(
    `update public.users
     set is_beta_allowed = $2,
         updated_at = now()
     where line_user_id = $1`,
    [lineUserId, allowed]
  );
  return (res.rowCount ?? 0) > 0;
}

export async function resetUserDailyQuota(
  lineUserId: string
): Promise<string | null> {
  const pool = getPool();
  const res = await pool.query<{ quota_reset_at: string }>(
    `update public.users
     set quota_reset_at = now(),
         updated_at = now()
     where line_user_id = $1
     returning quota_reset_at::text as quota_reset_at`,
    [lineUserId]
  );
  return res.rows[0]?.quota_reset_at ?? null;
}

export async function getAdminUserMemoryDetail(
  lineUserId: string
): Promise<AdminUserMemoryDetail | null> {
  const pool = getPool();
  const res = await pool.query<{
    line_user_id: string;
    display_name: string | null;
    nickname: string | null;
    birth_date: string | null;
    is_beta_allowed: boolean;
    memory_state: unknown;
    profile_summary: Record<string, unknown> | null;
    memory_version: number;
    sessions_since_compaction: number;
    last_compacted_at: string | null;
    memory_opt_out: boolean;
  }>(
    `select
       line_user_id,
       display_name,
       nickname,
       birth_date::text as birth_date,
       is_beta_allowed,
       memory_state,
       profile_summary,
       coalesce(memory_version, 0)::int as memory_version,
       coalesce(sessions_since_compaction, 0)::int as sessions_since_compaction,
       last_compacted_at::text as last_compacted_at,
       coalesce(memory_opt_out, false) as memory_opt_out
     from public.users
     where line_user_id = $1`,
    [lineUserId]
  );

  const row = res.rows[0];
  if (!row) {
    return null;
  }

  const state = normalizeMemoryState(row.memory_state, row.profile_summary);
  const renderedChars = formatUserMemoryForPrompt({
    line_user_id: row.line_user_id,
    nickname: row.nickname,
    birth_date: row.birth_date,
    profile_summary: row.profile_summary ?? {},
    is_beta_allowed: row.is_beta_allowed,
    memory_state: state,
    memory_opt_out: row.memory_opt_out
  }).length;

  return {
    lineUserId: row.line_user_id,
    displayName: row.display_name,
    nickname: row.nickname,
    memoryOptOut: row.memory_opt_out,
    memoryVersion: row.memory_version,
    sessionsSinceCompaction: row.sessions_since_compaction,
    lastCompactedAt: row.last_compacted_at,
    state,
    renderedChars
  };
}
