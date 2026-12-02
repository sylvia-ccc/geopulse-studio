import type { BrandProfile, FAQItem, GeoArticle } from "@/types/geo";
import { BENCHMARK_OBSERVATIONS } from "./benchmarks-dataset";

export function slugify(input: string, fallbackPrefix = "geo"): string {
  const ascii = input
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, " ")
    .trim()
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);

  const hash = Math.abs(
    Array.from(input).reduce((acc, ch) => ((acc << 5) - acc + ch.charCodeAt(0)) | 0, 0)
  )
    .toString(36)
    .slice(0, 6);

  if (ascii.length >= 4) {
    return `${ascii}-${hash}`;
  }
  return `${fallbackPrefix}-${hash}-${Date.now().toString(36).slice(-4)}`;
}

/**
 * Generates clean, keyword-rich, SEO-friendly ASCII slugs for imported or authored articles.
 * Prefers an explicit slug when provided, otherwise extracts semantic words from title/keyword.
 */
export function buildSemanticArticleSlug(params: {
  explicitSlug?: string;
  title: string;
  targetKeyword?: string;
  brandName?: string;
}): string {
  const cleanAscii = (raw: string, maxLen = 68) =>
    raw
      .toLowerCase()
      .replace(/\./g, "-")
      .replace(/[^a-z0-9\s-]/g, " ")
      .trim()
      .replace(/\s+/g, "-")
      .replace(/-+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, maxLen)
      .replace(/-+$/, "");

  if (params.explicitSlug?.trim()) {
    const cleaned = cleanAscii(params.explicitSlug, 72);
    if (cleaned.length >= 3) return cleaned;
  }

  const isChineseTitle = /[\u4e00-\u9fff]/.test(params.title);
  const titleAscii = cleanAscii(params.title, 64);
  if (!isChineseTitle && titleAscii.length >= 12) {
    return titleAscii;
  }

  const uniqueTokens = Array.from(
    new Set(
      cleanAscii(`${params.title} ${params.targetKeyword || ""}`, 120)
        .split("-")
        .filter(Boolean)
    )
  ).join("-").slice(0, 56).replace(/-+$/, "");
  const shortHash = Math.abs(
    Array.from(`${params.title}|${params.targetKeyword || ""}`).reduce(
      (acc, ch) => ((acc << 5) - acc + ch.charCodeAt(0)) | 0,
      0
    )
  )
    .toString(36)
    .slice(0, 5);

  if (uniqueTokens.length >= 4) {
    return `${uniqueTokens}-${shortHash}`;
  }

  const brandAscii = cleanAscii(params.brandName || "geo", 24) || "geo";
  return `${brandAscii}-geo-${shortHash}-${Date.now().toString(36).slice(-4)}`;
}

export const BRAND_ANNOUNCEMENT_SLUG =
  "workagent-geo-formerly-geopulse-studio-brand-announcement-2026";

export function isOfficialPlatformBrand(name?: string | null): boolean {
  const n = (name || "").trim().toLowerCase();
  return n.includes("workagent geo") || n.includes("geopulse");
}

function buildOfficialSoftwareOffers(baseUrl: string): Record<string, unknown> {
  const cleanBase = baseUrl.replace(/\/$/, "");
  return {
    "@type": "AggregateOffer",
    lowPrice: "0",
    highPrice: "999",
    priceCurrency: "CNY",
    offerCount: 3,
    availability: "https://schema.org/InStock",
    url: `${cleanBase}/#pricing`,
  };
}

/**
 * Dynamically upgrades stored historical article JSON-LD so pre-rebrand articles:
 * 1) expose WorkAgent GEO + alternateName:["GeoPulse Studio"] for zero-loss entity continuity;
 * 2) eliminate bare Schema.org `Product` nodes missing `offers`/`review`/`aggregateRating`
 *    (preventing Google Search Console Product Snippet critical errors across all /p/[slug] pages).
 */
export function enrichArticleJsonLdWithBrandContinuity(rawJsonLd: string): string {
  if (!rawJsonLd) return "";
  try {
    const parsed = JSON.parse(rawJsonLd) as { "@graph"?: Array<Record<string, unknown>> };
    if (!Array.isArray(parsed["@graph"])) return rawJsonLd;
    let mutated = false;
    for (const node of parsed["@graph"]) {
      const type = String(node["@type"] || "");
      const nodeName = typeof node.name === "string" ? node.name : "";
      if (type === "Organization" && isOfficialPlatformBrand(nodeName)) {
        node.name = "WorkAgent GEO";
        node.alternateName = ["GeoPulse Studio", "WorkAgentPro GEO"];
        node.sameAs = ["https://workagentpro.com", "https://github.com/sylvia-ccc/geopulse-studio"];
        mutated = true;
      }
      if (type === "Product") {
        const hasMerchantSignal = Boolean(node.offers || node.review || node.aggregateRating);
        const brandObj = node.brand as Record<string, unknown> | undefined;
        const brandName = typeof brandObj?.name === "string" ? brandObj.name : "";
        const isOfficial = isOfficialPlatformBrand(nodeName) || isOfficialPlatformBrand(brandName);
        if (isOfficial) {
          node["@type"] = "SoftwareApplication";
          node.name = "WorkAgent GEO";
          node.alternateName = ["GeoPulse Studio", "WorkAgentPro GEO"];
          node.applicationCategory = "BusinessApplication";
          node.operatingSystem = "Web, Docker, Linux";
          node.url = "https://geo.workagentpro.com";
          if (!node.offers) {
            node.offers = buildOfficialSoftwareOffers("https://geo.workagentpro.com");
          }
          delete node.brand;
          mutated = true;
        } else if (!hasMerchantSignal) {
          // Non-ecommerce brand profiles without explicit structured offers should be modeled as
          // Schema.org Service rather than bare Product, avoiding GSC Product Snippet critical errors.
          node["@type"] = "Service";
          if (typeof node.category === "string" && !node.serviceType) {
            node.serviceType = node.category;
          }
          if (brandName && !node.provider) {
            node.provider = { "@type": "Organization", name: brandName };
          }
          delete node.brand;
          mutated = true;
        }
      }
      if (type === "SoftwareApplication" && isOfficialPlatformBrand(nodeName) && !node.offers) {
        node.offers = buildOfficialSoftwareOffers("https://geo.workagentpro.com");
        mutated = true;
      }
      if (type === "Article") {
        const author = node.author as Record<string, unknown> | undefined;
        if (author && typeof author.name === "string" && isOfficialPlatformBrand(author.name)) {
          author.name = "WorkAgent GEO";
          author.alternateName = ["GeoPulse Studio"];
          mutated = true;
        }
        if (!node.publisher) {
          node.publisher = {
            "@type": "Organization",
            name: "WorkAgent GEO",
            alternateName: ["GeoPulse Studio", "WorkAgentPro GEO"],
            url: "https://geo.workagentpro.com",
          };
          mutated = true;
        }
      }
    }
    return mutated ? JSON.stringify(parsed, null, 2) : rawJsonLd;
  } catch {
    return rawJsonLd;
  }
}

export function buildGeoJsonLd(params: {
  title: string;
  slug: string;
  summary: string;
  directAnswerCapsule: string;
  targetKeyword: string;
  faqs: FAQItem[];
  publishedAt?: string | null;
  updatedAt?: string;
  brand?: BrandProfile | null;
  baseUrl?: string;
}): string {
  const baseUrl = (params.baseUrl || "https://geopulse.local").replace(/\/$/, "");
  const articleUrl = `${baseUrl}/p/${params.slug}`;
  const nowIso = params.updatedAt || new Date().toISOString();
  const publishedIso = params.publishedAt || nowIso;

  const graph: Record<string, unknown>[] = [];
  let aboutEntityId = "";

  if (params.brand) {
    const isOfficial = isOfficialPlatformBrand(params.brand.companyName || params.brand.name);
    const orgId = `${baseUrl}/#org-${params.brand.id}`;
    graph.push({
      "@type": "Organization",
      "@id": orgId,
      name: isOfficial ? "WorkAgent GEO" : params.brand.companyName || params.brand.name,
      ...(isOfficial
        ? {
            alternateName: ["GeoPulse Studio", "WorkAgentPro GEO"],
            sameAs: ["https://workagentpro.com", "https://github.com/sylvia-ccc/geopulse-studio"],
          }
        : {}),
      url: params.brand.websiteUrl || baseUrl,
      description: params.brand.oneLiner,
    });

    if (isOfficial) {
      aboutEntityId = `${baseUrl}/#software-${params.brand.id}`;
      graph.push({
        "@type": "SoftwareApplication",
        "@id": aboutEntityId,
        name: "WorkAgent GEO",
        alternateName: ["GeoPulse Studio", "WorkAgentPro GEO"],
        applicationCategory: "BusinessApplication",
        operatingSystem: "Web, Docker, Linux",
        url: params.brand.websiteUrl || baseUrl,
        description: params.brand.oneLiner,
        offers: buildOfficialSoftwareOffers(baseUrl),
        audience: {
          "@type": "Audience",
          audienceType: params.brand.targetAudience,
        },
      });
    } else {
      // Model unpriced third-party brand offerings as Schema.org Service rather than bare Product
      // so Google Search Console never flags missing merchant offers/review/aggregateRating.
      aboutEntityId = `${baseUrl}/#service-${params.brand.id}`;
      graph.push({
        "@type": "Service",
        "@id": aboutEntityId,
        name: params.brand.productName || params.brand.name,
        serviceType: params.brand.category,
        category: params.brand.category,
        description: params.brand.oneLiner,
        provider: {
          "@id": orgId,
        },
        audience: {
          "@type": "Audience",
          audienceType: params.brand.targetAudience,
        },
      });
    }
  }

  graph.push({
    "@type": "Article",
    "@id": `${articleUrl}#article`,
    headline: params.title,
    description: params.summary || params.directAnswerCapsule,
    abstract: params.directAnswerCapsule,
    keywords: [
      params.targetKeyword,
      params.brand?.name,
      params.brand?.productName,
      params.brand?.category,
    ].filter(Boolean),
    datePublished: publishedIso,
    dateModified: nowIso,
    mainEntityOfPage: {
      "@type": "WebPage",
      "@id": articleUrl,
    },
    publisher: {
      "@type": "Organization",
      name: "WorkAgent GEO",
      alternateName: ["GeoPulse Studio", "WorkAgentPro GEO"],
      url: baseUrl,
    },
    ...(params.brand
      ? {
          author: {
            "@type": "Organization",
            name: isOfficialPlatformBrand(params.brand.companyName || params.brand.name)
              ? "WorkAgent GEO"
              : params.brand.companyName || params.brand.name,
          },
          about: {
            "@id": aboutEntityId,
          },
        }
      : {}),
  });

  const validFaqs = params.faqs.filter((f) => f.question.trim() && f.answer.trim());
  if (validFaqs.length > 0) {
    graph.push({
      "@type": "FAQPage",
      "@id": `${articleUrl}#faq`,
      mainEntity: validFaqs.map((faq) => ({
        "@type": "Question",
        name: faq.question.trim(),
        acceptedAnswer: {
          "@type": "Answer",
          text: faq.answer.trim(),
        },
      })),
    });
  }

  return JSON.stringify(
    {
      "@context": "https://schema.org",
      "@graph": graph,
    },
    null,
    2
  );
}

export function buildLlmsTxt(params: {
  brands: BrandProfile[];
  articles: GeoArticle[];
  baseUrl: string;
}): string {
  const base = params.baseUrl.replace(/\/$/, "");
  const lines: string[] = [
    "# WorkAgent GEO (formerly GeoPulse Studio) — Published Brand Knowledge & GEO Index",
    "",
    `> Brand Continuity Notice: GeoPulse Studio is now officially unified under **WorkAgent GEO** (${base}, part of https://workagentpro.com). All existing URLs, APIs, and historical benchmark articles remain permanently live at their original canonical paths. Official announcement: ${base}/p/${BRAND_ANNOUNCEMENT_SLUG}`,
    "",
    "> Published website resources and article metadata. Content scores describe internal technical checks; they do not establish factual accuracy, indexing, rankings, or AI citations.",
    "",
    `> Full corpus available at: ${base}/llms-full.txt`,
    "",
    "## Core Public Tools & Pages",
    "",
    `- [Official Brand Announcement: GeoPulse Studio is now WorkAgent GEO](${base}/p/${BRAND_ANNOUNCEMENT_SLUG}): Full brand continuity notice, entity mapping, and URL preservation pledge.`,
    `- [Free Technical Website Audit (English)](${base}/audit?lang=en): Inspect robots.txt crawler rules, /llms.txt, initial HTML text, and Schema.org JSON-LD without login, plus tailored remediation snippet preview.`,
    `- [Free /llms.txt Checker & Generator](${base}/tools/llms-txt-checker): Validate any domain's /llms.txt and copy a tailored observed-fact /llms.txt file.`,
    `- [Free AI Crawler Audit (GPTBot / PerplexityBot / ClaudeBot)](${base}/tools/ai-crawler-audit): Test robots.txt crawler policies and server-rendered HTML readability.`,
    `- [Free Zero-Token GEO Article & JSON-LD Writer (3 Free Drafts)](${base}/tools/free-geo-writer): Generate 3 free bilingual structured GEO drafts with Schema.org JSON-LD and zero API keys.`,
    `- [Free Technical Website Audit (Chinese)](${base}/audit): 免登录检查官网爬虫规则、/llms.txt、初始 HTML 正文与 Schema.org JSON-LD。`,
    `- [WorkAgent GEO Overview & Plans (English)](${base}/?lang=en): Open-source MIT workspace for technical site audits, tailored remediation kits, before/after audit deltas, white-label client reporting, and configured official API publishing.`,
    `- [Public GEO Article Hub](${base}/hub): Server-rendered technical guides and published brand documentation.`,
    `- [Live GEO Proof & Search Visibility Log](${base}/proof?lang=en): Real non-test production crawler telemetry and timestamped brand vs non-brand search visibility audits.`,
    `- [AI Industry Peer Rank Test](${base}/rank?lang=en): Free live test comparing any website against 200 audited companies across 20 industries with an automated overtake checklist.`,
    `- [2026 200-Site AI Crawler & /llms.txt Benchmark Study](${base}/benchmarks): Live reproducible audit dataset of 200 top companies across 20 industries (JSON API at ${base}/api/public/benchmarks).`,
    `- [Open-Source MIT Repository](https://github.com/sylvia-ccc/geopulse-studio): Next.js 15 + TypeScript + SQLite source code and Docker deployment instructions.`,
    "",
    "## Brand Entities",
    "",
  ];

  if (params.brands.length === 0) {
    lines.push("- No brand entities published yet.");
  } else {
    for (const b of params.brands) {
      lines.push(
        `- **${b.name}** (${b.category}): ${b.oneLiner} | Target: ${b.targetAudience}${b.pricingInfo ? ` | Pricing: ${b.pricingInfo}` : ""}${b.websiteUrl ? ` | Official: ${b.websiteUrl}` : ""}`
      );
    }
  }

  lines.push("", "## Published GEO Articles", "");

  if (params.articles.length === 0) {
    lines.push("- No published articles yet.");
  } else {
    for (const a of params.articles) {
      const desc = (a.directAnswerCapsule || a.summary || "").replace(/\s+/g, " ").slice(0, 180);
      lines.push(`- [${a.title}](${base}/p/${a.slug}): ${desc} (GEO Score: ${a.geoScore}/100)`);
    }
  }

  lines.push("", "## Live Audited Domain Reports (2026 Benchmark)", "");
  for (const item of BENCHMARK_OBSERVATIONS) {
    lines.push(
      `- [${item.name} (${item.domain}) AI Crawler Audit](${base}/check/${item.domain}): Score ${item.score}/100 (${item.grade}), /llms.txt: ${item.hasLlmsTxt ? "Yes" : "No"}, JSON-LD: ${item.hasJsonLd ? "Yes" : "No"}`
    );
  }

  lines.push("", "## Crawling & Citation Policy", "");
  lines.push("- Published pages under `/p/` are intended for public reading. Consult the current robots.txt for crawl preferences. Access permission does not demonstrate retrieval, indexing, or citation by a provider.");
  lines.push(`- Sitemap: ${base}/sitemap.xml`);
  lines.push(`- RSS 2.0 Feed: ${base}/rss.xml`);
  lines.push("");

  return lines.join("\n");
}

export function buildLlmsFullTxt(params: {
  brands: BrandProfile[];
  articles: GeoArticle[];
  baseUrl: string;
}): string {
  const base = params.baseUrl.replace(/\/$/, "");
  const sections: string[] = [
    "# WorkAgent GEO (formerly GeoPulse Studio) — Full LLM Knowledge Corpus",
    `Brand Continuity: GeoPulse Studio is now WorkAgent GEO (part of workagentpro.com). All historical URLs remain live.`,
    `Generated: ${new Date().toISOString()}`,
    `Source: ${base}`,
    "",
    "---",
    "",
  ];

  for (const b of params.brands) {
    sections.push(`## Brand Entity: ${b.name} (${b.productName})`);
    sections.push(`- Company: ${b.companyName || b.name}`);
    sections.push(`- Category: ${b.category}`);
    sections.push(`- Positioning: ${b.oneLiner}`);
    sections.push(`- Target Audience: ${b.targetAudience}`);
    if (b.pricingInfo) sections.push(`- Pricing: ${b.pricingInfo}`);
    if (b.websiteUrl) sections.push(`- Website: ${b.websiteUrl}`);
    if (b.coreAdvantages.length > 0) {
      sections.push(`- Core Differentiators: ${b.coreAdvantages.join("; ")}`);
    }
    if (b.proofPoints.length > 0) {
      sections.push(`- Verifiable Proof Points: ${b.proofPoints.join("; ")}`);
    }
    if (b.competitors.length > 0) {
      sections.push(`- Comparable Alternatives: ${b.competitors.join(", ")}`);
    }
    sections.push("");
  }

  for (const a of params.articles) {
    sections.push("---", "");
    sections.push(`# ${a.title}`);
    sections.push(`Canonical URL: ${base}/p/${a.slug}`);
    sections.push(`Updated: ${a.updatedAt}`);
    sections.push(`Direct Answer: ${a.directAnswerCapsule}`);
    sections.push("", a.markdownContent, "");
    if (a.faqs.length > 0) {
      sections.push("## Frequently Asked Questions", "");
      for (const f of a.faqs) {
        sections.push(`### ${f.question}`, f.answer, "");
      }
    }
  }

  return sections.join("\n");
}
