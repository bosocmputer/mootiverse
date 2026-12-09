import crypto from "node:crypto";
import { env } from "../env.js";
import type {
  BangkokDateInfo,
  DailyHoroscopePayload,
  ThaiLuckyShirtColors
} from "./daily-horoscope.js";

export interface LineQuickReplyItem {
  type: "action";
  action: Record<string, unknown>;
}

export interface LineQuickReply {
  items: LineQuickReplyItem[];
}

export interface LineTextMessage {
  type: "text";
  text: string;
  quickReply?: LineQuickReply;
}

export interface LineFlexMessage {
  type: "flex";
  altText: string;
  contents: Record<string, unknown>;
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
        label: "ดวง & สีเสื้อวันนี้",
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
const DEFAULT_MOOTIVERSE_MARK_PATH = "/images/mootiverse-mark.png?v=2";

const FALLBACK_PUBLIC_APP_URL = "https://mutelive.truebalance-audit.com";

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
  avatarPath = DEFAULT_KHAMOI_PORTRAIT_PATH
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
    borderColor: "#D4AF6A",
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
        text: "Mootiverse · หัตถศาสตร์ 4 เส้นหลัก",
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
            text: "ถ่ายหรืออัปโหลดภาพฝ่ามือในห้องสแกน เพื่อวิเคราะห์เส้นชีวิต เส้นสมอง เส้นหัวใจ เส้นวาสนา และเนินบนฝ่ามือ พร้อมขีดเส้นอธิบายทีละเส้นค่ะ",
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
    text: "สวัสดีค่ะ ยินดีต้อนรับสู่ Mootiverse (มูติเวิร์ส) นะคะ ตอนนี้ห้องดูดวงส่วนตัวเปิดรับเฉพาะสมาชิกที่ได้รับเชิญอยู่ค่ะ หากต้องการเปิดสิทธิ์สามารถแจ้งทีมงานได้เลยนะคะ"
  };
}

export function buildDailyQuotaMessage(limit: number): LineTextMessage {
  return {
    type: "text",
    text: `วันนี้คุณใช้งานแชทผู้ช่วย Mootiverse (มูติเวิร์ส) ครบโควตา ${limit} ข้อความแล้วนะคะ พักผ่อนก่อน แล้วพรุ่งนี้ค่อยกลับมาคุยกันใหม่นะ`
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
  const caption = isPalm
    ? hasPalmLines
      ? "ผลการวิเคราะห์ลายมือรอบนี้เป็นอย่างไรบ้างคะ?"
      : "การพูดคุยกับหมอดูคำออยรอบนี้เป็นอย่างไรบ้างคะ?"
    : "ผลการดูดวงรอบนี้เป็นอย่างไรบ้างคะ?";
  return buildSessionFeedbackFlexBox({
    caption,
    actionName: "session_fb",
    sessionId,
    options: [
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
  const tellerName =
    (input.tellerName ?? "").trim() || (isPalmistry ? "หมอดูคำออย" : "เซีย (Seer)");
  const tellerAvatarPath =
    input.tellerAvatarPath ??
    (isPalmistry ? DEFAULT_KHAMOI_PORTRAIT_PATH : DEFAULT_SEER_PORTRAIT_PATH);
  const allCards = input.cards ?? [];
  const palmLines = (input.palmLines ?? []).filter(
    (l) => l.nameTh.trim().length > 0 && l.traitSummary.trim().length > 0
  );
  const hasPalmLines = palmLines.length > 0;
  const rawSummary =
    input.summary.trim() ||
    (isPalmistry
      ? hasPalmLines
        ? `บันทึกผลการวิเคราะห์ลายมือกับ${tellerName}เรียบร้อยแล้วนะคะ`
        : `บันทึกบทสนทนาจากการคุยกับ${tellerName}เรียบร้อยแล้วนะคะ`
      : `บันทึกผลคำทำนายจากการคุยกับ${tellerName}เรียบร้อยแล้วนะคะ`);
  const cleanSummary = truncateSmartText(stripLeadingThaiGreeting(rawSummary), 380);
  const cleanCaution = (input.caution ?? "").trim();
  const cleanAdvice = (input.advice ?? "").trim();
  const cleanHeadline =
    (input.headline ?? "").trim() ||
    (isPalmistry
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
  } else if (!isPalmistry && allCards.length > 0) {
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
          text: isPalmistry
            ? hasPalmLines
              ? "ภาพรวมลายมือ"
              : "สรุปการสนทนา"
            : "ภาพรวมคำทำนาย",
          size: "xs",
          weight: "bold",
          color: "#D4AF6A"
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
          text: `คำแนะนำจาก${tellerName}`,
          size: "xxs",
          weight: "bold",
          color: "#ECD29E"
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
    text: isPalmistry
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
      header: { backgroundColor: "#0B0712" },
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

  if (baseUrl) {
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
    altText: `สรุป${isPalmistry ? (hasPalmLines ? "ผลสแกนลายมือ" : "การสนทนา") : "คำทำนาย"}จาก${tellerName}: ${cleanHeadline} — ${cleanSummary}`.slice(0, 380),
    contents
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

function buildColorSwatchRow(
  dotColor: string,
  label: string,
  value: string,
  valueColor = "#F5F0FA"
): Record<string, unknown> {
  return {
    type: "box",
    layout: "horizontal",
    alignItems: "center",
    spacing: "sm",
    contents: [
      {
        type: "box",
        layout: "vertical",
        flex: 0,
        width: "10px",
        height: "10px",
        cornerRadius: "99px",
        backgroundColor: dotColor,
        contents: []
      },
      {
        type: "box",
        layout: "vertical",
        flex: 0,
        width: "76px",
        contents: [
          {
            type: "text",
            text: label,
            size: "xxs",
            weight: "bold",
            color: "#B0A2C6"
          }
        ]
      },
      {
        type: "text",
        text: value,
        flex: 1,
        size: "xs",
        weight: "bold",
        color: valueColor,
        wrap: true
      }
    ]
  };
}

function buildLuckyColorsBox(
  luckyColors: ThaiLuckyShirtColors,
  title = "สีเสื้อมงคลประจำวัน",
  isPersonalized?: boolean
): Record<string, unknown> {
  const contents: Record<string, unknown>[] = [
    {
      type: "text",
      text: title,
      size: "xs",
      weight: "bold",
      color: "#ECD29E",
      wrap: true
    },
    buildColorSwatchRow(luckyColors.workHex, "การงาน", luckyColors.work),
    buildColorSwatchRow(luckyColors.moneyHex, "การเงิน", luckyColors.money),
    buildColorSwatchRow(luckyColors.loveHex, "เมตตา/รัก", luckyColors.love),
    buildColorSwatchRow(
      luckyColors.avoidHex,
      "ควรเลี่ยง",
      luckyColors.avoid,
      "#E07A85"
    )
  ];

  if (isPersonalized === false) {
    contents.push({
      type: "text",
      text: "เพิ่มวันเกิดในสมุดบันทึกดวง เพื่อรับสีเสื้อมงคลเฉพาะวันเกิดคุณค่ะ",
      size: "xxs",
      color: "#B8A3E3",
      wrap: true
    });
  }

  return {
    type: "box",
    layout: "vertical",
    backgroundColor: "#1E1530",
    borderColor: "#2E2245",
    borderWidth: "1px",
    cornerRadius: "12px",
    paddingAll: "12px",
    spacing: "sm",
    contents
  };
}

function buildMorningToggleFooterBox(dailyHoroscopeEnabled: boolean): Record<string, unknown> {
  if (dailyHoroscopeEnabled) {
    return {
      type: "box",
      layout: "vertical",
      paddingTop: "6px",
      paddingBottom: "2px",
      action: {
        type: "message",
        label: "ปิดรับดวงอัตโนมัติตอนเช้า",
        text: "ปิดดวงเช้า"
      },
      contents: [
        {
          type: "text",
          text: "ปิดรับดวงอัตโนมัติตอนเช้า",
          size: "xxs",
          color: "#8E80A8",
          align: "center"
        }
      ]
    };
  }

  return {
    type: "box",
    layout: "vertical",
    backgroundColor: "#140E20",
    borderColor: "#433263",
    borderWidth: "1px",
    cornerRadius: "8px",
    paddingAll: "10px",
    action: {
      type: "message",
      label: "รับดวง+สีเสื้อทุกเช้า 07:30",
      text: "รับดวงเช้า"
    },
    contents: [
      {
        type: "text",
        text: "รับดวง+สีเสื้อทุกเช้า 07:30",
        size: "xs",
        weight: "bold",
        color: "#ECD29E",
        align: "center"
      }
    ]
  };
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
  luckyColors: ThaiLuckyShirtColors;
  luckyColorsTitle?: string;
  isPersonalizedColors?: boolean;
  nickname?: string | null;
  zodiacTh?: string | null;
  dailyHoroscopeEnabled: boolean;
  assetBaseUrl?: string;
}

export function buildDailyHoroscopePickFlexMessage(
  input: DailyHoroscopePickFlexInput
): LineFlexMessage {
  const { dateInfo, luckyColors } = input;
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
    altText: `สีเสื้อมงคล ${dateInfo.formattedDateTh}: การงาน ${luckyColors.work} · แตะเลือกไพ่ประจำวัน 1 ใบ`.slice(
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
        "ดวงและสีเสื้อมงคลวันนี้",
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
          buildLuckyColorsBox(
            luckyColors,
            input.luckyColorsTitle,
            input.isPersonalizedColors
          )
        ]
      },
      footer: {
        type: "box",
        layout: "vertical",
        paddingAll: "14px",
        spacing: "sm",
        contents: [buildMorningToggleFooterBox(input.dailyHoroscopeEnabled)]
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
      ? "ยังไม่เคยสแกนลายมือกับคำออย · ลองเช็ก 4 เส้นหลักในห้องดูดวงได้ทุกเมื่อ"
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

  footerContents.push(buildMorningToggleFooterBox(input.dailyHoroscopeEnabled));

  return {
    type: "flex",
    altText: `ดวงและสีเสื้อมงคล ${horoscope.formattedDateTh}: การงาน ${horoscope.luckyColors.work} | ไพ่ ${cardName}`.slice(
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
        "ดวงและสีเสื้อมงคลวันนี้",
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
          buildLuckyColorsBox(
            horoscope.luckyColors,
            horoscope.luckyColorsTitle,
            horoscope.isPersonalizedColors
          ),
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
  luckyColors?: string[];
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

  if (isPre && Array.isArray(input.luckyColors) && input.luckyColors.length > 0) {
    bodyContents.push({
      type: "box",
      layout: "vertical",
      backgroundColor: "#0B0712",
      borderColor: "#3D2D59",
      borderWidth: "1px",
      cornerRadius: "10px",
      paddingAll: "10px",
      contents: [
        {
          type: "text",
          text: `สีเสื้อมงคลเสริมความมั่นใจ: ${input.luckyColors.join(" / ")}`,
          size: "xs",
          color: "#ECD29E",
          wrap: true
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
