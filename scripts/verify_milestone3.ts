import assert from "node:assert/strict";
import dotenv from "dotenv";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "..");

dotenv.config({ path: path.join(repoRoot, ".env") });

import { closePool, getPool } from "../apps/api/src/db/pool.js";
import { sessionRoutes } from "../apps/api/src/routes/sessions.js";
import { appendChatTurn } from "../apps/api/src/services/memory.js";
import {
  endVoiceSession,
  saveDrawnCardsAndLookup,
  saveSessionCheckpoint,
  SessionAuthError,
  SessionConflictError,
  startAuthenticatedVoiceSession
} from "../apps/api/src/services/sessions.js";

const TEST_USER_NON_BETA = "__test_m3_nonbeta__";
const TEST_USER_BETA = "__test_m3_user__";

async function main(): Promise<void> {
  // 1. Unauthenticated /sessions/start must be rejected (401 when configured)
  const unauthRes = await sessionRoutes.request("/sessions/start", {
    method: "POST"
  });
  assert.equal(unauthRes.status, 401, `Expected 401 for missing Bearer token, got ${unauthRes.status}`);
  console.log("[verify:m3] 1. Unauthenticated /sessions/start -> 401: PASS");

  const pool = getPool();
  await pool.query("delete from public.users where line_user_id in ($1, $2)", [
    TEST_USER_NON_BETA,
    TEST_USER_BETA
  ]);

  try {
    // 2. Non-beta user must be blocked
    await assert.rejects(
      () => startAuthenticatedVoiceSession(TEST_USER_NON_BETA, { provider: "gemini" }),
      (err: unknown) => err instanceof SessionAuthError
    );
    console.log("[verify:m3] 2. Non-beta user blocked (SessionAuthError): PASS");

    // 3. Whitelisted user with prior chat_logs + profile_summary
    await pool.query(
      `insert into public.users (line_user_id, nickname, profile_summary, is_beta_allowed)
       values ($1, 'บอส', '{"job":"งานประจำกำลังยุ่งมาก"}'::jsonb, true)`,
      [TEST_USER_BETA]
    );
    await appendChatTurn(
      TEST_USER_BETA,
      "ช่วงนี้งานที่บริษัทหนักมากเลยครับแม่หมอ",
      "พักหายใจลึกๆ นะลูกบอส เดี๋ยวแม่หมอเป็นกำลังใจให้จ้ะ"
    );

    const started = await startAuthenticatedVoiceSession(TEST_USER_BETA, {
      provider: "gemini",
      inputMode: "ptt",
      topic: "การงานและความเครียด"
    });
    assert.ok(started.sessionId, "Expected UUID sessionId");
    assert.equal(started.provider, "gemini");
    assert.ok(started.token.length > 10, "Expected non-empty Gemini ephemeral token");
    assert.ok(started.spreads["3_cards"].cardCount === 3);
    console.log(`[verify:m3] 3. Authenticated session + Gemini tool token: PASS (sessionId=${started.sessionId})`);

    // 4. Concurrent session must throw SessionConflictError
    await assert.rejects(
      () => startAuthenticatedVoiceSession(TEST_USER_BETA, { provider: "gemini" }),
      (err: unknown) => err instanceof SessionConflictError
    );
    console.log("[verify:m3] 4. Concurrent active session blocked (SessionConflictError): PASS");

    // 5. Draw 3 cards & verify DB persistence + Thai KB lookup
    const cardsResult = await saveDrawnCardsAndLookup(
      started.sessionId,
      TEST_USER_BETA,
      "3_cards",
      [
        { cardId: 0, orientation: "upright" },
        { cardId: 17, orientation: "reversed" },
        { cardId: 36, orientation: "upright" }
      ]
    );
    assert.equal(cardsResult.cards.length, 3);
    assert.ok(cardsResult.toolResponseText.includes("The Fool"));
    assert.ok(cardsResult.toolResponseText.includes("The Star"));
    assert.ok(cardsResult.toolResponseText.includes("Ace of Cups"));
    console.log("[verify:m3] 5. Cards saved + Thai KB lookup formatted: PASS");

    // 6. Checkpoint + End session
    await saveSessionCheckpoint(
      started.sessionId,
      TEST_USER_BETA,
      [
        { role: "user", text: "อยากรู้เรื่องงานช่วงนี้ครับ" },
        { role: "assistant", text: "เดี๋ยวตั้งจิตเลือกไพ่ 3 ใบนะลูก", latencyMs: 750, durationMs: 3200 }
      ],
      45
    );
    await endVoiceSession(started.sessionId, TEST_USER_BETA, "completed", 62);

    const dbRow = await pool.query<{
      status: string;
      duration_seconds: number;
      cards_drawn: { cards?: unknown[] };
      transcript: unknown[];
      ended_at: string | null;
    }>(
      `select status, duration_seconds, cards_drawn, transcript, ended_at::text as ended_at
       from public.sessions
       where id = $1::uuid`,
      [started.sessionId]
    );
    const row = dbRow.rows[0];
    assert.ok(row);
    assert.equal(row.status, "completed");
    assert.equal(row.duration_seconds, 62);
    assert.equal(row.cards_drawn.cards?.length, 3);
    assert.equal(row.transcript.length, 2);
    assert.ok(row.ended_at !== null);
    console.log("[verify:m3] 6. Checkpoint + end session persisted in Postgres: PASS");
  } finally {
    await pool.query("delete from public.users where line_user_id in ($1, $2)", [
      TEST_USER_NON_BETA,
      TEST_USER_BETA
    ]);
    await closePool();
  }
}

main().catch((err) => {
  console.error("[verify:m3] FAILED:", err);
  process.exit(1);
});
