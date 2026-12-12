import {
  EndSensitivity,
  GoogleGenAI,
  Modality,
  StartSensitivity,
  Type
} from "@google/genai";
import { env } from "../env.js";
import { MAE_MOR_PAN_VOICE_PROMPT } from "../prompts/mae-mor-pan.js";
import { getAppSettings } from "./admin.js";
import { logAppEvent } from "./diagnostic-log.js";

export type VoiceProviderId = "gemini" | "openai";
export type VoiceInputMode = "ptt" | "handsfree";

export interface GeminiVoiceOption {
  id: string;
  label: string;
  description: string;
}

export const GEMINI_VOICE_OPTIONS: GeminiVoiceOption[] = [
  { id: "Sulafat", label: "Sulafat", description: "อบอุ่น ใส ชัดเจน (แนะนำ)" },
  { id: "Despina", label: "Despina", description: "นุ่มนวล ลื่นหู สบายใจ" },
  { id: "Vindemiatrix", label: "Vindemiatrix", description: "อ่อนโยน สุภาพ ใจเย็น" },
  { id: "Kore", label: "Kore", description: "คมชัด มั่นใจ น้ำเสียงนิ่ง" },
  { id: "Leda", label: "Leda", description: "สดใส เป็นกันเอง" },
  { id: "Aoede", label: "Aoede", description: "เสียงเดิม (ทุ้ม/ลมหายใจ)" }
];

export const ALLOWED_GEMINI_VOICES = new Set(
  GEMINI_VOICE_OPTIONS.map((v) => v.id)
);

export interface VoiceSessionOptions {
  systemInstruction?: string;
  enableTarotTool?: boolean;
  enablePalmTool?: boolean;
  voice?: string;
  enableAffectiveDialog?: boolean;
  maxSessionSeconds?: number;
}

export interface ProviderInfo {
  id: VoiceProviderId;
  label: string;
  configured: boolean;
  model: string;
  voice: string;
}

export interface GeminiVoiceSessionPayload {
  provider: "gemini";
  token: string;
  model: string;
  voice: string;
  wsUrl: string;
  maxSessionSeconds: number;
}

export interface OpenAIVoiceSessionPayload {
  provider: "openai";
  token: string;
  model: string;
  voice: string;
  webrtcUrl: string;
  maxSessionSeconds: number;
}

export type VoiceSessionPayload =
  | GeminiVoiceSessionPayload
  | OpenAIVoiceSessionPayload;

export class VoiceConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "VoiceConfigError";
  }
}

export class VoiceUpstreamError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "VoiceUpstreamError";
  }
}

function normalizeGeminiModel(model: string): string {
  return model.startsWith("models/") ? model : `models/${model}`;
}

export async function getAvailableProviders(): Promise<{
  defaultProvider: VoiceProviderId;
  allowSwitch: boolean;
  maxSessionSeconds: number;
  companionMaxSessionSeconds: number;
  companionVoice: string;
  providers: ProviderInfo[];
}> {
  const settings = await getAppSettings();
  const activeVoice = ALLOWED_GEMINI_VOICES.has(settings.gemini_voice)
    ? settings.gemini_voice
    : "Sulafat";
  const companionVoice = ALLOWED_GEMINI_VOICES.has(settings.companion_voice)
    ? settings.companion_voice
    : "Despina";

  return {
    defaultProvider: env.VOICE_PROVIDER,
    allowSwitch: env.ALLOW_VOICE_PROVIDER_SWITCH,
    maxSessionSeconds: settings.max_session_seconds || env.BETA_MAX_SESSION_SECONDS,
    companionMaxSessionSeconds: settings.companion_max_session_seconds || 420,
    companionVoice,
    providers: [
      {
        id: "gemini",
        label: "Gemini Live",
        configured: env.GEMINI_API_KEY.trim().length > 0,
        model: env.GEMINI_LIVE_MODEL,
        voice: activeVoice
      },
      {
        id: "openai",
        label: "OpenAI Realtime",
        configured: env.OPENAI_API_KEY.trim().length > 0,
        model: env.OPENAI_REALTIME_MODEL,
        voice: env.OPENAI_REALTIME_VOICE
      }
    ]
  };
}

const triggerCardDrawGeminiTool = {
  name: "trigger_card_draw",
  description:
    "เปิดโต๊ะไพ่ทาโร่ให้ผู้ใช้เลือกไพ่ด้วยตัวเองบนหน้าจอ ให้พูดตอบรับสั้นๆ 1 ประโยคอย่างอบอุ่น (เช่น 'ได้เลยค่ะ เดี๋ยวเปิดสำรับให้ตั้งจิตเลือกนะคะ' — ห้ามถามคำถามอย่าง 'ต้องการดูแบบเจาะจงหรือภาพรวมคะ' ก่อนเปิดไพ่) แล้วเรียกใช้ Tool นี้ทันทีที่ผู้ใช้ระบุหัวข้อหรือคำถามที่อยากดูดวง จากนั้นรอเงียบๆ จนกว่าจะได้ผลไพ่จากระบบ",
  parameters: {
    type: Type.OBJECT,
    properties: {
      spread_type: {
        type: Type.STRING,
        description:
          "รูปแบบการวางไพ่: '1_card' (คำถามสั้น/Yes-No), '3_cards' (โหมดหลัก), หรือ '5_cards' (เจาะลึก)"
      },
      question: {
        type: Type.STRING,
        description: "สรุปคำถามของผู้ใช้สั้นๆ เพื่อแสดงบนหน้าจอเลือกไพ่"
      }
    },
    required: ["spread_type", "question"]
  }
};

const triggerCardDrawOpenAITool = {
  type: "function",
  name: "trigger_card_draw",
  description:
    "เปิดโต๊ะไพ่ทาโร่ให้ผู้ใช้เลือกไพ่ด้วยตัวเองบนหน้าจอ พูดนำสั้นๆ 1 ประโยคแล้วเรียกใช้ทันทีเมื่อผู้ใช้ถามคำถามดูดวงชัดเจนแล้ว (ห้ามถามซ้ำก่อนเรียก)",
  parameters: {
    type: "object",
    properties: {
      spread_type: {
        type: "string",
        enum: ["1_card", "3_cards", "5_cards"]
      },
      question: {
        type: "string"
      }
    },
    required: ["spread_type", "question"]
  }
};

export const triggerPalmScanGeminiTool = {
  name: "trigger_palm_scan",
  description:
    "เปิดกล้องสแกนฝ่ามือบนหน้าจอลูกดวง ให้พูดตอบรับสั้นๆ 1 ประโยคอย่างอบอุ่นก่อน (เช่น 'ได้เลยค่ะ เดี๋ยวคำออยเปิดหน้าสแกนฝ่ามือให้ดูเรื่องนี้กันนะคะ วางฝ่ามือให้ตรงกรอบได้เลยค่ะ') แล้วจึงเรียกใช้ Tool ทันทีที่ลูกดวงพร้อมดูลายมือหรือบอกประเด็นที่อยากดู (ห้ามบอกว่ากำลังดูลายมือให้โดยไม่เรียก tool นี้เด็ดขาด) จากนั้นรอเงียบๆ จนกว่าระบบจะส่งผลลายมือจริงกลับมา",
  parameters: {
    type: Type.OBJECT,
    properties: {
      hand_side: {
        type: Type.STRING,
        description:
          "ข้างมือที่อยากตรวจ: 'right' (มือขวา/ข้างที่ถนัด) หรือ 'left' (มือซ้าย/พื้นดวงเดิม)"
      },
      focus_topic: {
        type: Type.STRING,
        description: "สรุปประเด็นหรือเรื่องที่ลูกดวงอยากดูลายมือสั้นๆ"
      }
    },
    required: ["focus_topic"]
  }
};

export const triggerPalmScanOpenAITool = {
  type: "function",
  name: "trigger_palm_scan",
  description:
    "เปิดกล้องสแกนฝ่ามือบนหน้าจอลูกดวง ให้พูดตอบรับสั้นๆ 1 ประโยคอย่างอบอุ่นก่อน แล้วจึงเรียกใช้ Tool ทันทีที่ลูกดวงพร้อมดูลายมือหรือบอกประเด็นที่อยากดู (ห้ามบอกว่ากำลังดูลายมือให้โดยไม่เรียก tool นี้เด็ดขาด) แล้วรอเงียบๆ จนกว่าระบบจะส่งผลลายมือจริงกลับมา",
  parameters: {
    type: "object",
    properties: {
      hand_side: {
        type: "string",
        enum: ["right", "left"]
      },
      focus_topic: {
        type: "string"
      }
    },
    required: ["focus_topic"]
  }
};

const endReadingSessionGeminiTool = {
  name: "end_reading_session",
  description:
    "จบการดูดวงและวางสายอย่างสุภาพอัตโนมัติ เรียกใช้หลังพูดสรุปปิดท้ายและอวยพรเรียบร้อยแล้ว เฉพาะเมื่อผู้ใช้บอกลาชัดเจน ('สรุปปิดดวง' 'พอแล้ว' 'ขอบคุณครับ วางสายเลย') หรือระบบแจ้งเหลือเวลา 1 นาทีสุดท้ายเท่านั้น ห้ามเรียกเมื่อผู้ใช้แค่ถามเช็กจังหวะ เช่น 'จบหรือยัง' 'จบเนี่ย' 'พูดต่อเลย' 'ยังมีต่อไหม'",
  parameters: {
    type: Type.OBJECT,
    properties: {
      farewell_reason: {
        type: Type.STRING,
        description: "เหตุผลสั้นๆ ที่ปิดรอบ เช่น user_requested_close"
      }
    },
    required: ["farewell_reason"]
  }
};

const endReadingSessionOpenAITool = {
  type: "function",
  name: "end_reading_session",
  description:
    "จบการดูดวงและวางสายอย่างสุภาพอัตโนมัติ เฉพาะเมื่อผู้ใช้บอกให้สรุปปิดดวงหรือบอกลาชัดเจนเท่านั้น ห้ามเรียกเมื่อผู้ใช้ถามเช็กจังหวะว่าพูดจบหรือยัง เช่น 'จบหรือยัง' 'จบเนี่ย' 'พูดต่อเลย'",
  parameters: {
    type: "object",
    properties: {
      farewell_reason: {
        type: "string"
      }
    },
    required: ["farewell_reason"]
  }
};

export function buildGeminiToolsForOptions(options?: VoiceSessionOptions) {
  const functionDeclarations = [];
  if (options?.enableTarotTool) {
    functionDeclarations.push(triggerCardDrawGeminiTool, endReadingSessionGeminiTool);
  } else if (options?.enablePalmTool) {
    functionDeclarations.push(triggerPalmScanGeminiTool, endReadingSessionGeminiTool);
  }
  return functionDeclarations.length > 0 ? [{ functionDeclarations }] : undefined;
}

export function buildOpenAIToolsForOptions(options?: VoiceSessionOptions) {
  if (options?.enableTarotTool) {
    return [triggerCardDrawOpenAITool, endReadingSessionOpenAITool];
  }
  if (options?.enablePalmTool) {
    return [triggerPalmScanOpenAITool, endReadingSessionOpenAITool];
  }
  return undefined;
}

export async function createGeminiLiveSession(
  inputMode: VoiceInputMode = "ptt",
  options?: VoiceSessionOptions
): Promise<GeminiVoiceSessionPayload> {
  const apiKey = env.GEMINI_API_KEY.trim();
  if (!apiKey) {
    throw new VoiceConfigError(
      "GEMINI_API_KEY is not configured in .env. Please add your key to use Gemini Live."
    );
  }

  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: { apiVersion: "v1alpha" }
  });

  const settings =
    options?.voice !== undefined &&
    options?.enableAffectiveDialog !== undefined &&
    options?.maxSessionSeconds !== undefined
      ? null
      : await getAppSettings();
  const effectiveMaxSeconds =
    options?.maxSessionSeconds ??
    settings?.max_session_seconds ??
    env.BETA_MAX_SESSION_SECONDS;

  const now = Date.now();
  const expireTime = new Date(
    now + (effectiveMaxSeconds + 60) * 1000
  ).toISOString();
  const newSessionExpireTime = new Date(now + 60 * 1000).toISOString();
  const model = normalizeGeminiModel(env.GEMINI_LIVE_MODEL);
  const instructionText = options?.systemInstruction ?? MAE_MOR_PAN_VOICE_PROMPT;
  const candidateVoice = options?.voice ?? settings?.gemini_voice ?? "Sulafat";
  const voiceName = ALLOWED_GEMINI_VOICES.has(candidateVoice)
    ? candidateVoice
    : "Sulafat";
  const enableAffectiveDialog =
    options?.enableAffectiveDialog ?? settings?.enable_affective_dialog ?? true;

  const geminiTools = buildGeminiToolsForOptions(options);
  try {
    const tokenResponse = await ai.authTokens.create({
      config: {
        uses: 1,
        expireTime,
        newSessionExpireTime,
        liveConnectConstraints: {
          model,
          config: {
            responseModalities: [Modality.AUDIO],
            temperature: enableAffectiveDialog ? 0.75 : 0.7,
            maxOutputTokens: 4096,
            contextWindowCompression: {
              triggerTokens: "7500",
              slidingWindow: {
                targetTokens: "4200"
              }
            },
            ...(enableAffectiveDialog ? { enableAffectiveDialog: true } : {}),
            thinkingConfig: {
              thinkingBudget: 0
            },
            inputAudioTranscription: {},
            outputAudioTranscription: {},
            realtimeInputConfig: {
              automaticActivityDetection:
                inputMode === "ptt"
                  ? { disabled: true }
                  : {
                      disabled: false,
                      startOfSpeechSensitivity: StartSensitivity.START_SENSITIVITY_HIGH,
                      prefixPaddingMs: 250,
                      endOfSpeechSensitivity: EndSensitivity.END_SENSITIVITY_HIGH,
                      silenceDurationMs: 700
                    }
            },
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: {
                  voiceName
                }
              }
            },
            systemInstruction: {
              parts: [{ text: instructionText }]
            },
            ...(geminiTools ? { tools: geminiTools } : {})
          }
        }
      }
    });

    const token = tokenResponse.name;
    if (!token) {
      throw new VoiceUpstreamError("Gemini authTokens.create returned an empty token.");
    }

    logAppEvent("voice", "gemini_token_minted", {
      model,
      voiceName,
      enableAffectiveDialog,
      effectiveMaxSeconds,
      compressionTrigger: 7500,
      compressionTarget: 4200,
      instructionChars: instructionText.length
    });

    return {
      provider: "gemini",
      token,
      model,
      voice: voiceName,
      wsUrl:
        "wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1alpha.GenerativeService.BidiGenerateContentConstrained",
      maxSessionSeconds: effectiveMaxSeconds
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    logAppEvent(
      "voice",
      "gemini_token_error",
      { model, voiceName, error: message },
      { level: "error" }
    );
    if (error instanceof VoiceUpstreamError) throw error;
    throw new VoiceUpstreamError(`Failed to create Gemini ephemeral token: ${message}`);
  }
}

export async function createOpenAIRealtimeSession(
  options?: VoiceSessionOptions
): Promise<OpenAIVoiceSessionPayload> {
  const apiKey = env.OPENAI_API_KEY.trim();
  if (!apiKey) {
    throw new VoiceConfigError(
      "OPENAI_API_KEY is not configured in .env. Add it to enable OpenAI Realtime."
    );
  }

  const instructionText = options?.systemInstruction ?? MAE_MOR_PAN_VOICE_PROMPT;
  const effectiveMaxSeconds =
    options?.maxSessionSeconds ??
    (await getAppSettings()).max_session_seconds ??
    env.BETA_MAX_SESSION_SECONDS;

  const openAITools = buildOpenAIToolsForOptions(options);
  let response: Response;
  try {
    response = await fetch("https://api.openai.com/v1/realtime/client_secrets", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        expires_after: {
          anchor: "created_at",
          seconds: Math.min(600, effectiveMaxSeconds + 60)
        },
        session: {
          type: "realtime",
          model: env.OPENAI_REALTIME_MODEL,
          instructions: instructionText,
          ...(openAITools ? { tools: openAITools } : {}),
          audio: {
            output: {
              voice: env.OPENAI_REALTIME_VOICE
            }
          }
        }
      })
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new VoiceUpstreamError(`Network error calling OpenAI Realtime: ${message}`);
  }

  if (!response.ok) {
    const errBody = await response.text().catch(() => "");
    throw new VoiceUpstreamError(
      `OpenAI client_secrets returned ${response.status}: ${errBody.slice(0, 300)}`
    );
  }

  const data = (await response.json()) as {
    value?: string;
    client_secret?: { value?: string };
  };
  const token = data.value ?? data.client_secret?.value;

  if (!token) {
    throw new VoiceUpstreamError("OpenAI client_secrets response did not include a token.");
  }

  return {
    provider: "openai",
    token,
    model: env.OPENAI_REALTIME_MODEL,
    voice: env.OPENAI_REALTIME_VOICE,
    webrtcUrl: "https://api.openai.com/v1/realtime/calls",
    maxSessionSeconds: effectiveMaxSeconds
  };
}

export async function createVoiceSession(
  requestedProvider?: VoiceProviderId,
  inputMode: VoiceInputMode = "ptt",
  options?: VoiceSessionOptions
): Promise<VoiceSessionPayload> {
  const provider: VoiceProviderId = requestedProvider ?? env.VOICE_PROVIDER;

  if (
    requestedProvider &&
    requestedProvider !== env.VOICE_PROVIDER &&
    !env.ALLOW_VOICE_PROVIDER_SWITCH
  ) {
    throw new VoiceConfigError(
      `Voice provider switching is disabled. Server is locked to "${env.VOICE_PROVIDER}".`
    );
  }

  return provider === "openai"
    ? createOpenAIRealtimeSession(options)
    : createGeminiLiveSession(inputMode, options);
}

const voicePreviewCache = new Map<string, Buffer>();
const voicePreviewInFlight = new Map<string, Promise<Buffer>>();

function pcm16ToWav(
  pcmBuffer: Buffer,
  sampleRate = 24000,
  channels = 1
): Buffer {
  const bitsPerSample = 16;
  const blockAlign = (channels * bitsPerSample) / 8;
  const byteRate = sampleRate * blockAlign;
  const header = Buffer.alloc(44);

  header.write("RIFF", 0);
  header.writeUInt32LE(36 + pcmBuffer.length, 4);
  header.write("WAVE", 8);
  header.write("fmt ", 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(channels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(bitsPerSample, 34);
  header.write("data", 36);
  header.writeUInt32LE(pcmBuffer.length, 40);

  return Buffer.concat([header, pcmBuffer]);
}

/**
 * Generates and caches a short Thai greeting WAV preview for a Gemini prebuilt voice.
 */
export async function generateVoicePreviewWav(voiceId: string): Promise<Buffer> {
  const cleanVoice = voiceId.trim();
  if (!ALLOWED_GEMINI_VOICES.has(cleanVoice)) {
    throw new VoiceConfigError(`Unsupported Gemini voice: ${cleanVoice}`);
  }

  const cached = voicePreviewCache.get(cleanVoice);
  if (cached) {
    return cached;
  }

  const pending = voicePreviewInFlight.get(cleanVoice);
  if (pending) {
    return pending;
  }

  const apiKey = env.GEMINI_API_KEY.trim();
  if (!apiKey) {
    throw new VoiceConfigError("GEMINI_API_KEY is not configured in .env.");
  }

  const job = (async () => {
    const ai = new GoogleGenAI({ apiKey });
    const response = await ai.models.generateContent({
      model: "gemini-2.5-flash-preview-tts",
      contents: [
        {
          parts: [
            {
              text: "พูดด้วยน้ำเสียงอบอุ่น เป็นกันเอง และเป็นธรรมชาติ: สวัสดีค่ะ คำออยนะคะ ยินดีที่ได้คุยกันวันนี้ ตั้งจิตเลือกไพ่เรื่องที่อยากรู้ได้เลยนะคะ"
            }
          ]
        }
      ],
      config: {
        responseModalities: ["AUDIO"],
        speechConfig: {
          voiceConfig: {
            prebuiltVoiceConfig: { voiceName: cleanVoice }
          }
        }
      }
    });

    const inlineData = response.candidates?.[0]?.content?.parts?.[0]?.inlineData;
    const base64Audio = inlineData?.data;
    if (!base64Audio) {
      throw new VoiceUpstreamError(
        `Gemini TTS did not return audio data for voice ${cleanVoice}.`
      );
    }

    const rateMatch = /rate=(\d+)/.exec(inlineData?.mimeType ?? "");
    const sampleRate = rateMatch ? Number(rateMatch[1]) : 24000;
    const pcmBuffer = Buffer.from(base64Audio, "base64");
    const wav = pcm16ToWav(pcmBuffer, Number.isFinite(sampleRate) ? sampleRate : 24000);
    voicePreviewCache.set(cleanVoice, wav);
    return wav;
  })().finally(() => {
    voicePreviewInFlight.delete(cleanVoice);
  });

  voicePreviewInFlight.set(cleanVoice, job);
  return job;
}
