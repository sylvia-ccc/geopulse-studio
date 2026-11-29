import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { NextRequest } from "next/server";
import type { SiteGeoAuditResult } from "@/lib/geo/site-auditor";

const mockSiteAudit = vi.hoisted(() => vi.fn());
vi.mock("@/lib/geo/site-auditor", () => ({ runLiveSiteGeoAudit: mockSiteAudit }));

process.env.GEOPULSE_DB_PATH = path.join(
  fs.mkdtempSync(path.join(os.tmpdir(), "geopulse-v53-")),
  "v53.sqlite"
);
process.env.ADMIN_EMAIL = "owner@v53.example";

const db = await import("@/lib/db");
const remediation = await import("@/lib/geo/remediation-kit");
const historyLib = await import("@/lib/site-audit-history");
const siteAuditRoute = await import("@/app/api/site-audit/route");
const publicAuditRoute = await import("@/app/api/public/audit/route");
const outreachLeadsRoute = await import("@/app/api/outreach/leads/route");
const outreachLib = await import("@/lib/outreach");

let ownerId = "";
let ownerKey = "";

function sampleReport(overrides: Partial<SiteGeoAuditResult> = {}): SiteGeoAuditResult {
  return {
    targetUrl: "https://agency-client.example/",
    origin: "https://agency-client.example",
    auditedAt: "2026-11-29T12:00:00.000Z",
    overallScore: 42,
    grade: "D",
    httpStatus: 200,
    ttfbMs: 180,
    checks: {
      hasRobotsTxt: true,
      hasLlmsTxt: false,
      hasLlmsFullTxt: false,
      hasSitemapXml: true,
      hasTitle: true,
      hasMetaDescription: false,
      hasCanonical: false,
      hasJsonLd: false,
      jsonLdTypes: [],
      isSsrRich: true,
      wordCount: 650,
      h1Count: 1,
      h2Count: 3,
      tableCount: 0,
    },
    botPermissions: [
      { bot: "GPTBot", engine: "ChatGPT / OpenAI", allowed: false, rule: "显式禁止 GPTBot (Disallow: /)" },
      { bot: "PerplexityBot", engine: "Perplexity AI", allowed: true, rule: "通用规则放行" },
    ],
    extractedMeta: {
      title: "Northwind Analytics | B2B SaaS",
      description: "",
      h1: "Northwind Analytics",
      llmsPreview: "",
    },
    recommendations: [],
    ...overrides,
  };
}

beforeAll(() => {
  const provisioned = db.provisionConfiguredOwner({
    email: process.env.ADMIN_EMAIL!,
    password: "owner-v53-password-long-enough",
    name: "Owner v53",
    migrateDemoWorkspace: false,
  });
  ownerId = provisioned.user.id;
  ownerKey = provisioned.user.apiKey;
});

afterEach(() => {
  vi.clearAllMocks();
  vi.unstubAllEnvs();
});

describe("v5.3 remediation kit, audit history delta, and outreach CSV export", () => {
  it("generates observed-fact remediation snippets and honest Markdown playbook without fabricated claims", () => {
    const report = sampleReport();
    const kit = remediation.generateRemediationKit(report, "en");
    expect(kit.map((s) => s.id)).toEqual([
      "robots-txt",
      "llms-txt",
      "json-ld",
      "head-metadata",
    ]);
    expect(kit[0].code).toContain("User-agent: GPTBot");
    expect(kit[0].code).toContain("Google-Extended controls AI training/grounding");
    expect(kit[1].code).toContain("# Northwind Analytics");
    expect(kit[1].code).toContain("https://agency-client.example/");
    expect(kit[2].code).toContain('"@type": "Organization"');
    expect(kit[2].code).toContain('"name": "Northwind Analytics"');
    expect(kit[3].code).toContain('rel="canonical"');

    const md = remediation.buildRemediationPlaybookMarkdown(report, "en");
    expect(md).toContain("Northwind Analytics");
    expect(md).toContain("42/100 (D)");
    expect(md).toContain("do not prove crawling, indexing, rankings, AI citations, or revenue");
  });

  it("persists site audit snapshots and computes exact before/after score and check deltas", async () => {
    mockSiteAudit.mockResolvedValueOnce(sampleReport({ overallScore: 42, grade: "D" }));
    const res1 = await siteAuditRoute.POST(
      new NextRequest("https://geo.workagentpro.com/api/site-audit", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-api-key": ownerKey },
        body: JSON.stringify({ url: "https://agency-client.example/", locale: "en" }),
      })
    );
    expect(res1.status).toBe(200);
    const data1 = await res1.json();
    expect(data1.comparison).toBeNull();
    expect(data1.remediationKit).toHaveLength(4);
    expect(data1.markdownPlaybook).toContain("Northwind Analytics");

    // Re-audit after fixing /llms.txt, JSON-LD, and unblocking GPTBot
    const improved = sampleReport({
      auditedAt: "2026-11-30T12:00:00.000Z",
      overallScore: 86,
      grade: "A",
      checks: {
        ...sampleReport().checks,
        hasLlmsTxt: true,
        hasJsonLd: true,
        jsonLdTypes: ["Organization", "WebSite"],
        hasMetaDescription: true,
        hasCanonical: true,
      },
      botPermissions: [
        { bot: "GPTBot", engine: "ChatGPT / OpenAI", allowed: true, rule: "显式放行 GPTBot" },
        { bot: "PerplexityBot", engine: "Perplexity AI", allowed: true, rule: "通用规则放行" },
      ],
    });
    mockSiteAudit.mockResolvedValueOnce(improved);
    const res2 = await siteAuditRoute.POST(
      new NextRequest("https://geo.workagentpro.com/api/site-audit", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-api-key": ownerKey },
        body: JSON.stringify({ url: "https://agency-client.example/", locale: "en" }),
      })
    );
    expect(res2.status).toBe(200);
    const data2 = await res2.json();
    expect(data2.comparison).toMatchObject({
      previousScore: 42,
      scoreDelta: 44,
    });
    expect(data2.comparison.newlyFixed).toEqual(
      expect.arrayContaining(["/llms.txt", "JSON-LD Schema", "Unblocked GPTBot"])
    );
    expect(data2.remediationKit).toHaveLength(0);

    const histRes = await siteAuditRoute.GET(
      new NextRequest("https://geo.workagentpro.com/api/site-audit?limit=10", {
        headers: { "x-api-key": ownerKey },
      })
    );
    expect(histRes.status).toBe(200);
    const histData = await histRes.json();
    expect(histData.history).toHaveLength(2);
    expect(historyLib.listSiteAuditSnapshots(ownerId, 10)).toHaveLength(2);
  });

  it("includes a single tailored remediation preview in public site audit responses", async () => {
    mockSiteAudit.mockResolvedValueOnce(sampleReport());
    const res = await publicAuditRoute.POST(
      new NextRequest("https://geo.workagentpro.com/api/public/audit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: "site", url: "https://agency-client.example/", locale: "en" }),
      })
    );
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.report.remediationTotalCount).toBe(4);
    expect(data.report.remediationPreview.id).toBe("robots-txt");
    expect(data.report.remediationPreview.code).toContain("User-agent: GPTBot");
  });

  it("exports outreach leads as formula-safe CSV", async () => {
    outreachLib.createOutreachLead(ownerId, {
      companyName: "=CMD('calc')",
      contactName: "+Alice",
      email: "alice@safe-agency.example",
      websiteUrl: "https://safe-agency.example",
      contactIntent: "agency_pilot",
      attribution: { source: "linkedin", medium: "invite", campaign: "q4-pilot" },
    });

    const csvRes = await outreachLeadsRoute.GET(
      new NextRequest("https://geo.workagentpro.com/api/outreach/leads?format=csv", {
        headers: { "x-api-key": ownerKey },
      })
    );
    expect(csvRes.status).toBe(200);
    expect(csvRes.headers.get("content-type")).toContain("text/csv");
    const text = await csvRes.text();
    expect(text).toContain("company_name,contact_name,email");
    // Formula injection neutralized with leading apostrophe
    expect(text).toContain(`"'=CMD('calc')","'+Alice","alice@safe-agency.example"`);
    expect(text).toContain(`"linkedin","invite","q4-pilot"`);
  });

  it("exposes homepage, bilingual audit tool, and disallow rules across sitemap.xml, robots.txt, and llms.txt", async () => {
    vi.stubEnv("APP_URL", "https://geo.workagentpro.com");
    const sitemapRoute = await import("@/app/sitemap.xml/route");
    const robotsRoute = await import("@/app/robots.txt/route");
    const schemaLib = await import("@/lib/geo/schema");

    const smRes = await sitemapRoute.GET(new NextRequest("https://geo.workagentpro.com/sitemap.xml"));
    expect(smRes.status).toBe(200);
    const smXml = await smRes.text();
    expect(smXml).toContain("<loc>https://geo.workagentpro.com/</loc>");
    expect(smXml).toContain("<loc>https://geo.workagentpro.com/?lang=en</loc>");
    expect(smXml).toContain("<loc>https://geo.workagentpro.com/audit</loc>");
    expect(smXml).toContain("<loc>https://geo.workagentpro.com/audit?lang=en</loc>");

    const rbRes = await robotsRoute.GET(new NextRequest("https://geo.workagentpro.com/robots.txt"));
    expect(rbRes.status).toBe(200);
    const rbTxt = await rbRes.text();
    expect(rbTxt).toContain("Allow: /audit");
    expect(rbTxt).toContain("Disallow: /app");
    expect(rbTxt).toContain("Disallow: /r/");

    const llmsTxt = schemaLib.buildLlmsTxt({
      brands: [],
      articles: [],
      baseUrl: "https://geo.workagentpro.com",
    });
    expect(llmsTxt).toContain("https://geo.workagentpro.com/audit?lang=en");
    expect(llmsTxt).toContain("https://geo.workagentpro.com/?lang=en");
  });
});
