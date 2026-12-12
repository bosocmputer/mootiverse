import { Hand, Mic, Moon, PhoneOff, Radio, SendHorizontal, Sparkles, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";

export interface HoldToSpeakButtonProps {
  disabled: boolean;
  disabledLabel?: string;
  tapToTalk?: boolean;
  pttActive: boolean;
  micLevel: number;
  aiSpeaking: boolean;
  holdHint: string | null;
  showCardButton?: boolean;
  actionIcon?: "cards" | "palm";
  cardButtonLabel?: string;
  onHoldStart: () => void;
  onHoldEnd: (opts?: { cancel?: boolean; tooShort?: boolean }) => void;
  onHangup: () => void;
  onOpenCards?: () => void;
}

const SLIDE_CANCEL_THRESHOLD_PX = 64;
const MIN_HOLD_DURATION_MS = 260;

function formatHoldSeconds(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

export function HoldToSpeakButton({
  disabled,
  disabledLabel = "เลือกไพ่บนสำรับก่อนนะ",
  tapToTalk = false,
  pttActive,
  micLevel,
  aiSpeaking,
  holdHint,
  showCardButton = true,
  actionIcon = "cards",
  cardButtonLabel = "เปิดไพ่",
  onHoldStart,
  onHoldEnd,
  onHangup,
  onOpenCards
}: HoldToSpeakButtonProps) {
  const [willCancel, setWillCancel] = useState(false);
  const [holdSeconds, setHoldSeconds] = useState(0);

  const activePointerIdRef = useRef<number | null>(null);
  const pressStartAtRef = useRef<number>(0);
  const pressStartYRef = useRef<number>(0);
  const slideCancelRef = useRef(false);
  const keyHoldingRef = useRef(false);

  useEffect(() => {
    if (!pttActive) {
      setHoldSeconds(0);
      setWillCancel(false);
      slideCancelRef.current = false;
      return;
    }
    const timer = window.setInterval(() => {
      const elapsed = Math.max(0, Math.floor((Date.now() - pressStartAtRef.current) / 1000));
      setHoldSeconds(elapsed);
    }, 250);
    return () => window.clearInterval(timer);
  }, [pttActive]);

  const finishPress = useCallback(
    (forceCancel: boolean) => {
      const startedAt = pressStartAtRef.current;
      const shouldCancel = forceCancel || slideCancelRef.current;
      activePointerIdRef.current = null;
      slideCancelRef.current = false;
      setWillCancel(false);
      if (startedAt === 0) return;
      pressStartAtRef.current = 0;

      const heldMs = Date.now() - startedAt;
      if (shouldCancel) {
        onHoldEnd({ cancel: true });
      } else if (heldMs < MIN_HOLD_DURATION_MS) {
        onHoldEnd({ tooShort: true });
      } else {
        onHoldEnd();
      }
    },
    [onHoldEnd]
  );

  const handlePointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (tapToTalk || disabled) return;
    if (e.pointerType === "mouse" && e.button !== 0) return;
    if (activePointerIdRef.current !== null) return;

    e.preventDefault();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Some WebViews ignore pointer capture on synthetic events
    }

    activePointerIdRef.current = e.pointerId;
    pressStartAtRef.current = Date.now();
    pressStartYRef.current = e.clientY;
    slideCancelRef.current = false;
    setWillCancel(false);
    setHoldSeconds(0);
    onHoldStart();
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (tapToTalk) return;
    if (activePointerIdRef.current !== e.pointerId) return;
    const dragUpPx = pressStartYRef.current - e.clientY;
    const nextCancel = dragUpPx >= SLIDE_CANCEL_THRESHOLD_PX;
    if (nextCancel !== slideCancelRef.current) {
      slideCancelRef.current = nextCancel;
      setWillCancel(nextCancel);
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (tapToTalk) return;
    if (activePointerIdRef.current !== e.pointerId) return;
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore release errors
    }
    finishPress(false);
  };

  const handlePointerCancel = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (tapToTalk) return;
    if (activePointerIdRef.current !== e.pointerId) return;
    finishPress(true);
  };

  const handleLostPointerCapture = () => {
    if (tapToTalk) return;
    if (activePointerIdRef.current === null) return;
    finishPress(false);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (tapToTalk || disabled || e.repeat) return;
    if (e.code === "Space" || e.code === "Enter") {
      e.preventDefault();
      if (!keyHoldingRef.current) {
        keyHoldingRef.current = true;
        pressStartAtRef.current = Date.now();
        slideCancelRef.current = false;
        setWillCancel(false);
        onHoldStart();
      }
    }
  };

  const handleKeyUp = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (tapToTalk) return;
    if (e.code === "Space" || e.code === "Enter") {
      if (!keyHoldingRef.current) return;
      e.preventDefault();
      keyHoldingRef.current = false;
      finishPress(false);
    }
  };

  const handleTapToggle = () => {
    if (!tapToTalk || disabled) return;
    if (!pttActive) {
      pressStartAtRef.current = Date.now();
      slideCancelRef.current = false;
      setWillCancel(false);
      setHoldSeconds(0);
      onHoldStart();
    } else {
      pressStartAtRef.current = 0;
      onHoldEnd();
    }
  };

  const micLabel = disabled
    ? disabledLabel
    : tapToTalk
      ? pttActive
        ? "แตะเพื่อส่ง"
        : aiSpeaking
          ? "แตะเพื่อพูดแทรก"
          : "แตะเพื่อเริ่มพูด"
      : pttActive
        ? willCancel
          ? "ปล่อยเพื่อยกเลิก"
          : "ปล่อยนิ้วเพื่อส่ง"
        : aiSpeaking
          ? "กดค้างเพื่อพูดแทรก"
          : "กดค้างเพื่อพูด";

  return (
    <div className="relative">
      {/* Floating Holding Pill (positioned above dock so footer height NEVER shifts or jitters) */}
      {(pttActive || holdHint) && (
        <div className="pointer-events-none absolute inset-x-0 bottom-[calc(100%+14px)] z-20 flex justify-center">
          <div
            className={`inline-flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-xs font-medium shadow-[0_10px_28px_rgba(0,0,0,0.72)] transition-colors ${
              pttActive
                ? willCancel
                  ? "border-[#E07A85]/75 bg-[#27131D]/95 text-[#E07A85]"
                  : "border-[#6EC29C]/70 bg-[#11221B]/95 text-[#6EC29C]"
                : "border-[#D4AF6A]/60 bg-[#1E1530]/95 text-[#ECD29E]"
            }`}
          >
            {pttActive ? (
              willCancel ? (
                <>
                  <X className="h-3.5 w-3.5 shrink-0" />
                  <span>ปล่อยนิ้วตอนนี้เพื่อยกเลิก</span>
                </>
              ) : (
                <>
                  <Radio className="h-3.5 w-3.5 shrink-0 animate-pulse" />
                  <span className="tabular-nums">
                    {tapToTalk
                      ? `กำลังฟัง ${formatHoldSeconds(holdSeconds)} · แตะปุ่มอีกครั้งเพื่อส่ง`
                      : `กำลังฟัง ${formatHoldSeconds(holdSeconds)} · ลากขึ้นเพื่อยกเลิก`}
                  </span>
                </>
              )
            ) : (
              <span>{holdHint}</span>
            )}
          </div>
        </div>
      )}

      {/* Locked-Height LingoPanda 3-Column Dock */}
      <div className="grid grid-cols-3 items-center gap-2">
        {/* Left: Cancel Recording (Tap-to-Talk) or Manual Card/Palm Trigger */}
        <div className="flex flex-col items-center justify-center gap-1">
          {tapToTalk && pttActive ? (
            <>
              <button
                type="button"
                onClick={() => {
                  pressStartAtRef.current = 0;
                  onHoldEnd({ cancel: true });
                }}
                aria-label="ยกเลิกเสียงที่พูด"
                className="flex h-11 w-11 items-center justify-center rounded-full border border-[#E07A85]/55 bg-[#27131D] text-[#E07A85] transition hover:border-[#E07A85]"
              >
                <X className="h-5 w-5" />
              </button>
              <span className="text-[11px] font-medium text-[#E07A85]">ยกเลิก</span>
            </>
          ) : showCardButton && onOpenCards ? (
            <>
              <button
                type="button"
                disabled={pttActive}
                onClick={onOpenCards}
                aria-label={cardButtonLabel}
                className="flex h-11 w-11 items-center justify-center rounded-full border border-[#D4AF6A]/45 bg-[#1E1530] text-[#ECD29E] transition hover:border-[#D4AF6A] hover:bg-[#271B3D] disabled:opacity-40"
              >
                {actionIcon === "palm" ? (
                  <Hand className="h-5 w-5" />
                ) : (
                  <Sparkles className="h-5 w-5" />
                )}
              </button>
              <span className="text-[11px] font-medium text-[#B0A2C6]">
                {cardButtonLabel}
              </span>
            </>
          ) : (
            <div className="h-11 w-11" aria-hidden="true" />
          )}
        </div>

        {/* Center: Pixel-Stationary Hold-to-Speak Microphone Button */}
        <div className="flex flex-col items-center justify-center gap-1">
          <div className="relative flex h-[80px] w-[80px] items-center justify-center">
            {pttActive && (
              <span
                aria-hidden="true"
                className={`pointer-events-none absolute inset-0 rounded-full blur-[1px] transition-transform duration-100 ${
                  willCancel ? "bg-[#E07A85]/28" : "bg-[#6EC29C]/26"
                }`}
                style={{ transform: `scale(${1.04 + micLevel * 0.28})` }}
              />
            )}

            <button
              type="button"
              disabled={disabled}
              aria-label={micLabel}
              aria-pressed={pttActive}
              onClick={tapToTalk ? handleTapToggle : undefined}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerCancel}
              onLostPointerCapture={handleLostPointerCapture}
              onKeyDown={handleKeyDown}
              onKeyUp={handleKeyUp}
              onContextMenu={(e) => e.preventDefault()}
              className={`hold-mic-btn relative z-10 flex h-[72px] w-[72px] items-center justify-center rounded-full shadow-[0_10px_28px_rgba(0,0,0,0.65)] transition-colors disabled:cursor-not-allowed disabled:opacity-45 ${
                disabled
                  ? "border border-[#2E2245] bg-[#1E1530] text-[#B0A2C6]"
                  : pttActive
                    ? willCancel
                      ? "bg-[#E07A85] text-[#0B0712] ring-4 ring-[#E07A85]/35"
                      : "bg-[#6EC29C] text-[#0B0712] ring-4 ring-[#6EC29C]/35"
                    : "bg-gradient-to-b from-[#ECD29E] to-[#C6994B] text-[#0B0712] ring-4 ring-[#D4AF6A]/20"
              }`}
            >
              {disabled ? (
                <Moon className="h-7 w-7" />
              ) : pttActive && willCancel ? (
                <X className="h-7 w-7" />
              ) : tapToTalk && pttActive ? (
                <SendHorizontal className="h-7 w-7" />
              ) : (
                <Mic className="h-7 w-7" />
              )}
            </button>
          </div>
          <span
            className={`text-center text-xs font-semibold ${
              pttActive
                ? willCancel
                  ? "text-[#E07A85]"
                  : "text-[#6EC29C]"
                : disabled
                  ? "text-[#B0A2C6]"
                  : "text-[#ECD29E]"
            }`}
          >
            {micLabel}
          </span>
        </div>

        {/* Right: Hangup */}
        <div className="flex flex-col items-center justify-center gap-1">
          <button
            type="button"
            disabled={pttActive}
            onClick={onHangup}
            aria-label="วางสาย"
            className="flex h-11 w-11 items-center justify-center rounded-full bg-[#E07A85] text-[#0B0712] shadow-md transition hover:opacity-90 disabled:opacity-40"
          >
            <PhoneOff className="h-5 w-5" />
          </button>
          <span className="text-[11px] font-medium text-[#E07A85]">วางสาย</span>
        </div>
      </div>
    </div>
  );
}
