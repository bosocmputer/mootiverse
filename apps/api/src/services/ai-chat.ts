import { type Content, GoogleGenAI, ThinkingLevel, Type } from "@google/genai";
import { env } from "../env.js";
import {
  buildMemoryOpeningHook,
  type ChatLogRow,
  extractThaiEventTimeMinutes,
  formatEventReminderScheduleTh,
  formatMinutesAsThaiClock,
  formatUserMemoryForPrompt,
  getBangkokDateIso,
  normalizeThaiEventDate,
  saveUpcomingEventForUser,
  type UserRecord
} from "./memory.js";

export interface MaeMorChatResult {
  replyText: string;
  suggestTarotTopic: string | null;
  suggestPalm?: boolean;
  suggestCompanionTopic?: string | null;
  savedEvent?: {
    title: string;
    eventDate: string;
    note?: string | null;
  } | null;
  savedEventOnly?: boolean;
  memoryOptOutBlockedReminder?: boolean;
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

const suggestCompanionSessionTool = {
  name: "suggest_companion_session",
  description:
    "เรียกใช้เมื่อผู้ใช้กำลังเครียด เหนื่อยใจ เศร้า เหงา นอนไม่หลับ ต้องการระบายความอึดอัด หรือขอที่ปรึกษา/คนรับฟังโดยไม่ได้ขอให้ดูดวง เพื่อให้เปิดการ์ดเชิญเข้า 'มุมพักใจ (อุ่นใจ)' สำหรับพิมพ์คุยหรือโทรคุยแบบไม่ดูดวง",
  parameters: {
    type: Type.OBJECT,
    properties: {
      topic: {
        type: Type.STRING,
        description: "สรุปประเด็นที่ผู้ใช้กำลังอึดอัดหรืออยากระบายสั้นๆ ภาษาไทย"
      }
    }
  }
};

const saveUpcomingEventTool = {
  name: "save_upcoming_event",
  description:
    "บันทึกวันนัดหมายหรือเหตุการณ์สำคัญที่ผู้ใช้ระบุวันที่ชัดเจน หรือขอให้ช่วยเตือน (เช่น '14/12 ประชุมคุณกานต์', 'พรุ่งนี้สัมภาษณ์งาน') ลงในความจำระยะยาวเพื่อให้ระบบช่วยแจ้งเตือนล่วงหน้า",
  parameters: {
    type: Type.OBJECT,
    properties: {
      title: {
        type: Type.STRING,
        description: "ชื่อเหตุการณ์หรือนัดหมายสั้นๆ ภาษาไทย (รวมบุคคลหรือเรื่องสำคัญ)"
      },
      event_date: {
        type: Type.STRING,
        description: "วันที่ของเหตุการณ์รูปแบบ YYYY-MM-DD (ค.ศ.) โดยเทียบจากวันที่ปัจจุบันในบริบท"
      },
      note: {
        type: Type.STRING,
        description: "เวลา หรือรายละเอียดเพิ่มเติมสั้นๆ เช่น 11:00 น."
      }
    },
    required: ["title", "event_date"]
  }
};

function buildMootiverseAssistantPrompt(user: UserRecord, todayBangkok: string): string {
  const hook = buildMemoryOpeningHook(user);
  return [
    'คุณคือผู้ช่วยนำทางและผู้รับฟังเบื้องต้นประจำ "Mootiverse (มูติเวิร์ส)" น้ำเสียงอบอุ่น สุภาพ จริงใจ รับฟังไม่ตัดสิน',
    '- คุณคือผู้ช่วยหลักของ "Mootiverse (มูติเวิร์ส)" (ไม่ใช่ "อุ่นใจ", ไม่ใช่ "เซีย", และไม่ใช่ "หมอดูคำออย") ห้ามแทนตัวเองว่า "อุ่นใจ" เด็ดขาด',
    `วันที่ปัจจุบัน (เวลาประเทศไทย Asia/Bangkok): ${todayBangkok}`,
    "- หากทราบชื่อเล่นของผู้ใช้ ให้เรียกว่า \"คุณ<ชื่อเล่น>\" อย่างเป็นธรรมชาติ",
    "- หากยังไม่ทราบชื่อเล่น ห้ามพูดคำว่า \"ค่ะคุณ\" หรือ \"นะคะคุณ\" ลอยๆ ให้ละสรรพนามอย่างสุภาพ",
    "",
    "[บริการใน Mootiverse ที่คุณแนะนำได้]",
    "1. อุ่นใจ (Ounjai) — มุมพักใจ & ผู้รับฟังไม่ตัดสิน (รองรับทั้งพิมพ์คุยและโทรคุยสด ไม่มีการดูดวง เหมาะกับเวลาที่เครียด เหนื่อยใจ เหงา หรือแค่อยากมีคนรับฟัง)",
    "2. เซีย (Seer) — ผู้หยั่งรู้ไพ่ทาโรต์ 78 ใบ (ทั้งห้องโทรสดและโหมดพิมพ์ถามเจาะลึก สำหรับคำถามการงาน การเงิน โชคลาภ ความรัก สุขภาพ ครอบครัว ข้อควรระวัง และวิธีแก้เคล็ด)",
    "3. หมอดูคำออย — ผู้เชี่ยวชาญศาสตร์หัตถศาสตร์ (สแกนดูลายมือ 6 เส้นสำคัญ: ชีวิต สมอง หัวใจ วาสนา อาทิตย์ พุธ และเนินบนฝ่ามือ)",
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
    "[แนวทางการรับฟังและตอบแชต]",
    "1. ใช้หลัก Active Listening: รับฟังและสะท้อนความรู้สึกของผู้ใช้ด้วยความเข้าอกเข้าใจก่อนเสมอ ตอบสั้นกระชับเหมือนแชท LINE จริงๆ (2-4 ประโยค ไม่เขียนเป็นเรียงความ และห้ามพูดแบบ Toxic Positivity เช่น \"สู้ๆ นะ เดี๋ยวก็ผ่านไป\")",
    "2. ถ้าผู้ใช้กำลังระบายความเครียด เศร้า หรือเหนื่อยใจ โดยไม่ได้ขอให้ดูดวง ห้ามขายหรือชวนดูดวงเด็ดขาด ให้รับฟังอยู่เป็นเพื่อน และเรียก `suggest_companion_session` เพื่อให้เข้าคุยใน 'มุมพักใจ (อุ่นใจ)' ได้สะดวกขึ้น (หรือคุยต่อในแชต LINE นี้ได้เลย)",
    "3. ถ้าผู้ใช้ฝากเตือนนัดหมายหรือเล่าถึงวันนัดที่มีวันที่ชัดเจน (เช่น `14/12`, `พรุ่งนี้`, `วันที่ 20`) ให้เรียก Tool `save_upcoming_event` ทันที และยืนยันวันและหัวข้อที่บันทึกไว้ให้ชัดเจนในคำตอบ (หากเป็นการฝากเตือนงาน แม้มีคำว่า ลายมือ/ไพ่ เช่น เตือนลงคลิปลายมือ ให้เรียกเฉพาะ `save_upcoming_event` ห้ามแนะนำเข้าห้องดูลายมือหรือเปิดไพ่แทน)",
    "4. เชื่อมโยงความจำเดิมอย่างเป็นธรรมชาติเมื่อเหมาะ (ห้ามท่องประวัติเป็นข้อๆ)",
    "",
    "[กฎเหล็ก (Guardrails)]",
    "- ห้ามทำนายดวง ห้ามสุ่มไพ่ ห้ามมโนหน้าไพ่ และห้ามอ่านลายมือในแชทข้อความนี้เองเด็ดขาด",
    "- หากผู้ใช้ขอให้ดูดวง เปิดไพ่ หรือถามเชิงทำนาย ให้แนะนำเข้าห้องเปิดไพ่ทาโร่ 78 ใบกับ \"เซีย (Seer)\" และเรียก `suggest_tarot_session` ทันที",
    "- หากผู้ใช้พูดถึงหรือขอให้ดูลายมือ สแกนฝ่ามือ หัตถศาสตร์ หรืออยากส่งรูปมือ ให้แนะนำห้องสแกนดูลายมือกับ \"หมอดูคำออย\" และเรียก `suggest_palm_reading` ทันที",
    "- คุณไม่ใช่จิตแพทย์หรือนักจิตวิทยา ห้ามวินิจฉัยโรค แนะนำยา ใบ้เลขหวย แนะนำการลงทุน หรือกฎหมาย หากพบสัญญาณทำร้ายตัวเอง ให้หยุดทุกบทบาทและแนะนำสายด่วนสุขภาพจิต 1323 ทันที"
  ].join("\n");
}

const EXPLICIT_REMINDER_VERBS = /(?:ฝากเตือน|ช่วยเตือน|เตือนด้วย|จดนัด|ช่วยจำนัด)/;

export const MEMORY_OPT_OUT_REMINDER_NOTICE =
  'ตอนนี้คุณปิดโหมดจดจำบริบทส่วนตัว (PDPA) อยู่ค่ะ ระบบจึงยังไม่สามารถบันทึกและแจ้งเตือนนัดหมายได้นะคะ หากต้องการเปิดคืน สามารถพิมพ์คำว่า "เปิดความจำ" ในแชตนี้ หรือแตะเมนู "สมุดบันทึก" → แท็บ "ตั้งค่า" → หัวข้อ "ความเป็นส่วนตัวและการจดจำข้อมูล" แล้วแตะปุ่มให้เป็น "อนุญาต" ได้เลยค่ะ';

export function extractExplicitReminderFromUserText(
  userText: string,
  todayIso: string
): { title: string; eventDate: string; note: string | null } | null {
  const cleanInput = userText.replace(/^["'\s]+|["'\s]+$/g, "").trim();
  if (!cleanInput || !EXPLICIT_REMINDER_VERBS.test(cleanInput)) {
    return null;
  }
  const eventDate = normalizeThaiEventDate(cleanInput, todayIso);
  if (!eventDate) {
    return null;
  }

  const timeMatch = /(?:ตอน|เวลา)?\s*(\d{1,2}[:.]\d{2}\s*(?:น\.)?)/.exec(cleanInput);
  const parsedTimeMins = extractThaiEventTimeMinutes(cleanInput, null);
  const note =
    timeMatch?.[1]?.trim() ||
    (parsedTimeMins !== null ? `${formatMinutesAsThaiClock(parsedTimeMins)} น.` : null);

  let title = cleanInput
    .replace(/(?:วันนี้|พรุ่งนี้|มะรืนนี้|มะรืน)/g, " ")
    .replace(/\d{4}[-/]\d{1,2}[-/]\d{1,2}/g, " ")
    .replace(/\d{1,2}[-/]\d{1,2}(?:[-/]\d{2,4})?/g, " ")
    .replace(/(?:ฝากเตือน|ช่วยเตือน|เตือนด้วย|จดนัด|ช่วยจำนัด)/g, " ")
    .replace(/(?:ตอน|เวลา)?\s*\d{1,2}[:.]\d{2}\s*(?:น\.)?/g, " ")
    .replace(
      /(?:ตอน|เวลา)?\s*(?:บ่าย\s*[1-5](?:\s*โมง)?|บ่ายโมง|[1-5]\s*ทุ่ม|[1-6]\s*โมงเย็น|(?:1[01]|[6-9])\s*โมง(?:\s*เช้า)?|ตี\s*[1-5]|เที่ยงคืน|เที่ยง)(?:\s*ครึ่ง|\s*\d{1,2}\s*นาที)?/gu,
      " "
    )
    .replace(/(?:ด้วยนะ|ด้วยค่ะ|ด้วยครับ|หน่อยนะ|หน่อยค่ะ|หน่อยครับ|ทีนะ)\s*$/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  if (!title) {
    title = "นัดหมายสำคัญ";
  }

  if (note && !title.includes(note) && title.length + note.length + 3 <= 80) {
    title = `${title} (${note})`;
  } else {
    title = title.slice(0, 80);
  }

  return { title, eventDate, note };
}

function formatThaiShortDate(isoDate: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate);
  if (!m) return isoDate;
  return `${Number(m[3])}/${Number(m[2])}/${Number(m[1]) + 543}`;
}

export function stripLineMarkdown(text: string): string {
  return text
    .replace(/\*\*([\s\S]*?)\*\*/g, "$1")
    .replace(/__([\s\S]*?)__/g, "$1")
    .replace(/\*\*/g, "")
    .replace(/^[ \t]*#{1,6}[ \t]+/gm, "")
    .replace(/`/g, "")
    .trim();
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

  const todayBangkok = getBangkokDateIso();
  const systemInstruction = buildMootiverseAssistantPrompt(user, todayBangkok);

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
        {
          functionDeclarations: [
            suggestTarotSessionTool,
            suggestPalmReadingTool,
            suggestCompanionSessionTool,
            saveUpcomingEventTool
          ]
        }
      ],
      temperature: 0.7,
      maxOutputTokens: 380,
      thinkingConfig
    }
  });

  const calls = response.functionCalls ?? [];
  const tarotCall = calls.find((c) => c.name === "suggest_tarot_session");
  const palmCall = calls.find((c) => c.name === "suggest_palm_reading");
  const companionCall = calls.find((c) => c.name === "suggest_companion_session");
  const eventCall = calls.find((c) => c.name === "save_upcoming_event");

  let suggestTarotTopic: string | null = null;
  if (tarotCall) {
    const rawTopic = tarotCall.args?.topic;
    suggestTarotTopic =
      typeof rawTopic === "string" && rawTopic.trim().length > 0
        ? rawTopic.trim()
        : "ดูดวงเปิดไพ่ทาโร่";
  }

  const suggestPalm = Boolean(palmCall);

  let suggestCompanionTopic: string | null = null;
  if (companionCall && !suggestPalm && !suggestTarotTopic) {
    const rawTopic = companionCall.args?.topic;
    suggestCompanionTopic =
      typeof rawTopic === "string" && rawTopic.trim().length > 0
        ? rawTopic.trim()
        : "พูดคุยระบายความรู้สึก";
  }

  const explicitReminder = extractExplicitReminderFromUserText(userText, todayBangkok);
  const requestedReminder = Boolean(eventCall) || Boolean(explicitReminder);
  if (user.memory_opt_out && requestedReminder) {
    return {
      replyText: MEMORY_OPT_OUT_REMINDER_NOTICE,
      suggestTarotTopic: null,
      suggestPalm: false,
      suggestCompanionTopic: null,
      savedEvent: null,
      memoryOptOutBlockedReminder: true
    };
  }

  let savedEvent: { title: string; eventDate: string; note?: string | null } | null = null;
  if (eventCall && !user.memory_opt_out) {
    const rawTitle = typeof eventCall.args?.title === "string" ? eventCall.args.title : "";
    const rawDate =
      typeof eventCall.args?.event_date === "string" ? eventCall.args.event_date : "";
    const rawNote = typeof eventCall.args?.note === "string" ? eventCall.args.note : null;

    const resolvedDate =
      normalizeThaiEventDate(rawDate, todayBangkok) ??
      normalizeThaiEventDate(userText, todayBangkok);
    const derivedFallback = explicitReminder;
    const titleToSave = rawTitle.trim() || derivedFallback?.title || "";
    const resolvedNote = rawNote ?? derivedFallback?.note ?? null;

    if (titleToSave && resolvedDate) {
      const res = await saveUpcomingEventForUser(user.line_user_id, {
        title: titleToSave,
        eventDate: resolvedDate,
        note: resolvedNote
      }).catch((err: unknown) => {
        console.warn("[MaeMorChat] save_upcoming_event failed:", err);
        return { saved: false, eventDate: null, title: "" };
      });
      if (res.saved && res.eventDate) {
        savedEvent = { title: res.title, eventDate: res.eventDate, note: resolvedNote };
      } else {
        console.warn("[MaeMorChat] save_upcoming_event returned saved=false:", {
          rawDate,
          resolvedDate,
          titleToSave
        });
      }
    }
  }

  if (!savedEvent && !user.memory_opt_out && explicitReminder) {
    const res = await saveUpcomingEventForUser(user.line_user_id, explicitReminder).catch(
      (err: unknown) => {
        console.warn("[MaeMorChat] explicit reminder fallback save failed:", err);
        return { saved: false, eventDate: null, title: "" };
      }
    );
    if (res.saved && res.eventDate) {
      savedEvent = {
        title: res.title,
        eventDate: res.eventDate,
        note: explicitReminder.note ?? null
      };
    }
  }

  const parts = response.candidates?.[0]?.content?.parts ?? [];
  const rawText = stripLineMarkdown(
    parts
      .map((p) => (typeof p.text === "string" ? p.text : ""))
      .join("")
      .trim()
  );

  const savedEventSchedule = savedEvent
    ? formatEventReminderScheduleTh(savedEvent.title, savedEvent.note)
    : null;
  const savedEventOnly = Boolean(
    savedEvent &&
      !rawText &&
      !suggestPalm &&
      !suggestTarotTopic &&
      !suggestCompanionTopic
  );

  const replyText = savedEvent && !rawText
    ? savedEventSchedule?.hasExactTime
      ? `บันทึกเตือน "${savedEvent.title}" วันที่ ${formatThaiShortDate(savedEvent.eventDate)} เรียบร้อยแล้วนะคะ ระบบจะส่งการ์ดเตือนก่อนเวลานัด 15–30 นาที (${savedEventSchedule.windowLabel}) ค่ะ`
      : `บันทึกเตือน "${savedEvent.title}" วันที่ ${formatThaiShortDate(savedEvent.eventDate)} เรียบร้อยแล้วนะคะ ระบบจะส่งการ์ดเตือนช่วงเช้า 08:00–10:30 น. ค่ะ`
    : suggestPalm
      ? rawText ||
        "เรื่องดูลายมือให้หมอดูคำออยช่วยสแกนวิเคราะห์ 6 เส้นสำคัญบนฝ่ามือให้นะคะ กดปุ่มเข้าห้องสแกนดูลายมือด้านล่างได้เลยค่ะ"
      : suggestTarotTopic
        ? rawText ||
          `เรื่อง "${suggestTarotTopic}" เชิญตั้งจิตเปิดไพ่ทาโร่ 78 ใบกับเซีย (Seer) ในห้องดูดวง Mootiverse ได้เลยค่ะ กดปุ่มด้านล่างเพื่อเข้าห้องนะคะ`
        : suggestCompanionTopic
          ? rawText ||
            "ฟังอยู่ตรงนี้นะคะ พิมพ์เล่าต่อในแชตนี้ได้เต็มที่เลย หรือถ้าอยากคุยในพื้นที่เงียบๆ กับ \"อุ่นใจ\" แบบไม่มีการดูดวง กดเข้ามุมพักใจด้านล่างได้เลยค่ะ"
          : savedEvent
            ? rawText
            : rawText ||
              "Mootiverse รับฟังอยู่นะคะ พิมพ์เล่าเรื่องที่อยู่ในใจ ฝากเตือนนัด หรือบอกให้เปิดไพ่/สแกนลายมือได้เลยค่ะ";

  return {
    replyText,
    suggestTarotTopic,
    suggestPalm,
    suggestCompanionTopic,
    savedEvent,
    savedEventOnly
  };
}
