import fs from "fs";
import os from "os";
import path from "path";
import { afterAll, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "geopulse-v60-check-"));
process.env.GEOPULSE_DB_PATH = path.join(tmpDir, "geopulse.sqlite");

afterAll(() => {
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

describe("v6.0.0 Programmatic /check/[domain] pages, sitemap, and /llms.txt index", () => {
  it("resolves benchmark domains case-insensitively and strips www/protocol", async () => {
    const { BENCHMARK_OBSERVATIONS, findBenchmarkByDomain } = await import(
      "@/lib/geo/benchmarks-dataset"
    );
    expect(BENCHMARK_OBSERVATIONS.length).toBeGreaterThanOrEqual(30);
    expect(findBenchmarkByDomain("openai.com")?.name).toBe("OpenAI");
    expect(findBenchmarkByDomain("WWW.FIGMA.COM")?.gptBotAllowed).toBe(false);
    expect(findBenchmarkByDomain("https://supabase.com/")?.score).toBe(100);
    expect(findBenchmarkByDomain("unknown-nonexistent-domain.invalid")).toBeNull();
  });

  it("generates SEO metadata for /check/[domain] pages", async () => {
    const { generateMetadata } = await import("@/app/check/[domain]/page");
    const meta = await generateMetadata({ params: Promise.resolve({ domain: "figma.com" }) });
    expect(String(meta.title)).toContain("Figma");
    expect(String(meta.title)).toContain("/llms.txt");
    expect(String(meta.description)).toContain("GPTBot (Blocked)");
    expect(String(meta.description)).toContain("OAI-SearchBot (Allowed)");
  });

  it("includes all 30 /check/[domain] URLs in /sitemap.xml and /llms.txt", async () => {
    const { GET: getSitemap } = await import("@/app/sitemap.xml/route");
    const { buildLlmsTxt } = await import("@/lib/geo/schema");

    const req = new NextRequest("https://geo.workagentpro.com/sitemap.xml", {
      headers: { host: "geo.workagentpro.com", "x-forwarded-proto": "https" },
    });
    const res = await getSitemap(req);
    expect(res.status).toBe(200);
    const xml = await res.text();
    expect(xml).toContain("https://geo.workagentpro.com/check/openai.com");
    expect(xml).toContain("https://geo.workagentpro.com/check/figma.com");
    expect(xml).toContain("https://geo.workagentpro.com/check/supabase.com");

    const llms = buildLlmsTxt({ brands: [], articles: [], baseUrl: "https://geo.workagentpro.com" });
    expect(llms).toContain("https://geo.workagentpro.com/check/openai.com");
    expect(llms).toContain("https://geo.workagentpro.com/check/figma.com");
  });
});
