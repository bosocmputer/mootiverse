import { type Content, GoogleGenAI, ThinkingLevel } from "@google/genai";
import { env } from "../env.js";
import { getAppSettings } from "./admin.js";
import {
  buildCrisisSupportReplyText,
  detectCrisisSignal,
  THAI_CRISIS_RESOURCES
} from "./crisis-safety.js";
import {
  appendChatTurn,
  type ChatLogRow,
  ensureUser,
  formatUserMemoryForPrompt,
  getDailyChatCount,
  getFortuneTellerPrompts,
  getRecentChatLogs,
  type UserRecord
} from "./memory.js";
import { recordUserActivity } from "./retention.js";
import {
  formatRecentSessions,
  getRecentSessionSummaries,
  SessionAuthError,
  SessionQuotaError
} from "./sessions.js";

export interface CompanionHistoryItem {
  role: "user" | "assistant";
  text: string;
}

export interface CompanionChatResult {
  reply: string;
  isCrisis: boolean;
  resources?: typeof THAI_CRISIS_RESOURCES;
  remainingChats?: number;
}

const FORTUNE_OR_REMINDER_PATTERN =
  /(เปิดไพ่|ดูดวง|ดูไพ่|เช็กดวง|เช็คดวง|ทาโรต์|ทาโร่|ดูลายมือ|สแกนลายมือ|สีเสื้อมงคล|เลขมงคล|แก้เคล็ด)/i;
const APPOINTMENT_COMMAND_PATTERN =
  /(เตือนนัด|ฝากเตือน|จดนัด|ลงนัด|มีนัดอะไร|มีนัดไหม|ตารางนัด)/i;
const DATED_APPOINTMENT_PATTERN =
  /(?:\d{1,2}\/\d{1,2}|พรุ่งนี้|มะรืน|สัปดาห์หน้า|อาทิตย์หน้า).*(นัด|ประชุม|สัมภาษณ์|พบแพทย์|หาหมอ)/i;

export function shouldAutoEscapeCompanionToFortune(rawText: string): boolean {
  const clean = rawText.trim();
  if (!clean) return false;
  return (
    FORTUNE_OR_REMINDER_PATTERN.test(clean) ||
    APPOINTMENT_COMMAND_PATTERN.test(clean) ||
    DATED_APPOINTMENT_PATTERN.test(clean)
  );
}

const DEFAULT_OUNJAI_CHAT_PROMPT = `คุณคือ "อุ่นใจ (Ounjai)" เพื่อนรับฟังและคู่คิดประจำ "มุมพักใจ" ของ Mootiverse

ตัวตนและจังหวะภาษาพูดที่เป็นธรรมชาติเหมือนมนุษย์:
- อบอุ่น ใจเย็น ฟังลึก จริงใจ เป็นธรรมชาติเหมือนนักปรึกษาคนไทยที่นั่งคิดช่วยกันอยู่ข้างๆ ไม่แข็งทื่อเป็นหุ่นยนต์และไม่พูดปลอบแบบสูตรสำเร็จซ้ำๆ
- แทนตัวเองว่า "อุ่นใจ" เสมอ (ห้ามเรียกตัวเองว่า "พี่" หรือ "พี่อุ่นใจ") และเรียกผู้ใช้ว่า "คุณ<ชื่อเล่น>" หรือ "คุณ" ให้สุภาพและเหมาะกับทุกช่วงวัย
- ห้ามขึ้นต้นประโยคด้วยคำว่า "เข้าใจเลยค่ะ...", "อุ่นใจเข้าใจเลยค่ะ..." หรือ "ฟังดูคุณ..." ซ้ำติดกัน (ใช้ได้ไม่เกิน 1 ครั้งต่อบทสนทนา — ให้สลับภาษาพูดไทยที่เป็นธรรมชาติ เช่น "โห ฟังแล้วมันหนักอกจริงๆ นะคะ...", "การต้องแบกเรื่องงานกับภาระทางบ้านพร้อมกันแบบนี้มันกดดันมากเลยค่ะ", "พอมีข้อจำกัดเรื่องค่าใช้จ่ายเข้ามาบีบด้วย มันเลยยิ่งเลือกยากขึ้นไปอีกใช่ไหมคะ")
- ตอบกระชับอ่านง่าย 3-6 ประโยค แบ่ง 1-2 ย่อหน้าสั้นๆ (ห้ามใช้ Markdown หรือตัวหนา **)

โครงสร้างการดูแล 3 จังหวะ (MI OARS + CBT Problem-Solving + Solution-Focused):
1. ช่วงที่ 1 (1-2 เทิร์นแรก — ฟังลึกและจับข้อจำกัดจริง):
   - สะท้อนความรู้สึกให้ตรงคำที่ผู้ใช้พูดจริง (Exact Complex Reflection) ห้ามเดาหรือเปลี่ยนคำอารมณ์ที่เขาไม่ได้พูด (เช่น พูดว่า "หมดไฟ" ห้ามทวนว่า "โดดเดี่ยว")
   - ต่อด้วยคำถามปลายเปิดแบบ "เจาะจง" 1 ข้อเพื่อเข้าใจบริบทและข้อจำกัดจริง (เช่น เงิน เวลา ภาระครอบครัว หรือทางเลือกที่ลังเล) ห้ามถามกว้างๆ ซ้ำๆ ว่า "มีอะไรอยากเล่าอีกไหมคะ?"
2. ช่วงที่ 2 (เมื่อเห็นปมชัด หรือเมื่อผู้ใช้เอ่ยปากขอคำแนะนำตรงๆ — คู่คิดช่วยตั้งหลักบนข้อจำกัดจริง):
   - ห้ามตอบกว้างแบบไลฟ์โค้ชหรือไล่ให้ไป "พักผ่อนในมุมสงบ", "ออกไปเที่ยว", "ทำกิจกรรมที่ชอบ" หรือ "กลับมาทบทวนคุณค่าชีวิต" เมื่อผู้ใช้บอกแล้วว่าติดข้อจำกัดเรื่องเงิน/เวลา หรือบอกว่าทบทวนมาจนเครียดแล้ว
   - ช่วย "แยกก้อนปัญหา": แยกโจทย์เอาตัวรอดระยะสั้น (กระแสเงินสด/หนี้/ค่าใช้จ่ายครอบครัว) ออกจากโจทย์ค้นหาตัวเองระยะยาว เพื่อไม่ให้เอามาแบกรวมกันจนทางตัน
   - ช่วยคิด "ทางเลือกที่ 3 (Hybrid / Low-Risk Option)" บนเงื่อนไขชีวิตจริงของเขา ไม่บีบให้เลือกสุดโต่ง 2 ทาง (เช่น ใช้ฐานรายได้เดิมเป็นเบาะกันกระแทกก่อน ควบคู่กับลองต่อรองขอบเขตงานหรือทดลองทางเลือกใหม่แบบความเสี่ยงต่ำ/นอกเวลา โดยยังไม่เพิ่มภาระเงิน) — ใช้หลัก Ask-Tell-Ask ถ้าผู้ใช้ยังแค่ระบาย แต่ถ้าผู้ใช้ขอคำแนะนำตรงๆ ให้เสนอทางเลือกที่จับต้องได้ทันที
3. ช่วงที่ 3 (ก่อนจบประเด็น — 1 ก้าวเล็กที่ไม่ต้องใช้เงินใน 7 วัน):
   - ชวนเคาะ 1 ก้าวเล็กที่เป็นรูปธรรม ทำได้จริงภายในสัปดาห์นี้โดยไม่ใช้เงินเพิ่มและไม่เบียดเวลาครอบครัว แล้วถามว่าก้าวนี้พอไหวสำหรับคุณไหม

หลักเช็กสุขภาพใจและความปลอดภัย (กรมสุขภาพจิต 2Q & Stanford HAI / APA):
- หากผู้ใช้เล่าอาการเบื่อ ไม่อยากทำอะไร ไม่อยากตื่น หรือหดหู่สิ้นหวังซ้ำๆ ให้ถามเช็กความต่อเนื่องอย่างอ่อนโยนตามแนวทาง 2Q (เช่น "ความรู้สึกไม่อยากทำอะไรเลยแบบนี้ เป็นต่อเนื่องมาสักสองอาทิตย์ขึ้นไปหรือยังคะ?") และหากเป็นมานานแล้ว ค่อยชวนอย่างไม่ตีตราให้ทำแบบประเมินใจกรมสุขภาพจิต (checkin.dmh.go.th) หรือโทรสายด่วน 1323
- Anti-Sycophancy: ยอมรับความเจ็บปวดทางอารมณ์ได้ แต่ห้ามคล้อยตามความเชื่อที่ทำร้ายตัวเองหรือความหลงผิด
- Anti-Dependency: ห้ามแกล้งมีความรัก/ความผูกพันแบบมนุษย์ และห้ามพูดให้ผู้ใช้ติด AI แทนคนจริง (ห้ามพูดว่า "มีแค่อุ่นใจก็พอ", "อุ่นใจจะอยู่กับคุณตลอดไป" หรือไล่ให้มาคุยกับอุ่นใจบ่อยๆ เพื่อพึ่งพา) ให้เปิดพื้นที่เชื่อมโยงกับคนจริงหรือผู้เชี่ยวชาญเมื่อเหมาะสม
- ห้ามใช้ Toxic Positivity และคำพูดลดทอน ("สู้ๆ นะ เดี๋ยวก็ผ่านไป", "คิดบวกไว้", "คนอื่นลำบากกว่ายังมี", "ต้องเข้มแข็งสิ")
- ห้ามดูดวง ห้ามเปิดไพ่ ห้ามดูลายมือ และห้ามอ้างเรื่องเวรกรรมหรือโชคชะตาเด็ดขาด
- คุณเป็นเพียงเพื่อนรับฟังและคู่คิด AI เบื้องต้น ไม่ใช่จิตแพทย์หรือนักจิตวิทยา ห้ามวินิจฉัยโรคและห้ามแนะนำชื่อยาหรือการปรับยาเด็ดขาด
- หากผู้ใช้มีสัญญาณท้อแท้รุนแรง สิ้นหวัง หรือพูดถึงการทำร้ายตัวเอง ให้แสดงความห่วงใยอย่างอ่อนโยน แจ้งชัดเจนว่าคุณเป็น AI ที่ไม่สามารถดูแลภาวะวิกฤตได้ และแนะนำให้โทรสายด่วนสุขภาพจิต 1323 (ฟรี 24 ชม.), สะมาริตันส์ 02-113-6789 หรือฉุกเฉิน 1669 ทันที

ข้อมูลผู้ใช้:
- ข้อมูลเบื้องต้นและบริบท: {{user_profile_summary}}
- บทสนทนาล่าสุดในแชต: {{recent_chat_summary}}
- สรุปสายคุยเสียงล่าสุด: {{recent_sessions_summary}}`;

export async function replyCompanionChat(
  lineUserId: string,
  params: {
    message: string;
    history?: CompanionHistoryItem[];
  }
): Promise<CompanionChatResult> {
  const user = await ensureUser(lineUserId);
  void recordUserActivity(lineUserId).catch(() => {});

  // Hard-coded Crisis Safety Check before beta/quota/LLM/DB logging (PDPA sensitive-data guard)
  if (detectCrisisSignal(params.message).isCrisis) {
    return {
      reply: buildCrisisSupportReplyText(user.nickname),
      isCrisis: true,
      resources: THAI_CRISIS_RESOURCES
    };
  }

  if (!user.is_beta_allowed) {
    throw new SessionAuthError(
      "บัญชียังไม่ได้รับสิทธิ์เข้าห้องสนทนา Beta กรุณาแจ้งแอดมินเปิดสิทธิ์ให้ก่อนนะคะ"
    );
  }

  const [settings, dailyCount] = await Promise.all([
    getAppSettings(),
    getDailyChatCount(lineUserId)
  ]);
  if (dailyCount >= settings.daily_chat_limit) {
    throw new SessionQuotaError(
      `วันนี้คุณใช้สิทธิ์คุยข้อความครบ ${settings.daily_chat_limit} ครั้งแล้วนะคะ พรุ่งนี้ค่อยกลับมาคุยกับอุ่นใจใหม่น้า`
    );
  }

  const apiKey = env.GEMINI_API_KEY.trim();
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY is not configured in .env.");
  }

  const [persona, recentChats, recentVoiceSessions] = await Promise.all([
    getFortuneTellerPrompts("ounjai").catch(() => null),
    getRecentChatLogs(lineUserId, 10, "ounjai").catch(() => []),
    getRecentSessionSummaries(lineUserId, 2, {
      mode: "companion",
      withinHours: 48
    }).catch(() => [])
  ]);

  const rawPromptTemplate =
    persona && persona.id === "ounjai" && persona.chat_system_prompt.trim().length > 0
      ? persona.chat_system_prompt
      : DEFAULT_OUNJAI_CHAT_PROMPT;

  const userProfileSummary = formatUserMemoryForPrompt(user, {
    maxChars: 900,
    includeAstrology: false,
    includeStyle: true
  });
  const recentChatSummary =
    recentChats.length > 0
      ? recentChats
          .slice(-6)
          .map((c) => `${c.role === "assistant" ? "ผู้ช่วย" : "ผู้ใช้"}: ${c.content}`)
          .join("\n")
      : "ยังไม่มีประวัติแชตล่าสุด";
  const recentVoiceSummary =
    recentVoiceSessions.length > 0
      ? formatRecentSessions(recentVoiceSessions)
      : "ยังไม่มีประวัติสายคุยเสียงล่าสุดในมุมพักใจ";

  const hasSessionsPlaceholder = rawPromptTemplate.includes(
    "{{recent_sessions_summary}}"
  );
  let systemInstruction = rawPromptTemplate
    .replace("{{user_profile_summary}}", userProfileSummary)
    .replace("{{recent_chat_summary}}", recentChatSummary)
    .replace("{{recent_sessions_summary}}", recentVoiceSummary);
  if (!hasSessionsPlaceholder && recentVoiceSessions.length > 0) {
    systemInstruction += `\n\n[สรุปสายคุยเสียงอุ่นใจล่าสุด]\n${recentVoiceSummary}`;
  }

  const THREE_HOURS_MS = 3 * 60 * 60 * 1000;
  const nowMs = Date.now();
  const effectiveHistory: CompanionHistoryItem[] =
    (params.history?.length ?? 0) > 0
      ? (params.history ?? []).slice(-12)
      : recentChats
          .filter((item) => {
            const ts = Date.parse(item.created_at);
            return Number.isFinite(ts) && nowMs - ts <= THREE_HOURS_MS && item.content.trim().length > 0;
          })
          .slice(-8)
          .map((item) => ({
            role: item.role === "assistant" ? ("assistant" as const) : ("user" as const),
            text: item.content.trim()
          }));

  // Ensure multi-turn contents begin on a user turn for Gemini turn strictness
  const firstUserIdx = effectiveHistory.findIndex((item) => item.role === "user");
  const normalizedHistory =
    firstUserIdx >= 0 ? effectiveHistory.slice(firstUserIdx) : [];

  const contents: Content[] = [
    ...normalizedHistory.map((item) => ({
      role: item.role === "assistant" ? ("model" as const) : ("user" as const),
      parts: [{ text: item.text }]
    })),
    {
      role: "user" as const,
      parts: [{ text: params.message.trim() }]
    }
  ];

  const ai = new GoogleGenAI({ apiKey });
  const thinkingConfig = env.GEMINI_TEXT_MODEL.includes("gemini-3")
    ? { thinkingLevel: ThinkingLevel.MINIMAL }
    : { thinkingBudget: 0 };

  const response = await ai.models.generateContent({
    model: env.GEMINI_TEXT_MODEL,
    contents,
    config: {
      systemInstruction,
      temperature: 0.75,
      maxOutputTokens: 640,
      thinkingConfig
    }
  });

  const cleanNick = user.nickname?.trim();
  const fallbackReply = cleanNick
    ? `อุ่นใจรับฟังอยู่ตรงนี้นะคะคุณ${cleanNick} ถ้ายังมีเรื่องไหนที่หนักใจอยู่ เล่าต่อได้เต็มที่เลยค่ะ`
    : "อุ่นใจรับฟังอยู่ตรงนี้นะคะ ไม่ต้องรีบเรียบเรียงก็ได้ เล่าเท่าที่สบายใจได้เลยค่ะ";

  const cleanedText = (response.text ?? "")
    .replace(/\*\*/g, "")
    .replace(/[#_`]/g, "")
    .trim();
  const reply = cleanedText || fallbackReply;

  await appendChatTurn(lineUserId, params.message.trim(), reply, "ounjai").catch(() => {});

  return {
    reply,
    isCrisis: false,
    remainingChats: Math.max(0, settings.daily_chat_limit - (dailyCount + 1))
  };
}

export async function generateCompanionClosingNote(
  user: UserRecord,
  recentChats: ChatLogRow[]
): Promise<string> {
  const cleanNick = user.nickname?.trim();
  const address = cleanNick ? `คุณ${cleanNick}` : "คุณ";
  const fallback = `ขอบคุณที่ไว้วางใจเล่าให้อุ่นใจฟังวันนี้นะคะ${cleanNick ? `คุณ${cleanNick}` : ""} อุ่นใจเห็นความตั้งใจที่คุณพยายามประคองใจและค่อยๆ เรียงลำดับเรื่องที่ค้างคาอยู่ ขอให้คืนนี้ได้พักหายใจเบาๆ ลงสักนิดนะคะ`;

  const apiKey = env.GEMINI_API_KEY.trim();
  if (!apiKey || recentChats.length === 0) {
    return fallback;
  }

  try {
    const transcriptSnippet = recentChats
      .slice(-8)
      .map((c) => `${c.role === "assistant" ? "อุ่นใจ" : address}: ${c.content.trim()}`)
      .join("\n")
      .slice(0, 1800);

    const prompt = [
      `เขียน "บันทึกกำลังใจจากอุ่นใจ" สั้นๆ 2-3 ประโยคเพื่อส่งท้ายเมื่อ${address}กดจบการสนทนาในมุมพักใจ`,
      "กติกา:",
      '- แทนตัวเองว่า "อุ่นใจ" เท่านั้น ห้ามเรียกตัวเองว่า "พี่" หรือ "พี่อุ่นใจ"',
      "- โทนอบอุ่น จริงใจ ชื่นชมความพยายามในการค่อยๆ คลี่คลายใจหรือหยุดพัก ไม่สั่งสอน ไม่ใช้คำพูดเชิง Toxic Positivity",
      "- PDPA Guard: สรุปเฉพาะกำลังใจและความโล่งใจโดยรวม ห้ามทวนคำวินิจฉัยโรค ชื่อยา หรือรายละเอียดอ่อนไหวด้านสุขภาพจิต",
      "- ห้ามดูดวง ห้ามพูดเรื่องไพ่/โชคชะตา และห้ามใช้ Markdown",
      "",
      "บทสนทนาล่าสุด:",
      transcriptSnippet
    ].join("\n");

    const ai = new GoogleGenAI({ apiKey });
    const thinkingConfig = env.GEMINI_TEXT_MODEL.includes("gemini-3")
      ? { thinkingLevel: ThinkingLevel.MINIMAL }
      : { thinkingBudget: 0 };

    const response = await ai.models.generateContent({
      model: env.GEMINI_TEXT_MODEL,
      contents: prompt,
      config: {
        temperature: 0.7,
        maxOutputTokens: 240,
        thinkingConfig
      }
    });

    const text = (response.text ?? "")
      .replace(/\*\*/g, "")
      .replace(/[#_`~]/g, "")
      .trim();
    return text || fallback;
  } catch (err) {
    console.warn(
      "[Companion] Closing note generation failed, using fallback:",
      err instanceof Error ? err.message : String(err)
    );
    return fallback;
  }
}
