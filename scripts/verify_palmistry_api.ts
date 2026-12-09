import assert from "node:assert/strict";
import {
  deletePalmImageFile,
  extractPalmImageFilename,
  getPalmStorageStats,
  isValidPalmImageFilename,
  MAX_STORED_PALM_IMAGE_BYTES,
  PALM_IMAGE_FILENAME_REGEX,
  readPalmImageFile,
  savePalmImageFile
} from "../apps/api/src/services/palm-storage.js";
import {
  clampPalmPoints,
  detectImageMimeFromMagicBytes,
  formatPalmToolResponseText,
  getRecentFailedPalmAttempts,
  inferPalmSideFromLandmarkPoints,
  MAX_FAILED_PALM_ATTEMPTS_PER_HOUR,
  MAX_PALM_IMAGE_BYTES,
  normalizePalmAnalysis,
  PalmValidationError,
  recordFailedPalmAttempt,
  resetFailedPalmAttemptsForTests,
  stripThaiGreetingPrefix,
  truncateText,
  validatePalmImageBuffer,
  validatePalmImagePayload
} from "../apps/api/src/services/palmistry.js";
import { buildSessionSummaryFlexMessage } from "../apps/api/src/services/line.js";
import { SessionValidationError } from "../apps/api/src/services/sessions.js";
import {
  buildGeminiToolsForOptions,
  buildOpenAIToolsForOptions,
  triggerPalmScanGeminiTool,
  triggerPalmScanOpenAITool
} from "../apps/api/src/services/voice-session.js";
import {
  computeCurrentAgeBangkok,
  formatPalmistryKbForPrompt,
  PALM_ELEMENTS_KB,
  PALM_MOUNTS_KB
} from "../apps/api/src/services/palmistry-kb.js";
import {
  buildPalmCreaseMapImageData,
  enhancePalmColorImageData,
  evaluateLivePalmAlignment,
  inferPalmSideFromLandmarks,
  tracePalmLinesFromImageData
} from "../apps/liff/src/lib/palm-detector.js";

async function main(): Promise<void> {
  // 1. Magic-byte rejection: HTML, random bytes, oversize (base64 + raw Buffer)
  const htmlBuf = Buffer.from("<html><body>not a palm</body></html>", "utf8");
  assert.throws(
    () => validatePalmImagePayload(htmlBuf.toString("base64"), "image/jpeg"),
    SessionValidationError,
    "Expected HTML base64 payload to be rejected"
  );
  assert.throws(
    () => validatePalmImageBuffer(htmlBuf, "image/jpeg"),
    SessionValidationError,
    "Expected HTML raw buffer to be rejected"
  );

  const randomBuf = Buffer.from([
    0x12, 0x34, 0x56, 0x78, 0x9a, 0xbc, 0xde, 0xf0, 0x01, 0x02, 0x03, 0x04
  ]);
  assert.throws(
    () => validatePalmImagePayload(randomBuf.toString("base64"), "image/png"),
    SessionValidationError,
    "Expected random bytes payload to be rejected"
  );

  // Oversize > 2 MB even with valid JPEG magic bytes
  const oversizedBuf = Buffer.alloc(MAX_PALM_IMAGE_BYTES + 256, 0);
  oversizedBuf[0] = 0xff;
  oversizedBuf[1] = 0xd8;
  oversizedBuf[2] = 0xff;
  assert.throws(
    () => validatePalmImagePayload(oversizedBuf.toString("base64"), "image/jpeg"),
    SessionValidationError,
    "Expected > 2MB base64 image to be rejected"
  );
  assert.throws(
    () => validatePalmImageBuffer(oversizedBuf, "image/jpeg"),
    SessionValidationError,
    "Expected > 2MB buffer image to be rejected"
  );

  // Unsupported declared mimeType
  const validJpegBuf = Buffer.from([
    0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01
  ]);
  assert.throws(
    () => validatePalmImagePayload(validJpegBuf.toString("base64"), "text/html"),
    SessionValidationError,
    "Expected unsupported declared MIME type to be rejected"
  );
  console.log("[verify:palmistry] 1. Magic-byte & oversize rejections: PASS");

  // 2. Valid JPEG, PNG, and WEBP magic-byte acceptance (Buffer + Base64)
  const jpegRes = validatePalmImagePayload(
    validJpegBuf.toString("base64"),
    "image/jpeg"
  );
  assert.equal(jpegRes.mimeType, "image/jpeg");
  assert.equal(jpegRes.buffer.length, validJpegBuf.length);
  assert.equal(validatePalmImageBuffer(validJpegBuf, "image/jpeg").mimeType, "image/jpeg");

  const jpegDataUrlRes = validatePalmImagePayload(
    `data:image/jpeg;base64,${validJpegBuf.toString("base64")}`,
    "image/jpeg"
  );
  assert.equal(jpegDataUrlRes.mimeType, "image/jpeg");

  const validPngBuf = Buffer.from([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d
  ]);
  assert.equal(detectImageMimeFromMagicBytes(validPngBuf), "image/png");
  assert.equal(
    validatePalmImagePayload(validPngBuf.toString("base64"), "image/png").mimeType,
    "image/png"
  );

  const validWebpBuf = Buffer.from("RIFF\x24\x00\x00\x00WEBPVP8 ", "ascii");
  assert.equal(detectImageMimeFromMagicBytes(validWebpBuf), "image/webp");
  assert.equal(
    validatePalmImagePayload(validWebpBuf.toString("base64"), "image/webp").mimeType,
    "image/webp"
  );
  console.log("[verify:palmistry] 2. Valid JPEG/PNG/WEBP header acceptance: PASS");

  // 3. clampPalmPoints bounds & palmBox clamping
  const clampedGlobal = clampPalmPoints([
    [-50, 1200],
    [1500, -10],
    [450.6, 320.2],
    [NaN, 100]
  ]);
  assert.deepEqual(clampedGlobal, [
    [0, 1000],
    [1000, 0],
    [451, 320]
  ]);

  const clampedInBox = clampPalmPoints(
    [
      [10, 10],
      [990, 990],
      [500, 600]
    ],
    [200, 300, 800, 900]
  );
  assert.deepEqual(clampedInBox, [
    [212, 312],
    [788, 888],
    [500, 600]
  ]);
  console.log("[verify:palmistry] 3. clampPalmPoints bounds & palmBox clamping: PASS");

  // 4. tracedLines preference (>= 4 points) vs fallback (< 4 points) + invisible zeroing
  const normalized = normalizePalmAnalysis(
    {
      headline: "สวัสดีค่ะ เส้นสมองเด่นชัดเจนมาก",
      overview: "สวัสดีค่ะคุณมิ้นท์ ภาพรวมลายมือเด่นเรื่องการคิดวิเคราะห์และลงมือทำจริง",
      advice: "สวัสดีค่ะ หมั่นพักผ่อนให้เพียงพอและจัดเวลาดูแลใจตัวเองนะคะ",
      handSummary: "มือขวาสมดุล",
      lines: [
        {
          id: "life",
          visible: true,
          points: [
            [-10, 450],
            [400, 600],
            [450, 750]
          ],
          traitSummary: "ยาวชัดและโค้งโอบเนินศุกร์อย่างสมดุลแข็งแรงมากเป็นพิเศษเลยทีเดียวค่ะ",
          interpretation: "พลังชีวิตดีและอึดต่อการเปลี่ยนแปลง"
        },
        {
          id: "head",
          visible: true,
          points: [
            [350, 460],
            [500, 500],
            [650, 540]
          ],
          traitSummary: "ยาวตรง คิดวิเคราะห์เป็นระบบ",
          interpretation: "ตัดสินใจรอบคอบ"
        },
        {
          id: "heart",
          visible: true,
          points: [
            [700, 380],
            [590, 390],
            [480, 380]
          ],
          traitSummary: "โค้งขึ้นอ่อนโยน",
          interpretation: "จริงใจและใส่ใจคนรอบข้าง"
        },
        {
          id: "fate",
          visible: false,
          points: [
            [500, 300],
            [500, 700]
          ],
          traitSummary: "มองเห็นจาง",
          interpretation: "เส้นจางจึงไม่ขีดเส้น"
        }
      ],
      mounts: [{ nameTh: "เนินพฤหัส", summary: "อิ่มเอิบดี" }]
    },
    {
      handSide: "right",
      palmBox: [100, 200, 900, 900],
      tracedLines: {
        // >= 4 points -> must override Gemini life points and clamp inside palmBox
        life: [
          [50, 440],
          [380, 540],
          [420, 660],
          [460, 770],
          [490, 950]
        ],
        // < 4 points -> must fall back to Gemini head points
        head: [
          [340, 450],
          [480, 480],
          [620, 520]
        ]
      }
    }
  );

  const lifeLine = normalized.lines.find((l) => l.id === "life");
  const headLine = normalized.lines.find((l) => l.id === "head");
  const fateLine = normalized.lines.find((l) => l.id === "fate");
  const sunLine = normalized.lines.find((l) => l.id === "sun");
  const mercuryLine = normalized.lines.find((l) => l.id === "mercury");
  assert.ok(lifeLine && lifeLine.visible);
  assert.equal(lifeLine.color, "#34D399");
  assert.equal(lifeLine.points.length, 5);
  assert.deepEqual(lifeLine.points[0], [112, 440]);
  assert.deepEqual(lifeLine.points[4], [490, 888]);
  assert.ok(lifeLine.traitSummary.length <= 45, `traitSummary too long: ${lifeLine.traitSummary.length}`);

  // head fallback (< 4 traced points) uses Gemini's 3 points
  assert.ok(headLine && headLine.visible);
  assert.deepEqual(headLine.points, [
    [350, 460],
    [500, 500],
    [650, 540]
  ]);

  // fate invisible -> zeroed
  assert.ok(fateLine && !fateLine.visible);
  assert.deepEqual(fateLine.points, []);
  assert.ok(sunLine && !sunLine.visible);
  assert.ok(mercuryLine && !mercuryLine.visible);
  assert.equal(normalized.lines.length, 6);

  // Dual-agreement honesty test for secondary lines:
  // explicit Gemini visible:false overrides tracedLines; visible:true uses >=4 traced points
  const secondaryHonesty = normalizePalmAnalysis(
    {
      headline: "มือขวาสมดุล",
      overview: "ภาพรวมดี",
      advice: "ทำต่อเนื่อง",
      handSummary: "มือขวา",
      lines: [
        { id: "fate", visible: false, points: [[500, 300], [500, 700]], traitSummary: "ไม่ชัด" },
        { id: "sun", visible: true, points: [[380, 450], [385, 650]], traitSummary: "เด่นใต้นิ้วนาง" },
        { id: "mercury", visible: false, points: [], traitSummary: "ไม่ปรากฏชัด" }
      ],
      mounts: []
    },
    {
      handSide: "right",
      palmBox: [100, 200, 900, 900],
      tracedLines: {
        fate: [[500, 750], [500, 620], [500, 500], [500, 380]],
        sun: [[380, 720], [385, 620], [390, 520], [395, 420]]
      }
    }
  );
  const honestFate = secondaryHonesty.lines.find((l) => l.id === "fate");
  const honestSun = secondaryHonesty.lines.find((l) => l.id === "sun");
  assert.ok(honestFate && !honestFate.visible && honestFate.points.length === 0);
  assert.ok(honestSun && honestSun.visible && honestSun.points.length === 4);

  // Greeting prefix stripped from overview/headline/advice
  assert.equal(
    normalized.overview,
    "ภาพรวมลายมือเด่นเรื่องการคิดวิเคราะห์และลงมือทำจริง"
  );
  assert.equal(normalized.headline, "เส้นสมองเด่นชัดเจนมาก");
  assert.equal(
    normalized.advice,
    "หมั่นพักผ่อนให้เพียงพอและจัดเวลาดูแลใจตัวเองนะคะ"
  );
  assert.equal(
    stripThaiGreetingPrefix("สวัสดีค่ะ คำออยนะคะ เส้นชีวิตของคุณแข็งแรง"),
    "เส้นชีวิตของคุณแข็งแรง"
  );
  assert.ok(truncateText("กขคงจฉชซฌญฎฏฐฑฒณดตถทธนบปผฝพฟภมยรลวศษสหฬอฮ", 20).length <= 20);
  console.log("[verify:palmistry] 4. tracedLines preference, fallback, clamping & greeting strip: PASS");

  // 5. Failed-validation rate limit & PalmValidationError properties
  const testUser = "__verify_palm_rate_limit__";
  resetFailedPalmAttemptsForTests(testUser);
  for (let i = 0; i < MAX_FAILED_PALM_ATTEMPTS_PER_HOUR; i += 1) {
    recordFailedPalmAttempt(testUser);
  }
  assert.equal(
    getRecentFailedPalmAttempts(testUser),
    MAX_FAILED_PALM_ATTEMPTS_PER_HOUR
  );
  resetFailedPalmAttemptsForTests(testUser);

  const err = new PalmValidationError("BACK_OF_HAND", "หลังมือ", "หงายฝ่ามือ");
  assert.equal(err.statusCode, 422);
  assert.equal(err.code, "BACK_OF_HAND");
  assert.equal(err.tip, "หงายฝ่ามือ");
  console.log("[verify:palmistry] 5. Rate-limit tracker & PalmValidationError: PASS");

  // 6. Voice-first palmistry tool declarations & toolResponseText formatting
  assert.equal(triggerPalmScanGeminiTool.name, "trigger_palm_scan");
  assert.deepEqual(triggerPalmScanGeminiTool.parameters.required, ["focus_topic"]);
  assert.equal(triggerPalmScanOpenAITool.name, "trigger_palm_scan");
  assert.deepEqual(triggerPalmScanOpenAITool.parameters.required, ["focus_topic"]);

  const geminiPalmTools = buildGeminiToolsForOptions({
    enableTarotTool: false,
    enablePalmTool: true
  });
  assert.ok(geminiPalmTools && geminiPalmTools[0]?.functionDeclarations?.length === 2);
  const geminiNames = geminiPalmTools[0].functionDeclarations.map((d) => d.name);
  assert.deepEqual(geminiNames, ["trigger_palm_scan", "end_reading_session"]);

  const openAIPalmTools = buildOpenAIToolsForOptions({
    enableTarotTool: false,
    enablePalmTool: true
  });
  assert.ok(openAIPalmTools && openAIPalmTools.length === 2);
  assert.deepEqual(
    openAIPalmTools.map((t) => t.name),
    ["trigger_palm_scan", "end_reading_session"]
  );
  assert.equal(
    buildGeminiToolsForOptions({ enableTarotTool: false, enablePalmTool: false }),
    undefined
  );

  const toolText = formatPalmToolResponseText(normalized);
  assert.ok(toolText.includes("มือขวา"), "Expected right hand label in toolResponseText");
  assert.ok(toolText.includes("เส้นชีวิต"), "Expected life line in toolResponseText");
  assert.ok(toolText.includes("เส้นสมอง"), "Expected head line in toolResponseText");
  assert.ok(toolText.includes("เส้นหัวใจ"), "Expected heart line in toolResponseText");
  assert.ok(toolText.includes("เส้นวาสนา"), "Expected fate line in toolResponseText");
  assert.ok(
    toolText.includes("สิ่งที่ควรระวังช่วงนี้"),
    "Expected caution section in toolResponseText"
  );
  assert.ok(
    toolText.includes("เส้นจาง/มองเห็นไม่ชัดในภาพ"),
    "Expected invisible line honesty note in toolResponseText"
  );
  console.log("[verify:palmistry] 6. trigger_palm_scan tools & formatPalmToolResponseText: PASS");

  // 7. Caution clamping & greeting stripping
  const longCaution = `สวัสดีค่ะ ${"ระวังการเดินทางและตรวจทานเอกสารสัญญาให้รอบคอบ ".repeat(10)}`;
  const normalizedWithCaution = normalizePalmAnalysis(
    {
      headline: "เด่นเรื่องงาน",
      overview: "ภาพรวมดี",
      caution: longCaution,
      advice: "พักผ่อนให้พอ",
      handSummary: "มือขวา",
      lines: [],
      mounts: []
    },
    { handSide: "right" }
  );
  assert.ok(normalizedWithCaution.caution && normalizedWithCaution.caution.length <= 220);
  assert.ok(!normalizedWithCaution.caution.startsWith("สวัสดี"));
  assert.ok(normalized.caution && normalized.caution.length > 0);
  console.log("[verify:palmistry] 7. Caution greeting strip & <= 220 char clamp: PASS");

  // 8. Persistent palm-storage regex, path traversal guard & JPEG roundtrip
  assert.equal(isValidPalmImageFilename("../etc/passwd"), false);
  assert.equal(isValidPalmImageFilename("..\\..\\secret.jpg"), false);
  assert.equal(isValidPalmImageFilename("12345678-1234-1234-1234-123456789012-abcdef0123456789abcdef01.png"), false);
  assert.equal(
    PALM_IMAGE_FILENAME_REGEX.test("12345678-1234-1234-1234-123456789012-abcdef0123456789abcdef01.jpg"),
    true
  );
  assert.equal(
    extractPalmImageFilename("/api/palm-images/12345678-1234-1234-1234-123456789012-abcdef0123456789abcdef01.jpg"),
    "12345678-1234-1234-1234-123456789012-abcdef0123456789abcdef01.jpg"
  );
  assert.equal(extractPalmImageFilename("/api/palm-images/../../etc/passwd"), null);
  assert.equal(await readPalmImageFile("../etc/passwd"), null);

  const testSessionId = "12345678-1234-4234-8234-123456789012";
  await assert.rejects(
    () => savePalmImageFile(testSessionId, Buffer.from("<html></html>", "utf8")),
    /JPEG/
  );
  const bigJpeg = Buffer.alloc(MAX_STORED_PALM_IMAGE_BYTES + 16, 0);
  bigJpeg[0] = 0xff;
  bigJpeg[1] = 0xd8;
  bigJpeg[2] = 0xff;
  await assert.rejects(
    () => savePalmImageFile(testSessionId, bigJpeg),
    /limit/
  );

  const saved = await savePalmImageFile(testSessionId, validJpegBuf);
  try {
    assert.ok(isValidPalmImageFilename(saved.filename));
    assert.equal(saved.publicPath, `/api/palm-images/${saved.filename}`);
    const readBack = await readPalmImageFile(saved.filename);
    assert.ok(readBack && readBack.equals(validJpegBuf));
    const stats = await getPalmStorageStats();
    assert.ok(stats.fileCount >= 1);
    assert.ok(stats.totalBytes >= validJpegBuf.length);
    assert.equal(stats.retentionDays, 30);
  } finally {
    const deleted = await deletePalmImageFile(saved.publicPath);
    assert.equal(deleted, true);
    assert.equal(await readPalmImageFile(saved.filename), null);
  }
  console.log("[verify:palmistry] 8. Palm storage regex, traversal rejection & JPEG roundtrip: PASS");

  // 9. Wrong-hand handedness cross-product & live alignment / server WRONG_HAND error
  const makePalmLandmarks = (side: "right" | "left") => {
    const dir = side === "right" ? 1 : -1;
    const pts: Array<{ x: number; y: number }> = Array.from({ length: 21 }, () => ({
      x: 0.5,
      y: 0.6
    }));
    pts[0] = { x: 0.5, y: 0.8 };
    pts[2] = { x: 0.5 + dir * 0.16, y: 0.65 };
    pts[5] = { x: 0.5 + dir * 0.12, y: 0.45 };
    pts[8] = { x: 0.5 + dir * 0.14, y: 0.22 };
    pts[9] = { x: 0.5, y: 0.43 };
    pts[12] = { x: 0.5, y: 0.19 };
    pts[13] = { x: 0.5 - dir * 0.08, y: 0.46 };
    pts[16] = { x: 0.5 - dir * 0.1, y: 0.23 };
    pts[17] = { x: 0.5 - dir * 0.15, y: 0.51 };
    return pts;
  };
  const rightLm = makePalmLandmarks("right");
  const leftLm = makePalmLandmarks("left");
  const rotatedRightLm = rightLm.map((p) => ({ x: 1 - p.y, y: p.x }));

  assert.equal(inferPalmSideFromLandmarks(rightLm), "right");
  assert.equal(inferPalmSideFromLandmarks(leftLm), "left");
  assert.equal(inferPalmSideFromLandmarks(rotatedRightLm), "right");
  assert.equal(inferPalmSideFromLandmarks([]), "unknown");

  const mismatchEval = evaluateLivePalmAlignment(leftLm, 140, "right", 1);
  assert.equal(mismatchEval.status, "adjust");
  assert.equal(mismatchEval.mismatchDetectedHand, "left");

  const alignedEval = evaluateLivePalmAlignment(rightLm, 140, "right", 1);
  assert.equal(alignedEval.status, "aligned");
  assert.equal(alignedEval.mismatchDetectedHand, null);

  const wrongHandErr = new PalmValidationError("WRONG_HAND", "ผิดข้าง", "สลับข้าง", "left");
  assert.equal(wrongHandErr.statusCode, 422);
  assert.equal(wrongHandErr.code, "WRONG_HAND");
  assert.equal(wrongHandErr.detectedHand, "left");
  console.log("[verify:palmistry] 9. Wrong-hand handedness detection & WRONG_HAND error: PASS");

  // 10. Dual-pass image enhancement & B&W CLAHE crease map + non-crossing DP tracing
  const w = 160;
  const h = 160;
  const rawPixels = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const idx = (y * w + x) * 4;
      // Low-contrast dim warm skin tone + synthetic dark crease along life & fate lines
      let baseR = 95;
      let baseG = 78;
      let baseB = 64;
      // Simulated dark fate crease around x = 80, y = 45..125
      if (Math.abs(x - 80) <= 1 && y >= 45 && y <= 125) {
        baseR = 70;
        baseG = 55;
        baseB = 45;
      }
      // Simulated dark life crease around thumb/venus curve
      const lifeX = 112 - Math.sin(((y - 72) / 60) * Math.PI * 0.5) * 20;
      if (Math.abs(x - lifeX) <= 1 && y >= 72 && y <= 125) {
        baseR = 72;
        baseG = 56;
        baseB = 46;
      }
      rawPixels[idx] = baseR;
      rawPixels[idx + 1] = baseG;
      rawPixels[idx + 2] = baseB;
      rawPixels[idx + 3] = 255;
    }
  }
  const syntheticImageData = { data: rawPixels, width: w, height: h };

  const enhancedColor = enhancePalmColorImageData(syntheticImageData);
  assert.equal(enhancedColor.length, rawPixels.length);
  let rawSum = 0;
  let enhSum = 0;
  for (let i = 0; i < w * h; i += 1) {
    const i4 = i * 4;
    rawSum += rawPixels[i4]!;
    enhSum += enhancedColor[i4]!;
    assert.ok(!Number.isNaN(enhancedColor[i4]!));
    assert.equal(enhancedColor[i4 + 3], 255);
  }
  assert.ok(enhSum > rawSum, "Expected low-light skin exposure to brighten naturally");

  const creaseMap = buildPalmCreaseMapImageData(syntheticImageData);
  assert.equal(creaseMap.length, rawPixels.length);
  let minGray = 255;
  let maxGray = 0;
  for (let i = 0; i < w * h; i += 1) {
    const i4 = i * 4;
    const r = creaseMap[i4]!;
    const g = creaseMap[i4 + 1]!;
    const b = creaseMap[i4 + 2]!;
    assert.equal(r, g, "Crease map must have R === G");
    assert.equal(g, b, "Crease map must have G === B");
    assert.equal(creaseMap[i4 + 3], 255, "Crease map alpha must be 255");
    if (r < minGray) minGray = r;
    if (r > maxGray) maxGray = r;
  }
  assert.ok(maxGray - minGray >= 40, `Expected strong B&W crease contrast, got range ${maxGray - minGray}`);

  const featheredCrease = buildPalmCreaseMapImageData(syntheticImageData, [250, 350, 750, 850]);
  assert.equal(featheredCrease.length, rawPixels.length);
  // Corner background (0, 0) outside palmBox should remain softly attenuated and neutral B&W
  assert.equal(featheredCrease[0], featheredCrease[1]);
  assert.equal(featheredCrease[1], featheredCrease[2]);
  assert.equal(featheredCrease[3], 255);
  assert.ok(featheredCrease[0]! < rawPixels[0]!, "Expected corner outside palmBox to attenuate softly");
  // Interior palm pixel stays sharper/higher than dimmed outer background
  const centerIdx = (Math.floor(h * 0.6) * w + Math.floor(w * 0.45)) * 4;
  assert.ok(
    featheredCrease[centerIdx]! > featheredCrease[0]!,
    "Expected interior palm brightness to stand out over feathered background"
  );
  console.log("[verify:palmistry] 10. Dual-pass color enhance & studio B&W crease map: PASS");

  const traced = tracePalmLinesFromImageData(syntheticImageData, rightLm);
  assert.ok(traced.life && traced.life.length >= 7, "Expected traced life line");
  assert.ok(traced.head && traced.head.length >= 7, "Expected traced head line");
  assert.ok(traced.heart && traced.heart.length >= 7, "Expected traced heart line");
  assert.ok(traced.fate && traced.fate.length >= 7, "Expected traced fate line");
  // Absent secondary creases on uniform blank skin must NOT be fabricated
  assert.equal(traced.sun, undefined, "Expected absent sun line to be omitted");
  assert.equal(traced.mercury, undefined, "Expected absent mercury line to be omitted");

  // With genuine dark sun & mercury creases drawn, secondary valley gate must trace them
  const pixelsWithSix = new Uint8ClampedArray(rawPixels);
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const idx = (y * w + x) * 4;
      // Simulated vertical sun line under right-hand ring finger (p13 at x=0.42*160=67.2 -> ~70)
      if (Math.abs(x - 71) <= 1 && y >= 76 && y <= 116) {
        pixelsWithSix[idx] = 68;
        pixelsWithSix[idx + 1] = 52;
        pixelsWithSix[idx + 2] = 42;
      }
      // Simulated mercury line under right-hand pinky (p17 at x=0.35*160=56)
      if (Math.abs(x - 60) <= 1 && y >= 82 && y <= 118) {
        pixelsWithSix[idx] = 68;
        pixelsWithSix[idx + 1] = 52;
        pixelsWithSix[idx + 2] = 42;
      }
    }
  }
  const tracedSix = tracePalmLinesFromImageData(
    { data: pixelsWithSix, width: w, height: h },
    rightLm
  );
  assert.ok(tracedSix.sun && tracedSix.sun.length >= 4, "Expected real sun crease to be traced");
  assert.ok(tracedSix.mercury && tracedSix.mercury.length >= 4, "Expected real mercury crease to be traced");

  // Faint skin grain variations must NOT falsely trigger sun/mercury
  const pixelsWithFaintNoise = new Uint8ClampedArray(rawPixels);
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const idx = (y * w + x) * 4;
      if ((Math.abs(x - 71) <= 1 || Math.abs(x - 60) <= 1) && y >= 78 && y <= 116) {
        pixelsWithFaintNoise[idx] = 92;
        pixelsWithFaintNoise[idx + 1] = 75;
        pixelsWithFaintNoise[idx + 2] = 61;
      }
    }
  }
  const tracedNoise = tracePalmLinesFromImageData(
    { data: pixelsWithFaintNoise, width: w, height: h },
    rightLm
  );
  assert.equal(tracedNoise.sun, undefined, "Expected faint skin grain NOT to trigger sun line");
  assert.equal(tracedNoise.mercury, undefined, "Expected faint skin grain NOT to trigger mercury line");

  // On right palm (facing camera, thumb on right), lower/mid life line points stay strictly to the thumb side (higher x) of fate line
  const lifeMidX = traced.life![Math.floor(traced.life!.length * 0.7)]![0];
  const fateMidX = traced.fate![Math.floor(traced.fate!.length * 0.3)]![0];
  assert.ok(
    lifeMidX > fateMidX,
    `Expected right-hand life line (${lifeMidX}) to remain on thumb side of fate line (${fateMidX})`
  );
  console.log("[verify:palmistry] 11. CLAHE-boosted 6-line DP tracing, valley gating & non-crossing: PASS");

  // 12. Master Palmistry KB (6 lines, 9 mounts, 4 elements, topic-aware & age-aware)
  assert.equal(PALM_MOUNTS_KB.length, 9);
  assert.equal(PALM_ELEMENTS_KB.length, 4);
  const age = computeCurrentAgeBangkok("1991-05-10");
  assert.ok(age !== null && age >= 30 && age <= 45, `Unexpected age computed: ${age}`);
  assert.equal(computeCurrentAgeBangkok("invalid-date"), null);
  assert.equal(computeCurrentAgeBangkok(null), null);

  for (const topic of [
    "ความรัก & คู่ครอง",
    "การงาน & ความก้าวหน้า",
    "สุขภาพ & พลังชีวิต",
    ""
  ]) {
    const kbText = formatPalmistryKbForPrompt("right", topic, "1991-05-10");
    assert.ok(kbText.length <= 2200, `KB prompt too long (${kbText.length} chars) for topic "${topic}"`);
    assert.ok(!kbText.endsWith("..."), `KB prompt must not truncate for topic "${topic}"`);
    assert.ok(kbText.includes("4ธาตุ"));
    assert.ok(kbText.includes("สีมือ"));
    assert.ok(kbText.includes("9 เนิน"));
    assert.ok(kbText.includes("อังคารกลาง"));
    assert.ok(kbText.includes(`อายุจริงปัจจุบัน ${age} ปี`));
    assert.ok(kbText.includes("ลายมือขาด"));
    assert.ok(kbText.includes("เส้นอาทิตย์"), `Expected เส้นอาทิตย์ in KB for topic "${topic}"`);
    assert.ok(kbText.includes("เส้นพุธ"), `Expected เส้นพุธ in KB for topic "${topic}"`);
  }
  const loveKb = formatPalmistryKbForPrompt("right", "ความรัก & คู่ครอง", "1991-05-10");
  assert.ok(loveKb.includes("สมรส"), "Expected marriage note in love KB");
  const workKb = formatPalmistryKbForPrompt("right", "การงาน & ความก้าวหน้า", "1991-05-10");
  assert.ok(workKb.includes("เส้นอาทิตย์") && workKb.includes("เส้นพุธ"), "Expected sun/mercury lines in work KB");
  console.log("[verify:palmistry] 12. Master Palmistry KB (6 lines, 9 mounts, topic/age aware <= 2200 chars): PASS");

  // 13. LINE Flex summary renders only detected visible lines + single compact muted note for absent lines
  const flex = buildSessionSummaryFlexMessage({
    sessionId: testSessionId,
    readingType: "palmistry",
    headline: "เส้นสมองยาวเด่น",
    spreadName: "หัตถศาสตร์ · มือขวา",
    summary: "ภาพรวมเด่นเรื่องเหตุผล",
    palmImageUrl: `/api/palm-images/${testSessionId}-abcdef0123456789abcdef01.jpg`,
    palmLines: [
      { id: "life", nameTh: "เส้นชีวิต", visible: true, traitSummary: "โค้งกว้าง พลังกายดี" },
      { id: "head", nameTh: "เส้นสมอง", visible: true, traitSummary: "ยาวตรง วิเคราะห์ดี" },
      { id: "heart", nameTh: "เส้นหัวใจ", visible: true, traitSummary: "ตรงชัด ควบคุมอารมณ์ดี" },
      { id: "fate", nameTh: "เส้นวาสนา", visible: true, traitSummary: "พุ่งขึ้นชัด มั่นคง" },
      { id: "sun", nameTh: "เส้นอาทิตย์", visible: false, traitSummary: "ไม่ปรากฏชัดบนภาพ" },
      { id: "mercury", nameTh: "เส้นพุธ", visible: false, traitSummary: "ไม่ปรากฏชัดบนภาพ" }
    ],
    liffUrl: "https://liff.line.me/test",
    assetBaseUrl: "https://mutelive.truebalance-audit.com"
  });
  const flexJson = JSON.stringify(flex);
  assert.ok(flexJson.includes("4 เส้นที่ตรวจพบ"), "Expected 4 detected lines badge in LINE Flex");
  assert.ok(
    flexJson.includes("เส้นอาทิตย์, เส้นพุธ ไม่ปรากฏชัดบนภาพ (ปกติในหลายคน)"),
    "Expected compact note for absent secondary lines in LINE Flex"
  );
  assert.ok(!flexJson.includes(":\"ไม่ปรากฏชัดบนภาพ\""), "Absent lines should not render as full rows");
  assert.equal((flex.contents as { hero?: { aspectRatio?: string } }).hero?.aspectRatio, "4:3");
  console.log("[verify:palmistry] 13. LINE Flex detected-only lines & 4:3 hero aspect ratio: PASS");

  // 14. Server-side rotation-invariant handedness from landmark points
  const toTuples = (pts: Array<{ x: number; y: number }>): Array<[number, number]> =>
    pts.map((p) => [Math.round(p.x * 1000), Math.round(p.y * 1000)]);
  assert.equal(inferPalmSideFromLandmarkPoints(toTuples(rightLm)), "right");
  assert.equal(inferPalmSideFromLandmarkPoints(toTuples(leftLm)), "left");
  assert.equal(inferPalmSideFromLandmarkPoints(toTuples(rotatedRightLm)), "right");
  assert.equal(inferPalmSideFromLandmarkPoints([]), "unknown");
  assert.equal(inferPalmSideFromLandmarkPoints([[500, 800], [600, 600]]), "unknown");
  console.log("[verify:palmistry] 14. Server landmark handedness parity (left/right/rotated): PASS");
}

main().catch((err) => {
  console.error("[verify:palmistry] FAILED:", err);
  process.exit(1);
});
