import {
  AlertTriangle,
  ArrowLeft,
  BookOpen,
  Camera,
  CheckCircle2,
  Contrast,
  Eye,
  EyeOff,
  Hand,
  History,
  LogIn,
  MessageCircle,
  MessageSquare,
  Moon,
  Phone,
  RotateCcw,
  Send,
  ShieldCheck
} from "lucide-react";
import { HandSelectCards } from "./HandSelectCards";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  LINE_CANVAS_COLORS,
  LINE_LABELS,
  PALM_LINE_GUIDE_ITEMS,
  type PalmAnalysisResult,
  type PalmLineId,
  type PalmLineResult,
  type PalmMountResult,
  type PalmResultTab,
  paintPalmCanvas,
  renderAnnotatedPalmArtifact
} from "../lib/palm-canvas";
import { preparePalmImage } from "../lib/palm-detector";
import { flushLineSummary, syncSessionPalmImage } from "../lib/session-summary";
import type { ShareCardData } from "../lib/share-card-canvas";
import { type FortuneTellerProfile, getFortuneTeller } from "../lib/tellers";
import { MysticLoadingOverlay } from "./MysticLoadingOverlay";
import { PalmCameraModal } from "./PalmCameraModal";
import { SessionFeedbackCard } from "./SessionFeedbackCard";
import { InlineShareCard } from "./ShareCardModal";

export type {
  PalmAnalysisResult,
  PalmLineId,
  PalmLineResult,
  PalmMountResult,
  PalmResultTab
};

interface PalmReaderModeProps {
  idToken: string | null;
  isLoggedIn: boolean;
  liffIdConfigured: boolean;
  initialTopic: string | null;
  blockedReason?: string | null;
  teller?: FortuneTellerProfile;
  isInClient?: boolean;
  onLogin: () => void;
  onAuthExpired?: () => void;
  onCloseWindow?: () => void;
  onActiveChange?: (active: boolean) => void;
  onBackToHome?: () => void;
  onOpenHistory?: () => void;
  onSessionCompleted?: () => void;
  onStartVoiceCall?: (palmSessionId: string, shareCardData: ShareCardData) => void;
}

interface FollowUpEntry {
  id: string;
  role: "user" | "assistant";
  text: string;
}

interface ValidationErrorState {
  code: string;
  message: string;
  tip: string;
  detectedHand?: "right" | "left";
}

const QUICK_FOCUS_TOPICS = [
  "ภาพรวมชีวิต & จุดเปลี่ยนสำคัญ",
  "การงาน & ความก้าวหน้า",
  "การเงิน & โชคลาภ",
  "ความรัก & คู่ครอง",
  "สุขภาพ & พลังชีวิต"
] as const;

const QUICK_PALM_FOLLOWUPS = [
  "เจาะลึกเส้นวาสนาและการงาน",
  "เจาะลึกเส้นหัวใจและความรัก",
  "จังหวะเปลี่ยนผ่านจากเส้นชีวิต",
  "ข้อควรระวังและวิธีเสริมดวง"
] as const;

export function PalmReaderMode({
  idToken,
  isLoggedIn,
  liffIdConfigured,
  initialTopic,
  blockedReason,
  teller = getFortuneTeller("pan"),
  isInClient,
  onLogin,
  onAuthExpired,
  onCloseWindow,
  onActiveChange,
  onBackToHome,
  onOpenHistory,
  onSessionCompleted,
  onStartVoiceCall
}: PalmReaderModeProps) {
  const [phase, setPhase] = useState<"setup" | "reading" | "summary">("setup");
  const [handSide, setHandSide] = useState<"right" | "left">("right");
  const [focusTopic, setFocusTopic] = useState(
    initialTopic?.trim() || QUICK_FOCUS_TOPICS[0]
  );
  const [cameraModalOpen, setCameraModalOpen] = useState(false);

  const [analyzing, setAnalyzing] = useState(false);
  const [analysisStage, setAnalysisStage] = useState<string[]>([
    "กำลังตรวจสอบความคมชัดและตำแหน่งฝ่ามือ..."
  ]);
  const [validationError, setValidationError] =
    useState<ValidationErrorState | null>(null);
  const [genericError, setGenericError] = useState<string | null>(null);

  const [sessionId, setSessionId] = useState<string | null>(null);
  const [analysis, setAnalysis] = useState<PalmAnalysisResult | null>(null);
  const [capturedPhotoUrl, setCapturedPhotoUrl] = useState<string | null>(null);
  const [creaseMapPhotoUrl, setCreaseMapPhotoUrl] = useState<string | null>(null);
  const [showCreaseMap, setShowCreaseMap] = useState(false);
  const [showLines, setShowLines] = useState(true);
  const [showGuide, setShowGuide] = useState(false);
  const [annotatedPalmDataUrl, setAnnotatedPalmDataUrl] = useState<string | null>(
    null
  );
  const [activeTab, setActiveTab] = useState<PalmResultTab>("overview");

  const [followUps, setFollowUps] = useState<FollowUpEntry[]>([]);
  const [remainingFollowUps, setRemainingFollowUps] = useState(3);
  const [followUpInput, setFollowUpInput] = useState("");
  const [sendingFollowUp, setSendingFollowUp] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const loadedPalmImgRef = useRef<HTMLImageElement | null>(null);
  const lastFileRef = useRef<File | null>(null);
  const syncedImageSessionRef = useRef<string | null>(null);

  const needsLineLogin = liffIdConfigured && !isLoggedIn;

  useEffect(() => {
    onActiveChange?.(phase !== "setup" && Boolean(analysis && sessionId));
  }, [analysis, onActiveChange, phase, sessionId]);

  useEffect(() => {
    if (!sessionId || !idToken || phase === "setup") return;

    const handleLeave = () => {
      void flushLineSummary(sessionId, idToken, { keepalive: true });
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
  }, [idToken, phase, sessionId]);

  const redrawVisibleCanvas = useCallback(
    (tab: PalmResultTab, linesVisible: boolean) => {
      const canvas = canvasRef.current;
      const img = loadedPalmImgRef.current;
      if (!canvas || !img || !analysis) return;
      paintPalmCanvas(canvas, img, analysis.lines, tab, {
        hideLines: !linesVisible,
        showCallouts: true
      });
    },
    [analysis]
  );

  useEffect(() => {
    if (!capturedPhotoUrl || !analysis) {
      loadedPalmImgRef.current = null;
      return;
    }

    const activePhotoUrl =
      showCreaseMap && creaseMapPhotoUrl ? creaseMapPhotoUrl : capturedPhotoUrl;

    let cancelled = false;
    const img = new Image();
    img.onload = () => {
      if (cancelled) return;
      loadedPalmImgRef.current = img;
      if (canvasRef.current) {
        paintPalmCanvas(canvasRef.current, img, analysis.lines, activeTab, {
          hideLines: !showLines,
          showCallouts: true
        });
      }
    };
    img.src = activePhotoUrl;

    return () => {
      cancelled = true;
    };
    // activeTab and showLines are handled in the dedicated effect below
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [capturedPhotoUrl, creaseMapPhotoUrl, showCreaseMap, analysis]);

  useEffect(() => {
    if (!capturedPhotoUrl || !analysis) {
      setAnnotatedPalmDataUrl(null);
      return;
    }

    let cancelled = false;
    void renderAnnotatedPalmArtifact(capturedPhotoUrl, analysis.lines, {
      maxPalmDim: 560,
      quality: 0.85
    }).then((artifact) => {
      if (cancelled) return;
      setAnnotatedPalmDataUrl(artifact?.dataUrl ?? null);
      if (
        artifact?.blob &&
        sessionId &&
        idToken &&
        syncedImageSessionRef.current !== sessionId
      ) {
        syncedImageSessionRef.current = sessionId;
        void syncSessionPalmImage(sessionId, idToken, artifact.blob);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [capturedPhotoUrl, analysis, sessionId, idToken]);

  useEffect(() => {
    if (phase === "reading") {
      redrawVisibleCanvas(activeTab, showLines);
    }
  }, [activeTab, showLines, phase, redrawVisibleCanvas]);

  const handleReset = () => {
    loadedPalmImgRef.current = null;
    syncedImageSessionRef.current = null;
    setPhase("setup");
    setSessionId(null);
    setAnalysis(null);
    setCapturedPhotoUrl(null);
    setCreaseMapPhotoUrl(null);
    setShowCreaseMap(false);
    setShowLines(true);
    setShowGuide(false);
    setAnnotatedPalmDataUrl(null);
    setActiveTab("overview");
    setFollowUps([]);
    setRemainingFollowUps(3);
    setFollowUpInput("");
    setValidationError(null);
    setGenericError(null);
  };

  const handleFileSelected = async (
    file: File | undefined,
    handSideOverride?: "right" | "left"
  ) => {
    if (!file) return;
    lastFileRef.current = file;
    const targetHandSide = handSideOverride ?? handSide;

    setValidationError(null);
    setGenericError(null);

    if (blockedReason) {
      setGenericError(blockedReason);
      return;
    }
    if (!idToken) {
      setGenericError(`กรุณาเข้าสู่ระบบ LINE เพื่อดูลายมือกับ${teller.name}ค่ะ`);
      return;
    }

    setAnalyzing(true);
    setAnalysisStage([
      "กำลังปรับขนาดภาพและตรวจความสว่างของฝ่ามือ...",
      "กำลังสแกนจุดสำคัญและแนวเส้นบนฝ่ามือ..."
    ]);

    try {
      const prepared = await preparePalmImage(file, targetHandSide);
      if (!prepared.ok) {
        setValidationError({
          code: prepared.code,
          message: prepared.message,
          tip: prepared.tip,
          detectedHand: prepared.detectedHand
        });
        return;
      }

      setAnalysisStage([
        "กำลังตรวจสอบความชัดเจนของเส้นลายมือ...",
        `${teller.name}กำลังอ่าน 6 เส้นสำคัญบนฝ่ามือ...`,
        "กำลังขีดเส้นและเรียบเรียงคำทำนายเฉพาะมือของคุณ..."
      ]);

      const formData = new FormData();
      formData.append("image", prepared.blob, `palm-${Date.now()}.jpg`);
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
      formData.append("handSide", targetHandSide);
      if (focusTopic.trim()) {
        formData.append("focusTopic", focusTopic.trim());
      }
      if (prepared.landmarks) {
        formData.append("landmarks", JSON.stringify(prepared.landmarks));
      }
      if (prepared.tracedLines) {
        formData.append("tracedLines", JSON.stringify(prepared.tracedLines));
      }

      const res = await fetch("/api/sessions/palm/analyze", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${idToken}`
        },
        body: formData
      });

      if (res.status === 401) {
        onAuthExpired?.();
        throw new Error("เซสชันหมดอายุ กรุณาลองใหม่อีกครั้งนะคะ");
      }

      const body = (await res.json().catch(() => null)) as {
        sessionId?: string;
        analysis?: PalmAnalysisResult;
        remainingFollowUps?: number;
        error?: string;
        code?: string;
        tip?: string;
        detectedHand?: "right" | "left";
      } | null;

      if (res.status === 422 && body) {
        setValidationError({
          code: body.code || "NOT_A_PALM",
          message: body.error || "ไม่สามารถอ่านเส้นลายมือจากภาพนี้ได้ชัดเจนค่ะ",
          tip:
            body.tip ||
            "กรุณาหงายฝ่ามือในที่แสงสว่างพอดีและถ่ายให้เห็นทั้งฝ่ามือชัดเจน (ไม่ถูกหักโควตา)",
          detectedHand: body.detectedHand
        });
        return;
      }

      if (!res.ok || !body?.sessionId || !body.analysis) {
        throw new Error(
          body?.error || `วิเคราะห์ลายมือไม่สำเร็จ (${res.status})`
        );
      }

      setCapturedPhotoUrl(prepared.dataUrl);
      setCreaseMapPhotoUrl(prepared.creaseMapDataUrl ?? null);
      setShowCreaseMap(false);
      setShowLines(true);
      setShowGuide(false);
      setSessionId(body.sessionId);
      setAnalysis(body.analysis);
      setActiveTab("overview");
      setFollowUps([]);
      setRemainingFollowUps(body.remainingFollowUps ?? 3);
      setPhase("reading");
      onSessionCompleted?.();
    } catch (err) {
      setGenericError(err instanceof Error ? err.message : String(err));
    } finally {
      setAnalyzing(false);
    }
  };

  const handleAskFollowUp = async (overrideMessage?: string) => {
    if (!idToken || !sessionId || sendingFollowUp) return;
    const msg = (overrideMessage ?? followUpInput).trim();
    if (!msg) return;

    setSendingFollowUp(true);
    setGenericError(null);
    try {
      const res = await fetch(`/api/sessions/${sessionId}/palm/followup`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${idToken}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({ message: msg })
      });

      if (res.status === 401) {
        onAuthExpired?.();
        throw new Error("เซสชันหมดอายุ กรุณาลองใหม่อีกครั้งนะคะ");
      }

      const body = (await res.json().catch(() => null)) as {
        reply?: string;
        remainingFollowUps?: number;
        error?: string;
      } | null;

      if (!res.ok || !body?.reply) {
        throw new Error(
          body?.error || `ส่งคำถามเพิ่มเติมไม่สำเร็จ (${res.status})`
        );
      }

      setFollowUps((prev) => [
        ...prev,
        { id: `u-${Date.now()}`, role: "user", text: msg },
        { id: `a-${Date.now() + 1}`, role: "assistant", text: body.reply! }
      ]);
      setRemainingFollowUps(body.remainingFollowUps ?? 0);
      if (!overrideMessage) {
        setFollowUpInput("");
      }
    } catch (err) {
      setGenericError(err instanceof Error ? err.message : String(err));
    } finally {
      setSendingFollowUp(false);
    }
  };

  const openLiveCamera = () => {
    if (!navigator.mediaDevices?.getUserMedia) {
      setGenericError(
        "อุปกรณ์หรือเบราว์เซอร์นี้ไม่รองรับการเปิดกล้องสแกนสด กรุณาเปิดผ่านแอป LINE หรืออนุญาตสิทธิ์กล้องค่ะ"
      );
      return;
    }
    setCameraModalOpen(true);
  };

  const handSideLabel =
    (analysis?.handSide ?? handSide) === "left"
      ? "มือซ้าย (ข้างไม่ถนัด)"
      : "มือขวา (ข้างที่ถนัด)";

  const buildShareCardData = (): ShareCardData | null => {
    if (!analysis) return null;
    return {
      kind: "palm",
      formattedDateTh: new Date().toLocaleDateString("th-TH", {
        day: "numeric",
        month: "short",
        year: "numeric"
      }),
      handSideLabel,
      focusTopic: analysis.focusTopic ?? null,
      headline: analysis.headline,
      overview: analysis.overview,
      caution: analysis.caution ?? null,
      advice: analysis.advice,
      annotatedPalmDataUrl,
      lines: analysis.lines.map((l) => ({
        id: l.id,
        nameTh: l.nameTh || LINE_LABELS[l.id],
        color: LINE_CANVAS_COLORS[l.id] || l.color,
        visible: l.visible,
        traitSummary: l.traitSummary
      })),
      tellerName: teller.name,
      tellerAvatarUrl: teller.avatarUrl
    };
  };

  const selectedLine =
    analysis && activeTab !== "overview"
      ? analysis.lines.find((l) => l.id === activeTab) ?? null
      : null;

  return (
    <div className="my-1 w-full space-y-4 text-left">
      {genericError && (
        <div className="rounded-2xl border border-[#E07A85]/45 bg-[#27131D] p-3.5 text-xs text-[#F5F0FA]">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#E07A85]" />
            <p className="leading-relaxed">{genericError}</p>
          </div>
        </div>
      )}

      {/* 422 / Local Validation Error Card (Zero quota deducted) */}
      {validationError && phase === "setup" && (
        <section className="rounded-2xl border border-[#D4AF6A]/60 bg-[#1E1530] p-4 text-left">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-[#ECD29E]" />
            <div className="min-w-0 flex-1 space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="font-display text-sm font-semibold text-[#F5F0FA]">
                  {validationError.message}
                </h3>
                <span className="rounded-full bg-[#6EC29C]/15 px-2.5 py-0.5 text-[10px] font-semibold text-[#6EC29C]">
                  ไม่ถูกหักโควตา
                </span>
              </div>
              <p className="text-xs leading-relaxed text-[#D9CFE8]">
                คำแนะนำ: {validationError.tip}
              </p>
              <div className="flex flex-wrap gap-2 pt-1">
                {validationError.code === "WRONG_HAND" &&
                  lastFileRef.current &&
                  (validationError.detectedHand === "left" ||
                    validationError.detectedHand === "right") && (
                    <button
                      type="button"
                      disabled={analyzing}
                      onClick={() => {
                        const target = validationError.detectedHand!;
                        setHandSide(target);
                        if (lastFileRef.current) {
                          void handleFileSelected(lastFileRef.current, target);
                        }
                      }}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-[#D4AF6A] px-3.5 py-2 text-xs font-semibold text-[#0B0712] transition hover:bg-[#ECD29E] disabled:opacity-45"
                    >
                      <Hand className="h-3.5 w-3.5" />
                      {validationError.detectedHand === "left"
                        ? "สลับเป็นมือซ้ายแล้ววิเคราะห์ต่อ"
                        : "สลับเป็นมือขวาแล้ววิเคราะห์ต่อ"}
                    </button>
                  )}
                <button
                  type="button"
                  onClick={openLiveCamera}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
                    validationError.code === "WRONG_HAND"
                      ? "border border-[#433263] bg-[#140E20] text-[#ECD29E] hover:border-[#D4AF6A]"
                      : "bg-[#D4AF6A] text-[#0B0712] hover:bg-[#ECD29E]"
                  }`}
                >
                  <Camera className="h-3.5 w-3.5" />
                  สแกนฝ่ามือใหม่
                </button>
              </div>
            </div>
          </div>
        </section>
      )}

      {phase === "setup" && (
        <section className="space-y-4 py-1">
          {onBackToHome && (
            <button
              type="button"
              onClick={onBackToHome}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[#B0A2C6] transition hover:text-[#ECD29E]"
            >
              <ArrowLeft className="h-3.5 w-3.5" /> กลับหน้าหลัก Mootiverse
            </button>
          )}

          <div>
            <div className="flex items-center gap-2">
              <Hand className="h-4 w-4 text-[#ECD29E]" />
              <h2 className="font-display text-lg font-semibold text-[#F5F0FA]">
                ดูลายมือกับ{teller.name}
              </h2>
            </div>
            <p className="mt-1 text-xs leading-relaxed text-[#B0A2C6]">
              สแกนฝ่ามือวิเคราะห์ 4 เส้นหลัก (ชีวิต สมอง หัวใจ วาสนา) พร้อมขีดเส้นอธิบายทีละเส้นบนภาพจริง
            </p>
          </div>

          {/* Giant Visual Hand Selector */}
          <div className="space-y-2">
            <div className="text-xs font-medium text-[#ECD29E]">
              เลือกข้างฝ่ามือที่ต้องการสแกน
            </div>
            <HandSelectCards handSide={handSide} onSelect={setHandSide} />
          </div>

          {/* Optional Focus Topic */}
          <div className="space-y-2">
            <label className="block text-xs font-medium text-[#ECD29E]">
              เรื่องที่อยากให้{teller.shortName}เน้นเป็นพิเศษ (ไม่บังคับ)
              <input
                type="text"
                maxLength={140}
                value={focusTopic}
                onChange={(e) => setFocusTopic(e.target.value)}
                placeholder="เช่น การงานปีนี้ โอกาสย้ายงาน การเงิน หรือความรัก"
                className="mt-1.5 w-full rounded-xl border border-[#2E2245] bg-[#140E20] px-3.5 py-2.5 text-[15px] text-[#F5F0FA] placeholder:text-[#B0A2C6]/60 focus:border-[#D4AF6A] focus:outline-none"
              />
            </label>
            <div className="flex flex-wrap gap-1.5">
              {QUICK_FOCUS_TOPICS.map((topic) => {
                const active = focusTopic.trim() === topic;
                return (
                  <button
                    key={topic}
                    type="button"
                    onClick={() => setFocusTopic(active ? "" : topic)}
                    className={`rounded-full border px-2.5 py-1 text-[11px] font-medium transition ${
                      active
                        ? "border-[#D4AF6A] bg-[#1E1530] text-[#ECD29E]"
                        : "border-[#2E2245] bg-[#140E20] text-[#D9CFE8] hover:border-[#433263]"
                    }`}
                  >
                    {topic}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Primary Scan Action */}
          <div className="space-y-2.5">
            {needsLineLogin ? (
              <button
                type="button"
                onClick={onLogin}
                className="flex w-full items-center justify-center gap-2 rounded-2xl bg-[#6EC29C] py-3.5 text-sm font-semibold text-[#0B0712] transition hover:opacity-95"
              >
                <LogIn className="h-4 w-4" /> เข้าสู่ระบบด้วย LINE ก่อนดูลายมือ
              </button>
            ) : (
              <button
                type="button"
                disabled={analyzing || Boolean(blockedReason)}
                onClick={openLiveCamera}
                className="flex w-full items-center justify-center gap-2 rounded-2xl bg-[#D4AF6A] py-3.5 text-sm font-semibold text-[#0B0712] shadow-[0_8px_24px_rgba(212,175,106,0.22)] transition hover:bg-[#ECD29E] disabled:cursor-not-allowed disabled:opacity-45"
              >
                <Camera className="h-4 w-4" />
                {blockedReason
                  ? "ครบโควตาวันนี้แล้ว"
                  : handSide === "right"
                    ? "เปิดกล้องสแกนมือขวาเลย"
                    : "เปิดกล้องสแกนมือซ้ายเลย"}
              </button>
            )}
            <p className="text-center text-[11px] text-[#B0A2C6]">
              หงายฝ่ามือ กางนิ้วเล็กน้อยในที่แสงสว่าง เห็นตั้งแต่ข้อมือถึงปลายนิ้ว
            </p>
          </div>

          {/* Prominent PDPA Notice */}
          <div className="flex items-start gap-2.5 rounded-2xl border border-[#6EC29C]/35 bg-[#111C18] px-3.5 py-3 text-xs text-[#D9CFE8]">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#6EC29C]" />
            <p className="leading-relaxed">
              <span className="font-semibold text-[#6EC29C]">
                คุ้มครองข้อมูลส่วนบุคคล (PDPA):{" "}
              </span>
              ระบบเก็บรูปลายมือที่ครอปและขีดเส้นแล้วแบบลิงก์ส่วนตัวเพื่อแสดงในสรุป LINE และสมุดบันทึกดวง (ลบอัตโนมัติใน 30 วัน หรือกดลบเองได้ตลอดเวลา)
            </p>
          </div>
        </section>
      )}

      {phase === "reading" && analysis && (
        /* Stage 1: Concise Single-Tab Palmistry Reading + Live Voice Handoff */
        <div className="space-y-3.5">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#6EC29C]/40 bg-[#111C18] px-3 py-1 text-[11px] font-medium text-[#6EC29C]">
              <CheckCircle2 className="h-3.5 w-3.5" />
              {handSideLabel}
            </span>
            <button
              type="button"
              onClick={handleReset}
              className="inline-flex items-center gap-1 rounded-xl border border-[#2E2245] bg-[#140E20] px-2.5 py-1 text-[11px] font-medium text-[#B0A2C6] transition hover:border-[#D4AF6A] hover:text-[#ECD29E]"
            >
              <RotateCcw className="h-3 w-3" />
              สแกนใหม่
            </button>
          </div>

          {/* Interactive Canvas + Toolbar + Single-Select Tabs */}
          <section className="overflow-hidden rounded-2xl border border-[#433263] bg-[#140E20] p-3">
            {/* Toolbar sits cleanly ABOVE canvas so it never covers callout labels */}
            <div className="mb-2 flex flex-wrap items-center justify-between gap-1.5">
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setShowLines((prev) => !prev)}
                  className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-medium transition ${
                    !showLines
                      ? "border-[#D4AF6A] bg-[#1E1530] text-[#ECD29E]"
                      : "border-[#2E2245] bg-[#0B0712] text-[#D9CFE8] hover:border-[#D4AF6A]/70"
                  }`}
                >
                  {showLines ? (
                    <EyeOff className="h-3.5 w-3.5 shrink-0" />
                  ) : (
                    <Eye className="h-3.5 w-3.5 shrink-0" />
                  )}
                  <span>{showLines ? "ซ่อนเส้น" : "แสดงเส้น"}</span>
                </button>
                {creaseMapPhotoUrl && (
                  <button
                    type="button"
                    onClick={() => setShowCreaseMap((prev) => !prev)}
                    className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-medium transition ${
                      showCreaseMap
                        ? "border-[#D4AF6A] bg-[#1E1530] text-[#ECD29E]"
                        : "border-[#2E2245] bg-[#0B0712] text-[#D9CFE8] hover:border-[#D4AF6A]/70"
                    }`}
                  >
                    <Contrast className="h-3.5 w-3.5 shrink-0" />
                    <span>{showCreaseMap ? "ภาพสีปกติ" : "เน้นร่อง (ขาวดำ)"}</span>
                  </button>
                )}
              </div>
              <button
                type="button"
                onClick={() => setShowGuide((prev) => !prev)}
                className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-medium transition ${
                  showGuide
                    ? "border-[#D4AF6A] bg-[#1E1530] text-[#ECD29E]"
                    : "border-[#2E2245] bg-[#0B0712] text-[#B0A2C6] hover:text-[#ECD29E]"
                }`}
              >
                <BookOpen className="h-3.5 w-3.5 shrink-0" />
                <span>คู่มือ 6 เส้น</span>
              </button>
            </div>

            <div className="flex items-center justify-center rounded-xl bg-[#0B0712]">
              <canvas
                ref={canvasRef}
                className="max-h-[360px] w-full object-contain rounded-xl"
              />
            </div>

            {showGuide && (
              <div className="mt-2.5 rounded-xl border border-[#2E2245] bg-[#0B0712] p-2.5">
                <div className="mb-2 flex items-center justify-between text-[11px]">
                  <span className="font-semibold text-[#ECD29E]">
                    ตำแหน่งและความหมาย 6 เส้นสำคัญ
                  </span>
                  <span className="text-[10px] text-[#B0A2C6]">
                    ขีดเฉพาะเส้นที่เห็นจริงบนมือ
                  </span>
                </div>
                <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                  {PALM_LINE_GUIDE_ITEMS.map((item) => (
                    <div
                      key={item.id}
                      className="rounded-lg border border-[#2E2245]/80 bg-[#140E20] px-2.5 py-1.5 text-[11px]"
                    >
                      <div className="flex items-center gap-1.5">
                        <span
                          className="h-2 w-2 shrink-0 rounded-full"
                          style={{ backgroundColor: item.color }}
                        />
                        <span className="font-semibold text-[#F5F0FA]">
                          {item.nameTh}
                        </span>
                        {item.optionalNote && (
                          <span className="ml-auto text-[10px] text-[#B0A2C6]">
                            {item.optionalNote}
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 text-[10px] text-[#B0A2C6]">
                        {item.locationTh}
                      </p>
                      <p className="mt-0.5 text-[10px] text-[#D9CFE8]">
                        {item.meaningTh}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="mt-3 flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => setActiveTab("overview")}
                className={`rounded-full border px-3 py-1 text-xs font-medium transition ${
                  activeTab === "overview"
                    ? "border-[#D4AF6A] bg-[#1E1530] text-[#ECD29E]"
                    : "border-[#2E2245] bg-[#0B0712] text-[#B0A2C6] hover:text-[#F5F0FA]"
                }`}
              >
                ภาพรวม
              </button>
              {analysis.lines.map((line) => {
                const active = activeTab === line.id;
                const dotColor =
                  LINE_CANVAS_COLORS[line.id] || line.color || "#ECD29E";
                const isFaint = !line.visible || line.points.length < 2;
                return (
                  <button
                    key={line.id}
                    type="button"
                    onClick={() => setActiveTab(line.id)}
                    className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition ${
                      active
                        ? "border-[#D4AF6A] bg-[#1E1530] text-[#F5F0FA]"
                        : isFaint
                          ? "border-[#2E2245]/60 bg-[#0B0712]/70 text-[#B0A2C6]/75 hover:text-[#F5F0FA]"
                          : "border-[#2E2245] bg-[#0B0712] text-[#B0A2C6] hover:text-[#F5F0FA]"
                    }`}
                  >
                    <span
                      className={`h-2 w-2 shrink-0 rounded-full ${isFaint ? "opacity-45" : ""}`}
                      style={{ backgroundColor: dotColor }}
                    />
                    <span>{LINE_LABELS[line.id] || line.nameTh}</span>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Single Active Tab Card */}
          {activeTab === "overview" ? (
            <section className="space-y-3 rounded-2xl border border-[#433263] bg-[#140E20] p-4">
              <div>
                <h3 className="font-display text-base font-semibold text-[#ECD29E]">
                  {analysis.headline}
                </h3>
                {analysis.focusTopic && (
                  <p className="mt-0.5 text-[11px] text-[#B8A3E3]">
                    ประเด็นที่เน้น: {analysis.focusTopic}
                  </p>
                )}
              </div>

              <p className="whitespace-pre-wrap text-sm leading-relaxed text-[#F5F0FA]">
                {analysis.overview}
              </p>

              {analysis.handSummary && (
                <div className="rounded-xl bg-[#0B0712] px-3 py-2 text-xs leading-relaxed text-[#D9CFE8]">
                  <span className="font-semibold text-[#ECD29E]">ทรงมือ: </span>
                  {analysis.handSummary}
                </div>
              )}

              {analysis.mounts && analysis.mounts.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {analysis.mounts.slice(0, 3).map((mount, idx) => (
                    <span
                      key={`${mount.nameTh}-${idx}`}
                      className="rounded-xl border border-[#2E2245] bg-[#0B0712] px-2.5 py-1 text-[11px] text-[#D9CFE8]"
                    >
                      <span className="font-semibold text-[#ECD29E]">
                        {mount.nameTh}:{" "}
                      </span>
                      {mount.summary}
                    </span>
                  ))}
                </div>
              )}

              {analysis.caution && analysis.caution.trim().length > 0 && (
                <div className="rounded-xl border border-[#F59E0B]/45 bg-[#261B0A] px-3.5 py-2.5">
                  <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#F59E0B]">
                    <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                    <span>สิ่งที่ควรระวังช่วงนี้</span>
                  </div>
                  <p className="mt-1 whitespace-pre-wrap text-xs leading-relaxed text-[#FEF3C7]">
                    {analysis.caution}
                  </p>
                </div>
              )}

              {analysis.advice && (
                <div className="rounded-xl border border-[#433263] bg-[#1E1530] px-3.5 py-2.5">
                  <div className="text-[11px] font-semibold text-[#ECD29E]">
                    คำแนะนำจาก{teller.name}
                  </div>
                  <p className="mt-0.5 whitespace-pre-wrap text-xs leading-relaxed text-[#F5F0FA]">
                    {analysis.advice}
                  </p>
                </div>
              )}
            </section>
          ) : selectedLine ? (
            <section className="rounded-2xl border border-[#433263] bg-[#140E20] p-4">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span
                    className="h-2.5 w-2.5 shrink-0 rounded-full"
                    style={{
                      backgroundColor:
                        LINE_CANVAS_COLORS[selectedLine.id] ||
                        selectedLine.color ||
                        "#ECD29E"
                    }}
                  />
                  <h3 className="font-display text-base font-semibold text-[#F5F0FA]">
                    {selectedLine.nameTh || LINE_LABELS[selectedLine.id]}
                  </h3>
                </div>
                {(!selectedLine.visible || selectedLine.points.length < 2) && (
                  <span className="rounded-full bg-[#1E1530] px-2 py-0.5 text-[10px] text-[#B0A2C6]">
                    ไม่ปรากฏชัดบนภาพ
                  </span>
                )}
              </div>
              <p className="mt-1.5 text-xs font-medium text-[#ECD29E]">
                {selectedLine.traitSummary}
              </p>
              <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-[#F5F0FA]">
                {selectedLine.interpretation}
              </p>
            </section>
          ) : null}

          {/* Primary Gold Voice Handoff CTA */}
          {sessionId && onStartVoiceCall && (
            <div className="space-y-1.5">
              <button
                type="button"
                onClick={() => {
                  const share = buildShareCardData();
                  if (share) {
                    onStartVoiceCall(sessionId, share);
                  }
                }}
                className="flex w-full items-center justify-center gap-2 rounded-2xl bg-[#D4AF6A] py-3.5 text-sm font-semibold text-[#0B0712] shadow-[0_8px_24px_rgba(212,175,106,0.22)] transition hover:bg-[#ECD29E]"
              >
                <Phone className="h-4 w-4" />
                โทรคุยสดกับหมอดูคำออย
              </button>
              <p className="text-center text-[11px] text-[#B0A2C6]">
                โทรคุยเจาะลึกจากผลลายมือรอบนี้ได้ทันที ไม่ถูกหักโควตาเพิ่มค่ะ
              </p>
            </div>
          )}

          {/* Compact Follow-up Chat (max 3 turns) */}
          <section className="rounded-2xl border border-[#2E2245] bg-[#140E20] p-3.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-[#ECD29E]">
                <MessageSquare className="h-3.5 w-3.5" />
                <span>พิมพ์ถามต่อยอดจากลายมือนี้</span>
              </div>
              <span className="tabular-nums text-[11px] text-[#B0A2C6]">
                เหลือ {remainingFollowUps}/3 ครั้ง
              </span>
            </div>

            {followUps.length > 0 && (
              <div className="mt-2.5 space-y-2">
                {followUps.map((item) => (
                  <div
                    key={item.id}
                    className={`rounded-xl px-3 py-2 text-xs leading-relaxed text-[#F5F0FA] ${
                      item.role === "user" ? "bg-[#1E1530]" : "bg-[#0B0712]"
                    }`}
                  >
                    <div className="mb-0.5 text-[10px] font-medium text-[#ECD29E]">
                      {item.role === "user" ? "คุณ" : teller.name}
                    </div>
                    <p className="whitespace-pre-wrap">{item.text}</p>
                  </div>
                ))}
              </div>
            )}

            {remainingFollowUps > 0 ? (
              <div className="mt-2.5 space-y-2">
                <div className="flex flex-wrap gap-1.5">
                  {QUICK_PALM_FOLLOWUPS.map((chip) => (
                    <button
                      key={chip}
                      type="button"
                      disabled={sendingFollowUp}
                      onClick={() => void handleAskFollowUp(chip)}
                      className="rounded-full border border-[#433263] bg-[#1E1530] px-2.5 py-1 text-[11px] font-medium text-[#D9CFE8] transition hover:border-[#D4AF6A] hover:text-[#ECD29E] disabled:opacity-50"
                    >
                      + {chip}
                    </button>
                  ))}
                </div>
                <div className="flex gap-2">
                  <input
                    type="text"
                    maxLength={300}
                    value={followUpInput}
                    onChange={(e) => setFollowUpInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && !e.shiftKey) {
                        e.preventDefault();
                        void handleAskFollowUp();
                      }
                    }}
                    placeholder={`พิมพ์ถาม${teller.shortName}สั้นๆ...`}
                    className="min-w-0 flex-1 rounded-xl border border-[#2E2245] bg-[#0B0712] px-3 py-2 text-sm text-[#F5F0FA] placeholder:text-[#B0A2C6]/60 focus:border-[#D4AF6A] focus:outline-none"
                  />
                  <button
                    type="button"
                    disabled={sendingFollowUp || !followUpInput.trim()}
                    onClick={() => void handleAskFollowUp()}
                    className="inline-flex shrink-0 items-center gap-1 rounded-xl bg-[#D4AF6A] px-3 py-2 text-xs font-semibold text-[#0B0712] hover:bg-[#ECD29E] disabled:opacity-45"
                  >
                    <Send className="h-3.5 w-3.5" />
                    {sendingFollowUp ? "กำลังตอบ..." : "ส่ง"}
                  </button>
                </div>
              </div>
            ) : (
              <p className="mt-2 text-[11px] text-[#B0A2C6]">
                ถามต่อยอดครบ 3 ครั้งแล้วค่ะ สามารถโทรคุยสดหรือกดจบเพื่อดูการ์ดสรุปด้านล่างได้เลย
              </p>
            )}
          </section>

          {/* Bottom Stage 1 -> Stage 2 Button */}
          <button
            type="button"
            onClick={() => setPhase("summary")}
            className="flex w-full items-center justify-center gap-2 rounded-2xl bg-[#6EC29C] py-3.5 text-sm font-semibold text-[#0B0712] transition hover:opacity-95"
          >
            <CheckCircle2 className="h-4 w-4" />
            จบการดูลายมือ &amp; ดูการ์ดสรุป
          </button>
        </div>
      )}

      {phase === "summary" && analysis && (
        /* Stage 2: Dedicated Share Card + Feedback + Exit Summary */
        <div className="space-y-3.5 pt-1 pb-4">
          <div className="flex items-center justify-end">
            <button
              type="button"
              onClick={() => setPhase("reading")}
              className="shrink-0 rounded-lg border border-[#2E2245] bg-[#140E20] px-2.5 py-1 text-[11px] font-medium text-[#ECD29E] transition hover:border-[#D4AF6A]"
            >
              ดูเส้นมือ
            </button>
          </div>

          {/* 9:16 Share Card (Always includes annotated palm photo) */}
          {(() => {
            const cardData = buildShareCardData();
            return cardData ? (
              <InlineShareCard
                title="การ์ดผลวิเคราะห์ลายมือ (9:16)"
                data={cardData}
              />
            ) : null;
          })()}

          {sessionId && idToken && (
            <SessionFeedbackCard
              sessionId={sessionId}
              mode="palm"
              idToken={idToken}
              tellerName={teller.name}
              tellerShortName={teller.shortName}
            />
          )}

          {/* Bottom Exit & Navigation Buttons */}
          <div className="space-y-2 pt-1">
            {isInClient && onCloseWindow && (
              <button
                type="button"
                onClick={async () => {
                  await Promise.race([
                    flushLineSummary(sessionId, idToken, { keepalive: true }),
                    new Promise((resolve) => setTimeout(resolve, 700))
                  ]);
                  onCloseWindow();
                }}
                className="flex w-full items-center justify-center gap-2 rounded-2xl bg-[#6EC29C] py-3.5 text-sm font-semibold text-[#0B0712] transition hover:opacity-95"
              >
                <MessageCircle className="h-4 w-4" />
                กลับไปแชต LINE
              </button>
            )}
            {onBackToHome && (
              <button
                type="button"
                onClick={() => {
                  void flushLineSummary(sessionId, idToken, { keepalive: true });
                  handleReset();
                  onBackToHome();
                }}
                className={`flex w-full items-center justify-center gap-2 rounded-2xl py-3.5 text-sm font-semibold transition ${
                  isInClient
                    ? "border border-[#2E2245] bg-[#140E20] text-[#ECD29E] hover:border-[#D4AF6A]"
                    : "bg-[#D4AF6A] text-[#0B0712] hover:bg-[#ECD29E]"
                }`}
              >
                <Moon className="h-4 w-4" />
                กลับหน้าหลัก Mootiverse
              </button>
            )}
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => {
                  void flushLineSummary(sessionId, idToken, { keepalive: true });
                  handleReset();
                }}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#2E2245] bg-[#1E1530] py-2.5 text-xs font-medium text-[#F5F0FA] hover:border-[#D4AF6A]"
              >
                <RotateCcw className="h-3.5 w-3.5" /> ดูลายมือใหม่
              </button>
              {onOpenHistory && (
                <button
                  type="button"
                  onClick={() => {
                    void flushLineSummary(sessionId, idToken, { keepalive: true });
                    onOpenHistory();
                  }}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#433263] bg-[#140E20] py-2.5 text-xs font-semibold text-[#ECD29E] hover:border-[#D4AF6A]"
                >
                  <History className="h-3.5 w-3.5" /> เปิดสมุดบันทึกดวง
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      <PalmCameraModal
        open={cameraModalOpen}
        handSide={handSide}
        onChangeHandSide={setHandSide}
        onCapture={(file) => void handleFileSelected(file)}
        onClose={() => setCameraModalOpen(false)}
      />

      <MysticLoadingOverlay
        open={analyzing || sendingFollowUp}
        variant="palmistry"
        stages={
          analyzing
            ? analysisStage
            : [
                `กำลังส่งคำถามเจาะลึกให้${teller.name}...`,
                `${teller.shortName}กำลังดูเส้นลายมือเพิ่มเติมให้สักครู่...`
              ]
        }
      />
    </div>
  );
}
