import assert from "node:assert/strict";
import {
  applyMemoryDeltaToState,
  applyPredictionVerdictToState,
  buildMemoryMomentSummary,
  buildMemoryOpeningHook,
  extractThaiEventTimeMinutes,
  formatCrossDisciplineContext,
  formatUserMemoryForPrompt,
  getBangkokDateIso,
  normalizeMemoryState,
  type UserRecord
} from "../apps/api/src/services/memory.js";
import { deriveStylePatchFromFeedback } from "../apps/api/src/services/memory-learning.js";
import { formatPalmistryKbForPrompt } from "../apps/api/src/services/palmistry-kb.js";
import { classifyUpcomingEventNudge } from "../apps/api/src/services/retention.js";

function main(): void {
  // 1. Legacy flat profile_summary migration
  const migrated = normalizeMemoryState(null, {
    job: "นักออกแบบผลิตภัณฑ์",
    current_concern: "กำลังตัดสินใจเรื่องเปลี่ยนสายงานปลายปี",
    love: "คุยกับคนใหม่มา 3 เดือน",
    career_dilemma: "ลังเลระหว่างย้ายทีมกับเปิดสตูดิโอเอง"
  });

  assert.equal(migrated.coreProfile.job, "นักออกแบบผลิตภัณฑ์");
  const topicByKey = new Map(migrated.activeTopics.map((t) => [t.key, t]));
  assert.ok(topicByKey.has("current_concern"), "Expected current_concern in activeTopics");
  assert.ok(topicByKey.has("love"), "Expected love in activeTopics");
  assert.ok(topicByKey.has("job"), "Expected career_dilemma migrated to activeTopics key 'job'");
  assert.equal(
    topicByKey.get("current_concern")?.summary,
    "กำลังตัดสินใจเรื่องเปลี่ยนสายงานปลายปี"
  );
  assert.equal(topicByKey.get("love")?.summary, "คุยกับคนใหม่มา 3 เดือน");
  assert.equal(
    topicByKey.get("job")?.summary,
    "ลังเลระหว่างย้ายทีมกับเปิดสตูดิโอเอง"
  );
  console.log("[verify:memory] 1. Legacy profile_summary migration: PASS");

  // 2. Character cap enforcement & memory_opt_out behavior with 20+ oversized fields
  const todayIso = getBangkokDateIso();
  const oversizedText = (prefix: string) =>
    `${prefix}-${"รายละเอียดชีวิตและการงานที่ยาวมากเพื่อทดสอบการตัดความยาวอัตโนมัติ-".repeat(6)}`;

  const oversizedUser: UserRecord = {
    line_user_id: "U_TEST_OVERSIZED",
    nickname: "บอส",
    birth_date: "1995-05-14",
    profile_summary: {},
    is_beta_allowed: true,
    memory_opt_out: false,
    memory_state: {
      coreProfile: {
        job: oversizedText("CORE_JOB"),
        relationship: oversizedText("CORE_REL"),
        family: oversizedText("CORE_FAM"),
        personality: oversizedText("CORE_PERS"),
        interest: oversizedText("CORE_INT"),
        goal: oversizedText("CORE_GOAL"),
        extra_1: oversizedText("CORE_EXTRA1"),
        extra_2: oversizedText("CORE_EXTRA2")
      },
      activeTopics: [
        { key: "current_concern", summary: oversizedText("TOPIC_CONCERN"), updatedAt: todayIso },
        { key: "job", summary: oversizedText("TOPIC_JOB"), updatedAt: todayIso },
        { key: "love", summary: oversizedText("TOPIC_LOVE"), updatedAt: todayIso },
        { key: "finance", summary: oversizedText("TOPIC_FIN"), updatedAt: todayIso },
        { key: "health", summary: oversizedText("TOPIC_HEALTH"), updatedAt: todayIso },
        { key: "family", summary: oversizedText("TOPIC_FAM"), updatedAt: todayIso },
        { key: "interest", summary: oversizedText("TOPIC_INT"), updatedAt: todayIso }
      ],
      lifeChapters: [
        { period: "2020-2021", summary: oversizedText("CHAPTER_1") },
        { period: "2021-2022", summary: oversizedText("CHAPTER_2") },
        { period: "2022-2023", summary: oversizedText("CHAPTER_3") },
        { period: "2023-2024", summary: oversizedText("CHAPTER_4") },
        { period: "2024-2025", summary: oversizedText("CHAPTER_5") },
        { period: "2025-2026", summary: oversizedText("CHAPTER_6") }
      ],
      stylePreferences: {
        tone: "direct_candid",
        detailLevel: "detailed",
        focusBias: oversizedText("STYLE_FOCUS"),
        avoidNotes: oversizedText("STYLE_AVOID"),
        source: "user",
        confidence: 1
      }
    }
  };

  const defaultPrompt = formatUserMemoryForPrompt(oversizedUser);
  assert.ok(defaultPrompt.length > 0, "Expected non-empty default memory prompt");
  assert.ok(
    defaultPrompt.length <= 1200,
    `Expected default output <= 1200 chars, got ${defaultPrompt.length}`
  );

  const voicePrompt = formatUserMemoryForPrompt(oversizedUser, { maxChars: 850 });
  assert.ok(voicePrompt.length > 0, "Expected non-empty voice memory prompt");
  assert.ok(
    voicePrompt.length <= 850,
    `Expected voice output <= 850 chars, got ${voicePrompt.length}`
  );

  const optOutPrompt = formatUserMemoryForPrompt({
    ...oversizedUser,
    memory_opt_out: true
  });
  assert.ok(!optOutPrompt.includes("CORE_"), "Opt-out must omit coreProfile facts");
  assert.ok(!optOutPrompt.includes("TOPIC_"), "Opt-out must omit activeTopics facts");
  assert.ok(!optOutPrompt.includes("CHAPTER_"), "Opt-out must omit lifeChapters facts");
  assert.ok(!optOutPrompt.includes("STYLE_"), "Opt-out must omit stylePreferences notes");
  assert.ok(
    !optOutPrompt.includes("[สไตล์ที่ลูกดวงคนนี้ชอบ]"),
    "Opt-out must omit style preferences section"
  );
  assert.ok(
    !optOutPrompt.includes("เรื่องที่กำลังติดตามล่าสุด"),
    "Opt-out must omit active topics section"
  );
  console.log(
    `[verify:memory] 2. Character caps (default=${defaultPrompt.length}, voice=${voicePrompt.length}) & opt-out: PASS`
  );

  // 3. Stale activeTopics (> 75 days) are automatically dropped
  const withStaleTopics = normalizeMemoryState({
    coreProfile: { job: "วิศวกรซอฟต์แวร์" },
    activeTopics: [
      { key: "love", summary: "ความรักเก่าเมื่อต้นปี 2025", updatedAt: "2025-01-01" },
      { key: "finance", summary: "วางแผนเก็บเงินเดือนนี้", updatedAt: todayIso }
    ]
  });
  assert.equal(withStaleTopics.activeTopics.length, 1);
  assert.equal(withStaleTopics.activeTopics[0]?.key, "finance");
  assert.equal(withStaleTopics.coreProfile.job, "วิศวกรซอฟต์แวร์");
  console.log("[verify:memory] 3. Stale activeTopics (>75d) dropped: PASS");

  // 4. deriveStylePatchFromFeedback for Thai cues
  const directPatch = deriveStylePatchFromFeedback({
    sentiment: "positive",
    reasonTags: ["ตรงไปตรงมา"],
    comment: "ชอบที่พูดชัดเจนไม่อ้อมค้อม"
  });
  assert.equal(directPatch?.tone, "direct_candid");
  assert.ok(directPatch?.focusBias, "Expected focusBias for direct feedback");

  const gentlePatch = deriveStylePatchFromFeedback({
    sentiment: "positive",
    reasonTags: ["อบอุ่น"],
    comment: "ฟังแล้วสบายใจ"
  });
  assert.equal(gentlePatch?.tone, "warm_gentle");

  const concisePatch = deriveStylePatchFromFeedback({
    sentiment: "negative",
    reasonTags: ["ยาวไป"],
    comment: "คำตอบยาวไปหน่อย"
  });
  assert.equal(concisePatch?.detailLevel, "concise");
  assert.ok(concisePatch?.avoidNotes, "Expected avoidNotes for concise feedback");

  const detailedPatch = deriveStylePatchFromFeedback({
    sentiment: "neutral",
    reasonTags: [],
    comment: "อยากให้เจาะลึกและละเอียดกว่านี้"
  });
  assert.equal(detailedPatch?.detailLevel, "detailed");
  console.log("[verify:memory] 4. deriveStylePatchFromFeedback Thai cues: PASS");

  // 5. formatPalmistryKbForPrompt
  const rightJobKb = formatPalmistryKbForPrompt("right", "การงาน");
  const leftKb = formatPalmistryKbForPrompt("left");

  assert.ok(rightJobKb.trim().length > 0, "Expected non-empty right palmistry KB");
  assert.ok(
    rightJobKb.length <= 2200,
    `Expected right palmistry KB <= 2200 chars, got ${rightJobKb.length}`
  );
  assert.ok(rightJobKb.includes("มือขวา"), "Expected มือขวา in right KB");
  assert.ok(rightJobKb.includes("การงาน"), "Expected focusTopic การงาน in right KB");

  assert.ok(leftKb.trim().length > 0, "Expected non-empty left palmistry KB");
  assert.ok(
    leftKb.length <= 2200,
    `Expected left palmistry KB <= 2200 chars, got ${leftKb.length}`
  );
  assert.ok(leftKb.includes("มือซ้าย"), "Expected มือซ้าย in left KB");
  console.log(
    `[verify:memory] 5. formatPalmistryKbForPrompt (right=${rightJobKb.length}, left=${leftKb.length}): PASS`
  );

  // 6. Memory Engine V2: keyPeople + upcomingEvents normalization, caps, prompt & opt-out
  const refToday = "2026-12-09";
  const v2Normalized = normalizeMemoryState(
    {
      coreProfile: { job: "Product Lead" },
      activeTopics: [{ key: "job", summary: "รอลุ้นปรับตำแหน่ง", updatedAt: "2026-12-08" }],
      keyPeople: [
        { name: "พี่ต้น", relation: "หัวหน้า", note: "นัดคุยสัปดาห์หน้า", updatedAt: "2026-12-07" },
        { name: "พี่ต้น", relation: "หัวหน้าทีม", note: "คุยเรื่องโปรเจกต์ใหม่", updatedAt: "2026-12-09" },
        { name: "พลอย", relation: "แฟน", note: "แพลนทริปปีใหม่", updatedAt: "2026-12-08" },
        { name: "แม่", relation: "ครอบครัว", note: "ตรวจสุขภาพ", updatedAt: "2026-12-06" },
        { name: "มิ้น", relation: "เพื่อน", note: "ชวนเปิดร้าน", updatedAt: "2026-12-05" },
        { name: "บีม", relation: "น้องชาย", note: "หางานใหม่", updatedAt: "2026-12-04" },
        { name: "เก่า", relation: "เพื่อน", note: "ควรถูกตัดเพราะเกิน 5 คน", updatedAt: "2026-12-01" }
      ],
      upcomingEvents: [
        { id: "ev-past", title: "นัดเก่ามาก", eventDate: "2026-11-20" },
        { id: "ev-far", title: "เซ็นสัญญาบริษัท", eventDate: "2026-12-20", note: "อาคาร A" },
        { id: "ev-soon", title: "สัมภาษณ์งานรอบสุดท้าย", eventDate: "2026-12-10", note: "10:00 น." },
        { id: "ev-mid", title: "วันตรวจสุขภาพแม่", eventDate: "2026-12-15" },
        { id: "ev-extra", title: "ควรถูกตัดเพราะเกิน 3", eventDate: "2026-12-28" }
      ]
    },
    null,
    refToday
  );

  assert.equal(v2Normalized.keyPeople.length, 5, "keyPeople must cap at 5 after dedup");
  assert.equal(v2Normalized.keyPeople[0]?.name, "พี่ต้น", "Newest keyPeople sorted first");
  assert.equal(v2Normalized.keyPeople[0]?.note, "คุยเรื่องโปรเจกต์ใหม่");
  assert.equal(v2Normalized.upcomingEvents.length, 3, "upcomingEvents must cap at 3 and drop >10d past");
  assert.equal(v2Normalized.upcomingEvents[0]?.id, "ev-soon", "Soonest event sorted first");

  const v2User: UserRecord = {
    line_user_id: "U_TEST_V2",
    nickname: "บอส",
    birth_date: "1995-05-14",
    profile_summary: {},
    is_beta_allowed: true,
    memory_opt_out: false,
    memory_state: v2Normalized
  };
  const v2Prompt = formatUserMemoryForPrompt(v2User);
  assert.ok(v2Prompt.includes("สัมภาษณ์งานรอบสุดท้าย"), "Prompt should include upcomingEvents");
  assert.ok(v2Prompt.includes("พี่ต้น"), "Prompt should include keyPeople");
  assert.ok(v2Prompt.length <= 1200, "V2 prompt must obey maxChars=1200");

  const v2OptOutPrompt = formatUserMemoryForPrompt({ ...v2User, memory_opt_out: true });
  assert.ok(!v2OptOutPrompt.includes("สัมภาษณ์งานรอบสุดท้าย"), "Opt-out must omit upcomingEvents");
  assert.ok(!v2OptOutPrompt.includes("พี่ต้น"), "Opt-out must omit keyPeople");
  console.log("[verify:memory] 6. Memory Engine V2 keyPeople + upcomingEvents & opt-out: PASS");

  // 7. Zero-Latency Opening Hook & Moment Summary priority
  const eventHook = buildMemoryOpeningHook(v2User, refToday);
  assert.equal(eventHook?.kind, "event");
  assert.ok(eventHook?.promptHint.includes("สัมภาษณ์งานรอบสุดท้าย"));
  assert.equal(buildMemoryOpeningHook({ ...v2User, memory_opt_out: true }, refToday), null);

  const momentSummary = buildMemoryMomentSummary(v2User, refToday);
  assert.equal(momentSummary?.counts.people, 5);
  assert.equal(momentSummary?.counts.events, 3);
  assert.equal(buildMemoryMomentSummary({ ...v2User, memory_opt_out: true }, refToday), null);

  const topicOnlyHook = buildMemoryOpeningHook(
    {
      ...v2User,
      memory_state: { ...v2Normalized, upcomingEvents: [] }
    },
    refToday
  );
  assert.equal(topicOnlyHook?.kind, "topic");

  const personOnlyHook = buildMemoryOpeningHook(
    {
      ...v2User,
      memory_state: { ...v2Normalized, upcomingEvents: [], activeTopics: [] }
    },
    refToday
  );
  assert.equal(personOnlyHook?.kind, "person");
  console.log("[verify:memory] 7. Zero-Latency Opening Hook & Moment priority: PASS");

  // 8. applyMemoryDeltaToState: bi-temporal resolve_topics -> lifeChapters + forget_requests
  const afterDelta = applyMemoryDeltaToState(
    v2Normalized,
    {
      has_updates: true,
      facts: { finance: "เตรียมเก็บเงินซื้อรถปีหน้า" },
      key_people: [{ name: "คุณเอ", relation: "ลูกค้า", note: "รอปิดดีล" }],
      resolved_topics: ["job"],
      forget_requests: ["พลอย"]
    },
    refToday
  );
  assert.ok(
    !afterDelta.activeTopics.some((t) => t.key === "job"),
    "Resolved topic 'job' must leave activeTopics"
  );
  assert.ok(
    afterDelta.lifeChapters.some((c) => c.summary.includes("คลี่คลายแล้ว")),
    "Resolved topic must move to lifeChapters"
  );
  assert.ok(
    !afterDelta.keyPeople.some((p) => p.name === "พลอย"),
    "forget_requests must remove matching keyPeople"
  );
  assert.ok(
    afterDelta.keyPeople.some((p) => p.name === "คุณเอ"),
    "New key_people should be merged"
  );
  assert.ok(
    afterDelta.activeTopics.some((t) => t.key === "finance"),
    "New activeTopics should be merged"
  );
  console.log("[verify:memory] 8. Bi-temporal resolve_topics & forget_requests: PASS");

  // 9. Proactive upcoming event nudge classifier
  assert.equal(
    classifyUpcomingEventNudge(
      { id: "1", title: "สัมภาษณ์", eventDate: "2026-12-10" },
      "2026-12-09"
    ),
    "pre_event"
  );
  assert.equal(
    classifyUpcomingEventNudge(
      { id: "1", title: "สัมภาษณ์", eventDate: "2026-12-09" },
      "2026-12-09"
    ),
    "pre_event"
  );
  assert.equal(
    classifyUpcomingEventNudge(
      {
        id: "1",
        title: "สัมภาษณ์",
        eventDate: "2026-12-10",
        remindedAt: "2026-12-09T08:00:00Z"
      },
      "2026-12-09"
    ),
    null
  );
  assert.equal(
    classifyUpcomingEventNudge(
      { id: "1", title: "สัมภาษณ์", eventDate: "2026-12-07" },
      "2026-12-09"
    ),
    "post_event"
  );
  assert.equal(
    classifyUpcomingEventNudge(
      { id: "1", title: "ไกลมาก", eventDate: "2026-12-20" },
      "2026-12-09"
    ),
    null
  );

  // 9b. Exact-time Thai parsing & 15-30 min pre-event window classification
  assert.equal(extractThaiEventTimeMinutes("ลงคลิป TikTok ลายมือ (11:45 น.)"), 11 * 60 + 45);
  assert.equal(extractThaiEventTimeMinutes("ประชุม 10 โมง"), 10 * 60);
  assert.equal(extractThaiEventTimeMinutes("คุยงานบ่าย 2 ครึ่ง"), 14 * 60 + 30);
  assert.equal(extractThaiEventTimeMinutes("ไลฟ์ 2 ทุ่ม"), 20 * 60);
  assert.equal(extractThaiEventTimeMinutes("ทานข้าวเที่ยง"), 12 * 60);
  assert.equal(extractThaiEventTimeMinutes("ลงคลิป 12.12 ไม่มีเวลา"), null);

  const timedEvent = {
    id: "timed-1",
    title: "ลงคลิป TikTok ลายมือ (11:45 น.)",
    eventDate: "2026-12-12",
    note: "11:45 น."
  };
  assert.equal(
    classifyUpcomingEventNudge(timedEvent, "2026-12-11", {
      nowMinuteOfDay: 8 * 60 + 5,
      inDigestWindow: true
    }),
    null,
    "Timed event must NOT fire on previous day"
  );
  assert.equal(
    classifyUpcomingEventNudge(timedEvent, "2026-12-12", {
      nowMinuteOfDay: 8 * 60 + 5,
      inDigestWindow: true
    }),
    null,
    "Timed 11:45 event must NOT fire at 08:05"
  );
  assert.equal(
    classifyUpcomingEventNudge(timedEvent, "2026-12-12", {
      nowMinuteOfDay: 11 * 60 + 15,
      inDigestWindow: false
    }),
    "pre_event",
    "Timed 11:45 event MUST fire at 11:15 (30m before)"
  );
  assert.equal(
    classifyUpcomingEventNudge(timedEvent, "2026-12-12", {
      nowMinuteOfDay: 11 * 60 + 55,
      inDigestWindow: false
    }),
    null,
    "Timed 11:45 event must stop firing after 11:50 grace window"
  );
  console.log("[verify:memory] 9. Proactive upcoming event nudge classifier: PASS");

  // 10. openPredictions cap (max 3), isolation from coreProfile/activeTopics & forget_requests
  let predState = normalizeMemoryState(v2Normalized, null, refToday);
  const predPayloads = [
    { discipline: "tarot", summary: "ได้งานใหม่สายเทคโนโลยี", target_window: "ม.ค. 70" },
    { discipline: "palmistry", summary: "เส้นวาสนารุ่งเรื่องเงินเดือนเพิ่ม", target_window: "ไตรมาส 1" },
    { discipline: "tarot", summary: "เดินทางไกลต่างประเทศราบรื่น", target_window: "ต้นปี" },
    { discipline: "tarot", summary: "เพื่อนเก่าติดต่อคืนดี", target_window: "เดือนนี้" }
  ];
  for (const pred of predPayloads) {
    predState = applyMemoryDeltaToState(
      predState,
      { has_updates: true, new_prediction: pred },
      refToday
    );
  }
  assert.equal(predState.openPredictions.length, 3, "openPredictions must cap at 3");
  assert.equal(
    predState.openPredictions[0]?.summary,
    "เพื่อนเก่าติดต่อคืนดี",
    "Newest prediction sorted first"
  );
  assert.ok(
    !Object.values(predState.coreProfile).some((v) => v.includes("เพื่อนเก่า")),
    "Predictions must never leak into coreProfile"
  );
  assert.ok(
    !predState.activeTopics.some((t) => t.summary.includes("เพื่อนเก่า")),
    "Predictions must never leak into activeTopics"
  );

  const afterForgetPred = applyMemoryDeltaToState(
    predState,
    { has_updates: true, forget_requests: ["เพื่อนเก่า"] },
    refToday
  );
  assert.ok(
    !afterForgetPred.openPredictions.some((p) => p.summary.includes("เพื่อนเก่า")),
    "forget_requests must remove matching openPredictions"
  );
  console.log("[verify:memory] 10. openPredictions cap, isolation & forget_requests: PASS");

  // 11. formatCrossDisciplineContext across Tarot <-> Palmistry & opt-out
  const crossForTarot = formatCrossDisciplineContext({
    currentDiscipline: "tarot",
    lastReadings: {
      palmistry: {
        headline: "มือขวาเส้นวาสนาพุ่งตรงเด่นด้านงาน",
        caution: "ระวังความใจร้อนเวลาตัดสินใจ",
        daysAgo: 3,
        handSide: "right"
      },
      tarot: { headline: "The Chariot เดินหน้าลุยงาน", daysAgo: 1 }
    },
    openPredictions: predState.openPredictions,
    memoryOptOut: false
  });
  assert.ok(
    crossForTarot.includes("มือขวาเส้นวาสนาพุ่งตรงเด่นด้านงาน"),
    "Tarot reading must receive recent palmistry context"
  );
  assert.ok(
    crossForTarot.includes("คำทำนายเดิมที่รอเช็กผล"),
    "Cross context must clearly isolate predictions from facts"
  );
  assert.ok(
    crossForTarot.length <= 420,
    `Cross context must obey <= 420 chars, got ${crossForTarot.length}`
  );

  const crossForPalm = formatCrossDisciplineContext({
    currentDiscipline: "palmistry",
    lastReadings: {
      tarot: { headline: "The Chariot เดินหน้าลุยงาน", daysAgo: 2 },
      palmistry: { headline: "ซ้ำตัวเอง", daysAgo: 0, handSide: "right" }
    },
    openPredictions: [],
    memoryOptOut: false
  });
  assert.ok(
    crossForPalm.includes("The Chariot เดินหน้าลุยงาน"),
    "Palmistry reading must receive recent tarot context"
  );

  assert.equal(
    formatCrossDisciplineContext({
      currentDiscipline: "tarot",
      lastReadings: { palmistry: { headline: "Secret", daysAgo: 1 } },
      openPredictions: predState.openPredictions,
      memoryOptOut: true
    }),
    "",
    "Opt-out must return empty cross-discipline context"
  );
  console.log("[verify:memory] 11. Cross-Discipline context & opt-out: PASS");

  // 12. applyPredictionVerdictToState: hit archives to lifeChapters & updates predictionStats
  const targetPredId = afterForgetPred.openPredictions[0]!.id;
  const targetPredSummary = afterForgetPred.openPredictions[0]!.summary;
  const afterHit = applyPredictionVerdictToState(
    afterForgetPred,
    targetPredId,
    "hit",
    refToday
  );
  assert.ok(
    !afterHit.openPredictions.some((p) => p.id === targetPredId),
    "Verified prediction must leave openPredictions"
  );
  assert.equal(afterHit.predictionStats?.totalChecked, 1);
  assert.equal(afterHit.predictionStats?.hits, 1);
  assert.ok(
    afterHit.lifeChapters.some(
      (c) => c.summary.includes("คำทำนายที่เกิดขึ้นจริง") && c.summary.includes(targetPredSummary.slice(0, 12))
    ),
    "Hit verdict must archive into lifeChapters"
  );
  console.log("[verify:memory] 12. Prediction check-in verdict & stats: PASS");

  console.log("MEMORY_ENGINE_TESTS_PASSED");
}

main();
