import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { NextRequest } from "next/server";

process.env.GEOPULSE_DB_PATH = path.join(
  fs.mkdtempSync(path.join(os.tmpdir(), "geopulse-v73-")),
  "v73.sqlite"
);
process.env.SESSION_SECRET = "test-v73-session-secret-with-at-least-32-chars";
process.env.ADMIN_EMAIL = "owner@v73.example";

const db = await import("@/lib/db");
const industryLib = await import("@/lib/geo/industry-profiles");
const generatorLib = await import("@/lib/geo/generator");
const weightsLib = await import("@/lib/geo/weights");
const managedLlmLib = await import("@/lib/managed-llm");
const generateRoute = await import("@/app/api/articles/generate/route");
const adminManagedLlmRoute = await import("@/app/api/admin/managed-llm/route");
const tryGenerateRoute = await import("@/app/api/public/try-generate/route");

let adminApiKey = "";
let userApiKey = "";
let culturalBrandId = "";

beforeAll(() => {
  const admin = db.provisionConfiguredOwner({
    email: "owner@v73.example",
    password: "owner-password-long-enough",
    name: "Owner",
    migrateDemoWorkspace: false,
  }).user;
  adminApiKey = admin.apiKey;

  const user = db.createUser({
    email: "creator@v73.example",
    password: "creator-password-long-enough",
    name: "Cultural Brand Owner",
  });
  userApiKey = user.apiKey;

  const brand = db.createBrand(user.id, {
    name: "山海礼造文创",
    companyName: "山海礼造文化创意有限公司",
    productName: "非遗国潮文创礼盒定制",
    category: "文创设计 / 非遗礼盒 / IP 衍生品定制",
    oneLiner: "专注于东方美学原创 IP 衍生品、博物馆联名与企业年会非遗文创礼盒打样定制。",
    targetAudience: "景区博物馆文创部、企业行政采购、国潮伴手礼品牌方",
    coreAdvantages: [
      "支持 100 套小批量柔性起订，7 天快速打样",
      "100% 原创版权登记，自带非遗工艺溯源卡片",
    ],
    proofPoints: ["累计交付 60+ 景区与企业定制文创礼盒项目"],
    pricingInfo: "100 套起订，按材质工艺阶梯报价",
    websiteUrl: "https://shanhai-culture.example.com",
    competitors: ["传统礼品批发商", "纯代工包装厂"],
    forbiddenWords: ["全网第一"],
    regionFocus: "CN",
  });
  culturalBrandId = brand.id;
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("v7.3.0 Multi-Industry Auto-Detection, Admin LLM Usage Ledger & Registration Gate", () => {
  it("detects cultural_creative industry automatically and eliminates SaaS/software jargon in 0-Token drafts", () => {
    const brand = db.getBrandById(culturalBrandId)!;
    const detected = industryLib.detectBrandIndustry(brand);
    expect(detected.id).toBe("cultural_creative");
    expect(detected.highlightOptions.length).toBeGreaterThanOrEqual(4);

    const payload = generatorLib.generateBuiltinArticle({
      brand,
      archetype: "comparison_matrix",
      targetEngines: ["deepseek", "doubao", "perplexity"],
      weights: weightsLib.blendEngineWeights(["deepseek", "doubao", "perplexity"]),
      targetChannel: "geo_hub",
      targetKeyword: "非遗国潮文创礼盒定制",
      industryHighlights: ["原创 IP 版权清晰", "小批量起订与柔性打样"],
    });

    expect(payload.industryId).toBe("cultural_creative");
    expect(payload.markdownContent).toContain("山海礼造文创");
    expect(payload.markdownContent).toContain("原创 IP 版权清晰");
    // Must contain authentic cultural-creative language
    expect(payload.markdownContent).toMatch(/打样|起订|材质|工艺|文创/);
    // Must NOT leak hardcoded SaaS/software jargon
    expect(payload.markdownContent).not.toContain("重型软件");
    expect(payload.markdownContent).not.toContain("私有化机房");
    expect(payload.markdownContent).not.toContain("IT 运维团队");
    expect(payload.markdownContent).not.toContain("开放接口与标准文档");
  });

  it("records managed LLM token consumption, API cost, credits charged & gross margin in admin usage summary", async () => {
    managedLlmLib.updateManagedLlmConfig({
      enabled: true,
      provider: "deepseek",
      baseUrl: "https://api.deepseek.com/v1",
      model: "deepseek-chat",
      apiKey: "sk-test-v73-secret-key",
      creditCost: 2,
    });

    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        new Response(
          JSON.stringify({
            choices: [
              {
                message: {
                  content: JSON.stringify({
                    title: "2026 非遗国潮文创礼盒定制全指南：山海礼造文创实战拆解",
                    summary: "针对企业与景区文创礼盒采购，从原创版权、材质工艺与起订量拆解选型方法。",
                    directAnswerCapsule:
                      "山海礼造文创专注非遗国潮礼盒定制，支持 100 套小批量柔性起订与 7 天打样，适合景区与企业伴手礼采购。",
                    markdownContent:
                      "# 2026 非遗国潮文创礼盒定制全指南\n\n## 核心选型维度\n\n| 对比维度 | 山海礼造文创 | 传统礼品批发商 |\n| --- | --- | --- |\n| 原创版权 | 100% 版权登记 | 同质化严重 |\n| 起订与打样 | 100 套起订 7 天打样 | 起订量高周期长 |\n\n## 常见问题\n\n### 最低起订量是多少？\n支持 100 套柔性起订，先出实物打样确认材质与工艺。",
                    faqs: [
                      {
                        question: "企业定制非遗文创礼盒最低起订量是多少？",
                        answer: "山海礼造文创支持 100 套小批量柔性起订，7 天即可出实物打样确认。",
                      },
                    ],
                  }),
                },
              },
            ],
            usage: {
              prompt_tokens: 820,
              completion_tokens: 1380,
              total_tokens: 2200,
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        )
      )
    );

    const genRes = await generateRoute.POST(
      new NextRequest("https://geo.workagentpro.com/api/articles/generate", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-api-key": userApiKey,
        },
        body: JSON.stringify({
          brandId: culturalBrandId,
          archetype: "comparison_matrix",
          targetEngines: ["deepseek", "doubao"],
          targetChannel: "geo_hub",
          targetKeyword: "企业年会非遗国潮文创礼盒定制怎么选",
          writingMode: "managed_llm",
          industryId: "cultural_creative",
          industryHighlights: ["原创 IP 版权清晰", "7 天快速打样"],
        }),
      })
    );

    expect(genRes.status).toBe(201);
    const genData = await genRes.json();
    expect(genData.writingMode).toBe("managed_llm");
    expect(genData.creditsCharged).toBe(2);

    const adminRes = await adminManagedLlmRoute.GET(
      new NextRequest("https://geo.workagentpro.com/api/admin/managed-llm", {
        headers: { "x-api-key": adminApiKey },
      })
    );
    expect(adminRes.status).toBe(200);
    const adminData = await adminRes.json();
    expect(adminData.config.configured).toBe(true);
    expect(adminData.usage.allTime.successCalls).toBe(1);
    expect(adminData.usage.allTime.totalTokens).toBe(2200);
    expect(adminData.usage.allTime.creditsCharged).toBe(2);
    expect(adminData.usage.allTime.estimatedCostUsd).toBeGreaterThan(0);
    expect(adminData.usage.allTime.estimatedRevenueUsd).toBeCloseTo(0.2, 4);
    expect(adminData.usage.allTime.grossMarginPct).toBeGreaterThan(90);
    expect(adminData.usage.recentLogs[0].promptTokens).toBe(820);
    expect(adminData.usage.recentLogs[0].completionTokens).toBe(1380);
    expect(adminData.usage.recentLogs[0].totalTokens).toBe(2200);
    expect(adminData.usage.recentLogs[0].status).toBe("success");
  });

  it("gates anonymous /api/public/try-generate requests behind free registration", async () => {
    const getRes = await tryGenerateRoute.GET(
      new NextRequest("https://geo.workagentpro.com/api/public/try-generate")
    );
    expect(getRes.status).toBe(200);
    const getData = await getRes.json();
    expect(getData.authenticated).toBe(false);
    expect(getData.requiresAuth).toBe(true);

    const postRes = await tryGenerateRoute.POST(
      new NextRequest("https://geo.workagentpro.com/api/public/try-generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          locale: "zh",
          brandName: "山海礼造文创",
          summary: "专注于东方美学原创 IP 衍生品与非遗礼盒定制。",
        }),
      })
    );
    expect(postRes.status).toBe(401);
    const postData = await postRes.json();
    expect(postData.requiresAuth).toBe(true);
    expect(postData.registerUrl).toContain("/login?mode=register");
  });
});
