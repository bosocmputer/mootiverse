import {
  AlertTriangle,
  ArrowLeft,
  BookOpen,
  Camera,
  Contrast,
  Eye,
  EyeOff,
  Hand,
  ShieldCheck
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { HandSelectCards } from "./HandSelectCards";
import type { PalmScanRequest } from "../hooks/useGeminiLive";
import type {
  InCallPalmResult,
  PalmScanErrorInfo
} from "../hooks/useVoiceRoom";
import {
  LINE_CANVAS_COLORS,
  LINE_LABELS,
  PALM_LINE_GUIDE_ITEMS,
  type PalmResultTab,
  paintPalmCanvas
} from "../lib/palm-canvas";
import { PalmCameraModal } from "./PalmCameraModal";

interface InCallPalmBoardProps {
  scanRequest: PalmScanRequest | null;
  palmResult: InCallPalmResult | null;
  submitting: boolean;
  scanError: PalmScanErrorInfo | null;
  tellerName?: string;
  tellerShortName?: string;
  onSubmitPalm: (file: File, handSide: "right" | "left") => void;
  onCancelScan: () => void;
}

/**
 * In-call palmistry board supporting State A (scan/capture) and State C (interactive glowing lines + single-select card).
 */
export function InCallPalmBoard({
  scanRequest,
  palmResult,
  submitting,
  scanError,
  tellerName = "หมอดูคำออย",
  tellerShortName = "คำออย",
  onSubmitPalm,
  onCancelScan
}: InCallPalmBoardProps) {
  const [handSide, setHandSide] = useState<"right" | "left">(
    scanRequest?.handSide ?? palmResult?.analysis.handSide ?? "right"
  );
  const [cameraModalOpen, setCameraModalOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<PalmResultTab>("overview");
  const [showCreaseMap, setShowCreaseMap] = useState(false);
  const [showLines, setShowLines] = useState(true);
  const [showGuide, setShowGuide] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const loadedImgRef = useRef<HTMLImageElement | null>(null);
  const lastFileRef = useRef<File | null>(null);

  useEffect(() => {
    if (scanRequest?.handSide) {
      setHandSide(scanRequest.handSide);
    }
  }, [scanRequest]);

  useEffect(() => {
    if (palmResult) {
      setActiveTab("overview");
      setShowCreaseMap(false);
      setShowLines(true);
      setShowGuide(false);
    }
  }, [palmResult]);

  const redrawCanvas = useCallback(
    (tab: PalmResultTab, linesVisible: boolean) => {
      const canvas = canvasRef.current;
      const img = loadedImgRef.current;
      if (!canvas || !img || !palmResult) return;
      paintPalmCanvas(canvas, img, palmResult.analysis.lines, tab, {
        hideLines: !linesVisible,
        showCallouts: true
      });
    },
    [palmResult]
  );

  useEffect(() => {
    if (!palmResult || scanRequest) {
      loadedImgRef.current = null;
      return;
    }
    const activePhotoUrl =
      showCreaseMap && palmResult.creaseMapDataUrl
        ? palmResult.creaseMapDataUrl
        : palmResult.photoDataUrl;
    let cancelled = false;
    const img = new Image();
    img.onload = () => {
      if (cancelled) return;
      loadedImgRef.current = img;
      if (canvasRef.current) {
        paintPalmCanvas(
          canvasRef.current,
          img,
          palmResult.analysis.lines,
          activeTab,
          { hideLines: !showLines, showCallouts: true }
        );
      }
    };
    img.src = activePhotoUrl;
    return () => {
      cancelled = true;
    };
    // activeTab and showLines handled in separate effect below
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [palmResult, scanRequest, showCreaseMap]);

  useEffect(() => {
    if (palmResult && !scanRequest) {
      redrawCanvas(activeTab, showLines);
    }
  }, [activeTab, showLines, palmResult, redrawCanvas, scanRequest]);

  const handleFile = (file: File | undefined) => {
    if (!file || submitting) return;
    lastFileRef.current = file;
    onSubmitPalm(file, handSide);
  };

  const openLiveCamera = () => {
    if (submitting) return;
    setCameraModalOpen(true);
  };

  if (scanRequest) {
    /* State A: Full-Focus In-Call Palm Capture (Auto-Scan Only) */
    return (
      <div className="flex flex-1 min-h-0 flex-col justify-between py-2 text-left">

        <div className="space-y-3 overflow-y-auto pb-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Hand className="h-4 w-4 text-[#ECD29E]" />
              <h2 className="font-display text-base font-semibold text-[#F5F0FA]">
                สแกนฝ่ามือให้{tellerShortName}ดู
              </h2>
            </div>
            <button
              type="button"
              disabled={submitting}
              onClick={onCancelScan}
              className="inline-flex items-center gap-1 rounded-xl border border-[#2E2245] bg-[#140E20] px-2.5 py-1 text-[11px] font-medium text-[#B0A2C6] transition hover:border-[#D4AF6A] hover:text-[#ECD29E] disabled:opacity-45"
            >
              <ArrowLeft className="h-3 w-3" />
              กลับไปคุยต่อ
            </button>
          </div>

          {scanRequest.focusTopic && (
            <div className="rounded-xl border border-[#433263] bg-[#140E20] px-3.5 py-2.5 text-xs text-[#D9CFE8]">
              <span className="font-semibold text-[#ECD29E]">
                ประเด็นที่{tellerShortName}จะดูให้:{" "}
              </span>
              {scanRequest.focusTopic}
            </div>
          )}

          {scanError && (
            <div className="rounded-2xl border border-[#D4AF6A]/65 bg-[#1E1530] p-3.5 text-xs">
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#ECD29E]" />
                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-[#F5F0FA]">
                      {scanError.message}
                    </span>
                    <span className="rounded-full bg-[#6EC29C]/15 px-2 py-0.5 text-[10px] font-semibold text-[#6EC29C]">
                      ไม่หลุดสาย · ลองใหม่ได้ทันที
                    </span>
                  </div>
                  {scanError.tip && (
                    <p className="leading-relaxed text-[#D9CFE8]">
                      คำแนะนำ: {scanError.tip}
                    </p>
                  )}
                  {scanError.code === "WRONG_HAND" &&
                    lastFileRef.current &&
                    (scanError.detectedHand === "left" ||
                      scanError.detectedHand === "right") && (
                      <button
                        type="button"
                        disabled={submitting}
                        onClick={() => {
                          const target = scanError.detectedHand!;
                          setHandSide(target);
                          if (lastFileRef.current) {
                            onSubmitPalm(lastFileRef.current, target);
                          }
                        }}
                        className="mt-1 inline-flex items-center gap-1.5 rounded-xl bg-[#D4AF6A] px-3 py-1.5 text-[11px] font-semibold text-[#0B0712] transition hover:bg-[#ECD29E] disabled:opacity-45"
                      >
                        <Hand className="h-3.5 w-3.5" />
                        {scanError.detectedHand === "left"
                          ? "สลับเป็นมือซ้ายแล้ววิเคราะห์ต่อ"
                          : "สลับเป็นมือขวาแล้ววิเคราะห์ต่อ"}
                      </button>
                    )}
                </div>
              </div>
            </div>
          )}

          {/* Giant Visual Hand Selector */}
          <HandSelectCards
            handSide={handSide}
            disabled={submitting}
            onSelect={setHandSide}
          />

          <p className="text-center text-[11px] text-[#B0A2C6]">
            หงายฝ่ามือ กางนิ้วเล็กน้อยในที่แสงสว่าง เห็นตั้งแต่ข้อมือถึงปลายนิ้ว
          </p>

          <div className="flex items-start gap-2 rounded-xl border border-[#6EC29C]/30 bg-[#111C18] px-3 py-2 text-[11px] text-[#D9CFE8]">
            <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#6EC29C]" />
            <span>
              เก็บรูปลายมือแบบลิงก์ส่วนตัวสำหรับสรุป LINE และสมุดบันทึกดวง (ลบอัตโนมัติใน 30 วัน หรือลบเองได้ตลอด)
            </span>
          </div>
        </div>

        {/* Bottom Thumb-Zone Scan Action */}
        <div className="border-t border-[#2E2245] pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          <button
            type="button"
            disabled={submitting}
            onClick={openLiveCamera}
            className="flex w-full items-center justify-center gap-2 rounded-2xl bg-[#D4AF6A] py-3.5 text-sm font-semibold text-[#0B0712] shadow-[0_8px_24px_rgba(212,175,106,0.22)] transition hover:bg-[#ECD29E] disabled:opacity-45"
          >
            <Camera className="h-4 w-4" />
            {handSide === "right" ? "เปิดกล้องสแกนมือขวาเลย" : "เปิดกล้องสแกนมือซ้ายเลย"}
          </button>
        </div>

        <PalmCameraModal
          open={cameraModalOpen}
          handSide={handSide}
          onChangeHandSide={setHandSide}
          onCapture={(file) => handleFile(file)}
          onClose={() => setCameraModalOpen(false)}
        />
      </div>
    );
  }

  if (!palmResult) return null;

  const { analysis } = palmResult;
  const selectedLine =
    activeTab !== "overview"
      ? analysis.lines.find((l) => l.id === activeTab) ?? null
      : null;

  /* State C: Revealed Annotated Palm + Single-Select Concise Card */
  return (
    <section className="space-y-2.5 text-left">
      <div className="overflow-hidden rounded-2xl border border-[#433263] bg-[#140E20] p-2.5">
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
            {palmResult.creaseMapDataUrl && (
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
            className="max-h-[340px] w-full object-contain rounded-xl"
          />
        </div>

        {showGuide && (
          <div className="mt-2 rounded-xl border border-[#2E2245] bg-[#0B0712] p-2">
            <div className="mb-1.5 flex items-center justify-between text-[10px]">
              <span className="font-semibold text-[#ECD29E]">
                ตำแหน่ง 6 เส้นสำคัญ
              </span>
              <span className="text-[#B0A2C6]">ขีดเฉพาะเส้นที่เห็นจริง</span>
            </div>
            <div className="grid grid-cols-1 gap-1 sm:grid-cols-2">
              {PALM_LINE_GUIDE_ITEMS.map((item) => (
                <div
                  key={item.id}
                  className="rounded-lg border border-[#2E2245]/80 bg-[#140E20] px-2 py-1 text-[10px]"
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
                      <span className="ml-auto text-[9px] text-[#B0A2C6]">
                        {item.optionalNote}
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 text-[#B0A2C6]">{item.locationTh}</p>
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="mt-2.5 flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => setActiveTab("overview")}
            className={`rounded-full border px-2.5 py-1 text-[11px] font-medium transition ${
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
                className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-medium transition ${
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
      </div>

      {activeTab === "overview" ? (
        <div className="space-y-2 rounded-2xl border border-[#433263] bg-[#140E20] p-3.5">
          <h3 className="font-display text-sm font-semibold text-[#ECD29E]">
            {analysis.headline}
          </h3>
          <p className="whitespace-pre-wrap text-xs leading-relaxed text-[#F5F0FA]">
            {analysis.overview}
          </p>
          {analysis.caution && analysis.caution.trim().length > 0 && (
            <div className="rounded-xl border border-[#F59E0B]/45 bg-[#261B0A] px-3 py-2 text-xs leading-relaxed text-[#FEF3C7]">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#F59E0B]">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                <span>สิ่งที่ควรระวังช่วงนี้</span>
              </div>
              <p className="mt-1 whitespace-pre-wrap">{analysis.caution}</p>
            </div>
          )}
          {analysis.advice && (
            <div className="rounded-xl border border-[#2E2245] bg-[#0B0712] px-3 py-2 text-xs leading-relaxed text-[#D9CFE8]">
              <span className="font-semibold text-[#ECD29E]">
                คำแนะนำจาก{tellerName}:{" "}
              </span>
              {analysis.advice}
            </div>
          )}
        </div>
      ) : selectedLine ? (
        <div className="rounded-2xl border border-[#433263] bg-[#140E20] p-3.5">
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
              <h3 className="font-display text-sm font-semibold text-[#F5F0FA]">
                {selectedLine.nameTh || LINE_LABELS[selectedLine.id]}
              </h3>
            </div>
            {(!selectedLine.visible || selectedLine.points.length < 2) && (
              <span className="rounded-full bg-[#1E1530] px-2 py-0.5 text-[10px] text-[#B0A2C6]">
                ไม่ปรากฏชัดบนภาพ
              </span>
            )}
          </div>
          <p className="mt-1 text-xs font-medium text-[#ECD29E]">
            {selectedLine.traitSummary}
          </p>
          <p className="mt-1.5 whitespace-pre-wrap text-xs leading-relaxed text-[#F5F0FA]">
            {selectedLine.interpretation}
          </p>
        </div>
      ) : null}
    </section>
  );
}
