import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { BookOpen, History, Mic, Shield, Sun } from "lucide-react";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "..");

const CHROME_BIN = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const MENU_WIDTH = 2500;
const MENU_HEIGHT = 1240;

function toDataUri(filePath: string, mime = "image/jpeg"): string {
  const b64 = fs.readFileSync(filePath).toString("base64");
  return `data:${mime};base64,${b64}`;
}

function renderHtmlToRichMenuJpg(
  outDir: string,
  baseName: string,
  html: string
): void {
  const htmlPath = path.join(outDir, `${baseName}.html`);
  const rawPngPath = path.join(outDir, `${baseName}-raw.png`);
  const finalJpgPath = path.join(outDir, `${baseName}.jpg`);

  fs.writeFileSync(htmlPath, html, "utf-8");

  execFileSync(
    CHROME_BIN,
    [
      "--headless=new",
      "--disable-gpu",
      "--hide-scrollbars",
      "--force-device-scale-factor=1",
      `--window-size=${MENU_WIDTH},${MENU_HEIGHT}`,
      "--virtual-time-budget=5000",
      `--screenshot=${rawPngPath}`,
      `file://${htmlPath}`
    ],
    { stdio: "inherit" }
  );

  let sizeBytes = Infinity;
  for (const quality of ["86", "80", "74", "68"]) {
    execFileSync(
      "sips",
      ["-s", "format", "jpeg", "-s", "formatOptions", quality, rawPngPath, "--out", finalJpgPath],
      { stdio: "inherit" }
    );
    sizeBytes = fs.statSync(finalJpgPath).size;
    if (sizeBytes < 980 * 1024) {
      console.log(
        `[rich-menu] Generated ${finalJpgPath} (quality=${quality}, ${(sizeBytes / 1024).toFixed(1)} KB)`
      );
      break;
    }
  }

  const sipsInfo = execFileSync("sips", ["-g", "pixelWidth", "-g", "pixelHeight", finalJpgPath], {
    encoding: "utf-8"
  });
  const width = Number(/pixelWidth:\s*(\d+)/.exec(sipsInfo)?.[1] ?? 0);
  const height = Number(/pixelHeight:\s*(\d+)/.exec(sipsInfo)?.[1] ?? 0);

  if (width !== MENU_WIDTH || height !== MENU_HEIGHT) {
    throw new Error(`Expected ${MENU_WIDTH}x${MENU_HEIGHT} for ${baseName}, got ${width}x${height}`);
  }
  if (sizeBytes >= 1024 * 1024) {
    throw new Error(`Rich menu ${baseName}.jpg exceeds 1MB LINE limit: ${sizeBytes} bytes`);
  }
}

function buildHtml(opts: {
  variant: "duo" | "brand";
  isAdmin: boolean;
  brandMarkUri: string;
  brandLogoUri: string;
  khamoiUri: string;
  seerUri: string;
  cardBackUri: string;
  cardStarUri: string;
  cardSunUri: string;
  micIconSvg: string;
  bookIconSvg: string;
  historyIconSvg: string;
  sunIconSvg: string;
  shieldIconSvg: string;
}): string {
  const rightTile = opts.isAdmin
    ? `
      <div class="tile tile-admin">
        <div class="medallion medallion-admin">${opts.shieldIconSvg}</div>
        <h2 class="tile-title">จัดการระบบ</h2>
        <p class="tile-sub">สิทธิ์ · โควตาทีม</p>
      </div>`
    : `
      <div class="tile">
        <div class="medallion">${opts.sunIconSvg}</div>
        <h2 class="tile-title">ดวงวันนี้</h2>
        <p class="tile-sub">ไพ่ &amp; สีเสื้อมงคล</p>
      </div>`;

  return `<!doctype html>
<html lang="th">
<head>
  <meta charset="UTF-8" />
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link
    href="https://fonts.googleapis.com/css2?family=Anuphan:wght@400;500;600;700&family=Maitree:wght@500;600;700&display=swap"
    rel="stylesheet"
  />
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    html, body {
      width: 2500px;
      height: 1240px;
      overflow: hidden;
      background: #0B0712;
      color: #F5F0FA;
      font-family: "Anuphan", sans-serif;
    }
    .canvas {
      position: relative;
      width: 2500px;
      height: 1240px;
      display: grid;
      grid-template-rows: 700px 540px;
      background-color: #0B0712;
      background-image:
        radial-gradient(ellipse 1180px 580px at 360px 350px, rgba(124, 77, 184, 0.28), transparent 72%),
        radial-gradient(ellipse 960px 500px at 2120px 280px, rgba(212, 175, 106, 0.16), transparent 70%),
        radial-gradient(ellipse 900px 460px at 1280px 380px, rgba(92, 54, 152, 0.18), transparent 72%);
    }
    .starfield {
      position: absolute;
      inset: 0;
      pointer-events: none;
      background-image:
        radial-gradient(2.2px 2.2px at 140px 92px, rgba(246, 217, 146, 0.72), transparent),
        radial-gradient(2px 2px at 490px 72px, rgba(245, 240, 250, 0.58), transparent),
        radial-gradient(2.5px 2.5px at 870px 105px, rgba(236, 210, 158, 0.65), transparent),
        radial-gradient(1.8px 1.8px at 1320px 68px, rgba(245, 240, 250, 0.55), transparent),
        radial-gradient(2.6px 2.6px at 1760px 98px, rgba(246, 217, 146, 0.75), transparent),
        radial-gradient(2px 2px at 2180px 76px, rgba(245, 240, 250, 0.62), transparent),
        radial-gradient(1.8px 1.8px at 2360px 180px, rgba(236, 210, 158, 0.55), transparent),
        radial-gradient(2px 2px at 1050px 610px, rgba(245, 240, 250, 0.45), transparent),
        radial-gradient(2.2px 2.2px at 1840px 625px, rgba(246, 217, 146, 0.52), transparent),
        radial-gradient(1.8px 1.8px at 220px 880px, rgba(245, 240, 250, 0.42), transparent),
        radial-gradient(2px 2px at 1480px 920px, rgba(236, 210, 158, 0.44), transparent),
        radial-gradient(1.8px 1.8px at 2280px 900px, rgba(245, 240, 250, 0.4), transparent);
    }
    .outer-frame {
      position: absolute;
      inset: 20px;
      border: 2px solid rgba(212, 175, 106, 0.34);
      border-radius: 28px;
      pointer-events: none;
    }
    .horizontal-divider {
      position: absolute;
      left: 56px;
      right: 56px;
      top: 700px;
      height: 2px;
      background: linear-gradient(
        90deg,
        rgba(212, 175, 106, 0.06) 0%,
        rgba(212, 175, 106, 0.48) 50%,
        rgba(212, 175, 106, 0.06) 100%
      );
      pointer-events: none;
    }
    .v-divider {
      position: absolute;
      top: 742px;
      bottom: 52px;
      width: 2px;
      background: linear-gradient(
        180deg,
        rgba(212, 175, 106, 0.05) 0%,
        rgba(212, 175, 106, 0.38) 50%,
        rgba(212, 175, 106, 0.05) 100%
      );
      pointer-events: none;
    }

    /* Top Full-Width Hero (2500x700) */
    .hero {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 24px 64px;
      gap: 40px;
    }
    .hero-left {
      display: flex;
      align-items: center;
      gap: 48px;
      flex: 1;
      min-width: 0;
    }
    .teller-duo {
      position: relative;
      width: 580px;
      height: 540px;
      flex-shrink: 0;
    }
    .duo-avatar {
      position: absolute;
      width: 348px;
      height: 348px;
      border-radius: 9999px;
      border: 4px solid #D4AF6A;
      padding: 8px;
      background: #140E20;
      box-shadow: 0 24px 56px rgba(0, 0, 0, 0.78);
    }
    .duo-avatar-back {
      left: 0;
      top: 22px;
      z-index: 1;
    }
    .duo-avatar-front {
      left: 232px;
      top: 132px;
      z-index: 2;
      border-color: #ECD29E;
    }
    .duo-avatar img {
      width: 100%;
      height: 100%;
      border-radius: 9999px;
      object-fit: cover;
      object-position: top;
      display: block;
    }
    .duo-pill {
      position: absolute;
      left: 50%;
      bottom: -18px;
      z-index: 5;
      transform: translateX(-50%);
      white-space: nowrap;
      padding: 8px 26px;
      border-radius: 9999px;
      background: #140E20;
      border: 2px solid #D4AF6A;
      color: #ECD29E;
      font-family: "Anuphan", sans-serif;
      font-size: 32px;
      font-weight: 600;
      box-shadow: 0 10px 24px rgba(0, 0, 0, 0.72);
    }
    .duo-avatar-back .duo-pill {
      left: 36%;
    }
    .duo-avatar-front .duo-pill {
      border-color: #ECD29E;
      background: #1E1530;
      color: #F5F0FA;
    }
    .hero-copy {
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      gap: 20px;
      min-width: 0;
    }
    .brand-lockup {
      display: inline-flex;
      align-items: center;
      gap: 20px;
      padding: 12px 28px 12px 14px;
      border-radius: 9999px;
      background: rgba(20, 14, 32, 0.88);
      border: 2px solid rgba(212, 175, 106, 0.46);
      box-shadow: 0 10px 28px rgba(0, 0, 0, 0.45);
    }
    .brand-mark {
      width: 78px;
      height: 78px;
      border-radius: 9999px;
      border: 2px solid rgba(236, 210, 158, 0.8);
      object-fit: cover;
      display: block;
      flex-shrink: 0;
    }
    .brand-word {
      font-family: "Maitree", serif;
      font-size: 46px;
      font-weight: 700;
      letter-spacing: 0.14em;
      color: #ECD29E;
      line-height: 1;
    }
    .brand-th {
      font-family: "Anuphan", sans-serif;
      font-size: 36px;
      font-weight: 500;
      color: #C8BCDB;
      line-height: 1;
    }
    .hero-title {
      font-family: "Maitree", serif;
      font-size: 134px;
      font-weight: 700;
      line-height: 1.08;
      color: #F5F0FA;
      letter-spacing: -0.02em;
    }
    .hero-sub {
      font-family: "Anuphan", sans-serif;
      font-size: 50px;
      font-weight: 400;
      line-height: 1.3;
      color: #D9CFE8;
    }
    .brand-medallion {
      width: 492px;
      height: 492px;
      border-radius: 9999px;
      border: 4px solid #D4AF6A;
      padding: 8px;
      background: #0B0712;
      box-shadow:
        0 0 64px rgba(212, 175, 106, 0.24),
        0 28px 60px rgba(0, 0, 0, 0.78);
      flex-shrink: 0;
    }
    .brand-medallion-inner {
      width: 100%;
      height: 100%;
      border-radius: 9999px;
      overflow: hidden;
    }
    .brand-medallion img {
      width: 100%;
      height: 100%;
      object-fit: cover;
      display: block;
      transform: scale(1.26) translateY(1%);
    }
    .brand-eyebrow {
      font-family: "Anuphan", sans-serif;
      font-size: 38px;
      font-weight: 500;
      letter-spacing: 0.04em;
      color: #ECD29E;
      line-height: 1.2;
    }
    .hero-title-brand {
      font-size: 136px;
    }
    .cta-pill {
      margin-top: 6px;
      display: inline-flex;
      align-items: center;
      gap: 18px;
      padding: 24px 48px;
      border-radius: 9999px;
      background: #D4AF6A;
      color: #0B0712;
      font-family: "Anuphan", sans-serif;
      font-size: 52px;
      font-weight: 600;
      box-shadow: 0 16px 36px rgba(0, 0, 0, 0.52);
    }

    /* Fanned Tarot Trio on Hero Right */
    .fan-stage {
      position: relative;
      width: 496px;
      height: 468px;
      flex-shrink: 0;
    }
    .fan-card {
      position: absolute;
      width: 248px;
      height: 408px;
      border-radius: 22px;
      border: 3px solid rgba(236, 210, 158, 0.72);
      overflow: hidden;
      background: #140E20;
      box-shadow: 0 24px 48px rgba(0, 0, 0, 0.75);
    }
    .fan-card img {
      width: 100%;
      height: 100%;
      object-fit: cover;
      display: block;
    }
    .fan-card-1 {
      left: 0;
      top: 38px;
      transform: rotate(-13deg);
      z-index: 1;
      opacity: 0.92;
    }
    .fan-card-2 {
      left: 124px;
      top: 8px;
      transform: rotate(-2deg);
      z-index: 2;
    }
    .fan-card-3 {
      left: 244px;
      top: 44px;
      transform: rotate(12deg);
      z-index: 3;
      border-color: #ECD29E;
    }

    /* Bottom 3-Column Bar (2500x540) */
    .bottom-grid {
      display: grid;
      grid-template-columns: 833px 834px 833px;
    }
    .tile {
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      text-align: center;
      padding: 20px 24px;
      gap: 14px;
    }
    .medallion {
      width: 184px;
      height: 184px;
      border-radius: 9999px;
      background: #140E20;
      border: 3px solid rgba(212, 175, 106, 0.65);
      display: flex;
      align-items: center;
      justify-content: center;
      box-shadow: 0 14px 32px rgba(0, 0, 0, 0.5);
    }
    .medallion-admin {
      background: #1E1530;
      border-color: #ECD29E;
    }
    .tile-title {
      font-family: "Maitree", serif;
      font-size: 84px;
      font-weight: 700;
      line-height: 1.12;
      color: #F5F0FA;
      letter-spacing: -0.02em;
    }
    .tile-sub {
      font-family: "Anuphan", sans-serif;
      font-size: 48px;
      font-weight: 400;
      color: #C8BCDB;
      line-height: 1.24;
    }
  </style>
</head>
<body>
  <div class="canvas">
    <div class="starfield"></div>
    <div class="outer-frame"></div>
    <div class="horizontal-divider"></div>
    <div class="v-divider" style="left: 833px;"></div>
    <div class="v-divider" style="left: 1667px;"></div>

    <div class="hero">
      <div class="hero-left">
        ${
          opts.variant === "brand"
            ? `<div class="brand-medallion">
          <div class="brand-medallion-inner">
            <img src="${opts.brandLogoUri}" alt="Mootiverse" />
          </div>
        </div>
        <div class="hero-copy">
          <div class="brand-eyebrow">มูติเวิร์ส · จักรวาลแห่งโชคชะตาของคุณ</div>
          <h1 class="hero-title hero-title-brand">เข้าห้องดูดวง</h1>
          <p class="hero-sub">ไพ่ทาโร่ &amp; ดูลายมือ · โทรคุยสดกับหมอดู</p>
          <div class="cta-pill">
            ${opts.micIconSvg}
            <span>แตะเพื่อเริ่มดูดวง</span>
          </div>
        </div>`
            : `<div class="teller-duo">
          <div class="duo-avatar duo-avatar-back">
            <img src="${opts.khamoiUri}" alt="หมอดูคำออย" />
            <span class="duo-pill">คำออย</span>
          </div>
          <div class="duo-avatar duo-avatar-front">
            <img src="${opts.seerUri}" alt="เซีย (Seer)" />
            <span class="duo-pill">เซีย · Seer</span>
          </div>
        </div>
        <div class="hero-copy">
          <div class="brand-lockup">
            <img class="brand-mark" src="${opts.brandMarkUri}" alt="Mootiverse" />
            <span class="brand-word">MOOTIVERSE</span>
            <span class="brand-th">· มูติเวิร์ส</span>
          </div>
          <h1 class="hero-title">เข้าห้องเปิดไพ่</h1>
          <p class="hero-sub">เลือกหมอดู AI สนทนาสด · ไพ่ทาโร่ 78 ใบ</p>
          <div class="cta-pill">
            ${opts.micIconSvg}
            <span>แตะเพื่อเริ่มเปิดไพ่</span>
          </div>
        </div>`
        }
      </div>

      <div class="fan-stage">
        <div class="fan-card fan-card-1">
          <img src="${opts.cardBackUri}" alt="" />
        </div>
        <div class="fan-card fan-card-2">
          <img src="${opts.cardStarUri}" alt="" />
        </div>
        <div class="fan-card fan-card-3">
          <img src="${opts.cardSunUri}" alt="" />
        </div>
      </div>
    </div>

    <div class="bottom-grid">
      <div class="tile">
        <div class="medallion">${opts.bookIconSvg}</div>
        <h2 class="tile-title">ดูดวงแบบไม่โทร</h2>
        <p class="tile-sub">สแกนลายมือ · พิมพ์ถามไพ่</p>
      </div>

      <div class="tile">
        <div class="medallion">${opts.historyIconSvg}</div>
        <h2 class="tile-title">สมุดบันทึกดวง</h2>
        <p class="tile-sub">คำทำนายย้อนหลัง</p>
      </div>

      ${rightTile}
    </div>
  </div>
</body>
</html>`;
}

function main(): void {
  const outDir = path.join(repoRoot, "assets/rich-menu");
  fs.mkdirSync(outDir, { recursive: true });

  const brandMarkUri = toDataUri(
    path.join(repoRoot, "apps/liff/public/images/mootiverse-mark.png"),
    "image/png"
  );
  const brandLogoUri = toDataUri(
    path.join(repoRoot, "assets/brand/mootiverse_v1_cosmos_profile.jpg")
  );
  const khamoiUri = toDataUri(
    path.join(repoRoot, "apps/liff/public/images/mordoo_khamoi.jpg")
  );
  const seerUri = toDataUri(
    path.join(repoRoot, "apps/liff/public/images/seer.jpg")
  );
  const cardBackUri = toDataUri(
    path.join(repoRoot, "apps/liff/public/tarot/card_back.jpg")
  );
  const cardStarUri = toDataUri(
    path.join(repoRoot, "apps/liff/public/tarot/17_the_star.jpg")
  );
  const cardSunUri = toDataUri(
    path.join(repoRoot, "apps/liff/public/tarot/19_the_sun.jpg")
  );

  const micIconSvg = renderToStaticMarkup(
    React.createElement(Mic, {
      size: 50,
      strokeWidth: 2.2,
      color: "#0B0712"
    })
  );
  const bookIconSvg = renderToStaticMarkup(
    React.createElement(BookOpen, {
      size: 86,
      strokeWidth: 1.85,
      color: "#ECD29E"
    })
  );
  const historyIconSvg = renderToStaticMarkup(
    React.createElement(History, {
      size: 86,
      strokeWidth: 1.85,
      color: "#ECD29E"
    })
  );
  const sunIconSvg = renderToStaticMarkup(
    React.createElement(Sun, {
      size: 86,
      strokeWidth: 1.85,
      color: "#ECD29E"
    })
  );
  const shieldIconSvg = renderToStaticMarkup(
    React.createElement(Shield, {
      size: 86,
      strokeWidth: 1.9,
      color: "#F5F0FA"
    })
  );

  const sharedAssets = {
    brandMarkUri,
    brandLogoUri,
    khamoiUri,
    seerUri,
    cardBackUri,
    cardStarUri,
    cardSunUri,
    micIconSvg,
    bookIconSvg,
    historyIconSvg,
    sunIconSvg,
    shieldIconSvg
  };

  renderHtmlToRichMenuJpg(
    outDir,
    "mutelive-rich-menu",
    buildHtml({
      variant: "brand",
      isAdmin: false,
      ...sharedAssets
    })
  );

  renderHtmlToRichMenuJpg(
    outDir,
    "mutelive-rich-menu-admin",
    buildHtml({
      variant: "brand",
      isAdmin: true,
      ...sharedAssets
    })
  );
}

main();
