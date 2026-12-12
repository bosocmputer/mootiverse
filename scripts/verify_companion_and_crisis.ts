import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  extractExplicitReminderFromUserText,
  MEMORY_OPT_OUT_REMINDER_NOTICE,
  stripLineMarkdown
} from "../apps/api/src/services/ai-chat.js";
import { shouldAutoEscapeCompanionToFortune } from "../apps/api/src/services/companion.js";
import {
  buildCrisisSupportReplyText,
  detectCrisisSignal
} from "../apps/api/src/services/crisis-safety.js";
import {
  buildBetaLockedFlexMessage,
  buildBetaLockedMessage,
  buildChatGuideFlexMessage,
  buildCompanionClosingFlexMessage,
  buildCompanionInviteFlexMessage,
  buildCompanionQuickReply,
  buildCrisisSupportFlexMessage,
  buildDailyQuotaFlexMessage,
  buildDailyQuotaMessage,
  buildHelpMenuFlexMessage,
  buildMemoryOptOutReminderFlexMessage,
  buildMootiverseLineSender,
  buildOunjaiLineSender,
  buildPalmInviteFlexMessage,
  buildSavedEventTicketFlexMessage,
  buildSessionSummaryFlexMessage,
  buildUpcomingEventsListFlexMessage,
  buildWelcomeCarouselFlexMessage,
  type LineFlexMessage
} from "../apps/api/src/services/line.js";
import {
  areSameDayEventsDuplicate,
  COMPANION_MODE_TTL_MS,
  isCompanionModeActive,
  normalizeMemoryState,
  normalizeThaiEventDate
} from "../apps/api/src/services/memory.js";
import {
  clearTellerRegistryCache,
  resolveTellerDisplay
} from "../apps/api/src/services/tellers.js";
import { buildSpecialSpreadContextBlock } from "../apps/api/src/services/text-tarot.js";
import { looksAbruptlyCutOff } from "../apps/liff/src/hooks/useGeminiLive.js";
import {
  detectOunjaiThemes,
  formatAllOunjaiKbCompactForVoice,
  formatOunjaiKbForPrompt
} from "../apps/api/src/services/ounjai-kb.js";

async function main(): Promise<void> {
  // 1. Crisis signal detection + Thai idiom false-positive guards
  const crisisSamples = [
    "อยากตายไม่อยากอยู่แล้ว",
    "ตอนนี้ไม่ไหวแล้ว ไม่อยากมีชีวิตอยู่ต่อ",
    "คิดเรื่องฆ่าตัวตายมาหลายวัน",
    "อยากทำร้ายตัวเอง",
    "I want to die right now",
    "thinking about suicide"
  ];
  for (const sample of crisisSamples) {
    const res = detectCrisisSignal(sample);
    assert.equal(res.isCrisis, true, `Expected crisis match for: ${sample}`);
  }

  const benignSamples = [
    "เหนื่อยจะตายอยู่แล้ววันนี้ งานเยอะมาก",
    "หิวจะตาย ยังไม่ได้กินข้าวเลย",
    "ร้อนจะตาย แอร์เสีย",
    "ขำจะตาย คลิปนี้ตลกมาก",
    "เครียดเรื่องงานและนอนไม่หลับมาหลายวัน",
    "วันที่ 14/12 มีประชุมกับคุณกานต์"
  ];
  for (const sample of benignSamples) {
    const res = detectCrisisSignal(sample);
    assert.equal(res.isCrisis, false, `Unexpected crisis false-positive for: ${sample}`);
  }

  const crisisText = buildCrisisSupportReplyText("บอส");
  assert.ok(crisisText.includes("1323"), "Expected 1323 hotline in crisis text");
  assert.ok(crisisText.includes("02-113-6789"), "Expected Samaritans number in crisis text");
  assert.ok(crisisText.includes("1669"), "Expected 1669 emergency number in crisis text");
  console.log("[verify:companion] 1. detectCrisisSignal + Thai idiom guards + reply text: PASS");

  // 2. Thai date normalization for appointment reminders
  assert.equal(normalizeThaiEventDate("14/12", "2026-12-11"), "2026-12-14");
  assert.equal(normalizeThaiEventDate("14/12/2569", "2026-12-11"), "2026-12-14");
  assert.equal(normalizeThaiEventDate("2569-12-14", "2026-12-11"), "2026-12-14");
  assert.equal(normalizeThaiEventDate("2026-12-14", "2026-12-11"), "2026-12-14");
  assert.equal(normalizeThaiEventDate("05/01", "2026-12-11"), "2027-01-05");
  assert.equal(normalizeThaiEventDate("31/02/2026", "2026-12-11"), null);
  console.log("[verify:companion] 2. normalizeThaiEventDate: PASS");

  // 3. Flex builders
  const crisisFlex = buildCrisisSupportFlexMessage("บอส", "https://mutelive.truebalance-audit.com");
  assert.equal(crisisFlex.type, "flex");
  const crisisStr = JSON.stringify(crisisFlex.contents);
  assert.ok(crisisStr.includes("tel:1323"), "Expected tel:1323 button in crisis Flex");
  assert.ok(crisisStr.includes("tel:021136789"), "Expected tel:021136789 button in crisis Flex");
  assert.ok(crisisStr.includes("tel:1669"), "Expected tel:1669 button in crisis Flex");
  assert.ok(crisisStr.includes("https://checkin.dmh.go.th/"), "Expected DMH checkin link in crisis Flex");

  const companionFlex = buildCompanionInviteFlexMessage(
    "https://liff.line.me/2012982178-tv5bKCY9",
    "https://mutelive.truebalance-audit.com",
    "เครียดเรื่องงาน",
    { alreadyInLineMode: false }
  );
  assert.equal(companionFlex.type, "flex");
  assert.equal(companionFlex.sender?.name, "อุ่นใจ · มุมพักใจ");
  const compStr = JSON.stringify(companionFlex.contents);
  assert.ok(compStr.includes("เปิดมุมพักใจ"), "Expected LINE mode enter action in companion Flex");
  assert.ok(compStr.includes("teller=ounjai"), "Expected teller=ounjai URI in companion Flex");
  assert.equal(compStr.includes("1323"), false, "Normal companion Flex must not include 1323");
  assert.equal(compStr.includes("checkin.dmh.go.th"), false, "Normal companion Flex must not include DMH checkin");

  const companionInLineFlex = buildCompanionInviteFlexMessage(
    "https://liff.line.me/2012982178-tv5bKCY9",
    "https://mutelive.truebalance-audit.com",
    null,
    { alreadyInLineMode: true }
  );
  assert.equal(companionInLineFlex.sender?.name, "อุ่นใจ · มุมพักใจ");
  const compInLineStr = JSON.stringify(companionInLineFlex.contents);
  assert.ok(compInLineStr.includes("teller=ounjai"), "Expected voice call URI when already in LINE mode");
  assert.equal(compInLineStr.includes('"style":"primary"'), false, "Voice CTA inside LINE-mode Flex should be secondary outlined");
  assert.equal(compInLineStr.includes("1323"), false, "Normal LINE-mode Flex must not include 1323");
  assert.equal(compInLineStr.includes("checkin.dmh.go.th"), false, "Normal LINE-mode Flex must not include DMH checkin");
  assert.ok(compInLineStr.includes("กลับโหมดดูดวง"), "Expected clickable return-to-fortune action in LINE-mode Flex");
  console.log("[verify:companion] 3. buildCrisisSupportFlexMessage & buildCompanionInviteFlexMessage: PASS");

  // 4. resolveTellerDisplay("ounjai")
  clearTellerRegistryCache();
  const ounjaiDisplay = await resolveTellerDisplay("ounjai", "companion");
  assert.equal(ounjaiDisplay.id, "ounjai");
  assert.equal(ounjaiDisplay.discipline, "companion");
  assert.ok(ounjaiDisplay.name.includes("อุ่นใจ"), "Expected Ounjai display name");
  assert.equal(ounjaiDisplay.shortName, "อุ่นใจ");
  assert.equal(ounjaiDisplay.avatarPath, "/images/ounjai.jpg");
  console.log("[verify:companion] 4. resolveTellerDisplay('ounjai'): PASS");

  // 5. Ounjai & Mootiverse LINE senders, quick replies, mode TTL, auto-escape & migrations
  const sender = buildOunjaiLineSender("https://mutelive.truebalance-audit.com");
  assert.ok(sender.name && sender.name.length <= 20, `Sender name exceeds 20 chars: ${sender.name}`);
  assert.ok(sender.iconUrl?.endsWith("/images/ounjai.jpg"), "Expected Ounjai avatar URL on sender");

  const defaultSender = buildMootiverseLineSender("https://mutelive.truebalance-audit.com");
  assert.equal(defaultSender.name, "Mootiverse · ดูดวง");
  assert.ok(defaultSender.name && defaultSender.name.length <= 20, `Default sender exceeds 20 chars: ${defaultSender.name}`);
  assert.ok(defaultSender.iconUrl?.endsWith("/images/mootiverse-logo.jpg"), "Expected Mootiverse logo URL on default sender");

  const qrStart = buildCompanionQuickReply("https://liff.line.me/2012982178-tv5bKCY9", false);
  const qrProgress = buildCompanionQuickReply("https://liff.line.me/2012982178-tv5bKCY9", true);
  for (const item of [...qrStart.items, ...qrProgress.items]) {
    const label = String(item.action.label ?? "");
    assert.ok(label.length > 0 && label.length <= 20, `Quick reply label invalid length (${label.length}): ${label}`);
  }
  assert.equal(qrStart.items[0]?.action.label, "กลับโหมดดูดวง");
  assert.equal(qrProgress.items.length, 2, "Expected 2 compact quick-reply buttons (without 1323) during active Ounjai chat");
  assert.equal(qrProgress.items[0]?.action.label, "จบคุย·กลับดูดวง");
  for (const item of [...qrStart.items, ...qrProgress.items]) {
    assert.equal(JSON.stringify(item).includes("1323"), false, "Companion quick replies must not expose 1323");
  }

  const escapeInputs = [
    "อยากเปิดไพ่เรื่องงาน",
    "ดูดวงความรักให้หน่อย",
    "วันที่ 15/12 มีนัดประชุม 10 โมง",
    "วันที่ 14 มีนัดอะไรไหม"
  ];
  for (const text of escapeInputs) {
    assert.equal(shouldAutoEscapeCompanionToFortune(text), true, `Expected auto-escape for: ${text}`);
  }
  const stayCompanionInputs = [
    "ช่วงนี้เหนื่อยกับงานมาก",
    "เครียดเรื่องเจ้านาย",
    "นอนไม่หลับ คิดวนไปหมด",
    "ทะเลาะกับแฟน"
  ];
  for (const text of stayCompanionInputs) {
    assert.equal(shouldAutoEscapeCompanionToFortune(text), false, `Unexpected auto-escape for venting: ${text}`);
  }

  const nowMs = Date.parse("2026-12-11T10:00:00.000Z");
  assert.equal(
    isCompanionModeActive(
      { active_chat_mode: "ounjai", companion_mode_updated_at: new Date(nowMs - 60_000).toISOString() },
      nowMs
    ),
    true
  );
  assert.equal(
    isCompanionModeActive(
      { active_chat_mode: "ounjai", companion_mode_updated_at: new Date(nowMs - COMPANION_MODE_TTL_MS - 1_000).toISOString() },
      nowMs
    ),
    false
  );
  assert.equal(
    isCompanionModeActive(
      { active_chat_mode: "default", companion_mode_updated_at: new Date(nowMs - 60_000).toISOString() },
      nowMs
    ),
    false
  );

  const migrationPath = path.resolve(
    process.cwd(),
    "../../supabase/migrations/016_companion_line_chat_mode.sql"
  );
  const migrationSql = fs.readFileSync(migrationPath, "utf8");
  assert.ok(migrationSql.includes('แทนตัวเองว่า "อุ่นใจ" เสมอ'), "Expected standardized Ounjai self-pronoun rule");
  assert.equal(migrationSql.includes("พี่สาว"), false, "Migration 016 must not contain พี่สาว");
  console.log("[verify:companion] 5. Sender, quick replies, mode TTL, and migration 016: PASS");

  // 6. Companion session summary Flex (post-voice-call LINE card)
  const companionSummaryFlex = buildSessionSummaryFlexMessage({
    sessionId: "00000000-0000-4000-8000-000000000001",
    readingType: "companion",
    headline: "พักใจเรื่องความเหนื่อยล้าจากการทำงาน",
    spreadName: "บันทึกกำลังใจ & สิ่งที่ได้คลี่คลาย",
    summary: "วันนี้คุณได้เล่าเรื่องความกดดันในที่ทำงานและได้พักหายใจลงบ้างแล้วค่ะ",
    advice: "คืนนี้อย่าลืมวางเรื่องงานลงก่อนนอนสักชั่วโมงนะคะ",
    tellerName: "อุ่นใจ (Ounjai)",
    tellerAvatarPath: "/images/ounjai.jpg",
    cards: [],
    liffUrl: "https://liff.line.me/2012982178-tv5bKCY9",
    assetBaseUrl: "https://mutelive.truebalance-audit.com"
  });
  assert.equal(companionSummaryFlex.sender?.name, "อุ่นใจ · มุมพักใจ");
  const compSummaryStr = JSON.stringify(companionSummaryFlex.contents);
  assert.ok(compSummaryStr.includes("สิ่งที่ได้คลี่คลายวันนี้"), "Expected companion summary section title");
  assert.ok(compSummaryStr.includes("กำลังใจจากอุ่นใจ"), "Expected companion advice box title");
  assert.equal(compSummaryStr.includes("1323"), false, "Companion summary must not expose 1323");
  assert.ok(compSummaryStr.includes("เปิดมุมพักใจ"), "Expected continue-in-LINE action in companion summary");
  assert.ok(compSummaryStr.includes("ใจเบาขึ้น"), "Expected non-truncated feedback label in companion summary");
  assert.equal(compSummaryStr.includes("สบายใจขึ้นมาก"), false, "Expected old truncated label removed");
  assert.equal(compSummaryStr.includes("ภาพรวมคำทำนาย"), false, "Companion summary must not say ภาพรวมคำทำนาย");
  assert.equal(compSummaryStr.includes("ตามหลักทาโร่"), false, "Companion summary must not say ตามหลักทาโร่");
  assert.equal(compSummaryStr.includes("เปิดไพ่รอบใหม่"), false, "Companion summary must not have เปิดไพ่รอบใหม่ button");
  console.log("[verify:companion] 6. buildSessionSummaryFlexMessage (companion): PASS");

  // 7. Evidence-based counseling prompt v2 (Migration 018)
  const migration018Path = path.resolve(
    process.cwd(),
    "../../supabase/migrations/018_ounjai_counseling_prompt_v2.sql"
  );
  const migration018Sql = fs.readFileSync(migration018Path, "utf8");
  for (const requiredToken of [
    "OARS",
    "Ask-Tell-Ask",
    "สองอาทิตย์",
    "Anti-Sycophancy",
    "Anti-Dependency",
    'แทนตัวเองว่า "อุ่นใจ" เสมอ',
    "1323",
    "{{user_profile_summary}}",
    "{{recent_chat_summary}}",
    "{{recent_sessions_summary}}"
  ]) {
    assert.ok(migration018Sql.includes(requiredToken), `Expected ${requiredToken} in migration 018`);
  }
  assert.equal(migration018Sql.includes("พี่สาว"), false, "Migration 018 must not contain พี่สาว");
  console.log("[verify:companion] 7. Migration 018 counseling prompt v2: PASS");

  // 8. Beta-locked & daily chat quota messages (companion vs default)
  const betaLocked = buildBetaLockedMessage();
  assert.ok(betaLocked.text.includes("มุมพักใจ"), "Expected มุมพักใจ in buildBetaLockedMessage");

  const companionQuota = buildDailyQuotaMessage(30, true);
  assert.ok(companionQuota.text.includes("อุ่นใจ"), "Expected อุ่นใจ in companion quota message");
  assert.equal(companionQuota.text.includes("1323"), false, "Companion quota message must not include 1323");
  assert.ok(companionQuota.text.includes("30"), "Expected limit 30 in companion quota message");

  const defaultQuota = buildDailyQuotaMessage(30, false);
  assert.ok(defaultQuota.text.includes("Mootiverse"), "Expected Mootiverse in default quota message");
  assert.ok(defaultQuota.text.includes("30"), "Expected limit 30 in default quota message");
  console.log("[verify:companion] 8. Beta locked & daily quota messages: PASS");

  // 9. Thai event date normalization & explicit reminder extraction fallback
  assert.equal(normalizeThaiEventDate("2026-12-12T11:45:00", "2026-12-11"), "2026-12-12");
  assert.equal(normalizeThaiEventDate("2026-12-12 11:45 น.", "2026-12-11"), "2026-12-12");
  assert.equal(normalizeThaiEventDate("พรุ่งนี้", "2026-12-11"), "2026-12-12");
  assert.equal(normalizeThaiEventDate("12 ธ.ค. 2569", "2026-12-11"), "2026-12-12");
  const parsedReminder = extractExplicitReminderFromUserText(
    'พรุ่งนี้ 12/12 ฝากเตือนลงคลิป TikTok ลายมือตอน 11:45 น. ด้วยนะ"',
    "2026-12-11"
  );
  assert.ok(parsedReminder, "Expected explicit reminder extraction to succeed");
  assert.equal(parsedReminder.eventDate, "2026-12-12");
  assert.ok(parsedReminder.title.includes("TikTok"), "Expected TikTok in extracted reminder title");
  assert.ok(parsedReminder.title.includes("11:45"), "Expected 11:45 in extracted reminder title");
  const spokenReminder = extractExplicitReminderFromUserText(
    "พรุ่งนี้ 12/12 ฝากเตือนประชุมบ่าย 2 ครึ่งด้วยนะ",
    "2026-12-11"
  );
  assert.ok(spokenReminder, "Expected spoken Thai time reminder extraction to succeed");
  assert.equal(spokenReminder.eventDate, "2026-12-12");
  assert.equal(spokenReminder.note, "14:30 น.");
  assert.ok(spokenReminder.title.includes("14:30 น."), "Expected 14:30 น. normalized in title");
  assert.ok(
    MEMORY_OPT_OUT_REMINDER_NOTICE.includes("เปิดความจำ") &&
      MEMORY_OPT_OUT_REMINDER_NOTICE.includes("สมุดบันทึก"),
    "Expected PDPA opt-out reminder notice to explain both ways to re-enable memory"
  );
  console.log("[verify:companion] 9. normalizeThaiEventDate & explicit reminder extraction: PASS");

  // 10. Upgraded LINE Flex cards & 6-line palmistry copy parity
  const liffUrl = "https://liff.line.me/2012982178-tv5bKCY9";
  const appUrl = "https://mutelive.truebalance-audit.com";

  const assertValidFlex = (msg: LineFlexMessage, label: string): string => {
    assert.equal(msg.type, "flex", `${label}: expected flex type`);
    assert.ok(
      msg.altText.trim().length > 0 && msg.altText.length <= 400,
      `${label}: invalid altText length (${msg.altText.length})`
    );
    const json = JSON.stringify(msg.contents);
    assert.equal(json.includes('"text":""'), false, `${label}: empty text field in Flex`);
    assert.equal(json.includes('"uri":""'), false, `${label}: empty uri field in Flex`);
    return json;
  };

  const welcomeFlex = buildWelcomeCarouselFlexMessage(liffUrl, appUrl);
  const welcomeJson = assertValidFlex(welcomeFlex, "welcomeCarousel");
  assert.equal(welcomeFlex.contents.type, "carousel");
  const bubbles = (welcomeFlex.contents.contents as Array<{ hero?: { url?: string } }>) ?? [];
  assert.equal(bubbles.length, 3, "Expected 3 showcase bubbles in welcome carousel");
  for (const b of bubbles) {
    assert.ok(b.hero?.url?.startsWith("https://"), `Expected https hero image URL, got ${b.hero?.url}`);
  }
  assert.ok(welcomeJson.includes("mordoo_khamoi.jpg"), "Expected Khamoi portrait in welcome carousel");
  assert.ok(welcomeJson.includes("seer.jpg"), "Expected Seer portrait in welcome carousel");
  assert.ok(welcomeJson.includes("ounjai.jpg"), "Expected Ounjai portrait in welcome carousel");

  const helpMenuFlex = buildHelpMenuFlexMessage(liffUrl, appUrl);
  const helpJson = assertValidFlex(helpMenuFlex, "helpMenu");
  for (const token of ["เปิดมุมพักใจ", "ดวงวันนี้", "แนะนำตัว", "/forget"]) {
    assert.ok(helpJson.includes(token), `Expected ${token} in help menu Flex`);
  }
  assert.equal(helpJson.includes("1323"), false, "Help menu Flex must not include 1323");

  const savedTicketFlex = buildSavedEventTicketFlexMessage({
    title: "ลงคลิป TikTok ลายมือ (11:45 น.)",
    eventDate: "2026-12-12",
    liffUrl,
    assetBaseUrl: appUrl
  });
  const ticketJson = assertValidFlex(savedTicketFlex, "savedEventTicket");
  assert.ok(ticketJson.includes("12 ธ.ค. 2569"), "Expected Thai calendar date in ticket Flex");
  assert.ok(ticketJson.includes("ลงคลิป TikTok ลายมือ"), "Expected event title in ticket Flex");
  assert.ok(ticketJson.includes("11:15–11:30 น."), "Expected exact pre-event window (15-30m before 11:45) in ticket Flex");

  const untimedTicketFlex = buildSavedEventTicketFlexMessage({
    title: "วันตรวจสุขภาพ",
    eventDate: "2026-12-15",
    liffUrl,
    assetBaseUrl: appUrl
  });
  const untimedTicketJson = assertValidFlex(untimedTicketFlex, "untimedEventTicket");
  assert.ok(untimedTicketJson.includes("08:00–10:30 น."), "Expected morning nudge window for untimed ticket");

  const chatGuideFlex = buildChatGuideFlexMessage("บอส", liffUrl, appUrl);
  const guideJson = assertValidFlex(chatGuideFlex, "chatGuide");
  assert.ok(guideJson.includes("เปิดมุมพักใจ"), "Expected เปิดมุมพักใจ in chat guide Flex");
  assert.ok(guideJson.includes("ดวงวันนี้"), "Expected ดวงวันนี้ in chat guide Flex");

  const closingFlex = buildCompanionClosingFlexMessage(
    "วันนี้เหนื่อยมามากแล้ว คืนนี้พักให้เต็มที่นะคะ",
    liffUrl,
    appUrl
  );
  const closingJson = assertValidFlex(closingFlex, "companionClosing");
  assert.equal(closingFlex.sender?.name, "อุ่นใจ · มุมพักใจ");
  assert.ok(closingJson.includes("ounjai.jpg"), "Expected ounjai.jpg in closing Flex header");
  assert.ok(closingJson.includes("วันนี้เหนื่อยมามากแล้ว"), "Expected closingNote in closing Flex");
  assert.equal(closingJson.includes("1323"), false, "Closing Flex must not include 1323");

  const companionQuotaFlex = buildDailyQuotaFlexMessage(30, true, appUrl);
  const compQuotaJson = assertValidFlex(companionQuotaFlex, "companionQuotaFlex");
  assert.equal(companionQuotaFlex.sender?.name, "อุ่นใจ · มุมพักใจ");
  assert.equal(compQuotaJson.includes("1323"), false, "Companion quota Flex must not include 1323");
  assert.equal(compQuotaJson.includes("checkin.dmh.go.th"), false, "Companion quota Flex must not include DMH checkin");
  assert.ok(compQuotaJson.includes("กลับโหมดดูดวง"), "Expected switch-back button in companion quota Flex");
  assert.ok(compQuotaJson.includes("ounjai.jpg"), "Expected ounjai.jpg in companion quota Flex");

  const defaultQuotaFlex = buildDailyQuotaFlexMessage(30, false, appUrl);
  const defQuotaJson = assertValidFlex(defaultQuotaFlex, "defaultQuotaFlex");
  assert.ok(defQuotaJson.includes("Mootiverse"), "Expected Mootiverse in default quota Flex");
  assert.ok(defQuotaJson.includes("30"), "Expected limit 30 in default quota Flex");

  const betaLockedFlex = buildBetaLockedFlexMessage(appUrl);
  const betaJson = assertValidFlex(betaLockedFlex, "betaLockedFlex");
  assert.ok(betaJson.includes("มุมพักใจ"), "Expected มุมพักใจ in betaLocked Flex");

  const optOutFlex = buildMemoryOptOutReminderFlexMessage(liffUrl, appUrl);
  const optOutJson = assertValidFlex(optOutFlex, "memoryOptOutFlex");
  assert.ok(optOutJson.includes('"text":"เปิดความจำ"'), "Expected เปิดความจำ action in optOut Flex");

  assert.ok(compStr.includes("ounjai.jpg"), "Expected ounjai.jpg portrait in companionInvite header");

  const palmFlex = buildPalmInviteFlexMessage(liffUrl, appUrl) as LineFlexMessage;
  const palmJson = assertValidFlex(palmFlex, "palmInvite");
  assert.ok(palmJson.includes("6 เส้นหลัก"), "Expected 6 เส้นหลัก in palmInvite Flex");
  assert.equal(palmJson.includes("4 เส้น"), false, "palmInvite must not mention 4 เส้น");
  assert.equal(palmJson.includes("อัปโหลด"), false, "palmInvite must not mention อัปโหลด");
  console.log("[verify:companion] 10. Upgraded LINE Flex cards & 6-line palm parity: PASS");

  // 11. Markdown stripping & upcoming events Agenda Flex card
  const stripped = stripLineMarkdown(
    "- **12 ธันวาคม 2569 (พรุ่งนี้):** ลงคลิป TikTok\n### หัวข้อ `โค้ด`"
  );
  assert.equal(stripped.includes("**"), false, "stripLineMarkdown must remove **");
  assert.equal(stripped.includes("###"), false, "stripLineMarkdown must remove ### headings");
  assert.equal(stripped.includes("`"), false, "stripLineMarkdown must remove backticks");
  assert.ok(stripped.includes("12 ธันวาคม 2569"), "stripLineMarkdown must preserve text content");

  const agendaFlex = buildUpcomingEventsListFlexMessage({
    events: [
      {
        id: "ev_today",
        title: "ประชุมเช้า",
        eventDate: "2026-12-11",
        remindedAt: "2026-12-11T01:30:00Z"
      },
      {
        id: "ev_tomorrow",
        title: "ลงคลิป TikTok ลายมือ (11:45 น.)",
        eventDate: "2026-12-12",
        remindedAt: null
      },
      {
        id: "ev_later",
        title: "ประชุมคุณกานต์ เรื่องขนส่ง Partner Flash",
        eventDate: "2026-12-14",
        remindedAt: null
      }
    ],
    todayIso: "2026-12-11",
    nickname: "บอส",
    liffUrl,
    assetBaseUrl: appUrl,
    statusBanner: 'ลบรายการ "ทดสอบเก่า" เรียบร้อยแล้วค่ะ'
  });
  const agendaJson = assertValidFlex(agendaFlex, "upcomingEventsListPopulated");
  for (const token of [
    "วันนี้",
    "พรุ่งนี้",
    "อีก 3 วัน",
    "แจ้งเตือนแล้ว",
    "รอส่งการ์ดเตือนก่อนนัด (11:15–11:30 น.)",
    "รอส่งการ์ดเตือน 08:00–10:30 น.",
    "action=delete_event&eid=ev_today",
    "action=delete_event&eid=ev_tomorrow",
    "action=delete_event&eid=ev_later",
    "ลบรายการ"
  ]) {
    assert.ok(agendaJson.includes(token), `Expected ${token} in populated Agenda Flex`);
  }

  const emptyAgendaFlex = buildUpcomingEventsListFlexMessage({
    events: [],
    todayIso: "2026-12-11",
    nickname: null,
    liffUrl,
    assetBaseUrl: appUrl
  });
  const emptyAgendaJson = assertValidFlex(emptyAgendaFlex, "upcomingEventsListEmpty");
  assert.ok(
    emptyAgendaJson.includes("ยังไม่มีนัดหมายหรือเตือนความจำ"),
    "Expected empty state text in empty Agenda Flex"
  );
  console.log("[verify:companion] 11. stripLineMarkdown & upcoming events Agenda Flex card: PASS");

  // 12. Same-day near-duplicate upcoming event deduplication
  assert.equal(
    areSameDayEventsDuplicate(
      "ลงคลิป TikTok ลายมือ (11:45 น.)",
      "ลงคลิป TikTok ลายมือ"
    ),
    true
  );
  assert.equal(
    areSameDayEventsDuplicate(
      "ประชุมคุณกานต์ เรื่องขนส่ง Partner Flash (11:00 น.)",
      "ประชุมคุณกานต์ เรื่องขนส่ง"
    ),
    true
  );
  assert.equal(
    areSameDayEventsDuplicate(
      "ประชุมคุณกานต์ (11:00 น.)",
      "หาหมอฟัน (16:00 น.)"
    ),
    false
  );

  const normalizedDedupe = normalizeMemoryState(
    {
      upcomingEvents: [
        {
          id: "2026-12-12:ev1",
          title: "ลงคลิป TikTok ลายมือ",
          eventDate: "2026-12-12"
        },
        {
          id: "2026-12-12:ev2",
          title: "ลงคลิป TikTok ลายมือ (11:45 น.)",
          eventDate: "2026-12-12"
        },
        {
          id: "2026-12-12:ev3",
          title: "หาหมอฟัน (16:00 น.)",
          eventDate: "2026-12-12"
        }
      ]
    },
    null,
    "2026-12-11"
  );
  assert.equal(
    normalizedDedupe.upcomingEvents.length,
    2,
    "Expected same-day near-duplicate events to collapse into 1 + 1 distinct event"
  );
  const tiktokEv = normalizedDedupe.upcomingEvents.find((e) =>
    e.title.includes("TikTok")
  );
  assert.equal(
    tiktokEv?.title,
    "ลงคลิป TikTok ลายมือ (11:45 น.)",
    "Expected deduplication to keep the richer event title"
  );
  console.log("[verify:companion] 12. Same-day upcoming event deduplication: PASS");

  // 13. Ounjai v3 counseling + separate 10-min duration (Migration 019)
  const migration019Path = path.resolve(
    process.cwd(),
    "../../supabase/migrations/019_ounjai_v3_and_duration.sql"
  );
  const migration019Sql = fs.readFileSync(migration019Path, "utf8");
  for (const requiredToken of [
    "companion_max_session_seconds",
    "ทางเลือกที่ 3",
    "ก้าวเล็ก",
    "{{recent_sessions_summary}}",
    "Anti-Dependency",
    "1323",
    'แทนตัวเองว่า "อุ่นใจ" เสมอ'
  ]) {
    assert.ok(
      migration019Sql.includes(requiredToken),
      `Expected ${requiredToken} in migration 019`
    );
  }
  assert.equal(migration019Sql.includes("พี่สาว"), false, "Migration 019 must not contain พี่สาว");
  console.log("[verify:companion] 13. Migration 019 Ounjai v3 & companion duration: PASS");

  // 14. Migration 020 removes everyday checkin.dmh.go.th / 1323 nudges while preserving crisis guardrail
  const migration020Path = path.resolve(
    process.cwd(),
    "../../supabase/migrations/020_ounjai_remove_everyday_1323_dmh.sql"
  );
  const migration020Sql = fs.readFileSync(migration020Path, "utf8");
  assert.equal(
    migration020Sql.includes("checkin.dmh.go.th"),
    false,
    "Migration 020 must remove checkin.dmh.go.th from everyday prompts"
  );
  assert.ok(
    migration020Sql.includes("เฉพาะกรณีฉุกเฉินเท่านั้น"),
    "Expected emergency-only clause in migration 020"
  );
  assert.ok(
    migration020Sql.includes("1323"),
    "Expected hidden emergency crisis guardrail in migration 020"
  );
  console.log("[verify:companion] 14. Migration 020 everyday 1323/DMH removal: PASS");

  // 15. Ounjai KB 5 Thai psychology/philosophy modules & anti-translation guide
  assert.deepEqual(
    detectOunjaiThemes("ฝันถึงแฟนเก่าเหมือนเกมที่เล่นไม่ชนะ"),
    ["unfinished_ex"]
  );
  assert.deepEqual(
    detectOunjaiThemes("มีหนี้บ้าน 2 ล้าน งานไม่มั่นคง เดือนชนเดือน"),
    ["work_money_crossroads"]
  );
  assert.deepEqual(
    detectOunjaiThemes("ทะเลาะกับแม่ น้อยใจคนที่บ้าน"),
    ["relationship_family"]
  );
  assert.deepEqual(
    detectOunjaiThemes("ไม่รู้ว่าชอบอะไร ว่างเปล่า หลงทาง"),
    ["lost_identity"]
  );
  assert.deepEqual(
    detectOunjaiThemes("คิดวนตอนกลางคืน นอนไม่หลับ โทษตัวเอง"),
    ["night_rumination"]
  );
  const exKbVoice = formatOunjaiKbForPrompt(
    "มีลูกมีเมียแล้ว แต่ฝันถึงแฟนเก่า เหมือนเกมที่เล่นไม่ชนะ",
    "voice"
  );
  assert.ok(exKbVoice.includes("หนังที่เราดูค้างไว้ตอนจบ"), "Expected Thai metaphor in KB output");
  assert.ok(exKbVoice.includes("หลักภาษาใจคนไทย"), "Expected anti-translation guide in KB output");
  assert.ok(
    exKbVoice.includes("ไม่ยอมแพ้กับตอนจบที่ยังค้างคา"),
    "Expected sharp reflective question in KB output"
  );

  const allCompactEmpty = formatAllOunjaiKbCompactForVoice("");
  for (const token of [
    "หนังที่เราดูค้างไว้ตอนจบ",
    "หมอกลงจัดบนถนน",
    "ภูเขาน้ำแข็ง",
    "เครื่องยนต์ร้อนจัด",
    "วิทยุที่ใครเปิดทิ้งไว้",
    "หลักภาษาใจคนไทย"
  ]) {
    assert.ok(
      allCompactEmpty.includes(token),
      `Expected ${token} in compact all-theme voice KB (cold start)`
    );
  }
  const allCompactMatched = formatAllOunjaiKbCompactForVoice("ฝันถึงแฟนเก่า");
  assert.ok(allCompactMatched.includes("[หมวดหลักตอนนี้]"), "Expected highlighted primary theme section");
  for (const token of [
    "หมอกลงจัดบนถนน",
    "ภูเขาน้ำแข็ง",
    "เครื่องยนต์ร้อนจัด",
    "วิทยุที่ใครเปิดทิ้งไว้"
  ]) {
    assert.ok(
      allCompactMatched.includes(token),
      `Expected secondary compact theme ${token} alongside primary theme`
    );
  }

  assert.deepEqual(
    detectOunjaiThemes("รู้สึกว่าตัวเองเริ่มช้ากว่าเพื่อน เพื่อนไปไกลแล้ว"),
    ["lost_identity"]
  );
  assert.deepEqual(
    detectOunjaiThemes("เห็นชีวิตคนอื่นในโซเชียลแล้วรู้สึกตัวเองล้มเหลว สู้คนอื่นไม่ได้"),
    ["night_rumination"]
  );
  const lateStartChatKb = formatOunjaiKbForPrompt(
    "รู้สึกว่าตัวเองเริ่มช้ากว่าเพื่อน เพื่อนไปไกลแล้ว",
    "chat"
  );
  assert.ok(
    lateStartChatKb.includes("การเริ่มต้นช้ากว่าคนอื่นไม่ใช่ความล้มเหลว"),
    "Expected late-start insight in chat KB"
  );
  assert.ok(
    lateStartChatKb.includes("ออกดอกคนละฤดู"),
    "Expected seasonal bloom metaphor in chat KB"
  );
  const socialCompChatKb = formatOunjaiKbForPrompt(
    "เห็นชีวิตคนอื่นในโซเชียลแล้วรู้สึกตัวเองล้มเหลว",
    "chat"
  );
  assert.ok(socialCompChatKb.includes("หลังบ้าน"), "Expected backstage metaphor in chat KB");
  assert.ok(socialCompChatKb.includes("หน้าบ้าน"), "Expected frontstage metaphor in chat KB");

  const socialCompVoiceKb = formatAllOunjaiKbCompactForVoice(
    "เห็นชีวิตคนอื่นในโซเชียลแล้วรู้สึกตัวเองล้มเหลว"
  );
  assert.ok(socialCompVoiceKb.includes("[หมวดหลักตอนนี้]"), "Expected primary theme marker in voice KB");
  assert.ok(socialCompVoiceKb.includes("หลังบ้าน"), "Expected backstage metaphor in primary voice KB");
  assert.ok(socialCompVoiceKb.includes("เครื่องยนต์ร้อนจัด"), "Expected compact secondary theme in voice KB");
  console.log("[verify:companion] 15. Ounjai KB 5 themes, compact all-theme voice KB & Thai metaphors: PASS");

  // 16. Migration 021 (Despina voice, 7-min segment, parent_session_id, v4 Thai prompt)
  const migration021Path = path.resolve(
    process.cwd(),
    "../../supabase/migrations/021_ounjai_v4_kb_voice_continuity.sql"
  );
  const migration021Sql = fs.readFileSync(migration021Path, "utf8");
  for (const requiredToken of [
    "companion_voice",
    "Despina",
    "companion_max_session_seconds = 420",
    "parent_session_id",
    "{{ounjai_kb_guidance}}",
    "{{recent_sessions_summary}}",
    "ห้ามหนีคำถาม",
    "ห้ามใช้คำว่า \"อุ่นใจ\" แทนตัวผู้ใช้เด็ดขาด",
    "เฉพาะกรณีฉุกเฉินเท่านั้น",
    "1323"
  ]) {
    assert.ok(
      migration021Sql.includes(requiredToken),
      `Expected ${requiredToken} in migration 021`
    );
  }
  assert.equal(migration021Sql.includes("checkin.dmh.go.th"), false, "Migration 021 must not include checkin.dmh.go.th");
  console.log("[verify:companion] 16. Migration 021 Ounjai v4 KB, Despina & continuity schema: PASS");

  // 17. Abrupt mid-sentence cutoff detector (real log cases 13:08–13:10 + complete sentences)
  for (const truncatedSample of [
    "พอชัดเจนเรื่องเงินแล้วก็จะช่วยให้ตัดสินใจได้ง่ายขึ้นนะคะ เหมือนเวลาที่เราต้องเลือกเดินทางในคืนที่มืดมิดน่ะค่ะ ถ้าเรามีไฟฉายส่องนําทาง",
    "อุ่นใจขอโทษนะคะ อาจจะอธิบายไม่ชัดเจนพอค่ะคืออุ่นใจอยากชวนคุณบอสลองคิดดูว่าระหว่างการทำงานที่เดิมที่ดูไม่มั่นคงเรื่องเงินกับการไปเริ่มต้นใหม่กับเพื่อนที่เป็นสตาร์ทอัพที่ยังไม่มีรายได้เส้นทาง",
    "ต้องขออภัยจริงๆค่ะอาจจะเป็นปัญหาทางเทคนิคหรือจังหวะการประมวลผลนะคะ อุ่นใจพยายามจะสื่อสารให้ชัดเจนที่สุดค่ะเมื่อสักครู่อุ่นใจ"
  ]) {
    assert.equal(
      looksAbruptlyCutOff(truncatedSample),
      true,
      `Expected abrupt cutoff match for: ${truncatedSample.slice(-30)}`
    );
  }
  for (const completeSample of [
    "ได้เลยค่ะ คุณบอสสบายใจที่จะคลี่คลายเรื่องไหนก่อนก็ได้เลยนะคะ อุ่นใจอยู่ตรงนี้พร้อมฟังเสมอค่ะ",
    "ถ้าให้ชั่งใจดูคุณบอสตอนนี้กังวลเรื่องไหนมากกว่ากันแน่คะ ระหว่างความอยู่รอดระยะสั้นกับเส้นทางระยะยาว?",
    "พอมีความตั้งใจชัดเจนแบบนี้ก็ดีเลยค่ะ คุณบอสลองคิดทางเลือกที่สามดูดีไหม"
  ]) {
    assert.equal(
      looksAbruptlyCutOff(completeSample),
      false,
      `Did not expect abrupt cutoff for complete sentence: ${completeSample.slice(-30)}`
    );
  }
  console.log("[verify:companion] 17. looksAbruptlyCutOff detector (cutoffs vs complete Thai turns): PASS");

  // 18. love_couple spread context preserves unknown vs explicit relationship status
  const unknownStatusCtx = buildSpecialSpreadContextBlock({
    spreadType: "love_couple",
    specialContext: { partnerName: "เทียน" },
    userNickname: "โบวี่",
    selfName: "เซีย"
  });
  assert.ok(
    unknownStatusCtx.includes("ห้ามเดาหรือเหมารวมว่าเป็นแฟนกันแล้ว"),
    "Expected unknown love_couple status guard"
  );
  assert.ok(
    unknownStatusCtx.includes("แยกบทบาทกันให้ชัด"),
    "Expected explicit role separation rule in love_couple context"
  );
  const explicitStatusCtx = buildSpecialSpreadContextBlock({
    spreadType: "love_couple",
    specialContext: {
      partnerName: "เทียน",
      relationshipStatus: "คนคุย / ยังไม่คบ"
    },
    userNickname: "โบวี่",
    selfName: "เซีย"
  });
  assert.ok(
    explicitStatusCtx.includes("คนคุย / ยังไม่คบ"),
    "Expected explicit love_couple relationshipStatus in context"
  );
  console.log("[verify:companion] 18. love_couple spread relationshipStatus guard & role separation: PASS");

  console.log("COMPANION_AND_CRISIS_TESTS_PASSED");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
