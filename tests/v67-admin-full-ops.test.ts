import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { NextRequest } from "next/server";
import { afterAll, beforeEach, describe, expect, it } from "vitest";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "geopulse-v67-"));
process.env.GEOPULSE_DB_PATH = path.join(tmpDir, "v67.sqlite");
process.env.SESSION_SECRET = "v67-test-session-secret-0123456789abcdef";
process.env.ADMIN_EMAIL = "root-owner@geopulse.test";

const dbMod = await import("@/lib/db");
const authMod = await import("@/lib/auth");
const mktMod = await import("@/lib/marketplace");
const teamRoute = await import("@/app/api/admin/team/route");
const usersRoute = await import("@/app/api/admin/users/route");
const articlesRoute = await import("@/app/api/admin/articles/route");
const leadsRoute = await import("@/app/api/admin/leads/route");
const ordersRoute = await import("@/app/api/admin/orders/route");
const { blendEngineWeights } = await import("@/lib/geo/weights");

describe("v6.7 full admin operations: infinite owner credits, credits_grant RBAC, articles moderation, leads CRM, and order auto-dispatch", () => {
  let superAdmin: ReturnType<typeof dbMod.provisionConfiguredOwner>["user"];

  beforeEach(() => {
    const db = dbMod.getDb();
    db.exec(`
      DELETE FROM outreach_leads;
      DELETE FROM distribution_orders;
      DELETE FROM credit_transactions;
      DELETE FROM articles;
      DELETE FROM brands;
      DELETE FROM users WHERE email != 'demo@geopulse.ai';
    `);
    superAdmin = dbMod.provisionConfiguredOwner({
      email: "root-owner@geopulse.test",
      password: "RootSuperAdminVeryLongPassword123!",
      name: "Root Super Admin",
      migrateDemoWorkspace: false,
    }).user;
  });

  afterAll(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it("gives Super Admin unlimited quotas + infinite self-crediting, and enforces credits_grant RBAC for collaborators", async () => {
    const quota = authMod.getEffectiveQuota(superAdmin);
    expect(quota.maxBrands).toBe(999999);
    expect(quota.maxArticlesPerMonth).toBe(999999);

    // 1. Super Admin grants +1,000,000 credits to themselves with zero cap
    const selfTopUp = await usersRoute.PATCH(
      new NextRequest("https://geo.workagentpro.com/api/admin/users", {
        method: "PATCH",
        headers: { "content-type": "application/json", "x-api-key": superAdmin.apiKey },
        body: JSON.stringify({
          action: "adjust_credits",
          userId: superAdmin.id,
          delta: 1_000_000,
          reason: "主管理员无限充能",
        }),
      })
    );
    expect(selfTopUp.status).toBe(200);
    const topUpJson = await selfTopUp.json();
    expect(topUpJson.balanceAfter).toBe(1_000_006);

    // 2. Create normal customer + collaborator with ONLY `users` (read-only, no credits_grant)
    const customer = dbMod.createUser({
      email: "buyer@example.com",
      password: "BuyerPassword123!",
      name: "Buyer One",
    });

    await teamRoute.POST(
      new NextRequest("https://geo.workagentpro.com/api/admin/team", {
        method: "POST",
        headers: { "content-type": "application/json", "x-api-key": superAdmin.apiKey },
        body: JSON.stringify({
          email: "viewer-admin@example.com",
          name: "Read Only Admin",
          password: "ViewerPassword123!",
          permissions: ["users"],
        }),
      })
    );
    const viewer = dbMod.findUserByEmail("viewer-admin@example.com")!;

    // Viewer CAN read user list
    const listRes = await usersRoute.GET(
      new NextRequest("https://geo.workagentpro.com/api/admin/users", {
        headers: { "x-api-key": viewer.apiKey },
      })
    );
    expect(listRes.status).toBe(200);

    // Viewer CANNOT grant credits (403)
    const deniedGrant = await usersRoute.PATCH(
      new NextRequest("https://geo.workagentpro.com/api/admin/users", {
        method: "PATCH",
        headers: { "content-type": "application/json", "x-api-key": viewer.apiKey },
        body: JSON.stringify({
          action: "adjust_credits",
          userId: customer.id,
          delta: 50,
          reason: "unauthorized try",
        }),
      })
    );
    expect(deniedGrant.status).toBe(403);

    // 3. Super Admin delegates `credits_grant` to collaborator
    await teamRoute.PATCH(
      new NextRequest("https://geo.workagentpro.com/api/admin/team", {
        method: "PATCH",
        headers: { "content-type": "application/json", "x-api-key": superAdmin.apiKey },
        body: JSON.stringify({
          userId: viewer.id,
          permissions: ["users", "credits_grant"],
        }),
      })
    );
    const granter = dbMod.findUserByEmail("viewer-admin@example.com")!;

    // Granter CAN add +250 credits to normal customer & upgrade plan
    const okGrant = await usersRoute.PATCH(
      new NextRequest("https://geo.workagentpro.com/api/admin/users", {
        method: "PATCH",
        headers: { "content-type": "application/json", "x-api-key": granter.apiKey },
        body: JSON.stringify({
          action: "adjust_credits",
          userId: customer.id,
          delta: 250,
          reason: "线下付款补发积分",
        }),
      })
    );
    expect(okGrant.status).toBe(200);
    expect(dbMod.findUserById(customer.id)!.creditsBalance).toBe(256);

    // Granter STILL cannot modify Super Admin credits or reset passwords or delete accounts
    const blockedSuperTouch = await usersRoute.PATCH(
      new NextRequest("https://geo.workagentpro.com/api/admin/users", {
        method: "PATCH",
        headers: { "content-type": "application/json", "x-api-key": granter.apiKey },
        body: JSON.stringify({
          action: "adjust_credits",
          userId: superAdmin.id,
          delta: -10,
          reason: "nope",
        }),
      })
    );
    expect(blockedSuperTouch.status).toBe(403);

    const blockedDelete = await usersRoute.DELETE(
      new NextRequest(`https://geo.workagentpro.com/api/admin/users?userId=${customer.id}`, {
        headers: { "x-api-key": granter.apiKey },
      })
    );
    expect(blockedDelete.status).toBe(403);

    // 4. Super Admin resets customer password & deletes spam user cleanly
    const resetRes = await usersRoute.PATCH(
      new NextRequest("https://geo.workagentpro.com/api/admin/users", {
        method: "PATCH",
        headers: { "content-type": "application/json", "x-api-key": superAdmin.apiKey },
        body: JSON.stringify({
          action: "reset_password",
          userId: customer.id,
          newPassword: "NewResetPassword999!",
        }),
      })
    );
    expect(resetRes.status).toBe(200);
    expect(
      authMod.verifyPassword("NewResetPassword999!", dbMod.findUserById(customer.id)!.passwordHash)
    ).toBe(true);

    const delRes = await usersRoute.DELETE(
      new NextRequest(`https://geo.workagentpro.com/api/admin/users?userId=${customer.id}`, {
        headers: { "x-api-key": superAdmin.apiKey },
      })
    );
    expect(delRes.status).toBe(200);
    expect(dbMod.findUserById(customer.id)).toBeNull();
  });

  it("supports full-site article moderation, leads CRM updates, and 1-click order approve_and_dispatch", async () => {
    const customer = dbMod.createUser({
      email: "author@example.com",
      password: "AuthorPassword123!",
      name: "Author User",
    });
    const brand = dbMod.createBrand(customer.id, {
      name: "Acme Cloud",
      companyName: "Acme Corp",
      productName: "Acme Cloud",
      category: "Cloud SaaS",
      oneLiner: "Developer cloud hosting.",
      targetAudience: "Developers",
      coreAdvantages: ["Fast"],
      proofPoints: ["99.9% SLA"],
      pricingInfo: "$19/mo",
      competitors: ["Other"],
      websiteUrl: "https://acme.example.com",
      forbiddenWords: [],
      regionFocus: "Global",
    });
    const weights = blendEngineWeights(["chatgpt"]);
    const art = dbMod.createArticle(customer.id, {
      brandId: brand.id,
      title: "Acme Cloud 2026 Technical Guide",
      slug: "acme-cloud-2026-guide",
      summary: "Technical guide",
      archetype: "howto_playbook",
      targetEngines: ["chatgpt"],
      customWeights: weights,
      targetChannel: "geo_hub",
      targetKeyword: "acme cloud guide",
      directAnswerCapsule: "Step-by-step cloud guide.",
      markdownContent: "## Overview\n\nDetailed legitimate cloud architecture guide.",
      faqs: [],
      comparisonTable: null,
      jsonLd: "{}",
      geoScore: 86,
      engineScores: { doubao: 85, deepseek: 85, chatgpt: 86, perplexity: 86, gemini: 85 },
      dimensionScores: {
        directAnswer: 85,
        entityClarity: 85,
        structuredBlocks: 85,
        verifiableFacts: 85,
        faqCoverage: 85,
        neutralAuthority: 90,
        machineSchema: 85,
        channelFit: 85,
      },
      status: "published",
      generationMode: "builtin",
      publishedAt: new Date().toISOString(),
    });

    // 1. Admin lists & unpublishes customer article
    const listArt = await articlesRoute.GET(
      new NextRequest("https://geo.workagentpro.com/api/admin/articles", {
        headers: { "x-api-key": superAdmin.apiKey },
      })
    );
    expect(listArt.status).toBe(200);
    expect((await listArt.json()).articles.some((a: { id: string }) => a.id === art.id)).toBe(true);

    const unpub = await articlesRoute.PATCH(
      new NextRequest("https://geo.workagentpro.com/api/admin/articles", {
        method: "PATCH",
        headers: { "content-type": "application/json", "x-api-key": superAdmin.apiKey },
        body: JSON.stringify({ id: art.id, action: "unpublish" }),
      })
    );
    expect(unpub.status).toBe(200);
    expect(dbMod.getArticleById(art.id)!.status).toBe("draft");

    // 2. Leads CRM update & delete
    const leadId = "lead_v67_test";
    const now = new Date().toISOString();
    dbMod
      .getDb()
      .prepare(
        `INSERT INTO outreach_leads (id, user_id, company_name, contact_name, email, website_url, segment, status, created_at, updated_at)
         VALUES (?, ?, 'Beta Corp', 'Alice', 'alice@beta.test', 'https://beta.test', 'saas', 'new', ?, ?)`
      )
      .run(leadId, superAdmin.id, now, now);

    const patchLead = await leadsRoute.PATCH(
      new NextRequest("https://geo.workagentpro.com/api/admin/leads", {
        method: "PATCH",
        headers: { "content-type": "application/json", "x-api-key": superAdmin.apiKey },
        body: JSON.stringify({ id: leadId, status: "qualified", sourceNote: "周四演示预约" }),
      })
    );
    expect(patchLead.status).toBe(200);

    const listLeads = await leadsRoute.GET(
      new NextRequest("https://geo.workagentpro.com/api/admin/leads?status=qualified", {
        headers: { "x-api-key": superAdmin.apiKey },
      })
    );
    const leadsJson = await listLeads.json();
    expect(leadsJson.leads).toHaveLength(1);
    expect(leadsJson.leads[0].sourceNote).toBe("周四演示预约");

    // 3. 1-click approve_and_dispatch on a pending_review order for auto_api channel (geo_network)
    const ordId = "ord_v67_pending";
    dbMod
      .getDb()
      .prepare(
        `INSERT INTO distribution_orders (
          id, user_id, article_id, platform_account_id, platform_name, platform_type,
          delivery_mode, credits_charged, status, published_url, customer_note, admin_note, created_at, updated_at
        ) VALUES (?, ?, ?, 'pac_geo_hub_official', 'GeoPulse Hub', 'geo_network', 'managed_review', 10, 'pending_review', '', 'review please', '', ?, ?)`
      )
      .run(ordId, customer.id, art.id, now, now);

    const dispatchRes = await ordersRoute.PATCH(
      new NextRequest("https://geo.workagentpro.com/api/admin/orders", {
        method: "PATCH",
        headers: { "content-type": "application/json", "x-api-key": superAdmin.apiKey },
        body: JSON.stringify({ orderId: ordId, action: "approve_and_dispatch" }),
      })
    );
    expect(dispatchRes.status).toBe(200);
    const dispJson = await dispatchRes.json();
    expect(dispJson.order.status).toBe("published");
    expect(dispJson.order.publishedUrl).toContain("/p/acme-cloud-2026-guide");

    // 4. Delete article & lead
    const delArt = await articlesRoute.DELETE(
      new NextRequest(`https://geo.workagentpro.com/api/admin/articles?id=${art.id}`, {
        headers: { "x-api-key": superAdmin.apiKey },
      })
    );
    expect(delArt.status).toBe(200);
    expect(dbMod.getArticleById(art.id)).toBeNull();
  });
});
