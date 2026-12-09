import assert from "node:assert/strict";
import {
  getBangkokDateInfo,
  THAI_DAILY_LUCKY_COLORS,
  type DailyHoroscopePayload
} from "../apps/api/src/services/daily-horoscope.js";
import {
  buildDailyHoroscopeFlexMessage,
  buildDailyHoroscopePickFlexMessage
} from "../apps/api/src/services/line.js";
import {
  clearTellerRegistryCache,
  DISCIPLINE_SLUG_REGEX,
  resolveTellerDisplay,
  TELLER_ID_REGEX
} from "../apps/api/src/services/tellers.js";

function collectNodes(node: unknown, out: Record<string, unknown>[] = []): Record<string, unknown>[] {
  if (!node || typeof node !== "object") return out;
  if (Array.isArray(node)) {
    for (const item of node) collectNodes(item, out);
    return out;
  }
  const obj = node as Record<string, unknown>;
  out.push(obj);
  for (const val of Object.values(obj)) {
    collectNodes(val, out);
  }
  return out;
}

async function main(): Promise<void> {
  const dateInfo = getBangkokDateInfo(new Date("2026-12-07T07:30:00+07:00"));
  const luckyColors = THAI_DAILY_LUCKY_COLORS[dateInfo.weekdayIndex] ?? THAI_DAILY_LUCKY_COLORS[1];

  const sampleDailyMessage =
    "พลังงานของไพ่ The Tower (หัวตั้ง) ชี้ให้เห็นจุดเปลี่ยนฉับพลันที่ทำให้ต้องรื้อโครงสร้างเดิมเพื่อเริ่มต้นใหม่";
  const sampleDailyCaution =
    "ระวังอุบัติเหตุเล็กน้อยจากการเดินทาง การขับขี่ หรือคำพูดรุนแรงที่ทำให้แตกหักกับคนใกล้ตัว";

  const sampleHoroscope: DailyHoroscopePayload = {
    dateIso: dateInfo.dateIso,
    formattedDateTh: dateInfo.formattedDateTh,
    weekdayTh: dateInfo.weekdayTh,
    cardId: 16,
    nameTh: "หอคอย (The Tower)",
    nameEn: "The Tower",
    imageFilename: "16_the_tower.jpg",
    orientation: "upright",
    orientationLabel: "หัวตั้ง",
    dailyMessage: sampleDailyMessage,
    dailyCaution: sampleDailyCaution,
    luckyTip: "สวดมนต์ตั้งสติก่อนออกจากบ้าน และเลี่ยงการปะทะอารมณ์ตลอดวัน",
    luckyColors,
    luckyColorsTitle: "สีเสื้อมงคลประจำวัน",
    isPersonalizedColors: false,
    chosenSlot: 2
  };

  // 1. Test buildDailyHoroscopeFlexMessage
  const dailyFlex = buildDailyHoroscopeFlexMessage({
    horoscope: sampleHoroscope,
    nickname: "บอส",
    zodiacTh: "ราศีพฤษภ",
    dailyHoroscopeEnabled: true,
    latestPalmDaysAgo: 10,
    liffUrl: "https://liff.line.me/2000000000-test",
    assetBaseUrl: "https://mutelive.truebalance-audit.com",
    alreadyDrawnNote: true
  });

  assert.equal(dailyFlex.type, "flex");
  const dailyBubble = dailyFlex.contents as Record<string, unknown>;
  assert.equal(dailyBubble.type, "bubble");

  const dailyBody = dailyBubble.body as { contents: Record<string, unknown>[] };
  const tarotCardContainer = dailyBody.contents[0] as { contents: Record<string, unknown>[] };
  const tarotContents = tarotCardContainer.contents;

  // 1a. Verify alreadyDrawnNote full-width subtle banner (with wrap enabled)
  const pillBox = tarotContents[0];
  const pillTextNodes = collectNodes(pillBox).filter(
    (n) => n.type === "text" && typeof n.text === "string"
  );
  assert.ok(
    pillTextNodes.some((n) => (n.text as string).includes("เปิดไพ่วันนี้แล้ว")),
    "Expected compact banner containing 'เปิดไพ่วันนี้แล้ว'"
  );
  assert.ok(
    pillTextNodes.some((n) => n.wrap === true),
    "Expected alreadyDrawnNote text node to enable wrap: true"
  );
  assert.ok(
    !JSON.stringify(pillBox).includes("\n"),
    "Expected alreadyDrawnNote banner to avoid hard line breaks"
  );

  // 1b. Verify dailyMessage is in full-width container, NOT inside the horizontal card spotlight row
  const spotlightRow = tarotContents[1];
  assert.equal(spotlightRow.layout, "horizontal", "Expected spotlight row to be horizontal");
  assert.ok(
    !JSON.stringify(spotlightRow).includes(sampleDailyMessage),
    "dailyMessage must NOT be placed inside the horizontal card spotlight row"
  );
  const fullWidthMessageNode = tarotContents.find(
    (n) => n.type === "text" && n.text === sampleDailyMessage
  );
  assert.ok(fullWidthMessageNode, "Expected dailyMessage in full-width tarotCardBox container");

  // 1c. Verify amber caution box ('ข้อควรระวังวันนี้') when dailyCaution is present
  const cautionBox = tarotContents.find(
    (n) =>
      n.type === "box" &&
      n.backgroundColor === "#241709" &&
      n.borderColor === "#D97706"
  );
  assert.ok(cautionBox, "Expected amber caution box (#241709 / #D97706)");
  const cautionStr = JSON.stringify(cautionBox);
  assert.ok(cautionStr.includes("ข้อควรระวังวันนี้"), "Expected 'ข้อควรระวังวันนี้' heading");
  assert.ok(cautionStr.includes(sampleDailyCaution), "Expected dailyCaution text in caution box");

  // Also verify caution box is omitted when dailyCaution is null/empty
  const dailyFlexNoCaution = buildDailyHoroscopeFlexMessage({
    horoscope: { ...sampleHoroscope, dailyCaution: null },
    dailyHoroscopeEnabled: false,
    liffUrl: "https://liff.line.me/2000000000-test",
    assetBaseUrl: "https://mutelive.truebalance-audit.com",
    alreadyDrawnNote: false
  });
  const noCautionNodes = collectNodes(dailyFlexNoCaution.contents);
  assert.ok(
    !noCautionNodes.some((n) => n.text === "ข้อควรระวังวันนี้"),
    "Expected caution box to be omitted when dailyCaution is null"
  );
  console.log("[verify:daily] 1. buildDailyHoroscopeFlexMessage layout/caution/pill: PASS");

  // 2. Test buildDailyHoroscopePickFlexMessage
  const pickFlex = buildDailyHoroscopePickFlexMessage({
    dateInfo,
    luckyColors,
    luckyColorsTitle: "สีเสื้อมงคลประจำวัน",
    isPersonalizedColors: false,
    nickname: "บอส",
    zodiacTh: "ราศีพฤษภ",
    dailyHoroscopeEnabled: true,
    assetBaseUrl: "https://mutelive.truebalance-audit.com"
  });

  assert.equal(pickFlex.type, "flex");
  const pickBubble = pickFlex.contents as Record<string, unknown>;
  assert.equal(pickBubble.type, "bubble");
  const pickNodes = collectNodes(pickBubble);

  for (const slot of [1, 2, 3]) {
    const slotPostback = pickNodes.find(
      (n) =>
        n.type === "postback" &&
        typeof n.data === "string" &&
        n.data.includes(`action=daily_pick&slot=${slot}`)
    );
    assert.ok(slotPostback, `Expected postback slot for action=daily_pick&slot=${slot}`);
  }

  const pickJson = JSON.stringify(pickBubble);
  assert.ok(pickJson.includes("สีเสื้อมงคลประจำวัน"), "Expected lucky colors title");
  assert.ok(pickJson.includes("การงาน") && pickJson.includes(luckyColors.work), "Expected work lucky color");
  assert.ok(pickJson.includes("การเงิน") && pickJson.includes(luckyColors.money), "Expected money lucky color");
  assert.ok(pickJson.includes("เมตตา/รัก") && pickJson.includes(luckyColors.love), "Expected love lucky color");
  assert.ok(pickJson.includes("ควรเลี่ยง") && pickJson.includes(luckyColors.avoid), "Expected avoid color");
  console.log("[verify:daily] 2. buildDailyHoroscopePickFlexMessage 3 slots & lucky colors: PASS");

  // 3. Test TELLER_ID_REGEX, DISCIPLINE_SLUG_REGEX, resolveTellerDisplay
  for (const slug of ["numerology", "astrology", "physiognomy"]) {
    assert.ok(DISCIPLINE_SLUG_REGEX.test(slug), `Expected '${slug}' to match DISCIPLINE_SLUG_REGEX`);
  }
  for (const badSlug of ["Tarot", "1bad", "a-b", "x"]) {
    assert.ok(!DISCIPLINE_SLUG_REGEX.test(badSlug), `Expected '${badSlug}' to fail DISCIPLINE_SLUG_REGEX`);
  }

  for (const id of ["numerology_master", "fengshui-1"]) {
    assert.ok(TELLER_ID_REGEX.test(id), `Expected '${id}' to match TELLER_ID_REGEX`);
  }
  for (const badId of ["Pan", "1abc", "a b", "x"]) {
    assert.ok(!TELLER_ID_REGEX.test(badId), `Expected '${badId}' to fail TELLER_ID_REGEX`);
  }

  clearTellerRegistryCache();
  const panDisplay = await resolveTellerDisplay("pan");
  assert.equal(panDisplay.id, "pan");
  assert.equal(panDisplay.discipline, "palmistry");
  assert.ok(panDisplay.name.includes("คำออย"));
  assert.ok(panDisplay.shortName.length > 0);
  assert.ok(panDisplay.avatarPath.startsWith("/"));

  const seerDisplay = await resolveTellerDisplay("seer");
  assert.equal(seerDisplay.id, "seer");
  assert.equal(seerDisplay.discipline, "tarot");
  assert.ok(seerDisplay.name.includes("เซีย"));
  assert.ok(seerDisplay.shortName.length > 0);
  assert.ok(seerDisplay.avatarPath.startsWith("/"));

  console.log("[verify:daily] 3. TELLER_ID_REGEX, DISCIPLINE_SLUG_REGEX & resolveTellerDisplay: PASS");
  console.log("DAILY_AND_EXTENSIBILITY_TESTS_PASSED");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
