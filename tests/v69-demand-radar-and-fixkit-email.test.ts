import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { NextRequest } from "next/server";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "geopulse-v69-"));
process.env.GEOPULSE_DB_PATH = path.join(tmpDir, "v69.sqlite");
process.env.SESSION_SECRET = "v69-test-session-secret-0123456789abcdef";
process.env.ADMIN_EMAIL = "owner-v69@geopulse.test";

const dbMod = await import("@/lib/db");
const radarLib = await import("@/lib/demand-radar");
const outreachLib = await import("@/lib/outreach");
const radarRoute = await import("@/app/api/admin/demand-radar/route");

describe("v6.9.0 Fix-Kit Email Lead Magnet & High-Intent Demand Radar", () => {
  let superAdmin: ReturnType<typeof dbMod.provisionConfiguredOwner>["user"];

  beforeEach(() => {
    const db = dbMod.getDb();
    db.exec(`
      DELETE FROM demand_radar_items;
      DELETE FROM users WHERE email != 'demo@geopulse.ai';
    `);
    superAdmin = dbMod.provisionConfiguredOwner({
      email: "owner-v69@geopulse.test",
      password: "OwnerV69SuperLongPassword123!",
      name: "Owner v69",
      migrateDemoWorkspace: false,
    }).user;
  });

  afterAll(() => {
    vi.restoreAllMocks();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it("embeds tailored copy-paste robots.txt and /llms.txt starter templates inside Mode A inbound audit emails (ZH & EN)", () => {
    const zh = outreachLib.buildPersonalizedAuditEmail({
      companyName: "星海科技",
      contactName: "张总",
      websiteUrl: "https://hsot.com.cn",
      segment: "saas_growth",
      auditScore: 26,
      auditGrade: "D",
      auditMissing: ["Missing /llms.txt", "Missing JSON-LD"],
      baseUrl: "https://geo.workagentpro.com",
      senderBrand: "GeoPulse Studio",
      locale: "zh",
    });
    expect(zh.subject).toContain("专属修复包");
    expect(zh.body).toContain("User-agent: OAI-SearchBot");
    expect(zh.body).toContain("https://hsot.com.cn/sitemap.xml");
    expect(zh.body).toContain("/llms.txt");

    const en = outreachLib.buildPersonalizedAuditEmail({
      companyName: "Acme SaaS",
      contactName: "Alex",
      websiteUrl: "https://acme-saas.io",
      segment: "saas_growth",
      auditScore: 54,
      auditGrade: "C",
      auditMissing: ["Missing /llms.txt"],
      baseUrl: "https://geo.workagentpro.com",
      senderBrand: "GeoPulse Studio",
      locale: "en",
    });
    expect(en.subject).toContain("Free Fix Kit");
    expect(en.body).toContain("User-agent: OAI-SearchBot");
    expect(en.body).toContain("https://acme-saas.io/sitemap.xml");
    expect(en.body).toContain("$1 Starter Pack");
  });

  it("scores high-intent public questions accurately and drafts transparent, value-first replies", () => {
    const scoredEn = radarLib.scoreDemandIntent({
      title: "How to configure llms.txt and OAI-SearchBot so ChatGPT cites our SaaS?",
      snippet: "Looking for an Otterly alternative to audit our site.",
      publishedAt: new Date().toISOString(),
    });
    expect(scoredEn.language).toBe("en");
    expect(scoredEn.score).toBeGreaterThanOrEqual(85);

    const draftEn = radarLib.buildValueFirstReplyDraft({
      platform: "hackernews",
      title: "How to configure llms.txt?",
      snippet: "",
      language: "en",
    });
    expect(draftEn).toContain("OAI-SearchBot");
    expect(draftEn).toContain("utm_source=hackernews");
    expect(draftEn.toLowerCase()).toContain("disclosure");

    const scoredZh = radarLib.scoreDemandIntent({
      title: "怎么让 DeepSeek 和豆包搜到我们公司官网？GEO 怎么优化？",
      snippet: "企业官网搜不到产品求推荐工具",
      publishedAt: new Date().toISOString(),
    });
    expect(scoredZh.language).toBe("zh");
    expect(scoredZh.score).toBeGreaterThanOrEqual(80);
  });

  it("enforces admin auth on /api/admin/demand-radar, persists scanned items, and updates status cleanly", async () => {
    const regularUser = dbMod.createUser({
      email: "user@example.com",
      password: "UserPassword123!",
      name: "Normal User",
    });

    const denied = await radarRoute.GET(
      new NextRequest("https://geo.workagentpro.com/api/admin/demand-radar", {
        headers: { "x-api-key": regularUser.apiKey },
      })
    );
    expect(denied.status).toBe(403);

    // Mock upstream public APIs deterministically for test speed & zero flakiness
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const u = String(input);
      if (u.includes("hn.algolia.com")) {
        return new Response(
          JSON.stringify({
            hits: [
              {
                objectID: "998877",
                title: "Ask HN: How to get ChatGPT Search to cite our docs with llms.txt?",
                story_text: "Checking GPTBot and OAI-SearchBot settings.",
                author: "founder_hn",
                created_at: new Date().toISOString(),
              },
            ],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      if (u.includes("v2ex.com")) {
        return new Response(
          JSON.stringify([
            {
              id: 112233,
              title: "独立站怎么让 DeepSeek 和豆包搜到？有人做过 GEO 优化吗？",
              url: "https://www.v2ex.com/t/112233",
              content: "官网搜不到求助",
              created: Math.floor(Date.now() / 1000),
              member: { username: "indie_cn" },
            },
          ]),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      return new Response(JSON.stringify({ items: [], data: { children: [] } }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });

    const scanRes = await radarRoute.POST(
      new NextRequest("https://geo.workagentpro.com/api/admin/demand-radar", {
        method: "POST",
        headers: { "content-type": "application/json", "x-api-key": superAdmin.apiKey },
        body: JSON.stringify({ presetId: "all_geo" }),
      })
    );
    fetchSpy.mockRestore();
    expect(scanRes.status).toBe(200);
    const scanJson = await scanRes.json();
    expect(scanJson.addedCount).toBe(2);
    expect(scanJson.items).toHaveLength(2);

    const firstId = scanJson.items[0].id;
    const patchRes = await radarRoute.PATCH(
      new NextRequest("https://geo.workagentpro.com/api/admin/demand-radar", {
        method: "PATCH",
        headers: { "content-type": "application/json", "x-api-key": superAdmin.apiKey },
        body: JSON.stringify({ id: firstId, status: "replied", replyDraft: "Custom edited reply" }),
      })
    );
    expect(patchRes.status).toBe(200);
    const patched = await patchRes.json();
    expect(patched.item.status).toBe("replied");
    expect(patched.item.replyDraft).toBe("Custom edited reply");

    const delRes = await radarRoute.DELETE(
      new NextRequest(`https://geo.workagentpro.com/api/admin/demand-radar?id=${firstId}`, {
        headers: { "x-api-key": superAdmin.apiKey },
      })
    );
    expect(delRes.status).toBe(200);
    expect((await delRes.json()).ok).toBe(true);
  });

  it("splits multi-clause OR queries for Algolia/GitHub and rejects off-topic noise threads", () => {
    expect(
      radarLib.splitRadarTerms('llms.txt OR GPTBot OR "AI search" OR "extra"', 3)
    ).toEqual(["llms.txt", "GPTBot", "AI search"]);

    expect(
      radarLib.isRelevantGeoThread("How to Get Your Product Cited by ChatGPT and Perplexity")
    ).toBe(true);
    expect(
      radarLib.isRelevantGeoThread("独立站怎么让 DeepSeek 和豆包搜到官网？GEO 怎么优化？")
    ).toBe(true);
    expect(
      radarLib.isRelevantGeoThread("由于所有国外 AI 都拒绝帮我处理 GTA6 文件，我被迫使用豆包")
    ).toBe(false);
    expect(
      radarLib.isRelevantGeoThread("地图：面向外国人的中国古诗词学习站（诗韵 / Shiyun）")
    ).toBe(false);
  });
});
