import fs from "fs";
import os from "os";
import path from "path";
import { afterAll, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "geopulse-v512-test-"));
process.env.GEOPULSE_DB_PATH = path.join(tmpDir, "geopulse.sqlite");

afterAll(() => {
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

describe("v5.12.0 Inline Quick Audit Bar & Semantic Keyword SEO Slugs", () => {
  it("normalizes user domain input and builds auto-run /audit redirect href with UTM attribution", async () => {
    const { buildInlineAuditRedirectHref, normalizeAuditInputUrl } = await import(
      "@/components/InlineQuickAuditBar"
    );

    expect(normalizeAuditInputUrl("supabase.com")).toBe("https://supabase.com");
    expect(normalizeAuditInputUrl("https://openai.com/docs")).toBe("https://openai.com/docs");
    expect(normalizeAuditInputUrl("   ")).toBe("");

    const enHref = buildInlineAuditRedirectHref({
      rawUrl: "figma.com",
      locale: "en",
      campaignSlug: "oai-searchbot-vs-gptbot",
    });
    expect(enHref).toContain("/audit?");
    expect(enHref).toContain("url=https%3A%2F%2Ffigma.com");
    expect(enHref).toContain("auto=1");
    expect(enHref).toContain("lang=en");
    expect(enHref).toContain("utm_source=article_inline");
    expect(enHref).toContain("utm_campaign=oai-searchbot-vs-gptbot");

    const zhHref = buildInlineAuditRedirectHref({
      rawUrl: "",
      locale: "zh",
      campaignSlug: "geo-audit-cn",
    });
    expect(zhHref).not.toContain("auto=1");
    expect(zhHref).toContain("lang=zh");
  });

  it("generates keyword-rich semantic ASCII slugs for English, Chinese, and explicit imports", async () => {
    const { buildSemanticArticleSlug } = await import("@/lib/geo/schema");

    expect(
      buildSemanticArticleSlug({
        title: "OAI-SearchBot vs GPTBot: How Top SaaS Sites Configure robots.txt (2026)",
        targetKeyword: "OAI-SearchBot robots.txt",
        brandName: "GeoPulse Studio",
      })
    ).toBe("oai-searchbot-vs-gptbot-how-top-saas-sites-configure-robots-txt");

    expect(
      buildSemanticArticleSlug({
        explicitSlug: "Custom_Slug / llms.txt 2026!",
        title: "Ignored title",
      })
    ).toBe("custom-slug-llms-txt-2026");

    const zhSlug = buildSemanticArticleSlug({
      title: "2026 企业官网 AI 爬虫体检与 /llms.txt 实战指南",
      targetKeyword: "AI 爬虫体检 llms.txt GEO",
      brandName: "GeoPulse Studio",
    });
    expect(zhSlug).toContain("2026");
    expect(zhSlug).toContain("llms-txt");
    expect(zhSlug).toContain("geo");
  });

  it("uses semantic slugs and supports optional status/faqs in POST /api/articles/import", async () => {
    const { createBrand, createUser } = await import("@/lib/db");
    const { POST } = await import("@/app/api/articles/import/route");

    const user = createUser({
      email: "slug-owner@example.com",
      name: "Slug Owner",
      password: "TestPassword123!",
    });
    const brand = createBrand(user.id, {
      name: "GeoPulse Studio",
      companyName: "GeoPulse",
      productName: "GeoPulse Studio",
      category: "GEO Platform",
      oneLiner: "Open-source GEO engine",
      targetAudience: "SaaS teams",
      coreAdvantages: ["Fast audit"],
      proofPoints: ["30-site benchmark"],
      pricingInfo: "Free & Pro",
      competitors: [],
      websiteUrl: "https://geo.workagentpro.com",
      forbiddenWords: [],
      regionFocus: "Global",
    });

    const req = new NextRequest("https://geo.workagentpro.com/api/articles/import", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${user.apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        brandId: brand.id,
        title: "Free Open-Source llms.txt Validator for SaaS Docs (2026 Guide)",
        targetKeyword: "open source llms.txt validator",
        directAnswerCapsule: "Verify /llms.txt Content-Type and robots.txt rules in 3 seconds.",
        markdownContent:
          "## Why Validate /llms.txt\n\nSingle-page apps often return HTML soft-200 responses for /llms.txt.",
        faqs: [{ question: "Is it free?", answer: "Yes, MIT open-source and no signup required." }],
        status: "published",
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(201);
    const data = await res.json();
    expect(data.article.slug).toBe("free-open-source-llms-txt-validator-for-saas-docs-2026-guide");
    expect(data.article.status).toBe("published");
    expect(data.article.faqs).toHaveLength(1);
    expect(data.article.directAnswerCapsule).toContain("3 seconds");
  });
});
