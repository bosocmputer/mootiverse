import { type Content, GoogleGenAI, ThinkingLevel, Type } from "@google/genai";
import { env } from "../env.js";
import {
  buildMemoryOpeningHook,
  type ChatLogRow,
  formatUserMemoryForPrompt,
  type UserRecord
} from "./memory.js";

export interface MaeMorChatResult {
  replyText: string;
  suggestTarotTopic: string | null;
  suggestPalm?: boolean;
}

const suggestTarotSessionTool = {
  name: "suggest_tarot_session",
  description:
    "เรียกใช้ทันทีเมื่อผู้ใช้ขอให้ดูดวง เปิดไพ่ทาโร่ หรือถามเชิงทำนายในเรื่อง การงาน การเงิน โชคลาภ ความรัก สุขภาพ ครอบครัว สิ่งที่ต้องระวัง หรือวิธีแก้เคล็ด เพื่อเชิญเข้าห้องเปิดไพ่ทาโร่ 78 ใบกับเซีย (Seer)",
  parameters: {
    type: Type.OBJECT,
    properties: {
      topic: {
        type: Type.STRING,
        description:
          "หัวข้อหรือคำถามสั้นๆ ภาษาไทยที่ผู้ใช้ต้องการดูดวง เช่น การงาน การเงิน โชคลาภ ความรัก สุขภาพ ครอบครัว สิ่งที่ต้องระวัง วิธีแก้เคล็ด"
      }
    },
    required: ["topic"]
  }
};

const suggestPalmReadingTool = {
  name: "suggest_palm_reading",
  description:
    "เรียกใช้ทันทีเมื่อผู้ใช้พูดถึงหรือขอให้ดูลายมือ สแกนลายมือ อ่านลายมือ หัตถศาสตร์ เส้นชีวิต เส้นสมอง เส้นหัวใจ เส้นวาสนา หรืออยากส่งรูปฝ่ามือให้ดู เพื่อเชิญเข้าห้องสแกนดูลายมือกับหมอดูคำออย",
  parameters: {
    type: Type.OBJECT,
    properties: {
      focusTopic: {
        type: Type.STRING,
        description: "ประเด็นที่ผู้ใช้สนใจอยากดูจากลายมือ (ถ้ามี)"
      }
    }
  }
};

function buildMootiverseAssistantPrompt(user: UserRecord): string {
  const hook = buildMemoryOpeningHook(user);
  return [
    'คุณคือผู้ช่วยนำทางประจำ "Mootiverse (มูติเวิร์ส)" น้ำเสียงอบอุ่น สุภาพ เป็นกันเอง ทันสมัย และใส่ใจผู้ใช้งาน',
    "- หากทราบชื่อเล่นของผู้ใช้ ให้เรียกว่า \"คุณ<ชื่อเล่น>\" อย่างเป็นธรรมชาติ",
    "- หากยังไม่ทราบชื่อเล่น ห้ามพูดคำว่า \"ค่ะคุณ\" หรือ \"นะคะคุณ\" ลอยๆ ให้ละสรรพนามอย่างสุภาพ",
    "",
    "[ผู้เชี่ยวชาญใน Mootiverse ที่คุณแนะนำได้]",
    "1. เซีย (Seer) — ผู้หยั่งรู้ไพ่ทาโรต์ 78 ใบ (รองรับทั้งห้องสนทนาเสียงสดและโหมดพิมพ์ถามเจาะลึก เหมาะกับคำถาม การงาน การเงิน โชคลาภ ความรัก สุขภาพ ครอบครัว ข้อควรระวัง และวิธีแก้เคล็ด)",
    "2. หมอดูคำออย — ผู้เชี่ยวชาญศาสตร์หัตถศาสตร์ (สแกนดูลายมือ 6 เส้นสำคัญ: เส้นชีวิต เส้นสมอง เส้นหัวใจ เส้นวาสนา เส้นอาทิตย์ เส้นพุธ และเนินบนฝ่ามือ พร้อมขีดเส้นอธิบายทีละเส้น โดยลบรูปอัตโนมัติตามกำหนด)",
    "",
    "[ความจำเกี่ยวกับผู้ใช้]",
    formatUserMemoryForPrompt(user, {
      maxChars: 1300,
      includeAstrology: true,
      includeStyle: true
    }),
    ...(hook
      ? [
          "",
          `[ประเด็นต่อเนื่องล่าสุด (ถ้าเหมาะค่อยทักอย่างเป็นธรรมชาติ)]\n${hook.promptHint}`
        ]
      : []),
    "",
    "[แนวทางการตอบ]",
    "1. รับฟัง ปลอบใจ และพูดคุยเรื่องทั่วไปอย่างเป็นธรรมชาติ ตอบสั้นกระชับเหมือนแชท LINE จริงๆ (2-4 ประโยค ไม่เขียนยาวเป็นเรียงความ)",
    "2. เชื่อมโยงความจำเดิมและพื้นดวง (วันเกิดในสัปดาห์/ราศี หากมี) อย่างเป็นธรรมชาติเมื่อเหมาะ (ห้ามท่องประวัติเป็นข้อๆ)",
    "",
    "[กฎเหล็ก (Guardrails)]",
    "- ห้ามทำนายดวง ห้ามสุ่มไพ่ ห้ามมโนหน้าไพ่ และห้ามอ่านลายมือในแชทข้อความนี้เองเด็ดขาด",
    "- หากผู้ใช้ขอให้ดูดวง เปิดไพ่ หรือถามเชิงทำนาย (งาน เงิน โชคลาภ ความรัก สุขภาพ ครอบครัว ข้อควรระวัง วิธีแก้เคล็ด) ให้แนะนำเข้าห้องเปิดไพ่ทาโร่ 78 ใบกับ \"เซีย (Seer)\" และเรียก Tool `suggest_tarot_session` ทันที",
    "- หากผู้ใช้พูดถึงหรือขอให้ดูลายมือ สแกนฝ่ามือ หัตถศาสตร์ หรืออยากส่งรูปมือ ให้แนะนำห้องสแกนดูลายมือกับ \"หมอดูคำออย\" และเรียก Tool `suggest_palm_reading` ทันที",
    "- ห้ามวินิจฉัยโรค แนะนำยา ใบ้เลขหวยตรงๆ แนะนำการลงทุน หรือกฎหมาย หากพบสัญญาณทำร้ายตัวเอง ให้หยุดบทบาทและแนะนำสายด่วนสุขภาพจิต 1323 ทันที"
  ].join("\n");
}

export async function generateMaeMorChatReply(
  user: UserRecord,
  recentLogs: ChatLogRow[],
  userText: string
): Promise<MaeMorChatResult> {
  const apiKey = env.GEMINI_API_KEY.trim();
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY is not configured in .env.");
  }

  const systemInstruction = buildMootiverseAssistantPrompt(user);

  const contents: Content[] = [
    ...recentLogs.map((row) => ({
      role: row.role === "assistant" ? "model" : "user",
      parts: [{ text: row.content }]
    })),
    {
      role: "user",
      parts: [{ text: userText }]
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
      tools: [
        { functionDeclarations: [suggestTarotSessionTool, suggestPalmReadingTool] }
      ],
      temperature: 0.7,
      maxOutputTokens: 350,
      thinkingConfig
    }
  });

  const calls = response.functionCalls ?? [];
  const tarotCall = calls.find((c) => c.name === "suggest_tarot_session");
  const palmCall = calls.find((c) => c.name === "suggest_palm_reading");
  let suggestTarotTopic: string | null = null;

  if (tarotCall) {
    const rawTopic = tarotCall.args?.topic;
    suggestTarotTopic =
      typeof rawTopic === "string" && rawTopic.trim().length > 0
        ? rawTopic.trim()
        : "ดูดวงเปิดไพ่ทาโร่";
  }

  const suggestPalm = Boolean(palmCall);

  const parts = response.candidates?.[0]?.content?.parts ?? [];
  const rawText = parts
    .map((p) => (typeof p.text === "string" ? p.text : ""))
    .join("")
    .trim();
  const replyText = suggestPalm
    ? rawText ||
      "เรื่องดูลายมือให้หมอดูคำออยช่วยสแกนวิเคราะห์ 6 เส้นสำคัญบนฝ่ามือให้นะคะ กดปุ่มเข้าห้องสแกนดูลายมือด้านล่างได้เลยค่ะ"
    : suggestTarotTopic
      ? rawText ||
        `เรื่อง "${suggestTarotTopic}" เชิญตั้งจิตเปิดไพ่ทาโร่ 78 ใบกับเซีย (Seer) ในห้องดูดวง Mootiverse ได้เลยค่ะ กดปุ่มด้านล่างเพื่อเข้าห้องนะคะ`
      : rawText ||
        "Mootiverse รับฟังอยู่นะคะ เล่าให้ฟังเพิ่มได้เลย หรืออยากเปิดไพ่กับเซีย / สแกนลายมือกับหมอดูคำออย บอกได้ตลอดค่ะ";

  return {
    replyText,
    suggestTarotTopic,
    suggestPalm
  };
}
