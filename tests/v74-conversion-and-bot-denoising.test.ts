import { describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

process.env.GEOPULSE_DB_PATH = path.join(
  fs.mkdtempSync(path.join(os.tmpdir(), "geopulse-v74-")),
  "v74.sqlite"
);
process.env.SESSION_SECRET = "test-v74-session-secret-with-at-least-32-chars";

const db = await import("@/lib/db");
const telemetry = await import("@/lib/telemetry");

describe("v7.4.0 Conversion Optimization & Telemetry Bot Denoising", () => {
  it("classifies previewers, generic crawlers, and HTTP clients as bot_noise instead of human article_view", () => {
    const noisyAgents = [
      "facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)",
      "Mozilla/5.0 (compatible; ElevenlabsCrawler/1.0; +https://elevenlabs.io/docs/bots)",
      "Mozilla/5.0 (compatible; Baiduspider/2.0; +http://www.baidu.com/search/spider.html)",
      "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko); compatible; ShapBot/0.1.0",
      "undici",
      "Mozilla/5.0 (compatible; YandexBot/3.0; +http://yandex.com/bots)",
    ];

    for (const ua of noisyAgents) {
      expect(telemetry.detectGeneralBotFromUserAgent(ua)).not.toBe("");
      telemetry.recordTelemetryEvent({
        eventType: "article_view",
        path: "/p/test-noise-check",
        userAgent: ua,
      });
    }

    // Real AI bot goes to ai_crawler_hit
    telemetry.recordTelemetryEvent({
      eventType: "article_view",
      path: "/p/test-noise-check",
      userAgent: "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; GPTBot/1.2)",
    });

    // Real human Chrome browser stays as article_view
    telemetry.recordTelemetryEvent({
      eventType: "article_view",
      path: "/p/test-noise-check",
      userAgent:
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
    });

    const summary = telemetry.getTelemetrySummary(7);
    expect(summary.articleViews7d).toBe(1);
    expect(summary.aiCrawlerHits7d).toBe(1);

    const noiseCount = Number(
      db
        .getDb()
        .prepare("SELECT COUNT(*) AS cnt FROM telemetry_events WHERE event_type = 'bot_noise'")
        .get()?.cnt || 0
    );
    expect(noiseCount).toBe(noisyAgents.length);
  });

  it("initializes new user accounts with 6 starter credits (3 managed LLM drafts)", () => {
    const user = db.createUser({
      email: "starter-v74@example.test",
      password: "starter-password-long-enough",
      name: "Starter User",
    });
    expect(db.NEW_USER_STARTER_CREDITS).toBe(6);
    expect(user.creditsBalance).toBe(6);
  });
});
