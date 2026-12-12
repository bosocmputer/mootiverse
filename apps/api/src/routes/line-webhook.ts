import { Hono } from "hono";
import { env } from "../env.js";
import { getAppSettings } from "../services/admin.js";
import { generateMaeMorChatReply } from "../services/ai-chat.js";
import {
  generateCompanionClosingNote,
  replyCompanionChat,
  shouldAutoEscapeCompanionToFortune
} from "../services/companion.js";
import {
  buildCrisisSupportReplyText,
  detectCrisisSignal
} from "../services/crisis-safety.js";
import { getBangkokDateInfo } from "../services/daily-horoscope.js";
import { upsertSessionFeedback } from "../services/feedback.js";
import {
  buildBetaLockedFlexMessage,
  buildChatGuideFlexMessage,
  buildCompanionClosingFlexMessage,
  buildCompanionInviteFlexMessage,
  buildCompanionQuickReply,
  buildCrisisSupportFlexMessage,
  buildDailyQuotaFlexMessage,
  buildDefaultQuickReply,
  buildHelpMenuFlexMessage,
  buildMemoryOptOutReminderFlexMessage,
  buildMootiverseLineSender,
  buildOunjaiLineSender,
  buildPalmInviteFlexMessage,
  buildSavedEventTicketFlexMessage,
  buildTarotSessionFlexMessage,
  buildUpcomingEventsListFlexMessage,
  buildWelcomeCarouselFlexMessage,
  type LineMessage,
  replyLineMessages,
  startLineLoadingAnimation,
  verifyLineSignature
} from "../services/line.js";
import {
  appendChatTurn,
  deleteUpcomingEventForUser,
  ensureUser,
  extractAndMergeChatMemory,
  getDailyChatCount,
  getRecentChatLogs,
  isCompanionModeActive,
  normalizeMemoryState,
  setUserChatMode,
  setUserMemoryOptOut,
  wipeUserMemoryPdpa
} from "../services/memory.js";
import {
  buildDailyHoroscopeMessageForUser,
  recordUserActivity,
  revealDailyHoroscopeMessageForUser,
  setUserNotificationPrefs
} from "../services/retention.js";
import { SessionQuotaError } from "../services/sessions.js";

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
  "เปิดดวงประจำวัน",
  "รับดวงทุกเช้า",
  "เปิดรับดวง & คำเตือนทุกเช้า 07:30",
  "รับดวง+สีเสื้อทุกเช้า 07:30"
]);

const DISABLE_DAILY_COMMANDS = new Set([
  "ปิดดวงเช้า",
  "หยุดดวงเช้า",
  "พักรับดวงเช้า",
  "ปิดดวงประจำวัน",
  "ปิดรับดวงอัตโนมัติตอนเช้า"
]);

const DISABLE_NOTIFICATIONS_COMMANDS = new Set([
  "ปิดแจ้งเตือน",
  "ปิดแจ้งเตือนทักทาย",
  "ปิดรับการแจ้งเตือน"
]);

const ENABLE_MEMORY_COMMANDS = new Set([
  "เปิดความจำ",
  "เปิดจำบริบท",
  "อนุญาตจำบริบท",
  "เปิดการจดจำ"
]);

const HELP_COMMANDS = new Set([
  "เมนู",
  "วิธีใช้",
  "วิธีใช้งาน",
  "ทำอะไรได้บ้าง",
  "ใช้งานยังไง",
  "เริ่มยังไง",
  "ช่วยเหลือ",
  "คำสั่ง",
  "help",
  "menu"
]);

const INTRO_COMMANDS = new Set([
  "แนะนำตัว",
  "รู้จักmootiverse",
  "เริ่มต้น",
  "welcome"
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

const ENTER_COMPANION_COMMANDS = new Set([
  "เปิดมุมพักใจ",
  "มุมพักใจ",
  "พักใจ",
  "อยากคุยระบาย",
  "คุยระบาย",
  "ขอระบาย",
  "ระบายหน่อย",
  "คุยกับอุ่นใจ",
  "คุยกับพี่อุ่นใจ",
  "คุยอุ่นใจ",
  "อุ่นใจ",
  "ปรึกษาส่วนตัว",
  "อยากปรึกษา",
  "หาคนรับฟัง",
  "มุมพักใจ·ปรึกษา"
]);

const EXIT_COMPANION_COMMANDS = new Set([
  "กลับโหมดปกติ",
  "กลับโหมดดูดวง",
  "สลับไปดูดวง",
  "โหมดดูดวง",
  "กลับหน้าหลัก",
  "กลับโหมดผู้ช่วย",
  "สลับโหมด",
  "เปลี่ยนโหมด",
  "จบคุย·กลับดูดวง",
  "ออกจากมุมพักใจ",
  "ออกจากอุ่นใจ",
  "จบการคุยกับอุ่นใจ",
  "จบการคุย",
  "พักคุยก่อน"
]);

function isEnterCompanionCommand(rawText: string): boolean {
  const clean = rawText.trim().replace(/\s+/g, "");
  return ENTER_COMPANION_COMMANDS.has(clean);
}

function isExitCompanionCommand(rawText: string): boolean {
  const clean = rawText.trim().replace(/\s+/g, "");
  return EXIT_COMPANION_COMMANDS.has(clean);
}

function isChatGuideCommand(rawText: string): boolean {
  const clean = rawText.trim().replace(/\s+/g, "");
  return clean === "พิมพ์คุยในแชตนี้";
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

const UPCOMING_EVENTS_LIST_COMMANDS = new Set([
  "เช็กนัด",
  "เช็คนัด",
  "ดูนัด",
  "รายการนัด",
  "รายการเตือน",
  "เตือนความจำ",
  "นัดหมาย",
  "มีเตือนความจำอะไรบ้าง",
  "ช่วงนี้มีนัดสำคัญอะไรบ้าง",
  "มีนัดอะไรบ้าง",
  "มีนัดอะไรไหม",
  "มีเตือนอะไรบ้าง",
  "ดูรายการเตือนความจำ",
  "นัดที่ฝากเตือน",
  "นัดที่ฝากไว้"
]);

function isUpcomingEventsListQuery(rawText: string): boolean {
  const clean = rawText.trim().replace(/\s+/g, "");
  if (!clean || clean.length > 42) return false;
  if (
    clean.includes("ฝากเตือน") ||
    clean.includes("ช่วยเตือน") ||
    clean.includes("เตือนด้วย") ||
    clean.includes("จดนัด") ||
    clean.includes("ช่วยจำนัด")
  ) {
    return false;
  }
  if (UPCOMING_EVENTS_LIST_COMMANDS.has(clean)) {
    return true;
  }
  const hasTopic =
    clean.includes("เตือนความจำ") ||
    clean.includes("เตือนนัด") ||
    clean.includes("นัดสำคัญ") ||
    clean.includes("มีนัด");
  const hasAsk =
    clean.includes("อะไรบ้าง") ||
    clean.includes("อะไรไหม") ||
    clean.includes("บ้าง") ||
    clean.includes("เช็ก") ||
    clean.includes("เช็ค") ||
    clean.includes("ดู") ||
    clean.includes("รายการ");
  return hasTopic && hasAsk;
}

function withQuickReply(messages: LineMessage[]): LineMessage[] {
  if (messages.length === 0) return messages;
  const qr = buildDefaultQuickReply(env.PUBLIC_LIFF_URL);
  const defaultSender = buildMootiverseLineSender(env.PUBLIC_APP_URL);
  return messages.map((msg, idx) => {
    const withSender: LineMessage = msg.sender ? msg : { ...msg, sender: defaultSender };
    return idx === messages.length - 1 ? { ...withSender, quickReply: qr } : withSender;
  });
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
            text: "สวัสดีค่ะ ยินดีต้อนรับสู่ Mootiverse (มูติเวิร์ส) นะคะ เลือกดูดวงหรือแวะพักใจจากการ์ดด้านล่าง หรือพิมพ์คุยในแชตนี้ได้ตลอด 24 ชม. เลยค่ะ"
          },
          buildWelcomeCarouselFlexMessage(env.PUBLIC_LIFF_URL, env.PUBLIC_APP_URL)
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
            await replyLineMessages(replyToken, [buildBetaLockedFlexMessage(env.PUBLIC_APP_URL)]);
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
        } else if (params.get("action") === "delete_event") {
          const user = await ensureUser(userId);
          if (!user.is_beta_allowed) {
            await replyLineMessages(replyToken, [buildBetaLockedFlexMessage(env.PUBLIC_APP_URL)]);
            continue;
          }
          const eid = (params.get("eid") ?? "").trim();
          const res = await deleteUpcomingEventForUser(userId, eid);
          const todayIso = getBangkokDateInfo().dateIso;
          const statusBanner =
            res.deleted && res.deletedTitle
              ? `ลบรายการ "${res.deletedTitle}" เรียบร้อยแล้วค่ะ`
              : "ไม่พบรายการดังกล่าวหรือถูกลบไปแล้วค่ะ";
          await replyLineMessages(
            replyToken,
            withQuickReply([
              buildUpcomingEventsListFlexMessage({
                events: res.remainingEvents,
                todayIso,
                nickname: user.nickname,
                liffUrl: env.PUBLIC_LIFF_URL,
                assetBaseUrl: env.PUBLIC_APP_URL,
                statusBanner
              })
            ])
          );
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
          await replyLineMessages(replyToken, [buildBetaLockedFlexMessage(env.PUBLIC_APP_URL)]);
          continue;
        }
        await replyLineMessages(
          replyToken,
          withQuickReply([
            {
              type: "text",
              text: "ได้รับรูปแล้วค่ะ แต่เพื่อความเป็นส่วนตัว (ไม่เก็บรูปในแชต) และเพื่อให้ระบบช่วยเช็กมุมกล้องพร้อมขีดเส้นลายมือ 6 เส้นหลักบนฝ่ามือได้อย่างแม่นยำ รบกวนเข้าสแกนผ่านห้องดูลายมือของหมอดูคำออยด้านล่างได้เลยนะคะ"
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

      // Crisis Safety Guardrail runs before beta lock / quota / LLM / memory storage (PDPA)
      if (detectCrisisSignal(userText).isCrisis) {
        await replyLineMessages(replyToken, [
          { type: "text", text: buildCrisisSupportReplyText(user.nickname) },
          buildCrisisSupportFlexMessage(user.nickname, env.PUBLIC_APP_URL)
        ]);
        continue;
      }

      if (!user.is_beta_allowed) {
        await replyLineMessages(replyToken, [buildBetaLockedFlexMessage(env.PUBLIC_APP_URL)]);
        continue;
      }

      const exitCompanionIfActive = () => {
        if (user.active_chat_mode === "ounjai") {
          void setUserChatMode(userId, "default", { resetTurnCount: true }).catch(() => {});
        }
      };

      if (isExitCompanionCommand(userText)) {
        const cleanCmd = userText.trim().replace(/\s+/g, "");
        const wasActive = isCompanionModeActive(user);
        if (wasActive || cleanCmd === "จบการคุยกับอุ่นใจ" || cleanCmd === "จบการคุย") {
          const ounjaiSender = buildOunjaiLineSender(env.PUBLIC_APP_URL);
          if ((user.companion_turn_count ?? 0) >= 2) {
            void startLineLoadingAnimation(userId, 5);
            const recentLogs = await getRecentChatLogs(userId, 8, "ounjai").catch(() => []);
            const closingNote = await generateCompanionClosingNote(user, recentLogs);
            await setUserChatMode(userId, "default", { resetTurnCount: true });
            await replyLineMessages(
              replyToken,
              withQuickReply([
                buildCompanionClosingFlexMessage(
                  closingNote,
                  env.PUBLIC_LIFF_URL,
                  env.PUBLIC_APP_URL
                )
              ])
            );
          } else {
            await setUserChatMode(userId, "default", { resetTurnCount: true });
            await replyLineMessages(
              replyToken,
              withQuickReply([
                {
                  type: "text",
                  sender: ounjaiSender,
                  text: "เรียบร้อยค่ะ อุ่นใจสลับกลับสู่โหมดผู้ช่วยหลัก Mootiverse ให้แล้วนะคะ ถ้าวันไหนเหนื่อยหรืออยากหาคนรับฟัง แวะมาหาอุ่นใจได้เสมอค่ะ"
                }
              ])
            );
          }
          continue;
        }
      }

      if (isEnterCompanionCommand(userText)) {
        await setUserChatMode(userId, "ounjai", { resetTurnCount: true });
        const cleanNick = user.nickname?.trim();
        const ounjaiSender = buildOunjaiLineSender(env.PUBLIC_APP_URL);
        const inviteFlex = buildCompanionInviteFlexMessage(
          env.PUBLIC_LIFF_URL,
          env.PUBLIC_APP_URL,
          null,
          { alreadyInLineMode: true }
        );
        inviteFlex.quickReply = buildCompanionQuickReply(env.PUBLIC_LIFF_URL, false);

        await replyLineMessages(replyToken, [
          {
            type: "text",
            sender: ounjaiSender,
            text: `สวัสดีค่ะ${cleanNick ? `คุณ${cleanNick}` : ""} อุ่นใจอยู่ตรงนี้นะคะ วันนี้เป็นยังไงบ้าง ถ้ามีเรื่องที่หนักใจ เหนื่อย หรือแค่อยากหาคนรับฟังเงียบๆ พิมพ์เล่ามาในแชตนี้ได้เลยค่ะ`
          },
          inviteFlex
        ]);
        continue;
      }

      if (isChatGuideCommand(userText)) {
        exitCompanionIfActive();
        await replyLineMessages(
          replyToken,
          withQuickReply([
            buildChatGuideFlexMessage(
              user.nickname,
              env.PUBLIC_LIFF_URL,
              env.PUBLIC_APP_URL
            )
          ])
        );
        continue;
      }

      if (INTRO_COMMANDS.has(userText.toLowerCase().replace(/\s+/g, ""))) {
        exitCompanionIfActive();
        await replyLineMessages(
          replyToken,
          withQuickReply([
            buildWelcomeCarouselFlexMessage(env.PUBLIC_LIFF_URL, env.PUBLIC_APP_URL)
          ])
        );
        continue;
      }

      if (HELP_COMMANDS.has(userText.toLowerCase())) {
        exitCompanionIfActive();
        await replyLineMessages(
          replyToken,
          withQuickReply([
            buildHelpMenuFlexMessage(env.PUBLIC_LIFF_URL, env.PUBLIC_APP_URL)
          ])
        );
        continue;
      }

      if (isPalmReadingQuery(userText)) {
        exitCompanionIfActive();
        await replyLineMessages(
          replyToken,
          withQuickReply([
            buildPalmInviteFlexMessage(env.PUBLIC_LIFF_URL, env.PUBLIC_APP_URL)
          ])
        );
        continue;
      }

      if (isDailyHoroscopeQuery(userText)) {
        exitCompanionIfActive();
        const horoscopeFlex = await buildDailyHoroscopeMessageForUser(userId);
        await replyLineMessages(replyToken, withQuickReply([horoscopeFlex]));
        continue;
      }

      if (isUpcomingEventsListQuery(userText)) {
        exitCompanionIfActive();
        if (user.memory_opt_out) {
          await replyLineMessages(
            replyToken,
            withQuickReply([
              buildMemoryOptOutReminderFlexMessage(
                env.PUBLIC_LIFF_URL,
                env.PUBLIC_APP_URL
              )
            ])
          );
          continue;
        }
        const todayIso = getBangkokDateInfo().dateIso;
        const state = normalizeMemoryState(
          user.memory_state,
          user.profile_summary,
          todayIso
        );
        await replyLineMessages(
          replyToken,
          withQuickReply([
            buildUpcomingEventsListFlexMessage({
              events: state.upcomingEvents,
              todayIso,
              nickname: user.nickname,
              liffUrl: env.PUBLIC_LIFF_URL,
              assetBaseUrl: env.PUBLIC_APP_URL
            })
          ])
        );
        continue;
      }

      if (ENABLE_DAILY_COMMANDS.has(userText)) {
        exitCompanionIfActive();
        await setUserNotificationPrefs(userId, {
          daily_horoscope_enabled: true,
          notifications_enabled: true
        });
        await replyLineMessages(
          replyToken,
          withQuickReply([
            {
              type: "text",
              text: "เรียบร้อยค่ะ Mootiverse จะส่งไพ่พลังใจและข้อควรระวังประจำวันให้ทุกเช้าเวลา 07:30 น. นะคะ (หากวันไหนไม่ได้เปิดดู 2 วันติด ระบบจะพักส่งให้อัตโนมัติ หรือพิมพ์ \"พักรับดวงเช้า\" ได้ตลอดเวลาค่ะ)"
            }
          ])
        );
        continue;
      }

      if (DISABLE_DAILY_COMMANDS.has(userText)) {
        exitCompanionIfActive();
        await setUserNotificationPrefs(userId, { daily_horoscope_enabled: false });
        await replyLineMessages(
          replyToken,
          withQuickReply([
            {
              type: "text",
              text: "Mootiverse พักส่งดวงอัตโนมัติตอนเช้าให้แล้วนะคะ อยากดูเมื่อไรพิมพ์คำว่า \"ดวงวันนี้\" หรือแตะเมนู \"ดวงประจำวัน\" เข้ามาได้เสมอเลยค่ะ (หรือพิมพ์ \"เปิดดวงเช้า\" เพื่อรับทุกเช้าอีกครั้ง)"
            }
          ])
        );
        continue;
      }

      if (DISABLE_NOTIFICATIONS_COMMANDS.has(userText)) {
        exitCompanionIfActive();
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
        exitCompanionIfActive();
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

      if (ENABLE_MEMORY_COMMANDS.has(userText.trim().replace(/\s+/g, ""))) {
        exitCompanionIfActive();
        await setUserMemoryOptOut(userId, false);
        await replyLineMessages(
          replyToken,
          withQuickReply([
            {
              type: "text",
              text: "เปิดโหมดจดจำบริบทส่วนตัวเรียบร้อยแล้วนะคะ ตอนนี้สามารถฝากเตือนนัดสำคัญและให้หมอดูจำเรื่องต่อเนื่องข้ามรอบได้ตามปกติแล้วค่ะ"
            }
          ])
        );
        continue;
      }

      if (isCompanionModeActive(user)) {
        if (shouldAutoEscapeCompanionToFortune(userText)) {
          await setUserChatMode(userId, "default", { resetTurnCount: true });
        } else {
          void startLineLoadingAnimation(userId, 10);
          const ounjaiSender = buildOunjaiLineSender(env.PUBLIC_APP_URL);
          let companionRes;
          try {
            companionRes = await replyCompanionChat(userId, { message: userText });
          } catch (err) {
            if (err instanceof SessionQuotaError) {
              const settings = await getAppSettings();
              await replyLineMessages(replyToken, [
                {
                  ...buildDailyQuotaFlexMessage(
                    settings.daily_chat_limit,
                    true,
                    env.PUBLIC_APP_URL
                  ),
                  quickReply: buildCompanionQuickReply(env.PUBLIC_LIFF_URL, true)
                }
              ]);
              continue;
            }
            throw err;
          }

          if (companionRes.isCrisis) {
            await replyLineMessages(replyToken, [
              { type: "text", text: companionRes.reply },
              buildCrisisSupportFlexMessage(user.nickname, env.PUBLIC_APP_URL)
            ]);
            continue;
          }

          await setUserChatMode(userId, "ounjai", { incrementTurnCount: true });
          await replyLineMessages(replyToken, [
            {
              type: "text",
              text: companionRes.reply,
              sender: ounjaiSender,
              quickReply: buildCompanionQuickReply(env.PUBLIC_LIFF_URL, true)
            }
          ]);
          // Do not call extractAndMergeChatMemory in Ounjai mode (PDPA sensitive-data guard)
          continue;
        }
      }

      const [settings, dailyCount] = await Promise.all([
        getAppSettings(),
        getDailyChatCount(userId)
      ]);
      if (dailyCount >= settings.daily_chat_limit) {
        await replyLineMessages(
          replyToken,
          withQuickReply([
            buildDailyQuotaFlexMessage(
              settings.daily_chat_limit,
              false,
              env.PUBLIC_APP_URL
            )
          ])
        );
        continue;
      }

      void startLineLoadingAnimation(userId, 10);
      const recentLogs = await getRecentChatLogs(userId, 12, "default");
      const result = await generateMaeMorChatReply(user, recentLogs, userText);

      if (result.memoryOptOutBlockedReminder) {
        await replyLineMessages(
          replyToken,
          withQuickReply([
            buildMemoryOptOutReminderFlexMessage(
              env.PUBLIC_LIFF_URL,
              env.PUBLIC_APP_URL
            )
          ])
        );
        continue;
      }

      const messages: LineMessage[] =
        result.savedEventOnly && result.savedEvent
          ? [
              buildSavedEventTicketFlexMessage({
                title: result.savedEvent.title,
                eventDate: result.savedEvent.eventDate,
                note: result.savedEvent.note,
                liffUrl: env.PUBLIC_LIFF_URL,
                assetBaseUrl: env.PUBLIC_APP_URL
              })
            ]
          : [{ type: "text", text: result.replyText }];
      if (
        !result.savedEventOnly &&
        result.savedEvent &&
        !result.suggestPalm &&
        !result.suggestTarotTopic
      ) {
        messages.push(
          buildSavedEventTicketFlexMessage({
            title: result.savedEvent.title,
            eventDate: result.savedEvent.eventDate,
            note: result.savedEvent.note,
            liffUrl: env.PUBLIC_LIFF_URL,
            assetBaseUrl: env.PUBLIC_APP_URL
          })
        );
      }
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

      if (result.suggestCompanionTopic) {
        messages.push(
          buildCompanionInviteFlexMessage(
            env.PUBLIC_LIFF_URL,
            env.PUBLIC_APP_URL,
            result.suggestCompanionTopic
          )
        );
      }

      await replyLineMessages(replyToken, withQuickReply(messages));
      await appendChatTurn(userId, userText, result.replyText, "default");

      void extractAndMergeChatMemory(
        userId,
        userText,
        result.replyText,
        (user.memory_state as Record<string, unknown> | null) ?? user.profile_summary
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
