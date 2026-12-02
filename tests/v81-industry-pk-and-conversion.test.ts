import { describe, expect, it } from "vitest";
import { buildIndustryPkComparison } from "@/lib/geo/industry-pk";
import { formatArticleForWechatHtml } from "@/lib/geo/wechat-formatter";
import { detectGeneralBotFromUserAgent } from "@/lib/telemetry";
import type { SiteGeoAuditResult } from "@/lib/geo/site-auditor";

function makeAudit(overrides: Partial<SiteGeoAuditResult>): SiteGeoAuditResult {
  return {
    targetUrl: "https://example.com",
    origin: "https://example.com",
    auditedAt: "2026-12-01T00:00:00.000Z",
    overallScore: 50,
    grade: "C",
    httpStatus: 200,
    ttfbMs: 320,
    checks: {
      hasRobotsTxt: true,
      hasLlmsTxt: false,
      hasLlmsFullTxt: false,
      hasSitemapXml: false,
      hasTitle: true,
      hasMetaDescription: true,
      hasCanonical: true,
      hasJsonLd: false,
      jsonLdTypes: [],
      isSsrRich: true,
      wordCount: 500,
      h1Count: 1,
      h2Count: 2,
      tableCount: 0,
    },
    botPermissions: [],
    extractedMeta: {
      title: "Example Company",
      description: "Example description",
      h1: "Example",
      llmsPreview: "",
    },
    recommendations: [],
    ...overrides,
  };
}

describe("v8.1.0 Industry PK Comparison, WeChat Private-Domain Hook & Scraper UA Denoising", () => {
  it("auto-matches cross-border SaaS sites against top cross-border benchmark leader", () => {
    const pk = buildIndustryPkComparison(
      makeAudit({
        origin: "https://shop-pay.example",
        overallScore: 52,
        extractedMeta: {
          title: "跨境收款与独立站外贸支付平台",
          description: "全球跨境电商收款与结汇服务",
          h1: "跨境收款专家",
          llmsPreview: "",
        },
      })
    );
    expect(pk.sectorCategory).toBe("crossborder_saas");
    expect(pk.leaderScore).toBeGreaterThanOrEqual(90);
    expect(pk.scoreGap).toBe(pk.leaderScore - 52);
    expect(pk.potentialScore).toBeGreaterThanOrEqual(90);
    expect(pk.businessSummaryZh).toContain("落后");
  });

  it("auto-matches medical/health sites against MedTech leader Veeva", () => {
    const pk = buildIndustryPkComparison(
      makeAudit({
        origin: "https://med.example",
        overallScore: 48,
        extractedMeta: {
          title: "智能医疗器械与健康体检平台",
          description: "Medical diagnostic wearable devices",
          h1: "智能医疗",
          llmsPreview: "",
        },
      })
    );
    expect(pk.sectorCategory).toBe("medtech_health_b2b");
    expect(pk.leaderDomain).toBe("veeva.com");
    expect(pk.leaderScore).toBe(91);
  });

  it("renders WeChat private-domain reply hook with 200-site index reference", () => {
    const html = formatArticleForWechatHtml({
      title: "2026 行业实测榜",
      markdownContent: "## 一、核心发现\n\n测试正文内容。",
      canonicalUrl: "https://geo.workagentpro.com/p/test-post",
      brandName: "WorkAgent GEO",
    });
    expect(html).toContain("200 家头部企业");
    expect(html).toContain("【官网域名】");
    expect(html).toContain("「体检」");
    expect(html).toContain("代部署到 95+ 分");
  });

  it("classifies spoofed future Firefox, iPhone 13_2_3 scraper, Googlebot-Image, and HatchFeed as non-human bots", () => {
    expect(detectGeneralBotFromUserAgent("HatchFeed/1.0 (+https://agent.meta.ai; link preview)")).toBe(
      "facebookexternalhit"
    );
    expect(detectGeneralBotFromUserAgent("Googlebot-Image/1.0")).toBe("GooglebotImage");
    expect(
      detectGeneralBotFromUserAgent("Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:150.0) Gecko/20100101 Firefox/150.0")
    ).toBe("SpoofedBrowserScraper");
    expect(
      detectGeneralBotFromUserAgent("Mozilla/5.0 (iPhone; CPU iPhone OS 13_2_3 like Mac OS X) AppleWebKit/605.1.15")
    ).toBe("SpoofedBrowserScraper");
    expect(
      detectGeneralBotFromUserAgent(
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
      )
    ).toBe("");
  });
});
