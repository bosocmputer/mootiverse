import {
  AlertTriangle,
  ArrowDown,
  ArrowLeft,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Clock,
  Copy,
  ExternalLink,
  Hand,
  HeartHandshake,
  History,
  LogIn,
  MessageCircle,
  MessageSquare,
  Moon,
  Phone,
  PhoneOff,
  Radio,
  Shield,
  Sparkles,
  Volume2,
  VolumeX,
  XCircle
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { AdminPanel } from "./components/AdminPanel";
import { CompanionChatMode } from "./components/CompanionChatMode";
import { HistoryPanel } from "./components/HistoryPanel";
import { HoldToSpeakButton } from "./components/HoldToSpeakButton";
import { InCallPalmBoard } from "./components/InCallPalmBoard";
import { MysticLoadingOverlay } from "./components/MysticLoadingOverlay";
import { PalmReaderMode } from "./components/PalmReaderMode";
import { ProfileOnboardingModal } from "./components/ProfileOnboardingModal";
import { SessionFeedbackCard } from "./components/SessionFeedbackCard";
import { InlineShareCard } from "./components/ShareCardModal";
import { TalkingAvatar } from "./components/TalkingAvatar";
import { TarotBoard } from "./components/TarotBoard";
import { TextTarotMode } from "./components/TextTarotMode";
import { getEffectiveLiffSearchParams, useLiffEnv } from "./hooks/useLiffEnv";
import { useVoiceRoom } from "./hooks/useVoiceRoom";
import { flushLineSummary } from "./lib/session-summary";
import type { ShareCardData } from "./lib/share-card-canvas";
import {
  FORTUNE_TELLERS,
  type FortuneTellerId,
  getFortuneTeller
} from "./lib/tellers";

const LINE_OA_ID = "@277latva";
const LINE_OA_ADD_URL = "https://line.me/R/ti/p/@277latva";
const OUNJAI_TOPIC_CHIPS = [
  "งาน / การเงิน",
  "ความรัก / คนเก่า",
  "ครอบครัว / คนใกล้ตัว",
  "คิดมาก / หมดไฟ"
] as const;

interface LastDisciplineReading {
  sessionId: string;
  discipline: string;
  createdAt: string;
  formattedDateTh: string;
  daysAgo: number;
  headline: string;
  caution: string | null;
  handSide?: "right" | "left" | null;
}

interface MemoryMomentData {
  kind: "event" | "topic" | "person" | "style";
  topicKey?: string;
  summary: string;
  provenance: string;
  styleLabel?: string | null;
  counts: {
    topics: number;
    people: number;
    events: number;
  };
}

interface MeStatus {
  isAdmin: boolean;
  isBetaAllowed: boolean;
  user?: {
    nickname: string | null;
    birth_date: string | null;
    astrology?: {
      zodiacTh?: string;
      label?: string;
    } | null;
  };
  quota: {
    used: number;
    limit: number;
    remaining: number;
    exhausted: boolean;
  };
  globalQuota?: {
    used: number;
    limit: number;
    exhausted: boolean;
  };
  lastReadings?: {
    palmistry: LastDisciplineReading | null;
    tarot: LastDisciplineReading | null;
    byDiscipline?: Record<string, LastDisciplineReading>;
  };
  memoryOptOut?: boolean;
  memoryMoment?: MemoryMomentData | null;
}

function formatDaysAgoTh(daysAgo: number): string {
  if (daysAgo <= 0) return "วันนี้";
  if (daysAgo === 1) return "เมื่อวาน";
  return `${daysAgo} วันที่แล้ว`;
}

function formatDuration(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

export function App() {
  const liffEnv = useLiffEnv();
  const [selectedTellerId, setSelectedTellerId] = useState<FortuneTellerId>(() => {
    const params = getEffectiveLiffSearchParams();
    const tellerParam = params.get("teller");
    const modeParam = params.get("mode");
    if (modeParam === "silent" || modeParam === "palm" || tellerParam === "pan") {
      return "pan";
    }
    if (modeParam === "text" || tellerParam === "seer") {
      return "seer";
    }
    if (modeParam === "companion" || tellerParam === "ounjai") {
      return "ounjai";
    }
    try {
      const saved = window.localStorage.getItem("mootiverse_teller_id");
      if (saved === "seer" || saved === "ounjai") return saved;
      return "pan";
    } catch {
      return "pan";
    }
  });
  const activeTeller = getFortuneTeller(selectedTellerId);

  const handleSelectTeller = useCallback((id: FortuneTellerId) => {
    setSelectedTellerId(id);
    setPortraitBroken(false);
    try {
      window.localStorage.setItem("mootiverse_teller_id", id);
    } catch {
      // Ignore storage failures in restricted webviews
    }
  }, []);

  const room = useVoiceRoom({
    idToken: liffEnv.idToken,
    initialTopic: liffEnv.initialTopic,
    fortuneTellerId: activeTeller.id,
    onAuthExpired: liffEnv.refreshAuth
  });

  const [logsOpen, setLogsOpen] = useState(false);
  const [portraitBroken, setPortraitBroken] = useState(false);
  const [meStatus, setMeStatus] = useState<MeStatus | null>(null);
  const [resolvingMemoryMoment, setResolvingMemoryMoment] = useState(false);
  const [copiedLineId, setCopiedLineId] = useState(false);
  const handleCopyLineId = useCallback(async () => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(LINE_OA_ID);
      } else {
        const ta = document.createElement("textarea");
        ta.value = LINE_OA_ID;
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.select();
        document.execCommand("copy");
        document.body.removeChild(ta);
      }
      setCopiedLineId(true);
      window.setTimeout(() => setCopiedLineId(false), 2500);
    } catch {
      // Ignore clipboard failures in restricted webviews
    }
  }, []);
  const isAdmin = meStatus?.isAdmin ?? false;
  const [roomMode, setRoomMode] = useState<"voice" | "text" | "palm" | "companion">(() => {
    const params = getEffectiveLiffSearchParams();
    const modeParam = params.get("mode");
    if (modeParam === "palm") return "palm";
    if (modeParam === "text") return "text";
    if (modeParam === "companion") return "companion";
    return "voice";
  });
  const [preferSilentMode] = useState(
    () => getEffectiveLiffSearchParams().get("mode") === "silent"
  );
  const [hasPickedTeller, setHasPickedTeller] = useState(() => {
    const params = getEffectiveLiffSearchParams();
    const t = params.get("teller");
    const m = params.get("mode");
    return (
      t === "pan" ||
      t === "seer" ||
      t === "ounjai" ||
      m === "text" ||
      m === "palm" ||
      m === "companion"
    );
  });
  const [textSessionActive, setTextSessionActive] = useState(false);
  const [palmSessionActive, setPalmSessionActive] = useState(false);
  const [companionSessionActive, setCompanionSessionActive] = useState(false);
  const [enteringLineCompanion, setEnteringLineCompanion] = useState(false);
  const [ounjaiSelectedTopic, setOunjaiSelectedTopic] = useState<string>("");

  const handleEnterLineCompanionChat = useCallback(async () => {
    if (liffEnv.isInClient && liffEnv.idToken) {
      setEnteringLineCompanion(true);
      try {
        await Promise.race([
          fetch("/api/sessions/companion/enter-line", {
            method: "POST",
            headers: {
              Authorization: `Bearer ${liffEnv.idToken}`,
              "Content-Type": "application/json"
            },
            keepalive: true
          }).catch(() => null),
          new Promise((resolve) => setTimeout(resolve, 1200))
        ]);
      } finally {
        setEnteringLineCompanion(false);
      }
      liffEnv.closeWindow();
      return;
    }
    setRoomMode("companion");
  }, [liffEnv]);
  const [lastPalmShareData, setLastPalmShareData] = useState<ShareCardData | null>(null);
  const [initialShareDaily, setInitialShareDaily] = useState(() => {
    const params = getEffectiveLiffSearchParams();
    return params.get("share") === "daily";
  });
  const [activeTab, setActiveTab] = useState<"room" | "history" | "admin">(() => {
    const params = getEffectiveLiffSearchParams();
    if (params.get("tab") === "history" || params.get("share") === "daily") {
      return "history";
    }
    return "room";
  });

  const refreshMeStatus = useCallback(() => {
    const token = liffEnv.idToken;
    if (!token) {
      setMeStatus(null);
      return;
    }
    fetch("/api/sessions/me", {
      headers: { Authorization: `Bearer ${token}` }
    })
      .then((res) => {
        if (res.status === 401) {
          liffEnv.refreshAuth();
          return null;
        }
        return res.ok ? res.json() : null;
      })
      .then((data: Partial<MeStatus> | null) => {
        if (!data) return;
        const normalized: MeStatus = {
          isAdmin: Boolean(data.isAdmin),
          isBetaAllowed: data.isBetaAllowed !== false,
          user: data.user,
          quota: data.quota ?? { used: 0, limit: 2, remaining: 2, exhausted: false },
          globalQuota: data.globalQuota,
          lastReadings: data.lastReadings,
          memoryOptOut: Boolean(data.memoryOptOut),
          memoryMoment: data.memoryMoment ?? null
        };
        setMeStatus(normalized);
        const requestedTab = getEffectiveLiffSearchParams().get("tab");
        if (normalized.isAdmin && requestedTab === "admin") {
          setActiveTab("admin");
        }
      })
      .catch(() => {});
  }, [liffEnv.idToken, liffEnv.refreshAuth]);

  useEffect(() => {
    refreshMeStatus();
  }, [refreshMeStatus]);

  useEffect(() => {
    if (activeTab === "room" && room.status === "idle") {
      refreshMeStatus();
    }
  }, [activeTab, refreshMeStatus, room.status]);

  const handleResolveMemoryMoment = useCallback(async () => {
    const topicKey = meStatus?.memoryMoment?.topicKey;
    const token = liffEnv.idToken;
    if (!topicKey || !token || resolvingMemoryMoment) return;
    setResolvingMemoryMoment(true);
    try {
      const res = await fetch("/api/sessions/memory/resolve-topic", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({ key: topicKey })
      });
      if (res.ok) {
        refreshMeStatus();
      }
    } catch {
      // Ignore transient network errors
    } finally {
      setResolvingMemoryMoment(false);
    }
  }, [liffEnv.idToken, meStatus?.memoryMoment?.topicKey, refreshMeStatus, resolvingMemoryMoment]);

  useEffect(() => {
    const sid = room.lastEndedSessionId;
    const token = liffEnv.idToken;
    if (!sid || !token) return;

    const handleLeave = () => {
      void flushLineSummary(sid, token, { keepalive: true });
    };
    const handleVisibility = () => {
      if (document.visibilityState === "hidden") {
        handleLeave();
      }
    };

    window.addEventListener("pagehide", handleLeave);
    document.addEventListener("visibilitychange", handleVisibility);
    return () => {
      window.removeEventListener("pagehide", handleLeave);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, [liffEnv.idToken, room.lastEndedSessionId]);

  const isDebugMode =
    getEffectiveLiffSearchParams().get("debug") === "1";

  const [volumePopoverOpen, setVolumePopoverOpen] = useState(false);
  const [userScrolledUp, setUserScrolledUp] = useState(false);
  const voiceScrollRef = useRef<HTMLDivElement | null>(null);
  const isPinnedToBottomRef = useRef(true);
  const wasRevealedRef = useRef(false);
  const wasPalmRevealedRef = useRef(false);
  const lastNonZeroVolumeRef = useRef(0.72);
  const lastTranscriptText =
    room.transcripts[room.transcripts.length - 1]?.text ?? "";

  const handleVoiceScroll = useCallback(() => {
    const el = voiceScrollRef.current;
    if (!el) return;
    const distFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    const nearBottom = distFromBottom < 72;
    isPinnedToBottomRef.current = nearBottom;
    setUserScrolledUp(!nearBottom);
  }, []);

  const jumpToLatest = useCallback(() => {
    const el = voiceScrollRef.current;
    isPinnedToBottomRef.current = true;
    setUserScrolledUp(false);
    if (el) {
      el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
    }
  }, []);

  useEffect(() => {
    if (room.status !== "connected") {
      setVolumePopoverOpen(false);
    }
    if (room.status === "connecting" || room.status === "idle") {
      isPinnedToBottomRef.current = true;
      setUserScrolledUp(false);
    }
  }, [room.status]);

  useEffect(() => {
    const hasRevealed = Boolean(room.revealedCards && room.revealedCards.length > 0);
    if (hasRevealed && !wasRevealedRef.current) {
      isPinnedToBottomRef.current = false;
      setUserScrolledUp(false);
      if (voiceScrollRef.current) {
        voiceScrollRef.current.scrollTop = 0;
      }
    }
    wasRevealedRef.current = hasRevealed;
  }, [room.revealedCards]);

  useEffect(() => {
    const hasPalm = Boolean(room.inCallPalmResult);
    if (hasPalm && !wasPalmRevealedRef.current) {
      isPinnedToBottomRef.current = false;
      setUserScrolledUp(false);
      if (voiceScrollRef.current) {
        voiceScrollRef.current.scrollTop = 0;
      }
    }
    wasPalmRevealedRef.current = hasPalm;
  }, [room.inCallPalmResult]);

  useEffect(() => {
    if (room.transcripts.length === 0) return;
    const el = voiceScrollRef.current;
    if (!el) return;
    if (isPinnedToBottomRef.current) {
      el.scrollTop = el.scrollHeight;
    } else if (el.scrollHeight > el.clientHeight + 24) {
      setUserScrolledUp(true);
    }
  }, [room.transcripts.length, lastTranscriptText]);

  const isVoiceCallActive =
    activeTab === "room" && roomMode === "voice" && room.status !== "idle";

  const isBusy =
    room.status === "connecting" ||
    room.status === "connected" ||
    textSessionActive ||
    palmSessionActive ||
    companionSessionActive;
  const needsLineLogin =
    liffEnv.liffIdConfigured && liffEnv.ready && !liffEnv.isLoggedIn;
  const blockedReason = !meStatus
    ? null
    : !meStatus.isBetaAllowed
      ? "ห้องสนทนาเปิดรับเฉพาะสมาชิกที่ได้รับเชิญ กรุณาแจ้งทีมงานเปิดสิทธิ์ให้ก่อนนะคะ"
      : meStatus.quota.exhausted
        ? activeTeller.discipline === "companion"
          ? `วันนี้คุยผ่านสายเสียงครบ ${meStatus.quota.used}/${meStatus.quota.limit} รอบแล้วนะคะ แต่ยังพิมพ์คุยกับอุ่นใจในแชต LINE ได้ฟรีตลอดค่ะ`
          : `วันนี้คุณดูดวงครบ ${meStatus.quota.used}/${meStatus.quota.limit} รอบแล้วนะคะ เพื่อให้พลังงานและคำทำนายแม่นยำ พรุ่งนี้ค่อยมาดูใหม่ หรือพิมพ์คุยกับอุ่นใจในแชต LINE ได้ต่อเลยค่ะ`
        : meStatus.globalQuota?.exhausted
          ? activeTeller.discipline === "companion"
            ? "วันนี้สายเสียงเต็มโควตาแล้วนะคะ แต่ยังพิมพ์คุยกับอุ่นใจในแชต LINE ได้ฟรีตลอดค่ะ"
            : `วันนี้ห้องดูดวงเปิดให้บริการครบโควตาทั้งระบบ (${meStatus.globalQuota.limit} รอบ/วัน) แล้วนะคะ พรุ่งนี้ค่อยกลับมาดูดวงใหม่ หรือพิมพ์คุยกับอุ่นใจในแชต LINE ได้ต่อเลยค่ะ`
          : null;
  const showIosFallback =
    room.errorInfo?.kind === "mic_permission" ||
    room.errorInfo?.kind === "insecure" ||
    (liffEnv.isInClient && liffEnv.os === "ios" && room.status === "error");

  const isTarotOrPalmBoardActive =
    room.cardDrawRequest !== null ||
    (room.revealedCards !== null && room.revealedCards.length > 0) ||
    room.palmScanRequest !== null ||
    room.inCallPalmResult !== null;

  const statusText = (() => {
    if (room.status === "connecting") {
      return "กำลังเชื่อมต่อห้องสนทนา...";
    }
    if (room.status === "error") {
      return "เชื่อมต่อห้องเสียงไม่สำเร็จ";
    }
    if (room.palmScanRequest) {
      return "วางฝ่ามือหน้ากล้องเพื่อสแกนอัตโนมัติ";
    }
    if (room.cardDrawRequest) {
      return "ตั้งจิตเลือกไพ่ทาโร่บนสำรับด้านล่าง";
    }
    if (room.aiSpeaking) {
      return activeTeller.discipline === "companion"
        ? "อุ่นใจกำลังคุยกับคุณ..."
        : `${activeTeller.name}กำลังพูด...`;
    }
    if (room.aiThinking) {
      return activeTeller.discipline === "companion"
        ? "อุ่นใจกำลังตั้งใจเรียบเรียงคำตอบ..."
        : `${activeTeller.shortName}กำลังฟังและเตรียมคำตอบ...`;
    }
    if (room.pttActive) {
      return activeTeller.discipline === "companion"
        ? "อุ่นใจกำลังฟังอยู่ค่ะ — แตะปุ่มอีกครั้งเพื่อส่ง"
        : "กำลังฟังคุณพูด — ปล่อยนิ้วเพื่อส่ง";
    }
    return activeTeller.discipline === "companion"
      ? "แตะปุ่มไมค์ด้านล่างเพื่อเล่าให้อุ่นใจฟังได้เลยค่ะ"
      : `กดปุ่มไมค์ด้านล่างค้างไว้เพื่อพูดกับ${activeTeller.shortName}`;
  })();

  const renderCallDialogue = (emptyText: string) => (
    <>
      <div className="space-y-2.5 text-[15px] leading-relaxed">
        {room.transcripts.length === 0 ? (
          <p className="text-sm text-[#B0A2C6]">{emptyText}</p>
        ) : (
          room.transcripts.map((item) => (
            <div
              key={item.id}
              className={
                item.role === "user"
                  ? "ml-8 rounded-2xl rounded-br-sm border border-[#D4AF6A]/30 bg-[#231838] px-3.5 py-2.5 text-[#F5F0FA]"
                  : "mr-6 rounded-2xl rounded-bl-sm border border-[#2E2245] bg-[#140E20] px-3.5 py-2.5 text-[#F5F0FA]"
              }
            >
              <div className="mb-0.5 flex items-center justify-between text-[11px] text-[#B0A2C6] tabular-nums">
                <span className="font-medium text-[#ECD29E]">
                  {item.role === "user" ? "คุณ" : activeTeller.name}
                </span>
                <span>
                  {isDebugMode &&
                  item.role === "assistant" &&
                  item.latencyMs !== undefined
                    ? `ตอบใน ${(item.latencyMs / 1000).toFixed(2)}s`
                    : item.time}
                  {isDebugMode && item.durationMs !== undefined
                    ? ` · ${(item.durationMs / 1000).toFixed(1)}s`
                    : ""}
                </span>
              </div>
              <p
                className={`leading-relaxed ${
                  item.role === "user" && !item.final
                    ? "italic text-[#D9CFE8]/80"
                    : ""
                }`}
              >
                {item.text}
              </p>
            </div>
          ))
        )}
      </div>

      {room.status === "connected" && room.micWarning && (
        <div className="mt-3 rounded-2xl border border-[#D4AF6A]/55 bg-[#1E1530] p-3.5 text-left text-xs text-[#F5F0FA]">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#ECD29E]" />
            <div className="flex-1 space-y-2">
              <p className="leading-relaxed">{room.micWarning}</p>
              <div className="flex flex-wrap gap-2">
                {liffEnv.isInClient && liffEnv.os === "ios" && (
                  <button
                    type="button"
                    onClick={liffEnv.openExternalBrowser}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#D4AF6A] px-3 py-1.5 text-[11px] font-semibold text-[#0B0712]"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    เปิดใน Safari
                  </button>
                )}
                <button
                  type="button"
                  onClick={room.clearMicWarning}
                  className="rounded-xl border border-[#2E2245] bg-[#140E20] px-3 py-1.5 text-[11px] font-medium text-[#B0A2C6] transition hover:text-[#F5F0FA]"
                >
                  ปิด
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {room.errorInfo && (
        <div className="mt-3 rounded-2xl border border-[#E07A85]/45 bg-[#27131D] p-3.5 text-left text-xs text-[#F5F0FA]">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#E07A85]" />
            <div className="space-y-2">
              <p className="leading-relaxed">{room.errorInfo.message}</p>
              {showIosFallback && (
                <button
                  type="button"
                  onClick={liffEnv.openExternalBrowser}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#E07A85] px-3 py-1.5 text-[11px] font-semibold text-[#0B0712]"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  เปิดในเบราว์เซอร์ Safari
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );

  const isLineUa =
    typeof navigator !== "undefined" && /line\//i.test(navigator.userAgent);
  const showExternalLineGate =
    !isDebugMode &&
    ((liffEnv.ready && !liffEnv.isInClient) || (!liffEnv.ready && !isLineUa));

  if (showExternalLineGate) {
    return (
      <div className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-between px-5 py-8">
        <div className="my-auto space-y-6 text-center">
          <div className="space-y-3">
            <img
              src="/images/mootiverse-mark.png?v=2"
              alt="Mootiverse"
              className="mx-auto h-20 w-20 rounded-full object-cover ring-2 ring-[#D4AF6A]/70 shadow-[0_0_24px_rgba(212,175,106,0.3)]"
            />
            <div>
              <h1 className="font-display text-2xl font-semibold text-[#F5F0FA]">
                Mootiverse · มูติเวิร์ส
              </h1>
              <p className="mt-1 text-xs font-medium text-[#ECD29E]">
                ดูดวงครบ &amp; มุมพักใจรับฟัง 24 ชม. ใน LINE เดียว · ทดลองใช้ฟรี
              </p>
            </div>
          </div>

          <div className="space-y-3 rounded-2xl border border-[#2E2245] bg-[#140E20] p-4 text-left">
            <div className="flex items-start gap-3">
              <Hand className="mt-0.5 h-4 w-4 shrink-0 text-[#D4AF6A]" />
              <div className="text-xs leading-relaxed text-[#D9CFE8]">
                <span className="font-semibold text-[#F5F0FA]">สแกนลายมือ 6 เส้นสด</span>{" "}
                — จับตำแหน่งฝ่ามือจริง พร้อมโหมดขาวดำเน้นร่องมือ
              </div>
            </div>
            <div className="flex items-start gap-3">
              <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-[#D4AF6A]" />
              <div className="text-xs leading-relaxed text-[#D9CFE8]">
                <span className="font-semibold text-[#F5F0FA]">ไพ่ทาโร่ 78 ใบ + ตำราจริง</span>{" "}
                — แยกสุ่มไพ่ฝั่งระบบ ทักตรงจุด ไม่อวย
              </div>
            </div>
            <div className="flex items-start gap-3">
              <Phone className="mt-0.5 h-4 w-4 shrink-0 text-[#D4AF6A]" />
              <div className="text-xs leading-relaxed text-[#D9CFE8]">
                <span className="font-semibold text-[#F5F0FA]">โทรคุยสด &amp; จำเรื่องเดิมได้</span>{" "}
                — คุยต่อเนื่องข้ามรอบพร้อมสมุดบันทึกดวง
              </div>
            </div>
            <div className="flex items-start gap-3">
              <HeartHandshake className="mt-0.5 h-4 w-4 shrink-0 text-[#6EC29C]" />
              <div className="text-xs leading-relaxed text-[#D9CFE8]">
                <span className="font-semibold text-[#F5F0FA]">มุมพักใจ · อุ่นใจ (ไม่ดูดวง)</span>{" "}
                — พื้นที่ปลอดภัยสำหรับวันที่ใจล้า พิมพ์หรือโทรคุยได้ 24 ชม. ไม่ตัดสิน ไม่ดูดวง
              </div>
            </div>
          </div>

          <div className="space-y-2.5">
            <a
              href={LINE_OA_ADD_URL}
              className="flex w-full items-center justify-center gap-2 rounded-2xl bg-[#6EC29C] py-4 text-base font-semibold text-[#0B0712] shadow-[0_10px_28px_rgba(110,194,156,0.28)] transition hover:opacity-95"
            >
              <MessageCircle className="h-5 w-5" />
              <span>เปิดใช้งานฟรีใน LINE ({LINE_OA_ID})</span>
              <ExternalLink className="h-4 w-4" />
            </a>

            <button
              type="button"
              onClick={() => void handleCopyLineId()}
              className="flex w-full items-center justify-center gap-2 rounded-2xl border border-[#2E2245] bg-[#140E20] py-3 text-xs font-medium text-[#ECD29E] transition hover:border-[#D4AF6A]/60"
            >
              {copiedLineId ? (
                <>
                  <Check className="h-4 w-4 text-[#6EC29C]" />
                  <span className="text-[#6EC29C]">
                    คัดลอก {LINE_OA_ID} แล้ว — ค้นหาใน LINE ได้เลย
                  </span>
                </>
              ) : (
                <>
                  <Copy className="h-4 w-4" />
                  <span>คัดลอก LINE ID: {LINE_OA_ID}</span>
                </>
              )}
            </button>
          </div>
        </div>

        <p className="pt-6 text-center text-[11px] leading-relaxed text-[#8E80A8]">
          เปิดใช้งานผ่านแอป LINE เพื่อสแกนลายมือ โทรคุยสด คุยกับอุ่นใจ และรับบันทึกในแชตได้ครบทุกฟังก์ชัน
        </p>
      </div>
    );
  }

  if (isLineUa && liffEnv.liffIdConfigured && !liffEnv.ready) {
    return (
      <div className="mx-auto flex min-h-dvh w-full max-w-md flex-col items-center justify-center px-5 text-center">
        <img
          src="/images/mootiverse-mark.png?v=2"
          alt="Mootiverse"
          className="h-14 w-14 animate-pulse rounded-full object-cover ring-1 ring-[#D4AF6A]/65"
        />
        <p className="mt-3 text-xs font-medium text-[#D9CFE8]">
          กำลังเปิดห้องสนทนา...
        </p>
      </div>
    );
  }

  return (
    <div
      className={
        isVoiceCallActive
          ? "mx-auto flex h-dvh w-full max-w-md flex-col overflow-hidden px-4 pt-3"
          : "mx-auto flex min-h-dvh w-full max-w-md flex-col px-5 pt-4"
      }
    >
      {/* Minimal Editorial Header (switches cleanly between Home and In-Call App-Shell) */}
      <header
        className={
          isVoiceCallActive
            ? "relative shrink-0 border-b border-[#2E2245]/75 pb-2.5"
            : "pb-3"
        }
      >
        <div className="flex items-center justify-between gap-2.5">
          {isVoiceCallActive && isTarotOrPalmBoardActive ? (
            <div className="flex min-w-0 flex-1 items-center gap-2.5">
              <TalkingAvatar
                size="sm"
                avatarUrl={activeTeller.avatarUrl}
                name={activeTeller.name}
                aiSpeaking={room.aiSpeaking}
                aiThinking={room.aiThinking}
                aiLevel={room.aiLevel}
                pttActive={room.pttActive}
                micLevel={room.micLevel}
                status={room.status}
              />
              <div className="min-w-0">
                <h1 className="font-display truncate text-base font-semibold text-[#F5F0FA]">
                  {activeTeller.name}
                </h1>
                <p className="truncate text-[11px] text-[#B0A2C6]">{statusText}</p>
              </div>
            </div>
          ) : (
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2.5">
                {!isVoiceCallActive && (
                  <img
                    src="/images/mootiverse-mark.png?v=2"
                    alt="Mootiverse"
                    className="h-9 w-9 shrink-0 rounded-full object-cover ring-1 ring-[#D4AF6A]/65 shadow-[0_0_14px_rgba(212,175,106,0.28)]"
                  />
                )}
                <div className="min-w-0">
                  <div className="flex items-baseline gap-2">
                    <h1 className="font-display truncate text-xl font-semibold text-[#F5F0FA]">
                      {isVoiceCallActive ? activeTeller.name : "Mootiverse"}
                    </h1>
                    {!isVoiceCallActive && (
                      <span className="text-xs font-medium text-[#B0A2C6]">มูติเวิร์ส</span>
                    )}
                  </div>
                  {liffEnv.initialTopic && (
                    <p className="mt-0.5 truncate text-xs text-[#B8A3E3]">
                      หัวข้อ: {liffEnv.initialTopic}
                    </p>
                  )}
                </div>
              </div>
            </div>
          )}

          {room.status === "connected" ? (
            <div className="flex shrink-0 items-center gap-1.5">
              <span
                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium tabular-nums transition-colors ${
                  room.timeWarningActive || room.wrappingUp
                    ? "border-[#F5B971]/65 bg-[#241A12] text-[#F5B971]"
                    : "border-[#6EC29C]/40 bg-[#140E20] text-[#6EC29C]"
                }`}
              >
                <Radio className="h-3 w-3 animate-pulse" />
                {formatDuration(room.elapsedSeconds)} / {formatDuration(room.maxSessionSeconds)}
              </span>

              <button
                type="button"
                aria-label={`ปรับระดับเสียง${activeTeller.name}`}
                aria-expanded={volumePopoverOpen}
                onClick={() => setVolumePopoverOpen((v) => !v)}
                className={`flex h-8 w-8 items-center justify-center rounded-full border transition ${
                  volumePopoverOpen
                    ? "border-[#D4AF6A] bg-[#1E1530] text-[#ECD29E]"
                    : "border-[#2E2245] bg-[#140E20] text-[#ECD29E] hover:border-[#D4AF6A]/60"
                }`}
              >
                {room.speakerVolume === 0 ? (
                  <VolumeX className="h-4 w-4 text-[#E07A85]" />
                ) : (
                  <Volume2 className="h-4 w-4" />
                )}
              </button>

              {(room.cardDrawRequest || room.palmScanRequest) && (
                <button
                  type="button"
                  aria-label="วางสาย"
                  onClick={() => room.disconnect("completed")}
                  className="flex h-8 w-8 items-center justify-center rounded-full bg-[#E07A85] text-[#0B0712] transition hover:opacity-90"
                >
                  <PhoneOff className="h-4 w-4" />
                </button>
              )}
            </div>
          ) : room.status === "connecting" ? (
            <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-[#433263] bg-[#140E20] px-3 py-1 text-xs font-medium text-[#ECD29E]">
              <Radio className="h-3 w-3" />
              กำลังเชื่อมต่อ
            </span>
          ) : meStatus && !blockedReason ? (
            <span className="inline-flex shrink-0 items-center rounded-full border border-[#2E2245] bg-[#140E20] px-3 py-1 text-xs font-medium text-[#ECD29E] tabular-nums">
              เหลือ {meStatus.quota.remaining}/{meStatus.quota.limit} รอบ
            </span>
          ) : null}
        </div>

        {/* Compact Speaker Volume Popover */}
        {isVoiceCallActive && volumePopoverOpen && room.status === "connected" && (
          <>
            <div
              aria-hidden="true"
              className="fixed inset-0 z-20"
              onClick={() => setVolumePopoverOpen(false)}
            />
            <div className="absolute right-0 top-full z-30 mt-2 w-64 rounded-2xl border border-[#2E2245] bg-[#140E20] p-3 shadow-[0_16px_36px_rgba(0,0,0,0.8)]">
              <div className="mb-2 flex items-center justify-between text-xs">
                <span className="font-medium text-[#ECD29E]">ระดับเสียง{activeTeller.name}</span>
                <span className="font-semibold text-[#F5F0FA] tabular-nums">
                  {Math.round(room.speakerVolume * 100)}%
                </span>
              </div>
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  aria-label={room.speakerVolume === 0 ? `เปิดเสียง${activeTeller.shortName}` : `ปิดเสียง${activeTeller.shortName}ชั่วคราว`}
                  onClick={() => {
                    if (room.speakerVolume > 0) {
                      lastNonZeroVolumeRef.current = room.speakerVolume;
                      room.setSpeakerVolume(0);
                    } else {
                      room.setSpeakerVolume(lastNonZeroVolumeRef.current || 0.72);
                    }
                  }}
                  className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-[#2E2245] bg-[#1E1530] text-[#ECD29E]"
                >
                  {room.speakerVolume === 0 ? (
                    <VolumeX className="h-4 w-4 text-[#E07A85]" />
                  ) : (
                    <Volume2 className="h-4 w-4" />
                  )}
                </button>
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={5}
                  value={Math.round(room.speakerVolume * 100)}
                  onChange={(e) => {
                    const next = Number(e.target.value) / 100;
                    if (next > 0) {
                      lastNonZeroVolumeRef.current = next;
                    }
                    room.setSpeakerVolume(next);
                  }}
                  aria-label={`สไลเดอร์ระดับเสียง${activeTeller.name}`}
                  className="h-1.5 flex-1 cursor-pointer accent-[#D4AF6A]"
                />
              </div>
            </div>
          </>
        )}

        {/* Developer Diagnostics & Provider Switch (Only when ?debug=1) */}
        {isDebugMode && (
          <div className="mt-3 space-y-2 rounded-xl border border-[#2E2245] bg-[#140E20] p-2.5 text-xs">
            <div className="grid grid-cols-4 gap-1.5 text-[11px] text-[#B0A2C6]">
              <div className="flex items-center gap-1 truncate">
                {liffEnv.isSecureContext ? (
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[#6EC29C]" />
                ) : (
                  <XCircle className="h-3.5 w-3.5 shrink-0 text-[#E07A85]" />
                )}
                <span className="truncate">
                  {liffEnv.isSecureContext ? "HTTPS OK" : "Not HTTPS"}
                </span>
              </div>
              <div className="truncate text-center">
                {liffEnv.isInClient ? "LINE In-App" : "Browser"}
              </div>
              <div className="truncate text-center uppercase">{liffEnv.os}</div>
              <div className="truncate text-right tabular-nums">
                {liffEnv.idToken ? "LIFF Auth" : `Mic:${room.micChunksSent}`}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-1.5 pt-1">
              {room.providers.map((p) => {
                const active = room.selectedProvider === p.id;
                const disabled = isBusy || !p.configured || (!room.allowSwitch && !active);
                return (
                  <button
                    key={p.id}
                    type="button"
                    disabled={disabled}
                    onClick={() => room.setSelectedProvider(p.id)}
                    className={`rounded-lg px-2.5 py-1.5 text-left transition ${
                      active
                        ? "bg-[#D4AF6A]/20 text-[#ECD29E]"
                        : "bg-[#1E1530] text-[#B0A2C6]"
                    } disabled:opacity-45`}
                  >
                    <div className="text-[11px] font-medium">{p.label}</div>
                    <div className="truncate text-[10px] opacity-80">
                      {p.configured ? p.model : "ยังไม่ใส่ API Key"}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </header>

      {activeTab === "admin" && isAdmin ? (
        <main className="flex-1 pb-6">
          <AdminPanel idToken={liffEnv.idToken} />
        </main>
      ) : activeTab === "history" ? (
        <main className="flex-1 pb-6">
          <HistoryPanel
            idToken={liffEnv.idToken}
            isLoggedIn={liffEnv.isLoggedIn}
            liffIdConfigured={liffEnv.liffIdConfigured}
            initialShareDaily={initialShareDaily}
            onConsumedShareDaily={() => setInitialShareDaily(false)}
            onLogin={liffEnv.login}
          />
        </main>
      ) : !hasPickedTeller && room.status === "idle" && !room.lastEndedSessionId ? (
        <main className="flex flex-1 flex-col pb-4">
          <div className="space-y-4">
            <div className="text-left">
              <h2 className="font-display text-lg font-semibold text-[#F5F0FA]">
                เลือกหมอดูหรือมุมพักใจ
              </h2>
              <p className="mt-0.5 text-xs text-[#B0A2C6]">
                {preferSilentMode
                  ? "เลือกศาสตร์ดูดวงหรือมุมพักใจแบบไม่โทรได้เลยค่ะ"
                  : "เลือกหมอดูหรือมุมพักใจที่ตรงกับความรู้สึกของคุณในจักรวาล Mootiverse"}
              </p>
            </div>

            {blockedReason && (
              <div className="rounded-2xl border border-[#E07A85]/45 bg-[#27131D] p-3.5 text-left text-xs text-[#F5F0FA]">
                <div className="flex items-start gap-2.5">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#E07A85]" />
                  <div className="flex-1 space-y-2">
                    <p className="leading-relaxed">{blockedReason}</p>
                    <button
                      type="button"
                      onClick={() => setActiveTab("history")}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-[#2E2245] bg-[#140E20] px-3 py-1.5 text-[11px] font-medium text-[#ECD29E] transition hover:border-[#D4AF6A]"
                    >
                      <History className="h-3.5 w-3.5" />
                      เปิดสมุดบันทึกดวง
                    </button>
                  </div>
                </div>
              </div>
            )}

            {(() => {
              const renderTellerCard = (t: (typeof FORTUNE_TELLERS)[number]) => {
                const isPalmistry = t.discipline === "palmistry";
                const isCompanion = t.discipline === "companion";
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => {
                      handleSelectTeller(t.id);
                      setHasPickedTeller(true);
                      if (isCompanion) {
                        setRoomMode("voice");
                      } else if (preferSilentMode) {
                        setRoomMode(isPalmistry ? "palm" : "text");
                      } else {
                        setRoomMode("voice");
                      }
                    }}
                    className={`group w-full overflow-hidden rounded-2xl border bg-[#140E20] text-left shadow-[0_14px_34px_rgba(0,0,0,0.55)] transition ${
                      isCompanion
                        ? "border-[#6EC29C]/40 hover:border-[#6EC29C]/80"
                        : "border-[#2E2245] hover:border-[#D4AF6A]/75"
                    }`}
                  >
                    <div className="relative h-48 w-full overflow-hidden bg-[#1E1530]">
                      <img
                        src={t.avatarUrl}
                        alt={t.name}
                        className="h-full w-full object-cover object-top transition duration-300 group-hover:scale-[1.02]"
                      />
                      <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#140E20] via-[#140E20]/25 to-transparent" />
                      <span
                        className={`absolute top-3 left-3 inline-flex items-center gap-1 rounded-full border bg-[#0B0712]/80 px-2.5 py-1 text-[11px] font-semibold backdrop-blur-sm ${
                          isCompanion
                            ? "border-[#6EC29C]/55 text-[#9EE3C4]"
                            : "border-[#D4AF6A]/50 text-[#ECD29E]"
                        }`}
                      >
                        {isPalmistry ? (
                          <Hand className="h-3 w-3" />
                        ) : isCompanion ? (
                          <HeartHandshake className="h-3 w-3" />
                        ) : (
                          <BookOpen className="h-3 w-3" />
                        )}
                        {t.badge}
                      </span>
                      <span className="absolute top-3 right-3 inline-flex items-center gap-1 rounded-full border border-[#433263] bg-[#0B0712]/80 px-2.5 py-1 text-[10px] font-medium text-[#D9CFE8] backdrop-blur-sm">
                        <Clock className="h-3 w-3 text-[#6EC29C]" />
                        {t.cadenceBadge}
                      </span>
                    </div>
                    <div className="space-y-2 p-4 pt-2">
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="font-display text-lg font-semibold text-[#F5F0FA]">
                          {t.name}
                        </h3>
                        <span
                          className={`inline-flex items-center gap-1 rounded-xl px-3 py-1.5 text-xs font-semibold text-[#0B0712] transition ${
                            isCompanion
                              ? "bg-[#6EC29C] group-hover:opacity-95"
                              : "bg-[#D4AF6A] group-hover:bg-[#ECD29E]"
                          }`}
                        >
                          {isCompanion
                            ? "โทร / คุยกับอุ่นใจ"
                            : preferSilentMode
                              ? isPalmistry
                                ? "สแกนลายมือ"
                                : "เปิดไพ่ถาม"
                              : `เลือกดูกับ${t.shortName}`}
                          <ChevronRight className="h-3.5 w-3.5" />
                        </span>
                      </div>
                      <p className="text-xs leading-relaxed text-[#D9CFE8]">
                        {t.bestFor}
                      </p>
                      {(() => {
                        const last =
                          meStatus?.lastReadings?.byDiscipline?.[t.discipline] ??
                          (isPalmistry
                            ? meStatus?.lastReadings?.palmistry
                            : isCompanion
                              ? undefined
                              : meStatus?.lastReadings?.tarot);
                        return last ? (
                          <div className="flex items-center gap-1.5 rounded-xl border border-[#2E2245] bg-[#0B0712]/75 px-2.5 py-1.5 text-[11px] text-[#B0A2C6]">
                            <History className="h-3 w-3 shrink-0 text-[#ECD29E]" />
                            <span className="shrink-0 font-medium text-[#ECD29E]">
                              ล่าสุด {formatDaysAgoTh(last.daysAgo)}:
                            </span>
                            <span className="min-w-0 truncate text-[#D9CFE8]">
                              {last.headline}
                            </span>
                          </div>
                        ) : meStatus ? (
                          <div className="flex items-center gap-1.5 text-[11px] text-[#B0A2C6]">
                            <Sparkles
                              className={`h-3 w-3 shrink-0 ${
                                isCompanion ? "text-[#6EC29C]" : "text-[#B8A3E3]"
                              }`}
                            />
                            <span>
                              {isCompanion
                                ? "พื้นที่ปลอดภัยรับฟังไม่ตัดสิน (ไม่ดูดวง)"
                                : `ยังไม่เคยดูกับ${t.shortName}`}
                            </span>
                          </div>
                        ) : null;
                      })()}
                    </div>
                  </button>
                );
              };

              const fortuneTellers = FORTUNE_TELLERS.filter(
                (t) => t.discipline !== "companion"
              );
              const companionTellers = FORTUNE_TELLERS.filter(
                (t) => t.discipline === "companion"
              );

              return (
                <>
                  <div className="space-y-3.5">
                    {fortuneTellers.map(renderTellerCard)}
                  </div>
                  {companionTellers.length > 0 && (
                    <div className="space-y-2.5 pt-2">
                      <div className="flex items-center gap-2.5">
                        <div className="h-px flex-1 bg-[#2E2245]" />
                        <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#6EC29C]">
                          <HeartHandshake className="h-3.5 w-3.5" />
                          มุมพักใจ · รับฟังไม่ตัดสิน (ไม่ดูดวง)
                        </span>
                        <div className="h-px flex-1 bg-[#2E2245]" />
                      </div>
                      <div className="space-y-3.5">
                        {companionTellers.map(renderTellerCard)}
                      </div>
                    </div>
                  )}
                </>
              );
            })()}
            <p className="text-center text-[11px] leading-relaxed text-[#B0A2C6]">
              ดูดวงลายมือ/ไพ่ หรือพักใจคุยระบายกับอุ่นใจได้ในที่เดียว — แยกศาสตร์ชัดเจนไม่ปนกัน
            </p>
          </div>
        </main>
      ) : roomMode === "palm" || roomMode === "text" || roomMode === "companion" ? (
        <main className="flex flex-1 flex-col pb-4">
          {!palmSessionActive && !textSessionActive && !companionSessionActive && (
            <div className="mb-3 space-y-2.5">
              <button
                type="button"
                onClick={() => {
                  setPalmSessionActive(false);
                  setTextSessionActive(false);
                  setCompanionSessionActive(false);
                  setRoomMode("voice");
                  setHasPickedTeller(false);
                }}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-[#B0A2C6] transition hover:text-[#ECD29E]"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                เปลี่ยนผู้ดูแล / หมอดู
              </button>
              {(roomMode === "palm" || roomMode === "text") && (
                <div
                  role="tablist"
                  aria-label="เลือกโหมดดูดวงแบบไม่โทร"
                  className="grid grid-cols-2 gap-1 rounded-2xl border border-[#2E2245] bg-[#140E20] p-1"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={roomMode === "palm"}
                    onClick={() => {
                      setRoomMode("palm");
                      handleSelectTeller("pan");
                    }}
                    className={`inline-flex items-center justify-center gap-1.5 rounded-xl px-2 py-2 text-xs font-semibold transition ${
                      roomMode === "palm"
                        ? "bg-[#1E1530] text-[#ECD29E] ring-1 ring-[#D4AF6A]/65"
                        : "text-[#B0A2C6] hover:text-[#F5F0FA]"
                    }`}
                  >
                    <Hand className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">ลายมือ</span>
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={roomMode === "text"}
                    onClick={() => {
                      setRoomMode("text");
                      handleSelectTeller("seer");
                    }}
                    className={`inline-flex items-center justify-center gap-1.5 rounded-xl px-2 py-2 text-xs font-semibold transition ${
                      roomMode === "text"
                        ? "bg-[#1E1530] text-[#ECD29E] ring-1 ring-[#D4AF6A]/65"
                        : "text-[#B0A2C6] hover:text-[#F5F0FA]"
                    }`}
                  >
                    <BookOpen className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">ไพ่ทาโรต์</span>
                  </button>
                </div>
              )}
            </div>
          )}

          {blockedReason && !palmSessionActive && !textSessionActive && !companionSessionActive && (
            <div className="mb-3 rounded-2xl border border-[#E07A85]/45 bg-[#27131D] p-3.5 text-left text-xs text-[#F5F0FA]">
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#E07A85]" />
                <div className="flex-1 space-y-2">
                  <p className="leading-relaxed">{blockedReason}</p>
                  <button
                    type="button"
                    onClick={() => {
                      setPalmSessionActive(false);
                      setTextSessionActive(false);
                      setCompanionSessionActive(false);
                      setRoomMode("voice");
                      setActiveTab("history");
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-[#2E2245] bg-[#140E20] px-3 py-1.5 text-[11px] font-medium text-[#ECD29E] transition hover:border-[#D4AF6A]"
                  >
                    <History className="h-3.5 w-3.5" />
                    เปิดสมุดบันทึกดวง
                  </button>
                </div>
              </div>
            </div>
          )}

          {roomMode === "companion" ? (
            <CompanionChatMode
              idToken={liffEnv.idToken}
              isLoggedIn={liffEnv.isLoggedIn}
              liffIdConfigured={liffEnv.liffIdConfigured}
              initialTopic={liffEnv.initialTopic}
              blockedReason={blockedReason}
              teller={getFortuneTeller("ounjai")}
              onLogin={liffEnv.login}
              onActiveChange={setCompanionSessionActive}
              onBackToHome={() => {
                setCompanionSessionActive(false);
                setRoomMode("voice");
                setHasPickedTeller(false);
              }}
              onStartVoiceCall={() => {
                handleSelectTeller("ounjai");
                setCompanionSessionActive(false);
                setRoomMode("voice");
                void room.connect({ fortuneTellerId: "ounjai" });
              }}
            />
          ) : roomMode === "palm" ? (
            <PalmReaderMode
              idToken={liffEnv.idToken}
              isLoggedIn={liffEnv.isLoggedIn}
              liffIdConfigured={liffEnv.liffIdConfigured}
              initialTopic={liffEnv.initialTopic}
              blockedReason={blockedReason}
              teller={getFortuneTeller("pan")}
              isInClient={liffEnv.isInClient}
              onLogin={liffEnv.login}
              onAuthExpired={liffEnv.refreshAuth}
              onCloseWindow={liffEnv.closeWindow}
              onActiveChange={setPalmSessionActive}
              onBackToHome={() => {
                setPalmSessionActive(false);
                setRoomMode("voice");
              }}
              onOpenHistory={() => {
                setPalmSessionActive(false);
                setRoomMode("voice");
                setActiveTab("history");
              }}
              onSessionCompleted={refreshMeStatus}
              onStartVoiceCall={(palmSessionId, shareCardData) => {
                setLastPalmShareData(shareCardData);
                handleSelectTeller("pan");
                setPalmSessionActive(false);
                setRoomMode("voice");
                void room.connect({
                  fortuneTellerId: "pan",
                  palmSessionId
                });
              }}
            />
          ) : (
            <TextTarotMode
              idToken={liffEnv.idToken}
              isLoggedIn={liffEnv.isLoggedIn}
              liffIdConfigured={liffEnv.liffIdConfigured}
              initialTopic={liffEnv.initialTopic}
              blockedReason={blockedReason}
              teller={getFortuneTeller("seer")}
              userProfile={meStatus?.user ?? null}
              isInClient={liffEnv.isInClient}
              onLogin={liffEnv.login}
              onCloseWindow={liffEnv.closeWindow}
              onActiveChange={setTextSessionActive}
              onBackToHome={() => {
                setTextSessionActive(false);
                setRoomMode("voice");
              }}
              onOpenHistory={() => {
                setTextSessionActive(false);
                setRoomMode("voice");
                setActiveTab("history");
              }}
              onSessionCompleted={refreshMeStatus}
            />
          )}
        </main>
      ) : (
        <>
          <main
            className={
              isVoiceCallActive
                ? "flex flex-1 min-h-0 flex-col"
                : "flex flex-1 flex-col pb-4"
            }
          >
            {isVoiceCallActive &&
              room.status === "connected" &&
              (room.timeWarningActive || room.wrappingUp) && (
                <div className="mt-2 flex shrink-0 items-center gap-2 rounded-xl border border-[#F5B971]/45 bg-[#241A12]/95 px-3 py-2 text-[11px] leading-snug text-[#F5B971]">
                  <Clock className="h-3.5 w-3.5 shrink-0" />
                  <span>
                    {room.wrappingUp
                      ? `ครบเวลาแล้ว · กำลังรอ${activeTeller.shortName}พูดปิดท้ายและบันทึกสรุปให้...`
                      : activeTeller.discipline === "companion"
                        ? `เหลือเวลา ${formatDuration(Math.max(0, room.maxSessionSeconds - room.elapsedSeconds))} · อุ่นใจกำลังสรุปประเด็น (พิมพ์คุยต่อฟรีในแชต LINE ได้เสมอ)`
                        : `เหลือเวลา ${formatDuration(Math.max(0, room.maxSessionSeconds - room.elapsedSeconds))} · ${activeTeller.shortName}กำลังสรุปปิดท้ายให้ค่ะ`}
                  </span>
                </div>
              )}
            {room.status === "idle" && !isTarotOrPalmBoardActive && room.lastEndedSessionId ? (
              /* Focused Dedicated Post-Call Summary Screen */
              <div className="space-y-4 pt-1 pb-6">
                {/* 1. Primary Focus: Shareable Summary Card */}
                {(() => {
                  const palmShare = room.lastEndedPalmShareData ?? lastPalmShareData;
                  if (room.lastEndedWasPalm && palmShare) {
                    return (
                      <InlineShareCard
                        title="การ์ดผลวิเคราะห์ลายมือ (9:16)"
                        data={palmShare}
                      />
                    );
                  }
                  if (room.lastEndedReading) {
                    return (
                      <InlineShareCard
                        data={{
                          kind: "reading",
                          formattedDateTh: new Date().toLocaleDateString("th-TH", {
                            day: "numeric",
                            month: "short",
                            year: "numeric"
                          }),
                          spreadName: room.lastEndedReading.spreadName,
                          headline: room.lastEndedReading.headline,
                          overview: room.lastEndedReading.overview,
                          advice: room.lastEndedReading.advice,
                          tellerName: activeTeller.name,
                          tellerAvatarUrl: activeTeller.avatarUrl,
                          cards: room.lastEndedReading.cards.map((c) => ({
                            nameTh: c.nameTh,
                            nameEn: c.nameEn,
                            orientation: c.orientation,
                            orientationLabel: c.orientationLabel,
                            imageFilename: c.imageFilename
                          }))
                        }}
                      />
                    );
                  }
                  return null;
                })()}

                {activeTeller.discipline === "companion" && (
                  <div className="flex items-start gap-3 rounded-2xl border border-[#6EC29C]/35 bg-[#0E221D]/75 p-4 text-left">
                    <HeartHandshake className="mt-0.5 h-4 w-4 shrink-0 text-[#6EC29C]" />
                    <div className="space-y-1 text-xs">
                      <p className="font-semibold text-[#9EE3C4]">
                        ขอบคุณที่แวะมาพักใจกับอุ่นใจนะคะ
                      </p>
                      <p className="leading-relaxed text-[#D9CFE8]">
                        อุ่นใจเก็บสรุปเรื่องที่คุยกันวันนี้ไว้ให้แล้วนะคะ เดี๋ยวส่งเข้าแชต LINE ไว้อ่านทบทวนให้ค่ะ ถ้ายังมีเรื่องค้างในใจ กลับไปพิมพ์คุยต่อได้เสมอ
                      </p>
                    </div>
                  </div>
                )}

                {/* 3. Quick Feedback */}
                {liffEnv.idToken && (
                  <SessionFeedbackCard
                    sessionId={room.lastEndedSessionId}
                    mode={
                      activeTeller.discipline === "companion"
                        ? "companion"
                        : room.lastEndedWasPalm
                          ? "palm"
                          : "voice"
                    }
                    idToken={liffEnv.idToken}
                    tellerName={activeTeller.name}
                    tellerShortName={activeTeller.shortName}
                  />
                )}

                {/* 3. Clear Bottom Exit Actions */}
                <div className="space-y-2.5 pt-1">
                  {activeTeller.discipline === "companion" &&
                    (room.lastEndedCanContinueFree || !meStatus?.quota.exhausted) && (
                      <button
                        type="button"
                        onClick={() => {
                          const parentId = room.lastEndedCanContinueFree
                            ? (room.lastEndedSessionId ?? undefined)
                            : undefined;
                          if (room.lastEndedSessionId && !parentId) {
                            void flushLineSummary(
                              room.lastEndedSessionId,
                              liffEnv.idToken,
                              { keepalive: true }
                            );
                          }
                          room.clearDisconnectNotice();
                          void room.connect({
                            fortuneTellerId: "ounjai",
                            ...(parentId ? { continueFromSessionId: parentId } : {})
                          });
                        }}
                        className="flex w-full items-center justify-center gap-2 rounded-2xl bg-[#6EC29C] py-3.5 text-sm font-semibold text-[#0B0712] transition hover:opacity-95"
                      >
                        <Phone className="h-4 w-4" />
                        {room.lastEndedCanContinueFree
                          ? "คุยเรื่องนี้ต่อกับอุ่นใจ (ฟรีอีก 7 นาที)"
                          : "คุยเรื่องนี้ต่อกับอุ่นใจ"}
                      </button>
                    )}
                  {liffEnv.isInClient && (
                    <button
                      type="button"
                      onClick={async () => {
                        await Promise.race([
                          flushLineSummary(
                            room.lastEndedSessionId,
                            liffEnv.idToken,
                            { keepalive: true }
                          ),
                          new Promise((resolve) => setTimeout(resolve, 700))
                        ]);
                        liffEnv.closeWindow();
                      }}
                      className={
                        activeTeller.discipline === "companion"
                          ? "flex w-full items-center justify-center gap-2 rounded-2xl border border-[#6EC29C]/55 bg-[#0E221D] py-3.5 text-sm font-semibold text-[#9EE3C4] transition hover:border-[#6EC29C]"
                          : "flex w-full items-center justify-center gap-2 rounded-2xl bg-[#6EC29C] py-3.5 text-sm font-semibold text-[#0B0712] transition hover:opacity-95"
                      }
                    >
                      <MessageCircle className="h-4 w-4" />
                      กลับไปแชต LINE
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      void flushLineSummary(
                        room.lastEndedSessionId,
                        liffEnv.idToken,
                        { keepalive: true }
                      );
                      setLastPalmShareData(null);
                      room.clearLastEndedSessionId();
                      room.clearDisconnectNotice();
                    }}
                    className={`flex w-full items-center justify-center gap-2 rounded-2xl py-3.5 text-sm font-semibold transition ${
                      liffEnv.isInClient
                        ? "border border-[#2E2245] bg-[#140E20] text-[#ECD29E] hover:border-[#D4AF6A]"
                        : "bg-[#D4AF6A] text-[#0B0712] hover:bg-[#ECD29E]"
                    }`}
                  >
                    <Moon className="h-4 w-4" />
                    กลับหน้าหลัก Mootiverse
                  </button>
                </div>
              </div>
            ) : room.status === "idle" && !isTarotOrPalmBoardActive ? (
              /* Atmospheric Sanctuary Home */
              <div className="space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      room.clearDisconnectNotice();
                      setHasPickedTeller(false);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-[#2E2245] bg-[#140E20] px-3 py-1.5 text-xs font-medium text-[#ECD29E] transition hover:border-[#D4AF6A]"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" />
                    {activeTeller.discipline === "companion"
                      ? "เปลี่ยนห้อง / หมอดู"
                      : "เปลี่ยนหมอดู"}
                  </button>
                  <span className="rounded-full border border-[#433263] bg-[#1E1530] px-2.5 py-1 text-[11px] font-medium text-[#D9CFE8]">
                    {activeTeller.badge}
                  </span>
                </div>

                {/* Editorial Portrait Hero Card (shadow only — no 1px border ghost card) */}
                <section className="relative aspect-[4/4.2] max-h-[310px] w-full overflow-hidden rounded-2xl bg-[#140E20] shadow-[0_24px_48px_rgba(0,0,0,0.68)]">
                  {portraitBroken ? (
                    <div className="flex h-full w-full items-center justify-center bg-[#1E1530] text-[#ECD29E]">
                      <Moon className="h-12 w-12" />
                    </div>
                  ) : (
                    <img
                      src={activeTeller.avatarUrl}
                      alt={activeTeller.name}
                      onError={() => setPortraitBroken(true)}
                      className="h-full w-full object-cover object-top"
                    />
                  )}
                  <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#0B0712] via-[#0B0712]/45 to-transparent" />
                  <div className="absolute inset-x-0 bottom-0 p-5 text-left">
                    <h2 className="font-display text-[26px] font-semibold leading-tight text-[#F5F0FA]">
                      {activeTeller.name}
                    </h2>
                    <p className="mt-1 text-sm leading-relaxed text-[#D9CFE8]">
                      {activeTeller.description}
                    </p>
                  </div>
                </section>

                {/* Discipline Guidance + Latest Reading Card (Soft Guidance, Never Hard-Lock) */}
                {(() => {
                  const activeLastReading =
                    meStatus?.lastReadings?.byDiscipline?.[activeTeller.discipline] ??
                    (activeTeller.discipline === "palmistry"
                      ? meStatus?.lastReadings?.palmistry
                      : meStatus?.lastReadings?.tarot);
                  return (
                    <section className="space-y-2 rounded-2xl border border-[#2E2245] bg-[#140E20] p-3.5 text-left">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                        <span className="inline-flex items-center gap-1.5 font-semibold text-[#ECD29E]">
                          <Clock className="h-3.5 w-3.5 text-[#6EC29C]" />
                          {activeTeller.cadenceBadge}
                        </span>
                        <span className="text-[#B0A2C6]">{activeTeller.bestFor}</span>
                      </div>
                      <p className="text-[11px] leading-relaxed text-[#B0A2C6]">
                        {activeTeller.recommendedCadence}
                      </p>

                      {activeLastReading && (
                        <div className="flex items-center justify-between gap-2.5 rounded-xl border border-[#433263]/75 bg-[#0B0712]/80 px-3 py-2">
                          <div className="min-w-0 flex-1">
                            <div className="text-[10px] font-medium text-[#ECD29E]">
                              {activeTeller.discipline === "companion"
                                ? "ครั้งล่าสุดที่คุยกัน"
                                : "ผลดูล่าสุดของคุณ"}{" "}
                              · {formatDaysAgoTh(activeLastReading.daysAgo)}
                              {activeLastReading.formattedDateTh
                                ? ` (${activeLastReading.formattedDateTh})`
                                : ""}
                            </div>
                            <div className="mt-0.5 truncate text-xs text-[#F5F0FA]">
                              {activeLastReading.headline}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => setActiveTab("history")}
                            className="shrink-0 rounded-lg border border-[#2E2245] bg-[#1E1530] px-2.5 py-1 text-[11px] font-medium text-[#ECD29E] transition hover:border-[#D4AF6A]"
                          >
                            {activeTeller.discipline === "companion"
                              ? "ย้อนอ่านบันทึก"
                              : "ดูผลเดิม"}
                          </button>
                        </div>
                      )}

                      {activeTeller.discipline === "palmistry" &&
                        activeLastReading &&
                        activeLastReading.daysAgo <= 7 && (
                          <p className="rounded-xl bg-[#1E1530]/75 px-3 py-1.5 text-[11px] leading-relaxed text-[#D9CFE8]">
                            คุณเพิ่งสแกนลายมือไปเมื่อ{" "}
                            {formatDaysAgoTh(activeLastReading.daysAgo)} — อ่านผลเดิม
                            สแกนมืออีกข้าง หรือโทรคุยเรื่องใหม่ได้ตามสะดวกค่ะ
                          </p>
                        )}
                    </section>
                  );
                })()}

                {/* Visible Memory Moment Strip (Fortune/Calendar reminders only — keep Ounjai sanctuary clean) */}
                {activeTeller.discipline !== "companion" &&
                  meStatus?.memoryMoment &&
                  !meStatus?.memoryOptOut && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#2E2245] bg-[#140E20]/90 px-3.5 py-2.5 text-left">
                    <div className="flex min-w-0 flex-1 items-start gap-2">
                      <Sparkles className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#ECD29E]" />
                      <div className="min-w-0 flex-1 text-[11px] leading-snug">
                        <div className="truncate font-medium text-[#F5F0FA]">
                          {activeTeller.shortName}จำเรื่อง "{meStatus.memoryMoment.summary}"
                        </div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[10px] text-[#B0A2C6]">
                          <span>{meStatus.memoryMoment.provenance}</span>
                          {meStatus.memoryMoment.styleLabel && (
                            <span>· {meStatus.memoryMoment.styleLabel}</span>
                          )}
                        </div>
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      {meStatus.memoryMoment.kind === "topic" &&
                        meStatus.memoryMoment.topicKey && (
                          <button
                            type="button"
                            disabled={resolvingMemoryMoment}
                            onClick={() => void handleResolveMemoryMoment()}
                            className="inline-flex items-center gap-1 rounded-lg border border-[#6EC29C]/40 bg-[#132B24] px-2 py-1 text-[10px] font-medium text-[#6EC29C] transition hover:bg-[#193A30] disabled:opacity-50"
                          >
                            <CheckCircle2 className="h-3 w-3" />
                            คลี่คลายแล้ว
                          </button>
                        )}
                      <button
                        type="button"
                        onClick={() => setActiveTab("history")}
                        className="rounded-lg border border-[#2E2245] bg-[#1E1530] px-2 py-1 text-[10px] font-medium text-[#ECD29E] transition hover:border-[#D4AF6A]"
                      >
                        จัดการ
                      </button>
                    </div>
                  </div>
                )}

                {/* Quota / Beta Access Warning */}
                {blockedReason && (
                  <div className="rounded-2xl border border-[#E07A85]/45 bg-[#27131D] p-3.5 text-left text-xs text-[#F5F0FA]">
                    <div className="flex items-start gap-2.5">
                      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#E07A85]" />
                      <div className="flex-1 space-y-2">
                        <p className="leading-relaxed">{blockedReason}</p>
                        <button
                          type="button"
                          onClick={() => setActiveTab("history")}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-[#2E2245] bg-[#140E20] px-3 py-1.5 text-[11px] font-medium text-[#ECD29E] transition hover:border-[#D4AF6A]"
                        >
                          <History className="h-3.5 w-3.5" />
                          {activeTeller.discipline === "companion"
                            ? "ย้อนอ่านบันทึกเดิม"
                            : "เปิดสมุดบันทึกดวง"}
                        </button>
                      </div>
                    </div>
                  </div>
                )}

                {/* Primary Action adapts symmetrically to activeTeller.discipline */}
                {activeTeller.discipline === "companion" && !needsLineLogin ? (
                  <>
                    <section className="space-y-2">
                      <button
                        type="button"
                        disabled={enteringLineCompanion}
                        onClick={() => void handleEnterLineCompanionChat()}
                        className="flex w-full items-center justify-center gap-2 rounded-2xl bg-[#6EC29C] py-3.5 text-sm font-semibold text-[#0B0712] shadow-[0_10px_28px_rgba(110,194,156,0.22)] transition hover:opacity-95 disabled:opacity-60"
                      >
                        <HeartHandshake className="h-4 w-4 shrink-0" />
                        <span>
                          {enteringLineCompanion
                            ? "กำลังสลับไปห้องแชต LINE..."
                            : "พิมพ์คุยกับอุ่นใจในแชต LINE (ฟรี · ส่วนตัว)"}
                        </span>
                      </button>
                      <p className="text-center text-xs text-[#B0A2C6]">
                        เล่าได้ยาวเท่าที่อยากระบาย เป็นส่วนตัว ไม่นับรอบโทร และไม่มีการดูดวง
                      </p>
                    </section>

                    <section className="space-y-2.5 border-t border-[#2E2245] pt-4">
                      <p className="text-left text-xs font-medium text-[#D9CFE8]">
                        หรืออยากระบายผ่านเสียง · เลือกเรื่องที่ค้างในใจก่อนโทรได้ค่ะ
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {OUNJAI_TOPIC_CHIPS.map((topic) => {
                          const selected = ounjaiSelectedTopic === topic;
                          return (
                            <button
                              key={topic}
                              type="button"
                              onClick={() =>
                                setOunjaiSelectedTopic((curr) => (curr === topic ? "" : topic))
                              }
                              className={`rounded-full border px-3 py-1 text-[11px] font-medium transition ${
                                selected
                                  ? "border-[#6EC29C] bg-[#132B24] text-[#9EE3C4]"
                                  : "border-[#2E2245] bg-[#140E20] text-[#D9CFE8] hover:border-[#6EC29C]/55"
                              }`}
                            >
                              {topic}
                            </button>
                          );
                        })}
                      </div>
                      <button
                        type="button"
                        disabled={!liffEnv.ready || Boolean(blockedReason)}
                        onClick={() =>
                          void room.connect({
                            fortuneTellerId: "ounjai",
                            ...(ounjaiSelectedTopic ? { topic: ounjaiSelectedTopic } : {})
                          })
                        }
                        className="flex w-full items-center justify-center gap-2 rounded-2xl border border-[#6EC29C]/60 bg-[#0E221D] py-3.5 text-sm font-semibold text-[#9EE3C4] transition hover:border-[#6EC29C] disabled:cursor-not-allowed disabled:opacity-45"
                      >
                        <Phone className="h-4 w-4" />
                        {!meStatus
                          ? "โทรคุยกับอุ่นใจ (ครั้งละ 7 นาที)"
                          : !meStatus.isBetaAllowed
                            ? "รอแอดมินเปิดสิทธิ์"
                            : meStatus.quota.exhausted
                              ? "วันนี้ครบโควตาโทรแล้ว (พิมพ์คุยใน LINE ได้ต่อค่ะ)"
                              : "โทรคุยกับอุ่นใจ (ครั้งละ 7 นาที)"}
                      </button>
                      <p className="text-center text-xs text-[#B0A2C6]">
                        พื้นที่รับฟังและคู่คิดเบื้องต้นโดย AI · ไม่ใช่บริการทางการแพทย์หรือจิตวิทยา
                      </p>
                    </section>
                  </>
                ) : (
                  <>
                    <section className="space-y-2">
                      {needsLineLogin ? (
                        <div className="space-y-2">
                          <button
                            type="button"
                            onClick={liffEnv.login}
                            className="flex w-full items-center justify-center gap-2 rounded-2xl bg-[#6EC29C] py-3.5 text-sm font-semibold text-[#0B0712] transition hover:opacity-95"
                          >
                            <LogIn className="h-4 w-4" /> เข้าสู่ระบบด้วย LINE
                          </button>
                          {!liffEnv.isInClient && (
                            <a
                              href={LINE_OA_ADD_URL}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="flex w-full items-center justify-center gap-1.5 rounded-2xl border border-[#2E2245] bg-[#140E20] py-2.5 text-xs font-medium text-[#6EC29C] transition hover:border-[#6EC29C]/60"
                            >
                              <span>หรือเปิดผ่าน LINE OA (@277latva) โดยตรง</span>
                              <ExternalLink className="h-3.5 w-3.5" />
                            </a>
                          )}
                        </div>
                      ) : (
                        <button
                          type="button"
                          disabled={!liffEnv.ready || Boolean(blockedReason)}
                          onClick={() => void room.connect()}
                          className={`flex w-full items-center justify-center gap-2 rounded-2xl py-3.5 text-sm font-semibold text-[#0B0712] transition disabled:cursor-not-allowed disabled:opacity-45 ${
                            activeTeller.discipline === "companion"
                              ? "bg-[#6EC29C] hover:opacity-95"
                              : "bg-[#D4AF6A] hover:bg-[#ECD29E]"
                          }`}
                        >
                          <Phone className="h-4 w-4" />
                          {!meStatus
                            ? activeTeller.discipline === "companion"
                              ? "โทรคุยกับอุ่นใจ"
                              : `โทรสนทนากับ${activeTeller.name}`
                            : !meStatus.isBetaAllowed
                              ? "รอแอดมินเปิดสิทธิ์"
                              : meStatus.quota.exhausted
                                ? "รอบโทรคุยวันนี้ครบแล้ว"
                                : activeTeller.discipline === "companion"
                                  ? "โทรคุยกับอุ่นใจ"
                                  : `โทรสนทนากับ${activeTeller.name}`}
                        </button>
                      )}

                      <p className="text-center text-xs text-[#B0A2C6]">
                        {activeTeller.discipline === "palmistry"
                          ? "ในสายให้กดปุ่มไมค์ค้างไว้ขณะพูด คุยเสร็จแล้วคำออยจะให้สแกนฝ่ามือกลางสายค่ะ"
                          : activeTeller.discipline === "companion"
                            ? "พื้นที่รับฟังและคู่คิดเบื้องต้นโดย AI · ไม่ใช่บริการทางการแพทย์หรือจิตวิทยา"
                            : `ในสายให้กดปุ่มไมค์ค้างไว้ขณะพูด ปล่อยนิ้วเพื่อส่งให้${activeTeller.shortName}ฟังค่ะ`}
                      </p>
                    </section>

                    {/* Secondary Silent Entry (Palmistry / Tarot / Companion) */}
                    <section className="border-t border-[#2E2245] pt-4">
                      <button
                        type="button"
                        disabled={activeTeller.discipline === "companion" && enteringLineCompanion}
                        onClick={() => {
                          if (activeTeller.discipline === "palmistry") {
                            setRoomMode("palm");
                          } else if (activeTeller.discipline === "companion") {
                            void handleEnterLineCompanionChat();
                          } else {
                            setRoomMode("text");
                          }
                        }}
                        className={`flex w-full items-center justify-between gap-3 rounded-2xl border bg-[#140E20] px-4 py-3.5 text-left transition disabled:opacity-60 ${
                          activeTeller.discipline === "companion"
                            ? "border-[#6EC29C]/40 hover:border-[#6EC29C]/80"
                            : "border-[#2E2245] hover:border-[#D4AF6A]/60"
                        }`}
                      >
                        <div className="flex min-w-0 items-start gap-3">
                          {activeTeller.discipline === "palmistry" ? (
                            <Hand className="mt-0.5 h-4 w-4 shrink-0 text-[#ECD29E]" />
                          ) : activeTeller.discipline === "companion" ? (
                            <HeartHandshake className="mt-0.5 h-4 w-4 shrink-0 text-[#6EC29C]" />
                          ) : (
                            <BookOpen className="mt-0.5 h-4 w-4 shrink-0 text-[#ECD29E]" />
                          )}
                          <div className="min-w-0">
                            <div className="text-sm font-semibold text-[#F5F0FA]">
                              {activeTeller.discipline === "palmistry"
                                ? "ดูลายมือแบบไม่โทร"
                                : activeTeller.discipline === "companion"
                                  ? enteringLineCompanion
                                    ? "กำลังสลับไปห้องแชต LINE..."
                                    : "พิมพ์คุยกับอุ่นใจในแชต LINE (ฟรี · ส่วนตัว)"
                                  : "เปิดไพ่แบบพิมพ์ถาม"}
                            </div>
                            <div className="mt-0.5 text-[11px] leading-snug text-[#B0A2C6]">
                              {activeTeller.discipline === "palmistry"
                                ? "สแกนฝ่ามือ & พิมพ์ถามคำออยต่อได้ 3 ครั้ง"
                                : activeTeller.discipline === "companion"
                                  ? "เล่าได้ยาวเท่าที่อยากระบาย เป็นส่วนตัว ไม่นับรอบโทร และไม่มีการดูดวง"
                                  : "เลือกไพ่ 1–10 ใบ อ่านคำทำนายละเอียดและถามต่อยอดได้"}
                            </div>
                          </div>
                        </div>
                        <ChevronRight className="h-4 w-4 shrink-0 text-[#B0A2C6]" />
                      </button>
                    </section>
                  </>
                )}

                {/* Post-Call Notice */}
                {room.disconnectNotice && (
                  <div className="rounded-2xl border border-[#433263] bg-[#140E20] p-3.5 text-left text-xs text-[#F5F0FA]">
                    <div className="flex items-start gap-2.5">
                      <Moon className="mt-0.5 h-4 w-4 shrink-0 text-[#ECD29E]" />
                      <div className="flex-1 space-y-2.5">
                        <p className="leading-relaxed">{room.disconnectNotice}</p>
                        <div className="flex flex-wrap gap-2">
                          {activeTeller.discipline === "tarot" ? (
                            <button
                              type="button"
                              onClick={() => {
                                room.clearDisconnectNotice();
                                setRoomMode("text");
                              }}
                              className="rounded-xl bg-[#D4AF6A] px-3 py-1.5 text-[11px] font-semibold text-[#0B0712] transition hover:bg-[#ECD29E]"
                            >
                              เปิดไพ่แบบพิมพ์ถามต่อ
                            </button>
                          ) : activeTeller.discipline === "companion" ? (
                            <>
                              {(room.lastEndedCanContinueFree ||
                                !meStatus?.quota.exhausted) && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    const parentId = room.lastEndedCanContinueFree
                                      ? (room.lastEndedSessionId ?? undefined)
                                      : undefined;
                                    room.clearDisconnectNotice();
                                    void room.connect({
                                      fortuneTellerId: "ounjai",
                                      ...(parentId
                                        ? { continueFromSessionId: parentId }
                                        : {})
                                    });
                                  }}
                                  className="rounded-xl bg-[#6EC29C] px-3 py-1.5 text-[11px] font-semibold text-[#0B0712] transition hover:opacity-95"
                                >
                                  {room.lastEndedCanContinueFree
                                    ? "คุยเรื่องนี้ต่อ (ฟรีอีก 7 นาที)"
                                    : "คุยเรื่องนี้ต่อ"}
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => {
                                  room.clearDisconnectNotice();
                                  void handleEnterLineCompanionChat();
                                }}
                                className="rounded-xl border border-[#6EC29C]/50 bg-[#0E221D] px-3 py-1.5 text-[11px] font-semibold text-[#9EE3C4] transition hover:border-[#6EC29C]"
                              >
                                พิมพ์คุยกับอุ่นใจต่อในแชต LINE
                              </button>
                            </>
                          ) : (
                            <button
                              type="button"
                              onClick={() => {
                                room.clearDisconnectNotice();
                                setRoomMode("palm");
                              }}
                              className="rounded-xl bg-[#D4AF6A] px-3 py-1.5 text-[11px] font-semibold text-[#0B0712] transition hover:bg-[#ECD29E]"
                            >
                              สแกนดูลายมืออีกครั้ง
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={room.clearDisconnectNotice}
                            className="rounded-xl border border-[#2E2245] bg-[#1E1530] px-3 py-1.5 text-[11px] font-medium text-[#B0A2C6] transition hover:text-[#F5F0FA]"
                          >
                            รับทราบ
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {room.errorInfo && (
                  <div className="rounded-2xl border border-[#E07A85]/45 bg-[#27131D] p-3.5 text-left text-xs text-[#F5F0FA]">
                    <div className="flex items-start gap-2.5">
                      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#E07A85]" />
                      <div className="space-y-2">
                        <p className="leading-relaxed">{room.errorInfo.message}</p>
                        {showIosFallback && (
                          <div className="space-y-2 border-t border-[#E07A85]/25 pt-2 text-[11px] text-[#B0A2C6]">
                            <p>
                              บน iPhone: ตรวจสิทธิ์ไมค์ที่{" "}
                              <span className="font-semibold text-[#F5F0FA]">
                                Settings &gt; Privacy &gt; Microphone &gt; LINE
                              </span>{" "}
                              หรือกดเปิดใน Safari ด้านล่าง
                            </p>
                            <button
                              type="button"
                              onClick={liffEnv.openExternalBrowser}
                              className="inline-flex items-center gap-1.5 rounded-xl bg-[#E07A85] px-3 py-1.5 font-semibold text-[#0B0712]"
                            >
                              <ExternalLink className="h-3.5 w-3.5" />
                              เปิดในเบราว์เซอร์ Safari
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            ) : room.palmScanRequest !== null ? (
              /* State A (Palmistry): Full-Focus In-Call Palm Capture */
              <InCallPalmBoard
                scanRequest={room.palmScanRequest}
                palmResult={room.inCallPalmResult}
                submitting={room.submittingPalm}
                scanError={room.palmScanError}
                tellerName={activeTeller.name}
                tellerShortName={activeTeller.shortName}
                onSubmitPalm={(file, side) => void room.submitInCallPalm(file, side)}
                onCancelScan={room.cancelPalmScan}
              />
            ) : room.cardDrawRequest !== null ? (
              /* State A (Tarot): Full-Focus Card Picker (submit CTA pinned right at bottom thumb zone) */
              <TarotBoard
                pinActionsToBottom
                spread={room.activeSpread}
                question={room.cardDrawRequest.question}
                submitting={room.submittingCards}
                revealedCards={null}
                tellerName={activeTeller.name}
                tellerShortName={activeTeller.shortName}
                onSubmit={(picks) => void room.submitCardDraw(picks)}
                onCancel={room.cancelCardDraw}
              />
            ) : room.inCallPalmResult !== null ? (
              /* State C (Palmistry): Annotated Palm + Live Reading */
              <div className="relative flex flex-1 min-h-0 flex-col">
                <div
                  ref={voiceScrollRef}
                  onScroll={handleVoiceScroll}
                  className="flex-1 min-h-0 overflow-y-auto overscroll-y-contain pb-4"
                >
                  <InCallPalmBoard
                    scanRequest={null}
                    palmResult={room.inCallPalmResult}
                    submitting={false}
                    scanError={null}
                    tellerName={activeTeller.name}
                    tellerShortName={activeTeller.shortName}
                    onSubmitPalm={(file, side) => void room.submitInCallPalm(file, side)}
                    onCancelScan={room.cancelPalmScan}
                  />

                  <section className="pt-3.5 text-left">
                    <div className="mb-2.5 flex items-center gap-1.5 text-xs font-medium text-[#ECD29E]">
                      <MessageSquare className="h-3.5 w-3.5" />
                      <span>คำทำนายลายมือจาก{activeTeller.name}</span>
                    </div>
                    {renderCallDialogue(`${activeTeller.name}กำลังอ่านเส้นลายมือสักครู่นะคะ...`)}
                  </section>
                </div>

                {userScrolledUp && room.transcripts.length > 0 && (
                  <button
                    type="button"
                    onClick={jumpToLatest}
                    className="absolute right-0 bottom-3 z-10 inline-flex items-center gap-1.5 rounded-full border border-[#D4AF6A]/65 bg-[#140E20]/95 px-3 py-1.5 text-xs font-medium text-[#ECD29E] shadow-lg transition hover:border-[#D4AF6A]"
                  >
                    <ArrowDown className="h-3.5 w-3.5" />
                    คำทำนายล่าสุด
                  </button>
                )}
              </div>
            ) : room.revealedCards && room.revealedCards.length > 0 ? (
              /* State C: Revealed Cards + Live Reading (Single Unified Scroll + Smart Auto-Scroll) */
              <div className="relative flex flex-1 min-h-0 flex-col">
                <div
                  ref={voiceScrollRef}
                  onScroll={handleVoiceScroll}
                  className="flex-1 min-h-0 overflow-y-auto overscroll-y-contain pb-4"
                >
                  <TarotBoard
                    pinActionsToBottom
                    spread={room.activeSpread}
                    question=""
                    submitting={room.submittingCards}
                    revealedCards={room.revealedCards}
                    tellerName={activeTeller.name}
                    tellerShortName={activeTeller.shortName}
                    onSubmit={(picks) => void room.submitCardDraw(picks)}
                  />

                  <section className="pt-3.5 text-left">
                    <div className="mb-2.5 flex items-center gap-1.5 text-xs font-medium text-[#ECD29E]">
                      <MessageSquare className="h-3.5 w-3.5" />
                      <span>คำทำนายจาก{activeTeller.name}</span>
                    </div>
                    {renderCallDialogue(`${activeTeller.name}กำลังพิจารณาหน้าไพ่สักครู่นะคะ...`)}
                  </section>
                </div>

                {userScrolledUp && room.transcripts.length > 0 && (
                  <button
                    type="button"
                    onClick={jumpToLatest}
                    className="absolute right-0 bottom-3 z-10 inline-flex items-center gap-1.5 rounded-full border border-[#D4AF6A]/65 bg-[#140E20]/95 px-3 py-1.5 text-xs font-medium text-[#ECD29E] shadow-lg transition hover:border-[#D4AF6A]"
                  >
                    <ArrowDown className="h-3.5 w-3.5" />
                    คำทำนายล่าสุด
                  </button>
                )}
              </div>
            ) : (
              /* State B: Active Voice Chat (Fixed Option C Avatar + Single Scroll Chat) */
              <div className="flex flex-1 min-h-0 flex-col">
                <div className="flex shrink-0 flex-col items-center pt-2.5 pb-2.5 text-center">
                  <TalkingAvatar
                    size="lg"
                    avatarUrl={activeTeller.avatarUrl}
                    name={activeTeller.name}
                    aiSpeaking={room.aiSpeaking}
                    aiThinking={room.aiThinking}
                    aiLevel={room.aiLevel}
                    pttActive={room.pttActive}
                    micLevel={room.micLevel}
                    status={room.status}
                  />

                  <p className="font-display mt-2.5 text-base font-medium text-[#F5F0FA]">
                    {statusText}
                  </p>

                  {room.status === "connected" &&
                    room.aiThinking &&
                    !room.aiSpeaking && (
                      <div
                        className={`mt-1.5 inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-medium ${
                          activeTeller.discipline === "companion"
                            ? "border-[#6EC29C]/45 bg-[#10221C] text-[#9EE3C4]"
                            : "border-[#B8A3E3]/45 bg-[#1E1530] text-[#B8A3E3]"
                        }`}
                      >
                        <span
                          className={`h-2 w-2 animate-pulse rounded-full ${
                            activeTeller.discipline === "companion"
                              ? "bg-[#6EC29C]"
                              : "bg-[#B8A3E3]"
                          }`}
                        />
                        {activeTeller.discipline === "companion"
                          ? "อุ่นใจรับฟังแล้ว กำลังตอบกลับ..."
                          : `${activeTeller.shortName}กำลังเรียบเรียงคำตอบ...`}
                      </div>
                    )}
                </div>

                <div className="relative flex-1 min-h-0 border-t border-[#2E2245]/75">
                  <div
                    ref={voiceScrollRef}
                    onScroll={handleVoiceScroll}
                    className="h-full overflow-y-auto overscroll-y-contain py-3 text-left text-[15px] leading-relaxed"
                  >
                    <div
                      className={`mb-2 flex items-center gap-1.5 text-xs font-medium ${
                        activeTeller.discipline === "companion"
                          ? "text-[#6EC29C]"
                          : "text-[#ECD29E]"
                      }`}
                    >
                      <MessageSquare className="h-3.5 w-3.5" />
                      <span>บทสนทนากับ{activeTeller.name}</span>
                    </div>

                    {renderCallDialogue(
                      activeTeller.discipline === "companion"
                        ? "แตะปุ่มไมค์ด้านล่าง 1 ครั้งเพื่อเล่าให้อุ่นใจฟัง แล้วแตะอีกครั้งเพื่อส่งค่ะ"
                        : `กดปุ่มไมค์ด้านล่างค้างไว้เพื่อพูดถาม${activeTeller.shortName}ได้เลยค่ะ`
                    )}
                  </div>

                  {userScrolledUp && room.transcripts.length > 0 && (
                    <button
                      type="button"
                      onClick={jumpToLatest}
                      className="absolute right-0 bottom-3 z-10 inline-flex items-center gap-1.5 rounded-full border border-[#D4AF6A]/65 bg-[#140E20]/95 px-3 py-1.5 text-xs font-medium text-[#ECD29E] shadow-lg transition hover:border-[#D4AF6A]"
                    >
                      <ArrowDown className="h-3.5 w-3.5" />
                      ข้อความล่าสุด
                    </button>
                  )}
                </div>
              </div>
            )}
          </main>

          {/* Locked-Height Voice Call Controls Footer (hidden while full-focus Card Picker or Palm Scanner owns the bottom zone) */}
          {room.status !== "idle" && !room.cardDrawRequest && !room.palmScanRequest && (
            <footer className="z-10 -mx-4 shrink-0 border-t border-[#2E2245] bg-[#0B0712] px-4 pt-2.5 pb-[max(0.85rem,env(safe-area-inset-bottom))] shadow-[0_-10px_28px_rgba(0,0,0,0.72)]">
              {room.status === "connected" ? (
                <HoldToSpeakButton
                  disabled={room.wrappingUp}
                  disabledLabel="กำลังรอสรุปปิดท้ายก่อนวางสาย..."
                  tapToTalk={activeTeller.discipline === "companion"}
                  pttActive={room.pttActive}
                  micLevel={room.micLevel}
                  aiSpeaking={room.aiSpeaking}
                  holdHint={room.holdHint}
                  showCardButton={activeTeller.discipline !== "companion"}
                  actionIcon={
                    activeTeller.discipline === "palmistry" || room.isPalmVoiceCall
                      ? "palm"
                      : "cards"
                  }
                  cardButtonLabel={
                    activeTeller.discipline === "palmistry" || room.isPalmVoiceCall
                      ? room.inCallPalmResult
                        ? "สแกนใหม่"
                        : "สแกนมือ"
                      : room.revealedCards
                        ? "เปิดไพ่เพิ่ม"
                        : "เปิดไพ่"
                  }
                  onHoldStart={room.startHoldToSpeak}
                  onHoldEnd={room.endHoldToSpeak}
                  onHangup={() => room.disconnect("completed")}
                  onOpenCards={() => {
                    if (
                      activeTeller.discipline === "palmistry" ||
                      room.isPalmVoiceCall
                    ) {
                      room.openManualPalmScan();
                    } else {
                      room.openManualCardDraw("3_cards");
                    }
                  }}
                />
              ) : (
                <button
                  type="button"
                  onClick={() => room.disconnect("aborted")}
                  className="flex w-full items-center justify-center gap-2 rounded-2xl border border-[#2E2245] bg-[#140E20] py-3.5 text-sm font-medium text-[#F5F0FA] transition hover:border-[#E07A85]"
                >
                  <PhoneOff className="h-4 w-4 text-[#E07A85]" /> ยกเลิก / กลับหน้าหลัก
                </button>
              )}

              {isDebugMode && (
                <div className="mt-2.5 rounded-xl border border-[#2E2245] bg-[#140E20]">
                  <button
                    type="button"
                    onClick={() => setLogsOpen((v) => !v)}
                    className="flex w-full items-center justify-between px-3 py-2 text-xs text-[#B0A2C6]"
                  >
                    <span className="tabular-nums">บันทึกสถานะ ({room.logs.length})</span>
                    {logsOpen ? (
                      <ChevronUp className="h-4 w-4" />
                    ) : (
                      <ChevronDown className="h-4 w-4" />
                    )}
                  </button>
                  {logsOpen && (
                    <div className="max-h-36 overflow-y-auto border-t border-[#2E2245] px-3 py-2 font-mono text-[11px] text-[#F5F0FA]">
                      {room.logs.length === 0 ? (
                        <div className="text-[#B0A2C6]">ยังไม่มีบันทึกเหตุการณ์</div>
                      ) : (
                        room.logs.map((line, idx) => (
                          <div key={idx} className="truncate py-0.5">
                            {line}
                          </div>
                        ))
                      )}
                    </div>
                  )}
                </div>
              )}
            </footer>
          )}
        </>
      )}

      {/* Clean Mobile Bottom Tab Bar (hidden while voice call, reading, or post-call summary is active) */}
      {!isBusy && !(activeTab === "room" && roomMode === "voice" && room.lastEndedSessionId) && (
        <nav
          aria-label="เมนูหลัก"
          className="sticky bottom-0 z-20 -mx-5 mt-auto border-t border-[#2E2245] bg-[#0B0712] px-4 pt-2 pb-[max(0.75rem,env(safe-area-inset-bottom))] shadow-[0_-10px_28px_rgba(0,0,0,0.72)]"
        >
          <div className={`grid gap-1 ${isAdmin ? "grid-cols-3" : "grid-cols-2"}`}>
            <button
              type="button"
              onClick={() => {
                setActiveTab("room");
              }}
              className={`flex flex-col items-center justify-center gap-1 rounded-xl py-1.5 text-[11px] font-medium transition ${
                activeTab === "room"
                  ? "text-[#ECD29E]"
                  : "text-[#B0A2C6] hover:text-[#F5F0FA]"
              }`}
            >
              <Moon className="h-4 w-4" />
              <span>หน้าหลัก</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("history")}
              className={`flex flex-col items-center justify-center gap-1 rounded-xl py-1.5 text-[11px] font-medium transition ${
                activeTab === "history"
                  ? "text-[#ECD29E]"
                  : "text-[#B0A2C6] hover:text-[#F5F0FA]"
              }`}
            >
              <History className="h-4 w-4" />
              <span>สมุดบันทึกดวง</span>
            </button>
            {isAdmin && (
              <button
                type="button"
                onClick={() => setActiveTab("admin")}
                className={`flex flex-col items-center justify-center gap-1 rounded-xl py-1.5 text-[11px] font-medium transition ${
                  activeTab === "admin"
                    ? "text-[#ECD29E]"
                    : "text-[#B0A2C6] hover:text-[#F5F0FA]"
                }`}
              >
                <Shield className="h-4 w-4" />
                <span>จัดการระบบ</span>
              </button>
            )}
          </div>
        </nav>
      )}
      <MysticLoadingOverlay
        open={
          room.status === "connecting" ||
          room.submittingCards ||
          room.submittingPalm ||
          room.finalizingCall
        }
        variant={
          room.submittingPalm
            ? "palmistry"
            : room.submittingCards
              ? "tarot"
              : "cosmic"
        }
        stages={
          room.status === "connecting"
            ? [
                "กำลังเตรียมไมโครโฟนและห้องสนทนา...",
                `กำลังเชื่อมต่อสายกับ${activeTeller.name}...`
              ]
            : room.submittingPalm
              ? [
                  "กำลังตรวจจับร่องลายมือและส่งให้คำออยอ่าน...",
                  `กำลังวิเคราะห์ 6 เส้นสำคัญบนฝ่ามือให้${activeTeller.shortName}...`
                ]
              : room.submittingCards
                ? [
                    "กำลังบันทึกหน้าไพ่ที่คุณเลือก...",
                    `กำลังส่งหน้าไพ่ให้${activeTeller.name}ทำนาย...`
                  ]
                : activeTeller.discipline === "companion"
                  ? [
                      "กำลังจัดทำบันทึกกำลังใจจากอุ่นใจ...",
                      "กำลังส่งบันทึกกำลังใจเข้าแชต LINE..."
                    ]
                  : [
                      "กำลังสรุปคำทำนายจากรอบสนทนา...",
                      "กำลังสร้างการ์ดสรุปสวยๆ ให้คุณ..."
                    ]
        }
      />
      <ProfileOnboardingModal
        open={Boolean(
          liffEnv.idToken &&
            meStatus &&
            meStatus.isBetaAllowed &&
            activeTab !== "admin" &&
            room.status === "idle" &&
            !textSessionActive &&
            !palmSessionActive &&
            !companionSessionActive &&
            (activeTeller.discipline === "companion"
              ? !meStatus.user?.nickname?.trim()
              : !meStatus.user?.nickname?.trim() ||
                !meStatus.user?.birth_date?.trim())
        )}
        idToken={liffEnv.idToken ?? ""}
        initialNickname={meStatus?.user?.nickname}
        initialBirthDate={meStatus?.user?.birth_date}
        requireBirthDate={activeTeller.discipline !== "companion"}
        onCompleted={(updatedUser) => {
          setMeStatus((prev) => (prev ? { ...prev, user: updatedUser } : prev));
          refreshMeStatus();
        }}
      />
    </div>
  );
}

export default App;
