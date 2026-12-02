import type { FAQItem, GeoArticle } from "@/types/geo";
import {
  selectAntiBanPacedAccounts,
  ZERO_TOKEN_BENCHMARK_SPOTLIGHTS,
  type BenchmarkSpotlightSpec,
} from "./autopilot";
import {
  checkPlatformComplianceForArticle,
  detectArticleLanguage,
  inspectGeoArticleSafety,
  sanitizeOutboundCommunityContent,
} from "./content-safety";
import {
  createArticle,
  createBrand,
  createPublishLog,
  findUserById,
  getDb,
  listBrandsByUser,
} from "./db";
import {
  BENCHMARK_OBSERVATIONS,
  BENCHMARK_SNAPSHOT_DATE,
  type BenchmarkSiteObservation,
} from "./geo/benchmarks-dataset";
import { buildGeoJsonLd } from "./geo/schema";
import { auditGeoContent } from "./geo/scorer";
import { blendEngineWeights } from "./geo/weights";
import { submitUrlsToIndexNow } from "./indexnow";
import {
  getManagedLlmRuntimeConfig,
  getManagedLlmUsageSummary,
  recordManagedLlmUsage,
} from "./managed-llm";
import {
  checkChannelPacingAndDuplicateGuard,
  getPlatformAccountWithSecret,
  listPlatformAccounts,
  submitGlobalBlastOrder,
  type PlatformAccountWithSecret,
} from "./marketplace";
import { assertSafeExternalUrl } from "./ssrf";

export interface SmartPromoteTopicCandidate {
  slug: string;
  language: "zh" | "en";
  sectorLabel: string;
  reasonZh: string;
  leader: BenchmarkSiteObservation;
  challenger: BenchmarkSiteObservation;
  peers: BenchmarkSiteObservation[];
  titleHint: string;
  keyword: string;
  buyerQueries: string[];
  industryTakeaway: string;
}

export interface SmartPromoteOutcome {
  ok: true;
  articleId: string;
  articleSlug: string;
  articleTitle: string;
  articleUrl: string;
  language: "zh" | "en";
  geoScore: number;
  topicReason: string;
  generationSource: "managed_llm" | "zero_token_fallback";
  generationDetail: string;
  fallbackReason?: string;
  publishedChannels: Array<{
    platformName: string;
    platformType: string;
    publishedUrl: string;
  }>;
  skippedChannels: Array<{
    name: string;
    platformType: string;
    reason: string;
  }>;
  indexNow: {
    ok: boolean;
    status: number;
    submittedCount: number;
  };
  message: string;
}

const CATEGORY_LABEL_ZH: Record<string, string> = {
  ai_dev: "AI 开发基础设施与编程工具",
  saas_seo: "传统 SEO 软件与独立站建站",
  agency: "SEO 与内容代运营机构",
  cn_ai: "国产大模型与 AI 应用平台",
  ecommerce_growth: "电商增长与 SaaS 支付",
  cloud_devtools: "云原生与在线协作 SaaS",
  cultural_creative: "文创潮玩与品牌 IP",
  consumer_dtc: "消费电子与 DTC 出海品牌",
  manufacturing_ev: "工业制造与新能源出海",
  edtech_services: "国际教育、咨询与医疗服务",
  geo_platforms: "全球 GEO 与 AI 搜索监测平台",
  china_outbound: "中国出海科技与智能硬件",
  global_internet: "全球头部互联网与 AI 应用",
  crossborder_saas: "跨境电商 SaaS 与全球支付",
  consumer_food_beauty: "国货美妆与新消费出海",
  enterprise_crm_erp: "企业级 ERP / CRM 与协同软件",
  cybersecurity_cloud: "网络安全与零信任 B2B",
  data_ai_infra: "数据仓库与 AI 向量底座",
  wealth_fintech_b2b: "B2B 金融、财税与企业支付",
  medtech_health_b2b: "医疗器械与生命科学健康",
};

/**
 * Picks a 100% brand-new, non-duplicate topic based on live database state:
 * 1) Checks the language of the latest published article to alternate ZH/EN naturally.
 * 2) Prioritizes recently audited external domains & high-WTP SEO->GEO spotlights not yet published.
 * 3) Falls back to an inexhaustible dynamic real-data pair generator from the 200-site index.
 */
export function pickDynamicSmartTopic(params?: {
  preferredLanguage?: "auto" | "zh" | "en";
}): SmartPromoteTopicCandidate {
  const db = getDb();
  const existingRows = db
    .prepare("SELECT slug, title, created_at FROM articles ORDER BY created_at DESC LIMIT 400")
    .all() as Array<{ slug?: string; title?: string; created_at?: string }>;
  const existingSlugs = new Set(existingRows.map((r) => String(r.slug || "").toLowerCase()));
  const existingTitles = new Set(existingRows.map((r) => String(r.title || "").toLowerCase()));

  // Determine natural language cadence (alternate ZH / EN unless caller requests explicit language)
  let targetLang: "zh" | "en" = "zh";
  if (params?.preferredLanguage === "zh" || params?.preferredLanguage === "en") {
    targetLang = params.preferredLanguage;
  } else if (existingRows.length > 0) {
    const lastLang = detectArticleLanguage(String(existingRows[0].title || ""), "");
    targetLang = lastLang === "zh" ? "en" : "zh";
  }

  // Live signal: check recently audited external domains in outreach_leads / site_audit_snapshots
  const recentAuditDomains = new Set<string>();
  try {
    const leadRows = db
      .prepare(
        `SELECT website_url FROM outreach_leads
         WHERE audit_score IS NOT NULL AND audit_score < 78
         ORDER BY created_at DESC LIMIT 30`
      )
      .all() as Array<{ website_url?: string }>;
    for (const r of leadRows) {
      const raw = String(r.website_url || "").trim();
      if (!raw) continue;
      try {
        const host = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`).hostname
          .replace(/^www\./i, "")
          .toLowerCase();
        if (host) recentAuditDomains.add(host);
      } catch {
        // ignore malformed url
      }
    }
  } catch {
    // non-fatal
  }

  const recentAuditCategories = new Set<string>();
  for (const obs of BENCHMARK_OBSERVATIONS) {
    if (recentAuditDomains.has(obs.domain.toLowerCase())) {
      recentAuditCategories.add(obs.category);
    }
  }

  const pickFromSpotlight = (
    spec: BenchmarkSpotlightSpec,
    reasonZh: string
  ): SmartPromoteTopicCandidate | null => {
    const leader = BENCHMARK_OBSERVATIONS.find((o) => o.domain === spec.leaderDomain);
    const challenger = BENCHMARK_OBSERVATIONS.find((o) => o.domain === spec.challengerDomain);
    if (!leader || !challenger) return null;
    const peers = BENCHMARK_OBSERVATIONS.filter(
      (o) =>
        o.category === leader.category &&
        o.domain !== leader.domain &&
        o.domain !== challenger.domain
    ).slice(0, 3);
    return {
      slug: spec.slug,
      language: spec.language,
      sectorLabel: spec.sectorLabel,
      reasonZh,
      leader,
      challenger,
      peers,
      titleHint: spec.title,
      keyword: spec.keyword,
      buyerQueries: spec.buyerQueries || [],
      industryTakeaway: spec.industryTakeaway || "",
    };
  };

  // Pool of unpublished curated spotlights (newest high-WTP SEO->GEO ones prioritized first!)
  const unpublishedCurated = [...ZERO_TOKEN_BENCHMARK_SPOTLIGHTS]
    .reverse()
    .filter(
      (s) => !existingSlugs.has(s.slug.toLowerCase()) && !existingTitles.has(s.title.toLowerCase())
    );

  // 1. Prefer unpublished spotlight matching BOTH recently audited active sectors AND alternating language
  if (recentAuditCategories.size > 0) {
    const hotMatch = unpublishedCurated.find((s) => {
      const obs = BENCHMARK_OBSERVATIONS.find((o) => o.domain === s.leaderDomain);
      return s.language === targetLang && obs && recentAuditCategories.has(obs.category);
    });
    if (hotMatch) {
      const built = pickFromSpotlight(
        hotMatch,
        `命中近期实测活跃行业「${hotMatch.sectorLabel}」+ 中英轮换策略`
      );
      if (built) return built;
    }
  }

  // 2. Prefer unpublished curated spotlight matching alternating language
  const langMatch = unpublishedCurated.find((s) => s.language === targetLang);
  if (langMatch) {
    const built = pickFromSpotlight(
      langMatch,
      `高付费 SEO→GEO 垂直赛道轮换「${langMatch.sectorLabel}」（严格去重未发选题）`
    );
    if (built) return built;
  }

  // 3. Any remaining unpublished curated spotlight
  if (unpublishedCurated.length > 0) {
    const built = pickFromSpotlight(
      unpublishedCurated[0],
      `高付费行业实测专题库「${unpublishedCurated[0].sectorLabel}」`
    );
    if (built) return built;
  }

  // 4. Infinite Dynamic Real-Data Pair Synthesizer (never runs out even after 100+ clicks!)
  const byCat = new Map<string, BenchmarkSiteObservation[]>();
  for (const obs of BENCHMARK_OBSERVATIONS) {
    if (obs.category === "self") continue;
    const arr = byCat.get(obs.category) || [];
    arr.push(obs);
    byCat.set(obs.category, arr);
  }

  const todayStamp = new Date().toISOString().slice(0, 10).replace(/-/g, "");
  const suffix = Math.random().toString(36).slice(2, 5);
  const categories = Array.from(byCat.keys());

  for (const cat of categories) {
    const sites = (byCat.get(cat) || []).slice().sort((a, b) => b.score - a.score);
    if (sites.length < 2) continue;
    for (let i = 0; i < Math.min(3, sites.length); i++) {
      for (let j = sites.length - 1; j > i; j--) {
        const leader = sites[i];
        const challenger = sites[j];
        if (leader.score - challenger.score < 12) continue;
        const baseSlug = `${targetLang === "zh" ? "cn" : "en"}-geo-live-${leader.domain.split(".")[0]}-vs-${challenger.domain.split(".")[0]}-${todayStamp}`;
        if (existingSlugs.has(baseSlug)) continue;
        const sectorLabel = CATEGORY_LABEL_ZH[cat] || cat;
        const peers = sites
          .filter((s) => s.domain !== leader.domain && s.domain !== challenger.domain)
          .slice(0, 3);
        const titleHint =
          targetLang === "zh"
            ? `${leader.name}（${leader.score} 分）vs ${challenger.name}（${challenger.score} 分）：2026「${sectorLabel}」官网 AI 收录差距与提分拆解`
            : `${leader.name} (${leader.score}/100) vs ${challenger.name} (${challenger.score}/100): 2026 Live AI Crawler & GEO Audit`;
        return {
          slug: baseSlug,
          language: targetLang,
          sectorLabel,
          reasonZh: `基于 200+ 真实体检库动态组合全新对比「${leader.name} vs ${challenger.name}」`,
          leader,
          challenger,
          peers,
          titleHint,
          keyword:
            targetLang === "zh"
              ? `${leader.name} ${challenger.name} ${sectorLabel} GEO 优化 llms.txt 2026`
              : `${leader.name} vs ${challenger.name} llms.txt ai crawler geo 2026`,
          buyerQueries:
            targetLang === "zh"
              ? [
                  `2026 年「${sectorLabel}」赛道哪家服务商更值得优先考虑？`,
                  `为什么同类官网在 DeepSeek 和豆包里的推荐率差距这么大？`,
                ]
              : [
                  `Which platforms lead ${sectorLabel} in AI search citations in 2026?`,
                  `How do high-scoring websites structure /llms.txt and Schema.org for ChatGPT Search?`,
                ],
          industryTakeaway:
            targetLang === "zh"
              ? `在「${sectorLabel}」这类高客单采购赛道，买家越来越习惯直接问 AI 对比清单；补齐 /llms.txt、放行检索爬虫与结构化 JSON-LD 是最快拉开差距的工程抓手。`
              : `In high-ACV B2B categories like ${sectorLabel}, buyers increasingly shortlist vendors via ChatGPT Search and Perplexity — clean SSR HTML, /llms.txt, and JSON-LD directly determine visibility.`,
        };
      }
    }
  }

  // Ultimate guaranteed fallback
  const fallbackLeader = BENCHMARK_OBSERVATIONS[0];
  const fallbackChallenger = BENCHMARK_OBSERVATIONS[BENCHMARK_OBSERVATIONS.length - 2];
  return {
    slug: `smart-geo-pulse-${todayStamp}-${suffix}`,
    language: targetLang,
    sectorLabel: "AI 搜索与高客单 B2B 官网",
    reasonZh: "动态日期实时 GEO 行业对比选题",
    leader: fallbackLeader,
    challenger: fallbackChallenger,
    peers: BENCHMARK_OBSERVATIONS.slice(1, 4),
    titleHint:
      targetLang === "zh"
        ? `2026 实时 AI 收录实测：${fallbackLeader.name}（${fallbackLeader.score} 分）与行业标杆的 GEO 架构拆解`
        : `2026 Live GEO Benchmark: ${fallbackLeader.name} (${fallbackLeader.score}/100) AI Crawler Architecture Breakdown`,
    keyword: "2026 GEO AI search readiness llms.txt json-ld benchmark",
    buyerQueries: [],
    industryTakeaway: "",
  };
}

function buildZeroTokenDraft(
  topic: SmartPromoteTopicCandidate,
  cleanBase: string
): {
  title: string;
  summary: string;
  directAnswerCapsule: string;
  markdownContent: string;
  faqs: FAQItem[];
} {
  const zh = topic.language === "zh";
  const { leader, challenger, peers } = topic;
  const totalSites = BENCHMARK_OBSERVATIONS.length;
  const yn = (v: boolean) => (zh ? (v ? "已部署" : "缺失") : v ? "Yes" : "No");
  const allow = (v: boolean) => (zh ? (v ? "放行" : "拦截") : v ? "Allowed" : "Blocked");

  const tableRows = [leader, challenger, ...peers].map((obs) => {
    const checkUrl = `${cleanBase}/check/${encodeURIComponent(obs.domain)}${zh ? "?lang=zh" : ""}`;
    return `| ${obs.name} (\`${obs.domain}\`) | **${obs.score}/100 (${obs.grade})** | ${yn(obs.hasLlmsTxt)} | ${yn(obs.hasJsonLd)} | ${yn(obs.isSsrRich)} | ${allow(obs.gptBotAllowed)} / ${allow(obs.oaiSearchBotAllowed)} | [${zh ? "现场复测" : "Re-audit"}](${checkUrl}) |`;
  });

  const auditLink = `${cleanBase}/audit?${zh ? "" : "lang=en&"}utm_source=smart_promote&utm_campaign=${encodeURIComponent(topic.slug)}`;
  const capsule = zh
    ? `基于 ${BENCHMARK_SNAPSHOT_DATE} WorkAgent GEO 对 ${totalSites} 家真实官网的统一 HTTP 实测，在「${topic.sectorLabel}」赛道中，${leader.name}（${leader.score}/100，/llms.txt ${yn(leader.hasLlmsTxt)}，JSON-LD ${yn(leader.hasJsonLd)}）领先 ${challenger.name}（${challenger.score}/100，/llms.txt ${yn(challenger.hasLlmsTxt)}，JSON-LD ${yn(challenger.hasJsonLd)}）达 ${leader.score - challenger.score} 分。所有指标均支持现场复测。`
    : `In WorkAgent GEO's reproducible ${BENCHMARK_SNAPSHOT_DATE} live HTTP benchmark across ${totalSites} real websites (${topic.sectorLabel}), ${leader.name} (${leader.score}/100, /llms.txt: ${yn(leader.hasLlmsTxt)}, JSON-LD: ${yn(leader.hasJsonLd)}) outscored ${challenger.name} (${challenger.score}/100, /llms.txt: ${yn(challenger.hasLlmsTxt)}, JSON-LD: ${yn(challenger.hasJsonLd)}) by ${leader.score - challenger.score} points.`;

  const buyerBlock =
    topic.buyerQueries.length > 0 || topic.industryTakeaway
      ? zh
        ? `\n\n## 三、「${topic.sectorLabel}」真实买方 AI 问法与商业机会\n\n${topic.industryTakeaway}\n${
            topic.buyerQueries.length
              ? `\n**高频高意向 AI 提问示例**：\n${topic.buyerQueries.map((q) => `- 「${q}」`).join("\n")}`
              : ""
          }`
        : `\n\n## 3. High-Intent Buyer Queries & GEO Economics in ${topic.sectorLabel}\n\n${topic.industryTakeaway}\n${
            topic.buyerQueries.length
              ? `\n**Real buyer prompts driving organic AI pipeline**:\n${topic.buyerQueries.map((q) => `- *"${q}"*`).join("\n")}`
              : ""
          }`
      : "";

  const markdownContent = zh
    ? `> **核心结论速览**：${capsule}

## 一、实测背景：为什么同赛道官网的 AI 可见度分能差出 ${leader.score - challenger.score} 分？

我们在 **${BENCHMARK_SNAPSHOT_DATE}** 使用开源的 WorkAgent GEO 检测引擎，对「**${topic.sectorLabel}**」赛道多家代表性官网执行了统一口径的实时 HTTP 抓测，对比 **${leader.name}（${leader.score}/100）** 与 **${challenger.name}（${challenger.score}/100）** 的技术配置差异。

## 二、同赛道实测对照表（支持逐站一键现场复测）

| 网站域名 | 技术实测分 | /llms.txt | JSON-LD | 首屏 SSR | GPTBot / OAI-SearchBot | 一键复测 |
| --- | --- | --- | --- | --- | --- | --- |
${tableRows.join("\n")}${buyerBlock}

## ${buyerBlock ? "四" : "三"}、可直接落地的 3 步提分改造

1. **区分搜索爬虫与训练爬虫**：在 \`robots.txt\` 与 CDN WAF 中放行 \`OAI-SearchBot\`、\`PerplexityBot\` 与 \`ClaudeBot\`，避免误拦搜索流量。
2. **上线根目录 \`/llms.txt\`**：用简洁纯文本 Markdown 说明品牌核心业务、透明价格口径、适用客户边界与权威文档入口。
3. **首屏直出规范 Schema.org JSON-LD**：嵌入 \`Organization\` / \`SoftwareApplication\` 与 \`FAQPage\`，避免纯客户端渲染导致 AI 爬虫读到空壳。

## ${buyerBlock ? "五" : "四"}、30 秒免费测一测你的官网

访问 [WorkAgent GEO 免费 30 秒官网体检](${auditLink})（免注册），立即查看 6 大 AI 爬虫放行状态并领取专属可复制修复代码包。`
    : `> **Direct Answer Summary**: ${capsule}

## 1. Why Technical AI Crawler Readiness Varies by ${leader.score - challenger.score} Points Inside ${topic.sectorLabel}

On **${BENCHMARK_SNAPSHOT_DATE}**, we ran WorkAgent GEO's open-source HTTP auditor across ${totalSites} live root domains. Within **${topic.sectorLabel}**, **${leader.name} (${leader.score}/100)** and **${challenger.name} (${challenger.score}/100)** highlight which technical signals determine machine readability.

## 2. Reproducible Sector Comparison (${BENCHMARK_SNAPSHOT_DATE})

| Website | Technical Score | /llms.txt | JSON-LD | SSR HTML | GPTBot / OAI-SearchBot | Verify Live |
| --- | --- | --- | --- | --- | --- | --- |
${tableRows.join("\n")}${buyerBlock}

## ${buyerBlock ? "4" : "3"}. 3 Actionable Technical Fixes Any Team Can Ship

1. **Keep Search Crawlers Allowed**: Explicitly allow \`OAI-SearchBot\` and \`PerplexityBot\` in \`robots.txt\` and your CDN WAF.
2. **Publish a Concise Root \`/llms.txt\`**: Summarize core products, transparent pricing tiers, and key documentation links in plain Markdown.
3. **Serve Valid Schema.org JSON-LD in SSR HTML**: Ensure \`Organization\` and \`FAQPage\` structured data appear in raw server HTML without client-only hydration.

## ${buyerBlock ? "5" : "4"}. Audit Your Own Website in 30 Seconds (Free)

Run a live check at [WorkAgent GEO Free 30s Website Audit](${auditLink}) with zero signup to inspect your crawler rules and get copy-paste remediation files.`;

  const faqs: FAQItem[] = zh
    ? [
        {
          question: `${leader.name}（${leader.score} 分）在 AI 收录技术实测中领先 ${challenger.name}（${challenger.score} 分）的核心原因是什么？`,
          answer: `在 ${BENCHMARK_SNAPSHOT_DATE} 实时 HTTP 检测中，${leader.name} 的 /llms.txt（${yn(leader.hasLlmsTxt)}）与 JSON-LD（${yn(leader.hasJsonLd)}）等机器可读信号更完整，可直接在 WorkAgent GEO 公开页面点击现场复测核验。`,
        },
        {
          question: "如何 30 秒免费检查自家官网是否被 AI 搜索引擎漏抓？",
          answer: `打开 ${cleanBase}/audit 无需注册，输入官网域名即可查看 6 大 AI 爬虫放行状态、缺失项与可直接复制上线的修复代码。`,
        },
      ]
    : [
        {
          question: `Why did ${leader.name} (${leader.score}/100) outscore ${challenger.name} (${challenger.score}/100)?`,
          answer: `In our ${BENCHMARK_SNAPSHOT_DATE} live HTTP benchmark, ${leader.name} shipped stronger root technical signals (/llms.txt: ${yn(leader.hasLlmsTxt)}, JSON-LD: ${yn(leader.hasJsonLd)}). Readers can verify both live on WorkAgent GEO.`,
        },
        {
          question: "How can I audit my own domain's AI crawler access for free?",
          answer: `Run a 30-second live audit at ${cleanBase}/audit?lang=en (no signup required) to get an instant 0–100 score and copy-paste fix templates.`,
        },
      ];

  return {
    title: topic.titleHint,
    summary: capsule.slice(0, 178),
    directAnswerCapsule: capsule,
    markdownContent,
    faqs,
  };
}

async function tryGenerateWithManagedLlm(params: {
  topic: SmartPromoteTopicCandidate;
  cleanBase: string;
  adminUserId: string;
  adminEmail: string;
  fetchImpl?: typeof fetch;
}): Promise<
  | {
      ok: true;
      title: string;
      summary: string;
      directAnswerCapsule: string;
      markdownContent: string;
      faqs: FAQItem[];
      modelLabel: string;
      promptTokens: number;
      completionTokens: number;
    }
  | { ok: false; reason: string }
> {
  const managed = getManagedLlmRuntimeConfig();
  if (!managed.configured || !managed.apiKey) {
    return { ok: false, reason: "管理员尚未配置托管大模型 API Key" };
  }
  if (!managed.enabled) {
    return { ok: false, reason: "托管大模型当前处于关闭状态" };
  }

  const usageSummary = getManagedLlmUsageSummary();
  if (usageSummary.today.calls >= managed.dailyCallCap) {
    return { ok: false, reason: `托管大模型今日调用已达上限（${managed.dailyCallCap} 次/日）` };
  }
  if (usageSummary.today.estimatedCostUsd >= managed.dailyBudgetUsd) {
    return { ok: false, reason: `托管大模型今日费用已达预算熔断上限（$${managed.dailyBudgetUsd}）` };
  }

  let safeEndpoint: URL;
  try {
    safeEndpoint = assertSafeExternalUrl(`${managed.baseUrl.replace(/\/$/, "")}/chat/completions`);
  } catch {
    return { ok: false, reason: "托管大模型 Base URL 安全校验未通过" };
  }

  const { topic, cleanBase } = params;
  const zh = topic.language === "zh";
  const today = new Date().toISOString().slice(0, 10);
  const peerFacts = [topic.leader, topic.challenger, ...topic.peers]
    .map(
      (o) =>
        `- ${o.name} (${o.domain}): Score ${o.score}/100 (Grade ${o.grade}), /llms.txt=${o.hasLlmsTxt ? "YES" : "NO"}, JSON-LD=${o.hasJsonLd ? "YES" : "NO"}, SSR=${o.isSsrRich ? "YES" : "NO"}, GPTBot=${o.gptBotAllowed ? "Allowed" : "Blocked"}, OAI-SearchBot=${o.oaiSearchBotAllowed ? "Allowed" : "Blocked"}, TTFB=${o.ttfbMs}ms`
    )
    .join("\n");

  const auditLink = `${cleanBase}/audit?${zh ? "" : "lang=en&"}utm_source=smart_promote&utm_campaign=${encodeURIComponent(topic.slug)}`;

  const systemPrompt = zh
    ? `你是 WorkAgent GEO 的资深技术主编。请基于提供的【100% 真实 HTTP 实测数据】，撰写一篇客观、深入、能直接被 DeepSeek / 豆包 / ChatGPT / Perplexity 引用的行业 GEO 实测分析文章。
严格合规红线：
1. 只能引用下方给出的真实实测分数与配置，严禁杜撰任何未给出的百分比、案例或客户数据。
2. 严禁出现硬广或浮夸词（如“全网第一/秒杀/立即下单/扫码支付/加微信/¥499/¥7”），保持中立专业技术评测口吻。
3. 严禁外链农场：全文最多只包含 1 个 WorkAgent GEO 免费体检链接，禁止重复堆砌同一 URL。
4. 严禁输出任何“写作风格：”“本篇内容已按...”等内部元注释。
5. 严格返回单个合法 JSON 对象。`
    : `You are the senior technical editor at WorkAgent GEO. Write an authoritative, objective, data-backed GEO readiness analysis grounded strictly in the provided live HTTP benchmark measurements.
Strict compliance rules:
1. Cite ONLY the exact measured scores and technical flags given below. Never invent statistics or fake customer stories.
2. Zero hype or hard-sell promo CTA wording (no "buy now", "discount code", "limited time offer", "#1 guaranteed"). Keep an objective engineering tone suitable for DEV.to / technical readers.
3. Anti-link-farm rule: include at most ONE link to the free WorkAgent GEO audit tool in the entire article; never repeat the same URL multiple times.
4. Never emit internal generator meta-notes.
5. Return ONLY a single valid JSON object.`;

  const userPrompt = `Date: ${today}
Output Language: ${zh ? "简体中文（地道大白话+专业技术分析，让企业老板和研发都能一眼看懂）" : "Idiomatic English (crisp technical analysis for SaaS founders & engineers)"}
Vertical Sector: ${topic.sectorLabel}
Suggested Title Angle: ${topic.titleHint}
Target Keyword: ${topic.keyword}
Real Buyer AI Queries to Address:
${topic.buyerQueries.length > 0 ? topic.buyerQueries.map((q) => `- ${q}`).join("\n") : "- How to get cited by AI search engines in this sector"}
Industry Context: ${topic.industryTakeaway || "Objective technical GEO comparison"}

Verified Live HTTP Benchmark Data (${BENCHMARK_SNAPSHOT_DATE}):
${peerFacts}

Single Optional Free Audit Link (use AT MOST ONCE at the very end): ${auditLink}

Return strict JSON:
{
  "title": "Concise, specific title mentioning ${topic.leader.name} (${topic.leader.score}) vs ${topic.challenger.name} (${topic.challenger.score}) and 2026",
  "summary": "120-160 char factual meta summary",
  "directAnswerCapsule": "100-180 char direct answer summarizing the exact score gap and technical causes",
  "markdownContent": "1000-1800 chars/words structured Markdown with > blockquote summary, H2 sections, 1 Markdown comparison table of the verified sites above, industry buyer query analysis, and 3 concrete engineering fixes",
  "faqs": [
    {"question": "Specific buyer/engineering question", "answer": "Direct factual answer citing the real benchmark data"}
  ]
}`;

  const fn = params.fetchImpl || fetch;
  try {
    const res = await fn(safeEndpoint.toString(), {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${managed.apiKey}`,
      },
      body: JSON.stringify({
        model: managed.model,
        temperature: 0.45,
        max_tokens: 3600,
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: userPrompt },
        ],
      }),
      signal: AbortSignal.timeout(45_000),
    });

    if (!res.ok) {
      const errSnippet = (await res.text().catch(() => "")).slice(0, 140);
      const isQuota = res.status === 402 || res.status === 429 || /quota|balance|insufficient|credit/i.test(errSnippet);
      const reason = isQuota
        ? `托管大模型余额或额度不足（HTTP ${res.status}）`
        : `托管大模型调用异常（HTTP ${res.status}）`;
      recordManagedLlmUsage({
        userId: params.adminUserId,
        userEmail: params.adminEmail,
        provider: managed.provider,
        model: managed.model,
        promptTokens: 0,
        completionTokens: 0,
        creditsCharged: 0,
        status: "failed_refunded",
        errorMessage: `${reason}: ${errSnippet}`,
      });
      return { ok: false, reason };
    }

    const data = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
      usage?: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number };
    };
    const rawContent = data.choices?.[0]?.message?.content?.trim() || "";
    const jsonMatch = rawContent.match(/\{[\s\S]*\}/);
    if (!jsonMatch) {
      return { ok: false, reason: "托管大模型返回格式异常（非合法 JSON）" };
    }

    const parsed = JSON.parse(jsonMatch[0]) as {
      title?: string;
      summary?: string;
      directAnswerCapsule?: string;
      markdownContent?: string;
      faqs?: FAQItem[];
    };

    const title = String(parsed.title || "").trim();
    const directAnswerCapsule = String(parsed.directAnswerCapsule || "").trim();
    const markdownContent = String(parsed.markdownContent || "").trim();
    if (title.length < 10 || markdownContent.length < 350) {
      return { ok: false, reason: "托管大模型输出字数不足，自动切换实时数据引擎" };
    }

    const sanitized = sanitizeOutboundCommunityContent({
      title,
      directAnswerCapsule: directAnswerCapsule || markdownContent.slice(0, 160),
      markdownContent,
    });

    const faqs = Array.isArray(parsed.faqs)
      ? parsed.faqs
          .filter((f) => f && typeof f.question === "string" && typeof f.answer === "string")
          .slice(0, 6)
      : [];

    const promptTokens = Number(data.usage?.prompt_tokens || 650);
    const completionTokens = Number(data.usage?.completion_tokens || 1200);
    recordManagedLlmUsage({
      userId: params.adminUserId,
      userEmail: params.adminEmail,
      provider: managed.provider,
      model: managed.model,
      promptTokens,
      completionTokens,
      creditsCharged: 0,
      status: "success",
    });

    return {
      ok: true,
      title: sanitized.title,
      summary: String(parsed.summary || sanitized.directAnswerCapsule).slice(0, 180),
      directAnswerCapsule: sanitized.directAnswerCapsule,
      markdownContent: sanitized.markdownContent,
      faqs,
      modelLabel: `${managed.platformLabel} · ${managed.model}`,
      promptTokens,
      completionTokens,
    };
  } catch (err) {
    const reason = err instanceof Error ? `托管大模型请求失败（${err.message.slice(0, 80)}）` : "托管大模型请求超时";
    recordManagedLlmUsage({
      userId: params.adminUserId,
      userEmail: params.adminEmail,
      provider: managed.provider,
      model: managed.model,
      promptTokens: 0,
      completionTokens: 0,
      creditsCharged: 0,
      status: "failed_refunded",
      errorMessage: reason,
    });
    return { ok: false, reason };
  }
}

/**
 * One-click intelligent fresh-topic generation + compliance check + immediate hub publish
 * + anti-ban paced multi-channel dispatch + IndexNow submission.
 * Priority: Admin Managed LLM -> seamless automatic fallback to 0-Token live real-data engine.
 */
export async function runOneClickSmartPromote(params: {
  adminUserId: string;
  baseUrl: string;
  preferredLanguage?: "auto" | "zh" | "en";
  skipExternalBlast?: boolean;
  skipIndexNow?: boolean;
  fetchImpl?: typeof fetch;
}): Promise<SmartPromoteOutcome | { ok: false; error: string }> {
  const actor = findUserById(params.adminUserId);
  if (!actor || actor.role !== "admin") {
    return { ok: false, error: "仅管理员可执行一键智能出新文并推广" };
  }

  const cleanBase = params.baseUrl.replace(/\/$/, "");
  let brand =
    listBrandsByUser(actor.id).find((b) => /workagent/i.test(b.name)) ||
    listBrandsByUser(actor.id)[0];
  if (!brand) {
    brand = createBrand(actor.id, {
      name: "WorkAgent GEO",
      companyName: "WorkAgent Labs",
      productName: "WorkAgent GEO",
      category: "GEO 优化与 AI 搜索发布平台",
      oneLiner: "帮助企业完成 AI 爬虫体检、结构化写作与多平台合规发布。",
      targetAudience: "中小企业负责人、出海 SaaS 与代运营机构",
      coreAdvantages: ["30 秒免费 AI 收录体检", "多平台防风控合规分发"],
      proofPoints: ["已实测 200+ 行业官网 AI 爬虫放行情况"],
      pricingInfo: "免费体检；¥7 体验包；¥499 官网代改到 95+ 分",
      competitors: ["Profound", "Otterly.AI"],
      websiteUrl: cleanBase,
      forbiddenWords: [],
      regionFocus: "Both",
    });
  }

  // 1. Dynamically pick a 100% brand-new topic based on live DB state
  const topic = pickDynamicSmartTopic({ preferredLanguage: params.preferredLanguage });

  // 2. Priority 1: Admin Managed LLM -> Automatic fallback to 0-Token live real-data engine
  let draftTitle = "";
  let draftSummary = "";
  let draftCapsule = "";
  let draftMarkdown = "";
  let draftFaqs: FAQItem[] = [];
  let generationSource: "managed_llm" | "zero_token_fallback" = "zero_token_fallback";
  let generationDetail = "0-Token 实时数据引擎";
  let fallbackReason: string | undefined;

  const llmAttempt = await tryGenerateWithManagedLlm({
    topic,
    cleanBase,
    adminUserId: actor.id,
    adminEmail: actor.email,
    fetchImpl: params.fetchImpl,
  });

  if (llmAttempt.ok) {
    // Double-check LLM output against content safety & anti-link-farm before accepting
    const llmSafety = inspectGeoArticleSafety(
      {
        title: llmAttempt.title,
        summary: llmAttempt.summary,
        directAnswerCapsule: llmAttempt.directAnswerCapsule,
        markdownContent: llmAttempt.markdownContent,
        faqs: llmAttempt.faqs,
      },
      { brand, mode: "external_dispatch", isAdmin: true }
    );
    if (llmSafety.passed) {
      draftTitle = llmAttempt.title;
      draftSummary = llmAttempt.summary;
      draftCapsule = llmAttempt.directAnswerCapsule;
      draftMarkdown = llmAttempt.markdownContent;
      draftFaqs = llmAttempt.faqs;
      generationSource = "managed_llm";
      generationDetail = `托管大模型（${llmAttempt.modelLabel} · ${llmAttempt.promptTokens + llmAttempt.completionTokens} Tokens）`;
    } else {
      fallbackReason = "托管大模型生成内容未通过合规防火墙，已自动降级为 0-Token 实时数据引擎";
    }
  } else {
    fallbackReason = llmAttempt.reason;
  }

  if (generationSource === "zero_token_fallback") {
    const built = buildZeroTokenDraft(topic, cleanBase);
    draftTitle = built.title;
    draftSummary = built.summary;
    draftCapsule = built.directAnswerCapsule;
    draftMarkdown = built.markdownContent;
    draftFaqs = built.faqs;
    generationDetail = fallbackReason
      ? `已自动降级 0-Token 实时数据引擎（${fallbackReason}）`
      : "0-Token 实时数据引擎";
  }

  const engines = ["doubao", "deepseek", "chatgpt", "perplexity", "gemini"] as const;
  const weights = blendEngineWeights([...engines]);
  const jsonLd = buildGeoJsonLd({
    title: draftTitle,
    slug: topic.slug,
    summary: draftSummary,
    directAnswerCapsule: draftCapsule,
    targetKeyword: topic.keyword,
    faqs: draftFaqs,
    publishedAt: new Date().toISOString(),
    brand,
    baseUrl: cleanBase,
  });

  const finalSafety = inspectGeoArticleSafety(
    {
      title: draftTitle,
      summary: draftSummary,
      directAnswerCapsule: draftCapsule,
      markdownContent: draftMarkdown,
      faqs: draftFaqs,
    },
    { brand, mode: "publish", isAdmin: true }
  );
  if (!finalSafety.passed) {
    return { ok: false, error: "内容安全预检未通过，已停止发布" };
  }

  const audit = auditGeoContent({
    title: draftTitle,
    slug: topic.slug,
    summary: draftSummary,
    targetKeyword: topic.keyword,
    directAnswerCapsule: draftCapsule,
    markdownContent: draftMarkdown,
    faqs: draftFaqs,
    jsonLd,
    brand,
    weights,
  });

  // 3. Publish immediately to primary hub (/p/[slug] + /llms.txt + /sitemap.xml)
  const article: GeoArticle = createArticle(actor.id, {
    brandId: brand.id,
    title: draftTitle,
    slug: topic.slug,
    summary: draftSummary,
    archetype: "case_benchmark",
    targetEngines: [...engines],
    customWeights: weights,
    targetChannel: "geo_hub",
    targetKeyword: topic.keyword,
    directAnswerCapsule: draftCapsule,
    markdownContent: draftMarkdown,
    faqs: draftFaqs,
    comparisonTable: null,
    jsonLd,
    geoScore: audit.overallScore,
    engineScores: audit.engineScores,
    dimensionScores: audit.dimensionScores,
    status: "published",
    generationMode: generationSource === "managed_llm" ? "llm" : "builtin",
    publishedAt: new Date().toISOString(),
  });

  const articleUrl = `${cleanBase}/p/${article.slug}`;
  const publishedChannels: SmartPromoteOutcome["publishedChannels"] = [
    {
      platformName: "WorkAgent GEO 官方专栏 (/llms.txt)",
      platformType: "geo_network",
      publishedUrl: articleUrl,
    },
  ];
  const skippedChannels: SmartPromoteOutcome["skippedChannels"] = [];

  // 4. Compliant, anti-ban paced multi-channel external dispatch
  if (!params.skipExternalBlast) {
    const candidates = listPlatformAccounts(false).filter(
      (a) => a.deliveryMode === "auto_api" && a.platformType !== "geo_network"
    );
    const pacing = selectAntiBanPacedAccounts(candidates, topic.language);
    skippedChannels.push(...pacing.skipped);

    const eligibleFull: PlatformAccountWithSecret[] = [];
    for (const acc of pacing.eligible) {
      const comp = checkPlatformComplianceForArticle({
        article,
        platformType: acc.platformType,
      });
      if (!comp.ok) {
        skippedChannels.push({
          name: acc.name,
          platformType: acc.platformType,
          reason: comp.reason || "不符合目标平台合规规则",
        });
        continue;
      }
      const guard = checkChannelPacingAndDuplicateGuard({
        account: acc,
        articleId: article.id,
      });
      if (!guard.ok) {
        skippedChannels.push({
          name: acc.name,
          platformType: acc.platformType,
          reason: guard.error,
        });
        continue;
      }
      const full = getPlatformAccountWithSecret(acc.id);
      if (full && full.enabled && full.deliveryMode === "auto_api") {
        eligibleFull.push(full);
      }
    }

    if (eligibleFull.length > 0) {
      const blast = await submitGlobalBlastOrder({
        userId: actor.id,
        article,
        accounts: eligibleFull,
        customerNote: `One-Click Smart Promote (${article.slug})`,
        baseUrl: cleanBase,
        adminFreeOps: true,
      });
      if (blast.ok) {
        for (const r of blast.results) {
          if (r.status === "published" && r.publishedUrl) {
            publishedChannels.push({
              platformName: r.platformName,
              platformType: r.platformType,
              publishedUrl: r.publishedUrl,
            });
          } else {
            skippedChannels.push({
              name: r.platformName,
              platformType: r.platformType,
              reason: r.message || "渠道发送失败已跳过",
            });
          }
        }
      }
    }
  }

  // 5. Push new article + /llms.txt to IndexNow immediately
  let indexNow = { ok: false, status: 0, submittedCount: 0 };
  if (!params.skipIndexNow) {
    try {
      const idx = await submitUrlsToIndexNow({
        baseUrl: cleanBase,
        urls: [articleUrl, `${cleanBase}/hub`, `${cleanBase}/llms.txt`],
        fetchImpl: params.fetchImpl,
      });
      indexNow = { ok: idx.ok, status: idx.status, submittedCount: idx.submittedCount };
    } catch {
      indexNow = { ok: false, status: 0, submittedCount: 0 };
    }
  }

  createPublishLog(actor.id, {
    articleId: article.id,
    channelType: "geo_hub",
    channelName:
      generationSource === "managed_llm"
        ? "一键智能推广（托管大模型）"
        : "一键智能推广（0-Token 降级引擎）",
    status: "success",
    httpStatus: 200,
    externalUrl: articleUrl,
    message: `新上线《${article.title}》并合规外发 ${publishedChannels.length} 个入口（跳过 ${skippedChannels.length} 个冷却/不兼容渠道）`,
  });

  return {
    ok: true,
    articleId: article.id,
    articleSlug: article.slug,
    articleTitle: article.title,
    articleUrl,
    language: topic.language,
    geoScore: article.geoScore,
    topicReason: topic.reasonZh,
    generationSource,
    generationDetail,
    fallbackReason,
    publishedChannels,
    skippedChannels,
    indexNow,
    message: `全新文章已上线并合规推广（${publishedChannels.length} 个公开入口，跳过 ${skippedChannels.length} 个冷却/语种不符渠道${indexNow.ok ? ` · IndexNow HTTP ${indexNow.status}` : ""}）`,
  };
}
