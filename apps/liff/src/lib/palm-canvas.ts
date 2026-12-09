export type PalmLineId = "life" | "head" | "heart" | "fate" | "sun" | "mercury";
export type PalmResultTab = "overview" | PalmLineId;

export interface PalmLineResult {
  id: PalmLineId;
  nameTh: string;
  color: string;
  visible: boolean;
  points: Array<[number, number]>;
  traitSummary: string;
  interpretation: string;
}

export interface PalmMountResult {
  nameTh: string;
  summary: string;
}

export interface PalmAnalysisResult {
  handSide: "right" | "left";
  focusTopic?: string;
  headline: string;
  overview: string;
  caution?: string;
  advice: string;
  handSummary: string;
  palmImageUrl?: string | null;
  lines: PalmLineResult[];
  mounts: PalmMountResult[];
}

export const PALM_LINE_ORDER: PalmLineId[] = [
  "life",
  "head",
  "heart",
  "fate",
  "sun",
  "mercury"
];

export const LINE_CANVAS_COLORS: Record<PalmLineId, string> = {
  life: "#34D399",
  head: "#60A5FA",
  heart: "#F87171",
  fate: "#C084FC",
  sun: "#FB923C",
  mercury: "#F472B6"
};

export const LINE_LABELS: Record<PalmLineId, string> = {
  life: "เส้นชีวิต",
  head: "เส้นสมอง",
  heart: "เส้นหัวใจ",
  fate: "เส้นวาสนา",
  sun: "เส้นอาทิตย์",
  mercury: "เส้นพุธ"
};

export const LINE_SHORT_MEANINGS: Record<PalmLineId, string> = {
  life: "พลังชีวิต · สุขภาพ",
  head: "ความคิด · สติปัญญา",
  heart: "ความรัก · จิตใจ",
  fate: "การงาน · โชคชะตา",
  sun: "ชื่อเสียง · โชคลาภ",
  mercury: "ค้าขาย · สื่อสาร"
};

export interface PalmLineGuideItem {
  id: PalmLineId;
  nameTh: string;
  color: string;
  locationTh: string;
  meaningTh: string;
  optionalNote?: string;
}

export const PALM_LINE_GUIDE_ITEMS: PalmLineGuideItem[] = [
  {
    id: "heart",
    nameTh: "เส้นหัวใจ",
    color: LINE_CANVAS_COLORS.heart,
    locationTh: "ใต้โคนนิ้วทั้งสี่ จากขอบก้อยขึ้นทางนิ้วชี้",
    meaningTh: "อารมณ์ ความรัก ความรู้สึก และความสัมพันธ์"
  },
  {
    id: "head",
    nameTh: "เส้นสมอง",
    color: LINE_CANVAS_COLORS.head,
    locationTh: "พาดกลางฝ่ามือจากฝั่งนิ้วโป้งไปทางสันมือฝั่งก้อย",
    meaningTh: "สติปัญญา วิธีคิด การวางแผน และการตัดสินใจ"
  },
  {
    id: "life",
    nameTh: "เส้นชีวิต",
    color: LINE_CANVAS_COLORS.life,
    locationTh: "เริ่มระหว่างโป้ง–ชี้ โค้งล้อมเนินศุกร์ (ฐานนิ้วโป้ง) สู่ข้อมือ",
    meaningTh: "พลังกาย สุขภาพ ภูมิคุ้มกัน และจุดเปลี่ยนชีวิต"
  },
  {
    id: "fate",
    nameTh: "เส้นวาสนา",
    color: LINE_CANVAS_COLORS.fate,
    locationTh: "พาดแนวตั้งจากโคนฝ่ามือขึ้นสู่โคนนิ้วกลาง",
    meaningTh: "โชคชะตา อาชีพ ความก้าวหน้า และความมั่นคง",
    optionalNote: "ไม่ได้มีชัดทุกคน"
  },
  {
    id: "sun",
    nameTh: "เส้นอาทิตย์",
    color: LINE_CANVAS_COLORS.sun,
    locationTh: "พาดแนวตั้งใต้โคนนิ้วนาง",
    meaningTh: "ชื่อเสียง ความสำเร็จ คนสนับสนุน และโชคทรัพย์",
    optionalNote: "ไม่ได้มีชัดทุกคน"
  },
  {
    id: "mercury",
    nameTh: "เส้นพุธ",
    color: LINE_CANVAS_COLORS.mercury,
    locationTh: "พาดเฉียงหรือตั้งขึ้นสู่โคนนิ้วก้อย",
    meaningTh: "การสื่อสาร ไหวพริบ ธุรกิจค้าขาย และการเงินหมุนเวียน",
    optionalNote: "ไม่ได้มีชัดทุกคน"
  }
];

export interface PaintPalmCanvasOptions {
  hideLines?: boolean;
  showCallouts?: boolean;
}

const FONT_CALLOUT = '"Anuphan", "Noto Sans Thai", system-ui, -apple-system, sans-serif';

/**
 * Draws a crisp ref-style hairline Bezier palm line curve onto a 2D canvas
 * using 0..1000 normalized points inside the palm sub-rect (offsetX, width, height).
 */
export function drawSmoothPalmLine(
  ctx: CanvasRenderingContext2D,
  pts: Array<[number, number]>,
  width: number,
  height: number,
  color: string,
  emphasized: boolean,
  dimmed: boolean,
  offsetX = 0
): void {
  if (pts.length < 2) return;

  const coords = pts.map(([nx, ny]) => ({
    x: offsetX + (Math.max(0, Math.min(1000, nx)) / 1000) * width,
    y: (Math.max(0, Math.min(1000, ny)) / 1000) * height
  }));

  const tracePath = () => {
    ctx.beginPath();
    ctx.moveTo(coords[0]!.x, coords[0]!.y);
    if (coords.length === 2) {
      ctx.lineTo(coords[1]!.x, coords[1]!.y);
      return;
    }
    for (let i = 1; i < coords.length - 1; i += 1) {
      const curr = coords[i]!;
      const next = coords[i + 1]!;
      const midX = (curr.x + next.x) / 2;
      const midY = (curr.y + next.y) / 2;
      ctx.quadraticCurveTo(curr.x, curr.y, midX, midY);
    }
    const last = coords[coords.length - 1]!;
    ctx.lineTo(last.x, last.y);
  };

  const scaleFactor = Math.max(0.85, Math.min(width, height) / 520);

  ctx.save();
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  // Layer 0: Subtle dark contrast casing so hairline reads crisply without hiding real palm creases
  ctx.globalAlpha = dimmed ? 0.1 : 0.55;
  ctx.strokeStyle = "#0B0712";
  ctx.shadowColor = "rgba(11, 7, 18, 0.72)";
  ctx.shadowBlur = 2 * scaleFactor;
  ctx.lineWidth = (emphasized ? 3.4 : 2.2) * scaleFactor;
  tracePath();
  ctx.stroke();

  // Layer 1: Ref-style crisp hairline colored line (glow only on active highlight)
  ctx.globalAlpha = dimmed ? 0.2 : 0.94;
  ctx.strokeStyle = color;
  ctx.shadowColor = emphasized ? color : "transparent";
  ctx.shadowBlur = emphasized ? 7 * scaleFactor : 0;
  ctx.lineWidth = (emphasized ? 2.4 : 1.55) * scaleFactor;
  tracePath();
  ctx.stroke();

  // Delicate endpoint dots matching reference diagram aesthetic
  if (!dimmed) {
    ctx.shadowBlur = 0;
    const start = coords[0]!;
    const end = coords[coords.length - 1]!;
    const outerR = (emphasized ? 4.2 : 3.2) * scaleFactor;
    const innerR = (emphasized ? 2.8 : 2.1) * scaleFactor;
    for (const node of [start, end]) {
      ctx.beginPath();
      ctx.arc(node.x, node.y, outerR, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(11, 7, 18, 0.85)";
      ctx.globalAlpha = 0.9;
      ctx.fill();

      ctx.beginPath();
      ctx.arc(node.x, node.y, innerR, 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.globalAlpha = 0.98;
      ctx.fill();
    }
  }
  ctx.restore();
}

/**
 * Applies a soft Velvet Midnight Plum studio vignette around the palm image
 * so the hand blends cleanly without harsh edge lines.
 */
export function paintSoftStudioVignette(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  offsetX = 0
): void {
  ctx.save();
  const minDim = Math.min(w, h);
  const maxDim = Math.max(w, h);
  const cx = offsetX + w * 0.5;
  const cy = h * 0.5;
  const vig = ctx.createRadialGradient(cx, cy, minDim * 0.36, cx, cy, maxDim * 0.72);
  vig.addColorStop(0, "rgba(11, 7, 18, 0.04)");
  vig.addColorStop(0.7, "rgba(11, 7, 18, 0.16)");
  vig.addColorStop(1, "rgba(11, 7, 18, 0.72)");
  ctx.fillStyle = vig;
  ctx.fillRect(offsetX, 0, w, h);

  // Smooth horizontal edge feather gradients into dark studio gutters
  const featherW = Math.max(12, Math.round(w * 0.11));
  const leftGrad = ctx.createLinearGradient(offsetX, 0, offsetX + featherW, 0);
  leftGrad.addColorStop(0, "rgba(11, 7, 18, 1)");
  leftGrad.addColorStop(0.55, "rgba(11, 7, 18, 0.38)");
  leftGrad.addColorStop(1, "rgba(11, 7, 18, 0)");
  ctx.fillStyle = leftGrad;
  ctx.fillRect(offsetX, 0, featherW, h);

  const rightGrad = ctx.createLinearGradient(
    offsetX + w,
    0,
    offsetX + w - featherW,
    0
  );
  rightGrad.addColorStop(0, "rgba(11, 7, 18, 1)");
  rightGrad.addColorStop(0.55, "rgba(11, 7, 18, 0.38)");
  rightGrad.addColorStop(1, "rgba(11, 7, 18, 0)");
  ctx.fillStyle = rightGrad;
  ctx.fillRect(offsetX + w - featherW, 0, featherW, h);
  ctx.restore();
}

interface CalloutCandidate {
  line: PalmLineResult;
  side: "left" | "right";
  anchorX: number;
  anchorY: number;
  preferredY: number;
  labelY: number;
  color: string;
}

/**
 * Resolves whether the thumb sits on the right side of the canvas using
 * geometric orientation of primary palm lines (handedness-invariant).
 */
function inferThumbOnRightSide(lines: PalmLineResult[]): boolean {
  const byId = new Map(lines.map((l) => [l.id, l]));
  const head = byId.get("head");
  if (head?.visible && head.points.length >= 2) {
    const startX = head.points[0]![0];
    const endX = head.points[head.points.length - 1]![0];
    if (Math.abs(startX - endX) > 35) {
      // Head line starts near thumb-index web and travels toward ulnar edge
      return startX > endX;
    }
  }
  const heart = byId.get("heart");
  if (heart?.visible && heart.points.length >= 2) {
    const startX = heart.points[0]![0];
    const endX = heart.points[heart.points.length - 1]![0];
    if (Math.abs(startX - endX) > 35) {
      // Heart line starts at ulnar edge and travels toward index side
      return endX > startX;
    }
  }
  const life = byId.get("life");
  if (life?.visible && life.points.length >= 2) {
    const mid = life.points[Math.floor(life.points.length / 2)]!;
    return mid[0] >= 500;
  }
  return true;
}

function getLineCalloutAnchor(
  line: PalmLineResult,
  offsetX: number,
  palmW: number,
  palmH: number
): { x: number; y: number } {
  const pts = line.points;
  const lastIdx = pts.length - 1;
  let pickIndex = 0;

  if (line.id === "heart") {
    pickIndex = Math.max(0, Math.min(lastIdx, Math.round(lastIdx * 0.88)));
  } else if (line.id === "head") {
    pickIndex = Math.max(0, Math.min(lastIdx, Math.round(lastIdx * 0.14)));
  } else if (line.id === "life") {
    pickIndex = Math.max(0, Math.min(lastIdx, Math.round(lastIdx * 0.62)));
  } else if (line.id === "fate" || line.id === "sun") {
    // Pick near the uppermost end (lower y in image coordinates) so leader angles out cleanly
    const startsHigher = pts[0]![1] <= pts[lastIdx]![1];
    const ratio = startsHigher
      ? line.id === "fate"
        ? 0.08
        : 0.18
      : line.id === "fate"
        ? 0.92
        : 0.82;
    pickIndex = Math.max(0, Math.min(lastIdx, Math.round(lastIdx * ratio)));
  } else {
    pickIndex = Math.max(0, Math.min(lastIdx, Math.round(lastIdx * 0.5)));
  }

  const pt = pts[pickIndex] ?? pts[0]!;
  return {
    x: offsetX + (Math.max(0, Math.min(1000, pt[0])) / 1000) * palmW,
    y: (Math.max(0, Math.min(1000, pt[1])) / 1000) * palmH
  };
}

const CALLOUT_PREFERRED_Y_RATIO: Record<PalmLineId, number> = {
  heart: 0.2,
  head: 0.46,
  life: 0.72,
  fate: 0.19,
  sun: 0.46,
  mercury: 0.72
};

function resolveVerticalCollisions(
  items: CalloutCandidate[],
  minY: number,
  maxY: number,
  minSpacing: number
): void {
  if (items.length === 0) return;
  items.sort((a, b) => a.preferredY - b.preferredY);
  items.forEach((item) => {
    item.labelY = Math.max(minY, Math.min(maxY, item.preferredY));
  });
  if (items.length === 1) return;

  // Forward pass: push overlapping lower labels down
  for (let i = 1; i < items.length; i += 1) {
    const prev = items[i - 1]!;
    const curr = items[i]!;
    if (curr.labelY - prev.labelY < minSpacing) {
      curr.labelY = prev.labelY + minSpacing;
    }
  }

  // Clamp bottom and pull overlapping upper labels up
  const last = items[items.length - 1]!;
  if (last.labelY > maxY) {
    last.labelY = maxY;
    for (let i = items.length - 2; i >= 0; i -= 1) {
      const next = items[i + 1]!;
      const curr = items[i]!;
      if (next.labelY - curr.labelY < minSpacing) {
        curr.labelY = next.labelY - minSpacing;
      }
    }
  }
  if (items[0]!.labelY < minY) {
    items[0]!.labelY = minY;
  }
}

function drawCalloutDiagramLabels(
  ctx: CanvasRenderingContext2D,
  visibleLines: PalmLineResult[],
  activeTab: PalmResultTab,
  gutterW: number,
  palmW: number,
  totalW: number,
  totalH: number
): void {
  if (visibleLines.length === 0) return;

  const thumbIsRight = inferThumbOnRightSide(visibleLines);
  const thumbSide: "left" | "right" = thumbIsRight ? "right" : "left";
  const pinkySide: "left" | "right" = thumbIsRight ? "left" : "right";

  const leftItems: CalloutCandidate[] = [];
  const rightItems: CalloutCandidate[] = [];

  for (const line of visibleLines) {
    const anchor = getLineCalloutAnchor(line, gutterW, palmW, totalH);
    const color = LINE_CANVAS_COLORS[line.id] || line.color || "#ECD29E";
    const side: "left" | "right" =
      line.id === "life" || line.id === "head" || line.id === "heart"
        ? thumbSide
        : pinkySide;
    const prefRatio = CALLOUT_PREFERRED_Y_RATIO[line.id] ?? 0.5;
    const candidate: CalloutCandidate = {
      line,
      side,
      anchorX: anchor.x,
      anchorY: anchor.y,
      preferredY: totalH * prefRatio,
      labelY: totalH * prefRatio,
      color
    };
    if (side === "left") leftItems.push(candidate);
    else rightItems.push(candidate);
  }

  const scale = Math.max(0.75, Math.min(palmW, totalH) / 520);
  const baseTitlePx = Math.max(18, Math.round(23 * scale));
  const baseSubPx = Math.max(12, Math.round(14.5 * scale));
  const minSpacing = Math.max(
    54,
    Math.round((baseTitlePx + baseSubPx + 22) * 1.08)
  );
  const minY = Math.max(36, totalH * 0.12);
  const maxY = Math.min(totalH - 36, totalH * 0.88);

  resolveVerticalCollisions(leftItems, minY, maxY, minSpacing);
  resolveVerticalCollisions(rightItems, minY, maxY, minSpacing);

  const outerPad = Math.max(10, Math.round(gutterW * 0.06));
  const labelInnerInset = Math.max(14, Math.round(gutterW * 0.14));
  const maxLabelW = Math.max(82, gutterW - outerPad - labelInnerInset);

  const renderItem = (item: CalloutCandidate) => {
    const isActive = activeTab === item.line.id;
    const isDimmed = activeTab !== "overview" && !isActive;

    const title = LINE_LABELS[item.line.id] || item.line.nameTh;
    const sub = LINE_SHORT_MEANINGS[item.line.id] || "";

    let titlePx = isActive ? Math.round(baseTitlePx * 1.08) : baseTitlePx;
    ctx.font = `700 ${titlePx}px ${FONT_CALLOUT}`;
    while (titlePx > 12 && ctx.measureText(title).width > maxLabelW) {
      titlePx -= 1;
      ctx.font = `700 ${titlePx}px ${FONT_CALLOUT}`;
    }

    let subPx = baseSubPx;
    ctx.font = `500 ${subPx}px ${FONT_CALLOUT}`;
    while (subPx > 10 && sub && ctx.measureText(sub).width > maxLabelW) {
      subPx -= 1;
      ctx.font = `500 ${subPx}px ${FONT_CALLOUT}`;
    }

    const labelEdgeX =
      item.side === "left"
        ? gutterW - labelInnerInset
        : totalW - gutterW + labelInnerInset;
    const lineEndX =
      item.side === "left"
        ? labelEdgeX + Math.max(7, Math.round(7 * scale))
        : labelEdgeX - Math.max(7, Math.round(7 * scale));

    ctx.save();
    ctx.globalAlpha = isDimmed ? 0.22 : 1;

    // 1. Dotted leader line from palm anchor out to label anchor
    ctx.beginPath();
    ctx.setLineDash([3 * scale, 4 * scale]);
    ctx.lineWidth = (isActive ? 2.0 : 1.4) * scale;
    ctx.strokeStyle = item.color;
    ctx.moveTo(item.anchorX, item.anchorY);
    ctx.lineTo(lineEndX, item.labelY);
    ctx.stroke();
    ctx.setLineDash([]);

    // 2. Anchor dot on palm line + tiny dot near label
    const dotR = (isActive ? 4.6 : 3.5) * scale;
    ctx.beginPath();
    ctx.arc(item.anchorX, item.anchorY, dotR + 1.3 * scale, 0, Math.PI * 2);
    ctx.fillStyle = "#0B0712";
    ctx.fill();
    ctx.beginPath();
    ctx.arc(item.anchorX, item.anchorY, dotR, 0, Math.PI * 2);
    ctx.fillStyle = item.color;
    ctx.fill();

    ctx.beginPath();
    ctx.arc(lineEndX, item.labelY, 2.5 * scale, 0, Math.PI * 2);
    ctx.fillStyle = item.color;
    ctx.fill();

    // 3. Thai label + 2-word meaning in dark side gutter
    ctx.textAlign = item.side === "left" ? "right" : "left";
    ctx.textBaseline = "middle";
    const textY = sub ? item.labelY - Math.round(subPx * 0.5) : item.labelY;

    ctx.font = `700 ${titlePx}px ${FONT_CALLOUT}`;
    ctx.fillStyle = item.color;
    ctx.fillText(title, labelEdgeX, textY);

    if (sub) {
      ctx.font = `500 ${subPx}px ${FONT_CALLOUT}`;
      ctx.fillStyle = isActive ? "#F5F0FA" : "#D9CFE8";
      ctx.fillText(sub, labelEdgeX, textY + Math.round(titlePx * 0.96));
    }

    ctx.restore();
  };

  for (const item of leftItems) renderItem(item);
  for (const item of rightItems) renderItem(item);
}

/**
 * Renders the captured palm photo in dark studio style with crisp hairline
 * Bezier curves and ref-style dotted leader lines + Thai callouts on side margins.
 */
export function paintPalmCanvas(
  canvas: HTMLCanvasElement,
  img: HTMLImageElement | HTMLCanvasElement,
  lines: PalmLineResult[],
  activeTab: PalmResultTab,
  options: PaintPalmCanvasOptions = {}
): void {
  const imgW =
    img instanceof HTMLImageElement ? img.naturalWidth || img.width : img.width;
  const imgH =
    img instanceof HTMLImageElement ? img.naturalHeight || img.height : img.height;
  if (!imgW || !imgH) return;

  const showCallouts = options.showCallouts !== false;
  const hideLines = Boolean(options.hideLines);
  const gutterW = showCallouts ? Math.max(144, Math.round(imgW * 0.38)) : 0;
  const totalW = imgW + gutterW * 2;
  const totalH = imgH;

  canvas.width = totalW;
  canvas.height = totalH;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  ctx.clearRect(0, 0, totalW, totalH);
  ctx.fillStyle = "#0B0712";
  ctx.fillRect(0, 0, totalW, totalH);

  ctx.drawImage(img, gutterW, 0, imgW, imgH);
  paintSoftStudioVignette(ctx, imgW, imgH, gutterW);

  if (hideLines) {
    return;
  }

  const visibleLines = lines.filter(
    (l) => l.visible && Array.isArray(l.points) && l.points.length >= 2
  );
  const ordered =
    activeTab === "overview"
      ? visibleLines
      : [
          ...visibleLines.filter((l) => l.id !== activeTab),
          ...visibleLines.filter((l) => l.id === activeTab)
        ];

  for (const line of ordered) {
    const color = LINE_CANVAS_COLORS[line.id] || line.color || "#ECD29E";
    const isActive = activeTab === line.id;
    const isDimmed = activeTab !== "overview" && !isActive;
    drawSmoothPalmLine(
      ctx,
      line.points,
      imgW,
      imgH,
      color,
      isActive,
      isDimmed,
      gutterW
    );
  }

  if (showCallouts) {
    drawCalloutDiagramLabels(
      ctx,
      ordered,
      activeTab,
      gutterW,
      imgW,
      totalW,
      totalH
    );
  }
}

export interface AnnotatedPalmArtifact {
  dataUrl: string;
  blob: Blob;
}

/**
 * Loads a dataUrl into an HTMLImageElement and exports a compact JPEG dataUrl + Blob
 * with ref-style hairline curves and Thai callouts matching what the user sees.
 */
export function renderAnnotatedPalmArtifact(
  photoDataUrl: string,
  lines: PalmLineResult[],
  options: { maxPalmDim?: number; quality?: number } = {}
): Promise<AnnotatedPalmArtifact | null> {
  const maxPalmDim = options.maxPalmDim ?? 560;
  const quality = options.quality ?? 0.85;

  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        const natW = img.naturalWidth || img.width;
        const natH = img.naturalHeight || img.height;
        if (!natW || !natH) {
          resolve(null);
          return;
        }
        const scale = Math.min(1, maxPalmDim / Math.max(natW, natH));
        const palmW = Math.max(1, Math.round(natW * scale));
        const palmH = Math.max(1, Math.round(natH * scale));

        const palmCanvas = document.createElement("canvas");
        palmCanvas.width = palmW;
        palmCanvas.height = palmH;
        const palmCtx = palmCanvas.getContext("2d");
        if (!palmCtx) {
          resolve(null);
          return;
        }
        palmCtx.drawImage(img, 0, 0, palmW, palmH);

        const exportCanvas = document.createElement("canvas");
        paintPalmCanvas(exportCanvas, palmCanvas, lines, "overview", {
          showCallouts: true
        });
        const dataUrl = exportCanvas.toDataURL("image/jpeg", quality);
        exportCanvas.toBlob(
          (blob) => {
            if (!blob) {
              resolve(null);
              return;
            }
            resolve({ dataUrl, blob });
          },
          "image/jpeg",
          quality
        );
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = photoDataUrl;
  });
}

/**
 * Loads a dataUrl into an HTMLImageElement and exports a JPEG dataUrl
 * with ref-style hairline curves and Thai callouts.
 */
export async function renderAnnotatedPalmDataUrl(
  photoDataUrl: string,
  lines: PalmLineResult[]
): Promise<string | null> {
  const artifact = await renderAnnotatedPalmArtifact(photoDataUrl, lines);
  return artifact?.dataUrl ?? null;
}
