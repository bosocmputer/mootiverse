import dotenv from "dotenv";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "../../..");

// Load root .env optionally so health/provider checks work even before keys are filled
dotenv.config({ path: path.join(repoRoot, ".env") });

const booleanWithDefault = (defaultValue: boolean) =>
  z
    .string()
    .optional()
    .transform((val) => {
      if (val === undefined || val === "") return defaultValue;
      return val.toLowerCase() === "true" || val === "1";
    });

const envSchema = z.object({
  HOST: z.string().default("127.0.0.1"),
  PORT: z.coerce.number().int().positive().default(4100),
  DATABASE_URL: z.string().default(""),
  VOICE_PROVIDER: z.enum(["gemini", "openai"]).default("gemini"),
  ALLOW_VOICE_PROVIDER_SWITCH: booleanWithDefault(true),
  GEMINI_API_KEY: z.string().default(""),
  GEMINI_TEXT_MODEL: z
    .string()
    .default("gemini-3.5-flash-lite")
    .transform((m) =>
      m.trim() === "gemini-2.5-flash" ? "gemini-3.5-flash-lite" : m.trim()
    ),
  GEMINI_LIVE_MODEL: z
    .string()
    .default("gemini-2.5-flash-native-audio-preview-12-2025"),
  GEMINI_LIVE_VOICE: z.string().default("Aoede"),
  OPENAI_API_KEY: z.string().default(""),
  OPENAI_REALTIME_MODEL: z.string().default("gpt-realtime-mini"),
  OPENAI_REALTIME_VOICE: z.string().default("coral"),
  LINE_CHANNEL_SECRET: z.string().default(""),
  LINE_CHANNEL_ACCESS_TOKEN: z.string().default(""),
  LINE_LOGIN_CHANNEL_ID: z.string().default(""),
  PUBLIC_LIFF_URL: z.string().default(""),
  PUBLIC_APP_URL: z.string().default("https://mutelive.truebalance-audit.com"),
  BETA_DAILY_CHAT_LIMIT: z.coerce.number().int().min(1).max(500).default(30),
  BETA_DAILY_SESSION_LIMIT: z.coerce.number().int().min(1).max(50).default(2),
  BETA_MAX_SESSION_SECONDS: z.coerce.number().int().min(30).max(600).default(180),
  BETA_AUTO_ALLOW_NEW_USERS: booleanWithDefault(false),
  ADMIN_LINE_USER_IDS: z.string().default("")
});

export const env = envSchema.parse(process.env);
export { repoRoot };

export function isAdminLineUser(lineUserId: string): boolean {
  const cleanId = lineUserId.trim();
  if (!cleanId) return false;
  const allowlist = env.ADMIN_LINE_USER_IDS.split(",")
    .map((id) => id.trim())
    .filter((id) => id.length > 0);
  return allowlist.includes(cleanId);
}
