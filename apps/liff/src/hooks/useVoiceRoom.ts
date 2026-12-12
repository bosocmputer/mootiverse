import { useCallback, useEffect, useRef, useState } from "react";
import type {
  RevealedTarotCard,
  SpreadInfo,
  TarotPick
} from "../components/TarotBoard";
import { requestMicrophoneStream } from "../lib/audio-pcm";
import {
  LINE_CANVAS_COLORS,
  LINE_LABELS,
  type PalmAnalysisResult,
  renderAnnotatedPalmArtifact
} from "../lib/palm-canvas";
import { preparePalmImage } from "../lib/palm-detector";
import { syncSessionPalmImage } from "../lib/session-summary";
import type { ShareCardData } from "../lib/share-card-canvas";
import { type FortuneTellerId, getFortuneTeller } from "../lib/tellers";
import {
  type CardDrawRequest,
  type PalmScanRequest,
  type PttAudioTurnEvent,
  type SpreadType,
  type TranscriptEntryEvent,
  useGeminiLive
} from "./useGeminiLive";
import { useOpenAIRealtime } from "./useOpenAIRealtime";

export type VoiceProviderId = "gemini" | "openai";
export type VoiceRoomStatus = "idle" | "connecting" | "connected" | "error";

export interface ProviderOption {
  id: VoiceProviderId;
  label: string;
  configured: boolean;
  model: string;
  voice: string;
}

export interface VoiceErrorInfo {
  kind: "mic_permission" | "no_mic" | "insecure" | "api" | "unknown";
  message: string;
}

export interface TranscriptItem {
  id: string;
  role: "user" | "assistant";
  text: string;
  final: boolean;
  latencyMs?: number;
  durationMs?: number;
  time: string;
}

type SessionApiResponse =
  | {
      sessionId?: string;
      spreads?: Record<SpreadType, SpreadInfo>;
      provider: "gemini";
      token: string;
      model: string;
      voice: string;
      wsUrl: string;
      maxSessionSeconds: number;
      canContinueFree?: boolean;
      isContinuation?: boolean;
    }
  | {
      sessionId?: string;
      spreads?: Record<SpreadType, SpreadInfo>;
      provider: "openai";
      token: string;
      model: string;
      voice: string;
      webrtcUrl: string;
      maxSessionSeconds: number;
      canContinueFree?: boolean;
      isContinuation?: boolean;
    }
  | { error: string };

export const DEFAULT_SPREADS: Record<SpreadType, SpreadInfo> = {
  "1_card": {
    id: "1_card",
    name: "เปิดไพ่ 1 ใบ (คำตอบหลัก)",
    description: "คำตอบหลัก / พลังงานวันนี้",
    cardCount: 1,
    positions: ["คำตอบหลัก / พลังงานวันนี้"]
  },
  "3_cards": {
    id: "3_cards",
    name: "เปิดไพ่ 3 ใบ (โหมดหลัก)",
    description: "ภาพรวมสถานการณ์และทางออก",
    cardCount: 3,
    positions: ["สถานการณ์ / อดีต", "ปัจจุบัน / อุปสรรค", "แนวโน้ม / คำแนะนำ"]
  },
  "5_cards": {
    id: "5_cards",
    name: "เปิดไพ่ 5 ใบ (เจาะลึก)",
    description: "เจาะลึกประเด็นซับซ้อน",
    cardCount: 5,
    positions: [
      "สถานการณ์ปัจจุบัน",
      "สิ่งที่ซ่อนอยู่",
      "อุปสรรค",
      "คำแนะนำ",
      "บทสรุป"
    ]
  },
  "10_cards": {
    id: "10_cards",
    name: "เปิดไพ่ 10 ใบ (เซลติกครอส)",
    description: "กางไพ่แบบครบชุดเจาะลึกทุกมิติ ทั้งรากฐาน ความหวัง และผลลัพธ์ระยะยาว",
    cardCount: 10,
    positions: [
      "1. สถานการณ์ปัจจุบัน",
      "2. แรงต้าน / สิ่งที่พาดผ่าน",
      "3. เป้าหมาย / สิ่งที่คาดหวัง",
      "4. รากฐาน / จิตใต้สำนึก",
      "5. อดีตที่ผ่านมา",
      "6. อนาคตอันใกล้",
      "7. ตัวตนและทัศนคติของคุณ",
      "8. สภาพแวดล้อมและคนรอบข้าง",
      "9. ความหวังและความกังวล",
      "10. บทสรุปและผลลัพธ์"
    ]
  },
  love_couple: {
    id: "love_couple",
    name: "ความรักแบบคู่ (5 ใบ)",
    description: "ดูดวงความรักระหว่างคุณกับอีกฝ่าย พร้อมพื้นดวงวันเกิดทั้งสองคน",
    cardCount: 5,
    positions: [
      "ความรู้สึกของคุณ",
      "ความรู้สึกของอีกฝ่าย",
      "จุดเชื่อมโยงและแรงดึงดูด",
      "อุปสรรคหรือสิ่งที่ต้องระวัง",
      "แนวโน้มความสัมพันธ์"
    ]
  },
  zodiac_forecast: {
    id: "zodiac_forecast",
    name: "ดวง 12 ราศี รายเดือน/รายปี (4 ใบ)",
    description: "เช็กภาพรวมการงาน การเงิน ความรัก และวิธีเสริมดวงตามราศี",
    cardCount: 4,
    positions: [
      "การงานและโอกาส",
      "การเงินและโชคลาภ",
      "ความรักและคนรอบข้าง",
      "สิ่งที่ต้องระวังและวิธีเสริมดวง"
    ]
  }
};

function classifyError(err: unknown): VoiceErrorInfo {
  if (err instanceof Error) {
    if (err.name === "NotAllowedError" || err.name === "PermissionDeniedError") {
      return {
        kind: "mic_permission",
        message: "ไม่ได้รับสิทธิ์ใช้ไมโครโฟน กรุณาอนุญาตไมค์สำหรับ LINE หรือเปิดใน Safari"
      };
    }
    if (err.name === "NotFoundError" || err.name === "DevicesNotFoundError") {
      return {
        kind: "no_mic",
        message: "ไม่พบอุปกรณ์ไมโครโฟนบนเครื่องนี้"
      };
    }
    if (err.name === "InsecureContextError") {
      return {
        kind: "insecure",
        message: err.message
      };
    }
    return { kind: "unknown", message: err.message };
  }
  return { kind: "unknown", message: String(err) };
}

function createSessionId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

export interface EndedVoiceReading {
  sessionId: string;
  spreadName: string;
  headline: string;
  overview: string;
  advice?: string;
  cards: RevealedTarotCard[];
}

export interface InCallPalmResult {
  photoDataUrl: string;
  creaseMapDataUrl?: string | null;
  annotatedDataUrl: string | null;
  analysis: PalmAnalysisResult;
}

export interface PalmScanErrorInfo {
  code?: string;
  message: string;
  tip?: string;
  detectedHand?: "right" | "left";
}

export interface UseVoiceRoomParams {
  idToken: string | null;
  initialTopic: string | null;
  fortuneTellerId?: FortuneTellerId;
  onAuthExpired?: () => void;
}

export interface VoiceConnectOptions {
  fortuneTellerId?: FortuneTellerId;
  palmSessionId?: string;
  palmHeadline?: string;
  continueFromSessionId?: string;
  topic?: string;
}

export function useVoiceRoom({
  idToken,
  initialTopic,
  fortuneTellerId = "pan",
  onAuthExpired
}: UseVoiceRoomParams) {
  const [providers, setProviders] = useState<ProviderOption[]>([]);
  const [selectedProvider, setSelectedProvider] = useState<VoiceProviderId>("gemini");
  const [allowSwitch, setAllowSwitch] = useState(true);
  const [status, setStatus] = useState<VoiceRoomStatus>("idle");
  const [pttActive, setPttActiveState] = useState(false);
  const [speakerVolume, setSpeakerVolumeState] = useState(0.72);
  const [aiSpeaking, setAiSpeaking] = useState(false);
  const [aiLevel, setAiLevel] = useState(0);
  const [aiThinking, setAiThinking] = useState(false);
  const [pttSendHint, setPttSendHint] = useState(false);
  const [holdHint, setHoldHint] = useState<string | null>(null);
  const [micLevel, setMicLevel] = useState(0);
  const [micChunksSent, setMicChunksSent] = useState(0);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [maxSessionSeconds, setMaxSessionSeconds] = useState(420);
  const [companionMaxSessionSeconds, setCompanionMaxSessionSeconds] = useState(420);
  const [timeWarningActive, setTimeWarningActive] = useState(false);
  const [wrappingUp, setWrappingUp] = useState(false);
  const [errorInfo, setErrorInfo] = useState<VoiceErrorInfo | null>(null);
  const [disconnectNotice, setDisconnectNotice] = useState<string | null>(null);
  const [micWarning, setMicWarning] = useState<string | null>(null);
  const [logs, setLogs] = useState<string[]>([]);
  const [transcripts, setTranscripts] = useState<TranscriptItem[]>([]);
  const [cardDrawRequest, setCardDrawRequest] = useState<CardDrawRequest | null>(null);
  const [submittingCards, setSubmittingCards] = useState(false);
  const [revealedCards, setRevealedCards] = useState<RevealedTarotCard[] | null>(null);
  const [palmScanRequest, setPalmScanRequest] = useState<PalmScanRequest | null>(null);
  const [submittingPalm, setSubmittingPalm] = useState(false);
  const [palmScanError, setPalmScanError] = useState<PalmScanErrorInfo | null>(null);
  const [inCallPalmResult, setInCallPalmResult] = useState<InCallPalmResult | null>(null);
  const [lastEndedSessionId, setLastEndedSessionId] = useState<string | null>(null);
  const [lastEndedCanContinueFree, setLastEndedCanContinueFree] = useState(false);
  const [lastEndedAtMs, setLastEndedAtMs] = useState<number | null>(null);
  const [lastEndedReading, setLastEndedReading] = useState<EndedVoiceReading | null>(null);
  const [lastEndedPalmShareData, setLastEndedPalmShareData] = useState<ShareCardData | null>(null);
  const [lastEndedWasPalm, setLastEndedWasPalm] = useState(false);
  const [isPalmVoiceCall, setIsPalmVoiceCall] = useState(false);
  const [finalizingCall, setFinalizingCall] = useState(false);
  const [spreads, setSpreads] = useState<Record<SpreadType, SpreadInfo>>(DEFAULT_SPREADS);

  const gemini = useGeminiLive();
  const openai = useOpenAIRealtime();
  const activeProviderRef = useRef<VoiceProviderId>("gemini");
  const localLogSessionIdRef = useRef<string>("");
  const dbSessionIdRef = useRef<string | null>(null);
  const currentCanContinueFreeRef = useRef(false);
  const isPalmVoiceCallRef = useRef(false);
  const palmScanRequestRef = useRef<PalmScanRequest | null>(null);
  const scanOrCardOverlayActiveRef = useRef(false);
  const inCallPalmResultRef = useRef<InCallPalmResult | null>(null);
  const lastEndedPalmShareDataRef = useRef<ShareCardData | null>(null);

  scanOrCardOverlayActiveRef.current =
    palmScanRequest !== null ||
    submittingPalm ||
    cardDrawRequest !== null ||
    submittingCards;
  const idTokenRef = useRef<string | null>(idToken);
  const elapsedSecondsRef = useRef(0);
  const connectedAtMsRef = useRef<number | null>(null);
  const transcriptsRef = useRef<TranscriptItem[]>([]);
  const usageRef = useRef({ promptTokens: 0, responseTokens: 0 });
  const oneMinWarnedRef = useRef(false);
  const aiSpeakingRef = useRef(false);
  const aiThinkingRef = useRef(false);
  const wrappingUpRef = useRef(false);
  const timedOutDispatchedRef = useRef(false);
  const lastActiveSpreadTypeRef = useRef<SpreadType>("3_cards");
  const revealedCardsRef = useRef<RevealedTarotCard[] | null>(null);
  const lastCardQuestionRef = useRef("");
  const spreadsRef = useRef<Record<SpreadType, SpreadInfo>>(DEFAULT_SPREADS);
  const connectingRef = useRef(false);
  const pttActiveRef = useRef(false);
  const holdHintTimerRef = useRef<number | null>(null);

  idTokenRef.current = idToken;
  spreadsRef.current = spreads;
  aiSpeakingRef.current = aiSpeaking;
  aiThinkingRef.current = aiThinking;
  const activeTellerMeta = getFortuneTeller(fortuneTellerId);
  const tellerRef = useRef(activeTellerMeta);
  tellerRef.current = activeTellerMeta;

  const sendDebugEvent = useCallback(
    (event: string, data?: Record<string, unknown>) => {
      fetch("/api/voice/debug-log", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sessionId: localLogSessionIdRef.current || undefined,
          event,
          data: {
            ...(dbSessionIdRef.current ? { dbSessionId: dbSessionIdRef.current } : {}),
            ...(data ?? {})
          }
        })
      }).catch(() => {});
    },
    []
  );

  const appendLog = useCallback((msg: string) => {
    const time = new Date().toLocaleTimeString("th-TH", { hour12: false });
    setLogs((prev) => [`[${time}] ${msg}`, ...prev].slice(0, 50));
  }, []);

  const sanitizeTranscriptForPersist = useCallback((items: TranscriptItem[]) => {
    return items.map((t) => ({
      role: t.role,
      text:
        t.role === "user" && !t.final && t.text === "กำลังถอดเสียงพูด..."
          ? "ข้อความเสียงของคุณ"
          : t.text,
      time: t.time,
      latencyMs: t.latencyMs,
      durationMs: t.durationMs
    }));
  }, []);

  const persistCheckpoint = useCallback(
    (items: TranscriptItem[]) => {
      const sid = dbSessionIdRef.current;
      const token = idTokenRef.current;
      if (!sid || !token) return;

      fetch(`/api/sessions/${sid}/checkpoint`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          durationSeconds: elapsedSecondsRef.current,
          usage: usageRef.current,
          transcript: sanitizeTranscriptForPersist(items)
        })
      }).catch(() => {});
    },
    [sanitizeTranscriptForPersist]
  );

  const endDbSession = useCallback(
    (endStatus: "completed" | "aborted" | "timeout", keepalive = false) => {
      const sid = dbSessionIdRef.current;
      const token = idTokenRef.current;
      if (!sid || !token) return;
      dbSessionIdRef.current = null;
      const wallSeconds = connectedAtMsRef.current
        ? Math.max(0, Math.round((Date.now() - connectedAtMsRef.current) / 1000))
        : 0;
      const durationSeconds = Math.max(elapsedSecondsRef.current, wallSeconds);
      const shouldPromptFeedback =
        (endStatus === "completed" || endStatus === "timeout") &&
        !keepalive &&
        (durationSeconds >= 10 || transcriptsRef.current.length > 0);
      const isPalmCall =
        isPalmVoiceCallRef.current ||
        Boolean(inCallPalmResultRef.current) ||
        Boolean(lastEndedPalmShareDataRef.current);
      isPalmVoiceCallRef.current = false;
      setIsPalmVoiceCall(false);
      if (shouldPromptFeedback) {
        setLastEndedSessionId(sid);
        setLastEndedCanContinueFree(currentCanContinueFreeRef.current);
        setLastEndedAtMs(Date.now());
        setLastEndedWasPalm(isPalmCall);
        const cardsSnapshot = revealedCardsRef.current;
        if (!isPalmCall && cardsSnapshot && cardsSnapshot.length > 0) {
          const assistantSummaries = transcriptsRef.current
            .filter((t) => t.role === "assistant" && t.text.trim().length > 0)
            .slice(-2)
            .map((t) => t.text.trim());
          const overview =
            assistantSummaries.join(" ") ||
            `คำทำนายไพ่ทาโร่จากการสนทนากับ${tellerRef.current.name}`;
          const spreadInfo = spreadsRef.current[lastActiveSpreadTypeRef.current];
          setLastEndedReading({
            sessionId: sid,
            spreadName: spreadInfo?.name ?? "เปิดไพ่ทาโร่",
            headline:
              lastCardQuestionRef.current.trim() ||
              initialTopic?.trim() ||
              `คำทำนายจาก${tellerRef.current.name}`,
            overview,
            cards: cardsSnapshot
          });
        } else {
          setLastEndedReading(null);
        }
      }

      const shouldAwaitSummary =
        !isPalmCall &&
        shouldPromptFeedback &&
        Boolean(revealedCardsRef.current && revealedCardsRef.current.length > 0);
      if (shouldAwaitSummary) {
        setFinalizingCall(true);
      }

      sendDebugEvent("session_end_sent", {
        dbSessionId: sid,
        endStatus,
        durationSeconds,
        turns: transcriptsRef.current.length,
        keepalive
      });

      fetch(`/api/sessions/${sid}/end`, {
        method: "POST",
        keepalive,
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          status: endStatus,
          durationSeconds,
          usage: usageRef.current,
          awaitSummary: shouldAwaitSummary,
          transcript: sanitizeTranscriptForPersist(transcriptsRef.current)
        })
      })
        .then((res) => (res.ok ? res.json() : null))
        .then(
          (
            body: {
              ok?: boolean;
              summary?: {
                headline?: string;
                overview?: string;
                advice?: string;
              } | null;
            } | null
          ) => {
            if (shouldAwaitSummary && body?.summary?.overview) {
              setLastEndedReading((prev) =>
                prev && prev.sessionId === sid
                  ? {
                      ...prev,
                      headline: body.summary!.headline?.trim() || prev.headline,
                      overview: body.summary!.overview!.trim(),
                      advice: body.summary!.advice?.trim() || undefined
                    }
                  : prev
              );
            }
          }
        )
        .catch(() => {})
        .finally(() => {
          if (shouldAwaitSummary) {
            setFinalizingCall(false);
          }
        });
    },
    [sanitizeTranscriptForPersist]
  );

  const upsertTranscriptById = useCallback(
    (id: string, text: string, final: boolean, shouldCheckpoint = false) => {
      setTranscripts((prev) => {
        const idx = prev.findIndex((item) => item.id === id);
        if (idx === -1) return prev;
        const next = [...prev];
        next[idx] = {
          ...next[idx]!,
          text,
          final
        };
        const sliced = next.slice(-40);
        transcriptsRef.current = sliced;
        if (shouldCheckpoint) {
          persistCheckpoint(sliced);
        }
        return sliced;
      });
    },
    [persistCheckpoint]
  );

  const handlePttAudioCaptured = useCallback(
    async (event: PttAudioTurnEvent) => {
      const nowTime = new Date().toLocaleTimeString("th-TH", { hour12: false });
      const fallbackLabel = `ข้อความเสียงของคุณ (${Math.max(1, Math.round(event.durationMs / 1000))} วิ)`;

      setTranscripts((prev) => {
        const next = [
          ...prev,
          {
            id: event.turnId,
            role: "user" as const,
            text: "กำลังถอดเสียงพูด...",
            final: false,
            time: nowTime
          }
        ];
        const sliced = next.slice(-40);
        transcriptsRef.current = sliced;
        return sliced;
      });

      const sid = dbSessionIdRef.current;
      const token = idTokenRef.current;
      if (!sid || !token) {
        upsertTranscriptById(event.turnId, fallbackLabel, true, false);
        return;
      }

      const controller = new AbortController();
      const timeoutId = window.setTimeout(() => controller.abort(), 9000);
      try {
        const formData = new FormData();
        formData.append("audio", event.wavBlob, "turn.wav");
        const res = await fetch(`/api/sessions/${sid}/transcribe`, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${token}`
          },
          body: formData,
          signal: controller.signal
        });
        const body = (await res.json().catch(() => null)) as { text?: string } | null;
        const cleanText = res.ok && typeof body?.text === "string" ? body.text.trim() : "";
        upsertTranscriptById(
          event.turnId,
          cleanText.length > 0 ? cleanText : fallbackLabel,
          true,
          true
        );
      } catch {
        upsertTranscriptById(event.turnId, fallbackLabel, true, true);
      } finally {
        window.clearTimeout(timeoutId);
      }
    },
    [upsertTranscriptById]
  );

  const handleTranscript = useCallback(
    (entry: TranscriptEntryEvent) => {
      const nowTime = new Date().toLocaleTimeString("th-TH", { hour12: false });
      setTranscripts((prev) => {
        const next = [...prev];
        const last = next[next.length - 1];
        if (last && last.role === entry.role && !last.final) {
          next[next.length - 1] = {
            ...last,
            text: entry.text,
            final: entry.final,
            latencyMs: entry.latencyMs ?? last.latencyMs,
            durationMs: entry.durationMs ?? last.durationMs
          };
        } else {
          next.push({
            id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            role: entry.role,
            text: entry.text,
            final: entry.final,
            latencyMs: entry.latencyMs,
            durationMs: entry.durationMs,
            time: nowTime
          });
        }
        const sliced = next.slice(-40);
        transcriptsRef.current = sliced;
        if (entry.final && entry.role === "assistant") {
          persistCheckpoint(sliced);
        }
        return sliced;
      });
    },
    [persistCheckpoint]
  );

  useEffect(() => {
    fetch("/api/voice/providers")
      .then((res) => res.json())
      .then(
        (data: {
          defaultProvider: VoiceProviderId;
          allowSwitch: boolean;
          maxSessionSeconds?: number;
          companionMaxSessionSeconds?: number;
          providers: ProviderOption[];
        }) => {
          setProviders(data.providers);
          setSelectedProvider(data.defaultProvider);
          setAllowSwitch(data.allowSwitch);
          if (typeof data.maxSessionSeconds === "number") {
            setMaxSessionSeconds(data.maxSessionSeconds);
          }
          if (typeof data.companionMaxSessionSeconds === "number") {
            setCompanionMaxSessionSeconds(data.companionMaxSessionSeconds);
          }
        }
      )
      .catch((err: unknown) => {
        appendLog(
          `โหลดรายการ provider ไม่สำเร็จ: ${err instanceof Error ? err.message : String(err)}`
        );
      });
  }, [appendLog]);

  const disconnect = useCallback(
    (
      endStatus: "completed" | "aborted" | "timeout" = "completed",
      keepalive = false
    ) => {
      connectingRef.current = false;
      if (localLogSessionIdRef.current) {
        sendDebugEvent("client_disconnect", {
          provider: activeProviderRef.current,
          endStatus
        });
      }
      endDbSession(endStatus, keepalive);
      pttActiveRef.current = false;
      gemini.setPttActive(false, { cancel: true });
      gemini.disconnect();
      openai.disconnect();
      setPttActiveState(false);
      setAiSpeaking(false);
      setAiLevel(0);
      setAiThinking(false);
      setPttSendHint(false);
      setHoldHint(null);
      if (holdHintTimerRef.current !== null) {
        window.clearTimeout(holdHintTimerRef.current);
        holdHintTimerRef.current = null;
      }
      setCardDrawRequest(null);
      setRevealedCards(null);
      setSubmittingCards(false);
      palmScanRequestRef.current = null;
      setPalmScanRequest(null);
      setSubmittingPalm(false);
      setPalmScanError(null);
      inCallPalmResultRef.current = null;
      setInCallPalmResult(null);
      setMicLevel(0);
      setTimeWarningActive(false);
      wrappingUpRef.current = false;
      setWrappingUp(false);
      setStatus("idle");
    },
    [endDbSession, gemini, openai, sendDebugEvent]
  );

  useEffect(() => {
    if (status !== "connected") {
      connectedAtMsRef.current = null;
      elapsedSecondsRef.current = 0;
      setElapsedSeconds(0);
      oneMinWarnedRef.current = false;
      setTimeWarningActive(false);
      wrappingUpRef.current = false;
      setWrappingUp(false);
      timedOutDispatchedRef.current = false;
      return;
    }

    const SOFT_GRACE_SECONDS = 25;
    connectedAtMsRef.current = Date.now();
    const timer = window.setInterval(() => {
      const startMs = connectedAtMsRef.current ?? Date.now();
      const next = Math.max(1, Math.floor((Date.now() - startMs) / 1000));
      elapsedSecondsRef.current = next;
      setElapsedSeconds(next);

      const isCompanion = tellerRef.current.discipline === "companion";
      const warnLeadSec = 60;

      if (
        !oneMinWarnedRef.current &&
        maxSessionSeconds >= 90 &&
        next >= maxSessionSeconds - warnLeadSec
      ) {
        oneMinWarnedRef.current = true;
        setTimeWarningActive(true);
        appendLog(
          isCompanion
            ? "เหลือเวลาอีก 1 นาที — แจ้งอุ่นใจสรุปประเด็นและก้าวเล็กๆ"
            : `เหลือเวลาอีก 1 นาที — แจ้ง${tellerRef.current.name}สรุปท้ายสาย`
        );
        if (activeProviderRef.current === "gemini") {
          gemini.sendOneMinuteWarning(isCompanion);
        } else {
          openai.sendOneMinuteWarning(isCompanion);
        }
      }

      if (next >= maxSessionSeconds && !timedOutDispatchedRef.current) {
        if (!wrappingUpRef.current) {
          wrappingUpRef.current = true;
          setWrappingUp(true);
          if (pttActiveRef.current) {
            pttActiveRef.current = false;
            setPttActiveState(false);
            gemini.setPttActive(false, { cancel: false });
          }
          appendLog("ครบเวลาสาย — รอพูดปิดท้ายก่อนวางสาย...");
        }

        const aiBusy = aiSpeakingRef.current || aiThinkingRef.current;
        if (!aiBusy || next >= maxSessionSeconds + SOFT_GRACE_SECONDS) {
          timedOutDispatchedRef.current = true;
          appendLog("ครบเวลาจำกัด — วางสายและส่งการ์ดสรุปเข้าแชต LINE");
          sendDebugEvent("hard_cutoff", {
            elapsedSeconds: next,
            maxSessionSeconds,
            waitedForSpeechEnd: next > maxSessionSeconds
          });
          setDisconnectNotice(
            isCompanion
              ? "ครบเวลาสนทนารอบนี้แล้วนะคะ อุ่นใจส่งสรุปประเด็นและก้าวเล็กๆ ที่คุยกันไว้เข้าแชต LINE ให้แล้ว สามารถกดปุ่มด้านล่างเพื่อพิมพ์คุยต่อฟรีในแชต LINE ได้เลยค่ะ"
              : `ครบเวลาสนทนารอบนี้แล้วนะคะ ${tellerRef.current.shortName}กำลังส่งการ์ดสรุปเข้าแชต LINE ไว้ให้เรียบร้อยแล้วค่ะ`
          );
          disconnect("timeout");
        }
      }
    }, 1000);
    return () => window.clearInterval(timer);
  }, [appendLog, disconnect, gemini, maxSessionSeconds, openai, sendDebugEvent, status]);

  useEffect(() => {
    const handleUnload = () => {
      endDbSession("aborted", true);
      gemini.disconnect();
      openai.disconnect();
    };
    window.addEventListener("pagehide", handleUnload);
    window.addEventListener("beforeunload", handleUnload);
    return () => {
      window.removeEventListener("pagehide", handleUnload);
      window.removeEventListener("beforeunload", handleUnload);
    };
  }, [endDbSession, gemini, openai]);

  useEffect(() => {
    if (status !== "connected") return;
    let hiddenTimer: number | null = null;

    const handleVisibility = () => {
      if (document.visibilityState === "hidden") {
        if (hiddenTimer === null) {
          const graceMs = scanOrCardOverlayActiveRef.current ? 90_000 : 45_000;
          hiddenTimer = window.setTimeout(() => {
            hiddenTimer = null;
            sendDebugEvent("auto_disconnect_hidden", {
              elapsedSeconds: elapsedSecondsRef.current,
              duringScanOrCards: scanOrCardOverlayActiveRef.current
            });
            disconnect("completed", true);
          }, graceMs);
        }
      } else {
        if (hiddenTimer !== null) {
          window.clearTimeout(hiddenTimer);
          hiddenTimer = null;
        }
        gemini.resumeAudioContext();
      }
    };

    document.addEventListener("visibilitychange", handleVisibility);
    return () => {
      document.removeEventListener("visibilitychange", handleVisibility);
      if (hiddenTimer !== null) {
        window.clearTimeout(hiddenTimer);
      }
    };
  }, [disconnect, gemini, sendDebugEvent, status]);

  const startHoldToSpeak = useCallback(() => {
    if (
      status !== "connected" ||
      cardDrawRequest !== null ||
      palmScanRequest !== null ||
      pttActiveRef.current
    ) {
      return;
    }
    if (holdHintTimerRef.current !== null) {
      window.clearTimeout(holdHintTimerRef.current);
      holdHintTimerRef.current = null;
    }
    setHoldHint(null);
    pttActiveRef.current = true;
    setPttActiveState(true);
    if (activeProviderRef.current === "gemini") {
      gemini.setPttActive(true);
    } else {
      openai.setMuted(false);
    }
    sendDebugEvent("ptt_hold_start");
    appendLog("กำลังรับเสียงพูด...");
  }, [appendLog, cardDrawRequest, gemini, openai, palmScanRequest, sendDebugEvent, status]);

  const endHoldToSpeak = useCallback(
    (opts?: { cancel?: boolean; tooShort?: boolean }) => {
      if (!pttActiveRef.current) return;
      const cancel = Boolean(opts?.cancel || opts?.tooShort);
      pttActiveRef.current = false;
      setPttActiveState(false);
      if (activeProviderRef.current === "gemini") {
        gemini.setPttActive(false, { cancel });
      } else {
        openai.setMuted(true);
      }

      if (holdHintTimerRef.current !== null) {
        window.clearTimeout(holdHintTimerRef.current);
        holdHintTimerRef.current = null;
      }
      if (opts?.tooShort) {
        setHoldHint("กดปุ่มไมค์ค้างไว้ขณะพูด แล้วปล่อยนิ้วเพื่อส่งนะคะ");
        holdHintTimerRef.current = window.setTimeout(() => {
          setHoldHint(null);
          holdHintTimerRef.current = null;
        }, 2600);
      } else if (opts?.cancel) {
        setHoldHint("ยกเลิกข้อความเสียงแล้ว");
        holdHintTimerRef.current = window.setTimeout(() => {
          setHoldHint(null);
          holdHintTimerRef.current = null;
        }, 2200);
      } else {
        setHoldHint(null);
      }

      sendDebugEvent("ptt_hold_end", {
        cancel: Boolean(opts?.cancel),
        tooShort: Boolean(opts?.tooShort)
      });
      appendLog(
        opts?.cancel
          ? "ยกเลิกข้อความเสียง"
          : opts?.tooShort
            ? "กดสั้นเกินไป — ยังไม่ส่งเสียง"
            : `ส่งเสียงพูดให้${tellerRef.current.name}แล้ว`
      );
    },
    [appendLog, gemini, openai, sendDebugEvent]
  );

  const setSpeakerVolume = useCallback(
    (volume: number) => {
      const clamped = Math.max(0, Math.min(1, volume));
      setSpeakerVolumeState(clamped);
      gemini.setSpeakerVolume(clamped);
    },
    [gemini]
  );

  const submitCardDraw = useCallback(
    async (picks: TarotPick[]) => {
      if (!cardDrawRequest) return;
      const req = cardDrawRequest;
      const sid = dbSessionIdRef.current;
      const token = idTokenRef.current;

      if (!sid || !token) {
        setErrorInfo({
          kind: "api",
          message: "กรุณาเปิดห้องดูดวงผ่านแอป LINE เพื่อบันทึกหน้าไพ่นะคะ"
        });
        return;
      }

      setSubmittingCards(true);
      try {
        const res = await fetch(`/api/sessions/${sid}/cards`, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json"
          },
          body: JSON.stringify({
            spreadType: req.spreadType,
            picks
          })
        });

        const data = (await res.json()) as {
          cards?: RevealedTarotCard[];
          toolResponseText?: string;
          error?: string;
        };

        if (res.status === 401) {
          onAuthExpired?.();
          throw new Error(
            "เซสชัน LINE หมดอายุแล้ว กรุณาปิดแล้วเปิดหน้าต่างใหม่อีกครั้งนะคะ"
          );
        }

        if (!res.ok || !data.toolResponseText || !data.cards) {
          throw new Error(data.error || `HTTP ${res.status}`);
        }

        setRevealedCards(data.cards);
        revealedCardsRef.current = data.cards;
        lastCardQuestionRef.current = req.question;
        setCardDrawRequest(null);
        appendLog(`ส่งหน้าไพ่ ${data.cards.length} ใบให้${tellerRef.current.name}ทำนายแล้ว`);

        if (activeProviderRef.current === "gemini") {
          gemini.sendToolResponse(req.callId, req.name, data.toolResponseText);
        } else {
          openai.sendToolResponse(req.callId, req.name, data.toolResponseText);
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        setErrorInfo({ kind: "api", message: msg });
        appendLog(`ส่งไพ่ไม่สำเร็จ: ${msg}`);
      } finally {
        setSubmittingCards(false);
      }
    },
    [appendLog, cardDrawRequest, gemini, openai]
  );

  // Keep screen awake during active voice call so iPhone screen-lock does not drop mid-talk
  useEffect(() => {
    if (status !== "connected") return;
    type WakeLockNav = Navigator & {
      wakeLock?: {
        request: (type: "screen") => Promise<{ release: () => Promise<void> }>;
      };
    };
    const wakeLockApi = (navigator as WakeLockNav).wakeLock;
    if (!wakeLockApi) return;

    let active = true;
    let sentinel: { release: () => Promise<void> } | null = null;

    const acquire = async () => {
      try {
        const lock = await wakeLockApi.request("screen");
        if (!active) {
          void lock.release().catch(() => {});
          return;
        }
        sentinel = lock;
      } catch {
        // Ignore if unsupported by embedded WebView / low-power mode
      }
    };

    const onVisible = () => {
      if (document.visibilityState === "visible" && active) {
        void acquire();
      }
    };

    void acquire();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      active = false;
      document.removeEventListener("visibilitychange", onVisible);
      if (sentinel) {
        void sentinel.release().catch(() => {});
        sentinel = null;
      }
    };
  }, [status]);

  const connect = useCallback(async (opts?: VoiceConnectOptions) => {
    if (connectingRef.current || status === "connecting") return;
    connectingRef.current = true;
    const resolvedTellerId = opts?.fortuneTellerId ?? fortuneTellerId;
    const palmSessionId = opts?.palmSessionId?.trim() || undefined;
    const continueFromSessionId = opts?.continueFromSessionId?.trim() || undefined;
    const resolvedTopic = opts?.topic?.trim() || initialTopic?.trim() || undefined;
    const palmCall = resolvedTellerId === "pan" || Boolean(palmSessionId);
    tellerRef.current = getFortuneTeller(resolvedTellerId);
    isPalmVoiceCallRef.current = palmCall;
    setIsPalmVoiceCall(palmCall);
    setLastEndedWasPalm(false);
    lastEndedPalmShareDataRef.current = null;
    setLastEndedPalmShareData(null);

    const sid = createSessionId();
    localLogSessionIdRef.current = sid;
    dbSessionIdRef.current = null;
    currentCanContinueFreeRef.current = false;
    setErrorInfo(null);
    setDisconnectNotice(null);
    setLastEndedSessionId(null);
    setLastEndedCanContinueFree(false);
    setLastEndedAtMs(null);
    setLastEndedReading(null);
    revealedCardsRef.current = null;
    lastCardQuestionRef.current = "";
    setMicWarning(null);
    setStatus("connecting");
    pttActiveRef.current = false;
    setPttActiveState(false);
    setAiSpeaking(false);
    setAiLevel(0);
    setAiThinking(false);
    setPttSendHint(false);
    setHoldHint(null);
    setCardDrawRequest(null);
    setRevealedCards(null);
    palmScanRequestRef.current = null;
    setPalmScanRequest(null);
    setSubmittingPalm(false);
    setPalmScanError(null);
    inCallPalmResultRef.current = null;
    setInCallPalmResult(null);
    setMicChunksSent(0);
    transcriptsRef.current = [];
    usageRef.current = { promptTokens: 0, responseTokens: 0 };
    setTranscripts([]);
    activeProviderRef.current = selectedProvider;
    gemini.setInputMode("ptt");
    gemini.setPttActive(false);
    gemini.setEchoGateEnabled(true);

    appendLog(`ขอ Ephemeral Token สำหรับ ${selectedProvider}...`);
    sendDebugEvent("session_start", {
      provider: selectedProvider,
      inputMode: "ptt",
      authenticated: Boolean(idToken)
    });

    let preAudioCtx: AudioContext | null = null;
    let preMicStream: MediaStream | null = null;
    const cleanupPreAcquired = () => {
      if (preMicStream) {
        for (const track of preMicStream.getTracks()) {
          track.stop();
        }
        preMicStream = null;
      }
      if (preAudioCtx) {
        const ctx = preAudioCtx;
        preAudioCtx = null;
        void ctx.close().catch(() => {});
      }
    };

    try {
      const endpoint = idToken ? "/api/sessions/start" : "/api/voice/session";
      const headers: Record<string, string> = {
        "Content-Type": "application/json"
      };
      if (idToken) {
        headers.Authorization = `Bearer ${idToken}`;
      }

      if (selectedProvider === "gemini") {
        try {
          preAudioCtx = new window.AudioContext();
          if (preAudioCtx.state === "suspended") {
            void preAudioCtx.resume().catch(() => {});
          }
        } catch {
          preAudioCtx = null;
        }
      }

      const fetchPromise = fetch(endpoint, {
        method: "POST",
        headers,
        body: JSON.stringify({
          provider: selectedProvider,
          inputMode: "ptt",
          fortuneTellerId: resolvedTellerId,
          ...(palmSessionId ? { palmSessionId } : {}),
          ...(continueFromSessionId ? { continueFromSessionId } : {}),
          ...(resolvedTopic ? { topic: resolvedTopic } : {})
        })
      });

      const micPromise =
        selectedProvider === "gemini"
          ? requestMicrophoneStream().then((stream) => {
              preMicStream = stream;
              return stream;
            })
          : Promise.resolve(null);

      const [res, stream] = await Promise.all([fetchPromise, micPromise]);
      const payload = (await res.json()) as SessionApiResponse;

      if (!res.ok || "error" in payload) {
        cleanupPreAcquired();
        if (res.status === 401) {
          onAuthExpired?.();
        }
        const message =
          res.status === 401
            ? "เซสชัน LINE หมดอายุแล้ว กรุณาปิดแล้วเปิดหน้าต่างใหม่อีกครั้งนะคะ"
            : "error" in payload
              ? payload.error
              : `HTTP ${res.status}`;
        setErrorInfo({ kind: "api", message });
        setStatus("error");
        appendLog(`API error: ${message}`);
        sendDebugEvent("session_api_error", { status: res.status, message });
        return;
      }

      if (payload.provider !== "gemini") {
        cleanupPreAcquired();
      }

      if (payload.sessionId) {
        dbSessionIdRef.current = payload.sessionId;
      }
      currentCanContinueFreeRef.current = Boolean(payload.canContinueFree);
      if (payload.spreads) {
        setSpreads(payload.spreads);
      }
      if (typeof payload.maxSessionSeconds === "number") {
        setMaxSessionSeconds(payload.maxSessionSeconds);
      }
      sendDebugEvent("session_started_ok", {
        dbSessionId: payload.sessionId ?? null,
        tellerId: resolvedTellerId,
        isContinuation: Boolean(payload.isContinuation),
        canContinueFree: Boolean(payload.canContinueFree),
        maxSessionSeconds: payload.maxSessionSeconds,
        voice: payload.voice
      });

      const callbacks = {
        onConnected: () => {
          setStatus("connected");
          if (payload.provider === "openai") {
            openai.setMuted(true);
          }
        },
        onDisconnected: (reason?: string) => {
          endDbSession("completed");
          pttActiveRef.current = false;
          setMicLevel(0);
          setPttActiveState(false);
          setAiSpeaking(false);
          setAiLevel(0);
          setAiThinking(false);
          setPttSendHint(false);
          setHoldHint(null);
          setCardDrawRequest(null);
          palmScanRequestRef.current = null;
          setPalmScanRequest(null);
          setSubmittingPalm(false);
          setPalmScanError(null);
          setMicWarning(null);
          if (reason && /inactivity|1008/i.test(reason)) {
            const isCompanion = tellerRef.current.discipline === "companion";
            setDisconnectNotice(
              isCompanion
                ? "สายพักลงเพราะเงียบไปสักครู่นะคะ ถ้ายังมีเรื่องอยากเล่า แตะ 'คุยเรื่องนี้ต่อ' หรือพิมพ์ต่อในแชต LINE ได้เสมอค่ะ"
                : `สายสิ้นสุดลงเพราะเงียบไปสักพักนะคะ ${tellerRef.current.shortName}ส่งสรุปคำทำนายเข้าแชต LINE ไว้ให้เรียบร้อยแล้วค่ะ`
            );
          } else if (
            reason &&
            /1011|service is currently unavailable/i.test(reason) &&
            tellerRef.current.discipline === "companion"
          ) {
            setDisconnectNotice(
              "หมดรอบเสียงช่วงแรกแล้วนะคะ หากยังอยากคุยเรื่องนี้ต่อ แตะปุ่มด้านล่างเพื่อคุยต่อได้เลยค่ะ อุ่นใจจำเรื่องเมื่อกี้ไว้ให้แล้ว"
            );
          }
          setStatus((curr) => (curr === "error" ? "error" : "idle"));
          sendDebugEvent("adapter_disconnected", { reason: reason ?? null });
        },
        onAutoEndRequested: (reason: string) => {
          sendDebugEvent("auto_end_session", { reason });
          disconnect("completed");
          setDisconnectNotice(
            `${tellerRef.current.name}สรุปปิดดวงและวางสายให้เรียบร้อยแล้ว กำลังส่งการ์ดสรุปพร้อมหน้าไพ่เข้าแชต LINE ค่ะ`
          );
        },
        onError: (err: unknown) => {
          const info = classifyError(err);
          endDbSession("aborted");
          pttActiveRef.current = false;
          setErrorInfo(info);
          setPttActiveState(false);
          setAiSpeaking(false);
          setAiLevel(0);
          setAiThinking(false);
          setPttSendHint(false);
          setHoldHint(null);
          setCardDrawRequest(null);
          palmScanRequestRef.current = null;
          setPalmScanRequest(null);
          setSubmittingPalm(false);
          setPalmScanError(null);
          setStatus("error");
          appendLog(`Error: ${info.message}`);
          sendDebugEvent("adapter_error", { kind: info.kind, message: info.message });
        },
        onLevel: (level: number) => setMicLevel(level),
        onLog: appendLog,
        onAiSpeakingChange: (speaking: boolean) => setAiSpeaking(speaking),
        onAiLevel: (level: number) => setAiLevel(level),
        onAiThinkingChange: (thinking: boolean) => setAiThinking(thinking),
        onPttSendHintChange: (showHint: boolean) => setPttSendHint(showHint),
        onUsageUpdate: (usage: { promptTokens: number; responseTokens: number }) => {
          usageRef.current = usage;
        },
        onTranscript: handleTranscript,
        onPttAudioCaptured: handlePttAudioCaptured,
        onCardDrawRequested: (req: CardDrawRequest) => {
          lastActiveSpreadTypeRef.current = req.spreadType;
          pttActiveRef.current = false;
          setPttActiveState(false);
          setRevealedCards(null);
          setCardDrawRequest(req);
        },
        onPalmScanRequested: (req: PalmScanRequest) => {
          pttActiveRef.current = false;
          setPttActiveState(false);
          setPalmScanError(null);
          palmScanRequestRef.current = req;
          setPalmScanRequest(req);
        },
        onMicSilentWarning: (msg: string) => {
          setMicWarning(msg);
          appendLog(msg);
        },
        onTelemetry: (event: string, data?: Record<string, unknown>) => {
          const chunks =
            typeof data?.chunksSent === "number"
              ? data.chunksSent
              : typeof data?.micChunksSent === "number"
                ? data.micChunksSent
                : null;
          if (chunks !== null) {
            setMicChunksSent(chunks);
            if (chunks > 0) {
              setMicWarning(null);
            }
          }
          sendDebugEvent(event, data);
        }
      };

      if (payload.provider === "gemini") {
        gemini.setSpeakerVolume(speakerVolume);
        const preAcquired =
          preAudioCtx && stream ? { audioCtx: preAudioCtx, stream } : undefined;
        preAudioCtx = null;
        preMicStream = null;
        await gemini.connect(
          { ...payload, discipline: tellerRef.current.discipline },
          callbacks,
          preAcquired
        );
      } else {
        await openai.connect(payload, callbacks);
      }
    } catch (err) {
      cleanupPreAcquired();
      const info = classifyError(err);
      endDbSession("aborted");
      setErrorInfo(info);
      setStatus("error");
      appendLog(`Error: ${info.message}`);
      sendDebugEvent("connect_failed", { kind: info.kind, message: info.message });
    } finally {
      connectingRef.current = false;
    }
  }, [
    appendLog,
    endDbSession,
    fortuneTellerId,
    gemini,
    handlePttAudioCaptured,
    handleTranscript,
    idToken,
    initialTopic,
    onAuthExpired,
    openai,
    selectedProvider,
    sendDebugEvent,
    speakerVolume,
    status
  ]);

  const clearDisconnectNotice = useCallback(() => {
    setDisconnectNotice(null);
  }, []);

  const clearMicWarning = useCallback(() => {
    setMicWarning(null);
  }, []);

  const clearLastEndedSessionId = useCallback(() => {
    setLastEndedSessionId(null);
    setLastEndedReading(null);
    setLastEndedPalmShareData(null);
    lastEndedPalmShareDataRef.current = null;
    setLastEndedWasPalm(false);
  }, []);

  const openManualPalmScan = useCallback(() => {
    if (status !== "connected" || palmScanRequestRef.current) return;
    if (activeProviderRef.current === "gemini") {
      gemini.pauseForManualPalmScan();
    } else {
      openai.setMuted(true);
    }
    pttActiveRef.current = false;
    setPttActiveState(false);
    setPalmScanError(null);
    const req: PalmScanRequest = {
      callId: `manual_palm_${Date.now()}`,
      name: "trigger_palm_scan",
      handSide: inCallPalmResultRef.current?.analysis.handSide ?? "right",
      focusTopic: initialTopic?.trim() || ""
    };
    palmScanRequestRef.current = req;
    setPalmScanRequest(req);
    appendLog("เปิดหน้าสแกนฝ่ามือกลางสาย");
    sendDebugEvent("manual_palm_scan_opened");
  }, [appendLog, gemini, initialTopic, openai, sendDebugEvent, status]);

  const cancelPalmScan = useCallback(() => {
    if (!palmScanRequestRef.current) return;
    palmScanRequestRef.current = null;
    setPalmScanRequest(null);
    setPalmScanError(null);
    if (activeProviderRef.current === "gemini") {
      gemini.resumeFromCardDraw();
    } else {
      openai.setMuted(false);
    }
    appendLog("กลับไปคุยกับหมอดูคำออยต่อ");
    sendDebugEvent("palm_scan_cancelled");
  }, [appendLog, gemini, openai, sendDebugEvent]);

  const submitInCallPalm = useCallback(
    async (file: File, handSide: "right" | "left") => {
      const req = palmScanRequestRef.current;
      const sid = dbSessionIdRef.current;
      const token = idTokenRef.current;
      if (!req || !sid || !token) {
        setPalmScanError({
          message: "กรุณาเชื่อมต่อสายผ่านแอป LINE ก่อนสแกนฝ่ามือนะคะ",
          tip: "ลองกลับไปคุยต่อหรือเชื่อมต่อใหม่อีกครั้งค่ะ"
        });
        return;
      }

      setSubmittingPalm(true);
      setPalmScanError(null);
      try {
        const prepared = await preparePalmImage(file, handSide);
        if (!prepared.ok) {
          setPalmScanError({
            code: prepared.code,
            message: prepared.message,
            tip: prepared.tip,
            detectedHand: prepared.detectedHand
          });
          appendLog(`ตรวจภาพฝ่ามือเบื้องต้นไม่ผ่าน: ${prepared.code}`);
          return;
        }

        const formData = new FormData();
        formData.append("image", prepared.blob, `palm-call-${Date.now()}.jpg`);
        if (prepared.creaseMapBlob) {
          formData.append(
            "creaseMapImage",
            prepared.creaseMapBlob,
            "palm-crease.jpg"
          );
        }
        if (prepared.annotatedBlob) {
          formData.append(
            "annotatedImage",
            prepared.annotatedBlob,
            "palm-annotated.jpg"
          );
        }
        formData.append("handSide", handSide);
        const topic = req.focusTopic.trim() || initialTopic?.trim() || "";
        if (topic) {
          formData.append("focusTopic", topic);
        }
        if (prepared.landmarks) {
          formData.append("landmarks", JSON.stringify(prepared.landmarks));
        }
        if (prepared.tracedLines) {
          formData.append("tracedLines", JSON.stringify(prepared.tracedLines));
        }

        const res = await fetch(`/api/sessions/${sid}/palm/analyze`, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${token}`
          },
          body: formData
        });

        if (res.status === 401) {
          onAuthExpired?.();
          setPalmScanError({
            message: "เซสชัน LINE หมดอายุแล้ว กรุณาปิดแล้วเปิดหน้าต่างใหม่อีกครั้งนะคะ"
          });
          return;
        }

        const body = (await res.json().catch(() => null)) as {
          sessionId?: string;
          analysis?: PalmAnalysisResult;
          toolResponseText?: string;
          error?: string;
          code?: string;
          tip?: string;
          detectedHand?: "right" | "left";
        } | null;

        if (res.status === 422 && body) {
          setPalmScanError({
            code: body.code || "NOT_A_PALM",
            message: body.error || "ไม่สามารถอ่านเส้นลายมือจากภาพนี้ได้ชัดเจนค่ะ",
            tip:
              body.tip ||
              "กรุณาหงายฝ่ามือในที่แสงสว่างพอดีแล้วถ่ายใหม่อีกครั้ง (ไม่หลุดสาย)",
            detectedHand: body.detectedHand
          });
          appendLog(`ภาพฝ่ามือไม่ผ่านเกณฑ์ (422 ${body.code || ""}) — ไม่หลุดสาย`);
          return;
        }

        if (!res.ok || !body?.analysis || !body.toolResponseText) {
          setPalmScanError({
            message: body?.error || `วิเคราะห์ลายมือไม่สำเร็จ (${res.status})`,
            tip: "สามารถลองถ่ายหรือเลือกรูปใหม่อีกครั้งได้ทันทีโดยไม่หลุดสายค่ะ"
          });
          return;
        }

        const artifact = await renderAnnotatedPalmArtifact(
          prepared.dataUrl,
          body.analysis.lines,
          { maxPalmDim: 560, quality: 0.85 }
        );
        const annotatedDataUrl = artifact?.dataUrl ?? null;
        if (artifact?.blob) {
          void syncSessionPalmImage(sid, token, artifact.blob);
        }
        const resultObj: InCallPalmResult = {
          photoDataUrl: prepared.dataUrl,
          creaseMapDataUrl: prepared.creaseMapDataUrl ?? null,
          annotatedDataUrl,
          analysis: body.analysis
        };
        inCallPalmResultRef.current = resultObj;
        setInCallPalmResult(resultObj);

        const shareData: ShareCardData = {
          kind: "palm",
          formattedDateTh: new Date().toLocaleDateString("th-TH", {
            day: "numeric",
            month: "short",
            year: "numeric"
          }),
          handSideLabel:
            body.analysis.handSide === "left"
              ? "มือซ้าย (ข้างไม่ถนัด)"
              : "มือขวา (ข้างที่ถนัด)",
          focusTopic: body.analysis.focusTopic ?? null,
          headline: body.analysis.headline,
          overview: body.analysis.overview,
          caution: body.analysis.caution ?? null,
          advice: body.analysis.advice,
          annotatedPalmDataUrl: annotatedDataUrl ?? prepared.dataUrl,
          lines: body.analysis.lines.map((l) => ({
            id: l.id,
            nameTh: l.nameTh || LINE_LABELS[l.id],
            color: LINE_CANVAS_COLORS[l.id] || l.color,
            visible: l.visible,
            traitSummary: l.traitSummary
          })),
          tellerName: tellerRef.current.name,
          tellerAvatarUrl: tellerRef.current.avatarUrl
        };
        lastEndedPalmShareDataRef.current = shareData;
        setLastEndedPalmShareData(shareData);

        palmScanRequestRef.current = null;
        setPalmScanRequest(null);
        setPalmScanError(null);
        appendLog(`ส่งผลลายมือให้${tellerRef.current.name}อ่านแล้ว`);
        sendDebugEvent("in_call_palm_submitted", { handSide });

        if (activeProviderRef.current === "gemini") {
          gemini.resumeAudioContext();
          gemini.sendToolResponse(req.callId, req.name, body.toolResponseText);
        } else {
          openai.sendToolResponse(req.callId, req.name, body.toolResponseText);
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        setPalmScanError({
          message: msg,
          tip: "สามารถลองถ่ายรูปใหม่อีกครั้งได้เลยโดยไม่หลุดสายค่ะ"
        });
        appendLog(`สแกนลายมือกลางสายขัดข้อง: ${msg}`);
      } finally {
        setSubmittingPalm(false);
      }
    },
    [appendLog, gemini, initialTopic, onAuthExpired, openai, sendDebugEvent]
  );

  const openManualCardDraw = useCallback(
    (spreadType: SpreadType = "3_cards") => {
      if (status !== "connected" || cardDrawRequest) return;
      if (activeProviderRef.current === "gemini") {
        gemini.pauseForManualCardDraw();
      } else {
        openai.setMuted(true);
      }
      const lastUserEntry = [...transcriptsRef.current]
        .reverse()
        .find((t) => t.role === "user" && t.text.trim().length > 0);
      const question =
        lastUserEntry?.text.trim() || initialTopic?.trim() || "เปิดไพ่ทาโร่";
      lastActiveSpreadTypeRef.current = spreadType;
      pttActiveRef.current = false;
      setPttActiveState(false);
      setRevealedCards(null);
      setCardDrawRequest({
        callId: `manual_user_${Date.now()}`,
        name: "trigger_card_draw",
        spreadType,
        question
      });
      appendLog("เปิดโต๊ะเลือกไพ่ด้วยตัวเอง");
      sendDebugEvent("manual_card_draw_opened", { spreadType });
    },
    [
      appendLog,
      cardDrawRequest,
      gemini,
      initialTopic,
      openai,
      sendDebugEvent,
      status
    ]
  );

  const cancelCardDraw = useCallback(() => {
    if (!cardDrawRequest) return;
    setCardDrawRequest(null);
    if (activeProviderRef.current === "gemini") {
      gemini.resumeFromCardDraw();
    }
    appendLog("ปิดโต๊ะเลือกไพ่ กลับไปสนทนาต่อ");
    sendDebugEvent("card_draw_cancelled");
  }, [appendLog, cardDrawRequest, gemini, sendDebugEvent]);

  const activeSpreadType: SpreadType =
    cardDrawRequest?.spreadType ?? lastActiveSpreadTypeRef.current;

  return {
    providers,
    selectedProvider,
    setSelectedProvider,
    allowSwitch,
    status,
    pttActive,
    startHoldToSpeak,
    endHoldToSpeak,
    speakerVolume,
    setSpeakerVolume,
    aiSpeaking,
    aiLevel,
    aiThinking,
    pttSendHint,
    holdHint,
    micLevel,
    micChunksSent,
    elapsedSeconds,
    maxSessionSeconds:
      activeTellerMeta.discipline === "companion" && status === "idle"
        ? companionMaxSessionSeconds
        : maxSessionSeconds,
    timeWarningActive,
    wrappingUp,
    errorInfo,
    disconnectNotice,
    clearDisconnectNotice,
    lastEndedSessionId,
    lastEndedCanContinueFree,
    lastEndedAtMs,
    lastEndedReading,
    lastEndedPalmShareData,
    lastEndedWasPalm,
    isPalmVoiceCall,
    finalizingCall,
    clearLastEndedSessionId,
    micWarning,
    clearMicWarning,
    logs,
    transcripts,
    cardDrawRequest,
    submittingCards,
    revealedCards,
    palmScanRequest,
    submittingPalm,
    palmScanError,
    inCallPalmResult,
    activeSpread: spreads[activeSpreadType],
    submitCardDraw,
    openManualCardDraw,
    cancelCardDraw,
    openManualPalmScan,
    cancelPalmScan,
    submitInCallPalm,
    connect,
    disconnect
  };
}
