import dotenv from "dotenv";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "..");

dotenv.config({ path: path.join(repoRoot, ".env") });

interface TarotCard {
  card_id: number;
  name_en: string;
  name_th: string;
  arcana: "major" | "minor";
  keywords_upright: string[];
  keywords_reversed: string[];
  meaning_upright: Record<string, string>;
  meaning_reversed: Record<string, string>;
  image_filename: string;
}

async function main(): Promise<void> {
  const databaseUrl = process.env.DATABASE_URL?.trim();
  if (!databaseUrl) {
    throw new Error("DATABASE_URL is required to seed tarot_knowledge_base.");
  }

  const cardsPath = path.join(repoRoot, "data/tarot_cards.json");
  if (!fs.existsSync(cardsPath)) {
    throw new Error("Missing data/tarot_cards.json — run `pnpm tarot:validate` first.");
  }

  const cards = JSON.parse(fs.readFileSync(cardsPath, "utf-8")) as TarotCard[];
  if (!Array.isArray(cards) || cards.length !== 78) {
    throw new Error(`Expected 78 cards in tarot_cards.json, got ${cards.length}`);
  }

  const client = new pg.Client({ connectionString: databaseUrl });
  await client.connect();

  try {
    await client.query("BEGIN");

    const upsertSql = `
      insert into public.tarot_knowledge_base (
        card_id,
        name_en,
        name_th,
        arcana,
        keywords_upright,
        keywords_reversed,
        meaning_upright,
        meaning_reversed,
        image_filename
      )
      values ($1, $2, $3, $4, $5, $6, $7::jsonb, $8::jsonb, $9)
      on conflict (card_id) do update set
        name_en = excluded.name_en,
        name_th = excluded.name_th,
        arcana = excluded.arcana,
        keywords_upright = excluded.keywords_upright,
        keywords_reversed = excluded.keywords_reversed,
        meaning_upright = excluded.meaning_upright,
        meaning_reversed = excluded.meaning_reversed,
        image_filename = excluded.image_filename
    `;

    for (const card of cards) {
      await client.query(upsertSql, [
        card.card_id,
        card.name_en,
        card.name_th,
        card.arcana,
        card.keywords_upright,
        card.keywords_reversed,
        JSON.stringify(card.meaning_upright),
        JSON.stringify(card.meaning_reversed),
        card.image_filename
      ]);
    }

    await client.query("COMMIT");

    const countResult = await client.query<{ arcana: string; count: number }>(
      "select arcana, count(*)::int as count from public.tarot_knowledge_base group by arcana order by arcana"
    );
    console.log("[tarot:seed] Seeded tarot_knowledge_base:", JSON.stringify(countResult.rows));
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    await client.end();
  }
}

main().catch((err) => {
  console.error("[tarot:seed] Failed:", err);
  process.exit(1);
});
