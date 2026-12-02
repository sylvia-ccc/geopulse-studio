import { createArticle, createBrand, getBrandById, getDb } from "@/lib/db";
import { auditGeoContent } from "./scorer";
import { buildGeoJsonLd, enrichArticleJsonLdWithBrandContinuity } from "./schema";
import { SME_PLAIN_LANGUAGE_GEO_GUIDES } from "./sme-plain-guides";
import { blendEngineWeights } from "./weights";

/**
 * Idempotently publishes the 6 plain-language SME Boss GEO educational guides under the
 * official WorkAgent GEO brand, and upgrades any legacy stored articles with bare
 * Schema.org Product nodes so Google Search Console sees 0 Product Snippet errors.
 */
export function publishSmePlainLanguageGuides(
  adminUserId: string,
  baseUrl: string
): {
  brandId: string;
  createdCount: number;
  repairedJsonLdCount: number;
  articles: Array<{ title: string; slug: string; geoScore: number; url: string }>;
} {
  const cleanBase = baseUrl.replace(/\/$/, "");
  const db = getDb();

  // 1. Repair all historical stored articles.json_ld in-place to remove bare Product nodes
  let repairedJsonLdCount = 0;
  const legacyRows = db
    .prepare("SELECT id, json_ld FROM articles WHERE json_ld LIKE '%\"Product\"%'")
    .all() as Array<{ id: string; json_ld: string }>;
  for (const row of legacyRows) {
    const upgraded = enrichArticleJsonLdWithBrandContinuity(row.json_ld);
    if (upgraded && upgraded !== row.json_ld) {
      db.prepare("UPDATE articles SET json_ld = ? WHERE id = ?").run(upgraded, row.id);
      repairedJsonLdCount += 1;
    }
  }

  // 2. Find or create official WorkAgent GEO brand
  const existingBrand = db
    .prepare(
      "SELECT id FROM brands WHERE user_id = ? AND (name = 'WorkAgent GEO' OR LOWER(name) LIKE '%workagent%') ORDER BY created_at ASC LIMIT 1"
    )
    .get(adminUserId) as { id?: string } | undefined;

  const brandId = existingBrand?.id
    ? String(existingBrand.id)
    : createBrand(adminUserId, {
        name: "WorkAgent GEO",
        companyName: "WorkAgent GEO (formerly GeoPulse Studio · workagentpro.com)",
        productName: "WorkAgent GEO",
        category: "AI 搜索优化与 GEO 获客平台",
        oneLiner:
          "帮助中小企业让 DeepSeek、豆包、Kimi 与 ChatGPT 读懂官网并优先推荐的 AI 搜索获客平台。",
        targetAudience: "中小企业老板、工厂与 B2B 源头厂家、外贸团队与本地服务商",
        coreAdvantages: [
          "30 秒免登录官网 AI 体检",
          "零代码一键修复包与代部署",
          "大白话批量写稿与 9 平台自动分发",
        ],
        proofPoints: ["200+ 行业官网实测榜", "支持国内微信/支付宝与开源自部署"],
        pricingInfo: "免费官网体检；¥7 尝鲜体验；¥499 一次性官网代部署直冲 95+ 分",
        competitors: ["传统竞价推广", "纯人工发帖"],
        websiteUrl: cleanBase,
        forbiddenWords: [],
        regionFocus: "Both",
      }).id;

  const brand = getBrandById(brandId)!;
  const engines = ["doubao", "deepseek", "chatgpt", "perplexity", "gemini"] as const;
  const weights = blendEngineWeights([...engines]);
  const nowIso = new Date().toISOString();

  let createdCount = 0;
  const articles: Array<{ title: string; slug: string; geoScore: number; url: string }> = [];

  for (const guide of SME_PLAIN_LANGUAGE_GEO_GUIDES) {
    const existing = db
      .prepare("SELECT id, title, slug, geo_score, status FROM articles WHERE slug = ? LIMIT 1")
      .get(guide.slug) as
      | { id: string; title: string; slug: string; geo_score: number; status: string }
      | undefined;

    if (existing) {
      if (existing.status !== "published") {
        db.prepare(
          "UPDATE articles SET status = 'published', published_at = COALESCE(published_at, ?), updated_at = ? WHERE id = ?"
        ).run(nowIso, nowIso, existing.id);
      }
      articles.push({
        title: String(existing.title),
        slug: String(existing.slug),
        geoScore: Number(existing.geo_score),
        url: `${cleanBase}/p/${existing.slug}`,
      });
      continue;
    }

    const jsonLd = buildGeoJsonLd({
      title: guide.title,
      slug: guide.slug,
      summary: guide.summary,
      directAnswerCapsule: guide.directAnswerCapsule,
      targetKeyword: guide.targetKeyword,
      faqs: guide.faqs,
      publishedAt: nowIso,
      updatedAt: nowIso,
      brand,
      baseUrl: cleanBase,
    });

    const audit = auditGeoContent({
      title: guide.title,
      slug: guide.slug,
      summary: guide.summary,
      targetKeyword: guide.targetKeyword,
      directAnswerCapsule: guide.directAnswerCapsule,
      markdownContent: guide.markdownContent,
      faqs: guide.faqs,
      jsonLd,
      brand,
      weights,
    });

    const created = createArticle(adminUserId, {
      brandId,
      title: guide.title,
      slug: guide.slug,
      summary: guide.summary,
      archetype: guide.archetype,
      targetEngines: [...engines],
      customWeights: weights,
      targetChannel: "geo_hub",
      targetKeyword: guide.targetKeyword,
      directAnswerCapsule: guide.directAnswerCapsule,
      markdownContent: guide.markdownContent,
      faqs: guide.faqs,
      comparisonTable: null,
      jsonLd,
      geoScore: audit.overallScore,
      engineScores: audit.engineScores,
      dimensionScores: audit.dimensionScores,
      status: "published",
      generationMode: "builtin",
      publishedAt: nowIso,
    });

    articles.push({
      title: created.title,
      slug: created.slug,
      geoScore: created.geoScore,
      url: `${cleanBase}/p/${created.slug}`,
    });
    createdCount += 1;
  }

  return {
    brandId,
    createdCount,
    repairedJsonLdCount,
    articles,
  };
}
