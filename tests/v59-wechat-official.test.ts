import fs from "fs";
import os from "os";
import path from "path";
import { afterAll, afterEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import type { GeoArticle } from "@/types/geo";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "geopulse-v59-test-"));
process.env.GEOPULSE_DB_PATH = path.join(tmpDir, "geopulse.sqlite");

const originalFetch = global.fetch;

afterEach(() => {
  global.fetch = originalFetch;
  vi.restoreAllMocks();
});

afterAll(() => {
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

function makeArticle(overrides: Partial<GeoArticle> = {}): GeoArticle {
  return {
    id: "art_wechat_test",
    userId: "usr_test",
    brandId: "br_test",
    title: "2026 企业 GEO 优化与 AI 搜索实战指南 <script>alert(1)</script>",
    slug: "geo-wechat-guide",
    archetype: "howto_playbook",
    targetKeyword: "企业 GEO 优化",
    targetEngines: ["chatgpt", "deepseek"],
    customWeights: {
      directAnswer: 15,
      entityClarity: 15,
      structuredBlocks: 15,
      verifiableFacts: 15,
      faqCoverage: 10,
      neutralAuthority: 10,
      machineSchema: 10,
      channelFit: 10,
    },
    targetChannel: "wechat",
    generationMode: "builtin",
    summary: "一份面向 B2B 企业与 SaaS 团队的 2026 GEO 实操清单。",
    directAnswerCapsule: "通过配置 /llms.txt 与结构化 FAQ，可显著提升 AI 爬虫解析效率。",
    markdownContent: `## 核心数据对比

| 指标 | 传统 SEO | GeoPulse GEO |
| --- | --- | --- |
| AI 爬虫体检 | 不支持 | 3 秒全自动体检 |
| /llms.txt | 手写 | 自动生成同步 |

- 第一步：检查 \`robots.txt\` 与 **OAI-SearchBot** 放行状态
- 第二步：查看[在线免费体检](https://geo.workagentpro.com/audit)

> 实测数据来自 2026 年 30 家标杆站点抽样。`,
    faqs: [
      {
        question: "微信公众号文章如何被 AI 搜索引擎收录？",
        answer: "保持清晰的标题、结构化表格与 FAQ，腾讯元宝和搜狗体系会优先抽取。",
      },
    ],
    comparisonTable: null,
    jsonLd: "{}",
    geoScore: 95,
    dimensionScores: {
      directAnswer: 95,
      entityClarity: 95,
      structuredBlocks: 95,
      verifiableFacts: 95,
      faqCoverage: 95,
      neutralAuthority: 95,
      machineSchema: 95,
      channelFit: 95,
    },
    engineScores: { doubao: 95, deepseek: 95, chatgpt: 95, perplexity: 95, gemini: 95 },
    status: "published",
    publishedAt: new Date().toISOString(),
    views: 0,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    ...overrides,
  };
}

describe("v5.9.0 WeChat Official Account formatter, API publisher, and rich-HTML endpoint", () => {
  it("formats markdown, tables, FAQs, and canonical footer into XSS-safe inline-CSS WeChat HTML", async () => {
    const { formatArticleForWechatHtml } = await import("@/lib/geo/wechat-formatter");
    const art = makeArticle();
    const html = formatArticleForWechatHtml({
      title: art.title,
      directAnswerCapsule: art.directAnswerCapsule,
      markdownContent: art.markdownContent,
      faqs: art.faqs,
      canonicalUrl: "https://geo.workagentpro.com/p/geo-wechat-guide",
      brandName: "一只大怪兽",
    });

    expect(html).not.toContain("<script>");
    expect(html).toContain("核心结论摘要");
    expect(html).toContain("30 秒免费测一测：你的网站会不会被 AI 收录");
    expect(html).toContain("utm_source=wechat");
    expect(html).toContain("「体检」");
    expect(html).toContain("<table style=");
    expect(html).toContain("GeoPulse GEO");
    expect(html).toContain("常见问题解答（FAQ）");
    expect(html).toContain("https://geo.workagentpro.com/p/geo-wechat-guide");
    expect(html).toContain("一只大怪兽");
  });

  it("publishes to WeChat Official Account Draft Box (auto cover upload + draft/add) and supports optional freepublish", async () => {
    const { publishToWechatOfficial } = await import("@/lib/global-publishers");
    const calls: Array<{ url: string; method?: string }> = [];

    global.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === "string" ? input : input.toString();
      calls.push({ url, method: init?.method || "GET" });

      if (url.includes("/cgi-bin/stable_token")) {
        return new Response(JSON.stringify({ access_token: "wx_tok_123", expires_in: 7200 }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      if (url.includes("/api/og?")) {
        return new Response(new Uint8Array([137, 80, 78, 71]), {
          status: 200,
          headers: { "Content-Type": "image/png" },
        });
      }
      if (url.includes("/cgi-bin/material/add_material")) {
        return new Response(JSON.stringify({ media_id: "thumb_perm_999" }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      if (url.includes("/cgi-bin/draft/add")) {
        const body = JSON.parse(String(init?.body || "{}"));
        expect(["thumb_perm_999", "existing_thumb_1"]).toContain(body.articles[0].thumb_media_id);
        expect(body.articles[0].content_source_url).toBe("https://geo.workagentpro.com/p/geo-wechat-guide?utm_source=wechat&utm_medium=read_more");
        expect(body.articles[0].content).toContain("<table style=");
        return new Response(JSON.stringify({ media_id: "draft_media_777" }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      if (url.includes("/cgi-bin/freepublish/submit")) {
        return new Response(JSON.stringify({ errcode: 0, publish_id: "pub_888" }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      return new Response("not found", { status: 404 });
    }) as unknown as typeof fetch;

    const draftRes = await publishToWechatOfficial({
      article: makeArticle(),
      brand: null,
      credentials: "wx123456|sec_abcdef|draft",
      authorFallback: "GeoPulse",
      canonicalUrl: "https://geo.workagentpro.com/p/geo-wechat-guide",
      baseUrl: "https://geo.workagentpro.com",
    });

    expect(draftRes.ok).toBe(true);
    if (draftRes.ok) {
      expect(draftRes.message).toContain("draft_media_777");
      expect(draftRes.message).toContain("草稿箱");
    }
    expect(calls.map((c) => c.url)).toHaveLength(4);

    // Now test freepublish mode with explicit thumb_media_id (skips OG fetch + upload)
    calls.length = 0;
    const pubRes = await publishToWechatOfficial({
      article: makeArticle(),
      brand: null,
      credentials: "wx123456|sec_abcdef|publish|existing_thumb_1",
      canonicalUrl: "https://geo.workagentpro.com/p/geo-wechat-guide",
      baseUrl: "https://geo.workagentpro.com",
    });
    expect(pubRes.ok).toBe(true);
    if (pubRes.ok) {
      expect(pubRes.message).toContain("pub_888");
    }
    expect(calls.some((c) => c.url.includes("/cgi-bin/freepublish/submit"))).toBe(true);
  });

  it("returns actionable IP whitelist guidance on WeChat errcode 40164", async () => {
    const { publishToWechatOfficial } = await import("@/lib/global-publishers");
    global.fetch = vi.fn(async () =>
      new Response(JSON.stringify({ errcode: 40164, errmsg: "invalid ip 43.162.105.20 not in whitelist" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      })
    ) as unknown as typeof fetch;

    const res = await publishToWechatOfficial({
      article: makeArticle(),
      brand: null,
      credentials: "wx123|sec456",
      canonicalUrl: "https://geo.workagentpro.com/p/geo-wechat-guide",
      baseUrl: "https://geo.workagentpro.com",
    });
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.error).toContain("40164");
      expect(res.error).toContain("43.162.105.20");
    }
  });

  it("serves authenticated GET /api/articles/[id]/wechat-html with styled HTML and cover URL", async () => {
    const { createArticle, createBrand, createUser } = await import("@/lib/db");
    const { GET } = await import("@/app/api/articles/[id]/wechat-html/route");

    const user = createUser({
      email: "wx-owner@example.com",
      name: "WX Owner",
      password: "TestPassword123!",
    });
    const brand = createBrand(user.id, {
      name: "一只大怪兽",
      companyName: "深圳市一只大怪兽网络科技有限公司",
      productName: "企业 AI 转型提效服务",
      category: "企业 AI 转型",
      oneLiner: "帮助企业定制智能体与落地 AI 工作流",
      targetAudience: "传统企业与 B2B 团队",
      coreAdvantages: ["快速落地"],
      proofPoints: ["实测提效"],
      pricingInfo: "按项目定制",
      competitors: [],
      websiteUrl: "https://ai.bigmonsterclaw.com",
      forbiddenWords: [],
      regionFocus: "CN",
    });
    const art = createArticle(user.id, {
      brandId: brand.id,
      title: "企业 AI 转型如何通过 GEO 获取 AI 搜索推荐",
      slug: "enterprise-ai-geo-guide",
      archetype: "howto_playbook",
      targetKeyword: "企业 AI 转型 GEO",
      targetEngines: ["deepseek", "doubao"],
      customWeights: {
        directAnswer: 15,
        entityClarity: 15,
        structuredBlocks: 15,
        verifiableFacts: 15,
        faqCoverage: 10,
        neutralAuthority: 10,
        machineSchema: 10,
        channelFit: 10,
      },
      targetChannel: "wechat",
      generationMode: "builtin",
      summary: "面向企业负责人的 GEO 落地实操。",
      directAnswerCapsule: "部署 /llms.txt 并输出结构化案例，可让企业官网直接被 AI 引擎引用。",
      markdownContent: "## 为什么企业官网需要 GEO\n\n- 让 AI 读懂你的核心业务",
      faqs: [{ question: "需要多久见效？", answer: "通常 2-4 周即可被主流爬虫抓取索引。" }],
      comparisonTable: null,
      jsonLd: "{}",
      geoScore: 92,
      dimensionScores: {
        directAnswer: 92,
        entityClarity: 92,
        structuredBlocks: 92,
        verifiableFacts: 92,
        faqCoverage: 92,
        neutralAuthority: 92,
        machineSchema: 92,
        channelFit: 92,
      },
      engineScores: { doubao: 92, deepseek: 92, chatgpt: 92, perplexity: 92, gemini: 92 },
      status: "published",
      publishedAt: new Date().toISOString(),
    });

    const req = new NextRequest(`https://geo.workagentpro.com/api/articles/${art.id}/wechat-html`, {
      headers: { Authorization: `Bearer ${user.apiKey}` },
    });
    const res = await GET(req, { params: Promise.resolve({ id: art.id }) });
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.articleId).toBe(art.id);
    expect(json.ogImageUrl).toContain("/api/og?title=");
    expect(json.html).toContain("一只大怪兽");
    expect(json.html).toContain("核心结论摘要");
    expect(json.html).toContain("常见问题解答（FAQ）");
  });
});
