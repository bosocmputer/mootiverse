import crypto from "node:crypto";
import { env } from "../env.js";
import { THAI_CRISIS_RESOURCES } from "./crisis-safety.js";
import type {
  BangkokDateInfo,
  DailyHoroscopePayload,
  PersonalizedDailyCaution,
  ThaiLuckyShirtColors
} from "./daily-horoscope.js";

export interface LineQuickReplyItem {
  type: "action";
  action: Record<string, unknown>;
}

export interface LineQuickReply {
  items: LineQuickReplyItem[];
}

export interface LineSender {
  name?: string;
  iconUrl?: string;
}

export interface LineTextMessage {
  type: "text";
  text: string;
  sender?: LineSender;
  quickReply?: LineQuickReply;
}

export interface LineFlexMessage {
  type: "flex";
  altText: string;
  contents: Record<string, unknown>;
  sender?: LineSender;
  quickReply?: LineQuickReply;
}

export type LineMessage = LineTextMessage | LineFlexMessage;

export function buildDefaultQuickReply(liffUrl?: string): LineQuickReply {
  const cleanLiff = (liffUrl ?? env.PUBLIC_LIFF_URL).trim();
  const sep = cleanLiff.includes("?") ? "&" : "?";
  const items: LineQuickReplyItem[] = [
    {
      type: "action",
      action: {
        type: "message",
        label: "มุมพักใจ · คุยระบาย",
        text: "อยากคุยระบาย"
      }
    },
    {
      type: "action",
      action: {
        type: "message",
        label: "ดวงประจำวัน",
        text: "ดวงวันนี้"
      }
    },
    cleanLiff
      ? {
          type: "action",
          action: {
            type: "uri",
            label: "เปิดไพ่กับเซีย",
            uri: `${cleanLiff}${sep}teller=seer`
          }
        }
      : {
          type: "action",
          action: {
            type: "message",
            label: "เปิดไพ่กับเซีย",
            text: "อยากเปิดไพ่ทาโร่"
          }
        },
    cleanLiff
      ? {
          type: "action",
          action: {
            type: "uri",
            label: "สแกนดูลายมือ",
            uri: `${cleanLiff}${sep}teller=pan&mode=palm`
          }
        }
      : {
          type: "action",
          action: {
            type: "message",
            label: "สแกนดูลายมือ",
            text: "ดูลายมือ"
          }
        },
    {
      type: "action",
      action: {
        type: "message",
        label: "วิธีใช้งาน",
        text: "เมนู"
      }
    }
  ];
  return { items };
}

export function verifyLineSignature(
  rawBody: string,
  signature: string | undefined,
  channelSecret: string
): boolean {
  if (!signature || !channelSecret) return false;
  const expected = crypto
    .createHmac("sha256", channelSecret)
    .update(rawBody, "utf8")
    .digest("base64");

  const sigBuf = Buffer.from(signature, "utf8");
  const expBuf = Buffer.from(expected, "utf8");
  if (sigBuf.length !== expBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(sigBuf, expBuf);
}

export async function replyLineMessages(
  replyToken: string,
  messages: LineMessage[]
): Promise<void> {
  const accessToken = env.LINE_CHANNEL_ACCESS_TOKEN.trim();
  if (!accessToken) {
    throw new Error("LINE_CHANNEL_ACCESS_TOKEN is not configured.");
  }

  const res = await fetch("https://api.line.me/v2/bot/message/reply", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      replyToken,
      messages: messages.slice(0, 5)
    }),
    signal: AbortSignal.timeout(10_000)
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(
      `LINE reply API failed (${res.status}): ${errText.slice(0, 300)}`
    );
  }
}

const DEFAULT_KHAMOI_PORTRAIT_PATH = "/images/mordoo_khamoi.jpg";
const DEFAULT_SEER_PORTRAIT_PATH = "/images/seer.jpg";
const DEFAULT_OUNJAI_PORTRAIT_PATH = "/images/ounjai.jpg";
const DEFAULT_MOOTIVERSE_LOGO_PATH = "/images/mootiverse-logo.jpg";
const DEFAULT_MOOTIVERSE_MARK_PATH = "/images/mootiverse-mark.png?v=2";

const FALLBACK_PUBLIC_APP_URL = "https://mutelive.truebalance-audit.com";

export function buildOunjaiLineSender(assetBaseUrl?: string): LineSender {
  const base = resolveAssetBaseUrl(assetBaseUrl) || FALLBACK_PUBLIC_APP_URL;
  return {
    name: "อุ่นใจ · มุมพักใจ",
    iconUrl: `${base}${DEFAULT_OUNJAI_PORTRAIT_PATH}`
  };
}

export function buildMootiverseLineSender(assetBaseUrl?: string): LineSender {
  const base = resolveAssetBaseUrl(assetBaseUrl) || FALLBACK_PUBLIC_APP_URL;
  return {
    name: "Mootiverse · ดูดวง",
    iconUrl: `${base}${DEFAULT_MOOTIVERSE_LOGO_PATH}`
  };
}

export async function startLineLoadingAnimation(
  chatId: string,
  loadingSeconds = 10
): Promise<void> {
  const accessToken = env.LINE_CHANNEL_ACCESS_TOKEN.trim();
  const cleanChatId = chatId.trim();
  if (!accessToken || !cleanChatId) return;

  try {
    await fetch("https://api.line.me/v2/bot/chat/loading/start", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        chatId: cleanChatId,
        loadingSeconds: Math.max(5, Math.min(60, Math.round(loadingSeconds)))
      }),
      signal: AbortSignal.timeout(2_500)
    });
  } catch {
    // Best-effort typing indicator; never block webhook replies
  }
}

export function buildCompanionQuickReply(
  liffUrl?: string,
  inProgress = false
): LineQuickReply {
  const cleanLiff = (liffUrl ?? env.PUBLIC_LIFF_URL).trim();
  const sep = cleanLiff.includes("?") ? "&" : "?";

  if (inProgress) {
    const items: LineQuickReplyItem[] = [
      {
        type: "action",
        action: {
          type: "message",
          label: "จบคุย·กลับดูดวง",
          text: "จบการคุยกับอุ่นใจ"
        }
      }
    ];
    if (cleanLiff) {
      items.push({
        type: "action",
        action: {
          type: "uri",
          label: "โทรคุยสดกับอุ่นใจ",
          uri: `${cleanLiff}${sep}teller=ounjai`
        }
      });
    }
    items.push({
      type: "action",
      action: {
        type: "uri",
        label: "สายด่วน 1323",
        uri: THAI_CRISIS_RESOURCES.hotline1323.telUri
      }
    });
    return { items };
  }

  const items: LineQuickReplyItem[] = [
    {
      type: "action",
      action: {
        type: "message",
        label: "กลับโหมดดูดวง",
        text: "กลับโหมดดูดวง"
      }
    },
    {
      type: "action",
      action: {
        type: "message",
        label: "เหนื่อยกับงานมาก",
        text: "ช่วงนี้เหนื่อยกับงานมาก"
      }
    },
    {
      type: "action",
      action: {
        type: "message",
        label: "นอนไม่หลับ คิดวน",
        text: "นอนไม่หลับ คิดวนไปหมดเลย"
      }
    }
  ];

  if (cleanLiff) {
    items.push({
      type: "action",
      action: {
        type: "uri",
        label: "โทรคุยสดกับอุ่นใจ",
        uri: `${cleanLiff}${sep}teller=ounjai`
      }
    });
  }

  items.push({
    type: "action",
    action: {
      type: "uri",
      label: "สายด่วน 1323",
      uri: THAI_CRISIS_RESOURCES.hotline1323.telUri
    }
  });

  return { items };
}

function resolveAssetBaseUrl(override?: string): string {
  const candidate = (override ?? env.PUBLIC_APP_URL ?? "").trim().replace(/\/+$/, "");
  if (candidate.startsWith("https://")) {
    return candidate;
  }
  return "";
}

function resolvePublicAssetUrl(
  rawUrl?: string | null,
  assetBaseOverride?: string
): string | null {
  const clean = (rawUrl ?? "").trim();
  if (!clean) return null;
  if (clean.startsWith("https://")) {
    return clean;
  }
  if (clean.startsWith("/")) {
    const base = resolveAssetBaseUrl(assetBaseOverride) || FALLBACK_PUBLIC_APP_URL;
    return `${base}${clean}`;
  }
  return null;
}

function buildPanAvatarBox(
  assetBaseUrl: string,
  sizePx: string,
  avatarPath = DEFAULT_KHAMOI_PORTRAIT_PATH,
  borderColor = "#D4AF6A"
): Record<string, unknown> | null {
  if (!assetBaseUrl) return null;
  const resolvedPath = avatarPath.startsWith("/") ? avatarPath : `/${avatarPath}`;
  return {
    type: "box",
    layout: "vertical",
    flex: 0,
    width: sizePx,
    height: sizePx,
    cornerRadius: "100px",
    borderWidth: "1px",
    borderColor,
    backgroundColor: "#1E1530",
    contents: [
      {
        type: "image",
        url: `${assetBaseUrl}${resolvedPath}`,
        size: "full",
        aspectRatio: "1:1",
        aspectMode: "cover"
      }
    ]
  };
}

export function buildTarotSessionFlexMessage(
  topic: string,
  liffUrl: string,
  assetBaseUrl?: string
): LineMessage {
  const cleanTopic = topic.trim() || "เรื่องที่อยากถามไพ่";
  const baseUrl = liffUrl.trim();
  if (!baseUrl) {
    return {
      type: "text",
      text: `ตั้งจิตเรื่อง "${cleanTopic}" แล้วเข้าห้องเปิดไพ่ทาโร่ 78 ใบกับเซีย (Seer) แห่ง Mootiverse จากเมนูด้านล่างได้เลยค่ะ`
    };
  }

  const resolvedAssets = resolveAssetBaseUrl(assetBaseUrl);
  const avatarBox = buildPanAvatarBox(resolvedAssets, "48px", DEFAULT_SEER_PORTRAIT_PATH);
  const separator = baseUrl.includes("?") ? "&" : "?";
  const targetUrl = `${baseUrl}${separator}teller=seer&topic=${encodeURIComponent(cleanTopic)}`;
  const textModeUrl = `${targetUrl}&mode=text`;

  const headerRowContents: Record<string, unknown>[] = [];
  if (avatarBox) {
    headerRowContents.push(avatarBox);
  }
  headerRowContents.push({
    type: "box",
    layout: "vertical",
    flex: 1,
    justifyContent: "center",
    contents: [
      {
        type: "text",
        text: "เซีย (Seer) เปิดสำรับรอแล้วค่ะ",
        color: "#F5F0FA",
        size: "md",
        weight: "bold",
        wrap: true
      },
      {
        type: "text",
        text: "Mootiverse · ไพ่ทาโร่ 78 ใบ",
        color: "#D4AF6A",
        size: "xxs",
        margin: "xs",
        wrap: true
      }
    ]
  });

  return {
    type: "flex",
    altText: `เซีย (Seer) ชวนเปิดไพ่: ${cleanTopic}`,
    contents: {
      type: "bubble",
      size: "mega",
      styles: {
        header: { backgroundColor: "#0B0712" },
        body: { backgroundColor: "#140E20" },
        footer: { backgroundColor: "#0B0712" }
      },
      header: {
        type: "box",
        layout: "horizontal",
        spacing: "md",
        paddingAll: "16px",
        alignItems: "center",
        contents: headerRowContents
      },
      body: {
        type: "box",
        layout: "vertical",
        paddingAll: "16px",
        spacing: "md",
        contents: [
          {
            type: "box",
            layout: "vertical",
            backgroundColor: "#1E1530",
            borderColor: "#2E2245",
            borderWidth: "1px",
            cornerRadius: "12px",
            paddingAll: "14px",
            contents: [
              {
                type: "text",
                text: cleanTopic,
                color: "#ECD29E",
                size: "sm",
                weight: "bold",
                wrap: true
              },
              {
                type: "text",
                text: "เรื่องที่อยากตั้งจิตถามไพ่",
                color: "#B0A2C6",
                size: "xxs",
                margin: "xs"
              }
            ]
          },
          {
            type: "text",
            text: "เลือกสนทนาเสียงสดหรือเปิดไพ่แบบพิมพ์ถามกับเซีย (Seer) ได้เลยค่ะ",
            color: "#D9CFE8",
            size: "xs",
            lineSpacing: "5px",
            wrap: true
          }
        ]
      },
      footer: {
        type: "box",
        layout: "vertical",
        paddingAll: "14px",
        spacing: "sm",
        contents: [
          {
            type: "button",
            style: "primary",
            color: "#C69C53",
            height: "sm",
            action: {
              type: "uri",
              label: "เข้าห้องเปิดไพ่ (สนทนาเสียง)",
              uri: targetUrl
            }
          },
          {
            type: "box",
            layout: "vertical",
            backgroundColor: "#140E20",
            borderColor: "#433263",
            borderWidth: "1px",
            cornerRadius: "8px",
            paddingAll: "10px",
            action: {
              type: "uri",
              label: "เปิดไพ่แบบพิมพ์ถาม",
              uri: textModeUrl
            },
            contents: [
              {
                type: "text",
                text: "เปิดไพ่แบบพิมพ์ถาม",
                size: "xs",
                weight: "bold",
                color: "#ECD29E",
                align: "center"
              }
            ]
          }
        ]
      }
    }
  };
}

export function buildPalmInviteFlexMessage(
  liffUrl: string,
  assetBaseUrl?: string
): LineMessage {
  const baseUrl = liffUrl.trim();
  if (!baseUrl) {
    return {
      type: "text",
      text: "อยากสแกนดูลายมือกับหมอดูคำออย เข้าห้องดูดวง Mootiverse จากเมนูด้านล่างได้เลยนะคะ (แสงสว่างชัด · กางฝ่ามือตรง · ไม่เก็บภาพต้นฉบับ)"
    };
  }

  const sep = baseUrl.includes("?") ? "&" : "?";
  const palmUrl = `${baseUrl}${sep}teller=pan&mode=palm`;
  const resolvedAssets = resolveAssetBaseUrl(assetBaseUrl);
  const avatarBox = buildPanAvatarBox(resolvedAssets, "48px", DEFAULT_KHAMOI_PORTRAIT_PATH);

  const headerRowContents: Record<string, unknown>[] = [];
  if (avatarBox) {
    headerRowContents.push(avatarBox);
  }
  headerRowContents.push({
    type: "box",
    layout: "vertical",
    flex: 1,
    justifyContent: "center",
    contents: [
      {
        type: "text",
        text: "สแกนดูลายมือกับหมอดูคำออย",
        color: "#F5F0FA",
        size: "md",
        weight: "bold",
        wrap: true
      },
      {
        type: "text",
        text: "Mootiverse · หัตถศาสตร์ 6 เส้นหลัก",
        color: "#D4AF6A",
        size: "xxs",
        margin: "xs",
        wrap: true
      }
    ]
  });

  return {
    type: "flex",
    altText: "สแกนดูลายมือกับหมอดูคำออย — Mootiverse",
    contents: {
      type: "bubble",
      size: "mega",
      styles: {
        header: { backgroundColor: "#0B0712" },
        body: { backgroundColor: "#140E20" },
        footer: { backgroundColor: "#0B0712" }
      },
      header: {
        type: "box",
        layout: "horizontal",
        spacing: "md",
        paddingAll: "16px",
        alignItems: "center",
        contents: headerRowContents
      },
      body: {
        type: "box",
        layout: "vertical",
        paddingAll: "16px",
        spacing: "md",
        contents: [
          {
            type: "text",
            text: "สแกนฝ่ามือสดผ่านกล้องอัตโนมัติ (Auto-Scan) เพื่อวิเคราะห์ครบ 6 เส้นสำคัญ (ชีวิต สมอง หัวใจ วาสนา อาทิตย์ พุธ) พร้อมขีดเส้นอธิบายทีละเส้นค่ะ",
            color: "#D9CFE8",
            size: "xs",
            lineSpacing: "5px",
            wrap: true
          },
          {
            type: "box",
            layout: "vertical",
            backgroundColor: "#1E1530",
            borderColor: "#2E2245",
            borderWidth: "1px",
            cornerRadius: "12px",
            paddingAll: "12px",
            spacing: "xs",
            contents: [
              {
                type: "text",
                text: "เช็กลิสต์ภาพฝ่ามือที่แนะนำ",
                color: "#ECD29E",
                size: "xs",
                weight: "bold"
              },
              {
                type: "text",
                text: "• แสงสว่างชัด เห็นลายเส้นบนฝ่ามือครบ\n• กางฝ่ามือตรง เต็มกรอบ ไม่หงิกหรือเอียง\n• ไม่เก็บภาพต้นฉบับ ลบทันทีหลังวิเคราะห์เสร็จ",
                color: "#F5F0FA",
                size: "xxs",
                lineSpacing: "5px",
                wrap: true
              }
            ]
          }
        ]
      },
      footer: {
        type: "box",
        layout: "vertical",
        paddingAll: "14px",
        contents: [
          {
            type: "button",
            style: "primary",
            color: "#C69C53",
            height: "sm",
            action: {
              type: "uri",
              label: "เข้าห้องสแกนดูลายมือ",
              uri: palmUrl
            }
          }
        ]
      }
    }
  };
}

export function buildBetaLockedMessage(): LineTextMessage {
  return {
    type: "text",
    text: "สวัสดีค่ะ ยินดีต้อนรับสู่ Mootiverse (มูติเวิร์ส) นะคะ ตอนนี้ห้องดูดวงและมุมพักใจเปิดรับเฉพาะสมาชิกที่ได้รับเชิญอยู่ค่ะ หากต้องการเปิดสิทธิ์สามารถแจ้งทีมงานได้เลยนะคะ"
  };
}

export function buildDailyQuotaMessage(
  limit: number,
  isCompanion = false
): LineTextMessage {
  if (isCompanion) {
    return {
      type: "text",
      text: `วันนี้เราคุยกันในมุมพักใจครบโควตา ${limit} ข้อความแล้วนะคะ อุ่นใจขอให้คุณได้พักหายใจ พักผ่อนให้สบายใจก่อน แล้วพรุ่งนี้ค่อยกลับมาคุยกันต่อนะคะ หากรู้สึกไม่ไหวหรืออยากคุยกับผู้เชี่ยวชาญด่วน โทรสายด่วนสุขภาพจิต 1323 ได้ฟรี 24 ชม. ค่ะ`
    };
  }
  return {
    type: "text",
    text: `วันนี้คุณใช้โควตาแชตใน Mootiverse (มูติเวิร์ส) ครบ ${limit} ข้อความแล้วนะคะ พักผ่อนก่อน แล้วพรุ่งนี้ค่อยกลับมาคุยกันใหม่นะ`
  };
}

export interface SessionSummaryFlexCard {
  positionLabel?: string;
  nameTh?: string;
  nameEn?: string;
  orientation?: "upright" | "reversed";
  orientationLabel?: string;
  imageFilename?: string;
  keywords?: string[];
}

export interface SessionSummaryPalmLine {
  id?: "life" | "head" | "heart" | "fate" | "sun" | "mercury" | string;
  nameTh: string;
  color?: string;
  visible?: boolean;
  traitSummary: string;
}

export interface SessionSummaryFlexInput {
  sessionId?: string | null;
  readingType?: string;
  headline?: string;
  spreadName?: string;
  summary: string;
  caution?: string | null;
  advice?: string;
  tellerName?: string;
  tellerAvatarPath?: string;
  cards?: SessionSummaryFlexCard[];
  palmLines?: SessionSummaryPalmLine[];
  palmImageUrl?: string | null;
  liffUrl: string;
  assetBaseUrl?: string;
}

export async function pushLineMessages(
  lineUserId: string,
  messages: LineMessage[]
): Promise<{ sent: boolean; error?: string }> {
  const accessToken = env.LINE_CHANNEL_ACCESS_TOKEN.trim();
  if (!accessToken) {
    return { sent: false, error: "LINE_CHANNEL_ACCESS_TOKEN is not configured." };
  }
  if (!lineUserId.trim() || messages.length === 0) {
    return { sent: false, error: "Missing LINE user ID or messages." };
  }

  try {
    const res = await fetch("https://api.line.me/v2/bot/message/push", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        to: lineUserId,
        messages: messages.slice(0, 5)
      }),
      signal: AbortSignal.timeout(10_000)
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      return {
        sent: false,
        error: `LINE push API failed (${res.status}): ${errText.slice(0, 300)}`
      };
    }

    return { sent: true };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return { sent: false, error: `LINE push request error: ${msg}` };
  }
}

function shortCardTitle(nameTh?: string, nameEn?: string): string {
  const th = (nameTh ?? "").trim();
  if (th) {
    const stripped = th.replace(/\s*\([^)]*\)\s*/g, " ").trim();
    if (stripped.length > 0) return stripped;
    return th;
  }
  const en = (nameEn ?? "").trim();
  return en || "ไพ่ยิปซี";
}

function isReversedCard(card: SessionSummaryFlexCard): boolean {
  if (card.orientation === "reversed") return true;
  return Boolean(card.orientationLabel?.includes("กลับหัว"));
}

function orientationLabelText(card: SessionSummaryFlexCard): string {
  const label = card.orientationLabel?.trim();
  if (label) return label;
  return isReversedCard(card) ? "กลับหัว" : "หัวตั้ง";
}

function buildTarotCardTile(
  card: SessionSummaryFlexCard,
  idx: number,
  assetBaseUrl: string
): Record<string, unknown> {
  const reversed = isReversedCard(card);
  const pos = card.positionLabel?.trim() || `ใบที่ ${idx + 1}`;
  const title = shortCardTitle(card.nameTh, card.nameEn);
  const orientText = orientationLabelText(card);
  const filename = card.imageFilename?.trim();

  const tileContents: Record<string, unknown>[] = [];
  if (assetBaseUrl && filename) {
    tileContents.push({
      type: "box",
      layout: "vertical",
      cornerRadius: "6px",
      backgroundColor: "#0B0712",
      contents: [
        {
          type: "image",
          url: `${assetBaseUrl}/tarot/${encodeURIComponent(filename)}`,
          size: "full",
          aspectRatio: "2:3",
          aspectMode: "cover"
        }
      ]
    });
  }

  tileContents.push(
    {
      type: "text",
      text: pos,
      size: "xxs",
      color: "#B0A2C6",
      align: "center",
      maxLines: 1
    },
    {
      type: "text",
      text: title,
      size: "xxs",
      weight: "bold",
      color: "#F5F0FA",
      align: "center",
      wrap: true,
      maxLines: 2
    },
    {
      type: "box",
      layout: "vertical",
      backgroundColor: reversed ? "#2D1721" : "#132B24",
      cornerRadius: "6px",
      paddingAll: "2px",
      contents: [
        {
          type: "text",
          text: orientText,
          size: "xxs",
          weight: "bold",
          color: reversed ? "#E07A85" : "#6EC29C",
          align: "center"
        }
      ]
    }
  );

  return {
    type: "box",
    layout: "vertical",
    flex: 1,
    backgroundColor: "#0B0712",
    borderColor: reversed ? "#6B3442" : "#2E2245",
    borderWidth: "1px",
    cornerRadius: "10px",
    paddingAll: "6px",
    spacing: "xs",
    contents: tileContents
  };
}

function buildCardsShowcase(
  allCards: SessionSummaryFlexCard[],
  assetBaseUrl: string
): Record<string, unknown> {
  const showcaseContents: Record<string, unknown>[] = [
    {
      type: "box",
      layout: "horizontal",
      alignItems: "center",
      contents: [
        {
          type: "text",
          text: "หน้าไพ่ที่เปิดได้",
          size: "xs",
          weight: "bold",
          color: "#ECD29E",
          flex: 1
        },
        {
          type: "text",
          text: `${allCards.length} ใบ`,
          size: "xxs",
          color: "#B0A2C6",
          align: "end",
          flex: 0
        }
      ]
    }
  ];

  if (allCards.length === 1) {
    const card = allCards[0];
    const reversed = isReversedCard(card);
    const pos = card.positionLabel?.trim() || "ไพ่ประจำคำถาม";
    const title = shortCardTitle(card.nameTh, card.nameEn);
    const orientText = orientationLabelText(card);
    const filename = card.imageFilename?.trim();
    const keywords = (card.keywords ?? [])
      .map((k) => k.trim())
      .filter((k) => k.length > 0)
      .slice(0, 3)
      .join(" · ");

    const detailContents: Record<string, unknown>[] = [
      {
        type: "text",
        text: pos,
        size: "xxs",
        color: "#B0A2C6",
        wrap: true
      },
      {
        type: "text",
        text: title,
        size: "sm",
        weight: "bold",
        color: "#F5F0FA",
        wrap: true
      },
      {
        type: "box",
        layout: "horizontal",
        contents: [
          {
            type: "box",
            layout: "vertical",
            flex: 0,
            backgroundColor: reversed ? "#2D1721" : "#132B24",
            cornerRadius: "6px",
            paddingTop: "2px",
            paddingBottom: "2px",
            paddingStart: "8px",
            paddingEnd: "8px",
            contents: [
              {
                type: "text",
                text: orientText,
                size: "xxs",
                weight: "bold",
                color: reversed ? "#E07A85" : "#6EC29C"
              }
            ]
          },
          { type: "filler" }
        ]
      }
    ];

    if (keywords) {
      detailContents.push({
        type: "text",
        text: keywords,
        size: "xxs",
        color: "#D9CFE8",
        wrap: true,
        margin: "xs"
      });
    }

    const rowContents: Record<string, unknown>[] = [];
    if (assetBaseUrl && filename) {
      rowContents.push({
        type: "box",
        layout: "vertical",
        flex: 0,
        width: "76px",
        cornerRadius: "8px",
        borderWidth: "1px",
        borderColor: "#2E2245",
        backgroundColor: "#0B0712",
        contents: [
          {
            type: "image",
            url: `${assetBaseUrl}/tarot/${encodeURIComponent(filename)}`,
            size: "full",
            aspectRatio: "2:3",
            aspectMode: "cover"
          }
        ]
      });
    }
    rowContents.push({
      type: "box",
      layout: "vertical",
      flex: 1,
      spacing: "xs",
      justifyContent: "center",
      contents: detailContents
    });

    showcaseContents.push({
      type: "box",
      layout: "horizontal",
      spacing: "md",
      backgroundColor: "#0B0712",
      borderColor: reversed ? "#6B3442" : "#2E2245",
      borderWidth: "1px",
      cornerRadius: "12px",
      paddingAll: "10px",
      contents: rowContents
    });
  } else if (allCards.length <= 5) {
    const firstRow = allCards.slice(0, 3);
    showcaseContents.push({
      type: "box",
      layout: "horizontal",
      spacing: "sm",
      contents: firstRow.map((card, i) => buildTarotCardTile(card, i, assetBaseUrl))
    });

    const secondRow = allCards.slice(3, 5);
    if (secondRow.length > 0) {
      const row2Contents: Record<string, unknown>[] = secondRow.map((card, i) =>
        buildTarotCardTile(card, i + 3, assetBaseUrl)
      );
      while (row2Contents.length < 3) {
        row2Contents.push({ type: "box", layout: "vertical", flex: 1, contents: [{ type: "filler" }] });
      }
      showcaseContents.push({
        type: "box",
        layout: "horizontal",
        spacing: "sm",
        contents: row2Contents
      });
    }
  } else {
    const highlightIndices = [0, 1, allCards.length - 1];
    showcaseContents.push({
      type: "box",
      layout: "horizontal",
      spacing: "sm",
      contents: highlightIndices.map((idx) =>
        buildTarotCardTile(allCards[idx], idx, assetBaseUrl)
      )
    });
  }

  if (allCards.length >= 2) {
    const legendRows: Record<string, unknown>[] = allCards.map((card, idx) => {
      const pos = card.positionLabel?.trim() || `ใบที่ ${idx + 1}`;
      const title = shortCardTitle(card.nameTh, card.nameEn);
      const orientText = orientationLabelText(card);
      const kw = (card.keywords ?? [])
        .map((k) => k.trim())
        .filter((k) => k.length > 0)
        .slice(0, 2)
        .join(", ");
      const kwSuffix = kw && allCards.length <= 5 ? ` — ${kw}` : "";
      return {
        type: "text",
        text: `${idx + 1}. ${pos}: ${title} (${orientText})${kwSuffix}`,
        size: "xxs",
        color: "#D9CFE8",
        wrap: true
      };
    });

    showcaseContents.push({
      type: "box",
      layout: "vertical",
      backgroundColor: "#0B0712",
      borderColor: "#2E2245",
      borderWidth: "1px",
      cornerRadius: "10px",
      paddingAll: "10px",
      spacing: "xs",
      contents: legendRows
    });
  }

  return {
    type: "box",
    layout: "vertical",
    spacing: "sm",
    contents: showcaseContents
  };
}

function buildSessionFeedbackFlexBox(params: {
  caption: string;
  actionName: "session_fb" | "followup_fb";
  sessionId: string;
  options: ReadonlyArray<{ label: string; displayText: string; value: "positive" | "neutral" | "negative" }>;
}): Record<string, unknown> {
  return {
    type: "box",
    layout: "vertical",
    backgroundColor: "#0B0712",
    borderColor: "#2E2245",
    borderWidth: "1px",
    cornerRadius: "10px",
    paddingAll: "10px",
    spacing: "sm",
    contents: [
      {
        type: "text",
        text: params.caption,
        size: "xxs",
        weight: "bold",
        color: "#ECD29E",
        wrap: true
      },
      {
        type: "box",
        layout: "horizontal",
        spacing: "xs",
        contents: params.options.map((opt) => ({
          type: "box",
          layout: "vertical",
          flex: 1,
          backgroundColor: "#1E1530",
          borderColor: "#433263",
          borderWidth: "1px",
          cornerRadius: "8px",
          paddingAll: "7px",
          action: {
            type: "postback",
            label: opt.label,
            data: `action=${params.actionName}&sid=${params.sessionId}&v=${opt.value}`,
            displayText: opt.displayText
          },
          contents: [
            {
              type: "text",
              text: opt.label,
              size: "xxs",
              weight: "bold",
              color: "#F5F0FA",
              align: "center"
            }
          ]
        }))
      }
    ]
  };
}

const PALM_LINE_DEFAULT_COLORS: Record<string, string> = {
  life: "#34D399",
  head: "#60A5FA",
  heart: "#F87171",
  fate: "#C084FC",
  sun: "#FB923C",
  mercury: "#F472B6"
};

const PALM_LINE_FALLBACK_PALETTE = [
  "#34D399",
  "#60A5FA",
  "#F87171",
  "#C084FC",
  "#FB923C",
  "#F472B6"
] as const;

function resolvePalmLineDotColor(line: SessionSummaryPalmLine, idx: number): string {
  const explicit = (line.color ?? "").trim();
  if (/^#[0-9a-fA-F]{6}$/.test(explicit)) return explicit;
  const idKey = (line.id ?? "").trim().toLowerCase();
  if (idKey && PALM_LINE_DEFAULT_COLORS[idKey]) {
    return PALM_LINE_DEFAULT_COLORS[idKey];
  }
  const name = line.nameTh;
  if (name.includes("ชีวิต")) return PALM_LINE_DEFAULT_COLORS.life;
  if (name.includes("สมอง")) return PALM_LINE_DEFAULT_COLORS.head;
  if (name.includes("หัวใจ")) return PALM_LINE_DEFAULT_COLORS.heart;
  if (name.includes("วาสนา")) return PALM_LINE_DEFAULT_COLORS.fate;
  if (name.includes("อาทิตย์")) return PALM_LINE_DEFAULT_COLORS.sun;
  if (name.includes("พุธ")) return PALM_LINE_DEFAULT_COLORS.mercury;
  return PALM_LINE_FALLBACK_PALETTE[idx % PALM_LINE_FALLBACK_PALETTE.length];
}

function stripLeadingThaiGreeting(text: string): string {
  const original = text.trim();
  if (!original) return "";
  let out = original
    .replace(/^สวัสดี(?:ค่ะ|ครับ|จ้า|นะ(?:คะ|ครับ)?)?(?:\s*คุณ[^\s,!.…-]{1,30}(?=[\s,!.…-]+))?[\s,!.…-]*/u, "")
    .replace(/^(?:(?:คำออย|หมอดูคำออย|เซีย|Mootiverse|มูติเวิร์ส)(?:นะคะ|นะครับ|ค่ะ|ครับ)|ยินดีต้อนรับ(?:ค่ะ|ครับ)?)[\s,!.…-]*/u, "")
    .trim();
  if (!out) return original;
  return out;
}

function truncateSmartText(text: string, maxChars: number): string {
  const clean = text.replace(/\s+/g, " ").trim();
  if (clean.length <= maxChars) return clean;
  const budget = Math.max(1, maxChars - 3);
  const slice = clean.slice(0, budget);
  const lastBreak = Math.max(
    slice.lastIndexOf(" "),
    slice.lastIndexOf("."),
    slice.lastIndexOf(","),
    slice.lastIndexOf("ๆ")
  );
  const cut =
    lastBreak >= Math.floor(budget * 0.6)
      ? slice.slice(0, lastBreak).trimEnd()
      : slice.trimEnd();
  return `${cut}...`;
}

function buildPalmLinesShowcase(
  palmLines: SessionSummaryPalmLine[]
): Record<string, unknown> {
  const cleanLines = palmLines
    .filter((l) => l.nameTh.trim().length > 0 && l.traitSummary.trim().length > 0)
    .slice(0, 6);
  const detectedLines = cleanLines.filter((l) => l.visible !== false);
  const faintLines = cleanLines.filter((l) => l.visible === false);
  const displayRows = detectedLines.length > 0 ? detectedLines : cleanLines;

  const compactRows: Record<string, unknown>[] = displayRows.map((line, idx) => ({
    type: "box",
    layout: "horizontal",
    alignItems: "center",
    spacing: "sm",
    contents: [
      {
        type: "box",
        layout: "vertical",
        flex: 0,
        width: "8px",
        height: "8px",
        cornerRadius: "99px",
        backgroundColor: resolvePalmLineDotColor(line, idx),
        contents: []
      },
      {
        type: "box",
        layout: "vertical",
        flex: 0,
        width: "68px",
        contents: [
          {
            type: "text",
            text: line.nameTh.trim(),
            size: "xxs",
            weight: "bold",
            color: "#ECD29E",
            maxLines: 1
          }
        ]
      },
      {
        type: "text",
        text: truncateSmartText(line.traitSummary, 55),
        flex: 1,
        size: "xxs",
        color: "#D9CFE8",
        wrap: true,
        maxLines: 1
      }
    ]
  }));

  const boxContents: Record<string, unknown>[] = [
    {
      type: "box",
      layout: "horizontal",
      alignItems: "center",
      contents: [
        {
          type: "text",
          text: "สรุปเส้นสำคัญบนฝ่ามือ",
          size: "xs",
          weight: "bold",
          color: "#ECD29E",
          flex: 1
        },
        {
          type: "text",
          text:
            detectedLines.length > 0
              ? `${detectedLines.length} เส้นที่ตรวจพบ`
              : `${cleanLines.length} เส้น`,
          size: "xxs",
          color: "#B0A2C6",
          align: "end",
          flex: 0
        }
      ]
    },
    {
      type: "box",
      layout: "vertical",
      backgroundColor: "#0B0712",
      borderColor: "#2E2245",
      borderWidth: "1px",
      cornerRadius: "10px",
      paddingAll: "10px",
      spacing: "sm",
      contents: compactRows
    }
  ];

  if (detectedLines.length > 0 && faintLines.length > 0) {
    boxContents.push({
      type: "text",
      text: `${faintLines.map((l) => l.nameTh.trim()).join(", ")} ไม่ปรากฏชัดบนภาพ (ปกติในหลายคน)`,
      size: "xxs",
      color: "#B0A2C6",
      wrap: true
    });
  }

  return {
    type: "box",
    layout: "vertical",
    spacing: "sm",
    contents: boxContents
  };
}

function buildImmediateSessionFeedbackBox(
  sessionId: string,
  readingType: string,
  hasPalmLines = true
): Record<string, unknown> {
  const isPalm = readingType === "palmistry";
  const isCompanion = readingType === "companion";
  const caption = isCompanion
    ? "การคุยกับอุ่นใจรอบนี้ช่วยให้ใจเบาขึ้นบ้างไหมคะ?"
    : isPalm
      ? hasPalmLines
        ? "ผลการวิเคราะห์ลายมือรอบนี้เป็นอย่างไรบ้างคะ?"
        : "การพูดคุยกับหมอดูคำออยรอบนี้เป็นอย่างไรบ้างคะ?"
      : "ผลการดูดวงรอบนี้เป็นอย่างไรบ้างคะ?";
  return buildSessionFeedbackFlexBox({
    caption,
    actionName: "session_fb",
    sessionId,
    options: isCompanion
      ? [
          {
            label: "ใจเบาขึ้น",
            displayText: "คุยกับอุ่นใจแล้วใจเบาขึ้นค่ะ",
            value: "positive"
          },
          { label: "พอใช้ได้", displayText: "พอใช้ได้ค่ะ", value: "neutral" },
          {
            label: "ยังไม่ค่อยช่วย",
            displayText: "ยังไม่ค่อยช่วยเท่าไรค่ะ",
            value: "negative"
          }
        ]
      : [
          {
            label: "ตรงมากๆ",
            displayText: isPalm
              ? hasPalmLines
                ? "วิเคราะห์ลายมือตรงมากๆ ค่ะ"
                : "คุยกับคำออยรอบนี้ดีมากๆ ค่ะ"
              : "เปิดไพ่ตรงมากๆ ค่ะ",
            value: "positive"
          },
          { label: "พอใช้ได้", displayText: "พอใช้ได้ค่ะ", value: "neutral" },
          { label: "ยังไม่ตรง", displayText: "ยังไม่ค่อยตรงค่ะ", value: "negative" }
        ]
  });
}

function buildFollowUpFeedbackBox(
  sessionId: string,
  readingType: string = "tarot"
): Record<string, unknown> {
  return buildSessionFeedbackFlexBox({
    caption:
      readingType === "palmistry"
        ? "จากรอบสแกนลายมือไว้ เป็นอย่างไรบ้างคะ?"
        : "จากรอบดูดวงครั้งล่าสุด เป็นอย่างไรบ้างคะ?",
    actionName: "followup_fb",
    sessionId,
    options: [
      { label: "ตรงตามคำทำนาย", displayText: "ตรงตามคำทำนายเลย", value: "positive" },
      { label: "กำลังรอดูผล", displayText: "กำลังรอดูผล", value: "neutral" },
      { label: "ยังไม่ตรง", displayText: "ยังไม่ค่อยตรง", value: "negative" }
    ]
  });
}

export function buildSessionSummaryFlexMessage(
  input: SessionSummaryFlexInput
): LineFlexMessage {
  const readingType = input.readingType ?? "tarot";
  const isPalmistry = readingType === "palmistry";
  const isCompanion = readingType === "companion";
  const tellerName =
    (input.tellerName ?? "").trim() ||
    (isCompanion
      ? "อุ่นใจ (Ounjai)"
      : isPalmistry
        ? "หมอดูคำออย"
        : "เซีย (Seer)");
  const tellerAvatarPath =
    input.tellerAvatarPath ??
    (isCompanion
      ? DEFAULT_OUNJAI_PORTRAIT_PATH
      : isPalmistry
        ? DEFAULT_KHAMOI_PORTRAIT_PATH
        : DEFAULT_SEER_PORTRAIT_PATH);
  const allCards = input.cards ?? [];
  const palmLines = (input.palmLines ?? []).filter(
    (l) => l.nameTh.trim().length > 0 && l.traitSummary.trim().length > 0
  );
  const hasPalmLines = palmLines.length > 0;
  const rawSummary =
    input.summary.trim() ||
    (isCompanion
      ? "บันทึกกำลังใจจากการคุยกับอุ่นใจเรียบร้อยแล้วนะคะ พักใจเมื่อไรแวะมาคุยได้เสมอค่ะ"
      : isPalmistry
        ? hasPalmLines
          ? `บันทึกผลการวิเคราะห์ลายมือกับ${tellerName}เรียบร้อยแล้วนะคะ`
          : `บันทึกบทสนทนาจากการคุยกับ${tellerName}เรียบร้อยแล้วนะคะ`
        : `บันทึกผลคำทำนายจากการคุยกับ${tellerName}เรียบร้อยแล้วนะคะ`);
  const cleanSummary = truncateSmartText(stripLeadingThaiGreeting(rawSummary), 380);
  const cleanCaution = isCompanion ? "" : (input.caution ?? "").trim();
  const cleanAdvice = (input.advice ?? "").trim();
  const cleanHeadline =
    (input.headline ?? "").trim() ||
    (isCompanion
      ? "บันทึกกำลังใจจากอุ่นใจ"
      : isPalmistry
        ? hasPalmLines
          ? `สรุปผลสแกนลายมือจาก${tellerName}`
          : `สรุปการสนทนากับ${tellerName}`
        : `สรุปคำทำนายจาก${tellerName}`);
  const cleanSpreadName = (input.spreadName ?? "").trim();
  const cleanSessionId = (input.sessionId ?? "").trim();
  const assetBaseUrl = resolveAssetBaseUrl(input.assetBaseUrl);

  const avatarBox = buildPanAvatarBox(assetBaseUrl, "44px", tellerAvatarPath);
  const headerTextContents: Record<string, unknown>[] = [
    {
      type: "text",
      text: cleanHeadline.slice(0, 120),
      size: "md",
      weight: "bold",
      color: "#F5F0FA",
      wrap: true
    }
  ];
  if (cleanSpreadName) {
    headerTextContents.push({
      type: "text",
      text: cleanSpreadName,
      size: "xxs",
      color: "#D4AF6A",
      wrap: true,
      margin: "xs"
    });
  }

  const headerRowContents: Record<string, unknown>[] = [];
  if (avatarBox) {
    headerRowContents.push(avatarBox);
  }
  headerRowContents.push({
    type: "box",
    layout: "vertical",
    flex: 1,
    justifyContent: "center",
    contents: headerTextContents
  });

  const bodyContents: Record<string, unknown>[] = [];

  if (isPalmistry && hasPalmLines) {
    bodyContents.push(buildPalmLinesShowcase(palmLines));
    bodyContents.push({
      type: "separator",
      color: "#2E2245"
    });
  } else if (!isPalmistry && !isCompanion && allCards.length > 0) {
    bodyContents.push(buildCardsShowcase(allCards, assetBaseUrl));
    bodyContents.push({
      type: "separator",
      color: "#2E2245"
    });
  }

  bodyContents.push(
    {
      type: "box",
      layout: "vertical",
      spacing: "xs",
      contents: [
        {
          type: "text",
          text: isCompanion
            ? "สิ่งที่ได้คลี่คลายวันนี้"
            : isPalmistry
              ? hasPalmLines
                ? "ภาพรวมลายมือ"
                : "สรุปการสนทนา"
              : "ภาพรวมคำทำนาย",
          size: "xs",
          weight: "bold",
          color: isCompanion ? "#6EC29C" : "#D4AF6A"
        },
        {
          type: "text",
          text: cleanSummary,
          size: "sm",
          color: "#F5F0FA",
          wrap: true,
          lineSpacing: "6px"
        }
      ]
    }
  );

  if (cleanCaution) {
    bodyContents.push({
      type: "box",
      layout: "vertical",
      backgroundColor: "#261B0A",
      borderColor: "#F59E0B",
      borderWidth: "1px",
      cornerRadius: "12px",
      paddingAll: "12px",
      spacing: "xs",
      contents: [
        {
          type: "text",
          text: "สิ่งที่ควรระวังช่วงนี้",
          size: "xxs",
          weight: "bold",
          color: "#F59E0B"
        },
        {
          type: "text",
          text: truncateSmartText(cleanCaution, 220),
          size: "xs",
          color: "#FDE68A",
          wrap: true,
          lineSpacing: "5px"
        }
      ]
    });
  }

  if (cleanAdvice) {
    bodyContents.push({
      type: "box",
      layout: "vertical",
      backgroundColor: "#1E1530",
      borderColor: "#433263",
      borderWidth: "1px",
      cornerRadius: "12px",
      paddingAll: "12px",
      spacing: "xs",
      contents: [
        {
          type: "text",
          text: isCompanion
            ? "ก้าวเล็กๆ & กำลังใจจากอุ่นใจ"
            : `คำแนะนำจาก${tellerName}`,
          size: "xxs",
          weight: "bold",
          color: isCompanion ? "#6EC29C" : "#ECD29E"
        },
        {
          type: "text",
          text: cleanAdvice.slice(0, 600),
          size: "xs",
          color: "#F5F0FA",
          wrap: true,
          lineSpacing: "5px"
        }
      ]
    });
  }

  if (cleanSessionId) {
    bodyContents.push(
      buildImmediateSessionFeedbackBox(cleanSessionId, readingType, hasPalmLines)
    );
  }

  bodyContents.push({
    type: "text",
    text: isCompanion
      ? "เพื่อนรับฟัง AI เบื้องต้น ไม่ใช่แพทย์หรือนักจิตวิทยา · หากต้องการความช่วยเหลือเร่งด่วน โทรสายด่วนสุขภาพจิต 1323 (ฟรี 24 ชม.)"
      : isPalmistry
        ? hasPalmLines
          ? "เส้นลายมือสามารถเปลี่ยนแปลงตามการกระทำและช่วงวัย แนะนำกลับมาสแกนทบทวนเมื่อมีการเปลี่ยนแปลงสำคัญในชีวิตนะคะ"
          : "หากพร้อมสแกนฝ่ามือเพื่อดูลายมือ 6 เส้นสำคัญ สามารถกดเข้าห้องสแกนดูลายมือด้านล่างได้ตลอดนะคะ"
        : "ตามหลักทาโร่ แนะนำเว้นช่วง 5–7 วัน หรือรอให้เรื่องนี้มีความคืบหน้าก่อนค่อยเปิดไพ่ถามเรื่องเดิมซ้ำ เพื่อให้หน้าไพ่ชัดเจนไม่สับสนค่ะ",
    size: "xxs",
    color: "#B0A2C6",
    wrap: true
  });

  const baseUrl = input.liffUrl.trim();
  const separator = baseUrl.includes("?") ? "&" : "?";
  const historyUrl = baseUrl ? `${baseUrl}${separator}tab=history` : "";
  const resolvedPalmImageUrl = isPalmistry
    ? resolvePublicAssetUrl(input.palmImageUrl, input.assetBaseUrl)
    : null;

  const contents: Record<string, unknown> = {
    type: "bubble",
    size: "mega",
    styles: {
      header: { backgroundColor: isCompanion ? "#0E221D" : "#0B0712" },
      body: { backgroundColor: "#140E20" },
      footer: { backgroundColor: "#0B0712" }
    },
    ...(isPalmistry && resolvedPalmImageUrl
      ? {
          hero: {
            type: "image",
            url: resolvedPalmImageUrl,
            size: "full",
            aspectRatio: "4:3",
            aspectMode: "fit",
            backgroundColor: "#0B0712",
            ...(historyUrl
              ? {
                  action: {
                    type: "uri",
                    label: "ดูรายละเอียด",
                    uri: historyUrl
                  }
                }
              : {})
          }
        }
      : {}),
    header: {
      type: "box",
      layout: "horizontal",
      spacing: "md",
      paddingAll: "16px",
      alignItems: "center",
      contents: headerRowContents
    },
    body: {
      type: "box",
      layout: "vertical",
      paddingAll: "16px",
      spacing: "md",
      contents: bodyContents
    }
  };

  if (isCompanion) {
    const companionFooterContents: Record<string, unknown>[] = [
      {
        type: "button",
        style: "primary",
        color: "#6EC29C",
        height: "sm",
        action: {
          type: "message",
          label: "คุยต่อกับอุ่นใจ",
          text: "เปิดมุมพักใจ"
        }
      }
    ];
    if (baseUrl) {
      companionFooterContents.push({
        type: "box",
        layout: "vertical",
        backgroundColor: "#140E20",
        borderColor: "#6EC29C",
        borderWidth: "1px",
        cornerRadius: "8px",
        paddingAll: "10px",
        action: {
          type: "uri",
          label: "โทรคุยกับอุ่นใจ",
          uri: `${baseUrl}${separator}teller=ounjai`
        },
        contents: [
          {
            type: "text",
            text: "โทรคุยกับอุ่นใจอีกครั้ง",
            size: "xs",
            weight: "bold",
            color: "#6EC29C",
            align: "center"
          }
        ]
      });
    }
    companionFooterContents.push({
      type: "box",
      layout: "vertical",
      backgroundColor: "#140E20",
      borderColor: "#2E2245",
      borderWidth: "1px",
      cornerRadius: "8px",
      paddingAll: "9px",
      action: {
        type: "uri",
        label: "โทร 1323",
        uri: THAI_CRISIS_RESOURCES.hotline1323.telUri
      },
      contents: [
        {
          type: "text",
          text: "สายด่วนสุขภาพจิต 1323 (โทรฟรี 24 ชม.)",
          size: "xxs",
          weight: "bold",
          color: "#B8A3E3",
          align: "center"
        }
      ]
    });
    contents.footer = {
      type: "box",
      layout: "vertical",
      paddingAll: "14px",
      spacing: "sm",
      contents: companionFooterContents
    };
  } else if (baseUrl) {
    const repeatUrl = isPalmistry ? `${baseUrl}${separator}teller=pan&mode=palm` : baseUrl;
    const repeatLabel = isPalmistry
      ? hasPalmLines
        ? "สแกนดูลายมืออีกครั้ง"
        : "เข้าห้องสแกนดูลายมือ"
      : "เปิดไพ่รอบใหม่";
    contents.footer = {
      type: "box",
      layout: "vertical",
      paddingAll: "14px",
      spacing: "sm",
      contents: [
        {
          type: "button",
          style: "primary",
          color: "#C69C53",
          height: "sm",
          action: {
            type: "uri",
            label: "สมุดบันทึกดวง / แชร์",
            uri: historyUrl
          }
        },
        {
          type: "box",
          layout: "vertical",
          backgroundColor: "#140E20",
          borderColor: "#433263",
          borderWidth: "1px",
          cornerRadius: "8px",
          paddingAll: "10px",
          action: {
            type: "uri",
            label: repeatLabel,
            uri: repeatUrl
          },
          contents: [
            {
              type: "text",
              text: repeatLabel,
              size: "xs",
              weight: "bold",
              color: "#ECD29E",
              align: "center"
            }
          ]
        }
      ]
    };
  }

  return {
    type: "flex",
    altText: (isCompanion
      ? `บันทึกกำลังใจจากอุ่นใจ: ${cleanHeadline} — ${cleanSummary}`
      : `สรุป${isPalmistry ? (hasPalmLines ? "ผลสแกนลายมือ" : "การสนทนา") : "คำทำนาย"}จาก${tellerName}: ${cleanHeadline} — ${cleanSummary}`
    ).slice(0, 380),
    sender: isCompanion
      ? buildOunjaiLineSender(input.assetBaseUrl)
      : buildMootiverseLineSender(input.assetBaseUrl),
    contents
  };
}

function buildOunjaiFlexHeader(
  title: string,
  subtitle: string,
  assetBaseUrl?: string
): Record<string, unknown> {
  const base = resolveAssetBaseUrl(assetBaseUrl) || FALLBACK_PUBLIC_APP_URL;
  const avatarBox = buildPanAvatarBox(
    base,
    "44px",
    DEFAULT_OUNJAI_PORTRAIT_PATH,
    "#6EC29C"
  );
  const rowContents: Record<string, unknown>[] = [];
  if (avatarBox) {
    rowContents.push(avatarBox);
  }
  rowContents.push({
    type: "box",
    layout: "vertical",
    flex: 1,
    justifyContent: "center",
    contents: [
      {
        type: "text",
        text: "อุ่นใจ · มุมพักใจ",
        size: "xxs",
        weight: "bold",
        color: "#6EC29C",
        wrap: true
      },
      {
        type: "text",
        text: title.trim() || "มุมพักใจ · อุ่นใจ",
        size: "md",
        weight: "bold",
        color: "#F5F0FA",
        wrap: true,
        margin: "xs"
      },
      {
        type: "text",
        text: subtitle.trim() || "รับฟังไม่ตัดสิน · ไม่มีการดูดวง",
        size: "xxs",
        color: "#A7D7C5",
        wrap: true,
        margin: "xs"
      }
    ]
  });

  return {
    type: "box",
    layout: "horizontal",
    spacing: "md",
    paddingAll: "16px",
    alignItems: "center",
    contents: rowContents
  };
}

function buildMootiverseFlexHeader(
  title: string,
  subtitle: string,
  assetBaseUrl: string
): Record<string, unknown> {
  const avatarBox = buildPanAvatarBox(assetBaseUrl, "44px", DEFAULT_MOOTIVERSE_MARK_PATH);
  const rowContents: Record<string, unknown>[] = [];
  if (avatarBox) {
    rowContents.push(avatarBox);
  }
  rowContents.push({
    type: "box",
    layout: "vertical",
    flex: 1,
    justifyContent: "center",
    contents: [
      {
        type: "text",
        text: "Mootiverse · มูติเวิร์ส",
        size: "xxs",
        weight: "bold",
        color: "#D4AF6A",
        wrap: true
      },
      {
        type: "text",
        text: title,
        size: "md",
        weight: "bold",
        color: "#F5F0FA",
        wrap: true,
        margin: "xs"
      },
      {
        type: "text",
        text: subtitle,
        size: "xxs",
        color: "#B0A2C6",
        wrap: true,
        margin: "xs"
      }
    ]
  });

  return {
    type: "box",
    layout: "horizontal",
    spacing: "md",
    paddingAll: "16px",
    alignItems: "center",
    contents: rowContents
  };
}

function buildPersonalizedCautionBox(
  caution: PersonalizedDailyCaution
): Record<string, unknown> {
  const contents: Record<string, unknown>[] = [
    {
      type: "text",
      text: caution.title,
      size: "xs",
      weight: "bold",
      color: "#FBBF24",
      wrap: true
    },
    {
      type: "text",
      text: caution.caution,
      size: "xs",
      color: "#FEF3C7",
      wrap: true,
      lineSpacing: "5px"
    },
    {
      type: "separator",
      color: "#5B3B12"
    },
    {
      type: "text",
      text: `แนวทางรับมือ: ${caution.actionTip}`,
      size: "xxs",
      color: "#ECD29E",
      wrap: true,
      lineSpacing: "4px"
    }
  ];

  if (caution.sourceTags.length > 0) {
    contents.push({
      type: "text",
      text: `วิเคราะห์จาก: ${caution.sourceTags.join(" · ")}`,
      size: "xxs",
      color: "#B0A2C6",
      wrap: true
    });
  }

  return {
    type: "box",
    layout: "vertical",
    backgroundColor: "#241709",
    borderColor: "#D97706",
    borderWidth: "1px",
    cornerRadius: "14px",
    paddingAll: "14px",
    spacing: "sm",
    contents
  };
}

function buildMorningToggleFooterBox(
  dailyHoroscopeEnabled: boolean,
  isFinalBeforePause?: boolean
): Record<string, unknown>[] {
  if (dailyHoroscopeEnabled) {
    const boxes: Record<string, unknown>[] = [];
    if (isFinalBeforePause) {
      boxes.push({
        type: "box",
        layout: "vertical",
        backgroundColor: "#1A112A",
        borderColor: "#433263",
        borderWidth: "1px",
        cornerRadius: "8px",
        paddingAll: "10px",
        contents: [
          {
            type: "text",
            text: "หากวันนี้ยังไม่ได้เปิดไพ่ ระบบจะพักส่งตอนเช้าให้อัตโนมัติตั้งแต่พรุ่งนี้เพื่อไม่รบกวนนะคะ อยากดูเมื่อไรแตะเมนู \"ดวงประจำวัน\" หรือพิมพ์ \"ดวงวันนี้\" (หรือพิมพ์ \"เปิดดวงเช้า\" เพื่อรับทุกเช้าอีกครั้ง) ได้เสมอค่ะ",
            size: "xxs",
            color: "#D9CFE8",
            wrap: true,
            lineSpacing: "4px"
          }
        ]
      });
    }
    boxes.push({
      type: "box",
      layout: "vertical",
      paddingTop: "6px",
      paddingBottom: "2px",
      action: {
        type: "message",
        label: "พักรับดวงเช้า",
        text: "ปิดดวงเช้า"
      },
      contents: [
        {
          type: "text",
          text: "พักรับดวงเช้า",
          size: "xxs",
          color: "#8E80A8",
          align: "center"
        }
      ]
    });
    return boxes;
  }

  return [
    {
      type: "box",
      layout: "vertical",
      backgroundColor: "#140E20",
      borderColor: "#433263",
      borderWidth: "1px",
      cornerRadius: "8px",
      paddingAll: "10px",
      action: {
        type: "message",
        label: "เปิดรับดวง & คำเตือนทุกเช้า 07:30",
        text: "เปิดดวงเช้า"
      },
      contents: [
        {
          type: "text",
          text: "เปิดรับดวง & คำเตือนทุกเช้า 07:30",
          size: "xs",
          weight: "bold",
          color: "#ECD29E",
          align: "center"
        }
      ]
    }
  ];
}

function formatDailySubtitle(
  formattedDateTh: string,
  nickname?: string | null,
  zodiacTh?: string | null
): string {
  const parts = [formattedDateTh];
  const cleanNick = nickname?.trim();
  const cleanZodiac = zodiacTh?.trim();
  if (cleanNick) parts.push(`คุณ${cleanNick}`);
  if (cleanZodiac) parts.push(cleanZodiac);
  return parts.join(" · ");
}

export interface DailyHoroscopePickFlexInput {
  dateInfo: BangkokDateInfo;
  personalCaution: PersonalizedDailyCaution;
  luckyColors?: ThaiLuckyShirtColors;
  luckyColorsTitle?: string;
  isPersonalizedColors?: boolean;
  nickname?: string | null;
  zodiacTh?: string | null;
  dailyHoroscopeEnabled: boolean;
  isFinalBeforePause?: boolean;
  assetBaseUrl?: string;
}

export function buildDailyHoroscopePickFlexMessage(
  input: DailyHoroscopePickFlexInput
): LineFlexMessage {
  const { dateInfo, personalCaution } = input;
  const assetBaseUrl = resolveAssetBaseUrl(input.assetBaseUrl);

  const slotBoxes: Record<string, unknown>[] = ([1, 2, 3] as const).map((slot) => {
    const slotContents: Record<string, unknown>[] = [];
    if (assetBaseUrl) {
      slotContents.push({
        type: "box",
        layout: "vertical",
        cornerRadius: "6px",
        backgroundColor: "#140E20",
        contents: [
          {
            type: "image",
            url: `${assetBaseUrl}/tarot/card_back.jpg`,
            size: "full",
            aspectRatio: "2:3",
            aspectMode: "cover"
          }
        ]
      });
    }
    slotContents.push({
      type: "text",
      text: `ใบที่ ${slot}`,
      size: "xxs",
      weight: "bold",
      color: "#ECD29E",
      align: "center"
    });

    return {
      type: "box",
      layout: "vertical",
      flex: 1,
      backgroundColor: "#0B0712",
      borderColor: "#C69C53",
      borderWidth: "1px",
      cornerRadius: "10px",
      paddingAll: "6px",
      spacing: "xs",
      action: {
        type: "postback",
        label: `เปิดไพ่ใบที่ ${slot}`,
        data: `action=daily_pick&slot=${slot}&date=${dateInfo.dateIso}`,
        displayText: `เปิดไพ่ประจำวัน ใบที่ ${slot}`
      },
      contents: slotContents
    };
  });

  return {
    type: "flex",
    altText: `${personalCaution.title}: ${personalCaution.caution} · แตะเลือกไพ่ประจำวัน 1 ใบ`.slice(
      0,
      380
    ),
    contents: {
      type: "bubble",
      size: "mega",
      styles: {
        header: { backgroundColor: "#0B0712" },
        body: { backgroundColor: "#140E20" },
        footer: { backgroundColor: "#0B0712" }
      },
      header: buildMootiverseFlexHeader(
        "ดวงประจำวัน & ข้อควรระวัง",
        formatDailySubtitle(dateInfo.formattedDateTh, input.nickname, input.zodiacTh),
        assetBaseUrl
      ),
      body: {
        type: "box",
        layout: "vertical",
        paddingAll: "18px",
        spacing: "lg",
        contents: [
          {
            type: "box",
            layout: "vertical",
            backgroundColor: "#1E1530",
            borderColor: "#433263",
            borderWidth: "1px",
            cornerRadius: "14px",
            paddingAll: "14px",
            spacing: "sm",
            contents: [
              {
                type: "text",
                text: "ตั้งจิตเลือกไพ่ประจำวัน 1 ใบ",
                size: "sm",
                weight: "bold",
                color: "#F3D999"
              },
              {
                type: "text",
                text: "ตั้งจิตแล้วแตะเลือกไพ่ที่ดึงดูดใจมากที่สุด · วันละ 1 ใบ",
                size: "xxs",
                color: "#D9CFE8",
                wrap: true
              },
              {
                type: "box",
                layout: "horizontal",
                spacing: "sm",
                margin: "xs",
                contents: slotBoxes
              }
            ]
          },
          buildPersonalizedCautionBox(personalCaution)
        ]
      },
      footer: {
        type: "box",
        layout: "vertical",
        paddingAll: "14px",
        spacing: "sm",
        contents: buildMorningToggleFooterBox(
          input.dailyHoroscopeEnabled,
          input.isFinalBeforePause
        )
      }
    }
  };
}

export interface DailyHoroscopeFlexInput {
  horoscope: DailyHoroscopePayload;
  nickname?: string | null;
  zodiacTh?: string | null;
  dailyHoroscopeEnabled: boolean;
  latestPalmDaysAgo?: number | null;
  liffUrl: string;
  assetBaseUrl?: string;
  alreadyDrawnNote?: boolean;
}

export function buildDailyHoroscopeFlexMessage(
  input: DailyHoroscopeFlexInput
): LineFlexMessage {
  const { horoscope } = input;
  const assetBaseUrl = resolveAssetBaseUrl(input.assetBaseUrl);
  const baseUrl = input.liffUrl.trim();
  const isReversed = horoscope.orientation === "reversed";
  const cardName = shortCardTitle(horoscope.nameTh, horoscope.nameEn);
  const microLabel = horoscope.chosenSlot
    ? `ไพ่ประจำวัน · ใบที่ ${horoscope.chosenSlot}`
    : "ไพ่ประจำวัน";

  const cardSpotlightRow: Record<string, unknown>[] = [];
  if (assetBaseUrl && horoscope.imageFilename) {
    cardSpotlightRow.push({
      type: "box",
      layout: "vertical",
      flex: 0,
      width: "76px",
      cornerRadius: "8px",
      borderWidth: "1px",
      borderColor: "#C69C53",
      backgroundColor: "#0B0712",
      contents: [
        {
          type: "image",
          url: `${assetBaseUrl}/tarot/${encodeURIComponent(horoscope.imageFilename)}`,
          size: "full",
          aspectRatio: "2:3",
          aspectMode: "cover"
        }
      ]
    });
  }

  const spotlightMetaContents: Record<string, unknown>[] = [
    {
      type: "text",
      text: microLabel,
      size: "xxs",
      color: "#B0A2C6"
    },
    {
      type: "text",
      text: cardName,
      size: "md",
      weight: "bold",
      color: "#F3D999",
      wrap: true
    }
  ];

  if (horoscope.nameEn?.trim()) {
    spotlightMetaContents.push({
      type: "text",
      text: horoscope.nameEn.trim(),
      size: "xxs",
      color: "#9F92B8",
      wrap: true
    });
  }

  spotlightMetaContents.push({
    type: "box",
    layout: "horizontal",
    margin: "xs",
    contents: [
      {
        type: "box",
        layout: "vertical",
        flex: 0,
        backgroundColor: isReversed ? "#2D1721" : "#132B24",
        cornerRadius: "99px",
        paddingTop: "2px",
        paddingBottom: "2px",
        paddingStart: "10px",
        paddingEnd: "10px",
        contents: [
          {
            type: "text",
            text: horoscope.orientationLabel,
            size: "xxs",
            weight: "bold",
            color: isReversed ? "#E07A85" : "#6EC29C"
          }
        ]
      },
      { type: "filler" }
    ]
  });

  cardSpotlightRow.push({
    type: "box",
    layout: "vertical",
    flex: 1,
    justifyContent: "center",
    spacing: "xs",
    contents: spotlightMetaContents
  });

  const tarotCardBoxContents: Record<string, unknown>[] = [];
  if (input.alreadyDrawnNote) {
    tarotCardBoxContents.push({
      type: "box",
      layout: "vertical",
      backgroundColor: "#140E20",
      borderColor: "#2E2245",
      borderWidth: "1px",
      cornerRadius: "10px",
      paddingTop: "5px",
      paddingBottom: "5px",
      paddingStart: "12px",
      paddingEnd: "12px",
      contents: [
        {
          type: "text",
          text: "เปิดไพ่วันนี้แล้ว · ยึดใบแรกของวัน",
          size: "xxs",
          color: "#B8A3E3",
          align: "center",
          wrap: true
        }
      ]
    });
  }

  const palmGuidanceText =
    input.latestPalmDaysAgo === null || input.latestPalmDaysAgo === undefined
      ? "ยังไม่เคยสแกนลายมือกับคำออย · ลองเช็ก 6 เส้นหลักในห้องดูดวงได้ทุกเมื่อ"
      : input.latestPalmDaysAgo >= 30
        ? `ห่างจากการสแกนลายมือล่าสุด ${input.latestPalmDaysAgo} วันแล้ว · อัปเดตเส้นลายมือใหม่กับคำออยได้`
        : "ไพ่ประจำวันรีเซ็ตใหม่ทุกเช้า · เลือกคุยเจาะลึกกับเซียหรือคำออยด้านล่าง";

  tarotCardBoxContents.push(
    {
      type: "box",
      layout: "horizontal",
      spacing: "md",
      alignItems: "center",
      contents: cardSpotlightRow
    },
    {
      type: "text",
      text: horoscope.dailyMessage,
      size: "sm",
      color: "#F5F0FA",
      wrap: true,
      lineSpacing: "6px"
    },
    ...(horoscope.dailyCaution
      ? [
          {
            type: "box",
            layout: "vertical",
            backgroundColor: "#241709",
            borderColor: "#D97706",
            borderWidth: "1px",
            cornerRadius: "10px",
            paddingAll: "10px",
            spacing: "xs",
            contents: [
              {
                type: "text",
                text: "ข้อควรระวังวันนี้",
                size: "xxs",
                weight: "bold",
                color: "#FBBF24"
              },
              {
                type: "text",
                text: horoscope.dailyCaution,
                size: "xs",
                color: "#FEF3C7",
                wrap: true,
                lineSpacing: "5px"
              }
            ]
          }
        ]
      : []),
    {
      type: "separator",
      color: "#2E2245"
    },
    {
      type: "box",
      layout: "vertical",
      spacing: "xs",
      contents: [
        {
          type: "text",
          text: "แนวทางเสริมดวงวันนี้",
          size: "xxs",
          weight: "bold",
          color: "#ECD29E"
        },
        {
          type: "text",
          text: horoscope.luckyTip,
          size: "xs",
          color: "#E5DDF2",
          wrap: true,
          lineSpacing: "5px"
        }
      ]
    }
  );

  const footerContents: Record<string, unknown>[] = [];
  if (baseUrl) {
    const sep = baseUrl.includes("?") ? "&" : "?";
    footerContents.push(
      {
        type: "box",
        layout: "horizontal",
        spacing: "sm",
        contents: [
          {
            type: "box",
            layout: "vertical",
            flex: 1,
            backgroundColor: "#C69C53",
            cornerRadius: "8px",
            paddingAll: "10px",
            action: {
              type: "uri",
              label: "เปิดไพ่ · เซีย",
              uri: `${baseUrl}${sep}teller=seer`
            },
            contents: [
              {
                type: "text",
                text: "เปิดไพ่ · เซีย",
                size: "xs",
                weight: "bold",
                color: "#0B0712",
                align: "center"
              }
            ]
          },
          {
            type: "box",
            layout: "vertical",
            flex: 1,
            backgroundColor: "#231838",
            borderColor: "#C69C53",
            borderWidth: "1px",
            cornerRadius: "8px",
            paddingAll: "10px",
            action: {
              type: "uri",
              label: "ดูลายมือ · คำออย",
              uri: `${baseUrl}${sep}teller=pan`
            },
            contents: [
              {
                type: "text",
                text: "ดูลายมือ · คำออย",
                size: "xs",
                weight: "bold",
                color: "#ECD29E",
                align: "center"
              }
            ]
          }
        ]
      },
      {
        type: "box",
        layout: "vertical",
        backgroundColor: "#140E20",
        borderColor: "#433263",
        borderWidth: "1px",
        cornerRadius: "8px",
        paddingAll: "10px",
        action: {
          type: "uri",
          label: "บันทึก / แชร์ภาพวันนี้",
          uri: `${baseUrl}${sep}tab=history&share=daily`
        },
        contents: [
          {
            type: "text",
            text: "บันทึก / แชร์ภาพดวงวันนี้",
            size: "xs",
            weight: "bold",
            color: "#ECD29E",
            align: "center"
          }
        ]
      }
    );
  }

  footerContents.push(...buildMorningToggleFooterBox(input.dailyHoroscopeEnabled));

  const cautionSummary = horoscope.dailyCaution?.trim();
  const altTextRaw = cautionSummary
    ? `ดวงประจำวัน ${horoscope.formattedDateTh}: ไพ่ ${cardName} | ระวัง: ${cautionSummary}`
    : `ดวงประจำวัน ${horoscope.formattedDateTh}: ไพ่ ${cardName}`;

  return {
    type: "flex",
    altText: altTextRaw.slice(0, 380),
    contents: {
      type: "bubble",
      size: "mega",
      styles: {
        header: { backgroundColor: "#0B0712" },
        body: { backgroundColor: "#140E20" },
        footer: { backgroundColor: "#0B0712" }
      },
      header: buildMootiverseFlexHeader(
        "ดวงประจำวัน & ข้อควรระวัง",
        formatDailySubtitle(horoscope.formattedDateTh, input.nickname, input.zodiacTh),
        assetBaseUrl
      ),
      body: {
        type: "box",
        layout: "vertical",
        paddingAll: "18px",
        spacing: "lg",
        contents: [
          {
            type: "box",
            layout: "vertical",
            backgroundColor: "#1E1530",
            borderColor: "#433263",
            borderWidth: "1px",
            cornerRadius: "14px",
            paddingAll: "16px",
            spacing: "md",
            contents: tarotCardBoxContents
          },
          {
            type: "text",
            text: palmGuidanceText,
            size: "xxs",
            color: "#9F92B8",
            wrap: true,
            lineSpacing: "4px"
          }
        ]
      },
      footer: {
        type: "box",
        layout: "vertical",
        paddingAll: "14px",
        spacing: "sm",
        contents: footerContents
      }
    }
  };
}

export interface FollowUpFlexInput {
  sessionId?: string | null;
  messageText: string;
  cardSummaryLabel?: string | null;
  readingType?: string;
  liffUrl: string;
  assetBaseUrl?: string;
}

export function buildFollowUpFlexMessage(
  input: FollowUpFlexInput
): LineFlexMessage {
  const assetBaseUrl = resolveAssetBaseUrl(input.assetBaseUrl);
  const baseUrl = input.liffUrl.trim();
  const cleanMsg = input.messageText.trim();
  const cleanCardLabel = input.cardSummaryLabel?.trim();
  const cleanSessionId = input.sessionId?.trim();
  const readingType = input.readingType ?? "tarot";

  const bodyContents: Record<string, unknown>[] = [];
  if (cleanCardLabel) {
    bodyContents.push({
      type: "box",
      layout: "vertical",
      backgroundColor: "#1E1530",
      borderColor: "#2E2245",
      borderWidth: "1px",
      cornerRadius: "10px",
      paddingAll: "10px",
      contents: [
        {
          type: "text",
          text: cleanCardLabel,
          size: "xxs",
          color: "#ECD29E",
          wrap: true
        }
      ]
    });
  }

  bodyContents.push({
    type: "text",
    text: cleanMsg,
    size: "sm",
    color: "#F5F0FA",
    wrap: true,
    lineSpacing: "6px"
  });

  if (cleanSessionId) {
    bodyContents.push(buildFollowUpFeedbackBox(cleanSessionId, readingType));
  }

  bodyContents.push({
    type: "text",
    text: "พิมพ์เล่าความคืบหน้าในแชตนี้ได้เลยนะคะ",
    size: "xxs",
    color: "#B0A2C6",
    wrap: true
  });

  const footerContents: Record<string, unknown>[] = [];
  if (baseUrl) {
    footerContents.push({
      type: "button",
      style: "primary",
      color: "#C69C53",
      height: "sm",
      action: {
        type: "uri",
        label: "เข้าห้องดูดวง Mootiverse",
        uri: baseUrl
      }
    });
  }

  footerContents.push({
    type: "box",
    layout: "vertical",
    backgroundColor: "#140E20",
    borderColor: "#2E2245",
    borderWidth: "1px",
    cornerRadius: "8px",
    paddingAll: "9px",
    action: {
      type: "message",
      label: "ปิดแจ้งเตือนทักทาย",
      text: "ปิดแจ้งเตือน"
    },
    contents: [
      {
        type: "text",
        text: "ปิดแจ้งเตือนทักทาย",
        size: "xs",
        color: "#B0A2C6",
        align: "center"
      }
    ]
  });

  return {
    type: "flex",
    altText: `Mootiverse แวะมาถามไถ่: ${cleanMsg}`.slice(0, 380),
    contents: {
      type: "bubble",
      size: "mega",
      styles: {
        header: { backgroundColor: "#0B0712" },
        body: { backgroundColor: "#140E20" },
        footer: { backgroundColor: "#0B0712" }
      },
      header: buildMootiverseFlexHeader(
        "Mootiverse แวะมาถามไถ่นะคะ",
        readingType === "palmistry"
          ? "จากรอบสแกนลายมือเมื่อไม่กี่วันก่อน"
          : "จากรอบดูดวงเมื่อไม่กี่วันก่อน",
        assetBaseUrl
      ),
      body: {
        type: "box",
        layout: "vertical",
        paddingAll: "16px",
        spacing: "md",
        contents: bodyContents
      },
      footer: {
        type: "box",
        layout: "vertical",
        paddingAll: "14px",
        spacing: "sm",
        contents: footerContents
      }
    }
  };
}

export interface BirthdayFlexInput {
  nickname?: string | null;
  zodiacLabel?: string | null;
  liffUrl: string;
  assetBaseUrl?: string;
}

export function buildBirthdayFlexMessage(
  input: BirthdayFlexInput
): LineFlexMessage {
  const assetBaseUrl = resolveAssetBaseUrl(input.assetBaseUrl);
  const baseUrl = input.liffUrl.trim();
  const cleanNick = input.nickname?.trim();
  const recipient = cleanNick ? `คุณ${cleanNick}` : "ลูกดวงคนพิเศษ";
  const zodiacPart = input.zodiacLabel?.trim() ? ` (${input.zodiacLabel.trim()})` : "";
  const greetingText = `สุขสันต์วันเกิดนะคะ ${recipient}${zodiacPart} ทีม Mootiverse (มูติเวิร์ส) ขอให้ปีใหม่ของชีวิตเป็นปีที่ใจเบา มีคนดีๆ และโอกาสดีๆ เข้ามาอยู่ข้างกายเสมอค่ะ หากอยากเช็กทิศทางของปีเกิดนี้ สามารถเปิดไพ่กับเซีย (Seer) หรือสแกนลายมือกับหมอดูคำออยได้เสมอนะคะ`;

  const contents: Record<string, unknown> = {
    type: "bubble",
    size: "mega",
    styles: {
      header: { backgroundColor: "#0B0712" },
      body: { backgroundColor: "#140E20" },
      footer: { backgroundColor: "#0B0712" }
    },
    header: buildMootiverseFlexHeader("สุขสันต์วันเกิดนะคะ", recipient, assetBaseUrl),
    body: {
      type: "box",
      layout: "vertical",
      paddingAll: "16px",
      spacing: "md",
      contents: [
        {
          type: "text",
          text: greetingText,
          size: "sm",
          color: "#F5F0FA",
          wrap: true,
          lineSpacing: "6px"
        }
      ]
    }
  };

  if (baseUrl) {
    const sep = baseUrl.includes("?") ? "&" : "?";
    contents.footer = {
      type: "box",
      layout: "vertical",
      paddingAll: "14px",
      contents: [
        {
          type: "button",
          style: "primary",
          color: "#C69C53",
          height: "sm",
          action: {
            type: "uri",
            label: "เข้าห้องดูดวงรับปีเกิด",
            uri: `${baseUrl}${sep}topic=${encodeURIComponent("ดวงปีเกิดปีนี้")}`
          }
        }
      ]
    };
  }

  return {
    type: "flex",
    altText: `สุขสันต์วันเกิดนะคะ ${recipient} — จาก Mootiverse (มูติเวิร์ส)`.slice(0, 380),
    contents
  };
}

export interface UpcomingEventNudgeFlexInput {
  kind: "pre_event" | "post_event";
  nickname?: string | null;
  eventTitle: string;
  eventDateTh: string;
  cautionNote?: string | null;
  liffUrl: string;
  assetBaseUrl?: string;
}

export function buildUpcomingEventNudgeFlexMessage(
  input: UpcomingEventNudgeFlexInput
): LineFlexMessage {
  const assetBaseUrl = resolveAssetBaseUrl(input.assetBaseUrl);
  const baseUrl = input.liffUrl.trim();
  const cleanNick = input.nickname?.trim();
  const recipient = cleanNick ? `คุณ${cleanNick}` : "ลูกดวงคนพิเศษ";
  const isPre = input.kind === "pre_event";
  const headerTitle = isPre
    ? "ส่งกำลังใจก่อนวันสำคัญนะคะ"
    : "แวะมาถามไถ่หลังวันสำคัญค่ะ";
  const headerSubtitle = `${input.eventTitle} · ${input.eventDateTh}`;

  const bodyText = isPre
    ? `${recipient} มีนัดสำคัญ "${input.eventTitle}" (${input.eventDateTh}) ที่เคยคุยกันไว้ ทีมหมอดู Mootiverse ขอส่งพลังบวกให้ผ่านไปอย่างราบรื่นและมั่นใจที่สุดนะคะ`
    : `${recipient} เพิ่งผ่าน "${input.eventTitle}" (${input.eventDateTh}) มาหมาดๆ เป็นอย่างไรบ้างคะ แวะมาอัปเดตหรือเปิดไพ่/เช็กดวงต่อยอดได้เสมอนะคะ`;

  const bodyContents: Record<string, unknown>[] = [
    {
      type: "box",
      layout: "vertical",
      backgroundColor: "#1E1530",
      borderColor: "#2E2245",
      borderWidth: "1px",
      cornerRadius: "10px",
      paddingAll: "10px",
      contents: [
        {
          type: "text",
          text: `${isPre ? "วันสำคัญใกล้เข้ามา" : "อัปเดตหลังวันสำคัญ"}: ${input.eventTitle}`,
          size: "xxs",
          color: "#ECD29E",
          weight: "bold",
          wrap: true
        },
        {
          type: "text",
          text: input.eventDateTh,
          size: "xxs",
          color: "#B8A3E3",
          margin: "xs"
        }
      ]
    },
    {
      type: "text",
      text: bodyText,
      size: "sm",
      color: "#F5F0FA",
      wrap: true,
      lineSpacing: "6px"
    }
  ];

  if (isPre && input.cautionNote?.trim()) {
    bodyContents.push({
      type: "box",
      layout: "vertical",
      backgroundColor: "#241709",
      borderColor: "#D97706",
      borderWidth: "1px",
      cornerRadius: "10px",
      paddingAll: "12px",
      spacing: "xs",
      contents: [
        {
          type: "text",
          text: "ข้อควรระวังก่อนวันสำคัญ",
          size: "xxs",
          weight: "bold",
          color: "#FBBF24"
        },
        {
          type: "text",
          text: input.cautionNote.trim(),
          size: "xs",
          color: "#FEF3C7",
          wrap: true,
          lineSpacing: "5px"
        }
      ]
    });
  }

  const footerContents: Record<string, unknown>[] = [];
  if (baseUrl) {
    const sep = baseUrl.includes("?") ? "&" : "?";
    const topicParam = encodeURIComponent(input.eventTitle);
    footerContents.push({
      type: "button",
      style: "primary",
      color: "#C69C53",
      height: "sm",
      action: {
        type: "uri",
        label: isPre ? "เปิดไพ่เสริมความมั่นใจ" : "เล่าให้หมอดูฟังต่อ",
        uri: `${baseUrl}${sep}topic=${topicParam}`
      }
    });
  }

  footerContents.push({
    type: "box",
    layout: "vertical",
    backgroundColor: "#140E20",
    borderColor: "#2E2245",
    borderWidth: "1px",
    cornerRadius: "8px",
    paddingAll: "9px",
    action: {
      type: "message",
      label: "ปิดแจ้งเตือนทักทาย",
      text: "ปิดแจ้งเตือน"
    },
    contents: [
      {
        type: "text",
        text: "ปิดแจ้งเตือนทักทาย",
        size: "xs",
        color: "#B0A2C6",
        align: "center"
      }
    ]
  });

  return {
    type: "flex",
    altText: `${headerTitle}: ${input.eventTitle} (${input.eventDateTh})`.slice(0, 380),
    contents: {
      type: "bubble",
      size: "mega",
      styles: {
        header: { backgroundColor: "#0B0712" },
        body: { backgroundColor: "#140E20" },
        footer: { backgroundColor: "#0B0712" }
      },
      header: buildMootiverseFlexHeader(headerTitle, headerSubtitle, assetBaseUrl),
      body: {
        type: "box",
        layout: "vertical",
        paddingAll: "16px",
        spacing: "md",
        contents: bodyContents
      },
      footer: {
        type: "box",
        layout: "vertical",
        paddingAll: "14px",
        spacing: "sm",
        contents: footerContents
      }
    }
  };
}

export interface WeeklyCautionFlexInput {
  personalCaution: PersonalizedDailyCaution;
  formattedDateTh: string;
  nickname?: string | null;
  zodiacTh?: string | null;
  liffUrl: string;
  assetBaseUrl?: string;
}

export function buildWeeklyCautionFlexMessage(
  input: WeeklyCautionFlexInput
): LineFlexMessage {
  const assetBaseUrl = resolveAssetBaseUrl(input.assetBaseUrl);
  const { personalCaution } = input;
  const bodyContents: Record<string, unknown>[] = [
    buildPersonalizedCautionBox(personalCaution),
    {
      type: "text",
      text: "อยากเปิดไพ่เช็กแนวทางวันนี้ หรือปรึกษาหมอดูต่อ แตะด้านล่างได้เลยนะคะ",
      size: "xs",
      color: "#D9CFE8",
      wrap: true,
      lineSpacing: "5px"
    }
  ];

  const footerContents: Record<string, unknown>[] = [
    {
      type: "button",
      style: "primary",
      color: "#C69C53",
      height: "sm",
      action: {
        type: "message",
        label: "เปิดไพ่ประจำวัน",
        text: "ดวงวันนี้"
      }
    },
    {
      type: "box",
      layout: "vertical",
      backgroundColor: "#140E20",
      borderColor: "#2E2245",
      borderWidth: "1px",
      cornerRadius: "8px",
      paddingAll: "9px",
      action: {
        type: "message",
        label: "ปิดรับการแจ้งเตือน",
        text: "ปิดแจ้งเตือน"
      },
      contents: [
        {
          type: "text",
          text: "ปิดรับการแจ้งเตือน",
          size: "xs",
          color: "#B0A2C6",
          align: "center"
        }
      ]
    }
  ];

  return {
    type: "flex",
    altText: `${personalCaution.title}: ${personalCaution.caution}`.slice(0, 380),
    contents: {
      type: "bubble",
      size: "mega",
      styles: {
        header: { backgroundColor: "#0B0712" },
        body: { backgroundColor: "#140E20" },
        footer: { backgroundColor: "#0B0712" }
      },
      header: buildMootiverseFlexHeader(
        "คำเตือนดวงประจำสัปดาห์",
        formatDailySubtitle(input.formattedDateTh, input.nickname, input.zodiacTh),
        assetBaseUrl
      ),
      body: {
        type: "box",
        layout: "vertical",
        paddingAll: "18px",
        spacing: "md",
        contents: bodyContents
      },
      footer: {
        type: "box",
        layout: "vertical",
        paddingAll: "14px",
        spacing: "sm",
        contents: footerContents
      }
    }
  };
}

export function buildCrisisSupportFlexMessage(
  nickname?: string | null,
  assetBaseUrl?: string
): LineFlexMessage {
  const resolvedAsset = resolveAssetBaseUrl(assetBaseUrl);
  const cleanNick = nickname?.trim();
  const who = cleanNick ? `คุณ${cleanNick}` : "คุณ";

  return {
    type: "flex",
    altText: "คุณไม่ได้อยู่คนเดียวนะคะ · โทรสายด่วนสุขภาพจิต 1323 ฟรี 24 ชม.",
    contents: {
      type: "bubble",
      size: "mega",
      styles: {
        header: { backgroundColor: "#0E221D" },
        body: { backgroundColor: "#140E20" },
        footer: { backgroundColor: "#0B0712" }
      },
      header: buildMootiverseFlexHeader(
        "คุณไม่ได้อยู่คนเดียวนะคะ",
        "ช่องทางขอความช่วยเหลือจากผู้เชี่ยวชาญ 24 ชม.",
        resolvedAsset
      ),
      body: {
        type: "box",
        layout: "vertical",
        paddingAll: "18px",
        spacing: "md",
        contents: [
          {
            type: "text",
            text: `ตอนนี้${who}กำลังเผชิญความรู้สึกที่หนักมากอยู่ Mootiverse เป็นเพียง AI จึงไม่สามารถดูแลภาวะวิกฤตหรือแทนที่ผู้เชี่ยวชาญได้ อยากขอให้ลองคุยกับคนที่มีประสบการณ์และพร้อมรับฟังโดยไม่ตัดสินทันทีนะคะ`,
            size: "xs",
            color: "#F5F0FA",
            wrap: true,
            lineSpacing: "6px"
          },
          {
            type: "box",
            layout: "vertical",
            backgroundColor: "#0E221D",
            borderColor: "#6EC29C",
            borderWidth: "1px",
            cornerRadius: "12px",
            paddingAll: "12px",
            spacing: "xs",
            contents: [
              {
                type: "text",
                text: THAI_CRISIS_RESOURCES.hotline1323.label,
                size: "xs",
                weight: "bold",
                color: "#6EC29C",
                wrap: true
              },
              {
                type: "text",
                text: `สะมาริตันส์: ${THAI_CRISIS_RESOURCES.samaritans.number} · ฉุกเฉินการแพทย์: ${THAI_CRISIS_RESOURCES.emergency1669.number}`,
                size: "xxs",
                color: "#D9CFE8",
                wrap: true
              }
            ]
          }
        ]
      },
      footer: {
        type: "box",
        layout: "vertical",
        paddingAll: "14px",
        spacing: "sm",
        contents: [
          {
            type: "button",
            style: "primary",
            color: "#6EC29C",
            height: "sm",
            action: {
              type: "uri",
              label: "โทรสายด่วนสุขภาพจิต 1323",
              uri: THAI_CRISIS_RESOURCES.hotline1323.telUri
            }
          },
          {
            type: "box",
            layout: "horizontal",
            spacing: "sm",
            contents: [
              {
                type: "box",
                layout: "vertical",
                flex: 1,
                backgroundColor: "#140E20",
                borderColor: "#433263",
                borderWidth: "1px",
                cornerRadius: "8px",
                paddingAll: "10px",
                action: {
                  type: "uri",
                  label: "สะมาริตันส์",
                  uri: THAI_CRISIS_RESOURCES.samaritans.telUri
                },
                contents: [
                  {
                    type: "text",
                    text: "สะมาริตันส์ 02-113-6789",
                    size: "xxs",
                    weight: "bold",
                    color: "#ECD29E",
                    align: "center",
                    wrap: true
                  }
                ]
              },
              {
                type: "box",
                layout: "vertical",
                flex: 1,
                backgroundColor: "#27131D",
                borderColor: "#E07A85",
                borderWidth: "1px",
                cornerRadius: "8px",
                paddingAll: "10px",
                action: {
                  type: "uri",
                  label: "ฉุกเฉิน 1669",
                  uri: THAI_CRISIS_RESOURCES.emergency1669.telUri
                },
                contents: [
                  {
                    type: "text",
                    text: "ฉุกเฉิน 1669",
                    size: "xxs",
                    weight: "bold",
                    color: "#F6A5AE",
                    align: "center"
                  }
                ]
              }
            ]
          },
          {
            type: "box",
            layout: "vertical",
            backgroundColor: "#140E20",
            borderColor: "#2E2245",
            borderWidth: "1px",
            cornerRadius: "8px",
            paddingAll: "9px",
            action: {
              type: "uri",
              label: "ประเมินใจ · กรมสุขภาพจิต",
              uri: THAI_CRISIS_RESOURCES.dmhCheckin.url
            },
            contents: [
              {
                type: "text",
                text: "แบบประเมินสุขภาพใจ กรมสุขภาพจิต",
                size: "xxs",
                color: "#B8A3E3",
                align: "center"
              }
            ]
          }
        ]
      }
    }
  };
}

export function buildCompanionInviteFlexMessage(
  liffUrl: string,
  assetBaseUrl?: string,
  focusTopic?: string | null,
  options?: { alreadyInLineMode?: boolean }
): LineFlexMessage {
  const resolvedAsset = resolveAssetBaseUrl(assetBaseUrl);
  const baseUrl = liffUrl.trim();
  const sep = baseUrl.includes("?") ? "&" : "?";
  const topicParam = focusTopic?.trim()
    ? `&topic=${encodeURIComponent(focusTopic.trim())}`
    : "";
  const alreadyInLineMode = options?.alreadyInLineMode === true;

  const bodyContents: Record<string, unknown>[] = [
    {
      type: "text",
      text: alreadyInLineMode
        ? 'ตอนนี้ห้องแชตสลับมาเป็นโหมดมุมพักใจกับ "อุ่นใจ" แล้วค่ะ พิมพ์เล่าเรื่องที่อยู่ในใจได้เต็มที่เลยนะคะ (ไม่มีการดูดวง) หรือหากอยากเปลี่ยนเป็นโทรคุยด้วยเสียง แตะปุ่มด้านล่างได้ตลอดค่ะ'
        : 'พื้นที่ปลอดภัยสำหรับพักหายใจและคุยระบายแบบไม่ตัดสินกับ "อุ่นใจ (Ounjai)" โดยไม่มีการดูดวง พิมพ์คุยในแชต LINE นี้หรือโทรคุยสดได้ตลอด 24 ชม. ค่ะ',
      size: "xs",
      color: "#F5F0FA",
      wrap: true,
      lineSpacing: "6px"
    }
  ];

  if (focusTopic?.trim()) {
    bodyContents.push({
      type: "box",
      layout: "vertical",
      backgroundColor: "#1E1530",
      borderColor: "#2E2245",
      borderWidth: "1px",
      cornerRadius: "10px",
      paddingAll: "10px",
      contents: [
        {
          type: "text",
          text: `เรื่องที่อยากคลี่คลาย: ${focusTopic.trim()}`,
          size: "xxs",
          color: "#6EC29C",
          wrap: true
        }
      ]
    });
  }

  const footerContents: Record<string, unknown>[] = [];
  if (alreadyInLineMode) {
    if (baseUrl) {
      footerContents.push({
        type: "button",
        style: "primary",
        color: "#6EC29C",
        height: "sm",
        action: {
          type: "uri",
          label: "โทรคุยสดกับอุ่นใจ",
          uri: `${baseUrl}${sep}teller=ounjai${topicParam}`
        }
      });
    }
  } else {
    footerContents.push({
      type: "button",
      style: "primary",
      color: "#6EC29C",
      height: "sm",
      action: {
        type: "message",
        label: "พิมพ์คุยกับอุ่นใจในแชตนี้",
        text: "เปิดมุมพักใจ"
      }
    });
    if (baseUrl) {
      footerContents.push({
        type: "box",
        layout: "vertical",
        backgroundColor: "#140E20",
        borderColor: "#6EC29C",
        borderWidth: "1px",
        cornerRadius: "8px",
        paddingAll: "10px",
        action: {
          type: "uri",
          label: "โทรคุยสดกับอุ่นใจ",
          uri: `${baseUrl}${sep}teller=ounjai${topicParam}`
        },
        contents: [
          {
            type: "text",
            text: "โทรคุยสดกับอุ่นใจ",
            size: "xs",
            weight: "bold",
            color: "#6EC29C",
            align: "center"
          }
        ]
      });
    }
  }

  footerContents.push(
    {
      type: "box",
      layout: "horizontal",
      spacing: "sm",
      contents: [
        {
          type: "box",
          layout: "vertical",
          flex: 1,
          backgroundColor: "#140E20",
          borderColor: "#2E2245",
          borderWidth: "1px",
          cornerRadius: "8px",
          paddingAll: "9px",
          action: {
            type: "uri",
            label: "โทร 1323",
            uri: THAI_CRISIS_RESOURCES.hotline1323.telUri
          },
          contents: [
            {
              type: "text",
              text: "โทร 1323",
              size: "xs",
              weight: "bold",
              color: "#6EC29C",
              align: "center"
            }
          ]
        },
        {
          type: "box",
          layout: "vertical",
          flex: 1,
          backgroundColor: "#140E20",
          borderColor: "#2E2245",
          borderWidth: "1px",
          cornerRadius: "8px",
          paddingAll: "9px",
          action: {
            type: "uri",
            label: "ประเมินใจ",
            uri: THAI_CRISIS_RESOURCES.dmhCheckin.url
          },
          contents: [
            {
              type: "text",
              text: "ประเมินใจ",
              size: "xs",
              weight: "bold",
              color: "#B8A3E3",
              align: "center"
            }
          ]
        }
      ]
    },
    ...(alreadyInLineMode
      ? [
          {
            type: "box",
            layout: "vertical",
            backgroundColor: "#140E20",
            borderColor: "#433263",
            borderWidth: "1px",
            cornerRadius: "8px",
            paddingAll: "9px",
            action: {
              type: "message",
              label: "กลับโหมดดูดวง",
              text: "กลับโหมดดูดวง"
            },
            contents: [
              {
                type: "text",
                text: "กลับโหมดดูดวง (Mootiverse)",
                size: "xs",
                weight: "bold",
                color: "#ECD29E",
                align: "center"
              }
            ]
          }
        ]
      : []),
    {
      type: "text",
      text: "เพื่อนคุย AI เบื้องต้น ไม่ใช่แพทย์หรือนักจิตวิทยา · แตะปุ่มด้านบนเพื่อกลับโหมดดูดวงได้ทุกเมื่อ",
      size: "xxs",
      color: "#8E80A8",
      align: "center",
      wrap: true
    }
  );

  return {
    type: "flex",
    altText: "มุมพักใจ · อุ่นใจ (Ounjai) — พื้นที่รับฟังไม่ตัดสิน โทรหรือพิมพ์คุยได้ตลอดค่ะ",
    sender: buildOunjaiLineSender(assetBaseUrl),
    contents: {
      type: "bubble",
      size: "mega",
      styles: {
        header: { backgroundColor: "#0E221D" },
        body: { backgroundColor: "#140E20" },
        footer: { backgroundColor: "#0B0712" }
      },
      header: buildOunjaiFlexHeader(
        "มุมพักใจ · อุ่นใจ (Ounjai)",
        "รับฟังไม่ตัดสิน · ไม่มีการดูดวง",
        resolvedAsset || FALLBACK_PUBLIC_APP_URL
      ),
      body: {
        type: "box",
        layout: "vertical",
        paddingAll: "18px",
        spacing: "md",
        contents: bodyContents
      },
      footer: {
        type: "box",
        layout: "vertical",
        paddingAll: "14px",
        spacing: "sm",
        contents: footerContents
      }
    }
  };
}

export async function getLineUserProfile(
  lineUserId: string
): Promise<{ displayName: string; pictureUrl?: string } | null> {
  const accessToken = env.LINE_CHANNEL_ACCESS_TOKEN.trim();
  const cleanId = lineUserId.trim();
  if (!accessToken || !cleanId) {
    return null;
  }

  try {
    const res = await fetch(
      `https://api.line.me/v2/bot/profile/${encodeURIComponent(cleanId)}`,
      {
        method: "GET",
        headers: {
          Authorization: `Bearer ${accessToken}`
        },
        signal: AbortSignal.timeout(5_000)
      }
    );
    if (!res.ok) {
      return null;
    }
    const data = (await res.json()) as {
      displayName?: string;
      pictureUrl?: string;
    };
    const displayName = data.displayName?.trim();
    if (!displayName) {
      return null;
    }
    return {
      displayName,
      pictureUrl: data.pictureUrl?.trim() || undefined
    };
  } catch {
    return null;
  }
}

export interface LineOaQuotaInfo {
  available: boolean;
  type: "limited" | "none" | "unknown";
  limit: number | null;
  used: number;
  remaining: number | null;
  percentUsed: number | null;
  fetchedAt: string;
  error?: string;
}

const LINE_QUOTA_CACHE_TTL_MS = 30_000;
let cachedLineQuota: { value: LineOaQuotaInfo; expiresAt: number } | null = null;

export async function getLineOaQuota(
  forceRefresh = false
): Promise<LineOaQuotaInfo> {
  const now = Date.now();
  if (!forceRefresh && cachedLineQuota && now < cachedLineQuota.expiresAt) {
    return cachedLineQuota.value;
  }

  const accessToken = env.LINE_CHANNEL_ACCESS_TOKEN.trim();
  if (!accessToken) {
    return {
      available: false,
      type: "unknown",
      limit: null,
      used: 0,
      remaining: null,
      percentUsed: null,
      fetchedAt: new Date(now).toISOString(),
      error: "LINE_CHANNEL_ACCESS_TOKEN is not configured."
    };
  }

  try {
    const headers = { Authorization: `Bearer ${accessToken}` };
    const [quotaRes, consumptionRes] = await Promise.all([
      fetch("https://api.line.me/v2/bot/message/quota", {
        method: "GET",
        headers,
        signal: AbortSignal.timeout(6_000)
      }),
      fetch("https://api.line.me/v2/bot/message/quota/consumption", {
        method: "GET",
        headers,
        signal: AbortSignal.timeout(6_000)
      })
    ]);

    if (!quotaRes.ok || !consumptionRes.ok) {
      throw new Error(
        `LINE quota API returned ${quotaRes.status}/${consumptionRes.status}`
      );
    }

    const quotaBody = (await quotaRes.json()) as {
      type?: string;
      value?: number;
    };
    const consumptionBody = (await consumptionRes.json()) as {
      totalUsage?: number;
    };

    const quotaType: "limited" | "none" | "unknown" =
      quotaBody.type === "limited"
        ? "limited"
        : quotaBody.type === "none"
          ? "none"
          : "unknown";
    const limit =
      quotaType === "limited" && typeof quotaBody.value === "number"
        ? quotaBody.value
        : null;
    const used =
      typeof consumptionBody.totalUsage === "number"
        ? Math.max(0, Math.round(consumptionBody.totalUsage))
        : 0;
    const remaining = limit !== null ? Math.max(0, limit - used) : null;
    const percentUsed =
      limit !== null && limit > 0
        ? Math.min(100, Math.round((used / limit) * 1000) / 10)
        : null;

    const info: LineOaQuotaInfo = {
      available: true,
      type: quotaType,
      limit,
      used,
      remaining,
      percentUsed,
      fetchedAt: new Date(now).toISOString()
    };

    cachedLineQuota = {
      value: info,
      expiresAt: now + LINE_QUOTA_CACHE_TTL_MS
    };
    return info;
  } catch (err) {
    return {
      available: false,
      type: "unknown",
      limit: null,
      used: 0,
      remaining: null,
      percentUsed: null,
      fetchedAt: new Date(now).toISOString(),
      error: err instanceof Error ? err.message : String(err)
    };
  }
}

const THAI_MONTH_ABBR = [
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
];

function formatThaiCalendarDate(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso.trim());
  if (!m) return iso.trim() || "เร็วๆ นี้";
  const yearBe = Number(m[1]) + 543;
  const monthIdx = Number(m[2]) - 1;
  const day = Number(m[3]);
  const monthName = THAI_MONTH_ABBR[monthIdx];
  if (!monthName || Number.isNaN(day) || Number.isNaN(yearBe)) {
    return iso.trim() || "เร็วๆ นี้";
  }
  return `${day} ${monthName} ${yearBe}`;
}

function buildCompactActionTile(params: {
  label: string;
  caption?: string;
  action: Record<string, unknown>;
  bgColor?: string;
  borderColor?: string;
  labelColor?: string;
  captionColor?: string;
  flex?: number;
  align?: "start" | "center";
  showChevron?: boolean;
}): Record<string, unknown> {
  const alignProp = params.align === "center" ? { align: "center" } : {};
  const textContents: Record<string, unknown>[] = [
    {
      type: "text",
      text: params.label,
      size: "xs",
      weight: "bold",
      color: params.labelColor ?? "#F5F0FA",
      wrap: true,
      ...alignProp
    }
  ];
  if (params.caption) {
    textContents.push({
      type: "text",
      text: params.caption,
      size: "xxs",
      color: params.captionColor ?? "#B0A2C6",
      margin: "xs",
      wrap: true,
      ...alignProp
    });
  }

  if (params.showChevron) {
    return {
      type: "box",
      layout: "horizontal",
      ...(typeof params.flex === "number" ? { flex: params.flex } : {}),
      alignItems: "center",
      spacing: "sm",
      backgroundColor: params.bgColor ?? "#1E1530",
      borderColor: params.borderColor ?? "#2E2245",
      borderWidth: "1px",
      cornerRadius: "10px",
      paddingAll: "10px",
      action: params.action,
      contents: [
        {
          type: "box",
          layout: "vertical",
          flex: 1,
          contents: textContents
        },
        {
          type: "text",
          text: "›",
          size: "md",
          weight: "bold",
          color: params.labelColor ?? "#B0A2C6",
          flex: 0
        }
      ]
    };
  }

  return {
    type: "box",
    layout: "vertical",
    ...(typeof params.flex === "number" ? { flex: params.flex } : {}),
    backgroundColor: params.bgColor ?? "#1E1530",
    borderColor: params.borderColor ?? "#2E2245",
    borderWidth: "1px",
    cornerRadius: "10px",
    paddingAll: "10px",
    action: params.action,
    contents: textContents
  };
}

export function buildWelcomeCarouselFlexMessage(
  liffUrl: string,
  assetBaseUrl?: string
): LineFlexMessage {
  const base = resolveAssetBaseUrl(assetBaseUrl) || FALLBACK_PUBLIC_APP_URL;
  const cleanLiff = liffUrl.trim();
  const sep = cleanLiff.includes("?") ? "&" : "?";

  const palmAction: Record<string, unknown> = cleanLiff
    ? {
        type: "uri",
        label: "สแกนลายมือ 6 เส้น",
        uri: `${cleanLiff}${sep}teller=pan&mode=palm`
      }
    : {
        type: "message",
        label: "สแกนลายมือ 6 เส้น",
        text: "ดูลายมือ"
      };

  const tarotAction: Record<string, unknown> = cleanLiff
    ? {
        type: "uri",
        label: "เปิดไพ่กับเซีย",
        uri: `${cleanLiff}${sep}teller=seer`
      }
    : {
        type: "message",
        label: "เปิดไพ่กับเซีย",
        text: "อยากเปิดไพ่ทาโร่"
      };

  const buildShowcaseBubble = (cfg: {
    imagePath: string;
    badge: string;
    badgeColor: string;
    title: string;
    description: string;
    bodyBg: string;
    buttonColor: string;
    action: Record<string, unknown>;
  }): Record<string, unknown> => ({
    type: "bubble",
    size: "kilo",
    styles: {
      body: { backgroundColor: cfg.bodyBg },
      footer: { backgroundColor: "#0B0712" }
    },
    hero: {
      type: "image",
      url: `${base}${cfg.imagePath}`,
      size: "full",
      aspectRatio: "4:3",
      aspectMode: "cover"
    },
    body: {
      type: "box",
      layout: "vertical",
      paddingAll: "16px",
      spacing: "sm",
      contents: [
        {
          type: "text",
          text: cfg.badge,
          size: "xxs",
          weight: "bold",
          color: cfg.badgeColor,
          wrap: true
        },
        {
          type: "text",
          text: cfg.title,
          size: "md",
          weight: "bold",
          color: "#F5F0FA",
          wrap: true
        },
        {
          type: "text",
          text: cfg.description,
          size: "xs",
          color: "#D9CFE8",
          lineSpacing: "5px",
          wrap: true
        }
      ]
    },
    footer: {
      type: "box",
      layout: "vertical",
      paddingAll: "12px",
      contents: [
        {
          type: "button",
          style: "primary",
          color: cfg.buttonColor,
          height: "sm",
          action: cfg.action
        }
      ]
    }
  });

  return {
    type: "flex",
    altText:
      "ยินดีต้อนรับสู่ Mootiverse · เลือกดูลายมือ 6 เส้น เปิดไพ่ 78 ใบ หรือพักใจกับอุ่นใจ".slice(
        0,
        380
      ),
    contents: {
      type: "carousel",
      contents: [
        buildShowcaseBubble({
          imagePath: DEFAULT_KHAMOI_PORTRAIT_PATH,
          badge: "หัตถศาสตร์ · Auto-Scan",
          badgeColor: "#D4AF6A",
          title: "หมอดูคำออย",
          description:
            "สแกนลายมือสดผ่านกล้อง ครบ 6 เส้นสำคัญ พร้อมขีดเส้นอธิบายทีละเส้น (ไม่เก็บภาพต้นฉบับ)",
          bodyBg: "#140E20",
          buttonColor: "#C69C53",
          action: palmAction
        }),
        buildShowcaseBubble({
          imagePath: DEFAULT_SEER_PORTRAIT_PATH,
          badge: "ไพ่ทาโรต์ครบสำรับ 78 ใบ",
          badgeColor: "#D4AF6A",
          title: "เซีย (Seer)",
          description:
            "สุ่มไพ่จากสำรับจริงหลังบ้าน พร้อมสนทนาเสียงสดหรือพิมพ์ถาม และจดจำเรื่องต่อเนื่องข้ามรอบ",
          bodyBg: "#140E20",
          buttonColor: "#C69C53",
          action: tarotAction
        }),
        buildShowcaseBubble({
          imagePath: DEFAULT_OUNJAI_PORTRAIT_PATH,
          badge: "มุมพักใจ · ไม่มีการดูดวง",
          badgeColor: "#6EC29C",
          title: "อุ่นใจ (Ounjai)",
          description:
            "พื้นที่ปลอดภัยรับฟังแบบไม่ตัดสิน พิมพ์คุยในแชตนี้หรือโทรคุยสดได้ 24 ชม. แยกข้อมูลเป็นส่วนตัว",
          bodyBg: "#0E221D",
          buttonColor: "#6EC29C",
          action: {
            type: "message",
            label: "เริ่มคุยกับอุ่นใจ",
            text: "เปิดมุมพักใจ"
          }
        })
      ]
    }
  };
}

export function buildHelpMenuFlexMessage(
  liffUrl: string,
  assetBaseUrl?: string
): LineFlexMessage {
  const base = resolveAssetBaseUrl(assetBaseUrl) || FALLBACK_PUBLIC_APP_URL;
  const cleanLiff = liffUrl.trim();
  const sep = cleanLiff.includes("?") ? "&" : "?";

  const palmAction: Record<string, unknown> = cleanLiff
    ? {
        type: "uri",
        label: "สแกนลายมือ 6 เส้น · คำออย",
        uri: `${cleanLiff}${sep}teller=pan&mode=palm`
      }
    : {
        type: "message",
        label: "สแกนลายมือ 6 เส้น · คำออย",
        text: "ดูลายมือ"
      };

  const tarotAction: Record<string, unknown> = cleanLiff
    ? {
        type: "uri",
        label: "เปิดไพ่ 78 ใบ · เซีย",
        uri: `${cleanLiff}${sep}teller=seer`
      }
    : {
        type: "message",
        label: "เปิดไพ่ 78 ใบ · เซีย",
        text: "อยากเปิดไพ่ทาโร่"
      };

  const companionSectionContents: Record<string, unknown>[] = [
    {
      type: "text",
      text: "มุมพักใจ (อุ่นใจ · ไม่มีการดูดวง)",
      size: "xxs",
      weight: "bold",
      color: "#6EC29C"
    },
    buildCompactActionTile({
      label: "พิมพ์คุยระบายกับอุ่นใจในแชตนี้",
      caption: "รับฟังไม่ตัดสิน · พิมพ์ \"กลับโหมดดูดวง\" เพื่อออกได้เสมอ",
      bgColor: "#122922",
      borderColor: "#2B5B4A",
      labelColor: "#6EC29C",
      captionColor: "#A7D7C5",
      showChevron: true,
      action: {
        type: "message",
        label: "คุยระบายกับอุ่นใจในแชต",
        text: "เปิดมุมพักใจ"
      }
    })
  ];

  if (cleanLiff) {
    companionSectionContents.push(
      buildCompactActionTile({
        label: "โทรคุยสดด้วยเสียงกับอุ่นใจ",
        caption: "สนทนาเสียงสดเป็นส่วนตัว 24 ชม.",
        bgColor: "#122922",
        borderColor: "#2B5B4A",
        labelColor: "#F5F0FA",
        captionColor: "#A7D7C5",
        showChevron: true,
        action: {
          type: "uri",
          label: "โทรคุยสดกับอุ่นใจ",
          uri: `${cleanLiff}${sep}teller=ounjai`
        }
      })
    );
  }

  return {
    type: "flex",
    altText: "เมนู & วิธีใช้งาน Mootiverse · แตะเลือกดูดวง มุมพักใจ หรือตั้งค่า",
    contents: {
      type: "bubble",
      size: "mega",
      styles: {
        header: { backgroundColor: "#0B0712" },
        body: { backgroundColor: "#140E20" },
        footer: { backgroundColor: "#0B0712" }
      },
      header: buildMootiverseFlexHeader(
        "เมนู & วิธีใช้งาน",
        "แตะเลือกบริการหรือคำสั่งลัดได้เลยค่ะ",
        base
      ),
      body: {
        type: "box",
        layout: "vertical",
        paddingAll: "16px",
        spacing: "md",
        contents: [
          {
            type: "box",
            layout: "vertical",
            spacing: "xs",
            contents: [
              {
                type: "text",
                text: "ดูดวง (Mootiverse)",
                size: "xxs",
                weight: "bold",
                color: "#D4AF6A"
              },
              buildCompactActionTile({
                label: "สแกนดูลายมือ 6 เส้น · หมอดูคำออย",
                caption: "สแกนสดผ่านกล้อง ไม่เก็บภาพต้นฉบับ",
                labelColor: "#ECD29E",
                showChevron: true,
                action: palmAction
              }),
              buildCompactActionTile({
                label: "เปิดไพ่ทาโรต์ 78 ใบ · เซีย (Seer)",
                caption: "ถามเรื่องงาน เงิน ความรัก โชคลาภ สุขภาพ",
                labelColor: "#ECD29E",
                showChevron: true,
                action: tarotAction
              }),
              buildCompactActionTile({
                label: "ดวงประจำวัน & สีเสื้อมงคล",
                caption: "เปิดไพ่พลังใจวันละ 1 ครั้ง พร้อมข้อควรระวัง",
                labelColor: "#F5F0FA",
                showChevron: true,
                action: {
                  type: "message",
                  label: "ดวงประจำวัน · สีเสื้อ",
                  text: "ดวงวันนี้"
                }
              })
            ]
          },
          {
            type: "box",
            layout: "vertical",
            spacing: "xs",
            contents: companionSectionContents
          },
          {
            type: "box",
            layout: "vertical",
            spacing: "xs",
            contents: [
              {
                type: "text",
                text: "ผู้ช่วยส่วนตัว & ตั้งค่า",
                size: "xxs",
                weight: "bold",
                color: "#B8A3E3"
              },
              {
                type: "box",
                layout: "horizontal",
                spacing: "sm",
                contents: [
                  buildCompactActionTile({
                    flex: 1,
                    label: "รับดวงเช้า 07:30",
                    bgColor: "#140E20",
                    borderColor: "#433263",
                    labelColor: "#ECD29E",
                    align: "center",
                    action: {
                      type: "message",
                      label: "เปิดดวงเช้า 07:30",
                      text: "เปิดดวงเช้า"
                    }
                  }),
                  buildCompactActionTile({
                    flex: 1,
                    label: "พักดวงเช้า",
                    bgColor: "#140E20",
                    borderColor: "#2E2245",
                    labelColor: "#D9CFE8",
                    align: "center",
                    action: {
                      type: "message",
                      label: "พักดวงเช้า",
                      text: "พักรับดวงเช้า"
                    }
                  })
                ]
              },
              {
                type: "box",
                layout: "horizontal",
                spacing: "sm",
                contents: [
                  buildCompactActionTile({
                    flex: 1,
                    label: "ดูการ์ดแนะนำตัว",
                    bgColor: "#140E20",
                    borderColor: "#433263",
                    labelColor: "#F5F0FA",
                    align: "center",
                    action: {
                      type: "message",
                      label: "ดูการ์ดแนะนำตัว",
                      text: "แนะนำตัว"
                    }
                  }),
                  buildCompactActionTile({
                    flex: 1,
                    label: "ล้างความจำ PDPA",
                    bgColor: "#140E20",
                    borderColor: "#2E2245",
                    labelColor: "#F6A5AE",
                    align: "center",
                    action: {
                      type: "message",
                      label: "ล้างความจำ PDPA",
                      text: "/forget"
                    }
                  })
                ]
              }
            ]
          }
        ]
      },
      footer: {
        type: "box",
        layout: "vertical",
        paddingAll: "12px",
        contents: [
          {
            type: "text",
            text: "พิมพ์ฝากเตือนนัดในแชตได้เลย (เช่น 14/12 มีประชุม 11 โมง) · ฉุกเฉินโทร 1323 ฟรี 24 ชม.",
            size: "xxs",
            color: "#B0A2C6",
            align: "center",
            wrap: true
          }
        ]
      }
    }
  };
}

export function buildSavedEventTicketFlexMessage(input: {
  title: string;
  eventDate: string;
  liffUrl?: string;
  assetBaseUrl?: string;
}): LineFlexMessage {
  const base = resolveAssetBaseUrl(input.assetBaseUrl) || FALLBACK_PUBLIC_APP_URL;
  const cleanTitle = input.title.trim() || "นัดสำคัญของคุณ";
  const formattedDate = formatThaiCalendarDate(input.eventDate);
  const cleanLiff = (input.liffUrl ?? "").trim();
  const sep = cleanLiff.includes("?") ? "&" : "?";

  const footerContents: Record<string, unknown>[] = [];
  if (cleanLiff) {
    footerContents.push({
      type: "box",
      layout: "vertical",
      backgroundColor: "#140E20",
      borderColor: "#433263",
      borderWidth: "1px",
      cornerRadius: "8px",
      paddingAll: "10px",
      action: {
        type: "uri",
        label: "เปิดสมุดบันทึกดวง",
        uri: `${cleanLiff}${sep}tab=history`
      },
      contents: [
        {
          type: "text",
          text: "เปิดสมุดบันทึกดวง",
          size: "xs",
          weight: "bold",
          color: "#ECD29E",
          align: "center"
        }
      ]
    });
  }
  footerContents.push({
    type: "text",
    text: "ถามย้อนหลังได้เสมอ เช่น 'วันที่ 14 มีนัดอะไรไหม'",
    size: "xxs",
    color: "#B0A2C6",
    align: "center",
    wrap: true
  });

  return {
    type: "flex",
    altText: `บันทึกเตือน "${cleanTitle}" วันที่ ${formattedDate} เรียบร้อยค่ะ`.slice(0, 380),
    contents: {
      type: "bubble",
      size: "mega",
      styles: {
        header: { backgroundColor: "#0B0712" },
        body: { backgroundColor: "#140E20" },
        footer: { backgroundColor: "#0B0712" }
      },
      header: buildMootiverseFlexHeader(
        "บันทึกเตือนนัดเรียบร้อย",
        "ผู้ช่วยความจำ Mootiverse",
        base
      ),
      body: {
        type: "box",
        layout: "vertical",
        paddingAll: "16px",
        contents: [
          {
            type: "box",
            layout: "vertical",
            backgroundColor: "#1E1530",
            borderColor: "#D4AF6A",
            borderWidth: "1px",
            cornerRadius: "12px",
            paddingAll: "14px",
            spacing: "xs",
            contents: [
              {
                type: "text",
                text: "นัดสำคัญที่บันทึกไว้",
                size: "xxs",
                weight: "bold",
                color: "#D4AF6A"
              },
              {
                type: "text",
                text: cleanTitle,
                size: "md",
                weight: "bold",
                color: "#F5F0FA",
                wrap: true
              },
              {
                type: "text",
                text: `วันที่ ${formattedDate}`,
                size: "sm",
                weight: "bold",
                color: "#ECD29E",
                margin: "xs",
                wrap: true
              },
              {
                type: "text",
                text: "ระบบจะส่งการ์ดเตือนช่วงเช้า 08:00–10:30 น.",
                size: "xxs",
                color: "#B0A2C6",
                margin: "xs",
                wrap: true
              }
            ]
          }
        ]
      },
      footer: {
        type: "box",
        layout: "vertical",
        paddingAll: "14px",
        spacing: "sm",
        contents: footerContents
      }
    }
  };
}

export function buildChatGuideFlexMessage(
  nickname?: string | null,
  _liffUrl?: string,
  assetBaseUrl?: string
): LineFlexMessage {
  const base = resolveAssetBaseUrl(assetBaseUrl) || FALLBACK_PUBLIC_APP_URL;
  const cleanNick = nickname?.trim();
  const greet = cleanNick ? `คุณ${cleanNick}` : "คุณ";

  return {
    type: "flex",
    altText: "พิมพ์คุย ถามดวงย้อนหลัง ฝากเตือนนัด หรือพักใจกับอุ่นใจในแชตนี้ได้เลยค่ะ",
    contents: {
      type: "bubble",
      size: "mega",
      styles: {
        header: { backgroundColor: "#0B0712" },
        body: { backgroundColor: "#140E20" },
        footer: { backgroundColor: "#0B0712" }
      },
      header: buildMootiverseFlexHeader(
        "พิมพ์คุยในแชตนี้ได้เลยค่ะ",
        "ถามดวงย้อนหลัง · ฝากเตือนนัด · พักใจ 24 ชม.",
        base
      ),
      body: {
        type: "box",
        layout: "vertical",
        paddingAll: "16px",
        spacing: "md",
        contents: [
          {
            type: "text",
            text: `${greet}พิมพ์คุยได้ทุกเรื่องในแชต LINE นี้เลยนะคะ ทั้งถามขยายความคำทำนายย้อนหลัง ฝากเตือนวันสำคัญ หรือสลับไปพักใจกับอุ่นใจค่ะ`,
            size: "xs",
            color: "#D9CFE8",
            lineSpacing: "5px",
            wrap: true
          },
          {
            type: "box",
            layout: "vertical",
            backgroundColor: "#110B1C",
            borderColor: "#261B3B",
            borderWidth: "1px",
            cornerRadius: "10px",
            paddingAll: "12px",
            contents: [
              {
                type: "text",
                text: "ตัวอย่างฝากเตือนนัด: พิมพ์ \"14/12 มีประชุม 11 โมง\" ส่งมาในแชตได้เลยค่ะ",
                size: "xxs",
                color: "#ECD29E",
                wrap: true
              }
            ]
          },
          {
            type: "box",
            layout: "vertical",
            spacing: "xs",
            contents: [
              {
                type: "text",
                text: "แตะเพื่อเริ่มทันที",
                size: "xxs",
                weight: "bold",
                color: "#B8A3E3"
              },
              buildCompactActionTile({
                label: "เช็กดวงและสีเสื้อมงคลวันนี้",
                showChevron: true,
                action: {
                  type: "message",
                  label: "เช็กดวงวันนี้",
                  text: "ดวงวันนี้"
                }
              }),
              buildCompactActionTile({
                label: "เช็กนัดสำคัญที่ฝากเตือนไว้",
                showChevron: true,
                action: {
                  type: "message",
                  label: "เช็กนัดที่ฝากเตือน",
                  text: "ช่วงนี้มีนัดสำคัญอะไรบ้าง"
                }
              }),
              buildCompactActionTile({
                label: "เข้ามุมพักใจ · คุยระบายกับอุ่นใจ",
                bgColor: "#122922",
                borderColor: "#2B5B4A",
                labelColor: "#6EC29C",
                showChevron: true,
                action: {
                  type: "message",
                  label: "เข้ามุมพักใจ",
                  text: "เปิดมุมพักใจ"
                }
              })
            ]
          }
        ]
      },
      footer: {
        type: "box",
        layout: "vertical",
        paddingAll: "12px",
        contents: [
          {
            type: "text",
            text: "แตะหัวข้อด้านบนเพื่อเริ่ม หรือพิมพ์ข้อความของคุณส่งมาได้ทันที",
            size: "xxs",
            color: "#B0A2C6",
            align: "center",
            wrap: true
          }
        ]
      }
    }
  };
}

export function buildCompanionClosingFlexMessage(
  closingNote: string,
  _liffUrl?: string,
  assetBaseUrl?: string
): LineFlexMessage {
  const base = resolveAssetBaseUrl(assetBaseUrl) || FALLBACK_PUBLIC_APP_URL;
  const note =
    closingNote.trim() ||
    "ขอบคุณที่เล่าให้อุ่นใจฟังนะคะ ขอให้วันนี้ใจเบาลงอีกนิดและได้พักผ่อนอย่างสบายใจค่ะ";

  return {
    type: "flex",
    altText: `บันทึกกำลังใจจากอุ่นใจ: ${note}`.slice(0, 380),
    sender: buildOunjaiLineSender(base),
    contents: {
      type: "bubble",
      size: "mega",
      styles: {
        header: { backgroundColor: "#0E221D" },
        body: { backgroundColor: "#140E20" },
        footer: { backgroundColor: "#0B0712" }
      },
      header: buildOunjaiFlexHeader(
        "บันทึกกำลังใจจากอุ่นใจ",
        "สลับกลับโหมดหลัก Mootiverse เรียบร้อยแล้ว",
        base
      ),
      body: {
        type: "box",
        layout: "vertical",
        paddingAll: "16px",
        spacing: "md",
        contents: [
          {
            type: "box",
            layout: "vertical",
            backgroundColor: "#122922",
            borderColor: "#2B5B4A",
            borderWidth: "1px",
            cornerRadius: "12px",
            paddingAll: "14px",
            contents: [
              {
                type: "text",
                text: note,
                size: "sm",
                color: "#F5F0FA",
                lineSpacing: "6px",
                wrap: true
              }
            ]
          },
          {
            type: "text",
            text: "ตอนนี้ห้องแชตกลับสู่โหมดผู้ช่วยหลัก Mootiverse แล้วค่ะ แวะมาพักใจได้เสมอ",
            size: "xxs",
            color: "#B0A2C6",
            wrap: true
          }
        ]
      },
      footer: {
        type: "box",
        layout: "horizontal",
        paddingAll: "14px",
        spacing: "sm",
        contents: [
          buildCompactActionTile({
            flex: 1,
            label: "กลับมาคุยกับอุ่นใจ",
            bgColor: "#122922",
            borderColor: "#6EC29C",
            labelColor: "#6EC29C",
            align: "center",
            action: {
              type: "message",
              label: "กลับมาคุยกับอุ่นใจ",
              text: "เปิดมุมพักใจ"
            }
          }),
          buildCompactActionTile({
            flex: 1,
            label: "สายด่วน 1323",
            bgColor: "#140E20",
            borderColor: "#2E2245",
            labelColor: "#F5F0FA",
            align: "center",
            action: {
              type: "uri",
              label: "โทร 1323",
              uri: THAI_CRISIS_RESOURCES.hotline1323.telUri
            }
          })
        ]
      }
    }
  };
}

export function buildDailyQuotaFlexMessage(
  limit: number,
  isCompanion = false,
  assetBaseUrl?: string
): LineFlexMessage {
  const base = resolveAssetBaseUrl(assetBaseUrl) || FALLBACK_PUBLIC_APP_URL;

  if (isCompanion) {
    return {
      type: "flex",
      altText: `คุยกับอุ่นใจครบโควตา ${limit} ข้อความวันนี้แล้ว · พักผ่อนก่อนนะคะ (ฉุกเฉินโทร 1323)`.slice(
        0,
        380
      ),
      sender: buildOunjaiLineSender(base),
      contents: {
        type: "bubble",
        size: "mega",
        styles: {
          header: { backgroundColor: "#0E221D" },
          body: { backgroundColor: "#140E20" },
          footer: { backgroundColor: "#0B0712" }
        },
        header: buildOunjaiFlexHeader(
          "พักหายใจกันก่อนนะคะ",
          `คุยครบโควตาวันนี้แล้ว (${limit} ข้อความ)`,
          base
        ),
        body: {
          type: "box",
          layout: "vertical",
          paddingAll: "16px",
          spacing: "md",
          contents: [
            {
              type: "text",
              text: `วันนี้เราคุยกันในมุมพักใจครบ ${limit} ข้อความแล้วนะคะ อุ่นใจขอให้คุณได้พักหายใจ พักผ่อนให้สบายใจก่อน แล้วพรุ่งนี้โควตาจะรีเซ็ตกลับมาคุยกันต่อได้ค่ะ`,
              size: "xs",
              color: "#F5F0FA",
              lineSpacing: "6px",
              wrap: true
            },
            {
              type: "box",
              layout: "vertical",
              backgroundColor: "#122922",
              borderColor: "#2B5B4A",
              borderWidth: "1px",
              cornerRadius: "10px",
              paddingAll: "12px",
              contents: [
                {
                  type: "text",
                  text: "หากตอนนี้รู้สึกไม่ไหวหรืออยากคุยกับผู้เชี่ยวชาญด่วน โทรสายด่วนสุขภาพจิต 1323 ได้ฟรีตลอด 24 ชม. ค่ะ",
                  size: "xxs",
                  color: "#A7D7C5",
                  lineSpacing: "5px",
                  wrap: true
                }
              ]
            }
          ]
        },
        footer: {
          type: "box",
          layout: "vertical",
          paddingAll: "14px",
          spacing: "sm",
          contents: [
            {
              type: "button",
              style: "primary",
              color: "#6EC29C",
              height: "sm",
              action: {
                type: "uri",
                label: "โทรสายด่วนสุขภาพจิต 1323",
                uri: THAI_CRISIS_RESOURCES.hotline1323.telUri
              }
            },
            {
              type: "box",
              layout: "vertical",
              backgroundColor: "#140E20",
              borderColor: "#2E2245",
              borderWidth: "1px",
              cornerRadius: "8px",
              paddingAll: "9px",
              action: {
                type: "uri",
                label: "แบบประเมินสุขภาพใจ",
                uri: THAI_CRISIS_RESOURCES.dmhCheckin.url
              },
              contents: [
                {
                  type: "text",
                  text: "แบบประเมินสุขภาพใจ กรมสุขภาพจิต",
                  size: "xxs",
                  color: "#B8A3E3",
                  align: "center"
                }
              ]
            }
          ]
        }
      }
    };
  }

  return {
    type: "flex",
    altText: `ใช้โควตาแชตใน Mootiverse ครบ ${limit} ข้อความวันนี้แล้ว พักผ่อนก่อนนะคะ`.slice(
      0,
      380
    ),
    contents: {
      type: "bubble",
      size: "mega",
      styles: {
        header: { backgroundColor: "#0B0712" },
        body: { backgroundColor: "#140E20" },
        footer: { backgroundColor: "#0B0712" }
      },
      header: buildMootiverseFlexHeader(
        "ใช้โควตาแชตวันนี้ครบแล้ว",
        `ครบ ${limit} ข้อความ/วัน · รีเซ็ตพรุ่งนี้`,
        base
      ),
      body: {
        type: "box",
        layout: "vertical",
        paddingAll: "16px",
        contents: [
          {
            type: "text",
            text: `วันนี้คุณใช้โควตาแชตใน Mootiverse (มูติเวิร์ส) ครบ ${limit} ข้อความแล้วนะคะ พักผ่อนให้สบายใจก่อน แล้วพรุ่งนี้ค่อยกลับมาคุยกันใหม่นะ`,
            size: "xs",
            color: "#F5F0FA",
            lineSpacing: "6px",
            wrap: true
          }
        ]
      },
      footer: {
        type: "box",
        layout: "vertical",
        paddingAll: "14px",
        contents: [
          {
            type: "button",
            style: "primary",
            color: "#C69C53",
            height: "sm",
            action: {
              type: "message",
              label: "เช็กดวงประจำวัน",
              text: "ดวงวันนี้"
            }
          }
        ]
      }
    }
  };
}

export function buildBetaLockedFlexMessage(assetBaseUrl?: string): LineFlexMessage {
  const base = resolveAssetBaseUrl(assetBaseUrl) || FALLBACK_PUBLIC_APP_URL;

  return {
    type: "flex",
    altText: "ยินดีต้อนรับสู่ Mootiverse · เปิดรับเฉพาะสมาชิกที่ได้รับเชิญในรอบทดลองนี้ค่ะ",
    contents: {
      type: "bubble",
      size: "mega",
      styles: {
        header: { backgroundColor: "#0B0712" },
        body: { backgroundColor: "#140E20" },
        footer: { backgroundColor: "#0B0712" }
      },
      header: buildMootiverseFlexHeader(
        "ยินดีต้อนรับสู่ Mootiverse",
        "รอบทดลองสำหรับสมาชิกที่ได้รับเชิญ",
        base
      ),
      body: {
        type: "box",
        layout: "vertical",
        paddingAll: "16px",
        contents: [
          {
            type: "text",
            text: "สวัสดีค่ะ ยินดีต้อนรับสู่ Mootiverse (มูติเวิร์ส) นะคะ ตอนนี้ห้องดูดวงและมุมพักใจเปิดรับเฉพาะสมาชิกที่ได้รับเชิญอยู่ค่ะ หากต้องการเปิดสิทธิ์สามารถแจ้งทีมงานได้เลยนะคะ",
            size: "xs",
            color: "#F5F0FA",
            lineSpacing: "6px",
            wrap: true
          }
        ]
      },
      footer: {
        type: "box",
        layout: "vertical",
        paddingAll: "12px",
        contents: [
          {
            type: "text",
            text: "หากได้รับเชิญแล้ว กรุณารอทีมงานอนุมัติสิทธิ์สักครู่ค่ะ",
            size: "xxs",
            color: "#B0A2C6",
            align: "center",
            wrap: true
          }
        ]
      }
    }
  };
}

export function buildMemoryOptOutReminderFlexMessage(
  liffUrl?: string,
  assetBaseUrl?: string
): LineFlexMessage {
  const base = resolveAssetBaseUrl(assetBaseUrl) || FALLBACK_PUBLIC_APP_URL;
  const cleanLiff = (liffUrl ?? "").trim();
  const sep = cleanLiff.includes("?") ? "&" : "?";

  const footerContents: Record<string, unknown>[] = [
    {
      type: "button",
      style: "primary",
      color: "#C69C53",
      height: "sm",
      action: {
        type: "message",
        label: "เปิดโหมดจดจำบริบทเลย",
        text: "เปิดความจำ"
      }
    }
  ];

  if (cleanLiff) {
    footerContents.push({
      type: "box",
      layout: "vertical",
      backgroundColor: "#140E20",
      borderColor: "#433263",
      borderWidth: "1px",
      cornerRadius: "8px",
      paddingAll: "10px",
      action: {
        type: "uri",
        label: "เปิดหน้าตั้งค่า (PDPA)",
        uri: `${cleanLiff}${sep}tab=history`
      },
      contents: [
        {
          type: "text",
          text: "เปิดหน้าตั้งค่า (PDPA)",
          size: "xs",
          weight: "bold",
          color: "#ECD29E",
          align: "center"
        }
      ]
    });
  }

  return {
    type: "flex",
    altText: "ระบบพักการจดจำบริบทไว้ชั่วคราว · แตะปุ่มเพื่อเปิดโหมดจดจำบริบทและฝากเตือนนัดได้เลยค่ะ",
    contents: {
      type: "bubble",
      size: "mega",
      styles: {
        header: { backgroundColor: "#0B0712" },
        body: { backgroundColor: "#140E20" },
        footer: { backgroundColor: "#0B0712" }
      },
      header: buildMootiverseFlexHeader(
        "โหมดความเป็นส่วนตัว (PDPA)",
        "ยังไม่ได้บันทึกนัดเตือนลงระบบ",
        base
      ),
      body: {
        type: "box",
        layout: "vertical",
        paddingAll: "16px",
        spacing: "sm",
        contents: [
          {
            type: "text",
            text: "ตอนนี้บัญชีของคุณปิดโหมด \"จดจำบริบทส่วนตัว\" ไว้ตามตั้งค่า PDPA ค่ะ จึงยังไม่สามารถบันทึกนัดหรือส่งการ์ดเตือนล่วงหน้าได้",
            size: "xs",
            color: "#F5F0FA",
            lineSpacing: "6px",
            wrap: true
          },
          {
            type: "text",
            text: "แตะปุ่มด้านล่างเพื่อเปิดความจำทันที แล้วส่งนัดที่ต้องการฝากเตือนซ้ำได้เลยนะคะ",
            size: "xxs",
            color: "#D4AF6A",
            wrap: true
          }
        ]
      },
      footer: {
        type: "box",
        layout: "vertical",
        paddingAll: "14px",
        spacing: "sm",
        contents: footerContents
      }
    }
  };
}

export interface UpcomingEventsListFlexInput {
  events: Array<{
    id: string;
    title: string;
    eventDate: string;
    remindedAt?: string | null;
  }>;
  todayIso: string;
  nickname?: string | null;
  liffUrl?: string;
  assetBaseUrl?: string;
  statusBanner?: string | null;
}

function parseIsoDayUtc(iso: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso.trim());
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  const ms = Date.UTC(y, mo - 1, d);
  const dt = new Date(ms);
  if (
    dt.getUTCFullYear() !== y ||
    dt.getUTCMonth() !== mo - 1 ||
    dt.getUTCDate() !== d
  ) {
    return null;
  }
  return ms;
}

export function buildUpcomingEventsListFlexMessage(
  input: UpcomingEventsListFlexInput
): LineFlexMessage {
  const base = resolveAssetBaseUrl(input.assetBaseUrl) || FALLBACK_PUBLIC_APP_URL;
  const cleanLiff = (input.liffUrl ?? "").trim();
  const sep = cleanLiff.includes("?") ? "&" : "?";
  const cleanNick = input.nickname?.trim();
  const todayMs = parseIsoDayUtc(input.todayIso);

  const activeEvents = input.events
    .map((ev) => {
      const evMs = parseIsoDayUtc(ev.eventDate);
      const diffDays =
        evMs !== null && todayMs !== null
          ? Math.round((evMs - todayMs) / (24 * 60 * 60 * 1000))
          : ev.eventDate >= input.todayIso
            ? 0
            : -1;
      return { ev, diffDays };
    })
    .filter((entry) => entry.diffDays >= 0)
    .sort((a, b) => a.ev.eventDate.localeCompare(b.ev.eventDate))
    .slice(0, 8);

  const headerSubtitle = cleanNick
    ? `ของคุณ${cleanNick} · ${activeEvents.length} รายการ`
    : `${activeEvents.length} รายการที่กำลังจะมาถึง`;

  const bodyContents: Record<string, unknown>[] = [];
  if (input.statusBanner?.trim()) {
    bodyContents.push({
      type: "box",
      layout: "vertical",
      backgroundColor: "#122922",
      borderColor: "#2B5B4A",
      borderWidth: "1px",
      cornerRadius: "10px",
      paddingAll: "10px",
      contents: [
        {
          type: "text",
          text: input.statusBanner.trim(),
          size: "xxs",
          weight: "bold",
          color: "#6EC29C",
          wrap: true
        }
      ]
    });
  }

  if (activeEvents.length === 0) {
    bodyContents.push(
      {
        type: "box",
        layout: "vertical",
        backgroundColor: "#1E1530",
        borderColor: "#2E2245",
        borderWidth: "1px",
        cornerRadius: "12px",
        paddingAll: "14px",
        spacing: "xs",
        contents: [
          {
            type: "text",
            text: "ตอนนี้ยังไม่มีนัดหมายหรือเตือนความจำที่บันทึกไว้ค่ะ",
            size: "xs",
            weight: "bold",
            color: "#F5F0FA",
            wrap: true
          },
          {
            type: "text",
            text: "ฝากเตือนได้ตลอดเวลา เพื่อให้ระบบส่งการ์ดเตือนช่วงเช้า 08:00–10:30 น.",
            size: "xxs",
            color: "#B0A2C6",
            wrap: true
          }
        ]
      },
      {
        type: "box",
        layout: "vertical",
        backgroundColor: "#110B1C",
        borderColor: "#261B3B",
        borderWidth: "1px",
        cornerRadius: "10px",
        paddingAll: "12px",
        contents: [
          {
            type: "text",
            text: "ตัวอย่าง: พิมพ์ \"14/12 มีประชุม 11 โมง\" ส่งมาในแชตนี้ได้เลยค่ะ",
            size: "xxs",
            color: "#ECD29E",
            wrap: true
          }
        ]
      }
    );
  } else {
    for (const { ev, diffDays } of activeEvents) {
      const countdownLabel =
        diffDays === 0
          ? "วันนี้"
          : diffDays === 1
            ? "พรุ่งนี้"
            : `อีก ${diffDays} วัน`;
      const badgeBg =
        diffDays === 0 ? "#3B280A" : diffDays === 1 ? "#2F1F09" : "#261A3D";
      const badgeColor =
        diffDays === 0 ? "#FBBF24" : diffDays === 1 ? "#ECD29E" : "#B8A3E3";
      const cardBorder = diffDays <= 1 ? "#433263" : "#2E2245";
      const cleanTitle = ev.title.trim() || "นัดสำคัญ";
      const statusText = ev.remindedAt
        ? "แจ้งเตือนแล้ว"
        : "รอส่งการ์ดเตือน 08:00–10:30 น.";
      const statusColor = ev.remindedAt ? "#6EC29C" : "#B0A2C6";

      bodyContents.push({
        type: "box",
        layout: "vertical",
        backgroundColor: "#1E1530",
        borderColor: cardBorder,
        borderWidth: "1px",
        cornerRadius: "10px",
        paddingAll: "12px",
        contents: [
          {
            type: "box",
            layout: "horizontal",
            alignItems: "center",
            spacing: "sm",
            contents: [
              {
                type: "box",
                layout: "vertical",
                flex: 0,
                backgroundColor: badgeBg,
                cornerRadius: "6px",
                paddingStart: "8px",
                paddingEnd: "8px",
                paddingTop: "3px",
                paddingBottom: "3px",
                contents: [
                  {
                    type: "text",
                    text: countdownLabel,
                    size: "xxs",
                    weight: "bold",
                    color: badgeColor
                  }
                ]
              },
              {
                type: "text",
                text: formatThaiCalendarDate(ev.eventDate),
                size: "xxs",
                weight: "bold",
                color: "#ECD29E",
                flex: 1,
                wrap: true
              },
              {
                type: "box",
                layout: "vertical",
                flex: 0,
                backgroundColor: "#27131D",
                borderColor: "#7F3342",
                borderWidth: "1px",
                cornerRadius: "6px",
                paddingStart: "8px",
                paddingEnd: "8px",
                paddingTop: "3px",
                paddingBottom: "3px",
                action: {
                  type: "postback",
                  label: "ลบนัด",
                  data: `action=delete_event&eid=${encodeURIComponent(ev.id)}`
                },
                contents: [
                  {
                    type: "text",
                    text: "ลบ",
                    size: "xxs",
                    weight: "bold",
                    color: "#F6A5AE",
                    align: "center"
                  }
                ]
              }
            ]
          },
          {
            type: "text",
            text: cleanTitle,
            size: "xs",
            weight: "bold",
            color: "#F5F0FA",
            wrap: true,
            margin: "sm"
          },
          {
            type: "text",
            text: statusText,
            size: "xxs",
            color: statusColor,
            wrap: true,
            margin: "xs"
          }
        ]
      });
    }
  }

  const footerContents: Record<string, unknown>[] = [];
  if (cleanLiff) {
    footerContents.push({
      type: "box",
      layout: "vertical",
      backgroundColor: "#140E20",
      borderColor: "#433263",
      borderWidth: "1px",
      cornerRadius: "8px",
      paddingAll: "10px",
      action: {
        type: "uri",
        label: "เปิดสมุดบันทึกดวง",
        uri: `${cleanLiff}${sep}tab=history`
      },
      contents: [
        {
          type: "text",
          text: "เปิดสมุดบันทึกดวง",
          size: "xs",
          weight: "bold",
          color: "#ECD29E",
          align: "center"
        }
      ]
    });
  }
  footerContents.push({
    type: "text",
    text: "พิมพ์เพิ่มนัดใหม่ได้ทันที เช่น '15/12 สัมภาษณ์งาน 10 โมง'",
    size: "xxs",
    color: "#B0A2C6",
    align: "center",
    wrap: true
  });

  const altText =
    activeEvents.length === 0
      ? "รายการนัด & เตือนความจำ Mootiverse · ยังไม่มีนัดค้างค่ะ"
      : `รายการนัด & เตือนความจำ (${activeEvents.length} รายการ): ${activeEvents
          .slice(0, 2)
          .map((e) => e.ev.title.trim())
          .filter(Boolean)
          .join(", ")}`.slice(0, 380);

  return {
    type: "flex",
    altText,
    contents: {
      type: "bubble",
      size: "mega",
      styles: {
        header: { backgroundColor: "#0B0712" },
        body: { backgroundColor: "#140E20" },
        footer: { backgroundColor: "#0B0712" }
      },
      header: buildMootiverseFlexHeader(
        "รายการนัด & เตือนความจำ",
        headerSubtitle,
        base
      ),
      body: {
        type: "box",
        layout: "vertical",
        paddingAll: "16px",
        spacing: "sm",
        contents: bodyContents
      },
      footer: {
        type: "box",
        layout: "vertical",
        paddingAll: "14px",
        spacing: "sm",
        contents: footerContents
      }
    }
  };
}
