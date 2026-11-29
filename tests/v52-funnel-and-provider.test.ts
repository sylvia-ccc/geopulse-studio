import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { NextRequest } from "next/server";

process.env.GEOPULSE_DB_PATH = path.join(
  fs.mkdtempSync(path.join(os.tmpdir(), "geopulse-v52-funnel-")),
  "funnel.sqlite"
);
process.env.ADMIN_EMAIL = "owner@v52funnel.example";

const db = await import("@/lib/db");
const attr = await import("@/lib/attribution");
const telemetry = await import("@/lib/telemetry");
const outreach = await import("@/lib/outreach");
const providerStatus = await import("@/lib/email-provider-status");
const auditRoute = await import("@/app/api/public/audit/route");
const captureRoute = await import("@/app/api/public/capture-lead/route");
const leadsRoute = await import("@/app/api/outreach/leads/route");
const providerRoute = await import("@/app/api/outreach/provider/route");

let ownerId = "";
let ownerKey = "";
let userKey = "";

beforeAll(() => {
  const provisioned = db.provisionConfiguredOwner({
    email: process.env.ADMIN_EMAIL!,
    password: "owner-v52-password-long-enough",
    name: "Owner",
    migrateDemoWorkspace: false,
  });
  ownerId = provisioned.user.id;
  ownerKey = provisioned.user.apiKey;
  userKey = db.createUser({
    email: "member@v52funnel.example",
    password: "member-password-long-enough",
    name: "Member",
  }).apiKey;
});

beforeEach(() => {
  db.getDb().exec("DELETE FROM telemetry_events; DELETE FROM outreach_leads; DELETE FROM email_send_attempts; DELETE FROM email_suppressions;");
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("v5.2 bilingual audit, attribution, research-first leads, and Resend status API", () => {
  it("sanitizes attribution to bounded tokens and hostname only without retaining query secrets", () => {
    const clean = attr.sanitizeAttribution(
      {
        source: "DEV.to!! ",
        medium: "Article_CTA",
        campaign: "canonical-guide?token=secret",
      },
      "https://DEV.TO/geopulse_research/post?token=private&email=a@b.com"
    );
    expect(clean).toEqual({
      source: "dev.to",
      medium: "article_cta",
      campaign: "canonical-guide-token-secret",
      referrerHost: "dev.to",
    });
    expect(clean.referrerHost).not.toContain("token");
    expect(clean.referrerHost).not.toContain("email");
  });

  it("localizes public content audit to English, preserves receipt attribution, and aggregates sourceBreakdown", async () => {
    const res = await auditRoute.POST(
      new NextRequest("https://geo.workagentpro.com/api/public/audit", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "User-Agent": "Mozilla/5.0",
          referer: "https://dev.to/geopulse_research/test",
        },
        body: JSON.stringify({
          mode: "content",
          locale: "en",
          brandName: "Harbor Books",
          content: "Harbor Books is unbeatable and guaranteed #1 bookkeeping software for small teams.",
          attribution: { source: "devto", medium: "article", campaign: "crawler-guide" },
        }),
      })
    );
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.locale).toBe("en");
    expect(data.auditToken).toBeTruthy();
    expect(data.audit.topIssues.length).toBeGreaterThan(0);
    expect(data.audit.topIssues[0].title).not.toMatch(/[\u4e00-\u9fff]/);

    const cap = await captureRoute.POST(
      new NextRequest("https://geo.workagentpro.com/api/public/capture-lead", {
        method: "POST",
        headers: { "Content-Type": "application/json", "User-Agent": "Mozilla/5.0" },
        body: JSON.stringify({
          email: "agency@pilot.example",
          companyName: "Northwind Digital",
          contactIntent: "agency_pilot",
          locale: "en",
          consent: true,
          auditToken: data.auditToken,
        }),
      })
    );
    expect(cap.status).toBe(200);
    const capJson = await cap.json();
    expect(capJson.message).toContain("No email was sent automatically");

    const leads = outreach.listOutreachLeads(ownerId);
    expect(leads[0].companyName).toBe("Northwind Digital");
    expect(leads[0].contactIntent).toBe("agency_pilot");
    expect(leads[0].attribution).toMatchObject({
      source: "devto",
      medium: "article",
      campaign: "crawler-guide",
      referrerHost: "dev.to",
    });

    const summary = telemetry.getTelemetrySummary(7);
    expect(summary.sourceBreakdown?.[0]).toMatchObject({
      source: "devto",
      medium: "article",
      audits: 1,
      leads: 1,
    });
  });

  it("allows saving research candidates without email while still blocking approval until verified email + consent", async () => {
    const createRes = await leadsRoute.POST(
      new NextRequest("https://geo.workagentpro.com/api/outreach/leads", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-api-key": ownerKey },
        body: JSON.stringify({
          companyName: "Visible Authority",
          websiteUrl: "https://visible-authority.com",
          email: "",
          sourceUrl: "https://visible-authority.com/white-label-ai-seo",
          sourceNote: "Public service offering; no verified contact or permission yet",
          contactIntent: "agency_pilot",
        }),
      })
    );
    expect(createRes.status).toBe(201);
    const { lead } = await createRes.json();
    expect(lead.email).toBe("");
    expect(lead.sourceUrl).toBe("https://visible-authority.com/white-label-ai-seo");

    // Draft email link includes lang=en for overseas prospects
    const draft = outreach.buildPersonalizedAuditEmail({
      leadId: lead.id,
      companyName: lead.companyName,
      contactName: "",
      websiteUrl: lead.websiteUrl,
      segment: "agency_white_label",
      auditScore: 70,
      auditGrade: "B",
      auditMissing: ["Missing /llms.txt"],
      baseUrl: "https://geo.workagentpro.com",
      senderBrand: "GeoPulse Studio",
    });
    expect(draft.body).toContain("lang=en");
    expect(draft.body).toContain("utm_source=outreach");

    // Cannot approve without valid email
    outreach.updateOutreachLead(lead.id, ownerId, {
      emailSubject: draft.subject,
      emailBody: draft.body,
      consentStatus: "opted_in",
      consentEvidence: "Waiting for email",
    });
    expect(outreach.approveOutreachLead(lead.id, ownerId).ok).toBe(false);
  });

  it("checks Resend domain status honestly, refreshes delivery events, and auto-suppresses bounced recipients", async () => {
    // Non-admin blocked
    const denied = await providerRoute.GET(
      new NextRequest("https://geo.workagentpro.com/api/outreach/provider", {
        headers: { "x-api-key": userKey },
      })
    );
    expect(denied.status).toBe(403);

    outreach.updateOutreachEmailConfig({
      provider: "resend",
      apiKey: "re_test_key_1234567890",
      fromEmail: "hello@mail.workagentpro.com",
      dailyLimit: 20,
    });

    // Scope-restricted sending-only key reported honestly
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(new Response(JSON.stringify({ message: "Forbidden" }), { status: 403 }))
    );
    const restricted = await providerStatus.getEmailProviderStatus();
    expect(restricted.domainStatus).toBe("scope_restricted");
    expect(restricted.scopeLimited).toBe(true);

    // Seed an accepted attempt and mock Resend returning bounced -> auto suppresses email
    const lead = outreach.createOutreachLead(ownerId, {
      companyName: "Bounce Co",
      email: "bounced@example.test",
      websiteUrl: "https://example.test",
    });
    const now = new Date().toISOString();
    db.getDb()
      .prepare(
        `INSERT INTO email_send_attempts (id,user_id,lead_id,recipient,approval_hash,provider,status,message_id,created_at,updated_at)
         VALUES ('mail_1', ?, ?, 'bounced@example.test', 'hash1', 'resend', 'accepted', 're_msg_123', ?, ?)`
      )
      .run(ownerId, lead.id, now, now);

    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(new Response(JSON.stringify({ id: "re_msg_123", last_event: "bounced" }), { status: 200 }))
    );
    const refreshed = await providerStatus.refreshResendDeliveryStatuses(ownerId);
    expect(refreshed.ok).toBe(true);
    if (refreshed.ok) {
      expect(refreshed.updatedCount).toBe(1);
      expect(refreshed.suppressedCount).toBe(1);
    }
    expect(outreach.getEmailSuppressionReason("bounced@example.test")).toBe("bounced");
    expect(outreach.isEmailUnsubscribed("bounced@example.test")).toBe(true);
    const attempts = outreach.listOutreachSendAttempts(ownerId) as Array<{ deliveryStatus: string }>;
    expect(attempts[0].deliveryStatus).toBe("bounced");
  });
});
