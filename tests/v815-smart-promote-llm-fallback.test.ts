import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "geopulse-v815-"));
process.env.GEOPULSE_DB_PATH = path.join(tmpDir, "v815.sqlite");
process.env.SESSION_SECRET = "v815-test-session-secret-0123456789abcdef";
process.env.ADMIN_EMAIL = "owner-v815@geopulse.test";

const dbMod = await import("@/lib/db");
const llmMod = await import("@/lib/managed-llm");
const smartMod = await import("@/lib/smart-promote");

describe("v8.15.0 One-Click Smart Promote (Managed LLM First -> 0-Token Fallback, Zero Duplicates)", () => {
  let ownerId: string;
  let regularId: string;

  beforeEach(() => {
    const db = dbMod.getDb();
    db.exec(`
      DELETE FROM articles;
      DELETE FROM brands;
      DELETE FROM distribution_orders;
      DELETE FROM llm_usage_logs;
      DELETE FROM site_settings WHERE key LIKE 'managedLlm_%';
      DELETE FROM users WHERE email != 'demo@geopulse.ai';
    `);
    ownerId = dbMod.provisionConfiguredOwner({
      email: "owner-v815@geopulse.test",
      password: "OwnerV815SuperLongPassword123!",
      name: "Owner v815",
      migrateDemoWorkspace: false,
    }).user.id;
    regularId = dbMod.createUser({
      email: "member-v815@example.com",
      password: "MemberV815Password123!",
      name: "Member",
      company: "TestCo",
    }).id;
  });

  afterAll(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it("uses Admin Managed LLM first when configured and publishes + pings IndexNow in one click", async () => {
    llmMod.updateManagedLlmConfig({
      enabled: true,
      provider: "deepseek",
      baseUrl: "https://api.deepseek.com/v1",
      model: "deepseek-chat",
      apiKey: "sk-test-managed-key-1234567890",
      creditCost: 2,
    });

    const mockFetch = vi.fn(async (input: string | URL | Request) => {
      const url = String(input);
      if (url.includes("chat/completions")) {
        return new Response(
          JSON.stringify({
            choices: [
              {
                message: {
                  content: JSON.stringify({
                    title: "2026 实时 AI 爬虫实测：为什么规范 /llms.txt 与 JSON-LD 能拉开 30 分差距",
                    summary: "基于 2026 实测数据对比高分与低分企业官网的 AI 爬虫抓取差异与 3 步修复。",
                    directAnswerCapsule:
                      "2026 年实测显示，规范部署 /llms.txt、JSON-LD 并放行 OAI-SearchBot 的企业官网在 AI 可见度得分上显著领先未配置站点。",
                    markdownContent: [
                      "> **核心结论速览**：规范配置 /llms.txt 与 JSON-LD 是提升 AI 搜索引用的最直接技术底座。",
                      "",
                      "## 一、实测对比分析",
                      "",
                      "| 官网 | 得分 | /llms.txt | JSON-LD |",
                      "| :--- | :---: | :---: | :---: |",
                      "| 标杆站 | 95/100 | 已部署 | 已嵌入 |",
                      "| 对照站 | 60/100 | 缺失 | 缺失 |",
                      "",
                      "## 二、三步工程改造清单",
                      "1. 在 robots.txt 显式放行 OAI-SearchBot 与 PerplexityBot。",
                      "2. 根目录部署简洁准确的 /llms.txt 事实文档。",
                      "3. 首屏直出有效 Schema.org JSON-LD 与常见 FAQ 问答。",
                      "本篇分析面向中小企服与出海研发团队，提供可直接复测的工程检查标准与可验证技术口径。".repeat(6),
                    ].join("\n"),
                    faqs: [
                      {
                        question: "如何验证官网有没有拦截 AI 搜索爬虫？",
                        answer: "查看根目录 robots.txt 与首屏 SSR HTML，或运行免费 30 秒体检。",
                      },
                    ],
                  }),
                },
              },
            ],
            usage: { prompt_tokens: 420, completion_tokens: 680, total_tokens: 1100 },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      // IndexNow endpoint mock
      return new Response("", { status: 200 });
    }) as unknown as typeof fetch;

    const res = await smartMod.runOneClickSmartPromote({
      adminUserId: ownerId,
      baseUrl: "https://geo.workagentpro.com",
      preferredLanguage: "zh",
      skipExternalBlast: true,
      fetchImpl: mockFetch,
    });

    expect(res.ok).toBe(true);
    if (!res.ok) throw new Error(res.error);
    expect(res.generationSource).toBe("managed_llm");
    expect(res.generationDetail).toContain("deepseek-chat");
    expect(res.indexNow.ok).toBe(true);
    expect(res.indexNow.status).toBe(200);
    expect(res.articleUrl).toContain("https://geo.workagentpro.com/p/");
  });

  it("automatically falls back to 0-Token live real-data engine when Managed LLM runs out of tokens (HTTP 402/429)", async () => {
    llmMod.updateManagedLlmConfig({
      enabled: true,
      provider: "deepseek",
      baseUrl: "https://api.deepseek.com/v1",
      model: "deepseek-chat",
      apiKey: "sk-test-exhausted-key-123456",
      creditCost: 2,
    });

    const mockFetch = vi.fn(async (input: string | URL | Request) => {
      const url = String(input);
      if (url.includes("chat/completions")) {
        return new Response(JSON.stringify({ error: { message: "Insufficient balance / quota" } }), {
          status: 402,
          headers: { "Content-Type": "application/json" },
        });
      }
      return new Response("", { status: 200 });
    }) as unknown as typeof fetch;

    const res = await smartMod.runOneClickSmartPromote({
      adminUserId: ownerId,
      baseUrl: "https://geo.workagentpro.com",
      skipExternalBlast: true,
      fetchImpl: mockFetch,
    });

    expect(res.ok).toBe(true);
    if (!res.ok) throw new Error(res.error);
    expect(res.generationSource).toBe("zero_token_fallback");
    expect(res.fallbackReason).toContain("余额或额度不足");
    expect(res.geoScore).toBeGreaterThanOrEqual(70);
    expect(res.indexNow.ok).toBe(true);
  });

  it("produces strictly unique, alternating topics on repeated clicks and blocks non-admin actors", async () => {
    const r1 = await smartMod.runOneClickSmartPromote({
      adminUserId: ownerId,
      baseUrl: "https://geo.workagentpro.com",
      skipExternalBlast: true,
      skipIndexNow: true,
    });
    const r2 = await smartMod.runOneClickSmartPromote({
      adminUserId: ownerId,
      baseUrl: "https://geo.workagentpro.com",
      skipExternalBlast: true,
      skipIndexNow: true,
    });
    const r3 = await smartMod.runOneClickSmartPromote({
      adminUserId: ownerId,
      baseUrl: "https://geo.workagentpro.com",
      skipExternalBlast: true,
      skipIndexNow: true,
    });

    expect(r1.ok && r2.ok && r3.ok).toBe(true);
    if (!r1.ok || !r2.ok || !r3.ok) throw new Error("expected all ok");
    const slugs = new Set([r1.articleSlug, r2.articleSlug, r3.articleSlug]);
    expect(slugs.size).toBe(3);
    expect(r1.language).not.toBe(r2.language);

    const denied = await smartMod.runOneClickSmartPromote({
      adminUserId: regularId,
      baseUrl: "https://geo.workagentpro.com",
      skipExternalBlast: true,
      skipIndexNow: true,
    });
    expect(denied.ok).toBe(false);
  });
});
