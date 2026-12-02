import {
  BENCHMARK_OBSERVATIONS,
  type BenchmarkCategory,
  type BenchmarkSiteObservation,
} from "./benchmarks-dataset";
import { detectBrandIndustry } from "./industry-profiles";
import type { SiteGeoAuditResult } from "./site-auditor";

export interface IndustryPkComparison {
  sectorCategory: Exclude<BenchmarkCategory, "self">;
  sectorNameZh: string;
  sectorNameEn: string;
  sectorAvgScore: number;
  sectorLlmsPct: number;
  leaderName: string;
  leaderDomain: string;
  leaderScore: number;
  scoreGap: number;
  potentialScore: number;
  businessSummaryZh: string;
  businessSummaryEn: string;
}

const SECTOR_META: Record<
  Exclude<BenchmarkCategory, "self">,
  { zh: string; en: string }
> = {
  data_ai_infra: { zh: "数据仓库与 AI 底座", en: "Data & AI Infrastructure" },
  cybersecurity_cloud: { zh: "网络安全与合规", en: "Cybersecurity & Compliance" },
  wealth_fintech_b2b: { zh: "B2B 金融与财税科技", en: "B2B FinTech & Finance" },
  medtech_health_b2b: { zh: "医疗器械与智能健康", en: "MedTech & Digital Health" },
  crossborder_saas: { zh: "跨境电商 SaaS 与支付", en: "Cross-Border SaaS & Payments" },
  consumer_food_beauty: { zh: "新消费、美妆与餐饮", en: "Consumer, Beauty & F&B" },
  enterprise_crm_erp: { zh: "企业级 CRM / ERP 软件", en: "Enterprise CRM & ERP" },
  geo_platforms: { zh: "GEO 与 AI 搜索平台", en: "GEO & AI Visibility Platforms" },
  china_outbound: { zh: "中国出海硬件与消费品牌", en: "Global Consumer Hardware" },
  global_internet: { zh: "互联网与 AI 应用", en: "Global Internet & AI Apps" },
  ai_dev: { zh: "AI 与开发者平台", en: "AI & Developer Platforms" },
  cn_ai: { zh: "大模型与 AI 应用", en: "AI Model Platforms" },
  ecommerce_growth: { zh: "增长与自动化 SaaS", en: "Growth & Automation SaaS" },
  cloud_devtools: { zh: "云原生与协作软件", en: "Cloud & Collaboration" },
  saas_seo: { zh: "SaaS 与增长工具", en: "SaaS & SEO Tools" },
  agency: { zh: "营销与 SEO/GEO 代理", en: "SEO & GEO Agencies" },
  cultural_creative: { zh: "文创、潮玩与礼盒定制", en: "Cultural Creative & Design" },
  consumer_dtc: { zh: "消费品与 DTC 品牌", en: "Consumer Hardware & DTC" },
  manufacturing_ev: { zh: "新能源与工业智能制造", en: "Manufacturing & EV" },
  edtech_services: { zh: "教育、医疗与专业咨询", en: "EdTech & Professional Services" },
};

function inferBenchmarkCategory(audit: SiteGeoAuditResult): Exclude<BenchmarkCategory, "self"> {
  const meta = audit.extractedMeta || { title: "", description: "", h1: "", llmsPreview: "" };
  const corpus = [
    audit.origin || "",
    meta.title || "",
    meta.description || "",
    meta.h1 || "",
  ]
    .join(" ")
    .toLowerCase();

  if (/(database|sql|vector|lakehouse|observability|analytics|telemetry|数据库|数据仓库|大数据|向量)/i.test(corpus)) {
    return "data_ai_infra";
  }
  if (/(security|zero trust|firewall|soc2|compliance|password|vpn|cyber|安全|网安|零信任|加密|防护)/i.test(corpus)) {
    return "cybersecurity_cloud";
  }
  if (/(medical|health|clinic|biotech|pharma|diagnostic|wearable|医疗|器械|体检|健康|生物|医院|医药)/i.test(corpus)) {
    return "medtech_health_b2b";
  }
  if (/(cross-border|crossborder|payout|remittance|freight|logistics|shopify|erp|跨境|外贸|独立站|收款|支付|出海|物流)/i.test(corpus)) {
    return "crossborder_saas";
  }
  if (/(fintech|brokerage|treasury|accounting|tax|payroll|esign|金融|证券|券商|财税|电子签|记账)/i.test(corpus)) {
    return "wealth_fintech_b2b";
  }
  if (/(crm|erp|hris|oa|workflow|enterprise software|企业管理|进销存|协同办公|用友|金蝶)/i.test(corpus)) {
    return "enterprise_crm_erp";
  }
  if (/(beauty|cosmetic|skincare|makeup|tea|coffee|restaurant|美妆|护肤|彩妆|茶饮|餐饮|咖啡|食品)/i.test(corpus)) {
    return "consumer_food_beauty";
  }
  if (/(geo|ai search|ai visibility|llms\.txt|seo agency|搜索优化|收录)/i.test(corpus)) {
    return "geo_platforms";
  }

  const broad = detectBrandIndustry({
    name: meta.title || audit.origin || "",
    category: meta.h1 || "",
    oneLiner: meta.description || "",
  });

  switch (broad.id) {
    case "cultural_creative":
      return "cultural_creative";
    case "consumer_ecommerce":
      return "china_outbound";
    case "manufacturing_b2b":
      return "manufacturing_ev";
    case "local_service_edu":
      return "edtech_services";
    case "software_saas":
      return "saas_seo";
    default:
      return "china_outbound";
  }
}

export function buildIndustryPkComparison(audit: SiteGeoAuditResult): IndustryPkComparison {
  const category = inferBenchmarkCategory(audit);
  const peers = BENCHMARK_OBSERVATIONS.filter((item) => item.category === category).sort(
    (a, b) => b.score - a.score || a.name.localeCompare(b.name)
  );
  const fallbackLeader: BenchmarkSiteObservation = peers[0] || BENCHMARK_OBSERVATIONS[0];
  // For cultural_creative where incumbents average 39.5, also compare against top high-readiness consumer benchmark if user wants a clear 90+ target
  const leader = fallbackLeader;
  const avg = peers.length
    ? Math.round(peers.reduce((s, x) => s + x.score, 0) / peers.length)
    : 75;
  const llmsPct = peers.length
    ? Math.round((peers.filter((x) => x.hasLlmsTxt).length / peers.length) * 100)
    : 50;

  let gain = 0;
  const checks = audit.checks || ({} as Partial<SiteGeoAuditResult["checks"]>);
  if (!checks.hasLlmsTxt) gain += 18;
  if (!checks.hasLlmsFullTxt) gain += 6;
  if (!checks.hasJsonLd) gain += 15;
  if (!checks.hasSitemapXml) gain += 8;
  if (!checks.isSsrRich) gain += 10;
  const potentialScore = Math.min(98, Math.max(audit.overallScore + Math.min(gain, 42), 92));
  const scoreGap = Math.max(0, leader.score - audit.overallScore);
  const meta = SECTOR_META[category];

  const businessSummaryZh =
    scoreGap > 0
      ? `你的官网当前 ${audit.overallScore} 分，落后「${meta.zh}」行业标杆 ${leader.name}（${leader.score} 分）共 ${scoreGap} 分。买家在 DeepSeek / 豆包 / ChatGPT 对比选型时，AI 更容易优先读取并推荐技术结构更完整的对手；补齐下方修复项后预计可冲至 ${potentialScore} 分，并可免费申请入驻 WorkAgent GEO 200+ 行业权威榜。`
      : `恭喜！你的官网当前 ${audit.overallScore} 分，已达到「${meta.zh}」行业标杆 ${leader.name}（${leader.score} 分）同等水平！建议立即嵌入实时 GEO 认证徽章，并配合外部高权渠道分发持续放大 AI 推荐曝光。`;

  const businessSummaryEn =
    scoreGap > 0
      ? `Your site scores ${audit.overallScore}/100 — trailing ${meta.en} leader ${leader.name} (${leader.score}/100) by ${scoreGap} points. When buyers ask ChatGPT Search, Perplexity, or Claude to compare vendors, AI favors cleaner machine-readable rivals; shipping the fixes below can lift your score to ~${potentialScore}/100.`
      : `Strong work! At ${audit.overallScore}/100, you match or beat ${meta.en} leader ${leader.name} (${leader.score}/100). Embed your live badge and syndicate structured proof articles to convert crawl readiness into citations.`;

  return {
    sectorCategory: category,
    sectorNameZh: meta.zh,
    sectorNameEn: meta.en,
    sectorAvgScore: avg,
    sectorLlmsPct: llmsPct,
    leaderName: leader.name,
    leaderDomain: leader.domain,
    leaderScore: leader.score,
    scoreGap,
    potentialScore,
    businessSummaryZh,
    businessSummaryEn,
  };
}
