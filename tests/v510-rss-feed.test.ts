import fs from "fs";
import os from "os";
import path from "path";
import { afterAll, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "geopulse-v510-rss-"));
process.env.GEOPULSE_DB_PATH = path.join(tmpDir, "geopulse.sqlite");

afterAll(() => {
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

describe("v5.10.0 RSS 2.0 feed (/rss.xml) and /llms.txt autodiscovery", () => {
  it("serves valid XML RSS 2.0 with published articles, CDATA HTML, and XML-safe escaping", async () => {
    const { createArticle, createBrand, createUser } = await import("@/lib/db");
    const { GET } = await import("@/app/rss.xml/route");

    const user = createUser({
      email: "rss-test@example.com",
      name: "RSS Tester",
      password: "TestPassword123!",
    });
    const brand = createBrand(user.id, {
      name: "GeoPulse Studio",
      companyName: "GeoPulse",
      productName: "GeoPulse Studio",
      category: "GEO Platform",
      oneLiner: "Open-source GEO audit & publishing engine",
      targetAudience: "SaaS teams",
      coreAdvantages: ["Fast audit"],
      proofPoints: ["Live 30-site benchmark"],
      pricingInfo: "Free & Pro",
      competitors: [],
      websiteUrl: "https://geo.workagentpro.com",
      forbiddenWords: [],
      regionFocus: "Global",
    });
    createArticle(user.id, {
      brandId: brand.id,
      title: "AI Crawler & <RSS> Benchmark 2026",
      slug: "ai-crawler-rss-benchmark-2026",
      archetype: "case_benchmark",
      targetKeyword: "AI crawler RSS",
      targetEngines: ["chatgpt", "perplexity"],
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
      targetChannel: "geo_hub",
      generationMode: "builtin",
      summary: "Benchmarking AI crawlers & RSS syndication.",
      directAnswerCapsule: "RSS 2.0 feeds improve crawler freshness & multi-platform syndication.",
      markdownContent: "## Findings\n\n- Works cleanly with CDATA ]]> edge cases.",
      faqs: [],
      comparisonTable: null,
      jsonLd: "{}",
      geoScore: 96,
      dimensionScores: {
        directAnswer: 96,
        entityClarity: 96,
        structuredBlocks: 96,
        verifiableFacts: 96,
        faqCoverage: 96,
        neutralAuthority: 96,
        machineSchema: 96,
        channelFit: 96,
      },
      engineScores: { doubao: 96, deepseek: 96, chatgpt: 96, perplexity: 96, gemini: 96 },
      status: "published",
      publishedAt: new Date("2026-11-30T06:00:00Z").toISOString(),
    });

    const req = new NextRequest("https://geo.workagentpro.com/rss.xml", {
      headers: {
        host: "geo.workagentpro.com",
        "x-forwarded-proto": "https",
        "x-geopulse-test": "1",
      },
    });
    const res = await GET(req);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("application/rss+xml");

    const xml = await res.text();
    expect(xml).toContain('<?xml version="1.0" encoding="UTF-8"?>');
    expect(xml).toContain('<rss version="2.0"');
    expect(xml).toContain('href="https://geo.workagentpro.com/rss.xml"');
    expect(xml).toContain("AI Crawler &amp; &lt;RSS&gt; Benchmark 2026");
    expect(xml).toContain("https://geo.workagentpro.com/p/ai-crawler-rss-benchmark-2026");
    expect(xml).not.toContain("CDATA ]]>");
  });

  it("advertises /rss.xml inside /llms.txt", async () => {
    const { buildLlmsTxt } = await import("@/lib/geo/schema");
    const txt = buildLlmsTxt({
      brands: [],
      articles: [],
      baseUrl: "https://geo.workagentpro.com",
    });
    expect(txt).toContain("RSS 2.0 Feed: https://geo.workagentpro.com/rss.xml");
  });
});
