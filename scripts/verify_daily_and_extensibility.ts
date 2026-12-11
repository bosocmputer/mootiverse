import assert from "node:assert/strict";
import { computeThaiAstrology } from "../apps/api/src/services/astrology.js";
import {
  buildPersonalizedDailyCaution,
  getBangkokDateInfo,
  THAI_DAILY_LUCKY_COLORS,
  type DailyHoroscopePayload
} from "../apps/api/src/services/daily-horoscope.js";
import {
  buildDailyHoroscopeFlexMessage,
  buildDailyHoroscopePickFlexMessage,
  buildWeeklyCautionFlexMessage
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

  // 1. Test buildDailyHoroscopeFlexMessage (no สีเสื้อ + header + caution box)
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
  assert.ok(!dailyFlex.altText.includes("สีเสื้อ"), "dailyFlex.altText must NOT contain 'สีเสื้อ'");
  const dailyBubble = dailyFlex.contents as Record<string, unknown>;
  assert.equal(dailyBubble.type, "bubble");
  const dailyFlexStr = JSON.stringify(dailyBubble);
  assert.ok(!dailyFlexStr.includes("สีเสื้อ"), "dailyFlex bubble must NOT contain 'สีเสื้อ'");
  assert.ok(dailyFlexStr.includes("ดวงประจำวัน & ข้อควรระวัง"), "Expected 'ดวงประจำวัน & ข้อควรระวัง' header");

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
  console.log("[verify:daily] 1. buildDailyHoroscopeFlexMessage layout/caution/no-shirt-color: PASS");

  // 2. Test buildPersonalizedDailyCaution (with birth_date + palm vs without birth_date)
  const astroBoss = computeThaiAstrology("1994-05-10");
  assert.ok(astroBoss, "Expected valid Thai astrology for 1994-05-10");
  const personalWithProfile = buildPersonalizedDailyCaution({
    dateInfo,
    nickname: "บอส",
    astrology: astroBoss,
    palmSummary: {
      headline: "เส้นสมองยาวเด่น",
      caution: "ระวังความเครียดสะสมจากการรับภาระงานหลายด้านพร้อมกัน"
    }
  });
  assert.ok(personalWithProfile.title.includes("บอส"), "Expected personalized nickname in title");
  assert.ok(personalWithProfile.caution.length > 10, "Expected non-empty personalized caution");
  assert.ok(
    personalWithProfile.sourceTags.includes("ลายมือล่าสุด"),
    "Expected 'ลายมือล่าสุด' in sourceTags"
  );

  const personalNoBirthDate = buildPersonalizedDailyCaution({
    dateInfo,
    nickname: null,
    astrology: null
  });
  assert.ok(personalNoBirthDate.title.includes("วันนี้คุณ"), "Expected generic title without nickname");
  assert.ok(personalNoBirthDate.caution.length > 10, "Expected non-empty fallback caution");
  assert.ok(personalNoBirthDate.actionTip.length > 5, "Expected non-empty actionTip");
  console.log("[verify:daily] 2. buildPersonalizedDailyCaution (with & without birth_date): PASS");

  // 3. Test buildDailyHoroscopePickFlexMessage + isFinalBeforePause
  const pickFlex = buildDailyHoroscopePickFlexMessage({
    dateInfo,
    personalCaution: personalWithProfile,
    nickname: "บอส",
    zodiacTh: astroBoss.zodiacTh,
    dailyHoroscopeEnabled: true,
    isFinalBeforePause: true,
    assetBaseUrl: "https://mutelive.truebalance-audit.com"
  });

  assert.equal(pickFlex.type, "flex");
  assert.ok(!pickFlex.altText.includes("สีเสื้อ"), "pickFlex.altText must NOT contain 'สีเสื้อ'");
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
  assert.ok(!pickJson.includes("สีเสื้อ"), "pickBubble must NOT contain 'สีเสื้อ'");
  assert.ok(pickJson.includes("ดวงประจำวัน & ข้อควรระวัง"), "Expected Pick card header");
  assert.ok(pickJson.includes(personalWithProfile.caution), "Expected personalized caution on Pick card");
  assert.ok(
    pickJson.includes("ดวงวันนี้") && pickJson.includes("เปิดดวงเช้า"),
    "Expected polite auto-pause + reopen notice when isFinalBeforePause is true"
  );
  console.log("[verify:daily] 3. buildDailyHoroscopePickFlexMessage 3 slots, caution & isFinalBeforePause: PASS");

  // 4. Test buildWeeklyCautionFlexMessage
  const weeklyCaution = buildPersonalizedDailyCaution({
    dateInfo,
    nickname: "บอส",
    astrology: astroBoss,
    isWeekly: true
  });
  const weeklyFlex = buildWeeklyCautionFlexMessage({
    personalCaution: weeklyCaution,
    formattedDateTh: dateInfo.formattedDateTh,
    nickname: "บอส",
    zodiacTh: astroBoss.zodiacTh,
    liffUrl: "https://liff.line.me/2000000000-test",
    assetBaseUrl: "https://mutelive.truebalance-audit.com"
  });
  assert.equal(weeklyFlex.type, "flex");
  assert.ok(!weeklyFlex.altText.includes("สีเสื้อ"), "weeklyFlex.altText must NOT contain 'สีเสื้อ'");
  const weeklyJson = JSON.stringify(weeklyFlex.contents);
  assert.ok(!weeklyJson.includes("สีเสื้อ"), "weeklyFlex must NOT contain 'สีเสื้อ'");
  assert.ok(weeklyJson.includes(weeklyCaution.caution), "Expected weekly caution text in bubble");
  assert.ok(weeklyJson.includes("ปิดรับการแจ้งเตือน"), "Expected 'ปิดรับการแจ้งเตือน' button in weekly Flex");
  console.log("[verify:daily] 4. buildWeeklyCautionFlexMessage: PASS");

  // 5. Test TELLER_ID_REGEX, DISCIPLINE_SLUG_REGEX, resolveTellerDisplay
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

  console.log("[verify:daily] 5. TELLER_ID_REGEX, DISCIPLINE_SLUG_REGEX & resolveTellerDisplay: PASS");
  console.log("DAILY_AND_EXTENSIBILITY_TESTS_PASSED");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
