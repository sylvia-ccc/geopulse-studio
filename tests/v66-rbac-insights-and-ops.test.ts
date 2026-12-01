import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { NextRequest } from "next/server";
import { afterAll, beforeEach, describe, expect, it } from "vitest";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "geopulse-v66-"));
process.env.GEOPULSE_DB_PATH = path.join(tmpDir, "v66.sqlite");
process.env.SESSION_SECRET = "v66-test-session-secret-0123456789abcdef";
process.env.ADMIN_EMAIL = "superadmin@geopulse.test";

const dbMod = await import("@/lib/db");
const mktMod = await import("@/lib/marketplace");
const telemetryMod = await import("@/lib/telemetry");
const teamRoute = await import("@/app/api/admin/team/route");
const analyticsRoute = await import("@/app/api/admin/analytics/route");
const ordersRoute = await import("@/app/api/admin/orders/route");
const overviewRoute = await import("@/app/api/admin/overview/route");
const accountsRoute = await import("@/app/api/admin/platform-accounts/route");
const stripeConfigRoute = await import("@/app/api/billing/stripe/config/route");
const autopilotRoute = await import("@/app/api/cron/autopilot/route");
const { buildGeoJsonLd } = await import("@/lib/geo/schema");
const { auditGeoContent } = await import("@/lib/geo/scorer");
const { blendEngineWeights } = await import("@/lib/geo/weights");

describe("v6.6 multi-admin RBAC, admin free-ops, and actionable content growth intelligence", () => {
  let superAdmin: ReturnType<typeof dbMod.provisionConfiguredOwner>["user"];

  beforeEach(() => {
    const db = dbMod.getDb();
    db.exec(`
      DELETE FROM growth_topics;
      DELETE FROM distribution_orders;
      DELETE FROM credit_transactions;
      DELETE FROM telemetry_events;
      DELETE FROM articles;
      DELETE FROM brands;
      DELETE FROM users WHERE email != 'demo@geopulse.ai';
    `);
    const provisioned = dbMod.provisionConfiguredOwner({
      email: "superadmin@geopulse.test",
      password: "SuperAdminVeryLongPassword123!",
      name: "Root Super Admin",
      migrateDemoWorkspace: false,
    });
    superAdmin = provisioned.user;
  });

  afterAll(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it("lets Super Admin delegate scoped permissions, enforces 403 on unauthorized modules, and supports clean revocation", async () => {
    expect(superAdmin.isSuperAdmin).toBe(true);
    expect(superAdmin.adminPermissions).toContain("team_manage");

    // 1. Super Admin creates a collaborator admin with ONLY analytics + orders
    const createRes = await teamRoute.POST(
      new NextRequest("https://geo.workagentpro.com/api/admin/team", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-api-key": superAdmin.apiKey,
        },
        body: JSON.stringify({
          email: "ops-helper@geopulse.test",
          name: "Ops Helper",
          password: "HelperPassword2026!",
          permissions: ["analytics", "orders"],
        }),
      })
    );
    expect(createRes.status).toBe(201);
    const createdJson = await createRes.json();
    expect(createdJson.created).toBe(true);
    expect(createdJson.member.isSuperAdmin).toBe(false);
    expect(createdJson.member.adminPermissions).toEqual(["analytics", "orders"]);

    const helper = dbMod.findUserByEmail("ops-helper@geopulse.test")!;
    expect(helper.role).toBe("admin");
    expect(helper.isSuperAdmin).toBe(false);

    // 2. Helper CAN access analytics & orders
    const okAnalytics = await analyticsRoute.GET(
      new NextRequest("https://geo.workagentpro.com/api/admin/analytics?days=14", {
        headers: { "x-api-key": helper.apiKey },
      })
    );
    expect(okAnalytics.status).toBe(200);

    const okOrders = await ordersRoute.GET(
      new NextRequest("https://geo.workagentpro.com/api/admin/orders", {
        headers: { "x-api-key": helper.apiKey },
      })
    );
    expect(okOrders.status).toBe(200);

    // 3. Helper is STRICTLY BLOCKED (403) from team, billing, Stripe config, platform accounts, and autopilot
    const blockedTeam = await teamRoute.GET(
      new NextRequest("https://geo.workagentpro.com/api/admin/team", {
        headers: { "x-api-key": helper.apiKey },
      })
    );
    expect(blockedTeam.status).toBe(403);

    const blockedStripe = await stripeConfigRoute.GET(
      new NextRequest("https://geo.workagentpro.com/api/billing/stripe/config", {
        headers: { "x-api-key": helper.apiKey },
      })
    );
    expect(blockedStripe.status).toBe(403);

    const blockedAccounts = await accountsRoute.GET(
      new NextRequest("https://geo.workagentpro.com/api/admin/platform-accounts", {
        headers: { "x-api-key": helper.apiKey },
      })
    );
    expect(blockedAccounts.status).toBe(403);

    const blockedOverview = await overviewRoute.POST(
      new NextRequest("https://geo.workagentpro.com/api/admin/overview", {
        method: "POST",
        headers: { "content-type": "application/json", "x-api-key": helper.apiKey },
        body: JSON.stringify({ codeType: "credits", creditsAmount: 50, count: 1 }),
      })
    );
    expect(blockedOverview.status).toBe(403);

    const blockedAutopilot = await autopilotRoute.GET(
      new NextRequest("https://geo.workagentpro.com/api/cron/autopilot", {
        headers: { "x-api-key": helper.apiKey },
      })
    );
    expect(blockedAutopilot.status).toBe(403);

    // 4. Super Admin updates helper permissions to include autopilot
    const patchRes = await teamRoute.PATCH(
      new NextRequest("https://geo.workagentpro.com/api/admin/team", {
        method: "PATCH",
        headers: { "content-type": "application/json", "x-api-key": superAdmin.apiKey },
        body: JSON.stringify({
          userId: helper.id,
          permissions: ["analytics", "autopilot"],
        }),
      })
    );
    expect(patchRes.status).toBe(200);

    const nowAllowedAutopilot = await autopilotRoute.GET(
      new NextRequest("https://geo.workagentpro.com/api/cron/autopilot", {
        headers: { "x-api-key": helper.apiKey },
      })
    );
    expect(nowAllowedAutopilot.status).toBe(200);

    // 5. Super Admin cannot self-revoke, and Demo user cannot be promoted
    const selfRevoke = await teamRoute.DELETE(
      new NextRequest(`https://geo.workagentpro.com/api/admin/team?userId=${superAdmin.id}`, {
        headers: { "x-api-key": superAdmin.apiKey },
      })
    );
    expect(selfRevoke.status).toBe(400);

    const demoPromote = await teamRoute.POST(
      new NextRequest("https://geo.workagentpro.com/api/admin/team", {
        method: "POST",
        headers: { "content-type": "application/json", "x-api-key": superAdmin.apiKey },
        body: JSON.stringify({
          email: "demo@geopulse.ai",
          permissions: ["analytics"],
        }),
      })
    );
    expect(demoPromote.status).toBe(400);

    // 6. Super Admin revokes helper -> immediately 403 on analytics
    const revokeRes = await teamRoute.DELETE(
      new NextRequest(`https://geo.workagentpro.com/api/admin/team?userId=${helper.id}`, {
        headers: { "x-api-key": superAdmin.apiKey },
      })
    );
    expect(revokeRes.status).toBe(200);

    const revokedAnalytics = await analyticsRoute.GET(
      new NextRequest("https://geo.workagentpro.com/api/admin/analytics?days=14", {
        headers: { "x-api-key": helper.apiKey },
      })
    );
    expect(revokedAnalytics.status).toBe(403);
  });

  it("waives credit deduction for admin free-ops while still charging normal users full credits", async () => {
    const regularUser = dbMod.createUser({
      email: "customer@example.com",
      password: "CustomerPassword123!",
      name: "Normal Customer",
    });

    const createPublishedSample = (ownerId: string, slug: string) => {
      const brand = dbMod.createBrand(ownerId, {
        name: "GeoPulse Studio",
        companyName: "GeoPulse Labs",
        productName: "GeoPulse Studio",
        category: "GEO Platform",
        oneLiner: "Open-source AI crawler audit and multi-channel GEO publishing platform.",
        targetAudience: "B2B SaaS teams",
        coreAdvantages: ["30s AI crawl audit", "9 official channel APIs"],
        proofPoints: ["182 automated tests passing"],
        pricingInfo: "$1 starter pack",
        competitors: ["Profound", "Peec AI"],
        websiteUrl: "https://geo.workagentpro.com",
        forbiddenWords: [],
        regionFocus: "Both",
      });
      const weights = blendEngineWeights(["chatgpt", "deepseek"]);
      const md =
        "## Why AI Crawlers Matter\n\nOver 60% of B2B websites block GPTBot or lack /llms.txt. This practical guide walks through verifiable robots.txt fixes and structured schema markup.\n\n| Engine | Bot | Status |\n| --- | --- | --- |\n| ChatGPT | GPTBot | Checked |\n| DeepSeek | DeepSeek | Checked |\n";
      const faqs = [{ question: "How fast is the audit?", answer: "30 seconds with zero signup." }];
      const jsonLd = buildGeoJsonLd({
        title: "Open Source GEO Tools vs Profound 2026",
        slug,
        summary: "Comparison guide",
        directAnswerCapsule: "Compare open-source GEO tools vs proprietary SaaS in 2026.",
        targetKeyword: "open source geo tools vs profound",
        faqs,
        publishedAt: new Date().toISOString(),
        brand,
        baseUrl: "https://geo.workagentpro.com",
      });
      const audit = auditGeoContent({
        title: "Open Source GEO Tools vs Profound 2026",
        slug,
        summary: "Comparison guide",
        targetKeyword: "open source geo tools vs profound",
        directAnswerCapsule: "Compare open-source GEO tools vs proprietary SaaS in 2026.",
        markdownContent: md,
        faqs,
        jsonLd,
        brand,
        weights,
      });
      return dbMod.createArticle(ownerId, {
        brandId: brand.id,
        title: "Open Source GEO Tools vs Profound 2026",
        slug,
        summary: "Comparison guide",
        archetype: "comparison_matrix",
        targetEngines: ["chatgpt", "deepseek"],
        customWeights: weights,
        targetChannel: "geo_hub",
        targetKeyword: "open source geo tools vs profound",
        directAnswerCapsule: "Compare open-source GEO tools vs proprietary SaaS in 2026.",
        markdownContent: md,
        faqs,
        comparisonTable: null,
        jsonLd,
        geoScore: audit.overallScore,
        engineScores: audit.engineScores,
        dimensionScores: audit.dimensionScores,
        status: "published",
        generationMode: "builtin",
        publishedAt: new Date().toISOString(),
      });
    };

    const adminArticle = createPublishedSample(superAdmin.id, "admin-free-ops-test");
    const customerArticle = createPublishedSample(regularUser.id, "customer-paid-ops-test");
    const geoAcc = mktMod.getPlatformAccountWithSecret("pac_geo_hub_official")!;

    const adminStart = dbMod.findUserById(superAdmin.id)!.creditsBalance;
    const adminOrder = await mktMod.submitDistributionOrder({
      userId: superAdmin.id,
      article: adminArticle,
      account: geoAcc,
      baseUrl: "https://geo.workagentpro.com",
      adminFreeOps: true,
    });
    expect(adminOrder.ok).toBe(true);
    if (adminOrder.ok) {
      expect(adminOrder.balanceAfter).toBe(adminStart);
      expect(adminOrder.order.creditsCharged).toBe(0);
    }

    // Even if adminFreeOps is passed for a regular user, credits MUST still be charged!
    mktMod.adjustUserCredits({ userId: regularUser.id, delta: 20, reason: "test topup for distribution charge" });
    const custStart = dbMod.findUserById(regularUser.id)!.creditsBalance;
    const custOrder = await mktMod.submitDistributionOrder({
      userId: regularUser.id,
      article: customerArticle,
      account: geoAcc,
      baseUrl: "https://geo.workagentpro.com",
      adminFreeOps: true,
    });
    expect(custOrder.ok).toBe(true);
    if (custOrder.ok) {
      expect(custOrder.balanceAfter).toBe(custStart - geoAcc.creditCost);
      expect(custOrder.order.creditsCharged).toBe(geoAcc.creditCost);
    }
  });

  it("surfaces winning articles, topic clusters, funnel, audited domains, and 1-click follow-up topic queueing", async () => {
    const brand = dbMod.createBrand(superAdmin.id, {
      name: "GeoPulse Studio",
      companyName: "GeoPulse Labs",
      productName: "GeoPulse Studio",
      category: "GEO Platform",
      oneLiner: "Open-source GEO audit & automated distribution.",
      targetAudience: "B2B SaaS",
      coreAdvantages: ["30s AI crawl audit"],
      proofPoints: ["Real crawler logs"],
      pricingInfo: "$1 starter",
      competitors: ["Profound"],
      websiteUrl: "https://geo.workagentpro.com",
      forbiddenWords: [],
      regionFocus: "Both",
    });
    const weights = blendEngineWeights(["chatgpt", "deepseek"]);
    const art = dbMod.createArticle(superAdmin.id, {
      brandId: brand.id,
      title: "Open-Source GEO Tools vs Profound & Peec AI (2026)",
      slug: "open-source-geo-vs-profound-2026",
      summary: "Comparison",
      archetype: "comparison_matrix",
      targetEngines: ["chatgpt", "deepseek"],
      customWeights: weights,
      targetChannel: "geo_hub",
      targetKeyword: "open source geo vs profound",
      directAnswerCapsule: "Compare GEO tools.",
      markdownContent: "## Comparison\n\nClear comparison content.",
      faqs: [],
      comparisonTable: null,
      jsonLd: "{}",
      geoScore: 89,
      engineScores: { doubao: 88, deepseek: 89, chatgpt: 90, perplexity: 88, gemini: 87 },
      dimensionScores: {
        directAnswer: 90,
        entityClarity: 90,
        structuredBlocks: 88,
        verifiableFacts: 88,
        faqCoverage: 85,
        neutralAuthority: 90,
        machineSchema: 90,
        channelFit: 88,
      },
      status: "published",
      generationMode: "builtin",
      publishedAt: new Date().toISOString(),
    });

    // Record real human views, crawler hits, and a real external site audit
    for (let i = 0; i < 4; i++) {
      telemetryMod.recordTelemetryEvent({
        eventType: "article_view",
        path: `/p/${art.slug}`,
        userAgent: "Mozilla/5.0",
        attribution: { source: "wechat", medium: "article_footer", campaign: "30s_ai_audit", referrerHost: "mp.weixin.qq.com" },
      });
    }
    telemetryMod.recordTelemetryEvent({
      eventType: "ai_crawler_hit",
      path: `/p/${art.slug}`,
      userAgent: "GPTBot/1.0",
    });
    telemetryMod.recordTelemetryEvent({
      eventType: "public_audit",
      path: "/audit",
      userAgent: "Mozilla/5.0",
      attribution: { source: "homepage_hero", medium: "instant_input", campaign: "30s_ai_audit", referrerHost: "" },
      meta: "site:https://acme-saas.io (62/100 · zh)",
    });

    const analyticsRes = await analyticsRoute.GET(
      new NextRequest("https://geo.workagentpro.com/api/admin/analytics?days=30", {
        headers: { "x-api-key": superAdmin.apiKey },
      })
    );
    expect(analyticsRes.status).toBe(200);
    const analytics = await analyticsRes.json();

    expect(analytics.funnel.stages).toHaveLength(5);
    expect(analytics.winningArticles.length).toBeGreaterThanOrEqual(1);
    expect(analytics.winningArticles[0].slug).toBe(art.slug);
    expect(analytics.winningArticles[0].humanViews).toBe(4);
    expect(analytics.winningArticles[0].topicClusterId).toBe("competitor_alternatives");
    expect(analytics.topicClusters[0].id).toBe("competitor_alternatives");
    expect(analytics.recentAuditedSites[0].domain).toBe("acme-saas.io");
    expect(analytics.recentAuditedSites[0].score).toBe(62);
    expect(analytics.channelRoi.some((c: { channel: string }) => c.channel === "微信公众号")).toBe(true);

    // 1-click queue follow-up topic WITHOUT passing brandId explicitly!
    const followUp = analytics.winningArticles[0].suggestedFollowUp;
    const queueRes = await autopilotRoute.POST(
      new NextRequest("https://geo.workagentpro.com/api/cron/autopilot", {
        method: "POST",
        headers: { "content-type": "application/json", "x-api-key": superAdmin.apiKey },
        body: JSON.stringify({
          action: "add_topic",
          titleHint: followUp.titleHint,
          keyword: followUp.keyword,
          language: followUp.language,
          archetype: followUp.archetype,
        }),
      })
    );
    expect(queueRes.status).toBe(201);
    const queuedJson = await queueRes.json();
    expect(queuedJson.topic.status).toBe("queued");
    expect(queuedJson.topic.titleHint).toBe(followUp.titleHint);
  });
});
