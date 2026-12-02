import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { NextRequest } from "next/server";
import { afterAll, beforeEach, describe, expect, it } from "vitest";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "geopulse-v83-"));
process.env.GEOPULSE_DB_PATH = path.join(tmpDir, "v83.sqlite");
process.env.SESSION_SECRET = "v83-test-session-secret-0123456789abcdef";
process.env.ADMIN_EMAIL = "owner-v83@geopulse.test";

const dbMod = await import("@/lib/db");
const whiteLabel = await import("@/lib/white-label");
const outreach = await import("@/lib/outreach");
const telemetry = await import("@/lib/telemetry");
const captureRoute = await import("@/app/api/public/capture-lead/route");

describe("v8.3.0 Printable PDF Audit Diagnosis Report & Lead Magnet Hook", () => {
  beforeEach(() => {
    const db = dbMod.getDb();
    db.exec(`
      DELETE FROM outreach_leads;
      DELETE FROM users WHERE email != 'demo@geopulse.ai';
    `);
    dbMod.provisionConfiguredOwner({
      email: "owner-v83@geopulse.test",
      password: "OwnerV83SuperLongPassword123!",
      name: "Owner v83",
      migrateDemoWorkspace: false,
    });
  });

  afterAll(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it("signs and strictly verifies per-lead audit PDF tokens", () => {
    const token = whiteLabel.signAuditReportToken("lead_abc123", "buyer@company.com");
    expect(whiteLabel.verifyAuditReportToken("lead_abc123", "buyer@company.com", token)).toBe(true);
    expect(whiteLabel.verifyAuditReportToken("lead_abc123", "BUYER@COMPANY.COM", token)).toBe(true);
    expect(whiteLabel.verifyAuditReportToken("lead_other", "buyer@company.com", token)).toBe(false);
    expect(whiteLabel.verifyAuditReportToken("lead_abc123", "other@company.com", token)).toBe(false);
    expect(whiteLabel.verifyAuditReportToken("lead_abc123", "buyer@company.com", "invalid-token")).toBe(false);
  });

  it("persists sanitized reportSnapshot on capture-lead and returns a verified /r/audit PDF link", async () => {
    const auditToken = telemetry.signAuditReceipt({
      websiteUrl: "https://example-b2b.com",
      auditScore: 52,
      auditGrade: "C",
      auditMissing: ["Missing /llms.txt", "Missing JSON-LD"],
    });

    const req = new NextRequest("https://geo.workagentpro.com/api/public/capture-lead", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-forwarded-for": "198.51.100.83",
      },
      body: JSON.stringify({
        email: "founder@example-b2b.com",
        companyName: "Example B2B",
        contactIntent: "audit_followup",
        locale: "zh",
        consent: true,
        auditToken,
        reportSnapshot: {
          origin: "https://example-b2b.com",
          targetUrl: "https://spoofed-should-be-overwritten.evil",
          ttfbMs: 240,
          botPermissions: [
            { bot: "OAI-SearchBot", engine: "ChatGPT Search", allowed: true },
            { bot: "GPTBot", engine: "OpenAI", allowed: false },
          ],
          checks: [
            { id: "llms", label: "/llms.txt", passed: false, detail: "HTTP 404" },
          ],
          topRecommendations: [
            { severity: "high", title: "补齐 /llms.txt", detail: "放在根目录" },
          ],
          industryPk: {
            sectorCategory: "geo_platforms",
            sectorNameZh: "GEO 与 AI 搜索平台",
            sectorNameEn: "GEO & AI Visibility Platforms",
            sectorAvgScore: 86,
            sectorLlmsPct: 77,
            leaderName: "Otterly.AI",
            leaderDomain: "otterly.ai",
            leaderScore: 100,
            scoreGap: 48,
            potentialScore: 95,
            businessSummaryZh: "落后榜首 48 分",
            businessSummaryEn: "48 pts behind leader",
          },
        },
      }),
    });

    const res = await captureRoute.POST(req);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.ok).toBe(true);
    expect(data.reportUrl).toMatch(/^https?:\/\/[^/]+\/r\/audit\/lead_/);

    const parsedUrl = new URL(data.reportUrl);
    const leadId = parsedUrl.pathname.split("/").pop() || "";
    const token = parsedUrl.searchParams.get("token") || "";
    expect(whiteLabel.verifyAuditReportToken(leadId, "founder@example-b2b.com", token)).toBe(true);

    const snap = outreach.getOutreachLeadAuditSnapshot(leadId);
    expect(snap).not.toBeNull();
    expect(snap?.targetUrl).toBe("https://example-b2b.com");
    expect(snap?.overallScore).toBe(52);
    expect(snap?.botPermissions?.GPTBot).toBe("blocked");
  });

  it("includes the PDF diagnosis link in Chinese & English emails without credit clutter in ZH", () => {
    const pdfUrl = "https://geo.workagentpro.com/r/audit/lead_demo?token=abcdef1234567890";
    const zh = outreach.buildPersonalizedAuditEmail({
      companyName: "星辰制造",
      contactName: "李总",
      websiteUrl: "https://xingchen.cn",
      segment: "saas_growth",
      auditScore: 48,
      auditGrade: "D",
      auditMissing: ["Missing /llms.txt"],
      baseUrl: "https://geo.workagentpro.com",
      senderBrand: "WorkAgent GEO",
      locale: "zh",
      reportUrl: pdfUrl,
    });
    expect(zh.subject).toContain("PDF");
    expect(zh.body).toContain(pdfUrl);
    expect(zh.body).not.toContain("+10 积分");
    expect(zh.body).toContain("¥499");
  });
});
