import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { NextRequest } from "next/server";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { SiteGeoAuditResult } from "@/lib/geo/site-auditor";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "geopulse-v88-"));
process.env.GEOPULSE_DB_PATH = path.join(tmpDir, "v88.sqlite");
process.env.SESSION_SECRET = "v88-test-session-secret-0123456789abcdef";
process.env.ADMIN_EMAIL = "owner-v88@geopulse.test";

const dbMod = await import("@/lib/db");
const outreachLib = await import("@/lib/outreach");
const harvestLib = await import("@/lib/auto-prospect-harvest");
const adminLeadsRoute = await import("@/app/api/admin/leads/route");

function makeSampleAudit(domain = "acme-robotics.io"): SiteGeoAuditResult {
  return {
    targetUrl: `https://${domain}`,
    origin: `https://${domain}`,
    auditedAt: new Date().toISOString(),
    httpStatus: 200,
    ttfbMs: 320,
    overallScore: 48,
    grade: "D",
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
      wordCount: 420,
      h1Count: 1,
      h2Count: 4,
      tableCount: 1,
    },
    botPermissions: [
      { bot: "OAI-SearchBot", engine: "ChatGPT Search", allowed: true, rule: "Allow: /" },
      { bot: "PerplexityBot", engine: "Perplexity", allowed: true, rule: "Allow: /" },
      { bot: "GPTBot", engine: "OpenAI", allowed: false, rule: "Disallow: /" },
    ],
    recommendations: [
      {
        severity: "critical",
        title: "Deploy /llms.txt",
        detail: "Missing /llms.txt root file for AI crawlers",
      },
    ],
    extractedMeta: {
      title: "Acme Robotics | Industrial AI Automation",
      description: "Industrial robotics automation platform",
      h1: "Acme Robotics",
      llmsPreview: "",
    },
  };
}

describe("v8.8.0 Brand-Unified Diagnosis Emails & Auto-Harvest 1-Click CRM Queue", () => {
  let adminApiKey = "";
  let memberApiKey = "";

  beforeEach(() => {
    vi.restoreAllMocks();
    const db = dbMod.getDb();
    db.exec(`
      DELETE FROM outreach_leads;
      DELETE FROM email_send_attempts;
      DELETE FROM site_settings;
      DELETE FROM users WHERE email != 'demo@geopulse.ai';
    `);
    const owner = dbMod.provisionConfiguredOwner({
      email: "owner-v88@geopulse.test",
      password: "OwnerV88SuperLongPassword123!",
      name: "Owner v88",
      migrateDemoWorkspace: false,
    }).user;
    adminApiKey = owner.apiKey;

    const member = dbMod.createUser({
      email: "member-v88@example.com",
      password: "MemberPassword123!",
      name: "Member",
      company: "Test Co",
      plan: "free",
    });
    memberApiKey = member.apiKey;
  });

  afterAll(() => {
    vi.restoreAllMocks();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it("normalizes legacy GeoPulse / GeoPulse Research sender names to WorkAgent GEO everywhere", () => {
    expect(outreachLib.normalizeEmailSenderName("")).toBe("WorkAgent GEO");
    expect(outreachLib.normalizeEmailSenderName("GeoPulse")).toBe("WorkAgent GEO");
    expect(outreachLib.normalizeEmailSenderName("GeoPulse Studio")).toBe("WorkAgent GEO");
    expect(outreachLib.normalizeEmailSenderName("GeoPulse Research")).toBe("WorkAgent GEO");
    expect(outreachLib.normalizeEmailSenderName("Custom Agency")).toBe("Custom Agency");

    // Even if legacy value sits directly in site_settings, getOutreachEmailConfig returns WorkAgent GEO
    dbMod
      .getDb()
      .prepare(
        "INSERT OR REPLACE INTO site_settings (key, value) VALUES ('outreach_fromName', 'GeoPulse Research')"
      )
      .run();
    expect(outreachLib.getOutreachEmailConfig().fromName).toBe("WorkAgent GEO");

    // buildPersonalizedAuditEmail also forces legacy brand names to WorkAgent GEO
    const zh = outreachLib.buildPersonalizedAuditEmail({
      companyName: "星海机器人",
      contactName: "",
      websiteUrl: "https://acme-robotics.io",
      segment: "saas_growth",
      auditScore: 48,
      auditGrade: "D",
      auditMissing: ["缺失 /llms.txt"],
      baseUrl: "https://geo.workagentpro.com",
      senderBrand: "GeoPulse Research",
      locale: "zh",
      reportUrl: "https://geo.workagentpro.com/r/audit/lead_1?token=abc",
      isProactiveOutreach: true,
    });
    expect(zh.body).toContain("WorkAgent GEO");
    expect(zh.body).not.toMatch(/GeoPulse/i);
    expect(zh.body).not.toContain("订阅完整诊断报告");
    expect(zh.body).toContain("/r/audit/lead_1?token=abc");
  });

  it("ignores retina/media asset filenames like @2x.mp4 and @3x.webp when extracting public emails", async () => {
    const searchLib = await import("@/lib/public-contact-search");
    const html = `
      <video src="/assets/video-slackbot-big-mode@2x.mp4"></video>
      <img srcset="/img/hero@3x.webp 3x, /img/logo@2x.png 2x" />
      <a href="mailto:bd@clean-company.io">Contact BD</a>
    `;
    const emails = searchLib.extractPublicEmailsFromText(html);
    expect(emails).toEqual(["bd@clean-company.io"]);
  });

  it("auto-harvests audited external sites (website + LinkedIn link + RDAP) into ready-to-send 1-click CRM queue", async () => {
    // Skips self domain and major search giants
    expect(harvestLib.shouldAutoHarvestDomain("https://geo.workagentpro.com")).toBe(false);
    expect(harvestLib.shouldAutoHarvestDomain("https://www.baidu.com")).toBe(false);
    expect(harvestLib.shouldAutoHarvestDomain("https://acme-robotics.io")).toBe(true);

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url === "https://acme-robotics.io") {
        return new Response(
          `<html><head><title>Acme Robotics | AI</title></head><body>
            <a href="https://www.linkedin.com/company/acme-robotics/">LinkedIn</a>
            <a href="/contact">Contact Us</a>
          </body></html>`,
          { status: 200, headers: { "content-type": "text/html" } }
        );
      }
      if (url === "https://acme-robotics.io/contact") {
        return new Response(
          `<html><body>Business inquiries: bd@acme-robotics.io</body></html>`,
          { status: 200, headers: { "content-type": "text/html" } }
        );
      }
      if (url === "https://rdap.org/domain/acme-robotics.io") {
        return new Response(
          JSON.stringify({
            entities: [
              {
                vcardArray: [
                  "vcard",
                  [["email", {}, "text", "partnerships@acme-robotics.io"]],
                ],
              },
            ],
          }),
          { status: 200, headers: { "content-type": "application/json" } }
        );
      }
      return new Response("Not Found", { status: 404 });
    });

    const audit = makeSampleAudit("acme-robotics.io");
    const harvestRes = await harvestLib.autoHarvestAuditedDomainProspect({
      fullAudit: audit,
      baseUrl: "https://geo.workagentpro.com",
      locale: "zh",
      force: true,
    });

    expect(harvestRes.harvested).toBe(true);
    expect(harvestRes.leadId).toBeTruthy();
    expect(["bd@acme-robotics.io", "partnerships@acme-robotics.io"]).toContain(
      harvestRes.emailFound
    );

    const saved = outreachLib.getOutreachLeadById(harvestRes.leadId!);
    expect(saved).not.toBeNull();
    expect(saved?.source).toBe("auto_audit_harvest");
    expect(saved?.status).toBe("audited");
    expect(saved?.sourceUrl).toContain("linkedin.com/company/acme-robotics");
    const snapRow = dbMod
      .getDb()
      .prepare("SELECT audit_snapshot_json FROM outreach_leads WHERE id = ?")
      .get(harvestRes.leadId!) as { audit_snapshot_json?: string } | undefined;
    expect(snapRow?.audit_snapshot_json).toContain("acme-robotics.io");
    expect(saved?.emailBody).toContain("WorkAgent GEO");
    expect(saved?.emailBody).not.toMatch(/GeoPulse/i);
    expect(saved?.emailBody).toContain("/r/audit/");

    // GET /api/admin/leads surfaces both discovered sendable emails (bd@ + partnerships@) in ready-to-send queue
    const listRes = await adminLeadsRoute.GET(
      new NextRequest("https://geo.workagentpro.com/api/admin/leads", {
        headers: { "x-api-key": adminApiKey },
      })
    );
    expect(listRes.status).toBe(200);
    const listJson = await listRes.json();
    expect(listJson.readyToSendCount).toBe(2);
    expect(listJson.autoHarvestedCount).toBe(2);
    expect(listJson.leads[0].readyToSend).toBe(true);

    // Once marked contacted, subsequent auto-harvest must preserve lead without overwriting
    dbMod
      .getDb()
      .prepare("UPDATE outreach_leads SET status = 'contacted' WHERE id = ?")
      .run(harvestRes.leadId!);
    const secondRun = await harvestLib.autoHarvestAuditedDomainProspect({
      fullAudit: audit,
      baseUrl: "https://geo.workagentpro.com",
      locale: "zh",
      force: true,
    });
    expect(secondRun.harvested).toBe(false);
    expect(secondRun.reason).toBe("preserved_contacted");
  });

  it("blocks non-admin access to sync_audited_prospects and succeeds for admin", async () => {
    const denied = await adminLeadsRoute.POST(
      new NextRequest("https://geo.workagentpro.com/api/admin/leads", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-api-key": memberApiKey },
        body: JSON.stringify({ action: "sync_audited_prospects", limit: 3 }),
      })
    );
    expect(denied.status).toBe(403);

    const allowed = await adminLeadsRoute.POST(
      new NextRequest("https://geo.workagentpro.com/api/admin/leads", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-api-key": adminApiKey },
        body: JSON.stringify({ action: "sync_audited_prospects", limit: 3 }),
      })
    );
    expect(allowed.status).toBe(200);
    const json = await allowed.json();
    expect(json.ok).toBe(true);
    expect(json.scannedCount).toBe(0);
  });
});
