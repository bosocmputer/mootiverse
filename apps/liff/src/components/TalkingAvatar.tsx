import { Moon } from "lucide-react";
import { useEffect, useState } from "react";
import type { VoiceRoomStatus } from "../hooks/useVoiceRoom";

const EQUALIZER_WEIGHTS = [0.38, 0.66, 0.9, 1.0, 0.9, 0.66, 0.38] as const;

export interface TalkingAvatarProps {
  aiSpeaking: boolean;
  aiThinking: boolean;
  aiLevel: number;
  pttActive: boolean;
  micLevel: number;
  status: VoiceRoomStatus;
  size?: "lg" | "sm";
  avatarUrl?: string;
  name?: string;
}

export function TalkingAvatar({
  aiSpeaking,
  aiThinking,
  aiLevel,
  pttActive,
  micLevel,
  status,
  size = "lg",
  avatarUrl = "/images/mordoo_khamoi.jpg",
  name = "หมอดูคำออย"
}: TalkingAvatarProps) {
  const [broken, setBroken] = useState(false);

  useEffect(() => {
    setBroken(false);
  }, [avatarUrl]);

  const borderClass =
    status === "error"
      ? "border-[#E07A85]"
      : status === "connected"
        ? aiSpeaking
          ? "border-[#6EC29C]"
          : pttActive
            ? "border-[#D4AF6A]"
            : aiThinking
              ? "border-[#B8A3E3]"
              : "border-[#D4AF6A]/70"
        : "border-[#2E2245]";

  const auraBgClass = aiSpeaking
    ? "bg-[#6EC29C]/24"
    : pttActive
      ? "bg-[#D4AF6A]/22"
      : aiThinking
        ? "bg-[#B8A3E3]/20"
        : "bg-[#D4AF6A]/10";

  const outerRingClass = aiSpeaking
    ? "border-[#6EC29C]/45"
    : pttActive
      ? "border-[#D4AF6A]/45"
      : aiThinking
        ? "border-[#B8A3E3]/30"
        : "border-[#2E2245]/60";

  const activeLevel = aiSpeaking
    ? Math.max(0.12, aiLevel)
    : pttActive
      ? Math.max(0.1, micLevel)
      : aiThinking
        ? 0.08
        : 0;

  const auraScale =
    1 + (aiSpeaking ? 0.08 + aiLevel * 0.24 : pttActive ? 0.08 + micLevel * 0.22 : aiThinking ? 0.07 : 0);

  const renderPortrait = () => {
    if (broken) {
      return (
        <div className="flex h-full w-full items-center justify-center rounded-full bg-[#1E1530] text-[#ECD29E]">
          <Moon className={size === "lg" ? "h-9 w-9" : "h-5 w-5"} />
        </div>
      );
    }

    return (
      <img
        src={avatarUrl}
        alt={name}
        draggable={false}
        onError={() => setBroken(true)}
        className="pointer-events-none h-full w-full select-none rounded-full object-cover object-top"
      />
    );
  };

  if (size === "sm") {
    return (
      <div
        className={`relative h-10 w-10 shrink-0 rounded-full border-2 p-0.5 transition-all ${borderClass} ${
          aiSpeaking ? "ring-2 ring-[#6EC29C]/35" : pttActive ? "ring-2 ring-[#D4AF6A]/35" : ""
        }`}
      >
        {renderPortrait()}
      </div>
    );
  }

  return (
    <div className="relative flex flex-col items-center">
      <div className="relative flex h-40 w-40 items-center justify-center">
        {/* Outer reactive ring (Option C) */}
        <div
          aria-hidden="true"
          className={`pointer-events-none absolute inset-0 rounded-full border transition-transform duration-100 ${outerRingClass}`}
          style={{
            transform: `scale(${1 + activeLevel * 0.14})`,
            opacity: status === "connected" ? 0.5 + activeLevel * 0.5 : 0.3
          }}
        />
        {/* Inner glowing aura (Option C) */}
        <div
          aria-hidden="true"
          className={`pointer-events-none absolute inset-2 rounded-full blur-[2px] transition-transform duration-75 ${auraBgClass}`}
          style={{ transform: `scale(${auraScale})` }}
        />

        {/* Crisp Static Portrait Circle */}
        <div
          className={`relative h-32 w-32 overflow-hidden rounded-full border-2 p-0.5 shadow-[0_14px_34px_rgba(0,0,0,0.65)] transition-colors ${borderClass}`}
        >
          {renderPortrait()}
        </div>
      </div>

      {/* Symmetrical 7-Bar Audio-Reactive Voice Equalizer Pill (fixed h-7 + GPU scaleY = 0px reflow) */}
      <div
        aria-hidden="true"
        className={`-mt-3 z-10 inline-flex h-7 items-center gap-1 rounded-full border px-3 shadow-lg transition-colors ${
          aiSpeaking
            ? "border-[#6EC29C]/55 bg-[#111C18]"
            : pttActive
              ? "border-[#D4AF6A]/60 bg-[#1E1530]"
              : "border-[#2E2245] bg-[#140E20]"
        }`}
      >
        {EQUALIZER_WEIGHTS.map((weight, idx) => {
          const scale =
            activeLevel > 0.02
              ? Math.max(0.25, Math.min(1, activeLevel) * weight)
              : 0.25;
          return (
            <span
              key={idx}
              className={`h-4 w-1 origin-center rounded-full transition-transform duration-75 ${
                aiSpeaking
                  ? "bg-[#6EC29C]"
                  : pttActive
                    ? "bg-[#ECD29E]"
                    : aiThinking
                      ? "bg-[#B8A3E3]/75"
                      : "bg-[#433263]"
              }`}
              style={{ transform: `scaleY(${scale.toFixed(2)})` }}
            />
          );
        })}
      </div>
    </div>
  );
}
