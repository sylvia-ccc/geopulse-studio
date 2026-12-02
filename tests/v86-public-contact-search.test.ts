import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { NextRequest } from "next/server";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "geopulse-v86-"));
process.env.GEOPULSE_DB_PATH = path.join(tmpDir, "v86.sqlite");
process.env.SESSION_SECRET = "v86-test-session-secret-0123456789abcdef";
process.env.ADMIN_EMAIL = "owner-v86@geopulse.test";

const dbMod = await import("@/lib/db");
const searchLib = await import("@/lib/public-contact-search");
const outreachLib = await import("@/lib/outreach");
const adminLeadsRoute = await import("@/app/api/admin/leads/route");

describe("v8.6.0 Multi-Source Public Contact Search & Editable Targeted Outreach", () => {
  let adminApiKey = "";

  beforeEach(() => {
    vi.restoreAllMocks();
    const db = dbMod.getDb();
    db.exec(`
      DELETE FROM outreach_leads;
      DELETE FROM email_send_attempts;
      DELETE FROM users WHERE email != 'demo@geopulse.ai';
    `);
    const owner = dbMod.provisionConfiguredOwner({
      email: "owner-v86@geopulse.test",
      password: "OwnerV86SuperLongPassword123!",
      name: "Owner v86",
      migrateDemoWorkspace: false,
    }).user;
    adminApiKey = owner.apiKey;
  });

  afterAll(() => {
    vi.restoreAllMocks();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it("extracts plain, HTML-encoded, and obfuscated public business emails while filtering noise", () => {
    const sample = `
      Contact: bd&#64;acme-cloud.io |
      Sales: sales [at] acme-cloud (dot) io |
      Ignore: noreply@acme-cloud.io logo@2x.png trace@sentry.io demo@example.com
    `;
    const emails = searchLib.extractPublicEmailsFromText(sample);
    expect(emails).toContain("bd@acme-cloud.io");
    expect(emails).toContain("sales@acme-cloud.io");
    expect(emails).not.toContain("noreply@acme-cloud.io");
    expect(emails).not.toContain("logo@2x.png");
    expect(emails).not.toContain("trace@sentry.io");
    expect(emails).not.toContain("demo@example.com");
  });

  it("searches multiple public sources (site pages + llms.txt + GitHub org) and sends custom targeted email", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url === "https://cloudnova.io") {
        return new Response(
          `<html><body><a href="/contact-us">Contact</a><a href="mailto:hello@cloudnova.io">Email</a></body></html>`,
          { status: 200, headers: { "content-type": "text/html" } }
        );
      }
      if (url === "https://cloudnova.io/contact-us") {
        return new Response(
          `<html><body>Partnerships: bd@cloudnova.io · Legal: legal@cloudnova.io</body></html>`,
          { status: 200, headers: { "content-type": "text/html" } }
        );
      }
      if (url === "https://cloudnova.io/llms.txt") {
        return new Response(`# CloudNova\nContact: sales@cloudnova.io`, {
          status: 200,
          headers: { "content-type": "text/plain" },
        });
      }
      if (url === "https://api.github.com/orgs/cloudnova") {
        return new Response(
          JSON.stringify({
            email: "team@cloudnova.io",
            blog: "https://cloudnova.io",
            html_url: "https://github.com/cloudnova",
          }),
          { status: 200, headers: { "content-type": "application/json" } }
        );
      }
      if (url === "https://api.resend.com/emails") {
        return new Response(JSON.stringify({ id: "re_v86_custom_001" }), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }
      return new Response("Not Found", { status: 404 });
    });

    const searchRes = await adminLeadsRoute.POST(
      new NextRequest("https://geo.workagentpro.com/api/admin/leads", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-api-key": adminApiKey,
        },
        body: JSON.stringify({
          action: "search_public_contacts",
          query: "cloudnova.io",
          runAudit: false,
        }),
      })
    );
    expect(searchRes.status).toBe(200);
    const searchData = await searchRes.json();
    expect(searchData.ok).toBe(true);
    const foundEmails = searchData.result.contacts.map((c: { email: string }) => c.email);
    expect(foundEmails).toContain("bd@cloudnova.io");
    expect(foundEmails).toContain("sales@cloudnova.io");
    expect(foundEmails).toContain("hello@cloudnova.io");
    expect(foundEmails).toContain("team@cloudnova.io");
    // Compliance/legal addresses like legal@ must be filtered out of sendable contacts into blockedContacts
    expect(foundEmails).not.toContain("legal@cloudnova.io");
    const blockedEmails = (searchData.result.blockedContacts || []).map((c: { email: string }) => c.email);
    expect(blockedEmails).toContain("legal@cloudnova.io");

    // Promote chosen email, draft editable email, and dispatch custom targeted copy
    const promoteRes = await adminLeadsRoute.POST(
      new NextRequest("https://geo.workagentpro.com/api/admin/leads", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-api-key": adminApiKey,
        },
        body: JSON.stringify({
          action: "promote_prospect",
          websiteUrl: "https://cloudnova.io",
          companyName: "CloudNova",
          preferredEmail: "bd@cloudnova.io",
          auditScore: 44,
          auditGrade: "D",
        }),
      })
    );
    const promoteData = await promoteRes.json();
    expect(promoteData.ok).toBe(true);
    expect(promoteData.lead.email).toBe("bd@cloudnova.io");

    const draftRes = await adminLeadsRoute.POST(
      new NextRequest("https://geo.workagentpro.com/api/admin/leads", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-api-key": adminApiKey,
        },
        body: JSON.stringify({
          action: "draft_followup",
          leadId: promoteData.lead.id,
          email: "bd@cloudnova.io",
          locale: "zh",
        }),
      })
    );
    expect(draftRes.status).toBe(200);
    const draftData = await draftRes.json();
    expect(draftData.subject).toContain("cloudnova.io");
    expect(draftData.reportUrl).toContain("/r/audit/");

    outreachLib.updateOutreachEmailConfig({
      provider: "resend",
      fromName: "WorkAgent GEO",
      fromEmail: "geo@workagentpro.com",
      apiKey: "re_test_key_v86",
      dailyLimit: 50,
    });

    const sendRes = await adminLeadsRoute.POST(
      new NextRequest("https://geo.workagentpro.com/api/admin/leads", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-api-key": adminApiKey,
        },
        body: JSON.stringify({
          action: "send_followup",
          leadId: promoteData.lead.id,
          email: "bd@cloudnova.io",
          subject: "【针对性定制】CloudNova 官网 AI 收录提升方案",
          body: `你好 CloudNova 商务团队，附上你们专属可存 PDF 诊断书：${draftData.reportUrl}`,
          locale: "zh",
        }),
      })
    );
    expect(sendRes.status).toBe(200);
    const sendData = await sendRes.json();
    expect(sendData.ok).toBe(true);
    expect(sendData.messageId).toBe("re_v86_custom_001");
  });
});
