import {
  ArrowLeft,
  ExternalLink,
  HeartHandshake,
  LogIn,
  Phone,
  Send,
  ShieldAlert,
  Sparkles
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { FortuneTellerProfile } from "../lib/tellers";

interface CompanionMessageItem {
  id: string;
  role: "user" | "assistant";
  text: string;
  isCrisis?: boolean;
}

interface CompanionApiResponse {
  reply?: string;
  isCrisis?: boolean;
  remainingChats?: number;
  error?: string;
}

export interface CompanionChatModeProps {
  idToken: string | null;
  isLoggedIn: boolean;
  liffIdConfigured: boolean;
  initialTopic: string | null;
  blockedReason: string | null;
  teller: FortuneTellerProfile;
  onLogin: () => void;
  onActiveChange?: (active: boolean) => void;
  onBackToHome: () => void;
  onStartVoiceCall: () => void;
}

const STARTER_CHIPS = [
  "ช่วงนี้เหนื่อยกับงานมาก",
  "นอนไม่หลับ คิดวนไปหมด",
  "รู้สึกเหงา ไม่มีคนคุยด้วย",
  "แค่อยากระบายเฉยๆ"
] as const;

export function CompanionChatMode({
  idToken,
  isLoggedIn,
  liffIdConfigured,
  initialTopic,
  blockedReason,
  teller,
  onLogin,
  onActiveChange,
  onBackToHome,
  onStartVoiceCall
}: CompanionChatModeProps) {
  const [messages, setMessages] = useState<CompanionMessageItem[]>(() => [
    {
      id: "ounjai-welcome",
      role: "assistant",
      text: initialTopic
        ? `สวัสดีค่ะ อุ่นใจรับฟังอยู่ตรงนี้นะคะ เห็นว่าคุณมีเรื่อง "${initialTopic}" ที่อยากระบาย เล่าเท่าที่สบายใจได้เลยค่ะ ไม่ต้องรีบเรียบเรียงนะ`
        : "สวัสดีค่ะ อุ่นใจรับฟังอยู่ตรงนี้นะคะ วันนี้เป็นยังไงบ้างคะ ถ้ามีเรื่องอะไรที่หนักใจ เหนื่อย หรือแค่อยากหาคนนั่งฟังเฉยๆ พิมพ์เล่ามาได้เลยค่ะ"
    }
  ]);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [remainingChats, setRemainingChats] = useState<number | null>(null);
  const [crisisActive, setCrisisActive] = useState(false);
  const listEndRef = useRef<HTMLDivElement | null>(null);

  const needsLogin = liffIdConfigured && (!isLoggedIn || !idToken);

  useEffect(() => {
    onActiveChange?.(messages.length > 1);
  }, [messages.length, onActiveChange]);

  useEffect(() => {
    listEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, sending]);

  const sendMessage = async (rawText: string) => {
    const clean = rawText.trim();
    if (!clean || sending || !idToken) return;

    const userMsg: CompanionMessageItem = {
      id: `u-${Date.now()}`,
      role: "user",
      text: clean
    };
    const nextHistory = messages
      .filter((m) => m.id !== "ounjai-welcome" && !m.isCrisis)
      .slice(-12)
      .map((m) => ({ role: m.role, text: m.text }));

    setMessages((prev) => [...prev, userMsg]);
    setDraft("");
    setErrorMsg(null);
    setSending(true);

    try {
      const res = await fetch("/api/sessions/companion/chat", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${idToken}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          message: clean,
          history: nextHistory
        })
      });
      const body = (await res.json().catch(() => null)) as CompanionApiResponse | null;
      if (!res.ok || !body?.reply) {
        throw new Error(body?.error || `ส่งข้อความไม่สำเร็จ (${res.status})`);
      }

      if (typeof body.remainingChats === "number") {
        setRemainingChats(body.remainingChats);
      }
      if (body.isCrisis) {
        setCrisisActive(true);
      }

      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: "assistant",
          text: body.reply!,
          isCrisis: Boolean(body.isCrisis)
        }
      ]);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="flex flex-1 flex-col gap-3 pb-4">
      {/* Header Card */}
      <div className="rounded-2xl border border-[#6EC29C]/40 bg-[#0E221D]/90 p-3.5 text-left">
        <div className="flex items-center justify-between gap-2.5">
          <div className="flex min-w-0 items-center gap-2.5">
            <img
              src={teller.avatarUrl}
              alt={teller.name}
              className="h-11 w-11 shrink-0 rounded-full object-cover object-top ring-1 ring-[#6EC29C]/70"
            />
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <HeartHandshake className="h-3.5 w-3.5 shrink-0 text-[#6EC29C]" />
                <h3 className="font-display truncate text-base font-semibold text-[#F5F0FA]">
                  {teller.name}
                </h3>
              </div>
              <p className="truncate text-[11px] text-[#9EE3C4]">
                มุมพักใจ · รับฟังไม่ตัดสิน · ไม่มีการดูดวง
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={Boolean(blockedReason)}
            onClick={onStartVoiceCall}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-[#6EC29C]/55 bg-[#132B24] px-3 py-2 text-[11px] font-semibold text-[#9EE3C4] transition hover:bg-[#193A30] disabled:opacity-45"
          >
            <Phone className="h-3.5 w-3.5" />
            <span>โทรคุยสด</span>
          </button>
        </div>

        {/* Non-Medical AI Transparency + Direct 1323 Support Links */}
        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-[#6EC29C]/20 pt-2.5 text-[10px] text-[#D9CFE8]">
          <span>
            เพื่อนรับฟัง AI เบื้องต้น (ไม่ใช่แพทย์หรือนักจิตวิทยา)
          </span>
          <div className="flex items-center gap-2">
            <a
              href="tel:1323"
              className="inline-flex items-center gap-1 rounded-lg bg-[#6EC29C]/15 px-2 py-0.5 font-semibold text-[#6EC29C] hover:bg-[#6EC29C]/25"
            >
              <Phone className="h-2.5 w-2.5" />
              โทร 1323
            </a>
            <a
              href="https://checkin.dmh.go.th/"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 rounded-lg border border-[#2E2245] bg-[#140E20] px-2 py-0.5 text-[#ECD29E] hover:border-[#D4AF6A]/60"
            >
              <span>ประเมินใจ</span>
              <ExternalLink className="h-2.5 w-2.5" />
            </a>
          </div>
        </div>
      </div>

      {/* Persistent Crisis Resource Card whenever Crisis Signal Detected */}
      {crisisActive && (
        <div className="rounded-2xl border border-[#6EC29C] bg-[#0E221D] p-4 text-left shadow-[0_12px_28px_rgba(0,0,0,0.65)]">
          <div className="flex items-start gap-2.5">
            <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-[#6EC29C]" />
            <div className="flex-1 space-y-2.5">
              <div>
                <h4 className="text-sm font-semibold text-[#F5F0FA]">
                  คุณไม่ได้อยู่คนเดียวนะคะ — ช่องทางติดต่อผู้เชี่ยวชาญ 24 ชม.
                </h4>
                <p className="mt-1 text-xs leading-relaxed text-[#D9CFE8]">
                  หากตอนนี้รู้สึกไม่ไหวหรืออยากทำร้ายตัวเอง กรุณาคุยกับผู้เชี่ยวชาญที่มีประสบการณ์โดยตรงทันทีนะคะ ฟรีและเป็นความลับค่ะ
                </p>
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <a
                  href="tel:1323"
                  className="flex items-center justify-center gap-2 rounded-xl bg-[#6EC29C] px-3 py-2.5 text-xs font-semibold text-[#0B0712]"
                >
                  <Phone className="h-3.5 w-3.5" />
                  <span>สายด่วนสุขภาพจิต 1323 (ฟรี 24 ชม.)</span>
                </a>
                <a
                  href="tel:021136789"
                  className="flex items-center justify-center gap-2 rounded-xl border border-[#433263] bg-[#140E20] px-3 py-2.5 text-xs font-semibold text-[#ECD29E]"
                >
                  <Phone className="h-3.5 w-3.5" />
                  <span>สะมาริตันส์ 02-113-6789</span>
                </a>
                <a
                  href="tel:1669"
                  className="flex items-center justify-center gap-2 rounded-xl border border-[#E07A85]/60 bg-[#27131D] px-3 py-2 text-xs font-semibold text-[#F6A5AE]"
                >
                  <Phone className="h-3.5 w-3.5" />
                  <span>ฉุกเฉินการแพทย์ 1669</span>
                </a>
                <a
                  href="https://checkin.dmh.go.th/"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center justify-center gap-1.5 rounded-xl border border-[#2E2245] bg-[#140E20] px-3 py-2 text-xs font-medium text-[#B8A3E3]"
                >
                  <span>แบบประเมินสุขภาพใจ กรมสุขภาพจิต</span>
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Message List */}
      <div className="flex-1 space-y-2.5 overflow-y-auto rounded-2xl border border-[#2E2245] bg-[#140E20]/85 p-3.5">
        {messages.map((msg) => (
          <div
            key={msg.id}
            className={`flex ${msg.role === "user" ? "justify-end" : "justify-start"}`}
          >
            <div
              className={`max-w-[88%] whitespace-pre-line rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed ${
                msg.role === "user"
                  ? "bg-[#1E1530] text-[#F5F0FA] ring-1 ring-[#433263]"
                  : msg.isCrisis
                    ? "border border-[#6EC29C]/60 bg-[#0E221D] text-[#F5F0FA]"
                    : "border border-[#2E2245] bg-[#0B0712]/80 text-[#E5DDF2]"
              }`}
            >
              {msg.text}
            </div>
          </div>
        ))}

        {sending && (
          <div className="flex justify-start">
            <div className="inline-flex items-center gap-1.5 rounded-2xl border border-[#2E2245] bg-[#0B0712]/80 px-3.5 py-2 text-xs text-[#9EE3C4]">
              <Sparkles className="h-3.5 w-3.5 animate-pulse" />
              <span>อุ่นใจกำลังรับฟังและเรียบเรียงคำตอบ...</span>
            </div>
          </div>
        )}
        <div ref={listEndRef} />
      </div>

      {/* Starter Prompts before first message */}
      {messages.length <= 1 && !needsLogin && (
        <div className="flex flex-wrap gap-1.5">
          {STARTER_CHIPS.map((chip) => (
            <button
              key={chip}
              type="button"
              disabled={sending}
              onClick={() => void sendMessage(chip)}
              className="rounded-full border border-[#6EC29C]/35 bg-[#10221C]/80 px-3 py-1.5 text-[11px] text-[#9EE3C4] transition hover:border-[#6EC29C] hover:bg-[#132B24] disabled:opacity-45"
            >
              {chip}
            </button>
          ))}
        </div>
      )}

      {errorMsg && (
        <div className="rounded-xl border border-[#E07A85]/50 bg-[#27131D] px-3 py-2 text-xs text-[#F6A5AE]">
          {errorMsg}
        </div>
      )}

      {/* Input / Login Footer */}
      {needsLogin ? (
        <button
          type="button"
          onClick={onLogin}
          className="flex w-full items-center justify-center gap-2 rounded-2xl bg-[#6EC29C] py-3.5 text-sm font-semibold text-[#0B0712]"
        >
          <LogIn className="h-4 w-4" /> เข้าสู่ระบบด้วย LINE เพื่อคุยกับอุ่นใจ
        </button>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void sendMessage(draft);
          }}
          className="space-y-1.5"
        >
          <div className="flex items-end gap-2 rounded-2xl border border-[#2E2245] bg-[#140E20] p-2">
            <textarea
              rows={2}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  void sendMessage(draft);
                }
              }}
              maxLength={1200}
              placeholder="พิมพ์เล่าเรื่องที่อยู่ในใจให้อุ่นใจฟังได้เต็มที่เลยค่ะ..."
              className="max-h-28 flex-1 resize-none bg-transparent px-1.5 py-1 text-xs leading-relaxed text-[#F5F0FA] placeholder-[#8E80A8] focus:outline-none"
            />
            <button
              type="submit"
              disabled={sending || !draft.trim()}
              aria-label="ส่งข้อความ"
              className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#6EC29C] text-[#0B0712] transition hover:opacity-95 disabled:opacity-40"
            >
              <Send className="h-4 w-4" />
            </button>
          </div>
          <div className="flex items-center justify-between px-1 text-[10px] text-[#8E80A8]">
            <button
              type="button"
              onClick={onBackToHome}
              className="inline-flex items-center gap-1 text-[#B0A2C6] hover:text-[#ECD29E]"
            >
              <ArrowLeft className="h-3 w-3" /> กลับหน้าหลัก
            </button>
            {remainingChats !== null && (
              <span className="tabular-nums">คุยข้อความวันนี้เหลือ {remainingChats} ครั้ง</span>
            )}
          </div>
        </form>
      )}
    </div>
  );
}
