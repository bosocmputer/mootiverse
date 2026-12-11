import crypto from "node:crypto";
import { GoogleGenAI, ThinkingLevel } from "@google/genai";
import { getPool } from "../db/pool.js";
import { env } from "../env.js";
import {
  computeThaiAstrology,
  getBirthdayTaksaColors,
  type ThaiAstrologyInfo,
  type ThaiLuckyShirtColors
} from "./astrology.js";
import {
  ensureUser,
  normalizeMemoryState,
  type StyleTone
} from "./memory.js";
import { getLatestReadingsByDiscipline } from "./sessions.js";

export type { ThaiLuckyShirtColors };

export interface BangkokDateInfo {
  dateIso: string;
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  weekdayIndex: number;
  weekdayTh: string;
  formattedDateTh: string;
}

export interface DailyHoroscopePayload {
  dateIso: string;
  formattedDateTh: string;
  weekdayTh: string;
  cardId: number;
  nameTh: string;
  nameEn: string;
  imageFilename: string;
  orientation: "upright" | "reversed";
  orientationLabel: string;
  dailyMessage: string;
  dailyCaution?: string | null;
  luckyTip: string;
  luckyColors: ThaiLuckyShirtColors;
  luckyColorsTitle: string;
  isPersonalizedColors: boolean;
  chosenSlot?: number | null;
}

const THAI_WEEKDAYS = [
  "วันอาทิตย์",
  "วันจันทร์",
  "วันอังคาร",
  "วันพุธ",
  "วันพฤหัสบดี",
  "วันศุกร์",
  "วันเสาร์"
] as const;

const THAI_SHORT_MONTHS = [
  "ม.ค.",
  "ก.พ.",
  "มี.ค.",
  "เม.ย.",
  "พ.ค.",
  "มิ.ย.",
  "ก.ค.",
  "ส.ค.",
  "ก.ย.",
  "ต.ค.",
  "พ.ย.",
  "ธ.ค."
] as const;

export const THAI_DAILY_LUCKY_COLORS: Record<number, ThaiLuckyShirtColors> = {
  0: {
    work: "สีแดง, สีชมพู",
    workHex: "#D9534F",
    money: "สีเขียว, สีดำ",
    moneyHex: "#4CAF50",
    love: "สีขาว, สีครีม",
    loveHex: "#E6D8C3",
    avoid: "สีฟ้า, สีน้ำเงิน",
    avoidHex: "#4A90D9"
  },
  1: {
    work: "สีเขียว, สีส้ม",
    workHex: "#4CAF50",
    money: "สีม่วง, สีส้ม",
    moneyHex: "#9B6BCE",
    love: "สีน้ำเงิน, สีฟ้า",
    loveHex: "#4A90D9",
    avoid: "สีแดง",
    avoidHex: "#D9534F"
  },
  2: {
    work: "สีม่วง, สีเทา",
    workHex: "#9B6BCE",
    money: "สีส้ม, สีทอง",
    moneyHex: "#E09F3E",
    love: "สีแดง, สีชมพู",
    loveHex: "#E07A85",
    avoid: "สีขาว, สีเหลือง",
    avoidHex: "#E8C547"
  },
  3: {
    work: "สีส้ม, สีเหลือง",
    workHex: "#E09F3E",
    money: "สีฟ้า, สีน้ำเงิน",
    moneyHex: "#4A90D9",
    love: "สีขาว, สีเทา",
    loveHex: "#C8C2D6",
    avoid: "สีชมพู",
    avoidHex: "#E07A85"
  },
  4: {
    work: "สีฟ้า, สีน้ำเงิน",
    workHex: "#4A90D9",
    money: "สีเหลือง, สีขาว",
    moneyHex: "#E8C547",
    love: "สีเขียว",
    loveHex: "#6EC29C",
    avoid: "สีม่วง, สีดำ",
    avoidHex: "#7B5EA7"
  },
  5: {
    work: "สีขาว, สีเหลือง",
    workHex: "#E8C547",
    money: "สีเขียว, สีชมพู",
    moneyHex: "#6EC29C",
    love: "สีส้ม, สีทอง",
    loveHex: "#E09F3E",
    avoid: "สีเทา, สีดำ",
    avoidHex: "#6E6A7C"
  },
  6: {
    work: "สีดำ, สีม่วงเข้ม",
    workHex: "#7B5EA7",
    money: "สีแดง, สีฟ้า",
    moneyHex: "#D9534F",
    love: "สีชมพู, สีทอง",
    loveHex: "#E07A85",
    avoid: "สีเขียว",
    avoidHex: "#4CAF50"
  }
};

function buildDateInfoFromParts(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number
): BangkokDateInfo {
  const weekdayIndex = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
  const weekdayTh = THAI_WEEKDAYS[weekdayIndex] ?? "วันอาทิตย์";
  const monthLabel = THAI_SHORT_MONTHS[month - 1] ?? "ม.ค.";
  const buddhistYear = year + 543;
  const dateIso = `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;

  return {
    dateIso,
    year,
    month,
    day,
    hour,
    minute,
    weekdayIndex,
    weekdayTh,
    formattedDateTh: `${weekdayTh}ที่ ${day} ${monthLabel} ${buddhistYear}`
  };
}

/**
 * Returns the current date and wall-clock time in Asia/Bangkok.
 */
export function getBangkokDateInfo(now = new Date()): BangkokDateInfo {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Bangkok",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23"
  }).formatToParts(now);

  const pick = (type: Intl.DateTimeFormatPartTypes): number =>
    Number(parts.find((p) => p.type === type)?.value ?? 0);

  return buildDateInfoFromParts(
    pick("year"),
    pick("month"),
    pick("day"),
    pick("hour"),
    pick("minute")
  );
}

function parseDateInfo(dateIso: string): BangkokDateInfo {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateIso.trim());
  if (!match) {
    return getBangkokDateInfo();
  }
  return buildDateInfoFromParts(Number(match[1]), Number(match[2]), Number(match[3]), 7, 30);
}

interface CacheJoinedRow {
  card_id: number;
  orientation: "upright" | "reversed";
  daily_message: string;
  daily_caution?: string | null;
  lucky_tip: string;
  name_th: string;
  name_en: string;
  image_filename: string;
  chosen_slot?: number | null;
}

interface TarotCardSeedRow {
  card_id: number;
  name_th: string;
  name_en: string;
  image_filename: string;
  keywords_upright: string[];
  keywords_reversed: string[];
  meaning_upright: Record<string, string>;
  meaning_reversed: Record<string, string>;
}

function resolveColorsForDate(
  weekdayIndex: number,
  birthDate?: string | null
): {
  luckyColors: ThaiLuckyShirtColors;
  luckyColorsTitle: string;
  isPersonalizedColors: boolean;
} {
  const personalized = getBirthdayTaksaColors(birthDate);
  if (personalized) {
    return {
      luckyColors: personalized.colors,
      luckyColorsTitle: personalized.title,
      isPersonalizedColors: true
    };
  }
  return {
    luckyColors:
      THAI_DAILY_LUCKY_COLORS[weekdayIndex] ?? THAI_DAILY_LUCKY_COLORS[0],
    luckyColorsTitle: "สีเสื้อมงคลประจำวัน",
    isPersonalizedColors: false
  };
}

function buildPayload(
  dateInfo: BangkokDateInfo,
  row: CacheJoinedRow,
  birthDate?: string | null
): DailyHoroscopePayload {
  const { luckyColors, luckyColorsTitle, isPersonalizedColors } =
    resolveColorsForDate(dateInfo.weekdayIndex, birthDate);
  const fallbackCaution =
    row.orientation === "reversed"
      ? "ระวังความใจร้อน คำพูดกระทบใจ และการเดินทาง/ใช้จ่ายที่ผิดแผน"
      : "ระวังความประมาทเล็กน้อยจากการทำหลายอย่างพร้อมกัน และตรวจทานเอกสาร/การเงินให้รอบคอบ";

  return {
    dateIso: dateInfo.dateIso,
    formattedDateTh: dateInfo.formattedDateTh,
    weekdayTh: dateInfo.weekdayTh,
    cardId: Number(row.card_id),
    nameTh: row.name_th,
    nameEn: row.name_en,
    imageFilename: row.image_filename,
    orientation: row.orientation,
    orientationLabel: row.orientation === "reversed" ? "กลับหัว" : "หัวตั้ง",
    dailyMessage: row.daily_message,
    dailyCaution: row.daily_caution?.trim() || fallbackCaution,
    luckyTip: row.lucky_tip,
    luckyColors,
    luckyColorsTitle,
    isPersonalizedColors,
    chosenSlot: row.chosen_slot ?? null
  };
}

function cleanPlainText(text: string): string {
  return text
    .replace(/\*\*/g, "")
    .replace(/[#_`~]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function formatToneHintTh(tone?: StyleTone): string | null {
  if (tone === "warm_gentle") return "อบอุ่น อ่อนโยน ให้กำลังใจ";
  if (tone === "direct_candid") return "ตรงไปตรงมา ชัดเจน ไม่อ้อมค้อม";
  if (tone === "balanced") return "สมดุล เป็นกันเอง";
  return null;
}

async function generateDailyCardCopy(
  dateInfo: BangkokDateInfo,
  card: TarotCardSeedRow,
  orientation: "upright" | "reversed",
  personal?: {
    astrology?: ThaiAstrologyInfo | null;
    palmSummary?: { headline: string; caution: string | null } | null;
    userContext?: {
      preferredToneTh?: string | null;
      topTopicSummary?: string | null;
    } | null;
  }
): Promise<{ dailyMessage: string; dailyCaution: string; luckyTip: string }> {
  const orientLabel = orientation === "reversed" ? "กลับหัว" : "หัวตั้ง";
  const keywords =
    orientation === "reversed" ? card.keywords_reversed : card.keywords_upright;
  const meaning =
    orientation === "reversed" ? card.meaning_reversed : card.meaning_upright;

  const fallbackMessage = cleanPlainText(
    meaning?.general ||
      `พลังงานของไพ่${card.name_th} (${orientLabel}) ชี้ชัดให้ตั้งหลักและรับมือกับสถานการณ์ตรงหน้าตามความจริง วันนี้จังหวะที่นิ่งและรอบคอบจะพาเรื่องสำคัญผ่านไปได้`
  ).slice(0, 260);
  const fallbackCaution =
    orientation === "reversed"
      ? "ระวังความใจร้อน คำพูดกระทบใจ และการเดินทาง/ใช้จ่ายที่ผิดแผน"
      : "ระวังความประมาทเล็กน้อยจากการทำหลายอย่างพร้อมกัน และตรวจทานเอกสาร/การเงินให้รอบคอบ";
  const fallbackTip = personal?.astrology
    ? `${personal.astrology.meritSuggestionTh} (${keywords.slice(0, 2).join(", ")})`
    : `จัดลำดับเรื่องสำคัญให้ชัดและทำทีละขั้นอย่างมีสติ (${keywords.slice(0, 2).join(", ")})`;

  const apiKey = env.GEMINI_API_KEY.trim();
  if (!apiKey) {
    return {
      dailyMessage: fallbackMessage,
      dailyCaution: fallbackCaution,
      luckyTip: fallbackTip
    };
  }

  try {
    const ai = new GoogleGenAI({ apiKey });
    const prompt = [
      'คุณคือนักพยากรณ์ไพ่ทาโร่มืออาชีพประจำ "Mootiverse (มูติเวิร์ส)" กำลังอ่านคำทำนายไพ่ประจำวัน 1 ใบให้ลูกดวงอ่านเข้าใจชัดทันที',
      'กติกาสำคัญ: ห้ามขึ้นต้นด้วย "อรุณสวัสดิ์" "สวัสดี" "วันนี้หมอดู..." และห้ามแทนตัวเองว่าหมอดูคำออยเด็ดขาด ให้เข้าประเด็นคำทำนายของหน้าไพ่ทันทีเหมือนนักพยากรณ์มืออาชีพ',
      'ความตรงไปตรงมาตามศาสตร์จริง: หากได้ไพ่เตือนแรง ไพ่เคราะห์ หรือไพ่กลับหัว (เช่น หอคอย/The Tower, 10 ดาบ, 3 ดาบ, 5 เหรียญ, ปีศาจ, รถม้ากลับหัว) ต้องทักตรงๆ ตามศาสตร์จริง เช่น เกณฑ์อุบัติเหตุจากการเดินทาง/ขับขี่/ของมีคม, เกณฑ์เสียทรัพย์/ถูกเอาเปรียบ, เหตุพลิกผันกะทันหัน หรือปากเสียงแตกหัก ห้ามพูดอวยหรือกลบเกลื่อนแบบ AI (แต่ห้ามทักเรื่องความตาย/ถึงฆาต และห้ามวินิจฉัยโรคเด็ดขาด)',
      `วันที่: ${dateInfo.formattedDateTh}`,
      personal?.astrology
        ? `พื้นดวงลูกดวง: ${personal.astrology.label} · พระประจำวันเกิด: ${personal.astrology.buddhaPostureTh} · แนวทางเสริมบุญ: ${personal.astrology.meritSuggestionTh}`
        : "",
      personal?.palmSummary
        ? `ผลลายมือล่าสุดของลูกดวง: "${personal.palmSummary.headline}"${
            personal.palmSummary.caution
              ? ` (จุดควรระวังพื้นดวงเดิม: ${personal.palmSummary.caution})`
              : ""
          } — หากเข้ากันได้ให้เชื่อมโยงความหมายเข้ากับไพ่วันนี้อย่างแนบเนียน 1 มุม (ห้ามแต่งเรื่องลายมือใหม่)`
        : "",
      personal?.userContext?.topTopicSummary
        ? `เรื่องที่ลูกดวงกำลังโฟกัสช่วงนี้: ${personal.userContext.topTopicSummary} — สะท้อนเชื่อมโยงเข้ากับพลังไพ่อย่างแนบเนียน (ห้ามทวนประโยคตรงๆ)`
        : "",
      personal?.userContext?.preferredToneTh
        ? `โทนภาษาที่ลูกดวงชอบ: ${personal.userContext.preferredToneTh}`
        : "",
      `ไพ่ประจำวัน: ${card.name_th} (${card.name_en}) สถานะ ${orientLabel}`,
      `คีย์เวิร์ด: ${keywords.join(", ")}`,
      `ความหมาย: ${JSON.stringify(meaning)}`,
      "",
      'ตอบกลับเป็น JSON เท่านั้น: {"dailyMessage": "...", "dailyCaution": "...", "luckyTip": "..."}',
      '- dailyMessage: 2 ประโยคสั้นกระชับ เป็นธรรมชาติแบบไทย อธิบายพลังหลักของหน้าไพ่และผลลัพธ์/แนวโน้มวันนี้ทันที ห้ามใช้ Markdown ห้ามเรียกชื่อเล่นสมมติ และห้ามเขียนคำว่า "ค่ะคุณ" ลอยๆ',
      "- dailyCaution: 1 ประโยคคมชัด ระบุความเสี่ยงเฉพาะเจาะจงที่ต้องระวังวันนี้ (เช่น การเดินทาง/ขับขี่/ของมีคม การเงิน/ถูกเอาเปรียบ เอกสาร คำพูดแตกหัก หรือเหตุพลิกผัน — ห้ามเขียนคำเตือนลอยๆ กว้างๆ ห้ามทักเรื่องความตาย/ถึงฆาต และห้ามวินิจฉัยโรค)",
      "- luckyTip: 1 ประโยคแนะนำวิธีแก้เคล็ดหรือการปฏิบัติตัวแบบไทยที่ทำได้จริงวันนี้ โดยสอดคล้องกับธาตุหรือคำเตือนของไพ่"
    ]
      .filter(Boolean)
      .join("\n");

    const thinkingConfig = env.GEMINI_TEXT_MODEL.includes("gemini-3")
      ? { thinkingLevel: ThinkingLevel.MINIMAL }
      : { thinkingBudget: 0 };

    const response = await ai.models.generateContent({
      model: env.GEMINI_TEXT_MODEL,
      contents: prompt,
      config: {
        temperature: 0.7,
        maxOutputTokens: 360,
        responseMimeType: "application/json",
        thinkingConfig
      }
    });

    const parsed = JSON.parse(response.text?.trim() || "{}") as {
      dailyMessage?: string;
      dailyCaution?: string;
      luckyTip?: string;
    };

    const dailyMessage = cleanPlainText(parsed.dailyMessage ?? "").slice(0, 320);
    const dailyCaution = cleanPlainText(parsed.dailyCaution ?? "").slice(0, 140);
    const luckyTip = cleanPlainText(parsed.luckyTip ?? "").slice(0, 180);

    return {
      dailyMessage: dailyMessage || fallbackMessage,
      dailyCaution: dailyCaution || fallbackCaution,
      luckyTip: luckyTip || fallbackTip
    };
  } catch (err) {
    console.warn(
      "[DailyHoroscope] Gemini generation failed, using fallback:",
      err instanceof Error ? err.message : String(err)
    );
    return {
      dailyMessage: fallbackMessage,
      dailyCaution: fallbackCaution,
      luckyTip: fallbackTip
    };
  }
}

function pickCardSeed(seedInput: string): {
  cardId: number;
  orientation: "upright" | "reversed";
} {
  const hash = crypto.createHash("sha256").update(seedInput).digest();
  return {
    cardId: hash.readUInt16BE(0) % 78,
    orientation: hash[2] % 5 === 0 ? "reversed" : "upright"
  };
}

async function fetchTarotCardSeedRow(cardId: number): Promise<TarotCardSeedRow> {
  const pool = getPool();
  const cardRes = await pool.query<TarotCardSeedRow>(
    `select
       card_id,
       name_th,
       name_en,
       image_filename,
       keywords_upright,
       keywords_reversed,
       meaning_upright,
       meaning_reversed
     from public.tarot_knowledge_base
     where card_id = $1`,
    [cardId]
  );

  const card = cardRes.rows[0];
  if (!card) {
    throw new Error(`Tarot card ${cardId} not found in tarot_knowledge_base.`);
  }
  return card;
}

/**
 * Fetches today's shared daily tarot card and lucky shirt colors from cache,
 * or deterministically picks a card + generates copy once per Bangkok date.
 */
export async function getOrCreateDailyHoroscope(
  overrideDateIso?: string
): Promise<DailyHoroscopePayload> {
  const dateInfo = overrideDateIso
    ? parseDateInfo(overrideDateIso)
    : getBangkokDateInfo();
  const pool = getPool();

  const existing = await pool.query<CacheJoinedRow>(
    `select
       c.card_id,
       c.orientation,
       c.daily_message,
       c.lucky_tip,
       t.name_th,
       t.name_en,
       t.image_filename
     from public.daily_horoscope_cache c
     join public.tarot_knowledge_base t on t.card_id = c.card_id
     where c.horoscope_date = $1::date`,
    [dateInfo.dateIso]
  );

  if (existing.rows[0]) {
    return buildPayload(dateInfo, existing.rows[0]);
  }

  const { cardId, orientation } = pickCardSeed(dateInfo.dateIso);
  const card = await fetchTarotCardSeedRow(cardId);
  const { dailyMessage, luckyTip } = await generateDailyCardCopy(
    dateInfo,
    card,
    orientation
  );

  await pool.query(
    `insert into public.daily_horoscope_cache (
       horoscope_date,
       card_id,
       orientation,
       daily_message,
       lucky_tip
     )
     values ($1::date, $2, $3, $4, $5)
     on conflict (horoscope_date) do nothing`,
    [dateInfo.dateIso, card.card_id, orientation, dailyMessage, luckyTip]
  );

  const reloaded = await pool.query<CacheJoinedRow>(
    `select
       c.card_id,
       c.orientation,
       c.daily_message,
       c.lucky_tip,
       t.name_th,
       t.name_en,
       t.image_filename
     from public.daily_horoscope_cache c
     join public.tarot_knowledge_base t on t.card_id = c.card_id
     where c.horoscope_date = $1::date`,
    [dateInfo.dateIso]
  );

  if (reloaded.rows[0]) {
    return buildPayload(dateInfo, reloaded.rows[0]);
  }

  return buildPayload(dateInfo, {
    card_id: card.card_id,
    orientation,
    daily_message: dailyMessage,
    lucky_tip: luckyTip,
    name_th: card.name_th,
    name_en: card.name_en,
    image_filename: card.image_filename
  });
}

/**
 * Returns Bangkok date metadata and lucky shirt colors for the specified date (or today),
 * personalized by birth-weekday ทักษา when `birthDate` is provided.
 */
export function getLuckyColorsForDate(
  overrideDateIso?: string,
  birthDate?: string | null
): {
  dateInfo: BangkokDateInfo;
  luckyColors: ThaiLuckyShirtColors;
  luckyColorsTitle: string;
  isPersonalizedColors: boolean;
} {
  const dateInfo = overrideDateIso
    ? parseDateInfo(overrideDateIso)
    : getBangkokDateInfo();
  const resolved = resolveColorsForDate(dateInfo.weekdayIndex, birthDate);
  return { dateInfo, ...resolved };
}

function pickDistinctDailyCardForSlot(
  dateIso: string,
  lineUserId: string,
  slot: 1 | 2 | 3
): {
  cardId: number;
  orientation: "upright" | "reversed";
} {
  const usedCardIds = new Set<number>();

  for (const s of [1, 2, 3] as const) {
    let attempt = 0;
    let picked = pickCardSeed(`${dateIso}:${lineUserId}:slot:${s}:${attempt}`);
    while (usedCardIds.has(picked.cardId)) {
      attempt += 1;
      picked = pickCardSeed(`${dateIso}:${lineUserId}:slot:${s}:${attempt}`);
    }
    usedCardIds.add(picked.cardId);
    if (s === slot) {
      return picked;
    }
  }

  return pickCardSeed(`${dateIso}:${lineUserId}:slot:${slot}:0`);
}

/**
 * Fetches an already-drawn daily tarot reading for a user on a Bangkok date, or null if not yet drawn.
 */
export async function getExistingDailyHoroscopeForUser(
  lineUserId: string,
  overrideDateIso?: string,
  birthDate?: string | null
): Promise<DailyHoroscopePayload | null> {
  const dateInfo = overrideDateIso
    ? parseDateInfo(overrideDateIso)
    : getBangkokDateInfo();
  const pool = getPool();

  const existing = await pool.query<CacheJoinedRow>(
    `select
       u.card_id,
       u.orientation,
       u.daily_message,
       u.daily_caution,
       u.lucky_tip,
       u.chosen_slot,
       t.name_th,
       t.name_en,
       t.image_filename
     from public.user_daily_horoscopes u
     join public.tarot_knowledge_base t on t.card_id = u.card_id
     where u.horoscope_date = $1::date
       and u.user_id = $2`,
    [dateInfo.dateIso, lineUserId]
  );

  if (!existing.rows[0]) {
    return null;
  }
  return buildPayload(dateInfo, existing.rows[0], birthDate);
}

/**
 * Reveals the user's chosen face-down daily tarot card slot (1-3),
 * generating & caching the reading once per Bangkok date.
 */
export async function revealDailyHoroscopeCardForUser(params: {
  lineUserId: string;
  birthDate?: string | null;
  chosenSlot: 1 | 2 | 3;
  overrideDateIso?: string;
}): Promise<{ horoscope: DailyHoroscopePayload; alreadyDrawn: boolean }> {
  const dateInfo = params.overrideDateIso
    ? parseDateInfo(params.overrideDateIso)
    : getBangkokDateInfo();

  const existing = await getExistingDailyHoroscopeForUser(
    params.lineUserId,
    dateInfo.dateIso,
    params.birthDate
  );
  if (existing) {
    return { horoscope: existing, alreadyDrawn: true };
  }

  const { cardId, orientation } = pickDistinctDailyCardForSlot(
    dateInfo.dateIso,
    params.lineUserId,
    params.chosenSlot
  );
  const [card, lastReadings, user] = await Promise.all([
    fetchTarotCardSeedRow(cardId),
    getLatestReadingsByDiscipline(params.lineUserId).catch(() => ({
      palmistry: null,
      tarot: null
    })),
    ensureUser(params.lineUserId).catch(() => null)
  ]);
  const astrology = computeThaiAstrology(params.birthDate);
  let userContext: {
    preferredToneTh?: string | null;
    topTopicSummary?: string | null;
  } | null = null;
  if (user && !user.memory_opt_out) {
    const memoryState = normalizeMemoryState(
      user.memory_state,
      user.profile_summary
    );
    const preferredToneTh = formatToneHintTh(memoryState.stylePreferences.tone);
    const topTopic = memoryState.activeTopics[0];
    const topTopicSummary = topTopic
      ? `${topTopic.key}: ${topTopic.summary}`
      : null;
    if (preferredToneTh || topTopicSummary) {
      userContext = { preferredToneTh, topTopicSummary };
    }
  }
  const { dailyMessage, dailyCaution, luckyTip } = await generateDailyCardCopy(
    dateInfo,
    card,
    orientation,
    {
      astrology,
      palmSummary: lastReadings.palmistry
        ? {
            headline: lastReadings.palmistry.headline,
            caution: lastReadings.palmistry.caution
          }
        : null,
      userContext
    }
  );

  const pool = getPool();
  const insertRes = await pool.query(
    `insert into public.user_daily_horoscopes (
       horoscope_date,
       user_id,
       card_id,
       orientation,
       daily_message,
       daily_caution,
       lucky_tip,
       chosen_slot
     )
     values ($1::date, $2, $3, $4, $5, $6, $7, $8)
     on conflict (horoscope_date, user_id) do nothing`,
    [
      dateInfo.dateIso,
      params.lineUserId,
      card.card_id,
      orientation,
      dailyMessage,
      dailyCaution,
      luckyTip,
      params.chosenSlot
    ]
  );

  const inserted = (insertRes.rowCount ?? 0) > 0;
  const reloaded = await getExistingDailyHoroscopeForUser(
    params.lineUserId,
    dateInfo.dateIso,
    params.birthDate
  );

  const fallbackPayload = buildPayload(
    dateInfo,
    {
      card_id: card.card_id,
      orientation,
      daily_message: dailyMessage,
      daily_caution: dailyCaution,
      lucky_tip: luckyTip,
      chosen_slot: params.chosenSlot,
      name_th: card.name_th,
      name_en: card.name_en,
      image_filename: card.image_filename
    },
    params.birthDate
  );

  return {
    horoscope: reloaded ?? fallbackPayload,
    alreadyDrawn: !inserted
  };
}

export { parseDateInfo };

export interface PersonalizedDailyCaution {
  title: string;
  caution: string;
  actionTip: string;
  sourceTags: string[];
}

const THAI_DAILY_ASTRO_CAUTIONS: ReadonlyArray<{
  caution: string;
  actionTip: string;
}> = [
  {
    caution:
      "ระวังคำพูดหรือการตอบกลับเร็วเกินไปในเรื่องงานและความสัมพันธ์ จนอีกฝ่ายตีความเจตนาคลาดเคลื่อน",
    actionTip: "เว้นจังหวะฟังให้จบก่อนตอบ 10 วินาที แล้วค่อยสรุปประเด็นสำคัญเป็นลายลักษณ์อักษร"
  },
  {
    caution:
      "ระวังตัวเลข เอกสารสำคัญ หรือค่าใช้จ่ายแฝงที่กดจ่ายตามความเคยชินโดยไม่ทันเช็กรายละเอียด",
    actionTip: "ตรวจยอดเงิน วันครบกำหนด และเงื่อนไขข้อความสำคัญซ้ำอีก 1 รอบก่อนยืนยันทุกครั้ง"
  },
  {
    caution:
      "ระวังความเร่งรีบเรื่องการเดินทาง เวลานัดหมาย หรือของใช้จำเป็นตกหล่นเพราะจัดเวลาติดกันเกินไป",
    actionTip: "เผื่อเวลาเดินทางเพิ่ม 15-20 นาที และเช็กกุญแจ มือถือ เอกสารก่อนออกจากบ้าน"
  },
  {
    caution:
      "ระวังการรับภาระหรืออาสาช่วยงานแทนคนอื่นจนดึงพลังและเวลาของตัวเองไปหมด",
    actionTip: "จัดลำดับ 3 งานหลักที่ต้องจบให้ได้ก่อน เรื่องนอกเหนือจากนี้ค่อยตอบรับเมื่อมีเวลาเหลือจริง"
  },
  {
    caution:
      "ระวังการเก็บคำพูดหรือท่าทีของคนใกล้ตัวมาคิดวนซ้ำ จนบั่นทอนความมั่นใจและโฟกัสของตัวเอง",
    actionTip: "แยกข้อเท็จจริงออกจากความกังวล แล้วคุยถามตรงๆ ด้วยน้ำเสียงนุ่มนวลแทนการคาดเดา"
  },
  {
    caution:
      "ระวังการตัดสินใจเร็วเกินไปเรื่องการเงิน การลงทุน หรือข้อตกลงที่ดูเร่งรัดให้รีบปิดดีลวันนี้",
    actionTip: "ขอเวลาคิดทบทวนอย่างน้อย 1 คืนหรือปรึกษาคนที่ไว้ใจก่อนลงนามหรือโอนเงิน"
  },
  {
    caution:
      "ระวังความล้าสะสมจากการพักผ่อนน้อยหรือจ้องจอนาน จนสมาธิหลุดและหงุดหงิดกับเรื่องจุกจิกง่าย",
    actionTip: "พักสายตาทุก 1 ชั่วโมง ดื่มน้ำเปล่าให้พอ และเข้านอนให้เร็วขึ้นกว่าปกติ 30 นาที"
  }
];

function trimAtWord(text: string, maxLen: number): string {
  const clean = cleanPlainText(text);
  if (clean.length <= maxLen) return clean;
  return `${clean.slice(0, Math.max(0, maxLen - 3)).trim()}...`;
}

export function buildPersonalizedDailyCaution(input: {
  dateInfo: BangkokDateInfo;
  nickname?: string | null;
  astrology?: ThaiAstrologyInfo | null;
  palmSummary?: { headline: string; caution?: string | null } | null;
  tarotSummary?: { headline?: string | null; caution?: string | null } | null;
  topTopicSummary?: string | null;
  upcomingEvent?: { title: string; eventDateTh: string; daysUntil: number } | null;
  isWeekly?: boolean;
}): PersonalizedDailyCaution {
  const cleanNick = input.nickname?.trim();
  const who = cleanNick ? `คุณ${cleanNick}` : "คุณ";
  const prefix = input.isWeekly ? "สัปดาห์นี้" : "วันนี้";
  const title = `${prefix}${who} ระวังเรื่องนี้เป็นพิเศษ`;

  const sourceTags: string[] = [];
  const baseIdx = input.astrology
    ? (input.astrology.weekdayIndex + input.dateInfo.weekdayIndex) % THAI_DAILY_ASTRO_CAUTIONS.length
    : input.dateInfo.weekdayIndex % THAI_DAILY_ASTRO_CAUTIONS.length;
  const baseEntry = THAI_DAILY_ASTRO_CAUTIONS[baseIdx] ?? THAI_DAILY_ASTRO_CAUTIONS[0]!;

  if (input.astrology) {
    sourceTags.push(`พื้นดวง${input.astrology.dayOfWeekTh}`);
  } else {
    sourceTags.push(`จังหวะดวง${input.dateInfo.weekdayTh}`);
  }

  const palmCaution = input.palmSummary?.caution ? cleanPlainText(input.palmSummary.caution) : "";
  const tarotCaution = input.tarotSummary?.caution ? cleanPlainText(input.tarotSummary.caution) : "";
  const topicText = input.topTopicSummary ? cleanPlainText(input.topTopicSummary) : "";

  let caution = baseEntry.caution;
  let actionTip = baseEntry.actionTip;

  if (input.upcomingEvent && input.upcomingEvent.daysUntil >= 0 && input.upcomingEvent.daysUntil <= 3) {
    sourceTags.push("นัดสำคัญที่กำลังมาถึง");
    const dayHint =
      input.upcomingEvent.daysUntil === 0
        ? "วันนี้"
        : input.upcomingEvent.daysUntil === 1
          ? "พรุ่งนี้"
          : `อีก ${input.upcomingEvent.daysUntil} วัน (${input.upcomingEvent.eventDateTh})`;
    caution = trimAtWord(
      `ช่วงเตรียมตัวเรื่อง "${input.upcomingEvent.title}" (${dayHint}) ระวังความเร่งรีบจนตกหล่นรายละเอียดสำคัญ หรือเผลอกดดันตัวเองเกินพอดี`,
      220
    );
    actionTip = trimAtWord(
      `จัดเตรียมเอกสาร ข้อความ หรือแผนสำรองให้เสร็จล่วงหน้า แล้วพักใจให้โปร่งก่อนถึงเวลาจริง`,
      140
    );
  } else if (palmCaution) {
    sourceTags.push("ลายมือล่าสุด");
    caution = trimAtWord(
      `${baseEntry.caution} โดยเฉพาะจุดพื้นฐานในลายมือที่เตือนเรื่อง${palmCaution.replace(/^ระวัง/, "")}`,
      220
    );
  } else if (tarotCaution) {
    sourceTags.push("ไพ่ล่าสุด");
    caution = trimAtWord(
      `${baseEntry.caution} ควบคู่กับคำเตือนจากไพ่รอบก่อนให้ระวัง${tarotCaution.replace(/^ระวัง/, "")}`,
      220
    );
  } else if (topicText) {
    sourceTags.push("เรื่องที่กำลังโฟกัส");
    const shortTopic = trimAtWord(topicText, 55);
    caution = trimAtWord(
      `เกี่ยวกับเรื่องที่โฟกัสอยู่ (${shortTopic}) ช่วงนี้${baseEntry.caution}`,
      220
    );
  }

  if (input.isWeekly && input.astrology?.meritSuggestionTh && !input.upcomingEvent) {
    actionTip = trimAtWord(
      `${baseEntry.actionTip} · เสริมจังหวะสัปดาห์ด้วย: ${input.astrology.meritSuggestionTh}`,
      140
    );
  }

  return {
    title,
    caution,
    actionTip,
    sourceTags: Array.from(new Set(sourceTags)).slice(0, 3)
  };
}

export async function getPersonalizedDailyCautionForUser(
  lineUserId: string,
  opts?: { dateIso?: string; isWeekly?: boolean }
): Promise<PersonalizedDailyCaution> {
  const dateInfo = opts?.dateIso ? parseDateInfo(opts.dateIso) : getBangkokDateInfo();
  const [user, lastReadings] = await Promise.all([
    ensureUser(lineUserId).catch(() => null),
    getLatestReadingsByDiscipline(lineUserId).catch(() => ({
      palmistry: null,
      tarot: null,
      byDiscipline: {}
    }))
  ]);

  const astrology = computeThaiAstrology(user?.birth_date ?? null);
  let topTopicSummary: string | null = null;
  let upcomingEvent: { title: string; eventDateTh: string; daysUntil: number } | null = null;

  if (user && !user.memory_opt_out) {
    const memoryState = normalizeMemoryState(
      user.memory_state,
      user.profile_summary,
      dateInfo.dateIso
    );
    const topTopic = memoryState.activeTopics[0];
    if (topTopic?.summary) {
      topTopicSummary = topTopic.summary;
    }

    const todayMs = Date.UTC(dateInfo.year, dateInfo.month - 1, dateInfo.day);
    let nearestDays = Infinity;
    for (const ev of memoryState.upcomingEvents) {
      const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ev.eventDate.trim());
      if (!m) continue;
      const evMs = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
      const diffDays = Math.round((evMs - todayMs) / (24 * 60 * 60 * 1000));
      if (diffDays >= 0 && diffDays <= 3 && diffDays < nearestDays) {
        nearestDays = diffDays;
        const evInfo = parseDateInfo(ev.eventDate);
        upcomingEvent = {
          title: ev.title,
          eventDateTh: evInfo.formattedDateTh,
          daysUntil: diffDays
        };
      }
    }
  }

  return buildPersonalizedDailyCaution({
    dateInfo,
    nickname: user?.nickname ?? null,
    astrology,
    palmSummary: lastReadings.palmistry
      ? {
          headline: lastReadings.palmistry.headline,
          caution: lastReadings.palmistry.caution
        }
      : null,
    tarotSummary: lastReadings.tarot
      ? {
          headline: lastReadings.tarot.headline,
          caution: lastReadings.tarot.caution
        }
      : null,
    topTopicSummary,
    upcomingEvent,
    isWeekly: opts?.isWeekly
  });
}

/**
 * Fetches or generates a personalized daily tarot card and lucky shirt colors
 * unique to a given LINE user and Bangkok date.
 */
export async function getOrCreateDailyHoroscopeForUser(params: {
  lineUserId: string;
  birthDate?: string | null;
  overrideDateIso?: string;
  chosenSlot?: 1 | 2 | 3;
}): Promise<DailyHoroscopePayload> {
  const { horoscope } = await revealDailyHoroscopeCardForUser({
    lineUserId: params.lineUserId,
    birthDate: params.birthDate,
    chosenSlot: params.chosenSlot ?? 1,
    overrideDateIso: params.overrideDateIso
  });
  return horoscope;
}
