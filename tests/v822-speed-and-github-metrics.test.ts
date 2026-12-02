import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { NextRequest } from "next/server";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "geopulse-v822-"));
process.env.GEOPULSE_DB_PATH = path.join(tmpDir, "v822.sqlite");
process.env.SESSION_SECRET = "v822-test-session-secret-0123456789abcdef";
process.env.ADMIN_EMAIL = "owner-v822@geopulse.test";

const dbMod = await import("@/lib/db");
const telMod = await import("@/lib/telemetry");
const ghMod = await import("@/lib/github-metrics");
const adminAnalyticsRoute = await import("@/app/api/admin/analytics/route");

describe("v8.22.0 Speed Optimization (Slim Queries & Cache) + GitHub Commercial Value Analytics", () => {
  let adminApiKey = "";

  beforeEach(() => {
    vi.restoreAllMocks();
    ghMod.clearGithubMetricsCache();
    ghMod.ensureGithubMetricsSchema();
    const db = dbMod.getDb();
    db.exec(`
      DELETE FROM github_metrics_snapshots;
      DELETE FROM telemetry_events;
      DELETE FROM users WHERE email != 'demo@geopulse.ai';
    `);
    const owner = dbMod.provisionConfiguredOwner({
      email: "owner-v822@geopulse.test",
      password: "OwnerV822SuperLongPassword123!",
      name: "Owner v822",
      migrateDemoWorkspace: false,
    }).user;
    adminApiKey = owner.apiKey;
  });

  afterAll(() => {
    vi.restoreAllMocks();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it("returns slim published article summaries without heavy markdown/jsonLd blobs and caches homepage telemetry", () => {
    const summaries = dbMod.listPublishedArticleSummaries(2);
    expect(summaries.length).toBeLessThanOrEqual(2);
    if (summaries.length > 0) {
      const first = summaries[0] as unknown as Record<string, unknown>;
      expect(first.title).toBeTruthy();
      expect(first.slug).toBeTruthy();
      expect(first.markdownContent).toBeUndefined();
      expect(first.jsonLd).toBeUndefined();
    }

    const t1 = telMod.getCachedPublicTelemetrySummary(30, 60_000);
    const t2 = telMod.getCachedPublicTelemetrySummary(30, 60_000);
    expect(t2).toBe(t1);
  });

  it("fetches GitHub stars/views/clones, persists daily SQLite snapshot, and flags CI/bot-dominated clones honestly", async () => {
    const mockFetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith("/repos/sylvia-ccc/geopulse-studio")) {
        return new Response(
          JSON.stringify({
            stargazers_count: 1,
            forks_count: 0,
            subscribers_count: 0,
            open_issues_count: 0,
            size: 2093,
            language: "TypeScript",
            license: { spdx_id: "MIT" },
            created_at: "2026-11-27T06:37:16Z",
            pushed_at: "2026-12-02T17:05:02Z",
            topics: ["geo", "llms-txt", "nextjs"],
          }),
          { status: 200, headers: { "content-type": "application/json" } }
        );
      }
      if (url.includes("/releases")) {
        return new Response(JSON.stringify([{ tag_name: "v8.22.0" }]), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }
      if (url.includes("/traffic/views")) {
        return new Response(
          JSON.stringify({
            count: 8,
            uniques: 4,
            views: [{ timestamp: "2026-12-01T00:00:00Z", count: 3, uniques: 2 }],
          }),
          { status: 200, headers: { "content-type": "application/json" } }
        );
      }
      if (url.includes("/traffic/clones")) {
        return new Response(
          JSON.stringify({
            count: 339,
            uniques: 138,
            clones: [
              { timestamp: "2026-11-30T00:00:00Z", count: 57, uniques: 23 },
              { timestamp: "2026-12-01T00:00:00Z", count: 72, uniques: 29 },
            ],
          }),
          { status: 200, headers: { "content-type": "application/json" } }
        );
      }
      if (url.includes("/popular/referrers")) {
        return new Response(JSON.stringify([{ referrer: "github.com", count: 5, uniques: 3 }]), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }
      if (url.includes("/popular/paths")) {
        return new Response(
          JSON.stringify([{ path: "/sylvia-ccc/geopulse-studio", title: "Overview", count: 7, uniques: 4 }]),
          { status: 200, headers: { "content-type": "application/json" } }
        );
      }
      return new Response("not found", { status: 404 });
    }) as unknown as typeof fetch;

    const live = await ghMod.getGithubRepoAnalytics({
      repo: "sylvia-ccc/geopulse-studio",
      token: "ghp_test_token_only",
      realUsers: 5,
      publicAudits: 40,
      stripeRevenueUsd: 0,
      publishedArticles: 84,
      fetchImpl: mockFetch,
      forceRefresh: true,
    });

    expect(live.available).toBe(true);
    expect(live.trafficAccess).toBe("live_token");
    expect(live.stars).toBe(1);
    expect(live.views14d).toBe(8);
    expect(live.uniqueViews14d).toBe(4);
    expect(live.clones14d).toBe(339);
    expect(live.uniqueCloners14d).toBe(138);
    expect(live.commercial.ciOrBotDominatedClones).toBe(true);
    expect(live.commercial.dimensions.length).toBe(4);
    expect(live.historySnapshots.length).toBe(1);

    // Clear memory cache & verify /api/admin/analytics falls back cleanly to persisted SQLite snapshot
    ghMod.clearGithubMetricsCache();
    const res = await adminAnalyticsRoute.GET(
      new NextRequest("https://geo.workagentpro.com/api/admin/analytics?days=30", {
        headers: { authorization: `Bearer ${adminApiKey}` },
      })
    );
    const json = await res.json();
    expect(res.status).toBe(200);
    expect(json.githubMetrics).toBeDefined();
    expect(json.githubMetrics.trafficAccess).toBe("cached_snapshot");
    expect(json.githubMetrics.clones14d).toBe(339);
    expect(json.githubMetrics.stars).toBe(1);

    // Confirm mature commercial assessment when real stars & Stripe revenue grow
    const mature = ghMod.evaluateGithubCommercialValue({
      stars: 140,
      forks: 22,
      uniqueViews14d: 450,
      clones14d: 260,
      uniqueCloners14d: 120,
      releasesCount: 10,
      repoSizeKb: 2200,
      realUsers: 80,
      publicAudits: 400,
      stripeRevenueUsd: 1200,
      publishedArticles: 90,
    });
    expect(mature.ciOrBotDominatedClones).toBe(false);
    expect(mature.overallScore).toBeGreaterThanOrEqual(75);
    expect(mature.stageLabel).toContain("成熟商业化资产");
  });
});
