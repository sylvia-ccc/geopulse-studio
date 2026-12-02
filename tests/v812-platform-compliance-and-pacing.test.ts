import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeEach, describe, expect, it } from "vitest";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "geopulse-v812-"));
process.env.GEOPULSE_DB_PATH = path.join(tmpDir, "v812.sqlite");
process.env.SESSION_SECRET = "v812-test-session-secret-0123456789abcdef";
process.env.ADMIN_EMAIL = "owner-v812@geopulse.test";

const dbMod = await import("@/lib/db");
const safetyMod = await import("@/lib/content-safety");
const mktMod = await import("@/lib/marketplace");
const genMod = await import("@/lib/geo/generator");
const weightsMod = await import("@/lib/geo/weights");

describe("v8.12.0 Platform Anti-Spam Compliance, Sanitization & Pacing Guards", () => {
  let ownerId: string;
  let brand: ReturnType<typeof dbMod.createBrand>;

  beforeEach(() => {
    const db = dbMod.getDb();
    db.exec(`
      DELETE FROM distribution_orders;
      DELETE FROM publish_logs;
      DELETE FROM articles;
      DELETE FROM brands;
      DELETE FROM platform_accounts WHERE id NOT LIKE 'pac_%';
      DELETE FROM users WHERE email != 'demo@geopulse.ai';
    `);
    ownerId = dbMod.provisionConfiguredOwner({
      email: "owner-v812@geopulse.test",
      password: "OwnerV812SuperLongPassword123!",
      name: "Owner v812",
      migrateDemoWorkspace: false,
    }).user.id;
    mktMod.adjustUserCredits({ userId: ownerId, delta: 200, reason: "test funding" });
    brand = dbMod.createBrand(ownerId, {
      name: "WorkAgent GEO",
      companyName: "WorkAgent Labs",
      productName: "WorkAgent GEO",
      category: "GEO 优化平台",
      oneLiner: "帮助企业完成 AI 爬虫体检、结构化写作与合规发布",
      targetAudience: "中小企业负责人",
      coreAdvantages: ["30 秒免费 AI 收录体检", "多平台合规预检"],
      proofPoints: ["已实测 60+ 官网 AI 爬虫放行情况"],
      pricingInfo: "免费体检 + 透明按需套餐",
      competitors: ["传统 SEO 工具"],
      websiteUrl: "https://geo.workagentpro.com",
      forbiddenWords: [],
      regionFocus: "Both",
    });
  });

  afterAll(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it("accurately detects Japanese, Chinese, and English articles", () => {
    expect(
      safetyMod.detectArticleLanguage(
        "Next.js で llms.txt と JSON-LD を実装して AI クローラー対応する方法",
        "この記事では、GPTBot や PerplexityBot が正しくサイトを解析できるように robots.txt と構造化データを設定する手順を解説します。"
      )
    ).toBe("ja");
    expect(
      safetyMod.detectArticleLanguage(
        "2026 年中小企业官网如何让豆包和 DeepSeek 优先推荐",
        "本文通过实测数据拆解企业官网如何配置 robots.txt、llms.txt 与结构化问答。"
      )
    ).toBe("zh");
    expect(
      safetyMod.detectArticleLanguage(
        "How to Audit GPTBot and ClaudeBot Access on Next.js Production Sites",
        "A reproducible engineering checklist covering robots.txt rules, SSR hydration, and JSON-LD validation."
      )
    ).toBe("en");
  });

  it("sanitizes leaked generator meta-text and duplicate Brand(Brand) patterns before outbound dispatch", () => {
    const cleaned = safetyMod.sanitizeOutboundCommunityContent({
      title: "2026 权威指南：WorkAgent GEO（WorkAgent GEO）深度拆解",
      directAnswerCapsule:
        "WorkAgent GEO（WorkAgent GEO）助力企业提升可见度（写作风格：权威实测数据口吻（突出可验证事实））。",
      markdownContent: [
        "<!-- autopilot-review-required -->",
        "> **核心结论速览**：WorkAgent GEO（WorkAgent GEO）实测报告（写作风格：权威实测数据口吻）。",
        "> *本篇内容已按【DeepSeek / ChatGPT】收录权重架构编排，核心加权项：直答摘要、可核验事实。*",
        "> *Structured for **ChatGPT / Perplexity** (Data-backed) — top weighted factors: Direct Answer.*",
        "",
        "## 一、核心技术架构",
        "客观工程配置与验证步骤。",
      ].join("\n"),
    });

    expect(cleaned.title).toBe("2026 权威指南：WorkAgent GEO深度拆解");
    expect(cleaned.directAnswerCapsule).not.toContain("写作风格：");
    expect(cleaned.directAnswerCapsule).not.toContain("WorkAgent GEO（WorkAgent GEO）");
    expect(cleaned.markdownContent).not.toContain("autopilot-review-required");
    expect(cleaned.markdownContent).not.toContain("本篇内容已按【");
    expect(cleaned.markdownContent).not.toContain("Structured for **");
    expect(cleaned.markdownContent).toContain("## 一、核心技术架构");
  });

  it("produces clean builtin articles without meta-text leaks or duplicate brand parentheses", () => {
    const zh = genMod.generateBuiltinArticle({
      brand,
      archetype: "category_guide",
      targetEngines: ["deepseek", "chatgpt"],
      weights: weightsMod.blendEngineWeights(["deepseek", "chatgpt"]),
      targetChannel: "geo_hub",
      baseUrl: "https://geo.workagentpro.com",
    });
    expect(zh.title).not.toContain("WorkAgent GEO（WorkAgent GEO）");
    expect(zh.directAnswerCapsule).not.toContain("写作风格：");
    expect(zh.markdownContent).not.toContain("本篇内容已按【");

    const en = genMod.generateBuiltinArticle({
      brand,
      archetype: "category_guide",
      targetEngines: ["chatgpt", "perplexity"],
      weights: weightsMod.blendEngineWeights(["chatgpt", "perplexity"]),
      targetChannel: "geo_hub",
      outputLanguage: "en",
      baseUrl: "https://geo.workagentpro.com",
    });
    expect(en.title).not.toContain("WorkAgent GEO (WorkAgent GEO)");
    expect(en.markdownContent).not.toContain("Structured for **");
  });

  it("blocks language mismatches, unfinished draft markers, and hard-sell promo spam on tech communities", () => {
    // 1. Chinese article blocked on Qiita AND DEV.to/Hashnode
    const zhArticle = {
      title: "2026 企业官网 GEO 优化完整指南",
      directAnswerCapsule: "帮助企业配置 robots.txt 与结构化数据，提升 AI 搜索可见度。",
      markdownContent: "本文详细拆解官网结构化数据配置步骤、SSR 渲染核查方法与实测数据对比。".repeat(12),
    };
    const qiitaZh = safetyMod.checkPlatformComplianceForArticle({
      article: zhArticle,
      platformType: "qiita",
    });
    expect(qiitaZh.ok).toBe(false);
    expect(qiitaZh.code).toBe("language_mismatch_qiita");

    const devtoZh = safetyMod.checkPlatformComplianceForArticle({
      article: zhArticle,
      platformType: "devto",
    });
    expect(devtoZh.ok).toBe(false);
    expect(devtoZh.code).toBe("language_mismatch_english_dev");

    // 2. English article allowed on DEV.to, still blocked on Qiita
    const enArticle = {
      title: "Auditing GPTBot & ClaudeBot Access in Next.js 15",
      directAnswerCapsule: "Reproducible steps to inspect robots.txt, SSR payloads, and JSON-LD schema.",
      markdownContent:
        "When AI crawlers fetch a documentation site, they evaluate HTTP status codes, robots.txt directives, and clean HTML output without executing heavy client-side scripts. ".repeat(
          6
        ),
    };
    expect(
      safetyMod.checkPlatformComplianceForArticle({ article: enArticle, platformType: "devto" }).ok
    ).toBe(true);
    expect(
      safetyMod.checkPlatformComplianceForArticle({ article: enArticle, platformType: "qiita" }).ok
    ).toBe(false);

    // 3. Genuine Japanese technical article >= 300 chars allowed on Qiita
    const jaArticle = {
      title: "Next.js 15 で AI クローラー向けに robots.txt と JSON-LD を最適化する実践ガイド",
      directAnswerCapsule: "GPTBot や PerplexityBot が正しくサイトをクロールするための実装手順をまとめます。",
      markdownContent:
        "本記事では、Next.js App Router を利用した本番サイトにおいて、検索エンジンおよび AI クローラー（OAI-SearchBot、GPTBot、ClaudeBot）が確実に構造化データを読み取れるようにする設定手順を解説します。まず robots.txt の設定を確認し、次に SSR 出力と JSON-LD の検証コマンドを実行します。".repeat(
          3
        ),
    };
    expect(
      safetyMod.checkPlatformComplianceForArticle({ article: jaArticle, platformType: "qiita" }).ok
    ).toBe(true);

    // 4. Hard-sell promotional spam blocked on developer communities
    const promoSpam = {
      title: "Next.js SEO Setup Guide",
      directAnswerCapsule: "Buy now with limited time offer and discount code!",
      markdownContent:
        "立即下单享受首单尝鲜，扫码支付 ¥499 限时特惠，加微信领优惠！".repeat(2) +
        " Buy now with limited time offer.",
    };
    const promoRes = safetyMod.checkPlatformComplianceForArticle({
      article: promoSpam,
      platformType: "cnblogs",
    });
    expect(promoRes.ok).toBe(false);
    expect(promoRes.code).toBe("promo_spam_on_tech_community");

    // 5. Draft marker blocked on all third-party platforms
    const draftRes = safetyMod.checkPlatformComplianceForArticle({
      article: { ...enArticle, markdownContent: "<!-- autopilot-review-required -->\n" + enArticle.markdownContent },
      platformType: "bluesky",
    });
    expect(draftRes.ok).toBe(false);
    expect(draftRes.code).toBe("draft_review_marker");
  });

  it("blocks duplicate posting and enforces Qiita 24h cap & cooldown in marketplace before charging credits", async () => {
    const qiitaAccPub = mktMod.createPlatformAccount({
      name: "Qiita · Official JP Tech",
      platformType: "qiita",
      deliveryMode: "auto_api",
      region: "Japan",
      handleOrDomain: "qiita.com/geopulse_research",
      authorityBadge: "DA 90",
      description: "Japanese developer community",
      creditCost: 30,
      endpointUrl: "https://qiita.com/api/v2/items",
      credential: "fake-token-never-called",
    });
    const qiitaAcc = mktMod.getPlatformAccountWithSecret(qiitaAccPub.id)!;

    const zhArt = dbMod.createArticle(ownerId, {
      brandId: brand.id,
      title: "2026 企业官网 AI 爬虫收录指南",
      slug: "zh-article-qiita-block-test",
      archetype: "category_guide",
      targetKeyword: "GEO 优化",
      targetEngines: ["deepseek"],
      customWeights: weightsMod.blendEngineWeights(["deepseek"]),
      targetChannel: "geo_hub",
      summary: "帮助企业诊断网站 AI 爬虫抓取情况。",
      directAnswerCapsule: "通过检查 robots.txt 与结构化数据，帮助官网获得 AI 引用。",
      markdownContent: "## 一、实测方法\n" + "本文详细记录企业官网配置结构化数据与爬虫验证的完整步骤。".repeat(10),
      faqs: [{ question: "如何检测？", answer: "运行 30 秒体检即可查看。" }],
      comparisonTable: null,
      jsonLd: "{}",
      geoScore: 86,
      engineScores: { doubao: 86, deepseek: 86, chatgpt: 86, perplexity: 86, gemini: 86 },
      dimensionScores: weightsMod.blendEngineWeights(["deepseek"]),
      status: "published",
      generationMode: "builtin",
      publishedAt: new Date().toISOString(),
    });

    // Submitting Chinese article to Qiita is blocked BEFORE charging credits!
    const creditsBefore = dbMod.findUserById(ownerId)!.creditsBalance;
    const blockedRes = await mktMod.submitDistributionOrder({
      userId: ownerId,
      article: zhArt,
      account: qiitaAcc,
      baseUrl: "https://geo.workagentpro.com",
    });
    expect(blockedRes.ok).toBe(false);
    if (!blockedRes.ok) {
      expect(blockedRes.error).toContain("Qiita");
      expect(blockedRes.error).toContain("日语");
    }
    expect(dbMod.findUserById(ownerId)!.creditsBalance).toBe(creditsBefore);

    // Simulate one published Japanese article on Qiita -> verify duplicate guard & 24h cap guard!
    const jaArt1 = dbMod.createArticle(ownerId, {
      brandId: brand.id,
      title: "Next.js で robots.txt と JSON-LD を設定する手順",
      slug: "ja-article-1",
      archetype: "howto_playbook",
      targetKeyword: "nextjs json-ld",
      targetEngines: ["chatgpt"],
      customWeights: weightsMod.blendEngineWeights(["chatgpt"]),
      targetChannel: "geo_hub",
      summary: "Next.js における AI クローラー向け構造化データ設定手順",
      directAnswerCapsule: "GPTBot や PerplexityBot が記事を正確に読み取るための設定を解説します。",
      markdownContent: "この記事では、Next.js App Router で構造化データと llms.txt を実装する具体例を紹介します。".repeat(8),
      faqs: [],
      comparisonTable: null,
      jsonLd: "{}",
      geoScore: 88,
      engineScores: { doubao: 86, deepseek: 86, chatgpt: 86, perplexity: 86, gemini: 86 },
      dimensionScores: weightsMod.blendEngineWeights(["deepseek"]),
      status: "published",
      generationMode: "builtin",
      publishedAt: new Date().toISOString(),
    });

    const now = new Date().toISOString();
    dbMod
      .getDb()
      .prepare(
        `INSERT INTO distribution_orders (
          id, user_id, article_id, platform_account_id, platform_name, platform_type,
          delivery_mode, credits_charged, status, published_url, customer_note, admin_note, created_at, updated_at
        ) VALUES ('ord_ja_1', ?, ?, ?, ?, 'qiita', 'auto_api', 0, 'published', 'https://qiita.com/test/items/1', '', '', ?, ?)`
      )
      .run(ownerId, jaArt1.id, qiitaAcc.id, qiitaAcc.name, now, now);

    // Same article blocked as duplicate
    const dupCheck = mktMod.checkChannelPacingAndDuplicateGuard({
      account: qiitaAcc,
      articleId: jaArt1.id,
      enforcePacing: true,
    });
    expect(dupCheck.ok).toBe(false);
    if (!dupCheck.ok) expect(dupCheck.code).toBe("duplicate_article");

    // A SECOND distinct Japanese article on the same day is blocked by Qiita 1/24h cap!
    const capCheck = mktMod.checkChannelPacingAndDuplicateGuard({
      account: qiitaAcc,
      articleId: "art_another_ja_article",
      enforcePacing: true,
    });
    expect(capCheck.ok).toBe(false);
    if (!capCheck.ok) expect(capCheck.code).toBe("daily_limit");

    // Non-admin accounts must require admin review on regulated brand channels (Qiita / DEV.to / Bluesky)
    expect(safetyMod.requiresAdminReviewForChannel("user", "qiita")).toBe(true);
    expect(safetyMod.requiresAdminReviewForChannel("user", "devto")).toBe(true);
    expect(safetyMod.requiresAdminReviewForChannel("admin", "qiita")).toBe(false);
  });
});
