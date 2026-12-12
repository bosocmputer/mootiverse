import { GoogleGenAI, ThinkingLevel } from "@google/genai";
import { getPool } from "../db/pool.js";
import { env } from "../env.js";
import { getAppSettings } from "./admin.js";
import { computeThaiAstrology } from "./astrology.js";
import { getBangkokDateInfo } from "./daily-horoscope.js";
import {
  ensureUser,
  extractAndMergeChatMemory,
  formatCrossDisciplineContext,
  formatUserMemoryForPrompt,
  getFortuneTellerPrompts,
  getRecentChatLogs,
  incrementSessionsSinceCompaction,
  mergeUserMemory,
  normalizeMemoryState
} from "./memory.js";
import { recordUserActivity } from "./retention.js";
import {
  assertSessionOwnership,
  closeDanglingActiveSessionsForUser,
  formatRecentChats,
  getDailySessionCount,
  getGlobalDailySessionCount,
  getLatestReadingsByDiscipline,
  saveDrawnCardsAndLookup,
  SessionAuthError,
  SessionConflictError,
  SessionQuotaError,
  SessionValidationError
} from "./sessions.js";
import {
  type DrawnCardInput,
  type EnrichedDrawnCard,
  formatTarotSynthesisForPrompt,
  type SpreadDefinition,
  type SpreadType
} from "./tarot-kb.js";
import {
  getFortuneTellerRegistryItem,
  resolveTellerDisplay
} from "./tellers.js";

export const MAX_TEXT_FOLLOWUPS = 3;

function extractGenerateContentUsage(usageMetadata?: {
  promptTokenCount?: number;
  candidatesTokenCount?: number;
  thoughtsTokenCount?: number;
  totalTokenCount?: number;
}): { promptTokens: number; responseTokens: number } {
  const promptTokens = Math.max(0, Math.round(usageMetadata?.promptTokenCount ?? 0));
  const rawCandidates = usageMetadata?.candidatesTokenCount ?? 0;
  const rawThoughts = usageMetadata?.thoughtsTokenCount ?? 0;
  const rawTotal = usageMetadata?.totalTokenCount ?? 0;
  const responseTokens = Math.max(
    0,
    Math.round(
      rawCandidates + rawThoughts > 0
        ? rawCandidates + rawThoughts
        : Math.max(0, rawTotal - promptTokens)
    )
  );
  return { promptTokens, responseTokens };
}

export interface TextShareSummary {
  headline: string;
  overview: string;
  advice: string;
}

export interface StartTextTarotResult {
  sessionId: string;
  spread: SpreadDefinition;
  cards: EnrichedDrawnCard[];
  reading: string;
  shareSummary: TextShareSummary;
  remainingFollowUps: number;
}

interface GeneratedTextReadingPayload {
  reading?: string;
  headline?: string;
  overview?: string;
  advice?: string;
}

function buildFallbackShareSummary(
  reading: string,
  question: string
): TextShareSummary {
  const cleanParagraphs = reading
    .split(/\n{2,}|\n/)
    .map((p) => p.trim())
    .filter(
      (p) =>
        p.length > 0 &&
        !/^สวัสดี/.test(p) &&
        !/(?:พิมพ์(?:ถาม|บอก|ต่อ)|ถามเพิ่ม|ช่วยเจาะลึก|เจาะลึกเพิ่มเติม)/.test(p)
    );
  const overview =
    cleanParagraphs.slice(0, 2).join(" ").slice(0, 260) ||
    reading.slice(0, 260);
  return {
    headline: question.slice(0, 48),
    overview,
    advice: ""
  };
}

export interface TextTarotFollowUpResult {
  reply: string;
  remainingFollowUps: number;
}

interface StoredTranscriptItem {
  role: "user" | "assistant";
  text: string;
  time?: string;
}

function nowTimeLabel(): string {
  return new Date().toLocaleTimeString("th-TH", {
    timeZone: "Asia/Bangkok",
    hour12: false
  });
}

function formatCardsDetail(cards: EnrichedDrawnCard[]): string {
  return cards
    .map(
      (c) =>
        `• ตำแหน่ง "${c.positionLabel}": ${c.nameTh} (${c.nameEn}) [${c.orientationLabel}] — คีย์เวิร์ด: ${c.keywords.join(", ")} | ทั่วไป: ${c.meaning.general} | การงาน: ${c.meaning.work} | การเงิน: ${c.meaning.finance} | ความรัก: ${c.meaning.love}`
    )
    .join("\n");
}

function buildGeminiThinkingConfig() {
  return env.GEMINI_TEXT_MODEL.includes("gemini-3")
    ? { thinkingLevel: ThinkingLevel.MINIMAL }
    : { thinkingBudget: 0 };
}

export interface SpecialSpreadContext {
  partnerName?: string;
  partnerBirthDate?: string;
  relationshipStatus?: string;
  forecastPeriod?: "monthly" | "yearly";
  zodiacSign?: string;
}

const THAI_FULL_MONTHS = [
  "มกราคม",
  "กุมภาพันธ์",
  "มีนาคม",
  "เมษายน",
  "พฤษภาคม",
  "มิถุนายน",
  "กรกฎาคม",
  "สิงหาคม",
  "กันยายน",
  "ตุลาคม",
  "พฤศจิกายน",
  "ธันวาคม"
] as const;

export function buildSpecialSpreadContextBlock(params: {
  spreadType: SpreadType;
  specialContext?: SpecialSpreadContext;
  userNickname?: string | null;
  userBirthDate?: string | null;
  selfName?: string;
}): string {
  const userAstro = computeThaiAstrology(params.userBirthDate);
  const ctx = params.specialContext;

  if (params.spreadType === "love_couple") {
    const partnerName = ctx?.partnerName?.trim() || "อีกฝ่าย";
    const partnerAstro = computeThaiAstrology(ctx?.partnerBirthDate);
    const relationshipStatus = ctx?.relationshipStatus?.trim() || "";
    const userLabel = params.userNickname?.trim() ? `คุณ${params.userNickname.trim()}` : "ลูกดวง";
    const readerName = params.selfName?.trim() || "หมอดู";
    return [
      "บริบทชุดไพ่ความรักแบบคู่:",
      `- ฝ่ายคุณ (${userLabel}): ${userAstro ? userAstro.label : "ยังไม่ได้ระบุวันเกิด"}`,
      `- อีกฝ่าย (${partnerName}): ${partnerAstro ? partnerAstro.label : "ไม่ได้ระบุวันเกิด"}`,
      `- สถานะความสัมพันธ์: ${relationshipStatus || "ยังไม่ระบุ (ห้ามเดาหรือเหมารวมว่าเป็นแฟนกันแล้ว อาจเป็นคนคุย แอบชอบ แฟน หรือคนเก่า ให้ใช้คำกลางๆ เช่น 'ความสัมพันธ์นี้' จนกว่าลูกดวงจะบอกสถานะจริง)"}`,
      `- ให้${readerName}อ่านพลังงานความเข้ากันได้ของวันเกิด/ราศีทั้ง 2 คน ผสานกับความหมายของไพ่ทั้ง 5 ตำแหน่งอย่างตรงไปตรงมาและซื่อตรง`,
      "- อ่านไพ่ตำแหน่ง 'ความรู้สึกของคุณ' กับ 'ความรู้สึกของอีกฝ่าย' แยกบทบาทกันให้ชัดตามหน้าไพ่จริง อย่าเหมาว่าอีกฝ่ายเป็นคนอยากถอยหากไพ่ฝั่งลูกดวงเองแสดงความอึดอัด เบื่อ หรืออยากเดินออกมา"
    ].join("\n");
  }

  if (params.spreadType === "zodiac_forecast") {
    const bkk = getBangkokDateInfo();
    const buddhistYear = bkk.year + 543;
    const monthLabel = THAI_FULL_MONTHS[bkk.month - 1] ?? "";
    const period = ctx?.forecastPeriod === "yearly" ? "yearly" : "monthly";
    const periodLabel =
      period === "yearly"
        ? `ดวงประจำปี พ.ศ. ${buddhistYear}`
        : `ดวงประจำเดือน${monthLabel} ${buddhistYear}`;
    const zodiac = ctx?.zodiacSign?.trim() || userAstro?.zodiacTh || "ไม่ระบุราศี";
    return [
      "บริบทชุดไพ่ดวง 12 ราศี:",
      `- ช่วงเวลาพยากรณ์: ${periodLabel}`,
      `- ราศีที่เปิดดู: ${zodiac}${userAstro ? ` (พื้นดวงลูกดวง: ${userAstro.label})` : ""}`,
      "- ให้พยากรณ์ครบทั้ง 4 มิติตามตำแหน่งไพ่: การงานและโอกาส, การเงินและโชคลาภ, ความรักและคนรอบข้าง, จุดต้องระวังพร้อมวิธีทำบุญเสริมดวงเฉพาะตัว"
    ].join("\n");
  }

  return "";
}

/**
 * Creates a text-only (silent) tarot session, runs a complete Gemini reading
 * across all drawn cards (up to 10 cards Celtic Cross), and persists cards + transcript.
 */
export async function startTextTarotSession(
  lineUserId: string,
  params: {
    spreadType: SpreadType;
    question: string;
    picks: DrawnCardInput[];
    specialContext?: SpecialSpreadContext;
    fortuneTellerId?: string;
  }
): Promise<StartTextTarotResult> {
  const apiKey = env.GEMINI_API_KEY.trim();
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY is not configured.");
  }

  const requestedTellerId = params.fortuneTellerId?.trim() || "pan";
  const registryTeller = await getFortuneTellerRegistryItem(requestedTellerId);
  if (!registryTeller) {
    throw new SessionValidationError(
      `ไม่พบหมอดูรหัส "${requestedTellerId}" หรือยังไม่เปิดให้บริการในขณะนี้`
    );
  }
  const tellerId = registryTeller.id;
  const tellerDisplay = await resolveTellerDisplay(tellerId, "tarot");
  const selfName = tellerDisplay.shortName;
  const cleanQuestion = params.question.trim();
  if (cleanQuestion.length < 2) {
    throw new SessionValidationError(
      `กรุณาพิมพ์คำถามที่อยากให้${tellerDisplay.name}ช่วยเปิดไพ่ก่อนนะคะ`
    );
  }

  const user = await ensureUser(lineUserId);
  if (!user.is_beta_allowed) {
    throw new SessionAuthError(
      "บัญชียังไม่ได้รับสิทธิ์เข้าห้องดูดวง Beta กรุณาแจ้งแอดมินเปิดสิทธิ์ให้ก่อนนะคะ"
    );
  }

  void recordUserActivity(lineUserId).catch(() => {});

  await closeDanglingActiveSessionsForUser(lineUserId);

  const [settings, dailySessions, globalSessions] = await Promise.all([
    getAppSettings(),
    getDailySessionCount(lineUserId),
    getGlobalDailySessionCount()
  ]);
  if (dailySessions >= settings.daily_session_limit) {
    throw new SessionQuotaError(
      `วันนี้คุณใช้โควตาห้องดูดวงครบ ${settings.daily_session_limit} ครั้งแล้วนะคะ พรุ่งนี้ค่อยมาเปิดไพ่กันใหม่นะ`
    );
  }
  if (globalSessions >= settings.global_daily_session_limit) {
    throw new SessionQuotaError(
      `วันนี้ห้องดูดวงเปิดให้บริการครบโควตาทั้งระบบ (${settings.global_daily_session_limit} รอบ/วัน) แล้วนะคะ รบกวนกลับมาเปิดไพ่ใหม่พรุ่งนี้นะ`
    );
  }

  const pool = getPool();
  let sessionId: string;
  try {
    const insertRes = await pool.query<{ id: string }>(
      `insert into public.sessions (user_id, fortune_teller_id, status)
       values ($1, $2, 'active')
       returning id::text as id`,
      [lineUserId, tellerId]
    );
    const createdId = insertRes.rows[0]?.id;
    if (!createdId) {
      throw new Error("Failed to create text tarot session.");
    }
    sessionId = createdId;
  } catch (err) {
    const pgCode = (err as { code?: string })?.code;
    if (pgCode === "23505") {
      throw new SessionConflictError(
        "มีห้องดูดวงที่กำลังเปิดค้างอยู่แล้ว กรุณาปิดรอบเดิมก่อนเริ่มรอบใหม่"
      );
    }
    throw err;
  }

  try {
    const { spread, cards } = await saveDrawnCardsAndLookup(
      sessionId,
      lineUserId,
      params.spreadType,
      params.picks
    );

    const [persona, recentChats, lastReadings] = await Promise.all([
      getFortuneTellerPrompts(tellerId),
      getRecentChatLogs(lineUserId, 8),
      getLatestReadingsByDiscipline(lineUserId).catch(() => null)
    ]);

    const userMemState = normalizeMemoryState(
      user.memory_state,
      user.profile_summary
    );
    const crossContext = formatCrossDisciplineContext({
      currentDiscipline: "tarot",
      lastReadings,
      openPredictions: userMemState.openPredictions,
      memoryOptOut: Boolean(user.memory_opt_out),
      maxChars: 420
    });

    const isBroadOverviewQuestion =
      /ภาพรวม|ดวงรวม|ประจำวัน|ประจำเดือน|ประจำปี|ทุกด้าน|โดยรวม|เช็กดวง/u.test(
        cleanQuestion
      );
    const isFocusedSingleQuestion =
      (params.spreadType === "1_card" || params.spreadType === "3_cards") &&
      !isBroadOverviewQuestion;

    const personaStyleLine =
      tellerId === "seer"
        ? `คุณคือ "${persona.name}" ผู้หยั่งรู้แห่ง มูติเวิร์ส (Mootiverse) กำลังอ่านไพ่ทาโร่แบบข้อความ — สไตล์สุขุม เฉียบคม ชัดเจน ตรงประเด็น ไม่อ้อมค้อม แทนตัวเองว่า "${selfName}"`
        : tellerId === "pan"
          ? `คุณคือ "${persona.name}" (${selfName}) แห่ง มูติเวิร์ส (Mootiverse) กำลังอ่านไพ่ทาโร่แบบข้อความ — สไตล์อบอุ่น เป็นกันเอง จริงใจ เข้าใจง่าย แทนตัวเองว่า "${selfName}"`
          : `คุณคือ "${persona.name}" แห่ง มูติเวิร์ส (Mootiverse) กำลังอ่านไพ่ทาโร่แบบข้อความ — แทนตัวเองว่า "${selfName}" และพยากรณ์ตรงประเด็นตามศาสตร์ไพ่ทาโร่อย่างมืออาชีพ`;

    const lengthAndScopeRule = isFocusedSingleQuestion
      ? spread.cardCount === 1
        ? [
            "- ลูกดวงถามคำถามเฉพาะเจาะจง (ไพ่ 1 ใบ): ให้ตอบตรงประเด็นที่ถามทันที กระชับ ชัดเจน ประมาณ 3-5 ประโยค แล้วปิดด้วยข้อควรระวังหรือทริคที่เอาไปใช้ได้จริง 1 ประโยคสั้นๆ",
            "- ห้ามเขียนยาวเป็นเรียงความ และห้ามลามไปทำนายเรื่องอื่นที่ไม่ได้ถาม (เช่น การงาน การเงิน ความรัก ครอบครัว) ยกเว้นเชื่อมตรงกับคำถาม"
          ].join("\n")
        : [
            "- ลูกดวงถามคำถามเฉพาะเจาะจง (ไพ่ 3 ใบ): อธิบายไพ่ใบละ 1-2 ประโยคที่เชื่อมตรงกับคำถามเท่านั้น + สรุปคำตอบและคำแนะนำสั้นๆ 2 ประโยค",
            "- ห้ามลามไปทำนายทุกด้านที่ไม่ได้ถาม ให้โฟกัสเฉพาะคำถามของลูกดวงเพื่อให้อ่านจบไวและตรงใจ"
          ].join("\n")
      : params.spreadType === "love_couple"
        ? [
            "- อธิบายไพ่ทั้ง 5 ตำแหน่งใบละ 1-2 ประโยคที่เชื่อมตรงกับความสัมพันธ์และสถานะที่ลูกดวงบอก + สรุปภาพรวมความรักและข้อควรระวัง 2-3 ประโยค",
            "- ห้ามลามไปแถมเรื่องอื่นที่ไม่ได้ถาม (เช่น การงาน การเงิน หรือการนอนหลับ) เพื่อให้คำทำนายคมและตรงคำถามที่สุด"
          ].join("\n")
        : [
            spread.cardCount >= 10
              ? "- อธิบายครบทั้ง 10 ใบ ใบละ 1-2 ประโยคที่เชื่อมโยงตรงกับคำถาม แล้วสรุปภาพรวม 3-4 ประโยค"
              : "- อธิบายครบทุกใบ ใบละ 2 ประโยคที่เชื่อมโยงตรงกับคำถาม แล้วสรุปภาพรวม 2-3 ประโยค",
            "- ครอบคลุมมิติสำคัญให้ครบตามคำถามและชุดไพ่ (การงาน การเงิน โชคลาภ ความรัก สุขภาพด้านพลังงาน ข้อควรระวัง และวิธีเสริมดวงตามหน้าไพ่ที่เปิดได้ — ห้ามใช้คำเดิมซ้ำทุกรอบ)"
          ].join("\n");

    const specialContextBlock = buildSpecialSpreadContextBlock({
      spreadType: params.spreadType,
      specialContext: params.specialContext,
      userNickname: user.nickname,
      userBirthDate: user.birth_date,
      selfName
    });

    const prompt = [
      personaStyleLine,
      `ความจำและพื้นดวงของลูกดวง:\n${formatUserMemoryForPrompt(user, {
        maxChars: 1200,
        includeAstrology: true,
        includeStyle: true
      })}`,
      `บริบทแชทล่าสุด:\n${formatRecentChats(recentChats)}`,
      ...(crossContext
        ? [`[ความเชื่อมโยงข้ามศาสตร์ (อ้างอิงเฉพาะเมื่อตรงคำถาม)]\n${crossContext}`]
        : []),
      "กติกาความสดใหม่: ให้อ่านวิเคราะห์สดใหม่จากหน้าไพ่และคำถามรอบนี้เท่านั้น ห้ามลอกคำทำนายรอบก่อน",
      "",
      `คำถามของลูกดวง: "${cleanQuestion}"`,
      `รูปแบบไพ่: ${spread.name}`,
      specialContextBlock,
      formatTarotSynthesisForPrompt(cards, cleanQuestion),
      `ไพ่ที่ลูกดวงเลือก:\n${formatCardsDetail(cards)}`,
      "",
      "กติกาสำคัญ:",
      `- แทนตัวเองว่า '${selfName}' • หากทราบชื่อเล่นให้เรียก 'คุณ<ชื่อเล่น>' แต่หากยังไม่ทราบชื่อเล่น ห้ามเขียน 'ค่ะคุณ' หรือ 'สวัสดีค่ะคุณ' ลอยๆ`,
      "- ใช้ข้อความธรรมดา ห้ามใช้ Markdown (** หรือ ###) เว้นบรรทัดให้อ่านง่าย ใช้ • นำหน้าหัวข้อย่อยได้",
      lengthAndScopeRule,
      "- ด้านสุขภาพ: อ่านพลังงานความล้า/การพักผ่อนและแนะให้พบแพทย์หากมีอาการจริง ห้ามวินิจฉัยโรค แนะนำยา ใบ้เลขหวยตรงๆ หรือแนะนำการลงทุน/กฎหมาย และห้ามฟันธงเรื่องความตาย/ถึงฆาต",
      "- กติกาการพยากรณ์ตามศาสตร์จริง (ทายตรง ไม่โลกสวย ไม่ปลอบแบบ AI): ห้ามอวย กลบเกลื่อน หรือบิดไพ่ร้ายให้เป็นคำปลอบใจสวยหรูแบบ AI เด็ดขาด หากเปิดได้ไพ่เคราะห์ ไพ่เตือนแรง หรือไพ่กลับหัว (เช่น หอคอย/The Tower, 10 ดาบ, 3 ดาบ, 5 เหรียญ, ปีศาจ, รถม้ากลับหัว) ต้องทักเรื่องร้ายหรือความเสี่ยงอย่างตรงไปตรงมาตามตำราจริง เช่น เกณฑ์อุบัติเหตุจากการเดินทาง/ขับขี่/ของมีคม, เกณฑ์เสียทรัพย์ก้อนใหญ่/ถูกเอาเปรียบ/โดนหักหลัง, เหตุพลิกผันกะทันหันเรื่องงานหรือความรัก, ปากเสียงแตกหัก หรือความล้าสะสมหนัก พร้อมแนะวิธีป้องกันและแก้เคล็ดแบบไทยที่ทำได้จริงเพื่อเปลี่ยนหนักให้เป็นเบา",
      "- กติกาคำถามรอบนี้ (Topic-First Priority & Anti-Repetition): คำถามรอบนี้ของลูกดวงมีน้ำหนักสูงสุดเหนือความจำเดิมและผลดูดวงครั้งก่อน ห้ามลอกคำทำนายหรือคำแนะนำเดิมซ้ำ และปรับวิธีเสริมดวงให้สอดคล้องกับหน้าไพ่และคำถามรอบนี้โดยเฉพาะ",
      "- ผสานข้อมูลจาก [พลังรวมทั้งกระดาน] (ดุลธาตุ สัดส่วนไพ่ใหญ่/ไพ่บุคคล/กลับหัว เลขซ้ำ และจังหวะเวลา) เข้ากับการอธิบายอย่างเป็นธรรมชาติสไตล์อาจารย์อ่านไพ่ ห้ามท่องตัวเลขดิบแบบหุ่นยนต์",
      "- ในช่อง reading ให้มีหัวข้อสั้นๆ '• สิ่งที่ควรระวังช่วงนี้: ...' (1-2 ประโยคตรงจุดจากหน้าไพ่จริง ไม่อ้อมค้อม) เสมอ",
      "",
      "ตอบเป็น JSON เท่านั้น ตามโครงสร้างนี้:",
      JSON.stringify({
        reading: `คำทำนายฉบับเต็มสไตล์${selfName} ที่ตรงประเด็น อ่านง่าย จบบริบูรณ์ (ปิดท้ายชวนถามเจาะลึกได้ 1 ประโยคสั้นๆ)`,
        headline: "สรุปคำตอบสั้นๆ 1 บรรทัดไม่เกิน 40 ตัวอักษร สำหรับขึ้นหัวการ์ดแชร์ (เช่น 'เดินทางราบรื่น แต่ระวังใจลังเล')",
        overview: "สรุปคำทำนายหลักที่ตอบคำถามของลูกดวงโดยตรง 2-3 ประโยค (ห้ามใส่ประโยคชวนพิมพ์ถามต่อในช่องนี้เด็ดขาด เพื่อใช้แสดงในการ์ดแชร์)",
        advice: "คำแนะนำเชิงปฏิบัติหรือวิธีเสริมดวงตามหน้าไพ่ 1-2 ประโยคสั้นๆ (ห้ามว่าง)"
      })
    ]
      .filter(Boolean)
      .join("\n");

    const ai = new GoogleGenAI({ apiKey });
    const response = await ai.models.generateContent({
      model: env.GEMINI_TEXT_MODEL,
      contents: prompt,
      config: {
        responseMimeType: "application/json",
        temperature: 0.7,
        maxOutputTokens: spread.cardCount >= 10 ? 2400 : 1400,
        thinkingConfig: buildGeminiThinkingConfig()
      }
    });

    const rawOutput = response.text?.trim() ?? "";
    let parsedPayload: GeneratedTextReadingPayload | null = null;
    if (rawOutput) {
      try {
        parsedPayload = JSON.parse(rawOutput) as GeneratedTextReadingPayload;
      } catch {
        parsedPayload = null;
      }
    }

    const reading =
      parsedPayload?.reading?.trim() ||
      (!rawOutput.startsWith("{") ? rawOutput : "") ||
      `${selfName}เปิดไพ่บันทึกไว้ให้เรียบร้อยแล้วนะคะ หากอยากให้ขยายความใบไหนพิมพ์ถามต่อด้านล่างได้เลยนะ`;

    const fallbackSummary = buildFallbackShareSummary(reading, cleanQuestion);
    const shareSummary: TextShareSummary = {
      headline:
        parsedPayload?.headline?.trim().slice(0, 80) || fallbackSummary.headline,
      overview:
        parsedPayload?.overview?.trim() || fallbackSummary.overview,
      advice:
        parsedPayload?.advice?.trim() || fallbackSummary.advice
    };

    const usage = extractGenerateContentUsage(response.usageMetadata);

    const time = nowTimeLabel();
    const initialTranscript: StoredTranscriptItem[] = [
      { role: "user", text: cleanQuestion, time },
      { role: "assistant", text: reading, time }
    ];

    await pool.query(
      `update public.sessions
       set transcript = $2::jsonb,
           prompt_tokens = prompt_tokens + $4,
           response_tokens = response_tokens + $5
       where id = $1::uuid and user_id = $3`,
      [sessionId, JSON.stringify(initialTranscript), lineUserId, usage.promptTokens, usage.responseTokens]
    );

    void incrementSessionsSinceCompaction(lineUserId).catch((err) => {
      console.warn(
        `[TextTarot] Failed to increment compaction counter for ${lineUserId}:`,
        err instanceof Error ? err.message : String(err)
      );
    });

    if (!user.memory_opt_out && cleanQuestion.length >= 6) {
      void extractAndMergeChatMemory(
        lineUserId,
        cleanQuestion,
        "",
        user.profile_summary ?? {}
      ).catch((err) => {
        console.warn(
          `[TextTarot] Memory extraction failed for ${lineUserId}:`,
          err instanceof Error ? err.message : String(err)
        );
      });
    }

    if (!user.memory_opt_out && shareSummary.headline.trim().length > 0) {
      void mergeUserMemory(lineUserId, {
        has_updates: true,
        new_prediction: {
          discipline: "tarot",
          summary: shareSummary.headline.trim(),
          target_window: cleanQuestion.slice(0, 36)
        }
      }).catch(() => {});
    }

    return {
      sessionId,
      spread,
      cards,
      reading,
      shareSummary,
      remainingFollowUps: MAX_TEXT_FOLLOWUPS
    };
  } catch (err) {
    await pool
      .query(
        `update public.sessions
         set status = 'aborted',
             ended_at = now()
         where id = $1::uuid and status = 'active'`,
        [sessionId]
      )
      .catch(() => {});
    throw err;
  }
}

export async function askTextTarotFollowUp(
  sessionId: string,
  lineUserId: string,
  message: string
): Promise<TextTarotFollowUpResult> {
  const session = await assertSessionOwnership(sessionId, lineUserId);
  if (session.status !== "active") {
    throw new SessionValidationError("รอบดูดวงนี้จบไปแล้ว กรุณาเริ่มเปิดไพ่รอบใหม่นะคะ");
  }

  const cleanMessage = message.trim();
  if (!cleanMessage) {
    throw new SessionValidationError("กรุณาพิมพ์คำถามเพิ่มเติมก่อนกดส่งนะคะ");
  }

  const pool = getPool();
  const rowRes = await pool.query<{
    fortune_teller_id: string | null;
    reading_type: string | null;
    cards_drawn: { spreadName?: string; cards?: EnrichedDrawnCard[] } | null;
    transcript: StoredTranscriptItem[] | null;
    nickname: string | null;
    birth_date: string | null;
    profile_summary: Record<string, unknown> | null;
    memory_state: unknown;
    memory_opt_out: boolean;
  }>(
    `select s.fortune_teller_id, s.reading_type, s.cards_drawn, s.transcript, u.nickname, u.birth_date::text as birth_date, u.profile_summary, u.memory_state, coalesce(u.memory_opt_out, false) as memory_opt_out
     from public.sessions s
     join public.users u on u.line_user_id = s.user_id
     where s.id = $1::uuid and s.user_id = $2`,
    [sessionId, lineUserId]
  );

  const row = rowRes.rows[0];
  if (!row) {
    throw new SessionValidationError("ไม่พบข้อมูลรอบดูดวงนี้");
  }

  const display = await resolveTellerDisplay(
    row.fortune_teller_id,
    row.reading_type ?? "tarot"
  );
  const tellerLabel = display.name;
  const selfName = display.shortName;
  const isSeer = display.id === "seer";

  const transcript = Array.isArray(row.transcript) ? row.transcript : [];
  const userTurns = transcript.filter((t) => t.role === "user").length;
  const followUpsUsed = Math.max(0, userTurns - 1);
  if (followUpsUsed >= MAX_TEXT_FOLLOWUPS) {
    throw new SessionQuotaError(
      "ถามเพิ่มเติมครบโควตาของรอบนี้แล้วนะคะ กดจบรอบเพื่อรับสรุปเข้าแชต LINE ได้เลยค่ะ"
    );
  }

  const cards = Array.isArray(row.cards_drawn?.cards) ? row.cards_drawn.cards : [];
  const transcriptText = transcript
    .slice(-12)
    .map((t) => `${t.role === "assistant" ? tellerLabel : "ลูกดวง"}: ${t.text}`)
    .join("\n");

  const apiKey = env.GEMINI_API_KEY.trim();
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY is not configured.");
  }

  const userMemoryText = formatUserMemoryForPrompt(
    {
      line_user_id: lineUserId,
      nickname: row.nickname,
      birth_date: row.birth_date,
      profile_summary: row.profile_summary ?? {},
      is_beta_allowed: true,
      memory_state: row.memory_state as Record<string, unknown> | null,
      memory_opt_out: row.memory_opt_out
    },
    { maxChars: 1200, includeAstrology: true, includeStyle: true }
  );

  const prompt = [
    `คุณคือ "${tellerLabel}" (${selfName}) กำลังตอบคำถามเพิ่มเติมจากหน้าไพ่ที่เปิดไว้ในรอบนี้ (โหมดอ่านข้อความ)`,
    `ความจำและสไตล์ที่ลูกดวงชอบ:\n${userMemoryText}`,
    cards.length > 0 ? formatTarotSynthesisForPrompt(cards, cleanMessage) : "",
    cards.length > 0 ? `หน้าไพ่ที่เปิดไว้:\n${formatCardsDetail(cards)}` : "",
    `บทสนทนาในรอบนี้:\n${transcriptText}`,
    `คำถามเพิ่มเติมจากลูกดวง: "${cleanMessage}"`,
    [
      "กติกาการตอบคำถามต่อเนื่อง:",
      "- ห้ามขึ้นต้นด้วยคำทักทายเช่น 'สวัสดีค่ะ' หรือ 'สวัสดีครับ' ซ้ำเพราะอยู่ในห้องสนทนาเดิมแล้ว ให้ตอบเข้าประเด็นทันที",
      "- ห้ามก๊อปคำทำนายเดิมหรือวลีเดิมจากบทสนทนาก่อนหน้ามาพูดวนซ้ำ ให้ขยับมุมมองให้ลึกขึ้นหรือตอบเจาะจงคำถามใหม่ (เช่น จังหวะเวลา วิธีสื่อสาร หรือการวางตัว)",
      "- กติกาเมื่อลูกดวงแก้ข้อเท็จจริงหรือบอกว่าไม่ตรง (ห้ามเถียงและห้ามพลิกลิ้นเนียนอวย): หากลูกดวงบอกบริบทใหม่ (เช่น 'ยังไม่ได้คบแค่คุยอยู่' หรือ 'ฉันอยากเลิกไม่ใช่เขา') ห้ามดึงดันคำทายเดิม และห้ามกลับคำแบบเนียนอวยว่า 'ตรงเป๊ะพอดิบพอดี' ให้รับฟังและยอมรับบริบทใหม่อย่างซื่อสัตย์ (เช่น 'ขอบคุณที่บอกเพิ่มเติมค่ะ พอรู้ว่าเป็นฝั่งคุณเองที่อยากถอย / สถานะเป็นคนคุย ภาพหน้าไพ่ก็ชัดขึ้นเลยค่ะ...') แล้วอ่านเชื่อมกลับไปที่ตำแหน่งไพ่จริงพร้อมคำแนะนำที่นำไปใช้ได้จริง",
      `- ตอบ 2-4 ประโยค ${isSeer ? "สุขุม คมชัด ไม่อ้อมค้อม" : "อบอุ่น เป็นกันเอง"} ใช้ข้อความธรรมดา (ไม่ใช้ Markdown ** หรือ ###) แทนตัวเองว่า '${selfName}' และหากยังไม่ทราบชื่อเล่นห้ามใช้คำว่า 'ค่ะคุณ' ลอยๆ`
    ].join("\n")
  ]
    .filter(Boolean)
    .join("\n\n");

  const ai = new GoogleGenAI({ apiKey });
  const response = await ai.models.generateContent({
    model: env.GEMINI_TEXT_MODEL,
    contents: prompt,
    config: {
      temperature: 0.7,
      maxOutputTokens: 700,
      thinkingConfig: buildGeminiThinkingConfig()
    }
  });

  const reply =
    response.text?.trim() || `${selfName}รับทราบแล้วนะคะ ลองค่อยๆ ไตร่ตรองตามหน้าไพ่ดูนะ`;

  const usage = extractGenerateContentUsage(response.usageMetadata);

  const time = nowTimeLabel();
  const nextTranscript: StoredTranscriptItem[] = [
    ...transcript,
    { role: "user", text: cleanMessage, time },
    { role: "assistant", text: reply, time }
  ];

  await pool.query(
    `update public.sessions
     set transcript = $2::jsonb,
         prompt_tokens = prompt_tokens + $4,
         response_tokens = response_tokens + $5
     where id = $1::uuid and user_id = $3`,
    [sessionId, JSON.stringify(nextTranscript), lineUserId, usage.promptTokens, usage.responseTokens]
  );

  if (!row.memory_opt_out && cleanMessage.length >= 10) {
    void extractAndMergeChatMemory(
      lineUserId,
      cleanMessage,
      "",
      row.profile_summary ?? {}
    ).catch((err) => {
      console.warn(
        `[TextTarot] Follow-up memory extraction failed for ${lineUserId}:`,
        err instanceof Error ? err.message : String(err)
      );
    });
  }

  return {
    reply,
    remainingFollowUps: Math.max(0, MAX_TEXT_FOLLOWUPS - (followUpsUsed + 1))
  };
}
