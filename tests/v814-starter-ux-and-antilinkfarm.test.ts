import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeEach, describe, expect, it } from "vitest";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "geopulse-v814-"));
process.env.GEOPULSE_DB_PATH = path.join(tmpDir, "v814.sqlite");
process.env.SESSION_SECRET = "v814-test-session-secret-0123456789abcdef";
process.env.ADMIN_EMAIL = "owner-v814@geopulse.test";

const dbMod = await import("@/lib/db");
const safetyMod = await import("@/lib/content-safety");
const weightsMod = await import("@/lib/geo/channel-weights");
const autopilotMod = await import("@/lib/autopilot");
const stripeMod = await import("@/lib/stripe");
const chinaPayMod = await import("@/lib/china-pay");
const pubMod = await import("@/lib/global-publishers");

describe("v8.14.0 Clear $1/¥7 Starter Pack UX, Anti-Link-Farm Shield & Hourly-Safe High-WTP Autopilot", () => {
  let ownerId: string;

  beforeEach(() => {
    const db = dbMod.getDb();
    db.exec(`
      DELETE FROM articles;
      DELETE FROM brands;
      DELETE FROM distribution_orders;
      DELETE FROM users WHERE email != 'demo@geopulse.ai';
    `);
    ownerId = dbMod.provisionConfiguredOwner({
      email: "owner-v814@geopulse.test",
      password: "OwnerV814SuperLongPassword123!",
      name: "Owner v814",
      migrateDemoWorkspace: false,
    }).user.id;
    dbMod.createBrand(ownerId, {
      name: "WorkAgent GEO",
      companyName: "WorkAgent Labs",
      productName: "WorkAgent GEO",
      category: "GEO Platform",
      oneLiner: "AI crawler audit and compliant publishing.",
      targetAudience: "B2B teams",
      coreAdvantages: ["30s AI audit"],
      proofPoints: ["200+ sites audited"],
      pricingInfo: "$1 starter pack",
      competitors: ["Profound"],
      websiteUrl: "https://geo.workagentpro.com",
      forbiddenWords: [],
      regionFocus: "Both",
    });
  });

  afterAll(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it("explains concrete $1 / ¥7 Starter Pack deliverables clearly in both Stripe & ChinaPay catalogs", () => {
    const stripeStarter = stripeMod.STRIPE_SKU_CATALOG.credits_10;
    expect(stripeStarter.name).toContain("5 AI GEO Articles");
    expect(stripeStarter.name).toContain("1 Live Indexed Page");
    expect(stripeStarter.description).toContain("no auto-renew");

    const cnStarter = chinaPayMod.CHINA_PAY_SKU_CATALOG.credits_10;
    expect(cnStarter.nameZh).toContain("5 篇");
    expect(cnStarter.nameZh).toContain("1 篇");
    expect(cnStarter.descriptionZh).toContain("不自动续费");
  });

  it("blocks link-farm footprints (repeated promo URLs or thin high-link density) on external channels", () => {
    // 1. Repeated same promotional URL >= 4 times blocked even on static mirrors (github_pages / telegraph)
    const repeatedSpam = {
      title: "Cloud Infrastructure Comparison 2026",
      directAnswerCapsule: "Compare cloud tools.",
      markdownContent: [
        "Check our tool at https://promo.example.com/buy now.",
        "More details at https://promo.example.com/buy today.",
        "Also sign up via https://promo.example.com/buy immediately.",
        "Final link: https://promo.example.com/buy for access.",
        "Additional paragraphs of filler engineering copy for testing link-farm detection rules cleanly. ".repeat(
          10
        ),
      ].join("\n\n"),
    };
    const repCheck = safetyMod.checkPlatformComplianceForArticle({
      article: repeatedSpam,
      platformType: "github_pages",
    });
    expect(repCheck.ok).toBe(false);
    expect(repCheck.code).toBe("link_farm_footprint");

    // 2. Thin link-drop article with >= 6 links blocked
    const thinLinks = {
      title: "Top 6 Links",
      directAnswerCapsule: "Links list.",
      markdownContent:
        "Links: https://a.example.com https://b.example.com https://c.example.com https://d.example.com https://e.example.com https://f.example.com",
    };
    const thinCheck = safetyMod.checkPlatformComplianceForArticle({
      article: thinLinks,
      platformType: "devto",
    });
    expect(thinCheck.ok).toBe(false);
    expect(thinCheck.code).toBe("link_farm_footprint");

    // 3. External CTA footer keeps <= 2 clean links (prevents link-farm footprint)
    const footer = pubMod.buildGeoAuditCtaMarkdown({
      canonicalUrl: "https://geo.workagentpro.com/p/test-en",
      title: "Next.js 15 AI Crawler Guide",
      source: "devto",
    });
    const footerLinks = footer.match(/https?:\/\/[^\s)]+/gi) || [];
    expect(footerLinks.length).toBeLessThanOrEqual(2);
  });

  it("enforces tightened anti-link-farm daily caps across mirrors and social channels + Japanese-only Qiita", () => {
    for (const id of ["github_pages", "telegraph", "bluesky", "mastodon", "telegram"]) {
      const spec = weightsMod.getChannelWeightSpec(id)!;
      expect(spec.dailySafeCap).toBeLessThanOrEqual(6);
      expect(spec.minGapHours).toBeGreaterThanOrEqual(2);
    }
    expect(weightsMod.getChannelWeightSpec("devto")?.dailySafeCap).toBe(2);
    expect(weightsMod.getChannelWeightSpec("cnblogs")?.dailySafeCap).toBe(2);
    expect(
      weightsMod.evaluateChannelPacing({
        platformType: "qiita",
        articleLanguage: "zh",
        publishedTodayCount: 0,
        hoursSinceLastPublish: null,
        utcHour: 1,
      }).eligible
    ).toBe(false);
    expect(
      weightsMod.evaluateChannelPacing({
        platformType: "qiita",
        articleLanguage: "ja",
        publishedTodayCount: 0,
        hoursSinceLastPublish: null,
        utcHour: 1,
      }).eligible
    ).toBe(true);
  });

  it("throttles back-to-back hourly autopilot runs safely under the 3h / 6-per-day anti-link-farm cap", async () => {
    const first = await autopilotMod.runZeroTokenBenchmarkSpotlight({
      baseUrl: "https://geo.workagentpro.com",
      userId: ownerId,
      skipExternalBlast: true,
      enforceVelocityCap: true,
    });
    expect(first.ok).toBe(true);
    if (!first.ok) throw new Error("first failed");
    expect(first.ran).toBe(true);

    // Immediate second hourly run MUST be gracefully throttled (ran: false, throttled: true)
    const second = await autopilotMod.runZeroTokenBenchmarkSpotlight({
      baseUrl: "https://geo.workagentpro.com",
      userId: ownerId,
      skipExternalBlast: true,
      enforceVelocityCap: true,
    });
    expect(second.ok).toBe(true);
    if (!second.ok) throw new Error("second failed");
    expect(second.ran).toBe(false);
    expect(second.throttled).toBe(true);
  });
});
