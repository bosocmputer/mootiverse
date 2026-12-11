import {
  AlertTriangle,
  Brain,
  Calendar,
  Check,
  CheckCircle2,
  Hand,
  HeartHandshake,
  History,
  Layers,
  LogIn,
  Pencil,
  RefreshCw,
  Share2,
  SlidersHorizontal,
  Sparkles,
  Sun,
  Trash2,
  User,
  Users,
  X
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import type { ShareCardData } from "../lib/share-card-canvas";
import { getFortuneTeller } from "../lib/tellers";
import { MysticLoadingOverlay } from "./MysticLoadingOverlay";
import { ShareCardModal } from "./ShareCardModal";
import { tarotImageSrc } from "./TarotBoard";

interface HistoryCardItem {
  positionLabel?: string;
  nameTh?: string;
  nameEn?: string;
  orientation?: "upright" | "reversed";
  orientationLabel?: string;
  imageFilename?: string;
}

interface HistoryPalmLineItem {
  id: "life" | "head" | "heart" | "fate" | "sun" | "mercury";
  nameTh: string;
  color: string;
  visible?: boolean;
  traitSummary: string;
  interpretation: string;
}

interface HistoryPalmAnalysis {
  handSide: "right" | "left";
  focusTopic?: string;
  headline: string;
  overview: string;
  caution?: string | null;
  advice: string;
  handSummary?: string;
  palmImageUrl?: string | null;
  lines: HistoryPalmLineItem[];
  mounts?: Array<{ nameTh: string; summary: string }>;
}

interface HistorySessionItem {
  id: string;
  fortune_teller_id?: string | null;
  reading_type?: string | null;
  palm_analysis?: HistoryPalmAnalysis | null;
  status: string;
  started_at: string | null;
  ended_at: string | null;
  duration_seconds: number | null;
  cards_drawn: {
    spreadName?: string;
    cards?: HistoryCardItem[];
  } | null;
  ai_summary: string | null;
  summary_sent_at: string | null;
  created_at: string;
  accuracy_rating?: "positive" | "neutral" | "negative" | null;
}

interface DailyHoroscopeApiResponse {
  drawn: boolean;
  horoscope: {
    formattedDateTh: string;
    nameTh: string;
    nameEn: string;
    orientation: "upright" | "reversed";
    orientationLabel: string;
    imageFilename: string;
    dailyMessage: string;
    dailyCaution?: string | null;
    luckyTip: string;
  } | null;
  dateInfo: {
    formattedDateTh: string;
  };
  personalCaution?: {
    title: string;
    caution: string;
    actionTip: string;
    sourceTags: string[];
  } | null;
  nickname: string | null;
  astrology: ThaiAstrologyInfo | null;
}

interface ThaiAstrologyInfo {
  dayOfWeekTh: string;
  zodiacTh: string;
  formattedDateTh: string;
  label: string;
  buddhaPostureTh?: string;
  meritSuggestionTh?: string;
}

type StyleTone = "warm_gentle" | "balanced" | "direct_candid";
type StyleDetailLevel = "concise" | "balanced" | "detailed";

interface MemoryActiveTopic {
  key: string;
  summary: string;
  updatedAt: string;
}

interface MemoryLifeChapter {
  period: string;
  summary: string;
}

interface MemoryStylePreferences {
  tone?: StyleTone;
  detailLevel?: StyleDetailLevel;
  focusBias?: string | null;
  avoidNotes?: string | null;
  source?: "auto" | "user";
  confidence?: number;
  updatedAt?: string;
}

interface MemoryKeyPerson {
  name: string;
  relation: string;
  note: string;
  updatedAt: string;
}

interface MemoryUpcomingEvent {
  id: string;
  title: string;
  eventDate: string;
  note?: string;
  remindedAt?: string | null;
  checkedInAt?: string | null;
}

interface MemoryOpenPrediction {
  id: string;
  date: string;
  discipline: string;
  summary: string;
  targetWindow?: string;
  status: "open" | "hit" | "partial" | "missed";
  checkedAt?: string | null;
}

interface PredictionStats {
  totalChecked: number;
  hits: number;
  partials: number;
  misses: number;
}

interface UserMemoryState {
  coreProfile: Record<string, string>;
  activeTopics: MemoryActiveTopic[];
  lifeChapters: MemoryLifeChapter[];
  keyPeople?: MemoryKeyPerson[];
  upcomingEvents?: MemoryUpcomingEvent[];
  openPredictions?: MemoryOpenPrediction[];
  predictionStats?: PredictionStats;
  stylePreferences: MemoryStylePreferences;
}

interface HistoryResponse {
  user: {
    nickname: string | null;
    birth_date: string | null;
    astrology?: ThaiAstrologyInfo | null;
    profile_summary: Record<string, unknown>;
    memory_state?: UserMemoryState | null;
    memory_opt_out?: boolean;
    memory_version?: number;
    last_compacted_at?: string | null;
  };
  sessions: HistorySessionItem[];
}

interface HistoryPanelProps {
  idToken: string | null;
  isLoggedIn: boolean;
  liffIdConfigured: boolean;
  initialShareDaily?: boolean;
  onConsumedShareDaily?: () => void;
  onLogin: () => void;
}

const PROFILE_LABEL_MAP: Record<string, string> = {
  career_dilemma: "เรื่องงาน",
  current_concern: "เรื่องที่กังวลล่าสุด",
  job: "การงาน / อาชีพ",
  occupation: "การงาน / อาชีพ",
  work: "การงาน",
  love: "ความรัก",
  relationship: "สถานะความสัมพันธ์",
  relationship_status: "สถานะความสัมพันธ์",
  finance: "การเงิน",
  health: "สุขภาพ",
  family: "ครอบครัว",
  personality: "บุคลิก / นิสัย",
  interest: "ความสนใจ",
  recent_activity: "กิจกรรมล่าสุด",
  goal: "เป้าหมาย",
  mood: "ความรู้สึกช่วงนี้"
};

const CORE_LABEL_MAP: Record<string, string> = {
  job: "การงาน / อาชีพ",
  relationship: "สถานะความสัมพันธ์",
  family: "ครอบครัว",
  personality: "บุคลิก / นิสัย",
  interest: "ความสนใจ",
  goal: "เป้าหมาย"
};

const TOPIC_LABEL_MAP: Record<string, string> = {
  current_concern: "เรื่องที่กังวล",
  job: "การงาน",
  love: "ความรัก",
  finance: "การเงิน",
  health: "สุขภาพ",
  family: "ครอบครัว",
  interest: "ความสนใจ"
};

const THAI_FULL_MONTHS = [
  "มกราคม",
  "กุมภาพันธ์",
  "มีนาคม",
  "เมษายน",
  "พฤษภาคม",
  "มิถุนายน",
  "กรกฎาคม",
  "สิงหาคม",
  "กันยายน",
  "ตุลาคม",
  "พฤศจิกายน",
  "ธันวาคม"
] as const;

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

function daysInThaiMonth(yearAd: number | null, month: number | null): number {
  if (!month) return 31;
  if (month === 2) {
    if (!yearAd) return 29;
    const isLeap = (yearAd % 4 === 0 && yearAd % 100 !== 0) || yearAd % 400 === 0;
    return isLeap ? 29 : 28;
  }
  if (month === 4 || month === 6 || month === 9 || month === 11) return 30;
  return 31;
}

function formatCountdownTh(dateIso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateIso.trim());
  if (!m) return "";
  const evMs = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  const nowBkk = new Date(Date.now() + 7 * 60 * 60 * 1000);
  const todayMs = Date.UTC(
    nowBkk.getUTCFullYear(),
    nowBkk.getUTCMonth(),
    nowBkk.getUTCDate()
  );
  const diffDays = Math.round((evMs - todayMs) / (24 * 60 * 60 * 1000));
  if (diffDays === 0) return "วันนี้";
  if (diffDays === 1) return "พรุ่งนี้";
  if (diffDays > 1) return `อีก ${diffDays} วัน`;
  if (diffDays === -1) return "เมื่อวาน";
  return `ผ่านมา ${Math.abs(diffDays)} วัน`;
}

const STYLE_TONE_OPTIONS: ReadonlyArray<{ value: StyleTone; label: string }> = [
  { value: "warm_gentle", label: "อ่อนโยนอบอุ่น" },
  { value: "balanced", label: "สมดุลตรงจุด" },
  { value: "direct_candid", label: "ตรงไปตรงมา" }
];

const STYLE_DETAIL_OPTIONS: ReadonlyArray<{ value: StyleDetailLevel; label: string }> = [
  { value: "concise", label: "สั้นกระชับ" },
  { value: "balanced", label: "พอดีๆ" },
  { value: "detailed", label: "ละเอียดเจาะลึก" }
];

function formatShortBangkokDate(isoOrDate: string | null | undefined): string {
  if (!isoOrDate) return "";
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(isoOrDate.trim());
  if (!match) return isoOrDate;
  const monthIdx = Number(match[2]) - 1;
  const day = Number(match[3]);
  const monthLabel = THAI_SHORT_MONTHS[monthIdx];
  return monthLabel ? `${day} ${monthLabel}` : isoOrDate;
}

const LEGACY_KEY_ALIASES: Record<string, string> = {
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

function inferDeleteSectionForLegacyKey(rawKey: string): {
  section: "coreProfile" | "activeTopics";
  key: string;
} {
  const lower = rawKey.trim().toLowerCase();
  const canonical = LEGACY_KEY_ALIASES[lower] ?? lower;
  if (canonical in CORE_LABEL_MAP && lower !== "career_dilemma") {
    return { section: "coreProfile", key: canonical };
  }
  return { section: "activeTopics", key: canonical };
}

const STATUS_LABEL: Record<string, { label: string; cls: string }> = {
  completed: {
    label: "บันทึกครบแล้ว",
    cls: "bg-[#6EC29C]/15 text-[#6EC29C]"
  },
  timeout: {
    label: "ครบเวลาสนทนา",
    cls: "bg-[#D4AF6A]/15 text-[#ECD29E]"
  },
  aborted: {
    label: "จบรอบก่อนกำหนด",
    cls: "bg-[#1E1530] text-[#B0A2C6]"
  },
  active: {
    label: "กำลังสนทนา",
    cls: "bg-[#D4AF6A]/20 text-[#ECD29E]"
  }
};

function formatDateTime(iso: string | null): string {
  if (!iso) return "-";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString("th-TH", {
    day: "2-digit",
    month: "short",
    year: "2-digit",
    hour: "2-digit",
    minute: "2-digit"
  });
}

function formatDuration(seconds: number | null): string {
  if (seconds === null || !Number.isFinite(seconds)) return "-";
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return m > 0 ? `${m} นาที ${s} วิ` : `${s} วินาที`;
}

function shortCardName(nameTh?: string, nameEn?: string): string {
  const th = (nameTh ?? "").trim();
  if (th) {
    const stripped = th.replace(/\s*\([^)]*\)\s*/g, " ").trim();
    return stripped || th;
  }
  return (nameEn ?? "").trim() || "ไพ่ทาโร่";
}

function parseStructuredSummary(raw: string | null): {
  headline: string | null;
  overview: string;
  advice: string | null;
} {
  if (!raw || !raw.trim()) {
    return {
      headline: null,
      overview: "ไม่มีบันทึกคำทำนายสำหรับรอบนี้",
      advice: null
    };
  }

  let headline: string | null = null;
  let advice: string | null = null;
  const overviewLines: string[] = [];

  for (const line of raw.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    if (trimmed.startsWith("หัวข้อ:") && !headline) {
      headline = trimmed.slice("หัวข้อ:".length).trim() || null;
      continue;
    }
    if (trimmed.startsWith("คำแนะนำ:") && !advice) {
      advice = trimmed.slice("คำแนะนำ:".length).trim() || null;
      continue;
    }
    overviewLines.push(trimmed);
  }

  return {
    headline,
    overview: overviewLines.join("\n") || raw.trim(),
    advice
  };
}

export function HistoryPanel({
  idToken,
  isLoggedIn,
  liffIdConfigured,
  initialShareDaily,
  onConsumedShareDaily,
  onLogin
}: HistoryPanelProps) {
  const [activeSection, setActiveSection] = useState<"diary" | "journey" | "settings">("diary");
  const [diaryFilter, setDiaryFilter] = useState<"all" | "palmistry" | "tarot" | "companion">("all");
  const [data, setData] = useState<HistoryResponse | null>(null);
  const [dailyData, setDailyData] = useState<DailyHoroscopeApiResponse | null>(null);
  const [shareData, setShareData] = useState<ShareCardData | null>(null);
  const [savingAccuracyId, setSavingAccuracyId] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmWipe, setConfirmWipe] = useState(false);
  const [wiping, setWiping] = useState(false);
  const [wipeNotice, setWipeNotice] = useState<string | null>(null);
  const [brokenThumbs, setBrokenThumbs] = useState<Record<string, boolean>>({});
  const [brokenPalmImages, setBrokenPalmImages] = useState<Record<string, boolean>>({});
  const [deletingPalmImageId, setDeletingPalmImageId] = useState<string | null>(null);
  const [draftNickname, setDraftNickname] = useState("");
  const [draftBirthDay, setDraftBirthDay] = useState<string>("");
  const [draftBirthMonth, setDraftBirthMonth] = useState<string>("");
  const [draftBirthYearBe, setDraftBirthYearBe] = useState<string>("");
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileNotice, setProfileNotice] = useState<string | null>(null);
  const [deletingMemoryKey, setDeletingMemoryKey] = useState<string | null>(null);
  const [savingMemoryPref, setSavingMemoryPref] = useState(false);

  const loadHistory = useCallback(async () => {
    if (!idToken) return;
    setLoading(true);
    setError(null);
    try {
      const [histRes, dailyRes] = await Promise.all([
        fetch("/api/sessions/history", {
          headers: { Authorization: `Bearer ${idToken}` }
        }),
        fetch("/api/sessions/daily", {
          headers: { Authorization: `Bearer ${idToken}` }
        }).catch(() => null)
      ]);
      const body = (await histRes.json().catch(() => null)) as
        | (HistoryResponse & { error?: string })
        | null;
      if (!histRes.ok || !body) {
        throw new Error(body?.error || `โหลดสมุดบันทึกดวงไม่สำเร็จ (${histRes.status})`);
      }
      setData(body);
      if (dailyRes && dailyRes.ok) {
        const dBody = (await dailyRes.json().catch(() => null)) as DailyHoroscopeApiResponse | null;
        if (dBody) setDailyData(dBody);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, [idToken]);

  useEffect(() => {
    if (
      initialShareDaily &&
      dailyData?.drawn &&
      dailyData.horoscope
    ) {
      const h = dailyData.horoscope;
      setShareData({
        kind: "daily",
        formattedDateTh: h.formattedDateTh,
        nickname: dailyData.nickname,
        zodiacTh: dailyData.astrology?.zodiacTh ?? null,
        cardName: shortCardName(h.nameTh, h.nameEn),
        orientation: h.orientation,
        orientationLabel: h.orientationLabel,
        imageFilename: h.imageFilename,
        dailyMessage: h.dailyMessage,
        dailyCaution: h.dailyCaution ?? dailyData.personalCaution?.caution ?? null,
        luckyTip: h.luckyTip,
        tellerName: "Mootiverse · จักรวาลแห่งโชคชะตา"
      });
      onConsumedShareDaily?.();
    }
  }, [initialShareDaily, dailyData, onConsumedShareDaily]);

  const handleRateAccuracy = async (
    item: HistorySessionItem,
    sentiment: "positive" | "neutral" | "negative"
  ) => {
    if (!idToken || savingAccuracyId) return;
    setSavingAccuracyId(item.id);
    setError(null);
    try {
      const mode =
        item.reading_type === "palmistry" || item.palm_analysis
          ? "palm"
          : item.duration_seconds === null
            ? "text"
            : "voice";
      const res = await fetch(`/api/sessions/${item.id}/feedback`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${idToken}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          phase: "followup",
          mode,
          sentiment
        })
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as { error?: string } | null;
        throw new Error(body?.error || `บันทึกคะแนนความแม่นไม่สำเร็จ (${res.status})`);
      }
      setData((prev) =>
        prev
          ? {
              ...prev,
              sessions: prev.sessions.map((s) =>
                s.id === item.id ? { ...s, accuracy_rating: sentiment } : s
              )
            }
          : prev
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSavingAccuracyId(null);
    }
  };

  const handleDeletePalmImage = async (sessionId: string) => {
    if (!idToken || deletingPalmImageId) return;
    setDeletingPalmImageId(sessionId);
    setError(null);
    try {
      const res = await fetch(`/api/sessions/${sessionId}/palm/image`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${idToken}` }
      });
      const body = (await res.json().catch(() => null)) as {
        ok?: boolean;
        error?: string;
      } | null;
      if (!res.ok || !body?.ok) {
        throw new Error(body?.error || `ลบรูปลายมือไม่สำเร็จ (${res.status})`);
      }
      setData((prev) =>
        prev
          ? {
              ...prev,
              sessions: prev.sessions.map((s) =>
                s.id === sessionId && s.palm_analysis
                  ? {
                      ...s,
                      palm_analysis: {
                        ...s.palm_analysis,
                        palmImageUrl: null
                      }
                    }
                  : s
              )
            }
          : prev
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setDeletingPalmImageId(null);
    }
  };

  useEffect(() => {
    if (idToken) {
      void loadHistory();
    }
  }, [idToken, loadHistory]);

  useEffect(() => {
    if (!data?.user) return;
    setDraftNickname(data.user.nickname ?? "");
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec((data.user.birth_date ?? "").trim());
    if (m) {
      setDraftBirthYearBe(String(Number(m[1]) + 543));
      setDraftBirthMonth(String(Number(m[2])));
      setDraftBirthDay(String(Number(m[3])));
    } else {
      setDraftBirthYearBe("");
      setDraftBirthMonth("");
      setDraftBirthDay("");
    }
  }, [data?.user]);

  const maxDraftDays = daysInThaiMonth(
    draftBirthYearBe ? Number(draftBirthYearBe) - 543 : null,
    draftBirthMonth ? Number(draftBirthMonth) : null
  );

  useEffect(() => {
    if (draftBirthDay && Number(draftBirthDay) > maxDraftDays) {
      setDraftBirthDay(String(maxDraftDays));
    }
  }, [draftBirthDay, maxDraftDays]);

  const currentBeYear = new Date().getFullYear() + 543;
  const birthYearBeOptions: number[] = [];
  for (let y = currentBeYear - 10; y >= 2470; y -= 1) {
    birthYearBeOptions.push(y);
  }

  const handleSaveProfile = async () => {
    if (!idToken || savingProfile) return;
    const hasAnyDatePart = Boolean(draftBirthDay || draftBirthMonth || draftBirthYearBe);
    const hasAllDateParts = Boolean(draftBirthDay && draftBirthMonth && draftBirthYearBe);
    if (hasAnyDatePart && !hasAllDateParts) {
      setError("กรุณาเลือก วัน เดือน และปีเกิด (พ.ศ.) ให้ครบทั้ง 3 ช่อง หรือเว้นว่างทั้งหมดนะคะ");
      return;
    }

    const birthDateIso = hasAllDateParts
      ? `${Number(draftBirthYearBe) - 543}-${draftBirthMonth.padStart(2, "0")}-${draftBirthDay.padStart(2, "0")}`
      : null;

    setSavingProfile(true);
    setError(null);
    setProfileNotice(null);
    try {
      const res = await fetch("/api/sessions/profile", {
        method: "PATCH",
        headers: {
          Authorization: `Bearer ${idToken}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          nickname: draftNickname.trim() || null,
          birth_date: birthDateIso
        })
      });
      const body = (await res.json().catch(() => null)) as {
        ok?: boolean;
        user?: HistoryResponse["user"];
        error?: string;
      } | null;
      if (!res.ok || !body?.ok || !body.user) {
        throw new Error(body?.error || `บันทึกข้อมูลไม่สำเร็จ (${res.status})`);
      }
      setData((prev) =>
        prev
          ? {
              ...prev,
              user: {
                ...prev.user,
                nickname: body.user!.nickname,
                birth_date: body.user!.birth_date,
                astrology: body.user!.astrology ?? null
              }
            }
          : prev
      );
      setProfileNotice("บันทึกข้อมูลส่วนตัวเรียบร้อยแล้ว หมอดูและอุ่นใจจะใช้เรียกชื่อคุณได้ถูกต้องค่ะ");
      void loadHistory();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSavingProfile(false);
    }
  };

  const handleWipeMemory = async () => {
    if (!idToken) return;
    setWiping(true);
    setError(null);
    setWipeNotice(null);
    try {
      const res = await fetch("/api/sessions/memory", {
        method: "DELETE",
        headers: {
          Authorization: `Bearer ${idToken}`
        }
      });
      const body = (await res.json().catch(() => null)) as {
        ok?: boolean;
        deletedChatLogs?: number;
        clearedSessions?: number;
        error?: string;
      } | null;
      if (!res.ok || !body?.ok) {
        throw new Error(body?.error || `ล้างข้อมูลไม่สำเร็จ (${res.status})`);
      }
      setConfirmWipe(false);
      setWipeNotice(
        `ล้างข้อมูลส่วนตัวแล้ว (ข้อความ ${body.deletedChatLogs ?? 0} รายการ, คำทำนาย ${body.clearedSessions ?? 0} รอบ)`
      );
      await loadHistory();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setWiping(false);
    }
  };

  const handleDeleteMemoryItem = async (
    section:
      | "coreProfile"
      | "activeTopics"
      | "lifeChapters"
      | "keyPeople"
      | "upcomingEvents"
      | "openPredictions",
    key: string
  ) => {
    if (!idToken || deletingMemoryKey) return;
    const lockKey = `${section}:${key}`;
    setDeletingMemoryKey(lockKey);
    setError(null);
    try {
      const res = await fetch("/api/sessions/memory/item", {
        method: "DELETE",
        headers: {
          Authorization: `Bearer ${idToken}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({ section, key })
      });
      const body = (await res.json().catch(() => null)) as {
        ok?: boolean;
        state?: UserMemoryState;
        error?: string;
      } | null;
      if (!res.ok || !body?.ok || !body.state) {
        throw new Error(body?.error || `ลบความจำไม่สำเร็จ (${res.status})`);
      }
      setData((prev) => {
        if (!prev) return prev;
        const nextFlat: Record<string, unknown> = { ...body.state!.coreProfile };
        for (const t of body.state!.activeTopics) {
          if (!(t.key in nextFlat)) nextFlat[t.key] = t.summary;
        }
        return {
          ...prev,
          user: {
            ...prev.user,
            memory_state: body.state!,
            profile_summary: nextFlat
          }
        };
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setDeletingMemoryKey(null);
    }
  };

  const handleResolveActiveTopic = async (topicKey: string) => {
    if (!idToken || deletingMemoryKey) return;
    const lockKey = `resolve:${topicKey}`;
    setDeletingMemoryKey(lockKey);
    setError(null);
    try {
      const res = await fetch("/api/sessions/memory/resolve-topic", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${idToken}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({ key: topicKey })
      });
      const body = (await res.json().catch(() => null)) as {
        ok?: boolean;
        state?: UserMemoryState;
        error?: string;
      } | null;
      if (!res.ok || !body?.ok || !body.state) {
        throw new Error(body?.error || `ปิดเรื่องไม่สำเร็จ (${res.status})`);
      }
      setData((prev) => {
        if (!prev) return prev;
        const nextFlat: Record<string, unknown> = { ...body.state!.coreProfile };
        for (const t of body.state!.activeTopics) {
          if (!(t.key in nextFlat)) nextFlat[t.key] = t.summary;
        }
        return {
          ...prev,
          user: {
            ...prev.user,
            memory_state: body.state!,
            profile_summary: nextFlat
          }
        };
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setDeletingMemoryKey(null);
    }
  };

  const handleVerifyPrediction = async (
    id: string,
    verdict: "hit" | "partial" | "missed"
  ) => {
    if (!idToken || deletingMemoryKey) return;
    const lockKey = `verify:${id}`;
    setDeletingMemoryKey(lockKey);
    setError(null);
    try {
      const res = await fetch("/api/sessions/memory/verify-prediction", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${idToken}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({ id, verdict })
      });
      const body = (await res.json().catch(() => null)) as {
        ok?: boolean;
        state?: UserMemoryState;
        error?: string;
      } | null;
      if (!res.ok || !body?.ok || !body.state) {
        throw new Error(body?.error || `บันทึกผลคำทำนายไม่สำเร็จ (${res.status})`);
      }
      setData((prev) => {
        if (!prev) return prev;
        const nextFlat: Record<string, unknown> = { ...body.state!.coreProfile };
        for (const t of body.state!.activeTopics) {
          if (!(t.key in nextFlat)) nextFlat[t.key] = t.summary;
        }
        return {
          ...prev,
          user: {
            ...prev.user,
            memory_state: body.state!,
            profile_summary: nextFlat
          }
        };
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setDeletingMemoryKey(null);
    }
  };

  const handleUpdateMemoryPreferences = async (patch: {
    tone?: StyleTone;
    detailLevel?: StyleDetailLevel;
    memoryOptOut?: boolean;
  }) => {
    if (!idToken || savingMemoryPref) return;
    setSavingMemoryPref(true);
    setError(null);
    try {
      const res = await fetch("/api/sessions/memory/preferences", {
        method: "PATCH",
        headers: {
          Authorization: `Bearer ${idToken}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify(patch)
      });
      const body = (await res.json().catch(() => null)) as {
        ok?: boolean;
        state?: UserMemoryState;
        memoryOptOut?: boolean;
        memoryVersion?: number;
        lastCompactedAt?: string | null;
        error?: string;
      } | null;
      if (!res.ok || !body?.ok) {
        throw new Error(body?.error || `บันทึกสไตล์การดูดวงไม่สำเร็จ (${res.status})`);
      }
      setData((prev) =>
        prev
          ? {
              ...prev,
              user: {
                ...prev.user,
                memory_state: body.state ?? prev.user.memory_state,
                memory_opt_out:
                  typeof body.memoryOptOut === "boolean"
                    ? body.memoryOptOut
                    : prev.user.memory_opt_out,
                memory_version:
                  typeof body.memoryVersion === "number"
                    ? body.memoryVersion
                    : prev.user.memory_version,
                last_compacted_at:
                  body.lastCompactedAt !== undefined
                    ? body.lastCompactedAt
                    : prev.user.last_compacted_at
              }
            }
          : prev
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSavingMemoryPref(false);
    }
  };

  if (liffIdConfigured && (!isLoggedIn || !idToken)) {
    return (
      <section className="my-6 py-6 text-center">
        <History className="mx-auto mb-3 h-8 w-8 text-[#ECD29E]" />
        <h2 className="font-display text-lg font-semibold text-[#F5F0FA]">
          เข้าสู่ระบบ LINE เพื่อเปิดสมุดบันทึกดวง
        </h2>
        <p className="mt-1.5 text-xs leading-relaxed text-[#B0A2C6]">
          บันทึกคำทำนายและข้อมูลส่วนตัวถูกผูกไว้กับบัญชี LINE ของคุณเท่านั้น
        </p>
        <button
          type="button"
          onClick={onLogin}
          className="mt-5 inline-flex items-center gap-2 rounded-2xl bg-[#D4AF6A] px-5 py-2.5 text-sm font-semibold text-[#0B0712] transition hover:bg-[#ECD29E]"
        >
          <LogIn className="h-4 w-4" /> เข้าสู่ระบบด้วย LINE
        </button>
      </section>
    );
  }

  if (!idToken) {
    return (
      <section className="my-4 rounded-2xl border border-[#2E2245] bg-[#140E20] p-5 text-center text-xs text-[#B0A2C6]">
        กรุณาเปิดผ่านแอป LINE เพื่อดูสมุดบันทึกดวงส่วนตัวของคุณนะคะ
      </section>
    );
  }

  const profileEntries = Object.entries(data?.user.profile_summary ?? {}).filter(
    ([, v]) => v !== null && v !== undefined && String(v).trim() !== ""
  );
  const memState = data?.user.memory_state ?? null;
  const coreEntries = Object.entries(memState?.coreProfile ?? {}).filter(
    ([, v]) => typeof v === "string" && v.trim() !== ""
  );
  const activeTopics = memState?.activeTopics ?? [];
  const lifeChapters = memState?.lifeChapters ?? [];
  const keyPeople = memState?.keyPeople ?? [];
  const upcomingEvents = memState?.upcomingEvents ?? [];
  const openPredictions = memState?.openPredictions ?? [];
  const predictionStats = memState?.predictionStats;
  const stylePref = memState?.stylePreferences ?? {};
  const memoryOptOut = Boolean(data?.user.memory_opt_out);
  const hasStructuredMemory = Boolean(memState);
  const sessions = data?.sessions ?? [];
  const isCompanionSessionItem = (s: HistorySessionItem) =>
    s.reading_type === "companion" || s.fortune_teller_id === "ounjai";
  const isPalmSessionItem = (s: HistorySessionItem) =>
    s.reading_type === "palmistry" || Boolean(s.palm_analysis);
  const hasPalmSessions = sessions.some(isPalmSessionItem);
  const hasCompanionSessions = sessions.some(isCompanionSessionItem);
  const hasTarotSessions = sessions.some(
    (s) => !isCompanionSessionItem(s) && !isPalmSessionItem(s)
  );
  const diaryCategoryCount = [
    hasPalmSessions,
    hasTarotSessions,
    hasCompanionSessions
  ].filter(Boolean).length;
  const filteredSessions = sessions.filter((s) => {
    if (diaryFilter === "all") return true;
    if (diaryFilter === "palmistry") return isPalmSessionItem(s);
    if (diaryFilter === "companion") return isCompanionSessionItem(s);
    return !isPalmSessionItem(s) && !isCompanionSessionItem(s);
  });
  const journeyAttentionCount = openPredictions.length + upcomingEvents.length;
  const hasAnyMemoryItems =
    coreEntries.length > 0 ||
    activeTopics.length > 0 ||
    lifeChapters.length > 0 ||
    keyPeople.length > 0 ||
    upcomingEvents.length > 0 ||
    openPredictions.length > 0;

  const handleShareJourneyCard = () => {
    const latestPalm = sessions.find((s) => s.reading_type === "palmistry" && s.palm_analysis);
    const latestTarot = sessions.find(
      (s) =>
        !isCompanionSessionItem(s) &&
        s.reading_type !== "palmistry" &&
        !s.palm_analysis &&
        (s.ai_summary || (s.cards_drawn?.cards?.length ?? 0) > 0)
    );
    const latestPalmHeadline =
      latestPalm?.palm_analysis?.headline?.trim() || null;
    const latestTarotHeadline = latestTarot?.ai_summary
      ? latestTarot.ai_summary
          .split("\n")
          .find((l) => l.trim().startsWith("หัวข้อ:"))
          ?.replace("หัวข้อ:", "")
          .trim() ||
        latestTarot.ai_summary.split("\n")[0]?.trim().slice(0, 60) ||
        null
      : null;

    const topThemes: string[] = [];
    for (const ev of upcomingEvents) {
      topThemes.push(`นัดสำคัญ (${formatShortBangkokDate(ev.eventDate)}): ${ev.title}`);
    }
    for (const t of activeTopics) {
      if (topThemes.length >= 3) break;
      topThemes.push(`${TOPIC_LABEL_MAP[t.key] ?? t.key}: ${t.summary}`);
    }
    for (const ch of lifeChapters) {
      if (topThemes.length >= 3) break;
      topThemes.push(`${ch.period}: ${ch.summary}`);
    }

    const styleSummary =
      stylePref.tone === "direct_candid"
        ? "ชอบคำทำนายตรงประเด็น"
        : stylePref.tone === "warm_gentle"
          ? "ชอบโทนอบอุ่นให้กำลังใจ"
          : null;

    const now = new Date();
    const bkkMonth = now.getMonth();
    const beYear = now.getFullYear() + 543;
    const formattedPeriodTh = `เส้นทางชีวิต · ${THAI_SHORT_MONTHS[bkkMonth] ?? ""} ${beYear}`;

    setShareData({
      kind: "journey",
      formattedPeriodTh,
      nickname: data?.user.nickname ?? null,
      astrologyLabel: data?.user.astrology?.label ?? null,
      buddhaPostureTh: data?.user.astrology?.buddhaPostureTh ?? null,
      totalReadings: sessions.length,
      accuracyHits:
        (predictionStats?.hits ?? 0) + (predictionStats?.partials ?? 0),
      accuracyChecked: predictionStats?.totalChecked ?? 0,
      topThemes,
      latestPalmHeadline,
      latestTarotHeadline,
      styleLabel: styleSummary,
      blessingText:
        data?.user.astrology?.meritSuggestionTh
          ? `จังหวะนี้ขอให้ใจมั่นคงและมีสติ เสริมพลังบวกด้วยการ${data.user.astrology.meritSuggestionTh}นะคะ`
          : "ทุกจังหวะชีวิตกำลังพาคุณเติบโตอย่างงดงาม ขอให้มั่นใจในทุกก้าวที่ตัดสินใจนะคะ",
      tellerName: "Mootiverse · จักรวาลแห่งโชคชะตา"
    });
  };

  return (
    <div className="my-2 space-y-4 text-left">
      {error && (
        <div className="rounded-xl border border-[#E07A85]/45 bg-[#27131D] px-3.5 py-2.5 text-xs text-[#F5F0FA]">
          {error}
        </div>
      )}

      {wipeNotice && (
        <div className="rounded-xl border border-[#6EC29C]/40 bg-[#132B24] px-3.5 py-2.5 text-xs text-[#F5F0FA]">
          {wipeNotice}
        </div>
      )}

      {profileNotice && (
        <div className="rounded-xl border border-[#6EC29C]/40 bg-[#132B24] px-3.5 py-2.5 text-xs text-[#F5F0FA]">
          {profileNotice}
        </div>
      )}

      {/* Compact Editorial Header */}
      <header className="flex items-start justify-between gap-3 pt-1">
        <div className="min-w-0 flex-1">
          <h2 className="font-display truncate text-xl font-semibold tracking-tight text-[#F5F0FA]">
            {data?.user.nickname?.trim()
              ? `คุณ${data.user.nickname.trim()}`
              : "สมุดบันทึกดวงของคุณ"}
          </h2>
          <p className="mt-0.5 truncate text-xs text-[#B0A2C6]">
            {data?.user.astrology
              ? `${data.user.astrology.label}${
                  data.user.astrology.buddhaPostureTh
                    ? ` · ${data.user.astrology.buddhaPostureTh}`
                    : ""
                }`
              : "ยังไม่ได้ระบุวันเกิด พ.ศ. — แตะแท็บตั้งค่าเพื่อคำนวณพื้นดวง"}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          {data && (
            <button
              type="button"
              onClick={handleShareJourneyCard}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#D4AF6A] px-3 py-1.5 text-[11px] font-semibold text-[#0B0712] transition hover:bg-[#ECD29E]"
            >
              <Share2 className="h-3.5 w-3.5" />
              การ์ด 9:16
            </button>
          )}
          <button
            type="button"
            aria-label="รีเฟรชสมุดบันทึกดวง"
            disabled={loading}
            onClick={() => void loadHistory()}
            className="inline-flex h-8 w-8 items-center justify-center rounded-xl border border-[#2E2245] bg-[#140E20] text-[#ECD29E] transition hover:border-[#D4AF6A]/60 disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
          </button>
        </div>
      </header>

      {/* 3-Tab Sub-Navigation (บันทึกดวง | เส้นทางชีวิต | ตั้งค่า) */}
      <nav
        aria-label="หมวดสมุดบันทึกดวง"
        className="grid grid-cols-3 gap-1 rounded-xl border border-[#2E2245] bg-[#140E20] p-1"
      >
        <button
          type="button"
          onClick={() => setActiveSection("diary")}
          className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-medium transition ${
            activeSection === "diary"
              ? "bg-[#D4AF6A] font-semibold text-[#0B0712]"
              : "text-[#B0A2C6] hover:text-[#F5F0FA]"
          }`}
        >
          <Sun className="h-3.5 w-3.5 shrink-0" />
          <span>บันทึกดวง</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveSection("journey")}
          className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-medium transition ${
            activeSection === "journey"
              ? "bg-[#D4AF6A] font-semibold text-[#0B0712]"
              : "text-[#B0A2C6] hover:text-[#F5F0FA]"
          }`}
        >
          <Sparkles className="h-3.5 w-3.5 shrink-0" />
          <span>เส้นทางชีวิต</span>
          {journeyAttentionCount > 0 && (
            <span
              className={`rounded-full px-1.5 py-0.5 text-[10px] leading-none tabular-nums ${
                activeSection === "journey"
                  ? "bg-[#0B0712]/20 text-[#0B0712]"
                  : "bg-[#2E2245] text-[#ECD29E]"
              }`}
            >
              {journeyAttentionCount}
            </span>
          )}
        </button>
        <button
          type="button"
          onClick={() => setActiveSection("settings")}
          className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-medium transition ${
            activeSection === "settings"
              ? "bg-[#D4AF6A] font-semibold text-[#0B0712]"
              : "text-[#B0A2C6] hover:text-[#F5F0FA]"
          }`}
        >
          <SlidersHorizontal className="h-3.5 w-3.5 shrink-0" />
          <span>ตั้งค่า</span>
        </button>
      </nav>

      {/* ==================== TAB 1: บันทึกดวง (Daily + Diary) ==================== */}
      {activeSection === "diary" && (
        <div className="space-y-6">
          {/* Daily Horoscope & Personalized Daily Caution Card (Flat 1-layer card) */}
          {dailyData && (
            <section className="rounded-2xl border border-[#2E2245] bg-[#140E20] p-4">
              <div className="flex items-baseline justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Sun className="h-4 w-4 shrink-0 text-[#ECD29E]" />
                  <h3 className="font-display text-base font-semibold text-[#F5F0FA]">
                    ดวงประจำวัน &amp; ข้อควรระวัง
                  </h3>
                </div>
                <span className="shrink-0 text-[11px] text-[#B0A2C6]">
                  {dailyData.dateInfo.formattedDateTh}
                </span>
              </div>

              {dailyData.personalCaution && (
                <div className="mt-3 rounded-xl border border-[#D97706]/50 bg-[#241709]/80 p-3.5">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-[#FBBF24]">
                    <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                    <span>{dailyData.personalCaution.title}</span>
                  </div>
                  <p className="mt-1.5 text-xs leading-relaxed text-[#FEF3C7]">
                    {dailyData.personalCaution.caution}
                  </p>
                  <p className="mt-2 border-t border-[#5B3B12] pt-2 text-[11px] leading-relaxed text-[#ECD29E]">
                    แนวทางรับมือ: {dailyData.personalCaution.actionTip}
                  </p>
                  {dailyData.personalCaution.sourceTags.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {dailyData.personalCaution.sourceTags.map((tag) => (
                        <span
                          key={tag}
                          className="rounded-full bg-[#0B0712]/70 px-2 py-0.5 text-[10px] text-[#B0A2C6]"
                        >
                          {tag}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {!dailyData.astrology && (
                <button
                  type="button"
                  onClick={() => setActiveSection("settings")}
                  className="mt-2.5 text-left text-[11px] text-[#B8A3E3] underline-offset-4 hover:text-[#ECD29E] hover:underline"
                >
                  เพิ่มวันเกิด พ.ศ. ในแท็บตั้งค่า เพื่อให้คำเตือนตรงพื้นดวงของคุณมากขึ้น
                </button>
              )}

              {dailyData.drawn && dailyData.horoscope ? (
                <div className="mt-3.5 flex items-center justify-between gap-3 border-t border-[#2E2245] pt-3.5">
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-semibold text-[#ECD29E]">
                      ไพ่วันนี้: {shortCardName(dailyData.horoscope.nameTh, dailyData.horoscope.nameEn)}{" "}
                      <span
                        className={
                          dailyData.horoscope.orientation === "reversed"
                            ? "text-[#E07A85]"
                            : "text-[#6EC29C]"
                        }
                      >
                        ({dailyData.horoscope.orientationLabel})
                      </span>
                    </div>
                    <p className="mt-0.5 line-clamp-2 text-[11px] leading-relaxed text-[#D9CFE8]">
                      {dailyData.horoscope.dailyMessage}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const h = dailyData.horoscope!;
                      setShareData({
                        kind: "daily",
                        formattedDateTh: h.formattedDateTh,
                        nickname: dailyData.nickname,
                        zodiacTh: dailyData.astrology?.zodiacTh ?? null,
                        cardName: shortCardName(h.nameTh, h.nameEn),
                        orientation: h.orientation,
                        orientationLabel: h.orientationLabel,
                        imageFilename: h.imageFilename,
                        dailyMessage: h.dailyMessage,
                        dailyCaution: h.dailyCaution ?? dailyData.personalCaution?.caution ?? null,
                        luckyTip: h.luckyTip,
                        tellerName: "Mootiverse · จักรวาลแห่งโชคชะตา"
                      });
                    }}
                    className="inline-flex shrink-0 items-center gap-1 rounded-xl bg-[#D4AF6A] px-3 py-2 text-[11px] font-semibold text-[#0B0712] transition hover:bg-[#ECD29E]"
                  >
                    <Share2 className="h-3.5 w-3.5" /> แชร์ภาพ
                  </button>
                </div>
              ) : (
                <p className="mt-3 border-t border-[#2E2245] pt-3 text-[11px] text-[#B0A2C6]">
                  พิมพ์ &quot;ดวงวันนี้&quot; ในแชต LINE เพื่อเปิดไพ่ประจำวันและรับการ์ดแชร์สวยๆ ได้เลยค่ะ
                </p>
              )}
            </section>
          )}

          {/* Reading Diary */}
          <section className="space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-baseline gap-2">
                <h3 className="font-display text-lg font-semibold text-[#F5F0FA]">
                  คำทำนายที่ผ่านมา
                </h3>
                <span className="tabular-nums text-xs text-[#B0A2C6]">
                  ({sessions.length} รอบ)
                </span>
              </div>

              {diaryCategoryCount >= 2 && (
                <div className="flex flex-wrap items-center gap-1 text-[11px]">
                  {(
                    [
                      { id: "all" as const, label: "ทั้งหมด", show: true },
                      { id: "palmistry" as const, label: "ลายมือ", show: hasPalmSessions },
                      { id: "tarot" as const, label: "ไพ่ทาโรต์", show: hasTarotSessions },
                      { id: "companion" as const, label: "มุมพักใจ", show: hasCompanionSessions }
                    ] as const
                  )
                    .filter((tab) => tab.show)
                    .map((tab) => (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setDiaryFilter(tab.id)}
                        className={`rounded-full px-2.5 py-1 font-medium transition ${
                          diaryFilter === tab.id
                            ? tab.id === "companion"
                              ? "bg-[#10221C] text-[#9EE3C4]"
                              : "bg-[#2E2245] text-[#ECD29E]"
                            : "text-[#B0A2C6] hover:text-[#F5F0FA]"
                        }`}
                      >
                        {tab.label}
                      </button>
                    ))}
                </div>
              )}
            </div>

            {loading && !data ? (
              <div className="py-8 text-center text-xs text-[#B0A2C6]">
                กำลังเปิดสมุดบันทึกดวง...
              </div>
            ) : !data || filteredSessions.length === 0 ? (
              <div className="rounded-2xl border border-[#2E2245] bg-[#140E20] p-6 text-center text-xs text-[#B0A2C6]">
                {sessions.length === 0
                  ? "ยังไม่มีบันทึกในสมุดของคุณ เริ่มดูดวงกับหมอดูคำออย/เซีย หรือคุยกับอุ่นใจได้เลยค่ะ"
                  : "ไม่พบบันทึกในหมวดนี้"}
              </div>
            ) : (
              <div className="divide-y divide-[#2E2245]">
                {filteredSessions.map((item) => {
                  const sessionTeller = getFortuneTeller(item.fortune_teller_id);
                  const isCompanion = isCompanionSessionItem(item);
                  const isPalmistry =
                    !isCompanion &&
                    (item.reading_type === "palmistry" || Boolean(item.palm_analysis));
                  const palm = item.palm_analysis ?? null;
                  const statusMeta = STATUS_LABEL[item.status] ?? {
                    label: item.status,
                    cls: "bg-[#1E1530] text-[#B0A2C6]"
                  };
                  const cards = Array.isArray(item.cards_drawn?.cards)
                    ? item.cards_drawn.cards
                    : [];
                  const parsed = parseStructuredSummary(item.ai_summary);
                  const displayHeadline = palm?.headline || parsed.headline;
                  const displayOverview = palm?.overview || parsed.overview;
                  const displayAdvice = palm?.advice || parsed.advice;
                  const handSideLabel =
                    palm?.handSide === "left"
                      ? "มือซ้าย (ข้างไม่ถนัด)"
                      : "มือขวา (ข้างที่ถนัด)";

                  return (
                    <article key={item.id} className="py-4 first:pt-1">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="tabular-nums text-[#B0A2C6]">
                          {formatDateTime(item.started_at || item.created_at)}
                          {item.duration_seconds !== null
                            ? ` · ${formatDuration(item.duration_seconds)}`
                            : ""}
                        </span>
                        <div className="flex shrink-0 items-center gap-1.5">
                          {isCompanion && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-[#10221C] px-2.5 py-0.5 text-[10px] font-medium text-[#9EE3C4]">
                              <HeartHandshake className="h-3 w-3" />
                              มุมพักใจ · อุ่นใจ
                            </span>
                          )}
                          {isPalmistry && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-[#1E1530] px-2.5 py-0.5 text-[10px] font-medium text-[#ECD29E]">
                              <Hand className="h-3 w-3" />
                              ดูลายมือ
                            </span>
                          )}
                          <span
                            className={`shrink-0 rounded-full px-2.5 py-0.5 text-[10px] font-medium ${statusMeta.cls}`}
                          >
                            {statusMeta.label}
                          </span>
                        </div>
                      </div>

                      {displayHeadline && (
                        <h4 className="font-display mt-2 text-base font-semibold text-[#F5F0FA]">
                          {displayHeadline}
                        </h4>
                      )}

                      {isPalmistry && palm && (
                        <div className="mt-2.5 space-y-2.5">
                          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                            <span className="rounded-full bg-[#140E20] px-2.5 py-0.5 text-[#D9CFE8]">
                              {handSideLabel}
                            </span>
                            {palm.focusTopic && (
                              <span className="rounded-full bg-[#140E20] px-2.5 py-0.5 text-[#ECD29E]">
                                ประเด็น: {palm.focusTopic}
                              </span>
                            )}
                          </div>
                          {palm.palmImageUrl && !brokenPalmImages[item.id] && (
                            <div className="flex justify-center">
                              <div className="relative inline-block overflow-hidden rounded-xl bg-[#0B0712]">
                                <img
                                  src={palm.palmImageUrl}
                                  alt={`รูปลายมือ ${handSideLabel}`}
                                  onError={() =>
                                    setBrokenPalmImages((prev) => ({
                                      ...prev,
                                      [item.id]: true
                                    }))
                                  }
                                  className="max-h-[280px] w-full object-contain"
                                />
                              </div>
                            </div>
                          )}
                          {palm.lines && palm.lines.length > 0 && (
                            <div className="grid grid-cols-2 gap-2">
                              {[
                                ...palm.lines.filter((l) => l.visible !== false),
                                ...palm.lines.filter((l) => l.visible === false)
                              ]
                                .slice(0, 6)
                                .map((line) => (
                                  <div
                                    key={line.id}
                                    className={`rounded-xl bg-[#140E20] px-2.5 py-2 ${
                                      line.visible === false ? "opacity-60" : ""
                                    }`}
                                  >
                                    <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#F5F0FA]">
                                      <span
                                        className="h-2 w-2 shrink-0 rounded-full"
                                        style={{ backgroundColor: line.color || "#ECD29E" }}
                                      />
                                      <span className="truncate">{line.nameTh}</span>
                                      {line.visible === false && (
                                        <span className="ml-auto shrink-0 text-[9px] font-normal text-[#B0A2C6]">
                                          ไม่ปรากฏชัด
                                        </span>
                                      )}
                                    </div>
                                    <p className="mt-1 line-clamp-2 text-[11px] leading-snug text-[#B0A2C6]">
                                      {line.traitSummary}
                                    </p>
                                  </div>
                                ))}
                            </div>
                          )}
                        </div>
                      )}

                      {!isPalmistry && cards.length > 0 && (
                        <div className="mt-3 flex gap-2.5 overflow-x-auto pb-1">
                          {cards.map((card, idx) => {
                            const thumbKey = `${item.id}-${idx}`;
                            const imgUrl = !brokenThumbs[thumbKey]
                              ? tarotImageSrc(card.imageFilename)
                              : null;
                            const isReversed =
                              card.orientation === "reversed" ||
                              card.orientationLabel === "กลับหัว";

                            return (
                              <div
                                key={thumbKey}
                                className="flex w-[94px] shrink-0 flex-col items-center rounded-xl bg-[#140E20] p-2 text-center"
                              >
                                <div className="aspect-[2/3] w-full overflow-hidden rounded-lg bg-[#0B0712]">
                                  {imgUrl ? (
                                    <img
                                      src={imgUrl}
                                      alt={card.nameTh || "ไพ่ทาโร่"}
                                      onError={() =>
                                        setBrokenThumbs((prev) => ({
                                          ...prev,
                                          [thumbKey]: true
                                        }))
                                      }
                                      className={`h-full w-full object-cover ${
                                        isReversed ? "rotate-180" : ""
                                      }`}
                                    />
                                  ) : (
                                    <div className="flex h-full w-full items-center justify-center">
                                      <Layers className="h-4 w-4 text-[#D4AF6A]" />
                                    </div>
                                  )}
                                </div>
                                <span className="mt-1.5 line-clamp-2 text-[10px] leading-tight text-[#B0A2C6]">
                                  {card.positionLabel || `ใบที่ ${idx + 1}`}
                                </span>
                                <span className="mt-0.5 line-clamp-2 text-[11px] font-semibold leading-tight text-[#F5F0FA]">
                                  {shortCardName(card.nameTh, card.nameEn)}
                                </span>
                                <span
                                  className={`mt-1 rounded-full px-1.5 py-0.5 text-[10px] font-medium ${
                                    isReversed
                                      ? "bg-[#E07A85]/15 text-[#E07A85]"
                                      : "bg-[#6EC29C]/15 text-[#6EC29C]"
                                  }`}
                                >
                                  {isReversed ? "กลับหัว" : "หัวตั้ง"}
                                </span>
                              </div>
                            );
                          })}
                        </div>
                      )}

                      <p className="mt-3 whitespace-pre-wrap text-[15px] leading-7 text-[#F5F0FA]">
                        {displayOverview}
                      </p>

                      {isPalmistry && palm?.caution && palm.caution.trim().length > 0 && (
                        <div className="mt-3 rounded-xl border border-[#F59E0B]/35 bg-[#261B0A] px-3.5 py-3">
                          <div className="flex items-center gap-1.5 text-xs font-semibold text-[#F59E0B]">
                            <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                            <span>สิ่งที่ควรระวังช่วงนี้</span>
                          </div>
                          <p className="mt-1 whitespace-pre-wrap text-sm leading-relaxed text-[#FEF3C7]">
                            {palm.caution}
                          </p>
                        </div>
                      )}

                      {displayAdvice && (
                        <div
                          className={`mt-3 rounded-xl px-3.5 py-3 ${
                            isCompanion
                              ? "border border-[#6EC29C]/25 bg-[#0E221D]/70"
                              : "bg-[#140E20]"
                          }`}
                        >
                          <div
                            className={`text-xs font-semibold ${
                              isCompanion ? "text-[#6EC29C]" : "text-[#ECD29E]"
                            }`}
                          >
                            {isCompanion ? "กำลังใจจากอุ่นใจ" : `คำแนะนำจาก${sessionTeller.name}`}
                          </div>
                          <p className="mt-1 whitespace-pre-wrap text-sm leading-relaxed text-[#F5F0FA]">
                            {displayAdvice}
                          </p>
                        </div>
                      )}

                      {/* Share 9:16 + Retrospective Accuracy Rating (hidden for companion sessions) */}
                      {!isCompanion && (cards.length > 0 || displayOverview || isPalmistry) && (
                        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 pt-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                if (isPalmistry && palm) {
                                  const usablePalmImg =
                                    palm.palmImageUrl && !brokenPalmImages[item.id]
                                      ? palm.palmImageUrl
                                      : null;
                                  setShareData({
                                    kind: "palm",
                                    formattedDateTh: formatDateTime(item.started_at || item.created_at),
                                    handSideLabel,
                                    focusTopic: palm.focusTopic ?? null,
                                    headline: displayHeadline || `ผลวิเคราะห์ลายมือจาก${sessionTeller.name}`,
                                    overview: displayOverview,
                                    caution: palm.caution ?? null,
                                    advice: displayAdvice,
                                    annotatedPalmDataUrl: usablePalmImg,
                                    lines: (palm.lines ?? []).map((l) => ({
                                      id: l.id,
                                      nameTh: l.nameTh,
                                      color: l.color,
                                      visible: l.visible,
                                      traitSummary: l.traitSummary
                                    })),
                                    tellerName: sessionTeller.name,
                                    tellerAvatarUrl: sessionTeller.avatarUrl
                                  });
                                } else {
                                  setShareData({
                                    kind: "reading",
                                    formattedDateTh: formatDateTime(item.started_at || item.created_at),
                                    spreadName: item.cards_drawn?.spreadName ?? null,
                                    headline: displayHeadline || `คำทำนายจาก${sessionTeller.name}`,
                                    overview: displayOverview,
                                    advice: displayAdvice,
                                    tellerName: sessionTeller.name,
                                    tellerAvatarUrl: sessionTeller.avatarUrl,
                                    cards
                                  });
                                }
                              }}
                              className="inline-flex items-center gap-1.5 rounded-xl border border-[#433263] bg-[#140E20] px-3 py-1.5 text-[11px] font-semibold text-[#ECD29E] transition hover:border-[#D4AF6A]"
                            >
                              <Share2 className="h-3.5 w-3.5" />{" "}
                              {isPalmistry ? "แชร์การ์ด 9:16" : "บันทึก / แชร์ภาพ"}
                            </button>

                            {isPalmistry && palm?.palmImageUrl && (
                              <button
                                type="button"
                                disabled={deletingPalmImageId === item.id}
                                onClick={() => void handleDeletePalmImage(item.id)}
                                className="inline-flex items-center gap-1 rounded-xl bg-[#27131D] px-2.5 py-1.5 text-[11px] font-medium text-[#E07A85] transition hover:opacity-90 disabled:opacity-50"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                                {deletingPalmImageId === item.id ? "กำลังลบ..." : "ลบรูปลายมือ"}
                              </button>
                            )}
                          </div>

                          {(item.status === "completed" || item.status === "timeout") && (
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="text-[10px] text-[#B0A2C6]">
                                {item.accuracy_rating ? "ความแม่น:" : "ผ่านไปแล้ว:"}
                              </span>
                              {(
                                [
                                  { v: "positive", label: "ตรงมาก" },
                                  { v: "neutral", label: "ใกล้เคียง / รอดูผล" },
                                  { v: "negative", label: "ยังไม่ตรง" }
                                ] as const
                              ).map((opt) => {
                                const active = item.accuracy_rating === opt.v;
                                return (
                                  <button
                                    key={opt.v}
                                    type="button"
                                    disabled={savingAccuracyId === item.id}
                                    onClick={() => void handleRateAccuracy(item, opt.v)}
                                    className={`rounded-full border px-2.5 py-1 text-[10px] font-medium transition ${
                                      active
                                        ? opt.v === "positive"
                                          ? "border-[#6EC29C] bg-[#6EC29C]/15 text-[#6EC29C]"
                                          : opt.v === "neutral"
                                            ? "border-[#D4AF6A] bg-[#1E1530] text-[#ECD29E]"
                                            : "border-[#E07A85] bg-[#27131D] text-[#E07A85]"
                                        : "border-[#2E2245] bg-[#140E20] text-[#D9CFE8] hover:border-[#433263]"
                                    } disabled:opacity-50`}
                                  >
                                    {opt.label}
                                  </button>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      )}
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      )}

      {/* ==================== TAB 2: เส้นทางชีวิต (Thai Long-Term Memory) ==================== */}
      {activeSection === "journey" && (
        <div className="space-y-4">
          {memoryOptOut && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#2E2245] bg-[#140E20] px-4 py-3 text-xs text-[#D9CFE8]">
              <span>ตอนนี้ปิดการจดจำบริบทชีวิตอยู่</span>
              <button
                type="button"
                onClick={() => setActiveSection("settings")}
                className="font-semibold text-[#ECD29E] underline-offset-4 hover:underline"
              >
                ไปเปิดที่แท็บตั้งค่า
              </button>
            </div>
          )}

          <section className="rounded-2xl border border-[#2E2245] bg-[#140E20] p-4">
            <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-[#2E2245] pb-3">
              <div className="flex items-center gap-2">
                <Brain className="h-4 w-4 shrink-0 text-[#ECD29E]" />
                <h3 className="font-display text-base font-semibold text-[#F5F0FA]">
                  สิ่งที่หมอดูจดจำให้คุณ
                </h3>
              </div>
              <span className="text-[11px] text-[#B0A2C6]">
                {predictionStats && predictionStats.totalChecked > 0
                  ? `ตรง/ใกล้เคียง ${predictionStats.hits + predictionStats.partials}/${predictionStats.totalChecked} ข้อ`
                  : data?.user.last_compacted_at
                    ? `เรียบเรียงล่าสุด ${formatShortBangkokDate(data.user.last_compacted_at)}`
                    : `${sessions.length} รอบที่ผ่านมา`}
              </span>
            </div>

            {hasStructuredMemory ? (
              !hasAnyMemoryItems ? (
                <div className="py-6 text-center text-xs leading-relaxed text-[#B0A2C6]">
                  ยังไม่มีเรื่องราวที่บันทึกไว้เพิ่มเติม
                  <br />
                  เมื่อคุยหรือดูดวงกับหมอดูคำออยและเซีย เรื่องสำคัญ นัดหมาย และคนใกล้ตัวจะถูกเก็บไว้อย่างเป็นสัดส่วนที่นี่ค่ะ
                </div>
              ) : (
                <div className="divide-y divide-[#2E2245]">
                  {upcomingEvents.length > 0 && (
                    <div className="py-3.5 first:pt-3">
                      <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-[#ECD29E]">
                        <Calendar className="h-3.5 w-3.5" />
                        <span>วันสำคัญที่กำลังจะมาถึง</span>
                      </div>
                      <ul className="space-y-2">
                        {upcomingEvents.map((ev) => {
                          const busy = deletingMemoryKey === `upcomingEvents:${ev.id}`;
                          const countdown = formatCountdownTh(ev.eventDate);
                          return (
                            <li
                              key={ev.id}
                              className="flex items-start justify-between gap-2 rounded-xl bg-[#0B0712]/70 px-3 py-2.5 text-xs leading-relaxed text-[#F5F0FA]"
                            >
                              <div className="min-w-0 flex-1">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className="rounded-full bg-[#1E1530] px-2 py-0.5 text-[10px] font-semibold text-[#ECD29E] tabular-nums">
                                    {formatShortBangkokDate(ev.eventDate)}
                                  </span>
                                  {countdown && (
                                    <span className="rounded-full bg-[#6EC29C]/15 px-2 py-0.5 text-[10px] font-medium text-[#6EC29C]">
                                      {countdown}
                                    </span>
                                  )}
                                  <span className="font-semibold text-[#F5F0FA]">{ev.title}</span>
                                </div>
                                {ev.note && (
                                  <p className="mt-1 break-words text-[#D9CFE8]">{ev.note}</p>
                                )}
                              </div>
                              <button
                                type="button"
                                aria-label={`ลบเหตุการณ์ ${ev.title}`}
                                disabled={Boolean(deletingMemoryKey)}
                                onClick={() => void handleDeleteMemoryItem("upcomingEvents", ev.id)}
                                className="mt-0.5 shrink-0 rounded p-1 text-[#B0A2C6] transition hover:text-[#E07A85] disabled:opacity-40"
                              >
                                <X className={`h-3.5 w-3.5 ${busy ? "animate-pulse" : ""}`} />
                              </button>
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  )}

                  {activeTopics.length > 0 && (
                    <div className="py-3.5 first:pt-3">
                      <div className="mb-2 text-xs font-semibold text-[#ECD29E]">
                        เรื่องที่หมอดูกำลังติดตามให้
                      </div>
                      <ul className="space-y-2">
                        {activeTopics.map((item) => {
                          const busy = deletingMemoryKey === `activeTopics:${item.key}`;
                          const resolving = deletingMemoryKey === `resolve:${item.key}`;
                          return (
                            <li
                              key={item.key}
                              className="flex items-start justify-between gap-2 rounded-xl bg-[#0B0712]/70 px-3 py-2.5 text-xs leading-relaxed text-[#F5F0FA]"
                            >
                              <div className="min-w-0 flex-1">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className="font-semibold text-[#ECD29E]">
                                    {TOPIC_LABEL_MAP[item.key] ?? PROFILE_LABEL_MAP[item.key] ?? item.key}
                                  </span>
                                  {item.updatedAt && (
                                    <span className="text-[10px] text-[#B0A2C6] tabular-nums">
                                      · {formatShortBangkokDate(item.updatedAt)}
                                    </span>
                                  )}
                                </div>
                                <p className="mt-0.5 break-words text-[#D9CFE8]">{item.summary}</p>
                              </div>
                              <div className="mt-0.5 flex shrink-0 items-center gap-1">
                                <button
                                  type="button"
                                  disabled={Boolean(deletingMemoryKey)}
                                  onClick={() => void handleResolveActiveTopic(item.key)}
                                  className="inline-flex items-center gap-1 rounded-lg bg-[#132B24] px-2 py-1 text-[10px] font-medium text-[#6EC29C] transition hover:bg-[#193A30] disabled:opacity-40"
                                >
                                  <CheckCircle2 className={`h-3 w-3 ${resolving ? "animate-pulse" : ""}`} />
                                  คลี่คลายแล้ว
                                </button>
                                <button
                                  type="button"
                                  aria-label={`ลบหัวข้อ ${TOPIC_LABEL_MAP[item.key] ?? item.key}`}
                                  disabled={Boolean(deletingMemoryKey)}
                                  onClick={() =>
                                    void handleDeleteMemoryItem("activeTopics", item.key)
                                  }
                                  className="rounded p-1 text-[#B0A2C6] transition hover:text-[#E07A85] disabled:opacity-40"
                                >
                                  <X className={`h-3.5 w-3.5 ${busy ? "animate-pulse" : ""}`} />
                                </button>
                              </div>
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  )}

                  {openPredictions.length > 0 && (
                    <div className="py-3.5 first:pt-3">
                      <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-[#ECD29E]">
                        <Sparkles className="h-3.5 w-3.5" />
                        <span>ตรวจผลคำทำนายที่ผ่านมา</span>
                      </div>
                      <ul className="space-y-2">
                        {openPredictions.map((pred) => {
                          const busy =
                            deletingMemoryKey === `verify:${pred.id}` ||
                            deletingMemoryKey === `openPredictions:${pred.id}`;
                          const discLabel =
                            pred.discipline === "palmistry" ? "ลายมือ" : "ไพ่ทาโรต์";
                          return (
                            <li
                              key={pred.id}
                              className="space-y-2 rounded-xl bg-[#0B0712]/70 px-3 py-2.5 text-xs text-[#F5F0FA]"
                            >
                              <div className="flex items-start justify-between gap-2">
                                <div className="min-w-0 flex-1">
                                  <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                                    <span className="rounded-full bg-[#1E1530] px-2 py-0.5 font-medium text-[#ECD29E]">
                                      {discLabel}
                                    </span>
                                    <span className="text-[#B0A2C6] tabular-nums">
                                      {formatShortBangkokDate(pred.date)}
                                    </span>
                                    {pred.targetWindow && (
                                      <span className="text-[#B0A2C6]">· {pred.targetWindow}</span>
                                    )}
                                  </div>
                                  <p className="mt-1 break-words leading-relaxed text-[#F5F0FA]">
                                    {pred.summary}
                                  </p>
                                </div>
                                <button
                                  type="button"
                                  aria-label={`ลบคำทำนาย ${pred.summary}`}
                                  disabled={Boolean(deletingMemoryKey)}
                                  onClick={() =>
                                    void handleDeleteMemoryItem("openPredictions", pred.id)
                                  }
                                  className="shrink-0 rounded p-0.5 text-[#B0A2C6] transition hover:text-[#E07A85] disabled:opacity-40"
                                >
                                  <X className={`h-3.5 w-3.5 ${busy ? "animate-pulse" : ""}`} />
                                </button>
                              </div>
                              <div className="flex flex-wrap items-center gap-1.5">
                                <button
                                  type="button"
                                  disabled={Boolean(deletingMemoryKey)}
                                  onClick={() => void handleVerifyPrediction(pred.id, "hit")}
                                  className="rounded-lg bg-[#132B24] px-2.5 py-1 text-[10px] font-medium text-[#6EC29C] transition hover:bg-[#193A30] disabled:opacity-40"
                                >
                                  ตรงจริง
                                </button>
                                <button
                                  type="button"
                                  disabled={Boolean(deletingMemoryKey)}
                                  onClick={() => void handleVerifyPrediction(pred.id, "partial")}
                                  className="rounded-lg bg-[#241B12] px-2.5 py-1 text-[10px] font-medium text-[#ECD29E] transition hover:bg-[#312518] disabled:opacity-40"
                                >
                                  ใกล้เคียง
                                </button>
                                <button
                                  type="button"
                                  disabled={Boolean(deletingMemoryKey)}
                                  onClick={() => void handleVerifyPrediction(pred.id, "missed")}
                                  className="rounded-lg bg-[#1E1530] px-2.5 py-1 text-[10px] font-medium text-[#B0A2C6] transition hover:text-[#E07A85] disabled:opacity-40"
                                >
                                  ยังไม่เกิด
                                </button>
                              </div>
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  )}

                  {keyPeople.length > 0 && (
                    <div className="py-3.5 first:pt-3">
                      <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-[#B0A2C6]">
                        <Users className="h-3.5 w-3.5 text-[#ECD29E]" />
                        <span>คนสำคัญที่เคยเล่าให้ฟัง</span>
                      </div>
                      <ul className="space-y-1.5">
                        {keyPeople.map((person) => {
                          const busy = deletingMemoryKey === `keyPeople:${person.name}`;
                          return (
                            <li
                              key={person.name}
                              className="flex items-start justify-between gap-2 rounded-xl bg-[#0B0712]/70 px-3 py-2 text-xs leading-relaxed text-[#F5F0FA]"
                            >
                              <div className="min-w-0 flex-1">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className="font-semibold text-[#ECD29E]">{person.name}</span>
                                  <span className="rounded-full bg-[#1E1530] px-2 py-0.5 text-[10px] text-[#D9CFE8]">
                                    {person.relation}
                                  </span>
                                  {person.updatedAt && (
                                    <span className="text-[10px] text-[#B0A2C6] tabular-nums">
                                      · {formatShortBangkokDate(person.updatedAt)}
                                    </span>
                                  )}
                                </div>
                                {person.note && (
                                  <p className="mt-0.5 break-words text-[#D9CFE8]">{person.note}</p>
                                )}
                              </div>
                              <button
                                type="button"
                                aria-label={`ลบข้อมูล ${person.name}`}
                                disabled={Boolean(deletingMemoryKey)}
                                onClick={() => void handleDeleteMemoryItem("keyPeople", person.name)}
                                className="mt-0.5 shrink-0 rounded p-1 text-[#B0A2C6] transition hover:text-[#E07A85] disabled:opacity-40"
                              >
                                <X className={`h-3.5 w-3.5 ${busy ? "animate-pulse" : ""}`} />
                              </button>
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  )}

                  {coreEntries.length > 0 && (
                    <div className="py-3.5 first:pt-3">
                      <div className="mb-2 text-xs font-semibold text-[#B0A2C6]">
                        ข้อมูลพื้นฐานที่จำไว้
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {coreEntries.map(([key, val]) => {
                          const busy = deletingMemoryKey === `coreProfile:${key}`;
                          return (
                            <span
                              key={key}
                              className="inline-flex max-w-full items-center gap-1.5 rounded-xl bg-[#0B0712]/70 px-2.5 py-1.5 text-xs text-[#F5F0FA]"
                            >
                              <span className="shrink-0 font-semibold text-[#ECD29E]">
                                {CORE_LABEL_MAP[key] ?? PROFILE_LABEL_MAP[key] ?? key}:
                              </span>
                              <span className="break-words">{val}</span>
                              <button
                                type="button"
                                aria-label={`ลบความจำ ${CORE_LABEL_MAP[key] ?? key}`}
                                disabled={Boolean(deletingMemoryKey)}
                                onClick={() => void handleDeleteMemoryItem("coreProfile", key)}
                                className="ml-0.5 shrink-0 rounded p-0.5 text-[#B0A2C6] transition hover:text-[#E07A85] disabled:opacity-40"
                              >
                                <X className={`h-3 w-3 ${busy ? "animate-pulse" : ""}`} />
                              </button>
                            </span>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {lifeChapters.length > 0 && (
                    <div className="py-3.5 first:pt-3">
                      <div className="mb-2 text-xs font-semibold text-[#B0A2C6]">
                        เรื่องราวที่ผ่านพ้นไปแล้ว
                      </div>
                      <ul className="space-y-1.5">
                        {lifeChapters.map((chapter, idx) => {
                          const busy =
                            deletingMemoryKey === `lifeChapters:${chapter.period}`;
                          return (
                            <li
                              key={`${chapter.period}-${idx}`}
                              className="flex items-start justify-between gap-2 rounded-xl bg-[#0B0712]/70 px-3 py-2 text-xs text-[#D9CFE8]"
                            >
                              <div className="min-w-0 flex-1">
                                <span className="mr-1.5 rounded-full bg-[#1E1530] px-2 py-0.5 text-[10px] font-medium text-[#ECD29E]">
                                  {chapter.period}
                                </span>
                                <span>{chapter.summary}</span>
                              </div>
                              <button
                                type="button"
                                aria-label={`ลบบริบท ${chapter.period}`}
                                disabled={Boolean(deletingMemoryKey)}
                                onClick={() =>
                                  void handleDeleteMemoryItem(
                                    "lifeChapters",
                                    chapter.period
                                  )
                                }
                                className="shrink-0 rounded p-0.5 text-[#B0A2C6] transition hover:text-[#E07A85] disabled:opacity-40"
                              >
                                <X className={`h-3 w-3 ${busy ? "animate-pulse" : ""}`} />
                              </button>
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  )}
                </div>
              )
            ) : profileEntries.length > 0 ? (
              <div className="mt-3 flex flex-wrap gap-1.5">
                {profileEntries.map(([key, val]) => {
                  const target = inferDeleteSectionForLegacyKey(key);
                  const busy = deletingMemoryKey === `${target.section}:${target.key}`;
                  return (
                    <span
                      key={key}
                      className="inline-flex max-w-full items-center gap-1.5 rounded-xl bg-[#0B0712]/70 px-2.5 py-1.5 text-xs text-[#F5F0FA]"
                    >
                      <span className="shrink-0 font-semibold text-[#ECD29E]">
                        {PROFILE_LABEL_MAP[key] ?? "บันทึกเพิ่มเติม"}:
                      </span>
                      <span className="break-words">{String(val)}</span>
                      <button
                        type="button"
                        aria-label={`ลบความจำ ${PROFILE_LABEL_MAP[key] ?? key}`}
                        disabled={Boolean(deletingMemoryKey)}
                        onClick={() => void handleDeleteMemoryItem(target.section, target.key)}
                        className="ml-0.5 shrink-0 rounded p-0.5 text-[#B0A2C6] transition hover:text-[#E07A85] disabled:opacity-40"
                      >
                        <X className={`h-3 w-3 ${busy ? "animate-pulse" : ""}`} />
                      </button>
                    </span>
                  );
                })}
              </div>
            ) : (
              <p className="py-5 text-center text-xs text-[#B0A2C6]">
                ยังไม่มีเรื่องราวที่บันทึกไว้เพิ่มเติมจากการสนทนา
              </p>
            )}
          </section>

          {data && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#2E2245] bg-[#140E20] px-4 py-3.5">
              <div className="min-w-0 flex-1 text-xs">
                <div className="font-semibold text-[#F5F0FA]">
                  เก็บภาพรวมเส้นทางดวงของคุณไว้แชร์
                </div>
                <p className="mt-0.5 text-[11px] text-[#B0A2C6]">
                  สรุปลายมือ ไพ่ทาโรต์ และเรื่องที่กำลังโฟกัสเป็นการ์ดสวยๆ ขนาดพอดี Story
                </p>
              </div>
              <button
                type="button"
                onClick={handleShareJourneyCard}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-[#D4AF6A] px-3.5 py-2 text-[11px] font-semibold text-[#0B0712] transition hover:bg-[#ECD29E]"
              >
                <Share2 className="h-3.5 w-3.5" />
                สร้างการ์ด 9:16
              </button>
            </div>
          )}
        </div>
      )}

      {/* ==================== TAB 3: ตั้งค่า (Thai Profile พ.ศ., Style & PDPA) ==================== */}
      {activeSection === "settings" && (
        <div className="space-y-4">
          {/* Profile Form with Buddhist Era พ.ศ. 3-Dropdown */}
          <section className="space-y-3 rounded-2xl border border-[#2E2245] bg-[#140E20] p-4">
            <div className="flex items-center gap-2">
              <User className="h-4 w-4 shrink-0 text-[#ECD29E]" />
              <h3 className="font-display text-base font-semibold text-[#F5F0FA]">
                ข้อมูลส่วนตัวสำหรับคำนวณดวง
              </h3>
            </div>

            <label className="block space-y-1">
              <span className="text-xs text-[#B0A2C6]">ชื่อเล่นที่อยากให้หมอดูเรียก</span>
              <input
                type="text"
                maxLength={40}
                value={draftNickname}
                onChange={(e) => setDraftNickname(e.target.value)}
                placeholder="เช่น ออย, บอส, เมย์"
                className="w-full rounded-xl border border-[#2E2245] bg-[#0B0712] px-3 py-2.5 text-sm text-[#F5F0FA] placeholder:text-[#B0A2C6]/50 focus:border-[#D4AF6A] focus:outline-none"
              />
            </label>

            <div className="space-y-1">
              <span className="block text-xs text-[#B0A2C6]">
                วันเดือนปีเกิด (พ.ศ.) เพื่อคำนวณราศี สีมงคล และช่วงวัยลายมือ
              </span>
              <div className="grid grid-cols-3 gap-2">
                <select
                  aria-label="วันเกิด"
                  value={draftBirthDay}
                  onChange={(e) => setDraftBirthDay(e.target.value)}
                  className="rounded-xl border border-[#2E2245] bg-[#0B0712] px-2.5 py-2.5 text-xs text-[#F5F0FA] focus:border-[#D4AF6A] focus:outline-none"
                >
                  <option value="">วัน</option>
                  {Array.from({ length: maxDraftDays }, (_, i) => i + 1).map((d) => (
                    <option key={d} value={String(d)}>
                      {d}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="เดือนเกิด"
                  value={draftBirthMonth}
                  onChange={(e) => setDraftBirthMonth(e.target.value)}
                  className="rounded-xl border border-[#2E2245] bg-[#0B0712] px-2 py-2.5 text-xs text-[#F5F0FA] focus:border-[#D4AF6A] focus:outline-none"
                >
                  <option value="">เดือน</option>
                  {THAI_FULL_MONTHS.map((mName, idx) => (
                    <option key={mName} value={String(idx + 1)}>
                      {mName}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="ปีเกิด พ.ศ."
                  value={draftBirthYearBe}
                  onChange={(e) => setDraftBirthYearBe(e.target.value)}
                  className="rounded-xl border border-[#2E2245] bg-[#0B0712] px-2 py-2.5 text-xs text-[#F5F0FA] focus:border-[#D4AF6A] focus:outline-none"
                >
                  <option value="">ปี พ.ศ.</option>
                  {birthYearBeOptions.map((yBe) => (
                    <option key={yBe} value={String(yBe)}>
                      พ.ศ. {yBe}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {data?.user.astrology && (
              <div className="rounded-xl bg-[#0B0712]/70 px-3 py-2 text-xs text-[#D9CFE8]">
                <span className="text-[#ECD29E]">พื้นดวงปัจจุบัน:</span>{" "}
                {data.user.astrology.label}
                {data.user.astrology.buddhaPostureTh
                  ? ` · ${data.user.astrology.buddhaPostureTh}`
                  : ""}
              </div>
            )}

            <div className="flex justify-end pt-1">
              <button
                type="button"
                disabled={savingProfile}
                onClick={() => void handleSaveProfile()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#D4AF6A] px-4 py-2 text-xs font-semibold text-[#0B0712] transition hover:bg-[#ECD29E] disabled:opacity-50"
              >
                <Check className="h-3.5 w-3.5" />
                {savingProfile ? "กำลังบันทึก..." : "บันทึกข้อมูล"}
              </button>
            </div>
          </section>

          {/* Style Preferences */}
          <section className="space-y-3 rounded-2xl border border-[#2E2245] bg-[#140E20] p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <SlidersHorizontal className="h-4 w-4 text-[#ECD29E]" />
                <h3 className="font-display text-base font-semibold text-[#F5F0FA]">
                  สไตล์การดูดวงที่คุณชอบ
                </h3>
              </div>
              {stylePref.source && (
                <span
                  className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-medium ${
                    stylePref.source === "auto"
                      ? "bg-[#B8A3E3]/15 text-[#D9CFE8]"
                      : "bg-[#6EC29C]/15 text-[#6EC29C]"
                  }`}
                >
                  <Sparkles className="h-2.5 w-2.5" />
                  {stylePref.source === "auto" ? "เรียนรู้จากคำติชม" : "ตั้งค่าเอง"}
                </span>
              )}
            </div>

            <div className="space-y-2.5">
              <div>
                <div className="mb-1.5 text-xs text-[#B0A2C6]">น้ำเสียงหมอดู</div>
                <div className="flex flex-wrap gap-1.5">
                  {STYLE_TONE_OPTIONS.map((opt) => {
                    const active = stylePref.tone === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        disabled={savingMemoryPref}
                        onClick={() =>
                          void handleUpdateMemoryPreferences({ tone: opt.value })
                        }
                        className={`rounded-full border px-3 py-1.5 text-xs font-medium transition disabled:opacity-50 ${
                          active
                            ? "border-[#D4AF6A] bg-[#D4AF6A] text-[#0B0712]"
                            : "border-[#2E2245] bg-[#0B0712] text-[#D9CFE8] hover:border-[#433263]"
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <div className="mb-1.5 text-xs text-[#B0A2C6]">ความละเอียดคำทำนาย</div>
                <div className="flex flex-wrap gap-1.5">
                  {STYLE_DETAIL_OPTIONS.map((opt) => {
                    const active = stylePref.detailLevel === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        disabled={savingMemoryPref}
                        onClick={() =>
                          void handleUpdateMemoryPreferences({
                            detailLevel: opt.value
                          })
                        }
                        className={`rounded-full border px-3 py-1.5 text-xs font-medium transition disabled:opacity-50 ${
                          active
                            ? "border-[#D4AF6A] bg-[#D4AF6A] text-[#0B0712]"
                            : "border-[#2E2245] bg-[#0B0712] text-[#D9CFE8] hover:border-[#433263]"
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {(stylePref.focusBias || stylePref.avoidNotes) && (
                <div className="rounded-xl bg-[#0B0712]/70 px-3 py-2 text-[11px] leading-relaxed text-[#B0A2C6]">
                  {stylePref.focusBias && (
                    <div>
                      <span className="text-[#ECD29E]">แนวที่ชอบ:</span>{" "}
                      {stylePref.focusBias}
                    </div>
                  )}
                  {stylePref.avoidNotes && (
                    <div>
                      <span className="text-[#E07A85]">ควรเลี่ยง:</span>{" "}
                      {stylePref.avoidNotes}
                    </div>
                  )}
                </div>
              )}
            </div>
          </section>

          {/* Privacy & PDPA Section */}
          <section className="space-y-3 rounded-2xl border border-[#2E2245] bg-[#140E20] p-4">
            <h3 className="font-display text-base font-semibold text-[#F5F0FA]">
              ความเป็นส่วนตัวและการจดจำข้อมูล
            </h3>

            <div className="flex items-center justify-between gap-3">
              <label
                htmlFor="history-memory-opt-in"
                className="min-w-0 cursor-pointer text-xs leading-relaxed text-[#D9CFE8]"
              >
                อนุญาตให้หมอดูจำบริบทชีวิตเพื่อทายได้ตรงและต่อเนื่องมากขึ้น
              </label>
              <button
                id="history-memory-opt-in"
                type="button"
                role="switch"
                aria-checked={!memoryOptOut}
                disabled={savingMemoryPref}
                onClick={() =>
                  void handleUpdateMemoryPreferences({ memoryOptOut: !memoryOptOut })
                }
                className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-semibold transition disabled:opacity-50 ${
                  !memoryOptOut
                    ? "bg-[#6EC29C] text-[#0B0712]"
                    : "border border-[#2E2245] bg-[#1E1530] text-[#B0A2C6]"
                }`}
              >
                {!memoryOptOut ? "อนุญาต" : "ปิดอยู่"}
              </button>
            </div>

            <div className="border-t border-[#2E2245] pt-3">
              {!confirmWipe ? (
                <button
                  type="button"
                  disabled={wiping}
                  onClick={() => setConfirmWipe(true)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[#E07A85]/40 bg-[#27131D] px-3.5 py-2 text-xs font-medium text-[#F5F0FA] transition hover:border-[#E07A85]"
                >
                  <Trash2 className="h-3.5 w-3.5 text-[#E07A85]" />
                  ล้างข้อมูลส่วนตัวและความจำทั้งหมด
                </button>
              ) : (
                <div className="rounded-xl bg-[#27131D] p-3.5 text-xs">
                  <p className="leading-relaxed text-[#F5F0FA]">
                    ยืนยันลบข้อมูลส่วนตัว ประวัติแชต และคำทำนายทั้งหมดของคุณหรือไม่? (กู้คืนไม่ได้)
                  </p>
                  <div className="mt-3 flex items-center gap-2">
                    <button
                      type="button"
                      disabled={wiping}
                      onClick={() => void handleWipeMemory()}
                      className="rounded-lg bg-[#E07A85] px-3 py-1.5 font-semibold text-[#0B0712] transition hover:opacity-90 disabled:opacity-50"
                    >
                      {wiping ? "กำลังลบ..." : "ยืนยันลบทั้งหมด"}
                    </button>
                    <button
                      type="button"
                      disabled={wiping}
                      onClick={() => setConfirmWipe(false)}
                      className="rounded-lg border border-[#2E2245] bg-[#140E20] px-3 py-1.5 text-[#B0A2C6] hover:text-[#F5F0FA]"
                    >
                      ยกเลิก
                    </button>
                  </div>
                </div>
              )}
            </div>
          </section>
        </div>
      )}

      <ShareCardModal data={shareData} onClose={() => setShareData(null)} />

      <MysticLoadingOverlay
        open={savingProfile || wiping}
        variant="cosmic"
        stages={
          savingProfile
            ? ["กำลังบันทึกข้อมูลและคำนวณพื้นดวงไทย..."]
            : ["กำลังล้างข้อมูลส่วนตัวและประวัติทั้งหมด..."]
        }
      />
    </div>
  );
}
