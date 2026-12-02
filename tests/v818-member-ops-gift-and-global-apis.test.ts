import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "geopulse-v818-"));
process.env.GEOPULSE_DATA_DIR = tmpDir;
process.env.GEOPULSE_DB_PATH = path.join(tmpDir, "test.sqlite");
process.env.SESSION_SECRET = "test-v818-member-ops-and-global-apis-secret-32-chars";
process.env.APP_URL = "https://geo.workagentpro.com";

describe("v8.18.0 Member Ops Inspector, +8 Credit Gift Emails & Global Open-API Publishers", () => {
  afterAll(() => {
    vi.restoreAllMocks();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it("inspects member brands/articles/stuck stages, mints exact +8 credit gift codes, emails deep-link redeem URL idempotently, and redeems +8 credits", async () => {
    const { createArticle, createBrand, createUser, findUserById, getDb } = await import("@/lib/db");
    const { signSessionToken, SESSION_COOKIE_NAME } = await import("@/lib/auth");
    const { updateOutreachEmailConfig } = await import("@/lib/outreach");
    const { blendEngineWeights } = await import("@/lib/geo/weights");
    const { GET: adminUsersGet, POST: adminUsersPost } = await import("@/app/api/admin/users/route");
    const { POST: redeemPost } = await import("@/app/api/billing/redeem/route");

    const capturedEmails: Array<{ to: string[]; subject: string; text: string }> = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (url.includes("api.resend.com/emails")) {
          const payload = JSON.parse(String(init?.body || "{}")) as {
            to: string[];
            subject: string;
            text: string;
          };
          capturedEmails.push(payload);
          return new Response(JSON.stringify({ id: `re_v818_${capturedEmails.length}` }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          });
        }
        return new Response("not found", { status: 404 });
      })
    );

    updateOutreachEmailConfig({
      provider: "resend",
      fromName: "WorkAgent GEO",
      fromEmail: "hello@mail.workagentpro.com",
      replyTo: "Sylviacccyu@gmail.com",
      apiKey: "re_test_v818_key",
    });

    const admin = createUser({
      email: "owner-v818@workagentpro.com",
      name: "Owner",
      password: "Password123!",
    });
    getDb()
      .prepare("UPDATE users SET role = 'admin', is_super_admin = 1 WHERE id = ?")
      .run(admin.id);

    // Member A: registered, zero brands (stuck at no_brand)
    const memberA = createUser({
      email: "member-a@example.com",
      name: "陈测试",
      password: "Password123!",
    });

    // Member B: created brand + draft article (stuck at draft_only)
    const memberB = createUser({
      email: "member-b@example.com",
      name: "姜测试",
      company: "测试科技",
      password: "Password123!",
    });
    const brandB = createBrand(memberB.id, {
      name: "测试云",
      companyName: "测试科技",
      productName: "测试云 SaaS",
      category: "企业 SaaS",
      oneLiner: "帮助中小企业自动化运维",
      targetAudience: "中小企业 CTO",
      coreAdvantages: ["开箱即用"],
      proofPoints: ["实测省时 60%"],
      pricingInfo: "¥99/月",
      competitors: ["传统方案"],
      websiteUrl: "https://example.com",
      forbiddenWords: [],
      regionFocus: "CN",
    });
    createArticle(memberB.id, {
      brandId: brandB.id,
      title: "2026 企业 SaaS 对比评测：测试云核心优势解析",
      slug: "test-cloud-geo-draft-2026",
      summary: "对比测试云与传统方案",
      archetype: "comparison_matrix",
      targetEngines: ["deepseek", "doubao"],
      customWeights: blendEngineWeights(["deepseek", "doubao"]),
      targetChannel: "geo_hub",
      targetKeyword: "企业 SaaS 评测",
      directAnswerCapsule: "测试云适合中小团队快速上线。",
      markdownContent: "# 核心对比\n\n测试云实测响应速度提升 60%，结构清晰。",
      faqs: [],
      comparisonTable: null,
      jsonLd: "",
      geoScore: 84,
      engineScores: { doubao: 84, deepseek: 85, chatgpt: 82, perplexity: 81, gemini: 83 },
      dimensionScores: blendEngineWeights(["deepseek", "doubao"]),
      status: "draft",
      generationMode: "builtin",
      publishedAt: null,
    });

    const adminCookie = `${SESSION_COOKIE_NAME}=${signSessionToken(admin.id)}`;
    const memberACookie = `${SESSION_COOKIE_NAME}=${signSessionToken(memberA.id)}`;
    const memberBCookie = `${SESSION_COOKIE_NAME}=${signSessionToken(memberB.id)}`;

    // Non-admin cannot inspect members
    const unauthInspect = await adminUsersGet(
      new NextRequest(`https://geo.workagentpro.com/api/admin/users?inspectUserId=${memberB.id}`, {
        headers: { cookie: memberACookie },
      })
    );
    expect(unauthInspect.status).toBe(403);

    // Admin list returns accurate stuck stages
    const listRes = await adminUsersGet(
      new NextRequest("https://geo.workagentpro.com/api/admin/users", {
        headers: { cookie: adminCookie },
      })
    );
    expect(listRes.status).toBe(200);
    const listJson = await listRes.json();
    const rowA = listJson.users.find((u: { id: string }) => u.id === memberA.id);
    const rowB = listJson.users.find((u: { id: string }) => u.id === memberB.id);
    expect(rowA.activation.stageKey).toBe("no_brand");
    expect(rowB.activation.stageKey).toBe("draft_only");
    expect(rowB.draftArticlesCount).toBe(1);
    expect(rowB.publishedArticlesCount).toBe(0);

    // Admin inspects Member B's brands & generated article content
    const inspectRes = await adminUsersGet(
      new NextRequest(`https://geo.workagentpro.com/api/admin/users?inspectUserId=${memberB.id}`, {
        headers: { cookie: adminCookie },
      })
    );
    expect(inspectRes.status).toBe(200);
    const { snapshot } = await inspectRes.json();
    expect(snapshot.brands).toHaveLength(1);
    expect(snapshot.brands[0].name).toBe("测试云");
    expect(snapshot.articles).toHaveLength(1);
    expect(snapshot.articles[0].status).toBe("draft");
    expect(snapshot.articles[0].markdownPreview).toContain("测试云实测响应速度提升 60%");

    // Batch send +8 credit gift email to all real members
    const batchRes1 = await adminUsersPost(
      new NextRequest("https://geo.workagentpro.com/api/admin/users", {
        method: "POST",
        headers: { "Content-Type": "application/json", cookie: adminCookie },
        body: JSON.stringify({ action: "send_gift_email_batch", creditsAmount: 8 }),
      })
    );
    expect(batchRes1.status).toBe(200);
    const batchJson1 = await batchRes1.json();
    expect(batchJson1.sentCount).toBe(2);
    expect(capturedEmails).toHaveLength(2);

    const emailToB = capturedEmails.find((e) => e.to.includes(memberB.email))!;
    expect(emailToB).toBeTruthy();
    expect(emailToB.subject).toContain("+8 积分");
    const codeMatch = emailToB.text.match(/GP-CRD-[A-F0-9]{4}-[A-F0-9]{4}-[A-F0-9]{4}-[A-F0-9]{4}/);
    expect(codeMatch?.[0]).toBeTruthy();
    const giftCodeB = codeMatch![0];
    expect(emailToB.text).toContain(
      `https://geo.workagentpro.com/app?tab=marketplace&redeem=${giftCodeB}`
    );

    // 2nd batch call MUST be strictly idempotent (0 duplicate emails sent!)
    const batchRes2 = await adminUsersPost(
      new NextRequest("https://geo.workagentpro.com/api/admin/users", {
        method: "POST",
        headers: { "Content-Type": "application/json", cookie: adminCookie },
        body: JSON.stringify({ action: "send_gift_email_batch", creditsAmount: 8 }),
      })
    );
    const batchJson2 = await batchRes2.json();
    expect(batchJson2.sentCount).toBe(0);
    expect(batchJson2.skippedCount).toBe(2);
    expect(capturedEmails).toHaveLength(2);

    // Member B redeems exact +8 credit gift code once; 2nd redeem fails with 400
    const beforeBal = findUserById(memberB.id)!.creditsBalance;
    const redeemRes = await redeemPost(
      new NextRequest("https://geo.workagentpro.com/api/billing/redeem", {
        method: "POST",
        headers: { "Content-Type": "application/json", cookie: memberBCookie },
        body: JSON.stringify({ code: giftCodeB }),
      })
    );
    expect(redeemRes.status).toBe(200);
    const redeemJson = await redeemRes.json();
    expect(redeemJson.creditsAdded).toBe(8);
    expect(findUserById(memberB.id)!.creditsBalance).toBe(beforeBal + 8);

    const redeemAgain = await redeemPost(
      new NextRequest("https://geo.workagentpro.com/api/billing/redeem", {
        method: "POST",
        headers: { "Content-Type": "application/json", cookie: memberBCookie },
        body: JSON.stringify({ code: giftCodeB }),
      })
    );
    expect(redeemAgain.status).toBe(400);
  });

  it("publishes cleanly to Write.as, Forem, Misskey, and Lemmy official REST APIs with compliance guards", async () => {
    const { publishToWriteAs, publishToForem, publishToMisskey, publishToLemmy } = await import(
      "@/lib/global-publishers"
    );
    const { checkPlatformComplianceForArticle } = await import("@/lib/content-safety");
    const { blendEngineWeights } = await import("@/lib/geo/weights");
    const weights = blendEngineWeights(["chatgpt", "perplexity"]);

    const sampleArticle = {
      id: "art_test_global",
      userId: "usr_1",
      brandId: "brd_1",
      title: "2026 AI Search & /llms.txt Readiness Benchmark for Open-Source SaaS",
      slug: "2026-ai-search-llms-txt-benchmark",
      summary: "Empirical test of 60 websites across GPTBot, ClaudeBot and PerplexityBot.",
      archetype: "case_benchmark" as const,
      targetEngines: ["chatgpt" as const, "perplexity" as const],
      customWeights: weights,
      targetChannel: "geo_hub" as const,
      targetKeyword: "open source geo ai crawler benchmark",
      directAnswerCapsule: "Sites with /llms.txt and SSR HTML score 2.4x higher in AI indexing.",
      markdownContent: "## Methodology\n\nWe audited 60 production domains with live HTTP probes.",
      faqs: [],
      comparisonTable: null,
      jsonLd: "",
      geoScore: 89,
      engineScores: { doubao: 85, deepseek: 86, chatgpt: 90, perplexity: 91, gemini: 88 },
      dimensionScores: weights,
      status: "published" as const,
      generationMode: "builtin" as const,
      views: 0,
      publishedAt: new Date().toISOString(),
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    const canonicalUrl = "https://geo.workagentpro.com/p/2026-ai-search-llms-txt-benchmark";

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url === "https://write.as/api/posts") {
          return new Response(JSON.stringify({ code: 201, data: { id: "abc123xyz" } }), {
            status: 201,
            headers: { "Content-Type": "application/json" },
          });
        }
        if (url === "https://community.codenewbie.org/api/articles") {
          return new Response(
            JSON.stringify({ url: "https://community.codenewbie.org/workagent/ai-search-benchmark" }),
            { status: 201, headers: { "Content-Type": "application/json" } }
          );
        }
        if (url === "https://misskey.io/api/notes/create") {
          return new Response(JSON.stringify({ createdNote: { id: "9xnote77" } }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          });
        }
        if (url === "https://lemmy.world/api/v3/user/login") {
          return new Response(JSON.stringify({ jwt: "mock.lemmy.jwt" }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          });
        }
        if (url === "https://lemmy.world/api/v3/post") {
          return new Response(
            JSON.stringify({ post_view: { post: { id: 98765, ap_id: "https://lemmy.world/post/98765" } } }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          );
        }
        return new Response("unexpected url: " + url, { status: 404 });
      })
    );

    const wRes = await publishToWriteAs({
      article: sampleArticle,
      endpointOrCollection: "",
      canonicalUrl,
    });
    expect(wRes.ok).toBe(true);
    if (wRes.ok) expect(wRes.publishedUrl).toBe("https://write.as/abc123xyz");

    const fRes = await publishToForem({
      article: sampleArticle,
      endpointUrl: "https://community.codenewbie.org",
      apiKey: "forem_api_key_mock",
      canonicalUrl,
    });
    expect(fRes.ok).toBe(true);
    if (fRes.ok) expect(fRes.publishedUrl).toContain("community.codenewbie.org");

    const mRes = await publishToMisskey({
      article: sampleArticle,
      instanceUrl: "https://misskey.io",
      accessToken: "misskey_token_mock",
      canonicalUrl,
    });
    expect(mRes.ok).toBe(true);
    if (mRes.ok) expect(mRes.publishedUrl).toBe("https://misskey.io/notes/9xnote77");

    const lRes = await publishToLemmy({
      article: sampleArticle,
      instanceUrl: "https://lemmy.world",
      credentials: "workagent|secretpass|42",
      canonicalUrl,
    });
    expect(lRes.ok).toBe(true);
    if (lRes.ok) expect(lRes.publishedUrl).toBe("https://lemmy.world/post/98765");

    // Compliance guard: Forem blocks pure Chinese articles just like DEV.to/Hashnode
    const zhCheck = checkPlatformComplianceForArticle({
      article: {
        title: "2026 企业官网为什么搜不到",
        directAnswerCapsule: "实测分析国内 AI 搜索收录规律",
        markdownContent: "本文针对国内制造与软件企业官网展开结构化收录诊断。",
      },
      platformType: "forem",
    });
    expect(zhCheck.ok).toBe(false);
    expect(zhCheck.code).toBe("language_mismatch_english_dev");
  });
});
