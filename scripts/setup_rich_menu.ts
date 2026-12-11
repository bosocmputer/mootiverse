import fs from "node:fs";
import path from "node:path";
import { env, repoRoot } from "../apps/api/src/env.js";

const DEFAULT_MENU_NAME = "Mootiverse Sanctuary Menu";
const ADMIN_MENU_NAME = "Mootiverse Admin Sanctuary Menu";
const LEGACY_MANAGED_MENU_NAMES = new Set([
  "MuteLive Sanctuary Menu",
  "MuteLive Admin Sanctuary Menu",
  DEFAULT_MENU_NAME,
  ADMIN_MENU_NAME
]);
const DEFAULT_LIFF_URL = "https://liff.line.me/2012982178-tv5bKCY9";

const MENU_WIDTH = 2500;
const MENU_HEIGHT = 1240;
const HERO_HEIGHT = 680;
const HERO_SPLIT_WIDTH = 1250;
const BOTTOM_HEIGHT = MENU_HEIGHT - HERO_HEIGHT; // 560

interface RichMenuListItem {
  richMenuId: string;
  name?: string;
}

async function lineJson<T>(url: string, init: RequestInit): Promise<T> {
  const token = env.LINE_CHANNEL_ACCESS_TOKEN.trim();
  const res = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(init.headers ?? {})
    },
    signal: AbortSignal.timeout(15_000)
  });

  const text = await res.text();
  if (!res.ok) {
    throw new Error(
      `LINE API ${init.method ?? "GET"} ${url} failed (${res.status}): ${text.slice(0, 300)}`
    );
  }
  return text ? (JSON.parse(text) as T) : ({} as T);
}

async function createAndUploadMenu(params: {
  name: string;
  chatBarText: string;
  areas: Array<{
    bounds: { x: number; y: number; width: number; height: number };
    action: Record<string, unknown>;
  }>;
  imagePath: string;
}): Promise<string> {
  if (!fs.existsSync(params.imagePath)) {
    throw new Error(`Rich menu image not found at ${params.imagePath}`);
  }
  const imageBuffer = fs.readFileSync(params.imagePath);

  const created = await lineJson<{ richMenuId: string }>(
    "https://api.line.me/v2/bot/richmenu",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        size: { width: MENU_WIDTH, height: MENU_HEIGHT },
        selected: true,
        name: params.name,
        chatBarText: params.chatBarText,
        areas: params.areas
      })
    }
  );

  const richMenuId = created.richMenuId;
  if (!richMenuId) {
    throw new Error(`LINE richmenu create returned empty richMenuId for ${params.name}.`);
  }

  const token = env.LINE_CHANNEL_ACCESS_TOKEN.trim();
  const uploadRes = await fetch(
    `https://api-data.line.me/v2/bot/richmenu/${richMenuId}/content`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "image/jpeg"
      },
      body: imageBuffer,
      signal: AbortSignal.timeout(20_000)
    }
  );
  if (!uploadRes.ok) {
    const errText = await uploadRes.text().catch(() => "");
    throw new Error(
      `LINE richmenu image upload failed (${uploadRes.status}): ${errText.slice(0, 300)}`
    );
  }

  return richMenuId;
}

async function main(): Promise<void> {
  if (!env.LINE_CHANNEL_ACCESS_TOKEN.trim()) {
    throw new Error("LINE_CHANNEL_ACCESS_TOKEN is not configured in .env.");
  }

  const liffUrl = env.PUBLIC_LIFF_URL.trim() || DEFAULT_LIFF_URL;
  const sep = liffUrl.includes("?") ? "&" : "?";
  const historyUrl = `${liffUrl}${sep}tab=history`;
  const adminUrl = `${liffUrl}${sep}tab=admin`;

  const adminUserIds = env.ADMIN_LINE_USER_IDS.split(",")
    .map((id) => id.trim())
    .filter((id) => id.length > 0);

  // 1. Delete existing menus with our managed names for clean idempotency
  const listRes = await lineJson<{ richmenus?: RichMenuListItem[] }>(
    "https://api.line.me/v2/bot/richmenu/list",
    { method: "GET" }
  );
  for (const menu of listRes.richmenus ?? []) {
    if (menu.name && LEGACY_MANAGED_MENU_NAMES.has(menu.name)) {
      await lineJson<Record<string, never>>(
        `https://api.line.me/v2/bot/richmenu/${menu.richMenuId}`,
        { method: "DELETE" }
      );
      console.log(`[rich-menu] Removed previous menu (${menu.name}): ${menu.richMenuId}`);
    }
  }

  // 2. Create & publish 5-Zone Split-Hero Default Rich Menu
  const defaultRichMenuId = await createAndUploadMenu({
    name: DEFAULT_MENU_NAME,
    chatBarText: "เมนู·พิมพ์คุย",
    imagePath: path.join(repoRoot, "assets/rich-menu/mutelive-rich-menu.jpg"),
    areas: [
      {
        bounds: { x: 0, y: 0, width: HERO_SPLIT_WIDTH, height: HERO_HEIGHT },
        action: { type: "uri", label: "เข้าห้องดูดวง", uri: liffUrl }
      },
      {
        bounds: { x: HERO_SPLIT_WIDTH, y: 0, width: MENU_WIDTH - HERO_SPLIT_WIDTH, height: HERO_HEIGHT },
        action: { type: "message", label: "มุมพักใจ คุยกับอุ่นใจ", text: "เปิดมุมพักใจ" }
      },
      {
        bounds: { x: 0, y: HERO_HEIGHT, width: 833, height: BOTTOM_HEIGHT },
        action: { type: "message", label: "พิมพ์คุยในแชตนี้", text: "พิมพ์คุยในแชตนี้" }
      },
      {
        bounds: { x: 833, y: HERO_HEIGHT, width: 834, height: BOTTOM_HEIGHT },
        action: { type: "uri", label: "สมุดบันทึกดวง", uri: historyUrl }
      },
      {
        bounds: { x: 1667, y: HERO_HEIGHT, width: 833, height: BOTTOM_HEIGHT },
        action: {
          type: "message",
          label: "ดวงประจำวัน",
          text: "ดวงวันนี้"
        }
      }
    ]
  });

  await lineJson<Record<string, never>>(
    `https://api.line.me/v2/bot/user/all/richmenu/${defaultRichMenuId}`,
    { method: "POST" }
  );

  const activeDefault = await lineJson<{ richMenuId?: string }>(
    "https://api.line.me/v2/bot/user/all/richmenu",
    { method: "GET" }
  );
  if (activeDefault.richMenuId !== defaultRichMenuId) {
    throw new Error(
      `Default verification mismatch: expected ${defaultRichMenuId}, got ${activeDefault.richMenuId}`
    );
  }
  console.log(`[rich-menu] Default (${MENU_WIDTH}x${MENU_HEIGHT}) richMenuId=${defaultRichMenuId}`);

  if (adminUserIds.length === 0) {
    console.log("[rich-menu] ADMIN_LINE_USER_IDS is empty; skipping admin rich menu link.");
    return;
  }

  // 3. Create & link 5-Zone Split-Hero Admin Rich Menu for admin LINE user(s)
  const adminRichMenuId = await createAndUploadMenu({
    name: ADMIN_MENU_NAME,
    chatBarText: "เมนู·พิมพ์คุย",
    imagePath: path.join(repoRoot, "assets/rich-menu/mutelive-rich-menu-admin.jpg"),
    areas: [
      {
        bounds: { x: 0, y: 0, width: HERO_SPLIT_WIDTH, height: HERO_HEIGHT },
        action: { type: "uri", label: "เข้าห้องดูดวง", uri: liffUrl }
      },
      {
        bounds: { x: HERO_SPLIT_WIDTH, y: 0, width: MENU_WIDTH - HERO_SPLIT_WIDTH, height: HERO_HEIGHT },
        action: { type: "message", label: "มุมพักใจ คุยกับอุ่นใจ", text: "เปิดมุมพักใจ" }
      },
      {
        bounds: { x: 0, y: HERO_HEIGHT, width: 833, height: BOTTOM_HEIGHT },
        action: { type: "message", label: "พิมพ์คุยในแชตนี้", text: "พิมพ์คุยในแชตนี้" }
      },
      {
        bounds: { x: 833, y: HERO_HEIGHT, width: 834, height: BOTTOM_HEIGHT },
        action: { type: "uri", label: "สมุดบันทึกดวง", uri: historyUrl }
      },
      {
        bounds: { x: 1667, y: HERO_HEIGHT, width: 833, height: BOTTOM_HEIGHT },
        action: { type: "uri", label: "จัดการระบบ", uri: adminUrl }
      }
    ]
  });

  for (const adminUserId of adminUserIds) {
    await lineJson<Record<string, never>>(
      `https://api.line.me/v2/bot/user/${encodeURIComponent(adminUserId)}/richmenu/${adminRichMenuId}`,
      { method: "POST" }
    );
    const linked = await lineJson<{ richMenuId?: string }>(
      `https://api.line.me/v2/bot/user/${encodeURIComponent(adminUserId)}/richmenu`,
      { method: "GET" }
    );
    if (linked.richMenuId !== adminRichMenuId) {
      throw new Error(
        `Admin menu verification mismatch for ${adminUserId}: expected ${adminRichMenuId}, got ${linked.richMenuId}`
      );
    }
    console.log(
      `[rich-menu] Admin (${MENU_WIDTH}x${MENU_HEIGHT}) richMenuId=${adminRichMenuId} linked & verified for ...${adminUserId.slice(-6)}`
    );
  }
}

main().catch((err) => {
  console.error("[rich-menu] ERROR:", err);
  process.exit(1);
});
