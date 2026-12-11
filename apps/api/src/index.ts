import { serve } from "@hono/node-server";
import { serveStatic } from "@hono/node-server/serve-static";
import fs from "node:fs";
import path from "node:path";
import { Hono } from "hono";
import { isDbConfigured } from "./db/pool.js";
import { env, repoRoot } from "./env.js";
import { adminRoutes } from "./routes/admin.js";
import { lineWebhookRoutes } from "./routes/line-webhook.js";
import { sessionRoutes } from "./routes/sessions.js";
import { voiceRoutes } from "./routes/voice.js";
import { runMemoryCompactionBatch } from "./services/memory-compactor.js";
import { pruneCompanionChatLogs } from "./services/memory.js";
import { cleanupExpiredPalmImages } from "./services/palm-storage.js";
import { sweepStaleSessions } from "./services/post-session.js";
import { runRetentionTick } from "./services/retention.js";

const app = new Hono();

app.route("/api", voiceRoutes);
app.route("/api", lineWebhookRoutes);
app.route("/api", sessionRoutes);
app.route("/api", adminRoutes);

const liffDistDir = path.join(repoRoot, "apps/liff/dist");
const hasLiffBuild = fs.existsSync(path.join(liffDistDir, "index.html"));

if (hasLiffBuild) {
  app.use("/*", serveStatic({ root: liffDistDir }));
  app.get("*", (c, next) => {
    if (c.req.path.startsWith("/api")) {
      return next();
    }
    if (/\.[a-z0-9]{2,6}$/i.test(c.req.path)) {
      c.header("Cache-Control", "no-store");
      return c.notFound();
    }
    const html = fs.readFileSync(path.join(liffDistDir, "index.html"), "utf-8");
    return c.html(html);
  });
} else {
  app.get("/", (c) => {
    return c.text(
      "MuteLive API is running. Build apps/liff (`pnpm build`) or run `pnpm dev:liff` for the UI."
    );
  });
}

serve(
  {
    fetch: app.fetch,
    hostname: env.HOST,
    port: env.PORT
  },
  (info) => {
    console.log(
      `[MuteLive API] Listening on http://${info.address}:${info.port} (default voice: ${env.VOICE_PROVIDER}, liff static: ${hasLiffBuild ? "enabled" : "not built"})`
    );

    void cleanupExpiredPalmImages(30).catch((err) => {
      console.error("[PalmStorage] Startup cleanup failed:", err);
    });
    setInterval(() => {
      void cleanupExpiredPalmImages(30).catch((err) => {
        console.error("[PalmStorage] Periodic cleanup failed:", err);
      });
    }, 6 * 60 * 60 * 1000).unref();

    if (isDbConfigured()) {
      setInterval(() => {
        void sweepStaleSessions().catch((err) => {
          console.error("[Sweeper] Periodic stale session sweep failed:", err);
        });
      }, 30 * 1000).unref();

      setInterval(() => {
        void runRetentionTick().catch((err) => {
          console.error("[Retention] Periodic retention tick failed:", err);
        });
      }, 5 * 60 * 1000).unref();

      setInterval(() => {
        void runMemoryCompactionBatch(5).catch((err) => {
          console.error("[MemoryCompactor] Periodic compaction batch failed:", err);
        });
      }, 30 * 60 * 1000).unref();

      void pruneCompanionChatLogs(30).catch((err) => {
        console.error("[CompanionPDPA] Startup prune failed:", err);
      });
      setInterval(() => {
        void pruneCompanionChatLogs(30).catch((err) => {
          console.error("[CompanionPDPA] Periodic prune failed:", err);
        });
      }, 6 * 60 * 60 * 1000).unref();
    }
  }
);
