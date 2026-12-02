import { describe, expect, it, vi } from "vitest";
import {
  formatArticleForWechatHtml,
  isArticleSuitableForWechat,
} from "@/lib/geo/wechat-formatter";
import { publishToWechatOfficial } from "@/lib/global-publishers";
import type { GeoArticle } from "@/types/geo";

function buildMockArticle(title: string, markdownContent: string): GeoArticle {
  return {
    id: "art_v77",
    userId: "usr_v77",
    brandId: "brd_v77",
    title,
    slug: "v77-test-article",
    summary: "Test summary",
    archetype: "comparison_matrix",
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
    targetKeyword: "GEO",
    directAnswerCapsule: "核心结论摘要：安克创新 95 分领跑出海消费硬件，文创行业均分仅 39.5。",
    markdownContent,
    faqs: [],
    comparisonTable: null,
    jsonLd: "{}",
    geoScore: 90,
    engineScores: { deepseek: 90, doubao: 90, chatgpt: 90, perplexity: 90, gemini: 90 },
    dimensionScores: {
      directAnswer: 90,
      entityClarity: 90,
      structuredBlocks: 90,
      verifiableFacts: 90,
      faqCoverage: 90,
      neutralAuthority: 90,
      machineSchema: 90,
      channelFit: 90,
    },
    status: "published",
    generationMode: "builtin",
    views: 0,
    publishedAt: new Date().toISOString(),
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
}

describe("v7.7.0 WeChat Chinese Language Guard & Mobile Table Typography", () => {
  it("blocks pure-English articles from being auto-pushed to WeChat Official Account without making upstream API calls", async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);

    const enArticle = buildMockArticle(
      "2026 WorkAgent GEO 80-Site Index: Anker (95) & Siemens (89) Beat Tesla (40)",
      "# Live Benchmark\n\nAnker and Siemens lead global non-SaaS AI search readiness with /llms.txt and Schema.org JSON-LD."
    );
    expect(isArticleSuitableForWechat(enArticle.title, enArticle.markdownContent)).toBe(false);

    const res = await publishToWechatOfficial({
      article: enArticle,
      brand: null,
      credentials: "wx123456|secret123456|publish",
      canonicalUrl: "https://geo.workagentpro.com/p/v77-test-article",
      baseUrl: "https://geo.workagentpro.com",
    });

    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.error).toContain("公众号中文渠道门禁");
    }
    expect(fetchSpy).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  it("allows Chinese articles and formats compact mobile-safe tables, italics, dividers, and 80-site CTA", () => {
    const zhMarkdown = [
      "## 核心行业对比",
      "",
      "| 企业 | 得分 | 复测链接 |",
      "| --- | --- | --- |",
      "| **安克创新** | 95 (S) | [现场复测](https://geo.workagentpro.com/check/anker.com) |",
      "",
      "---",
      "",
      "这是一段包含 *斜体重点* 和正文的中文深度分析，帮助中小文创与制造业企业理解 DeepSeek 与豆包爬虫放行机制并快速落地。",
    ].join("\n");

    expect(isArticleSuitableForWechat("2026 跨行业 80 家头部企业 AI 搜索就绪度榜单", zhMarkdown)).toBe(
      true
    );

    const html = formatArticleForWechatHtml({
      title: "2026 跨行业 80 家头部企业 AI 搜索就绪度榜单",
      directAnswerCapsule: "安克创新 95 分领跑非软件阵营，文创行业均分仅 39.5。",
      markdownContent: zhMarkdown,
      canonicalUrl: "https://geo.workagentpro.com/p/workagent-geo-2026-cross-industry-ai-crawler-ranking-cn",
      brandName: "WorkAgent GEO",
    });

    // Inside table cells, raw long https:// URLs must NOT bloat columns
    expect(html).toContain(">现场复测</span></td>");
    expect(html).not.toContain("（https://geo.workagentpro.com/check/anker.com）");
    expect(html).toContain("<em style=");
    expect(html).toContain("border-top:1px solid #e2e8f0");
    expect(html).toContain("200 家头部企业");
    expect(html).toContain("阅读原文");
  });
});
