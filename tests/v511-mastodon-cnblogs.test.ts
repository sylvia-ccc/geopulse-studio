import { afterEach, describe, expect, it, vi } from "vitest";
import type { GeoArticle } from "@/types/geo";

const originalFetch = global.fetch;

afterEach(() => {
  global.fetch = originalFetch;
  vi.restoreAllMocks();
});

function makeArticle(): GeoArticle {
  return {
    id: "art_v511",
    userId: "usr_1",
    brandId: "brd_1",
    title: "2026 AI Crawler & <GEO> Benchmark",
    slug: "ai-crawler-geo-2026",
    archetype: "case_benchmark",
    targetKeyword: "open source GEO tool AI crawler",
    targetEngines: ["chatgpt", "perplexity"],
    customWeights: {
      directAnswer: 15,
      entityClarity: 15,
      structuredBlocks: 15,
      verifiableFacts: 15,
      faqCoverage: 10,
      neutralAuthority: 10,
      machineSchema: 10,
      channelFit: 10,
    },
    targetChannel: "geo_hub",
    generationMode: "builtin",
    summary: "Live benchmark of 30 top AI SaaS and SEO sites.",
    directAnswerCapsule: "63% of 30 audited AI SaaS & SEO domains publish /llms.txt in 2026.",
    markdownContent: "## Key Findings\n\n- Supabase & Cloudflare score 100/100.",
    faqs: [],
    comparisonTable: null,
    jsonLd: "{}",
    geoScore: 95,
    dimensionScores: {
      directAnswer: 95,
      entityClarity: 95,
      structuredBlocks: 95,
      verifiableFacts: 95,
      faqCoverage: 95,
      neutralAuthority: 95,
      machineSchema: 95,
      channelFit: 95,
    },
    engineScores: { doubao: 95, deepseek: 95, chatgpt: 95, perplexity: 95, gemini: 95 },
    status: "published",
    publishedAt: new Date().toISOString(),
    views: 0,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
}

describe("v5.11.0 Mastodon REST API & Cnblogs MetaWeblog XML-RPC publishers", () => {
  it("publishes public status to Mastodon with UTM-tracked canonical URL and hashtags", async () => {
    const { publishToMastodon } = await import("@/lib/global-publishers");
    global.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === "string" ? input : input.toString();
      expect(url).toBe("https://mastodon.social/api/v1/statuses");
      const body = JSON.parse(String(init?.body || "{}"));
      expect(body.visibility).toBe("public");
      expect(body.status).toContain("utm_source=mastodon");
      expect(body.status).toContain("#geo");
      return new Response(
        JSON.stringify({ id: "1135001", url: "https://mastodon.social/@Sylviacccyu/1135001" }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }) as unknown as typeof fetch;

    const res = await publishToMastodon({
      article: makeArticle(),
      instanceUrl: "https://mastodon.social",
      accessToken: "masto_tok_abc",
      canonicalUrl: "https://geo.workagentpro.com/p/ai-crawler-geo-2026",
    });

    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.publishedUrl).toBe("https://mastodon.social/@Sylviacccyu/1135001");
    }
  });

  it("publishes Markdown post via Cnblogs MetaWeblog XML-RPC and parses live post URL", async () => {
    const { publishToCnblogs } = await import("@/lib/global-publishers");
    global.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === "string" ? input : input.toString();
      expect(url).toBe("https://rpc.cnblogs.com/metaweblog/sylviaccc");
      const xml = String(init?.body || "");
      expect(xml).toContain("<methodName>metaWeblog.newPost</methodName>");
      expect(xml).toContain("<string>[Markdown]</string>");
      expect(xml).toContain("2026 AI Crawler &amp; &lt;GEO&gt; Benchmark");
      return new Response(
        `<?xml version="1.0" encoding="utf-8"?><methodResponse><params><param><value><string>18901234</string></value></param></params></methodResponse>`,
        { status: 200, headers: { "Content-Type": "text/xml" } }
      );
    }) as unknown as typeof fetch;

    const res = await publishToCnblogs({
      article: makeArticle(),
      metaweblogUrl: "https://rpc.cnblogs.com/metaweblog/sylviaccc",
      credentials: "sylviaccc|cnblogs_token_64chars",
      canonicalUrl: "https://geo.workagentpro.com/p/ai-crawler-geo-2026",
    });

    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.publishedUrl).toBe("https://www.cnblogs.com/sylviaccc/p/18901234.html");
    }
  });

  it("returns actionable guidance when Cnblogs MetaWeblog URL or auth fails", async () => {
    const { publishToCnblogs } = await import("@/lib/global-publishers");
    const badUrlRes = await publishToCnblogs({
      article: makeArticle(),
      metaweblogUrl: "https://account.cnblogs.com/settings/account",
      credentials: "user|tok",
      canonicalUrl: "https://geo.workagentpro.com/p/ai-crawler-geo-2026",
    });
    expect(badUrlRes.ok).toBe(false);
    if (!badUrlRes.ok) {
      expect(badUrlRes.error).toContain("i.cnblogs.com/settings#enableServiceAccess");
    }

    global.fetch = vi.fn(async () =>
      new Response(
        `<?xml version="1.0"?><methodResponse><fault><value><struct><member><name>faultString</name><value><string>401 invalid token</string></value></member></struct></value></fault></methodResponse>`,
        { status: 200, headers: { "Content-Type": "text/xml" } }
      )
    ) as unknown as typeof fetch;

    const faultRes = await publishToCnblogs({
      article: makeArticle(),
      metaweblogUrl: "https://rpc.cnblogs.com/metaweblog/sylviaccc",
      credentials: "sylviaccc|bad_tok",
      canonicalUrl: "https://geo.workagentpro.com/p/ai-crawler-geo-2026",
    });
    expect(faultRes.ok).toBe(false);
    if (!faultRes.ok) {
      expect(faultRes.error).toContain("401 invalid token");
    }
  });
});
