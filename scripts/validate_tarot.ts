import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "..");

const aspectMeaningSchema = z.object({
  general: z.string().trim().min(15, "meaning.general must be >= 15 chars"),
  love: z.string().trim().min(15, "meaning.love must be >= 15 chars"),
  work: z.string().trim().min(15, "meaning.work must be >= 15 chars"),
  finance: z.string().trim().min(15, "meaning.finance must be >= 15 chars")
});

const tarotCardSchema = z.object({
  card_id: z.number().int().min(0).max(77),
  name_en: z.string().trim().min(2),
  name_th: z.string().trim().min(2),
  arcana: z.enum(["major", "minor"]),
  keywords_upright: z.array(z.string().trim().min(1)).min(3),
  keywords_reversed: z.array(z.string().trim().min(1)).min(3),
  meaning_upright: aspectMeaningSchema,
  meaning_reversed: aspectMeaningSchema,
  image_filename: z.string().trim().regex(/^[0-9]{2}_[a-z0-9_]+\.jpg$/)
});

const spreadsSchema = z.object({
  spreads: z.record(
    z.object({
      id: z.string().min(1),
      name: z.string().min(1),
      description: z.string().min(1),
      cardCount: z.number().int().positive(),
      positions: z.array(z.string().min(1)).min(1)
    })
  )
});

function main(): void {
  const spreadsPath = path.join(repoRoot, "data/tarot_spreads.json");
  const rawSpreads = JSON.parse(fs.readFileSync(spreadsPath, "utf-8"));
  const parsedSpreads = spreadsSchema.parse(rawSpreads);
  for (const [key, spread] of Object.entries(parsedSpreads.spreads)) {
    if (spread.cardCount !== spread.positions.length) {
      throw new Error(
        `Spread '${key}' cardCount (${spread.cardCount}) !== positions.length (${spread.positions.length})`
      );
    }
  }

  const setsDir = path.join(repoRoot, "data/tarot_sets");
  const setFiles = [
    "01_major_arcana.json",
    "02_wands.json",
    "03_cups.json",
    "04_swords.json",
    "05_pentacles.json"
  ];

  const allCards: Array<z.infer<typeof tarotCardSchema>> = [];
  for (const file of setFiles) {
    const fullPath = path.join(setsDir, file);
    if (!fs.existsSync(fullPath)) {
      throw new Error(`Missing tarot set file: ${fullPath}`);
    }
    const raw = JSON.parse(fs.readFileSync(fullPath, "utf-8")) as unknown[];
    if (!Array.isArray(raw)) {
      throw new Error(`${file} must export a JSON array`);
    }
    for (let i = 0; i < raw.length; i++) {
      const result = tarotCardSchema.safeParse(raw[i]);
      if (!result.success) {
        throw new Error(
          `Validation failed in ${file}[${i}]: ${result.error.issues.map((x) => `${x.path.join(".")}: ${x.message}`).join("; ")}`
        );
      }
      allCards.push(result.data);
    }
  }

  if (allCards.length !== 78) {
    throw new Error(`Expected 78 cards total, got ${allCards.length}`);
  }

  const sorted = [...allCards].sort((a, b) => a.card_id - b.card_id);
  const seenNames = new Set<string>();
  const seenFiles = new Set<string>();
  let majorCount = 0;
  let minorCount = 0;

  for (let expectedId = 0; expectedId < 78; expectedId++) {
    const card = sorted[expectedId];
    if (!card || card.card_id !== expectedId) {
      throw new Error(`Missing or duplicate card_id at index ${expectedId}`);
    }
    if (seenNames.has(card.name_en)) {
      throw new Error(`Duplicate name_en: ${card.name_en}`);
    }
    if (seenFiles.has(card.image_filename)) {
      throw new Error(`Duplicate image_filename: ${card.image_filename}`);
    }
    seenNames.add(card.name_en);
    seenFiles.add(card.image_filename);

    if (card.arcana === "major") {
      if (card.card_id > 21) {
        throw new Error(`Major arcana card_id must be 0..21 (got ${card.card_id})`);
      }
      majorCount++;
    } else {
      if (card.card_id < 22) {
        throw new Error(`Minor arcana card_id must be 22..77 (got ${card.card_id})`);
      }
      minorCount++;
    }
  }

  if (majorCount !== 22 || minorCount !== 56) {
    throw new Error(`Invalid arcana split: major=${majorCount}, minor=${minorCount}`);
  }

  const outPath = path.join(repoRoot, "data/tarot_cards.json");
  fs.writeFileSync(outPath, `${JSON.stringify(sorted, null, 2)}\n`, "utf-8");

  console.log(
    `[tarot:validate] OK — ${sorted.length} cards valid (${majorCount} major, ${minorCount} minor), spreads: ${Object.keys(parsedSpreads.spreads).join(", ")}`
  );
  console.log(`[tarot:validate] Wrote merged file to ${outPath}`);
}

main();
