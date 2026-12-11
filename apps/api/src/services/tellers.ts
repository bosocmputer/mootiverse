import { getPool, isDbConfigured } from "../db/pool.js";

export type DisciplineSlug = string;

export interface FortuneTellerRegistryItem {
  id: string;
  name: string;
  discipline: DisciplineSlug;
  voiceId: string | null;
  avatarUrl: string | null;
  isActive: boolean;
  metadata: Record<string, unknown>;
}

export interface TellerDisplayInfo {
  id: string;
  name: string;
  shortName: string;
  discipline: DisciplineSlug;
  avatarPath: string;
}

export const TELLER_ID_REGEX = /^[a-z][a-z0-9_-]{1,31}$/;
export const DISCIPLINE_SLUG_REGEX = /^[a-z][a-z0-9_]{1,31}$/;

const TELLER_CACHE_TTL_MS = 30_000;

const DEFAULT_TELLER_ITEMS: FortuneTellerRegistryItem[] = [
  {
    id: "pan",
    name: "หมอดูคำออย",
    discipline: "palmistry",
    voiceId: "Sulafat",
    avatarUrl: "/images/mordoo_khamoi.jpg",
    isActive: true,
    metadata: {
      badge: "หัตถศาสตร์ · ดูลายมือ",
      cadence_badge: "แนะนำทุก 1–3 เดือน",
      best_for: "เช็กพื้นดวง โครงสร้างชีวิต สุขภาพ & จุดเปลี่ยน",
      recommended_cadence:
        "เส้นลายมือค่อยๆ เปลี่ยนทุก 1–3 เดือน (สลับข้างมือหรือคุยเรื่องใหม่ได้ตลอด)",
      description:
        "สแกนฝ่ามือวิเคราะห์ 4 เส้นหลัก พร้อมขีดเส้นอธิบายทีละเส้นและโทรคุยสดต่อได้",
      capabilities: {
        voice: true,
        silent: true,
        tools: ["trigger_palm_scan"]
      }
    }
  },
  {
    id: "seer",
    name: "เซีย (Seer)",
    discipline: "tarot",
    voiceId: "Kore",
    avatarUrl: "/images/seer.jpg",
    isActive: true,
    metadata: {
      badge: "ไพ่ทาโร่ 78 ใบ",
      cadence_badge: "รายสัปดาห์ · คำถามใหม่",
      best_for: "คำถามเฉพาะหน้า ตัดสินใจเรื่องงาน เงิน ความรัก",
      recommended_cadence:
        "เหมาะเมื่อมีคำถามใหม่หรือเช็กรายสัปดาห์ (เรื่องเดิมไม่ควรถามซ้ำถี่ในวันเดียว)",
      description:
        "ผู้หยั่งรู้แห่งมูติเวิร์ส — เปิดไพ่ทาโร่ 78 ใบ สนทนาสดและพิมพ์ถามเจาะลึก",
      capabilities: {
        voice: true,
        silent: true,
        tools: ["trigger_card_draw"]
      }
    }
  },
  {
    id: "ounjai",
    name: "อุ่นใจ (Ounjai)",
    discipline: "companion",
    voiceId: "Vindemiatrix",
    avatarUrl: "/images/ounjai.jpg",
    isActive: true,
    metadata: {
      short_name: "อุ่นใจ",
      badge: "มุมพักใจ · รับฟังไม่ตัดสิน",
      cadence_badge: "คุยได้ทุกวัน · 24 ชม.",
      best_for: "ระบายความอึดอัด เครียด เหนื่อยใจ หาคนรับฟังโดยไม่ดูดวง",
      recommended_cadence: "พื้นที่ปลอดภัยคุยได้ทุกเมื่อที่รู้สึกหนักใจ (ไม่ใช้ดูดวง)",
      description:
        "เพื่อนรับฟังด้วยหัวใจที่ไม่ตัดสิน แยกจากห้องดูดวง ใช้คุยระบายหรือขอคำปรึกษาเบื้องต้นได้ทั้งพิมพ์และโทรสด",
      capabilities: {
        voice: true,
        silent: true,
        tools: []
      }
    }
  }
];

const DEFAULT_TELLER_BY_ID = new Map<string, FortuneTellerRegistryItem>(
  DEFAULT_TELLER_ITEMS.map((item) => [item.id, item])
);

let cachedTellers: { items: FortuneTellerRegistryItem[]; expiresAt: number } | null = null;

function cloneDefaultTellers(): FortuneTellerRegistryItem[] {
  return DEFAULT_TELLER_ITEMS.map((item) => ({
    ...item,
    metadata: { ...item.metadata }
  }));
}

function normalizeMetadata(
  raw: unknown,
  id: string
): Record<string, unknown> {
  const fallback = DEFAULT_TELLER_BY_ID.get(id)?.metadata ?? {};
  if (raw && typeof raw === "object" && !Array.isArray(raw)) {
    const obj = raw as Record<string, unknown>;
    return Object.keys(obj).length > 0 ? obj : { ...fallback };
  }
  return { ...fallback };
}

function deriveShortName(item: FortuneTellerRegistryItem): string {
  const metaShort = item.metadata?.short_name;
  if (typeof metaShort === "string" && metaShort.trim().length > 0) {
    return metaShort.trim();
  }
  if (item.id === "pan") return "คำออย";
  if (item.id === "seer") return "เซีย";
  if (item.id === "ounjai") return "อุ่นใจ";
  const stripped = item.name.replace(/\s*\([^)]*\)\s*/g, "").trim();
  return stripped || item.name;
}

export function clearTellerRegistryCache(): void {
  cachedTellers = null;
}

interface TellerDbRow {
  id: string;
  name: string;
  discipline: string;
  voice_id: string | null;
  avatar_url: string | null;
  is_active: boolean;
  metadata?: unknown;
}

/**
 * Fetches active fortune tellers from `public.fortune_tellers` with a 30s in-memory cache.
 * Falls back cleanly to default `pan` & `seer` entries if DB is unavailable or `metadata` is missing.
 */
export async function getActiveFortuneTellers(): Promise<FortuneTellerRegistryItem[]> {
  const now = Date.now();
  if (cachedTellers && now < cachedTellers.expiresAt) {
    return cachedTellers.items;
  }

  if (!isDbConfigured()) {
    const defaults = cloneDefaultTellers();
    cachedTellers = { items: defaults, expiresAt: now + TELLER_CACHE_TTL_MS };
    return defaults;
  }

  try {
    const pool = getPool();
    let rows: TellerDbRow[];
    try {
      const res = await pool.query<TellerDbRow>(
        `select id, name, discipline, voice_id, avatar_url, is_active, metadata
         from public.fortune_tellers
         where is_active = true
         order by created_at asc`
      );
      rows = res.rows;
    } catch (err) {
      const pgCode = (err as { code?: string })?.code;
      if (pgCode !== "42703") {
        throw err;
      }
      // Compatibility fallback before migration 013 adds `metadata`
      const fallbackRes = await pool.query<TellerDbRow>(
        `select id, name, discipline, voice_id, avatar_url, is_active
         from public.fortune_tellers
         where is_active = true
         order by created_at asc`
      );
      rows = fallbackRes.rows;
    }

    const items: FortuneTellerRegistryItem[] = rows.map((row) => ({
      id: row.id,
      name: row.name,
      discipline: row.discipline || "tarot",
      voiceId: row.voice_id ?? null,
      avatarUrl: row.avatar_url ?? DEFAULT_TELLER_BY_ID.get(row.id)?.avatarUrl ?? null,
      isActive: Boolean(row.is_active),
      metadata: normalizeMetadata(row.metadata, row.id)
    }));

    const resolved = items.length > 0 ? items : cloneDefaultTellers();
    cachedTellers = { items: resolved, expiresAt: now + TELLER_CACHE_TTL_MS };
    return resolved;
  } catch (err) {
    console.warn(
      "[Tellers] Falling back to default fortune teller registry:",
      err instanceof Error ? err.message : String(err)
    );
    const defaults = cloneDefaultTellers();
    cachedTellers = { items: defaults, expiresAt: now + TELLER_CACHE_TTL_MS };
    return defaults;
  }
}

export async function getFortuneTellerRegistryItem(
  id: string
): Promise<FortuneTellerRegistryItem | null> {
  const cleanId = id.trim();
  if (!cleanId) return null;
  const tellers = await getActiveFortuneTellers();
  return tellers.find((t) => t.id === cleanId) ?? null;
}

export async function isActiveFortuneTellerId(id: string): Promise<boolean> {
  const item = await getFortuneTellerRegistryItem(id);
  return item !== null;
}

/**
 * Resolves teller display info dynamically from active registry,
 * falling back cleanly by `readingType` or to `seer` / `pan`.
 */
export async function resolveTellerDisplay(
  id?: string | null,
  readingType?: string | null
): Promise<TellerDisplayInfo> {
  const tellers = await getActiveFortuneTellers();
  const cleanId = id?.trim() || "";
  const cleanReadingType = readingType?.trim() || "";

  let matched = cleanId ? tellers.find((t) => t.id === cleanId) : undefined;
  if (!matched && cleanReadingType) {
    matched = tellers.find((t) => t.discipline === cleanReadingType);
  }
  if (!matched) {
    const fallbackId =
      cleanId === "seer" || (!cleanId && cleanReadingType === "tarot")
        ? "seer"
        : cleanId === "ounjai" || (!cleanId && cleanReadingType === "companion")
          ? "ounjai"
          : "pan";
    matched =
      tellers.find((t) => t.id === fallbackId) ??
      DEFAULT_TELLER_BY_ID.get(fallbackId) ??
      DEFAULT_TELLER_ITEMS[0]!;
  }

  return {
    id: matched.id,
    name: matched.name,
    shortName: deriveShortName(matched),
    discipline: cleanReadingType || matched.discipline,
    avatarPath: matched.avatarUrl?.trim() || "/images/mordoo_khamoi.jpg"
  };
}
