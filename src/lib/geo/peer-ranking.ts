import {
  BENCHMARK_OBSERVATIONS,
  BENCHMARK_REPORTS,
  type BenchmarkCategory,
  type BenchmarkSiteObservation,
} from "./benchmarks-dataset";
import type { SiteGeoAuditResult } from "./site-auditor";
import type { AuditLocale } from "./audit-localization";

export type PeerRankIndustryId = Exclude<BenchmarkCategory, "self"> | "all";

export interface PeerRankIndustryMeta {
  id: PeerRankIndustryId;
  labelZh: string;
  labelEn: string;
  peerCount: number;
  avgScore: number;
  llmsPct: number;
  leaderName: string;
  leaderDomain: string;
  leaderScore: number;
  featured: boolean;
}

export interface PeerRankRow {
  rank: number;
  name: string;
  domain: string;
  score: number;
  grade: string;
  hasLlmsTxt: boolean;
  hasJsonLd: boolean;
  isTarget: boolean;
}

export interface OvertakeStep {
  id: string;
  titleZh: string;
  titleEn: string;
  pointsGain: number;
  effortZh: string;
  effortEn: string;
}

export interface IndustryPeerRankResult {
  industryId: PeerRankIndustryId;
  industryLabelZh: string;
  industryLabelEn: string;
  targetDomain: string;
  targetName: string;
  targetScore: number;
  targetGrade: string;
  rank: number;
  totalPeers: number;
  percentile: number;
  beatCount: number;
  behindCount: number;
  sectorAvgScore: number;
  sectorLlmsPct: number;
  top3AvgScore: number;
  gapToTop3: number;
  gapToLeader: number;
  leader: { name: string; domain: string; score: number };
  peerAbove: { rank: number; name: string; domain: string; score: number; gap: number } | null;
  peerBelow: { rank: number; name: string; domain: string; score: number; lead: number } | null;
  overtakeSteps: OvertakeStep[];
  projectedScore: number;
  projectedRank: number;
  rankJump: number;
  verdictZh: string;
  verdictEn: string;
  rankedList: PeerRankRow[];
}

const INDUSTRY_SHORT_LABELS: Record<
  PeerRankIndustryId,
  { zh: string; en: string; featured?: boolean }
> = {
  all: { zh: "全行业 200 强总榜", en: "All 200 Audited Companies", featured: true },
  crossborder_saas: { zh: "跨境电商 SaaS 与支付", en: "Cross-Border SaaS & Payments", featured: true },
  enterprise_crm_erp: { zh: "企业级 CRM / ERP 软件", en: "Enterprise CRM & ERP", featured: true },
  manufacturing_ev: { zh: "工业制造与新能源", en: "Manufacturing & EV", featured: true },
  ai_dev: { zh: "AI 与开发者平台", en: "AI & Developer Platforms", featured: true },
  data_ai_infra: { zh: "数据仓库与 AI 底座", en: "Data & AI Infrastructure", featured: true },
  saas_seo: { zh: "SaaS 与增长工具", en: "SaaS & SEO Tools", featured: true },
  china_outbound: { zh: "出海硬件与消费品牌", en: "Global Consumer Hardware", featured: true },
  consumer_dtc: { zh: "消费品与 DTC 品牌", en: "Consumer & DTC Brands", featured: true },
  geo_platforms: { zh: "GEO 与 AI 搜索平台", en: "GEO & AI Search Platforms" },
  cybersecurity_cloud: { zh: "网络安全与合规", en: "Cybersecurity & Compliance" },
  wealth_fintech_b2b: { zh: "B2B 金融与财税科技", en: "B2B FinTech & Finance" },
  medtech_health_b2b: { zh: "医疗器械与智能健康", en: "MedTech & Digital Health" },
  consumer_food_beauty: { zh: "美妆、茶饮与新消费", en: "Beauty, F&B & Consumer" },
  ecommerce_growth: { zh: "增长与自动化 SaaS", en: "E-Commerce & Growth SaaS" },
  cloud_devtools: { zh: "云原生与协作软件", en: "Cloud & Collaboration" },
  agency: { zh: "营销与 SEO/GEO 代理", en: "SEO & GEO Agencies" },
  cultural_creative: { zh: "文创、潮玩与礼盒定制", en: "Cultural Creative & Design" },
  edtech_services: { zh: "教育、医疗与专业咨询", en: "EdTech & Professional Services" },
  global_internet: { zh: "互联网与 AI 应用", en: "Global Internet & AI Apps" },
  cn_ai: { zh: "大模型与 AI 平台", en: "AI Model Platforms" },
};

const VALID_INDUSTRY_IDS = new Set<string>(Object.keys(INDUSTRY_SHORT_LABELS));

export function isValidPeerRankIndustryId(val: unknown): val is PeerRankIndustryId {
  return typeof val === "string" && VALID_INDUSTRY_IDS.has(val);
}

function getPeersForIndustry(industryId: PeerRankIndustryId): BenchmarkSiteObservation[] {
  const pool =
    industryId === "all"
      ? BENCHMARK_OBSERVATIONS.filter((x) => x.category !== "self")
      : BENCHMARK_OBSERVATIONS.filter((x) => x.category === industryId);
  return [...pool].sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
}

export const PEER_RANK_INDUSTRIES: PeerRankIndustryMeta[] = (
  Object.keys(INDUSTRY_SHORT_LABELS) as PeerRankIndustryId[]
).map((id) => {
  const peers = getPeersForIndustry(id);
  const avgScore = peers.length
    ? Math.round(peers.reduce((acc, p) => acc + p.score, 0) / peers.length)
    : 70;
  const llmsPct = peers.length
    ? Math.round((peers.filter((p) => p.hasLlmsTxt).length / peers.length) * 100)
    : 50;
  const leader = peers[0] || BENCHMARK_OBSERVATIONS[0];
  const meta = INDUSTRY_SHORT_LABELS[id];
  return {
    id,
    labelZh: meta.zh,
    labelEn: meta.en,
    peerCount: peers.length,
    avgScore,
    llmsPct,
    leaderName: leader.name,
    leaderDomain: leader.domain,
    leaderScore: leader.score,
    featured: Boolean(meta.featured),
  };
});

function cleanHost(raw: string): string {
  try {
    return new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`).hostname
      .replace(/^www\./i, "")
      .toLowerCase();
  } catch {
    return raw.replace(/^https?:\/\//i, "").replace(/^www\./i, "").replace(/\/.*$/, "").toLowerCase();
  }
}

export function computeIndustryPeerRank(params: {
  domain: string;
  companyName?: string;
  score: number;
  grade: string;
  industryId: PeerRankIndustryId;
  checks: Pick<
    SiteGeoAuditResult["checks"],
    "hasLlmsTxt" | "hasLlmsFullTxt" | "hasJsonLd" | "hasSitemapXml" | "isSsrRich" | "hasMetaDescription" | "hasCanonical"
  >;
  botPermissions: Array<{ bot: string; allowed: boolean }>;
}): IndustryPeerRankResult {
  const safeIndustry: PeerRankIndustryId = isValidPeerRankIndustryId(params.industryId)
    ? params.industryId
    : "all";
  const targetDomain = cleanHost(params.domain);
  const targetName = (params.companyName || "").trim() || targetDomain;
  const rawPeers = getPeersForIndustry(safeIndustry);

  // Deduplicate if the audited domain is already in our real benchmark index
  const otherPeers = rawPeers.filter((p) => cleanHost(p.domain) !== targetDomain);

  const sectorAvgScore = rawPeers.length
    ? Math.round(rawPeers.reduce((acc, p) => acc + p.score, 0) / rawPeers.length)
    : 70;
  const sectorLlmsPct = rawPeers.length
    ? Math.round((rawPeers.filter((p) => p.hasLlmsTxt).length / rawPeers.length) * 100)
    : 50;
  const top3 = rawPeers.slice(0, 3);
  const top3AvgScore = top3.length
    ? Math.round(top3.reduce((acc, p) => acc + p.score, 0) / top3.length)
    : 95;

  const combined: Array<Omit<PeerRankRow, "rank">> = [
    ...otherPeers.map((p) => ({
      name: p.name,
      domain: p.domain,
      score: p.score,
      grade: p.grade,
      hasLlmsTxt: p.hasLlmsTxt,
      hasJsonLd: p.hasJsonLd,
      isTarget: false,
    })),
    {
      name: targetName,
      domain: targetDomain,
      score: params.score,
      grade: params.grade,
      hasLlmsTxt: params.checks.hasLlmsTxt,
      hasJsonLd: params.checks.hasJsonLd,
      isTarget: true,
    },
  ].sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    // Put target slightly ahead of exact-score ties for clearer motivational placement
    if (a.isTarget !== b.isTarget) return a.isTarget ? -1 : 1;
    return a.name.localeCompare(b.name);
  });

  const rankedList: PeerRankRow[] = combined.map((row, idx) => ({
    ...row,
    rank: idx + 1,
  }));

  const totalPeers = rankedList.length;
  const targetIdx = rankedList.findIndex((r) => r.isTarget);
  const rank = targetIdx >= 0 ? targetIdx + 1 : totalPeers;
  const beatCount = Math.max(0, totalPeers - rank);
  const behindCount = Math.max(0, rank - 1);
  const percentile =
    totalPeers <= 1 ? 100 : Math.round((beatCount / (totalPeers - 1)) * 100);

  const leaderRow = rankedList[0];
  const aboveRow = targetIdx > 0 ? rankedList[targetIdx - 1] : null;
  const belowRow = targetIdx >= 0 && targetIdx < totalPeers - 1 ? rankedList[targetIdx + 1] : null;

  // Build concrete overtake steps from observed gaps
  const overtakeSteps: OvertakeStep[] = [];
  const blockedBots = params.botPermissions.filter((b) => !b.allowed);
  if (blockedBots.length > 0) {
    overtakeSteps.push({
      id: "unblock-bots",
      titleZh: `在 robots.txt 放行被拦截的 ${blockedBots.length} 个 AI 爬虫（${blockedBots.map((b) => b.bot).slice(0, 3).join("、")}）`,
      titleEn: `Unblock ${blockedBots.length} AI crawler(s) in robots.txt (${blockedBots.map((b) => b.bot).slice(0, 3).join(", ")})`,
      pointsGain: Math.min(20, Math.round((blockedBots.length / Math.max(1, params.botPermissions.length)) * 20)),
      effortZh: "2 分钟改配置",
      effortEn: "2-min edit",
    });
  }
  if (!params.checks.hasLlmsTxt) {
    overtakeSteps.push({
      id: "add-llms-txt",
      titleZh: "网站根目录上线 /llms.txt AI 业务说明书",
      titleEn: "Publish /llms.txt AI guide at domain root",
      pointsGain: 18,
      effortZh: "3 分钟复制上线",
      effortEn: "3-min copy-paste",
    });
  }
  if (!params.checks.hasJsonLd) {
    overtakeSteps.push({
      id: "add-json-ld",
      titleZh: "首页嵌入 Schema.org JSON-LD 实体与产品标记",
      titleEn: "Embed Schema.org Organization & Product JSON-LD",
      pointsGain: 15,
      effortZh: "3 分钟贴进 <head>",
      effortEn: "3-min <head> snippet",
    });
  }
  if (!params.checks.isSsrRich) {
    overtakeSteps.push({
      id: "improve-ssr",
      titleZh: "补充首屏服务端直出正文（避免纯 JS 空白页）",
      titleEn: "Expose core product copy in server-rendered HTML",
      pointsGain: 14,
      effortZh: "落地页改造",
      effortEn: "SSR / landing fix",
    });
  }
  if (!params.checks.hasSitemapXml) {
    overtakeSteps.push({
      id: "add-sitemap",
      titleZh: "部署标准 /sitemap.xml 站点地图",
      titleEn: "Publish standard /sitemap.xml index",
      pointsGain: 8,
      effortZh: "5 分钟配置",
      effortEn: "5-min setup",
    });
  }
  if (!params.checks.hasMetaDescription || !params.checks.hasCanonical) {
    overtakeSteps.push({
      id: "add-meta",
      titleZh: "补全 Meta Description 描述与 Canonical 规范链接",
      titleEn: "Add clean Meta Description & Canonical URL tag",
      pointsGain: 6,
      effortZh: "2 分钟补全",
      effortEn: "2-min tweak",
    });
  }

  const totalGain = overtakeSteps.reduce((acc, s) => acc + s.pointsGain, 0);
  const projectedScore = Math.min(98, Math.max(params.score, params.score + Math.min(totalGain, 52)));
  const projectedRank =
    otherPeers.filter((p) => p.score > projectedScore).length + 1;
  const rankJump = Math.max(0, rank - projectedRank);

  const label = INDUSTRY_SHORT_LABELS[safeIndustry];
  const gapToTop3 = Math.max(0, top3AvgScore - params.score);
  const gapToLeader = Math.max(0, leaderRow.score - params.score);

  const verdictZh =
    rank === 1
      ? `恭喜！${targetDomain} 以 ${params.score}/100 分位列「${label.zh}」实测榜第 1 / ${totalPeers} 名，已全面领先同行。建议嵌入实时认证徽章并持续发布行业评测文章巩固推荐位。`
      : `${targetDomain} 当前 ${params.score}/100 分，在「${label.zh}」${totalPeers} 家实测企业中排第 ${rank} 名（超过 ${percentile}% 同行${gapToTop3 > 0 ? `，落后行业前三均分 ${gapToTop3} 分` : ""}）。${
          aboveRow
            ? `排在你正前方的是 ${aboveRow.name}（${aboveRow.score} 分），客户问豆包、DeepSeek 或 ChatGPT 时更容易先推荐它。`
            : ""
        }${
          rankJump > 0
            ? `补齐下方 ${Math.min(3, overtakeSteps.length)} 项基础配置后预计可冲至 ${projectedScore} 分，直接反超 ${rankJump} 家同行升至第 ${projectedRank} 名！`
            : ""
        }`;

  const verdictEn =
    rank === 1
      ? `Top of the sector! ${targetDomain} scores ${params.score}/100 — ranking #1 of ${totalPeers} in ${label.en}. Embed your live GEO badge and syndicate structured comparison pages to defend your lead in ChatGPT, Claude & Perplexity.`
      : `${targetDomain} scores ${params.score}/100 — ranking #${rank} of ${totalPeers} in ${label.en} (${percentile}th percentile${gapToTop3 > 0 ? `, ${gapToTop3} pts behind the Top 3 average` : ""}). ${
          aboveRow
            ? `Sitting directly ahead of you is ${aboveRow.name} (${aboveRow.score}/100), making it easier for ChatGPT, Claude & Perplexity to cite them first.`
            : ""
        }${
          rankJump > 0
            ? ` Fixing the top ${Math.min(3, overtakeSteps.length)} gaps below projects ${projectedScore}/100 — overtaking ${rankJump} peer(s) to reach #${projectedRank}.`
            : ""
        }`;

  return {
    industryId: safeIndustry,
    industryLabelZh: label.zh,
    industryLabelEn: label.en,
    targetDomain,
    targetName,
    targetScore: params.score,
    targetGrade: params.grade,
    rank,
    totalPeers,
    percentile,
    beatCount,
    behindCount,
    sectorAvgScore,
    sectorLlmsPct,
    top3AvgScore,
    gapToTop3,
    gapToLeader,
    leader: {
      name: leaderRow.name,
      domain: leaderRow.domain,
      score: leaderRow.score,
    },
    peerAbove: aboveRow
      ? {
          rank: aboveRow.rank,
          name: aboveRow.name,
          domain: aboveRow.domain,
          score: aboveRow.score,
          gap: Math.max(0, aboveRow.score - params.score),
        }
      : null,
    peerBelow: belowRow
      ? {
          rank: belowRow.rank,
          name: belowRow.name,
          domain: belowRow.domain,
          score: belowRow.score,
          lead: Math.max(0, params.score - belowRow.score),
        }
      : null,
    overtakeSteps,
    projectedScore,
    projectedRank,
    rankJump,
    verdictZh,
    verdictEn,
    rankedList,
  };
}

export function getIndustryReportBlurb(industryId: PeerRankIndustryId, locale: AuditLocale): string {
  const rep = BENCHMARK_REPORTS.find((r) => r.id === industryId) || BENCHMARK_REPORTS[0];
  return locale === "en" ? rep.findingEn : rep.findingZh;
}
