import { Calendar, Loader2, ShieldCheck, Sparkles, User } from "lucide-react";
import { type FormEvent, useEffect, useMemo, useState } from "react";

interface ProfileUserPayload {
  nickname: string | null;
  birth_date: string | null;
  astrology?: {
    zodiacTh?: string;
    label?: string;
  } | null;
}

interface ProfileOnboardingModalProps {
  open: boolean;
  idToken: string;
  initialNickname?: string | null;
  initialBirthDate?: string | null;
  requireBirthDate?: boolean;
  onCompleted: (user: ProfileUserPayload) => void;
}

const THAI_MONTHS = [
  "มกราคม",
  "กุมภาพันธ์",
  "มีนาคม",
  "เมษายน",
  "พฤษภาคม",
  "มิถุนายน",
  "กรกฎาคม",
  "สิงหาคม",
  "กันยายน",
  "ตุลาคม",
  "พฤศจิกายน",
  "ธันวาคม"
] as const;

const THAI_WEEKDAYS = [
  "วันอาทิตย์",
  "วันจันทร์",
  "วันอังคาร",
  "วันพุธ",
  "วันพฤหัสบดี",
  "วันศุกร์",
  "วันเสาร์"
] as const;

function computeThaiZodiac(month: number, day: number): string {
  if ((month === 1 && day >= 14) || (month === 2 && day <= 12)) return "ราศีมังกร";
  if ((month === 2 && day >= 13) || (month === 3 && day <= 13)) return "ราศีกุมภ์";
  if ((month === 3 && day >= 14) || (month === 4 && day <= 12)) return "ราศีมีน";
  if ((month === 4 && day >= 13) || (month === 5 && day <= 13)) return "ราศีเมษ";
  if ((month === 5 && day >= 14) || (month === 6 && day <= 13)) return "ราศีพฤษภ";
  if ((month === 6 && day >= 14) || (month === 7 && day <= 14)) return "ราศีเมถุน";
  if ((month === 7 && day >= 15) || (month === 8 && day <= 16)) return "ราศีกรกฎ";
  if ((month === 8 && day >= 17) || (month === 9 && day <= 16)) return "ราศีสิงห์";
  if ((month === 9 && day >= 17) || (month === 10 && day <= 16)) return "ราศีกันย์";
  if ((month === 10 && day >= 17) || (month === 11 && day <= 15)) return "ราศีตุลย์";
  if ((month === 11 && day >= 16) || (month === 12 && day <= 15)) return "ราศีพิจิก";
  return "ราศีธนู";
}

function daysInMonth(yearAd: number | null, month: number | null): number {
  if (!month) return 31;
  if (month === 2) {
    if (!yearAd) return 29;
    const isLeap = (yearAd % 4 === 0 && yearAd % 100 !== 0) || yearAd % 400 === 0;
    return isLeap ? 29 : 28;
  }
  if (month === 4 || month === 6 || month === 9 || month === 11) return 30;
  return 31;
}

/**
 * Mandatory one-time profile gate collecting Thai nickname + Buddhist Era birth date
 * for accurate palmistry age-timing and Thai astrology without modifying existing users who already set both.
 */
export function ProfileOnboardingModal({
  open,
  idToken,
  initialNickname,
  initialBirthDate,
  requireBirthDate = true,
  onCompleted
}: ProfileOnboardingModalProps) {
  const [nickname, setNickname] = useState("");
  const [birthDay, setBirthDay] = useState("");
  const [birthMonth, setBirthMonth] = useState("");
  const [birthYearBe, setBirthYearBe] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setNickname(initialNickname?.trim() || "");
    const match = /^(\d{4})-(\d{2})-(\d{2})/.exec((initialBirthDate ?? "").trim());
    if (match) {
      const adYear = Number(match[1]);
      setBirthYearBe(String(adYear + 543));
      setBirthMonth(String(Number(match[2])));
      setBirthDay(String(Number(match[3])));
    } else {
      setBirthYearBe("");
      setBirthMonth("");
      setBirthDay("");
    }
  }, [open, initialNickname, initialBirthDate]);

  const currentYearAd = new Date().getFullYear();
  const currentYearBe = currentYearAd + 543;
  const yearOptionsBe = useMemo(() => {
    const list: number[] = [];
    for (let be = currentYearBe - 5; be >= 2460; be -= 1) {
      list.push(be);
    }
    return list;
  }, [currentYearBe]);

  const monthNum = birthMonth ? Number(birthMonth) : null;
  const yearAdNum = birthYearBe ? Number(birthYearBe) - 543 : null;
  const maxDay = daysInMonth(yearAdNum, monthNum);

  useEffect(() => {
    if (birthDay && Number(birthDay) > maxDay) {
      setBirthDay(String(maxDay));
    }
  }, [birthDay, maxDay]);

  const previewInfo = useMemo(() => {
    if (!birthDay || !birthMonth || !birthYearBe) return null;
    const day = Number(birthDay);
    const month = Number(birthMonth);
    const yearAd = Number(birthYearBe) - 543;
    const utcDate = new Date(Date.UTC(yearAd, month - 1, day));
    if (
      utcDate.getUTCFullYear() !== yearAd ||
      utcDate.getUTCMonth() !== month - 1 ||
      utcDate.getUTCDate() !== day
    ) {
      return null;
    }

    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone: "Asia/Bangkok",
      year: "numeric",
      month: "2-digit",
      day: "2-digit"
    }).formatToParts(new Date());
    const pick = (t: Intl.DateTimeFormatPartTypes) =>
      Number(parts.find((p) => p.type === t)?.value ?? 0);
    const nowY = pick("year");
    const nowM = pick("month");
    const nowD = pick("day");
    let age = nowY - yearAd;
    if (nowM < month || (nowM === month && nowD < day)) age -= 1;

    const iso = `${String(yearAd).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    return {
      iso,
      weekdayTh: THAI_WEEKDAYS[utcDate.getUTCDay()] ?? "",
      zodiacTh: computeThaiZodiac(month, day),
      age: age > 0 && age <= 120 ? age : null
    };
  }, [birthDay, birthMonth, birthYearBe]);

  if (!open) return null;

  const canSubmit = Boolean(
    nickname.trim().length > 0 && (!requireBirthDate || previewInfo) && !saving
  );

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const cleanName = nickname.trim();
    if (!cleanName) {
      setError("กรุณาระบุชื่อเล่นที่อยากให้เรียกค่ะ");
      return;
    }
    if (requireBirthDate && !previewInfo) {
      setError("กรุณาเลือกวัน เดือน และปีเกิด (พ.ศ.) ให้ครบถ้วนค่ะ");
      return;
    }

    setSaving(true);
    setError(null);
    try {
      const payload: { nickname: string; birth_date?: string } = {
        nickname: cleanName
      };
      if (requireBirthDate && previewInfo) {
        payload.birth_date = previewInfo.iso;
      }

      const res = await fetch("/api/sessions/profile", {
        method: "PATCH",
        headers: {
          Authorization: `Bearer ${idToken}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify(payload)
      });

      const body = (await res.json().catch(() => null)) as {
        ok?: boolean;
        user?: ProfileUserPayload;
        error?: string;
      } | null;

      if (!res.ok || !body?.user) {
        throw new Error(body?.error || `บันทึกข้อมูลไม่สำเร็จ (${res.status})`);
      }
      onCompleted(body.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="profile-onboarding-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B0712]/90 px-4 py-6 backdrop-blur-md"
    >
      <form
        onSubmit={(e) => void handleSubmit(e)}
        className="w-full max-w-md space-y-4 rounded-3xl border border-[#D4AF6A]/45 bg-[#140E20] p-5 text-left shadow-[0_20px_60px_rgba(0,0,0,0.65)]"
      >
        <div className="space-y-1.5 text-center">
          <div className="mx-auto inline-flex items-center gap-1.5 rounded-full border border-[#D4AF6A]/45 bg-[#1E1530] px-3 py-1 text-[11px] font-medium text-[#ECD29E]">
            <Sparkles className="h-3.5 w-3.5" />
            <span>
              {requireBirthDate
                ? "ตั้งค่าโปรไฟล์ครั้งแรก (Mootiverse)"
                : "มุมพักใจ · อุ่นใจ (ไม่มีการดูดวง)"}
            </span>
          </div>
          <h2
            id="profile-onboarding-title"
            className="font-display text-lg font-semibold text-[#F5F0FA]"
          >
            {requireBirthDate
              ? "กรอกชื่อเล่นและวันเดือนปีเกิด"
              : "ตั้งชื่อเล่นที่อยากให้อุ่นใจเรียก"}
          </h2>
          <p className="text-xs leading-relaxed text-[#B0A2C6]">
            {requireBirthDate
              ? "กรอกครั้งเดียว เพื่อให้หมอดูและอุ่นใจเรียกชื่อคุณถูก พร้อมคำนวณช่วงอายุบนเส้นลายมือและดวงประจำวันได้แม่นยำขึ้นค่ะ"
              : "กรอกแค่ชื่อเล่นครั้งเดียว เพื่อให้อุ่นใจเรียกคุณอย่างเป็นกันเองค่ะ (ไม่มีการถามวันเกิดหรือดูดวง)"}
          </p>
        </div>

        {/* Nickname */}
        <div className="space-y-1.5">
          <label
            htmlFor="onboarding-nickname"
            className="flex items-center gap-1.5 text-xs font-medium text-[#ECD29E]"
          >
            <User className="h-3.5 w-3.5" />
            <span>
              {requireBirthDate ? "ชื่อเล่น (ให้หมอดูเรียกคุณว่า)" : "ชื่อเล่นที่อยากให้อุ่นใจเรียก"}
            </span>
          </label>
          <input
            id="onboarding-nickname"
            type="text"
            maxLength={30}
            value={nickname}
            onChange={(e) => setNickname(e.target.value)}
            placeholder="เช่น บอส, พลอย, มายด์"
            className="w-full rounded-xl border border-[#433263] bg-[#0B0712] px-3.5 py-2.5 text-sm text-[#F5F0FA] placeholder:text-[#B0A2C6]/50 focus:border-[#D4AF6A] focus:outline-none"
          />
        </div>

        {/* Thai Buddhist Era Birth Date (only required for Palmistry / Tarot astrology) */}
        {requireBirthDate && (
          <div className="space-y-1.5">
            <span className="flex items-center gap-1.5 text-xs font-medium text-[#ECD29E]">
              <Calendar className="h-3.5 w-3.5" />
              <span>วัน / เดือน / ปีเกิด (พ.ศ.)</span>
            </span>
            <div className="grid grid-cols-12 gap-2">
              <select
                aria-label="วันเกิด"
                value={birthDay}
                onChange={(e) => setBirthDay(e.target.value)}
                className="col-span-3 rounded-xl border border-[#433263] bg-[#0B0712] px-2.5 py-2.5 text-sm text-[#F5F0FA] focus:border-[#D4AF6A] focus:outline-none"
              >
                <option value="">วัน</option>
                {Array.from({ length: maxDay }, (_, idx) => idx + 1).map((d) => (
                  <option key={d} value={String(d)}>
                    {d}
                  </option>
                ))}
              </select>

              <select
                aria-label="เดือนเกิด"
                value={birthMonth}
                onChange={(e) => setBirthMonth(e.target.value)}
                className="col-span-5 rounded-xl border border-[#433263] bg-[#0B0712] px-2.5 py-2.5 text-sm text-[#F5F0FA] focus:border-[#D4AF6A] focus:outline-none"
              >
                <option value="">เดือน</option>
                {THAI_MONTHS.map((label, idx) => (
                  <option key={label} value={String(idx + 1)}>
                    {label}
                  </option>
                ))}
              </select>

              <select
                aria-label="ปี พ.ศ. เกิด"
                value={birthYearBe}
                onChange={(e) => setBirthYearBe(e.target.value)}
                className="col-span-4 rounded-xl border border-[#433263] bg-[#0B0712] px-2.5 py-2.5 text-sm text-[#F5F0FA] focus:border-[#D4AF6A] focus:outline-none"
              >
                <option value="">ปี พ.ศ.</option>
                {yearOptionsBe.map((be) => (
                  <option key={be} value={String(be)}>
                    {be}
                  </option>
                ))}
              </select>
            </div>
          </div>
        )}

        {/* Live Astrology & Age Preview */}
        {requireBirthDate && previewInfo && (
          <div className="rounded-xl border border-[#433263] bg-[#1E1530]/80 px-3.5 py-2 text-center text-xs text-[#ECD29E]">
            {previewInfo.weekdayTh} · {previewInfo.zodiacTh}
            {previewInfo.age !== null ? ` · อายุ ${previewInfo.age} ปี` : ""}
          </div>
        )}

        {error && (
          <div className="rounded-xl border border-[#E07A85]/45 bg-[#27131D] px-3.5 py-2 text-xs text-[#F5F0FA]">
            {error}
          </div>
        )}

        <button
          type="submit"
          disabled={!canSubmit}
          className="flex w-full items-center justify-center gap-2 rounded-2xl bg-[#D4AF6A] py-3.5 text-sm font-semibold text-[#0B0712] shadow-[0_8px_24px_rgba(212,175,106,0.25)] transition hover:bg-[#ECD29E] disabled:cursor-not-allowed disabled:opacity-45"
        >
          {saving ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              <span>กำลังบันทึกข้อมูล...</span>
            </>
          ) : (
            <span>
              {requireBirthDate
                ? "บันทึกข้อมูลและเริ่มดูดวง"
                : "บันทึกชื่อเล่นและเข้ามุมพักใจ"}
            </span>
          )}
        </button>

        <div className="flex items-start gap-2 rounded-xl border border-[#6EC29C]/25 bg-[#111C18]/70 px-3 py-2 text-[11px] leading-relaxed text-[#D9CFE8]">
          <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#6EC29C]" />
          <span>
            {requireBirthDate
              ? "ข้อมูลใช้คำนวณช่วงอายุและดวงชะตาเพื่อความแม่นยำเท่านั้น สามารถแก้ไขหรือลบได้ตลอดเวลาในหน้าสมุดบันทึกดวง"
              : "เก็บเฉพาะชื่อเล่นเพื่อใช้เรียกขานอย่างเป็นส่วนตัว สามารถแก้ไขหรือลบได้ตลอดเวลาในหน้าสมุดบันทึก"}
          </span>
        </div>
      </form>
    </div>
  );
}
