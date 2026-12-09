import assert from "node:assert/strict";
import { SessionValidationError } from "../apps/api/src/services/sessions.js";
import {
  MAX_STT_AUDIO_BYTES,
  sanitizeThaiSttOutput,
  validateWavAudioBuffer
} from "../apps/api/src/services/voice-stt.js";
import { encodeInt16ChunksToWavBytes } from "../apps/liff/src/lib/audio-pcm.js";
import { shouldTriggerPalmScanFallback } from "../apps/liff/src/hooks/useGeminiLive.js";

async function main(): Promise<void> {
  // 1. WAV encoding & header/sample roundtrip
  const chunk1 = new Int16Array([0, 1200, -1200, 32767]);
  const chunk2 = new Int16Array([-32768, 500, -500]);
  const wavBytes = encodeInt16ChunksToWavBytes([chunk1, chunk2], 16000);
  const totalSamples = chunk1.length + chunk2.length;
  assert.equal(wavBytes.length, 44 + totalSamples * 2);

  const wavBuf = Buffer.from(wavBytes);
  assert.equal(wavBuf.subarray(0, 4).toString("ascii"), "RIFF");
  assert.equal(wavBuf.subarray(8, 12).toString("ascii"), "WAVE");
  assert.equal(wavBuf.readUInt32LE(24), 16000);
  assert.equal(wavBuf.readUInt16LE(34), 16);
  assert.equal(wavBuf.readUInt32LE(40), totalSamples * 2);
  assert.equal(wavBuf.readInt16LE(44 + 6), 32767);
  assert.equal(wavBuf.readInt16LE(44 + 8), -32768);
  console.log("[verify:voice-stt] 1. PCM Int16 -> WAV RIFF encoding roundtrip: PASS");

  // 2. WAV validation: accept valid WAV, reject empty, HTML, oversize, non-WAV
  validateWavAudioBuffer(wavBuf);

  assert.throws(
    () => validateWavAudioBuffer(Buffer.alloc(10)),
    SessionValidationError,
    "Expected short buffer to be rejected"
  );
  assert.throws(
    () => validateWavAudioBuffer(Buffer.from("<html>not audio</html>", "utf8")),
    SessionValidationError,
    "Expected HTML buffer to be rejected"
  );
  const oversized = Buffer.alloc(MAX_STT_AUDIO_BYTES + 16, 0);
  oversized.write("RIFF", 0, "ascii");
  oversized.write("WAVE", 8, "ascii");
  assert.throws(
    () => validateWavAudioBuffer(oversized),
    SessionValidationError,
    "Expected > 2MB WAV buffer to be rejected"
  );
  console.log("[verify:voice-stt] 2. WAV validation & rejection guards: PASS");

  // 3. Thai STT output sanitization
  assert.equal(sanitizeThaiSttOutput("[SILENCE]"), "");
  assert.equal(sanitizeThaiSttOutput("SILENCE"), "");
  assert.equal(sanitizeThaiSttOutput("[noise]"), "");
  assert.equal(sanitizeThaiSttOutput("اه. صح؟"), "");
  assert.equal(sanitizeThaiSttOutput("... ?!"), "");
  assert.equal(
    sanitizeThaiSttOutput('  "อยากดูดวงเรื่องการเงินกับหมอดูคำออยค่ะ"  '),
    "อยากดูดวงเรื่องการเงินกับหมอดูคำออยค่ะ"
  );
  assert.equal(
    sanitizeThaiSttOutput("ทำบุญบริจาคทานได้แล้ว মেরামত ค่ะ"),
    "ทำบุญบริจาคทานได้แล้ว ค่ะ"
  );
  console.log("[verify:voice-stt] 3. Thai STT output sanitization & noise suppression: PASS");

  // 4. Palm scan auto-fallback detector
  assert.equal(
    shouldTriggerPalmScanFallback(
      "ได้เลยค่ะ เดี๋ยวคำออยเปิดหน้าสแกนฝ่ามือให้ดูเรื่องนี้กันนะคะ วางฝ่ามือให้ตรงกรอบได้เลยค่ะ"
    ),
    true,
    "Expected palm scan invite without question guard to trigger auto-fallback"
  );
  assert.equal(
    shouldTriggerPalmScanFallback(
      "สวัสดีค่ะคุณบอส! วันนี้อยากให้คำออยช่วยดูเรื่องไหนเป็นพิเศษคะ? เตรียมฝ่ามือไว้สแกนดูดวงกันได้เลยนะคะ จะดูมือขวาข้างที่ถนัดหรือมือซ้ายดูพื้นดวงดีคะ?"
    ),
    false,
    "Expected opening greeting asking hand preference not to auto-open camera"
  );
  assert.equal(
    shouldTriggerPalmScanFallback(
      "จากเส้นวาสนาและเส้นสมองที่เห็นชัดเจน ช่วงนี้เน้นวางแผนรอบคอบนะคะ"
    ),
    false,
    "Expected normal reading text not to trigger auto-fallback"
  );
  console.log("[verify:voice-stt] 4. Palm scan auto-fallback detector: PASS");
}

main().catch((err) => {
  console.error("[verify:voice-stt] FAILED:", err);
  process.exit(1);
});
