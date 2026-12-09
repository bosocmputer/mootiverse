export interface ThaiAstrologyInfo {
  weekdayIndex: number;
  dayOfWeekTh: string;
  zodiacTh: string;
  formattedDateTh: string;
  label: string;
  buddhaPostureTh: string;
  meritSuggestionTh: string;
}

export interface ThaiLuckyShirtColors {
  work: string;
  workHex: string;
  money: string;
  moneyHex: string;
  love: string;
  loveHex: string;
  avoid: string;
  avoidHex: string;
}

export const THAI_BIRTHDAY_TAKSA_COLORS: Record<number, ThaiLuckyShirtColors> = {
  0: {
    work: "สีชมพู, สีแดงเข้ม",
    workHex: "#E07A85",
    money: "สีเขียว",
    moneyHex: "#4CAF50",
    love: "สีดำ, สีม่วงเข้ม",
    loveHex: "#7B5EA7",
    avoid: "สีฟ้า, สีน้ำเงิน",
    avoidHex: "#4A90D9"
  },
  1: {
    work: "สีเขียว",
    workHex: "#4CAF50",
    money: "สีดำ, สีม่วง",
    moneyHex: "#9B6BCE",
    love: "สีฟ้า, สีน้ำเงิน",
    loveHex: "#4A90D9",
    avoid: "สีแดง",
    avoidHex: "#D9534F"
  },
  2: {
    work: "สีดำ, สีม่วงเข้ม",
    workHex: "#7B5EA7",
    money: "สีส้ม, สีทอง",
    moneyHex: "#E09F3E",
    love: "สีแดง",
    loveHex: "#D9534F",
    avoid: "สีขาว, สีเหลืองอ่อน",
    avoidHex: "#E8C547"
  },
  3: {
    work: "สีส้ม, สีเหลือง",
    workHex: "#E09F3E",
    money: "สีเทา, สีดำ",
    moneyHex: "#6E6A7C",
    love: "สีขาว, สีครีม",
    loveHex: "#E6D8C3",
    avoid: "สีชมพู",
    avoidHex: "#E07A85"
  },
  4: {
    work: "สีฟ้า, สีน้ำเงิน",
    workHex: "#4A90D9",
    money: "สีแดง",
    moneyHex: "#D9534F",
    love: "สีเขียว",
    loveHex: "#4CAF50",
    avoid: "สีม่วง, สีดำ",
    avoidHex: "#7B5EA7"
  },
  5: {
    work: "สีขาว, สีเหลือง",
    workHex: "#E8C547",
    money: "สีชมพู",
    moneyHex: "#E07A85",
    love: "สีส้ม, สีทอง",
    loveHex: "#E09F3E",
    avoid: "สีเทา, สีดำ",
    avoidHex: "#6E6A7C"
  },
  6: {
    work: "สีดำ, สีม่วงเข้ม",
    workHex: "#7B5EA7",
    money: "สีฟ้า, สีน้ำเงิน",
    moneyHex: "#4A90D9",
    love: "สีชมพู",
    loveHex: "#E07A85",
    avoid: "สีเขียว",
    avoidHex: "#4CAF50"
  }
};

const THAI_WEEKDAY_MERIT: Record<
  number,
  { buddhaPostureTh: string; meritSuggestionTh: string }
> = {
  0: {
    buddhaPostureTh: "พระปางถวายเนตร",
    meritSuggestionTh:
      "ทำบุญแสงสว่างเติมน้ำมันตะเกียง, บริจาคอุปกรณ์การเรียน, หรือไหว้พระเสริมปัญญาและเมตตา"
  },
  1: {
    buddhaPostureTh: "พระปางห้ามญาติ",
    meritSuggestionTh:
      "ทำบุญน้ำดื่มสะอาด, ปล่อยชีวิตสัตว์ตามกำลัง, หรือดูแลผู้ใหญ่ด้วยถ้อยคำนุ่มนวล"
  },
  2: {
    buddhaPostureTh: "พระปางไสยาสน์",
    meritSuggestionTh:
      "ทำบุญช่วยเหลือสัตว์หรือผู้ป่วยตามกำลัง, ถวายแสงสว่าง/น้ำดื่ม, หรือฝึกสติวางความใจร้อน"
  },
  3: {
    buddhaPostureTh: "พระปางอุ้มบาตร",
    meritSuggestionTh:
      "ตักบาตรแบ่งปันอาหาร, บริจาคทุนการศึกษา, หรือให้กำลังใจคนรอบข้าง"
  },
  4: {
    buddhaPostureTh: "พระปางสมาธิ",
    meritSuggestionTh:
      "ถวายหนังสือธรรมะ, นั่งสมาธิสวดมนต์สั้นๆ, หรือแบ่งปันความรู้เป็นทาน"
  },
  5: {
    buddhaPostureTh: "พระปางรำพึง",
    meritSuggestionTh:
      "จัดบ้านและโต๊ะทำงานให้โปร่งสะอาด, บริจาคเสื้อผ้า/ของใช้สภาพดี, หรือทำทานด้วยใจเบิกบาน"
  },
  6: {
    buddhaPostureTh: "พระปางนาคปรก",
    meritSuggestionTh:
      "ทำบุญโรงพยาบาลหรือสาธารณประโยชน์, ถวายดอกไม้/พวงมาลัย, หรือแบ่งปันช่วยเหลือผู้ยากไร้"
  }
};

const THAI_WEEKDAYS = [
  "วันอาทิตย์",
  "วันจันทร์",
  "วันอังคาร",
  "วันพุธ",
  "วันพฤหัสบดี",
  "วันศุกร์",
  "วันเสาร์"
] as const;

const THAI_SHORT_MONTHS = [
  "ม.ค.",
  "ก.พ.",
  "มี.ค.",
  "เม.ย.",
  "พ.ค.",
  "มิ.ย.",
  "ก.ค.",
  "ส.ค.",
  "ก.ย.",
  "ต.ค.",
  "พ.ย.",
  "ธ.ค."
] as const;

function computeThaiZodiac(month: number, day: number): string {
  // Thai Solar Astrology (โหราศาสตร์ไทย) zodiac date boundaries
  if ((month === 1 && day >= 14) || (month === 2 && day <= 12)) {
    return "ราศีมังกร";
  }
  if ((month === 2 && day >= 13) || (month === 3 && day <= 13)) {
    return "ราศีกุมภ์";
  }
  if ((month === 3 && day >= 14) || (month === 4 && day <= 12)) {
    return "ราศีมีน";
  }
  if ((month === 4 && day >= 13) || (month === 5 && day <= 13)) {
    return "ราศีเมษ";
  }
  if ((month === 5 && day >= 14) || (month === 6 && day <= 13)) {
    return "ราศีพฤษภ";
  }
  if ((month === 6 && day >= 14) || (month === 7 && day <= 14)) {
    return "ราศีเมถุน";
  }
  if ((month === 7 && day >= 15) || (month === 8 && day <= 16)) {
    return "ราศีกรกฎ";
  }
  if ((month === 8 && day >= 17) || (month === 9 && day <= 16)) {
    return "ราศีสิงห์";
  }
  if ((month === 9 && day >= 17) || (month === 10 && day <= 16)) {
    return "ราศีกันย์";
  }
  if ((month === 10 && day >= 17) || (month === 11 && day <= 15)) {
    return "ราศีตุลย์";
  }
  if ((month === 11 && day >= 16) || (month === 12 && day <= 15)) {
    return "ราศีพิจิก";
  }
  return "ราศีธนู";
}

/**
 * Computes Thai weekday, Buddhist Era formatted date, and solar zodiac sign
 * from an ISO YYYY-MM-DD birth date string using UTC parts to avoid timezone shifts.
 */
export function computeThaiAstrology(
  birthDateIso: string | null | undefined
): ThaiAstrologyInfo | null {
  if (!birthDateIso) return null;
  const trimmed = birthDateIso.trim();
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (!match) return null;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);

  if (
    !Number.isInteger(year) ||
    !Number.isInteger(month) ||
    !Number.isInteger(day) ||
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > 31
  ) {
    return null;
  }

  const utcDate = new Date(Date.UTC(year, month - 1, day));
  if (
    utcDate.getUTCFullYear() !== year ||
    utcDate.getUTCMonth() !== month - 1 ||
    utcDate.getUTCDate() !== day
  ) {
    return null;
  }

  const weekdayIndex = utcDate.getUTCDay();
  const dayOfWeekTh = THAI_WEEKDAYS[weekdayIndex];
  const zodiacTh = computeThaiZodiac(month, day);
  const buddhistYear = year + 543;
  const monthLabel = THAI_SHORT_MONTHS[month - 1];
  const formattedDateTh = `${day} ${monthLabel} ${buddhistYear}`;
  const merit = THAI_WEEKDAY_MERIT[weekdayIndex] ?? THAI_WEEKDAY_MERIT[0];

  return {
    weekdayIndex,
    dayOfWeekTh,
    zodiacTh,
    formattedDateTh,
    label: `${dayOfWeekTh} · ${zodiacTh}`,
    buddhaPostureTh: merit.buddhaPostureTh,
    meritSuggestionTh: merit.meritSuggestionTh
  };
}

/**
 * Resolves personalized Thai ทักษา lucky shirt colors based on the user's birth weekday.
 */
export function getBirthdayTaksaColors(
  birthDateIso?: string | null
): {
  colors: ThaiLuckyShirtColors;
  title: string;
  dayOfWeekTh: string;
} | null {
  const astro = computeThaiAstrology(birthDateIso);
  if (!astro) return null;
  const colors = THAI_BIRTHDAY_TAKSA_COLORS[astro.weekdayIndex];
  if (!colors) return null;
  return {
    colors,
    title: `สีเสื้อมงคลเฉพาะคนเกิด${astro.dayOfWeekTh}`,
    dayOfWeekTh: astro.dayOfWeekTh
  };
}
