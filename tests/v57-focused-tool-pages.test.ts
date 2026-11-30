import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it, vi, afterEach } from "vitest";
import { NextRequest } from "next/server";

const testDir = fs.mkdtempSync(path.join(os.tmpdir(), "geopulse-v57-test-"));
process.env.GEOPULSE_DB_PATH = path.join(testDir, "v57.sqlite");

const { GET: getSitemap } = await import("@/app/sitemap.xml/route");
const { GET: getLlmsTxt } = await import("@/app/llms.txt/route");
const { metadata: llmsMeta } = await import("@/app/tools/llms-txt-checker/page");
const { metadata: crawlerMeta } = await import("@/app/tools/ai-crawler-audit/page");
const { metadata: writerMeta } = await import("@/app/tools/free-geo-writer/page");

describe("v5.7 Focused Non-Brand SEO Tool Landing Pages", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("exposes distinct canonical metadata for all 3 focused tool pages", () => {
    expect(llmsMeta.alternates?.canonical).toBe("/tools/llms-txt-checker");
    expect(crawlerMeta.alternates?.canonical).toBe("/tools/ai-crawler-audit");
    expect(writerMeta.alternates?.canonical).toBe("/tools/free-geo-writer");
  });

  it("indexes all 3 focused tool pages in /sitemap.xml and /llms.txt", async () => {
    vi.stubEnv("APP_URL", "https://geo.workagentpro.com");
    const smRes = await getSitemap(new NextRequest("https://geo.workagentpro.com/sitemap.xml"));
    const xml = await smRes.text();
    expect(xml).toContain("https://geo.workagentpro.com/tools/llms-txt-checker");
    expect(xml).toContain("https://geo.workagentpro.com/tools/ai-crawler-audit");
    expect(xml).toContain("https://geo.workagentpro.com/tools/free-geo-writer");

    const llmsRes = await getLlmsTxt(new NextRequest("https://geo.workagentpro.com/llms.txt"));
    const llms = await llmsRes.text();
    expect(llms).toContain("https://geo.workagentpro.com/tools/llms-txt-checker");
    expect(llms).toContain("https://geo.workagentpro.com/tools/ai-crawler-audit");
    expect(llms).toContain("https://geo.workagentpro.com/tools/free-geo-writer");
  });
});
