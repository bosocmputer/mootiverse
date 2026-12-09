import assert from "node:assert/strict";
import dotenv from "dotenv";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "..");

dotenv.config({ path: path.join(repoRoot, ".env") });

import { closePool, getPool } from "../apps/api/src/db/pool.js";
import { sessionRoutes } from "../apps/api/src/routes/sessions.js";
import { wipeUserMemoryPdpa } from "../apps/api/src/services/memory.js";
import {
  processPostSession,
  sweepStaleSessions
} from "../apps/api/src/services/post-session.js";
import {
  endVoiceSession,
  getUserSessionHistory,
  saveDrawnCardsAndLookup
} from "../apps/api/src/services/sessions.js";

const TEST_USER_M4 = "__test_m4_user__";

async function main(): Promise<void> {
  const pool = getPool();
  await pool.query("delete from public.users where line_user_id = $1", [
    TEST_USER_M4
  ]);

  try {
    // Verify unauthenticated history & wipe endpoints reject missing auth
    const unauthHist = await sessionRoutes.request("/sessions/history", {
      method: "GET"
    });
    assert.equal(unauthHist.status, 401);
    const unauthWipe = await sessionRoutes.request("/sessions/memory", {
      method: "DELETE"
    });
    assert.equal(unauthWipe.status, 401);
    console.log("[verify:m4] 0. Unauthenticated /sessions/history & /sessions/memory -> 401: PASS");

    // 1. Create test user + completed session with drawn card & transcript
    await pool.query(
      `insert into public.users (line_user_id, profile_summary, is_beta_allowed)
       values ($1, '{}'::jsonb, true)`,
      [TEST_USER_M4]
    );

    const insertCompleted = await pool.query<{ id: string }>(
      `insert into public.sessions (user_id, fortune_teller_id, status, started_at)
       values ($1, 'pan', 'active', now() - interval '3 minutes')
       returning id::text as id`,
      [TEST_USER_M4]
    );
    const sessionId = insertCompleted.rows[0]?.id;
    assert.ok(sessionId, "Expected completed session ID");

    await saveDrawnCardsAndLookup(sessionId, TEST_USER_M4, "1_card", [
      { cardId: 1, orientation: "upright" }
    ]);

    await endVoiceSession(sessionId, TEST_USER_M4, "completed", 180, [
      {
        role: "user",
        text: "สวัสดีครับแม่หมอ ผมชื่อเล่นชื่อมิ้นท์ ช่วงนี้กำลังตัดสินใจว่าจะย้ายงานเดือนหน้าดีไหม"
      },
      {
        role: "assistant",
        text: "สวัสดีจ้ะลูกมิ้นท์ ไพ่ The Magician บอกว่าช่วงนี้หนูมีศักยภาพและโอกาสใหม่รออยู่นะ ลองเตรียมพอร์ตให้พร้อมแล้วค่อยคุยเรื่องข้อตกลงเดือนหน้าได้เลย"
      }
    ]);
    console.log("[verify:m4] 1. Setup __test_m4_user__ + completed session + card + transcript: PASS");

    // 2. Run processPostSession (real Gemini call, skip actual LINE push to fake user ID)
    const postResult = await processPostSession(sessionId, { skipLinePush: true });
    assert.equal(postResult.processed, true, `Expected processed=true, got ${postResult.reason}`);
    assert.ok(postResult.summary && postResult.summary.length > 10, "Expected non-empty AI summary");
    assert.equal(postResult.flexMessage?.type, "flex");

    const flexStr = JSON.stringify(postResult.flexMessage);
    assert.ok(flexStr.includes("สรุปคำทำนาย"), "Expected Thai title in Flex summary");

    const dbSession = await pool.query<{ ai_summary: string | null }>(
      "select ai_summary from public.sessions where id = $1::uuid",
      [sessionId]
    );
    assert.ok(dbSession.rows[0]?.ai_summary, "Expected ai_summary saved in public.sessions");
    console.log("[verify:m4] 2. processPostSession saves ai_summary + builds Flex message: PASS");

    // 3. Idempotency check
    const secondRun = await processPostSession(sessionId, { skipLinePush: true });
    assert.equal(secondRun.processed, false);
    assert.equal(secondRun.reason, "already_processed");
    console.log("[verify:m4] 3. Second processPostSession returns already_processed: PASS");

    // 4. Stale active session sweeper check
    const insertStale = await pool.query<{ id: string }>(
      `insert into public.sessions (user_id, fortune_teller_id, status, started_at)
       values ($1, 'pan', 'active', now() - interval '2 hours')
       returning id::text as id`,
      [TEST_USER_M4]
    );
    const staleId = insertStale.rows[0]?.id;
    assert.ok(staleId, "Expected stale session ID");

    await pool.query(
      `update public.sessions
       set transcript = $2::jsonb
       where id = $1::uuid`,
      [
        staleId,
        JSON.stringify([
          { role: "user", text: "แม่หมอครับ อยากถามเรื่องเงินเดือนหน้า" },
          { role: "assistant", text: "การเงินมีเกณฑ์ดีขึ้นถ้าวางแผนรายจ่ายให้รัดกุมนะลูก" }
        ])
      ]
    );

    const swept = await sweepStaleSessions({ skipLinePush: true });
    assert.ok(swept.sweptCount >= 1);
    assert.ok(swept.sessionIds.includes(staleId), "Expected staleId in swept sessionIds");

    const staleDb = await pool.query<{ status: string; ai_summary: string | null }>(
      "select status, ai_summary from public.sessions where id = $1::uuid",
      [staleId]
    );
    assert.equal(staleDb.rows[0]?.status, "timeout");
    assert.ok(staleDb.rows[0]?.ai_summary, "Expected sweeper to populate ai_summary");
    console.log("[verify:m4] 4. sweepStaleSessions transitions dangling active -> timeout + summarizes: PASS");

    // 5. getUserSessionHistory & PDPA wipe check
    const history = await getUserSessionHistory(TEST_USER_M4, 15);
    assert.ok(history.sessions.length >= 2, `Expected >=2 sessions, got ${history.sessions.length}`);
    assert.ok(history.sessions[0]?.ai_summary, "Expected summary in session history");

    const wiped = await wipeUserMemoryPdpa(TEST_USER_M4);
    assert.ok(wiped.clearedSessions >= 2);

    const historyAfterWipe = await getUserSessionHistory(TEST_USER_M4, 15);
    assert.equal(historyAfterWipe.user.nickname, null);
    assert.deepEqual(historyAfterWipe.user.profile_summary, {});
    assert.equal(historyAfterWipe.sessions[0]?.ai_summary, null);
    console.log("[verify:m4] 5. getUserSessionHistory + wipeUserMemoryPdpa verified: PASS");
  } finally {
    await pool.query("delete from public.users where line_user_id = $1", [
      TEST_USER_M4
    ]);
    await closePool();
  }
}

main().catch((err) => {
  console.error("[verify:m4] FAILED:", err);
  process.exit(1);
});
