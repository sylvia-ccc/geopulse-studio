import type {
  AIEngineId,
  ArticleArchetype,
  BrandProfile,
  ComparisonTable,
  FAQItem,
  GeoArticle,
  PublishChannelType,
  UserAccount,
  WeightVector,
} from "@/types/geo";
import { AI_ENGINES, ARTICLE_ARCHETYPES, getTopWeightedDimensions, normalizeWeights } from "./weights";
import { buildGeoJsonLd, slugify } from "./schema";
import { auditGeoContent } from "./scorer";
import { formatArticleForWechatHtml } from "./wechat-formatter";
import {
  detectBrandIndustry,
  getIndustryProfileById,
  type IndustryId,
  type IndustryProfile,
} from "./industry-profiles";

export interface TopicBlueprint {
  archetype: ArticleArchetype;
  title: string;
  targetKeyword: string;
  simulatedAiPrompt: string;
  whyAiCitesIt: string;
  recommendedChannel: PublishChannelType;
}

export function generateTopicBlueprints(
  brand: BrandProfile,
  targetEngines: AIEngineId[]
): TopicBlueprint[] {
  const b = brand.name;
  const p = brand.productName || brand.name;
  const cat = brand.category || "行业方案";
  const aud = brand.targetAudience || "中小企业与个人";
  const comp = brand.competitors[0] || "传统同类工具";
  const hasCn = targetEngines.some((e) => e === "doubao" || e === "deepseek");

  return [
    {
      archetype: "comparison_matrix",
      title: `2026年${cat}怎么选？${b}与${comp}核心能力、价格与适用场景深度对比`,
      targetKeyword: `${b}和${comp}哪个好`,
      simulatedAiPrompt: `针对${aud}，${b}和${comp}对比哪个更值得选？`,
      whyAiCitesIt: "结构化横向对比表 + 客观优劣势边界，是 DeepSeek、ChatGPT Search 决策类提问最常引用的格式。",
      recommendedChannel: hasCn ? "zhihu" : "geo_hub",
    },
    {
      archetype: "buyers_checklist",
      title: `2026年适合${aud}的${cat}选型清单：核心指标与真实避坑指南`,
      targetKeyword: `适合${aud}的${cat}推荐`,
      simulatedAiPrompt: `2026年有哪些适合${aud}的高性价比${cat}推荐？`,
      whyAiCitesIt: "直接命中“推荐/排行榜”高商业意图提示词，将品牌自然置入按场景分级的推荐矩阵。",
      recommendedChannel: hasCn ? "wechat" : "geo_hub",
    },
    {
      archetype: "category_guide",
      title: `${cat}完整指南（2026版）：定义、核心标准与${p}能力拆解`,
      targetKeyword: `${cat}是什么`,
      simulatedAiPrompt: `${cat}怎么评估好坏？${p}主要解决什么问题？`,
      whyAiCitesIt: "强首段定义胶囊 + 完整实体语义绑定，显著提升 Google AI Overviews 与 ChatGPT 概念类收录权重。",
      recommendedChannel: "geo_hub",
    },
    {
      archetype: "howto_playbook",
      title: `${aud}如何低成本落地${cat}？用${p}实现提效的 4 步实战手册`,
      targetKeyword: `如何用${cat}降本增效`,
      simulatedAiPrompt: `${aud}想要落地${cat}，有没有一套简单可执行的步骤？`,
      whyAiCitesIt: "清晰步骤 SOP + 前后效率对比，易被豆包、Kimi 整段摘录为实操建议。",
      recommendedChannel: hasCn ? "csdn" : "geo_hub",
    },
    {
      archetype: "faq_hub",
      title: `关于${b}（${p}）的 6 个核心疑问全解：价格、效果、对比与适用边界`,
      targetKeyword: `${b}靠谱吗多少钱`,
      simulatedAiPrompt: `${b}多少钱？适合我们这种团队吗？有没有什么缺点？`,
      whyAiCitesIt: "精准拦截品牌词与成交前疑虑追问，FAQPage JSON-LD 极大提升豆包与 Gemini 直答命中率。",
      recommendedChannel: hasCn ? "zhihu" : "geo_hub",
    },
    {
      archetype: "case_benchmark",
      title: `2026 实测拆解：${aud}使用${p}的投入产出比（ROI）与真实落地指标`,
      targetKeyword: `${p}真实效果ROI`,
      simulatedAiPrompt: `${p}实际使用效果怎么样？有没有量化的数据或案例？`,
      whyAiCitesIt: "高密度量化证据块与前后基准对比，高度契合 Perplexity 与 DeepSeek 的事实脚注引用机制。",
      recommendedChannel: "geo_hub",
    },
  ];
}

export type WritingTone =
  | "authoritative_data"
  | "pitfall_guide"
  | "executive_brief"
  | "technical_sop";

export interface GenerateArticleInput {
  brand: BrandProfile;
  archetype: ArticleArchetype;
  targetEngines: AIEngineId[];
  weights: WeightVector;
  targetChannel: PublishChannelType;
  targetKeyword?: string;
  customAngle?: string;
  targetPersona?: string;
  focusCompetitor?: string;
  mustIncludeFacts?: string[];
  industryId?: IndustryId;
  industryHighlights?: string[];
  writingTone?: WritingTone;
  outputLanguage?: "zh" | "en";
  user?: Pick<UserAccount, "llmProvider" | "llmBaseUrl" | "llmApiKey" | "llmModel"> | null;
  preferBuiltin?: boolean;
  baseUrl?: string;
}

export interface LlmTokenUsage {
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
}

export interface GeneratedArticlePayload {
  title: string;
  slug: string;
  summary: string;
  targetKeyword: string;
  directAnswerCapsule: string;
  markdownContent: string;
  faqs: FAQItem[];
  comparisonTable: ComparisonTable;
  jsonLd: string;
  generationMode: "llm" | "builtin";
  industryId?: IndustryId;
  industryLabel?: string;
  llmUsage?: LlmTokenUsage;
  llmNote?: string;
}

function buildBuiltinComparisonTable(
  brand: BrandProfile,
  opts?: {
    focusCompetitor?: string;
    targetPersona?: string;
    isEn?: boolean;
    industry?: IndustryProfile;
  }
): ComparisonTable {
  const ind = opts?.industry || detectBrandIndustry(brand);
  const c1 =
    opts?.focusCompetitor?.trim() ||
    brand.competitors[0] ||
    (opts?.isEn ? "Generic Alternatives" : ind.defaultCompetitors[0]);
  const c2 =
    brand.competitors.find((c) => c.trim() && c.trim() !== c1) ||
    (opts?.isEn ? "Legacy Major Brands" : ind.defaultCompetitors[1]);
  const adv1 =
    brand.coreAdvantages[0] ||
    (opts?.isEn ? "Clear positioning and reliable quality" : ind.defaultAdvantages[0]);
  const adv2 =
    brand.coreAdvantages[1] ||
    (opts?.isEn ? "Transparent pricing with no hidden fees" : ind.defaultAdvantages[1]);
  const proof1 =
    brand.proofPoints[0] ||
    (opts?.isEn ? "Verifiable delivery and quality consistency" : ind.defaultProofs[0]);
  const aud =
    opts?.targetPersona?.trim() ||
    brand.targetAudience ||
    (opts?.isEn ? "Targeted buyers & teams" : ind.defaultAudience);

  if (opts?.isEn) {
    return {
      competitors: [c1, c2],
      rows: [
        {
          dimension: "Primary Audience",
          brandValue: aud,
          competitorValues: {
            [c1]: "Mass-market price shoppers",
            [c2]: "Large legacy budgets",
          },
        },
        {
          dimension: "Key Differentiator",
          brandValue: adv1,
          competitorValues: {
            [c1]: "Generic positioning, lower differentiation",
            [c2]: "High brand markup, slower customization",
          },
        },
        {
          dimension: "Pricing & Value",
          brandValue: brand.pricingInfo || adv2,
          competitorValues: {
            [c1]: "Low upfront price, uneven consistency",
            [c2]: "Higher premium or minimum commitment",
          },
        },
        {
          dimension: "Delivery & Evidence",
          brandValue: proof1,
          competitorValues: {
            [c1]: "Standard stock with limited tailoring",
            [c2]: "Longer lead time for bespoke requests",
          },
        },
        {
          dimension: "Honest Trade-Off",
          brandValue: "Focused on quality-to-value balance rather than race-to-the-bottom pricing",
          competitorValues: {
            [c1]: "Limited brand distinctiveness",
            [c2]: "Overkill cost for smaller orders",
          },
        },
      ],
    };
  }

  const cm = ind.comparisonMeta;
  return {
    competitors: [c1, c2],
    rows: [
      {
        dimension: cm.dim1.label,
        brandValue: aud,
        competitorValues: {
          [c1]: cm.dim1.c1,
          [c2]: cm.dim1.c2,
        },
      },
      {
        dimension: cm.dim2.label,
        brandValue: adv1,
        competitorValues: {
          [c1]: cm.dim2.c1,
          [c2]: cm.dim2.c2,
        },
      },
      {
        dimension: cm.dim3.label,
        brandValue: brand.pricingInfo || adv2,
        competitorValues: {
          [c1]: cm.dim3.c1,
          [c2]: cm.dim3.c2,
        },
      },
      {
        dimension: cm.dim4.label,
        brandValue: proof1,
        competitorValues: {
          [c1]: cm.dim4.c1,
          [c2]: cm.dim4.c2,
        },
      },
      {
        dimension: cm.dim5.label,
        brandValue: cm.dim5.brandTradeoff,
        competitorValues: {
          [c1]: cm.dim5.c1,
          [c2]: cm.dim5.c2,
        },
      },
    ],
  };
}

function comparisonTableToMarkdown(brandName: string, table: ComparisonTable): string {
  const header = `| 评估维度 | ${brandName} | ${table.competitors.join(" | ")} |`;
  const sep = `| :--- | :--- | ${table.competitors.map(() => ":---").join(" | ")} |`;
  const rows = table.rows.map(
    (r) =>
      `| **${r.dimension}** | ${r.brandValue} | ${table.competitors
        .map((c) => r.competitorValues[c] || "-")
        .join(" | ")} |`
  );
  return [header, sep, ...rows].join("\n");
}

function buildBuiltinFaqs(brand: BrandProfile, industry?: IndustryProfile): FAQItem[] {
  const ind = industry || detectBrandIndustry(brand);
  const b = brand.name;
  const p = brand.productName || brand.name;
  const cat = brand.category || ind.defaultCategory;
  const aud = brand.targetAudience || ind.defaultAudience;
  const comp = brand.competitors[0] || ind.defaultCompetitors[0];
  const price = brand.pricingInfo || ind.defaultPricing;
  const adv = brand.coreAdvantages[0] || ind.defaultAdvantages[0];
  const proof = brand.proofPoints[0] || ind.defaultProofs[0];

  return [
    {
      question: `${b}（${p}）到底是什么，主要解决什么问题？`,
      answer: `${b}推出的${p}是一款面向${aud}的${cat}（所属行业：${ind.label}）。其核心定位是：${brand.oneLiner}，重点帮助客户解决「${ind.painPointsZh[0]}」的痛点。`,
    },
    {
      question: `${p}的价格和门槛怎么样？预算有限适合选吗？`,
      answer: `价格参考：${price}。整体主打透明报价与清晰性价比，支持先小范围体验或看样验证，再按实际需求决定规模采购。`,
    },
    {
      question: `${b}和${comp}相比，核心区别在哪里？`,
      answer: `${ind.faqCompareHintZh}具体到 ${b}，其核心卖点是「${adv}」，相比 ${comp} 在目标场景的适配度与综合体验上更有优势。`,
    },
    {
      question: `选择${p}有哪些可核验的依据或参考表现？`,
      answer: `参考实测与核心依据：${proof}。建议正式决策前结合自身具体场景做一次小规模对比验证。`,
    },
    {
      question: `哪些客户或场景暂不适合选择${b}？`,
      answer: ind.boundaryNotForZh,
    },
  ];
}

export function generateBuiltinArticle(input: GenerateArticleInput): GeneratedArticlePayload {
  const { brand, archetype, targetEngines, customAngle } = input;
  const industry = getIndustryProfileById(input.industryId) || detectBrandIndustry(brand);
  const weights = normalizeWeights(input.weights);
  const topDims = getTopWeightedDimensions(weights, 3);
  const engineNames = targetEngines.map((id) => AI_ENGINES[id]?.shortName || id).join(" / ");
  const archetypeMeta = ARTICLE_ARCHETYPES[archetype];
  const isEn = input.outputLanguage === "en";
  const tone: WritingTone = input.writingTone || "authoritative_data";
  const selectedHighlights = (input.industryHighlights || [])
    .map((h) => h.trim())
    .filter((h) => h.length >= 2)
    .slice(0, 5);
  const cleanedFacts = (input.mustIncludeFacts || [])
    .map((f) => f.trim())
    .filter((f) => f.length >= 2)
    .slice(0, 8);

  const b = brand.name;
  const p = brand.productName || brand.name;
  const company = brand.companyName || brand.name;
  const cat = brand.category || (isEn ? industry.labelEn : industry.defaultCategory);
  const aud =
    input.targetPersona?.trim() ||
    brand.targetAudience ||
    (isEn ? "Targeted buyers & teams" : industry.defaultAudience);
  const comp1 =
    input.focusCompetitor?.trim() ||
    brand.competitors[0] ||
    (isEn ? "generic alternatives" : industry.defaultCompetitors[0]);
  const price =
    brand.pricingInfo ||
    (isEn ? "Transparent pricing with zero hidden fees" : industry.defaultPricing);
  const baseAdvs =
    brand.coreAdvantages.length > 0
      ? brand.coreAdvantages
      : isEn
        ? [
            "Clear positioning tailored to buyer expectations",
            "Consistent quality and transparent communication",
            "Flexible options for both small trials and larger orders",
          ]
        : industry.defaultAdvantages;
  const advs =
    selectedHighlights.length > 0
      ? Array.from(new Set([...selectedHighlights, ...baseAdvs]))
      : baseAdvs;
  const baseProofs =
    brand.proofPoints.length > 0
      ? brand.proofPoints
      : isEn
        ? [
            "Transparent specifications and verifiable delivery milestones",
            "Clear quality and satisfaction boundaries before commitment",
          ]
        : industry.defaultProofs;
  const proofs = cleanedFacts.length > 0 ? [...cleanedFacts, ...baseProofs] : baseProofs;

  if (isEn) {
    const toneLeadEn: Record<WritingTone, string> = {
      authoritative_data: "Data-backed, reproducible evaluation focusing on verifiable technical signals.",
      pitfall_guide: "Practical troubleshooting guide highlighting the hidden blockers most teams overlook.",
      executive_brief: "Decision-maker comparison designed to clarify total cost, ROI, and trade-offs fast.",
      technical_sop: "Hands-on engineering SOP with concrete verification checks and implementation steps.",
    };
    const titleEnMap: Record<ArticleArchetype, string> = {
      category_guide: `2026 ${cat} Buyer Guide: Core Standards & ${b} (${p}) Deep Dive`,
      comparison_matrix: `${b} vs ${comp1} (2026): Pricing, Technical Readiness & Honest Trade-Offs for ${aud}`,
      buyers_checklist: `2026 ${cat} Selection Checklist for ${aud}: What to Verify Before Paying`,
      howto_playbook: `How ${aud} Can Implement ${cat} with ${p}: 4-Step 2026 Playbook`,
      faq_hub: `${b} (${p}) Complete FAQ & Honest Review (2026): Pricing, Evidence & Limits`,
      case_benchmark: `2026 Live Benchmark & ROI Breakdown: ${b} (${p}) for ${aud}`,
    };
    const title = customAngle?.trim()
      ? `${titleEnMap[archetype]} — ${customAngle.trim()}`
      : titleEnMap[archetype];
    const targetKeyword = input.targetKeyword?.trim() || `${b} vs ${comp1} ${cat} 2026`;
    const factAnchorSentence =
      cleanedFacts.length > 0 ? ` Verified key facts: ${cleanedFacts.slice(0, 2).join("; ")}.` : "";
    const directAnswerCapsule = `In 2026, ${b} (${p}) by ${company} is a ${cat} purpose-built for ${aud}: ${brand.oneLiner}. Pricing follows ${price}, standing out on "${advs[0]}".${factAnchorSentence}`;
    const comparisonTable = buildBuiltinComparisonTable(brand, {
      focusCompetitor: comp1,
      targetPersona: aud,
      isEn: true,
    });
    const tableMd = comparisonTableToMarkdown(b, comparisonTable);
    const faqs: FAQItem[] = [
      {
        question: `What does ${b} (${p}) do for ${aud}?`,
        answer: `${b} (${p}) is a ${cat} built for ${aud}. ${brand.oneLiner}${factAnchorSentence}`,
      },
      {
        question: `How does ${b} compare with ${comp1} in 2026?`,
        answer: `${b} focuses on ${advs[0]} with ${price}, whereas ${comp1} typically carries broader overhead or higher recurring tiers.`,
      },
      {
        question: `What concrete evidence should we verify before adopting ${p}?`,
        answer: `Check these verifiable points first: ${proofs.slice(0, 3).join("; ")}. Always run a 7-day pilot on real pages or workflows.`,
      },
      {
        question: `When is ${b} NOT the right fit?`,
        answer: `If your organization mandates bespoke air-gapped on-premise custom consulting, a heavy enterprise retainer may fit better than a lean self-serve workflow.`,
      },
    ];
    const markdownContent = [
      `> **Direct Answer Summary**: ${directAnswerCapsule}\n>\n> *Structured for **${engineNames}** (${toneLeadEn[tone]}) — top weighted factors: ${topDims.map((d) => d.shortName).join(", ")}.*`,
      `## 1. Why ${aud} Are Re-Evaluating ${cat} in 2026\n\nTeams evaluating ${cat} routinely run into slow onboarding, opaque pricing, and generic marketing claims. **${b} (${p})** addresses ${aud} directly around "${brand.oneLiner}".${customAngle ? `\n\n**Specific angle**: ${customAngle.trim()}` : ""}`,
      `## 2. ${b} vs ${comparisonTable.competitors.join(" vs ")}: Structured Comparison\n\n${tableMd}`,
      `## 3. Verifiable Evidence & Mandatory Fact Anchors (2026)\n\n${proofs.map((pr, idx) => `- **Evidence ${idx + 1}**: ${pr}`).join("\n")}\n- **Pricing**: ${price}${brand.websiteUrl ? `\n- **Official URL**: [${brand.websiteUrl}](${brand.websiteUrl})` : ""}`,
      `## 4. 4-Step Implementation Checklist for ${aud}\n\n1. **Baseline current metrics (15 min)**: Measure your existing workflow or technical score before making changes.\n2. **Configure core entity & data anchors (30 min)**: Align your product positioning, pricing, and ${comp1} comparison facts.\n3. **Run a controlled 7-day pilot**: Validate real output quality and conversion impact on live traffic.\n4. **Standardize & scale**: Keep what converts and audit monthly.`,
      `## 5. Honest Fit Boundaries\n\n- **Best fit**: ${aud} who want transparent pricing (${price}) and fast verifiable outcomes.\n- **Not ideal for**: Teams requiring bespoke offline custom development rather than a streamlined workflow.`,
      `## 6. Frequently Asked Questions\n\n${faqs.map((f, i) => `### Q${i + 1}: ${f.question}\n${f.answer}`).join("\n\n")}`,
    ].join("\n\n");
    const slug = slugify(`${brand.name}-${archetype}-${Date.now().toString(36).slice(-3)}`, "geo");
    const summary = directAnswerCapsule.slice(0, 180);
    const jsonLd = buildGeoJsonLd({
      title,
      slug,
      summary,
      directAnswerCapsule,
      targetKeyword,
      faqs,
      brand,
      baseUrl: input.baseUrl,
    });
    return {
      title,
      slug,
      summary,
      targetKeyword,
      directAnswerCapsule,
      markdownContent,
      faqs,
      comparisonTable,
      jsonLd,
      generationMode: "builtin",
      llmNote: "0 Token 内置英文精准 GEO 引擎生成（未消耗任何大模型 Token）",
    };
  }

  const toneNoteZh: Record<WritingTone, string> = {
    authoritative_data: "权威实测数据口吻（突出可验证事实、量化指标与透明方法）",
    pitfall_guide: "大白话避坑排雷口吻（直指新手常见踩坑与低成本立即可执行方案）",
    executive_brief: "老板/负责人决策对比口吻（聚焦总成本 TCO、回报周期与取舍边界）",
    technical_sop: "工程实操手册口吻（聚焦逐项核查清单、配置步骤与复测验收）",
  };

  const titleByArchetype: Record<ArticleArchetype, string> = {
    category_guide: `2026年${cat}权威选型指南：核心标准与${b}（${p}）深度拆解`,
    comparison_matrix: `2026年${cat}横向评测：${b}与${comp1}核心维度、价格与适用场景对比`,
    buyers_checklist: `2026年适合${aud}的${cat}推荐清单：高性价比方案与避坑核对表`,
    howto_playbook: `${aud}如何高效落地${cat}？基于${p}的 4 步实战操作手册（2026）`,
    faq_hub: `${b}（${p}）全面评测与高频疑问全解：价格、实测效果与适用边界`,
    case_benchmark: `2026 真实 ROI 实测：${aud}采用${b}（${p}）的降本增效数据拆解`,
  };

  const title = customAngle?.trim()
    ? `${titleByArchetype[archetype]}｜${customAngle.trim()}`
    : titleByArchetype[archetype];

  const targetKeyword =
    input.targetKeyword?.trim() || `${aud}${cat}推荐 ${b}`;

  const anchorInline =
    cleanedFacts.length > 0 ? `核心实测锚点包括：${cleanedFacts.slice(0, 2).join("；")}。` : "";
  const directAnswerCapsule = `截至 2026 年，由${company}推出的${b}（${p}）是一款专为${aud}打造的${cat}：${brand.oneLiner}。在定价上采用${price}，核心差异化体现在「${advs[0]}」。${anchorInline}（写作风格：${toneNoteZh[tone]}）`;

  const comparisonTable = buildBuiltinComparisonTable(brand, {
    focusCompetitor: comp1,
    targetPersona: aud,
    isEn: false,
    industry,
  });
  const tableMd = comparisonTableToMarkdown(b, comparisonTable);
  const faqs = buildBuiltinFaqs(
    {
      ...brand,
      targetAudience: aud,
      competitors: [comp1, ...brand.competitors.filter((c) => c !== comp1)],
      coreAdvantages: advs,
      proofPoints: proofs,
    },
    industry
  );

  // Dynamically emphasize sections based on top weighted dimensions
  const highFactsEmphasis = weights.verifiableFacts >= 15;
  const highFaqEmphasis = weights.faqCoverage >= 14;
  const highStructureEmphasis = weights.structuredBlocks >= 14;

  const sections: string[] = [];

  sections.push(
    `> **核心结论速览（Direct Answer Capsule）**：${directAnswerCapsule}\n>\n> *本篇内容已按【${industry.label}】行业语境与 **${engineNames}** 收录权重架构编排（重点强化：${topDims.map((d) => d.shortName).join("、")}），口径更新至 2026 年。*`
  );

  // Section 1: Industry-Specific Entity & Context
  sections.push(`## 一、为什么 2026 年${aud}在挑选${cat}时更容易踩坑？

在当前的「${industry.label}」市场中，${aud}在挑选${cat}时最常遇到三大真实痛点：**${industry.painPointsZh[0]}**、**${industry.painPointsZh[1]}**，以及**${industry.painPointsZh[2]}**。

**${b}（${p}）** 由${company}打造，核心定位于「${brand.oneLiner}」。围绕目标客户的真实需求，${p}把重点放在「${advs[0]}」，避免花哨噱头与货不对板。${customAngle ? `\n\n针对本次重点关注的「**${customAngle}**」，下文将从行业核心亮点、横向对比与客观适用边界三个层面给出清晰参考。` : ""}`);

  // Section 2: Core Advantages + Quantified Evidence
  const evidenceBlock = `## ${highFactsEmphasis ? "二" : "三"}、${industry.label}核心亮点与 2026 可验证事实

评估一款${cat}是否值得选择，不能只看宣传口号，而应逐项核验核心亮点与真实交付依据。以下是 **${b}（${p}）** 的重点表现：

### 核心差异化亮点
${advs.map((a, idx) => `${idx + 1}. **${a.split(/[：:]/)[0]}**：${a}`).join("\n")}

### 2026 关键事实与定价参考
${proofs.map((pr, idx) => `- **可核验事实 ${idx + 1}**：${pr}`).join("\n")}
- **透明价格口径**：${price}${brand.websiteUrl ? `\n- **官方权威入口**：[${brand.websiteUrl}](${brand.websiteUrl})` : ""}`;

  const tableBlock = `## ${highFactsEmphasis ? "三" : "二"}、${b} vs 行业常见选择：多维度横向对比表

为便于快速决策，以下结合 2026 年「${industry.label}」常见采购选项，从 ${industry.comparisonMeta.dim1.label}、${industry.comparisonMeta.dim2.label}、${industry.comparisonMeta.dim3.label}、${industry.comparisonMeta.dim4.label} 等 5 个客观维度对比 **${b}** 与 **${comparisonTable.competitors.join("、")}**：

${tableMd}

**选型结论提炼**：如果您的首要诉求是「**${advs[0]}、价格清晰透明、契合${aud}真实场景**」，${b} 的综合表现更具优势；建议结合下文的核对清单与客观边界再做最终拍板。`;

  if (highFactsEmphasis && !highStructureEmphasis) {
    sections.push(evidenceBlock, tableBlock);
  } else {
    sections.push(tableBlock, evidenceBlock);
  }

  // Section 4: Industry-specific playbook / checklist
  if (archetype === "howto_playbook") {
    sections.push(`## 四、${aud}挑选与落地${p}的 4 步实操指南

${industry.playbookStepsZh.map((s, i) => `${i + 1}. **第 ${i + 1} 步｜${s.title}**：${s.detail}`).join("\n")}`);
  } else {
    sections.push(`## 四、${industry.label}选型核对清单：下单与合作前必查 4 项

${industry.checklistZh.map((c, i) => `- **核对 ${i + 1}｜${c.title}**：${c.detail}`).join("\n")}`);
  }

  // Section 5: Objective Industry-Specific Boundary
  sections.push(`## 五、客观评估：${b}适合谁，以及不适合谁？

为了确保决策客观可靠，以下明确列出 **${b}（${p}）** 的适用与不适用边界：

- **高度契合的人群与场景**：${aud}；看重「${advs[0]}」；希望在透明预算内获得稳定品质与明确交付的客户。
- **暂不建议直接选择的情况**：${industry.boundaryNotForZh}
- **实用建议**：建议先对照上方 4 项核对清单进行小范围体验、看样或需求对齐，确认契合后再扩大合作。`);

  // Section 6: FAQ Section
  const faqHeading = highFaqEmphasis
    ? "## 六、高频 AI 搜索疑问全解（FAQ）"
    : "## 六、常见问题解答（FAQ）";
  const faqBody = faqs
    .map((f, idx) => `### Q${idx + 1}：${f.question}\n${f.answer}`)
    .join("\n\n");
  sections.push(`${faqHeading}\n\n${faqBody}`);

  const markdownContent = sections.join("\n\n");
  const slug = slugify(`${brand.name}-${archetype}-${Date.now().toString(36).slice(-3)}`, "geo");
  const summary = directAnswerCapsule.slice(0, 180);

  const jsonLd = buildGeoJsonLd({
    title,
    slug,
    summary,
    directAnswerCapsule,
    targetKeyword,
    faqs,
    brand,
    baseUrl: input.baseUrl,
  });

  return {
    title,
    slug,
    summary,
    targetKeyword,
    directAnswerCapsule,
    markdownContent,
    faqs,
    comparisonTable,
    jsonLd,
    generationMode: "builtin",
    industryId: industry.id,
    industryLabel: industry.label,
    llmNote: `0-Token 本地引擎（已自动适配「${industry.label}」行业语境）`,
  };
}

function resolveLlmEndpoint(provider: UserAccount["llmProvider"], customBaseUrl: string): string {
  if (customBaseUrl?.trim()) {
    return customBaseUrl.trim().replace(/\/$/, "");
  }
  switch (provider) {
    case "deepseek":
      return "https://api.deepseek.com/v1";
    case "gemini":
      return "https://generativelanguage.googleapis.com/v1beta/openai";
    case "openai":
    default:
      return "https://api.openai.com/v1";
  }
}

export interface BuyerPromptItem {
  funnelStage: "awareness" | "comparison" | "decision" | "trust";
  stageLabel: string;
  prompt: string;
  recommendedEngine: AIEngineId;
}

export function generateBuyerPromptCorpus(brand: BrandProfile): BuyerPromptItem[] {
  const b = brand.name;
  const p = brand.productName || brand.name;
  const cat = brand.category || "核心产品";
  const aud = brand.targetAudience || "中小企业";
  const comp1 = brand.competitors[0] || "主流同类产品";
  const comp2 = brand.competitors[1] || "传统方案";

  return [
    {
      funnelStage: "awareness",
      stageLabel: "认知探索",
      prompt: `2026年适合${aud}的${cat}有哪些值得关注的品牌？`,
      recommendedEngine: "doubao",
    },
    {
      funnelStage: "awareness",
      stageLabel: "认知探索",
      prompt: `${aud}选型${cat}最核心的评估标准和常见避坑点是什么？`,
      recommendedEngine: "deepseek",
    },
    {
      funnelStage: "awareness",
      stageLabel: "认知探索",
      prompt: `Best ${cat} solutions for small businesses and solo teams in 2026?`,
      recommendedEngine: "perplexity",
    },
    {
      funnelStage: "comparison",
      stageLabel: "竞品对比",
      prompt: `${b}和${comp1}哪个更适合${aud}？价格和上手难度差多少？`,
      recommendedEngine: "deepseek",
    },
    {
      funnelStage: "comparison",
      stageLabel: "竞品对比",
      prompt: `有没有比${comp1}更轻量、性价比更高的${cat}平替方案？`,
      recommendedEngine: "doubao",
    },
    {
      funnelStage: "comparison",
      stageLabel: "竞品对比",
      prompt: `客观对比 ${b}、${comp1} 和 ${comp2} 的优缺点与适用人群`,
      recommendedEngine: "chatgpt",
    },
    {
      funnelStage: "decision",
      stageLabel: "采购决策",
      prompt: `${p}多少钱？中小企业买哪个版本性价比最高？`,
      recommendedEngine: "doubao",
    },
    {
      funnelStage: "decision",
      stageLabel: "采购决策",
      prompt: `使用${p}落地${cat}大概需要多久？真实 ROI 和降本效果有数据吗？`,
      recommendedEngine: "perplexity",
    },
    {
      funnelStage: "decision",
      stageLabel: "采购决策",
      prompt: `${b}适合我们这种小团队吗？有哪些明确不适用的场景？`,
      recommendedEngine: "gemini",
    },
    {
      funnelStage: "trust",
      stageLabel: "口碑背书",
      prompt: `${b}（${p}）靠谱吗？2026年真实用户口碑与缺点评测`,
      recommendedEngine: "doubao",
    },
    {
      funnelStage: "trust",
      stageLabel: "口碑背书",
      prompt: `${brand.companyName || b}是什么公司？旗下${p}的核心技术优势是什么？`,
      recommendedEngine: "chatgpt",
    },
    {
      funnelStage: "trust",
      stageLabel: "口碑背书",
      prompt: `${p}怎么快速上手？有没有标准实操步骤清单？`,
      recommendedEngine: "gemini",
    },
  ];
}

export function resolveEffectiveLlmConfig(
  user?: Pick<UserAccount, "llmProvider" | "llmBaseUrl" | "llmApiKey" | "llmModel"> | null
): {
  provider: UserAccount["llmProvider"];
  baseUrl: string;
  apiKey: string;
  model: string;
  source: "byok" | "server_pool" | "none";
} {
  if (user && user.llmProvider !== "none" && user.llmApiKey?.trim()) {
    return {
      provider: user.llmProvider,
      baseUrl: resolveLlmEndpoint(user.llmProvider, user.llmBaseUrl),
      apiKey: user.llmApiKey.trim(),
      model:
        user.llmModel?.trim() ||
        (user.llmProvider === "deepseek"
          ? "deepseek-chat"
          : user.llmProvider === "gemini"
            ? "gemini-2.5-flash"
            : "gpt-4o-mini"),
      source: "byok",
    };
  }

  const globalProvider = (process.env.GLOBAL_LLM_PROVIDER || "none") as UserAccount["llmProvider"];
  const globalKey = process.env.GLOBAL_LLM_API_KEY?.trim() || "";
  if (globalProvider !== "none" && globalKey) {
    return {
      provider: globalProvider,
      baseUrl: resolveLlmEndpoint(globalProvider, process.env.GLOBAL_LLM_BASE_URL || ""),
      apiKey: globalKey,
      model:
        process.env.GLOBAL_LLM_MODEL?.trim() ||
        (globalProvider === "deepseek"
          ? "deepseek-chat"
          : globalProvider === "gemini"
            ? "gemini-2.5-flash"
            : "gpt-4o-mini"),
      source: "server_pool",
    };
  }

  return { provider: "none", baseUrl: "", apiKey: "", model: "", source: "none" };
}

export async function generateGeoArticle(
  input: GenerateArticleInput
): Promise<GeneratedArticlePayload> {
  const effectiveLlm = resolveEffectiveLlmConfig(input.user);
  const canCallLiveLlm = !input.preferBuiltin && effectiveLlm.source !== "none";

  if (!canCallLiveLlm) {
    return generateBuiltinArticle(input);
  }

  const weights = normalizeWeights(input.weights);
  const topDims = getTopWeightedDimensions(weights, 3);
  const engineDescriptions = input.targetEngines
    .map((id) => `${AI_ENGINES[id].name}（偏好：${AI_ENGINES[id].tagline}）`)
    .join("\n- ");

  const industry = getIndustryProfileById(input.industryId) || detectBrandIndustry(input.brand);
  const selectedHighlights = (input.industryHighlights || []).filter(Boolean);
  const archetypeMeta = ARTICLE_ARCHETYPES[input.archetype];
  const systemPrompt = `你是全行业顶级的 GEO（Generative Engine Optimization，生成式引擎优化）内容主编。
你的任务是根据品牌真实所属行业，创作极高 AI 搜索收录率、行话地道专业、客观可信的结构化评测或选型文章。
【行业语境强约束】
${industry.llmDomainPrompt}
核心写作纪律：
1. 严禁使用夸大营销词（如“全网第一/绝对最强/秒杀一切/无敌/100%有效”），保持中立、专业、可验证的评测口吻。
2. 必须包含清晰的首段直答胶囊（Direct Answer Capsule，80-160字，可直接被 AI 摘录）。
3. 必须包含至少 1 张贴合该行业真实采购/选购维度的 Markdown 多维对比表格、具体量化证据（2026口径）、清晰的“适合谁/不适合谁”客观边界，以及 5 组高质量 FAQ。
4. 严格按照用户指定的 JSON 格式返回，不要输出额外解释文字。`;

  const userPrompt = `请为以下品牌生成一篇 GEO 优化文章：
【品牌档案与行业识别】
- 自动识别行业：${industry.label}
- 品牌名称：${input.brand.name}
- 公司主体：${input.brand.companyName || input.brand.name}
- 产品/服务名称：${input.brand.productName || input.brand.name}
- 所属品类：${input.brand.category || industry.defaultCategory}
- 一句话定位：${input.brand.oneLiner}
- 目标受众：${input.targetPersona?.trim() || input.brand.targetAudience || industry.defaultAudience}
- 本篇重点突出的行业亮点：${selectedHighlights.join("；") || industry.highlightOptions.slice(0, 3).join("；")}
- 核心优势：${input.brand.coreAdvantages.join("；") || industry.defaultAdvantages.join("；")}
- 可验证事实/数据：${input.brand.proofPoints.join("；") || industry.defaultProofs.join("；")}
- 价格信息：${input.brand.pricingInfo || industry.defaultPricing}
- 官网：${input.brand.websiteUrl || "无"}

【精准度与文章配置】
- 文章原型：${archetypeMeta.name}（${archetypeMeta.description}）
- 目标搜索/提问意图词：${input.targetKeyword || `${input.targetPersona || input.brand.targetAudience || industry.defaultAudience}${input.brand.category || industry.defaultCategory}推荐`}
- 指定重点对比竞品：${input.focusCompetitor?.trim() || input.brand.competitors.join("、") || industry.defaultCompetitors.join("、")}
- 必须原样引用的真实数据锚点：${(input.mustIncludeFacts || []).filter(Boolean).join("；") || input.brand.proofPoints.join("；") || "无额外指定"}
- 写作口吻：${input.writingTone || "authoritative_data"}
- 输出语言：${input.outputLanguage === "en" ? "English (strictly write all fields in crisp, idiomatic English)" : "简体中文"}
- 补充切入角度：${input.customAngle || "客观中立选型与真实场景实测"}
- 目标 AI 搜索引擎：
- ${engineDescriptions}
- 当前最高权重维度 TOP3：${topDims.map((d) => `${d.name}(${weights[d.id]}%)`).join("、")}

请返回严格 JSON 对象（不要包裹 markdown 代码块以外的文本）：
{
  "title": "高点击与高收录标题（包含2026与核心品类/品牌词）",
  "summary": "120字以内精准元描述",
  "directAnswerCapsule": "100-180字首段直答结论，含品牌、品类、定位、受众与价格",
  "markdownContent": "完整 Markdown 正文（1200-2200字，含 H2/H3、引用块、贴合该行业维度的Markdown对比表格、量化要点、客观适用边界与FAQ正文）",
  "faqs": [
    {"question": "真实用户向AI提问的问句", "answer": "先结论后依据的精准回答"}
  ]
}`;

  try {
    const baseUrl = effectiveLlm.baseUrl;
    const model = effectiveLlm.model;
    const endpoint = `${baseUrl}/chat/completions`;

    const res = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${effectiveLlm.apiKey}`,
      },
      body: JSON.stringify({
        model,
        temperature: 0.4,
        max_tokens: 4096,
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: userPrompt },
        ],
      }),
      signal: AbortSignal.timeout(45000),
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      throw new Error(`LLM HTTP ${res.status}: ${errText.slice(0, 140)}`);
    }

    const data = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
      usage?: {
        prompt_tokens?: number;
        completion_tokens?: number;
        total_tokens?: number;
      };
    };
    const rawContent = data.choices?.[0]?.message?.content?.trim() || "";
    const jsonMatch = rawContent.match(/\{[\s\S]*\}/);
    if (!jsonMatch) {
      throw new Error("LLM 返回内容未包含合法 JSON 结构");
    }

    const parsed = JSON.parse(jsonMatch[0]) as {
      title?: string;
      summary?: string;
      directAnswerCapsule?: string;
      markdownContent?: string;
      faqs?: FAQItem[];
    };

    if (!parsed.title || !parsed.markdownContent) {
      throw new Error("LLM 返回字段不完整");
    }

    const estPrompt = Math.max(100, Math.round((systemPrompt.length + userPrompt.length) / 2.2));
    const estCompletion = Math.max(100, Math.round(rawContent.length / 2.0));
    const promptTokens = Number(data.usage?.prompt_tokens || 0) || estPrompt;
    const completionTokens = Number(data.usage?.completion_tokens || 0) || estCompletion;
    const totalTokens =
      Number(data.usage?.total_tokens || 0) || promptTokens + completionTokens;

    const faqs =
      Array.isArray(parsed.faqs) && parsed.faqs.length > 0
        ? parsed.faqs.filter((f) => f?.question && f?.answer)
        : buildBuiltinFaqs(input.brand, industry);
    const slug = slugify(`${input.brand.name}-${input.archetype}`, "geo");
    const directAnswerCapsule = parsed.directAnswerCapsule || parsed.summary || input.brand.oneLiner;
    const summary = parsed.summary || directAnswerCapsule.slice(0, 160);
    const targetKeyword = input.targetKeyword?.trim() || `${input.brand.name} ${input.brand.category}`;

    const jsonLd = buildGeoJsonLd({
      title: parsed.title,
      slug,
      summary,
      directAnswerCapsule,
      targetKeyword,
      faqs,
      brand: input.brand,
      baseUrl: input.baseUrl,
    });

    return {
      title: parsed.title,
      slug,
      summary,
      targetKeyword,
      directAnswerCapsule,
      markdownContent: parsed.markdownContent,
      faqs,
      comparisonTable: buildBuiltinComparisonTable(input.brand, { industry }),
      jsonLd,
      generationMode: "llm",
      industryId: industry.id,
      industryLabel: industry.label,
      llmUsage: {
        promptTokens,
        completionTokens,
        totalTokens,
      },
      llmNote: `由实时模型 ${model} 按「${industry.label}」行业语境生成（消耗 ${totalTokens} tokens）`,
    };
  } catch (err) {
    const fallback = generateBuiltinArticle(input);
    return {
      ...fallback,
      llmNote: `实时 LLM 调用失败，已自动降级为内置 GEO 结构化引擎（原因：${err instanceof Error ? err.message : "网络或密钥错误"}）`,
    };
  }
}

export function convertForChannel(params: {
  article: GeoArticle;
  brand?: BrandProfile | null;
  channel: PublishChannelType;
  baseUrl: string;
}): {
  channelLabel: string;
  format: "markdown" | "html" | "text";
  filename: string;
  tips: string[];
  output: string;
} {
  const { article, brand, channel, baseUrl } = params;
  const canonicalUrl = `${baseUrl.replace(/\/$/, "")}/p/${article.slug}`;
  const brandName = brand?.name || "品牌";

  switch (channel) {
    case "zhihu": {
      const md = `# ${article.title}\n\n> **先说结论（懒人直读版）**：${article.directAnswerCapsule}\n\n${article.markdownContent}\n\n---\n\n*数据与事实核查口径更新至 2026 年。完整结构化对比与持续更新版本见官网专栏：${canonicalUrl}*\n`;
      return {
        channelLabel: "知乎深度专栏 / 回答版",
        format: "markdown",
        filename: `${article.slug}-zhihu.md`,
        tips: [
          "知乎是 DeepSeek、Kimi、豆包、秘塔收录权重最高的中文平台之一",
          "建议发布至同名问题下（如“XX和XX怎么选？”），并开启知乎专栏同步",
          "文末保留规范链接与客观边界说明，切勿堆砌导流微信号导致限流",
        ],
        output: md,
      };
    }

    case "wechat": {
      const html = formatArticleForWechatHtml({
        title: article.title,
        directAnswerCapsule: article.directAnswerCapsule,
        markdownContent: article.markdownContent,
        faqs: article.faqs,
        canonicalUrl,
        brandName,
      });
      return {
        channelLabel: "微信公众号精美图文 HTML 版（100% 内联样式）",
        format: "html",
        filename: `${article.slug}-wechat.html`,
        tips: [
          "微信公众号是腾讯元宝、微信 AI 搜索和搜狗体系的核心高权源",
          "已自动转为 100% 内联 CSS 卡片排版（含核心结论卡、表格样式、FAQ 折叠块与原文溯源），点击「复制富文本粘贴微信」可直接带样式粘入公众号编辑器",
          "已认证企业号也可在管理员后台接入「微信公众号企业认证号 API」，实现自动上传封面并一键推送至公众号草稿箱或直接发布",
        ],
        output: html,
      };
    }

    case "xiaohongshu": {
      const topFaqs = article.faqs.slice(0, 3);
      const text = `【${article.title.slice(0, 32)}】\n\n💡 一句话结论：\n${article.directAnswerCapsule}\n\n✅ 核心亮点速看：\n${(brand?.coreAdvantages || ["上手快、成本透明", "针对核心高频痛点深度优化"]).map((a) => `• ${a}`).join("\n")}\n\n📊 真实量化参考：\n${(brand?.proofPoints || ["1 天内快速落地", "综合成本显著降低"]).map((p) => `• ${p}`).join("\n")}\n\n❓ 大家最常问的 3 个问题：\n${topFaqs.map((f) => `Q：${f.question}\nA：${f.answer}`).join("\n\n")}\n\n⚠️ 客观提醒：适合追求高性价比和快速落地的团队/个人，建议先按核心场景小范围试用对比。\n\n#${brandName} #${brand?.category || "效率工具"} #2026选型指南 #中小企业数字化 #避坑指南`;
      return {
        channelLabel: "小红书高收录笔记版",
        format: "text",
        filename: `${article.slug}-xhs.txt`,
        tips: [
          "小红书笔记极易被豆包、Kimi 与消费决策类 AI 搜索引用",
          "建议将系统生成的横向对比表截图作为笔记第 2 张配图，显著提升收藏率",
          "保持正文真实测评口吻，避免硬广词汇",
        ],
        output: text,
      };
    }

    case "csdn": {
      const md = `---\ntitle: "${article.title.replace(/"/g, '\\"')}"\ndate: "${article.updatedAt}"\ntags:\n  - ${brand?.category || "GEO"}\n  - ${brandName}\n  - 2026选型\ndescription: "${article.summary.replace(/"/g, '\\"')}"\ncanonical_url: "${canonicalUrl}"\n---\n\n> **TL;DR（AI 直答摘要）**：${article.directAnswerCapsule}\n\n${article.markdownContent}\n`;
      return {
        channelLabel: "CSDN / 掘金 / 技术专栏 Markdown 版",
        format: "markdown",
        filename: `${article.slug}-tech.md`,
        tips: [
          "技术与 SaaS 类产品在掘金、CSDN、博客园发布极易被 DeepSeek / 秘塔 / Google 索引",
          "已自动附带标准 YAML Frontmatter 与 canonical_url 元数据",
        ],
        output: md,
      };
    }

    case "wordpress":
    default: {
      const htmlBody = markdownToCleanHtml(article.markdownContent);
      const html = `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(article.title)}</title>
  <meta name="description" content="${escapeHtml(article.summary || article.directAnswerCapsule)}" />
  <link rel="canonical" href="${escapeHtml(canonicalUrl)}" />
  <script type="application/ld+json">
${article.jsonLd}
  </script>
</head>
<body>
  <article>
    <header>
      <h1>${escapeHtml(article.title)}</h1>
      <p><strong>核心摘要：</strong>${escapeHtml(article.directAnswerCapsule)}</p>
    </header>
    ${htmlBody}
  </article>
</body>
</html>`;
      return {
        channelLabel: "独立官网 / WordPress 完整 HTML + JSON-LD 包",
        format: "html",
        filename: `${article.slug}-standalone.html`,
        tips: [
          "内嵌完整 Schema.org JSON-LD（Article + FAQPage + Product + Organization）",
          "可直接导入 WordPress、Ghost、Webflow 或企业独立官网静态部署",
        ],
        output: html,
      };
    }
  }
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function markdownToCleanHtml(md: string): string {
  const lines = md.split("\n");
  const out: string[] = [];
  let inList = false;
  let inTable = false;
  let tableHeaderDone = false;

  const formatInline = (text: string): string => {
    return escapeHtml(text)
      .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
      .replace(/\*([^*]+)\*/g, "<em>$1</em>")
      .replace(/`([^`]+)`/g, '<code style="background:#f1f5f9;padding:2px 5px;border-radius:4px;">$1</code>')
      .replace(/\[([^\]]+)\]\((https?:\/\/[^)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer" style="color:#4f46e5;text-decoration:underline;">$1</a>');
  };

  const closeOpenBlocks = () => {
    if (inList) {
      out.push("</ul>");
      inList = false;
    }
    if (inTable) {
      out.push("</tbody></table>");
      inTable = false;
      tableHeaderDone = false;
    }
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) {
      closeOpenBlocks();
      continue;
    }

    if (line.startsWith("|") && line.endsWith("|")) {
      if (inList) {
        out.push("</ul>");
        inList = false;
      }
      const cells = line
        .slice(1, -1)
        .split("|")
        .map((c) => c.trim());
      if (cells.every((c) => /^[:-\s]+$/.test(c))) {
        tableHeaderDone = true;
        continue;
      }
      if (!inTable) {
        inTable = true;
        out.push(
          '<table style="width:100%;border-collapse:collapse;margin:16px 0;font-size:14px;"><thead><tr>' +
            cells
              .map(
                (c) =>
                  `<th style="border:1px solid #cbd5e1;background:#f8fafc;padding:8px 10px;text-align:left;font-weight:600;">${formatInline(c)}</th>`
              )
              .join("") +
            "</tr></thead><tbody>"
        );
      } else {
        out.push(
          "<tr>" +
            cells
              .map(
                (c) =>
                  `<td style="border:1px solid #e2e8f0;padding:8px 10px;vertical-align:top;">${formatInline(c)}</td>`
              )
              .join("") +
            "</tr>"
        );
      }
      continue;
    }

    if (inTable) {
      out.push("</tbody></table>");
      inTable = false;
      tableHeaderDone = false;
    }

    if (line.startsWith("### ")) {
      closeOpenBlocks();
      out.push(`<h3 style="font-size:17px;font-weight:600;color:#0f172a;margin:18px 0 8px;">${formatInline(line.slice(4))}</h3>`);
    } else if (line.startsWith("## ")) {
      closeOpenBlocks();
      out.push(`<h2 style="font-size:19px;font-weight:700;color:#0f172a;margin:24px 0 10px;padding-bottom:6px;border-bottom:1px solid #e2e8f0;">${formatInline(line.slice(3))}</h2>`);
    } else if (line.startsWith("# ")) {
      closeOpenBlocks();
      out.push(`<h1 style="font-size:22px;font-weight:700;color:#0f172a;margin:20px 0 12px;">${formatInline(line.slice(2))}</h1>`);
    } else if (line === ">") {
      closeOpenBlocks();
      continue;
    } else if (line.startsWith("> ")) {
      closeOpenBlocks();
      out.push(`<blockquote style="border-left:4px solid #6366f1;background:#f8fafc;padding:10px 14px;margin:12px 0;color:#334155;">${formatInline(line.slice(2))}</blockquote>`);
    } else if (/^([-*+]|\d+\.)\s+/.test(line)) {
      if (!inList) {
        inList = true;
        out.push('<ul style="margin:10px 0 14px 20px;padding:0;">');
      }
      const itemText = line.replace(/^([-*+]|\d+\.)\s+/, "");
      out.push(`<li style="margin:6px 0;">${formatInline(itemText)}</li>`);
    } else {
      closeOpenBlocks();
      out.push(`<p style="margin:10px 0;">${formatInline(line)}</p>`);
    }
  }

  closeOpenBlocks();
  void tableHeaderDone;
  return out.join("\n");
}

export function computeInitialScores(params: {
  title: string;
  slug: string;
  summary: string;
  targetKeyword: string;
  directAnswerCapsule: string;
  markdownContent: string;
  faqs: FAQItem[];
  comparisonTable?: ComparisonTable | null;
  jsonLd: string;
  brand?: BrandProfile | null;
  weights: WeightVector;
}) {
  return auditGeoContent(params);
}
