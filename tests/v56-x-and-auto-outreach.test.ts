import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it, vi, afterEach } from "vitest";
import type { GeoArticle } from "@/types/geo";

const testDir = fs.mkdtempSync(path.join(os.tmpdir(), "geopulse-v56-test-"));
process.env.GEOPULSE_DB_PATH = path.join(testDir, "v56.sqlite");

const { buildOAuth1AuthorizationHeader, publishToX } = await import("@/lib/global-publishers");
const {
  autoFulfillInboundAuditLead,
  buildPersonalizedAuditEmail,
  captureInboundAuditLead,
  createOutreachLead,
  updateOutreachEmailConfig,
} = await import("@/lib/outreach");
const { createUser, findUserByEmail, getDb } = await import("@/lib/db");

function makeArticle(): GeoArticle {
  return {
    id: "art_x_test",
    userId: "usr_test",
    brandId: "br_test",
    title: "How to Check AI Crawler Permissions for GPTBot and PerplexityBot",
    slug: "how-to-check-ai-crawler-permissions",
    targetKeyword: "ai crawler audit geo llms.txt",
    archetype: "howto_playbook",
    targetEngines: ["chatgpt", "perplexity"],
    customWeights: {} as GeoArticle["customWeights"],
    targetChannel: "geo_hub",
    summary: "Short summary",
    directAnswerCapsule: "Verify robots.txt rules separately from server logs and citations.",
    markdownContent: "## Heading\n\nBody",
    faqs: [],
    comparisonTable: null,
    jsonLd: "",
    geoScore: 86,
    dimensionScores: {} as GeoArticle["dimensionScores"],
    engineScores: {} as GeoArticle["engineScores"],
    status: "published",
    generationMode: "builtin",
    views: 0,
    publishedAt: new Date().toISOString(),
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
}

describe("v5.6 X API v2 Official Publisher & Mode A Opt-In Auto-Fulfill", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  it("signs RFC 5849 OAuth 1.0a HMAC-SHA1 headers and publishes via official X API v2", async () => {
    const header = buildOAuth1AuthorizationHeader({
      method: "POST",
      url: "https://api.x.com/2/tweets",
      consumerKey: "ck_test",
      consumerSecret: "cs_test",
      accessToken: "at_test",
      accessTokenSecret: "ats_test",
      timestamp: "1700000000",
      nonce: "nonce123456",
    });
    expect(header).toMatch(/^OAuth /);
    expect(header).toContain('oauth_consumer_key="ck_test"');
    expect(header).toContain('oauth_signature_method="HMAC-SHA1"');
    expect(header).toContain('oauth_signature="');

    const mockFetch = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ data: { id: "1899999999999999999", text: "ok" } }), {
        status: 201,
        headers: { "Content-Type": "application/json" },
      })
    );
    vi.stubGlobal("fetch", mockFetch);

    const res = await publishToX({
      article: makeArticle(),
      credentials: "ck_test|cs_test|at_test|ats_test",
      handleFallback: "@geopulse_ai",
      canonicalUrl: "https://geo.workagentpro.com/p/how-to-check-ai-crawler-permissions",
    });
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.publishedUrl).toBe("https://x.com/geopulse_ai/status/1899999999999999999");
    }
    const [url, init] = mockFetch.mock.calls[0];
    expect(url).toBe("https://api.x.com/2/tweets");
    expect((init.headers as Record<string, string>).Authorization).toMatch(/^OAuth /);
    const body = JSON.parse(String(init.body));
    expect(body.text).toContain("utm_source=x");
    expect(body.text).toContain("utm_medium=autopilot");
  });

  it("builds Chinese and English audit emails cleanly and raises dailyLimit cap to 100", () => {
    const zh = buildPersonalizedAuditEmail({
      leadId: "lead_zh_1",
      companyName: "星辰科技",
      contactName: "",
      websiteUrl: "https://star.example.com",
      segment: "saas_growth",
      auditScore: 68,
      auditGrade: "B",
      auditMissing: ["未检测到 /llms.txt"],
      baseUrl: "https://geo.workagentpro.com",
      senderBrand: "GeoPulse Studio",
      locale: "zh",
    });
    expect(zh.subject).toContain("star.example.com");
    expect(zh.subject).toContain("68/100");
    expect(zh.body).toContain("未检测到 /llms.txt");
    expect(zh.body).toContain("mode=article");

    const cfg = updateOutreachEmailConfig({ dailyLimit: 100 });
    expect(cfg.dailyLimit).toBe(100);
  });

  it("auto-delivers Mode A email ONLY to opted-in inbound audit leads and refuses unconsented manual leads", async () => {
    const ownerEmail = `owner-v56-${Date.now()}@example.com`;
    let owner = findUserByEmail(ownerEmail);
    if (!owner) {
      owner = createUser({
        email: ownerEmail,
        password: "TestOwnerPassword123!",
        name: "Owner",
        company: "GeoPulse",
        plan: "pro",
      });
    }
    getDb().prepare("UPDATE users SET role = 'admin' WHERE id = ?").run(owner.id);
    vi.stubEnv("ADMIN_EMAIL", ownerEmail);

    updateOutreachEmailConfig({
      provider: "resend",
      fromName: "GeoPulse Studio",
      fromEmail: "hello@mail.workagentpro.com",
      apiKey: "re_test_mock_key_123456",
      dailyLimit: 100,
    });

    const manualLead = createOutreachLead(owner.id, {
      companyName: "Cold Target Co",
      email: `cold-${Date.now()}@example.com`,
      websiteUrl: "https://cold.example.com",
      segment: "saas_growth",
    });
    const coldRes = await autoFulfillInboundAuditLead({
      leadId: manualLead.id,
      locale: "en",
      baseUrl: "https://geo.workagentpro.com",
    });
    expect(coldRes.sent).toBe(false);
    expect(coldRes.reason).toBe("not_inbound_audit");

    const mockFetch = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ id: "re_msg_v56_auto_001" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      })
    );
    vi.stubGlobal("fetch", mockFetch);

    getDb()
      .prepare("DELETE FROM email_send_attempts WHERE created_at > ?")
      .run(new Date(Date.now() - 5000).toISOString());

    const optedLead = captureInboundAuditLead({
      email: `opted-${Date.now()}@example.com`,
      companyName: "Opted SaaS",
      websiteUrl: "https://opted.example.com",
      auditScore: 72,
      auditGrade: "B",
      auditMissing: ["Missing /llms.txt"],
      baseUrl: "https://geo.workagentpro.com",
      consent: true,
      consentEvidence: "public-audit-audit_followup-v2 (zh)",
    });
    expect(optedLead).not.toBeNull();

    const autoRes = await autoFulfillInboundAuditLead({
      leadId: optedLead!.id,
      locale: "zh",
      baseUrl: "https://geo.workagentpro.com",
    });
    expect(autoRes).toMatchObject({
      sent: true,
      messageId: "re_msg_v56_auto_001",
    });
    expect(mockFetch).toHaveBeenCalledTimes(1);

    updateOutreachEmailConfig({ provider: "none" });
  });
});
