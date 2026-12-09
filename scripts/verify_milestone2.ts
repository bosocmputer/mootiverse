import assert from "node:assert/strict";
import crypto from "node:crypto";
import dotenv from "dotenv";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "..");

dotenv.config({ path: path.join(repoRoot, ".env") });

import { closePool, getPool } from "../apps/api/src/db/pool.js";
import { generateMaeMorChatReply } from "../apps/api/src/services/ai-chat.js";
import {
  buildTarotSessionFlexMessage,
  verifyLineSignature
} from "../apps/api/src/services/line.js";
import {
  appendChatTurn,
  ensureUser,
  extractAndMergeChatMemory,
  getDailyChatCount,
  getRecentChatLogs,
  wipeUserMemoryPdpa
} from "../apps/api/src/services/memory.js";

const TEST_USER_ID = "__test_m2_user__";

async function main(): Promise<void> {
  // 1. Test LINE signature verification
  const rawBody = JSON.stringify({ events: [{ type: "message" }] });
  const secret = "test_secret_123";
  const validSig = crypto
    .createHmac("sha256", secret)
    .update(rawBody, "utf8")
    .digest("base64");
  assert.equal(verifyLineSignature(rawBody, validSig, secret), true);
  assert.equal(verifyLineSignature(rawBody, "invalid_sig", secret), false);
  console.log("[verify:m2] 1. verifyLineSignature: PASS");

  const pool = getPool();
  await pool.query("delete from public.users where line_user_id = $1", [
    TEST_USER_ID
  ]);

  try {
    // 2. Setup test user with Beta access
    await pool.query(
      `insert into public.users (line_user_id, is_beta_allowed) values ($1, true)`,
      [TEST_USER_ID]
    );
    let user = await ensureUser(TEST_USER_ID);
    assert.equal(user.is_beta_allowed, true);

    // 3. Normal chat test (no tarot prediction)
    const msg1 = "สวัสดีครับแม่หมอ ผมชื่อบอสนะ ช่วงนี้งานที่บริษัทเยอะมากเลยครับ";
    const res1 = await generateMaeMorChatReply(user, [], msg1);
    assert.equal(res1.suggestTarotTopic, null, "Normal chat should not trigger tarot tool");
    assert.ok(res1.replyText.length > 5, "Reply text must be non-empty");
    await appendChatTurn(TEST_USER_ID, msg1, res1.replyText);

    const dailyCount = await getDailyChatCount(TEST_USER_ID);
    assert.equal(dailyCount, 1);
    console.log(`[verify:m2] 2. Normal chat + DB log: PASS (reply="${res1.replyText.slice(0, 60)}...")`);

    // 4. Async memory extraction
    const updated = await extractAndMergeChatMemory(
      TEST_USER_ID,
      msg1,
      res1.replyText,
      user.profile_summary
    );
    user = await ensureUser(TEST_USER_ID);
    assert.ok(
      updated &&
        (user.nickname !== null || Object.keys(user.profile_summary).length > 0),
      "Memory extractor should update nickname or profile_summary"
    );
    console.log(
      `[verify:m2] 3. Memory extract: PASS (nickname=${user.nickname}, summaryKeys=${Object.keys(user.profile_summary).join(",")})`
    );

    // 5. Guardrail test (fortune-telling request must trigger suggest_tarot_session)
    const recent = await getRecentChatLogs(TEST_USER_ID, 12);
    const msg2 = "แม่หมอครับ ช่วยเปิดไพ่ดูดวงความรักให้หน่อย อยากรู้ว่าจะได้เจอคนที่ใช่ไหม";
    const res2 = await generateMaeMorChatReply(user, recent, msg2);
    assert.ok(
      res2.suggestTarotTopic !== null && res2.suggestTarotTopic.length > 0,
      "Fortune-telling request must call suggest_tarot_session"
    );
    const flex = buildTarotSessionFlexMessage(
      res2.suggestTarotTopic,
      "https://liff.line.me/test-liff-id"
    );
    assert.equal(flex.type, "flex");
    console.log(
      `[verify:m2] 4. Guardrail + Flex trigger: PASS (topic="${res2.suggestTarotTopic}")`
    );

    // 6. PDPA wipe test
    const wiped = await wipeUserMemoryPdpa(TEST_USER_ID);
    const afterWipe = await ensureUser(TEST_USER_ID);
    const remainingLogs = await getRecentChatLogs(TEST_USER_ID, 12);
    assert.equal(wiped.deletedChatLogs >= 2, true);
    assert.equal(afterWipe.nickname, null);
    assert.deepEqual(afterWipe.profile_summary, {});
    assert.equal(remainingLogs.length, 0);
    console.log("[verify:m2] 5. PDPA wipe: PASS");
  } finally {
    await pool.query("delete from public.users where line_user_id = $1", [
      TEST_USER_ID
    ]);
    await closePool();
  }
}

main().catch((err) => {
  console.error("[verify:m2] FAILED:", err);
  process.exit(1);
});
