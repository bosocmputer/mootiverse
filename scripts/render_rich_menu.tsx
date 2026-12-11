import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  HeartHandshake,
  History,
  MessageCircle,
  Mic,
  Shield,
  Sun
} from "lucide-react";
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
  isAdmin: boolean;
  brandLogoUri: string;
  ounjaiUri: string;
  micIconSvg: string;
  heartIconSvg: string;
  chatIconSvg: string;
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
        <h2 class="tile-title">ดวงประจำวัน</h2>
        <p class="tile-sub">ไพ่ &amp; ข้อควรระวัง</p>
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
      grid-template-rows: 680px 560px;
      background-color: #0B0712;
      background-image:
        radial-gradient(ellipse 980px 520px at 560px 320px, rgba(124, 77, 184, 0.25), transparent 72%),
        radial-gradient(ellipse 920px 500px at 1900px 320px, rgba(110, 194, 156, 0.16), transparent 72%),
        radial-gradient(ellipse 720px 420px at 380px 340px, rgba(212, 175, 106, 0.14), transparent 72%);
    }
    .starfield {
      position: absolute;
      inset: 0;
      pointer-events: none;
      background-image:
        radial-gradient(2.2px 2.2px at 140px 92px, rgba(246, 217, 146, 0.7), transparent),
        radial-gradient(2px 2px at 490px 72px, rgba(245, 240, 250, 0.55), transparent),
        radial-gradient(2.4px 2.4px at 870px 105px, rgba(236, 210, 158, 0.6), transparent),
        radial-gradient(1.8px 1.8px at 1420px 84px, rgba(158, 227, 196, 0.55), transparent),
        radial-gradient(2.2px 2.2px at 1860px 94px, rgba(110, 194, 156, 0.62), transparent),
        radial-gradient(2px 2px at 2220px 76px, rgba(245, 240, 250, 0.52), transparent),
        radial-gradient(1.8px 1.8px at 220px 900px, rgba(245, 240, 250, 0.4), transparent),
        radial-gradient(2px 2px at 1480px 920px, rgba(236, 210, 158, 0.4), transparent),
        radial-gradient(1.8px 1.8px at 2280px 900px, rgba(245, 240, 250, 0.38), transparent);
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
      top: 680px;
      height: 2px;
      background: linear-gradient(
        90deg,
        rgba(212, 175, 106, 0.08) 0%,
        rgba(212, 175, 106, 0.48) 50%,
        rgba(110, 194, 156, 0.36) 100%
      );
      pointer-events: none;
    }
    .hero-divider {
      position: absolute;
      left: 1250px;
      top: 56px;
      height: 568px;
      width: 2px;
      background: linear-gradient(
        180deg,
        rgba(212, 175, 106, 0.06) 0%,
        rgba(212, 175, 106, 0.42) 50%,
        rgba(212, 175, 106, 0.06) 100%
      );
      pointer-events: none;
    }
    .v-divider {
      position: absolute;
      top: 722px;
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

    /* Top Split Hero (1250x680 + 1250x680) */
    .hero-split {
      display: grid;
      grid-template-columns: 1250px 1250px;
    }
    .hero-door {
      display: flex;
      align-items: center;
      padding: 32px 54px 32px 68px;
      gap: 42px;
      min-width: 0;
    }
    .hero-door-right {
      padding: 32px 68px 32px 54px;
    }
    .door-medallion {
      width: 344px;
      height: 344px;
      border-radius: 9999px;
      border: 4px solid #D4AF6A;
      padding: 8px;
      background: #0B0712;
      box-shadow:
        0 0 48px rgba(212, 175, 106, 0.24),
        0 24px 48px rgba(0, 0, 0, 0.78);
      flex-shrink: 0;
    }
    .door-medallion-sanctuary {
      border-color: #6EC29C;
      box-shadow:
        0 0 48px rgba(110, 194, 156, 0.24),
        0 24px 48px rgba(0, 0, 0, 0.78);
    }
    .door-medallion-inner {
      width: 100%;
      height: 100%;
      border-radius: 9999px;
      overflow: hidden;
    }
    .door-medallion-brand img {
      width: 100%;
      height: 100%;
      object-fit: cover;
      display: block;
      transform: scale(1.26) translateY(1%);
    }
    .door-medallion-portrait img {
      width: 100%;
      height: 100%;
      object-fit: cover;
      object-position: top;
      display: block;
    }
    .door-copy {
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      gap: 16px;
      min-width: 0;
    }
    .door-eyebrow {
      font-family: "Anuphan", sans-serif;
      font-size: 32px;
      font-weight: 600;
      letter-spacing: 0.03em;
      color: #ECD29E;
      line-height: 1.2;
    }
    .door-eyebrow-sanctuary {
      color: #9EE3C4;
    }
    .door-title {
      font-family: "Maitree", serif;
      font-size: 86px;
      font-weight: 700;
      line-height: 1.08;
      color: #F5F0FA;
      letter-spacing: -0.02em;
    }
    .door-sub {
      font-family: "Anuphan", sans-serif;
      font-size: 36px;
      font-weight: 400;
      line-height: 1.3;
      color: #D9CFE8;
    }
    .cta-pill {
      margin-top: 8px;
      display: inline-flex;
      align-items: center;
      gap: 14px;
      padding: 18px 34px;
      border-radius: 9999px;
      background: #D4AF6A;
      color: #0B0712;
      font-family: "Anuphan", sans-serif;
      font-size: 38px;
      font-weight: 700;
      box-shadow: 0 14px 32px rgba(0, 0, 0, 0.52);
    }
    .cta-pill-sanctuary {
      background: #6EC29C;
      color: #0B0712;
    }

    /* Bottom 3-Column Bar (2500x560) */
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
      width: 176px;
      height: 176px;
      border-radius: 9999px;
      background: #140E20;
      border: 3px solid rgba(212, 175, 106, 0.65);
      display: flex;
      align-items: center;
      justify-content: center;
      box-shadow: 0 14px 32px rgba(0, 0, 0, 0.5);
    }
    .medallion-chat {
      background: #0E221D;
      border-color: rgba(110, 194, 156, 0.72);
    }
    .medallion-admin {
      background: #1E1530;
      border-color: #ECD29E;
    }
    .tile-title {
      font-family: "Maitree", serif;
      font-size: 74px;
      font-weight: 700;
      line-height: 1.12;
      color: #F5F0FA;
      letter-spacing: -0.02em;
    }
    .tile-sub {
      font-family: "Anuphan", sans-serif;
      font-size: 40px;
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
    <div class="hero-divider"></div>
    <div class="v-divider" style="left: 833px;"></div>
    <div class="v-divider" style="left: 1667px;"></div>

    <div class="hero-split">
      <div class="hero-door">
        <div class="door-medallion door-medallion-brand">
          <div class="door-medallion-inner">
            <img src="${opts.brandLogoUri}" alt="Mootiverse" />
          </div>
        </div>
        <div class="door-copy">
          <div class="door-eyebrow">มูติเวิร์ส · ดูดวง</div>
          <h1 class="door-title">เข้าห้องดูดวง</h1>
          <p class="door-sub">ลายมือ 6 เส้น · ไพ่ 78 ใบ</p>
          <div class="cta-pill">
            ${opts.micIconSvg}
            <span>แตะเพื่อเริ่มดูดวง</span>
          </div>
        </div>
      </div>

      <div class="hero-door hero-door-right">
        <div class="door-medallion door-medallion-sanctuary door-medallion-portrait">
          <div class="door-medallion-inner">
            <img src="${opts.ounjaiUri}" alt="อุ่นใจ (Ounjai)" />
          </div>
        </div>
        <div class="door-copy">
          <div class="door-eyebrow door-eyebrow-sanctuary">รับฟังไม่ตัดสิน · ไม่ดูดวง</div>
          <h1 class="door-title">มุมพักใจ · ปรึกษา</h1>
          <p class="door-sub">คุยระบาย · โทร/พิมพ์ 24 ชม.</p>
          <div class="cta-pill cta-pill-sanctuary">
            ${opts.heartIconSvg}
            <span>คุยกับอุ่นใจ</span>
          </div>
        </div>
      </div>
    </div>

    <div class="bottom-grid">
      <div class="tile">
        <div class="medallion medallion-chat">${opts.chatIconSvg}</div>
        <h2 class="tile-title">พิมพ์คุยในแชตนี้</h2>
        <p class="tile-sub">ระบาย · ปรึกษา · ฝากเตือนนัด</p>
      </div>

      <div class="tile">
        <div class="medallion">${opts.historyIconSvg}</div>
        <h2 class="tile-title">สมุดบันทึกดวง</h2>
        <p class="tile-sub">คำทำนาย &amp; บันทึกย้อนหลัง</p>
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

  const brandLogoUri = toDataUri(
    path.join(repoRoot, "assets/brand/mootiverse_v1_cosmos_profile.jpg")
  );
  const ounjaiUri = toDataUri(
    path.join(repoRoot, "apps/liff/public/images/ounjai.jpg")
  );

  const micIconSvg = renderToStaticMarkup(
    React.createElement(Mic, {
      size: 40,
      strokeWidth: 2.3,
      color: "#0B0712"
    })
  );
  const heartIconSvg = renderToStaticMarkup(
    React.createElement(HeartHandshake, {
      size: 40,
      strokeWidth: 2.3,
      color: "#0B0712"
    })
  );
  const chatIconSvg = renderToStaticMarkup(
    React.createElement(MessageCircle, {
      size: 82,
      strokeWidth: 1.85,
      color: "#9EE3C4"
    })
  );
  const historyIconSvg = renderToStaticMarkup(
    React.createElement(History, {
      size: 82,
      strokeWidth: 1.85,
      color: "#ECD29E"
    })
  );
  const sunIconSvg = renderToStaticMarkup(
    React.createElement(Sun, {
      size: 82,
      strokeWidth: 1.85,
      color: "#ECD29E"
    })
  );
  const shieldIconSvg = renderToStaticMarkup(
    React.createElement(Shield, {
      size: 82,
      strokeWidth: 1.9,
      color: "#F5F0FA"
    })
  );

  const sharedAssets = {
    brandLogoUri,
    ounjaiUri,
    micIconSvg,
    heartIconSvg,
    chatIconSvg,
    historyIconSvg,
    sunIconSvg,
    shieldIconSvg
  };

  renderHtmlToRichMenuJpg(
    outDir,
    "mutelive-rich-menu",
    buildHtml({
      isAdmin: false,
      ...sharedAssets
    })
  );

  renderHtmlToRichMenuJpg(
    outDir,
    "mutelive-rich-menu-admin",
    buildHtml({
      isAdmin: true,
      ...sharedAssets
    })
  );
}

main();
