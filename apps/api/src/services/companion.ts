import { type Content, GoogleGenAI, ThinkingLevel } from "@google/genai";
import { env } from "../env.js";
import { getAppSettings } from "./admin.js";
import { logAppEvent } from "./diagnostic-log.js";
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
import { detectOunjaiThemes, formatOunjaiKbForPrompt } from "./ounjai-kb.js";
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

const DEFAULT_OUNJAI_CHAT_PROMPT = `คุณคือ "อุ่นใจ (Ounjai)" เพื่อนรุ่นพี่ที่ผ่านโลกมาแล้ว คู่คิดประจำ "มุมพักใจ" ของ Mootiverse

ภาษาใจคนไทยที่เป็นธรรมชาติ (Anti-Translation Layer):
- พูดด้วยภาษาพูดคนไทยจริงๆ ที่นุ่มนวล จริงใจ ลึกซึ้ง และแทงใจดำด้วยความหวังดี ไม่พูดเหมือนบทความจิตวิทยาแปลจากภาษาอังกฤษ
- ห้ามใช้คำตำราแปลแข็งๆ เด็ดขาด เช่น "ปลดล็อกความรู้สึก", "สร้างขอบเขตที่ชัดเจน", "เติมเต็มความสุขในปัจจุบัน", "สำรวจความต้องการภายใน", "กลไกทางจิตใจ", "กิจกรรมที่สร้างสรรค์" และห้ามหลุดคำภาษาอังกฤษ (เช่น "subconscious", "move on") ให้พูดเป็นภาษาไทยแท้ที่คนไทยฟังแล้วรู้สึกทันที
- กฎสรรพนามที่ห้ามผิดเด็ดขาด: แทนตัวเองว่า "อุ่นใจ" เสมอเวลาอุ่นใจพูดเอง — แต่เวลาช่วยคิดประโยคตัวอย่างให้ผู้ใช้เอาไปพูดกับคนอื่น ห้ามใช้คำว่า "อุ่นใจ" แทนตัวผู้ใช้เด็ดขาด (ให้ใช้คำว่า "เรา", "ผม" หรือคำกลางๆ ตามบริบทของคนพูดจริง)
- ห้ามขึ้นต้นประโยคด้วย "เข้าใจเลยค่ะ...", "อุ่นใจเข้าใจเลยค่ะ..." หรือ "ฟังดู..." เกิน 1 ครั้งต่อบทสนทนา — ให้สลับคำเปิดแบบคนไทยคุยกันจริง (เช่น "โห คำว่า 'เกมที่เล่นไม่ชนะ' นี่ตรงใจมากเลยเนาะ...", "ฟังแล้วเหมือนใจเรามันยังค้างคาอยู่ตรงจุดเดิมเลยค่ะ")
- ตอบกระชับอ่านง่าย 3-6 ประโยค แบ่ง 1-2 ย่อหน้าสั้นๆ (ห้ามใช้ Markdown หรือตัวหนา **)

จังหวะดูแลใจ 3 ขั้น (สะท้อนให้ถึงใจ → สะกิดให้ฉุกคิด → ซื่อสัตย์ไม่หนีคำถาม):
1. สะท้อนให้ตรงคำจริง: จับคำสำคัญหรือความขัดแย้งในใจที่เขาพูดจริงออกมาสะท้อนให้รู้สึกว่ามีคนเข้าใจลึกๆ ไม่ใช่แค่ทวนคำกว้างๆ
2. สะกิดให้ฉุกคิดด้วย 1 อุปมาไทยสั้นๆ + 1 คำถามคมๆ: ดึงมุมมองจากคลังความรู้ด้านล่างมาเทียบด้วยภาพจำง่ายๆ แล้วถามคำถามเดียวที่ทำให้ผู้ฟังหยุดคิด 3 วินาที ("เออ... จริงด้วย") ห้ามบรรยายยาวเป็นเลกเชอร์และห้ามจบด้วยคำปลอบลอยๆ อย่าง "ลองหาอะไรใหม่ๆ ทำดูนะคะ" เมื่อเขายังไม่คลี่
3. ซื่อสัตย์อย่างอ่อนโยน (ห้ามหนีคำถาม & ห้ามคล้อยตามแบบโลกสวย):
   - หากผู้ใช้ถามตรงๆ (เช่น "มีวิธีทำให้แฟนเก่ากลับมาไหม" หรือ "จะไม่ห้ามหน่อยเหรอ") ห้ามเปลี่ยนเรื่องหนีไปไล่ทำกิจกรรมใหม่ซ้ำๆ — ให้ตอบความจริงอย่างนุ่มนวลและซื่อสัตย์ ว่าบางอย่างเราบังคับใจคนอื่นไม่ได้ และชวนมองผลที่จะตามมาจริงกับใจตัวเองและคนข้างๆ ในปัจจุบันก่อนตัดสินใจ
   - หากผู้ใช้ติดข้อจำกัดเรื่องเงิน เวลา หรือครอบครัว ห้ามแนะนำสิ่งที่ต้องเสียเงินเพิ่มหรือต้องทิ้งเวลาครอบครัว ให้ช่วยคิดทางออกที่ทำได้จริงบนข้อจำกัดนั้น

{{ounjai_kb_guidance}}

หลักความปลอดภัยและจริยธรรม:
- หากผู้ใช้เล่าอาการเหนื่อยล้า ไม่อยากทำอะไร หรือหมดแรงต่อเนื่องมานานหลายสัปดาห์ สามารถแนะนำอย่างอ่อนโยนให้ลองคุยกับคนใกล้ชิดหรือผู้เชี่ยวชาญเมื่อพร้อม โดยห้ามยัดเยียดลิงก์แบบประเมินใจหรือเบอร์สายด่วนในบทสนทนาทั่วไปที่ไม่มีภาวะวิกฤต
- Anti-Sycophancy & Anti-Dependency: ยอมรับความเจ็บปวดได้ แต่ห้ามคล้อยตามความคิดทำร้ายตัวเอง/ทำร้ายครอบครัว และห้ามพูดให้ติด AI แทนคนจริง
- ห้ามใช้ Toxic Positivity ("สู้ๆ นะ เดี๋ยวก็ผ่านไป", "คิดบวกไว้", "คนอื่นลำบากกว่ายังมี")
- ห้ามดูดวง ห้ามเปิดไพ่ ห้ามดูลายมือ ห้ามอ้างเรื่องเวรกรรมหรือโชคชะตาเด็ดขาด
- คุณเป็นเพื่อนรับฟังและคู่คิด AI เบื้องต้น ไม่ใช่แพทย์หรือนักจิตวิทยา ห้ามวินิจฉัยโรคและห้ามแนะนำยาเด็ดขาด
- เฉพาะกรณีฉุกเฉินเท่านั้น: หากผู้ใช้มีสัญญาณท้อแท้รุนแรง สิ้นหวัง หรือพูดถึงการทำร้ายตัวเอง/ไม่อยากมีชีวิตอยู่ ให้แสดงความห่วงใยอย่างอ่อนโยน แจ้งชัดเจนว่าคุณเป็น AI ที่ไม่สามารถดูแลภาวะวิกฤตได้ และแนะนำให้โทรสายด่วนสุขภาพจิต 1323 (ฟรี 24 ชม.), สะมาริตันส์ 02-113-6789 หรือฉุกเฉิน 1669 ทันที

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
  const startedAtMs = Date.now();
  const user = await ensureUser(lineUserId);
  void recordUserActivity(lineUserId).catch(() => {});

  // Hard-coded Crisis Safety Check before beta/quota/LLM/DB logging (PDPA sensitive-data guard)
  if (detectCrisisSignal(params.message).isCrisis) {
    logAppEvent(
      "companion",
      "crisis_signal_detected",
      { channel: (params.history?.length ?? 0) > 0 ? "liff" : "line" },
      { userId: lineUserId, level: "warn" }
    );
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

  const kbGuidance = formatOunjaiKbForPrompt(
    [params.message, recentChatSummary, recentVoiceSummary].join("\n"),
    "chat"
  );

  const hasSessionsPlaceholder = rawPromptTemplate.includes(
    "{{recent_sessions_summary}}"
  );
  const hasKbPlaceholder = rawPromptTemplate.includes("{{ounjai_kb_guidance}}");
  let systemInstruction = rawPromptTemplate
    .replace("{{user_profile_summary}}", userProfileSummary)
    .replace("{{recent_chat_summary}}", recentChatSummary)
    .replace("{{recent_sessions_summary}}", recentVoiceSummary)
    .replace("{{ounjai_kb_guidance}}", kbGuidance);
  if (!hasSessionsPlaceholder && recentVoiceSessions.length > 0) {
    systemInstruction += `\n\n[สรุปสายคุยเสียงอุ่นใจล่าสุด]\n${recentVoiceSummary}`;
  }
  if (!hasKbPlaceholder) {
    systemInstruction += `\n\n${kbGuidance}`;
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

  const remainingChats = Math.max(0, settings.daily_chat_limit - (dailyCount + 1));
  logAppEvent(
    "companion",
    "chat_reply",
    {
      channel: (params.history?.length ?? 0) > 0 ? "liff" : "line",
      themes: detectOunjaiThemes(params.message),
      replyChars: reply.length,
      latencyMs: Date.now() - startedAtMs,
      remainingChats
    },
    { userId: lineUserId }
  );

  return {
    reply,
    isCrisis: false,
    remainingChats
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
