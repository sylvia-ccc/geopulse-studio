import type { PlatformAccountType } from "@/types/geo";

export type DistributionFormat = "long_article" | "short_tweet";

export interface ChannelWeightSpec {
  id: PlatformAccountType | "geo_hub";
  name: string;
  tier: "T1 主权核心" | "T2 行业高权" | "T3 社交触发";
  format: DistributionFormat;
  formatLabel: string;
  geoWeight: number; // 0-100 composite citation & discovery weight
  citationRole: string;
  bestEngines: string[];
  languageFocus: "both" | "en" | "zh" | "ja";
  dailySafeCap: number; // 0 = unlimited / hourly safe
  minGapHours: number;
  recommendedLength: string;
  bestWindowsUtc: number[]; // empty = anytime
  creditHint: string;
}

export const LONG_VS_TWEET_SPLIT = {
  longArticleWeightPct: 70,
  shortTweetWeightPct: 30,
  summary:
    "长文深度引用通道（70% 权重）负责承载结构化对比表、实测数据与 JSON-LD 让 AI 摘录引用；短推社交触发通道（30% 权重）负责发布后 1 分钟内向搜索引擎、AI 爬虫与社媒读者扩散新 URL 并导流至 30 秒免费体检。",
};

export const CHANNEL_WEIGHT_MATRIX: ChannelWeightSpec[] = [
  {
    id: "geo_hub",
    name: "WorkAgent GEO 独立主站 (/p/[slug])",
    tier: "T1 主权核心",
    format: "long_article",
    formatLabel: "长文正本 (Canonical)",
    geoWeight: 100,
    citationRole: "唯一权威源（内嵌 Schema JSON-LD、FAQPage、/llms.txt 与 IndexNow 秒推）",
    bestEngines: ["ChatGPT Search", "Perplexity", "DeepSeek", "Google AI", "Claude"],
    languageFocus: "both",
    dailySafeCap: 6,
    minGapHours: 3,
    recommendedLength: "1,200–2,500 字（含直答胶囊 + 对比表 + FAQ）",
    bestWindowsUtc: [],
    creditHint: "防外链农场上限 ≤6 篇/日 · 间隔 ≥3h",
  },
  {
    id: "github_pages",
    name: "GitHub Pages (DA 96 静态研究站)",
    tier: "T1 主权核心",
    format: "long_article",
    formatLabel: "长文静态镜像",
    geoWeight: 96,
    citationRole: "超高域名权重静态页，带规范 canonical 回链与自动同步 sitemap.xml",
    bestEngines: ["ChatGPT Search", "Perplexity", "Google AI", "Bing"],
    languageFocus: "both",
    dailySafeCap: 6,
    minGapHours: 3,
    recommendedLength: "1,000–2,200 字完整长文",
    bestWindowsUtc: [],
    creditHint: "日上限 ≤6 篇 · 间隔 ≥3h（防静态站群滥用）",
  },
  {
    id: "wechat_official",
    name: "微信公众号（企业认证号 API）",
    tier: "T1 主权核心",
    format: "long_article",
    formatLabel: "长文图文排版",
    geoWeight: 95,
    citationRole: "腾讯元宝、微信 AI 搜索与国内私域转化的最高权重中文源（实测体检转化率 40%）",
    bestEngines: ["腾讯元宝", "微信 AI 搜索", "搜狗", "豆包"],
    languageFocus: "zh",
    dailySafeCap: 2,
    minGapHours: 8,
    recommendedLength: "1,200–2,000 字中文深度实战（文末带 30s 体检卡片）",
    bestWindowsUtc: [1, 12], // Beijing 09:00 & 20:00
    creditHint: "每日黄金双发 ≤2 篇（严防 45009 限频）",
  },
  {
    id: "devto",
    name: "DEV.to (DA 85 全球开发者社区)",
    tier: "T2 行业高权",
    format: "long_article",
    formatLabel: "英文长文专栏",
    geoWeight: 88,
    citationRole: "欧美 SaaS/开发者核心引用阵地，原生支持 canonical_url 回传主站权重",
    bestEngines: ["Perplexity", "ChatGPT Search", "Google AI", "Claude"],
    languageFocus: "en",
    dailySafeCap: 2,
    minGapHours: 6,
    recommendedLength: "900–1,800 words English benchmark / tutorial",
    bestWindowsUtc: [0, 8, 16],
    creditHint: "日上限 ≤2 篇 · 间隔 ≥6h（防社区反垃圾与外链风控）",
  },
  {
    id: "cnblogs",
    name: "博客园 Cnblogs (DA 82 中文技术源)",
    tier: "T2 行业高权",
    format: "long_article",
    formatLabel: "中文长文技术贴",
    geoWeight: 85,
    citationRole: "DeepSeek、百度与秘塔极快抓取的中文技术权威源，支持代码与实测表",
    bestEngines: ["DeepSeek", "百度", "秘塔 AI", "Kimi"],
    languageFocus: "zh",
    dailySafeCap: 2,
    minGapHours: 6,
    recommendedLength: "1,000–2,000 字中文实测/排坑教程",
    bestWindowsUtc: [1, 9, 17],
    creditHint: "日上限 ≤2 篇 · 间隔 ≥6h（防社区限流）",
  },
  {
    id: "qiita",
    name: "Qiita (DA 90 日本开发者社区)",
    tier: "T2 行业高权",
    format: "long_article",
    formatLabel: "日文技术长文",
    geoWeight: 86,
    citationRole: "日本区高付费开发者与企业技术选型核心信源（严控仅限日语技术文）",
    bestEngines: ["Perplexity", "ChatGPT Search", "Google AI"],
    languageFocus: "ja",
    dailySafeCap: 1,
    minGapHours: 24,
    recommendedLength: "1,000+ 字原生日本語技术文",
    bestWindowsUtc: [0, 1, 2],
    creditHint: "仅限日语 · 每日 ≤1 篇（严防反垃圾拦截）",
  },
  {
    id: "telegraph",
    name: "Telegraph (DA 80 全球轻量静态页)",
    tier: "T2 行业高权",
    format: "long_article",
    formatLabel: "长文极速镜像",
    geoWeight: 78,
    citationRole: "秒级生成零反爬公开页面，补充长尾外链与 Telegram 极速预览",
    bestEngines: ["Google", "Bing", "Perplexity"],
    languageFocus: "both",
    dailySafeCap: 4,
    minGapHours: 4,
    recommendedLength: "800–1,800 字全文镜像",
    bestWindowsUtc: [],
    creditHint: "防外链农场上限 ≤4 篇/日 · 间隔 ≥4h",
  },
  {
    id: "bluesky",
    name: "Bluesky (开放 AT Protocol 短推)",
    tier: "T3 社交触发",
    format: "short_tweet",
    formatLabel: "短推文 + 体检钩子",
    geoWeight: 72,
    citationRole: "开放社交图谱可被外部爬虫直接抓取，第一时间触发新 URL 社交发现",
    bestEngines: ["Perplexity", "Google", "AI 社媒发现流"],
    languageFocus: "both",
    dailySafeCap: 4,
    minGapHours: 4,
    recommendedLength: "180–280 字符（1 条震撼实测数据 + 原文链）",
    bestWindowsUtc: [],
    creditHint: "防刷屏上限 ≤4 条/日 · 间隔 ≥4h",
  },
  {
    id: "mastodon",
    name: "Mastodon (Fediverse 开源技术圈短推)",
    tier: "T3 社交触发",
    format: "short_tweet",
    formatLabel: "短推文 + 话题标签",
    geoWeight: 68,
    citationRole: "欧美开源开发者高信任社媒流，适合数据基准结论与开源工具扩散",
    bestEngines: ["Google", "Fediverse 索引", "开发者自然转发"],
    languageFocus: "both",
    dailySafeCap: 4,
    minGapHours: 4,
    recommendedLength: "260–440 字符（严格 ≤500 字符，附 3–4 个精准 #Tag）",
    bestWindowsUtc: [],
    creditHint: "防刷屏上限 ≤4 条/日 · 间隔 ≥4h",
  },
  {
    id: "telegram",
    name: "Telegram 公开频道 (@geopulse_geo)",
    tier: "T3 社交触发",
    format: "short_tweet",
    formatLabel: "频道快讯 + 一键转发",
    geoWeight: 65,
    citationRole: "零算法限流直达订阅者，自带公开网页预览页（t.me/s/...）供检索",
    bestEngines: ["Telegram 公开搜索", "Google 索引", "出海社群转发"],
    languageFocus: "both",
    dailySafeCap: 6,
    minGapHours: 2,
    recommendedLength: "220–380 字要点总结 + 原文直达链接",
    bestWindowsUtc: [],
    creditHint: "安全直推 ≤6 条/日 · 间隔 ≥2h",
  },
];

export function getChannelWeightSpec(
  platformType: string
): ChannelWeightSpec | undefined {
  return CHANNEL_WEIGHT_MATRIX.find((c) => c.id === platformType);
}

export interface CompanionTweetPack {
  bluesky: string;
  mastodon: string;
  telegram: string;
  wechatShare: string;
}

/**
 * Zero-token companion short-tweet generator derived directly from article capsule & URLs.
 * Keeps Bluesky <= 295 chars and Mastodon <= 470 chars so official APIs never reject with 422.
 */
export function buildCompanionSocialPosts(params: {
  title: string;
  directAnswerCapsule: string;
  canonicalUrl: string;
  auditUrl: string;
  language?: "zh" | "en";
  targetKeyword?: string;
}): CompanionTweetPack {
  const isEn =
    params.language === "en" ||
    (!params.language && (params.title.match(/[\u4e00-\u9fff]/g) || []).length < 4);
  const cleanCapsule = params.directAnswerCapsule.replace(/\s+/g, " ").trim();
  const cleanTitle = params.title.replace(/\s+/g, " ").trim();

  if (isEn) {
    const bskyHead = cleanTitle.slice(0, 125);
    const bluesky = `${bskyHead}\n\nRead: ${params.canonicalUrl}\nFree 30s AI audit: ${params.auditUrl}`.slice(
      0,
      295
    );
    const mastodon = `${cleanTitle.slice(0, 130)}\n\n${cleanCapsule.slice(0, 155)}...\n\nFull guide: ${params.canonicalUrl}\n30s AI check: ${params.auditUrl}\n#GEO #AISEO #llmstxt`.slice(
      0,
      475
    );
    const telegram = `📊 ${cleanTitle}\n\n💡 Key takeaway:\n${cleanCapsule.slice(0, 260)}\n\n🔗 Full breakdown: ${params.canonicalUrl}\n⚡ Free 30s AI crawler audit (no signup): ${params.auditUrl}`;
    const wechatShare = `【新实测】${cleanTitle}\n核心结论：${cleanCapsule.slice(0, 160)}\n原文：${params.canonicalUrl}`;
    return { bluesky, mastodon, telegram, wechatShare };
  }

  const bluesky = `${cleanTitle.slice(0, 95)}\n\n全文：${params.canonicalUrl}\n30秒免费测官网AI收录：${params.auditUrl}`.slice(
    0,
    295
  );
  const mastodon = `${cleanTitle.slice(0, 100)}\n\n${cleanCapsule.slice(0, 145)}\n\n原文：${params.canonicalUrl}\n免费30秒测官网AI收录：${params.auditUrl}\n#GEO #AISEO #DeepSeek #llmstxt`.slice(
    0,
    475
  );
  const telegram = `📊 ${cleanTitle}\n\n💡 核心结论：\n${cleanCapsule.slice(0, 240)}\n\n🔗 查看完整实测与修复步骤：${params.canonicalUrl}\n⚡ 30 秒免费测你的官网会被 AI 推荐吗（免注册）：${params.auditUrl}`;
  const wechatShare = `刚整理了一篇实操干货：《${cleanTitle}》\n核心发现：${cleanCapsule.slice(0, 140)}\n👉 完整文章：${params.canonicalUrl}\n👉 顺手 30 秒免费测下自家官网 AI 收录分：${params.auditUrl}`;

  return { bluesky, mastodon, telegram, wechatShare };
}

export interface ChannelPacingDecision {
  eligible: boolean;
  reason: string;
}

/**
 * Smart anti-ban channel router for zero-token server-side Autopilot.
 * Enforces language routing + daily safe caps + minimum spacing hours.
 */
export function evaluateChannelPacing(params: {
  platformType: string;
  articleLanguage: "zh" | "en" | "ja";
  publishedTodayCount: number;
  hoursSinceLastPublish: number | null;
  utcHour: number;
}): ChannelPacingDecision {
  const spec = getChannelWeightSpec(params.platformType);
  if (!spec) {
    return { eligible: true, reason: "默认放行" };
  }

  // Language matching protects Chinese/English/Japanese community quality
  if (spec.languageFocus === "zh" && params.articleLanguage !== "zh") {
    return { eligible: false, reason: "仅中文文章推送至中文高权平台" };
  }
  if (spec.languageFocus === "en" && params.articleLanguage !== "en") {
    return { eligible: false, reason: "仅英文文章推送至欧美开发者平台" };
  }
  if (spec.languageFocus === "ja" && params.articleLanguage !== "ja") {
    return { eligible: false, reason: "仅日语技术文章推送至日本技术社区（Qiita）" };
  }

  // Daily cap check
  if (spec.dailySafeCap > 0 && params.publishedTodayCount >= spec.dailySafeCap) {
    return {
      eligible: false,
      reason: `今日已达防封号安全上限（${params.publishedTodayCount}/${spec.dailySafeCap}）`,
    };
  }

  // Minimum spacing check
  if (
    spec.minGapHours > 0 &&
    params.hoursSinceLastPublish !== null &&
    params.hoursSinceLastPublish < spec.minGapHours
  ) {
    return {
      eligible: false,
      reason: `距上次推送仅 ${params.hoursSinceLastPublish.toFixed(1)}h（安全间隔需 ≥${spec.minGapHours}h）`,
    };
  }

  // WeChat golden window check (Beijing 09:00 = UTC 01, Beijing 20:00 = UTC 12; allow +/-1h tolerance)
  if (params.platformType === "wechat_official") {
    const inWindow = [0, 1, 2, 11, 12, 13].includes(params.utcHour);
    if (!inWindow) {
      return {
        eligible: false,
        reason: "非微信黄金双发档期（北京时间 08–10 点 / 19–21 点）",
      };
    }
  }

  return { eligible: true, reason: `权重 ${spec.geoWeight} · 通过防封号校验` };
}
