import {
  Bell,
  Brain,
  Eye,
  HardDrive,
  Heart,
  HeartHandshake,
  Loader2,
  MessageSquare,
  Play,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
  Shield,
  Sliders,
  Sparkles,
  Square,
  Sun,
  Trash2,
  UserCheck,
  Users,
  UserX,
  Volume2,
  Wallet,
  X
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

interface AppSettings {
  auto_allow_new_users: boolean;
  daily_chat_limit: number;
  daily_session_limit: number;
  global_daily_session_limit: number;
  max_session_seconds: number;
  companion_max_session_seconds?: number;
  gemini_voice: string;
  companion_voice?: string;
  enable_affective_dialog: boolean;
  enable_daily_horoscope_push: boolean;
  enable_followup_push: boolean;
  enable_birthday_push: boolean;
  enable_memory_compaction: boolean;
  enable_feedback_learning: boolean;
}

interface AdminMemoryStats {
  usersWithMemory: number;
  usersWithStylePref: number;
  usersOptedOut: number;
  pendingCompactionCount: number;
  compactedUsersCount: number;
  avgMemoryChars: number;
  maxMemoryChars: number;
  chatLogsTotal: number;
  companionChatLogsTotal?: number;
  lastCompactedAt: string | null;
}

interface AdminUserMemoryState {
  coreProfile: Record<string, string>;
  activeTopics: Array<{ key: string; summary: string; updatedAt: string }>;
  lifeChapters: Array<{ period: string; summary: string }>;
  keyPeople?: Array<{ name: string; relation: string; note: string; updatedAt: string }>;
  upcomingEvents?: Array<{ id: string; title: string; eventDate: string; note?: string }>;
  openPredictions?: Array<{ id: string; date: string; discipline: string; summary: string; targetWindow?: string }>;
  predictionStats?: { totalChecked: number; hits: number; partials: number; misses: number };
  stylePreferences: {
    tone?: "warm_gentle" | "balanced" | "direct_candid";
    detailLevel?: "concise" | "balanced" | "detailed";
    focusBias?: string | null;
    avoidNotes?: string | null;
    source?: "auto" | "user";
    confidence?: number;
    updatedAt?: string;
  };
}

interface AdminUserMemoryDetail {
  lineUserId: string;
  displayName: string | null;
  nickname: string | null;
  memoryOptOut: boolean;
  memoryVersion: number;
  sessionsSinceCompaction: number;
  lastCompactedAt: string | null;
  state: AdminUserMemoryState;
  renderedChars: number;
}

interface RetentionStats {
  dailySubscribers: number;
  notificationsActive: number;
  followupsSentMonth: number;
  pausedByTwoStrike: number;
}

interface FeedbackOverview {
  totalImmediate: number;
  immediatePositive: number;
  immediateNeutral: number;
  immediateNegative: number;
  voicePositive: number;
  voiceTotal: number;
  textPositive: number;
  textTotal: number;
  palmPositive?: number;
  palmTotal?: number;
  companionPositive?: number;
  companionTotal?: number;
  totalFollowup: number;
  followupAccurate: number;
  followupWaiting: number;
  followupMiss: number;
  topTags: Array<{ tag: string; count: number }>;
  recentItems: Array<{
    id: string;
    sessionId: string;
    userName: string;
    phase: "immediate" | "followup";
    mode: "voice" | "text" | "palm" | "companion" | string;
    sentiment: "positive" | "neutral" | "negative";
    reasonTags: string[];
    comment: string | null;
    createdAt: string;
  }>;
}

interface AiCostPeriod {
  promptTokens: number;
  responseTokens: number;
  estimatedUsd: number;
  estimatedThb: number;
}

interface AiCostSummary {
  exchangeRateThb: number;
  today: AiCostPeriod;
  month: AiCostPeriod;
}

interface GeminiVoiceOption {
  id: string;
  label: string;
  description: string;
}

const FALLBACK_VOICE_OPTIONS: GeminiVoiceOption[] = [
  { id: "Sulafat", label: "Sulafat", description: "อบอุ่น ใส ชัดเจน (แนะนำ)" },
  { id: "Despina", label: "Despina", description: "นุ่มนวล ลื่นหู สบายใจ" },
  { id: "Vindemiatrix", label: "Vindemiatrix", description: "อ่อนโยน สุภาพ ใจเย็น" },
  { id: "Kore", label: "Kore", description: "คมชัด มั่นใจ น้ำเสียงนิ่ง" },
  { id: "Leda", label: "Leda", description: "สดใส เป็นกันเอง" },
  { id: "Aoede", label: "Aoede", description: "เสียงเดิม (ทุ้ม/ลมหายใจ)" }
];

interface LineOaQuotaInfo {
  available: boolean;
  type: "limited" | "none" | "unknown";
  limit: number | null;
  used: number;
  remaining: number | null;
  percentUsed: number | null;
  fetchedAt: string;
  error?: string;
}

type DailyOpenStatus = "opened" | "pending" | "not_sent" | "opted_out";

interface AdminDailyTrackerItem {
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

interface AdminDailyTracker {
  dateIso: string;
  sentToday: number;
  openedToday: number;
  pendingToday: number;
  notSentToday: number;
  optedOutCount: number;
  openRatePct: number;
  items: AdminDailyTrackerItem[];
}

interface AdminUserItem {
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
  memory_chars?: number;
  memory_version?: number;
  sessions_since_compaction?: number;
  memory_opt_out?: boolean;
  style_tone?: string | null;
  last_compacted_at?: string | null;
  daily_status_today?: DailyOpenStatus;
}

interface PalmStorageStats {
  fileCount: number;
  totalBytes: number;
  retentionDays: number;
}

interface AdminOverviewResponse {
  settings: AppSettings;
  voiceOptions?: GeminiVoiceOption[];
  lineQuota?: LineOaQuotaInfo;
  aiCost?: AiCostSummary;
  retention?: RetentionStats;
  feedback?: FeedbackOverview;
  palmStorage?: PalmStorageStats;
  memoryStats?: AdminMemoryStats;
  dailyTracker?: AdminDailyTracker;
  stats: {
    totalUsers: number;
    allowedUsers: number;
    sessionsToday: number;
    globalSessionsToday?: number;
    totalSessions: number;
    chatsToday: number;
    palmSessionsToday?: number;
    tarotSessionsToday?: number;
    palmSessionsTotal?: number;
    tarotSessionsTotal?: number;
    disciplineBreakdown?: Record<string, { today: number; total: number }>;
    companionChatsToday?: number;
    companionChatsTotal?: number;
    companionActiveUsers?: number;
    companionSessionsToday?: number;
    companionSessionsTotal?: number;
  };
  users: AdminUserItem[];
}

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 KB";
  if (bytes < 1024 * 1024) {
    return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatThaiDateTimeShort(iso: string | null | undefined): string {
  if (!iso) return "ยังไม่เคยย่อย";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString("th-TH", {
    timeZone: "Asia/Bangkok",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit"
  });
}

function formatThaiTimeOnly(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleTimeString("th-TH", {
    timeZone: "Asia/Bangkok",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false
  });
}

const DISCIPLINE_LABEL: Record<string, string> = {
  tarot: "ไพ่ทาโร่",
  palmistry: "หัตถศาสตร์",
  palm: "หัตถศาสตร์",
  companion: "มุมพักใจ (อุ่นใจ)"
};

const DAILY_STATUS_USER_BADGE: Record<
  DailyOpenStatus,
  { label: string; className: string }
> = {
  opened: {
    label: "เปิดดวงเช้าแล้ว",
    className: "border border-[#6EC29C]/35 bg-[#6EC29C]/15 text-[#6EC29C]"
  },
  pending: {
    label: "รอเปิดดวงเช้า",
    className: "border border-[#D4AF6A]/35 bg-[#D4AF6A]/15 text-[#ECD29E]"
  },
  not_sent: {
    label: "ยังไม่ส่งดวงเช้า",
    className: "border border-[#2E2245] bg-[#1E1530] text-[#B0A2C6]"
  },
  opted_out: {
    label: "ปิดรับเช้า",
    className: "border border-[#2E2245] bg-[#0B0712] text-[#7D6E96]"
  }
};

const STYLE_TONE_LABEL: Record<string, string> = {
  warm_gentle: "อ่อนโยนอบอุ่น",
  balanced: "สมดุลตรงจุด",
  direct_candid: "ตรงไปตรงมา"
};

const STYLE_DETAIL_LABEL: Record<string, string> = {
  concise: "สั้นกระชับ",
  balanced: "พอดีๆ",
  detailed: "ละเอียดเจาะลึก"
};

const MEMORY_KEY_LABEL: Record<string, string> = {
  current_concern: "เรื่องที่กังวล",
  job: "การงาน",
  love: "ความรัก",
  finance: "การเงิน",
  health: "สุขภาพ",
  family: "ครอบครัว",
  personality: "บุคลิก/นิสัย",
  interest: "ความสนใจ",
  relationship: "ความสัมพันธ์",
  goal: "เป้าหมาย"
};

interface AdminPanelProps {
  idToken: string | null;
}

export function AdminPanel({ idToken }: AdminPanelProps) {
  const [data, setData] = useState<AdminOverviewResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [savingSettings, setSavingSettings] = useState(false);
  const [busyUserId, setBusyUserId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [draftSessionLimit, setDraftSessionLimit] = useState(2);
  const [draftGlobalLimit, setDraftGlobalLimit] = useState(50);
  const [draftChatLimit, setDraftChatLimit] = useState(30);
  const [draftMaxMinutes, setDraftMaxMinutes] = useState(7);
  const [draftCompanionMaxMinutes, setDraftCompanionMaxMinutes] = useState(7);
  const [testingDaily, setTestingDaily] = useState(false);
  const [cleaningPalmStorage, setCleaningPalmStorage] = useState(false);
  const [compactingAllMemory, setCompactingAllMemory] = useState(false);
  const [pruningChatLogs, setPruningChatLogs] = useState(false);
  const [pruningCompanionLogs, setPruningCompanionLogs] = useState(false);
  const [memoryInspectorUser, setMemoryInspectorUser] = useState<AdminUserItem | null>(null);
  const [memoryDetail, setMemoryDetail] = useState<AdminUserMemoryDetail | null>(null);
  const [loadingMemoryDetail, setLoadingMemoryDetail] = useState(false);
  const [compactingSingleUser, setCompactingSingleUser] = useState(false);
  const [previewLoadingVoice, setPreviewLoadingVoice] = useState<string | null>(null);
  const [previewPlayingVoice, setPreviewPlayingVoice] = useState<string | null>(null);
  const [brokenAvatars, setBrokenAvatars] = useState<Record<string, boolean>>({});
  const [activeTab, setActiveTab] = useState<"overview" | "users" | "settings">("overview");
  const [dailyFilter, setDailyFilter] = useState<"all" | "opened" | "unopened">("all");
  const [userSearch, setUserSearch] = useState("");
  const [userFilter, setUserFilter] = useState<
    "all" | "active_today" | "pending_beta" | "unopened_daily"
  >("all");
  const previewAudioCtxRef = useRef<AudioContext | null>(null);
  const previewSourceRef = useRef<AudioBufferSourceNode | null>(null);
  const previewCacheRef = useRef<Map<string, AudioBuffer>>(new Map());
  const previewRequestTokenRef = useRef(0);

  const stopVoicePreview = useCallback(() => {
    previewRequestTokenRef.current += 1;
    if (previewSourceRef.current) {
      try {
        previewSourceRef.current.onended = null;
        previewSourceRef.current.stop();
      } catch {
        // Ignore already-stopped audio nodes
      }
      previewSourceRef.current = null;
    }
    setPreviewLoadingVoice(null);
    setPreviewPlayingVoice(null);
  }, []);

  useEffect(() => {
    return () => {
      stopVoicePreview();
      const ctx = previewAudioCtxRef.current;
      previewAudioCtxRef.current = null;
      if (ctx) {
        void ctx.close().catch(() => {});
      }
    };
  }, [stopVoicePreview]);

  const playVoicePreview = useCallback(
    async (voiceId: string, forcePlayOnly = false) => {
      if (!idToken) return;
      if (forcePlayOnly && previewPlayingVoice === voiceId) {
        stopVoicePreview();
        return;
      }

      stopVoicePreview();
      const token = previewRequestTokenRef.current;

      // Create/resume AudioContext synchronously inside click event for mobile autoplay unlock
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;
      if (!previewAudioCtxRef.current || previewAudioCtxRef.current.state === "closed") {
        previewAudioCtxRef.current = new AudioCtx();
      }
      const ctx = previewAudioCtxRef.current;
      if (ctx.state === "suspended") {
        void ctx.resume().catch(() => {});
      }

      try {
        let audioBuffer = previewCacheRef.current.get(voiceId);
        if (!audioBuffer) {
          setPreviewLoadingVoice(voiceId);
          const res = await fetch(
            `/api/admin/voice-preview?voice=${encodeURIComponent(voiceId)}`,
            { headers: { Authorization: `Bearer ${idToken}` } }
          );
          if (!res.ok) {
            const errBody = (await res.json().catch(() => null)) as {
              error?: string;
            } | null;
            throw new Error(
              errBody?.error || `โหลดตัวอย่างเสียงไม่สำเร็จ (${res.status})`
            );
          }
          const wavBytes = await res.arrayBuffer();
          audioBuffer = await ctx.decodeAudioData(wavBytes.slice(0));
          previewCacheRef.current.set(voiceId, audioBuffer);
        }

        if (previewRequestTokenRef.current !== token) {
          return;
        }

        if (ctx.state === "suspended") {
          await ctx.resume().catch(() => {});
        }

        const source = ctx.createBufferSource();
        source.buffer = audioBuffer;
        source.connect(ctx.destination);
        source.onended = () => {
          if (previewSourceRef.current === source) {
            previewSourceRef.current = null;
            setPreviewPlayingVoice(null);
          }
        };
        previewSourceRef.current = source;
        setPreviewLoadingVoice(null);
        setPreviewPlayingVoice(voiceId);
        source.start(0);
      } catch (err) {
        if (previewRequestTokenRef.current === token) {
          setPreviewLoadingVoice(null);
          setPreviewPlayingVoice(null);
          setError(err instanceof Error ? err.message : String(err));
        }
      }
    },
    [idToken, previewPlayingVoice, stopVoicePreview]
  );

  const loadOverview = useCallback(async () => {
    if (!idToken) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/admin/overview", {
        headers: { Authorization: `Bearer ${idToken}` }
      });
      const body = (await res.json().catch(() => null)) as
        | (AdminOverviewResponse & { error?: string })
        | null;
      if (!res.ok || !body) {
        throw new Error(body?.error || `โหลดข้อมูลแอดมินไม่สำเร็จ (${res.status})`);
      }
      setData(body);
      setDraftSessionLimit(body.settings.daily_session_limit);
      setDraftGlobalLimit(body.settings.global_daily_session_limit ?? 50);
      setDraftChatLimit(body.settings.daily_chat_limit);
      setDraftMaxMinutes(
        Math.max(1, Math.round((body.settings.max_session_seconds || 420) / 60))
      );
      setDraftCompanionMaxMinutes(
        Math.max(
          1,
          Math.round((body.settings.companion_max_session_seconds ?? 420) / 60)
        )
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, [idToken]);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  const patchSettings = async (patch: Partial<AppSettings>, successMsg: string) => {
    if (!idToken) return;
    setSavingSettings(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch("/api/admin/settings", {
        method: "PATCH",
        headers: {
          Authorization: `Bearer ${idToken}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify(patch)
      });
      const body = (await res.json().catch(() => null)) as {
        ok?: boolean;
        settings?: AppSettings;
        error?: string;
      } | null;
      if (!res.ok || !body?.settings) {
        throw new Error(body?.error || `บันทึกการตั้งค่าไม่สำเร็จ (${res.status})`);
      }
      setData((prev) => (prev ? { ...prev, settings: body.settings! } : prev));
      setDraftSessionLimit(body.settings.daily_session_limit);
      setDraftGlobalLimit(body.settings.global_daily_session_limit ?? 50);
      setDraftChatLimit(body.settings.daily_chat_limit);
      setDraftMaxMinutes(
        Math.max(1, Math.round((body.settings.max_session_seconds || 420) / 60))
      );
      setDraftCompanionMaxMinutes(
        Math.max(
          1,
          Math.round((body.settings.companion_max_session_seconds ?? 420) / 60)
        )
      );
      setNotice(successMsg);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSavingSettings(false);
    }
  };

  const handleToggleBeta = async (user: AdminUserItem) => {
    if (!idToken) return;
    const nextAllowed = !user.is_beta_allowed;
    setBusyUserId(user.line_user_id);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch(
        `/api/admin/users/${encodeURIComponent(user.line_user_id)}/beta`,
        {
          method: "PATCH",
          headers: {
            Authorization: `Bearer ${idToken}`,
            "Content-Type": "application/json"
          },
          body: JSON.stringify({ allowed: nextAllowed })
        }
      );
      const body = (await res.json().catch(() => null)) as {
        ok?: boolean;
        error?: string;
      } | null;
      if (!res.ok || !body?.ok) {
        throw new Error(body?.error || `อัปเดตสิทธิ์ไม่สำเร็จ (${res.status})`);
      }
      const label = user.display_name || user.nickname || `...${user.line_user_id.slice(-6)}`;
      setNotice(
        nextAllowed ? `เปิดสิทธิ์ให้ ${label} เรียบร้อยแล้ว` : `ปิดสิทธิ์ของ ${label} แล้ว`
      );
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyUserId(null);
    }
  };

  const handleResetQuota = async (user: AdminUserItem) => {
    if (!idToken) return;
    setBusyUserId(user.line_user_id);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch(
        `/api/admin/users/${encodeURIComponent(user.line_user_id)}/reset-quota`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${idToken}`
          }
        }
      );
      const body = (await res.json().catch(() => null)) as {
        ok?: boolean;
        error?: string;
      } | null;
      if (!res.ok || !body?.ok) {
        throw new Error(body?.error || `รีเซ็ตโควตาไม่สำเร็จ (${res.status})`);
      }
      const label = user.display_name || user.nickname || `...${user.line_user_id.slice(-6)}`;
      setNotice(`รีเซ็ตโควตาวันนี้ของ ${label} เป็น 0 เรียบร้อยแล้ว`);
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyUserId(null);
    }
  };

  const handleTestDailyPush = async () => {
    if (!idToken) return;
    setTestingDaily(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch("/api/admin/retention/test-daily", {
        method: "POST",
        headers: { Authorization: `Bearer ${idToken}` }
      });
      const body = (await res.json().catch(() => null)) as {
        ok?: boolean;
        error?: string;
      } | null;
      if (!res.ok || !body?.ok) {
        throw new Error(body?.error || `ส่งการ์ดทดสอบไม่สำเร็จ (${res.status})`);
      }
      setNotice("ส่งการ์ดดวงประจำวันและข้อควรระวังเข้าแชต LINE ของคุณแล้วนะคะ");
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setTestingDaily(false);
    }
  };

  const handleCleanupPalmImages = async () => {
    if (!idToken || cleaningPalmStorage) return;
    setCleaningPalmStorage(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch("/api/admin/palm-images/cleanup", {
        method: "POST",
        headers: { Authorization: `Bearer ${idToken}` }
      });
      const body = (await res.json().catch(() => null)) as {
        ok?: boolean;
        deletedCount?: number;
        freedBytes?: number;
        storage?: PalmStorageStats;
        error?: string;
      } | null;
      if (!res.ok || !body?.ok) {
        throw new Error(body?.error || `ล้างรูปหมดอายุไม่สำเร็จ (${res.status})`);
      }
      if (body.storage) {
        setData((prev) => (prev ? { ...prev, palmStorage: body.storage } : prev));
      }
      setNotice(
        `ล้างรูปลายมือที่เกิน 30 วันแล้ว ${body.deletedCount ?? 0} ไฟล์ (คืนพื้นที่ ${formatBytes(body.freedBytes ?? 0)})`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setCleaningPalmStorage(false);
    }
  };

  const handleCompactMemoryBatch = async () => {
    if (!idToken || compactingAllMemory) return;
    setCompactingAllMemory(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch("/api/admin/memory/compact", {
        method: "POST",
        headers: { Authorization: `Bearer ${idToken}` }
      });
      const body = (await res.json().catch(() => null)) as {
        ok?: boolean;
        scanned?: number;
        compacted?: number;
        errors?: number;
        error?: string;
      } | null;
      if (!res.ok || !body?.ok) {
        throw new Error(body?.error || `ย่อยความจำไม่สำเร็จ (${res.status})`);
      }
      setNotice(
        `ย่อยแล้ว ${body.compacted ?? 0} คน / สแกน ${body.scanned ?? 0} คน${
          (body.errors ?? 0) > 0 ? ` (ผิดพลาด ${body.errors} คน)` : ""
        }`
      );
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setCompactingAllMemory(false);
    }
  };

  const handlePruneChatLogs = async () => {
    if (!idToken || pruningChatLogs) return;
    setPruningChatLogs(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch("/api/admin/memory/prune-logs", {
        method: "POST",
        headers: { Authorization: `Bearer ${idToken}` }
      });
      const body = (await res.json().catch(() => null)) as {
        ok?: boolean;
        deletedCount?: number;
        error?: string;
      } | null;
      if (!res.ok || !body?.ok) {
        throw new Error(body?.error || `ล้างแชตเก่าไม่สำเร็จ (${res.status})`);
      }
      setNotice(`ลบแชตเก่า ${body.deletedCount ?? 0} รายการ`);
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setPruningChatLogs(false);
    }
  };

  const handlePruneCompanionLogs = async () => {
    if (!idToken || pruningCompanionLogs) return;
    setPruningCompanionLogs(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch("/api/admin/companion/prune-logs", {
        method: "POST",
        headers: { Authorization: `Bearer ${idToken}` }
      });
      const body = (await res.json().catch(() => null)) as {
        ok?: boolean;
        deletedCount?: number;
        error?: string;
      } | null;
      if (!res.ok || !body?.ok) {
        throw new Error(body?.error || `ล้างแชตมุมพักใจไม่สำเร็จ (${res.status})`);
      }
      setNotice(`ล้างแชตมุมพักใจที่เกิน 30 วันแล้ว ${body.deletedCount ?? 0} รายการ (PDPA)`);
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setPruningCompanionLogs(false);
    }
  };

  const handleOpenMemoryInspector = async (user: AdminUserItem) => {
    if (!idToken) return;
    setMemoryInspectorUser(user);
    setMemoryDetail(null);
    setLoadingMemoryDetail(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/admin/users/${encodeURIComponent(user.line_user_id)}/memory`,
        {
          headers: { Authorization: `Bearer ${idToken}` }
        }
      );
      const body = (await res.json().catch(() => null)) as
        | (AdminUserMemoryDetail & { error?: string })
        | null;
      if (!res.ok || !body || !body.state) {
        throw new Error(body?.error || `โหลดความจำผู้ใช้ไม่สำเร็จ (${res.status})`);
      }
      setMemoryDetail(body);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setMemoryInspectorUser(null);
    } finally {
      setLoadingMemoryDetail(false);
    }
  };

  const handleCompactSingleUserMemory = async () => {
    if (!idToken || !memoryInspectorUser || compactingSingleUser) return;
    setCompactingSingleUser(true);
    setError(null);
    setNotice(null);
    try {
      const targetId = memoryInspectorUser.line_user_id;
      const res = await fetch(
        `/api/admin/users/${encodeURIComponent(targetId)}/memory/compact`,
        {
          method: "POST",
          headers: { Authorization: `Bearer ${idToken}` }
        }
      );
      const body = (await res.json().catch(() => null)) as {
        ok?: boolean;
        compacted?: boolean;
        beforeChars?: number;
        afterChars?: number;
        reason?: string;
        error?: string;
      } | null;
      if (!res.ok || !body?.ok) {
        throw new Error(body?.error || `ย่อยความจำผู้ใช้ไม่สำเร็จ (${res.status})`);
      }
      if (body.compacted) {
        setNotice(
          `ย่อยความจำสำเร็จ (${body.beforeChars ?? 0} → ${body.afterChars ?? 0} ตัวอักษร)`
        );
      } else {
        setNotice(`ข้ามการย่อย (${body.reason ?? "ไม่มีข้อมูลใหม่"})`);
      }
      await Promise.all([
        handleOpenMemoryInspector(memoryInspectorUser),
        loadOverview()
      ]);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setCompactingSingleUser(false);
    }
  };

  if (!idToken) {
    return (
      <section className="my-4 rounded-2xl border border-[#2E2245] bg-[#140E20] p-5 text-center text-xs text-[#B0A2C6]">
        ต้องเข้าสู่ระบบ LINE เพื่อใช้งานหน้าจัดการแอดมิน
      </section>
    );
  }

  const autoAllow = data?.settings.auto_allow_new_users ?? false;
  const affectiveDialog = data?.settings.enable_affective_dialog ?? true;
  const enableDailyPush = data?.settings.enable_daily_horoscope_push ?? true;
  const enableFollowupPush = data?.settings.enable_followup_push ?? true;
  const enableBirthdayPush = data?.settings.enable_birthday_push ?? true;
  const enableMemoryCompaction = data?.settings.enable_memory_compaction ?? true;
  const enableFeedbackLearning = data?.settings.enable_feedback_learning ?? true;
  const memStats = data?.memoryStats;
  const retentionToggles = [
    {
      key: "enable_daily_horoscope_push" as const,
      title: "ดวงประจำวัน + ข้อควรระวัง (07:30 น.)",
      subtitle: enableDailyPush
        ? "ส่งเฉพาะผู้ที่กดรับ (Opt-in) · พักอัตโนมัติถ้าเงียบ 2 วัน · ไม่เกิน 1 ครั้ง/วัน"
        : "ปิดส่งอัตโนมัติ (ยังพิมพ์ขอในแชตได้)",
      enabled: enableDailyPush,
      patchOn: { enable_daily_horoscope_push: true },
      patchOff: { enable_daily_horoscope_push: false },
      msgOn: "เปิดระบบส่งดวงประจำวันตอนเช้า (Opt-in) แล้ว",
      msgOff: "ปิดส่งดวงประจำวันอัตโนมัติแล้ว"
    },
    {
      key: "enable_followup_push" as const,
      title: "ทักถามไถ่หลังดูดวง 5 วัน (19:30 น.)",
      subtitle: enableFollowupPush
        ? "อ้างอิงเรื่องที่ดูจริง · หยุดพักเมื่อเงียบ 2 ครั้ง"
        : "ปิดส่งข้อความถามไถ่หลังดูดวง",
      enabled: enableFollowupPush,
      patchOn: { enable_followup_push: true },
      patchOff: { enable_followup_push: false },
      msgOn: "เปิดระบบทักถามไถ่หลังดูดวง 5 วันแล้ว",
      msgOff: "ปิดระบบทักถามไถ่หลังดูดวงแล้ว"
    },
    {
      key: "enable_birthday_push" as const,
      title: "การ์ดอวยพรวันเกิด (08:30 น.)",
      subtitle: enableBirthdayPush
        ? "ส่งการ์ดอวยพรวันเกิดให้ผู้ใช้ปีละครั้ง"
        : "ปิดส่งการ์ดอวยพรวันเกิดอัตโนมัติ",
      enabled: enableBirthdayPush,
      patchOn: { enable_birthday_push: true },
      patchOff: { enable_birthday_push: false },
      msgOn: "เปิดส่งการ์ดอวยพรวันเกิดอัตโนมัติแล้ว",
      msgOff: "ปิดส่งการ์ดอวยพรวันเกิดแล้ว"
    }
  ];
  const sessionLimit = data?.settings.daily_session_limit ?? draftSessionLimit;
  const globalLimit = data?.settings.global_daily_session_limit ?? draftGlobalLimit;
  const chatLimit = data?.settings.daily_chat_limit ?? draftChatLimit;
  const maxMinutes = Math.max(
    1,
    Math.round((data?.settings.max_session_seconds ?? draftMaxMinutes * 60) / 60)
  );
  const companionMaxMinutes = Math.max(
    1,
    Math.round(
      (data?.settings.companion_max_session_seconds ??
        draftCompanionMaxMinutes * 60) / 60
    )
  );
  const quotaChanged =
    draftSessionLimit !== sessionLimit ||
    draftGlobalLimit !== globalLimit ||
    draftChatLimit !== chatLimit ||
    draftMaxMinutes !== maxMinutes ||
    draftCompanionMaxMinutes !== companionMaxMinutes;

  const globalUsed = data?.stats.globalSessionsToday ?? data?.stats.sessionsToday ?? 0;
  const globalPct = globalLimit > 0 ? Math.min(100, Math.round((globalUsed / globalLimit) * 100)) : 0;
  const globalBarColor =
    globalPct >= 90 ? "bg-[#E07A85]" : globalPct >= 70 ? "bg-[#ECD29E]" : "bg-[#D4AF6A]";
  const aiCost = data?.aiCost;

  const lq = data?.lineQuota;
  const lqPct = lq?.percentUsed ?? 0;
  const lqBarColor =
    lqPct >= 90 ? "bg-[#E07A85]" : lqPct >= 70 ? "bg-[#ECD29E]" : "bg-[#D4AF6A]";

  const dailyTracker = data?.dailyTracker;
  const filteredDailyItems = useMemo(() => {
    const items = dailyTracker?.items ?? [];
    if (dailyFilter === "opened") {
      return items.filter((item) => item.status === "opened");
    }
    if (dailyFilter === "unopened") {
      return items.filter(
        (item) => item.status === "pending" || item.status === "not_sent"
      );
    }
    return items;
  }, [dailyTracker?.items, dailyFilter]);

  const disciplineEntries = useMemo(() => {
    const breakdown = data?.stats.disciplineBreakdown;
    if (breakdown && Object.keys(breakdown).length > 0) {
      return Object.entries(breakdown).map(([slug, counts]) => ({
        slug,
        label: DISCIPLINE_LABEL[slug] ?? slug,
        today: counts.today,
        total: counts.total
      }));
    }
    const fallback: Array<{
      slug: string;
      label: string;
      today: number;
      total: number;
    }> = [];
    if (
      data?.stats.tarotSessionsToday !== undefined ||
      data?.stats.tarotSessionsTotal !== undefined
    ) {
      fallback.push({
        slug: "tarot",
        label: "ไพ่ทาโร่",
        today: data.stats.tarotSessionsToday ?? 0,
        total: data.stats.tarotSessionsTotal ?? 0
      });
    }
    if (
      data?.stats.palmSessionsToday !== undefined ||
      data?.stats.palmSessionsTotal !== undefined
    ) {
      fallback.push({
        slug: "palmistry",
        label: "หัตถศาสตร์",
        today: data.stats.palmSessionsToday ?? 0,
        total: data.stats.palmSessionsTotal ?? 0
      });
    }
    return fallback;
  }, [
    data?.stats.disciplineBreakdown,
    data?.stats.palmSessionsToday,
    data?.stats.palmSessionsTotal,
    data?.stats.tarotSessionsToday,
    data?.stats.tarotSessionsTotal
  ]);

  const filteredUsers = useMemo(() => {
    const allUsers = data?.users ?? [];
    const query = userSearch.trim().toLowerCase();
    return allUsers.filter((user) => {
      if (
        userFilter === "active_today" &&
        user.sessions_today <= 0 &&
        user.chats_today <= 0
      ) {
        return false;
      }
      if (userFilter === "pending_beta" && user.is_beta_allowed) {
        return false;
      }
      if (
        userFilter === "unopened_daily" &&
        user.daily_status_today !== "pending" &&
        user.daily_status_today !== "not_sent"
      ) {
        return false;
      }
      if (!query) return true;
      const nameMatch = (user.display_name ?? "").toLowerCase().includes(query);
      const nickMatch = (user.nickname ?? "").toLowerCase().includes(query);
      const uidMatch = user.line_user_id.toLowerCase().includes(query);
      return nameMatch || nickMatch || uidMatch;
    });
  }, [data?.users, userFilter, userSearch]);

  return (
    <div className="my-2 space-y-4 text-left">
      {/* Global Header & Refresh */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-[#ECD29E]" />
          <span className="font-display text-sm font-semibold text-[#F5F0FA]">
            แผงควบคุมแอดมิน
          </span>
        </div>
        <button
          type="button"
          disabled={loading}
          onClick={() => void loadOverview()}
          className="inline-flex items-center gap-1.5 rounded-xl border border-[#2E2245] bg-[#140E20] px-3 py-1.5 text-[11px] font-medium text-[#F5F0FA] transition hover:border-[#D4AF6A]/60 disabled:opacity-50"
        >
          <RefreshCw
            className={`h-3 w-3 text-[#ECD29E] ${loading ? "animate-spin" : ""}`}
          />
          <span>{loading ? "กำลังโหลด..." : "รีเฟรช"}</span>
        </button>
      </div>

      {error && (
        <div className="rounded-xl border border-[#E07A85]/45 bg-[#27131D] px-3.5 py-2.5 text-xs text-[#F5F0FA]">
          {error}
        </div>
      )}

      {notice && (
        <div className="rounded-xl border border-[#6EC29C]/40 bg-[#132B24] px-3.5 py-2.5 text-xs text-[#F5F0FA]">
          {notice}
        </div>
      )}

      {/* 3-Tab Mobile Navigation Bar */}
      <nav
        aria-label="หมวดหมู่แอดมิน"
        className="grid grid-cols-3 gap-1 rounded-2xl border border-[#2E2245] bg-[#140E20] p-1"
      >
        <button
          type="button"
          onClick={() => setActiveTab("overview")}
          className={`rounded-xl px-2 py-2 text-[11px] transition ${
            activeTab === "overview"
              ? "bg-[#D4AF6A] font-semibold text-[#0B0712] shadow-sm"
              : "font-medium text-[#B0A2C6] hover:text-[#F5F0FA]"
          }`}
        >
          ภาพรวม &amp; ดวงเช้า
        </button>
        <button
          type="button"
          onClick={() => setActiveTab("users")}
          className={`inline-flex items-center justify-center gap-1 rounded-xl px-2 py-2 text-[11px] transition ${
            activeTab === "users"
              ? "bg-[#D4AF6A] font-semibold text-[#0B0712] shadow-sm"
              : "font-medium text-[#B0A2C6] hover:text-[#F5F0FA]"
          }`}
        >
          <span>ผู้ใช้ &amp; ความจำ</span>
          <span
            className={`rounded-full px-1.5 py-0.2 text-[10px] tabular-nums ${
              activeTab === "users"
                ? "bg-[#0B0712]/15 text-[#0B0712]"
                : "bg-[#1E1530] text-[#ECD29E]"
            }`}
          >
            {data?.stats.totalUsers ?? 0}
          </span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab("settings")}
          className={`rounded-xl px-2 py-2 text-[11px] transition ${
            activeTab === "settings"
              ? "bg-[#D4AF6A] font-semibold text-[#0B0712] shadow-sm"
              : "font-medium text-[#B0A2C6] hover:text-[#F5F0FA]"
          }`}
        >
          ตั้งค่า &amp; ระบบ
        </button>
      </nav>

      {/* TAB 1: OVERVIEW & DAILY TRACKER */}
      {activeTab === "overview" && (
        <div className="space-y-4">
          {/* Summary Stats + Dynamic Discipline Breakdown */}
          <section className="space-y-2">
            <div className="grid grid-cols-3 gap-2">
              <div className="rounded-xl border border-[#2E2245] bg-[#140E20] p-3">
                <div className="text-[11px] text-[#B0A2C6]">ผู้ใช้ทั้งหมด</div>
                <div className="font-display mt-1 text-xl font-semibold text-[#F5F0FA] tabular-nums">
                  {data?.stats.totalUsers ?? "-"}
                </div>
              </div>
              <div className="rounded-xl border border-[#2E2245] bg-[#140E20] p-3">
                <div className="text-[11px] text-[#B0A2C6]">อนุมัติแล้ว</div>
                <div className="font-display mt-1 text-xl font-semibold text-[#6EC29C] tabular-nums">
                  {data?.stats.allowedUsers ?? "-"}
                </div>
              </div>
              <div className="rounded-xl border border-[#2E2245] bg-[#140E20] p-3">
                <div className="text-[11px] text-[#B0A2C6]">รอบสนทนาวันนี้</div>
                <div className="font-display mt-1 text-xl font-semibold text-[#ECD29E] tabular-nums">
                  {data?.stats.globalSessionsToday ?? data?.stats.sessionsToday ?? "-"}
                  <span className="ml-1 text-xs font-normal text-[#B0A2C6]">
                    / {globalLimit}
                  </span>
                </div>
              </div>
            </div>

            {disciplineEntries.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {disciplineEntries.map((item) => {
                  const isCompanion = item.slug === "companion";
                  return (
                    <span
                      key={item.slug}
                      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[10px] text-[#D9CFE8] tabular-nums ${
                        isCompanion
                          ? "border-[#6EC29C]/40 bg-[#0E221D]/70"
                          : "border-[#2E2245] bg-[#140E20]"
                      }`}
                    >
                      <span
                        className={`font-semibold ${
                          isCompanion ? "text-[#9EE3C4]" : "text-[#ECD29E]"
                        }`}
                      >
                        {item.label}
                      </span>
                      <span>วันนี้ {item.today}</span>
                      <span className="text-[#B0A2C6]">· สะสม {item.total}</span>
                    </span>
                  );
                })}
              </div>
            )}

            {/* Ounjai Companion Privacy-Safe KPI Strip */}
            <div className="rounded-2xl border border-[#6EC29C]/30 bg-[#0E221D]/55 p-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-[#9EE3C4]">
                  <HeartHandshake className="h-3.5 w-3.5 text-[#6EC29C]" />
                  <span>มุมพักใจ · อุ่นใจ (ภาพรวมจำนวน)</span>
                </div>
                <span className="text-[10px] text-[#B0A2C6]">
                  ไม่แสดงข้อความส่วนตัว (PDPA)
                </span>
              </div>
              <div className="mt-2.5 grid grid-cols-3 gap-2">
                <div className="rounded-xl bg-[#0B0712]/90 p-2.5">
                  <div className="text-[10px] text-[#B0A2C6]">แชตอุ่นใจวันนี้</div>
                  <div className="font-display mt-0.5 text-base font-semibold text-[#6EC29C] tabular-nums">
                    {data?.stats.companionChatsToday ?? 0}
                  </div>
                  <div className="text-[10px] text-[#B0A2C6] tabular-nums">
                    สะสม {data?.stats.companionChatsTotal ?? 0}
                  </div>
                </div>
                <div className="rounded-xl bg-[#0B0712]/90 p-2.5">
                  <div className="text-[10px] text-[#B0A2C6]">โทรคุยอุ่นใจวันนี้</div>
                  <div className="font-display mt-0.5 text-base font-semibold text-[#F5F0FA] tabular-nums">
                    {data?.stats.companionSessionsToday ?? 0}
                  </div>
                  <div className="text-[10px] text-[#B0A2C6] tabular-nums">
                    สะสม {data?.stats.companionSessionsTotal ?? 0}
                  </div>
                </div>
                <div className="rounded-xl bg-[#0B0712]/90 p-2.5">
                  <div className="text-[10px] text-[#B0A2C6]">กำลังคุยอุ่นใจ</div>
                  <div className="font-display mt-0.5 text-base font-semibold text-[#9EE3C4] tabular-nums">
                    {data?.stats.companionActiveUsers ?? 0}{" "}
                    <span className="text-[10px] font-normal text-[#B0A2C6]">คน</span>
                  </div>
                  <div className="text-[10px] text-[#B0A2C6]">ใน 3 ชม. ล่าสุด</div>
                </div>
              </div>
            </div>
          </section>

          {/* Daily Open Tracker Card */}
          <section className="rounded-2xl border border-[#2E2245] bg-[#140E20] p-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Sun className="h-4 w-4 text-[#ECD29E]" />
                <h2 className="font-display text-base font-semibold text-[#F5F0FA]">
                  ดวงประจำวันวันนี้
                </h2>
              </div>
              <span className="rounded-full border border-[#433263] bg-[#1E1530] px-2.5 py-0.5 text-[10px] font-medium text-[#ECD29E] tabular-nums">
                {dailyTracker?.dateIso ?? "-"} · เปิดแล้ว {dailyTracker?.openRatePct ?? 0}%
              </span>
            </div>

            <div className="mt-3 grid grid-cols-4 gap-1.5">
              <div className="rounded-xl bg-[#0B0712] p-2.5">
                <div className="text-[10px] text-[#B0A2C6]">ส่งแล้ววันนี้</div>
                <div className="font-display mt-1 text-lg font-semibold text-[#F5F0FA] tabular-nums">
                  {dailyTracker?.sentToday ?? 0}
                </div>
              </div>
              <div className="rounded-xl bg-[#0B0712] p-2.5">
                <div className="text-[10px] text-[#B0A2C6]">กดเปิดแล้ว</div>
                <div className="font-display mt-1 text-lg font-semibold text-[#6EC29C] tabular-nums">
                  {dailyTracker?.openedToday ?? 0}
                </div>
              </div>
              <div className="rounded-xl bg-[#0B0712] p-2.5">
                <div className="text-[10px] text-[#B0A2C6]">รอเปิด</div>
                <div className="font-display mt-1 text-lg font-semibold text-[#ECD29E] tabular-nums">
                  {dailyTracker?.pendingToday ?? 0}
                </div>
              </div>
              <div className="rounded-xl bg-[#0B0712] p-2.5">
                <div className="text-[10px] text-[#B0A2C6]">ปิดรับเช้า</div>
                <div className="font-display mt-1 text-lg font-semibold text-[#B0A2C6] tabular-nums">
                  {dailyTracker?.optedOutCount ?? 0}
                </div>
              </div>
            </div>

            <div className="mt-3 flex flex-wrap gap-1.5">
              {(
                [
                  { id: "all", label: "ทั้งหมด" },
                  { id: "opened", label: "เปิดแล้ว" },
                  { id: "unopened", label: "ยังไม่เปิด" }
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setDailyFilter(tab.id)}
                  className={`rounded-full px-3 py-1 text-[11px] font-medium transition ${
                    dailyFilter === tab.id
                      ? "bg-[#D4AF6A] font-semibold text-[#0B0712]"
                      : "border border-[#2E2245] bg-[#0B0712] text-[#B0A2C6] hover:text-[#F5F0FA]"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {filteredDailyItems.length === 0 ? (
              <div className="mt-3 rounded-xl bg-[#0B0712] px-3 py-4 text-center text-[11px] text-[#B0A2C6]">
                ไม่มีรายการในหมวดนี้
              </div>
            ) : (
              <div className="mt-3 max-h-72 space-y-1.5 overflow-y-auto pr-0.5">
                {filteredDailyItems.map((item) => {
                  const name =
                    item.display_name || item.nickname || "ผู้ใช้ LINE";
                  const drawnTime = formatThaiTimeOnly(item.drawn_at);
                  return (
                    <div
                      key={item.line_user_id}
                      className="flex items-center justify-between gap-2 rounded-xl bg-[#0B0712] px-3 py-2 text-xs"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="truncate font-semibold text-[#F5F0FA]">
                          {name}
                        </div>
                        <div className="font-mono text-[10px] text-[#B0A2C6]">
                          ...{item.line_user_id.slice(-6)}
                        </div>
                      </div>

                      {item.status === "opened" ? (
                        <span className="max-w-[60%] shrink-0 truncate rounded-full border border-[#6EC29C]/35 bg-[#6EC29C]/15 px-2.5 py-0.5 text-[10px] font-medium text-[#6EC29C] tabular-nums">
                          {[
                            drawnTime,
                            item.chosen_slot ? `ใบที่ ${item.chosen_slot}` : null,
                            item.card_name_th
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                        </span>
                      ) : item.status === "pending" ? (
                        <span className="shrink-0 rounded-full border border-[#D4AF6A]/40 bg-[#D4AF6A]/15 px-2.5 py-0.5 text-[10px] font-medium text-[#ECD29E]">
                          ส่งแล้ว · รอเปิด
                        </span>
                      ) : item.status === "not_sent" ? (
                        <span className="shrink-0 rounded-full border border-[#2E2245] bg-[#1E1530] px-2.5 py-0.5 text-[10px] text-[#B0A2C6]">
                          ยังไม่ส่ง
                        </span>
                      ) : (
                        <span className="shrink-0 rounded-full border border-[#2E2245] bg-[#140E20] px-2.5 py-0.5 text-[10px] text-[#7D6E96]">
                          ปิดรับอัตโนมัติ
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* AI Cost & Global Daily Cap Card */}
          <section className="rounded-2xl border border-[#2E2245] bg-[#140E20] p-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Wallet className="h-4 w-4 text-[#ECD29E]" />
                <h2 className="font-display text-base font-semibold text-[#F5F0FA]">
                  ประมาณการค่าใช้จ่าย AI (Gemini)
                </h2>
              </div>
              <span className="rounded-full border border-[#433263] bg-[#1E1530] px-2.5 py-0.5 text-[10px] font-medium text-[#B8A3E3]">
                Google API ตรง
              </span>
            </div>

            <div className="mt-3.5 grid grid-cols-2 gap-2.5">
              <div className="rounded-xl bg-[#0B0712] p-3">
                <div className="text-[11px] text-[#B0A2C6]">ประมาณการวันนี้</div>
                <div className="font-display mt-1 text-xl font-semibold text-[#ECD29E] tabular-nums">
                  ฿{aiCost ? aiCost.today.estimatedThb.toFixed(2) : "0.00"}
                </div>
                <div className="mt-0.5 text-[10px] text-[#B0A2C6] tabular-nums">
                  ≈ ${aiCost ? aiCost.today.estimatedUsd.toFixed(4) : "0.0000"} ·{" "}
                  {aiCost
                    ? (
                        aiCost.today.promptTokens + aiCost.today.responseTokens
                      ).toLocaleString()
                    : "0"}{" "}
                  tokens
                </div>
              </div>

              <div className="rounded-xl bg-[#0B0712] p-3">
                <div className="text-[11px] text-[#B0A2C6]">สะสมเดือนนี้</div>
                <div className="font-display mt-1 text-xl font-semibold text-[#F5F0FA] tabular-nums">
                  ฿{aiCost ? aiCost.month.estimatedThb.toFixed(2) : "0.00"}
                </div>
                <div className="mt-0.5 text-[10px] text-[#B0A2C6] tabular-nums">
                  ≈ ${aiCost ? aiCost.month.estimatedUsd.toFixed(4) : "0.0000"} ·{" "}
                  {aiCost
                    ? (
                        aiCost.month.promptTokens + aiCost.month.responseTokens
                      ).toLocaleString()
                    : "0"}{" "}
                  tokens
                </div>
              </div>
            </div>

            <div className="mt-3.5 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="text-[#B0A2C6]">เพดานรอบสนทนารวมทั้งระบบวันนี้</span>
                <span className="font-medium text-[#ECD29E] tabular-nums">
                  {globalUsed} / {globalLimit} รอบ ({globalPct}%)
                </span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-[#1E1530]">
                <div
                  className={`h-full rounded-full transition-all duration-300 ${globalBarColor}`}
                  style={{
                    width: `${Math.min(100, Math.max(globalUsed > 0 ? 2 : 0, globalPct))}%`
                  }}
                />
              </div>
              <p className="text-[11px] leading-relaxed text-[#B0A2C6]">
                คำนวณจาก Token จริงของโหมดเสียงและข้อความ (1 USD ≈ ฿
                {aiCost?.exchangeRateThb ?? 34.5}) · ยอดเรียกเก็บจริงตรวจสอบได้ที่
                Google AI Studio Billing
              </p>
            </div>
          </section>

          {/* LINE OA Monthly Push Quota Card */}
          <section className="rounded-2xl border border-[#2E2245] bg-[#140E20] p-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <MessageSquare className="h-4 w-4 text-[#ECD29E]" />
                <h2 className="font-display text-base font-semibold text-[#F5F0FA]">
                  โควต้าข้อความ LINE OA
                </h2>
              </div>
              {lq?.available && (
                <span className="rounded-full border border-[#433263] bg-[#1E1530] px-2.5 py-0.5 text-[10px] font-medium text-[#ECD29E] tabular-nums">
                  {lq.type === "none"
                    ? "ไม่จำกัด"
                    : lq.limit === 300
                      ? "แพ็กเกจฟรี · 300/เดือน"
                      : lq.limit !== null
                        ? `จำกัด ${lq.limit.toLocaleString()}/เดือน`
                        : "แพ็กเกจฟรี"}
                </span>
              )}
            </div>

            {!lq ? (
              <p className="mt-3 text-xs text-[#B0A2C6]">
                กำลังตรวจสอบโควต้าจาก LINE OA...
              </p>
            ) : !lq.available ? (
              <p className="mt-3 text-xs text-[#E07A85]">
                ไม่สามารถดึงข้อมูลโควต้าจาก LINE API ได้ในขณะนี้
              </p>
            ) : (
              <div className="mt-3.5 space-y-2.5">
                <div className="flex items-baseline justify-between gap-2">
                  <div className="font-display text-2xl font-semibold text-[#F5F0FA] tabular-nums">
                    {lq.used.toLocaleString()}
                    {lq.limit !== null ? (
                      <span className="text-sm font-normal text-[#B0A2C6]">
                        {" "}
                        / {lq.limit.toLocaleString()}
                      </span>
                    ) : (
                      <span className="text-xs font-normal text-[#B0A2C6]">
                        {" "}
                        ข้อความที่ส่งแล้ว
                      </span>
                    )}
                  </div>
                  {lq.remaining !== null && lq.percentUsed !== null && (
                    <div className="text-xs text-[#ECD29E] tabular-nums">
                      เหลือ {lq.remaining.toLocaleString()} ({lq.percentUsed}%)
                    </div>
                  )}
                </div>

                {lq.limit !== null && (
                  <div className="h-2 w-full overflow-hidden rounded-full bg-[#1E1530]">
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${lqBarColor}`}
                      style={{
                        width: `${Math.min(100, Math.max(lq.used > 0 ? 2 : 0, lqPct))}%`
                      }}
                    />
                  </div>
                )}

                {lq.limit !== null && lqPct >= 80 && (
                  <p className="text-[11px] font-medium text-[#E07A85]">
                    โควต้า Push เดือนนี้ใกล้เต็มแล้ว ({lqPct}%) —
                    ข้อความตอบกลับในแชตปกติยังใช้งานได้ฟรีไม่จำกัด
                  </p>
                )}

                <p className="text-[11px] leading-relaxed text-[#B0A2C6]">
                  นับเฉพาะข้อความ Push (เช่น การ์ดสรุปหลังจบสาย / ดวงเช้า) ·
                  ข้อความตอบกลับอัตโนมัติในแชตไม่เสียโควต้า
                </p>
              </div>
            )}
          </section>
        </div>
      )}

      {/* TAB 2: USERS & MEMORY */}
      {activeTab === "users" && (
        <div className="space-y-4">
          {/* Memory & Self-Learning Card */}
          <section className="rounded-2xl border border-[#2E2245] bg-[#140E20] p-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Brain className="h-4 w-4 text-[#ECD29E]" />
                <h2 className="font-display text-base font-semibold text-[#F5F0FA]">
                  ระบบความจำ &amp; Self-Learning
                </h2>
              </div>
              <span className="rounded-full border border-[#433263] bg-[#1E1530] px-2.5 py-0.5 text-[10px] font-medium text-[#D9CFE8] tabular-nums">
                ย่อยแล้ว {memStats?.compactedUsersCount ?? 0} คน
              </span>
            </div>

            <div className="mt-3.5 grid grid-cols-2 gap-2.5">
              <div className="rounded-xl bg-[#0B0712] p-3">
                <div className="text-[11px] text-[#B0A2C6]">ผู้ใช้ที่มีความจำ</div>
                <div className="font-display mt-1 text-lg font-semibold text-[#F5F0FA] tabular-nums">
                  {memStats?.usersWithMemory ?? 0}{" "}
                  <span className="text-xs font-normal text-[#B0A2C6]">คน</span>
                </div>
                <div className="mt-0.5 text-[10px] text-[#B0A2C6] tabular-nums">
                  ปิดจำ {memStats?.usersOptedOut ?? 0} คน
                </div>
              </div>

              <div className="rounded-xl bg-[#0B0712] p-3">
                <div className="text-[11px] text-[#B0A2C6]">เรียนรู้สไตล์แล้ว</div>
                <div className="font-display mt-1 text-lg font-semibold text-[#6EC29C] tabular-nums">
                  {memStats?.usersWithStylePref ?? 0}{" "}
                  <span className="text-xs font-normal text-[#B0A2C6]">คน</span>
                </div>
                <div className="mt-0.5 text-[10px] text-[#B0A2C6] tabular-nums">
                  แชตสะสม {(memStats?.chatLogsTotal ?? 0).toLocaleString()} (มุมพักใจ{" "}
                  {(memStats?.companionChatLogsTotal ?? 0).toLocaleString()})
                </div>
              </div>

              <div className="rounded-xl bg-[#0B0712] p-3">
                <div className="text-[11px] text-[#B0A2C6]">ค้างรอย่อย</div>
                <div className="font-display mt-1 text-lg font-semibold text-[#ECD29E] tabular-nums">
                  {memStats?.pendingCompactionCount ?? 0}{" "}
                  <span className="text-xs font-normal text-[#B0A2C6]">คน</span>
                </div>
                <div className="mt-0.5 text-[10px] text-[#B0A2C6]">
                  ล่าสุด: {formatThaiDateTimeShort(memStats?.lastCompactedAt)}
                </div>
              </div>

              <div className="rounded-xl bg-[#0B0712] p-3">
                <div className="text-[11px] text-[#B0A2C6]">ขนาดเฉลี่ย</div>
                <div className="font-display mt-1 text-lg font-semibold text-[#B8A3E3] tabular-nums">
                  {memStats?.avgMemoryChars ?? 0}
                  <span className="text-xs font-normal text-[#B0A2C6]">
                    {" "}
                    / 1,200 ตัวอักษร
                  </span>
                </div>
                <div className="mt-0.5 text-[10px] text-[#B0A2C6] tabular-nums">
                  สูงสุด {memStats?.maxMemoryChars ?? 0} ตัวอักษร
                </div>
              </div>
            </div>

            <div className="mt-3 space-y-2.5">
              <div className="flex items-center justify-between gap-3 rounded-xl bg-[#0B0712] p-3">
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-[#F5F0FA]">
                    ย่อยและจัดระเบียบความจำอัตโนมัติ (Memory Compaction)
                  </div>
                  <div className="mt-0.5 text-[11px] text-[#B0A2C6]">
                    {enableMemoryCompaction
                      ? "สรุปเรื่องเก่าและคุมขนาด prompt ให้กะทัดรัดทุก 30 นาที"
                      : "ปิดการย่อยความจำอัตโนมัติ (กดย่อยเองได้)"}
                  </div>
                </div>
                <button
                  type="button"
                  disabled={savingSettings || !data}
                  onClick={() =>
                    void patchSettings(
                      { enable_memory_compaction: !enableMemoryCompaction },
                      !enableMemoryCompaction
                        ? "เปิดระบบย่อยความจำอัตโนมัติแล้ว"
                        : "ปิดระบบย่อยความจำอัตโนมัติแล้ว"
                    )
                  }
                  className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-semibold transition disabled:opacity-50 ${
                    enableMemoryCompaction
                      ? "bg-[#6EC29C] text-[#0B0712]"
                      : "border border-[#2E2245] bg-[#1E1530] text-[#B0A2C6]"
                  }`}
                >
                  {enableMemoryCompaction ? "เปิดอยู่" : "ปิดอยู่"}
                </button>
              </div>

              <div className="flex items-center justify-between gap-3 rounded-xl bg-[#0B0712] p-3">
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-[#F5F0FA]">
                    Self-Learning จากคำติชมรายบุคคล
                  </div>
                  <div className="mt-0.5 text-[11px] text-[#B0A2C6]">
                    {enableFeedbackLearning
                      ? "เรียนรู้โทนและความละเอียดที่ผู้ใช้แต่ละคนชอบจากฟีดแบ็กดูดวง"
                      : "หยุดปรับสไตล์อัตโนมัติจากฟีดแบ็ก"}
                  </div>
                </div>
                <button
                  type="button"
                  disabled={savingSettings || !data}
                  onClick={() =>
                    void patchSettings(
                      { enable_feedback_learning: !enableFeedbackLearning },
                      !enableFeedbackLearning
                        ? "เปิด Self-Learning จากคำติชมแล้ว"
                        : "ปิด Self-Learning จากคำติชมแล้ว"
                    )
                  }
                  className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-semibold transition disabled:opacity-50 ${
                    enableFeedbackLearning
                      ? "bg-[#6EC29C] text-[#0B0712]"
                      : "border border-[#2E2245] bg-[#1E1530] text-[#B0A2C6]"
                  }`}
                >
                  {enableFeedbackLearning ? "เปิดอยู่" : "ปิดอยู่"}
                </button>
              </div>
            </div>

            <div className="mt-3 grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={compactingAllMemory || !data}
                onClick={() => void handleCompactMemoryBatch()}
                className="flex items-center justify-center gap-1.5 rounded-xl border border-[#433263] bg-[#1E1530] px-3 py-2.5 text-xs font-semibold text-[#ECD29E] transition hover:border-[#D4AF6A] disabled:opacity-50"
              >
                {compactingAllMemory ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Sparkles className="h-3.5 w-3.5" />
                )}
                <span>{compactingAllMemory ? "กำลังย่อย..." : "ย่อยความจำตอนนี้"}</span>
              </button>

              <button
                type="button"
                disabled={pruningChatLogs || !data}
                onClick={() => void handlePruneChatLogs()}
                className="flex items-center justify-center gap-1.5 rounded-xl border border-[#433263] bg-[#1E1530] px-3 py-2.5 text-xs font-semibold text-[#D9CFE8] transition hover:border-[#D4AF6A] disabled:opacity-50"
              >
                {pruningChatLogs ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Trash2 className="h-3.5 w-3.5" />
                )}
                <span>{pruningChatLogs ? "กำลังล้าง..." : "ล้างแชตเก่า (>180 วัน)"}</span>
              </button>
            </div>

            <button
              type="button"
              disabled={pruningCompanionLogs || !data}
              onClick={() => void handlePruneCompanionLogs()}
              className="mt-2 flex w-full items-center justify-center gap-1.5 rounded-xl border border-[#6EC29C]/35 bg-[#0E221D]/70 px-3 py-2 text-xs font-semibold text-[#9EE3C4] transition hover:border-[#6EC29C]/75 disabled:opacity-50"
            >
              {pruningCompanionLogs ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <HeartHandshake className="h-3.5 w-3.5 text-[#6EC29C]" />
              )}
              <span>
                {pruningCompanionLogs
                  ? "กำลังล้างแชตมุมพักใจ..."
                  : "ล้างแชตมุมพักใจ (>30 วัน) · PDPA"}
              </span>
            </button>
          </section>

          {/* Users List with Search & Quick Filters */}
          <section className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Shield className="h-4 w-4 text-[#ECD29E]" />
                <h2 className="font-display text-base font-semibold text-[#F5F0FA]">
                  รายชื่อผู้ใช้ ({filteredUsers.length}
                  {filteredUsers.length !== (data?.users.length ?? 0)
                    ? `/${data?.users.length ?? 0}`
                    : ""}
                  )
                </h2>
              </div>
            </div>

            {/* Search Bar */}
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-[#B0A2C6]" />
              <input
                type="text"
                value={userSearch}
                onChange={(e) => setUserSearch(e.target.value)}
                placeholder="ค้นหาชื่อ, ชื่อเล่น หรือเลขท้าย UID..."
                className="w-full rounded-xl border border-[#2E2245] bg-[#140E20] py-2 pr-8 pl-9 text-xs text-[#F5F0FA] placeholder-[#7D6E96] focus:border-[#D4AF6A] focus:outline-none"
              />
              {userSearch && (
                <button
                  type="button"
                  aria-label="ล้างคำค้นหา"
                  onClick={() => setUserSearch("")}
                  className="absolute top-1/2 right-2.5 -translate-y-1/2 text-[#B0A2C6] hover:text-[#F5F0FA]"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            {/* Quick Filter Pills */}
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  { id: "all", label: "ทั้งหมด" },
                  { id: "active_today", label: "ใช้งานวันนี้" },
                  { id: "pending_beta", label: "รออนุมัติ" },
                  { id: "unopened_daily", label: "ยังไม่เปิดดวงเช้า" }
                ] as const
              ).map((pill) => (
                <button
                  key={pill.id}
                  type="button"
                  onClick={() => setUserFilter(pill.id)}
                  className={`rounded-full px-3 py-1 text-[11px] font-medium transition ${
                    userFilter === pill.id
                      ? "bg-[#D4AF6A] font-semibold text-[#0B0712]"
                      : "border border-[#2E2245] bg-[#140E20] text-[#B0A2C6] hover:text-[#F5F0FA]"
                  }`}
                >
                  {pill.label}
                </button>
              ))}
            </div>

            {loading && !data ? (
              <div className="rounded-2xl border border-[#2E2245] bg-[#140E20] p-5 text-center text-xs text-[#B0A2C6]">
                กำลังโหลดรายชื่อ...
              </div>
            ) : !data || data.users.length === 0 ? (
              <div className="rounded-2xl border border-[#2E2245] bg-[#140E20] p-5 text-center text-xs text-[#B0A2C6]">
                ยังไม่มีผู้ใช้งานในระบบ
              </div>
            ) : filteredUsers.length === 0 ? (
              <div className="rounded-2xl border border-[#2E2245] bg-[#140E20] p-5 text-center text-xs text-[#B0A2C6]">
                ไม่พบผู้ใช้ที่ตรงกับเงื่อนไขการค้นหา
              </div>
            ) : (
              <div className="space-y-2.5">
                {filteredUsers.map((user) => {
                  const busy = busyUserId === user.line_user_id;
                  const displayTitle =
                    user.display_name || user.nickname || "ผู้ใช้ LINE";
                  const showNickname =
                    user.nickname &&
                    user.display_name &&
                    user.nickname !== user.display_name;
                  const atSessionLimit = user.sessions_today >= sessionLimit;
                  const atChatLimit = user.chats_today >= chatLimit;
                  const showAvatar =
                    Boolean(user.picture_url) && !brokenAvatars[user.line_user_id];
                  const dailyBadge = user.daily_status_today
                    ? DAILY_STATUS_USER_BADGE[user.daily_status_today]
                    : null;

                  return (
                    <article
                      key={user.line_user_id}
                      className="rounded-2xl border border-[#2E2245] bg-[#140E20] p-3.5"
                    >
                      <div className="flex items-center gap-3">
                        {showAvatar ? (
                          <img
                            src={user.picture_url!}
                            alt={displayTitle}
                            onError={() =>
                              setBrokenAvatars((prev) => ({
                                ...prev,
                                [user.line_user_id]: true
                              }))
                            }
                            className="h-10 w-10 shrink-0 rounded-full border border-[#2E2245] object-cover"
                          />
                        ) : (
                          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[#2E2245] bg-[#1E1530] text-[#B0A2C6]">
                            <Users className="h-4 w-4" />
                          </div>
                        )}

                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            <span className="truncate text-sm font-semibold text-[#F5F0FA]">
                              {displayTitle}
                            </span>
                            {showNickname && (
                              <span className="shrink-0 rounded-full bg-[#1E1530] px-2 py-0.5 text-[10px] text-[#ECD29E]">
                                {user.nickname}
                              </span>
                            )}
                          </div>
                          <div className="mt-0.5 font-mono text-[11px] text-[#B0A2C6]">
                            ID ...{user.line_user_id.slice(-6)} · รวม{" "}
                            {user.total_sessions} รอบ
                          </div>
                          <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[10px]">
                            {dailyBadge && (
                              <span
                                className={`rounded-full px-2 py-0.5 font-medium ${dailyBadge.className}`}
                              >
                                {dailyBadge.label}
                              </span>
                            )}
                            {user.memory_opt_out ? (
                              <span className="rounded-full border border-[#E07A85]/40 bg-[#27131D] px-2 py-0.5 font-medium text-[#E07A85]">
                                ปิดจำบริบท
                              </span>
                            ) : (
                              <span className="rounded-full border border-[#2E2245] bg-[#0B0712] px-2 py-0.5 font-medium text-[#D9CFE8] tabular-nums">
                                ความจำ {user.memory_chars ?? 0}/1200
                              </span>
                            )}
                            {user.style_tone && (
                              <span className="rounded-full bg-[#B8A3E3]/15 px-2 py-0.5 font-medium text-[#D9CFE8]">
                                {STYLE_TONE_LABEL[user.style_tone] ??
                                  user.style_tone}
                              </span>
                            )}
                            {!user.memory_opt_out &&
                              (user.sessions_since_compaction ?? 0) >= 5 && (
                                <span className="rounded-full bg-[#D4AF6A]/20 px-2 py-0.5 font-medium text-[#ECD29E] tabular-nums">
                                  รอย่อย ({user.sessions_since_compaction})
                                </span>
                              )}
                          </div>
                        </div>

                        <span
                          className={`shrink-0 rounded-full px-2.5 py-0.5 text-[10px] font-semibold ${
                            user.is_beta_allowed
                              ? "bg-[#6EC29C]/15 text-[#6EC29C]"
                              : "bg-[#E07A85]/15 text-[#E07A85]"
                          }`}
                        >
                          {user.is_beta_allowed ? "เปิดสิทธิ์" : "รออนุมัติ"}
                        </span>
                      </div>

                      {/* Usage & Controls */}
                      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[#2E2245] pt-2.5">
                        <div className="flex items-center gap-1.5 text-[11px] tabular-nums">
                          <span
                            className={`rounded-full px-2 py-0.5 font-medium ${
                              atSessionLimit
                                ? "bg-[#E07A85]/20 text-[#E07A85]"
                                : "bg-[#0B0712] text-[#F5F0FA]"
                            }`}
                          >
                            ดูดวง/โทร {user.sessions_today}/{sessionLimit}
                          </span>
                          <span
                            className={`rounded-full px-2 py-0.5 font-medium ${
                              atChatLimit
                                ? "bg-[#E07A85]/20 text-[#E07A85]"
                                : "bg-[#0B0712] text-[#B0A2C6]"
                            }`}
                          >
                            แชตรวม {user.chats_today}/{chatLimit}
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleOpenMemoryInspector(user)}
                            className="inline-flex items-center gap-1 rounded-lg border border-[#2E2245] bg-[#1E1530] px-2.5 py-1 text-[11px] font-medium text-[#D9CFE8] transition hover:border-[#D4AF6A] disabled:opacity-50"
                          >
                            <Eye className="h-3 w-3 text-[#ECD29E]" />
                            ดูความจำ
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleResetQuota(user)}
                            className="inline-flex items-center gap-1 rounded-lg border border-[#2E2245] bg-[#1E1530] px-2.5 py-1 text-[11px] font-medium text-[#ECD29E] transition hover:border-[#D4AF6A] disabled:opacity-50"
                          >
                            <RotateCcw className="h-3 w-3" />
                            รีเซ็ตโควตา
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleToggleBeta(user)}
                            className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-semibold transition disabled:opacity-50 ${
                              user.is_beta_allowed
                                ? "border border-[#E07A85]/40 bg-[#27131D] text-[#E07A85]"
                                : "bg-[#6EC29C] text-[#0B0712]"
                            }`}
                          >
                            {user.is_beta_allowed ? (
                              <>
                                <UserX className="h-3 w-3" /> ปิดสิทธิ์
                              </>
                            ) : (
                              <>
                                <UserCheck className="h-3 w-3" /> อนุมัติ
                              </>
                            )}
                          </button>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      )}

      {/* TAB 3: SETTINGS & SYSTEM */}
      {activeTab === "settings" && (
        <div className="space-y-4">
          {/* System Settings Card */}
          <section className="rounded-2xl border border-[#2E2245] bg-[#140E20] p-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Sliders className="h-4 w-4 text-[#ECD29E]" />
                <h2 className="font-display text-base font-semibold text-[#F5F0FA]">
                  ตั้งค่าระบบ Beta &amp; โควตา
                </h2>
              </div>
            </div>

            {/* Auto-Allow Toggle */}
            <div className="mt-3.5 flex items-center justify-between gap-3 rounded-xl bg-[#0B0712] p-3">
              <div className="min-w-0">
                <div className="text-xs font-semibold text-[#F5F0FA]">
                  เปิดรับผู้ใช้ใหม่อัตโนมัติ
                </div>
                <div className="mt-0.5 text-[11px] text-[#B0A2C6]">
                  {autoAllow
                    ? "คนที่แอด LINE ใหม่เข้าดูดวงและคุยกับอุ่นใจได้ทันที"
                    : "ต้องให้แอดมินกดอนุมัติรายคนก่อนใช้งาน"}
                </div>
              </div>
              <button
                type="button"
                disabled={savingSettings || !data}
                onClick={() =>
                  void patchSettings(
                    { auto_allow_new_users: !autoAllow },
                    !autoAllow
                      ? "เปิดรับผู้ใช้ใหม่อัตโนมัติแล้ว"
                      : "เปลี่ยนเป็นโหมดอนุมัติรายคนแล้ว"
                  )
                }
                className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-semibold transition disabled:opacity-50 ${
                  autoAllow
                    ? "bg-[#6EC29C] text-[#0B0712]"
                    : "border border-[#2E2245] bg-[#1E1530] text-[#B0A2C6]"
                }`}
              >
                {autoAllow ? "เปิดอยู่" : "ปิดอยู่"}
              </button>
            </div>

            {/* Daily Quota Steppers */}
            <div className="mt-3 grid grid-cols-2 gap-2.5">
              <div className="rounded-xl bg-[#0B0712] p-3">
                <div className="text-[11px] text-[#B0A2C6]">รอบโทร/ดูดวงต่อคน/วัน</div>
                <div className="mt-2 flex items-center justify-between">
                  <button
                    type="button"
                    disabled={savingSettings || draftSessionLimit <= 1}
                    onClick={() =>
                      setDraftSessionLimit((v) => Math.max(1, v - 1))
                    }
                    className="flex h-7 w-7 items-center justify-center rounded-lg border border-[#2E2245] bg-[#1E1530] text-sm font-semibold text-[#F5F0FA] disabled:opacity-40"
                  >
                    -
                  </button>
                  <span className="font-display text-base font-semibold text-[#F5F0FA] tabular-nums">
                    {draftSessionLimit}
                  </span>
                  <button
                    type="button"
                    disabled={savingSettings || draftSessionLimit >= 50}
                    onClick={() =>
                      setDraftSessionLimit((v) => Math.min(50, v + 1))
                    }
                    className="flex h-7 w-7 items-center justify-center rounded-lg border border-[#2E2245] bg-[#1E1530] text-sm font-semibold text-[#F5F0FA] disabled:opacity-40"
                  >
                    +
                  </button>
                </div>
              </div>

              <div className="rounded-xl bg-[#0B0712] p-3">
                <div className="text-[11px] text-[#B0A2C6]">ข้อความแชต/วัน</div>
                <div className="mt-2 flex items-center justify-between">
                  <button
                    type="button"
                    disabled={savingSettings || draftChatLimit <= 5}
                    onClick={() => setDraftChatLimit((v) => Math.max(5, v - 5))}
                    className="flex h-7 w-7 items-center justify-center rounded-lg border border-[#2E2245] bg-[#1E1530] text-sm font-semibold text-[#F5F0FA] disabled:opacity-40"
                  >
                    -
                  </button>
                  <span className="font-display text-base font-semibold text-[#F5F0FA] tabular-nums">
                    {draftChatLimit}
                  </span>
                  <button
                    type="button"
                    disabled={savingSettings || draftChatLimit >= 500}
                    onClick={() =>
                      setDraftChatLimit((v) => Math.min(500, v + 5))
                    }
                    className="flex h-7 w-7 items-center justify-center rounded-lg border border-[#2E2245] bg-[#1E1530] text-sm font-semibold text-[#F5F0FA] disabled:opacity-40"
                  >
                    +
                  </button>
                </div>
              </div>
            </div>

            {/* Global Daily Cap Stepper */}
            <div className="mt-2.5 flex items-center justify-between gap-3 rounded-xl bg-[#0B0712] p-3">
              <div className="min-w-0">
                <div className="text-xs font-semibold text-[#F5F0FA]">
                  เพดานรวมทั้งระบบ/วัน (Global Cap)
                </div>
                <div className="mt-0.5 text-[11px] text-[#B0A2C6]">
                  จำกัดรอบสนทนารวมทุกคนต่อวันเพื่อคุมงบ AI API
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <button
                  type="button"
                  disabled={savingSettings || draftGlobalLimit <= 5}
                  onClick={() =>
                    setDraftGlobalLimit((v) => Math.max(5, v - 5))
                  }
                  className="flex h-7 w-7 items-center justify-center rounded-lg border border-[#2E2245] bg-[#1E1530] text-sm font-semibold text-[#F5F0FA] disabled:opacity-40"
                >
                  -
                </button>
                <span className="font-display w-9 text-center text-base font-semibold text-[#ECD29E] tabular-nums">
                  {draftGlobalLimit}
                </span>
                <button
                  type="button"
                  disabled={savingSettings || draftGlobalLimit >= 1000}
                  onClick={() =>
                    setDraftGlobalLimit((v) => Math.min(1000, v + 5))
                  }
                  className="flex h-7 w-7 items-center justify-center rounded-lg border border-[#2E2245] bg-[#1E1530] text-sm font-semibold text-[#F5F0FA] disabled:opacity-40"
                >
                  +
                </button>
              </div>
            </div>

            {/* Voice Call Duration Caps (Fortune Telling vs Ounjai) */}
            <div className="mt-2.5 grid grid-cols-2 gap-3">
              <div className="rounded-xl bg-[#0B0712] p-3">
                <div className="text-[11px] text-[#B0A2C6]">
                  เวลาโทรสูงสุด · ดูดวง (นาที)
                </div>
                <div className="mt-2 flex items-center justify-between">
                  <button
                    type="button"
                    disabled={savingSettings || draftMaxMinutes <= 3}
                    onClick={() => setDraftMaxMinutes((v) => Math.max(3, v - 1))}
                    className="flex h-7 w-7 items-center justify-center rounded-lg border border-[#2E2245] bg-[#1E1530] text-sm font-semibold text-[#F5F0FA] disabled:opacity-40"
                  >
                    -
                  </button>
                  <span className="font-display text-base font-semibold text-[#F5F0FA] tabular-nums">
                    {draftMaxMinutes}
                  </span>
                  <button
                    type="button"
                    disabled={savingSettings || draftMaxMinutes >= 15}
                    onClick={() => setDraftMaxMinutes((v) => Math.min(15, v + 1))}
                    className="flex h-7 w-7 items-center justify-center rounded-lg border border-[#2E2245] bg-[#1E1530] text-sm font-semibold text-[#F5F0FA] disabled:opacity-40"
                  >
                    +
                  </button>
                </div>
              </div>

              <div className="rounded-xl bg-[#0B0712] p-3">
                <div className="text-[11px] text-[#9EE3C4]">
                  เวลาโทรสูงสุด · อุ่นใจ (นาที)
                </div>
                <div className="mt-2 flex items-center justify-between">
                  <button
                    type="button"
                    disabled={savingSettings || draftCompanionMaxMinutes <= 3}
                    onClick={() =>
                      setDraftCompanionMaxMinutes((v) => Math.max(3, v - 1))
                    }
                    className="flex h-7 w-7 items-center justify-center rounded-lg border border-[#2E2245] bg-[#1E1530] text-sm font-semibold text-[#F5F0FA] disabled:opacity-40"
                  >
                    -
                  </button>
                  <span className="font-display text-base font-semibold text-[#6EC29C] tabular-nums">
                    {draftCompanionMaxMinutes}
                  </span>
                  <button
                    type="button"
                    disabled={savingSettings || draftCompanionMaxMinutes >= 15}
                    onClick={() =>
                      setDraftCompanionMaxMinutes((v) => Math.min(15, v + 1))
                    }
                    className="flex h-7 w-7 items-center justify-center rounded-lg border border-[#2E2245] bg-[#1E1530] text-sm font-semibold text-[#F5F0FA] disabled:opacity-40"
                  >
                    +
                  </button>
                </div>
                <div className="mt-1 text-[10px] text-[#8E80A8]">
                  แนะนำ 7 นาที/ช่วง (ต่อฟรีได้ +1 ช่วง · ~0.72 บ./นาที)
                </div>
              </div>
            </div>

            {quotaChanged && (
              <button
                type="button"
                disabled={savingSettings}
                onClick={() =>
                  void patchSettings(
                    {
                      daily_session_limit: draftSessionLimit,
                      global_daily_session_limit: draftGlobalLimit,
                      daily_chat_limit: draftChatLimit,
                      max_session_seconds: draftMaxMinutes * 60,
                      companion_max_session_seconds: draftCompanionMaxMinutes * 60
                    },
                    `บันทึกโควตาและเวลาโทร (${draftSessionLimit} รอบ/คน, ดูดวง ${draftMaxMinutes} นาที, อุ่นใจ ${draftCompanionMaxMinutes} นาที) แล้ว`
                  )
                }
                className="mt-3 w-full rounded-xl bg-[#D4AF6A] py-2 text-xs font-semibold text-[#0B0712] transition hover:bg-[#ECD29E] disabled:opacity-50"
              >
                {savingSettings ? "กำลังบันทึก..." : "บันทึกโควตา"}
              </button>
            )}

            {/* Voice Switcher */}
            <div className="mt-4 border-t border-[#2E2245] pt-3.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-[#F5F0FA]">
                  <Volume2 className="h-3.5 w-3.5 text-[#ECD29E]" />
                  <span>เสียงห้องคุยสด (ค่าเริ่มต้น)</span>
                </div>
                <span className="text-[11px] font-medium text-[#ECD29E]">
                  {data?.settings.gemini_voice ?? "Sulafat"}
                </span>
              </div>
              <p className="mt-1 text-[11px] text-[#B0A2C6]">
                แตะเลือกเสียงเพื่อบันทึกและฟังตัวอย่างได้ทันที
                หรือกดปุ่มเล่นเพื่อทดลองฟังก่อน
              </p>
              <p className="mt-0.5 text-[10px] text-[#8E80A8]">
                เสียงเฉพาะตัว: คำออย (ค่าเริ่มต้นด้านบน) · เซีย (Kore) · อุ่นใจ (เลือกด้านล่าง)
              </p>
              <div className="mt-2.5 grid grid-cols-2 gap-2">
                {(data?.voiceOptions ?? FALLBACK_VOICE_OPTIONS).map((v) => {
                  const active =
                    (data?.settings.gemini_voice ?? "Sulafat") === v.id;
                  const isLoadingPreview = previewLoadingVoice === v.id;
                  const isPlayingPreview = previewPlayingVoice === v.id;
                  return (
                    <div
                      key={v.id}
                      className={`flex items-start justify-between gap-2 rounded-xl border px-3 py-2 transition ${
                        active
                          ? "border-[#D4AF6A] bg-[#1E1530] text-[#F5F0FA]"
                          : "border-[#2E2245] bg-[#0B0712] text-[#B0A2C6]"
                      }`}
                    >
                      <button
                        type="button"
                        disabled={savingSettings || !data}
                        onClick={() => {
                          void playVoicePreview(v.id);
                          if (!active) {
                            void patchSettings(
                              { gemini_voice: v.id },
                              `เปลี่ยนเสียงห้องคุยสด (ค่าเริ่มต้น) เป็น ${v.label} แล้ว (มีผลในสายถัดไป)`
                            );
                          }
                        }}
                        className="min-w-0 flex-1 text-left disabled:opacity-50"
                      >
                        <div className="text-xs font-semibold text-[#F5F0FA]">
                          {v.label}
                        </div>
                        <div className="mt-0.5 text-[10px] leading-snug opacity-85">
                          {v.description}
                        </div>
                      </button>
                      <button
                        type="button"
                        aria-label={
                          isPlayingPreview
                            ? `หยุดตัวอย่างเสียง ${v.label}`
                            : `ฟังตัวอย่างเสียง ${v.label}`
                        }
                        disabled={!idToken || isLoadingPreview}
                        onClick={() => void playVoicePreview(v.id, true)}
                        className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border transition disabled:opacity-50 ${
                          isPlayingPreview
                            ? "border-[#D4AF6A] bg-[#D4AF6A] text-[#0B0712]"
                            : "border-[#2E2245] bg-[#140E20] text-[#ECD29E] hover:border-[#D4AF6A]"
                        }`}
                      >
                        {isLoadingPreview ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : isPlayingPreview ? (
                          <Square className="h-3 w-3 fill-current" />
                        ) : (
                          <Play className="h-3.5 w-3.5 fill-current" />
                        )}
                      </button>
                    </div>
                  );
                })}
              </div>

              <div className="mt-3 rounded-xl border border-[#6EC29C]/30 bg-[#0B0712] p-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-[#9EE3C4]">
                    <HeartHandshake className="h-3.5 w-3.5 text-[#6EC29C]" />
                    <span>เสียงอุ่นใจ (มุมพักใจ · โทนนิ่งสม่ำเสมอ)</span>
                  </div>
                  <span className="text-[11px] font-medium text-[#6EC29C]">
                    {data?.settings.companion_voice ?? "Despina"}
                  </span>
                </div>
                <p className="mt-0.5 text-[10px] text-[#B0A2C6]">
                  แนะนำ Despina (นุ่ม ลื่นหู) · ปิด Affective Dialog อัตโนมัติเพื่อลดเสียงแตก/เปลี่ยนตอนคุยนาน
                </p>
                <div className="mt-2 grid grid-cols-3 gap-2">
                  {[
                    { id: "Despina", label: "Despina", desc: "นุ่มนวล (แนะนำ)" },
                    { id: "Sulafat", label: "Sulafat", desc: "อบอุ่น ใสชัด" },
                    { id: "Vindemiatrix", label: "Vindemiatrix", desc: "อ่อนโยนเดิม" }
                  ].map((cv) => {
                    const active =
                      (data?.settings.companion_voice ?? "Despina") === cv.id;
                    const isLoadingPreview = previewLoadingVoice === cv.id;
                    const isPlayingPreview = previewPlayingVoice === cv.id;
                    return (
                      <div
                        key={cv.id}
                        className={`flex items-center justify-between gap-1 rounded-xl border px-2 py-1.5 transition ${
                          active
                            ? "border-[#6EC29C] bg-[#0E221D] text-[#F5F0FA]"
                            : "border-[#2E2245] bg-[#140E20] text-[#B0A2C6]"
                        }`}
                      >
                        <button
                          type="button"
                          disabled={savingSettings || !data}
                          onClick={() => {
                            void playVoicePreview(cv.id);
                            if (!active) {
                              void patchSettings(
                                { companion_voice: cv.id },
                                `เปลี่ยนเสียงอุ่นใจเป็น ${cv.label} แล้ว (มีผลสายถัดไป)`
                              );
                            }
                          }}
                          className="min-w-0 flex-1 text-left disabled:opacity-50"
                        >
                          <div className="truncate text-[11px] font-semibold text-[#F5F0FA]">
                            {cv.label}
                          </div>
                          <div className="truncate text-[9px] opacity-80">
                            {cv.desc}
                          </div>
                        </button>
                        <button
                          type="button"
                          aria-label={`ฟังตัวอย่างเสียง ${cv.label}`}
                          disabled={!idToken || isLoadingPreview}
                          onClick={() => void playVoicePreview(cv.id, true)}
                          className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-md border transition disabled:opacity-50 ${
                            isPlayingPreview
                              ? "border-[#6EC29C] bg-[#6EC29C] text-[#0B0712]"
                              : "border-[#2E2245] bg-[#0B0712] text-[#9EE3C4] hover:border-[#6EC29C]"
                          }`}
                        >
                          {isLoadingPreview ? (
                            <Loader2 className="h-3 w-3 animate-spin" />
                          ) : isPlayingPreview ? (
                            <Square className="h-2.5 w-2.5 fill-current" />
                          ) : (
                            <Play className="h-2.5 w-2.5 fill-current" />
                          )}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="mt-3 flex items-center justify-between gap-3 rounded-xl bg-[#0B0712] p-3">
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-[#F5F0FA]">
                    น้ำเสียงมีอารมณ์ตามบริบท (Affective Dialog)
                  </div>
                  <div className="mt-0.5 text-[11px] text-[#B0A2C6]">
                    {affectiveDialog
                      ? "ปรับน้ำเสียงตามอารมณ์และบริบทในห้องคุยสดทุกห้อง (คำออย · เซีย · อุ่นใจ)"
                      : "โทนเสียงนิ่งสม่ำเสมอ"}
                  </div>
                </div>
                <button
                  type="button"
                  disabled={savingSettings || !data}
                  onClick={() =>
                    void patchSettings(
                      { enable_affective_dialog: !affectiveDialog },
                      !affectiveDialog
                        ? "เปิดโหมดน้ำเสียงมีอารมณ์ตามบริบทแล้ว (มีผลในสายถัดไป)"
                        : "ปิดโหมดน้ำเสียงมีอารมณ์ตามบริบทแล้ว (โทนเสียงนิ่งสม่ำเสมอ)"
                    )
                  }
                  className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-semibold transition disabled:opacity-50 ${
                    affectiveDialog
                      ? "bg-[#6EC29C] text-[#0B0712]"
                      : "border border-[#2E2245] bg-[#1E1530] text-[#B0A2C6]"
                  }`}
                >
                  {affectiveDialog ? "เปิดอยู่" : "ปิดอยู่"}
                </button>
              </div>
            </div>
          </section>

          {/* LINE Retention Control Card */}
          <section className="rounded-2xl border border-[#2E2245] bg-[#140E20] p-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Bell className="h-4 w-4 text-[#ECD29E]" />
                <h2 className="font-display text-base font-semibold text-[#F5F0FA]">
                  ดูแลผู้ใช้อัตโนมัติ (LINE Retention)
                </h2>
              </div>
            </div>

            <div className="mt-3.5 grid grid-cols-3 gap-2">
              <div className="rounded-xl bg-[#0B0712] p-2.5">
                <div className="text-[10px] text-[#B0A2C6]">รับดวงเช้า</div>
                <div className="font-display mt-1 text-lg font-semibold text-[#ECD29E] tabular-nums">
                  {data?.retention?.dailySubscribers ?? 0}
                </div>
              </div>
              <div className="rounded-xl bg-[#0B0712] p-2.5">
                <div className="text-[10px] text-[#B0A2C6]">ทักถามไถ่เดือนนี้</div>
                <div className="font-display mt-1 text-lg font-semibold text-[#F5F0FA] tabular-nums">
                  {data?.retention?.followupsSentMonth ?? 0}
                </div>
              </div>
              <div className="rounded-xl bg-[#0B0712] p-2.5">
                <div className="text-[10px] text-[#B0A2C6]">พักทัก (เงียบ 2 ครั้ง)</div>
                <div className="font-display mt-1 text-lg font-semibold text-[#B8A3E3] tabular-nums">
                  {data?.retention?.pausedByTwoStrike ?? 0}
                </div>
              </div>
            </div>

            <div className="mt-3 space-y-2.5">
              {retentionToggles.map((item) => (
                <div
                  key={item.key}
                  className="flex items-center justify-between gap-3 rounded-xl bg-[#0B0712] p-3"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-[#F5F0FA]">
                      {item.title}
                    </div>
                    <div className="mt-0.5 text-[11px] text-[#B0A2C6]">
                      {item.subtitle}
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={savingSettings || !data}
                    onClick={() =>
                      void patchSettings(
                        item.enabled ? item.patchOff : item.patchOn,
                        item.enabled ? item.msgOff : item.msgOn
                      )
                    }
                    className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-semibold transition disabled:opacity-50 ${
                      item.enabled
                        ? "bg-[#6EC29C] text-[#0B0712]"
                        : "border border-[#2E2245] bg-[#1E1530] text-[#B0A2C6]"
                    }`}
                  >
                    {item.enabled ? "เปิดอยู่" : "ปิดอยู่"}
                  </button>
                </div>
              ))}
            </div>

            <button
              type="button"
              disabled={testingDaily || !data}
              onClick={() => void handleTestDailyPush()}
              className="mt-3.5 flex w-full items-center justify-center gap-2 rounded-xl border border-[#433263] bg-[#1E1530] py-2.5 text-xs font-semibold text-[#ECD29E] transition hover:border-[#D4AF6A] disabled:opacity-50"
            >
              <Send className="h-3.5 w-3.5" />
              <span>
                {testingDaily
                  ? "กำลังส่งเข้า LINE..."
                  : "ทดสอบส่งการ์ดดวงเช้าเข้า LINE ฉัน"}
              </span>
            </button>
          </section>

          {/* Feedback Analytics Card */}
          <section className="rounded-2xl border border-[#2E2245] bg-[#140E20] p-4">
            <div className="flex items-center gap-2">
              <Heart className="h-4 w-4 text-[#ECD29E]" />
              <h2 className="font-display text-base font-semibold text-[#F5F0FA]">
                เสียงสะท้อนผู้ใช้ (Feedback)
              </h2>
            </div>

            {(() => {
              const fb = data?.feedback;
              const totalImm = fb?.totalImmediate ?? 0;
              const posPct =
                totalImm > 0
                  ? Math.round(((fb?.immediatePositive ?? 0) / totalImm) * 100)
                  : 0;
              const totalFu = fb?.totalFollowup ?? 0;
              const accPct =
                totalFu > 0
                  ? Math.round(((fb?.followupAccurate ?? 0) / totalFu) * 100)
                  : 0;

              return (
                <>
                  <div className="mt-3.5 grid grid-cols-3 gap-2">
                    <div className="rounded-xl bg-[#0B0712] p-2.5">
                      <div className="text-[10px] text-[#B0A2C6]">ตรงใจทันที</div>
                      <div className="font-display mt-1 text-lg font-semibold text-[#6EC29C] tabular-nums">
                        {totalImm > 0 ? `${posPct}%` : "-"}
                      </div>
                      <div className="mt-0.5 text-[10px] text-[#B0A2C6] tabular-nums">
                        {fb?.immediatePositive ?? 0}/{totalImm} รอบ
                      </div>
                    </div>
                    <div className="rounded-xl bg-[#0B0712] p-2.5">
                      <div className="text-[10px] text-[#B0A2C6]">แม่นย้อนหลัง 5 วัน</div>
                      <div className="font-display mt-1 text-lg font-semibold text-[#ECD29E] tabular-nums">
                        {totalFu > 0 ? `${accPct}%` : "-"}
                      </div>
                      <div className="mt-0.5 text-[10px] text-[#B0A2C6] tabular-nums">
                        {fb?.followupAccurate ?? 0}/{totalFu} รอบ
                      </div>
                    </div>
                    <div className="rounded-xl bg-[#0B0712] p-2.5">
                      <div className="text-[10px] text-[#B0A2C6]">เสียง / พิมพ์ / มือ / พักใจ</div>
                      <div className="font-display mt-1 text-xs font-semibold text-[#F5F0FA] tabular-nums">
                        {fb?.voicePositive ?? 0}/{fb?.voiceTotal ?? 0} ·{" "}
                        {fb?.textPositive ?? 0}/{fb?.textTotal ?? 0} ·{" "}
                        {fb?.palmPositive ?? 0}/{fb?.palmTotal ?? 0} ·{" "}
                        {fb?.companionPositive ?? 0}/{fb?.companionTotal ?? 0}
                      </div>
                      <div className="mt-0.5 text-[10px] text-[#B0A2C6]">
                        ผลตอบรับแยกโหมด
                      </div>
                    </div>
                  </div>

                  {fb && fb.topTags.length > 0 && (
                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {fb.topTags.map((t) => (
                        <span
                          key={t.tag}
                          className="rounded-full border border-[#2E2245] bg-[#0B0712] px-2.5 py-1 text-[10px] text-[#D9CFE8] tabular-nums"
                        >
                          {t.tag} ({t.count})
                        </span>
                      ))}
                    </div>
                  )}

                  {fb && fb.recentItems.length > 0 ? (
                    <div className="mt-3 space-y-2">
                      {fb.recentItems.slice(0, 6).map((item) => (
                        <div
                          key={item.id}
                          className="rounded-xl bg-[#0B0712] p-2.5 text-xs"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="truncate font-semibold text-[#F5F0FA]">
                              {item.userName}
                            </span>
                            <div className="flex shrink-0 items-center gap-1.5 text-[10px]">
                              <span
                                className={`rounded-full px-2 py-0.5 ${
                                  item.mode === "companion"
                                    ? "bg-[#10221C] text-[#9EE3C4]"
                                    : "bg-[#1E1530] text-[#B0A2C6]"
                                }`}
                              >
                                {item.phase === "followup"
                                  ? "เช็ก 5 วัน"
                                  : item.mode === "companion"
                                    ? "มุมพักใจ"
                                    : item.mode === "palm"
                                      ? "ดูลายมือ"
                                      : item.mode === "text"
                                        ? "พิมพ์ถาม"
                                        : "คุยเสียง"}
                              </span>
                              <span
                                className={`rounded-full px-2 py-0.5 font-medium ${
                                  item.sentiment === "positive"
                                    ? "bg-[#6EC29C]/15 text-[#6EC29C]"
                                    : item.sentiment === "neutral"
                                      ? "bg-[#D4AF6A]/15 text-[#ECD29E]"
                                      : "bg-[#E07A85]/15 text-[#E07A85]"
                                }`}
                              >
                                {item.sentiment === "positive"
                                  ? item.phase === "followup"
                                    ? "ตรงตามคำทำนาย"
                                    : item.mode === "companion"
                                      ? "สบายใจขึ้น"
                                      : "ตรงใจ"
                                  : item.sentiment === "neutral"
                                    ? item.phase === "followup"
                                      ? "รอดูผล"
                                      : item.mode === "companion"
                                        ? "พอใช้ได้"
                                        : "กลางๆ"
                                    : item.mode === "companion"
                                      ? "ยังไม่ค่อยช่วย"
                                      : "ยังไม่ตรง"}
                              </span>
                            </div>
                          </div>
                          {item.reasonTags.length > 0 && (
                            <div className="mt-1 text-[11px] text-[#ECD29E]">
                              {item.reasonTags.join(" · ")}
                            </div>
                          )}
                          {item.comment && (
                            <p className="mt-1 text-[11px] leading-relaxed text-[#D9CFE8]">
                              "{item.comment}"
                            </p>
                          )}
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="mt-3 text-center text-[11px] text-[#B0A2C6]">
                      ยังไม่มีเสียงสะท้อนจากผู้ใช้
                    </p>
                  )}
                </>
              );
            })()}
          </section>

          {/* Persistent Palm Storage (PDPA 30-day Retention) */}
          <section className="rounded-2xl border border-[#2E2245] bg-[#140E20] p-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <HardDrive className="h-4 w-4 text-[#ECD29E]" />
                <h2 className="font-display text-base font-semibold text-[#F5F0FA]">
                  พื้นที่เก็บรูปลายมือ (PDPA{" "}
                  {data?.palmStorage?.retentionDays ?? 30} วัน)
                </h2>
              </div>
              <span className="rounded-full border border-[#433263] bg-[#1E1530] px-2.5 py-0.5 text-[10px] font-medium text-[#D9CFE8] tabular-nums">
                สะสม: ลายมือ {data?.stats.palmSessionsTotal ?? 0} · ไพ่ทาโร่{" "}
                {data?.stats.tarotSessionsTotal ?? 0}
              </span>
            </div>

            <div className="mt-3 grid grid-cols-2 gap-2.5">
              <div className="rounded-xl bg-[#0B0712] p-3">
                <div className="text-[11px] text-[#B0A2C6]">ไฟล์รูปที่เก็บอยู่</div>
                <div className="font-display mt-1 text-lg font-semibold text-[#F5F0FA] tabular-nums">
                  {data?.palmStorage?.fileCount ?? 0}{" "}
                  <span className="text-xs font-normal text-[#B0A2C6]">ไฟล์</span>
                </div>
              </div>
              <div className="rounded-xl bg-[#0B0712] p-3">
                <div className="text-[11px] text-[#B0A2C6]">ขนาดรวม</div>
                <div className="font-display mt-1 text-lg font-semibold text-[#ECD29E] tabular-nums">
                  {formatBytes(data?.palmStorage?.totalBytes ?? 0)}
                </div>
              </div>
            </div>

            <button
              type="button"
              disabled={cleaningPalmStorage || !data}
              onClick={() => void handleCleanupPalmImages()}
              className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl border border-[#433263] bg-[#1E1530] py-2.5 text-xs font-semibold text-[#ECD29E] transition hover:border-[#D4AF6A] disabled:opacity-50"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>
                {cleaningPalmStorage
                  ? "กำลังล้างรูปที่หมดอายุ..."
                  : `ล้างรูปหมดอายุ (>${data?.palmStorage?.retentionDays ?? 30} วัน)`}
              </span>
            </button>
          </section>
        </div>
      )}

      {/* User Memory Inspector Modal */}
      {memoryInspectorUser && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 p-3 sm:items-center"
          role="dialog"
          aria-modal="true"
        >
          <div className="max-h-[88vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-[#433263] bg-[#140E20] p-4 text-left shadow-2xl">
            <div className="flex items-start justify-between gap-2 border-b border-[#2E2245] pb-3">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <Brain className="h-4 w-4 shrink-0 text-[#ECD29E]" />
                  <h3 className="truncate font-display text-base font-semibold text-[#F5F0FA]">
                    ความจำของ{" "}
                    {memoryDetail?.displayName ||
                      memoryDetail?.nickname ||
                      memoryInspectorUser.display_name ||
                      memoryInspectorUser.nickname ||
                      `...${memoryInspectorUser.line_user_id.slice(-6)}`}
                  </h3>
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-[#B0A2C6] tabular-nums">
                  <span>
                    ขนาด {memoryDetail?.renderedChars ?? memoryInspectorUser.memory_chars ?? 0}/1200
                  </span>
                  <span>·</span>
                  <span>v{memoryDetail?.memoryVersion ?? memoryInspectorUser.memory_version ?? 0}</span>
                  <span>·</span>
                  <span>
                    ค้าง {memoryDetail?.sessionsSinceCompaction ?? memoryInspectorUser.sessions_since_compaction ?? 0} รอบ
                  </span>
                </div>
              </div>
              <button
                type="button"
                aria-label="ปิดหน้าต่างดูความจำ"
                onClick={() => {
                  setMemoryInspectorUser(null);
                  setMemoryDetail(null);
                }}
                className="rounded-lg border border-[#2E2245] bg-[#1E1530] p-1.5 text-[#B0A2C6] hover:text-[#F5F0FA]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {loadingMemoryDetail ? (
              <div className="flex items-center justify-center gap-2 py-8 text-xs text-[#B0A2C6]">
                <Loader2 className="h-4 w-4 animate-spin text-[#ECD29E]" />
                <span>กำลังโหลดข้อมูลความจำ...</span>
              </div>
            ) : memoryDetail ? (
              <div className="mt-3.5 space-y-3 text-xs">
                {memoryDetail.memoryOptOut && (
                  <div className="rounded-xl border border-[#E07A85]/45 bg-[#27131D] px-3 py-2 text-[#E07A85]">
                    ผู้ใช้ปิดการบันทึกความจำส่วนตัว (Opt-out)
                  </div>
                )}

                <div className="rounded-xl bg-[#0B0712] p-3">
                  <div className="font-semibold text-[#ECD29E]">Core Profile</div>
                  {Object.keys(memoryDetail.state.coreProfile).length === 0 ? (
                    <p className="mt-1 text-[#B0A2C6]">ยังไม่มีข้อมูลพื้นฐาน</p>
                  ) : (
                    <div className="mt-1.5 flex flex-wrap gap-1.5">
                      {Object.entries(memoryDetail.state.coreProfile).map(([k, v]) => (
                        <span
                          key={k}
                          className="rounded-lg border border-[#2E2245] bg-[#140E20] px-2.5 py-1 text-[#F5F0FA]"
                        >
                          <span className="font-semibold text-[#ECD29E]">
                            {MEMORY_KEY_LABEL[k] ?? k}:{" "}
                          </span>
                          {v}
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                <div className="rounded-xl bg-[#0B0712] p-3">
                  <div className="font-semibold text-[#ECD29E]">Active Topics</div>
                  {memoryDetail.state.activeTopics.length === 0 ? (
                    <p className="mt-1 text-[#B0A2C6]">ยังไม่มีเรื่องที่กำลังติดตาม</p>
                  ) : (
                    <ul className="mt-1.5 space-y-1.5">
                      {memoryDetail.state.activeTopics.map((topic) => (
                        <li
                          key={topic.key}
                          className="rounded-lg border border-[#2E2245] bg-[#140E20] px-2.5 py-1.5 text-[#F5F0FA]"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold text-[#ECD29E]">
                              {MEMORY_KEY_LABEL[topic.key] ?? topic.key}
                            </span>
                            <span className="text-[10px] text-[#B8A3E3] tabular-nums">
                              {topic.updatedAt}
                            </span>
                          </div>
                          <p className="mt-0.5 text-[#D9CFE8]">{topic.summary}</p>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <div className="rounded-xl bg-[#0B0712] p-3">
                  <div className="font-semibold text-[#ECD29E]">Upcoming Events</div>
                  {!memoryDetail.state.upcomingEvents?.length ? (
                    <p className="mt-1 text-[#B0A2C6]">ยังไม่มีวันนัดสำคัญ</p>
                  ) : (
                    <ul className="mt-1.5 space-y-1.5">
                      {memoryDetail.state.upcomingEvents.map((ev) => (
                        <li
                          key={ev.id}
                          className="rounded-lg border border-[#2E2245] bg-[#140E20] px-2.5 py-1.5 text-[#D9CFE8]"
                        >
                          <span className="font-semibold text-[#ECD29E]">{ev.eventDate}: </span>
                          {ev.title}
                          {ev.note ? ` (${ev.note})` : ""}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <div className="rounded-xl bg-[#0B0712] p-3">
                  <div className="font-semibold text-[#ECD29E]">Key People</div>
                  {!memoryDetail.state.keyPeople?.length ? (
                    <p className="mt-1 text-[#B0A2C6]">ยังไม่มีข้อมูลคนสำคัญ</p>
                  ) : (
                    <ul className="mt-1.5 space-y-1.5">
                      {memoryDetail.state.keyPeople.map((p) => (
                        <li
                          key={p.name}
                          className="rounded-lg border border-[#2E2245] bg-[#140E20] px-2.5 py-1.5 text-[#D9CFE8]"
                        >
                          <span className="font-semibold text-[#ECD29E]">
                            {p.name} ({p.relation})
                          </span>
                          {p.note ? `: ${p.note}` : ""}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <div className="rounded-xl bg-[#0B0712] p-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-[#ECD29E]">Open Predictions</span>
                    {memoryDetail.state.predictionStats && (
                      <span className="text-[10px] text-[#6EC29C]">
                        ตรง/ใกล้เคียง{" "}
                        {memoryDetail.state.predictionStats.hits +
                          memoryDetail.state.predictionStats.partials}
                        /{memoryDetail.state.predictionStats.totalChecked}
                      </span>
                    )}
                  </div>
                  {!memoryDetail.state.openPredictions?.length ? (
                    <p className="mt-1 text-[#B0A2C6]">ยังไม่มีคำทำนายรอตรวจผล</p>
                  ) : (
                    <ul className="mt-1.5 space-y-1.5">
                      {memoryDetail.state.openPredictions.map((pred) => (
                        <li
                          key={pred.id}
                          className="rounded-lg border border-[#2E2245] bg-[#140E20] px-2.5 py-1.5 text-[#D9CFE8]"
                        >
                          <span className="font-semibold text-[#ECD29E]">
                            [{pred.discipline} · {pred.date}]{" "}
                          </span>
                          {pred.summary}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <div className="rounded-xl bg-[#0B0712] p-3">
                  <div className="font-semibold text-[#ECD29E]">Life Chapters</div>
                  {memoryDetail.state.lifeChapters.length === 0 ? (
                    <p className="mt-1 text-[#B0A2C6]">ยังไม่มีบันทึกบทชีวิตที่ผ่านมา</p>
                  ) : (
                    <ul className="mt-1.5 space-y-1.5">
                      {memoryDetail.state.lifeChapters.map((ch, idx) => (
                        <li
                          key={`${ch.period}-${idx}`}
                          className="rounded-lg border border-[#2E2245] bg-[#140E20] px-2.5 py-1.5 text-[#D9CFE8]"
                        >
                          <span className="font-semibold text-[#ECD29E]">{ch.period}: </span>
                          {ch.summary}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <div className="rounded-xl bg-[#0B0712] p-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-[#ECD29E]">Style Preferences</span>
                    {memoryDetail.state.stylePreferences.source && (
                      <span className="rounded-full bg-[#1E1530] px-2 py-0.5 text-[10px] text-[#D9CFE8]">
                        {memoryDetail.state.stylePreferences.source === "auto"
                          ? "Auto-learned"
                          : "User-set"}
                        {typeof memoryDetail.state.stylePreferences.confidence === "number"
                          ? ` (${Math.round(memoryDetail.state.stylePreferences.confidence * 100)}%)`
                          : ""}
                      </span>
                    )}
                  </div>
                  {!memoryDetail.state.stylePreferences.tone &&
                  !memoryDetail.state.stylePreferences.detailLevel &&
                  !memoryDetail.state.stylePreferences.focusBias &&
                  !memoryDetail.state.stylePreferences.avoidNotes ? (
                    <p className="mt-1 text-[#B0A2C6]">ยังไม่มีสไตล์ที่บันทึกไว้</p>
                  ) : (
                    <div className="mt-1.5 space-y-1 text-[#D9CFE8]">
                      {memoryDetail.state.stylePreferences.tone && (
                        <div>
                          น้ำเสียง:{" "}
                          <span className="text-[#F5F0FA]">
                            {STYLE_TONE_LABEL[memoryDetail.state.stylePreferences.tone] ??
                              memoryDetail.state.stylePreferences.tone}
                          </span>
                        </div>
                      )}
                      {memoryDetail.state.stylePreferences.detailLevel && (
                        <div>
                          ความละเอียด:{" "}
                          <span className="text-[#F5F0FA]">
                            {STYLE_DETAIL_LABEL[
                              memoryDetail.state.stylePreferences.detailLevel
                            ] ?? memoryDetail.state.stylePreferences.detailLevel}
                          </span>
                        </div>
                      )}
                      {memoryDetail.state.stylePreferences.focusBias && (
                        <div>แนวที่ชอบ: {memoryDetail.state.stylePreferences.focusBias}</div>
                      )}
                      {memoryDetail.state.stylePreferences.avoidNotes && (
                        <div>ควรเลี่ยง: {memoryDetail.state.stylePreferences.avoidNotes}</div>
                      )}
                    </div>
                  )}
                </div>

                <div className="flex items-center justify-between gap-2 pt-1 text-[11px] text-[#B0A2C6]">
                  <span>
                    ย่อยล่าสุด: {formatThaiDateTimeShort(memoryDetail.lastCompactedAt)}
                  </span>
                  <button
                    type="button"
                    disabled={compactingSingleUser || memoryDetail.memoryOptOut}
                    onClick={() => void handleCompactSingleUserMemory()}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#D4AF6A] px-3.5 py-2 text-xs font-semibold text-[#0B0712] transition hover:bg-[#ECD29E] disabled:opacity-50"
                  >
                    {compactingSingleUser ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Sparkles className="h-3.5 w-3.5" />
                    )}
                    <span>
                      {compactingSingleUser ? "กำลังย่อย..." : "ย่อยความจำคนนี้ทันที"}
                    </span>
                  </button>
                </div>
              </div>
            ) : null}
          </div>
        </div>
      )}
    </div>
  );
}
