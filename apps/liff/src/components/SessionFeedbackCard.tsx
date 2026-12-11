import { Check, Heart, Send, X } from "lucide-react";
import { useState } from "react";

type FeedbackSentiment = "positive" | "neutral" | "negative";
type FeedbackMode = "voice" | "text" | "palm" | "companion";

interface SessionFeedbackCardProps {
  sessionId: string;
  mode: FeedbackMode;
  idToken: string | null;
  tellerName?: string;
  tellerShortName?: string;
  onDismiss?: () => void;
}

const DEFAULT_SENTIMENT_OPTIONS: ReadonlyArray<{
  value: FeedbackSentiment;
  label: string;
}> = [
  { value: "positive", label: "ตรงใจ / สบายใจขึ้น" },
  { value: "neutral", label: "กลางๆ" },
  { value: "negative", label: "ยังไม่ค่อยตรง" }
];

const COMPANION_SENTIMENT_OPTIONS: ReadonlyArray<{
  value: FeedbackSentiment;
  label: string;
}> = [
  { value: "positive", label: "สบายใจขึ้นมาก" },
  { value: "neutral", label: "พอใช้ได้" },
  { value: "negative", label: "ยังไม่ค่อยช่วย" }
];

const REASON_TAGS: Record<FeedbackMode, readonly string[]> = {
  voice: [
    "เสียง / จังหวะพูด",
    "คำทำนายกว้างไป",
    "อยากให้ขยายความเพิ่ม",
    "ไมค์ / ระบบสะดุด"
  ],
  text: [
    "คำทำนายกว้างไป",
    "อยากให้ขยายความเพิ่ม",
    "ไม่ตรงกับคำถาม",
    "แอปโหลดช้า / สะดุด"
  ],
  palm: [
    "ขีดเส้นไม่ตรงลายมือ",
    "คำทำนายกว้างไป",
    "อยากให้ขยายความเพิ่ม",
    "อัปโหลด/วิเคราะห์ช้า"
  ],
  companion: [
    "เสียง / จังหวะพูด",
    "อยากให้รับฟังมากขึ้น",
    "ตอบสั้นหรือยาวไป",
    "ไมค์ / ระบบสะดุด"
  ]
};

/**
 * In-character 1-tap micro-feedback card shown inline after a reading ends.
 */
export function SessionFeedbackCard({
  sessionId,
  mode,
  idToken,
  tellerName = "หมอดูคำออย",
  tellerShortName = "คำออย",
  onDismiss
}: SessionFeedbackCardProps) {
  const [sentiment, setSentiment] = useState<FeedbackSentiment | null>(null);
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [comment, setComment] = useState("");
  const [saving, setSaving] = useState(false);
  const [commentSaved, setCommentSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!idToken) return null;

  const submitFeedback = async (
    nextSentiment: FeedbackSentiment,
    nextTags: string[],
    nextComment?: string
  ): Promise<boolean> => {
    setSaving(true);
    setError(null);
    try {
      const trimmedComment = (nextComment ?? comment).trim();
      const res = await fetch(`/api/sessions/${sessionId}/feedback`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${idToken}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          mode,
          sentiment: nextSentiment,
          reasonTags: nextTags,
          comment: trimmedComment.length > 0 ? trimmedComment : null
        })
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as { error?: string } | null;
        throw new Error(body?.error || `บันทึกไม่สำเร็จ (${res.status})`);
      }
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      return false;
    } finally {
      setSaving(false);
    }
  };

  const handleSelectSentiment = async (value: FeedbackSentiment) => {
    const nextTags = value === "positive" ? [] : selectedTags;
    setSentiment(value);
    if (value === "positive") {
      setSelectedTags([]);
    }
    await submitFeedback(value, nextTags);
  };

  const handleToggleTag = async (tag: string) => {
    if (!sentiment) return;
    const nextTags = selectedTags.includes(tag)
      ? selectedTags.filter((t) => t !== tag)
      : [...selectedTags, tag].slice(0, 6);
    setSelectedTags(nextTags);
    await submitFeedback(sentiment, nextTags);
  };

  const handleSendComment = async () => {
    if (!comment.trim() || saving) return;
    const effectiveSentiment: FeedbackSentiment = sentiment ?? "neutral";
    const ok = await submitFeedback(effectiveSentiment, selectedTags, comment);
    if (ok) {
      if (!sentiment) {
        setSentiment(effectiveSentiment);
      }
      setCommentSaved(true);
    }
  };

  const shortDisplay = tellerShortName.trim() || tellerName.trim() || "หมอดู";

  const isCompanion = mode === "companion";
  const sentimentOptions = isCompanion
    ? COMPANION_SENTIMENT_OPTIONS
    : DEFAULT_SENTIMENT_OPTIONS;

  return (
    <section
      className={`rounded-2xl border bg-[#140E20] p-4 text-left ${
        isCompanion ? "border-[#6EC29C]/35" : "border-[#2E2245]"
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-start gap-2">
          <Heart
            className={`mt-0.5 h-4 w-4 shrink-0 ${
              isCompanion ? "text-[#6EC29C]" : "text-[#ECD29E]"
            }`}
          />
          <p className="text-xs font-medium leading-relaxed text-[#F5F0FA]">
            {isCompanion
              ? "หลังคุยกับอุ่นใจรอบนี้ ใจเบาขึ้นบ้างไหมคะ?"
              : mode === "palm"
                ? "หลังดูลายมือรอบนี้ ใจเบาขึ้นหรือตรงกับเรื่องที่เจออยู่บ้างไหม?"
                : "หลังเปิดไพ่รอบนี้ ใจเบาขึ้นหรือตรงกับเรื่องที่เจออยู่บ้างไหม?"}
          </p>
        </div>
        {onDismiss && (
          <button
            type="button"
            aria-label="ปิดกล่องความรู้สึก"
            onClick={onDismiss}
            className="shrink-0 rounded-lg p-1 text-[#B0A2C6] transition hover:bg-[#1E1530] hover:text-[#F5F0FA]"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      <div className="mt-3 grid grid-cols-3 gap-2">
        {sentimentOptions.map((opt) => {
          const active = sentiment === opt.value;
          return (
            <button
              key={opt.value}
              type="button"
              disabled={saving}
              onClick={() => void handleSelectSentiment(opt.value)}
              className={`rounded-xl border px-2 py-2 text-center text-[11px] font-medium transition ${
                active
                  ? opt.value === "positive"
                    ? "border-[#6EC29C] bg-[#6EC29C]/15 text-[#6EC29C]"
                    : opt.value === "neutral"
                      ? isCompanion
                        ? "border-[#6EC29C]/60 bg-[#10221C] text-[#9EE3C4]"
                        : "border-[#D4AF6A] bg-[#1E1530] text-[#ECD29E]"
                      : "border-[#E07A85] bg-[#27131D] text-[#E07A85]"
                  : "border-[#2E2245] bg-[#0B0712] text-[#D9CFE8] hover:border-[#433263]"
              } disabled:opacity-60`}
            >
              {opt.label}
            </button>
          );
        })}
      </div>

      {sentiment === "positive" && (
        <div className="mt-3 flex items-center gap-1.5 border-t border-[#2E2245] pt-2.5 text-[11px] text-[#6EC29C]">
          <Check className="h-3.5 w-3.5 shrink-0" />
          <span>
            {isCompanion
              ? "อุ่นใจดีใจที่ช่วยให้ใจเบาลงได้บ้างนะคะ พักใจเมื่อไรแวะมาคุยได้เสมอค่ะ"
              : "ดีใจที่ได้ช่วยเปิดมุมมองให้นะ ขอให้สิ่งดีๆ ที่ตั้งใจไว้ราบรื่นครับ/ค่ะ"}
          </span>
        </div>
      )}

      {(sentiment === "neutral" || sentiment === "negative") && (
        <div className="mt-3 space-y-2 border-t border-[#2E2245] pt-3">
          <div className="text-[11px] text-[#B0A2C6]">
            ช่วยบอก{shortDisplay}นิดนึงได้ไหม อยากให้ปรับตรงไหนเพิ่มเติม?
          </div>
          <div className="flex flex-wrap gap-1.5">
            {REASON_TAGS[mode].map((tag) => {
              const selected = selectedTags.includes(tag);
              return (
                <button
                  key={tag}
                  type="button"
                  disabled={saving}
                  onClick={() => void handleToggleTag(tag)}
                  className={`rounded-full border px-2.5 py-1 text-[11px] font-medium transition ${
                    selected
                      ? "border-[#D4AF6A] bg-[#1E1530] text-[#ECD29E]"
                      : "border-[#2E2245] bg-[#0B0712] text-[#D9CFE8] hover:border-[#433263]"
                  }`}
                >
                  {selected ? "✓ " : "+ "}
                  {tag}
                </button>
              );
            })}
          </div>
        </div>
      )}

      <div className="mt-3 space-y-1.5 border-t border-[#2E2245]/75 pt-3">
        <div className="flex gap-2">
          <input
            type="text"
            maxLength={400}
            value={comment}
            onChange={(e) => {
              setComment(e.target.value);
              setCommentSaved(false);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                void handleSendComment();
              }
            }}
            placeholder={`ฝากบอก${shortDisplay}เพิ่ม หรือแนะนำติชม (ไม่บังคับ)`}
            className="min-w-0 flex-1 rounded-xl border border-[#2E2245] bg-[#0B0712] px-3 py-2 text-xs text-[#F5F0FA] placeholder:text-[#B0A2C6]/65 focus:border-[#D4AF6A] focus:outline-none"
          />
          <button
            type="button"
            disabled={saving || !comment.trim()}
            onClick={() => void handleSendComment()}
            className="inline-flex shrink-0 items-center gap-1 rounded-xl bg-[#D4AF6A] px-3 py-2 text-[11px] font-semibold text-[#0B0712] hover:bg-[#ECD29E] disabled:opacity-45"
          >
            <Send className="h-3 w-3" />
            {commentSaved ? "ส่งแล้ว" : "ส่ง"}
          </button>
        </div>
        {commentSaved && (
          <p className="text-[11px] text-[#6EC29C]">
            {shortDisplay}รับทราบข้อความเรียบร้อยแล้ว ขอบคุณมากเลยนะครับ/คะ
          </p>
        )}
      </div>

      {error && (
        <p className="mt-2 text-[11px] text-[#E07A85]">{error}</p>
      )}
    </section>
  );
}
