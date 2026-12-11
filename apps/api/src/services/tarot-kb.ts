import fs from "node:fs";
import path from "node:path";
import { getPool } from "../db/pool.js";
import { repoRoot } from "../env.js";

export type SpreadType =
  | "1_card"
  | "3_cards"
  | "5_cards"
  | "10_cards"
  | "love_couple"
  | "zodiac_forecast";
export type CardOrientation = "upright" | "reversed";

export interface SpreadDefinition {
  id: SpreadType;
  name: string;
  description: string;
  cardCount: number;
  positions: string[];
}

export interface TarotAspectMeaning {
  general: string;
  love: string;
  work: string;
  finance: string;
}

export interface TarotCardRow {
  card_id: number;
  name_en: string;
  name_th: string;
  arcana: "major" | "minor";
  keywords_upright: string[];
  keywords_reversed: string[];
  meaning_upright: TarotAspectMeaning;
  meaning_reversed: TarotAspectMeaning;
  image_filename: string;
}

export interface DrawnCardInput {
  cardId: number;
  orientation: CardOrientation;
}

export interface EnrichedDrawnCard {
  positionIndex: number;
  positionLabel: string;
  cardId: number;
  nameEn: string;
  nameTh: string;
  arcana: "major" | "minor";
  orientation: CardOrientation;
  orientationLabel: string;
  keywords: string[];
  meaning: TarotAspectMeaning;
  imageFilename: string;
}

let cachedSpreads: Record<SpreadType, SpreadDefinition> | null = null;

export function getTarotSpreads(): Record<SpreadType, SpreadDefinition> {
  if (!cachedSpreads) {
    const spreadsPath = path.join(repoRoot, "data/tarot_spreads.json");
    const parsed = JSON.parse(fs.readFileSync(spreadsPath, "utf-8")) as {
      spreads: Record<SpreadType, SpreadDefinition>;
    };
    cachedSpreads = parsed.spreads;
  }
  return cachedSpreads;
}

export function getSpreadById(spreadType: SpreadType): SpreadDefinition {
  const spreads = getTarotSpreads();
  const spread = spreads[spreadType];
  if (!spread) {
    throw new Error(`Unknown spread_type: ${spreadType}`);
  }
  return spread;
}

export async function getTarotCardsByIds(
  cardIds: number[]
): Promise<Map<number, TarotCardRow>> {
  const pool = getPool();
  const res = await pool.query<TarotCardRow>(
    `select
       card_id,
       name_en,
       name_th,
       arcana,
       keywords_upright,
       keywords_reversed,
       meaning_upright,
       meaning_reversed,
       image_filename
     from public.tarot_knowledge_base
     where card_id = any($1::smallint[])`,
    [cardIds]
  );

  const map = new Map<number, TarotCardRow>();
  for (const row of res.rows) {
    map.set(Number(row.card_id), row);
  }
  return map;
}

export function buildEnrichedDrawnCards(
  spread: SpreadDefinition,
  picks: DrawnCardInput[],
  cardMap: Map<number, TarotCardRow>
): EnrichedDrawnCard[] {
  return picks.map((pick, idx) => {
    const card = cardMap.get(pick.cardId);
    if (!card) {
      throw new Error(`Card ID ${pick.cardId} not found in tarot_knowledge_base.`);
    }
    const isUpright = pick.orientation === "upright";
    return {
      positionIndex: idx,
      positionLabel: spread.positions[idx] ?? `ใบที่ ${idx + 1}`,
      cardId: card.card_id,
      nameEn: card.name_en,
      nameTh: card.name_th,
      arcana: card.arcana,
      orientation: pick.orientation,
      orientationLabel: isUpright ? "หัวตั้ง" : "กลับหัว",
      keywords: isUpright ? card.keywords_upright : card.keywords_reversed,
      meaning: isUpright ? card.meaning_upright : card.meaning_reversed,
      imageFilename: card.image_filename
    };
  });
}

export type TarotElement = "fire" | "water" | "air" | "earth";
export type TarotCourtRank = "page" | "knight" | "queen" | "king";

export interface TarotSpreadSynthesis {
  totalCards: number;
  majorCount: number;
  minorCount: number;
  courtCount: number;
  reversedCount: number;
  elementCounts: Record<TarotElement, number>;
  dominantElements: TarotElement[];
  missingElements: TarotElement[];
  repeatedNumbers: Array<{ number: number; count: number; meaningTh: string }>;
  repeatedCourts: Array<{ rank: TarotCourtRank; count: number; meaningTh: string }>;
  timingGuideTh: string;
}

const MAJOR_ARCANA_ELEMENTS: Record<number, TarotElement> = {
  0: "air", // The Fool
  1: "air", // The Magician
  2: "water", // The High Priestess
  3: "earth", // The Empress
  4: "fire", // The Emperor
  5: "earth", // The Hierophant
  6: "air", // The Lovers
  7: "water", // The Chariot
  8: "fire", // Strength
  9: "earth", // The Hermit
  10: "fire", // Wheel of Fortune
  11: "air", // Justice
  12: "water", // The Hanged Man
  13: "water", // Death
  14: "fire", // Temperance
  15: "earth", // The Devil
  16: "fire", // The Tower
  17: "air", // The Star
  18: "water", // The Moon
  19: "fire", // The Sun
  20: "fire", // Judgement
  21: "earth" // The World
};

const ELEMENT_LABEL_TH: Record<TarotElement, string> = {
  fire: "ไฟ(ไม้เท้า)",
  water: "น้ำ(ถ้วย)",
  air: "ลม(ดาบ)",
  earth: "ดิน(เหรียญ)"
};

const MISSING_ELEMENT_MEANING_TH: Record<TarotElement, string> = {
  fire: "ขาดธาตุไฟ(ขาดแรงขับ/ความกล้าลงมือเริ่ม)",
  water: "ขาดธาตุน้ำ(ขาดความอ่อนโยน/เปิดใจ/ฟังความรู้สึก)",
  air: "ขาดธาตุลม(ใช้อารมณ์หรือความเคยชินนำ ขาดแผนที่เป็นระบบ)",
  earth: "ขาดธาตุดิน(คิดหรือคุยเยอะแต่ยังขาดแผนลงมือที่เป็นรูปธรรม)"
};

const ELEMENT_TIMING_TH: Record<TarotElement, string> = {
  fire: "ไฟ(ไม้เท้า)=รวดเร็ว ระดับวัน-สัปดาห์",
  air: "ลม(ดาบ)=ไวปานกลาง ระดับสัปดาห์-1 เดือน",
  water: "น้ำ(ถ้วย)=ค่อยเป็นค่อยไป ระดับเดือน-ฤดูกาล (1-3 เดือน)",
  earth: "ดิน(เหรียญ)=ช้าแต่มั่นคง ระดับหลายเดือน-ครึ่งปีขึ้นไป"
};

const MINOR_NUMBER_MEANING_TH: Record<number, string> = {
  1: "เลข 1 (Ace): จุดเริ่มต้นและโอกาสใหม่เปิดพร้อมกัน",
  2: "เลข 2: ทางเลือก ความร่วมมือ หรือการชั่งใจสองฝั่ง",
  3: "เลข 3: การขยายตัว การร่วมมือ หรือผลลัพธ์เบื้องต้น",
  4: "เลข 4: โครงสร้าง ความนิ่ง พักฐาน หรือยึดติดกรอบเดิม",
  5: "เลข 5: จุดปะทะ ความเปลี่ยนแปลง หรือบททดสอบที่ต้องปรับตัว",
  6: "เลข 6: การคลี่คลาย ความสมดุล และความช่วยเหลือ",
  7: "เลข 7: การประเมิน ทดสอบความอดทน หรือการตัดสินใจเชิงกลยุทธ์",
  8: "เลข 8: การเร่งลงมือ ความเชี่ยวชาญ หรือจังหวะเคลื่อนไหวเร็ว",
  9: "เลข 9: ช่วงใกล้ถึงเป้าหมาย เก็บเกี่ยวผล หรือแรงกดดันก่อนจบ",
  10: "เลข 10: จบวงจรเก่าอย่างสมบูรณ์เพื่อก้าวสู่บทใหม่"
};

const COURT_RANK_MEANING_TH: Record<TarotCourtRank, string> = {
  page: "Page (เด็ก/ผู้ส่งสาร): ข่าวสาร จุดเริ่มเรียนรู้ หรือคนอายุน้อยกว่า",
  knight: "Knight (อัศวิน): การเคลื่อนไหวรวดเร็ว การเดินทาง หรือคนใจร้อนลงมือ",
  queen: "Queen (ราชินี): พลังภายใน การดูแล ความเข้าใจ และผู้หญิงมีบทบาท",
  king: "King (ราชา): อำนาจตัดสินใจ ความรับผิดชอบ และผู้ใหญ่/ผู้มีอิทธิพล"
};

export function classifyTarotCardMeta(cardId: number): {
  element: TarotElement;
  arcana: "major" | "minor";
  minorNumber: number | null;
  courtRank: TarotCourtRank | null;
} {
  if (cardId >= 0 && cardId <= 21) {
    return {
      element: MAJOR_ARCANA_ELEMENTS[cardId] ?? "air",
      arcana: "major",
      minorNumber: null,
      courtRank: null
    };
  }
  const normalizedMinor = Math.max(0, Math.min(55, cardId - 22));
  const suitIdx = Math.floor(normalizedMinor / 14);
  const rankIdx = normalizedMinor % 14;
  const element: TarotElement =
    suitIdx === 0
      ? "fire"
      : suitIdx === 1
        ? "water"
        : suitIdx === 2
          ? "air"
          : "earth";
  if (rankIdx >= 10) {
    const courtRanks: TarotCourtRank[] = ["page", "knight", "queen", "king"];
    return {
      element,
      arcana: "minor",
      minorNumber: null,
      courtRank: courtRanks[rankIdx - 10] ?? "page"
    };
  }
  return {
    element,
    arcana: "minor",
    minorNumber: rankIdx + 1,
    courtRank: null
  };
}

/**
 * Computes spread-level Tarot synthesis (Elemental Dignity, Major/Court/Reversed ratios,
 * repeated numerology patterns, and classical element timing guide).
 */
export function analyzeTarotSpreadSynthesis(
  cards: EnrichedDrawnCard[]
): TarotSpreadSynthesis {
  const elementCounts: Record<TarotElement, number> = {
    fire: 0,
    water: 0,
    air: 0,
    earth: 0
  };
  let majorCount = 0;
  let minorCount = 0;
  let courtCount = 0;
  let reversedCount = 0;

  const numberCounts = new Map<number, number>();
  const courtCounts = new Map<TarotCourtRank, number>();

  for (const card of cards) {
    const meta = classifyTarotCardMeta(card.cardId);
    elementCounts[meta.element] += 1;
    if (card.arcana === "major" || meta.arcana === "major") {
      majorCount += 1;
    } else {
      minorCount += 1;
    }
    if (meta.courtRank) {
      courtCount += 1;
      courtCounts.set(meta.courtRank, (courtCounts.get(meta.courtRank) ?? 0) + 1);
    } else if (meta.minorNumber !== null) {
      numberCounts.set(meta.minorNumber, (numberCounts.get(meta.minorNumber) ?? 0) + 1);
    }
    if (card.orientation === "reversed") {
      reversedCount += 1;
    }
  }

  const allElements: TarotElement[] = ["fire", "water", "air", "earth"];
  const maxElCount = Math.max(...allElements.map((e) => elementCounts[e]));
  const dominantElements =
    maxElCount > 0 ? allElements.filter((e) => elementCounts[e] === maxElCount) : [];
  const missingElements =
    cards.length >= 3 ? allElements.filter((e) => elementCounts[e] === 0) : [];

  const repeatedNumbers = Array.from(numberCounts.entries())
    .filter(([, count]) => count >= 2)
    .sort((a, b) => b[1] - a[1] || a[0] - b[0])
    .map(([number, count]) => ({
      number,
      count,
      meaningTh: MINOR_NUMBER_MEANING_TH[number] ?? `เลข ${number} เด่นซ้ำ`
    }));

  const repeatedCourts = Array.from(courtCounts.entries())
    .filter(([, count]) => count >= 2)
    .sort((a, b) => b[1] - a[1])
    .map(([rank, count]) => ({
      rank,
      count,
      meaningTh: COURT_RANK_MEANING_TH[rank]
    }));

  const timingGuideTh =
    dominantElements.length > 0
      ? dominantElements.map((e) => ELEMENT_TIMING_TH[e]).join(" / ")
      : "จังหวะขึ้นอยู่กับการตัดสินใจลงมือจริงช่วง 1-3 เดือน";

  return {
    totalCards: cards.length,
    majorCount,
    minorCount,
    courtCount,
    reversedCount,
    elementCounts,
    dominantElements,
    missingElements,
    repeatedNumbers,
    repeatedCourts,
    timingGuideTh
  };
}

/**
 * Formats spread synthesis into a concise Thai prompt block for both Silent and Voice modes.
 */
export function formatTarotSynthesisForPrompt(
  cards: EnrichedDrawnCard[],
  question?: string
): string {
  if (cards.length === 0) return "";
  const syn = analyzeTarotSpreadSynthesis(cards);
  const insights: string[] = [];

  if (syn.totalCards >= 3) {
    if (syn.majorCount / syn.totalCards >= 0.5) {
      insights.push(
        `ไพ่ใหญ่เด่น (${syn.majorCount}/${syn.totalCards} ใบ) — เป็นจุดเปลี่ยนชะตาสำคัญที่คุมยาก`
      );
    } else if (syn.majorCount === 0) {
      insights.push(
        "ไพ่เล็กทั้งหมด — เป็นเรื่องชีวิตประจำวันที่ปรับแก้และลงมือเปลี่ยนเองได้"
      );
    }
  }

  if (syn.courtCount >= 2 || (syn.totalCards >= 3 && syn.courtCount / syn.totalCards >= 0.4)) {
    insights.push(
      `ไพ่บุคคลเด่น (${syn.courtCount} ใบ) — สถานการณ์ผูกกับคนรอบตัว ผู้ใหญ่ หรืออีกฝ่ายมากกว่าตัวเราคนเดียว`
    );
  }

  if (syn.reversedCount >= 2 && syn.reversedCount / syn.totalCards >= 0.5) {
    insights.push(
      `ไพ่กลับหัวเยอะ (${syn.reversedCount}/${syn.totalCards} ใบ) — พลังงานติดขัดภายใน ชะลอ หรือยังไม่ถึงจังหวะเปิดเผย`
    );
  }

  const elSummary = (["fire", "water", "air", "earth"] as const)
    .map((e) => `${ELEMENT_LABEL_TH[e]}=${syn.elementCounts[e]}`)
    .join(" · ");
  const domText =
    syn.dominantElements.length > 0
      ? `เด่น: ${syn.dominantElements.map((e) => ELEMENT_LABEL_TH[e]).join(", ")}`
      : "";
  const missText =
    syn.missingElements.length > 0
      ? `ขาด: ${syn.missingElements.map((e) => MISSING_ELEMENT_MEANING_TH[e]).join("; ")}`
      : "";
  const elementLine = `ดุลธาตุ: ${elSummary}${domText ? ` | ${domText}` : ""}${missText ? ` | ${missText}` : ""}`;

  const patternParts: string[] = [];
  if (syn.repeatedNumbers.length > 0) {
    patternParts.push(
      syn.repeatedNumbers.map((r) => `${r.meaningTh} (${r.count} ใบ)`).join("; ")
    );
  }
  if (syn.repeatedCourts.length > 0) {
    patternParts.push(
      syn.repeatedCourts.map((c) => `${c.meaningTh} (${c.count} ใบ)`).join("; ")
    );
  }

  const asksTiming = Boolean(
    question && /เมื่อไหร่|เมื่อไร|นานไหม|กี่เดือน|กี่วัน|ช่วงไหน|ตอนไหน/u.test(question)
  );
  const timingLine = asksTiming
    ? `จังหวะเวลาตามธาตุเด่น (คำถามถามเรื่องเวลา — ตอบช่วงเวลาให้ชัดเจน): ${syn.timingGuideTh}`
    : `จังหวะเวลาตามธาตุเด่น: ${syn.timingGuideTh}`;

  const lines = [
    "[พลังรวมทั้งกระดาน (Master Spread Synthesis)]",
    ...insights.map((line) => `- ${line}`),
    `- ${elementLine}`,
    patternParts.length > 0 ? `- เลข/กลุ่มไพ่ซ้ำ: ${patternParts.join(" | ")}` : "",
    `- ${timingLine}`
  ].filter(Boolean);

  return lines.join("\n");
}

export function formatTarotReadingForModel(
  spread: SpreadDefinition,
  cards: EnrichedDrawnCard[]
): string {
  const pacingHint =
    spread.cardCount >= 5
      ? `พูดจังหวะธรรมชาติ กระชับ ฟังลื่นไหล (ห้ามพูดเนิบช้าหรือรัวเกินไป) แปลงความหมายไพ่เป็นภาษาพูดไทยสมัยใหม่ที่เข้าใจง่าย ห้ามอ่านก๊อปคำภาษาเขียนจากตำรา (เช่น ห้ามพูดว่า 'บ่งบอกถึงเกณฑ์', 'บ่งชี้ว่า', 'อย่างไรรึคะ') เล่าใบเด่นสุด 2-3 ประเด็นแรกให้จบใน ~25-35 วินาที พร้อมผสานภาพรวมทั้งกระดาน แล้วถามสั้นๆ ว่า "ตรงกับที่เจออยู่ตอนนี้ไหมคะ อยากฟังใบที่เหลือต่อไหม"`
      : "พูดจังหวะธรรมชาติ กระชับ ลื่นไหล จบทั้งรอบใน ~25-35 วินาที แปลงความหมายไพ่เป็นภาษาพูดไทยสมัยใหม่ที่ตรงกับคำถามจริง ห้ามอ่านก๊อปคำภาษาเขียนจากตำรา (ห้ามพูดคำแข็งอย่าง 'บ่งบอกถึงเกณฑ์', 'บ่งชี้ว่า', 'อย่างไรรึคะ', 'ปัจจัยที่เป็นเหตุเป็นผล') อ่านครบทุกใบแบบกระชับ ใบละ 1-2 ประโยคสั้นๆ เรียกชื่อไพ่เป็นภาษาไทยสม่ำเสมอ ผสานภาพรวมและปิดด้วยแนวทางที่ทำได้จริง 1 ประโยค แล้วถามกลับสั้นๆ เช่น 'ฟังแล้วตรงกับตอนนี้ไหมคะ หรืออยากเจาะใบไหนเพิ่มดีคะ' (ห้ามชวนปิดสาย ห้ามใช้ Markdown)";

  const synthesisBlock = formatTarotSynthesisForPrompt(cards);

  const lines: string[] = [
    `[ผลไพ่จากระบบ — รูปแบบ: ${spread.name}]`,
    pacingHint,
    synthesisBlock
  ].filter(Boolean);

  for (const c of cards) {
    const cues = [
      c.meaning.general,
      `รัก: ${c.meaning.love}`,
      `งาน: ${c.meaning.work}`,
      `เงิน: ${c.meaning.finance}`
    ].join(" | ");
    lines.push(
      `ตำแหน่ง "${c.positionLabel}": ${c.nameTh} [${c.orientationLabel}] — คีย์เวิร์ด: ${c.keywords.slice(0, 3).join(", ")} | ${cues}`
    );
  }

  return lines.join("\n");
}
