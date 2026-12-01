import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "geopulse-v70-"));
process.env.GEOPULSE_DB_PATH = path.join(tmpDir, "v70.sqlite");
process.env.SESSION_SECRET = "v70-test-session-secret-0123456789abcdef";

const dbMod = await import("@/lib/db");
const radarLib = await import("@/lib/demand-radar");

describe("v7.0.0 Japanese Demand Radar Detection, Draft Repair & All-Presets Scan", () => {
  beforeEach(() => {
    dbMod.getDb().exec("DELETE FROM demand_radar_items;");
  });

  afterAll(() => {
    vi.restoreAllMocks();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it("classifies Japanese threads containing Hiragana/Katakana as 'ja' instead of 'zh' and drafts polite Japanese replies", () => {
    const scoredJa = radarLib.scoreDemandIntent({
      title: "llms.txt の配置を検討 · GPTBot / PerplexityBot の robots.txt 設定",
      snippet: "AI クローラの扱いについて確認中",
      publishedAt: new Date().toISOString(),
    });
    expect(scoredJa.language).toBe("ja");
    expect(scoredJa.score).toBeGreaterThanOrEqual(80);

    const jaDraft = radarLib.buildValueFirstReplyDraft({
      platform: "github",
      title: "llms.txt の配置を検討",
      snippet: "",
      language: "ja",
    });
    expect(jaDraft).toContain("robots.txt");
    expect(jaDraft).toContain("OAI-SearchBot");
    expect(jaDraft).toContain("utm_source=github");
    expect(jaDraft).toContain("開示");
  });

  it("repairs previously misclassified Japanese radar items and supports scanAllPresets deduplication", async () => {
    const db = dbMod.getDb();
    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO demand_radar_items (
        id, external_id, platform, title, url, author, snippet, matched_keyword,
        intent_score, language, reply_draft, status, published_at, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      "rad_old_ja",
      "gh:544",
      "github",
      "llms.txt の配置を検討",
      "https://github.com/munierujp/munieru.jp/issues/544",
      "munierujp",
      "AI クローラ対応",
      "llms.txt",
      87,
      "zh",
      "旧中文草稿",
      "new",
      now,
      now,
      now
    );

    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const u = String(input);
      if (u.includes("hn.algolia.com")) {
        return new Response(
          JSON.stringify({
            hits: [
              {
                objectID: "700001",
                title: "How to get our SaaS cited by ChatGPT Search and Perplexity?",
                story_text: "Checking OAI-SearchBot and llms.txt",
                author: "indie_founder",
                created_at: now,
              },
            ],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      return new Response(JSON.stringify({ items: [], data: { children: [] } }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });

    const res = await radarLib.runLiveDemandRadarScan({
      scanAllPresets: true,
      baseUrl: "https://geo.workagentpro.com",
    });
    fetchSpy.mockRestore();

    expect(res.repairedJapaneseCount).toBe(1);
    expect(res.addedCount).toBe(1);

    const jaItems = radarLib.listDemandRadarItems({ language: "ja" });
    expect(jaItems).toHaveLength(1);
    expect(jaItems[0].replyDraft).toContain("開示");
    expect(jaItems[0].replyDraft).not.toContain("旧中文草稿");
  });
});
