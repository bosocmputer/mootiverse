import {
  LINE_CANVAS_COLORS,
  LINE_LABELS,
  paintPalmCanvas,
  type PalmLineResult
} from "./palm-canvas";

export type PalmLocalRejectionCode =
  | "INVALID_FILE"
  | "TOO_DARK"
  | "NOT_A_PALM"
  | "WRONG_HAND";
export type PalmLineKey = "life" | "head" | "heart" | "fate" | "sun" | "mercury";
export type LivePalmStatus = "searching" | "adjust" | "aligned";

export interface LivePalmEvaluation {
  status: LivePalmStatus;
  hintTh: string;
  palmCenter: Point2D | null;
  score: number;
  landmarks: Array<{ x: number; y: number; z?: number }> | null;
  mismatchDetectedHand?: "right" | "left" | null;
}

export interface PalmLandmarksPayload {
  palmBox: [number, number, number, number];
  points: Array<[number, number]>;
}

export type TracedPalmLines = Partial<
  Record<PalmLineKey, Array<[number, number]>>
>;

export interface ImageDataLike {
  data: Uint8ClampedArray;
  width: number;
  height: number;
}

export interface Point2D {
  x: number;
  y: number;
}

export interface PreparedPalmImage {
  blob: Blob;
  base64: string;
  dataUrl: string;
  creaseMapBlob: Blob | null;
  creaseMapDataUrl: string | null;
  annotatedBlob: Blob | null;
  annotatedDataUrl: string | null;
  width: number;
  height: number;
  landmarks: PalmLandmarksPayload | null;
  tracedLines: TracedPalmLines | null;
  detectorMode: "mediapipe" | "server_fallback";
}

export type PreparePalmResult =
  | ({ ok: true } & PreparedPalmImage)
  | {
      ok: false;
      code: PalmLocalRejectionCode;
      message: string;
      tip: string;
      detectedHand?: "right" | "left";
    };

const MAX_DIMENSION = 1024;
const INIT_DETECT_MAX_DIMENSION = 1280;
const CREASE_MAP_MAX_DIMENSION = 512;
const ANNOTATED_MAX_DIMENSION = 560;
const JPEG_QUALITY = 0.86;
const CREASE_MAP_JPEG_QUALITY = 0.80;
const ANNOTATED_JPEG_QUALITY = 0.84;
const MIN_AVG_BRIGHTNESS = 22;

const MEDIAPIPE_WASM_BASE =
  "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.3.0/wasm";
const HAND_LANDMARKER_MODEL_URL =
  "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task";

type HandLandmarkerInstance = {
  detect: (image: HTMLCanvasElement) => {
    landmarks?: Array<Array<{ x: number; y: number; z?: number }>>;
  };
};

let handLandmarkerPromise: Promise<HandLandmarkerInstance | null> | null = null;

/**
 * Lazily loads @mediapipe/tasks-vision ONLY when palmistry analysis is triggered.
 * Falls back to null if WASM/WebGL/CDN fails so server validation still works.
 */
async function getHandLandmarker(): Promise<HandLandmarkerInstance | null> {
  if (handLandmarkerPromise) {
    return handLandmarkerPromise;
  }

  handLandmarkerPromise = (async () => {
    try {
      const vision = await import("@mediapipe/tasks-vision");
      const filesetResolver = await vision.FilesetResolver.forVisionTasks(
        MEDIAPIPE_WASM_BASE
      );

      try {
        return await vision.HandLandmarker.createFromOptions(filesetResolver, {
          baseOptions: {
            modelAssetPath: HAND_LANDMARKER_MODEL_URL,
            delegate: "GPU"
          },
          runningMode: "IMAGE",
          numHands: 1,
          minHandDetectionConfidence: 0.35,
          minHandPresenceConfidence: 0.35
        });
      } catch {
        // Retry with CPU delegate on devices / webviews without WebGL support
        return await vision.HandLandmarker.createFromOptions(filesetResolver, {
          baseOptions: {
            modelAssetPath: HAND_LANDMARKER_MODEL_URL,
            delegate: "CPU"
          },
          runningMode: "IMAGE",
          numHands: 1,
          minHandDetectionConfidence: 0.35,
          minHandPresenceConfidence: 0.35
        });
      }
    } catch {
      return null;
    }
  })();

  const instance = await handLandmarkerPromise;
  if (!instance) {
    handLandmarkerPromise = null;
  }
  return instance;
}

function loadImageFromFile(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error("ไม่สามารถอ่านไฟล์รูปภาพนี้ได้"));
    };
    img.src = objectUrl;
  });
}

function computeAverageBrightnessFromData(data: Uint8ClampedArray): number {
  const stride = 16; // sample every 4th pixel for fast luminance estimation
  let totalLuminance = 0;
  let samples = 0;
  for (let i = 0; i < data.length; i += stride) {
    const r = data[i] ?? 0;
    const g = data[i + 1] ?? 0;
    const b = data[i + 2] ?? 0;
    totalLuminance += 0.299 * r + 0.587 * g + 0.114 * b;
    samples += 1;
  }
  return samples > 0 ? totalLuminance / samples : 0;
}

function clamp1000(v: number): number {
  if (!Number.isFinite(v)) return 0;
  return Math.max(0, Math.min(1000, Math.round(v)));
}

function lerpPt(a: Point2D, b: Point2D, t: number): Point2D {
  return {
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t
  };
}

function quadBezier(p0: Point2D, p1: Point2D, p2: Point2D, t: number): Point2D {
  const u = 1 - t;
  return {
    x: u * u * p0.x + 2 * u * t * p1.x + t * t * p2.x,
    y: u * u * p0.y + 2 * u * t * p1.y + t * t * p2.y
  };
}

function quadBezierTangent(
  p0: Point2D,
  p1: Point2D,
  p2: Point2D,
  t: number
): Point2D {
  const u = 1 - t;
  return {
    x: 2 * u * (p1.x - p0.x) + 2 * t * (p2.x - p1.x),
    y: 2 * u * (p1.y - p0.y) + 2 * t * (p2.y - p1.y)
  };
}

function extractNormalizedLandmarks(
  rawHand: Array<{ x: number; y: number }>
): PalmLandmarksPayload {
  const points: Array<[number, number]> = rawHand.map((lm) => [
    clamp1000(lm.x * 1000),
    clamp1000(lm.y * 1000)
  ]);

  const palmIndices = [0, 1, 2, 5, 9, 13, 17];
  let pMinX = 1000;
  let pMinY = 1000;
  let pMaxX = 0;
  let pMaxY = 0;

  for (const idx of palmIndices) {
    const pt = points[idx];
    if (!pt) continue;
    pMinX = Math.min(pMinX, pt[0]);
    pMinY = Math.min(pMinY, pt[1]);
    pMaxX = Math.max(pMaxX, pt[0]);
    pMaxY = Math.max(pMaxY, pt[1]);
  }

  let allMinX = 1000;
  let allMinY = 1000;
  let allMaxX = 0;
  let allMaxY = 0;
  for (const [x, y] of points) {
    allMinX = Math.min(allMinX, x);
    allMinY = Math.min(allMinY, y);
    allMaxX = Math.max(allMaxX, x);
    allMaxY = Math.max(allMaxY, y);
  }

  const palmW = Math.max(40, pMaxX - pMinX);
  const palmH = Math.max(40, pMaxY - pMinY);
  const padX = Math.round(palmW * 0.16);
  const padY = Math.round(palmH * 0.12);

  const minX = clamp1000(Math.max(allMinX, pMinX - padX));
  const minY = clamp1000(Math.max(allMinY, pMinY - padY));
  const maxX = clamp1000(Math.min(allMaxX, pMaxX + padX));
  const maxY = clamp1000(Math.min(allMaxY, pMaxY + padY));

  return {
    palmBox: [minX, minY, maxX, maxY],
    points
  };
}

function buildIntegralTable(
  values: Float32Array,
  width: number,
  height: number
): Float64Array {
  const strideW = width + 1;
  const sat = new Float64Array(strideW * (height + 1));
  for (let y = 0; y < height; y += 1) {
    let rowSum = 0;
    const rowOff = y * width;
    const satRow = (y + 1) * strideW;
    const prevSatRow = y * strideW;
    for (let x = 0; x < width; x += 1) {
      rowSum += values[rowOff + x] ?? 0;
      sat[satRow + x + 1] = sat[prevSatRow + x + 1]! + rowSum;
    }
  }
  return sat;
}

function sampleBoxMean(
  sat: Float64Array,
  width: number,
  height: number,
  x: number,
  y: number,
  radius: number
): number {
  const strideW = width + 1;
  const x0 = Math.max(0, x - radius);
  const y0 = Math.max(0, y - radius);
  const x1 = Math.min(width - 1, x + radius);
  const y1 = Math.min(height - 1, y + radius);
  const area = (x1 - x0 + 1) * (y1 - y0 + 1);
  const sum =
    sat[(y1 + 1) * strideW + (x1 + 1)]! -
    sat[y0 * strideW + (x1 + 1)]! -
    sat[(y1 + 1) * strideW + x0]! +
    sat[y0 * strideW + x0]!;
  return sum / Math.max(1, area);
}

/**
 * Normalizes palm exposure with gentle auto-gamma and subtle O(1) unsharp clarity
 * on luminance while preserving natural skin color proportions.
 */
export function enhancePalmColorImageData(
  imageData: ImageDataLike
): Uint8ClampedArray {
  const { data, width, height } = imageData;
  const totalPixels = width * height;
  const out = new Uint8ClampedArray(totalPixels * 4);
  if (width <= 0 || height <= 0 || data.length < totalPixels * 4) {
    return out;
  }

  let sumLum = 0;
  for (let i = 0; i < totalPixels; i += 1) {
    const i4 = i * 4;
    const r = data[i4] ?? 0;
    const g = data[i4 + 1] ?? 0;
    const b = data[i4 + 2] ?? 0;
    sumLum += 0.299 * r + 0.587 * g + 0.114 * b;
  }
  const meanLum = totalPixels > 0 ? sumLum / totalPixels : 135;
  const clampedMean = Math.max(16, Math.min(238, meanLum));
  const rawGamma = Math.log(135 / 255) / Math.log(clampedMean / 255);
  const gamma = Number.isFinite(rawGamma)
    ? Math.max(0.78, Math.min(1.25, rawGamma))
    : 1;

  const gammaLum = new Float32Array(totalPixels);
  for (let i = 0; i < totalPixels; i += 1) {
    const i4 = i * 4;
    const r = data[i4] ?? 0;
    const g = data[i4 + 1] ?? 0;
    const b = data[i4 + 2] ?? 0;
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    gammaLum[i] = 255 * Math.pow(Math.max(0, Math.min(255, lum)) / 255, gamma);
  }

  const sat = buildIntegralTable(gammaLum, width, height);
  const radius = Math.max(4, Math.min(12, Math.round(Math.min(width, height) * 0.014)));
  const amount = 0.28;

  for (let y = 0; y < height; y += 1) {
    const rowOff = y * width;
    for (let x = 0; x < width; x += 1) {
      const idx = rowOff + x;
      const i4 = idx * 4;
      const r = data[i4] ?? 0;
      const g = data[i4 + 1] ?? 0;
      const b = data[i4 + 2] ?? 0;
      const a = data[i4 + 3] ?? 255;

      const rawLum = 0.299 * r + 0.587 * g + 0.114 * b;
      const gLum = gammaLum[idx]!;
      const blurLum = sampleBoxMean(sat, width, height, x, y, radius);
      const targetLum = Math.max(0, Math.min(255, gLum + amount * (gLum - blurLum)));

      if (rawLum < 1) {
        const delta = targetLum - rawLum;
        out[i4] = Math.max(0, Math.min(255, Math.round(r + delta)));
        out[i4 + 1] = Math.max(0, Math.min(255, Math.round(g + delta)));
        out[i4 + 2] = Math.max(0, Math.min(255, Math.round(b + delta)));
      } else {
        const ratio = Math.min(2.2, targetLum / rawLum);
        out[i4] = Math.max(0, Math.min(255, Math.round(r * ratio)));
        out[i4 + 1] = Math.max(0, Math.min(255, Math.round(g * ratio)));
        out[i4 + 2] = Math.max(0, Math.min(255, Math.round(b * ratio)));
      }
      out[i4 + 3] = a;
    }
  }

  return out;
}

/**
 * Generates a studio-grade B&W crease map via softer 8x8 tile CLAHE (clipLimit 2.0),
 * multi-scale dark-valley crease emphasis, mild S-curve stretch, and optional
 * palmBox feathering to keep arbitrary backgrounds & knuckles clean and unburnt.
 */
export function buildPalmCreaseMapImageData(
  imageData: ImageDataLike,
  palmBox?: [number, number, number, number] | null
): Uint8ClampedArray {
  const { data, width, height } = imageData;
  const totalPixels = width * height;
  const out = new Uint8ClampedArray(totalPixels * 4);
  if (width <= 0 || height <= 0 || data.length < totalPixels * 4) {
    return out;
  }

  const gray = new Uint8Array(totalPixels);
  for (let i = 0; i < totalPixels; i += 1) {
    const i4 = i * 4;
    const r = data[i4] ?? 0;
    const g = data[i4 + 1] ?? 0;
    const b = data[i4 + 2] ?? 0;
    const yVal = 0.65 * g + 0.30 * r + 0.05 * b;
    gray[i] = Math.max(0, Math.min(255, Math.round(yVal)));
  }

  const tilesX = Math.max(1, Math.min(8, width));
  const tilesY = Math.max(1, Math.min(8, height));
  const clipLimit = 2.0;
  const tileLuts: Uint8Array[][] = Array.from({ length: tilesY }, () =>
    new Array<Uint8Array>(tilesX)
  );
  const tileCentersX = new Float64Array(tilesX);
  const tileCentersY = new Float64Array(tilesY);

  for (let ty = 0; ty < tilesY; ty += 1) {
    const y0 = Math.floor((ty * height) / tilesY);
    const y1 = Math.floor(((ty + 1) * height) / tilesY);
    tileCentersY[ty] = (y0 + y1 - 1) * 0.5;
    for (let tx = 0; tx < tilesX; tx += 1) {
      const x0 = Math.floor((tx * width) / tilesX);
      const x1 = Math.floor(((tx + 1) * width) / tilesX);
      if (ty === 0) {
        tileCentersX[tx] = (x0 + x1 - 1) * 0.5;
      }

      const hist = new Int32Array(256);
      let count = 0;
      for (let y = y0; y < y1; y += 1) {
        const rowOff = y * width;
        for (let x = x0; x < x1; x += 1) {
          hist[gray[rowOff + x]!] += 1;
          count += 1;
        }
      }

      const clipThreshold = Math.max(1, Math.round((clipLimit * count) / 256));
      let excess = 0;
      for (let b = 0; b < 256; b += 1) {
        if (hist[b]! > clipThreshold) {
          excess += hist[b]! - clipThreshold;
          hist[b] = clipThreshold;
        }
      }
      const addEach = Math.floor(excess / 256);
      const rem = excess - addEach * 256;
      for (let b = 0; b < 256; b += 1) {
        hist[b] += addEach + (b < rem ? 1 : 0);
      }

      const lut = new Uint8Array(256);
      let cdf = 0;
      const denom = Math.max(1, count);
      for (let b = 0; b < 256; b += 1) {
        cdf += hist[b]!;
        lut[b] = Math.max(0, Math.min(255, Math.round((cdf * 255) / denom)));
      }
      tileLuts[ty]![tx] = lut;
    }
  }

  const claheY = new Float32Array(totalPixels);
  for (let y = 0; y < height; y += 1) {
    let ty0 = 0;
    let ty1 = 0;
    let wy = 0;
    if (tilesY > 1) {
      while (ty0 < tilesY - 2 && y > tileCentersY[ty0 + 1]!) {
        ty0 += 1;
      }
      ty1 = Math.min(tilesY - 1, ty0 + 1);
      const spanY = tileCentersY[ty1]! - tileCentersY[ty0]!;
      wy =
        y <= tileCentersY[0]!
          ? 0
          : y >= tileCentersY[tilesY - 1]!
            ? 1
            : spanY > 0
              ? (y - tileCentersY[ty0]!) / spanY
              : 0;
    }

    const rowOff = y * width;
    for (let x = 0; x < width; x += 1) {
      let tx0 = 0;
      let tx1 = 0;
      let wx = 0;
      if (tilesX > 1) {
        while (tx0 < tilesX - 2 && x > tileCentersX[tx0 + 1]!) {
          tx0 += 1;
        }
        tx1 = Math.min(tilesX - 1, tx0 + 1);
        const spanX = tileCentersX[tx1]! - tileCentersX[tx0]!;
        wx =
          x <= tileCentersX[0]!
            ? 0
            : x >= tileCentersX[tilesX - 1]!
              ? 1
              : spanX > 0
                ? (x - tileCentersX[tx0]!) / spanX
                : 0;
      }

      const v = gray[rowOff + x]!;
      const c00 = tileLuts[ty0]![tx0]![v]!;
      const c10 = tileLuts[ty0]![tx1]![v]!;
      const c01 = tileLuts[ty1]![tx0]![v]!;
      const c11 = tileLuts[ty1]![tx1]![v]!;
      const top = c00 + (c10 - c00) * wx;
      const bot = c01 + (c11 - c01) * wx;
      claheY[rowOff + x] = top + (bot - top) * wy;
    }
  }

  const sat = buildIntegralTable(claheY, width, height);
  const minDim = Math.min(width, height);
  const r1 = Math.max(3, Math.round(minDim * 0.008));
  const r2 = Math.max(7, Math.round(minDim * 0.02));

  const hasBox = Array.isArray(palmBox) && palmBox.length === 4;
  const bx0 = hasBox ? (Math.min(palmBox![0], palmBox![2]) / 1000) * width : 0;
  const by0 = hasBox ? (Math.min(palmBox![1], palmBox![3]) / 1000) * height : 0;
  const bx1 = hasBox ? (Math.max(palmBox![0], palmBox![2]) / 1000) * width : width;
  const by1 = hasBox ? (Math.max(palmBox![1], palmBox![3]) / 1000) * height : height;
  const featherPx = Math.max(8, Math.round(Math.max(width, height) * 0.14));

  for (let y = 0; y < height; y += 1) {
    const rowOff = y * width;
    const dy = hasBox ? (y < by0 ? by0 - y : y > by1 ? y - by1 : 0) : 0;
    for (let x = 0; x < width; x += 1) {
      const idx = rowOff + x;
      const cy = claheY[idx]!;
      const m1 = sampleBoxMean(sat, width, height, x, y, r1);
      const m2 = sampleBoxMean(sat, width, height, x, y, r2);
      const v1 = m1 > cy ? m1 - cy : 0;
      const v2 = m2 > cy ? m2 - cy : 0;
      const boosted = Math.max(0, Math.min(255, cy - 0.55 * v1 - 0.30 * v2));
      const u = boosted / 255;
      const sCurve = u * u * (3 - 2 * u) * 255;
      const contrastVal = boosted * 0.80 + sCurve * 0.20;

      let finalFloat = contrastVal;
      if (hasBox) {
        const dx = x < bx0 ? bx0 - x : x > bx1 ? x - bx1 : 0;
        if (dx > 0 || dy > 0) {
          const dist = Math.hypot(dx, dy);
          const t = Math.min(1, dist / featherPx);
          const palmWeight = 1 - t * t * (3 - 2 * t);
          const rawDimmed = gray[idx]! * 0.72;
          finalFloat = contrastVal * palmWeight + rawDimmed * (1 - palmWeight);
        }
      }

      const val = Math.max(0, Math.min(255, Math.round(finalFloat)));
      const i4 = idx * 4;
      out[i4] = val;
      out[i4 + 1] = val;
      out[i4 + 2] = val;
      out[i4 + 3] = 255;
    }
  }

  return out;
}

/**
 * Pure Node-compatible anatomical guide + Viterbi DP dark-crease ridge snapper.
 * Computes luminance via CLAHE crease map and valley(x,y) = localMean(r=9) - lum
 * via O(1) integral image, snapping each palm line within +-6% of palm width.
 */
export function tracePalmLinesFromImageData(
  imageData: ImageData | ImageDataLike,
  landmarks: Array<{ x: number; y: number; z?: number }>
): TracedPalmLines {
  const { data, width, height } = imageData;
  if (
    width < 32 ||
    height < 32 ||
    data.length < width * height * 4 ||
    landmarks.length < 21
  ) {
    return {};
  }

  const isNormalized01 = landmarks.every(
    (lm) => lm.x >= -0.25 && lm.x <= 1.25 && lm.y >= -0.25 && lm.y <= 1.25
  );
  const toPx = (idx: number): Point2D => {
    const lm = landmarks[idx]!;
    if (isNormalized01) {
      return { x: lm.x * width, y: lm.y * height };
    }
    return { x: (lm.x / 1000) * width, y: (lm.y / 1000) * height };
  };

  const p0 = toPx(0);
  const p1 = toPx(1);
  const p2 = toPx(2);
  const p5 = toPx(5);
  const p9 = toPx(9);
  const p13 = toPx(13);
  const p17 = toPx(17);

  const palmWidth = Math.max(
    40,
    Math.hypot(p5.x - p17.x, p5.y - p17.y),
    Math.hypot(p9.x - p0.x, p9.y - p0.y) * 0.75
  );

  // Build CLAHE crease-map luminance & summed-area table for O(1) localMean(r=9)
  const totalPixels = width * height;
  const creaseRgba = buildPalmCreaseMapImageData(imageData);
  const lum = new Float32Array(totalPixels);
  for (let i = 0; i < totalPixels; i += 1) {
    lum[i] = creaseRgba[i * 4] ?? 0;
  }
  const strideW = width + 1;
  const sat = buildIntegralTable(lum, width, height);

  const RADIUS = 9;
  const sampleValley = (fx: number, fy: number): number => {
    const x = Math.max(0, Math.min(width - 1, Math.round(fx)));
    const y = Math.max(0, Math.min(height - 1, Math.round(fy)));
    const x0 = Math.max(0, x - RADIUS);
    const y0 = Math.max(0, y - RADIUS);
    const x1 = Math.min(width - 1, x + RADIUS);
    const y1 = Math.min(height - 1, y + RADIUS);
    const area = (x1 - x0 + 1) * (y1 - y0 + 1);
    const sum =
      sat[(y1 + 1) * strideW + (x1 + 1)]! -
      sat[y0 * strideW + (x1 + 1)]! -
      sat[(y1 + 1) * strideW + x0]! +
      sat[y0 * strideW + x0]!;
    const localMean = sum / Math.max(1, area);
    const val = localMean - lum[y * width + x]!;
    return val > 0 ? val : 0;
  };

  const ulnarVec: Point2D = { x: p17.x - p5.x, y: p17.y - p5.y };

  // Fate axis (p0 -> p9) unit normal pointing toward thumb side (p2)
  const fateAxisRaw = { x: p9.x - p0.x, y: p9.y - p0.y };
  const fateAxisLen = Math.hypot(fateAxisRaw.x, fateAxisRaw.y) || 1;
  let fateThumbNormal = {
    x: -fateAxisRaw.y / fateAxisLen,
    y: fateAxisRaw.x / fateAxisLen
  };
  const thumbSideDot =
    (p2.x - p0.x) * fateThumbNormal.x + (p2.y - p0.y) * fateThumbNormal.y;
  if (thumbSideDot < 0) {
    fateThumbNormal = { x: -fateThumbNormal.x, y: -fateThumbNormal.y };
  }

  // Anatomical guides built directly from landmarks (handedness-invariant)
  const guides: Record<PalmLineKey, [Point2D, Point2D, Point2D]> = {
    life: [
      lerpPt(lerpPt(p5, p2, 0.36), p0, 0.18),
      lerpPt(lerpPt(p1, p2, 0.25), lerpPt(p9, p0, 0.48), 0.72),
      lerpPt(lerpPt(p0, p1, 0.22), p5, 0.06)
    ],
    head: [
      lerpPt(lerpPt(p5, p2, 0.34), p0, 0.18),
      lerpPt(lerpPt(p9, p13, 0.46), p0, 0.42),
      {
        x: lerpPt(p17, p0, 0.47).x + ulnarVec.x * 0.08,
        y: lerpPt(p17, p0, 0.47).y + ulnarVec.y * 0.08
      }
    ],
    heart: [
      {
        x: lerpPt(p17, p0, 0.27).x + ulnarVec.x * 0.12,
        y: lerpPt(p17, p0, 0.27).y + ulnarVec.y * 0.12
      },
      lerpPt(lerpPt(p13, p9, 0.5), p0, 0.23),
      lerpPt(lerpPt(p5, p9, 0.30), p0, 0.13)
    ],
    fate: [
      lerpPt(p0, p9, 0.11),
      lerpPt(p0, p9, 0.44),
      lerpPt(p0, p9, 0.72)
    ],
    sun: [
      lerpPt(lerpPt(p0, p13, 0.24), lerpPt(p0, p9, 0.28), 0.25),
      lerpPt(p0, p13, 0.56),
      lerpPt(p0, p13, 0.84)
    ],
    mercury: [
      lerpPt(lerpPt(p0, p17, 0.24), lerpPt(p0, p13, 0.26), 0.35),
      lerpPt(p0, p17, 0.56),
      lerpPt(p0, p17, 0.84)
    ]
  };

  const STATIONS = 17;
  const HALF_STEPS = 16;
  const NUM_STATES = HALF_STEPS * 2 + 1;
  const SMOOTH_PENALTY = 0.25;
  const GUIDE_PRIOR_PENALTY = 0.85;
  const MIN_LIFE_THUMB_CLEARANCE = palmWidth * 0.06;

  const result: TracedPalmLines = {};
  const tracedCandidates: Partial<
    Record<
      PalmLineKey,
      {
        rawPath: Point2D[];
        stationValleys: number[];
        meanValley: number;
      }
    >
  > = {};

  for (const key of ["life", "head", "heart", "fate", "sun", "mercury"] as const) {
    const lineMaxOffset =
      key === "head" || key === "fate" ? palmWidth * 0.085 : palmWidth * 0.06;
    const stepSize = lineMaxOffset / HALF_STEPS;
    const [g0, g1, g2] = guides[key];
    const stationPts: Point2D[] = [];
    const normals: Point2D[] = [];

    for (let i = 0; i < STATIONS; i += 1) {
      const t = i / (STATIONS - 1);
      const pt = quadBezier(g0, g1, g2, t);
      const tan = quadBezierTangent(g0, g1, g2, t);
      const len = Math.hypot(tan.x, tan.y) || 1;
      stationPts.push(pt);
      normals.push({ x: -tan.y / len, y: tan.x / len });
    }

    const dp = Array.from({ length: STATIONS }, () =>
      new Float64Array(NUM_STATES)
    );
    const valGrid = Array.from({ length: STATIONS }, () =>
      new Float64Array(NUM_STATES)
    );
    const back = Array.from({ length: STATIONS }, () =>
      new Int16Array(NUM_STATES)
    );

    const evalNode = (
      i: number,
      stateIdx: number
    ): { score: number; valley: number } => {
      const k = stateIdx - HALF_STEPS;
      const offset = k * stepSize;
      const base = stationPts[i]!;
      const norm = normals[i]!;
      const cx = base.x + offset * norm.x;
      const cy = base.y + offset * norm.y;
      if (cx < 0 || cx >= width || cy < 0 || cy >= height) {
        return { score: -100, valley: 0 };
      }
      if (key === "life" && i >= 3) {
        const thumbClearance =
          (cx - p0.x) * fateThumbNormal.x + (cy - p0.y) * fateThumbNormal.y;
        if (thumbClearance < MIN_LIFE_THUMB_CLEARANCE) {
          return { score: -500, valley: 0 };
        }
      }
      // Small 3-tap perpendicular integration for ridge stability
      const vCenter = sampleValley(cx, cy);
      const vMinus = sampleValley(cx - norm.x, cy - norm.y);
      const vPlus = sampleValley(cx + norm.x, cy + norm.y);
      const valleyStrength = vCenter * 0.5 + (vMinus + vPlus) * 0.25;
      const prior = GUIDE_PRIOR_PENALTY * (k / HALF_STEPS) * (k / HALF_STEPS);
      return { score: valleyStrength - prior, valley: valleyStrength };
    };

    for (let s = 0; s < NUM_STATES; s += 1) {
      const { score, valley } = evalNode(0, s);
      dp[0]![s] = score;
      valGrid[0]![s] = valley;
    }

    for (let i = 1; i < STATIONS; i += 1) {
      for (let s = 0; s < NUM_STATES; s += 1) {
        const { score: local, valley } = evalNode(i, s);
        valGrid[i]![s] = valley;
        let bestPrev = -Infinity;
        let bestIdx = s;
        for (let p = 0; p < NUM_STATES; p += 1) {
          const diff = s - p;
          const candidate =
            dp[i - 1]![p]! - SMOOTH_PENALTY * diff * diff;
          if (candidate > bestPrev) {
            bestPrev = candidate;
            bestIdx = p;
          }
        }
        dp[i]![s] = local + bestPrev;
        back[i]![s] = bestIdx;
      }
    }

    let bestFinal = 0;
    let bestScore = -Infinity;
    for (let s = 0; s < NUM_STATES; s += 1) {
      if (dp[STATIONS - 1]![s]! > bestScore) {
        bestScore = dp[STATIONS - 1]![s]!;
        bestFinal = s;
      }
    }

    const rawPath: Point2D[] = new Array(STATIONS);
    const stationValleys: number[] = new Array(STATIONS);
    let currState = bestFinal;
    let valleySum = 0;
    for (let i = STATIONS - 1; i >= 0; i -= 1) {
      const k = currState - HALF_STEPS;
      const offset = k * stepSize;
      const base = stationPts[i]!;
      const norm = normals[i]!;
      rawPath[i] = {
        x: Math.max(0, Math.min(width - 1, base.x + offset * norm.x)),
        y: Math.max(0, Math.min(height - 1, base.y + offset * norm.y))
      };
      const v = valGrid[i]![currState] ?? 0;
      stationValleys[i] = v;
      valleySum += v;
      currState = back[i]![currState]!;
    }

    tracedCandidates[key] = {
      rawPath,
      stationValleys,
      meanValley: valleySum / STATIONS
    };
  }

  const primaryMeans = [
    tracedCandidates.life?.meanValley ?? 0,
    tracedCandidates.head?.meanValley ?? 0,
    tracedCandidates.heart?.meanValley ?? 0
  ].sort((a, b) => a - b);
  const primaryRef = primaryMeans[1] ?? 0;

  const smoothAndSample = (pathPts: Point2D[]): Array<[number, number]> => {
    const smoothed = pathPts.map((pt, idx) => {
      if (idx === 0 || idx === pathPts.length - 1) return pt;
      const prev = pathPts[idx - 1]!;
      const next = pathPts[idx + 1]!;
      return {
        x: prev.x * 0.25 + pt.x * 0.5 + next.x * 0.25,
        y: prev.y * 0.25 + pt.y * 0.5 + next.y * 0.25
      };
    });

    const sampled: Array<[number, number]> = [];
    for (let i = 0; i < smoothed.length; i += 2) {
      const pt = smoothed[i]!;
      sampled.push([
        clamp1000((pt.x / width) * 1000),
        clamp1000((pt.y / height) * 1000)
      ]);
    }
    if (smoothed.length >= 2 && (smoothed.length - 1) % 2 !== 0) {
      const lastPt = smoothed[smoothed.length - 1]!;
      sampled.push([
        clamp1000((lastPt.x / width) * 1000),
        clamp1000((lastPt.y / height) * 1000)
      ]);
    }
    return sampled;
  };

  for (const key of ["life", "head", "heart"] as const) {
    const cand = tracedCandidates[key];
    if (cand) {
      result[key] = smoothAndSample(cand.rawPath);
    }
  }

  // Secondary lines (fate, sun, mercury): only commit if genuinely present in palm creases
  for (const key of ["fate", "sun", "mercury"] as const) {
    const cand = tracedCandidates[key];
    if (!cand) continue;
    const isMinorSecondary = key === "sun" || key === "mercury";
    const stationThresh = isMinorSecondary
      ? Math.max(12, primaryRef * 0.48)
      : Math.max(9, primaryRef * 0.36);
    const meanThresh = isMinorSecondary
      ? Math.max(9.5, primaryRef * 0.40)
      : Math.max(6.5, primaryRef * 0.28);
    const minStrongStations = isMinorSecondary ? 9 : 7;

    const strongCount = cand.stationValleys.filter((v) => v >= stationThresh).length;
    if (strongCount < minStrongStations || cand.meanValley < meanThresh) {
      continue;
    }

    // Trim faint leading/trailing blank skin tails while keeping >= 7 stations
    const tailThresh = key === "fate" ? 4.0 : 3.0;
    let startIdx = 0;
    let endIdx = cand.rawPath.length - 1;
    while (endIdx - startIdx + 1 > 7 && (cand.stationValleys[startIdx] ?? 0) < tailThresh) {
      startIdx += 1;
    }
    while (endIdx - startIdx + 1 > 7 && (cand.stationValleys[endIdx] ?? 0) < tailThresh) {
      endIdx -= 1;
    }

    result[key] = smoothAndSample(cand.rawPath.slice(startIdx, endIdx + 1));
  }

  return result;
}

function canvasToJpegBlob(
  canvas: HTMLCanvasElement,
  quality = JPEG_QUALITY
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (b) => {
        if (b) resolve(b);
        else reject(new Error("ไม่สามารถบีบอัดภาพ JPEG ได้"));
      },
      "image/jpeg",
      quality
    );
  });
}

/**
 * Resizes a selected/captured image to <= 1024px JPEG, validates brightness,
 * runs MediaPipe HandLandmarker pre-screening, and traces anatomical palm lines via DP.
 */
function dist2D(
  a: { x: number; y: number },
  b: { x: number; y: number }
): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

/**
 * Rotation-invariant 2D cross-product handedness detector for open palms facing rear camera.
 * Image coordinates: +x right, +y down -> sinTheta <= -0.12 = right palm, >= 0.12 = left palm.
 */
export function inferPalmSideFromLandmarks(
  landmarks: Array<{ x: number; y: number; z?: number }>
): "right" | "left" | "unknown" {
  if (!landmarks || landmarks.length < 18) {
    return "unknown";
  }
  const p0 = landmarks[0];
  const p5 = landmarks[5];
  const p17 = landmarks[17];
  if (!p0 || !p5 || !p17) {
    return "unknown";
  }
  const vx = p5.x - p0.x;
  const vy = p5.y - p0.y;
  const wx = p17.x - p0.x;
  const wy = p17.y - p0.y;
  const norm = Math.hypot(vx, vy) * Math.hypot(wx, wy);
  if (norm < 1e-6) {
    return "unknown";
  }
  const cross = vx * wy - vy * wx;
  const sinTheta = cross / norm;
  if (sinTheta <= -0.12) return "right";
  if (sinTheta >= 0.12) return "left";
  return "unknown";
}

/**
 * Pure frame alignment evaluator for live camera auto-capture.
 * Works both on live browser probe canvases and in Node unit tests.
 */
export function evaluateLivePalmAlignment(
  landmarks: Array<{ x: number; y: number; z?: number }> | null,
  avgBrightness: number,
  handSide: "right" | "left",
  _aspectRatio = 1
): LivePalmEvaluation {
  if (avgBrightness < 26) {
    return {
      status: "adjust",
      hintTh: "แสงมืดไปนิด ขยับเข้าหาแสงสว่างอีกหน่อยค่ะ",
      palmCenter: null,
      score: 0.15,
      landmarks: null
    };
  }

  if (!landmarks || landmarks.length < 21) {
    return {
      status: "searching",
      hintTh: "วางฝ่ามือให้อยู่ในกรอบสีทอง...",
      palmCenter: null,
      score: 0,
      landmarks: null
    };
  }

  const p0 = landmarks[0]!;
  const palmIndices = [0, 2, 5, 9, 13, 17] as const;

  let minX = 1;
  let maxX = 0;
  let minY = 1;
  let maxY = 0;
  for (const pt of landmarks) {
    if (pt.x < minX) minX = pt.x;
    if (pt.x > maxX) maxX = pt.x;
    if (pt.y < minY) minY = pt.y;
    if (pt.y > maxY) maxY = pt.y;
  }

  const centerNodes = [landmarks[0]!, landmarks[5]!, landmarks[9]!, landmarks[13]!, landmarks[17]!];
  const palmCenter: Point2D = {
    x: centerNodes.reduce((s, p) => s + p.x, 0) / centerNodes.length,
    y: centerNodes.reduce((s, p) => s + p.y, 0) / centerNodes.length
  };

  // Check if at least 3 fingers (index/middle/ring) are reasonably extended (open palm vs fist)
  const fingerPairs: Array<[number, number]> = [
    [8, 5],
    [12, 9],
    [16, 13]
  ];
  let extendedCount = 0;
  for (const [tipIdx, mcpIdx] of fingerPairs) {
    const mcpDist = dist2D(landmarks[mcpIdx]!, p0);
    const tipDist = dist2D(landmarks[tipIdx]!, p0);
    if (mcpDist > 0.01 && tipDist / mcpDist >= 1.32) {
      extendedCount += 1;
    }
  }
  if (extendedCount < 3) {
    return {
      status: "adjust",
      hintTh: "แบฝ่ามือและกางนิ้วออกเล็กน้อยค่ะ",
      palmCenter,
      score: 0.35,
      landmarks
    };
  }

  // Ensure key palm base/knuckle landmarks do not clip viewport edges
  for (const idx of palmIndices) {
    const pt = landmarks[idx]!;
    if (pt.x < 0.03 || pt.x > 0.97 || pt.y < 0.03 || pt.y > 0.97) {
      return {
        status: "adjust",
        hintTh: "ขยับมือให้อยู่ในกรอบทั้งหมด ไม่ตกขอบค่ะ",
        palmCenter,
        score: 0.45,
        landmarks
      };
    }
  }

  const spanX = maxX - minX;
  const spanY = maxY - minY;
  if (spanY < 0.3) {
    return {
      status: "adjust",
      hintTh: "ขยับฝ่ามือเข้ามาใกล้กรอบอีกนิดค่ะ",
      palmCenter,
      score: 0.55,
      landmarks
    };
  }
  if (spanY > 0.94 || spanX > 0.94) {
    return {
      status: "adjust",
      hintTh: "ถอยมือห่างออกอีกเล็กน้อยค่ะ",
      palmCenter,
      score: 0.55,
      landmarks
    };
  }

  if (Math.abs(palmCenter.x - 0.5) > 0.21 || Math.abs(palmCenter.y - 0.55) > 0.22) {
    return {
      status: "adjust",
      hintTh: "เลื่อนฝ่ามือให้ตรงกลางกรอบค่ะ",
      palmCenter,
      score: 0.65,
      landmarks
    };
  }

  const detectedHand = inferPalmSideFromLandmarks(landmarks);
  if (detectedHand !== "unknown" && detectedHand !== handSide) {
    return {
      status: "adjust",
      mismatchDetectedHand: detectedHand,
      hintTh:
        detectedHand === "left"
          ? "ดูเหมือนเป็นมือซ้าย · เปลี่ยนเป็นมือขวา หรือแตะสลับข้าง"
          : "ดูเหมือนเป็นมือขวา · เปลี่ยนเป็นมือซ้าย หรือแตะสลับข้าง",
      palmCenter,
      score: 0.4,
      landmarks
    };
  }

  return {
    status: "aligned",
    mismatchDetectedHand: null,
    hintTh: "ตรงกรอบแล้ว! ถือมือนิ่งๆ กำลังถ่ายอัตโนมัติ...",
    palmCenter,
    score: 1,
    landmarks
  };
}

/**
 * Evaluates a live camera frame off a compact probe canvas using cached MediaPipe HandLandmarker.
 */
export async function detectLivePalmFrame(
  probeCanvas: HTMLCanvasElement,
  handSide: "right" | "left"
): Promise<{ detectorReady: boolean; evaluation: LivePalmEvaluation }> {
  const aspectRatio =
    probeCanvas.height > 0 ? probeCanvas.width / probeCanvas.height : 1;
  const landmarker = await getHandLandmarker();
  if (!landmarker) {
    return {
      detectorReady: false,
      evaluation: {
        status: "searching",
        hintTh: "วางฝ่ามือให้อยู่ในกรอบสีทอง...",
        palmCenter: null,
        score: 0,
        landmarks: null
      }
    };
  }

  const ctx = probeCanvas.getContext("2d", { willReadFrequently: true });
  let avgBrightness = 128;
  if (ctx && probeCanvas.width > 0 && probeCanvas.height > 0) {
    const imgData = ctx.getImageData(
      0,
      0,
      probeCanvas.width,
      probeCanvas.height
    );
    avgBrightness = computeAverageBrightnessFromData(imgData.data);
  }

  if (avgBrightness < 26) {
    return {
      detectorReady: true,
      evaluation: evaluateLivePalmAlignment(
        null,
        avgBrightness,
        handSide,
        aspectRatio
      )
    };
  }

  try {
    const detection = landmarker.detect(probeCanvas);
    const hand = detection?.landmarks?.[0] ?? null;
    return {
      detectorReady: true,
      evaluation: evaluateLivePalmAlignment(
        hand,
        avgBrightness,
        handSide,
        aspectRatio
      )
    };
  } catch {
    return {
      detectorReady: true,
      evaluation: {
        status: "searching",
        hintTh: "วางฝ่ามือให้อยู่ในกรอบสีทอง...",
        palmCenter: null,
        score: 0,
        landmarks: null
      }
    };
  }
}

export async function preparePalmImage(
  file: File,
  expectedHandSide?: "right" | "left"
): Promise<PreparePalmResult> {
  const mime = file.type.toLowerCase();
  const hasSupportedMime =
    mime === "image/jpeg" ||
    mime === "image/jpg" ||
    mime === "image/png" ||
    mime === "image/webp" ||
    mime.startsWith("image/");

  if (!hasSupportedMime) {
    return {
      ok: false,
      code: "INVALID_FILE",
      message: "ไฟล์ที่เลือกไม่ใช่รูปภาพที่รองรับค่ะ",
      tip: "กรุณาเลือกรูปภาพสกุล JPG, PNG หรือ WEBP แล้วลองใหม่อีกครั้ง (ไม่ถูกหักโควตา)"
    };
  }

  let img: HTMLImageElement;
  try {
    img = await loadImageFromFile(file);
  } catch {
    return {
      ok: false,
      code: "INVALID_FILE",
      message: "ไม่สามารถเปิดอ่านรูปภาพนี้ได้ค่ะ",
      tip: "กรุณาถ่ายรูปใหม่หรือเลือกรูปภาพฝ่ามือจากอัลบั้มอีกครั้ง (ไม่ถูกหักโควตา)"
    };
  }

  const naturalW = img.naturalWidth || img.width;
  const naturalH = img.naturalHeight || img.height;
  if (!naturalW || !naturalH) {
    return {
      ok: false,
      code: "INVALID_FILE",
      message: "ขนาดรูปภาพไม่ถูกต้องค่ะ",
      tip: "กรุณาถ่ายหรือเลือกรูปฝ่ามือใหม่อีกครั้ง (ไม่ถูกหักโควตา)"
    };
  }

  const initScale = Math.min(
    1,
    INIT_DETECT_MAX_DIMENSION / Math.max(naturalW, naturalH)
  );
  const initW = Math.max(1, Math.round(naturalW * initScale));
  const initH = Math.max(1, Math.round(naturalH * initScale));

  const initCanvas = document.createElement("canvas");
  initCanvas.width = initW;
  initCanvas.height = initH;
  const initCtx = initCanvas.getContext("2d");
  if (!initCtx) {
    return {
      ok: false,
      code: "INVALID_FILE",
      message: "เบราว์เซอร์ไม่รองรับการประมวลผลรูปภาพ",
      tip: "กรุณาเปิดผ่านเบราว์เซอร์หรือแอป LINE เวอร์ชันล่าสุดค่ะ"
    };
  }

  initCtx.drawImage(img, 0, 0, initW, initH);

  const initImageData = initCtx.getImageData(0, 0, initW, initH);
  const avgBrightness = computeAverageBrightnessFromData(initImageData.data);
  if (avgBrightness < MIN_AVG_BRIGHTNESS) {
    return {
      ok: false,
      code: "TOO_DARK",
      message: "ภาพมืดเกินไปจนมองไม่เห็นเส้นลายมือค่ะ",
      tip: "กรุณาถ่ายในที่มีแสงสว่างเพียงพอหรือเปิดแฟลช แล้วลองใหม่อีกครั้ง (ไม่ถูกหักโควตา)"
    };
  }

  let finalCanvas = initCanvas;
  let width = initW;
  let height = initH;
  let landmarks: PalmLandmarksPayload | null = null;
  let tracedLines: TracedPalmLines | null = null;
  let creaseMapBlob: Blob | null = null;
  let creaseMapDataUrl: string | null = null;
  let annotatedBlob: Blob | null = null;
  let annotatedDataUrl: string | null = null;
  let detectorMode: "mediapipe" | "server_fallback" = "server_fallback";

  try {
    const landmarker = await getHandLandmarker();
    if (landmarker) {
      const detection = landmarker.detect(initCanvas);
      const hands = detection?.landmarks ?? [];
      if (hands.length === 0) {
        return {
          ok: false,
          code: "NOT_A_PALM",
          message: "ยังไม่พบฝ่ามือชัดเจนในภาพนี้ค่ะ",
          tip: "กางนิ้วมือออกเล็กน้อย หงายฝ่ามือให้เต็มกรอบในที่มีแสงสว่าง แล้วลองถ่ายใหม่อีกครั้ง (ไม่ถูกหักโควตา)"
        };
      }
      const rawHand = hands[0]!;
      if (rawHand.length >= 18) {
        const wrist = rawHand[0]!;
        let openFingers = 0;
        for (const [tipIdx, mcpIdx] of [
          [8, 5],
          [12, 9],
          [16, 13]
        ] as const) {
          const mcpDist = dist2D(rawHand[mcpIdx]!, wrist);
          const tipDist = dist2D(rawHand[tipIdx]!, wrist);
          if (mcpDist > 0.01 && tipDist / mcpDist >= 1.25) {
            openFingers += 1;
          }
        }
        if (openFingers < 2) {
          return {
            ok: false,
            code: "NOT_A_PALM",
            message: "ดูเหมือนมือจะกำหรือพับนิ้วอยู่ ยังไม่เห็นฝ่ามือชัดเจนค่ะ",
            tip: "กรุณาแบฝ่ามือและกางนิ้วออกเล็กน้อย แล้วถ่ายหรือเลือกรูปใหม่อีกครั้ง (ไม่ถูกหักโควตา)"
          };
        }

        if (expectedHandSide) {
          const detectedHand = inferPalmSideFromLandmarks(rawHand);
          if (detectedHand !== "unknown" && detectedHand !== expectedHandSide) {
            return {
              ok: false,
              code: "WRONG_HAND",
              detectedHand,
              message:
                detectedHand === "left"
                  ? "ภาพนี้ดูเหมือนฝ่ามือซ้าย แต่คุณเลือกดูมือขวาไว้นะคะ"
                  : "ภาพนี้ดูเหมือนฝ่ามือขวา แต่คุณเลือกดูมือซ้ายไว้นะคะ",
              tip: "แตะปุ่มสลับข้างด้านล่างเพื่อวิเคราะห์ทันที หรือส่งภาพมือข้างที่เลือกไว้ใหม่ (ไม่ถูกหักโควตา)"
            };
          }
        }
      }
      detectorMode = "mediapipe";

      // Smart Crop around all 21 landmarks with +16% horizontal and +14% vertical safe margin
      let minPxX = initW;
      let maxPxX = 0;
      let minPxY = initH;
      let maxPxY = 0;
      for (const lm of rawHand) {
        const px = lm.x * initW;
        const py = lm.y * initH;
        if (px < minPxX) minPxX = px;
        if (px > maxPxX) maxPxX = px;
        if (py < minPxY) minPxY = py;
        if (py > maxPxY) maxPxY = py;
      }

      const bboxW = Math.max(32, maxPxX - minPxX);
      const bboxH = Math.max(32, maxPxY - minPxY);
      const padX = bboxW * 0.16;
      const padY = bboxH * 0.14;

      const cropX = Math.max(0, Math.floor(minPxX - padX));
      const cropY = Math.max(0, Math.floor(minPxY - padY));
      const cropRight = Math.min(initW, Math.ceil(maxPxX + padX));
      const cropBottom = Math.min(initH, Math.ceil(maxPxY + padY));
      const cropW = Math.max(32, cropRight - cropX);
      const cropH = Math.max(32, cropBottom - cropY);

      const cropOutScale = Math.min(1, MAX_DIMENSION / Math.max(cropW, cropH));
      width = Math.max(1, Math.round(cropW * cropOutScale));
      height = Math.max(1, Math.round(cropH * cropOutScale));

      const cropCanvas = document.createElement("canvas");
      cropCanvas.width = width;
      cropCanvas.height = height;
      const cropCtx = cropCanvas.getContext("2d");
      if (cropCtx) {
        cropCtx.drawImage(
          initCanvas,
          cropX,
          cropY,
          cropW,
          cropH,
          0,
          0,
          width,
          height
        );
        finalCanvas = cropCanvas;

        const remappedHand = rawHand.map((lm) => ({
          x: Math.max(0, Math.min(1, (lm.x * initW - cropX) / cropW)),
          y: Math.max(0, Math.min(1, (lm.y * initH - cropY) / cropH)),
          z: lm.z
        }));

        const cropImageData = cropCtx.getImageData(0, 0, width, height);
        landmarks = extractNormalizedLandmarks(remappedHand);
        tracedLines = tracePalmLinesFromImageData(cropImageData, remappedHand);

        // Apply gentle exposure + clarity color enhancement to finalCanvas before annotated/upload exports
        const enhancedPixels = enhancePalmColorImageData(cropImageData);
        const enhancedImgData = new ImageData(
          new Uint8ClampedArray(enhancedPixels),
          width,
          height
        );
        cropCtx.putImageData(enhancedImgData, 0, 0);
      }
    }
  } catch {
    landmarks = null;
    tracedLines = null;
    creaseMapBlob = null;
    creaseMapDataUrl = null;
    annotatedBlob = null;
    annotatedDataUrl = null;
    detectorMode = "server_fallback";
  }

  // Ensure server fallback also respects MAX_DIMENSION <= 1024px and receives color enhancement
  if (finalCanvas === initCanvas) {
    if (Math.max(initW, initH) > MAX_DIMENSION) {
      const fbScale = MAX_DIMENSION / Math.max(initW, initH);
      width = Math.max(1, Math.round(initW * fbScale));
      height = Math.max(1, Math.round(initH * fbScale));
      const fbCanvas = document.createElement("canvas");
      fbCanvas.width = width;
      fbCanvas.height = height;
      const fbCtx = fbCanvas.getContext("2d");
      if (fbCtx) {
        fbCtx.drawImage(initCanvas, 0, 0, width, height);
        finalCanvas = fbCanvas;
      }
    }
    const fbCtx = finalCanvas.getContext("2d");
    if (fbCtx) {
      const fbData = fbCtx.getImageData(0, 0, width, height);
      const enhancedFb = enhancePalmColorImageData(fbData);
      fbCtx.putImageData(
        new ImageData(new Uint8ClampedArray(enhancedFb), width, height),
        0,
        0
      );
    }
  }

  // Build <= 512px studio B&W CLAHE crease map with palmBox feathering from finalCanvas
  try {
    const cmScale = Math.min(
      1,
      CREASE_MAP_MAX_DIMENSION / Math.max(width, height)
    );
    const cmW = Math.max(1, Math.round(width * cmScale));
    const cmH = Math.max(1, Math.round(height * cmScale));
    const cmCanvas = document.createElement("canvas");
    cmCanvas.width = cmW;
    cmCanvas.height = cmH;
    const cmCtx = cmCanvas.getContext("2d");
    if (cmCtx) {
      cmCtx.drawImage(finalCanvas, 0, 0, cmW, cmH);
      const cmRaw = cmCtx.getImageData(0, 0, cmW, cmH);
      const cmPixels = buildPalmCreaseMapImageData(
        cmRaw,
        landmarks?.palmBox ?? null
      );
      cmCtx.putImageData(
        new ImageData(new Uint8ClampedArray(cmPixels), cmW, cmH),
        0,
        0
      );
      creaseMapBlob = await canvasToJpegBlob(cmCanvas, CREASE_MAP_JPEG_QUALITY);
      creaseMapDataUrl = cmCanvas.toDataURL(
        "image/jpeg",
        CREASE_MAP_JPEG_QUALITY
      );
    }
  } catch {
    creaseMapBlob = null;
    creaseMapDataUrl = null;
  }

  // Render ref-style labeled diagram (hairlines + side gutter Thai callouts) for LINE Flex & History
  if (tracedLines) {
    try {
      const annScale = Math.min(
        1,
        ANNOTATED_MAX_DIMENSION / Math.max(width, height)
      );
      const annW = Math.max(1, Math.round(width * annScale));
      const annH = Math.max(1, Math.round(height * annScale));
      const palmScaledCanvas = document.createElement("canvas");
      palmScaledCanvas.width = annW;
      palmScaledCanvas.height = annH;
      const palmScaledCtx = palmScaledCanvas.getContext("2d");
      if (palmScaledCtx) {
        palmScaledCtx.drawImage(finalCanvas, 0, 0, annW, annH);
        const annotatedLineResults: PalmLineResult[] = (
          ["life", "head", "heart", "fate", "sun", "mercury"] as const
        ).map((lineId) => {
          const pts = tracedLines?.[lineId];
          return {
            id: lineId,
            nameTh: LINE_LABELS[lineId],
            color: LINE_CANVAS_COLORS[lineId],
            visible: Boolean(pts && pts.length >= 2),
            points: pts ?? [],
            traitSummary: "",
            interpretation: ""
          };
        });
        const annCanvas = document.createElement("canvas");
        paintPalmCanvas(
          annCanvas,
          palmScaledCanvas,
          annotatedLineResults,
          "overview",
          { showCallouts: true }
        );
        annotatedBlob = await canvasToJpegBlob(
          annCanvas,
          ANNOTATED_JPEG_QUALITY
        );
        annotatedDataUrl = annCanvas.toDataURL(
          "image/jpeg",
          ANNOTATED_JPEG_QUALITY
        );
      }
    } catch {
      annotatedBlob = null;
      annotatedDataUrl = null;
    }
  }

  const [blob, dataUrl] = await Promise.all([
    canvasToJpegBlob(finalCanvas, JPEG_QUALITY),
    Promise.resolve(finalCanvas.toDataURL("image/jpeg", JPEG_QUALITY))
  ]);
  const commaIdx = dataUrl.indexOf(",");
  const base64 = commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl;

  return {
    ok: true,
    blob,
    base64,
    dataUrl,
    creaseMapBlob,
    creaseMapDataUrl,
    annotatedBlob,
    annotatedDataUrl,
    width,
    height,
    landmarks,
    tracedLines,
    detectorMode
  };
}
