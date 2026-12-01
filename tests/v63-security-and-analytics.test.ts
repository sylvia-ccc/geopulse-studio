import { beforeAll, describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { NextRequest } from "next/server";

process.env.GEOPULSE_DB_PATH = path.join(
  fs.mkdtempSync(path.join(os.tmpdir(), "geopulse-v63-sec-")),
  "v63.sqlite"
);
process.env.ADMIN_EMAIL = "owner@v63.example";
process.env.SESSION_SECRET = "test-session-secret-v63-security-long-enough";

const db = await import("@/lib/db");
const redeemRoute = await import("@/app/api/billing/redeem/route");
const analyticsRoute = await import("@/app/api/admin/analytics/route");
const telemetry = await import("@/lib/telemetry");

let ownerKey = "";
let userKey = "";
let userId = "";

beforeAll(() => {
  const owner = db.provisionConfiguredOwner({
    email: process.env.ADMIN_EMAIL!,
    password: "owner-v63-strong-password",
    name: "Owner V63",
    migrateDemoWorkspace: false,
  });
  ownerKey = owner.user.apiKey;

  const user = db.createUser({
    email: "member@v63.example",
    password: "member-v63-password",
    name: "Member V63",
  });
  userKey = user.apiKey;
  userId = user.id;
});

describe("v6.3.0 redemption code security hardening & executive analytics", () => {
  it("never seeds predictable demo redemption codes and blocks all legacy hardcoded demo codes", () => {
    const codes = db.listRedemptionCodes();
    const allStrings = codes.map((c) => c.code);
    expect(allStrings).not.toContain("GP-CRD-2026-100C");
    expect(allStrings).not.toContain("GP-PRO-2026-DEMO");
    expect(allStrings).not.toContain("GP-ENT-2026-VIP1");

    for (const badCode of ["GP-CRD-2026-100C", "GP-PRO-2026-DEMO", "GP-ENT-2026-VIP1"]) {
      const r = db.redeemActivationCode(userId, badCode);
      expect(r.ok).toBe(false);
    }
  });

  it("generates high-entropy 64-bit random codes, redeems strictly once atomically, and enforces redeem rate limits", async () => {
    const [minted] = db.createRedemptionCodes({
      codeType: "credits",
      creditsAmount: 50,
      count: 1,
      note: "v6.3 security test",
    });
    expect(minted.code).toMatch(/^GP-CRD-[A-F0-9]{4}-[A-F0-9]{4}-[A-F0-9]{4}-[A-F0-9]{4}$/);

    const startBal = db.findUserById(userId)!.creditsBalance;
    const first = db.redeemActivationCode(userId, minted.code);
    expect(first.ok).toBe(true);
    expect(db.findUserById(userId)!.creditsBalance).toBe(startBal + 50);

    // Repeat redemption must always fail without adding extra credits
    const second = db.redeemActivationCode(userId, minted.code);
    expect(second.ok).toBe(false);
    expect(db.findUserById(userId)!.creditsBalance).toBe(startBal + 50);

    // Demo account rejected at HTTP endpoint
    const demoUser = db.findUserByEmail("demo@geopulse.ai")!;
    const demoRes = await redeemRoute.POST(
      new NextRequest("https://geo.workagentpro.com/api/billing/redeem", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-api-key": demoUser.apiKey },
        body: JSON.stringify({ code: minted.code }),
      })
    );
    expect([401, 403]).toContain(demoRes.status);

    // Brute-force attempts hit strict 5/10min per-user rate limit
    for (let i = 0; i < 5; i++) {
      const res = await redeemRoute.POST(
        new NextRequest("https://geo.workagentpro.com/api/billing/redeem", {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-api-key": userKey },
          body: JSON.stringify({ code: `GP-CRD-0000-0000-0000-000${i}` }),
        })
      );
      expect(res.status).toBe(400);
    }
    const throttled = await redeemRoute.POST(
      new NextRequest("https://geo.workagentpro.com/api/billing/redeem", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-api-key": userKey },
        body: JSON.stringify({ code: "GP-CRD-0000-0000-0000-9999" }),
      })
    );
    expect(throttled.status).toBe(429);
  });

  it("restricts /api/admin/analytics strictly to admins and aggregates traffic, crawler coverage, and Stripe revenue", async () => {
    const denied = await analyticsRoute.GET(
      new NextRequest("https://geo.workagentpro.com/api/admin/analytics?days=14", {
        headers: { "x-api-key": userKey },
      })
    );
    expect(denied.status).toBe(403);

    // Record real crawler hits across 2 distinct pages + 1 human article view
    telemetry.recordTelemetryEvent({
      eventType: "ai_crawler_hit",
      path: "/p/sample-article",
      userAgent: "GPTBot/1.0",
    });
    telemetry.recordTelemetryEvent({
      eventType: "ai_crawler_hit",
      path: "/check/openai.com",
      userAgent: "GPTBot/1.0",
    });
    telemetry.recordTelemetryEvent({
      eventType: "article_view",
      path: "/p/sample-article",
      userAgent: "Mozilla/5.0",
    });

    const allowed = await analyticsRoute.GET(
      new NextRequest("https://geo.workagentpro.com/api/admin/analytics?days=14", {
        headers: { "x-api-key": ownerKey },
      })
    );
    expect(allowed.status).toBe(200);
    const json = await allowed.json();
    expect(json.overview.aiCrawlerHits).toBeGreaterThanOrEqual(2);
    expect(json.overview.humanPageViews).toBeGreaterThanOrEqual(1);
    expect(json.indexing.programmaticCheckPages).toBeGreaterThanOrEqual(60);
    expect(json.indexing.totalSitemapUrls).toBeGreaterThanOrEqual(72);
    const gpt = json.indexing.crawlerCoverage.find((b: { botName: string }) => b.botName === "GPTBot");
    expect(gpt.hits).toBeGreaterThanOrEqual(2);
    expect(gpt.distinctPaths).toBeGreaterThanOrEqual(2);
    expect(json.dailySeries.length).toBe(14);
  });
});
