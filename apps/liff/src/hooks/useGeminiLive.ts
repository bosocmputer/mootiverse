import { useCallback, useMemo, useRef } from "react";
import {
  encodeInt16ChunksToWavBlob,
  int16ToBase64,
  MicCapture,
  PcmPlaybackQueue,
  requestMicrophoneStream
} from "../lib/audio-pcm";

export type VoiceInputMode = "ptt" | "handsfree";
export type SpreadType =
  | "1_card"
  | "3_cards"
  | "5_cards"
  | "10_cards"
  | "love_couple"
  | "zodiac_forecast";

export interface CardDrawRequest {
  callId: string;
  name: string;
  spreadType: SpreadType;
  question: string;
}

export interface PalmScanRequest {
  callId: string;
  name: "trigger_palm_scan";
  handSide?: "right" | "left";
  focusTopic: string;
}

export interface GeminiSessionConfig {
  token: string;
  model: string;
  wsUrl: string;
  discipline?: string;
}

export interface TranscriptEntryEvent {
  role: "user" | "assistant";
  text: string;
  final: boolean;
  latencyMs?: number;
  durationMs?: number;
}

export interface UsageStats {
  promptTokens: number;
  responseTokens: number;
}

export interface PttAudioTurnEvent {
  turnId: string;
  wavBlob: Blob;
  durationMs: number;
}

export interface VoiceAdapterCallbacks {
  onConnected: () => void;
  onDisconnected: (reason?: string) => void;
  onError: (err: unknown) => void;
  onLevel: (level: number) => void;
  onLog: (msg: string) => void;
  onAiSpeakingChange?: (speaking: boolean) => void;
  onAiLevel?: (level: number) => void;
  onAiThinkingChange?: (thinking: boolean) => void;
  onPttSendHintChange?: (showHint: boolean) => void;
  onUsageUpdate?: (usage: UsageStats) => void;
  onTranscript?: (entry: TranscriptEntryEvent) => void;
  onPttAudioCaptured?: (event: PttAudioTurnEvent) => void;
  onTelemetry?: (event: string, data?: Record<string, unknown>) => void;
  onCardDrawRequested?: (req: CardDrawRequest) => void;
  onPalmScanRequested?: (req: PalmScanRequest) => void;
  onAutoEndRequested?: (reason: string) => void;
  onMicSilentWarning?: (message: string) => void;
}

function parseUsageCounts(meta?: Record<string, unknown>): UsageStats {
  if (!meta) return { promptTokens: 0, responseTokens: 0 };
  const prompt =
    typeof meta.promptTokenCount === "number" && Number.isFinite(meta.promptTokenCount)
      ? Math.max(0, Math.round(meta.promptTokenCount))
      : 0;
  const responseRaw =
    typeof meta.responseTokenCount === "number" && Number.isFinite(meta.responseTokenCount)
      ? meta.responseTokenCount
      : typeof meta.candidatesTokenCount === "number" && Number.isFinite(meta.candidatesTokenCount)
        ? meta.candidatesTokenCount
        : typeof meta.totalTokenCount === "number" && Number.isFinite(meta.totalTokenCount)
          ? Math.max(0, meta.totalTokenCount - prompt)
          : 0;
  return { promptTokens: prompt, responseTokens: Math.max(0, Math.round(responseRaw)) };
}

interface GeminiServerMessage {
  setupComplete?: Record<string, unknown>;
  goAway?: Record<string, unknown>;
  usageMetadata?: Record<string, unknown>;
  error?: Record<string, unknown>;
  toolCall?: {
    functionCalls?: Array<{
      id?: string;
      name?: string;
      args?: Record<string, unknown>;
    }>;
  };
  serverContent?: {
    interrupted?: boolean;
    turnComplete?: boolean;
    inputTranscription?: { text?: string };
    outputTranscription?: { text?: string };
    modelTurn?: {
      parts?: Array<{
        text?: string;
        inlineData?: {
          mimeType?: string;
          data?: string;
        };
      }>;
    };
  };
}

const ECHO_GATE_TAIL_MS = 350;

const AFFECTIVE_META_RE =
  /(?:emotion_user|emotion_model)[^\n<]*\n?[^\n<]*<ctrl\d+>\s*/giu;
const CTRL_TOKEN_RE = /<ctrl\d+>\s*/giu;
const SYSTEM_MARKER_RE = /\[(?:ระบบ|เริ่มสนทนา)[^\]]*\]\s*/gu;
const NOISE_TAG_RE = /(?:<noise>|<unk>|\[(?:noise|inaudible|silence)\])/giu;
const FOREIGN_SCRIPT_RE =
  /[\u0400-\u052F\u0590-\u05FF\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\u0900-\u0D7F\u1100-\u11FF\u3040-\u30FF\u3130-\u318F\u3400-\u9FFF\uAC00-\uD7AF\uFB50-\uFDFF\uFE70-\uFEFF]+/gu;
const THAI_POLITE_PARTICLE_END_RE =
  /(?:เลยค่ะ|นะครับ|นะคะ|ค่ะ|คะ|ครับ|นะ|จ้า|ค่า)$/u;

export function sanitizeTranscriptText(raw: string): string {
  let cleaned = raw
    .replace(AFFECTIVE_META_RE, "")
    .replace(CTRL_TOKEN_RE, "")
    .replace(SYSTEM_MARKER_RE, "")
    .replace(NOISE_TAG_RE, "")
    .replace(FOREIGN_SCRIPT_RE, "");

  // Collapse broken intra-Thai syllable spaces emitted by live audio ASR
  // while preserving natural breaks right after Thai polite particles.
  let prev: string;
  do {
    prev = cleaned;
    cleaned = cleaned.replace(
      /([\u0E00-\u0E7F]+)[ \t]+([\u0E00-\u0E7F])/gu,
      (_match, left: string, right: string) =>
        THAI_POLITE_PARTICLE_END_RE.test(left)
          ? `${left} ${right}`
          : `${left}${right}`
    );
  } while (cleaned !== prev);

  cleaned = cleaned
    .replace(/[ \t]+([,.;:!?])/g, "$1")
    .replace(/[ \t]{2,}/g, " ")
    .trim();

  if (!cleaned || !/[\p{L}\p{N}]/u.test(cleaned)) {
    return "";
  }
  return cleaned;
}

const DANGLING_ENDING_RE =
  /(?:ในการ|ใน|ที่|และ|แต่|กับ|ของ|ให้|จะ|เป็น|เพื่อ|หรือ|โดย|อย่าง|จาก|ถึง|คือ|ว่า|ซึ่ง|เพราะ|เมื่อ|ถ้า|หาก|จน|ต้อง|ควร|อาจ|กำลัง|กลับหัว|หัวตั้ง|อุ่นใจว่า|ส่องนำทาง|ส่องนําทาง|เส้นทาง|อุ่นใจ)\s*$/u;
const COMPLETE_THAI_END_RE =
  /(?:ค่ะ|คะ|ครับ|นะ|เนาะ|จ้า|ค่า|ไหม|มั้ย|มั๊ย|เหรอ|หรอ|หรือเปล่า|เลย|แล้ว|ได้|พอ|ก่อน|กัน|ดี|เอง|จัง|นะจ๊ะ|[.!?…])$/u;
const PACING_CHECK_RE =
  /(?:จบ\s*(?:หรือ\s*ยัง|รึยัง|ยัง|เนี่ย|แล้ว\s*เหรอ|แล้ว\s*หรอ|มั้ย|ไหม|ป่ะ|ปะ)|พูด\s*ต่อ|ต่อ\s*เลย|ยัง\s*ไม่\s*จบ|ได้ยิน\s*ไหม)/u;
const EXPLICIT_FAREWELL_RE =
  /(?:ขอบคุณ|วางสาย|บาย|สวัสดี|พอแล้ว|พอแค่นี้|แค่นี้ก่อน|ปิดดวง|ปิดสาย)/u;
const CARD_DRAW_INVITE_RE =
  /(?:เลือก\s*ไพ่|หยิบ\s*ไพ่|เตรียม\s*โต๊ะ\s*ไพ่|เปิด\s*โต๊ะ\s*ไพ่|ไพ่\s*บน\s*โต๊ะ)/u;
const CARD_DRAW_QUESTION_GUARD_RE =
  /(?:ไหม|มั้ย|มั๊ย|หรือเปล่า|เพิ่ม|อีกไหม|อีกใบ)/u;
const PALM_SCAN_INVITE_RE =
  /(?:เปิดหน้าสแกนฝ่ามือ|เปิดกล้องสแกน|สแกนฝ่ามือให้ดู|วางฝ่ามือให้ตรงกรอบ|ถ่ายรูปฝ่ามือ|สแกนลายมือให้ดู)/u;
const PALM_SCAN_QUESTION_GUARD_RE =
  /(?:ไหม|มั้ย|มั๊ย|หรือเปล่า|ดีคะ|ดีครับ|ข้างไหน)/u;

export function shouldTriggerPalmScanFallback(text: string): boolean {
  const cleaned = sanitizeTranscriptText(text);
  if (!cleaned) return false;
  return (
    PALM_SCAN_INVITE_RE.test(cleaned) &&
    !PALM_SCAN_QUESTION_GUARD_RE.test(cleaned)
  );
}

export function looksAbruptlyCutOff(text: string): boolean {
  const trimmed = sanitizeTranscriptText(text);
  if (trimmed.length < 36) return false;
  if (DANGLING_ENDING_RE.test(trimmed)) return true;
  if (trimmed.length >= 60 && !COMPLETE_THAI_END_RE.test(trimmed)) {
    return true;
  }
  return false;
}

export function isPacingCheckNotFarewell(text: string): boolean {
  const cleaned = sanitizeTranscriptText(text);
  if (!cleaned) return false;
  return PACING_CHECK_RE.test(cleaned) && !EXPLICIT_FAREWELL_RE.test(cleaned);
}

export function useGeminiLive() {
  const wsRef = useRef<WebSocket | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const micRef = useRef<MicCapture | null>(null);
  const playbackRef = useRef<PcmPlaybackQueue | null>(null);
  const setupDoneRef = useRef(false);
  const callbacksRef = useRef<VoiceAdapterCallbacks | null>(null);

  const inputModeRef = useRef<VoiceInputMode>("ptt");
  const pttActiveRef = useRef(false);
  const userMutedRef = useRef(false);
  const handsfreeStreamActiveRef = useRef(false);
  const cardDrawPausedRef = useRef(false);
  const echoGateEnabledRef = useRef(true);
  const speakerVolumeRef = useRef(0.72);
  const aiSpeakingTimerRef = useRef<number | null>(null);
  const aiLevelRafRef = useRef<number | null>(null);
  const lastAiLevelEmitAtRef = useRef(0);
  const smoothedAiLevelRef = useRef(0);

  const micChunksSentRef = useRef(0);
  const maxRecentLevelRef = useRef(0);
  const lastUserSpeechAtRef = useRef<number | null>(null);
  const pttReleasedAtRef = useRef<number | null>(null);
  const lastUserTextRef = useRef("");
  const toolCalledInTurnRef = useRef(false);
  const hasDrawnCardsInCallRef = useRef(false);
  const hasScannedPalmInCallRef = useRef(false);
  const sessionDisciplineRef = useRef<string>("tarot");
  const modelTurnStartRef = useRef<number | null>(null);
  const currentTurnLatencyMsRef = useRef<number | undefined>(undefined);
  const userBufferRef = useRef("");
  const assistantBufferRef = useRef("");
  const autoContinueCountRef = useRef(0);
  const pttTurnStartChunksRef = useRef(0);
  const pttTurnStartedAtRef = useRef<number | null>(null);
  const pttSpokeInTurnRef = useRef(false);
  const pttLastVoiceMsRef = useRef<number | null>(null);
  const pttSendHintShownRef = useRef(false);
  const pendingPttChunksRef = useRef<Int16Array[]>([]);
  const pttTurnAudioChunksRef = useRef<Int16Array[]>([]);
  const pttTurnSampleCountRef = useRef(0);
  const pttActivitySentRef = useRef(false);
  const suppressCancelledTurnRef = useRef(false);
  const suppressCancelledTimerRef = useRef<number | null>(null);
  const pendingAutoCloseRef = useRef(false);
  const farewellTurnCompleteRef = useRef(false);
  const farewellAudioReceivedRef = useRef(false);
  const autoCloseTimerRef = useRef<number | null>(null);
  const promptTokensSumRef = useRef(0);
  const responseTokensSumRef = useRef(0);

  const stopAiSpeakingWatch = useCallback(() => {
    if (aiSpeakingTimerRef.current !== null) {
      window.clearInterval(aiSpeakingTimerRef.current);
      aiSpeakingTimerRef.current = null;
    }
    if (aiLevelRafRef.current !== null) {
      window.cancelAnimationFrame(aiLevelRafRef.current);
      aiLevelRafRef.current = null;
    }
    smoothedAiLevelRef.current = 0;
    lastAiLevelEmitAtRef.current = 0;
    callbacksRef.current?.onAiLevel?.(0);
    callbacksRef.current?.onAiSpeakingChange?.(false);
  }, []);

  const startAiSpeakingWatch = useCallback(() => {
    callbacksRef.current?.onAiSpeakingChange?.(true);
    if (aiSpeakingTimerRef.current === null) {
      aiSpeakingTimerRef.current = window.setInterval(() => {
        if (!playbackRef.current?.isPlayingOrTail(ECHO_GATE_TAIL_MS)) {
          stopAiSpeakingWatch();
        }
      }, 120);
    }
    if (aiLevelRafRef.current === null) {
      const sampleLoop = (now: number) => {
        if (aiLevelRafRef.current === null) return;
        if (now - lastAiLevelEmitAtRef.current >= 40) {
          lastAiLevelEmitAtRef.current = now;
          const raw = playbackRef.current?.getOutputLevel() ?? 0;
          const next = smoothedAiLevelRef.current * 0.35 + raw * 0.65;
          smoothedAiLevelRef.current = next < 0.01 ? 0 : next;
          callbacksRef.current?.onAiLevel?.(smoothedAiLevelRef.current);
        }
        aiLevelRafRef.current = window.requestAnimationFrame(sampleLoop);
      };
      aiLevelRafRef.current = window.requestAnimationFrame(sampleLoop);
    }
  }, [stopAiSpeakingWatch]);

  const resetTurnState = useCallback(() => {
    micChunksSentRef.current = 0;
    maxRecentLevelRef.current = 0;
    lastUserSpeechAtRef.current = null;
    pttReleasedAtRef.current = null;
    lastUserTextRef.current = "";
    toolCalledInTurnRef.current = false;
    hasDrawnCardsInCallRef.current = false;
    hasScannedPalmInCallRef.current = false;
    modelTurnStartRef.current = null;
    currentTurnLatencyMsRef.current = undefined;
    userBufferRef.current = "";
    assistantBufferRef.current = "";
    handsfreeStreamActiveRef.current = false;
    cardDrawPausedRef.current = false;
    autoContinueCountRef.current = 0;
    pttTurnStartChunksRef.current = 0;
    pttTurnStartedAtRef.current = null;
    pttSpokeInTurnRef.current = false;
    pttLastVoiceMsRef.current = null;
    pttSendHintShownRef.current = false;
    pendingPttChunksRef.current = [];
    pttTurnAudioChunksRef.current = [];
    pttTurnSampleCountRef.current = 0;
    pttActivitySentRef.current = false;
    suppressCancelledTurnRef.current = false;
    if (suppressCancelledTimerRef.current !== null) {
      window.clearTimeout(suppressCancelledTimerRef.current);
      suppressCancelledTimerRef.current = null;
    }
    pendingAutoCloseRef.current = false;
    farewellTurnCompleteRef.current = false;
    farewellAudioReceivedRef.current = false;
    promptTokensSumRef.current = 0;
    responseTokensSumRef.current = 0;
    callbacksRef.current?.onAiThinkingChange?.(false);
    callbacksRef.current?.onPttSendHintChange?.(false);
    if (autoCloseTimerRef.current !== null) {
      window.clearInterval(autoCloseTimerRef.current);
      autoCloseTimerRef.current = null;
    }
  }, []);

  const sendAudioStreamEnd = useCallback((reason: string) => {
    const ws = wsRef.current;
    if (
      inputModeRef.current !== "handsfree" ||
      !handsfreeStreamActiveRef.current ||
      !setupDoneRef.current ||
      !ws ||
      ws.readyState !== WebSocket.OPEN
    ) {
      return;
    }
    handsfreeStreamActiveRef.current = false;
    ws.send(JSON.stringify({ realtimeInput: { audioStreamEnd: true } }));
    callbacksRef.current?.onTelemetry?.("audio_stream_end", {
      reason,
      micChunksSent: micChunksSentRef.current
    });
  }, []);

  const syncMicTrackMute = useCallback(() => {
    const shouldMute =
      userMutedRef.current ||
      (inputModeRef.current === "ptt" && !pttActiveRef.current);
    micRef.current?.setMuted(shouldMute);
  }, []);

  const disconnect = useCallback(() => {
    setupDoneRef.current = false;
    pttActiveRef.current = false;
    userMutedRef.current = false;
    stopAiSpeakingWatch();
    resetTurnState();
    callbacksRef.current = null;

    if (micRef.current) {
      micRef.current.stop();
      micRef.current = null;
    }
    if (playbackRef.current) {
      playbackRef.current.clear();
      playbackRef.current = null;
    }
    if (wsRef.current) {
      const ws = wsRef.current;
      wsRef.current = null;
      if (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING) {
        ws.close(1000, "User ended session");
      }
    }
    if (audioCtxRef.current) {
      const ctx = audioCtxRef.current;
      audioCtxRef.current = null;
      void ctx.close().catch(() => {});
    }
  }, [resetTurnState, stopAiSpeakingWatch]);

  const setMuted = useCallback(
    (muted: boolean) => {
      userMutedRef.current = muted;
      syncMicTrackMute();
      if (muted) {
        sendAudioStreamEnd("mute");
      }
    },
    [sendAudioStreamEnd, syncMicTrackMute]
  );

  const setInputMode = useCallback(
    (mode: VoiceInputMode) => {
      inputModeRef.current = mode;
      syncMicTrackMute();
    },
    [syncMicTrackMute]
  );

  const setPttActive = useCallback(
    (active: boolean, options?: { cancel?: boolean }) => {
      if (pttActiveRef.current === active) return;
      pttActiveRef.current = active;
      syncMicTrackMute();

      const ws = wsRef.current;
      const isOpen =
        ws !== null && ws.readyState === WebSocket.OPEN && setupDoneRef.current;

      if (active) {
        autoContinueCountRef.current = 0;
        pttReleasedAtRef.current = null;
        suppressCancelledTurnRef.current = false;
        if (suppressCancelledTimerRef.current !== null) {
          window.clearTimeout(suppressCancelledTimerRef.current);
          suppressCancelledTimerRef.current = null;
        }
        pendingPttChunksRef.current = [];
        pttTurnAudioChunksRef.current = [];
        pttTurnSampleCountRef.current = 0;
        pttActivitySentRef.current = false;
        playbackRef.current?.clear();
        stopAiSpeakingWatch();
        lastUserSpeechAtRef.current = Date.now();
        pttTurnStartChunksRef.current = micChunksSentRef.current;
        pttTurnStartedAtRef.current = Date.now();
        pttSpokeInTurnRef.current = false;
        pttLastVoiceMsRef.current = null;
        pttSendHintShownRef.current = false;
        callbacksRef.current?.onPttSendHintChange?.(false);
        callbacksRef.current?.onAiThinkingChange?.(false);
        if (audioCtxRef.current && audioCtxRef.current.state !== "running") {
          void audioCtxRef.current.resume().catch(() => {});
        }
      } else {
        const now = Date.now();
        const isCancel = Boolean(options?.cancel);
        const buffered = pendingPttChunksRef.current;
        pendingPttChunksRef.current = [];
        const turnAudioChunks = pttTurnAudioChunksRef.current;
        pttTurnAudioChunksRef.current = [];
        pttTurnSampleCountRef.current = 0;
        const activityWasSent = pttActivitySentRef.current;
        pttActivitySentRef.current = false;

        lastUserSpeechAtRef.current = now;
        pttReleasedAtRef.current = now;
        toolCalledInTurnRef.current = false;
        const heldMs = pttTurnStartedAtRef.current
          ? now - pttTurnStartedAtRef.current
          : 0;
        const audioCtxState = audioCtxRef.current?.state ?? "none";
        pttSpokeInTurnRef.current = false;
        pttLastVoiceMsRef.current = null;
        pttSendHintShownRef.current = false;
        callbacksRef.current?.onPttSendHintChange?.(false);

        const emitCapturedTurnAudio = () => {
          if (
            turnAudioChunks.length > 0 &&
            callbacksRef.current?.onPttAudioCaptured
          ) {
            const wavBlob = encodeInt16ChunksToWavBlob(turnAudioChunks, 16000);
            callbacksRef.current.onPttAudioCaptured({
              turnId: `ptt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              wavBlob,
              durationMs: Math.max(250, heldMs)
            });
          }
        };

        if (!activityWasSent) {
          if (!isCancel && heldMs >= 260 && buffered.length > 0 && isOpen) {
            ws.send(JSON.stringify({ realtimeInput: { activityStart: {} } }));
            callbacksRef.current?.onTelemetry?.("activity_start", {
              micChunksSent: micChunksSentRef.current,
              bufferedChunks: buffered.length
            });
            for (const chunk of buffered) {
              ws.send(
                JSON.stringify({
                  realtimeInput: {
                    audio: {
                      mimeType: "audio/pcm;rate=16000",
                      data: int16ToBase64(chunk)
                    }
                  }
                })
              );
              micChunksSentRef.current += 1;
            }
            ws.send(JSON.stringify({ realtimeInput: { activityEnd: {} } }));
            emitCapturedTurnAudio();
            callbacksRef.current?.onAiThinkingChange?.(true);
            callbacksRef.current?.onTelemetry?.("activity_end", {
              micChunksSent: micChunksSentRef.current,
              chunksInTurn: buffered.length,
              audioCtxState
            });
          } else {
            callbacksRef.current?.onAiThinkingChange?.(false);
            callbacksRef.current?.onTelemetry?.("ptt_aborted_short_or_cancel", {
              heldMs,
              isCancel,
              bufferedChunks: buffered.length
            });
          }
          return;
        }

        const chunksInTurn = micChunksSentRef.current - pttTurnStartChunksRef.current;
        if (isOpen) {
          ws.send(JSON.stringify({ realtimeInput: { activityEnd: {} } }));
          if (isCancel) {
            suppressCancelledTurnRef.current = true;
            if (suppressCancelledTimerRef.current !== null) {
              window.clearTimeout(suppressCancelledTimerRef.current);
            }
            suppressCancelledTimerRef.current = window.setTimeout(() => {
              suppressCancelledTurnRef.current = false;
              suppressCancelledTimerRef.current = null;
            }, 5000);
            callbacksRef.current?.onAiThinkingChange?.(false);
            callbacksRef.current?.onTelemetry?.("ptt_cancelled_mid_stream", {
              heldMs,
              chunksInTurn
            });
            return;
          }
          if (chunksInTurn > 0) {
            emitCapturedTurnAudio();
            callbacksRef.current?.onAiThinkingChange?.(true);
          }
          callbacksRef.current?.onTelemetry?.("activity_end", {
            micChunksSent: micChunksSentRef.current,
            chunksInTurn,
            audioCtxState
          });
        }
        if (!isCancel && heldMs >= 800 && chunksInTurn === 0) {
          callbacksRef.current?.onTelemetry?.("mic_zero_chunks_warning", {
            heldMs,
            audioCtxState
          });
          callbacksRef.current?.onMicSilentWarning?.(
            "ไม่ได้รับเสียงจากไมโครโฟน กรุณากดปุ่มไมค์ค้างไว้ขณะพูดอีกครั้ง หรือกด 'เปิดใน Safari' หากใช้บน iPhone แล้วพูดไม่ได้"
          );
          if (audioCtxRef.current && audioCtxRef.current.state !== "running") {
            void audioCtxRef.current.resume().catch(() => {});
          }
        }
      }
    },
    [stopAiSpeakingWatch, syncMicTrackMute]
  );

  const setEchoGateEnabled = useCallback((enabled: boolean) => {
    echoGateEnabledRef.current = enabled;
  }, []);

  const resumeAudioContext = useCallback(() => {
    if (audioCtxRef.current && audioCtxRef.current.state !== "running") {
      void audioCtxRef.current.resume().catch(() => {});
    }
  }, []);

  const pauseForManualCardDraw = useCallback(() => {
    cardDrawPausedRef.current = true;
    pttActiveRef.current = false;
    syncMicTrackMute();
    sendAudioStreamEnd("manual_card_draw");
    callbacksRef.current?.onAiThinkingChange?.(false);
    callbacksRef.current?.onPttSendHintChange?.(false);
  }, [sendAudioStreamEnd, syncMicTrackMute]);

  const pauseForManualPalmScan = useCallback(() => {
    cardDrawPausedRef.current = true;
    pttActiveRef.current = false;
    syncMicTrackMute();
    sendAudioStreamEnd("manual_palm_scan");
    callbacksRef.current?.onAiThinkingChange?.(false);
    callbacksRef.current?.onPttSendHintChange?.(false);
  }, [sendAudioStreamEnd, syncMicTrackMute]);

  const resumeFromCardDraw = useCallback(() => {
    cardDrawPausedRef.current = false;
    syncMicTrackMute();
    resumeAudioContext();
    callbacksRef.current?.onAiThinkingChange?.(false);
    callbacksRef.current?.onPttSendHintChange?.(false);
  }, [resumeAudioContext, syncMicTrackMute]);

  const sendToolResponse = useCallback(
    (callId: string, name: string, resultText: string) => {
      cardDrawPausedRef.current = false;
      hasDrawnCardsInCallRef.current = true;
      autoContinueCountRef.current = 0;
      resumeAudioContext();
      const ws = wsRef.current;
      if (!ws || ws.readyState !== WebSocket.OPEN) return;

      const now = Date.now();
      lastUserSpeechAtRef.current = now;
      pttReleasedAtRef.current = now;
      callbacksRef.current?.onAiThinkingChange?.(true);

      if (callId.startsWith("manual_")) {
        const systemLead =
          name === "trigger_palm_scan"
            ? "[ระบบ: ลูกดวงสแกนฝ่ามือเรียบร้อยแล้ว นี่คือผลวิเคราะห์ลายมือจากระบบ กรุณาเริ่มอ่านคำทำนายเส้นชีวิต เส้นสมอง เส้นหัวใจ เส้นวาสนาอย่างอบอุ่นและกระชับ ห้ามอ่านข้อความในวงเล็บออกเสียง]"
            : "[ระบบ: ลูกดวงตั้งจิตเลือกไพ่บนโต๊ะเรียบร้อยแล้ว นี่คือผลไพ่จริงจากระบบ กรุณาเริ่มอ่านคำทำนายไพ่ทีละใบอย่างอบอุ่นตามลำดับ ห้ามอ่านข้อความในวงเล็บออกเสียง]";

        ws.send(
          JSON.stringify({
            clientContent: {
              turns: [
                {
                  role: "user",
                  parts: [
                    {
                      text: `${systemLead}\n${resultText}`
                    }
                  ]
                }
              ],
              turnComplete: true
            }
          })
        );
        callbacksRef.current?.onTelemetry?.(
          name === "trigger_palm_scan"
            ? "manual_palm_scan_result_sent"
            : "manual_card_draw_result_sent",
          {
            callId,
            name
          }
        );
        return;
      }

      ws.send(
        JSON.stringify({
          toolResponse: {
            functionResponses: [
              {
                id: callId,
                name,
                response: { result: resultText }
              }
            ]
          }
        })
      );
      callbacksRef.current?.onTelemetry?.("tool_response_sent", { callId, name });
    },
    [resumeAudioContext]
  );

  const sendOneMinuteWarning = useCallback((isCompanion = false) => {
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) return;

    const warningText = isCompanion
      ? "[ระบบ: เหลือเวลาคุยในสายรอบนี้อีกประมาณ 1 นาทีสุดท้าย กรุณาแจ้งผู้ใช้ด้วยน้ำเสียงนุ่มนวลว่าเวลาสายรอบนี้ใกล้หมดแล้ว สรุปแก่นที่คุยกันไว้พร้อม 1 คำถามหรือ 1 ก้าวเล็กๆ และบอกว่ากดปุ่ม 'คุยเรื่องนี้ต่อ' เพื่อคุยต่อได้ฟรีอีก 7 นาที หรือพิมพ์คุยต่อฟรีในแชต LINE ได้เสมอ ห้ามอ่านข้อความในวงเล็บออกเสียง]"
      : "[ระบบ: เหลือเวลาคุยอีก 1 นาทีสุดท้าย กรุณาสรุปคำทำนายและให้กำลังใจปิดท้ายอย่างอบอุ่น ห้ามอ่านข้อความในวงเล็บออกเสียง]";

    ws.send(
      JSON.stringify({
        clientContent: {
          turns: [
            {
              role: "user",
              parts: [
                {
                  text: warningText
                }
              ]
            }
          ],
          turnComplete: false
        }
      })
    );
    callbacksRef.current?.onTelemetry?.("one_minute_warning_sent", { isCompanion });
  }, []);

  const connect = useCallback(
    async (
      config: GeminiSessionConfig,
      cb: VoiceAdapterCallbacks,
      preAcquired?: { audioCtx: AudioContext; stream: MediaStream }
    ) => {
      disconnect();
      callbacksRef.current = cb;
      sessionDisciplineRef.current = config.discipline?.trim() || "tarot";

      try {
        if (!preAcquired) {
          cb.onLog("กำลังขอสิทธิ์ไมโครโฟนและปลดล็อกเสียง...");
        }
        const audioCtx = preAcquired?.audioCtx ?? new window.AudioContext();
        if (audioCtx.state === "suspended") {
          await audioCtx.resume();
        }
        audioCtxRef.current = audioCtx;

        const stream = preAcquired?.stream ?? (await requestMicrophoneStream());
        if (audioCtx.state !== "running") {
          await audioCtx.resume().catch(() => {});
        }
        audioCtx.onstatechange = () => {
          cb.onTelemetry?.("audio_ctx_state_change", { state: audioCtx.state });
        };
        const playback = new PcmPlaybackQueue(
          audioCtx,
          24000,
          speakerVolumeRef.current
        );
        playbackRef.current = playback;

        const endpoint = `${config.wsUrl}?access_token=${encodeURIComponent(config.token)}`;
        cb.onLog(`เชื่อมต่อ Gemini Live (${config.model})...`);
        cb.onTelemetry?.("ws_connecting", {
          model: config.model,
          inputSampleRate: audioCtx.sampleRate,
          inputMode: inputModeRef.current,
          echoGateEnabled: echoGateEnabledRef.current
        });

        const ws = new WebSocket(endpoint);
        ws.binaryType = "arraybuffer";
        const textDecoder = new TextDecoder("utf-8");
        wsRef.current = ws;

        ws.onopen = () => {
          if (audioCtx.state !== "running") {
            void audioCtx.resume().catch(() => {});
          }
          const track = stream.getAudioTracks()[0];
          cb.onLog("WebSocket เปิดแล้ว ส่งข้อมูล setup...");
          cb.onTelemetry?.("ws_open", {
            inputSampleRate: audioCtx.sampleRate,
            audioCtxState: audioCtx.state,
            micTrackState: track?.readyState ?? "none",
            micTrackMuted: track?.muted ?? null
          });
          ws.send(
            JSON.stringify({
              setup: {
                model: config.model
              }
            })
          );

          micRef.current = new MicCapture({
            context: audioCtx,
            stream,
            onLevel: (level) => {
              if (
                cardDrawPausedRef.current ||
                (inputModeRef.current === "ptt" && !pttActiveRef.current)
              ) {
                cb.onLevel(0);
                return;
              }
              cb.onLevel(level);
              if (level > maxRecentLevelRef.current) {
                maxRecentLevelRef.current = level;
              }
            },
            onPcmChunk: (pcm16k, rms) => {
              if (
                !setupDoneRef.current ||
                ws.readyState !== WebSocket.OPEN ||
                cardDrawPausedRef.current
              ) {
                return;
              }

              if (inputModeRef.current === "ptt") {
                if (!pttActiveRef.current) {
                  return;
                }
                if (pttTurnSampleCountRef.current < 480_000) {
                  const chunkCopy = new Int16Array(pcm16k);
                  pttTurnAudioChunksRef.current.push(chunkCopy);
                  pttTurnSampleCountRef.current += chunkCopy.length;
                }
                const nowMs = Date.now();
                lastUserSpeechAtRef.current = nowMs;
                if (rms >= 0.025) {
                  pttSpokeInTurnRef.current = true;
                  pttLastVoiceMsRef.current = nowMs;
                  if (pttSendHintShownRef.current) {
                    pttSendHintShownRef.current = false;
                    cb.onPttSendHintChange?.(false);
                  }
                } else if (
                  pttSpokeInTurnRef.current &&
                  !pttSendHintShownRef.current &&
                  pttLastVoiceMsRef.current !== null &&
                  nowMs - pttLastVoiceMsRef.current >= 3000
                ) {
                  pttSendHintShownRef.current = true;
                  cb.onPttSendHintChange?.(true);
                }

                if (!pttActivitySentRef.current) {
                  pendingPttChunksRef.current.push(pcm16k);
                  const heldMs = pttTurnStartedAtRef.current
                    ? nowMs - pttTurnStartedAtRef.current
                    : 0;
                  if (heldMs < 200 && pendingPttChunksRef.current.length < 3) {
                    return;
                  }
                  pttActivitySentRef.current = true;
                  ws.send(JSON.stringify({ realtimeInput: { activityStart: {} } }));
                  cb.onTelemetry?.("activity_start", {
                    micChunksSent: micChunksSentRef.current,
                    bufferedChunks: pendingPttChunksRef.current.length
                  });
                  const buffered = pendingPttChunksRef.current;
                  pendingPttChunksRef.current = [];
                  for (const chunk of buffered) {
                    ws.send(
                      JSON.stringify({
                        realtimeInput: {
                          audio: {
                            mimeType: "audio/pcm;rate=16000",
                            data: int16ToBase64(chunk)
                          }
                        }
                      })
                    );
                    micChunksSentRef.current += 1;
                  }
                  return;
                }
              } else {
                if (echoGateEnabledRef.current && playback.isPlayingOrTail(ECHO_GATE_TAIL_MS)) {
                  sendAudioStreamEnd("echo_gate");
                  return;
                }
                if (rms >= 0.015) {
                  lastUserSpeechAtRef.current = Date.now();
                }
                handsfreeStreamActiveRef.current = true;
              }

              ws.send(
                JSON.stringify({
                  realtimeInput: {
                    audio: {
                      mimeType: "audio/pcm;rate=16000",
                      data: int16ToBase64(pcm16k)
                    }
                  }
                })
              );
              micChunksSentRef.current += 1;

              if (micChunksSentRef.current % 50 === 0) {
                cb.onTelemetry?.("mic_heartbeat", {
                  chunksSent: micChunksSentRef.current,
                  maxLevel: Number(maxRecentLevelRef.current.toFixed(3)),
                  inputMode: inputModeRef.current,
                  audioCtxState: audioCtx.state,
                  wsReadyState: ws.readyState
                });
                maxRecentLevelRef.current = 0;
              }
            }
          });
          syncMicTrackMute();
        };

        ws.onmessage = (event) => {
          try {
            let raw: string;
            if (event.data instanceof ArrayBuffer) {
              raw = textDecoder.decode(event.data);
            } else if (typeof event.data === "string") {
              raw = event.data;
            } else if (event.data instanceof Uint8Array) {
              raw = textDecoder.decode(event.data);
            } else {
              cb.onLog(`ข้ามข้อความ WebSocket ชนิดไม่รองรับ: ${typeof event.data}`);
              return;
            }
            const msg = JSON.parse(raw) as GeminiServerMessage;

            if (msg.error) {
              cb.onLog(`Gemini error payload: ${JSON.stringify(msg.error)}`);
              cb.onTelemetry?.("gemini_error_payload", { error: msg.error });
            }

            if (msg.goAway) {
              cb.onLog(`Gemini goAway: ${JSON.stringify(msg.goAway)}`);
              cb.onTelemetry?.("gemini_go_away", { goAway: msg.goAway });
            }

            if (msg.setupComplete && !setupDoneRef.current) {
              setupDoneRef.current = true;
              pendingAutoCloseRef.current = false;
              cb.onLog("Gemini Live พร้อมสนทนาแล้ว — หมอดูกำลังทักทาย...");
              cb.onTelemetry?.("setup_complete");
              cb.onConnected();
              lastUserSpeechAtRef.current = Date.now();
              ws.send(
                JSON.stringify({
                  clientContent: {
                    turns: [
                      {
                        role: "user",
                        parts: [
                          {
                            text: "[เริ่มสนทนา: ทักทายลูกดวงก่อนอย่างอบอุ่นตามคำแนะนำในระบบ ห้ามอ่านข้อความในวงเล็บออกเสียง]"
                          }
                        ]
                      }
                    ],
                    turnComplete: true
                  }
                })
              );
              cb.onTelemetry?.("proactive_greeting_triggered");
              return;
            }

            if (msg.toolCall?.functionCalls && msg.toolCall.functionCalls.length > 0 && !suppressCancelledTurnRef.current) {
              const flushPreToolAssistantBubble = () => {
                const preToolText = sanitizeTranscriptText(assistantBufferRef.current);
                if (preToolText.length > 0) {
                  const durationMs =
                    modelTurnStartRef.current !== null
                      ? Date.now() - modelTurnStartRef.current
                      : undefined;
                  cb.onTranscript?.({
                    role: "assistant",
                    text: preToolText,
                    final: true,
                    latencyMs: currentTurnLatencyMsRef.current,
                    durationMs
                  });
                }
                assistantBufferRef.current = "";
                modelTurnStartRef.current = null;
                currentTurnLatencyMsRef.current = undefined;
              };

              for (const call of msg.toolCall.functionCalls) {
                if (call.name === "trigger_card_draw") {
                  flushPreToolAssistantBubble();
                  toolCalledInTurnRef.current = true;
                  sendAudioStreamEnd("card_draw");
                  cardDrawPausedRef.current = true;
                  hasScannedPalmInCallRef.current = true;
                  pttActiveRef.current = false;
                  cb.onAiThinkingChange?.(false);
                  cb.onPttSendHintChange?.(false);
                  const rawSpread = call.args?.spread_type;
                  const spreadType: SpreadType =
                    rawSpread === "1_card" || rawSpread === "5_cards"
                      ? rawSpread
                      : "3_cards";
                  const question =
                    typeof call.args?.question === "string" ? call.args.question : "";
                  const callId = call.id || `call_${Date.now()}`;
                  cb.onLog(`หมอดูขอให้เปิดไพ่ (${spreadType})`);
                  cb.onTelemetry?.("tool_trigger_card_draw", {
                    callId,
                    spreadType,
                    question
                  });
                  cb.onCardDrawRequested?.({
                    callId,
                    name: "trigger_card_draw",
                    spreadType,
                    question
                  });
                } else if (call.name === "trigger_palm_scan") {
                  flushPreToolAssistantBubble();
                  toolCalledInTurnRef.current = true;
                  sendAudioStreamEnd("palm_scan");
                  cardDrawPausedRef.current = true;
                  hasScannedPalmInCallRef.current = true;
                  pttActiveRef.current = false;
                  syncMicTrackMute();
                  cb.onAiThinkingChange?.(false);
                  cb.onPttSendHintChange?.(false);
                  const rawHand = call.args?.hand_side;
                  const handSide: "right" | "left" | undefined =
                    rawHand === "left"
                      ? "left"
                      : rawHand === "right"
                        ? "right"
                        : undefined;
                  const focusTopic =
                    typeof call.args?.focus_topic === "string"
                      ? call.args.focus_topic
                      : "";
                  const callId = call.id || `call_palm_${Date.now()}`;
                  cb.onLog("หมอดูขอให้สแกนฝ่ามือ");
                  cb.onTelemetry?.("tool_trigger_palm_scan", {
                    callId,
                    handSide: handSide ?? null,
                    focusTopic
                  });
                  cb.onPalmScanRequested?.({
                    callId,
                    name: "trigger_palm_scan",
                    handSide,
                    focusTopic
                  });
                } else if (call.name === "end_reading_session") {
                  const reason =
                    typeof call.args?.farewell_reason === "string"
                      ? call.args.farewell_reason
                      : "completed";
                  const callId = call.id || `call_end_${Date.now()}`;
                  if (
                    reason !== "timeout" &&
                    reason !== "one_minute_warning" &&
                    isPacingCheckNotFarewell(lastUserTextRef.current)
                  ) {
                    ws.send(
                      JSON.stringify({
                        toolResponse: {
                          functionResponses: [
                            {
                              id: callId,
                              name: "end_reading_session",
                              response: {
                                result:
                                  "ยังไม่วางสาย — ลูกดวงแค่ถามเช็กว่าคุณพูดจบหรือยัง ไม่ได้ขอวางสาย กรุณาตอบต่อให้จบประเด็นอย่างสุภาพเป็นธรรมชาติ ห้ามบอกลาหรือวางสาย"
                              }
                            }
                          ]
                        }
                      })
                    );
                    cb.onTelemetry?.("tool_end_reading_session_blocked", {
                      callId,
                      reason,
                      lastUserText: lastUserTextRef.current
                    });
                    continue;
                  }
                  pendingAutoCloseRef.current = true;
                  farewellTurnCompleteRef.current = false;
                  farewellAudioReceivedRef.current = false;
                  sendAudioStreamEnd("auto_end");
                  pttActiveRef.current = false;
                  ws.send(
                    JSON.stringify({
                      toolResponse: {
                        functionResponses: [
                          {
                            id: callId,
                            name: "end_reading_session",
                            response: {
                              result:
                                "รับทราบ กำลังวางสายอัตโนมัติและส่งการ์ดสรุปเข้าแชต LINE ให้ลูกดวง"
                            }
                          }
                        ]
                      }
                    })
                  );
                  cb.onTelemetry?.("tool_end_reading_session", { callId, reason });
                  cb.onLog("หมอดูสรุปปิดดวงแล้ว รอกล่าวลาจบก่อนวางสาย...");
                  const scheduledAt = Date.now();
                  if (autoCloseTimerRef.current !== null) {
                    window.clearInterval(autoCloseTimerRef.current);
                  }
                  autoCloseTimerRef.current = window.setInterval(() => {
                    const elapsedWait = Date.now() - scheduledAt;
                    const stillPlaying = playback.isPlayingOrTail(1400);
                    const doneWithAudio =
                      farewellTurnCompleteRef.current && !stillPlaying;
                    const doneSilentFarewell =
                      !farewellAudioReceivedRef.current &&
                      elapsedWait >= 5500 &&
                      !stillPlaying;
                    if (doneWithAudio || doneSilentFarewell || elapsedWait >= 18000) {
                      if (autoCloseTimerRef.current !== null) {
                        window.clearInterval(autoCloseTimerRef.current);
                        autoCloseTimerRef.current = null;
                      }
                      cb.onAutoEndRequested?.(reason);
                    }
                  }, 200);
                }
              }
            }

            if (msg.usageMetadata) {
              const delta = parseUsageCounts(msg.usageMetadata);
              if (delta.promptTokens > 0 || delta.responseTokens > 0) {
                promptTokensSumRef.current += delta.promptTokens;
                responseTokensSumRef.current += delta.responseTokens;
                cb.onUsageUpdate?.({
                  promptTokens: promptTokensSumRef.current,
                  responseTokens: responseTokensSumRef.current
                });
              }
            }

            const sc = msg.serverContent;
            if (!sc) {
              if (msg.usageMetadata) {
                cb.onTelemetry?.("usage_metadata", {
                  usageMetadata: msg.usageMetadata
                });
              }
              return;
            }

            if (suppressCancelledTurnRef.current) {
              userBufferRef.current = "";
              assistantBufferRef.current = "";
              if (sc.turnComplete) {
                suppressCancelledTurnRef.current = false;
                if (suppressCancelledTimerRef.current !== null) {
                  window.clearTimeout(suppressCancelledTimerRef.current);
                  suppressCancelledTimerRef.current = null;
                }
                modelTurnStartRef.current = null;
                currentTurnLatencyMsRef.current = undefined;
                toolCalledInTurnRef.current = false;
                playback.resetTurnStats();
              }
              return;
            }

            const suppressGeminiUserStt =
              inputModeRef.current === "ptt" && Boolean(cb.onPttAudioCaptured);

            if (sc.inputTranscription?.text) {
              lastUserSpeechAtRef.current = Date.now();
              autoContinueCountRef.current = 0;
              userBufferRef.current += sc.inputTranscription.text;
              const cleanUser = sanitizeTranscriptText(userBufferRef.current);
              if (cleanUser && !suppressGeminiUserStt) {
                cb.onTranscript?.({
                  role: "user",
                  text: cleanUser,
                  final: false
                });
              }
            }

            const parts = sc.modelTurn?.parts ?? [];
            const hasAudioPart = parts.some(
              (p) => p.inlineData?.data && (p.inlineData.mimeType ?? "").startsWith("audio/pcm")
            );
            const outText = sc.outputTranscription?.text ?? "";

            if ((hasAudioPart || outText) && modelTurnStartRef.current === null) {
              const now = Date.now();
              modelTurnStartRef.current = now;
              cb.onAiThinkingChange?.(false);
              const refTime =
                (inputModeRef.current === "ptt" ? pttReleasedAtRef.current : null) ??
                lastUserSpeechAtRef.current;
              const latencyMs =
                refTime !== null ? Math.max(0, now - refTime) : undefined;
              pttReleasedAtRef.current = null;
              currentTurnLatencyMsRef.current = latencyMs;

              const flushedUser = sanitizeTranscriptText(userBufferRef.current);
              userBufferRef.current = "";
              if (flushedUser.length > 0) {
                lastUserTextRef.current = flushedUser;
                if (!suppressGeminiUserStt) {
                  cb.onTranscript?.({
                    role: "user",
                    text: flushedUser,
                    final: true
                  });
                }
              }

              cb.onTelemetry?.("model_first_audio", {
                latencyMs,
                userText: flushedUser || null,
                micChunksSent: micChunksSentRef.current
              });
              if (latencyMs !== undefined) {
                cb.onLog(`เริ่มตอบใน ${(latencyMs / 1000).toFixed(2)}s`);
              }
            }

            if (outText) {
              assistantBufferRef.current += outText;
              const cleanOut = sanitizeTranscriptText(assistantBufferRef.current);
              if (cleanOut) {
                cb.onTranscript?.({
                  role: "assistant",
                  text: cleanOut,
                  final: false,
                  latencyMs: currentTurnLatencyMsRef.current
                });
              }
            }

            for (const part of parts) {
              const mime = part.inlineData?.mimeType ?? "";
              const data = part.inlineData?.data;
              if (data && mime.startsWith("audio/pcm")) {
                if (pendingAutoCloseRef.current) {
                  farewellAudioReceivedRef.current = true;
                }
                playback.enqueue(data);
                startAiSpeakingWatch();
              }
            }

            if (sc.interrupted) {
              cb.onAiThinkingChange?.(false);
              playback.clear();
              playback.resetTurnStats();
              stopAiSpeakingWatch();
              const partialAssistant = sanitizeTranscriptText(assistantBufferRef.current);
              const durationMs =
                modelTurnStartRef.current !== null
                  ? Date.now() - modelTurnStartRef.current
                  : undefined;
              if (partialAssistant.length > 0) {
                cb.onTranscript?.({
                  role: "assistant",
                  text: `${partialAssistant} (ถูกแทรก)`,
                  final: true,
                  latencyMs: currentTurnLatencyMsRef.current,
                  durationMs
                });
              }
              cb.onTelemetry?.("model_interrupted", {
                partialAssistant: partialAssistant || null,
                durationMs,
                micChunksSent: micChunksSentRef.current
              });
              cb.onLog("ผู้ใช้พูดแทรก — หยุดเสียงเก่าทันที");
              modelTurnStartRef.current = null;
              currentTurnLatencyMsRef.current = undefined;
              assistantBufferRef.current = "";
              toolCalledInTurnRef.current = false;
            }

            if (sc.turnComplete) {
              if (pendingAutoCloseRef.current) {
                farewellTurnCompleteRef.current = true;
              }
              cb.onAiThinkingChange?.(false);
              const finalAssistant = sanitizeTranscriptText(assistantBufferRef.current);
              const durationMs =
                modelTurnStartRef.current !== null
                  ? Date.now() - modelTurnStartRef.current
                  : undefined;
              if (finalAssistant.length > 0) {
                cb.onTranscript?.({
                  role: "assistant",
                  text: finalAssistant,
                  final: true,
                  latencyMs: currentTurnLatencyMsRef.current,
                  durationMs
                });
              }
              const rawUsage = msg.usageMetadata as
                | {
                    promptTokenCount?: number;
                    responseTokenCount?: number;
                    candidatesTokenCount?: number;
                    promptTokensDetails?: Array<{ modality?: string; tokenCount?: number }>;
                  }
                | undefined;
              const promptTokenCount =
                typeof rawUsage?.promptTokenCount === "number"
                  ? rawUsage.promptTokenCount
                  : null;
              const responseTokenCount =
                typeof rawUsage?.responseTokenCount === "number"
                  ? rawUsage.responseTokenCount
                  : typeof rawUsage?.candidatesTokenCount === "number"
                    ? rawUsage.candidatesTokenCount
                    : null;
              const audioPromptTokens =
                rawUsage?.promptTokensDetails?.find((d) => d.modality === "AUDIO")
                  ?.tokenCount ?? null;
              const textPromptTokens =
                rawUsage?.promptTokensDetails?.find((d) => d.modality === "TEXT")
                  ?.tokenCount ?? null;

              cb.onTelemetry?.("model_turn_complete", {
                assistantText: finalAssistant || null,
                latencyMs: currentTurnLatencyMsRef.current ?? null,
                responseDurationMs: durationMs ?? null,
                micChunksSent: micChunksSentRef.current,
                audioUnderruns: playback.getUnderrunCount(),
                cutoffDetected: finalAssistant ? looksAbruptlyCutOff(finalAssistant) : false,
                endingSnippet: finalAssistant ? finalAssistant.slice(-28) : null,
                promptTokenCount,
                responseTokenCount,
                textPromptTokens,
                audioPromptTokens,
                usageMetadata: msg.usageMetadata ?? null
              });
              playback.resetTurnStats();
              if (durationMs !== undefined) {
                cb.onLog(`จบคำตอบ (ใช้เวลาพูด ${(durationMs / 1000).toFixed(2)}s)`);
              }
              modelTurnStartRef.current = null;
              currentTurnLatencyMsRef.current = undefined;
              assistantBufferRef.current = "";

              const shouldAutoOpenCards =
                sessionDisciplineRef.current !== "palmistry" &&
                !hasDrawnCardsInCallRef.current &&
                !toolCalledInTurnRef.current &&
                !cardDrawPausedRef.current &&
                !pendingAutoCloseRef.current &&
                micChunksSentRef.current > 0 &&
                finalAssistant.length > 0 &&
                CARD_DRAW_INVITE_RE.test(finalAssistant) &&
                !CARD_DRAW_QUESTION_GUARD_RE.test(finalAssistant);
              const shouldAutoOpenPalm =
                sessionDisciplineRef.current === "palmistry" &&
                !hasScannedPalmInCallRef.current &&
                !toolCalledInTurnRef.current &&
                !cardDrawPausedRef.current &&
                !pendingAutoCloseRef.current &&
                micChunksSentRef.current > 0 &&
                finalAssistant.length > 0 &&
                shouldTriggerPalmScanFallback(finalAssistant);
              toolCalledInTurnRef.current = false;

              if (shouldAutoOpenCards) {
                cardDrawPausedRef.current = true;
                pttActiveRef.current = false;
                syncMicTrackMute();
                sendAudioStreamEnd("auto_card_draw_fallback");
                const qText = lastUserTextRef.current || "ดูดวงไพ่ทาโร่";
                const spreadType: SpreadType = /5\s*ใบ|ห้าใบ|เจาะลึก/u.test(qText)
                  ? "5_cards"
                  : /1\s*ใบ|หนึ่งใบ|ใช่ไหม|ใช่หรือไม่/u.test(qText)
                    ? "1_card"
                    : "3_cards";
                const callId = `manual_auto_${Date.now()}`;
                cb.onLog(`เปิดโต๊ะไพ่ให้เลือกอัตโนมัติ (${spreadType})`);
                cb.onTelemetry?.("auto_card_draw_fallback", {
                  spreadType,
                  question: qText,
                  assistantEnding: finalAssistant.slice(-60)
                });
                cb.onCardDrawRequested?.({
                  callId,
                  name: "trigger_card_draw",
                  spreadType,
                  question: qText
                });
              } else if (shouldAutoOpenPalm) {
                hasScannedPalmInCallRef.current = true;
                cardDrawPausedRef.current = true;
                pttActiveRef.current = false;
                syncMicTrackMute();
                sendAudioStreamEnd("auto_palm_scan_fallback");
                const userUtterance = lastUserTextRef.current || "";
                const handSide: "right" | "left" = /มือซ้าย|ข้างซ้าย/u.test(
                  userUtterance
                )
                  ? "left"
                  : "right";
                const focusTopic = userUtterance || "ภาพรวมชีวิต";
                const callId = `manual_palm_auto_${Date.now()}`;
                cb.onLog("เปิดหน้ากล้องสแกนฝ่ามือให้อัตโนมัติ");
                cb.onTelemetry?.("auto_palm_scan_fallback", {
                  handSide,
                  focusTopic,
                  assistantEnding: finalAssistant.slice(-60)
                });
                cb.onPalmScanRequested?.({
                  callId,
                  name: "trigger_palm_scan",
                  handSide,
                  focusTopic
                });
              } else if (
                finalAssistant.length > 0 &&
                micChunksSentRef.current > 0 &&
                !cardDrawPausedRef.current &&
                !pendingAutoCloseRef.current &&
                autoContinueCountRef.current < 1 &&
                looksAbruptlyCutOff(finalAssistant) &&
                ws.readyState === WebSocket.OPEN
              ) {
                autoContinueCountRef.current += 1;
                const trailingTail = finalAssistant.slice(-28);
                cb.onTelemetry?.("auto_continue_triggered", {
                  ending: finalAssistant.slice(-40),
                  count: autoContinueCountRef.current
                });
                cb.onLog("ตรวจพบเสียงขาดช่วงกลางประโยค — กำลังให้หมอดูพูดต่อให้จบ...");
                ws.send(
                  JSON.stringify({
                    clientContent: {
                      turns: [
                        {
                          role: "user",
                          parts: [
                            {
                              text: `[ระบบ: เสียงเมื่อกี้ขาดช่วงกลางประโยคที่คำว่า "...${trailingTail}" กรุณาพูดต่อเฉพาะส่วนที่ยังพูดไม่จบให้ครบประโยคอย่างกระชับและเป็นธรรมชาติ ห้ามทวนคำหรือประโยคเดิมซ้ำ และห้ามอ่านข้อความในวงเล็บออกเสียง]`
                            }
                          ]
                        }
                      ],
                      turnComplete: true
                    }
                  })
                );
              }
            }
          } catch (parseErr) {
            const msg = parseErr instanceof Error ? parseErr.message : String(parseErr);
            cb.onLog(`อ่านข้อความจากเซิร์ฟเวอร์ไม่สำเร็จ: ${msg}`);
            cb.onTelemetry?.("parse_error", { message: msg });
          }
        };

        ws.onerror = () => {
          cb.onTelemetry?.("ws_error", {
            micChunksSent: micChunksSentRef.current,
            wsReadyState: ws.readyState
          });
          cb.onError(new Error("การเชื่อมต่อ WebSocket กับ Gemini Live ขัดข้อง"));
        };

        ws.onclose = (ev) => {
          const reason = ev.reason || `code ${ev.code}`;
          cb.onTelemetry?.("ws_close", {
            code: ev.code,
            reason: ev.reason,
            wasClean: ev.wasClean,
            micChunksSent: micChunksSentRef.current
          });
          cb.onLog(`ปิดการเชื่อมต่อ Gemini Live (${reason})`);
          disconnect();
          cb.onDisconnected(reason);
        };
      } catch (err) {
        cb.onTelemetry?.("connect_exception", {
          message: err instanceof Error ? err.message : String(err)
        });
        disconnect();
        cb.onError(err);
      }
    },
    [disconnect, sendAudioStreamEnd, startAiSpeakingWatch, stopAiSpeakingWatch]
  );

  const setSpeakerVolume = useCallback((volume: number) => {
    const v = Math.max(0, Math.min(1.2, volume));
    speakerVolumeRef.current = v;
    playbackRef.current?.setVolume(v);
  }, []);

  return useMemo(
    () => ({
      connect,
      disconnect,
      setMuted,
      setInputMode,
      setPttActive,
      setEchoGateEnabled,
      setSpeakerVolume,
      pauseForManualCardDraw,
      pauseForManualPalmScan,
      resumeFromCardDraw,
      resumeAudioContext,
      sendToolResponse,
      sendOneMinuteWarning
    }),
    [
      connect,
      disconnect,
      setMuted,
      setInputMode,
      setPttActive,
      setEchoGateEnabled,
      setSpeakerVolume,
      pauseForManualCardDraw,
      pauseForManualPalmScan,
      resumeFromCardDraw,
      resumeAudioContext,
      sendToolResponse,
      sendOneMinuteWarning
    ]
  );
}
