export interface ShareDailyColors {
  work: string;
  workHex: string;
  money: string;
  moneyHex: string;
  love: string;
  loveHex: string;
  avoid: string;
  avoidHex: string;
}

export interface ShareReadingCardItem {
  nameTh?: string;
  nameEn?: string;
  orientation?: "upright" | "reversed";
  orientationLabel?: string;
  imageFilename?: string;
}

export interface SharePalmLineItem {
  id: "life" | "head" | "heart" | "fate" | "sun" | "mercury";
  nameTh: string;
  color: string;
  visible?: boolean;
  traitSummary: string;
}

export type ShareCardData =
  | {
      kind: "daily";
      formattedDateTh: string;
      nickname?: string | null;
      zodiacTh?: string | null;
      cardName: string;
      orientation: "upright" | "reversed";
      orientationLabel: string;
      imageFilename: string;
      dailyMessage: string;
      dailyCaution?: string | null;
      luckyTip: string;
      luckyColorsTitle: string;
      luckyColors: ShareDailyColors;
      tellerName?: string;
      tellerAvatarUrl?: string;
    }
  | {
      kind: "reading";
      formattedDateTh: string;
      spreadName?: string | null;
      headline: string;
      overview: string;
      advice?: string | null;
      cards: ShareReadingCardItem[];
      tellerName?: string;
      tellerAvatarUrl?: string;
    }
  | {
      kind: "palm";
      formattedDateTh: string;
      handSideLabel: string;
      focusTopic?: string | null;
      headline: string;
      overview: string;
      caution?: string | null;
      advice?: string | null;
      annotatedPalmDataUrl?: string | null;
      lines: SharePalmLineItem[];
      tellerName?: string;
      tellerAvatarUrl?: string;
    }
  | {
      kind: "journey";
      formattedPeriodTh: string;
      nickname?: string | null;
      astrologyLabel?: string | null;
      buddhaPostureTh?: string | null;
      totalReadings: number;
      accuracyHits: number;
      accuracyChecked: number;
      topThemes: string[];
      latestPalmHeadline?: string | null;
      latestTarotHeadline?: string | null;
      styleLabel?: string | null;
      blessingText: string;
      tellerName?: string;
      tellerAvatarUrl?: string;
    };

const CANVAS_W = 1080;
const CANVAS_H = 1920;

const FONT_DISPLAY = '"Maitree", "Anuphan", serif';
const FONT_SANS = '"Anuphan", system-ui, -apple-system, sans-serif';

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function segmentWords(text: string): string[] {
  const clean = text.replace(/\s+/g, " ").trim();
  if (!clean) return [];
  try {
    const SegmenterCtor = (
      Intl as unknown as {
        Segmenter?: new (
          locale: string,
          opts: { granularity: "word" | "grapheme" }
        ) => { segment(input: string): Iterable<{ segment: string }> };
      }
    ).Segmenter;
    if (SegmenterCtor) {
      const seg = new SegmenterCtor("th", { granularity: "word" });
      return Array.from(seg.segment(clean), (s) => s.segment);
    }
  } catch {
    // Fallback below
  }
  return Array.from(clean);
}

function wrapThaiText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number
): string[] {
  const tokens = segmentWords(text);
  if (tokens.length === 0) return [];

  const lines: string[] = [];
  let current = "";

  for (const token of tokens) {
    const candidate = current + token;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      if (current.trim().length > 0) {
        lines.push(current.trimEnd());
        current = token.trimStart();
        if (lines.length >= maxLines) break;
      } else {
        // Single long token exceeds maxWidth: split by characters
        let chunk = "";
        for (const ch of Array.from(token)) {
          if (ctx.measureText(chunk + ch).width <= maxWidth) {
            chunk += ch;
          } else {
            if (chunk) lines.push(chunk);
            chunk = ch;
            if (lines.length >= maxLines) break;
          }
        }
        current = lines.length >= maxLines ? "" : chunk;
        if (lines.length >= maxLines) break;
      }
    }
  }

  if (current.trim().length > 0 && lines.length < maxLines) {
    lines.push(current.trim());
  }

  // Add ellipsis if clipped
  if (lines.length === maxLines && tokens.join("") !== lines.join("")) {
    const last = lines[maxLines - 1] ?? "";
    let trimmed = last;
    while (trimmed.length > 1 && ctx.measureText(`${trimmed}…`).width > maxWidth) {
      trimmed = trimmed.slice(0, -1);
    }
    lines[maxLines - 1] = `${trimmed}…`;
  }

  return lines;
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function drawTarotCardFrame(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement | null,
  x: number,
  y: number,
  w: number,
  h: number,
  reversed: boolean,
  fallbackTitle: string
): void {
  ctx.save();
  drawRoundedRectPath(ctx, x, y, w, h, 22);
  ctx.fillStyle = "#140E20";
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = reversed ? "rgba(224, 122, 133, 0.7)" : "rgba(212, 175, 106, 0.78)";
  ctx.stroke();

  const inset = 6;
  drawRoundedRectPath(ctx, x + inset, y + inset, w - inset * 2, h - inset * 2, 16);
  ctx.clip();

  if (img) {
    const innerW = w - inset * 2;
    const innerH = h - inset * 2;
    const cx = x + inset + innerW / 2;
    const cy = y + inset + innerH / 2;
    if (reversed) {
      ctx.translate(cx, cy);
      ctx.rotate(Math.PI);
      ctx.drawImage(img, -innerW / 2, -innerH / 2, innerW, innerH);
    } else {
      ctx.drawImage(img, x + inset, y + inset, innerW, innerH);
    }
  } else {
    ctx.fillStyle = "#1E1530";
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = "#ECD29E";
    ctx.font = `600 28px ${FONT_SANS}`;
    ctx.textAlign = "center";
    ctx.fillText(fallbackTitle.slice(0, 20), x + w / 2, y + h / 2);
  }
  ctx.restore();
}

function drawMultilineText(
  ctx: CanvasRenderingContext2D,
  lines: string[],
  x: number,
  startY: number,
  lineHeight: number,
  align: CanvasTextAlign = "left"
): number {
  ctx.textAlign = align;
  let y = startY;
  for (const line of lines) {
    ctx.fillText(line, x, y);
    y += lineHeight;
  }
  return y;
}

function shortCardTitle(nameTh?: string, nameEn?: string): string {
  const th = (nameTh ?? "").trim();
  if (th) {
    const stripped = th.replace(/\s*\([^)]*\)\s*/g, " ").trim();
    return stripped || th;
  }
  return (nameEn ?? "").trim() || "ไพ่ทาโร่";
}

/**
 * Renders a crisp 1080x1920 (9:16) Velvet Midnight Plum PNG card suitable for IG Story / LINE sharing.
 */
export async function renderShareCardPng(
  data: ShareCardData
): Promise<{ dataUrl: string; blob: Blob }> {
  const canvas = document.createElement("canvas");
  canvas.width = CANVAS_W;
  canvas.height = CANVAS_H;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("เบราว์เซอร์ไม่รองรับการสร้างภาพการ์ด");
  }

  // Determine showcase cards (up to 5 individually, or 3 highlights for 6+ spreads)
  const totalCardCount = data.kind === "reading" ? data.cards.length : 0;
  const readingShowcaseCards =
    data.kind === "reading"
      ? totalCardCount > 5
        ? [data.cards[0]!, data.cards[1]!, data.cards[totalCardCount - 1]!]
        : data.cards.slice(0, 5)
      : [];

  const tellerName =
    data.tellerName?.trim() ||
    (data.kind === "daily" || data.kind === "journey"
      ? "Mootiverse · จักรวาลแห่งโชคชะตา"
      : "หมอดูคำออย");
  const tellerAvatar =
    data.tellerAvatarUrl?.trim() ||
    (data.kind === "daily" || data.kind === "journey"
      ? "/images/mootiverse-mark.png?v=2"
      : "/images/mordoo_khamoi.jpg");

  if (typeof document !== "undefined" && document.fonts?.ready) {
    await document.fonts.ready.catch(() => {});
  }

  // Load images concurrently
  const cardFiles =
    data.kind === "daily"
      ? [data.imageFilename]
      : data.kind === "reading"
        ? readingShowcaseCards.map((c) => c.imageFilename ?? "")
        : [];

  const [avatarImg, brandMarkImg, palmImg, ...cardImgs] = await Promise.all([
    loadImage(tellerAvatar),
    loadImage("/images/mootiverse-mark.png?v=2"),
    data.kind === "palm" && data.annotatedPalmDataUrl
      ? loadImage(data.annotatedPalmDataUrl)
      : Promise.resolve(null),
    ...cardFiles.map((f) => (f ? loadImage(`/tarot/${encodeURIComponent(f)}`) : Promise.resolve(null)))
  ]);

  // 1. Background gradient (Velvet Midnight Plum)
  const bgGrad = ctx.createLinearGradient(0, 0, 0, CANVAS_H);
  bgGrad.addColorStop(0, "#0B0712");
  bgGrad.addColorStop(0.5, "#150E24");
  bgGrad.addColorStop(1, "#0B0712");
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

  // Radial champagne glow
  const glow = ctx.createRadialGradient(CANVAS_W / 2, 560, 40, CANVAS_W / 2, 560, 520);
  glow.addColorStop(0, "rgba(212, 175, 106, 0.20)");
  glow.addColorStop(0.55, "rgba(184, 163, 227, 0.08)");
  glow.addColorStop(1, "rgba(11, 7, 18, 0)");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

  // Subtle gold outer frame
  ctx.save();
  drawRoundedRectPath(ctx, 42, 42, CANVAS_W - 84, CANVAS_H - 84, 38);
  ctx.lineWidth = 2;
  ctx.strokeStyle = "rgba(212, 175, 106, 0.35)";
  ctx.stroke();
  ctx.restore();

  // Top Header Badge & Title
  ctx.textBaseline = "alphabetic";
  ctx.textAlign = "center";
  ctx.fillStyle = "#D4AF6A";
  ctx.font = `600 28px ${FONT_SANS}`;
  ctx.fillText(
    data.kind === "daily"
      ? "ไพ่พลังใจ & สีเสื้อมงคล"
      : data.kind === "journey"
        ? "เส้นทางดวงชะตาของคุณ (Destiny Journey)"
        : data.kind === "palm"
          ? `บันทึกวิเคราะห์ลายมือจาก${tellerName}`
          : `บันทึกคำทำนายจาก${tellerName}`,
    CANVAS_W / 2,
    132
  );

  ctx.fillStyle = "#B0A2C6";
  ctx.font = `400 26px ${FONT_SANS}`;
  const subtitleText =
    data.kind === "daily"
      ? [
          data.formattedDateTh,
          data.nickname?.trim() ? `คุณ${data.nickname.trim()}` : null,
          data.zodiacTh?.trim() || null
        ]
          .filter(Boolean)
          .join(" · ")
      : data.kind === "journey"
        ? [
            data.formattedPeriodTh,
            data.nickname?.trim() ? `คุณ${data.nickname.trim()}` : null,
            data.astrologyLabel?.trim() || null
          ]
            .filter(Boolean)
            .join(" · ")
        : data.kind === "palm"
          ? [
              data.formattedDateTh,
              data.handSideLabel,
              data.focusTopic?.trim() || null
            ]
              .filter(Boolean)
              .join(" · ")
          : [data.formattedDateTh, data.spreadName?.trim() || null]
              .filter(Boolean)
              .join(" · ");
  ctx.fillText(subtitleText, CANVAS_W / 2, 182);

  if (data.kind === "journey") {
    const boxX = 84;
    const boxW = CANVAS_W - 168;
    let curY = 236;

    // 1. Identity Hero Box
    drawRoundedRectPath(ctx, boxX, curY, boxW, 250, 28);
    ctx.fillStyle = "#140E20";
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = "rgba(212, 175, 106, 0.45)";
    ctx.stroke();

    ctx.textAlign = "center";
    ctx.fillStyle = "#F5F0FA";
    ctx.font = `700 44px ${FONT_DISPLAY}`;
    const heroTitle = data.nickname?.trim()
      ? `คุณ${data.nickname.trim()}`
      : "ลูกดวงคนพิเศษของ Mootiverse";
    ctx.fillText(heroTitle, CANVAS_W / 2, curY + 84);

    ctx.fillStyle = "#ECD29E";
    ctx.font = `500 28px ${FONT_SANS}`;
    const identitySub = [
      data.astrologyLabel?.trim() || null,
      data.buddhaPostureTh?.trim() ? `พระประจำวัน: ${data.buddhaPostureTh.trim()}` : null
    ]
      .filter(Boolean)
      .join(" · ");
    if (identitySub) {
      ctx.fillText(identitySub.slice(0, 48), CANVAS_W / 2, curY + 140);
    }

    const statLine = [
      `ดูดวงสะสม ${data.totalReadings} ครั้ง`,
      data.accuracyChecked > 0
        ? `ผลตรง/ใกล้เคียง ${data.accuracyHits}/${data.accuracyChecked} ข้อ`
        : data.styleLabel?.trim() || "บันทึกความจำเฉพาะบุคคล"
    ].join("  •  ");
    ctx.fillStyle = "#D9CFE8";
    ctx.font = `500 26px ${FONT_SANS}`;
    ctx.fillText(statLine, CANVAS_W / 2, curY + 202);
    curY += 280;

    // 2. Cross-Discipline Highlights Box
    const palmText = data.latestPalmHeadline?.trim() || "ยังไม่เคยสแกนลายมือ (รอให้หมอดูคำออยช่วยดู)";
    const tarotText = data.latestTarotHeadline?.trim() || "ยังไม่เคยเปิดไพ่ทาโรต์กับเซีย (Seer)";
    ctx.font = `400 29px ${FONT_SANS}`;
    const palmWrapped = wrapThaiText(ctx, `ลายมือ: ${palmText}`, boxW - 80, 2);
    const tarotWrapped = wrapThaiText(ctx, `ไพ่ทาโรต์: ${tarotText}`, boxW - 80, 2);
    const crossH = 98 + (palmWrapped.length + tarotWrapped.length) * 44 + 26;

    drawRoundedRectPath(ctx, boxX, curY, boxW, crossH, 26);
    ctx.fillStyle = "#1E1530";
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = "#433263";
    ctx.stroke();

    ctx.textAlign = "left";
    ctx.fillStyle = "#ECD29E";
    ctx.font = `600 27px ${FONT_SANS}`;
    ctx.fillText("พลังเชื่อมโยงข้ามศาสตร์ (ลายมือ × ไพ่ทาโรต์)", boxX + 40, curY + 52);

    ctx.fillStyle = "#F5F0FA";
    ctx.font = `400 29px ${FONT_SANS}`;
    drawMultilineText(ctx, palmWrapped, boxX + 40, curY + 102, 44, "left");
    drawMultilineText(
      ctx,
      tarotWrapped,
      boxX + 40,
      curY + 102 + palmWrapped.length * 44 + 8,
      44,
      "left"
    );
    curY += crossH + 26;

    // 3. Life Themes Box
    const themes =
      data.topThemes.length > 0
        ? data.topThemes.slice(0, 3)
        : ["ตั้งใจสร้างความมั่นคงและดูแลคนสำคัญในชีวิต"];
    const themeLines: string[] = [];
    ctx.font = `400 29px ${FONT_SANS}`;
    for (const theme of themes) {
      const wrapped = wrapThaiText(ctx, `• ${theme}`, boxW - 80, 2);
      themeLines.push(...wrapped);
    }
    const clampedThemes = themeLines.slice(0, 6);
    const themesH = 96 + Math.max(1, clampedThemes.length) * 44 + 24;

    drawRoundedRectPath(ctx, boxX, curY, boxW, themesH, 26);
    ctx.fillStyle = "#140E20";
    ctx.fill();
    ctx.strokeStyle = "#433263";
    ctx.stroke();

    ctx.textAlign = "left";
    ctx.fillStyle = "#D4AF6A";
    ctx.font = `600 27px ${FONT_SANS}`;
    ctx.fillText("เรื่องราวและบทชีวิตที่คุณกำลังโฟกัส", boxX + 40, curY + 52);
    ctx.fillStyle = "#D9CFE8";
    ctx.font = `400 29px ${FONT_SANS}`;
    drawMultilineText(ctx, clampedThemes, boxX + 40, curY + 102, 44, "left");
    curY += themesH + 26;

    // 4. Blessing Box (bounded safely above footerY=1664)
    const availBlessingH = Math.max(160, 1626 - curY);
    ctx.font = `400 31px ${FONT_SANS}`;
    const maxBlessLines = Math.max(2, Math.min(5, Math.floor((availBlessingH - 110) / 46)));
    const blessLines = wrapThaiText(ctx, data.blessingText, boxW - 80, maxBlessLines);
    const blessH = Math.min(availBlessingH, 96 + Math.max(1, blessLines.length) * 46 + 26);

    drawRoundedRectPath(ctx, boxX, curY, boxW, blessH, 26);
    ctx.fillStyle = "#132B24";
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = "rgba(110, 194, 156, 0.45)";
    ctx.stroke();

    ctx.textAlign = "left";
    ctx.fillStyle = "#6EC29C";
    ctx.font = `600 27px ${FONT_SANS}`;
    ctx.fillText("คำอวยพรและแรงบันดาลใจจาก Mootiverse", boxX + 40, curY + 52);
    ctx.fillStyle = "#F5F0FA";
    ctx.font = `400 31px ${FONT_SANS}`;
    drawMultilineText(ctx, blessLines, boxX + 40, curY + 102, 46, "left");
  } else if (data.kind === "daily") {
    const isRev = data.orientation === "reversed";
    const cardW = 300;
    const cardH = 465;
    const cardX = (CANVAS_W - cardW) / 2;
    const cardY = 212;

    // Soft gold halo behind daily card
    const haloCx = CANVAS_W / 2;
    const haloCy = cardY + cardH / 2;
    const halo = ctx.createRadialGradient(haloCx, haloCy, 30, haloCx, haloCy, 320);
    halo.addColorStop(0, "rgba(212, 175, 106, 0.24)");
    halo.addColorStop(0.55, "rgba(212, 175, 106, 0.08)");
    halo.addColorStop(1, "rgba(11, 7, 18, 0)");
    ctx.fillStyle = halo;
    ctx.fillRect(0, cardY - 80, CANVAS_W, cardH + 160);

    drawTarotCardFrame(
      ctx,
      cardImgs[0] ?? null,
      cardX,
      cardY,
      cardW,
      cardH,
      isRev,
      data.cardName
    );

    // Card Name (42px Maitree) + Orientation Pill
    ctx.textAlign = "center";
    ctx.fillStyle = "#F3D999";
    ctx.font = `700 42px ${FONT_DISPLAY}`;
    const cardTitleLine = wrapThaiText(ctx, data.cardName, CANVAS_W - 140, 1)[0] ?? data.cardName;
    ctx.fillText(cardTitleLine, CANVAS_W / 2, 734);

    const pillW = 156;
    const pillH = 40;
    const pillX = (CANVAS_W - pillW) / 2;
    const pillY = 752;
    drawRoundedRectPath(ctx, pillX, pillY, pillW, pillH, 20);
    ctx.fillStyle = isRev ? "#2D1721" : "#132B24";
    ctx.fill();
    ctx.lineWidth = 1.25;
    ctx.strokeStyle = isRev ? "rgba(224, 122, 133, 0.55)" : "rgba(110, 194, 156, 0.55)";
    ctx.stroke();
    ctx.fillStyle = isRev ? "#E07A85" : "#6EC29C";
    ctx.font = `600 22px ${FONT_SANS}`;
    ctx.fillText(data.orientationLabel, CANVAS_W / 2, pillY + 28);

    // Pre-wrap forecast, caution, and lucky tip to guarantee zero vertical overlap before footerY (1664)
    const boxX = 88;
    const boxW = CANVAS_W - 176;
    const hasCaution = Boolean(data.dailyCaution && data.dailyCaution.trim().length > 0);

    ctx.font = `400 29px ${FONT_SANS}`;
    const msgLines = wrapThaiText(ctx, data.dailyMessage, boxW - 72, hasCaution ? 3 : 4);
    const msgLineH = 41;
    const msgBoxH = 78 + Math.max(1, msgLines.length) * msgLineH + 10;

    ctx.font = `400 26px ${FONT_SANS}`;
    const cautionLines = hasCaution
      ? wrapThaiText(ctx, data.dailyCaution!.trim(), boxW - 72, 2)
      : [];
    const cautionLineH = 35;
    const cautionH = hasCaution ? 72 + Math.max(1, cautionLines.length) * cautionLineH + 10 : 0;

    ctx.font = `400 26px ${FONT_SANS}`;
    const tipLines = wrapThaiText(ctx, data.luckyTip, boxW - 72, 2);
    const tipLineH = 35;
    const tipH = 72 + Math.max(1, tipLines.length) * tipLineH + 10;

    const colBoxH = 224;
    const minTopY = 814;
    const maxBottomY = 1620;
    const availH = maxBottomY - minTopY;
    const numGaps = hasCaution ? 3 : 2;
    const totalContentH = msgBoxH + cautionH + tipH + colBoxH;
    const slack = Math.max(0, availH - totalContentH - numGaps * 14);
    const boxGap = 14 + Math.min(12, Math.floor(slack / (numGaps + 1)));
    const totalWithGaps = totalContentH + numGaps * boxGap;
    let curY =
      minTopY + Math.min(20, Math.floor(Math.max(0, availH - totalWithGaps) / 2));

    // 1. Full-width Forecast Box
    drawRoundedRectPath(ctx, boxX, curY, boxW, msgBoxH, 24);
    ctx.fillStyle = "#140E20";
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = "#433263";
    ctx.stroke();

    ctx.textAlign = "left";
    ctx.fillStyle = "#D4AF6A";
    ctx.font = `600 22px ${FONT_SANS}`;
    ctx.fillText("คำทำนายประจำวัน", boxX + 36, curY + 38);

    ctx.fillStyle = "#F5F0FA";
    ctx.font = `400 29px ${FONT_SANS}`;
    drawMultilineText(ctx, msgLines, boxX + 36, curY + 78, msgLineH, "left");
    curY += msgBoxH + boxGap;

    // 2. Dedicated Amber Caution Strip
    if (hasCaution) {
      drawRoundedRectPath(ctx, boxX, curY, boxW, cautionH, 20);
      ctx.fillStyle = "#241709";
      ctx.fill();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = "#D97706";
      ctx.stroke();

      ctx.textAlign = "left";
      ctx.fillStyle = "#FBBF24";
      ctx.font = `600 22px ${FONT_SANS}`;
      ctx.fillText("ข้อควรระวังวันนี้", boxX + 36, curY + 36);

      ctx.fillStyle = "#FEF3C7";
      ctx.font = `400 26px ${FONT_SANS}`;
      drawMultilineText(ctx, cautionLines, boxX + 36, curY + 72, cautionLineH, "left");
      curY += cautionH + boxGap;
    }

    // 3. Gold Lucky Tip Strip
    drawRoundedRectPath(ctx, boxX, curY, boxW, tipH, 20);
    ctx.fillStyle = "#1A112A";
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = "rgba(212, 175, 106, 0.45)";
    ctx.stroke();

    ctx.textAlign = "left";
    ctx.fillStyle = "#ECD29E";
    ctx.font = `600 22px ${FONT_SANS}`;
    ctx.fillText("แนวทางเสริมดวงวันนี้", boxX + 36, curY + 36);

    ctx.fillStyle = "#E5DDF2";
    ctx.font = `400 26px ${FONT_SANS}`;
    drawMultilineText(ctx, tipLines, boxX + 36, curY + 72, tipLineH, "left");
    curY += tipH + boxGap;

    // 4. Clean 2x2 Lucky Shirt Colors Panel
    const colBoxY = curY;
    drawRoundedRectPath(ctx, boxX, colBoxY, boxW, colBoxH, 24);
    ctx.fillStyle = "#1E1530";
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = "#2E2245";
    ctx.stroke();

    ctx.textAlign = "left";
    ctx.fillStyle = "#ECD29E";
    ctx.font = `600 24px ${FONT_SANS}`;
    ctx.fillText(data.luckyColorsTitle || "สีเสื้อมงคลประจำวัน", boxX + 36, colBoxY + 42);

    const rows = [
      { label: "การงาน", val: data.luckyColors.work, dot: data.luckyColors.workHex, color: "#F5F0FA" },
      { label: "การเงิน", val: data.luckyColors.money, dot: data.luckyColors.moneyHex, color: "#F5F0FA" },
      { label: "เมตตา/รัก", val: data.luckyColors.love, dot: data.luckyColors.loveHex, color: "#F5F0FA" },
      { label: "ควรเลี่ยง", val: data.luckyColors.avoid, dot: data.luckyColors.avoidHex, color: "#E07A85" }
    ];

    const cellGapX = 18;
    const cellW = (boxW - 64 - cellGapX) / 2;
    const cellH = 66;
    const cellGapY = 14;

    rows.forEach((row, idx) => {
      const r = Math.floor(idx / 2);
      const c = idx % 2;
      const cx = boxX + 32 + c * (cellW + cellGapX);
      const cy = colBoxY + 62 + r * (cellH + cellGapY);

      drawRoundedRectPath(ctx, cx, cy, cellW, cellH, 14);
      ctx.fillStyle = "#0B0712";
      ctx.fill();

      ctx.beginPath();
      ctx.arc(cx + 24, cy + 33, 8, 0, Math.PI * 2);
      ctx.fillStyle = row.dot;
      ctx.fill();

      ctx.textAlign = "left";
      ctx.fillStyle = "#B0A2C6";
      ctx.font = `500 20px ${FONT_SANS}`;
      ctx.fillText(row.label, cx + 44, cy + 26);

      ctx.fillStyle = row.color;
      ctx.font = `600 23px ${FONT_SANS}`;
      const valText = wrapThaiText(ctx, row.val, cellW - 58, 1)[0] ?? row.val;
      ctx.fillText(valText, cx + 44, cy + 53);
    });
  } else if (data.kind === "palm") {
    const boxX = 92;
    const boxW = CANVAS_W - 184;
    let contentTopY = 250;

    if (palmImg) {
      // Wide studio frame so ref-style labeled callouts stay sharp & legible
      const frameW = 860;
      const frameH = 510;
      const frameX = (CANVAS_W - frameW) / 2;
      const frameY = 212;

      ctx.save();
      drawRoundedRectPath(ctx, frameX, frameY, frameW, frameH, 28);
      ctx.fillStyle = "#0B0712";
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = "rgba(212, 175, 106, 0.78)";
      ctx.stroke();

      const inset = 6;
      const innerW = frameW - inset * 2;
      const innerH = frameH - inset * 2;
      drawRoundedRectPath(ctx, frameX + inset, frameY + inset, innerW, innerH, 22);
      ctx.clip();

      const imgRatio = palmImg.width / Math.max(1, palmImg.height);
      const boxRatio = innerW / innerH;
      let drawW = innerW;
      let drawH = innerH;
      let drawX = frameX + inset;
      let drawY = frameY + inset;
      if (imgRatio > boxRatio) {
        drawW = innerW;
        drawH = innerW / imgRatio;
        drawY = frameY + inset + (innerH - drawH) / 2;
      } else {
        drawH = innerH;
        drawW = innerH * imgRatio;
        drawX = frameX + inset + (innerW - drawW) / 2;
      }
      ctx.drawImage(palmImg, drawX, drawY, drawW, drawH);
      ctx.restore();

      // Compact legend pills for detected visible lines matching the palm diagram
      const detectedLines = data.lines.filter((l) => l.visible !== false);
      const legendItems = (detectedLines.length > 0 ? detectedLines : data.lines).slice(0, 6);
      const rowCount = legendItems.length > 4 ? 2 : legendItems.length > 0 ? 1 : 0;
      if (legendItems.length > 0) {
        const pillGapX = 16;
        const pillGapY = 12;
        const pillH = 42;
        const perRow = legendItems.length > 4 ? 3 : legendItems.length;
        const pillW = legendItems.length > 4 ? 260 : 205;
        const startY = frameY + frameH + 20;

        for (let r = 0; r < rowCount; r += 1) {
          const slice = legendItems.slice(r * perRow, (r + 1) * perRow);
          const totalRowW = slice.length * pillW + (slice.length - 1) * pillGapX;
          const startLX = (CANVAS_W - totalRowW) / 2;
          const legendY = startY + r * (pillH + pillGapY);
          slice.forEach((line, idx) => {
            const px = startLX + idx * (pillW + pillGapX);
            const faded = line.visible === false;
            ctx.save();
            ctx.globalAlpha = faded ? 0.52 : 1;
            drawRoundedRectPath(ctx, px, legendY, pillW, pillH, 21);
            ctx.fillStyle = "#140E20";
            ctx.fill();
            ctx.lineWidth = 1.5;
            ctx.strokeStyle = "#2E2245";
            ctx.stroke();

            ctx.beginPath();
            ctx.arc(px + 26, legendY + pillH / 2, 7, 0, Math.PI * 2);
            ctx.fillStyle = line.color || "#ECD29E";
            ctx.fill();

            ctx.textAlign = "left";
            ctx.fillStyle = "#F5F0FA";
            ctx.font = `600 21px ${FONT_SANS}`;
            ctx.fillText(line.nameTh.slice(0, 14), px + 44, legendY + 28);
            ctx.restore();
          });
        }
      }

      contentTopY = rowCount === 2 ? 882 : 832;
    } else {
      // Privacy text-only mode: summary panel (up to 6 lines)
      const panelX = boxX;
      const panelY = 226;
      const panelW = boxW;
      const visibleFirst = [
        ...data.lines.filter((l) => l.visible !== false),
        ...data.lines.filter((l) => l.visible === false)
      ];
      const linesList = visibleFirst.slice(0, 6);
      const rowH = linesList.length > 4 ? 86 : 120;
      const panelH = Math.max(220, 86 + linesList.length * rowH + 18);

      drawRoundedRectPath(ctx, panelX, panelY, panelW, panelH, 28);
      ctx.fillStyle = "#140E20";
      ctx.fill();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = "#433263";
      ctx.stroke();

      ctx.textAlign = "left";
      ctx.fillStyle = "#D4AF6A";
      ctx.font = `600 28px ${FONT_SANS}`;
      ctx.fillText("สรุปเส้นสำคัญบนฝ่ามือ", panelX + 40, panelY + 54);

      linesList.forEach((line, idx) => {
        const ry = panelY + 94 + idx * rowH;
        if (idx > 0) {
          ctx.strokeStyle = "rgba(46, 34, 69, 0.85)";
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(panelX + 36, ry - 20);
          ctx.lineTo(panelX + panelW - 36, ry - 20);
          ctx.stroke();
        }

        ctx.beginPath();
        ctx.arc(panelX + 52, ry + 6, 9, 0, Math.PI * 2);
        ctx.fillStyle = line.color || "#ECD29E";
        ctx.fill();

        ctx.textAlign = "left";
        ctx.fillStyle = "#ECD29E";
        ctx.font = `600 25px ${FONT_SANS}`;
        ctx.fillText(line.nameTh, panelX + 78, ry + 14);

        ctx.fillStyle = "#F5F0FA";
        ctx.font = `400 23px ${FONT_SANS}`;
        const summaryLines = wrapThaiText(
          ctx,
          line.traitSummary || "วิเคราะห์จากลายมือจริง",
          panelW - 116,
          linesList.length > 4 ? 1 : 2
        );
        drawMultilineText(ctx, summaryLines, panelX + 78, ry + 48, 32, "left");
      });

      contentTopY = panelY + panelH + 46;
    }

    // Headline
    ctx.textAlign = "center";
    ctx.fillStyle = "#ECD29E";
    ctx.font = `700 42px ${FONT_DISPLAY}`;
    const headlineLines = wrapThaiText(ctx, data.headline, CANVAS_W - 180, 2);
    const afterHeadlineY = drawMultilineText(
      ctx,
      headlineLines,
      CANVAS_W / 2,
      contentTopY,
      54,
      "center"
    );

    const hasCaution = Boolean(data.caution && data.caution.trim().length > 0);
    const hasAdvice = Boolean(data.advice && data.advice.trim().length > 0);
    const overviewLineH = 44;
    const cautionLineH = 38;
    const advLineH = 40;

    ctx.font = `400 31px ${FONT_SANS}`;
    const maxOverviewLines =
      hasCaution && hasAdvice ? 3 : hasCaution || hasAdvice ? 5 : 8;
    const overviewLines = wrapThaiText(
      ctx,
      data.overview,
      boxW - 84,
      maxOverviewLines
    );

    ctx.font = `400 28px ${FONT_SANS}`;
    const cautionLines = hasCaution
      ? wrapThaiText(ctx, data.caution!, boxW - 80, 3)
      : [];

    ctx.font = `400 29px ${FONT_SANS}`;
    const advLines = hasAdvice
      ? wrapThaiText(ctx, data.advice!, boxW - 80, 3)
      : [];

    const boxH = Math.max(156, 86 + Math.max(1, overviewLines.length) * overviewLineH + 18);
    const cautionH = hasCaution
      ? Math.max(108, 70 + Math.max(1, cautionLines.length) * cautionLineH + 14)
      : 0;
    const advH = hasAdvice
      ? Math.max(112, 72 + Math.max(1, advLines.length) * advLineH + 14)
      : 0;
    const boxGap = 14;
    const totalBoxesH =
      boxH +
      (hasCaution ? boxGap + cautionH : 0) +
      (hasAdvice ? boxGap + advH : 0);
    const minTopY = afterHeadlineY + 12;
    const maxBottomY = 1618;
    const availH = Math.max(totalBoxesH, maxBottomY - minTopY);
    const extraSlack = Math.max(0, availH - totalBoxesH);
    const boxY = Math.min(
      maxBottomY - totalBoxesH,
      minTopY + Math.min(36, Math.floor(extraSlack / 3))
    );

    drawRoundedRectPath(ctx, boxX, boxY, boxW, boxH, 28);
    ctx.fillStyle = "#140E20";
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = "#433263";
    ctx.stroke();

    ctx.textAlign = "left";
    ctx.fillStyle = "#D4AF6A";
    ctx.font = `600 27px ${FONT_SANS}`;
    ctx.fillText("ภาพรวมลายมือ", boxX + 42, boxY + 52);

    ctx.fillStyle = "#F5F0FA";
    ctx.font = `400 31px ${FONT_SANS}`;
    drawMultilineText(ctx, overviewLines, boxX + 42, boxY + 100, overviewLineH, "left");

    let nextY = boxY + boxH + boxGap;

    if (hasCaution) {
      drawRoundedRectPath(ctx, boxX, nextY, boxW, cautionH, 24);
      ctx.fillStyle = "#261B0A";
      ctx.fill();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = "rgba(245, 158, 11, 0.55)";
      ctx.stroke();

      ctx.textAlign = "left";
      ctx.fillStyle = "#F59E0B";
      ctx.font = `600 25px ${FONT_SANS}`;
      ctx.fillText("สิ่งที่ควรระวังช่วงนี้", boxX + 40, nextY + 46);

      ctx.fillStyle = "#FEF3C7";
      ctx.font = `400 28px ${FONT_SANS}`;
      drawMultilineText(ctx, cautionLines, boxX + 40, nextY + 88, cautionLineH, "left");

      nextY += cautionH + boxGap;
    }

    if (hasAdvice) {
      drawRoundedRectPath(ctx, boxX, nextY, boxW, advH, 24);
      ctx.fillStyle = "#1E1530";
      ctx.fill();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = "#433263";
      ctx.stroke();

      ctx.textAlign = "left";
      ctx.fillStyle = "#ECD29E";
      ctx.font = `600 26px ${FONT_SANS}`;
      ctx.fillText(`คำแนะนำจาก${tellerName}`, boxX + 40, nextY + 46);

      ctx.fillStyle = "#F5F0FA";
      ctx.font = `400 29px ${FONT_SANS}`;
      drawMultilineText(ctx, advLines, boxX + 40, nextY + 92, advLineH, "left");
    }
  } else {
    // Reading share card layout (1 to 5 cards showcase + headline + overview + advice)
    const n = readingShowcaseCards.length;

    if (n === 1) {
      const c = readingShowcaseCards[0]!;
      const cardW = 300;
      const cardH = 475;
      const cardX = (CANVAS_W - cardW) / 2;
      const cardY = 230;
      const rev = c.orientation === "reversed" || Boolean(c.orientationLabel?.includes("กลับหัว"));
      drawTarotCardFrame(ctx, cardImgs[0] ?? null, cardX, cardY, cardW, cardH, rev, shortCardTitle(c.nameTh, c.nameEn));

      ctx.textAlign = "center";
      ctx.fillStyle = "#ECD29E";
      ctx.font = `600 30px ${FONT_SANS}`;
      ctx.fillText(
        `${shortCardTitle(c.nameTh, c.nameEn)} (${rev ? "กลับหัว" : "หัวตั้ง"})`,
        CANVAS_W / 2,
        754
      );
    } else if (n > 1) {
      const cardW =
        n === 2 ? 260 : n === 3 ? 230 : n === 4 ? 206 : 172;
      const cardH =
        n === 2 ? 410 : n === 3 ? 365 : n === 4 ? 326 : 272;
      const gap = n <= 3 ? 34 : n === 4 ? 22 : 18;
      const totalW = n * cardW + (n - 1) * gap;
      const startX = (CANVAS_W - totalW) / 2;
      const cardY = n === 5 ? 256 : 238;

      readingShowcaseCards.forEach((c, idx) => {
        const cx = startX + idx * (cardW + gap);
        const rev = c.orientation === "reversed" || Boolean(c.orientationLabel?.includes("กลับหัว"));
        drawTarotCardFrame(ctx, cardImgs[idx] ?? null, cx, cardY, cardW, cardH, rev, shortCardTitle(c.nameTh, c.nameEn));

        ctx.textAlign = "center";
        ctx.fillStyle = "#F5F0FA";
        ctx.font = n >= 4 ? `600 18px ${FONT_SANS}` : `600 22px ${FONT_SANS}`;
        const maxTitleLen = n >= 5 ? 12 : n === 4 ? 14 : 18;
        ctx.fillText(
          shortCardTitle(c.nameTh, c.nameEn).slice(0, maxTitleLen),
          cx + cardW / 2,
          cardY + cardH + 34
        );

        ctx.fillStyle = rev ? "#E07A85" : "#6EC29C";
        ctx.font = n >= 4 ? `500 17px ${FONT_SANS}` : `500 20px ${FONT_SANS}`;
        ctx.fillText(rev ? "กลับหัว" : "หัวตั้ง", cx + cardW / 2, cardY + cardH + 62);
      });

      if (totalCardCount > 5) {
        ctx.textAlign = "center";
        ctx.fillStyle = "#B0A2C6";
        ctx.font = `400 20px ${FONT_SANS}`;
        ctx.fillText(`แสดง 3 ใบหลัก จากทั้งหมด ${totalCardCount} ใบ`, CANVAS_W / 2, cardY + cardH + 94);
      }
    }

    const contentTopY = n <= 1 ? 810 : n >= 5 ? 698 : totalCardCount > 5 ? 746 : 728;

    // Headline
    ctx.textAlign = "center";
    ctx.fillStyle = "#ECD29E";
    ctx.font = `700 44px ${FONT_DISPLAY}`;
    const headlineLines = wrapThaiText(ctx, data.headline, CANVAS_W - 180, 2);
    const afterHeadlineY = drawMultilineText(ctx, headlineLines, CANVAS_W / 2, contentTopY, 56, "center");

    // Pre-wrap text to size overview & advice boxes dynamically (no awkward empty void)
    const boxX = 92;
    const boxW = CANVAS_W - 184;
    const hasAdvice = Boolean(data.advice && data.advice.trim().length > 0);
    const overviewLineH = 52;
    const advLineH = 46;

    ctx.font = `400 34px ${FONT_SANS}`;
    const overviewLines = wrapThaiText(
      ctx,
      data.overview,
      boxW - 84,
      hasAdvice ? 7 : 10
    );

    ctx.font = `400 31px ${FONT_SANS}`;
    const advLines = hasAdvice
      ? wrapThaiText(ctx, data.advice!, boxW - 80, 4)
      : [];

    const boxH = Math.max(200, 108 + Math.max(1, overviewLines.length) * overviewLineH + 28);
    const advH = hasAdvice
      ? Math.max(150, 92 + Math.max(1, advLines.length) * advLineH + 24)
      : 0;
    const boxGap = hasAdvice ? 26 : 0;
    const totalBoxesH = boxH + boxGap + advH;
    const minTopY = afterHeadlineY + 18;
    const maxBottomY = 1618;
    const availH = Math.max(totalBoxesH, maxBottomY - minTopY);
    const extraSlack = Math.max(0, availH - totalBoxesH);
    const boxY = Math.min(
      maxBottomY - totalBoxesH,
      minTopY + Math.min(48, Math.floor(extraSlack / 3))
    );

    drawRoundedRectPath(ctx, boxX, boxY, boxW, boxH, 28);
    ctx.fillStyle = "#140E20";
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = "#433263";
    ctx.stroke();

    ctx.textAlign = "left";
    ctx.fillStyle = "#D4AF6A";
    ctx.font = `600 28px ${FONT_SANS}`;
    ctx.fillText("ภาพรวมคำทำนาย", boxX + 42, boxY + 58);

    ctx.fillStyle = "#F5F0FA";
    ctx.font = `400 34px ${FONT_SANS}`;
    drawMultilineText(ctx, overviewLines, boxX + 42, boxY + 114, overviewLineH, "left");

    if (hasAdvice) {
      const advY = boxY + boxH + boxGap;
      drawRoundedRectPath(ctx, boxX, advY, boxW, advH, 24);
      ctx.fillStyle = "#1E1530";
      ctx.fill();
      ctx.strokeStyle = "#433263";
      ctx.stroke();

      ctx.textAlign = "left";
      ctx.fillStyle = "#ECD29E";
      ctx.font = `600 27px ${FONT_SANS}`;
      ctx.fillText(`คำแนะนำจาก${tellerName}`, boxX + 40, advY + 50);

      ctx.fillStyle = "#F5F0FA";
      ctx.font = `400 31px ${FONT_SANS}`;
      drawMultilineText(ctx, advLines, boxX + 40, advY + 100, advLineH, "left");
    }
  }

  // Bottom Brand Watermark (Khamoi Avatar + MuteLive + LINE @277latva)
  const footerY = 1664;
  ctx.strokeStyle = "rgba(212, 175, 106, 0.28)";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(96, footerY - 26);
  ctx.lineTo(CANVAS_W - 96, footerY - 26);
  ctx.stroke();

  const avSize = 112;
  const avX = 118;
  const avY = footerY + 12;
  ctx.save();
  ctx.beginPath();
  ctx.arc(avX + avSize / 2, avY + avSize / 2, avSize / 2 + 3, 0, Math.PI * 2);
  ctx.strokeStyle = "#D4AF6A";
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(avX + avSize / 2, avY + avSize / 2, avSize / 2, 0, Math.PI * 2);
  ctx.clip();
  if (avatarImg) {
    ctx.drawImage(avatarImg, avX, avY, avSize, avSize);
  } else {
    ctx.fillStyle = "#1E1530";
    ctx.fillRect(avX, avY, avSize, avSize);
  }
  ctx.restore();

  ctx.textAlign = "left";
  ctx.fillStyle = "#F5F0FA";
  ctx.font = `700 36px ${FONT_DISPLAY}`;
  const footerHeading = tellerName.includes("Mootiverse")
    ? tellerName
    : `${tellerName} · Mootiverse`;
  ctx.fillText(footerHeading, avX + avSize + 28, avY + 46);

  ctx.fillStyle = "#ECD29E";
  ctx.font = `600 30px ${FONT_SANS}`;
  ctx.fillText("LINE Official: @277latva", avX + avSize + 28, avY + 92);

  if (brandMarkImg) {
    const sealSize = 84;
    const sealX = CANVAS_W - 118 - sealSize;
    const sealY = avY + (avSize - sealSize) / 2;
    ctx.save();
    ctx.beginPath();
    ctx.arc(sealX + sealSize / 2, sealY + sealSize / 2, sealSize / 2 + 2.5, 0, Math.PI * 2);
    ctx.strokeStyle = "rgba(212, 175, 106, 0.72)";
    ctx.lineWidth = 2.5;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(sealX + sealSize / 2, sealY + sealSize / 2, sealSize / 2, 0, Math.PI * 2);
    ctx.clip();
    ctx.drawImage(brandMarkImg, sealX, sealY, sealSize, sealSize);
    ctx.restore();
  }

  ctx.textAlign = "center";
  ctx.fillStyle = "#B0A2C6";
  ctx.font = `400 22px ${FONT_SANS}`;
  ctx.fillText("มูติเวิร์ส · จักรวาลแห่งโชคชะตาของคุณ", CANVAS_W / 2, 1844);

  const dataUrl = canvas.toDataURL("image/png");
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((b) => {
      if (b) resolve(b);
      else reject(new Error("สร้างไฟล์ภาพไม่สำเร็จ"));
    }, "image/png");
  });

  return { dataUrl, blob };
}
