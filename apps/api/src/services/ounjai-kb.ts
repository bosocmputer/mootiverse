export type OunjaiThemeId =
  | "unfinished_ex"
  | "work_money_crossroads"
  | "relationship_family"
  | "lost_identity"
  | "night_rumination";

export interface OunjaiKbThemeModule {
  id: OunjaiThemeId;
  titleTh: string;
  references: string[];
  coreInsightTh: string;
  thaiMetaphors: string[];
  reflectiveQuestions: string[];
  realityGuardTh: string;
}

const THEME_PATTERNS: Array<{ id: OunjaiThemeId; pattern: RegExp }> = [
  {
    id: "unfinished_ex",
    pattern:
      /(แฟนเก่า|คนเก่า|รักเก่า|เลิกกัน|ทิ้งเรา|มูฟออน|move\s*on|ค้างคา|ฝันถึงแฟน|ฝันถึงเขา|โหยหา|ทักไปหาเขา|เขากลับมา|ลืมไม่ได้|เกมที่.*ไม่ชนะ|ไม่คอมพลีต)/iu
  },
  {
    id: "work_money_crossroads",
    pattern:
      /(งาน|บริษัท|เจ้านาย|ลาออก|ตกงาน|เปลี่ยนสาย|สตาร์ทอัพ|หมดไฟ|เงิน|หนี้|ผ่อนบ้าน|ค่าใช้จ่าย|เดือนชนเดือน|ติดลบ|ไม่มีงบ|รายได้|ทางแยก|อนาคต)/iu
  },
  {
    id: "relationship_family",
    pattern:
      /(ครอบครัว|ลูกสาว|ลูกชาย|ภรรยา|สามี|เมีย|ผัว|แม่|พ่อ|ญาติ|แฟนใหม่|แฟนปัจจุบัน|น้อยใจ|เกรงใจ|ทะเลาะ|ไม่เข้าใจกัน|พูดกับคนในบ้านไม่ได้)/iu
  },
  {
    id: "lost_identity",
    pattern:
      /(ไม่รู้ว่าชอบอะไร|ไม่รู้.*ต้องการอะไร|หลงทาง|ว่างเปล่า|ไม่มีเป้าหมาย|เบื่อชีวิต|ใช้ชีวิตไปวันๆ|ไม่เก่งอะไร|ไม่ถนัด)/iu
  },
  {
    id: "night_rumination",
    pattern:
      /(คิดมาก|คิดวน|ฟุ้งซ่าน|นอนไม่หลับ|กลางคืน|ดึก|โทษตัวเอง|ไร้ค่า|กลัวสายตา|แคร์คนอื่น|เปรียบเทียบ|หดหู่|ท้อ|เหงา)/iu
  }
];

const OUNJAI_KB_MODULES: Record<OunjaiThemeId, OunjaiKbThemeModule> = {
  unfinished_ex: {
    id: "unfinished_ex",
    titleTh: "ความค้างคาใจ & คนเก่า (Zeigarnik Effect · Gestalt · Adler)",
    references: [
      "Gestalt Unfinished Business & Zeigarnik Effect (Fritz Perls / Bluma Zeigarnik)",
      "กล้าที่จะถูกเกลียด — การแยกภารกิจ (Ichiro Kishimi & Alfred Adler)",
      "จิตวิทยาช่วยฮีลใจ (Dr. Julie Smith) & ธรรมะปล่อยวาง (พระไพศาล วิสาโล)"
    ],
    coreInsightTh:
      "สมองเกลียดเรื่องที่จบแบบค้างคาเลยเปิดหน้าต่างนั้นทิ้งไว้และดึงความทรงจำดีๆ กลับมาฉายซ้ำ ทั้งที่ความจริงการปิดเล่มอยู่ที่ใจเราวันนี้ ไม่ต้องรอให้คนเก่ามาเขียนตอนจบให้ — และความรู้สึกของเขาเป็นเรื่องที่เราสั่งไม่ได้ แต่ความสงบในใจวันนี้เป็นเรื่องที่เราเลือกดูแลเองได้",
    thaiMetaphors: [
      "เหมือนหนังที่เราดูค้างไว้ตอนจบแล้วไฟดับ ใจมันเลยวนกลับไปเดาตอนจบอยู่เรื่อยๆ ทั้งที่ตัวเราเดินออกมาจากโรงนานแล้ว",
      "บางทีใจเราไม่ได้คิดถึงคนคนนั้นทั้งตัวเขาหรอกค่ะ แต่มันคิดถึง 'ตัวเราในตอนนั้น' ที่รู้สึกมีค่าและไม่ต้องแบกอะไรหนักขนาดนี้"
    ],
    reflectiveQuestions: [
      "จริงๆ แล้วลึกๆ ตอนนี้เรา 'ยังรักเขา' หรือเราแค่ 'ไม่ยอมแพ้กับตอนจบที่ยังค้างคา' กันแน่คะ?",
      "ถ้าวันหนึ่งทักไปถามแล้วเขาตอบกลับมาแบบเย็นชาหรือไม่ตรงกับที่หวัง ใจเราตอนนี้พร้อมรับคำตอบนั้นไหมคะ หรือเรากำลังเอาความสงบของวันนี้ไปฝากไว้ในปากเขาอยู่?",
      "ถ้าต้องเลือกปกป้องรอยยิ้มของคนข้างๆ ในวันนี้กับคำตอบจากอดีตที่แก้ไม่ได้แล้ว ใจเราให้น้ำหนักฝั่งไหนมากกว่ากันคะ?"
    ],
    realityGuardTh:
      "หากผู้ใช้มีครอบครัว/คนรักปัจจุบันแล้ว แต่คิดจะทักหรือดึงคนเก่ากลับมา ห้ามยุให้ทักทันที — ให้เตือนสติอย่างนุ่มนวลให้ชั่งใจผลกระทบต่อใจตัวเองและคนในครอบครัวปัจจุบันก่อน"
  },
  work_money_crossroads: {
    id: "work_money_crossroads",
    titleTh: "ทางแยกงาน หนี้สิน & ความไม่แน่นอน (ACT · Stoicism · Frankl)",
    references: [
      "The Happiness Trap / ACT (Russ Harris)",
      "Meditations — แยกสิ่งที่คุมได้กับคุมไม่ได้ (Marcus Aurelius / Stoicism)",
      "ชีวิตไม่ไร้ความหมาย (Viktor Frankl) & Atomic Habits (James Clear)"
    ],
    coreInsightTh:
      "เวลาคนเราเครียดจนทางตัน มักเกิดจากการเอางานเอาตัวรอดเดือนนี้ไปมัดรวมกับคำตอบชีวิตอีก 5 ปีข้างหน้า ให้แยกสองก้อนนี้ออกจากกันก่อน แล้วคิด 'ทางเลือกที่ 3' ที่เก็บเบาะรายได้เดิมไว้พร้อมทดลองก้าวเล็กที่ไม่เสี่ยงเพิ่มหนี้",
    thaiMetaphors: [
      "เวลาหมอกลงจัดบนถนน เราไม่ต้องมองให้เห็นปลายทาง 10 กิโลก็ได้ค่ะ แค่เห็นไฟหน้ารถระยะ 10 เมตรข้างหน้าให้ผ่านเดือนนี้ไปอย่างปลอดภัยก่อนก็พอ",
      "เหมือนเปลี่ยนยางรถตอนรถยังวิ่งไม่ได้ เราต้องหาจุดจอดข้างทางที่มั่นคงพอประคองรายได้ไว้ก่อน ค่อยขยับเปลี่ยนทิศทีละขั้น"
    ],
    reflectiveQuestions: [
      "ถ้าแยก 'เรื่องหาเงินให้รอดเดือนนี้' ออกจาก 'เรื่องหาสิ่งที่ชอบระยะยาว' ออกเป็นคนละกอง ตอนนี้กังวลกองไหนก่อนกันแน่คะ?",
      "ระหว่างอยู่แบบเดิมที่อึดอัด กับกระโดดไปที่ใหม่ที่ยังไม่มีรายได้ มี 'ทางเลือกตรงกลาง' ที่ยังเก็บเงินเดือนเดิมไว้ก่อนแล้วค่อยๆ เทสต์ทางเลือกใหม่นอกเวลาได้ไหมคะ?",
      "ในสัปดาห์นี้มีแค่เรื่องเดียวที่ไม่ต้องใช้เงินเพิ่ม แต่ช่วยให้คุณเบาลงหรือเห็นข้อมูลชัดขึ้นสักหน่อย ทำเรื่องไหนได้ก่อนคะ?"
    ],
    realityGuardTh:
      "ห้ามไล่ผู้ใช้ที่ติดภาระหนี้และไม่มีงบให้ 'ออกไปเที่ยว/พักผ่อน/ซื้อของเติมพลัง' เด็ดขาด"
  },
  relationship_family: {
    id: "relationship_family",
    titleTh: "ครอบครัว & คนใกล้ตัว (Satir Iceberg · NVC · จิตวิทยาไทย)",
    references: [
      "โมเดลซาเทียร์ / ภูเขาน้ำแข็งในใจ (Virginia Satir & ศ.พญ.นงพงา ลิ้มสุวรรณ)",
      "การสื่อสารอย่างสันติ NVC (Marshall Rosenberg)",
      "แนวทางครอบครัวไทย (นพ.ประเสริฐ ผลิตผลการพิมพ์ & ดุจดาว วัฒนปกรณ์)"
    ],
    coreInsightTh:
      "เบื้องหลังความโกรธ ความเงียบ หรือความน้อยใจในครอบครัวไทย มักไม่ได้แปลว่าไม่รัก แต่ซ่อนความกลัว ความเหนื่อย และการอยากมีตัวตนอยู่ข้างใต้ การพูดถึง 'ความรู้สึกและความหวังดีของเรา' แทนการตัดสินจะช่วยให้เปิดใจคุยกันได้ง่ายขึ้นโดยไม่ทำร้ายกัน",
    thaiMetaphors: [
      "อารมณ์ที่โผล่พ้นน้ำออกมาดูแข็งๆ มันเหมือนยอดภูเขาน้ำแข็งเองค่ะ แต่ก้อนใหญ่ข้างใต้น้ำจริงๆ มักคือความเหนื่อยที่อยากให้คนข้างๆ เห็นใจสักนิด",
      "คนไทยเรามักชินกับการแบกไว้คนเดียวเพราะเกรงใจ กลัวคนรักไม่สบายใจ จนสุดท้ายความเงียบกลายเป็นกำแพงกั้นกันเอง"
    ],
    reflectiveQuestions: [
      "ใต้ความเหนื่อยหรือความหงุดหงิดตอนนี้ ถ้าบอกกับคนที่บ้านได้ 1 ประโยคโดยไม่ต้องเกรงใจ อยากให้เขาเข้าใจเรื่องอะไรมากที่สุดคะ?",
      "ความเงียบที่เราเลือกแบกไว้คนเดียวตอนนี้ มันกำลังช่วยปกป้องเขา หรือกำลังทำให้เราสองคนห่างกันโดยไม่รู้ตัวคะ?"
    ],
    realityGuardTh:
      "เคารพความกตัญญูและบริบทครอบครัวไทย ไม่ยุให้แตกหัก แต่ช่วยให้เห็นคุณค่าของตัวเองควบคู่กับความสัมพันธ์จริง"
  },
  lost_identity: {
    id: "lost_identity",
    titleTh: "หลงทาง & ไม่รู้ชอบอะไร (Designing Your Life · นิ้วกลม · พุทธทาส)",
    references: [
      "Designing Your Life — คิดแบบนักออกแบบชีวิต (Bill Burnett & Dave Evans)",
      "แนวคิดพุทธจิตวิทยา & ปรัชญาชีวิตภาษาไทย (ท่านพุทธทาส / นิ้วกลม)"
    ],
    coreInsightTh:
      "ตอนที่พลังชีวิตถูกใช้ไปกับการเอาตัวรอดและรับผิดชอบจนหมด ตัวรับความสุขมันจะชาไปชั่วคราว ไม่ใช่เพราะเราเป็นคนว่างเปล่า เราไม่จำเป็นต้องนั่งนึกให้เจอ 'สิ่งที่ชอบที่สุดในชีวิต' แค่สังเกตช่วงเวลาเล็กๆ ที่ทำแล้วใจไม่หนัก",
    thaiMetaphors: [
      "ตอนเครื่องยนต์ร้อนจัดเพื่อประคองรถขึ้นเขา เราไม่มีแรงมานั่งจัดแต่งรถให้สวยหรอกค่ะ แค่ประคองให้อยู่ในเลนได้ก็เก่งมากแล้ว",
      "ความชอบไม่ได้ซ่อนอยู่ในหัวให้เรานั่งนึกจนเครียดค่ะ มันมักซ่อนอยู่ในเรื่องเล็กๆ ที่เราทำแล้วลืมดูนาฬิกาสัก 10 นาทีในวันธรรมดา"
    ],
    reflectiveQuestions: [
      "ตลอดอาทิตย์ที่ผ่านมา มีช่วงเวลาสั้นๆ แค่ 10–15 นาทีตอนไหนไหมคะ ที่พอทำแล้วใจมันไม่หนักเท่าช่วงอื่นของวัน?",
      "ถ้าตัดคำว่า 'ต้องมีประโยชน์' กับ 'ต้องทำเงินได้' ทิ้งไปก่อน อะไรเล็กๆ ที่ทำแล้วแค่รู้สึกหายใจคล่องขึ้นบ้างคะ?"
    ],
    realityGuardTh:
      "อย่ากดดันให้ต้องหา Passion ยิ่งใหญ่ให้เจอวันนี้ ให้ลดความคาดหวังลงเหลือแค่สังเกตสิ่งที่ไม่หนักใจ"
  },
  night_rumination: {
    id: "night_rumination",
    titleTh: "คิดวน นอนไม่หลับ & โทษตัวเอง (Self-Compassion · Untethered Soul · วิสาโล)",
    references: [
      "Self-Compassion — เมตตาต่อตัวเอง (Kristin Neff)",
      "The Untethered Soul (Michael A. Singer)",
      "รู้ทันความคิดแบบไทย (พระไพศาล วิสาโล)"
    ],
    coreInsightTh:
      "ความคิดแย่ๆ ตอนดึกหรือคำตำหนิตัวเองเป็นแค่ 'เสียงในหัวที่ดังเกินจริงตอนเราล้า' ไม่ใช่ความจริงทั้งหมดของชีวิต ไม่ต้องสู้หรือไล่มันออกไป แค่รู้ทันว่ามันแวะมาเหมือนแขก แล้วถอยกลับมาอยู่กับลมหายใจและร่างกายตรงหน้า",
    thaiMetaphors: [
      "ความคิดวนตอนดึกมันเหมือนวิทยุที่ใครเปิดทิ้งไว้ในห้องข้างๆ ค่ะ เราแค่รู้ว่ามันกำลังเปิดอยู่ ไม่จำเป็นต้องเดินเข้าไปเถียงกับวิทยุตลอดทั้งคืน",
      "ลองคิดดูนะคะว่าถ้าเพื่อนสนิทที่สุดมาเจอเรื่องหนักแบบเดียวกับเราวันนี้ เราจะใจร้ายด่าเขาเหมือนที่กำลังด่าตัวเองอยู่ตอนนี้ไหม"
    ],
    reflectiveQuestions: [
      "ถ้าคืนนี้มีเพื่อนรักมานั่งเล่าเรื่องเดียวกับที่คุณเจออยู่ด้วยน้ำตา คุณอยากพูดปลอบเพื่อนคนนั้นว่าอะไรคะ?",
      "เสียงในหัวที่กำลังกดดันเราตอนนี้ จริงๆ มันเป็นเสียงความต้องการของเราเอง หรือเป็นความกลัวสายตาคนอื่นที่ฝังไว้นานแล้วคะ?"
    ],
    realityGuardTh:
      "ยอมรับความเหนื่อยได้เต็มที่ แต่ห้ามยืนยันคำกล่าวโทษที่ด้อยค่าตัวเองว่าจริง"
  }
};

const THAI_ANTI_TRANSLATION_GUIDE = [
  "[หลักภาษาใจคนไทย (ห้ามใช้คำตำราแปล)]",
  "- ห้ามใช้: 'ปลดล็อกความรู้สึก', 'สร้างขอบเขตที่ชัดเจน', 'เติมเต็มความสุขในปัจจุบัน', 'สำรวจความต้องการภายใน', 'กลไกทางจิตใจ', 'กิจกรรมที่สร้างสรรค์', 'subconscious', 'move on'",
  "- ให้ใช้ภาษาคนไทยคุยกันจริง: 'คลี่เรื่องที่ค้างในใจ', 'เว้นระยะถนอมใจตัวเอง', 'เรื่องเล็กๆ ที่ช่วยให้หายใจโล่งขึ้น', 'เสียงที่ค้างอยู่ข้างใน', 'เดินหน้าต่อ', 'พักใจไม่ให้ช้ำกว่าเดิม'"
].join("\n");

export function detectOunjaiThemes(text: string): OunjaiThemeId[] {
  const clean = text.trim();
  if (!clean) return [];
  const matched: OunjaiThemeId[] = [];
  for (const entry of THEME_PATTERNS) {
    if (entry.pattern.test(clean)) {
      matched.push(entry.id);
    }
    if (matched.length >= 2) break;
  }
  return matched;
}

export function formatOunjaiKbForPrompt(
  contextText: string,
  mode: "voice" | "chat" = "voice"
): string {
  const themes = detectOunjaiThemes(contextText);
  if (themes.length === 0) {
    return [
      "[คลังมุมมองจิตวิทยาและปรัชญาไทย — แนวทางกลาง]",
      "- ยังไม่ระบุปมชัด: ฟังจับคำสำคัญที่ผู้พูดใช้จริง แล้วเปรียบเทียบด้วยอุปมาไทยง่ายๆ 1 ภาพ + ถามคำถามสะกิดใจเฉพาะจุด 1 ข้อ (เช่น ถามแยกสิ่งที่คุมได้ vs คุมไม่ได้, หรือชวนมองใจตัวเองเหมือนคุยกับเพื่อนรัก)",
      THAI_ANTI_TRANSLATION_GUIDE
    ].join("\n");
  }

  const maxThemes = mode === "voice" ? 1 : 2;
  const blocks = themes.slice(0, maxThemes).map((id) => {
    const mod = OUNJAI_KB_MODULES[id];
    const metaphor = mod.thaiMetaphors[0] ?? "";
    const questions = mod.reflectiveQuestions.slice(0, 2).join(" / ");
    return [
      `• หมวด: ${mod.titleTh}`,
      `  อ้างอิง: ${mod.references.join(" | ")}`,
      `  แก่นความคิด: ${mod.coreInsightTh}`,
      `  ตัวอย่างภาพจำภาษาไทย: ${metaphor}`,
      `  ตัวอย่างคำถามสะกิดใจ (เลือกปรับให้เข้ากับคำพูดเขา 1 ข้อ): ${questions}`,
      `  จุดเตือนสติ: ${mod.realityGuardTh}`
    ].join("\n");
  });

  return [
    "[คลังมุมมองจิตวิทยาและปรัชญาไทย (เลือกใช้เป็นแรงบันดาลใจ ไม่ต้องท่องชื่อตำรา)]",
    ...blocks,
    THAI_ANTI_TRANSLATION_GUIDE
  ].join("\n");
}

/**
 * Formats all 5 Ounjai KB modules compactly for real-time voice sessions so Ounjai
 * retains full Thai metaphors and reflective questions even on cold starts or mid-call
 * topic shifts. Any matched primary theme receives expanded guidance.
 */
export function formatAllOunjaiKbCompactForVoice(
  primaryContextText = ""
): string {
  const matched = detectOunjaiThemes(primaryContextText);
  const primaryId: OunjaiThemeId | null = matched[0] ?? null;
  const allThemeIds = Object.keys(OUNJAI_KB_MODULES) as OunjaiThemeId[];

  const sections: string[] = [
    "[คลังมุมมองจิตวิทยาและปรัชญาไทย 5 หมวดหลัก (เลือกใช้เฉพาะเรื่องที่คุยจริง ห้ามท่องชื่อตำรา)]"
  ];

  if (primaryId) {
    const mod = OUNJAI_KB_MODULES[primaryId];
    const metaphor = mod.thaiMetaphors[0] ?? "";
    const questions = mod.reflectiveQuestions.slice(0, 2).join(" / ");
    sections.push(
      [
        `• [หมวดหลักตอนนี้] ${mod.titleTh}`,
        `  แก่นความคิด: ${mod.coreInsightTh}`,
        `  ตัวอย่างภาพจำภาษาไทย: ${metaphor}`,
        `  ตัวอย่างคำถามสะกิดใจ (เลือกปรับใช้ 1 ข้อ): ${questions}`,
        `  จุดเตือนสติ: ${mod.realityGuardTh}`
      ].join("\n")
    );
  }

  const remainingIds = primaryId
    ? allThemeIds.filter((id) => id !== primaryId)
    : allThemeIds;

  for (const id of remainingIds) {
    const mod = OUNJAI_KB_MODULES[id];
    const metaphor = mod.thaiMetaphors[0] ?? "";
    const question = mod.reflectiveQuestions[0] ?? "";
    sections.push(
      `• ${mod.titleTh}: ภาพจำ "${metaphor}" | คำถาม "${question}" | ระวัง: ${mod.realityGuardTh}`
    );
  }

  sections.push(THAI_ANTI_TRANSLATION_GUIDE);
  return sections.join("\n");
}
