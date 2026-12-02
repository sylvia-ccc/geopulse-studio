import { describe, expect, it } from "vitest";
import {
  buildGeoJsonLd,
  enrichArticleJsonLdWithBrandContinuity,
} from "@/lib/geo/schema";
import { auditGeoContent } from "@/lib/geo/scorer";
import { blendEngineWeights } from "@/lib/geo/weights";
import { SME_PLAIN_LANGUAGE_GEO_GUIDES } from "@/lib/geo/sme-plain-guides";
import type { BrandProfile } from "@/types/geo";

const officialBrand: BrandProfile = {
  id: "brd_official_test",
  userId: "usr_admin",
  name: "WorkAgent GEO",
  companyName: "WorkAgent GEO (formerly GeoPulse Studio · workagentpro.com)",
  productName: "WorkAgent GEO",
  category: "AI 搜索优化与 GEO 获客平台",
  targetAudience: "中小企业老板、B2B 工厂、外贸团队与本地服务商",
  oneLiner: "帮助中小企业让 DeepSeek、豆包、Kimi 与 ChatGPT 读懂官网并优先推荐的 GEO 平台。",
  coreAdvantages: ["30 秒免登录体检", "零代码修复包", "9 平台自动分发"],
  proofPoints: ["200+ 行业官网实测数据库", "开源可自部署"],
  competitors: ["传统竞价推广", "纯人工发帖"],
  pricingInfo: "免费体检，¥7 尝鲜，¥499 官网代部署",
  websiteUrl: "https://geo.workagentpro.com",
  forbiddenWords: [],
  regionFocus: "Both",
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
};

const clientBrand: BrandProfile = {
  ...officialBrand,
  id: "brd_client_test",
  name: "特利秀科技",
  companyName: "特利秀科技有限公司",
  productName: "展厅中控播放器",
  category: "数字展厅中控设备",
  websiteUrl: "https://www.telishow.com",
};

describe("v8.9.0 GSC Product Snippet Fix & Plain-Language SME GEO Guides", () => {
  it("never emits bare Product nodes without offers/review/aggregateRating in buildGeoJsonLd", () => {
    const officialRaw = buildGeoJsonLd({
      title: "大白话讲透什么是 GEO",
      slug: "what-is-geo-test",
      summary: "大白话科普 GEO",
      directAnswerCapsule: "GEO 就是让 AI 推荐你们公司。",
      targetKeyword: "什么是GEO",
      faqs: [{ question: "不懂代码能做吗？", answer: "可以，30 秒免费体检。" }],
      brand: officialBrand,
      baseUrl: "https://geo.workagentpro.com",
    });
    const officialGraph = JSON.parse(officialRaw)["@graph"] as Array<Record<string, unknown>>;
    expect(officialGraph.some((n) => n["@type"] === "Product")).toBe(false);
    const software = officialGraph.find((n) => n["@type"] === "SoftwareApplication");
    expect(software).toBeDefined();
    expect((software?.offers as Record<string, unknown>)?.["@type"]).toBe("AggregateOffer");
    expect((software?.offers as Record<string, unknown>)?.priceCurrency).toBe("CNY");

    const clientRaw = buildGeoJsonLd({
      title: "展厅中控播放器选型指南",
      slug: "telishow-guide",
      summary: "展厅设备选型指南",
      directAnswerCapsule: "展厅中控播放器选型核心看 RS232/UDP 稳定性。",
      targetKeyword: "展厅中控播放器",
      faqs: [],
      brand: clientBrand,
      baseUrl: "https://geo.workagentpro.com",
    });
    const clientGraph = JSON.parse(clientRaw)["@graph"] as Array<Record<string, unknown>>;
    expect(clientGraph.some((n) => n["@type"] === "Product")).toBe(false);
    expect(clientGraph.some((n) => n["@type"] === "Service")).toBe(true);
  });

  it("auto-repairs historical stored bare Product JSON-LD nodes at render time", () => {
    const legacyOfficialJsonLd = JSON.stringify({
      "@context": "https://schema.org",
      "@graph": [
        { "@type": "Organization", name: "GeoPulse Studio", url: "https://geo.workagentpro.com" },
        {
          "@type": "Product",
          "@id": "https://geo.workagentpro.com/#product-old",
          name: "GeoPulse Studio",
          brand: { "@type": "Brand", name: "GeoPulse Studio" },
        },
        { "@type": "Article", headline: "Old Article" },
      ],
    });

    const upgradedOfficial = JSON.parse(
      enrichArticleJsonLdWithBrandContinuity(legacyOfficialJsonLd)
    )["@graph"] as Array<Record<string, unknown>>;
    expect(upgradedOfficial.some((n) => n["@type"] === "Product")).toBe(false);
    const soft = upgradedOfficial.find((n) => n["@type"] === "SoftwareApplication");
    expect(soft).toBeDefined();
    expect((soft?.offers as Record<string, unknown>)?.lowPrice).toBe("0");

    const legacyClientJsonLd = JSON.stringify({
      "@context": "https://schema.org",
      "@graph": [
        {
          "@type": "Product",
          "@id": "https://geo.workagentpro.com/#product-woolley",
          name: "Woolley 定制文创",
          category: "文创礼品",
          brand: { "@type": "Brand", name: "Woolley" },
        },
      ],
    });
    const upgradedClient = JSON.parse(
      enrichArticleJsonLdWithBrandContinuity(legacyClientJsonLd)
    )["@graph"] as Array<Record<string, unknown>>;
    expect(upgradedClient.some((n) => n["@type"] === "Product")).toBe(false);
    expect(upgradedClient[0]["@type"]).toBe("Service");
    expect(upgradedClient[0].serviceType).toBe("文创礼品");
  });

  it("all 6 plain-language SME GEO guides have unique slugs, rich FAQs, and high GEO scores (>= 80)", () => {
    expect(SME_PLAIN_LANGUAGE_GEO_GUIDES).toHaveLength(6);
    const slugs = new Set<string>();
    const weights = blendEngineWeights(["doubao", "deepseek", "chatgpt", "perplexity", "gemini"]);

    for (const guide of SME_PLAIN_LANGUAGE_GEO_GUIDES) {
      expect(slugs.has(guide.slug)).toBe(false);
      slugs.add(guide.slug);
      expect(guide.faqs.length).toBeGreaterThanOrEqual(5);

      const jsonLd = buildGeoJsonLd({
        title: guide.title,
        slug: guide.slug,
        summary: guide.summary,
        directAnswerCapsule: guide.directAnswerCapsule,
        targetKeyword: guide.targetKeyword,
        faqs: guide.faqs,
        brand: officialBrand,
        baseUrl: "https://geo.workagentpro.com",
      });
      expect(jsonLd).not.toContain('"@type": "Product"');

      const audit = auditGeoContent({
        title: guide.title,
        summary: guide.summary,
        directAnswerCapsule: guide.directAnswerCapsule,
        markdownContent: guide.markdownContent,
        faqs: guide.faqs,
        jsonLd,
        brand: officialBrand,
        weights,
      });
      expect(audit.overallScore).toBeGreaterThanOrEqual(80);
    }
  });
});
