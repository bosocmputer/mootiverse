import {
  ArrowLeft,
  BookOpen,
  CheckCircle2,
  Heart,
  History,
  Layers,
  LogIn,
  MessageCircle,
  MessageSquare,
  RotateCcw,
  Send,
  Share2,
  Sparkles
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { SpreadType } from "../hooks/useGeminiLive";
import { DEFAULT_SPREADS } from "../hooks/useVoiceRoom";
import { flushLineSummary } from "../lib/session-summary";
import type { ShareCardData } from "../lib/share-card-canvas";
import { type FortuneTellerProfile, getFortuneTeller } from "../lib/tellers";
import { MysticLoadingOverlay } from "./MysticLoadingOverlay";
import { SessionFeedbackCard } from "./SessionFeedbackCard";
import { InlineShareCard, ShareCardModal } from "./ShareCardModal";
import {
  type RevealedTarotCard,
  TarotBoard,
  type TarotPick
} from "./TarotBoard";

interface TextTarotModeProps {
  idToken: string | null;
  isLoggedIn: boolean;
  liffIdConfigured: boolean;
  initialTopic: string | null;
  blockedReason?: string | null;
  teller?: FortuneTellerProfile;
  userProfile?: {
    nickname: string | null;
    birth_date: string | null;
    astrology?: { zodiacTh?: string; label?: string } | null;
  } | null;
  isInClient?: boolean;
  onLogin: () => void;
  onCloseWindow?: () => void;
  onActiveChange?: (active: boolean) => void;
  onBackToHome?: () => void;
  onOpenHistory?: () => void;
  onSessionCompleted?: () => void;
}

interface FollowUpEntry {
  id: string;
  role: "user" | "assistant";
  text: string;
}

const SPREAD_ORDER: SpreadType[] = ["1_card", "3_cards", "5_cards", "10_cards"];

const THAI_ZODIAC_LIST = [
  { sign: "ราศีมังกร", range: "14 ม.ค.–12 ก.พ." },
  { sign: "ราศีกุมภ์", range: "13 ก.พ.–13 มี.ค." },
  { sign: "ราศีมีน", range: "14 มี.ค.–12 เม.ย." },
  { sign: "ราศีเมษ", range: "13 เม.ย.–13 พ.ค." },
  { sign: "ราศีพฤษภ", range: "14 พ.ค.–13 มิ.ย." },
  { sign: "ราศีเมถุน", range: "14 มิ.ย.–14 ก.ค." },
  { sign: "ราศีกรกฎ", range: "15 ก.ค.–16 ส.ค." },
  { sign: "ราศีสิงห์", range: "17 ส.ค.–16 ก.ย." },
  { sign: "ราศีกันย์", range: "17 ก.ย.–16 ต.ค." },
  { sign: "ราศีตุลย์", range: "17 ต.ค.–15 พ.ย." },
  { sign: "ราศีพิจิก", range: "16 พ.ย.–15 ธ.ค." },
  { sign: "ราศีธนู", range: "16 ธ.ค.–13 ม.ค." }
] as const;

const QUICK_TOPIC_CHIPS = [
  {
    label: "การงาน",
    question: "ช่วงนี้ดวงการงานและโอกาสก้าวหน้าจะเป็นอย่างไรบ้าง"
  },
  {
    label: "การเงิน",
    question: "ช่วงนี้การเงินและสภาพคล่องจะเป็นอย่างไร มีอะไรต้องระวังไหม"
  },
  {
    label: "โชคลาภ",
    question: "ช่วงนี้มีเกณฑ์โชคลาภหรือโอกาสดีๆ เข้ามาบ้างไหม"
  },
  {
    label: "ความรัก",
    question: "ช่วงนี้ดวงความรักและความสัมพันธ์จะเป็นอย่างไรบ้าง"
  },
  {
    label: "สุขภาพ",
    question: "ช่วงนี้พลังงานสุขภาพ ความเหนื่อยล้า และการดูแลตัวเองควรระวังเรื่องไหน"
  },
  {
    label: "ครอบครัว",
    question: "ช่วงนี้เรื่องครอบครัวและคนใกล้ชิดเป็นอย่างไรบ้าง มีอะไรควรใส่ใจไหม"
  },
  {
    label: "สิ่งที่ต้องระวัง",
    question: "ช่วงนี้มีเรื่องอะไรที่ต้องระวังเป็นพิเศษบ้าง"
  },
  {
    label: "วิธีแก้เคล็ด",
    question: "ช่วงนี้ควรเสริมดวงหรือแก้เคล็ดอย่างไรให้ชีวิตราบรื่นขึ้น"
  }
] as const;

function extractReadingSummaryFallback(raw: string): string {
  const clean = raw.trim();
  if (!clean) return "";
  const isClosingPrompt = (text: string) =>
    /(?:พิมพ์(?:ถาม|บอก|ต่อ)|ถาม(?:ต่อ|เพิ่ม)|ช่วยเจาะลึก|เจาะลึกเพิ่ม|อยากให้[^\n]*ช่วย)/.test(text);

  const summaryMatch = /(?:สรุปภาพรวม(?:และคำแนะนำ)?|สรุปคำตอบ|สรุปดวง)[^:：\n]*[:：]?\s*([\s\S]+)/u.exec(clean);
  if (summaryMatch?.[1]?.trim()) {
    const candidate = summaryMatch[1]
      .split(/\n+/)
      .filter((line) => !isClosingPrompt(line))
      .join(" ")
      .trim();
    if (candidate) return candidate.slice(0, 320);
  }
  const paragraphs = clean
    .split(/\n{2,}|\n/)
    .map((p) => p.trim())
    .filter((p) => p.length > 0 && !p.startsWith("สวัสดี") && !isClosingPrompt(p));
  return (paragraphs.slice(0, 2).join(" ") || clean).slice(0, 320);
}

const QUICK_FOLLOWUP_CHIPS = [
  "สิ่งที่ต้องระวังช่วงนี้",
  "วิธีแก้เคล็ดเสริมดวง",
  "เจาะลึกไพ่ใบเตือน",
  "ช่วงเวลาที่เหมาะสม"
] as const;

export function TextTarotMode({
  idToken,
  isLoggedIn,
  liffIdConfigured,
  initialTopic,
  blockedReason,
  teller = getFortuneTeller("pan"),
  userProfile,
  isInClient,
  onLogin,
  onCloseWindow,
  onActiveChange,
  onBackToHome,
  onOpenHistory,
  onSessionCompleted
}: TextTarotModeProps) {
  const [phase, setPhase] = useState<"setup" | "picking" | "reading" | "done">("setup");
  const [question, setQuestion] = useState(initialTopic?.trim() || "");
  const [spreadType, setSpreadType] = useState<SpreadType>("3_cards");
  const [partnerName, setPartnerName] = useState("");
  const [partnerBirthDate, setPartnerBirthDate] = useState("");
  const [relationshipStatus, setRelationshipStatus] = useState("");
  const [forecastPeriod, setForecastPeriod] = useState<"monthly" | "yearly">("monthly");
  const [zodiacSign, setZodiacSign] = useState(
    () => userProfile?.astrology?.zodiacTh || "ราศีเมษ"
  );
  const [shareData, setShareData] = useState<ShareCardData | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [sendingFollowUp, setSendingFollowUp] = useState(false);
  const [ending, setEnding] = useState(false);
  const [initialShareSummary, setInitialShareSummary] = useState<{
    headline: string;
    overview: string;
    advice: string;
  } | null>(null);
  const [doneSummary, setDoneSummary] = useState<{
    headline: string;
    overview: string;
    advice: string;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [sessionId, setSessionId] = useState<string | null>(null);
  const [revealedCards, setRevealedCards] = useState<RevealedTarotCard[] | null>(null);
  const [readingText, setReadingText] = useState("");
  const [followUps, setFollowUps] = useState<FollowUpEntry[]>([]);
  const [remainingFollowUps, setRemainingFollowUps] = useState(3);
  const [followUpInput, setFollowUpInput] = useState("");

  const activeSessionRef = useRef<string | null>(null);
  const submittingRef = useRef(false);
  const tokenRef = useRef<string | null>(idToken);

  tokenRef.current = idToken;
  activeSessionRef.current = phase === "reading" ? sessionId : null;

  useEffect(() => {
    if (userProfile?.astrology?.zodiacTh) {
      setZodiacSign(userProfile.astrology.zodiacTh);
    }
  }, [userProfile?.astrology?.zodiacTh]);

  useEffect(() => {
    onActiveChange?.(phase !== "setup");
  }, [onActiveChange, phase]);

  useEffect(() => {
    if (!sessionId || !idToken || phase === "setup") return;

    const handleLeave = () => {
      void flushLineSummary(sessionId, idToken, { keepalive: true });
    };
    const handleVisibility = () => {
      if (document.visibilityState === "hidden") {
        handleLeave();
      }
    };

    window.addEventListener("pagehide", handleLeave);
    document.addEventListener("visibilitychange", handleVisibility);
    return () => {
      window.removeEventListener("pagehide", handleLeave);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, [idToken, phase, sessionId]);

  useEffect(() => {
    const cleanupOnLeave = () => {
      const sid = activeSessionRef.current;
      const tok = tokenRef.current;
      if (!sid || !tok) return;
      activeSessionRef.current = null;
      fetch(`/api/sessions/${sid}/end`, {
        method: "POST",
        keepalive: true,
        headers: {
          Authorization: `Bearer ${tok}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({ status: "completed" })
      }).catch(() => {});
    };

    window.addEventListener("pagehide", cleanupOnLeave);
    window.addEventListener("beforeunload", cleanupOnLeave);
    return () => {
      window.removeEventListener("pagehide", cleanupOnLeave);
      window.removeEventListener("beforeunload", cleanupOnLeave);
    };
  }, []);

  const needsLineLogin = liffIdConfigured && !isLoggedIn;
  const activeSpread = DEFAULT_SPREADS[spreadType];

  const handleSelectSpread = (nextId: SpreadType) => {
    setSpreadType(nextId);
    const trimmedQ = question.trim();
    const autoLovePrefix = "ความสัมพันธ์และแนวโน้มความรักระหว่าง";
    const autoZodiacPrefix = "ภาพรวมดวง";
    if (nextId === "love_couple") {
      if (!trimmedQ || trimmedQ.startsWith(autoZodiacPrefix)) {
        const who = partnerName.trim() || "คนพิเศษ";
        setQuestion(`ความสัมพันธ์และแนวโน้มความรักระหว่างฉันกับ${who}จะเป็นอย่างไร`);
      }
    } else if (nextId === "zodiac_forecast") {
      if (!trimmedQ || trimmedQ.startsWith(autoLovePrefix)) {
        const periodTxt = forecastPeriod === "yearly" ? "ประจำปีนี้" : "ประจำเดือนนี้";
        setQuestion(`ภาพรวมดวง${periodTxt}ของ${zodiacSign} ทั้งการงาน การเงิน และความรัก`);
      }
    }
  };

  const handleGoPick = () => {
    setError(null);
    if (blockedReason) {
      setError(blockedReason);
      return;
    }
    if (question.trim().length < 2) {
      setError("กรุณาพิมพ์เรื่องที่อยากถามไพ่ก่อนนะคะ");
      return;
    }
    if (!idToken) {
      setError(`ต้องเข้าสู่ระบบ LINE เพื่อเปิดไพ่กับ${teller.name}`);
      return;
    }
    setPhase("picking");
  };

  const handleStartReading = async (picks: TarotPick[]) => {
    if (!idToken || submittingRef.current) return;
    submittingRef.current = true;
    setSubmitting(true);
    setError(null);
    try {
      const specialContext =
        spreadType === "love_couple"
          ? {
              partnerName: partnerName.trim() || undefined,
              partnerBirthDate: partnerBirthDate.trim() || undefined,
              relationshipStatus: relationshipStatus.trim() || undefined
            }
          : spreadType === "zodiac_forecast"
            ? {
                forecastPeriod,
                zodiacSign
              }
            : undefined;

      const res = await fetch("/api/sessions/text/start", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${idToken}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          spreadType,
          question: question.trim(),
          fortuneTellerId: teller.id,
          picks,
          specialContext
        })
      });
      const body = (await res.json().catch(() => null)) as {
        sessionId?: string;
        cards?: RevealedTarotCard[];
        reading?: string;
        shareSummary?: {
          headline?: string;
          overview?: string;
          advice?: string;
        };
        remainingFollowUps?: number;
        error?: string;
      } | null;

      if (!res.ok || !body?.sessionId || !body.cards || !body.reading) {
        throw new Error(body?.error || `เปิดไพ่ไม่สำเร็จ (${res.status})`);
      }

      setSessionId(body.sessionId);
      setRevealedCards(body.cards);
      setReadingText(body.reading);
      setInitialShareSummary(
        body.shareSummary?.overview
          ? {
              headline: body.shareSummary.headline?.trim() || question.trim(),
              overview: body.shareSummary.overview.trim(),
              advice: body.shareSummary.advice?.trim() || ""
            }
          : null
      );
      setDoneSummary(null);
      setFollowUps([]);
      setRemainingFollowUps(body.remainingFollowUps ?? 3);
      setPhase("reading");
      onSessionCompleted?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  const handleAskFollowUp = async (overrideMessage?: string) => {
    if (!idToken || !sessionId || sendingFollowUp) return;
    const msg = (overrideMessage ?? followUpInput).trim();
    if (!msg) return;

    setSendingFollowUp(true);
    setError(null);
    try {
      const res = await fetch(`/api/sessions/${sessionId}/text/followup`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${idToken}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({ message: msg })
      });
      const body = (await res.json().catch(() => null)) as {
        reply?: string;
        remainingFollowUps?: number;
        error?: string;
      } | null;

      if (!res.ok || !body?.reply) {
        throw new Error(body?.error || `ส่งคำถามเพิ่มเติมไม่สำเร็จ (${res.status})`);
      }

      setFollowUps((prev) => [
        ...prev,
        { id: `u-${Date.now()}`, role: "user", text: msg },
        { id: `a-${Date.now() + 1}`, role: "assistant", text: body.reply! }
      ]);
      setRemainingFollowUps(body.remainingFollowUps ?? 0);
      if (!overrideMessage) {
        setFollowUpInput("");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSendingFollowUp(false);
    }
  };

  const handleFinishSession = async () => {
    if (!idToken || !sessionId || ending) return;
    setEnding(true);
    setError(null);
    try {
      const res = await fetch(`/api/sessions/${sessionId}/end`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${idToken}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({ status: "completed", awaitSummary: true })
      });
      const body = (await res.json().catch(() => null)) as {
        ok?: boolean;
        summary?: {
          headline?: string;
          overview?: string;
          advice?: string;
        } | null;
        error?: string;
      } | null;
      if (!res.ok || !body?.ok) {
        throw new Error(body?.error || `จบรอบไม่สำเร็จ (${res.status})`);
      }
      if (body.summary?.overview) {
        setDoneSummary({
          headline: body.summary.headline?.trim() || "",
          overview: body.summary.overview.trim(),
          advice: body.summary.advice?.trim() || ""
        });
      }
      activeSessionRef.current = null;
      setPhase("done");
      onSessionCompleted?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setEnding(false);
    }
  };

  const handleResetAll = () => {
    void flushLineSummary(sessionId, idToken, { keepalive: true });
    setSessionId(null);
    setRevealedCards(null);
    setReadingText("");
    setInitialShareSummary(null);
    setDoneSummary(null);
    setFollowUps([]);
    setRemainingFollowUps(3);
    setFollowUpInput("");
    setError(null);
    setPhase("setup");
  };

  return (
    <div className="my-1 w-full space-y-4 text-left">
      {error && (
        <div className="rounded-xl border border-[#E07A85]/45 bg-[#27131D] px-3.5 py-2.5 text-xs text-[#F5F0FA]">
          {error}
        </div>
      )}

      {phase === "setup" && (
        <section className="py-1">
          {onBackToHome && (
            <button
              type="button"
              onClick={onBackToHome}
              className="mb-3 inline-flex items-center gap-1.5 text-xs font-medium text-[#B0A2C6] transition hover:text-[#ECD29E]"
            >
              <ArrowLeft className="h-3.5 w-3.5" /> กลับไปหน้าเปิดไพ่
            </button>
          )}
          <div className="flex items-center gap-2">
            <BookOpen className="h-4 w-4 text-[#ECD29E]" />
            <h2 className="font-display text-lg font-semibold text-[#F5F0FA]">
              เปิดไพ่แบบพิมพ์ถาม
            </h2>
          </div>
          <p className="mt-1 text-sm leading-relaxed text-[#B0A2C6]">
            เลือกชุดไพ่ที่ต้องการ {teller.name}จะอ่านคำทำนายครบทุกใบพร้อมส่งสรุปเข้าสมุดบันทึกในแชท LINE
          </p>

          <label className="mt-4 block text-sm font-medium text-[#ECD29E]">
            เรื่องที่อยากตั้งจิตถามไพ่
            <textarea
              rows={3}
              maxLength={300}
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="เช่น ช่วง 3 เดือนข้างหน้าการงานและการเงินจะเป็นอย่างไร ควรย้ายงานไหม?"
              className="mt-1.5 w-full rounded-xl border border-[#2E2245] bg-[#140E20] px-3.5 py-2.5 text-[15px] leading-relaxed text-[#F5F0FA] placeholder:text-[#B0A2C6]/60 focus:border-[#D4AF6A] focus:outline-none"
            />
          </label>

          <div className="mt-2.5 flex flex-wrap gap-1.5">
            {QUICK_TOPIC_CHIPS.map((chip) => {
              const active = question.trim() === chip.question;
              return (
                <button
                  key={chip.label}
                  type="button"
                  onClick={() => setQuestion(chip.question)}
                  className={`rounded-full border px-3 py-1 text-xs font-medium transition ${
                    active
                      ? "border-[#D4AF6A] bg-[#1E1530] text-[#ECD29E]"
                      : "border-[#2E2245] bg-[#140E20] text-[#D9CFE8] hover:border-[#D4AF6A]/60 hover:text-[#ECD29E]"
                  }`}
                >
                  {chip.label}
                </button>
              );
            })}
          </div>

          <div className="mt-4">
            <div className="text-xs font-medium text-[#ECD29E]">เลือกรูปแบบการเปิดไพ่</div>
            <div className="mt-2 grid grid-cols-2 gap-2.5">
              {SPREAD_ORDER.map((id) => {
                const item = DEFAULT_SPREADS[id];
                const selected = spreadType === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => handleSelectSpread(id)}
                    className={`rounded-xl border p-3 text-left transition ${
                      selected
                        ? "border-[#D4AF6A] bg-[#1E1530] text-[#F5F0FA]"
                        : "border-[#2E2245] bg-[#140E20] text-[#B0A2C6] hover:text-[#F5F0FA]"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="font-display text-sm font-semibold text-[#F5F0FA]">
                        {item.cardCount} ใบ
                      </span>
                      {id === "10_cards" && (
                        <span className="rounded-full bg-[#B8A3E3]/15 px-2 py-0.5 text-[10px] text-[#D9CFE8]">
                          Celtic Cross
                        </span>
                      )}
                    </div>
                    <div className="mt-0.5 text-xs leading-snug opacity-85">
                      {item.id === "1_card"
                        ? "คำตอบหลัก"
                        : item.id === "3_cards"
                          ? "ภาพรวม & ทางออก"
                          : item.id === "5_cards"
                            ? "เจาะลึกประเด็น"
                            : "ครบทุกมิติ 10 ตำแหน่ง"}
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Special Spreads Row */}
            <div className="mt-3 text-xs font-medium text-[#ECD29E]">
              ชุดไพ่พิเศษเฉพาะทาง
            </div>
            <div className="mt-2 grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => handleSelectSpread("love_couple")}
                className={`rounded-xl border p-3 text-left transition ${
                  spreadType === "love_couple"
                    ? "border-[#D4AF6A] bg-[#1E1530] text-[#F5F0FA]"
                    : "border-[#2E2245] bg-[#140E20] text-[#B0A2C6] hover:text-[#F5F0FA]"
                }`}
              >
                <div className="flex items-center gap-1.5 font-display text-sm font-semibold text-[#F5F0FA]">
                  <Heart className="h-3.5 w-3.5 text-[#E07A85]" />
                  <span>ความรักแบบคู่</span>
                </div>
                <div className="mt-0.5 text-xs leading-snug opacity-85">
                  5 ใบ · ชื่อ &amp; วันเกิด 2 คน
                </div>
              </button>

              <button
                type="button"
                onClick={() => handleSelectSpread("zodiac_forecast")}
                className={`rounded-xl border p-3 text-left transition ${
                  spreadType === "zodiac_forecast"
                    ? "border-[#D4AF6A] bg-[#1E1530] text-[#F5F0FA]"
                    : "border-[#2E2245] bg-[#140E20] text-[#B0A2C6] hover:text-[#F5F0FA]"
                }`}
              >
                <div className="flex items-center gap-1.5 font-display text-sm font-semibold text-[#F5F0FA]">
                  <Sparkles className="h-3.5 w-3.5 text-[#ECD29E]" />
                  <span>ดวง 12 ราศี</span>
                </div>
                <div className="mt-0.5 text-xs leading-snug opacity-85">
                  4 ใบ · รายเดือน / รายปี
                </div>
              </button>
            </div>

            {spreadType === "love_couple" && (
              <div className="mt-3 space-y-2.5 rounded-xl border border-[#433263] bg-[#140E20] p-3">
                <div className="text-[11px] font-medium text-[#ECD29E]">
                  ข้อมูลคู่ความรัก (ช่วยให้{teller.shortName}เทียบพื้นดวง 2 ฝ่ายแม่นขึ้น)
                </div>
                <div className="text-[11px] text-[#B0A2C6]">
                  ฝั่งคุณ:{" "}
                  <span className="text-[#F5F0FA]">
                    {userProfile?.nickname || "ไม่ระบุชื่อ"}
                    {userProfile?.astrology?.label ? ` (${userProfile.astrology.label})` : ""}
                  </span>
                </div>
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <label className="block min-w-0 text-xs text-[#B0A2C6]">
                    ชื่อเล่นอีกฝ่าย
                    <input
                      type="text"
                      maxLength={40}
                      value={partnerName}
                      onChange={(e) => setPartnerName(e.target.value)}
                      placeholder="เช่น พี่เอ / คนคุย"
                      className="mt-1 w-full min-w-0 max-w-full rounded-lg border border-[#2E2245] bg-[#0B0712] px-3 py-2 text-[15px] text-[#F5F0FA] focus:border-[#D4AF6A] focus:outline-none"
                    />
                  </label>
                  <label className="block min-w-0 text-xs text-[#B0A2C6]">
                    วันเกิดอีกฝ่าย (ถ้าทราบ)
                    <input
                      type="date"
                      value={partnerBirthDate}
                      onChange={(e) => setPartnerBirthDate(e.target.value)}
                      className="mt-1 box-border w-full min-w-0 max-w-full appearance-none rounded-lg border border-[#2E2245] bg-[#0B0712] px-3 py-2 text-[15px] text-[#F5F0FA] focus:border-[#D4AF6A] focus:outline-none"
                    />
                  </label>
                </div>
                <div>
                  <div className="mb-1.5 text-xs text-[#B0A2C6]">
                    สถานะตอนนี้ (ไม่บังคับ)
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {(
                      [
                        "คนคุย / ยังไม่คบ",
                        "คบกันอยู่",
                        "แอบชอบ",
                        "คนเก่า / กลับมาคุย"
                      ] as const
                    ).map((statusOption) => {
                      const active = relationshipStatus === statusOption;
                      return (
                        <button
                          key={statusOption}
                          type="button"
                          onClick={() =>
                            setRelationshipStatus(active ? "" : statusOption)
                          }
                          className={`rounded-full border px-2.5 py-1 text-xs transition ${
                            active
                              ? "border-[#D4AF6A] bg-[#24193B] text-[#ECD29E]"
                              : "border-[#2E2245] bg-[#0B0712] text-[#B0A2C6] hover:border-[#433263]"
                          }`}
                        >
                          {statusOption}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}

            {spreadType === "zodiac_forecast" && (
              <div className="mt-3 space-y-2.5 rounded-xl border border-[#433263] bg-[#140E20] p-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-medium text-[#ECD29E]">ช่วงเวลาพยากรณ์</span>
                  <div className="inline-flex rounded-full border border-[#2E2245] bg-[#0B0712] p-0.5 text-[11px]">
                    <button
                      type="button"
                      onClick={() => setForecastPeriod("monthly")}
                      className={`rounded-full px-2.5 py-0.5 font-medium transition ${
                        forecastPeriod === "monthly"
                          ? "bg-[#1E1530] text-[#ECD29E]"
                          : "text-[#B0A2C6]"
                      }`}
                    >
                      รายเดือนนี้
                    </button>
                    <button
                      type="button"
                      onClick={() => setForecastPeriod("yearly")}
                      className={`rounded-full px-2.5 py-0.5 font-medium transition ${
                        forecastPeriod === "yearly"
                          ? "bg-[#1E1530] text-[#ECD29E]"
                          : "text-[#B0A2C6]"
                      }`}
                    >
                      รายปี {new Date().getFullYear() + 543}
                    </button>
                  </div>
                </div>
                <label className="block text-xs text-[#B0A2C6]">
                  เลือกราศีที่ต้องการเปิดดู (เกณฑ์โหราศาสตร์ไทย)
                  <select
                    value={zodiacSign}
                    onChange={(e) => setZodiacSign(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-[#2E2245] bg-[#0B0712] px-3 py-2 text-[15px] text-[#F5F0FA] focus:border-[#D4AF6A] focus:outline-none"
                  >
                    {THAI_ZODIAC_LIST.map((z) => (
                      <option key={z.sign} value={z.sign}>
                        {z.sign} ({z.range})
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            )}
          </div>

          <div className="mt-5">
            {needsLineLogin ? (
              <button
                type="button"
                onClick={onLogin}
                className="flex w-full items-center justify-center gap-2 rounded-2xl bg-[#6EC29C] py-3.5 text-sm font-semibold text-[#0B0712]"
              >
                <LogIn className="h-4 w-4" /> เข้าสู่ระบบด้วย LINE ก่อนเปิดไพ่
              </button>
            ) : (
              <button
                type="button"
                disabled={Boolean(blockedReason)}
                onClick={handleGoPick}
                className="flex w-full items-center justify-center gap-2 rounded-2xl bg-[#D4AF6A] py-3.5 text-sm font-semibold text-[#0B0712] transition hover:bg-[#ECD29E] disabled:cursor-not-allowed disabled:opacity-45"
              >
                <Layers className="h-4 w-4" />
                {blockedReason
                  ? "รอบเปิดไพ่วันนี้ครบแล้ว"
                  : `ตั้งจิตแล้วไปสับไพ่ (${activeSpread.cardCount} ใบ)`}
              </button>
            )}
          </div>
        </section>
      )}

      {phase === "picking" && (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <button
              type="button"
              disabled={submitting}
              onClick={() => setPhase("setup")}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#2E2245] bg-[#140E20] px-3 py-1.5 text-xs text-[#B0A2C6] hover:text-[#F5F0FA] disabled:opacity-50"
            >
              <ArrowLeft className="h-3.5 w-3.5" /> แก้คำถาม / เปลี่ยนชุดไพ่
            </button>
            {submitting && (
              <span className="text-xs text-[#ECD29E]">
                {teller.name}กำลังอ่านหน้าไพ่...
              </span>
            )}
          </div>

          <TarotBoard
            spread={activeSpread}
            question={question.trim()}
            submitting={submitting}
            revealedCards={null}
            tellerName={teller.name}
            tellerShortName={teller.shortName}
            onSubmit={(picks) => void handleStartReading(picks)}
          />
        </div>
      )}

      {phase === "reading" && revealedCards && (
        <div className="space-y-4">
          <TarotBoard
            spread={activeSpread}
            question={question.trim()}
            submitting={false}
            revealedCards={revealedCards}
            statusBadgeText="เปิดไพ่ครบแล้ว"
            tellerName={teller.name}
            tellerShortName={teller.shortName}
            onSubmit={() => {}}
          />

          {/* Full Reading */}
          <section className="py-1">
            <h3 className="font-display text-lg font-semibold text-[#F5F0FA]">
              คำทำนายจาก{teller.name}
            </h3>
            <div className="mt-2 rounded-xl bg-[#140E20] px-3.5 py-2.5 text-sm text-[#B0A2C6]">
              คำถามของคุณ: <span className="text-[#F5F0FA]">{question.trim()}</span>
            </div>
            <p className="mt-3.5 whitespace-pre-wrap text-[15px] leading-[1.75] text-[#F5F0FA]">
              {readingText}
            </p>
          </section>

          {/* Follow-up Q&A */}
          <section className="border-t border-[#2E2245] pt-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-[#ECD29E]">
                <MessageSquare className="h-3.5 w-3.5" />
                <span>ถามเจาะลึกจากหน้าไพ่ชุดนี้</span>
              </div>
              <span className="tabular-nums text-[11px] text-[#B0A2C6]">
                เหลือถามเพิ่ม {remainingFollowUps} ครั้ง
              </span>
            </div>

            {followUps.length > 0 && (
              <div className="mt-3 space-y-2">
                {followUps.map((item) => (
                  <div
                    key={item.id}
                    className={`rounded-xl px-3.5 py-2.5 text-sm leading-relaxed text-[#F5F0FA] ${
                      item.role === "user" ? "bg-[#1E1530]" : "bg-[#140E20]"
                    }`}
                  >
                    <div className="mb-0.5 text-[11px] font-medium text-[#ECD29E]">
                      {item.role === "user" ? "คุณถามเพิ่ม" : teller.name}
                    </div>
                    <p className="whitespace-pre-wrap">{item.text}</p>
                  </div>
                ))}
              </div>
            )}

            {remainingFollowUps > 0 ? (
              <div className="mt-3 space-y-2.5">
                <div className="flex flex-wrap gap-1.5">
                  {QUICK_FOLLOWUP_CHIPS.map((chip) => (
                    <button
                      key={chip}
                      type="button"
                      disabled={sendingFollowUp}
                      onClick={() => void handleAskFollowUp(chip)}
                      className="rounded-full border border-[#433263] bg-[#1E1530] px-3 py-1 text-[11px] font-medium text-[#D9CFE8] transition hover:border-[#D4AF6A] hover:text-[#ECD29E] disabled:opacity-50"
                    >
                      + {chip}
                    </button>
                  ))}
                </div>
                <div className="flex gap-2">
                  <input
                    type="text"
                    maxLength={300}
                    value={followUpInput}
                    onChange={(e) => setFollowUpInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && !e.shiftKey) {
                        e.preventDefault();
                        void handleAskFollowUp();
                      }
                    }}
                    placeholder="พิมพ์ถามเจาะลึกใบที่สงสัยเพิ่ม..."
                    className="min-w-0 flex-1 rounded-xl border border-[#2E2245] bg-[#140E20] px-3.5 py-2.5 text-[15px] text-[#F5F0FA] placeholder:text-[#B0A2C6]/60 focus:border-[#D4AF6A] focus:outline-none"
                  />
                  <button
                    type="button"
                    disabled={sendingFollowUp || !followUpInput.trim()}
                    onClick={() => void handleAskFollowUp()}
                    className="inline-flex shrink-0 items-center gap-1 rounded-xl bg-[#D4AF6A] px-3.5 py-2 text-xs font-semibold text-[#0B0712] hover:bg-[#ECD29E] disabled:opacity-45"
                  >
                    <Send className="h-3.5 w-3.5" />
                    {sendingFollowUp ? "กำลังตอบ..." : "ส่ง"}
                  </button>
                </div>
              </div>
            ) : (
              <p className="mt-2.5 text-xs text-[#B0A2C6]">
                ถามเจาะลึกครบ 3 คำถามสำหรับไพ่ชุดนี้แล้วค่ะ เพื่อไม่ให้คำตอบฟุ้งเกินขอบเขตหน้าไพ่ กดปุ่มด้านล่างเพื่อส่งสรุปเข้าแชต LINE ได้เลย
              </p>
            )}
          </section>

          <div className="space-y-2">
            <button
              type="button"
              disabled={ending}
              onClick={() => void handleFinishSession()}
              className="flex w-full items-center justify-center gap-2 rounded-2xl bg-[#6EC29C] py-3.5 text-sm font-semibold text-[#0B0712] transition hover:opacity-95 disabled:opacity-50"
            >
              <CheckCircle2 className="h-4 w-4" />
              {ending ? "กำลังปิดรอบ..." : "จบรอบการดูดวง"}
            </button>
            <button
              type="button"
              onClick={() =>
                setShareData({
                  kind: "reading",
                  formattedDateTh: new Date().toLocaleDateString("th-TH", {
                    day: "numeric",
                    month: "short",
                    year: "numeric"
                  }),
                  spreadName: activeSpread.name,
                  headline: initialShareSummary?.headline || question.trim(),
                  overview:
                    initialShareSummary?.overview ||
                    extractReadingSummaryFallback(readingText),
                  advice: initialShareSummary?.advice || undefined,
                  tellerName: teller.name,
                  tellerAvatarUrl: teller.avatarUrl,
                  cards: revealedCards.map((c) => ({
                    nameTh: c.nameTh,
                    nameEn: c.nameEn,
                    orientation: c.orientation,
                    orientationLabel: c.orientationLabel,
                    imageFilename: c.imageFilename
                  }))
                })
              }
              className="flex w-full items-center justify-center gap-2 rounded-2xl border border-[#433263] bg-[#1E1530] py-3 text-xs font-semibold text-[#ECD29E] transition hover:border-[#D4AF6A]"
            >
              <Share2 className="h-3.5 w-3.5" /> บันทึก / แชร์ภาพคำทำนาย
            </button>
            <p className="text-center text-[11px] leading-relaxed text-[#B0A2C6]">
              สามารถพิมพ์ถามต่อยอดได้อีก หรือกดจบรอบเพื่อดูการ์ดแชร์และส่งสรุปเข้าแชต LINE เมื่อออกจากหน้านี้ค่ะ
            </p>
          </div>
        </div>
      )}

      {phase === "done" && (
        <div className="space-y-3">

          {revealedCards && readingText && (
            <InlineShareCard
              data={{
                kind: "reading",
                formattedDateTh: new Date().toLocaleDateString("th-TH", {
                  day: "numeric",
                  month: "short",
                  year: "numeric"
                }),
                spreadName: activeSpread.name,
                headline:
                  doneSummary?.headline ||
                  initialShareSummary?.headline ||
                  question.trim(),
                overview:
                  doneSummary?.overview ||
                  initialShareSummary?.overview ||
                  extractReadingSummaryFallback(readingText),
                advice:
                  doneSummary?.advice ||
                  initialShareSummary?.advice ||
                  undefined,
                tellerName: teller.name,
                tellerAvatarUrl: teller.avatarUrl,
                cards: revealedCards.map((c) => ({
                  nameTh: c.nameTh,
                  nameEn: c.nameEn,
                  orientation: c.orientation,
                  orientationLabel: c.orientationLabel,
                  imageFilename: c.imageFilename
                }))
              }}
            />
          )}

          {sessionId && idToken && (
            <SessionFeedbackCard
              sessionId={sessionId}
              mode="text"
              idToken={idToken}
              tellerName={teller.name}
              tellerShortName={teller.shortName}
            />
          )}

          <div className="space-y-2 pt-1">
            {isInClient && onCloseWindow && (
              <button
                type="button"
                onClick={async () => {
                  await Promise.race([
                    flushLineSummary(sessionId, idToken, { keepalive: true }),
                    new Promise((resolve) => setTimeout(resolve, 700))
                  ]);
                  onCloseWindow();
                }}
                className="flex w-full items-center justify-center gap-2 rounded-2xl bg-[#6EC29C] py-3 text-sm font-semibold text-[#0B0712] transition hover:opacity-95"
              >
                <MessageCircle className="h-4 w-4" />
                กลับไปแชต LINE
              </button>
            )}
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={handleResetAll}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#2E2245] bg-[#1E1530] py-2.5 text-xs font-medium text-[#F5F0FA] hover:border-[#D4AF6A]"
              >
                <RotateCcw className="h-3.5 w-3.5" /> เปิดไพ่รอบใหม่
              </button>
              {onOpenHistory && (
                <button
                  type="button"
                  onClick={() => {
                    void flushLineSummary(sessionId, idToken, { keepalive: true });
                    onOpenHistory();
                  }}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#D4AF6A] py-2.5 text-xs font-semibold text-[#0B0712] hover:bg-[#ECD29E]"
                >
                  <History className="h-3.5 w-3.5" /> เปิดสมุดบันทึก
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      <ShareCardModal data={shareData} onClose={() => setShareData(null)} />

      <MysticLoadingOverlay
        open={submitting || sendingFollowUp || ending}
        variant="tarot"
        stages={
          submitting
            ? [
                "กำลังเปิดสำรับและรับพลังงานหน้าไพ่...",
                `${teller.name}กำลังอ่านความหมายไพ่ทีละใบ...`,
                "กำลังเรียบเรียงคำทำนายและวิธีเสริมดวง..."
              ]
            : sendingFollowUp
              ? [
                  `กำลังส่งคำถามเจาะลึกให้${teller.name}...`,
                  `${teller.name}กำลังพิจารณาหน้าไพ่เพิ่มเติม...`
                ]
              : [
                  "กำลังบันทึกผลและเตรียมภาพการ์ดแชร์...",
                  "กำลังสรุปใจความสำคัญของรอบนี้..."
                ]
        }
      />
    </div>
  );
}
