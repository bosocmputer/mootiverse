import { GoogleGenAI, ThinkingLevel } from "@google/genai";
import { getPool } from "../db/pool.js";
import { env } from "../env.js";
import { getAppSettings } from "./admin.js";
import { computeThaiAstrology } from "./astrology.js";

export type StyleTone = "warm_gentle" | "balanced" | "direct_candid";
export type StyleDetailLevel = "concise" | "balanced" | "detailed";

export interface ActiveTopicItem {
  key: string;
  summary: string;
  updatedAt: string;
  status?: "active" | "resolved";
}

export interface LifeChapterItem {
  period: string;
  summary: string;
}

export interface KeyPersonItem {
  name: string;
  relation: string;
  note: string;
  updatedAt: string;
}

export interface UpcomingEventItem {
  id: string;
  title: string;
  eventDate: string;
  note?: string;
  remindedAt?: string | null;
  checkedInAt?: string | null;
}

export interface OpenPredictionItem {
  id: string;
  date: string;
  discipline: string;
  summary: string;
  targetWindow?: string;
  status: "open" | "hit" | "partial" | "missed";
  checkedAt?: string | null;
}

export interface PredictionStats {
  totalChecked: number;
  hits: number;
  partials: number;
  misses: number;
}

export interface UserStylePreferences {
  tone?: StyleTone;
  detailLevel?: StyleDetailLevel;
  focusBias?: string | null;
  avoidNotes?: string | null;
  source?: "auto" | "user";
  confidence?: number;
  updatedAt?: string;
}

export interface UserMemoryState {
  coreProfile: Record<string, string>;
  activeTopics: ActiveTopicItem[];
  lifeChapters: LifeChapterItem[];
  keyPeople: KeyPersonItem[];
  upcomingEvents: UpcomingEventItem[];
  openPredictions: OpenPredictionItem[];
  predictionStats?: PredictionStats;
  stylePreferences: UserStylePreferences;
}

export interface UserRecord {
  line_user_id: string;
  nickname: string | null;
  birth_date: string | null;
  profile_summary: Record<string, unknown>;
  is_beta_allowed: boolean;
  memory_state?: UserMemoryState | Record<string, unknown> | null;
  memory_version?: number;
  sessions_since_compaction?: number;
  last_compacted_at?: string | null;
  memory_opt_out?: boolean;
  active_chat_mode?: string | null;
  companion_mode_updated_at?: string | null;
  companion_turn_count?: number | null;
}

export interface ChatLogRow {
  role: "user" | "assistant";
  content: string;
  created_at: string;
}

export interface FortuneTellerPrompts {
  id: string;
  name: string;
  chat_system_prompt: string;
  voice_system_prompt: string;
  voice_id: string | null;
  avatar_url: string | null;
}

const CORE_PROFILE_KEYS = [
  "job",
  "relationship",
  "family",
  "personality",
  "interest",
  "goal"
] as const;

const ACTIVE_TOPIC_KEYS = [
  "current_concern",
  "job",
  "love",
  "finance",
  "health",
  "family",
  "interest"
] as const;

const CORE_PROFILE_KEY_SET = new Set<string>(CORE_PROFILE_KEYS);
const ACTIVE_TOPIC_KEY_SET = new Set<string>(ACTIVE_TOPIC_KEYS);

const KEY_ALIASES: Record<string, string> = {
  occupation: "job",
  career_dilemma: "job",
  work: "job",
  career: "job",
  relationship_status: "relationship",
  partner: "love",
  romance: "love",
  money: "finance",
  wealth: "finance",
  concern: "current_concern"
};

const ACTIVE_TOPIC_ONLY_LEGACY_KEYS = new Set<string>([
  "current_concern",
  "career_dilemma",
  "love",
  "partner",
  "romance",
  "finance",
  "money",
  "wealth",
  "health",
  "concern"
]);

const MAX_ACTIVE_TOPIC_AGE_DAYS = 75;
const MAX_UPCOMING_EVENT_PAST_DAYS = 10;
const BANGKOK_OFFSET_MS = 7 * 60 * 60 * 1000;
const MS_PER_DAY = 24 * 60 * 60 * 1000;

const CORE_LABELS_TH: Record<string, string> = {
  job: "การงาน/อาชีพ",
  relationship: "สถานะความสัมพันธ์",
  family: "ครอบครัว",
  personality: "บุคลิก/นิสัย",
  interest: "ความสนใจ",
  goal: "เป้าหมาย"
};

const TOPIC_LABELS_TH: Record<string, string> = {
  current_concern: "เรื่องที่กังวลตอนนี้",
  job: "การงาน",
  love: "ความรัก",
  finance: "การเงิน",
  health: "สุขภาพ",
  family: "ครอบครัว",
  interest: "ความสนใจ"
};

const THAI_SHORT_MONTHS = [
  "ม.ค.",
  "ก.พ.",
  "มี.ค.",
  "เม.ย.",
  "พ.ค.",
  "มิ.ย.",
  "ก.ค.",
  "ส.ค.",
  "ก.ย.",
  "ต.ค.",
  "พ.ย.",
  "ธ.ค."
] as const;

function isPlainObject(val: unknown): val is Record<string, unknown> {
  return typeof val === "object" && val !== null && !Array.isArray(val);
}

export function getBangkokDateIso(date = new Date()): string {
  const bkk = new Date(date.getTime() + BANGKOK_OFFSET_MS);
  return bkk.toISOString().slice(0, 10);
}

function parseIsoDateUtcMs(dateStr: string): number | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const ms = Date.UTC(year, month - 1, day);
  const dt = new Date(ms);
  if (
    dt.getUTCFullYear() !== year ||
    dt.getUTCMonth() !== month - 1 ||
    dt.getUTCDate() !== day
  ) {
    return null;
  }
  return ms;
}

function normalizeDateIso(rawDate: unknown, fallbackIso: string): string {
  if (typeof rawDate !== "string") return fallbackIso;
  const trimmed = rawDate.trim();
  const prefix = trimmed.slice(0, 10);
  return parseIsoDateUtcMs(prefix) !== null ? prefix : fallbackIso;
}

function formatShortThaiDate(dateIso: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateIso);
  if (!match) return dateIso;
  const monthIdx = Number(match[2]) - 1;
  const day = Number(match[3]);
  const monthLabel = THAI_SHORT_MONTHS[monthIdx];
  return monthLabel ? `${day} ${monthLabel}` : dateIso;
}

function formatThaiChapterPeriod(dateIso: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateIso);
  if (!match) return dateIso.slice(0, 24);
  const yearCe = Number(match[1]);
  const monthIdx = Number(match[2]) - 1;
  const monthLabel = THAI_SHORT_MONTHS[monthIdx];
  const beShort = String((yearCe + 543) % 100).padStart(2, "0");
  return monthLabel ? `${monthLabel} ${beShort}` : dateIso.slice(0, 24);
}

export function formatMinutesAsThaiClock(totalMinutes: number): string {
  const clamped = Math.max(0, Math.min(23 * 60 + 59, Math.round(totalMinutes)));
  const hh = String(Math.floor(clamped / 60)).padStart(2, "0");
  const mm = String(clamped % 60).padStart(2, "0");
  return `${hh}:${mm}`;
}

function parseSingleThaiTimeString(raw?: string | null): number | null {
  const text = raw?.trim();
  if (!text) return null;

  // 1. Numeric 24h clock: HH:MM, or (ตอน/เวลา) HH.MM, or HH.MM น. (avoids dates like 12.12)
  const numericMatch =
    /(?:(?:ตอน|เวลา)\s*(\d{1,2})[:.](\d{2})|(\d{1,2}):(\d{2})|(\d{1,2})\.(\d{2})\s*น\.?)/u.exec(
      text
    );
  if (numericMatch) {
    const h = Number(numericMatch[1] ?? numericMatch[3] ?? numericMatch[5]);
    const m = Number(numericMatch[2] ?? numericMatch[4] ?? numericMatch[6]);
    if (Number.isInteger(h) && Number.isInteger(m) && h >= 0 && h <= 23 && m >= 0 && m <= 59) {
      return h * 60 + m;
    }
  }

  // 2. เที่ยงคืน / เที่ยง
  if (/เที่ยงคืน/u.test(text)) {
    return 0;
  }
  if (/เที่ยงครึ่ง/u.test(text)) {
    return 12 * 60 + 30;
  }
  const noonMinMatch = /เที่ยง\s*(\d{1,2})\s*นาที/u.exec(text);
  if (noonMinMatch) {
    const mm = Number(noonMinMatch[1]);
    if (mm >= 0 && mm <= 59) return 12 * 60 + mm;
  }
  if (/เที่ยง/u.test(text)) {
    return 12 * 60;
  }

  // 3. บ่ายโมง
  const onePmMatch = /บ่ายโมง(?:\s*(ครึ่ง)|(?:\s*(\d{1,2})\s*นาที))?/u.exec(text);
  if (onePmMatch) {
    const extra = onePmMatch[1] ? 30 : onePmMatch[2] ? Number(onePmMatch[2]) : 0;
    if (extra >= 0 && extra <= 59) return 13 * 60 + extra;
  }

  // 4. บ่าย 1-5 [โมง]
  const afternoonMatch = /บ่าย\s*([1-5])(?:\s*โมง)?(?:\s*(ครึ่ง)|(?:\s*(\d{1,2})\s*นาที))?/u.exec(
    text
  );
  if (afternoonMatch) {
    const h = 12 + Number(afternoonMatch[1]);
    const extra = afternoonMatch[2] ? 30 : afternoonMatch[3] ? Number(afternoonMatch[3]) : 0;
    if (extra >= 0 && extra <= 59) return h * 60 + extra;
  }

  // 5. ตี 1-5
  const earlyMatch = /ตี\s*([1-5])(?:\s*(ครึ่ง)|(?:\s*(\d{1,2})\s*นาที))?/u.exec(text);
  if (earlyMatch) {
    const h = Number(earlyMatch[1]);
    const extra = earlyMatch[2] ? 30 : earlyMatch[3] ? Number(earlyMatch[3]) : 0;
    if (extra >= 0 && extra <= 59) return h * 60 + extra;
  }

  // 6. 1-5 ทุ่ม (19:00 - 23:00)
  const nightMatch = /([1-5])\s*ทุ่ม(?:\s*(ครึ่ง)|(?:\s*(\d{1,2})\s*นาที))?/u.exec(text);
  if (nightMatch) {
    const h = 18 + Number(nightMatch[1]);
    const extra = nightMatch[2] ? 30 : nightMatch[3] ? Number(nightMatch[3]) : 0;
    if (extra >= 0 && extra <= 59) return h * 60 + extra;
  }

  // 7. 1-6 โมงเย็น (13:00 - 18:00)
  const eveningMatch = /([1-6])\s*โมงเย็น(?:\s*(ครึ่ง)|(?:\s*(\d{1,2})\s*นาที))?/u.exec(
    text
  );
  if (eveningMatch) {
    const h = 12 + Number(eveningMatch[1]);
    const extra = eveningMatch[2] ? 30 : eveningMatch[3] ? Number(eveningMatch[3]) : 0;
    if (extra >= 0 && extra <= 59) return h * 60 + extra;
  }

  // 8. 6-11 โมง[เช้า]
  const morningMatch = /(1[01]|[6-9])\s*โมง(?:\s*เช้า)?(?:\s*(ครึ่ง)|(?:\s*(\d{1,2})\s*นาที))?/u.exec(
    text
  );
  if (morningMatch) {
    const h = Number(morningMatch[1]);
    const extra = morningMatch[2] ? 30 : morningMatch[3] ? Number(morningMatch[3]) : 0;
    if (extra >= 0 && extra <= 59) return h * 60 + extra;
  }

  return null;
}

/**
 * Extracts minute-of-day (0..1439) from Thai event title or note if an explicit
 * clock time was provided; returns null when the reminder is date-only.
 */
export function extractThaiEventTimeMinutes(
  title?: string | null,
  note?: string | null
): number | null {
  return parseSingleThaiTimeString(note) ?? parseSingleThaiTimeString(title);
}

export function formatEventReminderScheduleTh(
  title?: string | null,
  note?: string | null
): {
  hasExactTime: boolean;
  targetTimeLabel: string | null;
  windowLabel: string;
  shortStatusLabel: string;
} {
  const mins = extractThaiEventTimeMinutes(title, note);
  if (mins === null) {
    return {
      hasExactTime: false,
      targetTimeLabel: null,
      windowLabel: "08:00–10:30 น.",
      shortStatusLabel: "รอส่งการ์ดเตือน 08:00–10:30 น."
    };
  }
  const startClock = formatMinutesAsThaiClock(Math.max(0, mins - 30));
  const endClock = formatMinutesAsThaiClock(Math.max(0, mins - 15));
  const windowLabel = `${startClock}–${endClock} น.`;
  return {
    hasExactTime: true,
    targetTimeLabel: `${formatMinutesAsThaiClock(mins)} น.`,
    windowLabel,
    shortStatusLabel: `รอส่งการ์ดเตือนก่อนนัด (${windowLabel})`
  };
}

function buildEventId(eventDate: string, title: string): string {
  const asciiSlug = title
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "-")
    .replace(/[^a-z0-9ก-๙_-]/giu, "")
    .slice(0, 24);
  return `${eventDate}:${asciiSlug || "event"}`;
}

function normalizeEventCoreTitle(title: string): string {
  return title
    .toLowerCase()
    .replace(/\([^)]*\)/g, " ")
    .replace(/(?:ตอน|เวลา)?\s*\d{1,2}[:.]\d{2}\s*(?:น\.?)?/g, " ")
    .replace(/\d{1,2}\s*โมง(?:\s*เช้า|\s*เย็น)?/g, " ")
    .replace(/[\s"'`.,:;!?()[\]{}\-–—]+/g, "");
}

export function areSameDayEventsDuplicate(titleA: string, titleB: string): boolean {
  const fullA = titleA
    .toLowerCase()
    .replace(/[\s"'`.,:;!?()[\]{}\-–—]+/g, "");
  const fullB = titleB
    .toLowerCase()
    .replace(/[\s"'`.,:;!?()[\]{}\-–—]+/g, "");
  if (fullA && fullA === fullB) {
    return true;
  }

  const coreA = normalizeEventCoreTitle(titleA);
  const coreB = normalizeEventCoreTitle(titleB);
  if (coreA.length >= 4 && coreB.length >= 4) {
    return (
      coreA === coreB || coreA.includes(coreB) || coreB.includes(coreA)
    );
  }
  return false;
}

function mergeDuplicateUpcomingEvent(
  existing: UpcomingEventItem,
  incoming: UpcomingEventItem
): UpcomingEventItem {
  const preferredTitle =
    incoming.title.length > existing.title.length
      ? incoming.title
      : existing.title;
  const existingNote = existing.note?.trim() ?? "";
  const incomingNote = incoming.note?.trim() ?? "";
  const preferredNote =
    incomingNote.length > existingNote.length
      ? incomingNote
      : existingNote || incomingNote;
  const remindedAt = existing.remindedAt ?? incoming.remindedAt ?? null;
  const checkedInAt = existing.checkedInAt ?? incoming.checkedInAt ?? null;

  return {
    id: existing.id,
    title: preferredTitle,
    eventDate: existing.eventDate,
    ...(preferredNote ? { note: preferredNote } : {}),
    ...(remindedAt ? { remindedAt } : {}),
    ...(checkedInAt ? { checkedInAt } : {})
  };
}

function buildPredictionId(date: string, discipline: string, summary: string): string {
  const slug = summary
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "-")
    .replace(/[^a-z0-9ก-๙_-]/giu, "")
    .slice(0, 20);
  const discSlug = discipline.trim().toLowerCase().replace(/[^a-z0-9_]/g, "").slice(0, 12) || "tarot";
  return `${date}:${discSlug}:${slug || "pred"}`;
}

const MAX_OPEN_PREDICTION_AGE_DAYS = 90;

function canonicalMemoryKey(rawKey: string): string {
  const cleaned = rawKey.trim().toLowerCase();
  return KEY_ALIASES[cleaned] ?? cleaned;
}

function normalizeStylePreferences(raw: unknown): UserStylePreferences {
  if (!isPlainObject(raw)) return {};
  const out: UserStylePreferences = {};

  if (
    raw.tone === "warm_gentle" ||
    raw.tone === "balanced" ||
    raw.tone === "direct_candid"
  ) {
    out.tone = raw.tone;
  }

  if (
    raw.detailLevel === "concise" ||
    raw.detailLevel === "balanced" ||
    raw.detailLevel === "detailed"
  ) {
    out.detailLevel = raw.detailLevel;
  }

  if (raw.focusBias === null) {
    out.focusBias = null;
  } else if (typeof raw.focusBias === "string") {
    const clean = raw.focusBias.trim().slice(0, 80);
    if (clean) out.focusBias = clean;
  }

  if (raw.avoidNotes === null) {
    out.avoidNotes = null;
  } else if (typeof raw.avoidNotes === "string") {
    const clean = raw.avoidNotes.trim().slice(0, 100);
    if (clean) out.avoidNotes = clean;
  }

  if (raw.source === "auto" || raw.source === "user") {
    out.source = raw.source;
  }

  if (typeof raw.confidence === "number" && Number.isFinite(raw.confidence)) {
    const clamped = Math.max(0, Math.min(1, raw.confidence));
    out.confidence = Math.round(clamped * 100) / 100;
  }

  if (typeof raw.updatedAt === "string" && raw.updatedAt.trim().length > 0) {
    out.updatedAt = raw.updatedAt.trim().slice(0, 40);
  }

  return out;
}

function hasAnyStructuredEntries(raw: Record<string, unknown>): boolean {
  if (isPlainObject(raw.coreProfile) && Object.keys(raw.coreProfile).length > 0) {
    return true;
  }
  if (Array.isArray(raw.activeTopics) && raw.activeTopics.length > 0) {
    return true;
  }
  if (Array.isArray(raw.lifeChapters) && raw.lifeChapters.length > 0) {
    return true;
  }
  if (Array.isArray(raw.keyPeople) && raw.keyPeople.length > 0) {
    return true;
  }
  if (Array.isArray(raw.upcomingEvents) && raw.upcomingEvents.length > 0) {
    return true;
  }
  if (Array.isArray(raw.openPredictions) && raw.openPredictions.length > 0) {
    return true;
  }
  if (isPlainObject(raw.predictionStats)) {
    return true;
  }
  if (
    isPlainObject(raw.stylePreferences) &&
    Object.keys(raw.stylePreferences).length > 0
  ) {
    return true;
  }
  return false;
}

export function normalizeMemoryState(
  rawState: unknown,
  legacyProfileSummary?: Record<string, unknown> | null,
  referenceDateIso?: string
): UserMemoryState {
  const todayBangkok =
    referenceDateIso && parseIsoDateUtcMs(referenceDateIso) !== null
      ? referenceDateIso
      : getBangkokDateIso();
  const todayMs = parseIsoDateUtcMs(todayBangkok) ?? Date.now();

  const rawObj = isPlainObject(rawState) ? rawState : {};
  const shouldHydrateFromLegacy =
    Object.keys(rawObj).length === 0 || !hasAnyStructuredEntries(rawObj);

  const coreProfile: Record<string, string> = {};
  const topicMap = new Map<string, ActiveTopicItem>();
  const lifeChapters: LifeChapterItem[] = [];
  const peopleMap = new Map<string, KeyPersonItem>();
  const eventMap = new Map<string, UpcomingEventItem>();
  const predictionMap = new Map<string, OpenPredictionItem>();
  let predictionStats: PredictionStats | undefined;
  let stylePreferences: UserStylePreferences = {};

  if (shouldHydrateFromLegacy && isPlainObject(legacyProfileSummary)) {
    for (const [rawKey, rawVal] of Object.entries(legacyProfileSummary)) {
      if (typeof rawVal !== "string") continue;
      const cleanVal = rawVal.trim();
      if (!cleanVal) continue;
      const lowerRawKey = rawKey.trim().toLowerCase();
      const canonical = canonicalMemoryKey(lowerRawKey);

      if (ACTIVE_TOPIC_ONLY_LEGACY_KEYS.has(lowerRawKey)) {
        if (ACTIVE_TOPIC_KEY_SET.has(canonical)) {
          topicMap.set(canonical, {
            key: canonical,
            summary: cleanVal.slice(0, 140),
            updatedAt: todayBangkok
          });
        }
      } else if (CORE_PROFILE_KEY_SET.has(canonical)) {
        if (Object.keys(coreProfile).length < 6) {
          coreProfile[canonical] = cleanVal.slice(0, 120);
        }
      } else if (ACTIVE_TOPIC_KEY_SET.has(canonical)) {
        topicMap.set(canonical, {
          key: canonical,
          summary: cleanVal.slice(0, 140),
          updatedAt: todayBangkok
        });
      }
    }
  } else {
    if (isPlainObject(rawObj.coreProfile)) {
      for (const [rawKey, rawVal] of Object.entries(rawObj.coreProfile)) {
        if (typeof rawVal !== "string") continue;
        const cleanVal = rawVal.trim().slice(0, 120);
        if (!cleanVal) continue;
        const canonical = canonicalMemoryKey(rawKey);
        if (!CORE_PROFILE_KEY_SET.has(canonical)) continue;
        if (!(canonical in coreProfile) && Object.keys(coreProfile).length >= 6) {
          continue;
        }
        coreProfile[canonical] = cleanVal;
      }
    }

    if (Array.isArray(rawObj.activeTopics)) {
      for (const item of rawObj.activeTopics) {
        if (!isPlainObject(item)) continue;
        if (item.status === "resolved") continue;
        if (typeof item.key !== "string" || typeof item.summary !== "string") {
          continue;
        }
        const canonical = canonicalMemoryKey(item.key);
        if (!ACTIVE_TOPIC_KEY_SET.has(canonical)) continue;
        const summary = item.summary.trim().slice(0, 140);
        if (!summary) continue;

        const updatedAt = normalizeDateIso(item.updatedAt, todayBangkok);
        const itemMs = parseIsoDateUtcMs(updatedAt);
        if (itemMs === null) continue;
        if ((todayMs - itemMs) / MS_PER_DAY > MAX_ACTIVE_TOPIC_AGE_DAYS) {
          continue;
        }

        const existing = topicMap.get(canonical);
        if (!existing || updatedAt >= existing.updatedAt) {
          topicMap.set(canonical, {
            key: canonical,
            summary,
            updatedAt,
            status: "active"
          });
        }
      }
    }

    if (Array.isArray(rawObj.lifeChapters)) {
      for (const item of rawObj.lifeChapters) {
        if (!isPlainObject(item)) continue;
        if (typeof item.period !== "string" || typeof item.summary !== "string") {
          continue;
        }
        const period = item.period.trim().slice(0, 24);
        const summary = item.summary.trim().slice(0, 120);
        if (!period || !summary) continue;
        lifeChapters.push({ period, summary });
        if (lifeChapters.length >= 5) break;
      }
    }

    if (Array.isArray(rawObj.keyPeople)) {
      for (const item of rawObj.keyPeople) {
        if (!isPlainObject(item)) continue;
        if (typeof item.name !== "string") continue;
        const name = item.name.trim().slice(0, 32);
        if (!name) continue;
        const relation =
          typeof item.relation === "string" && item.relation.trim().length > 0
            ? item.relation.trim().slice(0, 32)
            : "คนใกล้ตัว";
        const note =
          typeof item.note === "string" ? item.note.trim().slice(0, 100) : "";
        const updatedAt = normalizeDateIso(item.updatedAt, todayBangkok);
        const dedupeKey = name.toLowerCase();
        const existing = peopleMap.get(dedupeKey);
        if (!existing || updatedAt >= existing.updatedAt) {
          peopleMap.set(dedupeKey, {
            name,
            relation,
            note,
            updatedAt
          });
        }
      }
    }

    if (Array.isArray(rawObj.upcomingEvents)) {
      for (const item of rawObj.upcomingEvents) {
        if (!isPlainObject(item)) continue;
        if (typeof item.title !== "string" || typeof item.eventDate !== "string") {
          continue;
        }
        const title = item.title.trim().slice(0, 64);
        const eventDate = item.eventDate.trim().slice(0, 10);
        const eventMs = parseIsoDateUtcMs(eventDate);
        if (!title || eventMs === null) continue;
        if ((todayMs - eventMs) / MS_PER_DAY > MAX_UPCOMING_EVENT_PAST_DAYS) {
          continue;
        }
        const id =
          typeof item.id === "string" && item.id.trim().length > 0
            ? item.id.trim().slice(0, 48)
            : buildEventId(eventDate, title);
        const note =
          typeof item.note === "string" && item.note.trim().length > 0
            ? item.note.trim().slice(0, 100)
            : undefined;
        const remindedAt =
          typeof item.remindedAt === "string" && item.remindedAt.trim().length > 0
            ? item.remindedAt.trim().slice(0, 40)
            : null;
        const checkedInAt =
          typeof item.checkedInAt === "string" && item.checkedInAt.trim().length > 0
            ? item.checkedInAt.trim().slice(0, 40)
            : null;

        const incomingEvent: UpcomingEventItem = {
          id,
          title,
          eventDate,
          ...(note ? { note } : {}),
          ...(remindedAt ? { remindedAt } : {}),
          ...(checkedInAt ? { checkedInAt } : {})
        };

        let duplicateKey: string | null = null;
        for (const [k, existing] of eventMap.entries()) {
          if (
            k === id ||
            (existing.eventDate === eventDate &&
              areSameDayEventsDuplicate(existing.title, title))
          ) {
            duplicateKey = k;
            break;
          }
        }
        if (duplicateKey) {
          const existing = eventMap.get(duplicateKey)!;
          eventMap.set(
            duplicateKey,
            mergeDuplicateUpcomingEvent(existing, incomingEvent)
          );
        } else {
          eventMap.set(id, incomingEvent);
        }
      }
    }

    if (Array.isArray(rawObj.openPredictions)) {
      for (const item of rawObj.openPredictions) {
        if (!isPlainObject(item)) continue;
        if (item.status && item.status !== "open") continue;
        if (typeof item.summary !== "string") continue;
        const summary = item.summary.trim().slice(0, 120);
        if (!summary) continue;
        const discipline =
          typeof item.discipline === "string" && item.discipline.trim().length > 0
            ? item.discipline.trim().toLowerCase().slice(0, 24)
            : "tarot";
        const date = normalizeDateIso(item.date, todayBangkok);
        const dateMs = parseIsoDateUtcMs(date);
        if (dateMs === null) continue;
        if ((todayMs - dateMs) / MS_PER_DAY > MAX_OPEN_PREDICTION_AGE_DAYS) {
          continue;
        }
        const id =
          typeof item.id === "string" && item.id.trim().length > 0
            ? item.id.trim().slice(0, 64)
            : buildPredictionId(date, discipline, summary);
        const targetWindow =
          typeof item.targetWindow === "string" && item.targetWindow.trim().length > 0
            ? item.targetWindow.trim().slice(0, 40)
            : undefined;
        predictionMap.set(id, {
          id,
          date,
          discipline,
          summary,
          ...(targetWindow ? { targetWindow } : {}),
          status: "open",
          checkedAt: null
        });
      }
    }

    if (isPlainObject(rawObj.predictionStats)) {
      const toInt = (val: unknown) =>
        typeof val === "number" && Number.isFinite(val) && val > 0
          ? Math.floor(val)
          : 0;
      const totalChecked = toInt(rawObj.predictionStats.totalChecked);
      const hits = toInt(rawObj.predictionStats.hits);
      const partials = toInt(rawObj.predictionStats.partials);
      const misses = toInt(rawObj.predictionStats.misses);
      if (totalChecked > 0 || hits > 0 || partials > 0 || misses > 0) {
        predictionStats = {
          totalChecked: Math.max(totalChecked, hits + partials + misses),
          hits,
          partials,
          misses
        };
      }
    }

    stylePreferences = normalizeStylePreferences(rawObj.stylePreferences);
  }

  const activeTopics = Array.from(topicMap.values())
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    .slice(0, 5);

  const keyPeople = Array.from(peopleMap.values())
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    .slice(0, 5);

  const upcomingEvents = Array.from(eventMap.values())
    .sort((a, b) => a.eventDate.localeCompare(b.eventDate))
    .slice(0, 3);

  const openPredictions = Array.from(predictionMap.values())
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 3);

  return {
    coreProfile,
    activeTopics,
    lifeChapters,
    keyPeople,
    upcomingEvents,
    openPredictions,
    ...(predictionStats ? { predictionStats } : {}),
    stylePreferences
  };
}

export function buildLegacyFlatSummary(
  state: UserMemoryState
): Record<string, string> {
  const flat: Record<string, string> = {};
  for (const [k, v] of Object.entries(state.coreProfile)) {
    if (v.trim()) {
      flat[k] = v.trim();
    }
  }
  for (const topic of state.activeTopics) {
    const summary = topic.summary.trim();
    if (!summary) continue;
    if (flat[topic.key] && flat[topic.key] !== summary) {
      flat[topic.key] = `${flat[topic.key]} (${summary})`.slice(0, 140);
    } else {
      flat[topic.key] = summary;
    }
  }
  return flat;
}

function formatStylePreferencesLines(style: UserStylePreferences): string[] {
  const lines: string[] = [];

  if (style.tone === "warm_gentle") {
    lines.push("- น้ำเสียง: อบอุ่น อ่อนโยน ให้กำลังใจ");
  } else if (style.tone === "balanced") {
    lines.push("- น้ำเสียง: สมดุล เป็นกันเอง");
  } else if (style.tone === "direct_candid") {
    lines.push("- น้ำเสียง: ตรงไปตรงมา ชัดเจน ไม่อ้อมค้อม");
  }

  if (style.detailLevel === "concise") {
    lines.push("- ความยาว: กระชับ ตรงประเด็น ไม่เยิ่นเย้อ");
  } else if (style.detailLevel === "balanced") {
    lines.push("- ความยาว: พอดีๆ อ่านหรือฟังสบาย");
  } else if (style.detailLevel === "detailed") {
    lines.push("- ความยาว: ละเอียด เจาะลึกและขยายความชัด");
  }

  if (typeof style.focusBias === "string" && style.focusBias.trim()) {
    lines.push(`- แนวที่ชอบ: ${style.focusBias.trim()}`);
  }

  if (typeof style.avoidNotes === "string" && style.avoidNotes.trim()) {
    lines.push(`- สิ่งที่ควรเลี่ยง: ${style.avoidNotes.trim()}`);
  }

  return lines;
}

function appendSectionWithBudget(
  chunks: string[],
  currentLength: number,
  maxChars: number,
  header: string,
  items: string[]
): number {
  if (items.length === 0) return currentLength;
  const separatorLen = chunks.length > 0 ? 1 : 0;
  const headerBlock = `${header}\n${items[0]}`;
  if (currentLength + separatorLen + headerBlock.length > maxChars) {
    return currentLength;
  }

  const sectionLines: string[] = [header];
  let len = currentLength + separatorLen + header.length;

  for (const item of items) {
    const nextLineLen = 1 + item.length;
    if (len + nextLineLen > maxChars) {
      break;
    }
    sectionLines.push(item);
    len += nextLineLen;
  }

  if (sectionLines.length > 1) {
    chunks.push(sectionLines.join("\n"));
    return len;
  }
  return currentLength;
}

export function formatUserMemoryForPrompt(
  user: UserRecord,
  options?: {
    maxChars?: number;
    includeAstrology?: boolean;
    includeStyle?: boolean;
  }
): string {
  const maxChars = Math.max(1, options?.maxChars ?? 1200);
  const includeAstrology = options?.includeAstrology ?? true;
  const includeStyle = options?.includeStyle ?? true;

  const headerLines: string[] = [];
  if (user.nickname) {
    headerLines.push(`ชื่อเล่น: ${user.nickname}`);
  }
  if (includeAstrology && user.birth_date) {
    const astro = computeThaiAstrology(user.birth_date);
    if (astro) {
      headerLines.push(
        `วันเกิด: ${user.birth_date} (${astro.formattedDateTh} · ${astro.label})`,
        `พระประจำวันเกิด: ${astro.buddhaPostureTh} · แนวทางเสริมบุญ: ${astro.meritSuggestionTh}`
      );
    } else {
      headerLines.push(`วันเกิด: ${user.birth_date}`);
    }
  }

  if (user.memory_opt_out === true) {
    const optOutText =
      headerLines.length > 0
        ? headerLines.join("\n")
        : "ผู้ใช้ปิดการบันทึกความจำส่วนตัว";
    return optOutText.slice(0, maxChars);
  }

  const state = normalizeMemoryState(user.memory_state, user.profile_summary);
  const styleLines = includeStyle
    ? formatStylePreferencesLines(state.stylePreferences)
    : [];
  const eventLines = state.upcomingEvents.map((e) => {
    const notePart = e.note ? ` (${e.note})` : "";
    return `- ${formatShortThaiDate(e.eventDate)}: ${e.title}${notePart}`;
  });
  const topicLines = state.activeTopics.map(
    (t) =>
      `- ${TOPIC_LABELS_TH[t.key] ?? t.key} (${formatShortThaiDate(t.updatedAt)}): ${t.summary}`
  );
  const peopleLines = state.keyPeople.map(
    (p) => `- ${p.name} (${p.relation}): ${p.note || "คนสำคัญที่พูดถึง"}`
  );
  const coreLines = Object.entries(state.coreProfile).map(
    ([k, v]) => `- ${CORE_LABELS_TH[k] ?? k}: ${v}`
  );
  const chapterLines = state.lifeChapters.map(
    (c) => `- ${c.period}: ${c.summary}`
  );

  if (
    headerLines.length === 0 &&
    styleLines.length === 0 &&
    eventLines.length === 0 &&
    topicLines.length === 0 &&
    peopleLines.length === 0 &&
    coreLines.length === 0 &&
    chapterLines.length === 0
  ) {
    return "ยังไม่มีข้อมูลความจำเดิมของผู้ใช้".slice(0, maxChars);
  }

  const chunks: string[] = [];
  let totalLen = 0;

  if (headerLines.length > 0) {
    const headerBlock = headerLines.join("\n");
    if (headerBlock.length <= maxChars) {
      chunks.push(headerBlock);
      totalLen = headerBlock.length;
    } else {
      return headerBlock.slice(0, maxChars);
    }
  }

  totalLen = appendSectionWithBudget(
    chunks,
    totalLen,
    maxChars,
    "[สไตล์ที่ลูกดวงคนนี้ชอบ]",
    styleLines
  );
  totalLen = appendSectionWithBudget(
    chunks,
    totalLen,
    maxChars,
    "นัด/วันสำคัญที่กำลังจะมาถึง:",
    eventLines
  );
  totalLen = appendSectionWithBudget(
    chunks,
    totalLen,
    maxChars,
    "เรื่องที่กำลังติดตามล่าสุด:",
    topicLines
  );
  totalLen = appendSectionWithBudget(
    chunks,
    totalLen,
    maxChars,
    "คนสำคัญที่ลูกดวงเอ่ยถึง:",
    peopleLines
  );
  totalLen = appendSectionWithBudget(
    chunks,
    totalLen,
    maxChars,
    "ข้อมูลพื้นฐาน:",
    coreLines
  );
  appendSectionWithBudget(
    chunks,
    totalLen,
    maxChars,
    "บริบทอดีตโดยย่อ:",
    chapterLines
  );

  const rendered = chunks.join("\n");
  return rendered.length <= maxChars ? rendered : rendered.slice(0, maxChars);
}

export interface MemoryOpeningHook {
  kind: "event" | "topic" | "person";
  summary: string;
  provenance: string;
  promptHint: string;
  topicKey?: string;
}

export interface MemoryMomentSummary {
  summary: string;
  provenance: string;
  kind: "event" | "topic" | "person" | "style";
  topicKey?: string;
  styleLabel?: string | null;
  counts: {
    topics: number;
    people: number;
    events: number;
  };
}

export function buildMemoryOpeningHook(
  user: UserRecord,
  todayIso = getBangkokDateIso()
): MemoryOpeningHook | null {
  if (user.memory_opt_out === true) return null;
  const todayMs = parseIsoDateUtcMs(todayIso) ?? Date.now();
  const state = normalizeMemoryState(
    user.memory_state,
    user.profile_summary,
    todayIso
  );

  for (const ev of state.upcomingEvents) {
    const evMs = parseIsoDateUtcMs(ev.eventDate);
    if (evMs === null) continue;
    const diffDays = Math.round((evMs - todayMs) / MS_PER_DAY);
    if (diffDays >= 0 && diffDays <= 3) {
      const whenLabel =
        diffDays === 0
          ? "วันนี้"
          : diffDays === 1
            ? "พรุ่งนี้"
            : `วันที่ ${formatShortThaiDate(ev.eventDate)}`;
      const namePrefix = user.nickname ? `คุณ${user.nickname}` : "ลูกดวง";
      return {
        kind: "event",
        summary: ev.title,
        provenance: `นัดสำคัญ ${formatShortThaiDate(ev.eventDate)}`,
        promptHint: `${namePrefix}มีนัดสำคัญ "${ev.title}" (${whenLabel}${ev.note ? ` · ${ev.note}` : ""}) — ให้ถามไถ่อย่างอบอุ่นเป็นธรรมชาติ 1 ประโยคและส่งกำลังใจให้ก่อนเริ่มดูดวง`
      };
    }
    if (diffDays >= -2 && diffDays < 0) {
      const namePrefix = user.nickname ? `คุณ${user.nickname}` : "ลูกดวง";
      return {
        kind: "event",
        summary: ev.title,
        provenance: `เพิ่งผ่านมา ${formatShortThaiDate(ev.eventDate)}`,
        promptHint: `${namePrefix}เพิ่งผ่านวันสำคัญ "${ev.title}" (${formatShortThaiDate(ev.eventDate)}) มาหมาดๆ — ให้ถามไถ่อย่างเป็นกันเอง 1 ประโยคว่าผลเป็นอย่างไรบ้าง`
      };
    }
  }

  const latestTopic = state.activeTopics[0];
  if (latestTopic) {
    const topicMs = parseIsoDateUtcMs(latestTopic.updatedAt);
    const ageDays = topicMs !== null ? (todayMs - topicMs) / MS_PER_DAY : 0;
    if (ageDays <= 30) {
      const label = TOPIC_LABELS_TH[latestTopic.key] ?? latestTopic.key;
      return {
        kind: "topic",
        topicKey: latestTopic.key,
        summary: `${label}: ${latestTopic.summary}`,
        provenance: `อัปเดต ${formatShortThaiDate(latestTopic.updatedAt)}`,
        promptHint: `ประเด็นล่าสุดที่ติดตาม (${label} · ${formatShortThaiDate(latestTopic.updatedAt)}): "${latestTopic.summary}" — หากเหมาะให้เกริ่นถามสั้นๆ อย่างเป็นกันเองว่าช่วงนี้คลี่คลายหรือคืบหน้าไปถึงไหนแล้ว (ห้ามอ่านทวนเหมือนท่องข้อมูล)`
      };
    }
  }

  const latestPerson = state.keyPeople[0];
  if (latestPerson) {
    const personMs = parseIsoDateUtcMs(latestPerson.updatedAt);
    const ageDays = personMs !== null ? (todayMs - personMs) / MS_PER_DAY : 0;
    if (ageDays <= 21) {
      return {
        kind: "person",
        summary: `${latestPerson.name} (${latestPerson.relation})`,
        provenance: `พูดถึงเมื่อ ${formatShortThaiDate(latestPerson.updatedAt)}`,
        promptHint: `รู้จัก "${latestPerson.name}" (${latestPerson.relation}${latestPerson.note ? `: ${latestPerson.note}` : ""}) — รับลูกต่อได้ทันทีหากลูกดวงเอ่ยถึง`
      };
    }
  }

  return null;
}

export function buildMemoryMomentSummary(
  user: UserRecord,
  todayIso = getBangkokDateIso()
): MemoryMomentSummary | null {
  if (user.memory_opt_out === true) return null;
  const state = normalizeMemoryState(
    user.memory_state,
    user.profile_summary,
    todayIso
  );
  const counts = {
    topics: state.activeTopics.length,
    people: state.keyPeople.length,
    events: state.upcomingEvents.length
  };
  const styleLabel =
    state.stylePreferences.tone === "direct_candid"
      ? "สไตล์ตรงประเด็น"
      : state.stylePreferences.tone === "warm_gentle"
        ? "สไตล์อบอุ่น"
        : state.stylePreferences.detailLevel === "concise"
          ? "เน้นกระชับ"
          : state.stylePreferences.detailLevel === "detailed"
            ? "เน้นเจาะลึก"
            : null;

  const hook = buildMemoryOpeningHook(user, todayIso);
  if (hook) {
    return {
      kind: hook.kind,
      topicKey: hook.topicKey,
      summary: hook.summary,
      provenance: hook.provenance,
      styleLabel,
      counts
    };
  }

  const fallbackTopic = state.activeTopics[0];
  if (fallbackTopic) {
    const label = TOPIC_LABELS_TH[fallbackTopic.key] ?? fallbackTopic.key;
    return {
      kind: "topic",
      topicKey: fallbackTopic.key,
      summary: `${label}: ${fallbackTopic.summary}`,
      provenance: `อัปเดต ${formatShortThaiDate(fallbackTopic.updatedAt)}`,
      styleLabel,
      counts
    };
  }

  if (styleLabel) {
    return {
      kind: "style",
      summary: styleLabel,
      provenance: "ปรับตามความชอบของคุณ",
      styleLabel,
      counts
    };
  }

  return null;
}

export function formatCrossDisciplineContext(params: {
  currentDiscipline: string;
  lastReadings?: {
    palmistry?: {
      headline: string;
      caution?: string | null;
      daysAgo: number;
      handSide?: string | null;
    } | null;
    tarot?: {
      headline: string;
      daysAgo: number;
    } | null;
  } | null;
  openPredictions?: OpenPredictionItem[];
  memoryOptOut?: boolean;
  maxChars?: number;
}): string {
  if (params.memoryOptOut === true) return "";
  const maxChars = Math.max(80, params.maxChars ?? 420);
  const current = params.currentDiscipline.trim().toLowerCase() || "tarot";
  const lines: string[] = [];

  if (current === "tarot" && params.lastReadings?.palmistry && params.lastReadings.palmistry.daysAgo <= 45) {
    const palm = params.lastReadings.palmistry;
    const handLabel = palm.handSide === "left" ? "มือซ้าย" : "มือขวา";
    const when = palm.daysAgo === 0 ? "วันนี้" : `${palm.daysAgo} วันก่อน`;
    const cautionPart = palm.caution ? ` (จุดระวัง: ${palm.caution.slice(0, 60)})` : "";
    lines.push(`- ผลลายมือล่าสุด (${handLabel} · ${when}): ${palm.headline.slice(0, 90)}${cautionPart}`);
  } else if (current === "palmistry" && params.lastReadings?.tarot && params.lastReadings.tarot.daysAgo <= 30) {
    const tarot = params.lastReadings.tarot;
    const when = tarot.daysAgo === 0 ? "วันนี้" : `${tarot.daysAgo} วันก่อน`;
    lines.push(`- ผลไพ่ทาโรต์ล่าสุด (${when}): ${tarot.headline.slice(0, 100)}`);
  }

  const preds = Array.isArray(params.openPredictions) ? params.openPredictions.slice(0, 2) : [];
  if (preds.length > 0) {
    lines.push("[คำทำนายเดิมที่รอเช็กผล — ไม่ใช่ข้อเท็จจริง]");
    for (const p of preds) {
      const discTh = p.discipline === "palmistry" ? "ลายมือ" : "ไพ่ทาโรต์";
      const winPart = p.targetWindow ? ` (${p.targetWindow})` : "";
      lines.push(`- ${discTh} ${formatShortThaiDate(p.date)}: ${p.summary.slice(0, 90)}${winPart}`);
    }
  }

  if (lines.length === 0) return "";
  const header = "เชื่อมโยงเฉพาะเมื่อสอดคล้องกับคำถามรอบนี้เท่านั้น ห้ามลอกคำทำนายเก่า";
  const body = [header, ...lines].join("\n");
  return body.length <= maxChars ? body : `${body.slice(0, maxChars - 1).trimEnd()}…`;
}

export async function ensureUser(lineUserId: string): Promise<UserRecord> {
  const pool = getPool();
  const settings = await getAppSettings();
  await pool.query(
    `insert into public.users (line_user_id, is_beta_allowed)
     values ($1, $2)
     on conflict (line_user_id) do nothing`,
    [lineUserId, settings.auto_allow_new_users]
  );

  const res = await pool.query<UserRecord>(
    `select
       line_user_id,
       nickname,
       birth_date::text as birth_date,
       profile_summary,
       is_beta_allowed,
       memory_state,
       memory_version,
       sessions_since_compaction,
       last_compacted_at::text as last_compacted_at,
       memory_opt_out,
       active_chat_mode,
       companion_mode_updated_at::text as companion_mode_updated_at,
       companion_turn_count
     from public.users
     where line_user_id = $1`,
    [lineUserId]
  );

  const row = res.rows[0];
  if (!row) {
    throw new Error(`Failed to load or create user ${lineUserId}`);
  }
  return row;
}

export const COMPANION_MODE_TTL_MS = 3 * 60 * 60 * 1000;

export function isCompanionModeActive(
  user: Pick<UserRecord, "active_chat_mode" | "companion_mode_updated_at">,
  nowMs = Date.now()
): boolean {
  if (user.active_chat_mode !== "ounjai") return false;
  const rawTs = user.companion_mode_updated_at;
  if (!rawTs) return false;
  const parsedMs = Date.parse(rawTs);
  if (!Number.isFinite(parsedMs)) return false;
  return nowMs - parsedMs <= COMPANION_MODE_TTL_MS;
}

export async function setUserChatMode(
  lineUserId: string,
  mode: "default" | "ounjai",
  options?: { resetTurnCount?: boolean; incrementTurnCount?: boolean }
): Promise<void> {
  const pool = getPool();
  if (mode === "ounjai") {
    const turnSql = options?.resetTurnCount
      ? "0"
      : options?.incrementTurnCount
        ? "coalesce(companion_turn_count, 0) + 1"
        : "coalesce(companion_turn_count, 0)";
    await pool.query(
      `update public.users
       set active_chat_mode = 'ounjai',
           companion_mode_updated_at = now(),
           companion_turn_count = ${turnSql},
           updated_at = now()
       where line_user_id = $1`,
      [lineUserId]
    );
    return;
  }

  await pool.query(
    `update public.users
     set active_chat_mode = 'default',
         companion_turn_count = 0,
         updated_at = now()
     where line_user_id = $1`,
    [lineUserId]
  );
}

export async function getDailyChatCount(lineUserId: string): Promise<number> {
  const pool = getPool();
  const res = await pool.query<{ count: number }>(
    `select count(*)::int as count
     from public.chat_logs c
     join public.users u on u.line_user_id = c.user_id
     where c.user_id = $1
       and c.role = 'user'
       and c.created_at >= greatest(
         (date_trunc('day', now() at time zone 'Asia/Bangkok') at time zone 'Asia/Bangkok'),
         coalesce(u.quota_reset_at, '-infinity'::timestamptz)
       )`,
    [lineUserId]
  );
  return res.rows[0]?.count ?? 0;
}

export type ChatLogMode = "default" | "ounjai";

export async function getRecentChatLogs(
  lineUserId: string,
  limit = 12,
  chatMode: ChatLogMode = "default"
): Promise<ChatLogRow[]> {
  const pool = getPool();
  const res = await pool.query<ChatLogRow>(
    `select role, content, created_at::text as created_at
     from public.chat_logs
     where user_id = $1
       and coalesce(chat_mode, 'default') = $3
     order by created_at desc
     limit $2`,
    [lineUserId, limit, chatMode]
  );
  return res.rows.reverse();
}

export async function appendChatTurn(
  lineUserId: string,
  userText: string,
  assistantText: string,
  chatMode: ChatLogMode = "default"
): Promise<void> {
  const pool = getPool();
  await pool.query(
    `insert into public.chat_logs (user_id, role, content, chat_mode)
     values ($1, 'user', $2, $4), ($1, 'assistant', $3, $4)`,
    [lineUserId, userText, assistantText, chatMode]
  );
}

export async function getFortuneTellerPrompts(
  id = "pan"
): Promise<FortuneTellerPrompts> {
  const pool = getPool();
  const res = await pool.query<FortuneTellerPrompts>(
    `select id, name, chat_system_prompt, voice_system_prompt, voice_id, avatar_url
     from public.fortune_tellers
     where id = $1 and is_active = true`,
    [id]
  );
  const row = res.rows[0];
  if (row) {
    return row;
  }
  if (id !== "pan") {
    return getFortuneTellerPrompts("pan");
  }
  throw new Error(`Active fortune teller '${id}' not found in fortune_tellers table.`);
}

export interface ExtractedKeyPersonInput {
  name: string;
  relation?: string;
  note?: string;
}

export interface ExtractedUpcomingEventInput {
  title: string;
  event_date: string;
  note?: string;
}

export interface ExtractedPredictionInput {
  discipline?: string;
  summary: string;
  target_window?: string;
}

export interface ExtractedMemory {
  has_updates?: boolean;
  nickname?: string | null;
  birth_date?: string | null;
  facts?: Record<string, string>;
  key_people?: ExtractedKeyPersonInput[];
  upcoming_events?: ExtractedUpcomingEventInput[];
  resolved_topics?: string[];
  forget_requests?: string[];
  new_prediction?: ExtractedPredictionInput | null;
}

export async function updateUserProfile(
  lineUserId: string,
  patch: { nickname?: string | null; birth_date?: string | null }
): Promise<{ nickname: string | null; birth_date: string | null }> {
  const pool = getPool();
  const hasNickname = patch.nickname !== undefined;
  const cleanNickname =
    typeof patch.nickname === "string" && patch.nickname.trim().length > 0
      ? patch.nickname.trim().slice(0, 40)
      : null;

  const hasBirthDate = patch.birth_date !== undefined;
  const cleanBirthDate =
    typeof patch.birth_date === "string" &&
    /^\d{4}-\d{2}-\d{2}$/.test(patch.birth_date.trim())
      ? patch.birth_date.trim()
      : null;

  const res = await pool.query<{ nickname: string | null; birth_date: string | null }>(
    `update public.users
     set
       nickname = case when $2::boolean then $3 else nickname end,
       birth_date = case when $4::boolean then $5::date else birth_date end,
       updated_at = now()
     where line_user_id = $1
     returning nickname, birth_date::text as birth_date`,
    [lineUserId, hasNickname, cleanNickname, hasBirthDate, cleanBirthDate]
  );

  const row = res.rows[0];
  if (!row) {
    throw new Error(`User ${lineUserId} not found`);
  }
  return row;
}

export function applyMemoryDeltaToState(
  currentState: UserMemoryState,
  parsed: ExtractedMemory,
  todayBangkok = getBangkokDateIso()
): UserMemoryState {
  const next: UserMemoryState = {
    coreProfile: { ...currentState.coreProfile },
    activeTopics: [...currentState.activeTopics],
    lifeChapters: [...currentState.lifeChapters],
    keyPeople: [...currentState.keyPeople],
    upcomingEvents: [...currentState.upcomingEvents],
    openPredictions: [...(currentState.openPredictions ?? [])],
    ...(currentState.predictionStats
      ? { predictionStats: { ...currentState.predictionStats } }
      : {}),
    stylePreferences: { ...currentState.stylePreferences }
  };

  const cleanFacts: Record<string, string> = {};
  if (parsed.facts && typeof parsed.facts === "object") {
    for (const [k, v] of Object.entries(parsed.facts)) {
      if (typeof v === "string" && v.trim().length > 0) {
        cleanFacts[k.trim().slice(0, 40)] = v.trim().slice(0, 200);
      }
    }
  }

  for (const [rawKey, rawVal] of Object.entries(cleanFacts)) {
    const lowerRawKey = rawKey.trim().toLowerCase();
    const canonical = canonicalMemoryKey(lowerRawKey);

    if (ACTIVE_TOPIC_ONLY_LEGACY_KEYS.has(lowerRawKey)) {
      if (ACTIVE_TOPIC_KEY_SET.has(canonical)) {
        const filtered = next.activeTopics.filter((t) => t.key !== canonical);
        filtered.unshift({
          key: canonical,
          summary: rawVal.slice(0, 140),
          updatedAt: todayBangkok,
          status: "active"
        });
        next.activeTopics = filtered;
      }
    } else if (CORE_PROFILE_KEY_SET.has(canonical)) {
      next.coreProfile[canonical] = rawVal.slice(0, 120);
    } else if (ACTIVE_TOPIC_KEY_SET.has(canonical)) {
      const filtered = next.activeTopics.filter((t) => t.key !== canonical);
      filtered.unshift({
        key: canonical,
        summary: rawVal.slice(0, 140),
        updatedAt: todayBangkok,
        status: "active"
      });
      next.activeTopics = filtered;
    }
  }

  if (Array.isArray(parsed.key_people)) {
    for (const person of parsed.key_people.slice(0, 3)) {
      if (!person || typeof person.name !== "string") continue;
      const name = person.name.trim().slice(0, 32);
      if (!name) continue;
      const relation =
        typeof person.relation === "string" && person.relation.trim().length > 0
          ? person.relation.trim().slice(0, 32)
          : "คนใกล้ตัว";
      const note =
        typeof person.note === "string" ? person.note.trim().slice(0, 100) : "";
      const existing = next.keyPeople.find(
        (p) => p.name.toLowerCase() === name.toLowerCase()
      );
      next.keyPeople = next.keyPeople.filter(
        (p) => p.name.toLowerCase() !== name.toLowerCase()
      );
      next.keyPeople.unshift({
        name,
        relation: relation || existing?.relation || "คนใกล้ตัว",
        note: note || existing?.note || "",
        updatedAt: todayBangkok
      });
    }
  }

  if (Array.isArray(parsed.upcoming_events)) {
    for (const ev of parsed.upcoming_events.slice(0, 2)) {
      if (!ev || typeof ev.title !== "string" || typeof ev.event_date !== "string") {
        continue;
      }
      const title = ev.title.trim().slice(0, 64);
      const eventDate = ev.event_date.trim().slice(0, 10);
      if (!title || parseIsoDateUtcMs(eventDate) === null) continue;
      const id = buildEventId(eventDate, title);
      const rawNote =
        typeof ev.note === "string" && ev.note.trim().length > 0
          ? ev.note.trim().slice(0, 100)
          : undefined;
      const incomingEvent: UpcomingEventItem = {
        id,
        title,
        eventDate,
        ...(rawNote ? { note: rawNote } : {})
      };

      const matches = next.upcomingEvents.filter(
        (e) =>
          e.id === id ||
          (e.eventDate === eventDate &&
            areSameDayEventsDuplicate(e.title, title))
      );

      if (matches.length > 0) {
        let merged = matches[0]!;
        for (let i = 1; i < matches.length; i += 1) {
          merged = mergeDuplicateUpcomingEvent(merged, matches[i]!);
        }
        merged = mergeDuplicateUpcomingEvent(merged, incomingEvent);
        next.upcomingEvents = next.upcomingEvents.filter(
          (e) =>
            e.id !== id &&
            !(
              e.eventDate === eventDate &&
              areSameDayEventsDuplicate(e.title, title)
            )
        );
        next.upcomingEvents.push(merged);
      } else {
        next.upcomingEvents.push(incomingEvent);
      }
    }
  }

  if (Array.isArray(parsed.resolved_topics)) {
    const period = formatThaiChapterPeriod(todayBangkok);
    for (const rawResolved of parsed.resolved_topics) {
      if (typeof rawResolved !== "string" || !rawResolved.trim()) continue;
      const needle = rawResolved.trim().toLowerCase();
      const canonical = canonicalMemoryKey(needle);
      const matched: ActiveTopicItem[] = [];
      const kept: ActiveTopicItem[] = [];
      for (const topic of next.activeTopics) {
        const label = (TOPIC_LABELS_TH[topic.key] ?? topic.key).toLowerCase();
        if (
          topic.key === canonical ||
          label.includes(needle) ||
          topic.summary.toLowerCase().includes(needle)
        ) {
          matched.push(topic);
        } else {
          kept.push(topic);
        }
      }
      next.activeTopics = kept;
      for (const m of matched) {
        const label = TOPIC_LABELS_TH[m.key] ?? m.key;
        const chapterSummary = `${label}: ${m.summary} (คลี่คลายแล้ว)`.slice(0, 120);
        if (!next.lifeChapters.some((c) => c.summary === chapterSummary)) {
          next.lifeChapters.unshift({ period, summary: chapterSummary });
        }
      }
    }
  }

  if (Array.isArray(parsed.forget_requests)) {
    for (const rawForget of parsed.forget_requests) {
      if (typeof rawForget !== "string" || !rawForget.trim()) continue;
      const needle = rawForget.trim().toLowerCase();
      const canonical = canonicalMemoryKey(needle);

      for (const [k, v] of Object.entries(next.coreProfile)) {
        const label = (CORE_LABELS_TH[k] ?? k).toLowerCase();
        if (
          k === canonical ||
          label.includes(needle) ||
          v.toLowerCase().includes(needle)
        ) {
          delete next.coreProfile[k];
        }
      }

      next.activeTopics = next.activeTopics.filter((t) => {
        const label = (TOPIC_LABELS_TH[t.key] ?? t.key).toLowerCase();
        return (
          t.key !== canonical &&
          !label.includes(needle) &&
          !t.summary.toLowerCase().includes(needle)
        );
      });

      next.keyPeople = next.keyPeople.filter(
        (p) =>
          !p.name.toLowerCase().includes(needle) &&
          !p.relation.toLowerCase().includes(needle) &&
          !p.note.toLowerCase().includes(needle)
      );

      next.upcomingEvents = next.upcomingEvents.filter(
        (e) =>
          !e.title.toLowerCase().includes(needle) &&
          !(e.note ?? "").toLowerCase().includes(needle)
      );

      next.lifeChapters = next.lifeChapters.filter(
        (c) => !c.summary.toLowerCase().includes(needle)
      );

      next.openPredictions = next.openPredictions.filter(
        (p) =>
          p.id.toLowerCase() !== needle &&
          !p.summary.toLowerCase().includes(needle)
      );
    }
  }

  if (
    parsed.new_prediction &&
    typeof parsed.new_prediction.summary === "string" &&
    parsed.new_prediction.summary.trim().length > 0
  ) {
    const summary = parsed.new_prediction.summary.trim().slice(0, 120);
    const discipline =
      typeof parsed.new_prediction.discipline === "string" &&
      parsed.new_prediction.discipline.trim().length > 0
        ? parsed.new_prediction.discipline.trim().toLowerCase().slice(0, 24)
        : "tarot";
    const targetWindow =
      typeof parsed.new_prediction.target_window === "string" &&
      parsed.new_prediction.target_window.trim().length > 0
        ? parsed.new_prediction.target_window.trim().slice(0, 40)
        : undefined;
    const id = buildPredictionId(todayBangkok, discipline, summary);
    next.openPredictions = next.openPredictions.filter((p) => p.id !== id);
    next.openPredictions.unshift({
      id,
      date: todayBangkok,
      discipline,
      summary,
      ...(targetWindow ? { targetWindow } : {}),
      status: "open",
      checkedAt: null
    });
  }

  return normalizeMemoryState(next, undefined, todayBangkok);
}

export function applyPredictionVerdictToState(
  currentState: UserMemoryState,
  predictionId: string,
  verdict: "hit" | "partial" | "missed",
  todayBangkok = getBangkokDateIso(),
  note?: string
): UserMemoryState {
  const targetId = predictionId.trim();
  const next: UserMemoryState = {
    ...currentState,
    lifeChapters: [...currentState.lifeChapters],
    openPredictions: [...(currentState.openPredictions ?? [])]
  };
  const match = next.openPredictions.find((p) => p.id === targetId);
  if (!match) {
    return normalizeMemoryState(next, undefined, todayBangkok);
  }

  next.openPredictions = next.openPredictions.filter((p) => p.id !== targetId);
  const prevStats = currentState.predictionStats ?? {
    totalChecked: 0,
    hits: 0,
    partials: 0,
    misses: 0
  };
  next.predictionStats = {
    totalChecked: prevStats.totalChecked + 1,
    hits: prevStats.hits + (verdict === "hit" ? 1 : 0),
    partials: prevStats.partials + (verdict === "partial" ? 1 : 0),
    misses: prevStats.misses + (verdict === "missed" ? 1 : 0)
  };

  if (verdict === "hit" || verdict === "partial") {
    const prefix =
      verdict === "hit" ? "คำทำนายที่เกิดขึ้นจริง" : "คำทำนายที่ใกล้เคียง";
    const cleanNote = note?.trim() ? ` (${note.trim()})` : "";
    const chapterSummary = `${prefix}: ${match.summary}${cleanNote}`.slice(0, 120);
    const period = formatThaiChapterPeriod(todayBangkok);
    if (!next.lifeChapters.some((c) => c.summary === chapterSummary)) {
      next.lifeChapters.unshift({ period, summary: chapterSummary });
    }
  }

  return normalizeMemoryState(next, undefined, todayBangkok);
}

export async function mergeUserMemory(
  lineUserId: string,
  parsed: ExtractedMemory
): Promise<boolean> {
  const nickname =
    typeof parsed.nickname === "string" && parsed.nickname.trim().length > 0
      ? parsed.nickname.trim().slice(0, 40)
      : null;

  const birthDate =
    typeof parsed.birth_date === "string" &&
    /^\d{4}-\d{2}-\d{2}$/.test(parsed.birth_date.trim())
      ? parsed.birth_date.trim()
      : null;

  const hasFactUpdates =
    Boolean(parsed.facts && Object.values(parsed.facts).some((v) => typeof v === "string" && v.trim().length > 0));
  const hasPeopleUpdates =
    Array.isArray(parsed.key_people) && parsed.key_people.length > 0;
  const hasEventUpdates =
    Array.isArray(parsed.upcoming_events) && parsed.upcoming_events.length > 0;
  const hasResolvedUpdates =
    Array.isArray(parsed.resolved_topics) && parsed.resolved_topics.length > 0;
  const hasForgetUpdates =
    Array.isArray(parsed.forget_requests) && parsed.forget_requests.length > 0;
  const hasPredictionUpdate =
    Boolean(
      parsed.new_prediction &&
        typeof parsed.new_prediction.summary === "string" &&
        parsed.new_prediction.summary.trim().length > 0
    );

  if (
    !nickname &&
    !birthDate &&
    !hasFactUpdates &&
    !hasPeopleUpdates &&
    !hasEventUpdates &&
    !hasResolvedUpdates &&
    !hasForgetUpdates &&
    !hasPredictionUpdate
  ) {
    return false;
  }

  const pool = getPool();
  const existingRes = await pool.query<{
    memory_state: unknown;
    profile_summary: Record<string, unknown> | null;
    memory_opt_out: boolean;
  }>(
    `select memory_state, profile_summary, coalesce(memory_opt_out, false) as memory_opt_out
     from public.users
     where line_user_id = $1`,
    [lineUserId]
  );

  const existing = existingRes.rows[0];
  if (!existing || existing.memory_opt_out) {
    return false;
  }

  const todayBangkok = getBangkokDateIso();
  const state = normalizeMemoryState(
    existing.memory_state,
    existing.profile_summary,
    todayBangkok
  );
  const nextState = applyMemoryDeltaToState(state, parsed, todayBangkok);
  const flatSummary = buildLegacyFlatSummary(nextState);

  await pool.query(
    `update public.users
     set
       nickname = coalesce($2, nickname),
       birth_date = coalesce($3::date, birth_date),
       memory_state = $4::jsonb,
       profile_summary = $5::jsonb,
       memory_version = coalesce(memory_version, 0) + 1,
       updated_at = now()
     where line_user_id = $1`,
    [
      lineUserId,
      nickname,
      birthDate,
      JSON.stringify(nextState),
      JSON.stringify(flatSummary)
    ]
  );

  return true;
}

export async function extractAndMergeChatMemory(
  lineUserId: string,
  userMessage: string,
  assistantMessage: string,
  currentSummary: Record<string, unknown>
): Promise<boolean> {
  if (userMessage.trim().length < 6) {
    return false;
  }
  const apiKey = env.GEMINI_API_KEY.trim();
  if (!apiKey) {
    return false;
  }

  const todayBangkok = getBangkokDateIso();
  const normalized = normalizeMemoryState(currentSummary, currentSummary, todayBangkok);
  const compactSummary = buildLegacyFlatSummary(normalized);

  const ai = new GoogleGenAI({ apiKey });
  const prompt = `สกัดเฉพาะข้อเท็จจริงชีวิตจริงใหม่ที่ผู้ใช้บอกเองจาก "ข้อความผู้ใช้" เท่านั้น (วันที่ปัจจุบัน Asia/Bangkok: ${todayBangkok})
กติกาเข้มงวด:
1. ห้ามเดา ห้ามแต่งเรื่อง ห้ามสกัดคำทำนายของหมอดูจากคำตอบผู้ช่วย ห้ามบันทึกเรื่องการใช้งานแอป/สแกนลายมือ/เปิดไพ่/ทดสอบระบบ หรือคำเสียงเพี้ยน
2. Sensitive-Data Guard: ห้ามบันทึกผลวินิจฉัยโรคเชิงการแพทย์ เลขบัตรประชาชน/บัญชี/รหัสผ่าน หรือความลับอ่อนไหวเกินจำเป็น
3. หากผู้ใช้บอกวันเกิดเป็นปี พ.ศ. ให้แปลงเป็น ค.ศ. (พ.ศ. ลบ 543) รูปแบบ YYYY-MM-DD (ไม่ทราบรอบปีใส่ null)
4. หากผู้ใช้เอ่ยถึงคนสำคัญที่มีชื่อหรือความสัมพันธ์ชัด (เช่น พี่ต้น หัวหน้า, แฟนชื่อพลอย) ให้ใส่ใน key_people (สูงสุด 3 คน)
5. หากผู้ใช้พูดถึงวันนัด/เหตุการณ์สำคัญที่มีวันที่จริงระบุชัด (เช่น "14/12", "14 ธ.ค.", "วันที่ 14") หรือเทียบจากวันนี้ (${todayBangkok}) ได้แน่นอน (เช่น "พรุ่งนี้มีสัมภาษณ์งาน") ให้แปลงเป็น YYYY-MM-DD แล้วใส่ใน upcoming_events พร้อมสรุปเวลาและคนสำคัญใน title หรือ note (ถ้าไม่แน่ชัดวันที่ห้ามเดา)
6. หากผู้ใช้บอกว่าเรื่องเก่าที่เคยติดตามจบ/คลี่คลายแล้ว (เช่น "ได้งานแล้ว", "คืนดีกับแฟนแล้ว") ให้ใส่คีย์หรือคำสำคัญใน resolved_topics
7. หากผู้ใช้สั่งให้ลืม/ไม่ต้องจำเรื่องใด (เช่น "ไม่ต้องจำเรื่องนี้", "ลบเรื่อง...") ให้ใส่คำสำคัญนั้นใน forget_requests
8. ถ้าไม่มีอะไรใหม่เลย ให้ตอบ has_updates: false

ความจำเดิม: ${JSON.stringify({
    ...compactSummary,
    keyPeople: normalized.keyPeople.map((p) => `${p.name}(${p.relation})`),
    upcomingEvents: normalized.upcomingEvents.map((e) => `${e.eventDate}:${e.title}`)
  })}
ข้อความผู้ใช้: ${userMessage}${assistantMessage ? `\nบริบทคำตอบผู้ช่วย (ใช้อ้างอิงความต่อเนื่องเท่านั้น ห้ามสกัดคำทำนายเป็นข้อเท็จจริง): ${assistantMessage}` : ""}

ตอบกลับเป็น JSON ตามสคีมานี้เท่านั้น:
{
  "has_updates": boolean,
  "nickname": string | null,
  "birth_date": "YYYY-MM-DD" | null,
  "facts": { "<เลือกใช้เฉพาะคีย์: current_concern | job | love | finance | health | family | interest | relationship | personality | goal>": "<รายละเอียดภาษาไทยสั้นกระชับ>" },
  "key_people": [{ "name": "<ชื่อ/สรรพนาม>", "relation": "<ความสัมพันธ์>", "note": "<บริบทสั้นๆ>" }],
  "upcoming_events": [{ "title": "<ชื่อเหตุการณ์สั้นๆ>", "event_date": "YYYY-MM-DD", "note": "<รายละเอียดสั้นๆ (ถ้ามี)>" }],
  "resolved_topics": ["<คีย์หรือคำสำคัญเรื่องที่คลี่คลายแล้ว>"],
  "forget_requests": ["<คำสำคัญที่ผู้ใช้สั่งให้ลืม>"]
}`;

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
  if (!rawText) return false;

  let parsed: ExtractedMemory;
  try {
    parsed = JSON.parse(rawText) as ExtractedMemory;
  } catch {
    return false;
  }

  if (!parsed.has_updates) {
    return false;
  }

  return mergeUserMemory(lineUserId, parsed);
}

const THAI_MONTH_MAP: Array<[string, number]> = [
  ["มกราคม", 1],
  ["กุมภาพันธ์", 2],
  ["มีนาคม", 3],
  ["เมษายน", 4],
  ["พฤษภาคม", 5],
  ["มิถุนายน", 6],
  ["กรกฎาคม", 7],
  ["สิงหาคม", 8],
  ["กันยายน", 9],
  ["ตุลาคม", 10],
  ["พฤศจิกายน", 11],
  ["ธันวาคม", 12],
  ["ม.ค.", 1],
  ["มค", 1],
  ["ก.พ.", 2],
  ["กพ", 2],
  ["มี.ค.", 3],
  ["มีค", 3],
  ["เม.ย.", 4],
  ["เมย", 4],
  ["พ.ค.", 5],
  ["พค", 5],
  ["มิ.ย.", 6],
  ["มิย", 6],
  ["ก.ค.", 7],
  ["กค", 7],
  ["ส.ค.", 8],
  ["สค", 8],
  ["ก.ย.", 9],
  ["กย", 9],
  ["ต.ค.", 10],
  ["ตค", 10],
  ["พ.ย.", 11],
  ["พย", 11],
  ["ธ.ค.", 12],
  ["ธค", 12]
];

export function normalizeThaiEventDate(
  raw: string,
  todayIso = getBangkokDateIso()
): string | null {
  const cleaned = raw.trim();
  if (!cleaned) return null;

  const todayMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(todayIso.trim());
  const todayYear = todayMatch ? Number(todayMatch[1]) : new Date().getUTCFullYear();
  const todayMonth = todayMatch ? Number(todayMatch[2]) : new Date().getUTCMonth() + 1;
  const todayDay = todayMatch ? Number(todayMatch[3]) : new Date().getUTCDate();
  const todayMs = Date.UTC(todayYear, todayMonth - 1, todayDay);

  let year: number | null = null;
  let month: number | null = null;
  let day: number | null = null;

  const isoMatch = /(\d{4})[-/](\d{1,2})[-/](\d{1,2})/.exec(cleaned);
  if (isoMatch) {
    year = Number(isoMatch[1]);
    if (year >= 2400) year -= 543;
    month = Number(isoMatch[2]);
    day = Number(isoMatch[3]);
  } else {
    const dmyMatch = /(?:^|[^\d:])(\d{1,2})[-/](\d{1,2})(?:[-/](\d{2,4}))?(?:[^\d:]|$)/.exec(
      cleaned
    );
    if (dmyMatch) {
      day = Number(dmyMatch[1]);
      month = Number(dmyMatch[2]);
      const rawYear = dmyMatch[3];
      if (rawYear) {
        const numYear = Number(rawYear);
        if (rawYear.length === 4) {
          year = numYear >= 2400 ? numYear - 543 : numYear;
        } else {
          year = numYear >= 50 ? 2500 + numYear - 543 : 2000 + numYear;
        }
      } else {
        const candMs = Date.UTC(todayYear, month - 1, day);
        year = candMs < todayMs - 30 * MS_PER_DAY ? todayYear + 1 : todayYear;
      }
    } else {
      for (const [mName, mNum] of THAI_MONTH_MAP) {
        const idx = cleaned.indexOf(mName);
        if (idx > 0) {
          const prefix = cleaned.slice(0, idx).trim();
          const dayMatch = /(\d{1,2})$/.exec(prefix);
          if (dayMatch) {
            day = Number(dayMatch[1]);
            month = mNum;
            const suffix = cleaned.slice(idx + mName.length).trim();
            const yearMatch = /^(\d{2,4})/.exec(suffix);
            if (yearMatch) {
              const rawY = yearMatch[1]!;
              const numY = Number(rawY);
              if (rawY.length === 4) {
                year = numY >= 2400 ? numY - 543 : numY;
              } else {
                year = numY >= 50 ? 2500 + numY - 543 : 2000 + numY;
              }
            } else {
              const candMs = Date.UTC(todayYear, month - 1, day);
              year = candMs < todayMs - 30 * MS_PER_DAY ? todayYear + 1 : todayYear;
            }
            break;
          }
        }
      }
    }
  }

  if (year === null || month === null || day === null) {
    let offsetDays: number | null = null;
    if (cleaned.includes("มะรืน")) {
      offsetDays = 2;
    } else if (cleaned.includes("พรุ่งนี้")) {
      offsetDays = 1;
    } else if (cleaned.includes("วันนี้")) {
      offsetDays = 0;
    }
    if (offsetDays !== null) {
      const target = new Date(todayMs + offsetDays * MS_PER_DAY);
      year = target.getUTCFullYear();
      month = target.getUTCMonth() + 1;
      day = target.getUTCDate();
    }
  }

  if (year === null || month === null || day === null) {
    return null;
  }
  if (month < 1 || month > 12 || day < 1 || day > 31) {
    return null;
  }

  const dt = new Date(Date.UTC(year, month - 1, day));
  if (
    dt.getUTCFullYear() !== year ||
    dt.getUTCMonth() !== month - 1 ||
    dt.getUTCDate() !== day
  ) {
    return null;
  }

  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

export async function saveUpcomingEventForUser(
  lineUserId: string,
  input: {
    title: string;
    eventDate: string;
    note?: string | null;
  }
): Promise<{ saved: boolean; eventDate: string | null; title: string }> {
  const todayIso = getBangkokDateIso();
  const eventDate = normalizeThaiEventDate(input.eventDate, todayIso);
  const cleanTitleBase = input.title.trim().replace(/\s+/g, " ");
  const cleanNote = input.note?.trim().replace(/\s+/g, " ") || "";
  const combinedTitle =
    cleanNote && !cleanTitleBase.includes(cleanNote) && cleanTitleBase.length + cleanNote.length + 3 <= 80
      ? `${cleanTitleBase} (${cleanNote})`
      : cleanTitleBase.slice(0, 80);

  if (!eventDate || !combinedTitle) {
    return {
      saved: false,
      eventDate: null,
      title: combinedTitle
    };
  }

  const saved = await mergeUserMemory(lineUserId, {
    has_updates: true,
    upcoming_events: [
      {
        title: combinedTitle,
        event_date: eventDate,
        note: cleanNote || undefined
      }
    ]
  });

  return {
    saved,
    eventDate,
    title: combinedTitle
  };
}

export async function deleteUpcomingEventForUser(
  lineUserId: string,
  eventId: string
): Promise<{
  deleted: boolean;
  deletedTitle: string | null;
  remainingEvents: UpcomingEventItem[];
}> {
  const user = await ensureUser(lineUserId);
  const todayIso = getBangkokDateIso();
  const state = normalizeMemoryState(
    user.memory_state,
    user.profile_summary,
    todayIso
  );
  const cleanId = eventId.trim();
  if (!cleanId) {
    return {
      deleted: false,
      deletedTitle: null,
      remainingEvents: state.upcomingEvents
    };
  }

  const target = state.upcomingEvents.find((ev) => ev.id === cleanId);
  if (!target) {
    return {
      deleted: false,
      deletedTitle: null,
      remainingEvents: state.upcomingEvents
    };
  }

  const remainingEvents = state.upcomingEvents.filter((ev) => ev.id !== cleanId);
  const nextState: UserMemoryState = {
    ...state,
    upcomingEvents: remainingEvents
  };
  const pool = getPool();
  await pool.query(
    `update public.users
     set memory_state = $2::jsonb,
         updated_at = now()
     where line_user_id = $1`,
    [lineUserId, JSON.stringify(nextState)]
  );

  return {
    deleted: true,
    deletedTitle: target.title,
    remainingEvents
  };
}

export async function incrementSessionsSinceCompaction(
  lineUserId: string
): Promise<void> {
  const pool = getPool();
  await pool.query(
    `update public.users
     set sessions_since_compaction = coalesce(sessions_since_compaction, 0) + 1
     where line_user_id = $1 and coalesce(memory_opt_out, false) = false`,
    [lineUserId]
  );
}

export async function getUserMemoryOverview(lineUserId: string): Promise<{
  state: UserMemoryState;
  memoryOptOut: boolean;
  memoryVersion: number;
  lastCompactedAt: string | null;
  renderedChars: number;
}> {
  const user = await ensureUser(lineUserId);
  const state = normalizeMemoryState(user.memory_state, user.profile_summary);
  const renderedChars = formatUserMemoryForPrompt({
    ...user,
    memory_state: state
  }).length;

  return {
    state,
    memoryOptOut: Boolean(user.memory_opt_out),
    memoryVersion: Number(user.memory_version ?? 0),
    lastCompactedAt: user.last_compacted_at ?? null,
    renderedChars
  };
}

export async function deleteUserMemoryItem(
  lineUserId: string,
  section:
    | "coreProfile"
    | "activeTopics"
    | "lifeChapters"
    | "stylePreferences"
    | "keyPeople"
    | "upcomingEvents"
    | "openPredictions",
  identifier: string
): Promise<UserMemoryState> {
  const pool = getPool();
  const res = await pool.query<{
    memory_state: unknown;
    profile_summary: Record<string, unknown> | null;
  }>(
    `select memory_state, profile_summary
     from public.users
     where line_user_id = $1`,
    [lineUserId]
  );

  const row = res.rows[0];
  if (!row) {
    throw new Error(`User ${lineUserId} not found`);
  }

  const state = normalizeMemoryState(row.memory_state, row.profile_summary);
  const target = identifier.trim();

  if (section === "coreProfile") {
    delete state.coreProfile[target];
    delete state.coreProfile[canonicalMemoryKey(target)];
  } else if (section === "activeTopics") {
    const canonical = canonicalMemoryKey(target);
    state.activeTopics = state.activeTopics.filter(
      (item) => item.key !== target && item.key !== canonical
    );
  } else if (section === "lifeChapters") {
    const asIndex = /^\d+$/.test(target) ? Number(target) : -1;
    state.lifeChapters = state.lifeChapters.filter(
      (item, idx) => item.period !== target && idx !== asIndex
    );
  } else if (section === "keyPeople") {
    const targetLower = target.toLowerCase();
    state.keyPeople = state.keyPeople.filter(
      (person) => person.name.trim().toLowerCase() !== targetLower
    );
  } else if (section === "upcomingEvents") {
    state.upcomingEvents = state.upcomingEvents.filter(
      (ev) => ev.id !== target && ev.title !== target
    );
  } else if (section === "openPredictions") {
    state.openPredictions = state.openPredictions.filter(
      (p) => p.id !== target && p.summary !== target
    );
  } else if (section === "stylePreferences") {
    if (target === "all" || target === "*") {
      state.stylePreferences = {};
    } else if (target === "tone") {
      delete state.stylePreferences.tone;
    } else if (target === "detailLevel") {
      delete state.stylePreferences.detailLevel;
    } else if (target === "focusBias") {
      delete state.stylePreferences.focusBias;
    } else if (target === "avoidNotes") {
      delete state.stylePreferences.avoidNotes;
    }
  }

  const nextState = normalizeMemoryState(state);
  const flatSummary = buildLegacyFlatSummary(nextState);

  await pool.query(
    `update public.users
     set
       memory_state = $2::jsonb,
       profile_summary = $3::jsonb,
       memory_version = coalesce(memory_version, 0) + 1,
       updated_at = now()
     where line_user_id = $1`,
    [lineUserId, JSON.stringify(nextState), JSON.stringify(flatSummary)]
  );

  return nextState;
}

export async function verifyOpenPrediction(
  lineUserId: string,
  predictionId: string,
  verdict: "hit" | "partial" | "missed",
  note?: string
): Promise<UserMemoryState> {
  const pool = getPool();
  const res = await pool.query<{
    memory_state: unknown;
    profile_summary: Record<string, unknown> | null;
  }>(
    `select memory_state, profile_summary
     from public.users
     where line_user_id = $1`,
    [lineUserId]
  );

  const row = res.rows[0];
  if (!row) {
    throw new Error(`User ${lineUserId} not found`);
  }

  const todayBangkok = getBangkokDateIso();
  const state = normalizeMemoryState(
    row.memory_state,
    row.profile_summary,
    todayBangkok
  );
  const nextState = applyPredictionVerdictToState(
    state,
    predictionId,
    verdict,
    todayBangkok,
    note
  );
  const flatSummary = buildLegacyFlatSummary(nextState);

  await pool.query(
    `update public.users
     set
       memory_state = $2::jsonb,
       profile_summary = $3::jsonb,
       memory_version = coalesce(memory_version, 0) + 1,
       updated_at = now()
     where line_user_id = $1`,
    [lineUserId, JSON.stringify(nextState), JSON.stringify(flatSummary)]
  );

  return nextState;
}

export async function resolveActiveTopicToChapter(
  lineUserId: string,
  topicKey: string,
  outcomeNote?: string
): Promise<UserMemoryState> {
  const pool = getPool();
  const res = await pool.query<{
    memory_state: unknown;
    profile_summary: Record<string, unknown> | null;
  }>(
    `select memory_state, profile_summary
     from public.users
     where line_user_id = $1`,
    [lineUserId]
  );

  const row = res.rows[0];
  if (!row) {
    throw new Error(`User ${lineUserId} not found`);
  }

  const todayBangkok = getBangkokDateIso();
  const state = normalizeMemoryState(
    row.memory_state,
    row.profile_summary,
    todayBangkok
  );
  const canonical = canonicalMemoryKey(topicKey);
  const match = state.activeTopics.find(
    (item) => item.key === topicKey.trim() || item.key === canonical
  );

  if (!match) {
    return state;
  }

  state.activeTopics = state.activeTopics.filter(
    (item) => item.key !== match.key
  );

  const label = TOPIC_LABELS_TH[match.key] ?? match.key;
  const cleanNote = outcomeNote?.trim();
  const suffix = cleanNote ? ` (${cleanNote})` : " (คลี่คลายแล้ว)";
  const chapterSummary = `${label}: ${match.summary}${suffix}`.slice(0, 120);
  const period = formatThaiChapterPeriod(todayBangkok);

  if (!state.lifeChapters.some((c) => c.summary === chapterSummary)) {
    state.lifeChapters.unshift({ period, summary: chapterSummary });
  }

  const nextState = normalizeMemoryState(state, undefined, todayBangkok);
  const flatSummary = buildLegacyFlatSummary(nextState);

  await pool.query(
    `update public.users
     set
       memory_state = $2::jsonb,
       profile_summary = $3::jsonb,
       memory_version = coalesce(memory_version, 0) + 1,
       updated_at = now()
     where line_user_id = $1`,
    [lineUserId, JSON.stringify(nextState), JSON.stringify(flatSummary)]
  );

  return nextState;
}

export async function updateUserStylePreferences(
  lineUserId: string,
  patch: Partial<UserStylePreferences>,
  source: "auto" | "user" = "auto"
): Promise<UserStylePreferences> {
  const pool = getPool();
  const res = await pool.query<{
    memory_state: unknown;
    profile_summary: Record<string, unknown> | null;
    memory_opt_out: boolean;
  }>(
    `select memory_state, profile_summary, coalesce(memory_opt_out, false) as memory_opt_out
     from public.users
     where line_user_id = $1`,
    [lineUserId]
  );

  const row = res.rows[0];
  if (!row) {
    throw new Error(`User ${lineUserId} not found`);
  }

  const state = normalizeMemoryState(row.memory_state, row.profile_summary);
  if (row.memory_opt_out && source === "auto") {
    return state.stylePreferences;
  }

  const existing = state.stylePreferences;
  const merged: UserStylePreferences = { ...existing };

  if (existing.source === "user" && source === "auto") {
    if (!existing.focusBias && typeof patch.focusBias === "string" && patch.focusBias.trim()) {
      merged.focusBias = patch.focusBias.trim().slice(0, 80);
    }
    if (!existing.avoidNotes && typeof patch.avoidNotes === "string" && patch.avoidNotes.trim()) {
      merged.avoidNotes = patch.avoidNotes.trim().slice(0, 100);
    }
    if (typeof patch.confidence === "number" && Number.isFinite(patch.confidence)) {
      merged.confidence = patch.confidence;
    }
    merged.source = "user";
  } else {
    if (patch.tone !== undefined) {
      merged.tone = patch.tone;
    }
    if (patch.detailLevel !== undefined) {
      merged.detailLevel = patch.detailLevel;
    }
    if (patch.focusBias !== undefined) {
      merged.focusBias = patch.focusBias;
    }
    if (patch.avoidNotes !== undefined) {
      merged.avoidNotes = patch.avoidNotes;
    }
    merged.source = source;
    if (typeof patch.confidence === "number" && Number.isFinite(patch.confidence)) {
      merged.confidence = patch.confidence;
    } else if (source === "user") {
      merged.confidence = 1;
    } else if (merged.confidence === undefined) {
      merged.confidence = 0.65;
    }
  }

  merged.updatedAt = new Date().toISOString();
  const nextState = normalizeMemoryState({
    ...state,
    stylePreferences: merged
  });

  await pool.query(
    `update public.users
     set
       memory_state = $2::jsonb,
       memory_version = coalesce(memory_version, 0) + 1,
       updated_at = now()
     where line_user_id = $1`,
    [lineUserId, JSON.stringify(nextState)]
  );

  return nextState.stylePreferences;
}

export async function setUserMemoryOptOut(
  lineUserId: string,
  optOut: boolean
): Promise<boolean> {
  const pool = getPool();
  const res = await pool.query<{ memory_opt_out: boolean }>(
    `update public.users
     set memory_opt_out = $2,
         updated_at = now()
     where line_user_id = $1
     returning memory_opt_out`,
    [lineUserId, optOut]
  );
  return Boolean(res.rows[0]?.memory_opt_out ?? optOut);
}

export async function pruneOldChatLogs(
  keepDays = 180,
  minKeepPerUser = 20
): Promise<number> {
  const safeDays = Math.max(1, Math.floor(keepDays));
  const safeMinKeep = Math.max(0, Math.floor(minKeepPerUser));
  const pool = getPool();
  const res = await pool.query(
    `with ranked as (
       select
         id,
         created_at,
         row_number() over (partition by user_id order by created_at desc) as rn
       from public.chat_logs
     )
     delete from public.chat_logs c
     using ranked r
     where c.id = r.id
       and r.rn > $2
       and r.created_at < now() - make_interval(days => $1)`,
    [safeDays, safeMinKeep]
  );
  return res.rowCount ?? 0;
}

export async function pruneCompanionChatLogs(retentionDays = 30): Promise<number> {
  const days = Math.max(1, Math.min(365, Math.round(retentionDays)));
  const pool = getPool();
  const res = await pool.query(
    `delete from public.chat_logs
     where chat_mode = 'ounjai'
       and created_at < now() - make_interval(days => $1)`,
    [days]
  );
  return res.rowCount ?? 0;
}

export async function wipeUserMemoryPdpa(lineUserId: string): Promise<{
  deletedChatLogs: number;
  clearedSessions: number;
}> {
  const pool = getPool();
  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    const delLogs = await client.query(
      "delete from public.chat_logs where user_id = $1",
      [lineUserId]
    );

    await client.query(
      `update public.users
       set nickname = null,
           birth_date = null,
           profile_summary = '{}'::jsonb,
           memory_state = '{}'::jsonb,
           memory_version = 0,
           sessions_since_compaction = 0,
           last_compacted_at = null,
           updated_at = now()
       where line_user_id = $1`,
      [lineUserId]
    );

    const updSessions = await client.query(
      `update public.sessions
       set transcript = '[]'::jsonb,
           ai_summary = null
       where user_id = $1`,
      [lineUserId]
    );

    await client.query("COMMIT");

    return {
      deletedChatLogs: delLogs.rowCount ?? 0,
      clearedSessions: updSessions.rowCount ?? 0
    };
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}
