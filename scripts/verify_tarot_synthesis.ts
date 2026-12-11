import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  analyzeTarotSpreadSynthesis,
  classifyTarotCardMeta,
  type EnrichedDrawnCard,
  formatTarotReadingForModel,
  formatTarotSynthesisForPrompt,
  type SpreadDefinition
} from "../apps/api/src/services/tarot-kb.js";
import {
  isPacingCheckNotFarewell,
  looksAbruptlyCutOff,
  sanitizeTranscriptText
} from "../apps/liff/src/hooks/useGeminiLive.js";

interface RawCardJson {
  card_id: number;
  name_en: string;
  name_th: string;
  arcana: "major" | "minor";
  keywords_upright: string[];
  meaning_upright: {
    general: string;
    love: string;
    work: string;
    finance: string;
  };
  image_filename: string;
}

function makeEnrichedCard(
  raw: RawCardJson,
  positionIndex: number,
  orientation: "upright" | "reversed" = "upright"
): EnrichedDrawnCard {
  return {
    positionIndex,
    positionLabel: `ตำแหน่งที่ ${positionIndex + 1}`,
    cardId: raw.card_id,
    nameEn: raw.name_en,
    nameTh: raw.name_th,
    arcana: raw.arcana,
    orientation,
    orientationLabel: orientation === "upright" ? "หัวตั้ง" : "กลับหัว",
    keywords: raw.keywords_upright,
    meaning: raw.meaning_upright,
    imageFilename: raw.image_filename
  };
}

async function main(): Promise<void> {
  const __dirname = path.dirname(fileURLToPath(import.meta.url));
  const cardsPath = path.resolve(__dirname, "../data/tarot_cards.json");
  const allCards = JSON.parse(fs.readFileSync(cardsPath, "utf-8")) as RawCardJson[];
  assert.equal(allCards.length, 78, "Expected 78 cards in tarot_cards.json");

  // 1. Validate classification across all 78 cards
  const elTotals = { fire: 0, water: 0, air: 0, earth: 0 };
  let courtTotals = 0;
  let minorNumberTotals = 0;
  for (const c of allCards) {
    const meta = classifyTarotCardMeta(c.card_id);
    assert.equal(meta.arcana, c.arcana, `Arcana mismatch for card_id ${c.card_id}`);
    elTotals[meta.element] += 1;
    if (meta.courtRank) courtTotals += 1;
    if (meta.minorNumber !== null) minorNumberTotals += 1;
  }
  assert.equal(courtTotals, 16, "Expected 16 court cards");
  assert.equal(minorNumberTotals, 40, "Expected 40 numbered minor cards");
  assert.ok(elTotals.fire > 0 && elTotals.water > 0 && elTotals.air > 0 && elTotals.earth > 0);
  console.log("[verify:tarot] 1. All 78 cards element/rank/court classification: PASS");

  // 2. 3-card love spread with all Swords (Air dominant, missing Water/Fire/Earth)
  const swordsSpread = [
    makeEnrichedCard(allCards[52]!, 0, "upright"), // Three of Swords
    makeEnrichedCard(allCards[54]!, 1, "reversed"), // Five of Swords
    makeEnrichedCard(allCards[58]!, 2, "upright") // Nine of Swords
  ];
  const loveSyn = analyzeTarotSpreadSynthesis(swordsSpread);
  assert.equal(loveSyn.elementCounts.air, 3);
  assert.deepEqual(loveSyn.dominantElements, ["air"]);
  assert.ok(loveSyn.missingElements.includes("water"));
  assert.ok(loveSyn.missingElements.includes("earth"));
  assert.ok(loveSyn.missingElements.includes("fire"));
  const lovePrompt = formatTarotSynthesisForPrompt(swordsSpread, "ความรักช่วงนี้เป็นยังไง");
  assert.ok(lovePrompt.includes("ขาดธาตุน้ำ"), "Expected missing water insight");
  assert.ok(lovePrompt.includes("ลม(ดาบ)=3"), "Expected air=3 count");
  console.log("[verify:tarot] 2. Elemental Dignity & missing-element insight: PASS");

  // 3. 5-card spread with 3 Major Arcana + 2 repeated 5s + 3 reversed cards
  const majorRepeatedSpread = [
    makeEnrichedCard(allCards[10]!, 0, "reversed"), // Wheel of Fortune
    makeEnrichedCard(allCards[16]!, 1, "reversed"), // The Tower
    makeEnrichedCard(allCards[13]!, 2, "upright"), // Death
    makeEnrichedCard(allCards[26]!, 3, "reversed"), // Five of Wands
    makeEnrichedCard(allCards[54]!, 4, "upright") // Five of Swords
  ];
  const majorSyn = analyzeTarotSpreadSynthesis(majorRepeatedSpread);
  assert.equal(majorSyn.majorCount, 3);
  assert.equal(majorSyn.reversedCount, 3);
  assert.ok(majorSyn.repeatedNumbers.some((r) => r.number === 5 && r.count === 2));
  const majorPrompt = formatTarotSynthesisForPrompt(majorRepeatedSpread);
  assert.ok(majorPrompt.includes("ไพ่ใหญ่เด่น (3/5 ใบ)"));
  assert.ok(majorPrompt.includes("ไพ่กลับหัวเยอะ (3/5 ใบ)"));
  assert.ok(majorPrompt.includes("เลข 5"));
  console.log("[verify:tarot] 3. Major ratio, reversed ratio & numerology repeats: PASS");

  // 4. Court-heavy spread + timing question + voice model helper
  const courtSpreadCards = [
    makeEnrichedCard(allCards[35]!, 0, "upright"), // King of Wands
    makeEnrichedCard(allCards[63]!, 1, "upright"), // King of Swords
    makeEnrichedCard(allCards[48]!, 2, "upright") // Queen of Cups
  ];
  const courtPrompt = formatTarotSynthesisForPrompt(courtSpreadCards, "เมื่อไหร่จะได้งานใหม่");
  assert.ok(courtPrompt.includes("ไพ่บุคคลเด่น (3 ใบ)"));
  assert.ok(courtPrompt.includes("คำถามถามเรื่องเวลา"));
  assert.ok(courtPrompt.includes("King"));

  const spreadDef: SpreadDefinition = {
    id: "3_cards",
    name: "เปิดไพ่ 3 ใบ",
    description: "อดีต ปัจจุบัน อนาคต",
    cardCount: 3,
    positions: ["อดีต", "ปัจจุบัน", "อนาคต"]
  };
  const voiceReadingBlock = formatTarotReadingForModel(spreadDef, courtSpreadCards);
  assert.ok(voiceReadingBlock.includes("[พลังรวมทั้งกระดาน (Master Spread Synthesis)]"));
  console.log("[verify:tarot] 4. Court-heavy spread, timing guide & voice model block: PASS");

  // 5. Voice transcript sanitizer (foreign script & broken Thai spacing)
  assert.equal(sanitizeTranscriptText("اه. صح؟"), "", "Expected Arabic ASR noise to collapse to empty");
  assert.equal(sanitizeTranscriptText("  ... ?! "), "", "Expected punctuation residue to collapse to empty");

  const bengaliMixed =
    "ได้เลยค่ะ เดี๋ยวคำ ออย เปิด หน้าสแกน ฝ่ามือ ให้ดู เรื่องนี้ กันนะคะ วาง ฝ่ามือ ให้ตรง กรอบได้ เลยค่ะ মেরামতจากฝ่ามือขวา";
  const cleanedMixed = sanitizeTranscriptText(bengaliMixed);
  assert.ok(!/[\u0980-\u09FF]/u.test(cleanedMixed), "Expected Bengali characters removed");
  assert.ok(cleanedMixed.includes("คำออย"), `Expected 'คำออย' joined in: ${cleanedMixed}`);
  assert.ok(
    cleanedMixed.includes("ได้เลยค่ะ เดี๋ยวคำออย"),
    `Expected space preserved after polite particle in: ${cleanedMixed}`
  );
  assert.ok(
    cleanedMixed.includes("กันนะคะ วางฝ่ามือ"),
    `Expected space preserved after 'นะคะ' in: ${cleanedMixed}`
  );

  const greetingBroken =
    "สวัสดีค่ะ คำออยนะคะ วันนี้ อยาก ให้คำ ออย ช่วย ดูเรื่อง ไหนเป็น พิเศษ คะ?";
  const cleanedGreeting = sanitizeTranscriptText(greetingBroken);
  assert.equal(
    cleanedGreeting,
    "สวัสดีค่ะ คำออยนะคะ วันนี้อยากให้คำออยช่วยดูเรื่องไหนเป็นพิเศษคะ?"
  );
  console.log("[verify:tarot] 5. Voice transcript foreign-script filter & Thai spacing fix: PASS");

  // 6. Voice turn cutoff & pacing-check accidental hang-up guard
  assert.equal(
    looksAbruptlyCutOff(
      "เข้าใจค่ะคุณบอสไพ่เด็กถือไม้เท้าหัวตั้งอาจหมายถึงโอกาสที่เข้ามาในรูปแบบของการได้รับมอบหมายโดยตรงซึ่งอาจไม่ตรงกับความถนัดหรือความรู้สึกของคุณ"
    ),
    true
  );
  assert.equal(
    looksAbruptlyCutOff(
      "พลังรวมทั้งกระดานบ่งชี้ว่ามีโอกาสสูงที่คุณบอสจะได้แสดงบทบาทในสัมมนาครั้งนี้ค่ะฟังแล้วรู้สึกตรงกับ"
    ),
    true
  );
  assert.equal(
    looksAbruptlyCutOff("เข้าใจเลยค่ะคุณบอส เดี๋ยวเซียช่วยดูมุมที่ปรับใช้ได้จริงให้นะคะ"),
    false
  );
  assert.equal(isPacingCheckNotFarewell("จบเนี่ย"), true);
  assert.equal(isPacingCheckNotFarewell("จบ หรือ ยัง"), true);
  assert.equal(isPacingCheckNotFarewell("ขอบคุณมากครับ วางสายเลย"), false);
  console.log("[verify:tarot] 6. Voice turn cutoff & pacing-check guard: PASS");
}

main().catch((err) => {
  console.error("[verify:tarot] FAILED:", err);
  process.exit(1);
});
