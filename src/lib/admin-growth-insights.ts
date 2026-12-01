import type { ArticleArchetype } from "@/types/geo";

export type TopicClusterId =
  | "competitor_alternatives"
  | "cn_ai_visibility"
  | "crawler_llms_tech"
  | "benchmark_research"
  | "geo_growth_playbook";

export interface TopicFollowUpSuggestion {
  titleHint: string;
  keyword: string;
  language: "zh" | "en";
  archetype: ArticleArchetype;
  reason: string;
}

export interface WinningArticleInsight {
  articleId: string;
  slug: string;
  title: string;
  geoScore: number;
  targetKeyword: string;
  language: "zh" | "en";
  archetype: ArticleArchetype;
  humanViews: number;
  crawlerHits: number;
  distinctBots: number;
  publishedChannels: number;
  topicClusterId: TopicClusterId;
  topicClusterLabel: string;
  replicationScore: number;
  suggestedFollowUp: TopicFollowUpSuggestion;
}

export interface TopicClusterSummary {
  id: TopicClusterId;
  label: string;
  articleCount: number;
  totalHumanViews: number;
  avgHumanViews: number;
  totalCrawlerHits: number;
  recommendedAction: string;
  nextTopicSuggestion: TopicFollowUpSuggestion;
}

export interface AuditedSiteLeadClue {
  domain: string;
  score: number | null;
  locale: string;
  source: string;
  createdAt: string;
}

export interface FunnelStageMetric {
  id: string;
  label: string;
  count: number;
  conversionPct: number | null;
  detail: string;
}

export interface ChannelRoiMetric {
  channel: string;
  visits: number;
  audits: number;
  leads: number;
  auditRatePct: number;
}

const CLUSTER_META: Record<TopicClusterId, { label: string; action: string }> = {
  competitor_alternatives: {
    label: "竞品替代与对比测评（VS / Alternatives）",
    action: "用户搜索意向最高、最容易转化，建议每周持续追发 2 篇同系列竞品对比测评",
  },
  cn_ai_visibility: {
    label: "国内 AI 收录实战（DeepSeek / 豆包 / 腾讯元宝）",
    action: "国内 B2B 老板痛点极强，适合继续通过公众号 + 博客园双发并附 30 秒体检链接",
  },
  crawler_llms_tech: {
    label: "AI 爬虫放行与 llms.txt 技术配置",
    action: "AI 爬虫抓取率与开发群体自然检索高，适合补充细分框架（Next.js / WordPress / Shopify）教程",
  },
  benchmark_research: {
    label: "行业实测榜与白皮书数据",
    action: "极易获得外链与 AI 引用，建议按垂直行业拆分（SaaS / 跨境电商 / 制造企业）继续扩榜",
  },
  geo_growth_playbook: {
    label: "零门槛 GEO 获客与全自动分发指南",
    action: "直接承接「不想手动发帖引流」的转化人群，建议增加实操案例与收益复盘",
  },
};

export function detectTextLanguage(text: string): "zh" | "en" {
  const cjk = (text.match(/[\u4e00-\u9fff]/g) || []).length;
  return cjk >= 6 ? "zh" : "en";
}

export function classifyArticleCluster(article: {
  title: string;
  slug: string;
  targetKeyword: string;
  archetype: ArticleArchetype;
}): TopicClusterId {
  const haystack = `${article.title} ${article.slug} ${article.targetKeyword}`.toLowerCase();
  if (
    /\bvs\b|alternative|competitor|profound|peec|otterly|athenahq|scrunch|对比|替代|横评/.test(
      haystack
    ) ||
    article.archetype === "comparison_matrix"
  ) {
    return "competitor_alternatives";
  }
  if (/deepseek|doubao|yuanbao|kimi|豆包|元宝|微信|搜不到|国内|中文/.test(haystack)) {
    return "cn_ai_visibility";
  }
  if (/llms\.txt|robots\.txt|gptbot|claudebot|crawler|schema|json-ld|爬虫|拦截/.test(haystack)) {
    return "crawler_llms_tech";
  }
  if (/benchmark|study|30-site|report|实测|榜单|白皮书|数据/.test(haystack) || article.archetype === "case_benchmark") {
    return "benchmark_research";
  }
  return "geo_growth_playbook";
}

export function buildFollowUpSuggestion(
  clusterId: TopicClusterId,
  seed: { title: string; targetKeyword: string; language: "zh" | "en"; humanViews: number }
): TopicFollowUpSuggestion {
  const viewsNote =
    seed.humanViews > 0
      ? `同类型爆款已获得 ${seed.humanViews} 次真实阅读，值得趁势追发同系列长尾词`
      : "该方向搜索与 AI 抓取表现突出，建议加入自动追发队列";

  if (clusterId === "competitor_alternatives") {
    return seed.language === "zh"
      ? {
          titleHint: "2026 免费开源 GEO 优化工具横评：替代昂贵监控 SaaS 的 5 套实测方案",
          keyword: "免费开源 GEO 优化工具 对比 2026",
          language: "zh",
          archetype: "comparison_matrix",
          reason: viewsNote,
        }
      : {
          titleHint: "Open-Source GEO Tools vs Scrunch AI & Goodie AI (2026 Live Crawler Test)",
          keyword: "open source geo tool vs scrunch ai 2026",
          language: "en",
          archetype: "comparison_matrix",
          reason: viewsNote,
        };
  }

  if (clusterId === "cn_ai_visibility") {
    return {
      titleHint: "企业官网怎么让 DeepSeek、豆包和 Kimi 主动推荐？2026 零代码 3 步实操清单",
      keyword: "企业官网如何被 DeepSeek 豆包 推荐 2026",
      language: "zh",
      archetype: "howto_playbook",
      reason: viewsNote,
    };
  }

  if (clusterId === "crawler_llms_tech") {
    return seed.language === "zh"
      ? {
          titleHint: "2026 官网 AI 收录修复指南：robots.txt 与 /llms.txt 复制即用模板（含自测工具）",
          keyword: "llms.txt robots.txt AI 爬虫收录 配置模板",
          language: "zh",
          archetype: "howto_playbook",
          reason: viewsNote,
        }
      : {
          titleHint: "How to Fix Blocked GPTBot, ClaudeBot & PerplexityBot in Next.js, WordPress & Cloudflare (2026)",
          keyword: "fix blocked gptbot claudebot cloudflare llms.txt 2026",
          language: "en",
          archetype: "howto_playbook",
          reason: viewsNote,
        };
  }

  if (clusterId === "benchmark_research") {
    return seed.language === "zh"
      ? {
          titleHint: "2026 B2B SaaS 官网 AI 可见度实测：80% 站点丢分最多的 4 个技术盲区",
          keyword: "B2B SaaS 官网 AI 收录 实测 2026",
          language: "zh",
          archetype: "case_benchmark",
          reason: viewsNote,
        }
      : {
          titleHint: "2026 AI Search Visibility Benchmark: Why 70% of SaaS Pricing Pages Fail AI Crawlers",
          keyword: "saas ai search visibility benchmark 2026",
          language: "en",
          archetype: "case_benchmark",
          reason: viewsNote,
        };
  }

  return seed.language === "zh"
    ? {
        titleHint: "不想每天手动发帖引流？中小企业全自动 9 平台 GEO 矩阵获客实战复盘",
        keyword: "全自动 多平台 GEO 获客 引流 2026",
        language: "zh",
        archetype: "buyers_checklist",
        reason: viewsNote,
      }
    : {
        titleHint: "Automated Multi-Channel GEO Distribution: Turn 1 Technical Guide into 9 AI-Indexed Backlinks",
        keyword: "automated geo content syndication multi channel 2026",
        language: "en",
        archetype: "howto_playbook",
        reason: viewsNote,
      };
}

export function buildWinningContentInsights(params: {
  articles: Array<{
    id: string;
    slug: string;
    title: string;
    geoScore: number;
    targetKeyword: string;
    archetype: ArticleArchetype;
  }>;
  articleTelemetry: Array<{
    path: string;
    humanViews: number;
    crawlerHits: number;
    distinctBots: number;
  }>;
  channelCountsByArticleId: Map<string, number>;
}): {
  winningArticles: WinningArticleInsight[];
  topicClusters: TopicClusterSummary[];
} {
  const telemetryBySlug = new Map<
    string,
    { humanViews: number; crawlerHits: number; distinctBots: number }
  >();
  for (const row of params.articleTelemetry) {
    const match = row.path.match(/^\/p\/([^/?#]+)/);
    if (!match) continue;
    const slug = decodeURIComponent(match[1]);
    const prev = telemetryBySlug.get(slug) || { humanViews: 0, crawlerHits: 0, distinctBots: 0 };
    telemetryBySlug.set(slug, {
      humanViews: prev.humanViews + row.humanViews,
      crawlerHits: prev.crawlerHits + row.crawlerHits,
      distinctBots: Math.max(prev.distinctBots, row.distinctBots),
    });
  }

  const allScored: WinningArticleInsight[] = params.articles.map((art) => {
    const stats = telemetryBySlug.get(art.slug) || {
      humanViews: 0,
      crawlerHits: 0,
      distinctBots: 0,
    };
    const language = detectTextLanguage(`${art.title} ${art.targetKeyword}`);
    const topicClusterId = classifyArticleCluster(art);
    const publishedChannels = params.channelCountsByArticleId.get(art.id) || 0;
    const replicationScore = Math.round(
      stats.humanViews * 3 + stats.crawlerHits * 1.5 + stats.distinctBots * 6 + art.geoScore * 0.4
    );

    return {
      articleId: art.id,
      slug: art.slug,
      title: art.title,
      geoScore: art.geoScore,
      targetKeyword: art.targetKeyword,
      language,
      archetype: art.archetype,
      humanViews: stats.humanViews,
      crawlerHits: stats.crawlerHits,
      distinctBots: stats.distinctBots,
      publishedChannels,
      topicClusterId,
      topicClusterLabel: CLUSTER_META[topicClusterId].label,
      replicationScore,
      suggestedFollowUp: buildFollowUpSuggestion(topicClusterId, {
        title: art.title,
        targetKeyword: art.targetKeyword,
        language,
        humanViews: stats.humanViews,
      }),
    };
  });

  allScored.sort(
    (a, b) =>
      b.humanViews - a.humanViews ||
      b.replicationScore - a.replicationScore ||
      b.crawlerHits - a.crawlerHits
  );

  // Aggregate by topic cluster
  const clusterMap = new Map<TopicClusterId, WinningArticleInsight[]>();
  for (const item of allScored) {
    const list = clusterMap.get(item.topicClusterId) || [];
    list.push(item);
    clusterMap.set(item.topicClusterId, list);
  }

  const topicClusters: TopicClusterSummary[] = Array.from(clusterMap.entries())
    .map(([clusterId, items]) => {
      const totalHumanViews = items.reduce((sum, i) => sum + i.humanViews, 0);
      const totalCrawlerHits = items.reduce((sum, i) => sum + i.crawlerHits, 0);
      const topItem = items[0];
      return {
        id: clusterId,
        label: CLUSTER_META[clusterId].label,
        articleCount: items.length,
        totalHumanViews,
        avgHumanViews: Number((totalHumanViews / Math.max(1, items.length)).toFixed(1)),
        totalCrawlerHits,
        recommendedAction: CLUSTER_META[clusterId].action,
        nextTopicSuggestion: buildFollowUpSuggestion(clusterId, {
          title: topItem.title,
          targetKeyword: topItem.targetKeyword,
          language: topItem.language,
          humanViews: topItem.humanViews,
        }),
      };
    })
    .sort((a, b) => b.totalHumanViews - a.totalHumanViews || b.avgHumanViews - a.avgHumanViews);

  return {
    winningArticles: allScored.slice(0, 10),
    topicClusters,
  };
}

export function parsePublicAuditMeta(meta: string): {
  domain: string;
  score: number | null;
  locale: string;
} | null {
  const m = meta.match(/^site:(https?:\/\/[^\s(]+)\s*\((\d+)\/100\s*·\s*([a-z-]+)\)/i);
  if (!m) return null;
  try {
    const host = new URL(m[1]).hostname.replace(/^www\./i, "");
    return {
      domain: host,
      score: Number(m[2]),
      locale: m[3],
    };
  } catch {
    return null;
  }
}

export function normalizeChannelLabel(source: string, referrerHost: string): string {
  const s = (source || "").toLowerCase().trim();
  const r = (referrerHost || "").toLowerCase().trim();
  if (s.includes("homepage_hero") || s.includes("homepage")) return "官网首页首屏体检入口";
  if (s.includes("wechat") || r.includes("weixin.qq.com")) return "微信公众号";
  if (s.includes("cnblogs") || r.includes("cnblogs.com")) return "博客园";
  if (s.includes("devto") || r.includes("dev.to")) return "DEV.to";
  if (s.includes("github_pages") || s.includes("github") || r.includes("github")) return "GitHub / Pages";
  if (s.includes("telegram") || r.includes("t.me")) return "Telegram 频道";
  if (s.includes("telegraph") || r.includes("telegra.ph")) return "Telegraph";
  if (s.includes("bluesky") || r.includes("bsky.app")) return "Bluesky";
  if (s.includes("mastodon") || r.includes("mastodon")) return "Mastodon";
  if (s.includes("share_report")) return "用户报告转发裂变";
  if (s.includes("badge")) return "外部官网动态徽章回链";
  if (r.includes("google.")) return "Google 自然搜索";
  if (r.includes("baidu.")) return "百度自然搜索";
  if (r.includes("bing.")) return "Bing / ChatGPT 搜索";
  if (s) return `UTM: ${s}`;
  if (r) return r;
  return "直接访问 / 站内浏览";
}

export function buildConversionFunnel(metrics: {
  humanPageViews: number;
  publicAudits: number;
  newUsersPeriod: number;
  inboundLeads: number;
  stripePaidOrders: number;
}): {
  stages: FunnelStageMetric[];
  biggestBottleneckHint: string;
} {
  const pct = (num: number, den: number) =>
    den > 0 ? Number(((num / den) * 100).toFixed(1)) : 0;

  const stages: FunnelStageMetric[] = [
    {
      id: "views",
      label: "1. 真实人工浏览（文章/报告）",
      count: metrics.humanPageViews,
      conversionPct: 100,
      detail: "已排除爬虫与内部测试请求",
    },
    {
      id: "audits",
      label: "2. 完成 30 秒免费官网体检",
      count: metrics.publicAudits,
      conversionPct: pct(metrics.publicAudits, metrics.humanPageViews),
      detail: "文章读者 → 实测自己官网",
    },
    {
      id: "users",
      label: "3. 周期内真实注册账号",
      count: metrics.newUsersPeriod,
      conversionPct: pct(metrics.newUsersPeriod, Math.max(metrics.publicAudits, metrics.humanPageViews)),
      detail: "不含 Demo 公共账号",
    },
    {
      id: "leads",
      label: "4. 留下邮箱/需求线索",
      count: metrics.inboundLeads,
      conversionPct: pct(metrics.inboundLeads, Math.max(1, metrics.publicAudits)),
      detail: "合规 Opt-In 主动留资",
    },
    {
      id: "paid",
      label: "5. Stripe 实付转化订单",
      count: metrics.stripePaidOrders,
      conversionPct: pct(metrics.stripePaidOrders, Math.max(1, metrics.newUsersPeriod || 1)),
      detail: "含 $1 新手体验包与套餐",
    },
  ];

  let biggestBottleneckHint = "全链路数据正在健康积累，建议持续按左侧「爆款可复制选题」自动铺量。";
  if (metrics.humanPageViews >= 20 && metrics.publicAudits < Math.max(3, metrics.humanPageViews * 0.05)) {
    biggestBottleneckHint =
      "当前最大机会点在「文章浏览 → 30 秒体检」：站内文章已有稳定自然阅读，建议继续放大爆款对比类选题，并在公众号/首页强化大白话「30 秒测一测官网」入口。";
  } else if (metrics.publicAudits >= 5 && metrics.stripePaidOrders === 0) {
    biggestBottleneckHint =
      "当前最大机会点在「免费体检 → $1 首单转化」：已有真实用户检测官网，建议重点观察下方「最近体检的外部官网」行业特征并优化体检出分后的首单权益文案。";
  } else if (metrics.humanPageViews < 20) {
    biggestBottleneckHint =
      "当前处于自然流量爬坡期：保持每日 9 大官方渠道双轨联发，优先追投已获高抓取的竞品替代词和国内 DeepSeek/豆包收录词。";
  }

  return { stages, biggestBottleneckHint };
}
