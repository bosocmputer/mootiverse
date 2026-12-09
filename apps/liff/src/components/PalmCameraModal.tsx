import { CheckCircle2, Hand, Loader2, RotateCcw, Sparkles, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  detectLivePalmFrame,
  type LivePalmEvaluation
} from "../lib/palm-detector";

interface PalmCameraModalProps {
  open: boolean;
  handSide: "right" | "left";
  onChangeHandSide: (side: "right" | "left") => void;
  onCapture: (file: File) => void;
  onClose: () => void;
}

type GuideVisualState = "searching" | "adjust" | "locking" | "captured";

interface OverlayRenderOptions {
  state: GuideVisualState;
  lockProgress: number;
}

const HOLD_TO_CAPTURE_MS = 1800;
const DETECT_INTERVAL_MS = 180;
const JITTER_GRACE_MS = 380;
const MOVE_RESET_TOLERANCE = 0.055;
const CAMERA_WATCHDOG_MS = 4000;

function traceRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const rad = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

/**
 * Draws a Minimalist Gold Studio Viewfinder on <canvas>:
 * dark midnight-plum mask outside a generous rounded portrait frame,
 * crisp champagne-gold L-corner brackets, subtle fingertip/wrist micro-ticks,
 * directional thumb pill, and a calm champagne-gold lock progress ring.
 */
function drawPalmGuideOverlay(
  canvas: HTMLCanvasElement,
  handSide: "right" | "left",
  opts: OverlayRenderOptions
): void {
  const rect = canvas.getBoundingClientRect();
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = Math.max(1, Math.round(rect.width * dpr));
  const h = Math.max(1, Math.round(rect.height * dpr));
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }

  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  ctx.clearRect(0, 0, w, h);

  // Generous rounded portrait frame (~72% width, ~68% height, slightly above bottom controls)
  const frameW = Math.round(w * 0.72);
  const frameH = Math.round(h * 0.68);
  const frameX = Math.round((w - frameW) / 2);
  const frameY = Math.round(Math.max(18 * dpr, (h - frameH) * 0.45));
  const radius = Math.min(28 * dpr, frameW * 0.1, frameH * 0.1);

  // Subtle dark midnight-plum mask outside the rounded frame
  ctx.save();
  ctx.fillStyle = "rgba(11, 7, 18, 0.52)";
  ctx.fillRect(0, 0, w, h);
  ctx.globalCompositeOperation = "destination-out";
  traceRoundedRect(ctx, frameX, frameY, frameW, frameH, radius);
  ctx.fillStyle = "rgba(0, 0, 0, 1)";
  ctx.fill();
  ctx.restore();

  const isLocking = opts.state === "locking" || opts.state === "captured";
  const isAdjust = opts.state === "adjust";
  const clampedProgress = Math.max(0, Math.min(1, opts.lockProgress));

  const bracketColor = isLocking
    ? "#FFF4D2"
    : isAdjust
      ? "rgba(245, 158, 11, 0.85)"
      : "#ECD29E";
  const bracketGlow = isLocking
    ? "rgba(255, 244, 210, 0.55)"
    : isAdjust
      ? "rgba(245, 158, 11, 0.4)"
      : "rgba(236, 210, 158, 0.35)";

  // Subtle inner studio hairline border
  ctx.save();
  traceRoundedRect(ctx, frameX, frameY, frameW, frameH, radius);
  ctx.lineWidth = 1 * dpr;
  ctx.strokeStyle = isLocking
    ? "rgba(255, 244, 210, 0.38)"
    : isAdjust
      ? "rgba(245, 158, 11, 0.25)"
      : "rgba(236, 210, 158, 0.2)";
  ctx.stroke();
  ctx.restore();

  // Crisp champagne-gold L-corner brackets hugging the rounded frame corners
  const arm = Math.min(26 * dpr, frameW * 0.12, frameH * 0.09);
  ctx.save();
  ctx.strokeStyle = bracketColor;
  ctx.lineWidth = (isLocking ? 3.2 : 2.5) * dpr;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.shadowColor = bracketGlow;
  ctx.shadowBlur = (isLocking ? 12 : 6) * dpr;

  // Top-left
  ctx.beginPath();
  ctx.moveTo(frameX, frameY + radius + arm);
  ctx.lineTo(frameX, frameY + radius);
  ctx.quadraticCurveTo(frameX, frameY, frameX + radius, frameY);
  ctx.lineTo(frameX + radius + arm, frameY);
  ctx.stroke();

  // Top-right
  ctx.beginPath();
  ctx.moveTo(frameX + frameW - radius - arm, frameY);
  ctx.lineTo(frameX + frameW - radius, frameY);
  ctx.quadraticCurveTo(frameX + frameW, frameY, frameX + frameW, frameY + radius);
  ctx.lineTo(frameX + frameW, frameY + radius + arm);
  ctx.stroke();

  // Bottom-left
  ctx.beginPath();
  ctx.moveTo(frameX, frameY + frameH - radius - arm);
  ctx.lineTo(frameX, frameY + frameH - radius);
  ctx.quadraticCurveTo(frameX, frameY + frameH, frameX + radius, frameY + frameH);
  ctx.lineTo(frameX + radius + arm, frameY + frameH);
  ctx.stroke();

  // Bottom-right
  ctx.beginPath();
  ctx.moveTo(frameX + frameW - radius - arm, frameY + frameH);
  ctx.lineTo(frameX + frameW - radius, frameY + frameH);
  ctx.quadraticCurveTo(
    frameX + frameW,
    frameY + frameH,
    frameX + frameW,
    frameY + frameH - radius
  );
  ctx.lineTo(frameX + frameW, frameY + frameH - radius - arm);
  ctx.stroke();
  ctx.restore();

  // Subtle top dashed micro-tick ("ปลายนิ้ว") & bottom wrist micro-tick ("ข้อมือ")
  const drawMicroTick = (yPos: number, label: string) => {
    const tickHalf = Math.min(34 * dpr, frameW * 0.16);
    const centerX = frameX + frameW / 2;

    ctx.save();
    ctx.setLineDash([4 * dpr, 4 * dpr]);
    ctx.strokeStyle = "rgba(236, 210, 158, 0.42)";
    ctx.lineWidth = 1.1 * dpr;
    ctx.beginPath();
    ctx.moveTo(centerX - tickHalf, yPos);
    ctx.lineTo(centerX + tickHalf, yPos);
    ctx.stroke();
    ctx.restore();

    ctx.save();
    ctx.font = `500 ${Math.round(10.5 * dpr)}px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const textW = ctx.measureText(label).width + 12 * dpr;
    const pillH = 17 * dpr;
    traceRoundedRect(ctx, centerX - textW / 2, yPos - pillH / 2, textW, pillH, pillH / 2);
    ctx.fillStyle = "rgba(11, 7, 18, 0.72)";
    ctx.fill();
    ctx.fillStyle = "rgba(236, 210, 158, 0.85)";
    ctx.fillText(label, centerX, yPos + 0.5 * dpr);
    ctx.restore();
  };

  drawMicroTick(frameY + 18 * dpr, "ปลายนิ้ว");
  drawMicroTick(frameY + frameH - 18 * dpr, "ข้อมือ");

  // Clean directional thumb pill inside viewport so every hand size fits naturally
  const thumbLabel = handSide === "right" ? "นิ้วโป้งฝั่งขวา →" : "← นิ้วโป้งฝั่งซ้าย";
  ctx.save();
  ctx.font = `500 ${Math.round(10.5 * dpr)}px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
  const thumbTextW = ctx.measureText(thumbLabel).width;
  const thumbPadX = 10 * dpr;
  const thumbPillW = thumbTextW + thumbPadX * 2;
  const thumbPillH = 22 * dpr;
  const thumbPillX =
    handSide === "right"
      ? frameX + frameW - thumbPillW - 12 * dpr
      : frameX + 12 * dpr;
  const thumbPillY = frameY + frameH * 0.64;

  traceRoundedRect(ctx, thumbPillX, thumbPillY, thumbPillW, thumbPillH, thumbPillH / 2);
  ctx.fillStyle = "rgba(20, 14, 32, 0.78)";
  ctx.fill();
  ctx.lineWidth = 1 * dpr;
  ctx.strokeStyle = isLocking
    ? "rgba(255, 244, 210, 0.6)"
    : "rgba(236, 210, 158, 0.35)";
  ctx.stroke();

  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = isLocking ? "#FFF4D2" : "#ECD29E";
  ctx.fillText(thumbLabel, thumbPillX + thumbPillW / 2, thumbPillY + thumbPillH / 2 + 0.5 * dpr);
  ctx.restore();

  // Slim champagne-gold progress ring when steady & locking
  if (isLocking && clampedProgress > 0) {
    const ringR = Math.min(frameW, frameH) * 0.13;
    const ringCx = frameX + frameW / 2;
    const ringCy = frameY + frameH * 0.52;

    ctx.save();
    ctx.beginPath();
    ctx.arc(ringCx, ringCy, ringR, 0, Math.PI * 2);
    ctx.lineWidth = 2.2 * dpr;
    ctx.strokeStyle = "rgba(236, 210, 158, 0.22)";
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(
      ringCx,
      ringCy,
      ringR,
      -Math.PI / 2,
      -Math.PI / 2 + Math.PI * 2 * clampedProgress
    );
    ctx.lineCap = "round";
    ctx.lineWidth = 3 * dpr;
    ctx.strokeStyle = "#FFF4D2";
    ctx.shadowColor = "rgba(236, 210, 158, 0.7)";
    ctx.shadowBlur = 10 * dpr;
    ctx.stroke();
    ctx.restore();
  }
}

function drawCroppedVideoToProbeCanvas(
  video: HTMLVideoElement,
  viewportEl: HTMLElement,
  probeCanvas: HTMLCanvasElement
): boolean {
  const vw = video.videoWidth;
  const vh = video.videoHeight;
  const rect = viewportEl.getBoundingClientRect();
  if (!vw || !vh || rect.width <= 0 || rect.height <= 0) {
    return false;
  }

  const maxSide = 256;
  const viewRatio = rect.width / rect.height;
  const targetW =
    viewRatio >= 1 ? maxSide : Math.max(96, Math.round(maxSide * viewRatio));
  const targetH =
    viewRatio >= 1 ? Math.max(96, Math.round(maxSide / viewRatio)) : maxSide;

  if (probeCanvas.width !== targetW || probeCanvas.height !== targetH) {
    probeCanvas.width = targetW;
    probeCanvas.height = targetH;
  }

  const ctx = probeCanvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return false;

  // Match CSS object-cover crop 1:1 so normalized landmarks match overlay canvas
  const videoRatio = vw / vh;
  let sx = 0;
  let sy = 0;
  let sw = vw;
  let sh = vh;
  if (videoRatio > viewRatio) {
    sw = vh * viewRatio;
    sx = (vw - sw) / 2;
  } else {
    sh = vw / viewRatio;
    sy = (vh - sh) / 2;
  }

  ctx.drawImage(video, sx, sy, sw, sh, 0, 0, targetW, targetH);
  return true;
}

function getCalmCountdownHint(progress: number): string {
  if (progress < 0.34) return "ถือมือนิ่งๆ... 3";
  if (progress < 0.67) return "ถือมือนิ่งๆ... 2";
  return "ถือมือนิ่งๆ... 1";
}

export function PalmCameraModal({
  open,
  handSide,
  onChangeHandSide,
  onCapture,
  onClose
}: PalmCameraModalProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const overlayCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const probeCanvasRef = useRef<HTMLCanvasElement | null>(null);

  // Decoupled refs: autoLockPendingRef tracks auto-capture countdown; hasCapturedRef prevents duplicate photo exports
  const autoLockPendingRef = useRef(false);
  const autoLockTimerRef = useRef<number | null>(null);
  const hasCapturedRef = useRef(false);

  const onCloseRef = useRef(onClose);
  const onCaptureRef = useRef(onCapture);
  const handleShutterRef = useRef<() => Promise<void>>(async () => {});
  const visualStateRef = useRef<GuideVisualState>("searching");

  onCloseRef.current = onClose;
  onCaptureRef.current = onCapture;

  const lockStartAtRef = useRef<number | null>(null);
  const lastAlignedAtRef = useRef<number>(0);
  const lastCenterRef = useRef<{ x: number; y: number } | null>(null);
  const lockProgressRef = useRef(0);

  const [starting, setStarting] = useState(true);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [retryKey, setRetryKey] = useState(0);
  const [capturing, setCapturing] = useState(false);
  const [visualState, setVisualState] = useState<GuideVisualState>("searching");
  const [lockProgress, setLockProgress] = useState(0);
  const [mismatchHand, setMismatchHand] = useState<"right" | "left" | null>(null);
  const [liveHint, setLiveHint] = useState(
    `วาง${handSide === "right" ? "ฝ่ามือขวา" : "ฝ่ามือซ้าย"}ให้อยู่ในกรอบสีทอง...`
  );
  const [flashActive, setFlashActive] = useState(false);

  const clearAutoLockTimer = useCallback(() => {
    if (autoLockTimerRef.current !== null) {
      window.clearTimeout(autoLockTimerRef.current);
      autoLockTimerRef.current = null;
    }
    autoLockPendingRef.current = false;
  }, []);

  const stopTracks = useCallback(() => {
    const stream = streamRef.current;
    if (stream) {
      for (const track of stream.getTracks()) {
        try {
          track.stop();
        } catch {
          // Ignore track stop errors
        }
      }
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  useEffect(() => {
    if (!open) {
      clearAutoLockTimer();
      stopTracks();
      hasCapturedRef.current = false;
      visualStateRef.current = "searching";
      lockStartAtRef.current = null;
      lastAlignedAtRef.current = 0;
      lastCenterRef.current = null;
      lockProgressRef.current = 0;
      setCameraError(null);
      setStarting(false);
      setCapturing(false);
      setVisualState("searching");
      setLockProgress(0);
      setFlashActive(false);
      return;
    }

    clearAutoLockTimer();
    hasCapturedRef.current = false;
    visualStateRef.current = "searching";
    lockStartAtRef.current = null;
    lastAlignedAtRef.current = 0;
    lastCenterRef.current = null;
    lockProgressRef.current = 0;
    setVisualState("searching");
    setLockProgress(0);
    setFlashActive(false);
    setLiveHint(
      `วาง${handSide === "right" ? "ฝ่ามือขวา" : "ฝ่ามือซ้าย"}ให้อยู่ในกรอบสีทอง...`
    );

    let cancelled = false;
    let readySettled = false;
    let watchdogTimer: number | null = null;
    let readinessPoll: number | null = null;
    let attachedVideo: HTMLVideoElement | null = null;

    setStarting(true);
    setCameraError(null);

    const cleanupReadiness = () => {
      if (watchdogTimer !== null) {
        window.clearTimeout(watchdogTimer);
        watchdogTimer = null;
      }
      if (readinessPoll !== null) {
        window.clearInterval(readinessPoll);
        readinessPoll = null;
      }
      if (attachedVideo) {
        attachedVideo.removeEventListener("loadedmetadata", checkVideoReady);
        attachedVideo.removeEventListener("playing", checkVideoReady);
        attachedVideo.removeEventListener("canplay", checkVideoReady);
        attachedVideo = null;
      }
    };

    const checkVideoReady = () => {
      if (cancelled || readySettled) return;
      const v = videoRef.current;
      if (v && v.readyState >= 2 && v.videoWidth > 0) {
        readySettled = true;
        cleanupReadiness();
        setStarting(false);
      }
    };

    // 4-second WebView Watchdog timer from camera start
    watchdogTimer = window.setTimeout(() => {
      if (cancelled || readySettled) return;
      cancelled = true;
      cleanupReadiness();
      stopTracks();
      setStarting(false);
      setCameraError(
        "ไม่สามารถเปิดกล้องสแกนในแอปได้ทันเวลา กรุณาอนุญาตสิทธิ์กล้องใน LINE หรือเบราว์เซอร์แล้วลองอีกครั้งค่ะ"
      );
    }, CAMERA_WATCHDOG_MS);

    const startStream = async () => {
      if (!navigator.mediaDevices?.getUserMedia) {
        cancelled = true;
        cleanupReadiness();
        stopTracks();
        setStarting(false);
        setCameraError(
          "เบราว์เซอร์นี้ไม่รองรับการเปิดกล้องสแกนสด กรุณาเปิดผ่านแอป LINE เวอร์ชันล่าสุดและอนุญาตสิทธิ์กล้องค่ะ"
        );
        return;
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: "environment" },
            width: { ideal: 1280 },
            height: { ideal: 1280 }
          },
          audio: false
        });

        if (cancelled) {
          for (const track of stream.getTracks()) track.stop();
          return;
        }

        streamRef.current = stream;
        const video = videoRef.current;
        if (!video) {
          stopTracks();
          cleanupReadiness();
          setStarting(false);
          setCameraError(
            "ไม่สามารถเชื่อมต่อหน้าจอกล้องสแกนได้ กรุณาลองเปิดกล้องใหม่อีกครั้งค่ะ"
          );
          return;
        }

        attachedVideo = video;
        video.addEventListener("loadedmetadata", checkVideoReady);
        video.addEventListener("playing", checkVideoReady);
        video.addEventListener("canplay", checkVideoReady);
        readinessPoll = window.setInterval(checkVideoReady, 80);

        video.srcObject = stream;
        await video.play().catch(() => {});
        checkVideoReady();
      } catch {
        if (cancelled) return;
        cancelled = true;
        cleanupReadiness();
        stopTracks();
        setStarting(false);
        setCameraError(
          "ไม่สามารถเข้าถึงกล้องสแกนได้ กรุณาตรวจสอบสิทธิ์การใช้กล้องในแอป LINE หรือเบราว์เซอร์แล้วกดลองใหม่ค่ะ"
        );
      }
    };

    void startStream();

    return () => {
      cancelled = true;
      cleanupReadiness();
      clearAutoLockTimer();
      stopTracks();
    };
  }, [open, retryKey, stopTracks, clearAutoLockTimer]);

  // Reset lock progress cleanly if user toggles handSide
  useEffect(() => {
    clearAutoLockTimer();
    lockStartAtRef.current = null;
    lastAlignedAtRef.current = 0;
    lastCenterRef.current = null;
    lockProgressRef.current = 0;
    visualStateRef.current = "searching";
    setVisualState("searching");
    setLockProgress(0);
    setMismatchHand(null);
    setLiveHint(
      `วาง${handSide === "right" ? "ฝ่ามือขวา" : "ฝ่ามือซ้าย"}ให้อยู่ในกรอบสีทอง...`
    );
  }, [handSide, clearAutoLockTimer]);

  const handleShutter = useCallback(async () => {
    clearAutoLockTimer();

    const video = videoRef.current;
    if (!video || hasCapturedRef.current || starting || cameraError) {
      return;
    }
    const vw = video.videoWidth;
    const vh = video.videoHeight;
    if (!vw || !vh) return;

    hasCapturedRef.current = true;
    setCapturing(true);
    setFlashActive(true);

    try {
      const capCanvas = document.createElement("canvas");
      capCanvas.width = vw;
      capCanvas.height = vh;
      const ctx = capCanvas.getContext("2d");
      if (!ctx) throw new Error("Canvas context unavailable");
      ctx.drawImage(video, 0, 0, vw, vh);

      const blob = await new Promise<Blob>((resolve, reject) => {
        capCanvas.toBlob(
          (b) => (b ? resolve(b) : reject(new Error("Capture failed"))),
          "image/jpeg",
          0.92
        );
      });

      const file = new File([blob], `palm-${Date.now()}.jpg`, {
        type: "image/jpeg"
      });
      stopTracks();
      onCloseRef.current();
      onCaptureRef.current(file);
    } catch {
      hasCapturedRef.current = false;
      setCapturing(false);
      setFlashActive(false);
      setCameraError("สแกนภาพไม่สำเร็จ กรุณาลองเปิดกล้องใหม่อีกครั้งค่ะ");
    }
  }, [cameraError, clearAutoLockTimer, starting, stopTracks]);

  handleShutterRef.current = handleShutter;

  // 60fps smooth overlay renderer (Minimalist Gold Studio Viewfinder)
  useEffect(() => {
    if (!open) return;
    let rafId = 0;

    const tickRender = () => {
      if (overlayCanvasRef.current) {
        drawPalmGuideOverlay(overlayCanvasRef.current, handSide, {
          state: visualStateRef.current,
          lockProgress: lockProgressRef.current
        });
      }
      rafId = window.requestAnimationFrame(tickRender);
    };

    rafId = window.requestAnimationFrame(tickRender);
    return () => {
      window.cancelAnimationFrame(rafId);
    };
  }, [open, handSide, starting]);

  // Non-overlapping MediaPipe alignment detection loop + calm 1.8s auto-scan trigger
  useEffect(() => {
    if (!open || starting || cameraError || capturing) {
      return;
    }

    let cancelled = false;
    let timerId: number | null = null;
    if (!probeCanvasRef.current) {
      probeCanvasRef.current = document.createElement("canvas");
    }

    const applyEvaluation = (evalResult: LivePalmEvaluation, detectorReady: boolean) => {
      if (cancelled || hasCapturedRef.current || autoLockPendingRef.current) return;
      const now = Date.now();

      if (!detectorReady) {
        visualStateRef.current = "searching";
        setVisualState("searching");
        setMismatchHand(null);
        setLiveHint("กำลังเตรียมระบบสแกนฝ่ามืออัตโนมัติ กรุณารอสักครู่...");
        return;
      }

      if (evalResult.status === "aligned" && evalResult.palmCenter) {
        setMismatchHand(null);
        const prev = lastCenterRef.current;
        const moved = prev
          ? Math.hypot(
              evalResult.palmCenter.x - prev.x,
              evalResult.palmCenter.y - prev.y
            )
          : 0;
        lastCenterRef.current = evalResult.palmCenter;

        if (moved > MOVE_RESET_TOLERANCE) {
          lockStartAtRef.current = now;
          lastAlignedAtRef.current = now;
          lockProgressRef.current = 0.08;
          visualStateRef.current = "locking";
          setVisualState("locking");
          setLockProgress(0.08);
          setLiveHint(getCalmCountdownHint(0.08));
          return;
        }

        if (lockStartAtRef.current === null) {
          lockStartAtRef.current = now;
        }
        lastAlignedAtRef.current = now;
        const progress = Math.min(
          1,
          Math.max(0.06, (now - lockStartAtRef.current) / HOLD_TO_CAPTURE_MS)
        );
        lockProgressRef.current = progress;
        visualStateRef.current = "locking";
        setVisualState("locking");
        setLockProgress(progress);
        setLiveHint(getCalmCountdownHint(progress));

        if (progress >= 1 && !autoLockPendingRef.current && !hasCapturedRef.current) {
          autoLockPendingRef.current = true;
          visualStateRef.current = "captured";
          setVisualState("captured");
          setLockProgress(1);
          setFlashActive(true);
          try {
            navigator.vibrate?.(35);
          } catch {
            // Ignore unsupported vibrate APIs
          }
          autoLockTimerRef.current = window.setTimeout(() => {
            autoLockTimerRef.current = null;
            autoLockPendingRef.current = false;
            if (!cancelled && !hasCapturedRef.current) {
              void handleShutterRef.current();
            }
          }, 140);
        }
        return;
      }

      // Brief jitter grace window (~380ms) before dropping lock cleanly
      if (
        lastAlignedAtRef.current > 0 &&
        now - lastAlignedAtRef.current <= JITTER_GRACE_MS
      ) {
        lockProgressRef.current = Math.max(0, lockProgressRef.current * 0.78);
        setLockProgress(lockProgressRef.current);
        return;
      }

      lockStartAtRef.current = null;
      lastAlignedAtRef.current = 0;
      lastCenterRef.current = evalResult.palmCenter;
      lockProgressRef.current = 0;
      const nextState: GuideVisualState =
        evalResult.status === "adjust" ? "adjust" : "searching";
      visualStateRef.current = nextState;
      setVisualState(nextState);
      setLockProgress(0);
      setMismatchHand(evalResult.mismatchDetectedHand ?? null);
      setLiveHint(evalResult.hintTh);
    };

    const runStep = async () => {
      if (cancelled || hasCapturedRef.current || autoLockPendingRef.current) return;
      const video = videoRef.current;
      const viewportEl = viewportRef.current;
      const probeCanvas = probeCanvasRef.current;

      if (
        video &&
        viewportEl &&
        probeCanvas &&
        drawCroppedVideoToProbeCanvas(video, viewportEl, probeCanvas)
      ) {
        const res = await detectLivePalmFrame(probeCanvas, handSide);
        applyEvaluation(res.evaluation, res.detectorReady);
      }

      if (!cancelled && !hasCapturedRef.current && !autoLockPendingRef.current) {
        timerId = window.setTimeout(() => {
          void runStep();
        }, DETECT_INTERVAL_MS);
      }
    };

    timerId = window.setTimeout(() => {
      void runStep();
    }, 220);

    return () => {
      cancelled = true;
      if (timerId !== null) {
        window.clearTimeout(timerId);
      }
    };
  }, [open, starting, cameraError, capturing, handSide]);

  if (!open) return null;

  const isLockingUi = visualState === "locking" || visualState === "captured";
  const progressPct = isLockingUi || capturing ? Math.min(100, Math.round(lockProgress * 100)) : 0;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="กล้องสแกนฝ่ามือ"
      className="fixed inset-0 z-50 flex flex-col bg-[#0B0712] text-[#F5F0FA]"
    >
      {/* Top Floating Controls: Close X strictly top-left, Hand Switcher center (Left | Right) */}
      <div className="relative z-20 flex items-center justify-between gap-2 bg-gradient-to-b from-[#0B0712]/90 to-transparent px-4 pt-[max(0.9rem,env(safe-area-inset-top))] pb-3">
        <button
          type="button"
          aria-label="ปิดกล้อง"
          onClick={() => {
            clearAutoLockTimer();
            stopTracks();
            onClose();
          }}
          className="flex h-10 w-10 items-center justify-center rounded-full border border-[#433263] bg-[#140E20]/85 text-[#F5F0FA] backdrop-blur-sm transition hover:border-[#D4AF6A]"
        >
          <X className="h-5 w-5" />
        </button>

        {/* Hand Side Switcher: Left hand on left, Right hand on right */}
        <div className="inline-flex rounded-full border border-[#433263] bg-[#140E20]/90 p-1 backdrop-blur-sm">
          <button
            type="button"
            onClick={() => onChangeHandSide("left")}
            className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-medium transition ${
              handSide === "left"
                ? "bg-[#D4AF6A] text-[#0B0712]"
                : "text-[#D9CFE8]"
            }`}
          >
            <Hand className="h-3.5 w-3.5" />
            มือซ้าย
          </button>
          <button
            type="button"
            onClick={() => onChangeHandSide("right")}
            className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-medium transition ${
              handSide === "right"
                ? "bg-[#D4AF6A] text-[#0B0712]"
                : "text-[#D9CFE8]"
            }`}
          >
            <Hand className="h-3.5 w-3.5" />
            มือขวา
          </button>
        </div>

        <div className="h-10 w-10" aria-hidden="true" />
      </div>

      {/* Live Video + Minimalist Gold Studio Viewfinder */}
      <div ref={viewportRef} className="relative flex-1 overflow-hidden bg-[#0B0712]">
        <video
          ref={videoRef}
          playsInline
          muted
          autoPlay
          className="h-full w-full object-cover"
        />
        <canvas
          ref={overlayCanvasRef}
          className="pointer-events-none absolute inset-0 h-full w-full"
        />

        {flashActive && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 z-10 bg-[#FFF8E7]/45 transition-opacity duration-150"
          />
        )}

        <div className="pointer-events-none absolute inset-x-0 top-2 flex flex-col items-center gap-1.5 px-4">
          <div
            className={`inline-flex max-w-xs items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-[11px] font-medium backdrop-blur-sm transition-colors ${
              isLockingUi
                ? "border-[#FFF4D2]/80 bg-[#1B1429]/90 text-[#FFF4D2]"
                : visualState === "adjust"
                  ? "border-amber-400/80 bg-[#261B0A]/88 text-amber-200"
                  : "border-[#D4AF6A]/45 bg-[#0B0712]/78 text-[#ECD29E]"
            }`}
          >
            {isLockingUi ? (
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[#FFF4D2]" />
            ) : (
              <Sparkles className="h-3.5 w-3.5 shrink-0" />
            )}
            <span className="truncate">{liveHint}</span>
          </div>
          {mismatchHand && mismatchHand !== handSide && (
            <button
              type="button"
              onClick={() => onChangeHandSide(mismatchHand)}
              className="pointer-events-auto inline-flex items-center gap-1.5 rounded-full border border-[#D4AF6A] bg-[#D4AF6A] px-3.5 py-1 text-[11px] font-semibold text-[#0B0712] shadow-[0_4px_16px_rgba(212,175,106,0.35)] transition hover:bg-[#ECD29E]"
            >
              <Hand className="h-3.5 w-3.5" />
              {mismatchHand === "left"
                ? "สลับเป็นดูมือซ้ายเลย"
                : "สลับเป็นดูมือขวาเลย"}
            </button>
          )}
        </div>

        {starting && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-[#0B0712]/80 text-xs text-[#ECD29E]">
            <Loader2 className="h-7 w-7 animate-spin" />
            <span>กำลังเปิดกล้อง...</span>
          </div>
        )}

        {cameraError && (
          <div className="absolute inset-0 z-20 flex items-center justify-center bg-[#0B0712]/90 px-6 text-center">
            <div className="w-full max-w-xs space-y-3 rounded-2xl border border-[#433263] bg-[#140E20] p-5">
              <p className="text-xs leading-relaxed text-[#F5F0FA]">
                {cameraError}
              </p>
              <div className="space-y-2">
                <button
                  type="button"
                  onClick={() => {
                    setCameraError(null);
                    setRetryKey((k) => k + 1);
                  }}
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#D4AF6A] py-2.5 text-xs font-semibold text-[#0B0712] transition hover:bg-[#ECD29E]"
                >
                  <RotateCcw className="h-4 w-4" />
                  ลองเปิดกล้องสแกนอีกครั้ง
                </button>
                <button
                  type="button"
                  onClick={() => {
                    clearAutoLockTimer();
                    stopTracks();
                    onClose();
                  }}
                  className="flex w-full items-center justify-center gap-2 rounded-xl border border-[#433263] bg-[#1E1530] py-2.5 text-xs font-semibold text-[#ECD29E]"
                >
                  ปิดหน้าต่าง
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Auto-Scan Only Status Footer */}
      <div className="relative z-20 border-t border-[#2E2245] bg-[#0B0712]/95 px-6 pt-3.5 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
        <div className="mx-auto max-w-xs space-y-2 text-center">
          <div className="flex items-center justify-center gap-1.5 text-xs font-medium text-[#ECD29E]">
            {capturing ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin text-[#FFF4D2]" />
            ) : (
              <Sparkles className="h-3.5 w-3.5 text-[#D4AF6A]" />
            )}
            <span>
              {capturing
                ? "กำลังบันทึกภาพฝ่ามือและเริ่มวิเคราะห์..."
                : isLockingUi
                  ? "ตรงกรอบแล้ว ถือมือนิ่งๆ กำลังสแกนอัตโนมัติ..."
                  : "วางฝ่ามือหงายในกรอบสีทอง ระบบจะสแกนให้อัตโนมัติ"}
            </span>
          </div>
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#1E1530]">
            <div
              className="h-full rounded-full bg-gradient-to-r from-[#D4AF6A] to-[#FFF4D2] transition-all duration-150"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
