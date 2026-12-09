import assert from "node:assert/strict";
import {
  formatUserMemoryForPrompt,
  getBangkokDateIso,
  normalizeMemoryState,
  type UserRecord
} from "../apps/api/src/services/memory.js";
import { deriveStylePatchFromFeedback } from "../apps/api/src/services/memory-learning.js";
import { formatPalmistryKbForPrompt } from "../apps/api/src/services/palmistry-kb.js";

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
    rightJobKb.length <= 1000,
    `Expected right palmistry KB <= 1000 chars, got ${rightJobKb.length}`
  );
  assert.ok(rightJobKb.includes("มือขวา"), "Expected มือขวา in right KB");
  assert.ok(rightJobKb.includes("การงาน"), "Expected focusTopic การงาน in right KB");

  assert.ok(leftKb.trim().length > 0, "Expected non-empty left palmistry KB");
  assert.ok(
    leftKb.length <= 1000,
    `Expected left palmistry KB <= 1000 chars, got ${leftKb.length}`
  );
  assert.ok(leftKb.includes("มือซ้าย"), "Expected มือซ้าย in left KB");
  console.log(
    `[verify:memory] 5. formatPalmistryKbForPrompt (right=${rightJobKb.length}, left=${leftKb.length}): PASS`
  );

  console.log("MEMORY_ENGINE_TESTS_PASSED");
}

main();
