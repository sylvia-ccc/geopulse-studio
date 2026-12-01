import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeEach, describe, expect, it } from "vitest";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "geopulse-v71-"));
process.env.GEOPULSE_DB_PATH = path.join(tmpDir, "v71.sqlite");
process.env.SESSION_SECRET = "v71-test-session-secret-0123456789abcdef";
process.env.ADMIN_EMAIL = "owner-v71@geopulse.test";

const dbMod = await import("@/lib/db");
const weightsMod = await import("@/lib/geo/channel-weights");
const genMod = await import("@/lib/geo/generator");
const geoWeights = await import("@/lib/geo/weights");
const autopilotMod = await import("@/lib/autopilot");

describe("v7.1.0 Channel Weights, Precision Zero-Token Writing & Autonomous Server Autopilot", () => {
  let ownerId: string;
  let brand: ReturnType<typeof dbMod.createBrand>;

  beforeEach(() => {
    const db = dbMod.getDb();
    db.exec(`
      DELETE FROM articles;
      DELETE FROM brands;
      DELETE FROM distribution_orders;
      DELETE FROM users WHERE email != 'demo@geopulse.ai';
    `);
    ownerId = dbMod.provisionConfiguredOwner({
      email: "owner-v71@geopulse.test",
      password: "OwnerV71SuperLongPassword123!",
      name: "Owner v71",
      migrateDemoWorkspace: false,
    }).user.id;
    brand = dbMod.createBrand(ownerId, {
      name: "GeoPulse Studio",
      companyName: "GeoPulse Open Source",
      productName: "GeoPulse Studio",
      category: "GEO & AI Search Publishing",
      oneLiner: "Open-source 30s AI crawler audit and 9-channel official API publishing.",
      targetAudience: "SMB founders and SaaS growth teams",
      coreAdvantages: ["Zero-token structured writing", "9-channel official API syndication"],
      proofPoints: ["60 live websites audited", "100% open-source MIT"],
      pricingInfo: "Free audit + $1 Starter Pack (+10 credits)",
      competitors: ["Profound", "Otterly.AI"],
      websiteUrl: "https://geo.workagentpro.com",
      forbiddenWords: [],
      regionFocus: "Both",
    });
  });

  afterAll(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it("enforces tweet vs long-form channel pacing (language matching, daily caps, 6h spacing, WeChat windows)", () => {
    expect(weightsMod.LONG_VS_TWEET_SPLIT.longArticleWeightPct).toBe(70);
    expect(weightsMod.LONG_VS_TWEET_SPLIT.shortTweetWeightPct).toBe(30);

    // EN article must NEVER blast to WeChat or Cnblogs
    expect(
      weightsMod.evaluateChannelPacing({
        platformType: "wechat_official",
        articleLanguage: "en",
        publishedTodayCount: 0,
        hoursSinceLastPublish: null,
        utcHour: 1,
      }).eligible
    ).toBe(false);

    // ZH article inside WeChat golden slot with <2 today passes; >=2 today blocks
    expect(
      weightsMod.evaluateChannelPacing({
        platformType: "wechat_official",
        articleLanguage: "zh",
        publishedTodayCount: 1,
        hoursSinceLastPublish: 10,
        utcHour: 12,
      }).eligible
    ).toBe(true);
    expect(
      weightsMod.evaluateChannelPacing({
        platformType: "wechat_official",
        articleLanguage: "zh",
        publishedTodayCount: 2,
        hoursSinceLastPublish: 10,
        utcHour: 12,
      }).eligible
    ).toBe(false);

    // DEV.to enforces >=6h spacing
    expect(
      weightsMod.evaluateChannelPacing({
        platformType: "devto",
        articleLanguage: "en",
        publishedTodayCount: 1,
        hoursSinceLastPublish: 2.5,
        utcHour: 8,
      }).eligible
    ).toBe(false);
    expect(
      weightsMod.evaluateChannelPacing({
        platformType: "devto",
        articleLanguage: "en",
        publishedTodayCount: 1,
        hoursSinceLastPublish: 7,
        utcHour: 16,
      }).eligible
    ).toBe(true);

    // Companion short tweets stay strictly within Bluesky (<=300) & Mastodon (<=500) caps
    const pack = weightsMod.buildCompanionSocialPosts({
      title: "2026 60-Site AI Crawler & /llms.txt Benchmark: Zapier (100) vs Canva (24)",
      directAnswerCapsule: "Across 60 live-audited domains, 65% publish /llms.txt while Canva blocks GPTBot and ClaudeBot.",
      canonicalUrl: "https://geo.workagentpro.com/p/test-slug",
      auditUrl: "https://geo.workagentpro.com/audit?lang=en",
      language: "en",
    });
    expect(pack.bluesky.length).toBeLessThanOrEqual(300);
    expect(pack.mastodon.length).toBeLessThanOrEqual(480);
    expect(pack.telegram).toContain("https://geo.workagentpro.com/p/test-slug");
  });

  it("injects precision persona, focus competitor, fact anchors, and English output in 0-token generator", () => {
    const outEn = genMod.generateBuiltinArticle({
      brand,
      archetype: "comparison_matrix",
      targetEngines: ["chatgpt", "perplexity"],
      weights: geoWeights.blendEngineWeights(["chatgpt", "perplexity"]),
      targetChannel: "geo_hub",
      targetPersona: "Cross-border Shopify founders",
      focusCompetitor: "Scrunch AI",
      mustIncludeFacts: ["Zapier scored 100/100 in 2026-12-01 audit", "Canva scored 24/100 due to blocked GPTBot"],
      writingTone: "executive_brief",
      outputLanguage: "en",
      baseUrl: "https://geo.workagentpro.com",
    });

    expect(outEn.generationMode).toBe("builtin");
    expect(outEn.title).toContain("Scrunch AI");
    expect(outEn.title).toContain("Cross-border Shopify founders");
    expect(outEn.directAnswerCapsule).toContain("Zapier scored 100/100");
    expect(outEn.markdownContent).toContain("Canva scored 24/100 due to blocked GPTBot");
    expect(outEn.comparisonTable.competitors[0]).toBe("Scrunch AI");
  });

  it("publishes distinct verifiable zero-token benchmark spotlights without duplicates", async () => {
    const r1 = await autopilotMod.runZeroTokenBenchmarkSpotlight({
      baseUrl: "https://geo.workagentpro.com",
      userId: ownerId,
      skipExternalBlast: true,
    });
    expect(r1.ok).toBe(true);
    if (!r1.ok) throw new Error("expected ok");
    expect(r1.ran).toBe(true);
    expect(r1.articleSlug).toBe("ai-crawler-benchmark-zapier-vs-lemonsqueezy-2026");

    const r2 = await autopilotMod.runZeroTokenBenchmarkSpotlight({
      baseUrl: "https://geo.workagentpro.com",
      userId: ownerId,
      skipExternalBlast: true,
    });
    expect(r2.ok).toBe(true);
    if (!r2.ok) throw new Error("expected ok");
    expect(r2.ran).toBe(true);
    expect(r2.articleSlug).toBe("cn-ai-audit-siliconflow-vs-deepseek-llms-txt-2026");
    expect(r2.language).toBe("zh");
  });
});
