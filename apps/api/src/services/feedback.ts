import { getPool } from "../db/pool.js";
import { learnFromSessionFeedback } from "./memory-learning.js";

export type FeedbackPhase = "immediate" | "followup";
export type FeedbackMode = string;
export type FeedbackSentiment = "positive" | "neutral" | "negative";

export interface FeedbackRecentItem {
  id: string;
  sessionId: string;
  userName: string;
  phase: FeedbackPhase;
  mode: FeedbackMode;
  sentiment: FeedbackSentiment;
  reasonTags: string[];
  comment: string | null;
  createdAt: string;
}

export interface FeedbackSummaryStats {
  totalImmediate: number;
  immediatePositive: number;
  immediateNeutral: number;
  immediateNegative: number;
  voicePositive: number;
  voiceTotal: number;
  textPositive: number;
  textTotal: number;
  palmPositive: number;
  palmTotal: number;
  companionPositive: number;
  companionTotal: number;
  totalFollowup: number;
  followupAccurate: number;
  followupWaiting: number;
  followupMiss: number;
  topTags: Array<{ tag: string; count: number }>;
  recentItems: FeedbackRecentItem[];
}

function emptyFeedbackStats(): FeedbackSummaryStats {
  return {
    totalImmediate: 0,
    immediatePositive: 0,
    immediateNeutral: 0,
    immediateNegative: 0,
    voicePositive: 0,
    voiceTotal: 0,
    textPositive: 0,
    textTotal: 0,
    palmPositive: 0,
    palmTotal: 0,
    companionPositive: 0,
    companionTotal: 0,
    totalFollowup: 0,
    followupAccurate: 0,
    followupWaiting: 0,
    followupMiss: 0,
    topTags: [],
    recentItems: []
  };
}

function cleanReasonTags(rawTags?: string[]): string[] {
  if (!Array.isArray(rawTags)) return [];
  const deduped: string[] = [];
  const seen = new Set<string>();
  for (const tag of rawTags) {
    const clean = typeof tag === "string" ? tag.trim().slice(0, 40) : "";
    if (!clean || seen.has(clean)) continue;
    seen.add(clean);
    deduped.push(clean);
    if (deduped.length >= 6) break;
  }
  return deduped;
}

/**
 * Verifies session ownership and upserts feedback for a reading phase (immediate or 5-day follow-up).
 */
export async function upsertSessionFeedback(params: {
  sessionId: string;
  lineUserId: string;
  phase: FeedbackPhase;
  mode?: FeedbackMode;
  sentiment: FeedbackSentiment;
  reasonTags?: string[];
  comment?: string | null;
}): Promise<{ saved: boolean }> {
  const pool = getPool();
  const sessionRes = await pool.query<{
    id: string;
    duration_seconds: number | null;
    reading_type: string | null;
  }>(
    `select id::text as id, duration_seconds, reading_type
     from public.sessions
     where id = $1::uuid and user_id = $2`,
    [params.sessionId, params.lineUserId]
  );

  const sessionRow = sessionRes.rows[0];
  if (!sessionRow) {
    return { saved: false };
  }

  const resolvedMode: FeedbackMode =
    params.mode ??
    (sessionRow.reading_type === "palmistry"
      ? "palm"
      : sessionRow.reading_type && sessionRow.reading_type !== "tarot"
        ? sessionRow.reading_type
        : sessionRow.duration_seconds === null
          ? "text"
          : "voice");
  const learningMode: "voice" | "text" | "palm" =
    resolvedMode === "palm" || resolvedMode === "palmistry"
      ? "palm"
      : resolvedMode === "text"
        ? "text"
        : "voice";
  const cleanTags = cleanReasonTags(params.reasonTags);
  const rawComment = typeof params.comment === "string" ? params.comment.trim() : "";
  const cleanComment = rawComment.length > 0 ? rawComment.slice(0, 400) : null;

  await pool.query(
    `insert into public.session_feedback (
       session_id,
       user_id,
       phase,
       mode,
       sentiment,
       reason_tags,
       comment
     )
     values ($1::uuid, $2, $3, $4, $5, $6, $7)
     on conflict (session_id, phase) do update set
       sentiment = excluded.sentiment,
       reason_tags = excluded.reason_tags,
       comment = coalesce(excluded.comment, public.session_feedback.comment),
       updated_at = now()`,
    [
      params.sessionId,
      params.lineUserId,
      params.phase,
      resolvedMode,
      params.sentiment,
      cleanTags,
      cleanComment
    ]
  );

  if (resolvedMode !== "companion") {
    void learnFromSessionFeedback({
      lineUserId: params.lineUserId,
      phase: params.phase,
      mode: learningMode,
      sentiment: params.sentiment,
      reasonTags: cleanTags,
      comment: cleanComment
    }).catch((err) => {
      console.error("[MemoryLearning] Feedback learning failed:", err);
    });
  }

  return { saved: true };
}

/**
 * Computes feedback breakdown and recent user comments for the Admin panel.
 */
export async function getFeedbackAnalytics(): Promise<FeedbackSummaryStats> {
  const pool = getPool();

  try {
    const [countsRes, tagsRes, recentRes] = await Promise.all([
      pool.query<{
        total_immediate: number;
        immediate_positive: number;
        immediate_neutral: number;
        immediate_negative: number;
        voice_positive: number;
        voice_total: number;
        text_positive: number;
        text_total: number;
        palm_positive: number;
        palm_total: number;
        companion_positive: number;
        companion_total: number;
        total_followup: number;
        followup_accurate: number;
        followup_waiting: number;
        followup_miss: number;
      }>(
        `select
           count(*) filter (where phase = 'immediate')::int as total_immediate,
           count(*) filter (where phase = 'immediate' and sentiment = 'positive')::int as immediate_positive,
           count(*) filter (where phase = 'immediate' and sentiment = 'neutral')::int as immediate_neutral,
           count(*) filter (where phase = 'immediate' and sentiment = 'negative')::int as immediate_negative,
           count(*) filter (where phase = 'immediate' and mode = 'voice' and sentiment = 'positive')::int as voice_positive,
           count(*) filter (where phase = 'immediate' and mode = 'voice')::int as voice_total,
           count(*) filter (where phase = 'immediate' and mode = 'text' and sentiment = 'positive')::int as text_positive,
           count(*) filter (where phase = 'immediate' and mode = 'text')::int as text_total,
           count(*) filter (where phase = 'immediate' and mode = 'palm' and sentiment = 'positive')::int as palm_positive,
           count(*) filter (where phase = 'immediate' and mode = 'palm')::int as palm_total,
           count(*) filter (where phase = 'immediate' and mode = 'companion' and sentiment = 'positive')::int as companion_positive,
           count(*) filter (where phase = 'immediate' and mode = 'companion')::int as companion_total,
           count(*) filter (where phase = 'followup')::int as total_followup,
           count(*) filter (where phase = 'followup' and sentiment = 'positive')::int as followup_accurate,
           count(*) filter (where phase = 'followup' and sentiment = 'neutral')::int as followup_waiting,
           count(*) filter (where phase = 'followup' and sentiment = 'negative')::int as followup_miss
         from public.session_feedback`
      ),
      pool.query<{ tag: string; count: number }>(
        `select tag, count(*)::int as count
         from public.session_feedback, unnest(reason_tags) as tag
         group by tag
         order by count desc, tag asc
         limit 6`
      ),
      pool.query<{
        id: string;
        session_id: string;
        user_name: string;
        phase: FeedbackPhase;
        mode: FeedbackMode;
        sentiment: FeedbackSentiment;
        reason_tags: string[];
        comment: string | null;
        created_at: string;
      }>(
        `select
           f.id::text as id,
           f.session_id::text as session_id,
           coalesce(nullif(trim(u.display_name), ''), nullif(trim(u.nickname), ''), 'ผู้ใช้ LINE') as user_name,
           f.phase,
           f.mode,
           f.sentiment,
           coalesce(f.reason_tags, '{}') as reason_tags,
           f.comment,
           f.created_at::text as created_at
         from public.session_feedback f
         left join public.users u on u.line_user_id = f.user_id
         order by f.created_at desc
         limit 10`
      )
    ]);

    const c = countsRes.rows[0];
    return {
      totalImmediate: c?.total_immediate ?? 0,
      immediatePositive: c?.immediate_positive ?? 0,
      immediateNeutral: c?.immediate_neutral ?? 0,
      immediateNegative: c?.immediate_negative ?? 0,
      voicePositive: c?.voice_positive ?? 0,
      voiceTotal: c?.voice_total ?? 0,
      textPositive: c?.text_positive ?? 0,
      textTotal: c?.text_total ?? 0,
      palmPositive: c?.palm_positive ?? 0,
      palmTotal: c?.palm_total ?? 0,
      companionPositive: c?.companion_positive ?? 0,
      companionTotal: c?.companion_total ?? 0,
      totalFollowup: c?.total_followup ?? 0,
      followupAccurate: c?.followup_accurate ?? 0,
      followupWaiting: c?.followup_waiting ?? 0,
      followupMiss: c?.followup_miss ?? 0,
      topTags: tagsRes.rows,
      recentItems: recentRes.rows.map((r) => ({
        id: r.id,
        sessionId: r.session_id,
        userName: r.user_name,
        phase: r.phase,
        mode: r.mode,
        sentiment: r.sentiment,
        reasonTags: r.reason_tags ?? [],
        comment: r.comment,
        createdAt: r.created_at
      }))
    };
  } catch {
    return emptyFeedbackStats();
  }
}
