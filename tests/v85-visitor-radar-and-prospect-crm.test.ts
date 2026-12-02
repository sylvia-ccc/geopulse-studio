import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { NextRequest } from "next/server";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "geopulse-v85-"));
process.env.GEOPULSE_DB_PATH = path.join(tmpDir, "v85.sqlite");
process.env.SESSION_SECRET = "v85-test-session-secret-0123456789abcdef";
process.env.ADMIN_EMAIL = "owner-v85@geopulse.test";

const dbMod = await import("@/lib/db");
const trackLib = await import("@/lib/visitor-tracking");
const outreachLib = await import("@/lib/outreach");
const trackRoute = await import("@/app/api/public/track/route");
const adminLeadsRoute = await import("@/app/api/admin/leads/route");

describe("v8.5.0 Visitor Behavior Radar & Unified Prospect 1-Click Follow-Up CRM", () => {
  let adminApiKey = "";
  let regularApiKey = "";

  beforeEach(() => {
    vi.restoreAllMocks();
    const db = dbMod.getDb();
    db.exec(`
      DELETE FROM visitor_sessions;
      DELETE FROM outreach_leads;
      DELETE FROM email_send_attempts;
      DELETE FROM users WHERE email != 'demo@geopulse.ai';
    `);
    const owner = dbMod.provisionConfiguredOwner({
      email: "owner-v85@geopulse.test",
      password: "OwnerV85SuperLongPassword123!",
      name: "Owner v85",
      migrateDemoWorkspace: false,
    }).user;
    adminApiKey = owner.apiKey;

    const regular = dbMod.createUser({
      email: "normal-v85@example.com",
      password: "NormalUserPassword123!",
      name: "Normal User",
    });
    regularApiKey = regular.apiKey;
  });

  afterAll(() => {
    vi.restoreAllMocks();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it("tracks landing source, active dwell seconds, click timeline, and audited domains while ignoring bots", async () => {
    const sid = "vs_testsession12345";
    const browserHeaders = {
      "content-type": "application/json",
      "user-agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/126.0",
      "x-forwarded-for": "203.0.113.85",
    };

    // Bot traffic must be skipped
    const botRes = await trackRoute.POST(
      new NextRequest("https://geo.workagentpro.com/api/public/track", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "user-agent": "Mozilla/5.0 (compatible; GPTBot/1.0)",
        },
        body: JSON.stringify({ sessionId: "vs_botsession99999", eventType: "pageview", path: "/audit" }),
      })
    );
    expect((await botRes.json()).ok).toBe(false);

    // Human pageview -> dwell -> high-intent click -> audit
    await trackRoute.POST(
      new NextRequest("https://geo.workagentpro.com/api/public/track", {
        method: "POST",
        headers: browserHeaders,
        body: JSON.stringify({
          sessionId: sid,
          eventType: "pageview",
          path: "/audit",
          referrer: "https://www.google.com/search?q=llms.txt",
          utmSource: "wechat",
          deviceType: "desktop",
        }),
      })
    );

    await trackRoute.POST(
      new NextRequest("https://geo.workagentpro.com/api/public/track", {
        method: "POST",
        headers: browserHeaders,
        body: JSON.stringify({
          sessionId: sid,
          eventType: "dwell",
          path: "/audit",
          dwellDeltaSec: 75,
        }),
      })
    );

    await trackRoute.POST(
      new NextRequest("https://geo.workagentpro.com/api/public/track", {
        method: "POST",
        headers: browserHeaders,
        body: JSON.stringify({
          sessionId: sid,
          eventType: "click",
          path: "/audit",
          clickLabel: "微信 / 支付宝扫码开通",
          clickTarget: "#pricing",
        }),
      })
    );

    trackLib.attachAuditToVisitorSession({
      sessionId: sid,
      domain: "https://www.abearglobal.com",
      url: "https://www.abearglobal.com",
      score: 26,
      grade: "D",
    });

    const { sessions, stats } = trackLib.listVisitorProspectSessions(30, 20);
    expect(sessions).toHaveLength(1);
    expect(sessions[0].sourceLabel).toBe("微信公众号");
    expect(sessions[0].dwellSeconds).toBe(75);
    expect(sessions[0].clicks[0].label).toBe("微信 / 支付宝扫码开通");
    expect(sessions[0].auditedDomains[0].domain).toBe("www.abearglobal.com");
    expect(sessions[0].auditedDomains[0].score).toBe(26);
    expect(sessions[0].intentLevel).toBe("hot");
    expect(stats.highIntentCount).toBe(1);
    expect(stats.avgDwellSeconds).toBe(75);
  });

  it("promotes audited visitor domains to CRM with SSRF-safe public email discovery and sends 1-click follow-up", async () => {
    // Regular user must be rejected
    const forbidden = await adminLeadsRoute.POST(
      new NextRequest("https://geo.workagentpro.com/api/admin/leads", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-api-key": regularApiKey,
        },
        body: JSON.stringify({
          action: "promote_prospect",
          websiteUrl: "https://acme-b2b.com",
        }),
      })
    );
    expect(forbidden.status).toBe(403);

    // SSRF guard must block private IP
    const ssrfBlocked = await adminLeadsRoute.POST(
      new NextRequest("https://geo.workagentpro.com/api/admin/leads", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-api-key": adminApiKey,
        },
        body: JSON.stringify({
          action: "promote_prospect",
          websiteUrl: "http://127.0.0.1:8080",
        }),
      })
    );
    expect(ssrfBlocked.status).toBe(400);

    // Mock public homepage HTML with business email + junk emails
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.startsWith("https://acme-b2b.com")) {
        return new Response(
          `<html><body><a href="/contact">Contact</a> noreply@acme-b2b.com err@sentry.io contact@acme-b2b.com sales@acme-b2b.com</body></html>`,
          { status: 200, headers: { "content-type": "text/html" } }
        );
      }
      if (url === "https://api.resend.com/emails") {
        return new Response(JSON.stringify({ id: "re_v85_followup_001" }), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }
      return new Response("Not Found", { status: 404 });
    });

    const promoteRes = await adminLeadsRoute.POST(
      new NextRequest("https://geo.workagentpro.com/api/admin/leads", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-api-key": adminApiKey,
        },
        body: JSON.stringify({
          action: "promote_prospect",
          websiteUrl: "https://acme-b2b.com",
          companyName: "acme-b2b.com",
          auditScore: 34,
          auditGrade: "D",
          behaviorNote: "来源：Google 搜索；停留：1 分 20 秒",
        }),
      })
    );
    expect(promoteRes.status).toBe(200);
    const promoteData = await promoteRes.json();
    expect(promoteData.ok).toBe(true);
    expect(promoteData.discoveredEmails).toContain("contact@acme-b2b.com");
    expect(promoteData.discoveredEmails).toContain("sales@acme-b2b.com");
    expect(promoteData.discoveredEmails).not.toContain("noreply@acme-b2b.com");
    expect(["sales@acme-b2b.com", "contact@acme-b2b.com"]).toContain(promoteData.lead.email);
    expect(promoteData.reportUrl).toContain("/r/audit/");

    // Configure Resend and trigger 1-click follow-up email
    outreachLib.updateOutreachEmailConfig({
      provider: "resend",
      fromName: "WorkAgent GEO",
      fromEmail: "geo@workagentpro.com",
      apiKey: "re_test_key_v85",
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
          locale: "zh",
        }),
      })
    );
    expect(sendRes.status).toBe(200);
    const sendData = await sendRes.json();
    expect(sendData.ok).toBe(true);
    expect(sendData.messageId).toBe("re_v85_followup_001");
    expect(sendData.reportUrl).toContain("/r/audit/");

    // Verify GET /api/admin/leads returns updated lead + stats
    const getRes = await adminLeadsRoute.GET(
      new NextRequest("https://geo.workagentpro.com/api/admin/leads", {
        headers: { "x-api-key": adminApiKey },
      })
    );
    expect(getRes.status).toBe(200);
    const getData = await getRes.json();
    expect(getData.leads[0].status).toBe("contacted");
    expect(getData.emailProviderReady).toBe(true);
  });
});
