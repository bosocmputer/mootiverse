import {
  CheckCircle2,
  Layers,
  Maximize2,
  RotateCcw,
  Shuffle,
  X
} from "lucide-react";
import {
  type CSSProperties,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState
} from "react";
import type { SpreadType } from "../hooks/useGeminiLive";

export interface SpreadInfo {
  id: SpreadType;
  name: string;
  description: string;
  cardCount: number;
  positions: string[];
}

export interface TarotPick {
  cardId: number;
  orientation: "upright" | "reversed";
}

export interface RevealedTarotCard {
  positionIndex: number;
  positionLabel: string;
  cardId: number;
  nameEn: string;
  nameTh: string;
  orientation: "upright" | "reversed";
  orientationLabel: string;
  keywords: string[];
  imageFilename?: string;
}

interface DeckSlot {
  slotIndex: number;
  cardId: number;
  orientation: "upright" | "reversed";
}

export function tarotImageSrc(imageFilename?: string): string | null {
  const clean = imageFilename?.trim();
  return clean ? `/tarot/${clean}` : null;
}

function buildShuffledSlice(count = 24): DeckSlot[] {
  const ids = Array.from({ length: 78 }, (_, i) => i);
  for (let i = ids.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = ids[i]!;
    ids[i] = ids[j]!;
    ids[j] = tmp;
  }
  return ids.slice(0, count).map((cardId, slotIndex) => ({
    slotIndex,
    cardId,
    orientation: Math.random() < 0.25 ? "reversed" : "upright"
  }));
}

function triggerHaptic(pattern: number | number[]): void {
  if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
    try {
      navigator.vibrate(pattern);
    } catch {
      // Ignore on unsupported devices
    }
  }
}

interface TarotBoardProps {
  spread: SpreadInfo;
  question: string;
  submitting: boolean;
  revealedCards: RevealedTarotCard[] | null;
  statusBadgeText?: string;
  tellerName?: string;
  tellerShortName?: string;
  pinActionsToBottom?: boolean;
  onSubmit: (picks: TarotPick[]) => void;
  onCancel?: () => void;
}

export function TarotBoard({
  spread,
  question,
  submitting,
  revealedCards,
  statusBadgeText,
  tellerName = "หมอดูคำออย",
  tellerShortName = "คำออย",
  pinActionsToBottom = false,
  onSubmit,
  onCancel
}: TarotBoardProps) {
  const [shuffleSeed, setShuffleSeed] = useState(0);
  const [shuffleStage, setShuffleStage] = useState<"riffle" | "dealing" | "ready">("riffle");
  const [selectedSlots, setSelectedSlots] = useState<number[]>([]);
  const [cardsFlipped, setCardsFlipped] = useState(false);
  const [zoomedCard, setZoomedCard] = useState<RevealedTarotCard | null>(null);
  const [failedImages, setFailedImages] = useState<Record<number, boolean>>({});
  const fanScrollRef = useRef<HTMLDivElement | null>(null);

  const deckSize = spread.cardCount >= 10 ? 30 : 24;
  const deck = useMemo(() => {
    void shuffleSeed;
    return buildShuffledSlice(deckSize);
  }, [deckSize, shuffleSeed]);

  useEffect(() => {
    setSelectedSlots([]);
  }, [spread.id]);

  // Center the scroll track before paint so the center-stack riffle -> outward arc deal has zero jump
  useLayoutEffect(() => {
    if (revealedCards && revealedCards.length > 0) return;
    const scroller = fanScrollRef.current;
    if (scroller) {
      scroller.scrollLeft = Math.max(0, (scroller.scrollWidth - scroller.clientWidth) / 2);
    }
  }, [shuffleSeed, spread.id, revealedCards, deckSize]);

  // Unified 3-phase choreography: riffle stack (0-780ms) -> smooth outward deal (780-1360ms) -> ready
  useEffect(() => {
    if (revealedCards && revealedCards.length > 0) return;

    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

    if (prefersReduced) {
      setShuffleStage("ready");
      return;
    }

    setShuffleStage("riffle");
    const dealTimer = window.setTimeout(() => {
      setShuffleStage("dealing");
    }, 1150);
    const readyTimer = window.setTimeout(() => {
      setShuffleStage("ready");
    }, 1900);

    return () => {
      window.clearTimeout(dealTimer);
      window.clearTimeout(readyTimer);
    };
  }, [shuffleSeed, spread.id, revealedCards]);

  // Reveal flip choreography
  useEffect(() => {
    if (!revealedCards || revealedCards.length === 0) {
      setCardsFlipped(false);
      setZoomedCard(null);
      return;
    }
    setCardsFlipped(false);
    const timer = window.setTimeout(() => {
      setCardsFlipped(true);
    }, 100);
    return () => window.clearTimeout(timer);
  }, [revealedCards]);

  const markImageFailed = (cardId: number) => {
    setFailedImages((prev) => ({ ...prev, [cardId]: true }));
  };

  if (revealedCards && revealedCards.length > 0) {
    const count = revealedCards.length;
    const spreadLayoutClass =
      count === 1
        ? "flex justify-center"
        : count === 4 || count === 5
          ? "flex flex-wrap justify-center gap-3.5"
          : "grid grid-cols-3 gap-2";

    return (
      <section
        className={
          pinActionsToBottom
            ? "w-full border-b border-[#2E2245] py-3.5 text-left"
            : "w-full border-y border-[#2E2245] py-5 text-left"
        }
      >
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <h2 className="font-display text-lg font-semibold text-[#F5F0FA]">
              หน้าไพ่ที่เปิดได้
            </h2>
            <p className="mt-0.5 text-xs text-[#B0A2C6]">{spread.name}</p>
          </div>
          <span className="shrink-0 rounded-full bg-[#6EC29C]/15 px-3 py-1 text-[11px] font-medium text-[#6EC29C]">
            {statusBadgeText || `${tellerName}กำลังอ่านไพ่`}
          </span>
        </div>

        {/* Staggered 3D Flip + Diagonal Champagne Sheen + Radial Reveal Glow */}
        <div className={`mt-5 ${spreadLayoutClass}`}>
          {revealedCards.map((card, idx) => {
            const imgUrl = !failedImages[card.cardId]
              ? tarotImageSrc(card.imageFilename)
              : null;
            const isReversed = card.orientation === "reversed";
            const cardSizeClass =
              count === 1
                ? "w-56"
                : count === 4 || count === 5
                  ? "w-[calc(50%-0.5rem)] max-w-[176px]"
                  : "w-full";

            return (
              <button
                key={`${card.cardId}-${idx}`}
                type="button"
                onClick={() => setZoomedCard(card)}
                className={`${cardSizeClass} group flex flex-col items-center text-center focus-visible:rounded-xl`}
              >
                <div className="tarot-perspective aspect-[7/12] w-full">
                  <div
                    className={`tarot-flip-inner ${cardsFlipped ? "is-flipped" : ""}`}
                    style={{
                      transitionDelay: `${
                        count >= 10 ? Math.min(idx, 9) * 110 : idx * 170
                      }ms`
                    }}
                  >
                    {/* Back face */}
                    <div className="tarot-face border border-[#2E2245] bg-[#140E20]">
                      <img
                        src="/tarot/card_back.jpg"
                        alt="หลังไพ่ทาโร่"
                        className="h-full w-full select-none object-cover"
                      />
                    </div>

                    {/* Front face (RWS + Specular Sheen + Aura Glow) */}
                    <div
                      className={`tarot-face tarot-face-front tarot-sheen border bg-[#1E1530] ${
                        isReversed
                          ? "border-[#E07A85]/70 tarot-reveal-glow-rev"
                          : "border-[#D4AF6A]/75 tarot-reveal-glow"
                      }`}
                    >
                      {imgUrl ? (
                        <img
                          src={imgUrl}
                          alt={card.nameTh}
                          onError={() => markImageFailed(card.cardId)}
                          className={`h-full w-full select-none object-cover transition-transform duration-300 ${
                            isReversed ? "rotate-180" : ""
                          }`}
                        />
                      ) : (
                        <div className="flex h-full w-full flex-col items-center justify-center p-2 text-center">
                          <Layers className="mb-1.5 h-5 w-5 text-[#D4AF6A]" />
                          <span className="font-display text-xs font-semibold text-[#F5F0FA]">
                            {card.nameTh}
                          </span>
                          <span className="mt-0.5 text-[10px] text-[#B0A2C6]">
                            {card.nameEn}
                          </span>
                        </div>
                      )}
                      <span className="absolute right-1.5 bottom-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-[#0B0712]/85 text-[#ECD29E] opacity-85 transition group-hover:opacity-100">
                        <Maximize2 className="h-3 w-3" />
                      </span>
                    </div>
                  </div>
                </div>

                <div className="mt-2.5 w-full space-y-0.5">
                  <div className="truncate text-[11px] font-medium text-[#ECD29E]">
                    {card.positionLabel}
                  </div>
                  <div className="truncate font-display text-xs font-semibold text-[#F5F0FA]">
                    {card.nameTh}
                  </div>
                  <div>
                    <span
                      className={`inline-block rounded-full px-2 py-0.5 text-[10px] font-medium ${
                        isReversed
                          ? "bg-[#E07A85]/15 text-[#E07A85]"
                          : "bg-[#6EC29C]/15 text-[#6EC29C]"
                      }`}
                    >
                      {card.orientationLabel}
                    </span>
                  </div>
                </div>
              </button>
            );
          })}
        </div>

        {/* Clean Hairline Keyword Summary */}
        <div className="mt-5 divide-y divide-[#2E2245] rounded-2xl bg-[#140E20] px-3.5">
          {revealedCards.map((c, idx) => (
            <button
              key={`summary-${c.cardId}-${idx}`}
              type="button"
              onClick={() => setZoomedCard(c)}
              className="flex w-full items-center justify-between gap-3 py-3 text-left transition hover:opacity-90"
            >
              <div className="min-w-0">
                <div className="text-[11px] text-[#ECD29E]">{c.positionLabel}</div>
                <div className="truncate text-xs font-semibold text-[#F5F0FA]">
                  {c.nameTh}{" "}
                  <span className="font-normal text-[#B0A2C6]">({c.nameEn})</span>
                </div>
                <div className="truncate text-[11px] text-[#B0A2C6]">
                  {c.keywords.slice(0, 3).join(" · ")}
                </div>
              </div>
              <span
                className={`shrink-0 rounded-full px-2.5 py-0.5 text-[10px] font-medium ${
                  c.orientation === "reversed"
                    ? "bg-[#E07A85]/15 text-[#E07A85]"
                    : "bg-[#6EC29C]/15 text-[#6EC29C]"
                }`}
              >
                {c.orientationLabel}
              </span>
            </button>
          ))}
        </div>

        {/* Zoomed Card Lightbox Modal */}
        {zoomedCard && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B0712]/88 p-5"
            onClick={() => setZoomedCard(null)}
            role="dialog"
            aria-modal="true"
            aria-label={zoomedCard.nameTh}
          >
            <div
              className="w-full max-w-xs rounded-2xl border border-[#2E2245] bg-[#140E20] p-4"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="text-xs font-medium text-[#ECD29E]">
                    {zoomedCard.positionLabel}
                  </div>
                  <h3 className="font-display mt-0.5 text-lg font-semibold text-[#F5F0FA]">
                    {zoomedCard.nameTh}
                  </h3>
                  <p className="text-xs text-[#B0A2C6]">{zoomedCard.nameEn}</p>
                </div>
                <button
                  type="button"
                  onClick={() => setZoomedCard(null)}
                  className="rounded-lg border border-[#2E2245] bg-[#1E1530] p-1.5 text-[#B0A2C6] hover:text-[#F5F0FA]"
                  aria-label="ปิดหน้าต่างไพ่"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="mx-auto mt-3 aspect-[7/12] w-48 overflow-hidden rounded-xl border border-[#D4AF6A]/60 bg-[#1E1530]">
                {!failedImages[zoomedCard.cardId] &&
                tarotImageSrc(zoomedCard.imageFilename) ? (
                  <img
                    src={tarotImageSrc(zoomedCard.imageFilename)!}
                    alt={zoomedCard.nameTh}
                    onError={() => markImageFailed(zoomedCard.cardId)}
                    className={`h-full w-full object-cover ${
                      zoomedCard.orientation === "reversed" ? "rotate-180" : ""
                    }`}
                  />
                ) : (
                  <div className="flex h-full w-full flex-col items-center justify-center p-4 text-center">
                    <Layers className="mb-2 h-6 w-6 text-[#D4AF6A]" />
                    <span className="font-display text-sm font-semibold text-[#F5F0FA]">
                      {zoomedCard.nameTh}
                    </span>
                  </div>
                )}
              </div>

              <div className="mt-3 text-center">
                <span
                  className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-medium ${
                    zoomedCard.orientation === "reversed"
                      ? "bg-[#E07A85]/15 text-[#E07A85]"
                      : "bg-[#6EC29C]/15 text-[#6EC29C]"
                  }`}
                >
                  {zoomedCard.orientationLabel}
                </span>
                <p className="mt-2 text-sm leading-relaxed text-[#F5F0FA]">
                  {zoomedCard.keywords.join(" · ")}
                </p>
                {zoomedCard.orientation === "reversed" && (
                  <p className="mt-2 rounded-lg bg-[#27131D]/70 px-3 py-1.5 text-xs leading-relaxed text-[#E07A85]">
                    ไพ่กลับหัวไม่ได้แปลว่าร้ายเสมอไป แต่เป็นสัญญาณเตือนให้ชะลอจังหวะ ระวังจุดอ่อน หรือทบทวนจากข้างในค่ะ
                  </p>
                )}
              </div>
            </div>
          </div>
        )}
      </section>
    );
  }

  const toggleSlot = (slotIndex: number) => {
    if (submitting || shuffleStage !== "ready") return;
    setSelectedSlots((prev) => {
      if (prev.includes(slotIndex)) {
        triggerHaptic(10);
        return prev.filter((id) => id !== slotIndex);
      }
      if (prev.length >= spread.cardCount) {
        return prev;
      }
      triggerHaptic(18);
      return [...prev, slotIndex];
    });
  };

  const handleShuffle = () => {
    if (submitting) return;
    triggerHaptic([15, 45, 15, 45, 20]);
    setSelectedSlots([]);
    setShuffleSeed((s) => s + 1);
  };

  const handleConfirm = () => {
    if (submitting || selectedSlots.length !== spread.cardCount) return;
    triggerHaptic([20, 30, 30]);
    const picks: TarotPick[] = selectedSlots.map((slotIdx) => {
      const card = deck[slotIdx]!;
      return { cardId: card.cardId, orientation: card.orientation };
    });
    onSubmit(picks);
  };

  const midFan = (deck.length - 1) / 2;
  const isAnimatingDeck = shuffleStage !== "ready";
  const cardPitchPx = 60; // w-[104px] minus -ml-11 (44px)
  const arcRadius = 920;
  const arcStepDeg = 1.65;

  const pickerHeader = (
    <div className={pinActionsToBottom ? "px-4" : ""}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="font-display text-lg font-semibold text-[#F5F0FA]">
            ตั้งจิตเลือกไพ่ {spread.cardCount} ใบ
          </h2>
          <p className="mt-0.5 text-xs leading-relaxed text-[#B0A2C6]">
            {pinActionsToBottom
              ? "นึกถึงคำถามในใจ แล้วแตะเลือกไพ่ที่ดึงดูดสายตาที่สุด"
              : "สูดลมหายใจลึกๆ นึกถึงคำถามในใจ แล้วเลือกไพ่ที่ดึงดูดสายตาที่สุดนะคะ"}
          </p>
          {question && (
            <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-[#B0A2C6]">
              คำถาม: <span className="text-[#F5F0FA]">{question}</span>
            </p>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            disabled={submitting || isAnimatingDeck}
            onClick={handleShuffle}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-[#2E2245] bg-[#140E20] px-3 py-1.5 text-xs font-medium text-[#ECD29E] transition hover:border-[#D4AF6A]/70 disabled:opacity-45"
          >
            <Shuffle className="h-3.5 w-3.5" /> สับไพ่ใหม่
          </button>
          {onCancel && (
            <button
              type="button"
              disabled={submitting}
              onClick={onCancel}
              aria-label="ปิดโต๊ะไพ่"
              className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-[#2E2245] bg-[#140E20] px-2.5 py-1.5 text-xs font-medium text-[#B0A2C6] transition hover:border-[#E07A85]/60 hover:text-[#F5F0FA] disabled:opacity-45"
            >
              <X className="h-3.5 w-3.5" /> ปิดโต๊ะ
            </button>
          )}
        </div>
      </div>

      {/* Spread Tray Slots */}
      {spread.cardCount >= 10 ? (
        <div className="mt-3 rounded-xl bg-[#140E20] px-3.5 py-2.5 text-xs text-[#F5F0FA]">
          <span className="font-semibold text-[#ECD29E] tabular-nums">
            เลือกแล้ว {selectedSlots.length}/{spread.cardCount} ใบ
          </span>
          {selectedSlots.length < spread.cardCount ? (
            <span className="text-[#B0A2C6]">
              {" "}· ตำแหน่งถัดไป: {spread.positions[selectedSlots.length]}
            </span>
          ) : (
            <span className="text-[#6EC29C]"> · ครบ 10 ใบแล้ว พร้อมเปิดคำทำนาย</span>
          )}
        </div>
      ) : (
        <div className="mt-3 flex flex-wrap gap-1.5">
          {spread.positions.map((pos, idx) => {
            const slotIdx = selectedSlots[idx];
            const filled = slotIdx !== undefined;
            return (
              <button
                key={pos}
                type="button"
                disabled={!filled || submitting}
                onClick={() => filled && toggleSlot(slotIdx)}
                className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-medium transition ${
                  filled
                    ? "bg-[#D4AF6A]/20 text-[#ECD29E] ring-1 ring-[#D4AF6A]/55"
                    : "bg-[#140E20] text-[#B0A2C6]"
                }`}
              >
                {filled && <CheckCircle2 className="h-3 w-3" />}
                <span className="tabular-nums">{idx + 1}.</span> {pos}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );

  const pickerBody = (
    <>
      {pickerHeader}

      {/* Unified Continuous Riffle Stack -> Full-Bleed Unclipped Curved Arc Fan */}
      <div className={pinActionsToBottom ? "mt-3.5" : "mt-4"}>
        <p className={`mb-1 text-center text-xs font-medium text-[#ECD29E] ${pinActionsToBottom ? "px-4" : ""}`}>
          {shuffleStage === "riffle"
            ? "กำลังสับไพ่ทาโร่ 78 ใบ..."
            : shuffleStage === "dealing"
              ? "กำลังเรียงไพ่บนโต๊ะ..."
              : `ปัดซ้าย–ขวาเพื่อสัมผัสสำรับ ตั้งจิตนึกถึงคำถาม แล้วแตะเลือกไพ่ ${spread.cardCount} ใบ`}
        </p>

        <div className={pinActionsToBottom ? "relative" : "relative -mx-4"}>
          {isAnimatingDeck && (
            <div className="tarot-mystic-aura pointer-events-none absolute inset-x-10 inset-y-4 z-0 rounded-full bg-[radial-gradient(ellipse_at_center,rgba(212,175,106,0.28)_0%,rgba(184,163,227,0.14)_45%,transparent_72%)] blur-xl" />
          )}
          <div className="pointer-events-none absolute inset-y-0 left-0 z-30 w-4 bg-gradient-to-r from-[#0B0712]/75 to-transparent" />
          <div className="pointer-events-none absolute inset-y-0 right-0 z-30 w-4 bg-gradient-to-l from-[#0B0712]/75 to-transparent" />

          <div
            ref={fanScrollRef}
            className="tarot-fan-scroll w-full overflow-x-auto px-14 pt-12 pb-16"
          >
            <div className="mx-auto flex w-max items-end justify-center">
              {deck.map((slot, index) => {
                const pickedOrder = selectedSlots.indexOf(slot.slotIndex);
                const isPicked = pickedOrder !== -1;
                const offset = index - midFan;
                const stackX = -(offset * cardPitchPx);
                const rotateDeg = offset * arcStepDeg;
                const rad = (rotateDeg * Math.PI) / 180;
                const arcY = arcRadius * (1 - Math.cos(rad));

                let outerTransform: string;
                let outerTransition: string;
                if (shuffleStage === "riffle") {
                  outerTransform = `translate3d(${stackX.toFixed(1)}px, 0px, 0) rotateZ(0deg) scale(1)`;
                  outerTransition = "none";
                } else if (shuffleStage === "dealing") {
                  outerTransform = `translate3d(0px, ${arcY.toFixed(1)}px, 0) rotateZ(${rotateDeg.toFixed(2)}deg) scale(1)`;
                  outerTransition = `transform 580ms cubic-bezier(0.22, 1, 0.36, 1) ${index * 16}ms`;
                } else {
                  const liftY = isPicked ? arcY - 34 : arcY;
                  const rot = isPicked ? rotateDeg * 0.25 : rotateDeg;
                  outerTransform = `translate3d(0px, ${liftY.toFixed(1)}px, 0) rotateZ(${rot.toFixed(2)}deg) scale(${isPicked ? 1.12 : 1})`;
                  outerTransition = "transform 240ms cubic-bezier(0.22, 1, 0.36, 1) 0ms";
                }

                const isLeftHalf = index % 2 === 0;
                const depthIndex = Math.floor(index / 2);
                const riffleStyle = {
                  "--riffle-x": `${(isLeftHalf ? -1 : 1) * (54 + (depthIndex % 3) * 5)}px`,
                  "--riffle-y": `${-10 - (depthIndex % 4) * 3}px`,
                  "--riffle-rot": `${(isLeftHalf ? -1 : 1) * (12 + (depthIndex % 3) * 2.5)}deg`,
                  "--riffle-ry": `${(isLeftHalf ? -1 : 1) * 14}deg`,
                  animationDelay: `${(depthIndex % 6) * 28}ms`
                } as CSSProperties;

                return (
                  <button
                    key={`${shuffleSeed}-${slot.slotIndex}`}
                    type="button"
                    disabled={submitting || isAnimatingDeck}
                    onClick={() => toggleSlot(slot.slotIndex)}
                    aria-label={
                      isPicked
                        ? `ไพ่ที่เลือกอันดับ ${pickedOrder + 1}`
                        : `เลือกไพ่ใบที่ ${slot.slotIndex + 1}`
                    }
                    style={{
                      transform: outerTransform,
                      transition: outerTransition,
                      zIndex: isPicked ? 45 + pickedOrder : index + 1
                    }}
                    className={`relative aspect-[2/3] w-[104px] shrink-0 overflow-visible will-change-transform focus-visible:outline-none ${
                      index > 0 ? "-ml-11" : ""
                    }`}
                  >
                    <div
                      style={shuffleStage === "riffle" ? riffleStyle : undefined}
                      className={`relative h-full w-full overflow-hidden rounded-2xl border ${
                        shuffleStage === "riffle" ? "tarot-split-riffle" : ""
                      } ${
                        isPicked
                          ? "tarot-picked-glow border-[#ECD29E] ring-2 ring-[#D4AF6A]"
                          : "border-[#2E2245] hover:border-[#D4AF6A]/70"
                      }`}
                    >
                      <img
                        src="/tarot/card_back.jpg"
                        alt=""
                        className="h-full w-full select-none object-cover"
                      />
                      {isPicked && (
                        <span className="absolute inset-0 flex items-center justify-center bg-[#0B0712]/50">
                          <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#D4AF6A] text-sm font-bold text-[#0B0712] tabular-nums shadow-md">
                            {pickedOrder + 1}
                          </span>
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </>
  );

  const actionButtons = (
    <div className="flex items-center gap-2.5">
      <button
        type="button"
        disabled={submitting || selectedSlots.length === 0}
        onClick={() => {
          triggerHaptic(10);
          setSelectedSlots([]);
        }}
        className={`inline-flex items-center justify-center gap-1.5 rounded-2xl border border-[#2E2245] bg-[#140E20] px-4 font-medium text-[#B0A2C6] transition hover:text-[#F5F0FA] disabled:opacity-40 ${
          pinActionsToBottom ? "py-3.5 text-sm" : "rounded-xl px-3.5 py-2.5 text-xs"
        }`}
      >
        <RotateCcw className="h-4 w-4" /> เลือกใหม่
      </button>
      <button
        type="button"
        disabled={
          submitting ||
          shuffleStage !== "ready" ||
          selectedSlots.length !== spread.cardCount
        }
        onClick={handleConfirm}
        className={`flex-1 bg-[#D4AF6A] font-semibold text-[#0B0712] transition hover:bg-[#ECD29E] disabled:opacity-45 ${
          pinActionsToBottom
            ? `rounded-2xl py-3.5 text-sm ${
                selectedSlots.length === spread.cardCount
                  ? "shadow-[0_0_24px_rgba(212,175,106,0.45)]"
                  : ""
              }`
            : "rounded-xl py-2.5 text-xs"
        }`}
      >
        {submitting
          ? `กำลังส่งหน้าไพ่ให้${tellerName}...`
          : `เปิดไพ่ให้${tellerShortName}ทำนาย (${selectedSlots.length}/${spread.cardCount})`}
      </button>
    </div>
  );

  if (pinActionsToBottom) {
    return (
      <section className="flex h-full min-h-0 w-full flex-col text-left">
        <div className="flex-1 min-h-0 -mx-4 overflow-y-auto overscroll-y-contain py-3">
          {pickerBody}
        </div>
        <div className="-mx-4 shrink-0 border-t border-[#2E2245] bg-[#0B0712] px-4 pt-3 pb-[max(0.85rem,env(safe-area-inset-bottom))] shadow-[0_-10px_28px_rgba(0,0,0,0.72)]">
          {actionButtons}
        </div>
      </section>
    );
  }

  return (
    <section className="w-full border-y border-[#2E2245] py-5 text-left">
      {pickerBody}
      <div className="mt-3">{actionButtons}</div>
    </section>
  );
}
