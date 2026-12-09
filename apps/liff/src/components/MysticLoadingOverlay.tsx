import { Hand } from "lucide-react";
import { type CSSProperties, useEffect, useState } from "react";

export type MysticLoadingVariant = "tarot" | "palmistry" | "cosmic";

interface MysticLoadingOverlayProps {
  open: boolean;
  stages: readonly string[];
  subtitle?: string;
  variant?: MysticLoadingVariant;
}

const SHUFFLE_CARDS = [
  { dir: -1, delayMs: 0, dx: 42, dy: -8, rot: -13, ry: -12 },
  { dir: 1, delayMs: 90, dx: 44, dy: -10, rot: 13, ry: 12 },
  { dir: -1, delayMs: 180, dx: 48, dy: -6, rot: -11, ry: -14 },
  { dir: 1, delayMs: 270, dx: 46, dy: -11, rot: 12, ry: 14 },
  { dir: -1, delayMs: 360, dx: 40, dy: -9, rot: -10, ry: -10 },
  { dir: 1, delayMs: 450, dx: 42, dy: -7, rot: 10, ry: 10 }
] as const;

function CelestialOrbitalRings({ subtlePulse = false }: { subtlePulse?: boolean }) {
  return (
    <>
      <div
        className={`mystic-orbit-spin pointer-events-none absolute h-28 w-28 rounded-full border border-dashed border-[#D4AF6A]/45 ${
          subtlePulse ? "shadow-[0_0_24px_rgba(212,175,106,0.16)]" : ""
        }`}
      >
        <span className="absolute -top-1 left-1/2 h-2 w-2 -translate-x-1/2 rounded-full bg-[#ECD29E] shadow-[0_0_10px_#ECD29E]" />
      </div>
      <div className="mystic-orbit-spin-rev pointer-events-none absolute h-[88px] w-[88px] rounded-full border border-[#B8A3E3]/35">
        <span className="absolute -bottom-1 left-1/2 h-1.5 w-1.5 -translate-x-1/2 rounded-full bg-[#B8A3E3] shadow-[0_0_8px_#B8A3E3]" />
      </div>
    </>
  );
}

/**
 * Full-screen sanctuary loading overlay adapting cleanly across disciplines
 * (tarot riffle shuffle, palmistry golden scan rings, or cosmic Mootiverse orbits).
 */
export function MysticLoadingOverlay({
  open,
  stages,
  subtitle = "กรุณารอสักครู่ อย่าเพิ่งปิดหน้าจอนะคะ",
  variant = "cosmic"
}: MysticLoadingOverlayProps) {
  const [progress, setProgress] = useState(8);

  useEffect(() => {
    if (!open) {
      setProgress(8);
      return;
    }

    setProgress(10);
    const timer = window.setInterval(() => {
      setProgress((prev) => {
        if (prev >= 94) return 94;
        const step =
          prev < 35
            ? 5
            : prev < 65
              ? 3
              : prev < 82
                ? 2
                : 1;
        return Math.min(94, prev + step);
      });
    }, 260);

    return () => window.clearInterval(timer);
  }, [open]);

  if (!open) return null;

  const safeStages = stages.length > 0 ? stages : ["กำลังดำเนินการ..."];
  const stageIdx = Math.min(
    safeStages.length - 1,
    Math.floor((progress / 95) * safeStages.length)
  );
  const currentMessage = safeStages[stageIdx] ?? safeStages[0];

  return (
    <div
      role="status"
      aria-live="polite"
      aria-busy="true"
      className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-[#0B0712]/88 px-6 text-center backdrop-blur-md"
    >
      <div className="w-full max-w-xs rounded-3xl border border-[#433263]/80 bg-[#140E20]/95 p-6 shadow-[0_24px_64px_rgba(0,0,0,0.75)]">
        {/* Subtle Mootiverse Signature */}
        <div className="mb-3 flex items-center justify-center gap-2">
          <img
            src="/images/mootiverse-mark.png?v=2"
            alt=""
            className="h-5 w-5 rounded-full object-cover ring-1 ring-[#D4AF6A]/60"
          />
          <span className="text-[10px] font-semibold tracking-[0.22em] text-[#D4AF6A]/90">
            MOOTIVERSE
          </span>
        </div>

        {/* Discipline-Matched Visual Stage */}
        <div className="relative mx-auto flex h-32 w-44 items-center justify-center">
          <div className="tarot-mystic-aura pointer-events-none absolute inset-0 rounded-full bg-[radial-gradient(circle,rgba(212,175,106,0.28)_0%,rgba(184,163,227,0.12)_50%,transparent_72%)] blur-lg" />

          {variant === "tarot" ? (
            SHUFFLE_CARDS.map((card, idx) => {
              const style = {
                "--riffle-x": `${card.dir * card.dx}px`,
                "--riffle-y": `${card.dy}px`,
                "--riffle-rot": `${card.rot}deg`,
                "--riffle-ry": `${card.ry}deg`,
                animationDelay: `${card.delayMs}ms`,
                zIndex: idx + 1
              } as CSSProperties;
              return (
                <div
                  key={idx}
                  style={style}
                  className="tarot-loading-shuffle absolute aspect-[2/3] w-[68px] overflow-hidden rounded-xl border border-[#D4AF6A]/65 bg-[#1E1530] shadow-[0_10px_24px_rgba(0,0,0,0.65)]"
                >
                  <img
                    src="/tarot/card_back.jpg"
                    alt=""
                    className="h-full w-full select-none object-cover"
                  />
                </div>
              );
            })
          ) : variant === "palmistry" ? (
            <>
              <CelestialOrbitalRings />
              <div className="mystic-pulse-ring pointer-events-none absolute h-[74px] w-[74px] rounded-full border border-[#ECD29E]/25" />
              <div className="relative flex h-[68px] w-[68px] items-center justify-center overflow-hidden rounded-full border border-[#D4AF6A]/55 bg-[#0B0712]/90 shadow-[0_0_24px_rgba(212,175,106,0.28)]">
                <Hand className="h-8 w-8 text-[#ECD29E]" strokeWidth={1.6} />
                <div className="palm-scan-sweep pointer-events-none absolute inset-x-1 h-1 rounded-full bg-gradient-to-r from-transparent via-[#ECD29E]/90 to-transparent shadow-[0_0_12px_rgba(236,210,158,0.85)]" />
              </div>
            </>
          ) : (
            <>
              <CelestialOrbitalRings subtlePulse />
              <div className="mystic-pulse-ring pointer-events-none absolute h-[74px] w-[74px] rounded-full border border-[#D4AF6A]/30" />
              <div className="mystic-card-float relative flex h-16 w-16 items-center justify-center overflow-hidden rounded-full border border-[#D4AF6A]/70 bg-[#0B0712] shadow-[0_0_26px_rgba(212,175,106,0.34)]">
                <img
                  src="/images/mootiverse-mark.png?v=2"
                  alt=""
                  className="h-full w-full select-none object-cover"
                />
              </div>
            </>
          )}
        </div>

        {/* Percentage + Stage Text */}
        <div className="mt-4">
          <div className="font-display text-2xl font-bold text-[#ECD29E] tabular-nums">
            {progress}%
          </div>
          <p className="mt-1.5 min-h-[2.75rem] text-sm font-medium leading-relaxed text-[#F5F0FA]">
            {currentMessage}
          </p>
        </div>

        {/* Progress Bar */}
        <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-[#0B0712] ring-1 ring-[#2E2245]">
          <div
            className="h-full rounded-full bg-gradient-to-r from-[#B8A3E3] via-[#D4AF6A] to-[#ECD29E] transition-all duration-300 ease-out"
            style={{ width: `${progress}%` }}
          />
        </div>

        <p className="mt-3 text-xs text-[#B0A2C6]">{subtitle}</p>
      </div>
    </div>
  );
}
