import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it, vi, afterEach } from "vitest";
import { NextRequest } from "next/server";

const testDir = fs.mkdtempSync(path.join(os.tmpdir(), "geopulse-v58-test-"));
process.env.GEOPULSE_DB_PATH = path.join(testDir, "v58.sqlite");

const { renderGeoBadgeSvg, buildBadgeEmbedSnippets } = await import("@/lib/geo/badge");
const { GET: getBadgeRoute } = await import("@/app/api/badge/route");
const { GET: getBenchmarksRoute } = await import("@/app/api/public/benchmarks/route");
const { GET: getSitemapRoute } = await import("@/app/sitemap.xml/route");
const { BENCHMARK_OBSERVATIONS, computeBenchmarkSummary } = await import(
  "@/lib/geo/benchmarks-dataset"
);

describe("v5.8 30-Site GEO Benchmark Dataset & Dynamic Embeddable SVG Badges", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("renders XSS-safe SVG badges and clamps scores cleanly", async () => {
    const svg = renderGeoBadgeSvg({
      score: 140,
      grade: "S",
      label: '<script>alert("x")</script>',
    });
    expect(svg).toContain("100/100 · S");
    expect(svg).not.toContain("<script>");
    expect(svg).toContain("&lt;script&gt;");

    const res = await getBadgeRoute(
      new NextRequest("https://geo.workagentpro.com/api/badge?score=94&grade=S&label=GEO+Readiness")
    );
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("image/svg+xml");
    const body = await res.text();
    expect(body).toContain("94/100 · S");

    const embed = buildBadgeEmbedSnippets({
      origin: "https://example.com",
      score: 94,
      grade: "S",
    });
    expect(embed.markdown).toContain("https://geo.workagentpro.com/api/badge?score=94");
    expect(embed.markdown).toContain("utm_source=badge");
    expect(embed.html).toContain("<img src=");
  });

  it("serves the verified 200-site 20-industry benchmark dataset and indexes /benchmarks in /sitemap.xml", async () => {
    vi.stubEnv("APP_URL", "https://geo.workagentpro.com");
    expect(BENCHMARK_OBSERVATIONS).toHaveLength(200);
    const summary = computeBenchmarkSummary(BENCHMARK_OBSERVATIONS);
    expect(summary.sampleSize).toBe(200);
    expect(summary.llmsTxtPercent).toBeGreaterThan(0);
    expect(summary.llmsTxtPercent).toBeLessThanOrEqual(100);

    const apiRes = await getBenchmarksRoute();
    expect(apiRes.status).toBe(200);
    const json = await apiRes.json();
    expect(json.summary.sampleSize).toBe(200);
    expect(json.selfAuditReference.domain).toBe("geo.workagentpro.com");
    expect(json.sites).toHaveLength(200);
    expect(json.sites.some((s: { domain: string }) => s.domain === "deepseek.com")).toBe(true);
    expect(json.sites.some((s: { domain: string }) => s.domain === "anker.com")).toBe(true);
    expect(json.sites.some((s: { domain: string }) => s.domain === "siemens.com")).toBe(true);
    expect(json.sites.some((s: { domain: string }) => s.domain === "popmart.com")).toBe(true);
    expect(json.sites.some((s: { domain: string }) => s.domain === "tesla.com")).toBe(true);

    const smRes = await getSitemapRoute(
      new NextRequest("https://geo.workagentpro.com/sitemap.xml")
    );
    const xml = await smRes.text();
    expect(xml).toContain("https://geo.workagentpro.com/benchmarks");
    expect(xml).toContain("https://geo.workagentpro.com/benchmarks?lang=zh");
    expect(xml).toContain("https://geo.workagentpro.com/check/deepseek.com");
    expect(xml).toContain("https://geo.workagentpro.com/check/canva.com");
  });
});
