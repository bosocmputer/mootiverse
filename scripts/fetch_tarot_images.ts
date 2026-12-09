import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "..");

const TAROT_SET_FILES = [
  "01_major_arcana.json",
  "02_wands.json",
  "03_cups.json",
  "04_swords.json",
  "05_pentacles.json"
];

interface LocalTarotCard {
  card_id: number;
  name_en: string;
  image_filename: string;
}

interface RemoteTarotCard {
  name: string;
  img: string;
}

function normalizeName(name: string): string {
  const cleaned = name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ");
  if (cleaned === "judgement") return "judgment";
  if (cleaned === "the high priestess") return "high priestess";
  if (cleaned === "the hierophant") return "hierophant";
  if (cleaned === "the hermit") return "hermit";
  if (cleaned === "the hanged man") return "hanged man";
  if (cleaned === "the tower") return "tower";
  if (cleaned === "the star") return "star";
  if (cleaned === "the moon") return "moon";
  if (cleaned === "the sun") return "sun";
  if (cleaned === "the world") return "world";
  if (cleaned === "the devil") return "devil";
  if (cleaned === "the lovers") return "lovers";
  if (cleaned === "the chariot") return "chariot";
  if (cleaned === "the emperor") return "emperor";
  if (cleaned === "the empress") return "empress";
  if (cleaned === "the magician") return "magician";
  if (cleaned === "the fool") return "fool";
  return cleaned;
}

function isValidJpeg(filePath: string): boolean {
  if (!fs.existsSync(filePath)) return false;
  const stat = fs.statSync(filePath);
  if (stat.size <= 5120) return false;
  const fd = fs.openSync(filePath, "r");
  try {
    const header = Buffer.alloc(3);
    fs.readSync(fd, header, 0, 3, 0);
    return header[0] === 0xff && header[1] === 0xd8 && header[2] === 0xff;
  } finally {
    fs.closeSync(fd);
  }
}

async function main(): Promise<void> {
  const localCards: LocalTarotCard[] = [];
  for (const file of TAROT_SET_FILES) {
    const fullPath = path.join(repoRoot, "data/tarot_sets", file);
    const items = JSON.parse(fs.readFileSync(fullPath, "utf-8")) as LocalTarotCard[];
    localCards.push(...items);
  }

  if (localCards.length !== 78) {
    throw new Error(`Expected 78 local cards, found ${localCards.length}`);
  }

  console.log("[fetch:tarot] Fetching metabismuth/tarot-json index...");
  const indexRes = await fetch(
    "https://raw.githubusercontent.com/metabismuth/tarot-json/master/tarot-images.json",
    { signal: AbortSignal.timeout(20_000) }
  );
  if (!indexRes.ok) {
    throw new Error(`Failed to fetch tarot-images.json: HTTP ${indexRes.status}`);
  }
  const indexJson = (await indexRes.json()) as { cards: RemoteTarotCard[] };

  const remoteMap = new Map<string, RemoteTarotCard>();
  for (const entry of indexJson.cards) {
    remoteMap.set(normalizeName(entry.name), entry);
    remoteMap.set(entry.name.toLowerCase().trim(), entry);
  }

  const outDir = path.join(repoRoot, "apps/liff/public/tarot");
  fs.mkdirSync(outDir, { recursive: true });

  let matched = 0;
  let downloaded = 0;
  let skipped = 0;

  for (const card of localCards) {
    const keyExact = card.name_en.toLowerCase().trim();
    const keyNorm = normalizeName(card.name_en);
    const remote = remoteMap.get(keyExact) ?? remoteMap.get(keyNorm);
    if (!remote) {
      throw new Error(
        `No remote RWS match for local card_id=${card.card_id} (${card.name_en})`
      );
    }
    matched++;

    const destPath = path.join(outDir, card.image_filename);
    if (isValidJpeg(destPath)) {
      skipped++;
      continue;
    }

    const imgUrl = `https://raw.githubusercontent.com/metabismuth/tarot-json/master/cards/${remote.img}`;
    const imgRes = await fetch(imgUrl, { signal: AbortSignal.timeout(20_000) });
    if (!imgRes.ok) {
      throw new Error(`Failed downloading ${imgUrl}: HTTP ${imgRes.status}`);
    }
    const buf = Buffer.from(await imgRes.arrayBuffer());
    fs.writeFileSync(destPath, buf);

    if (!isValidJpeg(destPath)) {
      throw new Error(`Downloaded invalid JPEG for ${card.image_filename}`);
    }
    downloaded++;
  }

  console.log(
    `[fetch:tarot] Complete: matched=${matched}/78, downloaded=${downloaded}, skipped=${skipped}`
  );
}

main().catch((err) => {
  console.error("[fetch:tarot] ERROR:", err);
  process.exit(1);
});
