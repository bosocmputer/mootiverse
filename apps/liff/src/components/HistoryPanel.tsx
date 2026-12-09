import {
  AlertTriangle,
  Brain,
  Calendar,
  Check,
  CheckCircle2,
  Hand,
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
import type { ShareCardData, ShareDailyColors } from "../lib/share-card-canvas";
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
    luckyColors: ShareDailyColors;
    luckyColorsTitle: string;
    isPersonalizedColors: boolean;
  } | null;
  dateInfo: {
    formattedDateTh: string;
  };
  luckyColors: ShareDailyColors;
  luckyColorsTitle: string;
  isPersonalizedColors: boolean;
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
  const [editingProfile, setEditingProfile] = useState(false);
  const [draftNickname, setDraftNickname] = useState("");
  const [draftBirthDate, setDraftBirthDate] = useState("");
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
        dailyCaution: h.dailyCaution ?? null,
        luckyTip: h.luckyTip,
        luckyColorsTitle: h.luckyColorsTitle,
        luckyColors: h.luckyColors,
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

  const handleOpenEditProfile = () => {
    setDraftNickname(data?.user.nickname ?? "");
    setDraftBirthDate(data?.user.birth_date ?? "");
    setProfileNotice(null);
    setError(null);
    setEditingProfile(true);
  };

  const handleSaveProfile = async () => {
    if (!idToken || savingProfile) return;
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
          birth_date: draftBirthDate.trim() || null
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
      setEditingProfile(false);
      setProfileNotice("บันทึกข้อมูลลูกดวงเรียบร้อยแล้ว หมอดูใน Mootiverse จะใช้อ้างอิงในรอบถัดไปค่ะ");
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

  const handleShareJourneyCard = () => {
    const sessions = data?.sessions ?? [];
    const latestPalm = sessions.find((s) => s.reading_type === "palmistry" && s.palm_analysis);
    const latestTarot = sessions.find(
      (s) => s.reading_type !== "palmistry" && (s.ai_summary || (s.cards_drawn?.cards?.length ?? 0) > 0)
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
    <div className="my-2 space-y-6 text-left">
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

      {/* Personal Profile & Memory Section */}
      <section className="border-b border-[#2E2245] pb-5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <User className="h-4 w-4 shrink-0 text-[#ECD29E]" />
            <h2 className="font-display text-lg font-semibold text-[#F5F0FA]">
              ข้อมูลลูกดวงของคุณ
            </h2>
          </div>
          <div className="flex items-center gap-1.5">
            {!editingProfile && (
              <button
                type="button"
                onClick={handleOpenEditProfile}
                className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-[#2E2245] bg-[#140E20] px-2.5 py-1 text-[11px] font-medium text-[#ECD29E] transition hover:border-[#D4AF6A]/60"
              >
                <Pencil className="h-3 w-3" />
                แก้ไขข้อมูล
              </button>
            )}
            <button
              type="button"
              disabled={loading}
              onClick={() => void loadHistory()}
              className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-[#2E2245] bg-[#140E20] px-2.5 py-1 text-[11px] font-medium text-[#F5F0FA] transition hover:border-[#D4AF6A]/60 disabled:opacity-50"
            >
              <RefreshCw className={`h-3 w-3 text-[#ECD29E] ${loading ? "animate-spin" : ""}`} />
              รีเฟรช
            </button>
          </div>
        </div>

        {editingProfile ? (
          <div className="mt-3.5 space-y-3 overflow-hidden rounded-xl border border-[#2E2245] bg-[#140E20] p-3.5 text-sm">
            <label className="block min-w-0 space-y-1">
              <span className="text-xs text-[#B0A2C6]">ชื่อเล่นที่อยากให้หมอดูเรียก</span>
              <input
                type="text"
                maxLength={40}
                value={draftNickname}
                onChange={(e) => setDraftNickname(e.target.value)}
                placeholder="เช่น ออย, บอส, เมย์"
                className="w-full min-w-0 max-w-full rounded-lg border border-[#2E2245] bg-[#0B0712] px-3 py-2 text-[15px] text-[#F5F0FA] placeholder:text-[#B0A2C6]/55 focus:border-[#D4AF6A] focus:outline-none"
              />
            </label>
            <label className="block min-w-0 space-y-1">
              <span className="text-xs text-[#B0A2C6]">วันเดือนปีเกิด (ค.ศ.) เพื่อคำนวณวันเกิดและราศี</span>
              <input
                type="date"
                min="1900-01-01"
                max={new Date().toISOString().slice(0, 10)}
                value={draftBirthDate}
                onChange={(e) => setDraftBirthDate(e.target.value)}
                className="box-border w-full min-w-0 max-w-full appearance-none rounded-lg border border-[#2E2245] bg-[#0B0712] px-3 py-2 text-[15px] text-[#F5F0FA] focus:border-[#D4AF6A] focus:outline-none"
              />
            </label>
            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={savingProfile}
                onClick={() => setEditingProfile(false)}
                className="inline-flex items-center gap-1 rounded-lg border border-[#2E2245] bg-[#1E1530] px-3 py-1.5 text-[11px] text-[#B0A2C6] hover:text-[#F5F0FA]"
              >
                <X className="h-3 w-3" /> ยกเลิก
              </button>
              <button
                type="button"
                disabled={savingProfile}
                onClick={() => void handleSaveProfile()}
                className="inline-flex items-center gap-1 rounded-lg bg-[#D4AF6A] px-3.5 py-1.5 text-[11px] font-semibold text-[#0B0712] hover:bg-[#ECD29E] disabled:opacity-50"
              >
                <Check className="h-3 w-3" />
                {savingProfile ? "กำลังบันทึก..." : "บันทึก"}
              </button>
            </div>
          </div>
        ) : (
          <dl className="mt-3.5 space-y-2.5 text-sm">
            <div className="flex items-baseline justify-between gap-4 border-b border-[#2E2245]/70 pb-2">
              <dt className="text-[#B0A2C6]">ชื่อเล่น</dt>
              <dd className="font-medium text-[#F5F0FA]">
                {data?.user.nickname || "ยังไม่เคยบันทึกชื่อเล่น"}
              </dd>
            </div>
            <div className="flex items-baseline justify-between gap-4 border-b border-[#2E2245]/70 pb-2">
              <dt className="text-[#B0A2C6]">วันเกิด</dt>
              <dd className="tabular-nums font-medium text-[#F5F0FA]">
                {data?.user.astrology?.formattedDateTh || data?.user.birth_date || "ยังไม่ระบุ"}
              </dd>
            </div>
            {data?.user.astrology && (
              <div className="flex items-center justify-between gap-4 border-b border-[#2E2245]/70 pb-2">
                <dt className="text-[#B0A2C6]">พื้นดวง</dt>
                <dd className="rounded-full bg-[#B8A3E3]/15 px-2.5 py-0.5 text-[11px] font-medium text-[#D9CFE8]">
                  {data.user.astrology.label}
                </dd>
              </div>
            )}
            {data?.user.astrology?.buddhaPostureTh && (
              <div className="flex items-baseline justify-between gap-4 border-b border-[#2E2245]/70 pb-2">
                <dt className="text-[#B0A2C6]">พระประจำวันเกิด</dt>
                <dd className="font-medium text-[#ECD29E]">
                  {data.user.astrology.buddhaPostureTh}
                </dd>
              </div>
            )}
          </dl>
        )}

        {/* My Destiny Journey Identity Card */}
        {!editingProfile && data && (
          <div className="mt-3.5 rounded-2xl border border-[#D4AF6A]/35 bg-gradient-to-br from-[#1B122A] to-[#110B1B] p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <Sparkles className="h-4 w-4 text-[#ECD29E]" />
                <span className="font-display text-sm font-semibold text-[#F5F0FA]">
                  My Destiny Journey
                </span>
              </div>
              <button
                type="button"
                onClick={handleShareJourneyCard}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#D4AF6A] px-3 py-1.5 text-[11px] font-semibold text-[#0B0712] transition hover:bg-[#ECD29E]"
              >
                <Share2 className="h-3.5 w-3.5" />
                การ์ดเส้นทางดวง (9:16)
              </button>
            </div>
            <div className="mt-2.5 grid grid-cols-3 gap-2 text-center">
              <div className="rounded-xl border border-[#2E2245] bg-[#0B0712]/70 px-2 py-2">
                <div className="text-[10px] text-[#B0A2C6]">ดูดวงสะสม</div>
                <div className="mt-0.5 text-sm font-semibold text-[#ECD29E] tabular-nums">
                  {data.sessions.length} รอบ
                </div>
              </div>
              <div className="rounded-xl border border-[#2E2245] bg-[#0B0712]/70 px-2 py-2">
                <div className="text-[10px] text-[#B0A2C6]">นัด & เรื่องสำคัญ</div>
                <div className="mt-0.5 text-sm font-semibold text-[#F5F0FA] tabular-nums">
                  {activeTopics.length + upcomingEvents.length} เรื่อง
                </div>
              </div>
              <div className="rounded-xl border border-[#2E2245] bg-[#0B0712]/70 px-2 py-2">
                <div className="text-[10px] text-[#B0A2C6]">เช็กความแม่น</div>
                <div className="mt-0.5 text-sm font-semibold text-[#6EC29C] tabular-nums">
                  {predictionStats && predictionStats.totalChecked > 0
                    ? `${predictionStats.hits + predictionStats.partials}/${predictionStats.totalChecked}`
                    : `${openPredictions.length} รอเช็ก`}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* 4-Tier Personal Memory Display */}
        <div className="mt-4 space-y-3 rounded-2xl border border-[#2E2245] bg-[#140E20] p-3.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <Brain className="h-4 w-4 shrink-0 text-[#ECD29E]" />
              <h3 className="font-display text-sm font-semibold text-[#F5F0FA]">
                สิ่งที่หมอดูจำเกี่ยวกับคุณ
              </h3>
            </div>
            {data?.user.last_compacted_at && (
              <span className="text-[10px] text-[#B0A2C6]">
                จัดระเบียบล่าสุด {formatShortBangkokDate(data.user.last_compacted_at)}
              </span>
            )}
          </div>

          {hasStructuredMemory ? (
            coreEntries.length === 0 &&
            activeTopics.length === 0 &&
            lifeChapters.length === 0 &&
            keyPeople.length === 0 &&
            upcomingEvents.length === 0 &&
            openPredictions.length === 0 ? (
              <p className="text-xs text-[#B0A2C6]">
                ยังไม่มีเรื่องราวที่บันทึกไว้เพิ่มเติมจากการสนทนา
              </p>
            ) : (
              <div className="space-y-3 border-l-2 border-[#433263] pl-3">
                {upcomingEvents.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="flex items-center gap-1.5 text-[11px] font-medium text-[#ECD29E]">
                      <Calendar className="h-3.5 w-3.5" />
                      วันนัด / เหตุการณ์สำคัญที่กำลังจะมาถึง
                    </div>
                    <ul className="space-y-1.5">
                      {upcomingEvents.map((ev) => {
                        const busy = deletingMemoryKey === `upcomingEvents:${ev.id}`;
                        return (
                          <li
                            key={ev.id}
                            className="flex items-start justify-between gap-2 rounded-xl border border-[#433263] bg-[#0B0712] px-3 py-2 text-xs leading-relaxed text-[#F5F0FA]"
                          >
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="rounded-full bg-[#1E1530] px-2 py-0.5 text-[10px] font-semibold text-[#ECD29E] tabular-nums">
                                  {formatShortBangkokDate(ev.eventDate)}
                                </span>
                                <span className="font-semibold text-[#F5F0FA]">{ev.title}</span>
                              </div>
                              {ev.note && (
                                <p className="mt-0.5 break-words text-[#D9CFE8]">{ev.note}</p>
                              )}
                            </div>
                            <button
                              type="button"
                              aria-label={`ลบเหตุการณ์ ${ev.title}`}
                              disabled={Boolean(deletingMemoryKey)}
                              onClick={() => void handleDeleteMemoryItem("upcomingEvents", ev.id)}
                              className="mt-0.5 shrink-0 rounded p-1 text-[#B0A2C6] transition hover:bg-[#27131D] hover:text-[#E07A85] disabled:opacity-40"
                            >
                              <X className={`h-3.5 w-3.5 ${busy ? "animate-pulse" : ""}`} />
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                )}

                {keyPeople.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="flex items-center gap-1.5 text-[11px] font-medium text-[#B0A2C6]">
                      <Users className="h-3.5 w-3.5 text-[#ECD29E]" />
                      คนสำคัญที่เคยพูดถึง
                    </div>
                    <ul className="space-y-1.5">
                      {keyPeople.map((person) => {
                        const busy = deletingMemoryKey === `keyPeople:${person.name}`;
                        return (
                          <li
                            key={person.name}
                            className="flex items-start justify-between gap-2 rounded-xl border border-[#2E2245] bg-[#0B0712] px-3 py-2 text-xs leading-relaxed text-[#F5F0FA]"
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
                              className="mt-0.5 shrink-0 rounded p-1 text-[#B0A2C6] transition hover:bg-[#27131D] hover:text-[#E07A85] disabled:opacity-40"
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
                  <div className="space-y-1.5">
                    <div className="text-[11px] font-medium text-[#B0A2C6]">
                      ข้อมูลพื้นฐาน
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {coreEntries.map(([key, val]) => {
                        const busy = deletingMemoryKey === `coreProfile:${key}`;
                        return (
                          <span
                            key={key}
                            className="inline-flex max-w-full items-center gap-1.5 rounded-xl border border-[#2E2245] bg-[#0B0712] px-2.5 py-1.5 text-xs text-[#F5F0FA]"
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
                              className="ml-0.5 shrink-0 rounded p-0.5 text-[#B0A2C6] transition hover:bg-[#27131D] hover:text-[#E07A85] disabled:opacity-40"
                            >
                              <X className={`h-3 w-3 ${busy ? "animate-pulse" : ""}`} />
                            </button>
                          </span>
                        );
                      })}
                    </div>
                  </div>
                )}

                {activeTopics.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="text-[11px] font-medium text-[#B0A2C6]">
                      เรื่องที่กำลังติดตามช่วงนี้
                    </div>
                    <ul className="space-y-1.5">
                      {activeTopics.map((item) => {
                        const busy = deletingMemoryKey === `activeTopics:${item.key}`;
                        const resolving = deletingMemoryKey === `resolve:${item.key}`;
                        return (
                          <li
                            key={item.key}
                            className="flex items-start justify-between gap-2 rounded-xl border border-[#2E2245] bg-[#0B0712] px-3 py-2 text-xs leading-relaxed text-[#F5F0FA]"
                          >
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="font-semibold text-[#ECD29E]">
                                  {TOPIC_LABEL_MAP[item.key] ?? PROFILE_LABEL_MAP[item.key] ?? item.key}
                                </span>
                                {item.updatedAt && (
                                  <span className="rounded-full bg-[#1E1530] px-2 py-0.5 text-[10px] text-[#B8A3E3] tabular-nums">
                                    {formatShortBangkokDate(item.updatedAt)}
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
                                className="inline-flex items-center gap-1 rounded-lg border border-[#6EC29C]/35 bg-[#132B24] px-2 py-1 text-[10px] font-medium text-[#6EC29C] transition hover:bg-[#193A30] disabled:opacity-40"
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
                                className="rounded p-1 text-[#B0A2C6] transition hover:bg-[#27131D] hover:text-[#E07A85] disabled:opacity-40"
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
                  <div className="space-y-1.5">
                    <div className="flex items-center gap-1.5 text-[11px] font-medium text-[#ECD29E]">
                      <Sparkles className="h-3.5 w-3.5" />
                      คำทำนายที่รอตรวจผลจริง (Prediction Check-in)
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
                            className="space-y-2 rounded-xl border border-[#433263] bg-[#0B0712] px-3 py-2.5 text-xs text-[#F5F0FA]"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0 flex-1">
                                <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                                  <span className="rounded-full bg-[#1E1530] px-2 py-0.5 font-medium text-[#ECD29E]">
                                    {discLabel}
                                  </span>
                                  <span className="text-[#B8A3E3] tabular-nums">
                                    {formatShortBangkokDate(pred.date)}
                                  </span>
                                  {pred.targetWindow && (
                                    <span className="text-[#B0A2C6]">· {pred.targetWindow}</span>
                                  )}
                                </div>
                                <p className="mt-1 break-words text-[#F5F0FA]">{pred.summary}</p>
                              </div>
                              <button
                                type="button"
                                aria-label={`ลบคำทำนาย ${pred.summary}`}
                                disabled={Boolean(deletingMemoryKey)}
                                onClick={() =>
                                  void handleDeleteMemoryItem("openPredictions", pred.id)
                                }
                                className="shrink-0 rounded p-0.5 text-[#B0A2C6] transition hover:bg-[#27131D] hover:text-[#E07A85] disabled:opacity-40"
                              >
                                <X className={`h-3.5 w-3.5 ${busy ? "animate-pulse" : ""}`} />
                              </button>
                            </div>
                            <div className="flex flex-wrap items-center gap-1.5">
                              <button
                                type="button"
                                disabled={Boolean(deletingMemoryKey)}
                                onClick={() => void handleVerifyPrediction(pred.id, "hit")}
                                className="rounded-lg border border-[#6EC29C]/40 bg-[#132B24] px-2.5 py-1 text-[10px] font-medium text-[#6EC29C] transition hover:bg-[#193A30] disabled:opacity-40"
                              >
                                ตรงจริง
                              </button>
                              <button
                                type="button"
                                disabled={Boolean(deletingMemoryKey)}
                                onClick={() => void handleVerifyPrediction(pred.id, "partial")}
                                className="rounded-lg border border-[#D4AF6A]/40 bg-[#241B12] px-2.5 py-1 text-[10px] font-medium text-[#ECD29E] transition hover:bg-[#312518] disabled:opacity-40"
                              >
                                ใกล้เคียง
                              </button>
                              <button
                                type="button"
                                disabled={Boolean(deletingMemoryKey)}
                                onClick={() => void handleVerifyPrediction(pred.id, "missed")}
                                className="rounded-lg border border-[#2E2245] bg-[#140E20] px-2.5 py-1 text-[10px] font-medium text-[#B0A2C6] transition hover:border-[#E07A85]/50 hover:text-[#E07A85] disabled:opacity-40"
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

                {lifeChapters.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="text-[11px] font-medium text-[#B0A2C6]">
                      บริบทที่ผ่านมา
                    </div>
                    <ul className="space-y-1.5">
                      {lifeChapters.map((chapter, idx) => {
                        const busy =
                          deletingMemoryKey === `lifeChapters:${chapter.period}`;
                        return (
                          <li
                            key={`${chapter.period}-${idx}`}
                            className="flex items-start justify-between gap-2 rounded-xl border border-[#2E2245]/80 bg-[#0B0712]/75 px-3 py-2 text-xs text-[#D9CFE8]"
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
                              className="shrink-0 rounded p-0.5 text-[#B0A2C6] transition hover:bg-[#27131D] hover:text-[#E07A85] disabled:opacity-40"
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
            <div className="flex flex-wrap gap-1.5">
              {profileEntries.map(([key, val]) => {
                const target = inferDeleteSectionForLegacyKey(key);
                const busy = deletingMemoryKey === `${target.section}:${target.key}`;
                return (
                  <span
                    key={key}
                    className="inline-flex max-w-full items-center gap-1.5 rounded-xl border border-[#2E2245] bg-[#0B0712] px-2.5 py-1.5 text-xs text-[#F5F0FA]"
                  >
                    <span className="shrink-0 font-semibold text-[#ECD29E]">
                      {PROFILE_LABEL_MAP[key] ?? "บันทึกเพิ่มเติม"}:
                    </span>
                    <span className="break-words">
                      {typeof val === "string" ? val : JSON.stringify(val)}
                    </span>
                    <button
                      type="button"
                      aria-label={`ลบความจำ ${PROFILE_LABEL_MAP[key] ?? key}`}
                      disabled={Boolean(deletingMemoryKey)}
                      onClick={() =>
                        void handleDeleteMemoryItem(target.section, target.key)
                      }
                      className="ml-0.5 shrink-0 rounded p-0.5 text-[#B0A2C6] transition hover:bg-[#27131D] hover:text-[#E07A85] disabled:opacity-40"
                    >
                      <X className={`h-3 w-3 ${busy ? "animate-pulse" : ""}`} />
                    </button>
                  </span>
                );
              })}
            </div>
          ) : (
            <p className="text-xs text-[#B0A2C6]">
              ยังไม่มีเรื่องราวที่บันทึกไว้เพิ่มเติมจากการสนทนา
            </p>
          )}

          {/* Style Preferences Quick Controls */}
          <div className="border-t border-[#2E2245] pt-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <SlidersHorizontal className="h-3.5 w-3.5 text-[#ECD29E]" />
                <span className="text-xs font-semibold text-[#F5F0FA]">
                  สไตล์การดูดวงที่คุณชอบ
                </span>
              </div>
              {stylePref.source && (
                <span
                  className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-medium ${
                    stylePref.source === "auto"
                      ? "bg-[#B8A3E3]/15 text-[#D9CFE8]"
                      : "bg-[#6EC29C]/15 text-[#6EC29C]"
                  }`}
                >
                  <Sparkles className="h-2.5 w-2.5" />
                  {stylePref.source === "auto"
                    ? "เรียนรู้จากคำติชมของคุณ"
                    : "ตั้งค่าเอง"}
                </span>
              )}
            </div>

            <div className="mt-2.5 space-y-2">
              <div>
                <div className="mb-1 text-[11px] text-[#B0A2C6]">น้ำเสียงหมอดู</div>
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
                        className={`rounded-full border px-2.5 py-1 text-[11px] font-medium transition disabled:opacity-50 ${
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
                <div className="mb-1 text-[11px] text-[#B0A2C6]">ความละเอียดคำทำนาย</div>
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
                        className={`rounded-full border px-2.5 py-1 text-[11px] font-medium transition disabled:opacity-50 ${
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
                <div className="rounded-xl bg-[#0B0712] px-2.5 py-2 text-[11px] leading-relaxed text-[#B0A2C6]">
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
          </div>

          {/* Memory Opt-Out Toggle */}
          <div className="flex items-center justify-between gap-3 border-t border-[#2E2245] pt-3">
            <label
              htmlFor="history-memory-opt-in"
              className="min-w-0 cursor-pointer text-xs leading-snug text-[#D9CFE8]"
            >
              อนุญาตให้หมอดูจำบริบทเพื่อดูดวงแม่นขึ้น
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
              className={`shrink-0 rounded-full px-3 py-1 text-[11px] font-semibold transition disabled:opacity-50 ${
                !memoryOptOut
                  ? "bg-[#6EC29C] text-[#0B0712]"
                  : "border border-[#2E2245] bg-[#1E1530] text-[#B0A2C6]"
              }`}
            >
              {!memoryOptOut ? "อนุญาต" : "ปิดอยู่"}
            </button>
          </div>
        </div>

        {/* 2-Step PDPA Wipe */}
        <div className="mt-4">
          {!confirmWipe ? (
            <button
              type="button"
              disabled={wiping}
              onClick={() => setConfirmWipe(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#E07A85]/40 bg-[#27131D] px-3.5 py-2 text-xs font-medium text-[#F5F0FA] transition hover:border-[#E07A85]"
            >
              <Trash2 className="h-3.5 w-3.5 text-[#E07A85]" />
              ล้างความจำทั้งหมด (PDPA)
            </button>
          ) : (
            <div className="rounded-xl border border-[#E07A85]/50 bg-[#27131D] p-3.5 text-xs">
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
                  {wiping ? "กำลังลบ..." : "ยืนยันลบข้อมูลทั้งหมด"}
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

      {/* Daily Horoscope & Personalized Shirt Colors Card */}
      {dailyData && (
        <section className="rounded-2xl border border-[#433263] bg-[#140E20] p-4">
          <div className="space-y-0.5">
            <div className="flex items-center gap-2">
              <Sun className="h-4 w-4 shrink-0 text-[#ECD29E]" />
              <h2 className="font-display text-base font-semibold text-[#F5F0FA]">
                {dailyData.luckyColorsTitle || "สีเสื้อมงคลประจำวัน"}
              </h2>
            </div>
            <div className="pl-6 text-[11px] text-[#B0A2C6]">
              {dailyData.dateInfo.formattedDateTh}
            </div>
          </div>

          <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
            {[
              { label: "การงาน", val: dailyData.luckyColors.work, dot: dailyData.luckyColors.workHex, avoid: false },
              { label: "การเงิน", val: dailyData.luckyColors.money, dot: dailyData.luckyColors.moneyHex, avoid: false },
              { label: "เมตตา/รัก", val: dailyData.luckyColors.love, dot: dailyData.luckyColors.loveHex, avoid: false },
              { label: "ควรเลี่ยง", val: dailyData.luckyColors.avoid, dot: dailyData.luckyColors.avoidHex, avoid: true }
            ].map((row) => (
              <div
                key={row.label}
                className="flex items-center gap-2 rounded-xl bg-[#0B0712] px-2.5 py-2"
              >
                <span
                  className="h-2.5 w-2.5 shrink-0 rounded-full"
                  style={{ backgroundColor: row.dot }}
                />
                <div className="min-w-0">
                  <div className="text-[11px] text-[#B0A2C6]">{row.label}</div>
                  <div
                    className={`text-xs font-semibold leading-snug ${
                      row.avoid ? "text-[#E07A85]" : "text-[#F5F0FA]"
                    }`}
                  >
                    {row.val}
                  </div>
                </div>
              </div>
            ))}
          </div>

          {!dailyData.isPersonalizedColors && (
            <p className="mt-2.5 text-[11px] text-[#B8A3E3]">
              เพิ่มวันเกิดด้านบน เพื่อเปลี่ยนตารางสีนี้เป็นสีเสื้อมงคลเฉพาะวันเกิดคุณค่ะ
            </p>
          )}

          {dailyData.drawn && dailyData.horoscope ? (
            <div className="mt-3 flex items-center justify-between gap-3 rounded-xl border border-[#2E2245] bg-[#0B0712] p-3">
              <div className="min-w-0">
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
                    dailyCaution: h.dailyCaution ?? null,
                    luckyTip: h.luckyTip,
                    luckyColorsTitle: h.luckyColorsTitle,
                    luckyColors: h.luckyColors,
                    tellerName: "Mootiverse · จักรวาลแห่งโชคชะตา"
                  });
                }}
                className="inline-flex shrink-0 items-center gap-1 rounded-xl bg-[#D4AF6A] px-3 py-2 text-[11px] font-semibold text-[#0B0712] transition hover:bg-[#ECD29E]"
              >
                <Share2 className="h-3.5 w-3.5" /> แชร์ภาพ
              </button>
            </div>
          ) : (
            <p className="mt-2.5 text-[11px] text-[#B0A2C6]">
              พิมพ์ &quot;ดวงวันนี้&quot; ในแชต LINE เพื่อเลือกเปิดไพ่ประจำวันและสร้างการ์ดแชร์ได้เลยค่ะ
            </p>
          )}
        </section>
      )}

      {/* Reading Diary (Aligned with LINE Flex Summary) */}
      <section className="space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-display text-lg font-semibold text-[#F5F0FA]">
            สมุดบันทึกดวง
          </h2>
          <span className="tabular-nums text-xs text-[#B0A2C6]">
            {data?.sessions.length ?? 0} ครั้ง
          </span>
        </div>

        {loading && !data ? (
          <div className="py-6 text-center text-xs text-[#B0A2C6]">
            กำลังเปิดสมุดบันทึกดวง...
          </div>
        ) : !data || data.sessions.length === 0 ? (
          <div className="rounded-2xl border border-[#2E2245] bg-[#140E20] p-5 text-center text-xs text-[#B0A2C6]">
            ยังไม่มีบันทึกการดูดวงของคุณ
          </div>
        ) : (
          <div className="divide-y divide-[#2E2245]">
            {data.sessions.map((item) => {
              const sessionTeller = getFortuneTeller(item.fortune_teller_id);
              const isPalmistry =
                item.reading_type === "palmistry" || Boolean(item.palm_analysis);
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
                      {isPalmistry && (
                        <span className="inline-flex items-center gap-1 rounded-full border border-[#D4AF6A]/45 bg-[#1E1530] px-2 py-0.5 text-[10px] font-medium text-[#ECD29E]">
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
                    <h3 className="font-display mt-2 text-base font-semibold text-[#F5F0FA]">
                      {displayHeadline}
                    </h3>
                  )}

                  {isPalmistry && palm && (
                    <div className="mt-2.5 space-y-2">
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                        <span className="rounded-full border border-[#433263] bg-[#140E20] px-2.5 py-0.5 text-[#D9CFE8]">
                          {handSideLabel}
                        </span>
                        {palm.focusTopic && (
                          <span className="rounded-full border border-[#2E2245] bg-[#140E20] px-2.5 py-0.5 text-[#ECD29E]">
                            ประเด็น: {palm.focusTopic}
                          </span>
                        )}
                      </div>
                      {palm.palmImageUrl && !brokenPalmImages[item.id] && (
                        <div className="flex justify-center">
                          <div className="relative inline-block overflow-hidden rounded-xl border border-[#433263] bg-[#0B0712]">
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
                                className={`rounded-xl border border-[#2E2245] bg-[#140E20] px-2.5 py-2 ${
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
                            className="flex w-[94px] shrink-0 flex-col items-center rounded-xl border border-[#2E2245] bg-[#140E20] p-2 text-center"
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
                    <div className="mt-3 rounded-xl border border-[#F59E0B]/45 bg-[#261B0A] px-3.5 py-3">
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
                    <div className="mt-3 rounded-xl border border-[#433263] bg-[#1E1530] px-3.5 py-3">
                      <div className="text-xs font-semibold text-[#ECD29E]">
                        คำแนะนำจาก{sessionTeller.name}
                      </div>
                      <p className="mt-1 whitespace-pre-wrap text-sm leading-relaxed text-[#F5F0FA]">
                        {displayAdvice}
                      </p>
                    </div>
                  )}

                  {/* Share 9:16 + Retrospective Accuracy Rating */}
                  {(cards.length > 0 || displayOverview || isPalmistry) && (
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
                            className="inline-flex items-center gap-1 rounded-xl border border-[#E07A85]/40 bg-[#27131D] px-2.5 py-1.5 text-[11px] font-medium text-[#E07A85] transition hover:border-[#E07A85] disabled:opacity-50"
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
