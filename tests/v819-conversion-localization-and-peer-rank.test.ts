import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import React from "react";
import { afterAll, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { renderToStaticMarkup } from "react-dom/server";

(globalThis as unknown as { React: typeof React }).React = React;

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => "/",
}));

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "geopulse-v819-"));
process.env.GEOPULSE_DATA_DIR = tmpDir;
process.env.GEOPULSE_DB_PATH = path.join(tmpDir, "test.sqlite");
process.env.SESSION_SECRET = "test-v819-conversion-localization-peer-rank-secret-32c";
process.env.APP_URL = "https://geo.workagentpro.com";

describe("v8.19.0 Conversion Engine, Strict EN/ZH Localization & Industry Peer Ranking Test", () => {
  afterAll(() => {
    vi.restoreAllMocks();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it("supports 2-field registration (no name required), exposes unclaimed +8 welcome gift in /api/auth/me, and clears it after 1-click redeem", async () => {
    const { POST: registerPost } = await import("@/app/api/auth/register/route");
    const { GET: meGet } = await import("@/app/api/auth/me/route");
    const { POST: redeemPost } = await import("@/app/api/billing/redeem/route");
    const { SESSION_COOKIE_NAME } = await import("@/lib/auth");

    const regReq = new NextRequest("https://geo.workagentpro.com/api/auth/register", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email: "alice.chen@acmesaas.io",
        password: "Password123!",
      }),
    });
    const regRes = await registerPost(regReq);
    expect(regRes.status).toBe(201);
    const regJson = (await regRes.json()) as {
      user: { id: string; name: string; creditsBalance: number };
    };
    expect(regJson.user.name).toBe("alice chen");
    expect(regJson.user.creditsBalance).toBe(6);

    const setCookie = regRes.headers.get("set-cookie") || "";
    const tokenMatch = setCookie.match(new RegExp(`${SESSION_COOKIE_NAME}=([^;]+)`));
    expect(tokenMatch?.[1]).toBeTruthy();
    const cookieHeader = `${SESSION_COOKIE_NAME}=${tokenMatch![1]}`;

    // /api/auth/me immediately exposes unclaimed +8 credit welcome gift
    const meRes1 = await meGet(
      new NextRequest("https://geo.workagentpro.com/api/auth/me", {
        headers: { cookie: cookieHeader },
      })
    );
    expect(meRes1.status).toBe(200);
    const meJson1 = (await meRes1.json()) as {
      user: { creditsBalance: number };
      unclaimedWelcomeGift: { code: string; creditsAmount: number } | null;
    };
    expect(meJson1.unclaimedWelcomeGift).not.toBeNull();
    expect(meJson1.unclaimedWelcomeGift?.creditsAmount).toBe(8);
    expect(meJson1.unclaimedWelcomeGift?.code).toMatch(/^GP-CRD-/);

    // 1-click redeem claims +8 credits (6 -> 14)
    const redeemRes = await redeemPost(
      new NextRequest("https://geo.workagentpro.com/api/billing/redeem", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          cookie: cookieHeader,
        },
        body: JSON.stringify({ code: meJson1.unclaimedWelcomeGift!.code }),
      })
    );
    expect(redeemRes.status).toBe(200);

    // /api/auth/me now shows 14 credits and unclaimedWelcomeGift === null
    const meRes2 = await meGet(
      new NextRequest("https://geo.workagentpro.com/api/auth/me", {
        headers: { cookie: cookieHeader },
      })
    );
    const meJson2 = (await meRes2.json()) as {
      user: { creditsBalance: number };
      unclaimedWelcomeGift: { code: string; creditsAmount: number } | null;
    };
    expect(meJson2.user.creditsBalance).toBe(14);
    expect(meJson2.unclaimedWelcomeGift).toBeNull();
  });

  it("computes deterministic peer rankings, direct competitors above/below, and overtake projections across 20 industries", async () => {
    const { computeIndustryPeerRank, PEER_RANK_INDUSTRIES } = await import(
      "@/lib/geo/peer-ranking"
    );

    expect(PEER_RANK_INDUSTRIES.length).toBeGreaterThanOrEqual(20);

    const lowSite = computeIndustryPeerRank({
      domain: "https://my-factory.example.com",
      companyName: "My Factory",
      score: 26,
      grade: "D",
      industryId: "crossborder_saas",
      checks: {
        hasLlmsTxt: false,
        hasLlmsFullTxt: false,
        hasJsonLd: false,
        hasSitemapXml: false,
        isSsrRich: false,
        hasMetaDescription: false,
        hasCanonical: false,
      },
      botPermissions: [
        { bot: "GPTBot", allowed: false },
        { bot: "ClaudeBot", allowed: true },
      ],
    });

    expect(lowSite.rank).toBe(lowSite.totalPeers);
    expect(lowSite.peerAbove).not.toBeNull();
    expect(lowSite.peerAbove!.score).toBeGreaterThan(26);
    expect(lowSite.overtakeSteps.length).toBeGreaterThanOrEqual(4);
    expect(lowSite.projectedScore).toBeGreaterThan(70);
    expect(lowSite.projectedRank).toBeLessThan(lowSite.rank);
    expect(lowSite.rankJump).toBeGreaterThan(0);

    // EN verdict must mention ChatGPT/Claude/Perplexity and NEVER Chinese domestic engines
    expect(lowSite.verdictEn).toMatch(/ChatGPT|Claude|Perplexity/);
    expect(lowSite.verdictEn).not.toMatch(/豆包|DeepSeek|元宝/);

    // Deduplicates if testing a domain already in the benchmark dataset
    const existingPeer = computeIndustryPeerRank({
      domain: "shoplazza.com",
      score: 58,
      grade: "C",
      industryId: "crossborder_saas",
      checks: {
        hasLlmsTxt: false,
        hasLlmsFullTxt: false,
        hasJsonLd: false,
        hasSitemapXml: true,
        isSsrRich: true,
        hasMetaDescription: true,
        hasCanonical: true,
      },
      botPermissions: [{ bot: "GPTBot", allowed: true }],
    });
    const matches = existingPeer.rankedList.filter((r) => r.domain === "shoplazza.com");
    expect(matches).toHaveLength(1);
    expect(matches[0].isTarget).toBe(true);
  });

  it("blocks automated crawlers on /api/public/peer-rank and returns localized EN peer rank results without Doubao leaks", async () => {
    const { GET: peerRankGet, POST: peerRankPost } = await import(
      "@/app/api/public/peer-rank/route"
    );

    const getRes = await peerRankGet();
    expect(getRes.status).toBe(200);
    const getJson = (await getRes.json()) as { totalBenchmarks: number };
    expect(getJson.totalBenchmarks).toBeGreaterThanOrEqual(190);

    // Crawler guard returns 403
    const botRes = await peerRankPost(
      new NextRequest("https://geo.workagentpro.com/api/public/peer-rank", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "User-Agent": "Mozilla/5.0 (compatible; Baiduspider/2.0; +http://www.baidu.com/search/spider.html)",
        },
        body: JSON.stringify({ url: "example.com" }),
      })
    );
    expect(botRes.status).toBe(403);

    // Mock live fetch for external domain
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const u = String(input);
        if (u.endsWith("/robots.txt")) {
          return new Response("User-agent: *\nAllow: /\n", {
            status: 200,
            headers: { "Content-Type": "text/plain" },
          });
        }
        if (u.endsWith("/llms.txt") || u.endsWith("/llms-full.txt") || u.endsWith("/sitemap.xml")) {
          return new Response("Not Found", { status: 404 });
        }
        return new Response(
          "<html><head><title>Acme Cloud ERP</title><meta name='description' content='Cloud ERP for global manufacturers'></head><body><h1>Acme Cloud ERP</h1><p>Short intro.</p></body></html>",
          { status: 200, headers: { "Content-Type": "text/html" } }
        );
      })
    );

    const liveRes = await peerRankPost(
      new NextRequest("https://geo.workagentpro.com/api/public/peer-rank", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/126.0",
        },
        body: JSON.stringify({
          url: "acme-erp.example.com",
          industryId: "enterprise_crm_erp",
          locale: "en",
        }),
      })
    );
    expect(liveRes.status).toBe(200);
    const liveJson = (await liveRes.json()) as {
      auditToken: string;
      report: { botPermissions: Array<{ bot: string; engine: string }> };
      peerRanking: { rank: number; totalPeers: number; industryId: string };
    };
    expect(liveJson.auditToken).toBeTruthy();
    expect(liveJson.peerRanking.industryId).toBe("enterprise_crm_erp");
    expect(liveJson.peerRanking.rank).toBeGreaterThanOrEqual(1);
    expect(liveJson.peerRanking.rank).toBeLessThanOrEqual(liveJson.peerRanking.totalPeers);

    // Strict EN bot localization: Bytespider must not show Chinese "豆包 / 字节生态"
    const byteBot = liveJson.report.botPermissions.find((b) => b.bot === "Bytespider");
    expect(byteBot?.engine).toBe("ByteDance / TikTok AI");
    expect(JSON.stringify(liveJson.report.botPermissions)).not.toMatch(/豆包|字节/);
  });

  it("renders English homepage (/?lang=en) with GPT/Claude/Perplexity/Gemini/Copilot and zero CN engine or WeChat leaks, and indexes /rank in sitemap.xml", async () => {
    const LandingPage = (await import("@/app/page")).default;
    const { GET: sitemapGet } = await import("@/app/sitemap.xml/route");

    const enElement = await LandingPage({ searchParams: Promise.resolve({ lang: "en" }) });
    const enHtml = renderToStaticMarkup(enElement);

    expect(enHtml).toContain("ChatGPT Search");
    expect(enHtml).toContain("Claude (Anthropic)");
    expect(enHtml).toContain("Perplexity AI");
    expect(enHtml).toContain("Google Gemini / AIO");
    expect(enHtml).toContain("Microsoft Copilot");
    expect(enHtml).toContain("/rank?lang=en");

    // Must NEVER leak domestic CN engines or WeChat/Cnblogs in EN view
    expect(enHtml).not.toContain("豆包");
    expect(enHtml).not.toContain("元宝");
    expect(enHtml).not.toContain("DeepSeek");
    expect(enHtml).not.toContain("微信公众号");
    expect(enHtml).not.toContain("博客园");
    expect(enHtml).not.toContain("WeChat");
    expect(enHtml).not.toContain("Cnblogs");

    // Sitemap exposes both /rank and /rank?lang=en
    const smRes = await sitemapGet(new NextRequest("https://geo.workagentpro.com/sitemap.xml"));
    const smXml = await smRes.text();
    expect(smXml).toContain("https://geo.workagentpro.com/rank</loc>");
    expect(smXml).toContain("https://geo.workagentpro.com/rank?lang=en</loc>");
  });
});
