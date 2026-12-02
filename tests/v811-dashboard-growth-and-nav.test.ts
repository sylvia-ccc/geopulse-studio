import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { NextRequest } from "next/server";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import type { SiteGeoAuditResult } from "@/lib/geo/site-auditor";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "geopulse-v811-"));
process.env.GEOPULSE_DB_PATH = path.join(tmpDir, "v811.sqlite");
process.env.SESSION_SECRET = "v811-test-session-secret-0123456789abcdef";

const dbMod = await import("@/lib/db");
const auditHistMod = await import("@/lib/site-audit-history");
const telemetryMod = await import("@/lib/telemetry");
const weightsMod = await import("@/lib/geo/weights");
const growthRoute = await import("@/app/api/dashboard/growth/route");

function makeAudit(score: number, hasLlmsTxt: boolean, auditedAt: string): SiteGeoAuditResult {
  return {
    targetUrl: "https://acme-factory.cn",
    origin: "https://acme-factory.cn",
    auditedAt,
    overallScore: score,
    grade: score >= 90 ? "S" : score >= 75 ? "A" : "D",
    httpStatus: 200,
    ttfbMs: 220,
    checks: {
      hasRobotsTxt: true,
      hasLlmsTxt,
      hasLlmsFullTxt: false,
      hasSitemapXml: true,
      hasTitle: true,
      hasMetaDescription: true,
      hasCanonical: true,
      hasJsonLd: hasLlmsTxt,
      jsonLdTypes: hasLlmsTxt ? ["Organization"] : [],
      isSsrRich: true,
      wordCount: 500,
      h1Count: 1,
      h2Count: 4,
      tableCount: 1,
    },
    botPermissions: [
      { bot: "OAI-SearchBot", engine: "ChatGPT Search", allowed: true, rule: "Allow: /" },
      { bot: "GPTBot", engine: "OpenAI", allowed: hasLlmsTxt, rule: hasLlmsTxt ? "Allow: /" : "Disallow: /" },
    ],
    extractedMeta: { title: "Acme", description: "Factory", h1: "Acme", llmsPreview: "" },
    recommendations: [],
  };
}

describe("v8.11.0 Visual Growth Dashboard API (/api/dashboard/growth)", () => {
  let userApiKey = "";
  let userId = "";

  beforeEach(() => {
    const db = dbMod.getDb();
    db.exec(`
      DELETE FROM site_audit_snapshots;
      DELETE FROM telemetry_events;
      DELETE FROM publish_logs;
      DELETE FROM articles;
      DELETE FROM brands;
      DELETE FROM users WHERE email != 'demo@geopulse.ai';
    `);
    const u = dbMod.createUser({
      email: "boss@acme-factory.cn",
      password: "Password123456!",
      name: "Boss Zhang",
      plan: "pro",
    });
    userApiKey = u.apiKey;
    userId = u.id;
  });

  afterAll(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it("rejects unauthenticated requests with 401", async () => {
    const res = await growthRoute.GET(
      new NextRequest("https://geo.workagentpro.com/api/dashboard/growth")
    );
    expect(res.status).toBe(401);
  });

  it("returns before/after audit lift, newly fixed items, real crawler breakdown, and per-article indexing status", async () => {
    // Save 2 audit snapshots (before: 38 -> after: 94)
    auditHistMod.saveSiteAuditSnapshot(
      userId,
      makeAudit(38, false, new Date(Date.now() - 86400_000).toISOString())
    );
    auditHistMod.saveSiteAuditSnapshot(
      userId,
      makeAudit(94, true, new Date().toISOString())
    );

    // Create brand & 2 articles (1 published & crawled, 1 draft)
    const brand = dbMod.createBrand(userId, {
      name: "Acme Factory",
      companyName: "Acme Factory",
      productName: "Controller",
      category: "Manufacturing",
      oneLiner: "Industrial controller manufacturer",
      targetAudience: "B2B buyers",
      coreAdvantages: ["Fast shipping"],
      proofPoints: ["ISO9001"],
      pricingInfo: "Quote",
      competitors: [],
      websiteUrl: "https://acme-factory.cn",
      forbiddenWords: [],
      regionFocus: "CN",
    });

    const w = weightsMod.blendEngineWeights(["doubao", "deepseek"]);
    const pubArt = dbMod.createArticle(userId, {
      brandId: brand.id,
      title: "2026 工业控制器选型指南",
      slug: "acme-controller-guide-2026",
      summary: "选型指南",
      archetype: "category_guide",
      targetEngines: ["doubao", "deepseek"],
      customWeights: w,
      targetChannel: "geo_hub",
      targetKeyword: "工业控制器",
      directAnswerCapsule: "工业控制器选型看协议与稳定性。",
      markdownContent: "## 选型标准",
      faqs: [],
      comparisonTable: null,
      jsonLd: "{}",
      geoScore: 92,
      engineScores: { doubao: 92, deepseek: 91, chatgpt: 90, perplexity: 89, gemini: 88 },
      dimensionScores: w,
      status: "published",
      generationMode: "builtin",
      publishedAt: new Date().toISOString(),
    });

    dbMod.createPublishLog(userId, {
      articleId: pubArt.id,
      channelType: "geo_hub",
      channelName: "公开 GEO 专栏",
      status: "success",
      httpStatus: 200,
      externalUrl: `/p/${pubArt.slug}`,
      message: "Published",
    });

    // Record real AI crawler hits + human article view on the published article
    telemetryMod.recordTelemetryEvent({
      eventType: "article_view",
      path: `/p/${pubArt.slug}`,
      userAgent: "Mozilla/5.0 (compatible; OAI-SearchBot/1.0)",
    });
    telemetryMod.recordTelemetryEvent({
      eventType: "article_view",
      path: `/p/${pubArt.slug}`,
      userAgent: "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)",
    });
    telemetryMod.recordTelemetryEvent({
      eventType: "article_view",
      path: `/p/${pubArt.slug}`,
      userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)",
    });

    const res = await growthRoute.GET(
      new NextRequest("https://geo.workagentpro.com/api/dashboard/growth", {
        headers: { "x-api-key": userApiKey },
      })
    );
    expect(res.status).toBe(200);
    const json = await res.json();

    expect(json.auditProgression.primaryDomain).toBe("acme-factory.cn");
    expect(json.auditProgression.firstScore).toBe(38);
    expect(json.auditProgression.latestScore).toBe(94);
    expect(json.auditProgression.delta).toBe(56);
    expect(json.auditProgression.newlyFixed).toContain("/llms.txt");
    expect(json.auditProgression.newlyFixed).toContain("JSON-LD Schema");
    expect(json.auditProgression.newlyFixed).toContain("Unblocked GPTBot");

    expect(json.crawlerStats.totalCrawlerHits30d).toBe(2);
    expect(json.crawlerStats.totalHumanViews30d).toBe(1);
    expect(json.crawlerStats.crawledArticlesCount).toBe(1);
    expect(json.crawlerStats.dailyTrend14d).toHaveLength(14);
    expect(json.crawlerStats.botBreakdown.map((b: { botName: string }) => b.botName)).toEqual(
      expect.arrayContaining(["OAI-SearchBot", "Googlebot"])
    );

    expect(json.articleIndexing[0].slug).toBe(pubArt.slug);
    expect(json.articleIndexing[0].indexedStatus).toBe("crawled");
    expect(json.articleIndexing[0].crawlerHits).toBe(2);
  });
});
