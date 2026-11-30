import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it, vi, afterEach } from "vitest";
import { NextRequest } from "next/server";
import type { GeoArticle } from "@/types/geo";

const testDir = fs.mkdtempSync(path.join(os.tmpdir(), "geopulse-v55-test-"));
process.env.GEOPULSE_DB_PATH = path.join(testDir, "v55.sqlite");

const { buildArticleSocialPack, buildAuditSocialPack } = await import("@/lib/geo/social-pack");
const { getIndexNowKey, submitUrlsToIndexNow, INDEXNOW_KEY_PATH } = await import("@/lib/indexnow");
const { publishToTelegram } = await import("@/lib/global-publishers");
const { GET: getIndexNowKeyRoute } = await import("@/app/geopulse-indexnow.txt/route");
const { GET: getPublicProofRoute } = await import("@/app/api/public/proof/route");
const { GET: getSitemapRoute } = await import("@/app/sitemap.xml/route");

function makeArticle(overrides: Partial<GeoArticle> = {}): GeoArticle {
  return {
    id: "art_test_tg",
    userId: "usr_test",
    brandId: "br_test",
    title: "How to Publish an llms.txt Guide <With Examples>",
    slug: "how-to-publish-llms-txt",
    targetKeyword: "llms.txt geo ai search",
    archetype: "howto_playbook",
    targetEngines: ["chatgpt", "perplexity"],
    customWeights: {} as GeoArticle["customWeights"],
    targetChannel: "geo_hub",
    summary: "Short summary",
    directAnswerCapsule: "Publish accurate links & measure fetches separately.",
    markdownContent: "## Heading\n\nBody text",
    faqs: [],
    comparisonTable: null,
    jsonLd: "",
    geoScore: 84,
    dimensionScores: {} as GeoArticle["dimensionScores"],
    engineScores: {} as GeoArticle["engineScores"],
    status: "published",
    generationMode: "builtin",
    views: 0,
    publishedAt: new Date().toISOString(),
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    ...overrides,
  };
}

describe("v5.5 Social Distribution Pack, Telegram Bot API, IndexNow & Public Proof", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  it("generates zero-token bilingual X thread + Telegram share pack with UTM attribution", () => {
    const en = buildArticleSocialPack({
      title: "How to Validate Organization JSON-LD",
      capsule: "Validate JSON syntax, vocabulary, and live rendered markup separately.",
      articleUrl: "https://geo.workagentpro.com/p/org-json-ld",
      language: "en",
      geoScore: 76,
    });
    expect(en.xThread).toHaveLength(3);
    for (const tweet of en.xThread) {
      expect(tweet.length).toBeLessThanOrEqual(275);
    }
    expect(en.xIntentUrl).toContain("twitter.com/intent/tweet");
    expect(en.xIntentUrl).toContain("utm_source%3Dx");
    expect(en.telegramShareUrl).toContain("t.me/share/url");
    expect(en.telegramPost).toContain("utm_source=telegram");

    const zh = buildAuditSocialPack({
      origin: "https://example.com",
      overallScore: 68,
      grade: "B",
      missingCount: 2,
      auditPageUrl: "https://geo.workagentpro.com/audit",
      language: "zh",
    });
    expect(zh.shareText).toContain("example.com");
    expect(zh.shareText).toContain("68/100");
    expect(zh.xIntentUrl).toContain("utm_source%3Dx");
    expect(zh.telegramShareUrl).toContain("utm_source%3Dtelegram");
  });

  it("publishes cleanly via official Telegram Bot API and escapes HTML entities", async () => {
    const mockFetch = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          ok: true,
          result: { message_id: 42, chat: { username: "geopulse_geo" } },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      )
    );
    vi.stubGlobal("fetch", mockFetch);

    const res = await publishToTelegram({
      article: makeArticle(),
      botTokenAndChatId: "123456:ABC-DEF|@geopulse_geo",
      canonicalUrl: "https://geo.workagentpro.com/p/how-to-publish-llms-txt",
    });

    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.publishedUrl).toBe("https://t.me/geopulse_geo/42");
    }
    const [url, init] = mockFetch.mock.calls[0];
    expect(String(url)).toContain("https://api.telegram.org/bot");
    expect(String(url)).toContain("/sendMessage");
    const payload = JSON.parse(String(init.body));
    expect(payload.chat_id).toBe("@geopulse_geo");
    expect(payload.parse_mode).toBe("HTML");
    expect(payload.text).toContain("&lt;With Examples&gt;");
    expect(payload.text).toContain("https://geo.workagentpro.com/p/how-to-publish-llms-txt");
  });

  it("rejects Telegram publishing cleanly when credentials are incomplete", async () => {
    const res = await publishToTelegram({
      article: makeArticle(),
      botTokenAndChatId: "only_token_no_chat",
      canonicalUrl: "https://geo.workagentpro.com/p/test",
    });
    expect(res.ok).toBe(false);
  });

  it("produces deterministic IndexNow verification key and submits only same-host URLs", async () => {
    vi.stubEnv("APP_URL", "https://geo.workagentpro.com");
    const key1 = getIndexNowKey("https://geo.workagentpro.com");
    const key2 = getIndexNowKey("https://geo.workagentpro.com");
    expect(key1).toBe(key2);
    expect(key1).toMatch(/^[a-f0-9]{32}$/);

    const keyResp = await getIndexNowKeyRoute(
      new NextRequest("https://geo.workagentpro.com/geopulse-indexnow.txt")
    );
    expect(keyResp.status).toBe(200);
    expect((await keyResp.text()).trim()).toBe(key1);

    const mockFetch = vi.fn().mockResolvedValue(new Response("", { status: 202 }));
    const submit = await submitUrlsToIndexNow({
      baseUrl: "https://geo.workagentpro.com",
      urls: [
        "https://geo.workagentpro.com/",
        "https://geo.workagentpro.com/audit?lang=en",
        "https://evil.example.com/should-be-filtered",
      ],
      fetchImpl: mockFetch as unknown as typeof fetch,
    });
    expect(submit.ok).toBe(true);
    expect(submit.status).toBe(202);
    expect(submit.submittedCount).toBe(2);
    expect(submit.keyLocation).toBe(`https://geo.workagentpro.com${INDEXNOW_KEY_PATH}`);
    const sent = JSON.parse(String(mockFetch.mock.calls[0][1].body));
    expect(sent.host).toBe("geo.workagentpro.com");
    expect(sent.urlList).toEqual([
      "https://geo.workagentpro.com/",
      "https://geo.workagentpro.com/audit?lang=en",
    ]);
  });

  it("serves non-PII public proof telemetry and includes /proof in /sitemap.xml", async () => {
    vi.stubEnv("APP_URL", "https://geo.workagentpro.com");
    const proofRes = await getPublicProofRoute();
    expect(proofRes.status).toBe(200);
    const data = await proofRes.json();
    expect(data.identityBasis).toBe("user-agent-claim");
    expect(typeof data.totals.publishedArticles).toBe("number");
    expect(Array.isArray(data.searchVisibilityBenchmarks)).toBe(true);
    expect(data.searchVisibilityBenchmarks.length).toBeGreaterThanOrEqual(4);
    expect(JSON.stringify(data)).not.toContain("@gmail.com");

    const smRes = await getSitemapRoute(
      new NextRequest("https://geo.workagentpro.com/sitemap.xml")
    );
    const xml = await smRes.text();
    expect(xml).toContain("https://geo.workagentpro.com/proof");
    expect(xml).toContain("https://geo.workagentpro.com/proof?lang=en");
  });
});
