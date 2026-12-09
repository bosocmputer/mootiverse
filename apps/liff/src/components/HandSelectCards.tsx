import { CheckCircle2 } from "lucide-react";
import { useEffect, useRef } from "react";

interface HandSelectCardsProps {
  handSide: "right" | "left";
  disabled?: boolean;
  onSelect: (side: "right" | "left") => void;
}

function drawHandPreviewCard(
  canvas: HTMLCanvasElement,
  side: "right" | "left",
  selected: boolean
): void {
  const rect = canvas.getBoundingClientRect();
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = Math.max(1, Math.round((rect.width || 160) * dpr));
  const h = Math.max(1, Math.round((rect.height || 170) * dpr));
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }

  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  ctx.clearRect(0, 0, w, h);

  const pad = 12 * dpr;
  const bracket = 14 * dpr;

  // Scanner corner brackets
  ctx.save();
  ctx.strokeStyle = selected
    ? "rgba(236, 210, 158, 0.9)"
    : "rgba(176, 162, 198, 0.35)";
  ctx.lineWidth = (selected ? 2.2 : 1.6) * dpr;
  ctx.lineCap = "round";

  const drawCorner = (x: number, y: number, dx: number, dy: number) => {
    ctx.beginPath();
    ctx.moveTo(x, y + dy * bracket);
    ctx.lineTo(x, y);
    ctx.lineTo(x + dx * bracket, y);
    ctx.stroke();
  };
  drawCorner(pad, pad, 1, 1);
  drawCorner(w - pad, pad, -1, 1);
  drawCorner(pad, h - pad, 1, -1);
  drawCorner(w - pad, h - pad, -1, -1);
  ctx.restore();

  // Subtle champagne-gold hairline divider inside selected card
  if (selected) {
    const beamY = h * 0.45;
    const grad = ctx.createLinearGradient(pad, 0, w - pad, 0);
    grad.addColorStop(0, "rgba(212, 175, 106, 0)");
    grad.addColorStop(0.5, "rgba(236, 210, 158, 0.42)");
    grad.addColorStop(1, "rgba(212, 175, 106, 0)");
    ctx.save();
    ctx.fillStyle = grad;
    ctx.fillRect(pad + 6 * dpr, beamY, w - (pad + 6 * dpr) * 2, 1.5 * dpr);
    ctx.restore();
  }

  // Slender anatomical palm line-art (facing camera: right palm thumb on +X, left palm thumb on -X)
  const unit = Math.min(w * 0.78, h * 0.76);
  const dir = side === "right" ? 1 : -1;
  const cx = w / 2 - dir * unit * 0.06;
  const cy = h / 2 + unit * 0.055;

  const P = (nx: number, ny: number): [number, number] => [
    cx + nx * dir * unit,
    cy + ny * unit
  ];

  // Palm width ~0.43 vs palm+wrist height ~0.56 with tapered slender fingers & natural angled thumb
  const traceHand = () => {
    ctx.beginPath();
    // Wrist base (ulnar -> hypothenar edge)
    ctx.moveTo(...P(-0.15, 0.46));
    ctx.bezierCurveTo(...P(-0.2, 0.3), ...P(-0.23, 0.1), ...P(-0.22, -0.05));
    // Pinky finger (shortest, slender)
    ctx.bezierCurveTo(...P(-0.24, -0.17), ...P(-0.25, -0.28), ...P(-0.22, -0.32));
    ctx.bezierCurveTo(...P(-0.19, -0.32), ...P(-0.18, -0.21), ...P(-0.16, -0.09));
    // Ring finger (slender, slightly taller than index)
    ctx.bezierCurveTo(...P(-0.15, -0.27), ...P(-0.15, -0.46), ...P(-0.105, -0.5));
    ctx.bezierCurveTo(...P(-0.06, -0.5), ...P(-0.065, -0.3), ...P(-0.065, -0.12));
    // Middle finger (tallest, slender)
    ctx.bezierCurveTo(...P(-0.055, -0.33), ...P(-0.045, -0.55), ...P(0.005, -0.58));
    ctx.bezierCurveTo(...P(0.055, -0.55), ...P(0.055, -0.33), ...P(0.055, -0.11));
    // Index finger (slender, natural proportion)
    ctx.bezierCurveTo(...P(0.075, -0.3), ...P(0.09, -0.46), ...P(0.135, -0.47));
    ctx.bezierCurveTo(...P(0.18, -0.46), ...P(0.175, -0.27), ...P(0.165, -0.04));
    // Web to thumb
    ctx.quadraticCurveTo(...P(0.19, 0.05), ...P(0.25, 0.01));
    // Natural angled thumb
    ctx.bezierCurveTo(...P(0.32, -0.05), ...P(0.39, -0.08), ...P(0.415, -0.04));
    ctx.bezierCurveTo(...P(0.435, 0.01), ...P(0.35, 0.1), ...P(0.25, 0.19));
    // Thenar heel down to wrist
    ctx.bezierCurveTo(...P(0.22, 0.29), ...P(0.19, 0.39), ...P(0.15, 0.46));
    ctx.quadraticCurveTo(...P(0.0, 0.48), ...P(-0.15, 0.46));
    ctx.closePath();
  };

  ctx.save();
  traceHand();
  ctx.fillStyle = selected
    ? "rgba(212, 175, 106, 0.12)"
    : "rgba(176, 162, 198, 0.04)";
  ctx.fill();
  ctx.lineWidth = (selected ? 2.0 : 1.45) * dpr;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.strokeStyle = selected
    ? "rgba(236, 210, 158, 0.95)"
    : "rgba(212, 175, 106, 0.38)";
  if (selected) {
    ctx.shadowColor = "rgba(236, 210, 158, 0.45)";
    ctx.shadowBlur = 10 * dpr;
  }
  ctx.stroke();
  ctx.restore();

  // Subtle 4-line fine-silk hint inside the slender palm
  const drawHint = (
    p0: [number, number],
    p1: [number, number],
    p2: [number, number],
    color: string
  ) => {
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(...P(p0[0], p0[1]));
    ctx.quadraticCurveTo(...P(p1[0], p1[1]), ...P(p2[0], p2[1]));
    ctx.lineWidth = (selected ? 1.6 : 1.15) * dpr;
    ctx.lineCap = "round";
    ctx.globalAlpha = selected ? 0.85 : 0.38;
    ctx.strokeStyle = color;
    ctx.stroke();
    ctx.restore();
  };

  drawHint([-0.19, 0.01], [-0.04, -0.03], [0.09, -0.06], "#F87171");
  drawHint([0.13, 0.03], [-0.02, 0.09], [-0.18, 0.16], "#60A5FA");
  drawHint([0.13, 0.03], [0.05, 0.18], [0.01, 0.36], "#34D399");
  drawHint([-0.01, 0.39], [-0.01, 0.19], [0.0, -0.04], "#C084FC");
}

function HandGraphic({
  side,
  selected
}: {
  side: "right" | "left";
  selected: boolean;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const render = () => {
      if (canvasRef.current) {
        drawHandPreviewCard(canvasRef.current, side, selected);
      }
    };
    const raf = window.requestAnimationFrame(render);
    window.addEventListener("resize", render);
    return () => {
      window.cancelAnimationFrame(raf);
      window.removeEventListener("resize", render);
    };
  }, [side, selected]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="h-36 w-full sm:h-40"
    />
  );
}

/**
 * Large visual side-by-side Right/Left palm selector cards drawn on <canvas>
 * (UI icons use lucide-react only).
 */
export function HandSelectCards({
  handSide,
  disabled = false,
  onSelect
}: HandSelectCardsProps) {
  const options: Array<{
    side: "right" | "left";
    title: string;
    subtitle: string;
    badge?: string;
  }> = [
    {
      side: "left",
      title: "มือซ้าย",
      subtitle: "พื้นดวงเดิม"
    },
    {
      side: "right",
      title: "มือขวา",
      subtitle: "ปัจจุบัน · อนาคต",
      badge: "แนะนำ"
    }
  ];

  return (
    <div className="grid grid-cols-2 gap-3">
      {options.map((opt) => {
        const selected = handSide === opt.side;
        return (
          <button
            key={opt.side}
            type="button"
            disabled={disabled}
            onClick={() => onSelect(opt.side)}
            className={`relative flex flex-col items-center rounded-2xl border p-2.5 text-center transition disabled:opacity-45 ${
              selected
                ? "border-[#D4AF6A] bg-gradient-to-b from-[#231938] to-[#140E20] shadow-[0_10px_28px_rgba(212,175,106,0.22)]"
                : "border-[#2E2245] bg-[#140E20]/85 opacity-80 hover:border-[#433263] hover:opacity-100"
            }`}
          >
            <div className="flex w-full items-center justify-between px-1">
              {opt.badge ? (
                <span className="rounded-full bg-[#6EC29C]/18 px-2 py-0.5 text-[10px] font-semibold text-[#6EC29C]">
                  {opt.badge}
                </span>
              ) : (
                <span className="text-[10px] text-[#B0A2C6]">สลับข้าง</span>
              )}
              <CheckCircle2
                className={`h-4 w-4 transition ${
                  selected ? "text-[#ECD29E]" : "text-[#2E2245]"
                }`}
              />
            </div>

            <HandGraphic side={opt.side} selected={selected} />

            <div className="mt-1 space-y-0.5 pb-0.5">
              <div
                className={`font-display text-base font-semibold ${
                  selected ? "text-[#ECD29E]" : "text-[#F5F0FA]"
                }`}
              >
                {opt.title}
              </div>
              <div className="text-[11px] text-[#B0A2C6]">{opt.subtitle}</div>
            </div>
          </button>
        );
      })}
    </div>
  );
}
