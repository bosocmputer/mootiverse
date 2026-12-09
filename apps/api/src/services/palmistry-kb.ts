export type PalmKbHandSide = "right" | "left";
export type PalmKbLineId = "life" | "head" | "heart" | "fate" | "sun" | "mercury";

export const PALM_HAND_RULES: Record<
  PalmKbHandSide,
  {
    labelTh: string;
    meaningTh: string;
    guidanceTh: string;
  }
> = {
  left: {
    labelTh: "มือซ้าย (บุพกรรม/พื้นดวง/ภายใน)",
    meaningTh: "พรสวรรค์ติดตัว นิสัยลึก และโครงสร้างดวงเดิม",
    guidanceTh: "ชี้ทุนเดิมและแนวโน้มใจ เทียบมือขวาเพื่อดูการเปลี่ยนแปลงได้"
  },
  right: {
    labelTh: "มือขวา (ปัจจุบัน/อนาคต/การกระทำ)",
    meaningTh: "ผลจากลงมือทำจริง การงาน-เงิน ความรับผิดชอบ",
    guidanceTh: "เน้นจุดเปลี่ยนปัจจุบันและคำแนะนำที่ใช้ปรับชะตาได้จริง"
  }
};

export interface PalmElementKbEntry {
  id: "earth" | "water" | "air" | "fire";
  nameTh: string;
  shapeTh: string;
  traitTh: string;
}

export const PALM_ELEMENTS_KB: PalmElementKbEntry[] = [
  {
    id: "earth",
    nameTh: "มือธาตุดิน",
    shapeTh: "ฝ่ามือสี่เหลี่ยมหนา นิ้วสั้น เส้นน้อยแต่ลึกชัด",
    traitTh: "หนักเอาเบาสู้ ขยัน รักมั่นคง ลงมือทำจริง"
  },
  {
    id: "water",
    nameTh: "มือธาตุน้ำ",
    shapeTh: "ฝ่ามือและนิ้วยาวเรียว อูมนุ่ม เส้นฝอยละเอียดเยอะ",
    traitTh: "ละเอียดอ่อน อินเนอร์สูง ช่างสังเกต ถนัดศิลปะ/ดูแลคน"
  },
  {
    id: "air",
    nameTh: "มือธาตุลม",
    shapeTh: "ฝ่ามือสี่เหลี่ยมกว้าง แต่นิ้วยาวข้อชัด ผิวแห้งยืดหยุ่น",
    traitTh: "คิดวิเคราะห์ไว มีเหตุผล ช่างเจรจา รักอิสระเรียนรู้ไว"
  },
  {
    id: "fire",
    nameTh: "มือธาตุไฟ",
    shapeTh: "ฝ่ามือยาวผืนผ้า นิ้วสั้นกว่าฝ่ามือ สีระเรื่อ",
    traitTh: "ผู้นำสูง กล้าลุย กระตือรือร้น รักความท้าทาย เบื่อง่าย"
  }
];

export const PALM_COLOR_KB: Array<{
  toneTh: string;
  meaningTh: string;
}> = [
  { toneTh: "ชมพู/แดงระเรื่อ", meaningTh: "พลังชีวิตดี เลือดลมสมบูรณ์ จังหวะดวงเปิด" },
  { toneTh: "ซีดขาว", meaningTh: "ล้าสะสม ใจอ่อนไหวง่าย ควรเติมพลังกายใจ" },
  { toneTh: "เหลืองคล้ำ/หมอง", meaningTh: "คิดมากกังวลสะสม งานหนัก พักผ่อนไม่พอ" }
];

export const PALM_LINES_KB: Record<
  PalmKbLineId,
  {
    nameTh: string;
    meaningTh: string;
    morphologyTh: string;
    cautionTh: string;
  }
> = {
  life: {
    nameTh: "เส้นชีวิต",
    meaningTh: "พลังกาย สุขภาพ ครอบครัว จุดเปลี่ยน",
    morphologyTh: "โค้งกว้าง=พลังดี;แคบ=เหนื่อยง่าย;มีเส้นคู่=มีคนช่วย;หางปลา=ย้ายถิ่น",
    cautionTh: "สั้น/ขาด=เตือนพัก/เปลี่ยน ไม่ทายอายุขัย"
  },
  head: {
    nameTh: "เส้นสมอง",
    meaningTh: "วิธีคิด สมาธิ ตัดสินใจ",
    morphologyTh: "ติดชีวิต=รอบคอบ;ห่าง=กล้าคิดอิสระ;ตรง=บริหาร;ลาดจันทร์=ครีเอทีฟ;ง่าม=คิดหลายมุม",
    cautionTh: "เกาะ/โซ่/ขาด=สับสน เครียด"
  },
  heart: {
    nameTh: "เส้นหัวใจ",
    meaningTh: "อารมณ์ ความรัก คู่ครอง",
    morphologyTh: "จบใต้พฤหัส=อุดมคติ;ชี้กลาง=สมดุล;ใต้เสาร์=เก็บอารมณ์;โค้ง=อบอุ่น;ตรง=เหตุผล",
    cautionTh: "โซ่/แตก=ทุ่มเกิน ผิดหวังง่าย"
  },
  fate: {
    nameTh: "เส้นวาสนา",
    meaningTh: "อาชีพ มั่นคง โอกาส",
    morphologyTh: "เกิดส้น=ตั้งตัวเร็ว;จากจันทร์=คนช่วย/ต่างถิ่น;กลางมือ=วัยกลาง;ไม่มี=คุมทางเอง",
    cautionTh: "ขาด/เหลื่อม=ย้ายสาย ปรับแผนเงิน"
  },
  sun: {
    nameTh: "เส้นอาทิตย์",
    meaningTh: "ชื่อเสียง โชคทรัพย์ คนสนับสนุน",
    morphologyTh: "ตรงใต้นาง=มีออร่าคนช่วย;ตรีศูล=ปังหลายทาง;จากสมอง/ใจ=ฝีมือตัวเอง;ไม่มี=ปกติ",
    cautionTh: "ขาด/ตัดขวาง=ระวังเสียเครดิต"
  },
  mercury: {
    nameTh: "เส้นพุธ",
    meaningTh: "ไหวพริบค้าขาย สื่อสาร เงินหมุน",
    morphologyTh: "ตรงขึ้นก้อย=ปิดดีลเก่ง ค้าขายคล่อง;เชื่อมชีวิต/สมอง=งานสัมพันธ์สุขภาพ;ไม่มี=ปกติ",
    cautionTh: "หยัก/ขาด=เครียด พักน้อย ระบบประสาทล้า"
  }
};

export const PALM_SPECIAL_PATTERN_TH =
  "ลายมือขาด(Simian): สมองรวมใจ=เด็ดขาดสุดขีด อารมณ์กับเหตุผลรวมเป็นหนึ่ง";

export interface PalmMountKbEntry {
  id:
    | "jupiter"
    | "saturn"
    | "sun"
    | "mercury"
    | "mars_lower"
    | "mars_upper"
    | "mars_plain"
    | "moon"
    | "venus";
  nameTh: string;
  locationTh: string;
  meaningTh: string;
}

export const PALM_MOUNTS_KB: PalmMountKbEntry[] = [
  { id: "jupiter", nameTh: "พฤหัส", locationTh: "โคนนิ้วชี้", meaningTh: "ผู้นำ อำนาจ เกียรติยศ" },
  { id: "saturn", nameTh: "เสาร์", locationTh: "โคนนิ้วกลาง", meaningTh: "วินัย อดทน หลักทรัพย์" },
  { id: "sun", nameTh: "อาทิตย์", locationTh: "โคนนิ้วนาง", meaningTh: "ชื่อเสียง เสน่ห์ โชคสำเร็จ" },
  { id: "mercury", nameTh: "พุธ", locationTh: "โคนนิ้วก้อย", meaningTh: "เจรจา ค้าขาย ไหวพริบ" },
  { id: "mars_lower", nameTh: "อังคารต่ำ", locationTh: "เหนือฐานโป้ง", meaningTh: "กล้าหาญ บุกเบิก ใจสู้" },
  { id: "mars_upper", nameTh: "อังคารสูง", locationTh: "ริมนอกใต้นิ้วก้อย", meaningTh: "อดกลั้น อึด ตั้งรับปัญหา" },
  { id: "mars_plain", nameTh: "อังคารกลาง(เกตุ)", locationTh: "กลางฝ่ามือ", meaningTh: "สติคุมสถานการณ์ยามวิกฤต" },
  { id: "moon", nameTh: "จันทร์", locationTh: "สันมือล่าง", meaningTh: "จินตนาการ ต่างถิ่น ลางสังหรณ์" },
  { id: "venus", nameTh: "ศุกร์", locationTh: "ฐานนิ้วโป้ง", meaningTh: "ความรัก เมตตา พลังกายใจ" }
];

export const PALM_SECONDARY_LINES_KB: Array<{
  id: "sun" | "mercury" | "marriage";
  nameTh: string;
  meaningTh: string;
}> = [
  {
    id: "sun",
    nameTh: "เส้นอาทิตย์(ใต้โคนนิ้วนาง)",
    meaningTh: "ชื่อเสียง ความสำเร็จ คนสนับสนุน โชคทรัพย์"
  },
  {
    id: "mercury",
    nameTh: "เส้นพุธ(เฉียงสู่โคนก้อย)",
    meaningTh: "ไหวพริบค้าขาย การเงินหมุนเวียน (ถ้าขาด/หยัก=ระวังระบบประสาท/เครียด)"
  },
  {
    id: "marriage",
    nameTh: "เส้นสมรส(สันมือใต้นิ้วก้อย)",
    meaningTh: "ความผูกพันคู่ครอง จังหวะสมรส (แตก/ง่าม=ระวังช่องว่างสื่อสาร)"
  }
];

export const PALM_MARKINGS_KB: Array<{
  nameTh: string;
  meaningTh: string;
}> = [
  { nameTh: "เกาะ", meaningTh: "ช่วงพลังงานตก ติดขัด ลังเล หรือเสียเปรียบ" },
  { nameTh: "โซ่", meaningTh: "อ่อนไหว คิดวน ความสัมพันธ์หรือสุขภาพแกว่ง" },
  { nameTh: "กากบาท", meaningTh: "จุดปะทะ/เรื่องไม่คาดคิด (ยกเว้นกากบาทกลางฝ่ามือ=ลางสังหรณ์แรง)" },
  { nameTh: "สามเหลี่ยม", meaningTh: "เก็บทรัพย์อยู่ มีทักษะเฉพาะตัว พลิกวิกฤตเป็นโอกาส" },
  { nameTh: "ดาว", meaningTh: "บนเนินดี=ปัง/โชคเด่น; บนเส้นหลัก=เหตุพลิกผันแรงต้องมีสติ" },
  { nameTh: "ตะแกรง/เส้นตัดขวาง", meaningTh: "อุปสรรคชั่วคราว ความกังวล พลังกระจาย" }
];

/**
 * Computes exact current age in Asia/Bangkok calendar from YYYY-MM-DD birth date.
 */
export function computeCurrentAgeBangkok(birthDate?: string | null): number | null {
  if (!birthDate) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(birthDate.trim());
  if (!match) return null;

  const birthYear = Number(match[1]);
  const birthMonth = Number(match[2]);
  const birthDay = Number(match[3]);
  if (
    !Number.isInteger(birthYear) ||
    !Number.isInteger(birthMonth) ||
    !Number.isInteger(birthDay) ||
    birthMonth < 1 ||
    birthMonth > 12 ||
    birthDay < 1 ||
    birthDay > 31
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
  const nowYear = pick("year");
  const nowMonth = pick("month");
  const nowDay = pick("day");
  if (!nowYear || !nowMonth || !nowDay) return null;

  let age = nowYear - birthYear;
  if (nowMonth < birthMonth || (nowMonth === birthMonth && nowDay < birthDay)) {
    age -= 1;
  }
  if (age < 1 || age > 120) return null;
  return age;
}

function describeAgeTimingSegment(age: number): string {
  const lifeZone =
    age < 25
      ? "ต้นเส้นชีวิต(1/3บน)"
      : age <= 45
        ? "กลางโค้งเส้นชีวิต(~35-40ปี)"
        : "ปลายล่างเส้นชีวิต(ใกล้ข้อมือ)";
  const fateZone =
    age < 28
      ? "โคนเส้นวาสนา(ก่อนตัดสมอง)"
      : age <= 42
        ? "วาสนาช่วงตัดเส้นสมอง(~30-35ปี)"
        : "วาสนาช่วงตัดเส้นใจ(~45-50ปีขึ้น)";
  return `อายุจริงปัจจุบัน ${age} ปี: เน้นอ่าน ${lifeZone} และ ${fateZone}`;
}

/**
 * Formats the topic-aware, age-aware Master Palmistry KB concisely for prompts (<= 2200 chars).
 */
export function formatPalmistryKbForPrompt(
  handSide: PalmKbHandSide,
  focusTopic?: string,
  birthDate?: string | null
): string {
  const handRule = PALM_HAND_RULES[handSide];
  const cleanTopic = focusTopic?.trim() || "";
  const isLove = /ความรัก|คู่ครอง|เนื้อคู่|คนรัก/u.test(cleanTopic);
  const isWorkMoney = /การงาน|อาชีพ|การเงิน|โชคลาภ|ธุรกิจ|ค้าขาย/u.test(cleanTopic);
  const isHealth = /สุขภาพ|พลังชีวิต|ร่างกาย|พักผ่อน/u.test(cleanTopic);

  const elementsLine =
    "4ธาตุ: ดิน(หนานิ้วสั้น/ขยัน)|น้ำ(เรียวยาว/ศิลปะ)|ลม(กว้างนิ้วยาว/วิเคราะห์)|ไฟ(ยาวนิ้วสั้น/ผู้นำ)";
  const colorLine = "สีมือ: ชมพูแดง=ดี|ซีด=ล้า|เหลืองหมอง=กังวล";

  const linesOrder: PalmKbLineId[] = isLove
    ? ["heart", "life", "sun", "head", "fate", "mercury"]
    : isWorkMoney
      ? ["fate", "sun", "mercury", "head", "life", "heart"]
      : isHealth
        ? ["life", "mercury", "head", "heart", "fate", "sun"]
        : ["life", "head", "heart", "fate", "sun", "mercury"];

  const majorLinesText = linesOrder
    .map((id) => {
      const line = PALM_LINES_KB[id];
      return `- ${line.nameTh}: ${line.meaningTh} (${line.morphologyTh}; เตือน: ${line.cautionTh})`;
    })
    .join("\n");

  const priorityMountIds: ReadonlyArray<PalmMountKbEntry["id"]> = isLove
    ? ["venus", "moon", "jupiter", "saturn", "sun", "mercury", "mars_lower", "mars_upper", "mars_plain"]
    : isWorkMoney
      ? ["saturn", "jupiter", "sun", "mercury", "mars_plain", "mars_upper", "mars_lower", "moon", "venus"]
      : isHealth
        ? ["venus", "mars_lower", "mars_upper", "mars_plain", "moon", "saturn", "jupiter", "sun", "mercury"]
        : ["jupiter", "saturn", "sun", "mercury", "mars_lower", "mars_upper", "mars_plain", "moon", "venus"];

  const mountsMap = new Map(PALM_MOUNTS_KB.map((m) => [m.id, m]));
  const mountsText = priorityMountIds
    .map((id) => mountsMap.get(id)!)
    .map((m) => `${m.nameTh}:${m.meaningTh}`)
    .join("|");

  const marriageKb = PALM_SECONDARY_LINES_KB.find((s) => s.id === "marriage");
  const secondaryText = marriageKb
    ? `สมรส: ${marriageKb.meaningTh}`
    : "";

  const markingsText =
    "เครื่องหมาย: เกาะ=ติดขัด|โซ่=แกว่ง|กากบาท=ปะทะ|สามเหลี่ยม=เก็บทรัพย์|ดาว=ปัง/พลิกแรง|ตะแกรง=คิดเยอะ";
  const timingRule =
    "อายุ: ชีวิต[ต้น=เด็ก,กลาง=35-40,ข้อมือ=70+]|วาสนา[ล่าง=วัยรุ่น,ตัดสมอง=30-35,ตัดใจ=45-50]";

  const age = computeCurrentAgeBangkok(birthDate);
  const ageLine = age !== null ? describeAgeTimingSegment(age) : "";
  const focusHint = cleanTopic
    ? `โฟกัส "${cleanTopic.slice(0, 50)}": ยึดเส้นและเนินเด่นตามลำดับด้านบน`
    : "";

  const parts = [
    `[ตำราหัตถศาสตร์ — ${handRule.labelTh}] ${handRule.meaningTh} · ${handRule.guidanceTh}`,
    elementsLine,
    colorLine,
    majorLinesText,
    PALM_SPECIAL_PATTERN_TH,
    `9 เนิน(อูม=เด่น/แฟบ=อ่อน): ${mountsText}`,
    secondaryText,
    markingsText,
    timingRule,
    ageLine,
    focusHint
  ].filter(Boolean);

  let combined = parts.join("\n");
  if (combined.length > 2200) {
    combined = `${combined.slice(0, 2197)}...`;
  }
  return combined;
}
