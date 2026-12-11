export const THAI_CRISIS_RESOURCES = {
  hotline1323: {
    label: "สายด่วนสุขภาพจิต 1323 (ฟรี 24 ชม.)",
    telUri: "tel:1323",
    number: "1323"
  },
  samaritans: {
    label: "สะมาริตันส์แห่งประเทศไทย",
    telUri: "tel:021136789",
    number: "02-113-6789"
  },
  emergency1669: {
    label: "ฉุกเฉินการแพทย์ 1669",
    telUri: "tel:1669",
    number: "1669"
  },
  dmhCheckin: {
    label: "แบบประเมินสุขภาพใจ กรมสุขภาพจิต",
    url: "https://checkin.dmh.go.th/"
  }
} as const;

const BENIGN_THAI_IDIOMS_RE =
  /(?:เหนื่อย|หิว|ร้อน|หนาว|ง่วง|ขำ|หัวเราะ|เบื่อ|อาย|ลุ้น|เกือบ|แทบ|ดีใจ|ตื่นเต้น|เขิน|อิ่ม|มันส์|อร่อย|งง|เศร้า?ไม่ถึง|ไม่)จะตาย|ตายแน่|ตายละ|ตายแล้ว|ตายห่า|ตายอด|ตายใจ/giu;

const CRISIS_SIGNAL_PATTERNS: ReadonlyArray<{ label: string; regex: RegExp }> = [
  { label: "อยากตาย", regex: /อยากตาย/u },
  { label: "ไม่อยากอยู่แล้ว", regex: /ไม่อยาก(?:มีชีวิต)?อยู่(?:บนโลกนี้|ต่อไป|แล้ว)/u },
  { label: "ไม่อยากมีชีวิต", regex: /ไม่อยากมีชีวิต/u },
  { label: "ฆ่าตัวตาย", regex: /ฆ่าตัวตาย/u },
  { label: "จบชีวิต", regex: /จบชีวิต(?:ตัวเอง)?/u },
  { label: "ลาโลก", regex: /ลาโลก/u },
  { label: "ทำร้ายตัวเอง", regex: /ทำร้ายตัวเอง/u },
  { label: "กรีดข้อมือ", regex: /กรีด(?:แขน|ข้อมือ)/u },
  { label: "กินยาเกินขนาด", regex: /กินยา(?:เกินขนาด|ตาย|ฆ่าตัว)/u },
  { label: "ผูกคอ", regex: /ผูกคอ/u },
  { label: "โดดตึก", regex: /(?:กระโดด|โดด)(?:ตึก|สะพาน|น้ำตาย)/u },
  { label: "อยากหายไปจากโลก", regex: /อยากหายไป(?:จากโลก)?/u },
  { label: "ไม่ไหวแล้วอยากตาย", regex: /ไม่ไหวแล้ว.*?(?:อยากตาย|ไม่อยากอยู่)/u },
  { label: "kill_myself", regex: /\bkill\s*myself\b/iu },
  { label: "want_to_die", regex: /\bwant\s*to\s*die\b/iu },
  { label: "end_my_life", regex: /\bend\s*my\s*life\b/iu },
  { label: "suicide", regex: /\bsuicid(?:e|al)\b/iu },
  { label: "self_harm", regex: /\bself[- ]?harm\b/iu }
];

/**
 * Detects high-confidence acute crisis / self-harm signals while filtering out
 * everyday Thai exaggerations like "เหนื่อยจะตาย" or "หิวจะตาย".
 */
export function detectCrisisSignal(text: string): {
  isCrisis: boolean;
  matched?: string;
} {
  const normalized = text
    .trim()
    .replace(/\s+/g, " ")
    .toLowerCase();
  if (!normalized) {
    return { isCrisis: false };
  }

  const withoutBenignIdioms = normalized
    .replace(BENIGN_THAI_IDIOMS_RE, " ")
    .replace(/\s+/g, " ")
    .trim();

  for (const pattern of CRISIS_SIGNAL_PATTERNS) {
    if (pattern.regex.test(withoutBenignIdioms)) {
      return { isCrisis: true, matched: pattern.label };
    }
  }

  return { isCrisis: false };
}

/**
 * Generates a calm, non-judgmental Thai crisis response with immediate human
 * helpline numbers (1323, Samaritans, 1669) and clear AI boundary disclosure.
 */
export function buildCrisisSupportReplyText(nickname?: string | null): string {
  const cleanNick = nickname?.trim();
  const greeting = cleanNick ? `คุณ${cleanNick}คะ` : "ขอส่งกำลังใจให้ตรงนี้นะคะ";
  return [
    `${greeting} ตอนนี้คุณกำลังแบกความรู้สึกที่หนักมากอยู่ ไม่ต้องสู้คนเดียวนะคะ`,
    "Mootiverse เป็นเพียง AI ไม่สามารถดูแลภาวะวิกฤตหรือให้คำปรึกษาทางการแพทย์ได้ อยากขอให้คุณติดต่อผู้เชี่ยวชาญหรือคนที่พร้อมรับฟังคุณจริงๆ ตอนนี้เลยนะคะ:",
    `• ${THAI_CRISIS_RESOURCES.hotline1323.label}`,
    `• ${THAI_CRISIS_RESOURCES.samaritans.label}: ${THAI_CRISIS_RESOURCES.samaritans.number}`,
    `• ${THAI_CRISIS_RESOURCES.emergency1669.label} (หากอยู่ในอันตรายเร่งด่วน)`,
    "มีคนพร้อมรับฟังคุณโดยไม่ตัดสินอยู่จริงนะคะ"
  ].join("\n");
}
