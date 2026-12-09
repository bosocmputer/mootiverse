import { Hono } from "hono";
import { env } from "../env.js";
import { getAppSettings } from "../services/admin.js";
import { generateMaeMorChatReply } from "../services/ai-chat.js";
import { upsertSessionFeedback } from "../services/feedback.js";
import {
  buildBetaLockedMessage,
  buildDailyQuotaMessage,
  buildDefaultQuickReply,
  buildPalmInviteFlexMessage,
  buildTarotSessionFlexMessage,
  type LineMessage,
  replyLineMessages,
  verifyLineSignature
} from "../services/line.js";
import {
  appendChatTurn,
  ensureUser,
  extractAndMergeChatMemory,
  getDailyChatCount,
  getRecentChatLogs,
  wipeUserMemoryPdpa
} from "../services/memory.js";
import {
  buildDailyHoroscopeMessageForUser,
  recordUserActivity,
  revealDailyHoroscopeMessageForUser,
  setUserNotificationPrefs
} from "../services/retention.js";

const DAILY_HOROSCOPE_COMMANDS = new Set([
  "ดวงวันนี้",
  "ดวงประจำวัน",
  "ดูดวงวันนี้",
  "เช็กดวงวันนี้",
  "เช็คดวงวันนี้",
  "เปิดดวงวันนี้",
  "เปิดไพ่วันนี้",
  "ไพ่วันนี้",
  "ไพ่ประจำวัน",
  "สีเสื้อ",
  "สีเสื้อวันนี้",
  "สีเสื้อมงคล",
  "สีเสื้อมงคลวันนี้",
  "สีเสื้อมงคลประจำวัน",
  "สีมงคล",
  "สีมงคลวันนี้",
  "ดูดวง+สีเสื้อมงคลวันนี้",
  "เช็กดวงและสีเสื้อมงคลวันนี้"
]);

const ENABLE_DAILY_COMMANDS = new Set([
  "รับดวงเช้า",
  "เปิดดวงเช้า",
  "รับดวง+สีเสื้อทุกเช้า 07:30"
]);

const DISABLE_DAILY_COMMANDS = new Set([
  "ปิดดวงเช้า",
  "หยุดดวงเช้า",
  "ปิดรับดวงอัตโนมัติตอนเช้า"
]);

const DISABLE_NOTIFICATIONS_COMMANDS = new Set([
  "ปิดแจ้งเตือน",
  "ปิดแจ้งเตือนทักทาย"
]);

const HELP_COMMANDS = new Set([
  "เมนู",
  "วิธีใช้",
  "ช่วยเหลือ",
  "คำสั่ง",
  "help",
  "menu"
]);

function isDailyHoroscopeQuery(rawText: string): boolean {
  const clean = rawText.trim().replace(/\s+/g, "");
  if (DAILY_HOROSCOPE_COMMANDS.has(rawText.trim()) || DAILY_HOROSCOPE_COMMANDS.has(clean)) {
    return true;
  }
  if (ENABLE_DAILY_COMMANDS.has(rawText.trim()) || DISABLE_DAILY_COMMANDS.has(rawText.trim())) {
    return false;
  }
  if (clean.length <= 28) {
    return (
      clean.includes("สีเสื้อ") ||
      clean.includes("สีมงคล") ||
      clean.includes("ดวงประจำวัน")
    );
  }
  return false;
}

function isPalmReadingQuery(rawText: string): boolean {
  const clean = rawText.trim().replace(/\s+/g, "");
  return (
    clean.includes("ดูลายมือ") ||
    clean.includes("สแกนลายมือ") ||
    clean.includes("หัตถศาสตร์") ||
    clean === "ลายมือ"
  );
}

function withQuickReply(messages: LineMessage[]): LineMessage[] {
  if (messages.length === 0) return messages;
  const qr = buildDefaultQuickReply(env.PUBLIC_LIFF_URL);
  return messages.map((msg, idx) =>
    idx === messages.length - 1 ? { ...msg, quickReply: qr } : msg
  );
}

interface LineWebhookEvent {
  type: string;
  replyToken?: string;
  source?: {
    type?: string;
    userId?: string;
  };
  message?: {
    id?: string;
    type?: string;
    text?: string;
  };
  postback?: {
    data?: string;
  };
}

interface LineWebhookPayload {
  events?: LineWebhookEvent[];
}

export const lineWebhookRoutes = new Hono();

lineWebhookRoutes.post("/line/webhook", async (c) => {
  const channelSecret = env.LINE_CHANNEL_SECRET.trim();
  if (!channelSecret) {
    return c.json(
      { error: "LINE_CHANNEL_SECRET is not configured in .env." },
      503
    );
  }

  const rawBody = await c.req.text();
  const signature = c.req.header("x-line-signature");

  if (!verifyLineSignature(rawBody, signature, channelSecret)) {
    return c.json({ error: "Invalid LINE signature." }, 401);
  }

  let payload: LineWebhookPayload;
  try {
    payload = JSON.parse(rawBody) as LineWebhookPayload;
  } catch {
    return c.json({ error: "Invalid JSON payload." }, 400);
  }

  const events = payload.events ?? [];
  if (events.length === 0) {
    return c.json({ ok: true });
  }

  for (const event of events) {
    const userId = event.source?.userId;
    const replyToken = event.replyToken;
    if (!userId || !replyToken) continue;

    try {
      if (event.type === "follow") {
        await ensureUser(userId);
        const welcomeMessages: LineMessage[] = [
          {
            type: "text",
            text: 'สวัสดีค่ะ ยินดีต้อนรับสู่ Mootiverse (มูติเวิร์ส) นะคะ ที่นี่มีทั้ง "เซีย (Seer)" ผู้หยั่งรู้ไพ่ทาโร่ 78 ใบ และ "หมอดูคำออย" ผู้เชี่ยวชาญศาสตร์ดูลายมือ (หัตถศาสตร์) พร้อมดูแลคุณค่ะ อยากเปิดไพ่ สแกนดูลายมือ หรือเช็กดวงประจำวัน ทักมาคุยกันได้เลยนะ'
          }
        ];
        await replyLineMessages(replyToken, withQuickReply(welcomeMessages));
        continue;
      }

      if (event.type === "postback") {
        void recordUserActivity(userId).catch(() => {});
        const params = new URLSearchParams(event.postback?.data ?? "");
        if (params.get("action") === "daily_pick") {
          const user = await ensureUser(userId);
          if (!user.is_beta_allowed) {
            await replyLineMessages(replyToken, [buildBetaLockedMessage()]);
            continue;
          }
          const rawSlot = Number(params.get("slot"));
          const chosenSlot: 1 | 2 | 3 =
            rawSlot === 2 ? 2 : rawSlot === 3 ? 3 : 1;
          const revealedFlex = await revealDailyHoroscopeMessageForUser(
            userId,
            chosenSlot
          );
          await replyLineMessages(replyToken, withQuickReply([revealedFlex]));
        } else if (params.get("action") === "followup_fb" || params.get("action") === "session_fb") {
          const isFollowup = params.get("action") === "followup_fb";
          const sid = (params.get("sid") ?? "").trim();
          const v = params.get("v");
          const isUuid =
            /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
              sid
            );
          if (
            isUuid &&
            (v === "positive" || v === "neutral" || v === "negative")
          ) {
            await upsertSessionFeedback({
              sessionId: sid,
              lineUserId: userId,
              phase: isFollowup ? "followup" : "immediate",
              sentiment: v
            }).catch(() => {});

            const replyCopy = isFollowup
              ? v === "positive"
                ? "ดีใจจังเลยค่ะที่คำทำนายจาก Mootiverse ช่วยเป็นแนวทางให้ได้จริง ขอให้เรื่องดีๆ เดินหน้าต่อไปอย่างราบรื่นนะคะ ถ้ามีเรื่องใหม่ให้ช่วยดู ทักมาได้เสมอเลยค่ะ"
                : v === "neutral"
                  ? "ค่อยๆ สังเกตจังหวะต่อไปนะคะ บางเรื่องพลังงานจะเริ่มชัดขึ้นในช่วงอีกไม่กี่วันข้างหน้า หากมีความคืบหน้าแวะมาเล่าให้ Mootiverse ฟังได้เสมอค่ะ"
                  : "ขอบคุณที่บอกกันตรงๆ นะคะ ทีม Mootiverse จะนำไปปรับการอ่านดวงให้แม่นยำและเข้ากับคุณมากขึ้นค่ะ หากอยากเล่าเพิ่มเติมหรือดูดวงเช็กสถานการณ์ตอนนี้ใหม่ พิมพ์คุยกันได้เลยนะคะ"
              : v === "positive"
                ? "ดีใจจังเลยค่ะที่รอบนี้ช่วยคลายใจให้ได้ ขอให้สิ่งดีๆ ที่ตั้งใจไว้ราบรื่นนะคะ"
                : v === "neutral"
                  ? "ขอบคุณที่บอกกันนะคะ หากมีเรื่องไหนอยากให้ขยายความเพิ่มเติม พิมพ์คุยกันต่อในแชตนี้ได้เลยค่ะ"
                  : "ขอบคุณที่บอกกันตรงๆ นะคะ ทีม Mootiverse จะนำไปปรับการวิเคราะห์ให้ตรงจุดและเข้ากับคุณมากขึ้นค่ะ";
            await replyLineMessages(
              replyToken,
              withQuickReply([{ type: "text", text: replyCopy }])
            );
          }
        }
        continue;
      }

      if (event.type !== "message") {
        continue;
      }

      if (event.message?.type === "image") {
        void recordUserActivity(userId).catch(() => {});
        const user = await ensureUser(userId);
        if (!user.is_beta_allowed) {
          await replyLineMessages(replyToken, [buildBetaLockedMessage()]);
          continue;
        }
        await replyLineMessages(
          replyToken,
          withQuickReply([
            {
              type: "text",
              text: "ได้รับรูปแล้วค่ะ แต่เพื่อความเป็นส่วนตัว (ไม่เก็บรูปในแชต) และเพื่อให้ระบบช่วยเช็กมุมกล้องพร้อมขีดเส้นลายมือ 4 เส้นหลักบนฝ่ามือได้อย่างแม่นยำ รบกวนเข้าสแกนผ่านห้องดูลายมือของหมอดูคำออยด้านล่างได้เลยนะคะ"
            },
            buildPalmInviteFlexMessage(env.PUBLIC_LIFF_URL, env.PUBLIC_APP_URL)
          ])
        );
        continue;
      }

      if (event.message?.type !== "text") {
        continue;
      }

      const userText = (event.message.text ?? "").trim();
      if (!userText) continue;

      void recordUserActivity(userId).catch(() => {});

      if (
        userText === "ล้างความจำแม่หมอ" ||
        userText === "ล้างความจำหมอดู" ||
        userText === "ล้างความจำมูติเวิร์ส" ||
        userText === "/forget"
      ) {
        await wipeUserMemoryPdpa(userId);
        await replyLineMessages(replyToken, [
          {
            type: "text",
            text: "Mootiverse (มูติเวิร์ส) ล้างประวัติแชทและความจำส่วนตัวของคุณออกให้เรียบร้อยแล้วนะคะ เริ่มต้นคุยกันใหม่ได้สบายใจเลยค่ะ"
          }
        ]);
        continue;
      }

      const user = await ensureUser(userId);
      if (!user.is_beta_allowed) {
        await replyLineMessages(replyToken, [buildBetaLockedMessage()]);
        continue;
      }

      if (HELP_COMMANDS.has(userText.toLowerCase())) {
        await replyLineMessages(
          replyToken,
          withQuickReply([
            {
              type: "text",
              text: [
                "วิธีใช้งาน Mootiverse (มูติเวิร์ส) ง่ายๆ ค่ะ:",
                "• เปิดไพ่ทาโร่ 78 ใบกับ \"เซีย (Seer)\": พิมพ์เรื่องที่อยากปรึกษา (งาน เงิน โชคลาภ ความรัก สุขภาพ ครอบครัว แก้เคล็ด) เพื่อเข้าห้องคุยสดหรือพิมพ์ถาม",
                "• สแกนดูลายมือกับ \"หมอดูคำออย\": พิมพ์ \"ดูลายมือ\" หรือ \"สแกนลายมือ\" เพื่อเข้าห้องสแกนวิเคราะห์ 4 เส้นหลัก (ไม่เก็บภาพต้นฉบับ)",
                "• ดวง & สีเสื้อมงคลวันนี้: พิมพ์ \"ดวงวันนี้\" หรือ \"สีเสื้อ\" (เปิดไพ่ประจำวันได้วันละ 1 ครั้ง)",
                "• ตั้งค่าแจ้งเตือน: พิมพ์ \"รับดวงเช้า\" / \"ปิดดวงเช้า\" (ส่งทุก 07:30 น.) หรือ \"ปิดแจ้งเตือน\" / \"เปิดแจ้งเตือน\"",
                "• ล้างความจำส่วนตัว (PDPA): พิมพ์ \"/forget\""
              ].join("\n")
            }
          ])
        );
        continue;
      }

      if (isPalmReadingQuery(userText)) {
        await replyLineMessages(
          replyToken,
          withQuickReply([
            buildPalmInviteFlexMessage(env.PUBLIC_LIFF_URL, env.PUBLIC_APP_URL)
          ])
        );
        continue;
      }

      if (isDailyHoroscopeQuery(userText)) {
        const horoscopeFlex = await buildDailyHoroscopeMessageForUser(userId);
        await replyLineMessages(replyToken, withQuickReply([horoscopeFlex]));
        continue;
      }

      if (ENABLE_DAILY_COMMANDS.has(userText)) {
        await setUserNotificationPrefs(userId, {
          daily_horoscope_enabled: true,
          notifications_enabled: true
        });
        await replyLineMessages(
          replyToken,
          withQuickReply([
            {
              type: "text",
              text: "เรียบร้อยค่ะ Mootiverse จะส่งไพ่พลังใจและสีเสื้อมงคลประจำวันให้ทุกเช้าเวลา 07:30 น. นะคะ (หากวันไหนอยากพักแจ้งเตือน พิมพ์ \"ปิดดวงเช้า\" ได้ตลอดเวลาเลยค่ะ)"
            }
          ])
        );
        continue;
      }

      if (DISABLE_DAILY_COMMANDS.has(userText)) {
        await setUserNotificationPrefs(userId, { daily_horoscope_enabled: false });
        await replyLineMessages(
          replyToken,
          withQuickReply([
            {
              type: "text",
              text: "Mootiverse ปิดส่งดวงอัตโนมัติตอนเช้าให้แล้วนะคะ อยากดูวันไหนพิมพ์คำว่า \"ดวงวันนี้\" หรือ \"สีเสื้อ\" เข้ามาได้เสมอเลยค่ะ"
            }
          ])
        );
        continue;
      }

      if (DISABLE_NOTIFICATIONS_COMMANDS.has(userText)) {
        await setUserNotificationPrefs(userId, {
          notifications_enabled: false,
          daily_horoscope_enabled: false
        });
        await replyLineMessages(
          replyToken,
          withQuickReply([
            {
              type: "text",
              text: "Mootiverse ปิดการทักทายอัตโนมัติให้เรียบร้อยแล้วนะคะ จะไม่ส่งข้อความรบกวนเลยค่ะ หากอยากเปิดรับอีกครั้งพิมพ์ \"เปิดแจ้งเตือน\" ได้เสมอนะ"
            }
          ])
        );
        continue;
      }

      if (userText === "เปิดแจ้งเตือน") {
        await setUserNotificationPrefs(userId, { notifications_enabled: true });
        await replyLineMessages(
          replyToken,
          withQuickReply([
            {
              type: "text",
              text: "เปิดรับคำทักทายจาก Mootiverse (มูติเวิร์ส) เรียบร้อยแล้วนะคะ ยินดีดูแลคุณเสมอค่ะ"
            }
          ])
        );
        continue;
      }

      const [settings, dailyCount] = await Promise.all([
        getAppSettings(),
        getDailyChatCount(userId)
      ]);
      if (dailyCount >= settings.daily_chat_limit) {
        await replyLineMessages(replyToken, [
          buildDailyQuotaMessage(settings.daily_chat_limit)
        ]);
        continue;
      }

      const recentLogs = await getRecentChatLogs(userId, 12);
      const result = await generateMaeMorChatReply(user, recentLogs, userText);

      const messages: LineMessage[] = [{ type: "text", text: result.replyText }];
      if (result.suggestPalm) {
        messages.push(
          buildPalmInviteFlexMessage(env.PUBLIC_LIFF_URL, env.PUBLIC_APP_URL)
        );
      }
      if (result.suggestTarotTopic) {
        messages.push(
          buildTarotSessionFlexMessage(
            result.suggestTarotTopic,
            env.PUBLIC_LIFF_URL,
            env.PUBLIC_APP_URL
          )
        );
      }

      await replyLineMessages(replyToken, withQuickReply(messages));
      await appendChatTurn(userId, userText, result.replyText);

      void extractAndMergeChatMemory(
        userId,
        userText,
        result.replyText,
        user.profile_summary
      ).catch((err: unknown) => {
        console.error(
          "[Mootiverse] Async chat memory extract error:",
          err instanceof Error ? err.message : String(err)
        );
      });
    } catch (err) {
      console.error(
        "[Mootiverse] LINE webhook event error:",
        err instanceof Error ? err.message : String(err)
      );
      try {
        await replyLineMessages(replyToken, [
          {
            type: "text",
            text: "ตอนนี้ระบบ Mootiverse สะดุดนิดหน่อยนะคะ ลองทักมาใหม่อีกทีสักครู่นะ"
          }
        ]);
      } catch {
        // Ignore reply error if replyToken already expired or used
      }
    }
  }

  return c.json({ ok: true });
});
