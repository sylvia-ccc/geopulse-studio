import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { NextRequest } from "next/server";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

(globalThis as unknown as { React: typeof React }).React = React;

vi.mock("next/headers", () => ({
  headers: vi.fn(async () => new Headers({ "accept-language": "en-US,en;q=0.9" })),
}));

vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
}));

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "geopulse-v821-"));
process.env.GEOPULSE_DB_PATH = path.join(tmpDir, "v821.sqlite");
process.env.SESSION_SECRET = "v821-test-session-secret-0123456789abcdef";
process.env.ADMIN_EMAIL = "owner-v821@geopulse.test";

const dbMod = await import("@/lib/db");
const filterMod = await import("@/lib/outreach-email-filter");
const langMod = await import("@/lib/geo/site-language");
const ipGeoMod = await import("@/lib/ip-geo");
const localeMod = await import("@/lib/geo/request-locale");
const outreachMod = await import("@/lib/outreach");
const telemetryMod = await import("@/lib/telemetry");
const visitorMod = await import("@/lib/visitor-tracking");
const whiteLabelMod = await import("@/lib/white-label");
const adminLeadsRoute = await import("@/app/api/admin/leads/route");
const adminAnalyticsRoute = await import("@/app/api/admin/analytics/route");
const auditReportPageMod = await import("@/app/r/audit/[id]/page");

describe("v8.21.0 CRM Spam-Risk Email Filter, Multi-Language Outreach, Overseas Auto-EN & IP Country Telemetry", () => {
  let adminApiKey = "";
  let adminUserId = "";

  beforeEach(() => {
    vi.restoreAllMocks();
    ipGeoMod.ensureIpGeoSchema();
    const db = dbMod.getDb();
    db.exec(`
      DELETE FROM ip_geo_cache;
      DELETE FROM visitor_sessions;
      DELETE FROM telemetry_events;
      DELETE FROM outreach_leads;
      DELETE FROM email_send_attempts;
      DELETE FROM users WHERE email != 'demo@geopulse.ai';
    `);
    const owner = dbMod.provisionConfiguredOwner({
      email: "owner-v821@geopulse.test",
      password: "OwnerV821SuperLongPassword123!",
      name: "Owner v821",
      migrateDemoWorkspace: false,
    }).user;
    adminApiKey = owner.apiKey;
    adminUserId = owner.id;
  });

  afterAll(() => {
    vi.restoreAllMocks();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it("blocks compliance, privacy, legal, security, support, billing, HR, and ticketing emails while keeping business emails", () => {
    const blockedCases = [
      "privacy@acme-saas.com",
      "dpo@acme-saas.com",
      "legal@acme-saas.com",
      "compliance@acme-saas.com",
      "security@acme-saas.com",
      "support@acme-saas.com",
      "help@acme-saas.com",
      "service@acme-saas.com",
      "customersupport@acme-saas.com",
      "billing@acme-saas.com",
      "hr@acme-saas.com",
      "kefu@acme.cn",
      "fawu@acme.cn",
      "acme@zendesk.com",
      "noreply@acme-saas.com",
    ];
    for (const email of blockedCases) {
      const cls = filterMod.classifyOutreachEmail(email);
      expect(cls.sendable, `${email} should be blocked`).toBe(false);
      expect(cls.tier).toBe("blocked");
      expect(cls.blockReason.length).toBeGreaterThan(4);
    }

    const allowedCases = [
      "bd@acme-saas.com",
      "marketing@acme-saas.com",
      "growth@acme-saas.com",
      "partnerships@acme-saas.com",
      "founder@acme-saas.com",
      "hello@acme-saas.com",
      "contact@acme-saas.com",
      "alice.chen@acme-saas.com",
    ];
    for (const email of allowedCases) {
      const cls = filterMod.classifyOutreachEmail(email);
      expect(cls.sendable, `${email} should be sendable`).toBe(true);
      expect(cls.tier).not.toBe("blocked");
    }
  });

  it("detects website primary language across zh/en/ja/ko/de/fr/es and generates native outreach emails with localized PDF links", () => {
    expect(
      langMod.detectWebsiteLanguage({
        html: '<html lang="en-US"><head><title>Acme Cloud CRM</title></head><body>B2B Revenue Platform</body></html>',
        domain: "acmecrm.io",
      })
    ).toBe("en");
    expect(
      langMod.detectWebsiteLanguage({
        html: '<html lang="zh-CN"><body>我们为跨境企业提供智能 AI 搜索增长解决方案与全栈官网优化服务</body></html>',
        domain: "example.cn",
      })
    ).toBe("zh");
    expect(
      langMod.detectWebsiteLanguage({
        html: '<html lang="ja"><body>クラウド型B2Bマーケティング支援プラットフォームを提供しています</body></html>',
        domain: "acme.jp",
      })
    ).toBe("ja");
    expect(
      langMod.detectWebsiteLanguage({
        html: '<html lang="ko"><body>기업용 클라우드 데이터 분석 플랫폼을 제공합니다</body></html>',
        domain: "acme.kr",
      })
    ).toBe("ko");
    expect(
      langMod.detectWebsiteLanguage({
        html: '<html lang="de"><body>Unternehmen Lösungen für Datenschutz und Kontakt Startseite</body></html>',
        domain: "acme.de",
      })
    ).toBe("de");
    expect(
      langMod.detectWebsiteLanguage({
        html: '<html lang="fr"><body>Solutions pour votre entreprise avec notre plateforme accueil mentions légales</body></html>',
        domain: "acme.fr",
      })
    ).toBe("fr");
    expect(
      langMod.detectWebsiteLanguage({
        html: '<html lang="es"><body>Soluciones para nuestra empresa con inicio contacto política privacidad</body></html>',
        domain: "acme.es",
      })
    ).toBe("es");

    const jaDraft = outreachMod.buildPersonalizedAuditEmail({
      leadId: "lead_ja1",
      companyName: "TokyoCloud",
      contactName: "",
      websiteUrl: "https://tokyocloud.jp",
      segment: "saas_growth",
      auditScore: 48,
      auditGrade: "C",
      auditMissing: ["Missing /llms.txt"],
      baseUrl: "https://geo.workagentpro.com",
      senderBrand: "WorkAgent GEO",
      locale: "ja",
      reportUrl: "https://geo.workagentpro.com/r/audit/lead_ja1?token=abc",
      isProactiveOutreach: true,
    });
    expect(jaDraft.subject).toContain("AI検索");
    expect(jaDraft.body).toContain("tokyocloud.jp");
    expect(jaDraft.body).toContain("lang=en");
    expect(jaDraft.body).not.toContain("豆包");
    expect(jaDraft.body).not.toContain("¥499");

    const deDraft = outreachMod.buildPersonalizedAuditEmail({
      leadId: "lead_de1",
      companyName: "BerlinSaaS",
      contactName: "",
      websiteUrl: "https://berlinsaas.de",
      segment: "saas_growth",
      auditScore: 52,
      auditGrade: "C",
      auditMissing: ["Missing /llms.txt"],
      baseUrl: "https://geo.workagentpro.com",
      senderBrand: "WorkAgent GEO",
      locale: "de",
      reportUrl: "https://geo.workagentpro.com/r/audit/lead_de1?token=abc",
      isProactiveOutreach: true,
    });
    expect(deDraft.subject).toContain("Kostenloser KI-Check");
    expect(deDraft.body).toContain("lang=en");
    expect(deDraft.body).toContain("$1");
  });

  it("batch-ingests all sendable emails via promote_all_emails and hard-blocks sending to privacy@/support@ in CRM API", async () => {
    const authHeaders = {
      "content-type": "application/json",
      authorization: `Bearer ${adminApiKey}`,
    };

    // 1. Batch-add 5 emails (2 blocked + 3 sendable) -> only 3 valid leads created with EN drafts
    const batchRes = await adminLeadsRoute.POST(
      new NextRequest("https://geo.workagentpro.com/api/admin/leads", {
        method: "POST",
        headers: authHeaders,
        body: JSON.stringify({
          action: "promote_all_emails",
          websiteUrl: "https://acme-b2b.io",
          companyName: "Acme B2B",
          siteLanguage: "en",
          auditScore: 44,
          auditGrade: "C",
          auditMissing: ["Missing /llms.txt"],
          emails: [
            "privacy@acme-b2b.io",
            "support@acme-b2b.io",
            "bd@acme-b2b.io",
            "growth@acme-b2b.io",
            "founder@acme-b2b.io",
          ],
        }),
      })
    );
    const batchJson = await batchRes.json();
    expect(batchRes.status).toBe(200);
    expect(batchJson.ok).toBe(true);
    expect(batchJson.totalQueued).toBe(3);
    expect(batchJson.skippedBlockedCount).toBe(2);
    expect(batchJson.siteLanguage).toBe("en");

    // 2. Verify GET /api/admin/leads returns siteLanguage, emailClassification, and localized EN reportUrl
    const listRes = await adminLeadsRoute.GET(
      new NextRequest("https://geo.workagentpro.com/api/admin/leads", {
        headers: { authorization: `Bearer ${adminApiKey}` },
      })
    );
    const listJson = await listRes.json();
    expect(listRes.status).toBe(200);
    expect(listJson.leads.length).toBe(3);
    expect(listJson.readyToSendCount).toBe(3);
    expect(listJson.leads[0].siteLanguage).toBe("en");
    expect(listJson.leads[0].reportUrl).toContain("lang=en");

    // 3. Create a lead with privacy@ and confirm send_followup rejects it with HTTP 400
    const riskyLead = outreachMod.createOutreachLead(adminUserId, {
      companyName: "Risky Corp",
      email: "privacy@riskycorp.io",
      websiteUrl: "https://riskycorp.io",
    });

    const blockSendRes = await adminLeadsRoute.POST(
      new NextRequest("https://geo.workagentpro.com/api/admin/leads", {
        method: "POST",
        headers: authHeaders,
        body: JSON.stringify({
          action: "send_followup",
          leadId: riskyLead.id,
          email: "privacy@riskycorp.io",
        }),
      })
    );
    const blockSendJson = await blockSendRes.json();
    expect(blockSendRes.status).toBe(400);
    expect(blockSendJson.ok).toBe(false);
    expect(blockSendJson.error).toContain("禁止");

    // Also block support@ in promote_prospect
    const blockPromoteRes = await adminLeadsRoute.POST(
      new NextRequest("https://geo.workagentpro.com/api/admin/leads", {
        method: "POST",
        headers: authHeaders,
        body: JSON.stringify({
          action: "promote_prospect",
          websiteUrl: "https://riskycorp.io",
          preferredEmail: "support@riskycorp.io",
        }),
      })
    );
    expect(blockPromoteRes.status).toBe(400);
  });

  it("auto-selects English for overseas visitors and renders 100% English + USD Stripe PDF report at /r/audit/[id]", async () => {
    // Geo header US -> en
    expect(localeMod.resolveRequestLocale(new Headers({ "cf-ipcountry": "US" }), undefined, "zh")).toBe("en");
    // Geo header CN -> zh
    expect(localeMod.resolveRequestLocale(new Headers({ "cf-ipcountry": "CN" }), undefined, "zh")).toBe("zh");
    // Accept-Language en-US -> en
    expect(
      localeMod.resolveRequestLocale(new Headers({ "accept-language": "en-US,en;q=0.9" }), undefined, "zh")
    ).toBe("en");
    // Explicit ?lang=zh overrides overseas header
    expect(localeMod.resolveRequestLocale(new Headers({ "cf-ipcountry": "US" }), "zh", "zh")).toBe("zh");

    // Cached US IP -> en even without Accept-Language
    ipGeoMod.saveIpGeoCache({
      ip: "198.51.100.42",
      countryCode: "US",
      countryName: "United States",
      region: "California",
      city: "San Francisco",
      org: "Acme Corp Fiber",
      isp: "Sonic Telecom",
      isChina: false,
      isCloudAsn: false,
      resolvedAt: new Date().toISOString(),
    });
    expect(
      localeMod.resolveRequestLocale(new Headers({ "x-forwarded-for": "198.51.100.42" }), undefined, "zh")
    ).toBe("en");

    // Render printable PDF report /r/audit/[id] for an overseas EN lead
    const lead = outreachMod.createOutreachLead(adminUserId, {
      companyName: "StripeFlow SaaS",
      email: "growth@stripeflow.io",
      websiteUrl: "https://stripeflow.io",
    });
    dbMod.getDb()
      .prepare(
        `UPDATE outreach_leads
         SET site_language = 'en', audit_score = 46, audit_grade = 'C',
             audit_missing_json = ?, audit_snapshot_json = ?
         WHERE id = ?`
      )
      .run(
        JSON.stringify(["Missing /llms.txt AI Knowledge Index"]),
        JSON.stringify({
          origin: "https://stripeflow.io",
          overallScore: 46,
          grade: "C",
          locale: "en",
          checks: [
            { id: "llms", label: "/llms.txt AI Knowledge Index", passed: false, detail: "Missing /llms.txt" },
          ],
          botPermissions: { "OAI-SearchBot": "allowed", ClaudeBot: "blocked" },
          topRecommendations: [
            { severity: "high", title: "Publish /llms.txt", detail: "Expose product facts to ChatGPT & Claude." },
          ],
        }),
        lead.id
      );

    const token = whiteLabelMod.signAuditReportToken(lead.id, lead.email);
    const jsx = await auditReportPageMod.default({
      params: Promise.resolve({ id: lead.id }),
      searchParams: Promise.resolve({ token }),
    });
    const html = renderToStaticMarkup(jsx);
    expect(html).toContain("Private Diagnosis Report");
    expect(html).toContain("ChatGPT Search");
    expect(html).toContain("$1");
    expect(html).not.toContain("¥499");
    expect(html).not.toContain("微信/支付宝");
    expect(html).not.toContain("豆包");
  });

  it("tracks IP country/city/org for real human readers & visitor radar and builds LinkedIn decision-maker outreach kit", async () => {
    const mockFetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("198.51.100.77")) {
        return new Response(
          JSON.stringify({
            status: "success",
            country: "United States",
            countryCode: "US",
            regionName: "California",
            city: "San Francisco",
            isp: "Comcast Business",
            org: "Acme SaaS HQ Fiber",
          }),
          { status: 200, headers: { "content-type": "application/json" } }
        );
      }
      return new Response(
        JSON.stringify({
          status: "success",
          country: "Germany",
          countryCode: "DE",
          regionName: "Hesse",
          city: "Frankfurt",
          isp: "Hetzner Online GmbH",
          org: "Hetzner Online GmbH",
        }),
        { status: 200, headers: { "content-type": "application/json" } }
      );
    }) as unknown as typeof fetch;

    // Record real human reader + audit telemetry and visitor session with public IPs
    telemetryMod.recordTelemetryEvent({
      eventType: "article_view",
      path: "/p/geo-guide-2026",
      headers: new Headers({
        "user-agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Chrome/126.0",
        "x-forwarded-for": "198.51.100.77",
        referer: "https://www.google.com/",
      }),
    });
    telemetryMod.recordTelemetryEvent({
      eventType: "public_audit",
      path: "/audit",
      headers: new Headers({
        "user-agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Chrome/126.0",
        "x-forwarded-for": "198.51.100.77",
      }),
      meta: "site:https://b2bsaas-demo.io (54/100 · en)",
    });
    visitorMod.recordVisitorBeacon({
      sessionId: "vs_ipgeo_office_01",
      eventType: "pageview",
      path: "/audit",
      headers: new Headers({
        "user-agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Chrome/126.0",
        "x-forwarded-for": "198.51.100.77",
      }),
    });
    visitorMod.attachAuditToVisitorSession({
      sessionId: "vs_ipgeo_office_01",
      domain: "b2bsaas-demo.io",
      url: "https://b2bsaas-demo.io",
      score: 54,
      grade: "C",
      headers: new Headers({ "x-forwarded-for": "198.51.100.77" }),
    });
    visitorMod.recordVisitorBeacon({
      sessionId: "vs_ipgeo_cloud_02",
      eventType: "dwell",
      dwellDeltaSec: 30,
      path: "/audit",
      headers: new Headers({
        "user-agent": "Mozilla/5.0 (Windows NT 10.0) Chrome/126.0",
        "x-forwarded-for": "203.0.113.99",
      }),
    });

    // Enrich IPs via mocked geo provider
    const enrichedCount = await ipGeoMod.enrichRecentVisitorGeo(10, mockFetch);
    expect(enrichedCount).toBe(2);

    // Check Visitor Radar shows country/city/org & real-office vs cloud distinction
    const radar = visitorMod.listVisitorProspectSessions(30, 20);
    const officeSession = radar.sessions.find((s) => s.sessionId === "vs_ipgeo_office_01");
    const cloudSession = radar.sessions.find((s) => s.sessionId === "vs_ipgeo_cloud_02");
    expect(officeSession?.countryCode).toBe("US");
    expect(officeSession?.city).toBe("San Francisco");
    expect(officeSession?.isLikelyRealOffice).toBe(true);
    expect(officeSession?.isCloudAsn).toBe(false);
    expect(cloudSession?.countryCode).toBe("DE");
    expect(cloudSession?.isCloudAsn).toBe(true);
    expect(cloudSession?.isLikelyRealOffice).toBe(false);

    // Check Analytics API returns humanReaderGeo countries & recentReaders
    const analyticsRes = await adminAnalyticsRoute.GET(
      new NextRequest("https://geo.workagentpro.com/api/admin/analytics?days=30", {
        headers: { authorization: `Bearer ${adminApiKey}` },
      })
    );
    const analyticsJson = await analyticsRes.json();
    expect(analyticsRes.status).toBe(200);
    expect(analyticsJson.humanReaderGeo.uniqueCountriesCount).toBeGreaterThanOrEqual(1);
    const usEntry = analyticsJson.humanReaderGeo.countries.find(
      (c: { countryCode: string }) => c.countryCode === "US"
    );
    expect(usEntry).toBeDefined();
    expect(usEntry.readers).toBeGreaterThanOrEqual(1);
    expect(usEntry.audits).toBeGreaterThanOrEqual(1);
    expect(usEntry.realOfficeHits).toBeGreaterThanOrEqual(1);

    // Check LinkedIn decision-maker outreach kit
    const kit = langMod.buildLinkedInOutreachKit({
      companyName: "B2BSaaS Demo",
      domain: "b2bsaas-demo.io",
      auditScore: 54,
      auditGrade: "C",
      reportUrl: "https://geo.workagentpro.com/r/audit/lead_1?token=xyz&lang=en",
      liveAuditUrl: "https://geo.workagentpro.com/audit?url=https%3A%2F%2Fb2bsaas-demo.io&auto=1&lang=en",
      siteLanguage: "en",
    });
    expect(kit.peopleSearchUrl).toContain("linkedin.com/search/results/people");
    expect(kit.peopleSearchUrl).toContain("CMO");
    expect(kit.fullDmPitch).toContain("54/100");
    expect(kit.fullDmPitch).toContain("lang=en");
    expect(kit.fullDmPitch).toContain("ChatGPT Search");
  });
});
