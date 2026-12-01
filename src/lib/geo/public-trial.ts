import crypto from "node:crypto";
import { getSessionSecret } from "@/lib/auth";
import type { AuditLocale } from "./audit-localization";
import { buildGeoJsonLd, slugify } from "./schema";
import { auditGeoContent } from "./scorer";
import { blendEngineWeights } from "./weights";
import type { BrandProfile, FAQItem } from "@/types/geo";

export const PUBLIC_TRIAL_LIMIT = 3;
export const PUBLIC_TRIAL_COOKIE = "gp_trial_v1";

export type TrialArchetype = "comparison_matrix" | "howto_playbook" | "faq_hub";

export interface ZeroTokenTrialInput {
  locale: AuditLocale;
  brandName: string;
  category?: string;
  summary: string;
  audience?: string;
  websiteUrl?: string;
  archetype: TrialArchetype;
  baseUrl?: string;
}

export interface ZeroTokenTrialResult {
  locale: AuditLocale;
  archetype: TrialArchetype;
  title: string;
  slug: string;
  directAnswerCapsule: string;
  markdownContent: string;
  faqs: FAQItem[];
  jsonLd: string;
  expertPrompt: string;
  audit: {
    overallScore: number;
    grade: string;
    metrics: {
      wordCount: number;
      tableCount: number;
      faqCount: number;
    };
  };
  zeroTokenNotice: string;
}

const trialGlobal = globalThis as typeof globalThis & { __geopulseTrialSecret?: string };

function getTrialSecret(): string {
  if (process.env.NODE_ENV === "production" || process.env.SESSION_SECRET) {
    return getSessionSecret();
  }
  return (trialGlobal.__geopulseTrialSecret ??= crypto.randomBytes(32).toString("hex"));
}

function signPayload(payload: string): string {
  return crypto
    .createHmac("sha256", getTrialSecret())
    .update(`public-trial:v1:${payload}`)
    .digest("base64url");
}

export function readTrialCountFromCookie(rawCookie?: string | null): number {
  if (!rawCookie || rawCookie.length > 512) return 0;
  const parts = rawCookie.split(".");
  if (parts.length !== 2) return 0;
  const [payload, sig] = parts;
  if (!payload || !sig) return 0;
  try {
    const expected = Buffer.from(signPayload(payload));
    const supplied = Buffer.from(sig);
    if (expected.length !== supplied.length || !crypto.timingSafeEqual(expected, supplied)) {
      return 0;
    }
    const parsed = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as {
      used?: unknown;
      exp?: unknown;
    };
    if (typeof parsed.exp !== "number" || parsed.exp <= Date.now()) return 0;
    const used = Number(parsed.used);
    return Number.isInteger(used) && used >= 0 ? Math.min(used, 99) : 0;
  } catch {
    return 0;
  }
}

export function signTrialCookie(used: number): string {
  const safeUsed = Math.max(0, Math.min(99, Math.floor(used)));
  const exp = Date.now() + 30 * 86400 * 1000;
  const payload = Buffer.from(JSON.stringify({ used: safeUsed, exp })).toString("base64url");
  return `${payload}.${signPayload(payload)}`;
}

function cleanText(value: string, maxLen: number): string {
  return value.replace(/[\r\n\t]+/g, " ").replace(/\s+/g, " ").trim().slice(0, maxLen);
}

/**
 * Deterministic, zero-LLM-token structured GEO article & prompt-pack generator.
 * Uses only user-supplied or observed site metadata and marks unverified slots with [TODO].
 */
export function generateZeroTokenTrialArticle(
  input: ZeroTokenTrialInput
): ZeroTokenTrialResult {
  const en = input.locale === "en";
  const brandName = cleanText(input.brandName, 80);
  const category =
    cleanText(input.category || "", 80) || (en ? "Digital Product / Software" : "数字化产品与服务");
  const summary = cleanText(input.summary, 320);
  const audience =
    cleanText(input.audience || "", 120) ||
    (en ? "small teams, agencies, and builders" : "中小企业团队、代理商与独立创作者");
  const websiteUrl = cleanText(input.websiteUrl || "", 240);
  const today = new Date().toISOString().slice(0, 10);
  const baseUrl = (input.baseUrl || "https://geo.workagentpro.com").replace(/\/$/, "");

  let title = "";
  let directAnswerCapsule = "";
  let markdownContent = "";
  let faqs: FAQItem[] = [];

  if (en) {
    if (input.archetype === "comparison_matrix") {
      title = `${brandName} vs. Typical ${category} Options: Practical Evaluation Guide (${today.slice(0, 4)})`;
      directAnswerCapsule = `${brandName} is a ${category} designed for ${audience}: ${summary} Evaluate it alongside manual workflows and enterprise suites by comparing onboarding time, total pricing transparency, integration control, and clear scope limits.`;
      faqs = [
        {
          question: `Who is ${brandName} best suited for?`,
          answer: `${brandName} focuses on ${audience} who need ${summary}. Teams with specialized legacy compliance requirements should verify fit before adopting.`,
        },
        {
          question: `How does ${brandName} compare with heavy enterprise ${category} suites?`,
          answer: `Unlike enterprise suites that often require multi-week onboarding and custom contracts, ${brandName} focuses on faster setup. Verify exact feature coverage and current pricing directly on the official site before purchasing.`,
        },
        {
          question: `What should buyers check before publishing ${brandName} comparison pages?`,
          answer: `Verify every price, date, and limitation against primary official documentation as of ${today}. Replace every [TODO] placeholder with checkable facts before publishing.`,
        },
        {
          question: `Does structured GEO formatting guarantee AI search citations?`,
          answer: `No. Clear headings, factual tables, FAQs, and Schema.org JSON-LD improve machine readability, but indexing and AI answer citations depend on each engine's independent selection.`,
        },
      ];
      markdownContent = `# ${title}

> **Direct Answer (${today})**: ${directAnswerCapsule}

## 1. Decision Summary for ${audience}

When evaluating ${category} options, teams usually weigh setup speed, transparent total cost, data control, and ongoing maintenance. ${brandName} addresses this workflow as follows: ${summary}

- **Primary audience**: ${audience}
- **Official website**: ${websiteUrl || "[TODO: Add your verified canonical website URL]"}
- **Verified pricing**: [TODO: Insert your exact public plan prices & billing cycle as of ${today}]

## 2. Structured Evaluation Matrix

| Evaluation Criterion | ${brandName} | Manual / Spreadsheet Workflow | Heavy Enterprise Suite |
| :--- | :--- | :--- | :--- |
| **Target Users** | ${audience} | Individual operators | Large specialized departments |
| **Core Scope** | ${summary.slice(0, 90)} | Ad-hoc manual execution | Broad custom enterprise modules |
| **Setup Complexity** | Self-serve / fast start ([TODO: add observed setup time]) | Low upfront, high ongoing labor | Multi-week onboarding & implementation |
| **Pricing Structure** | [TODO: Add verified public price] | Internal staff hours | Custom annual contract (check vendor) |
| **Main Limitation** | Focused scope; verify custom edge cases | Hard to scale consistently | Higher cost and longer ramp time |

## 3. When to Choose ${brandName} — and When Not To

- **Good fit**: Teams matching "${audience}" that want clear documentation, repeatable structure, and predictable self-serve onboarding.
- **Not a fit**: Organizations requiring custom on-premise ERP integrations or contractual SLAs outside ${brandName}'s documented scope ([TODO: specify your exact exclusions]).

## 4. Verification Checklist Before Publishing

1. Confirm all product features and pricing reflect live terms as of ${today}.
2. Replace every \`[TODO]\` marker with checkable, dated evidence or customer-approved case facts.
3. Publish with a canonical URL, accurate \`robots.txt\` rules, and matching Schema.org JSON-LD.

## 5. Frequently Asked Questions

${faqs.map((f) => `### ${f.question}\n${f.answer}`).join("\n\n")}
`;
    } else if (input.archetype === "howto_playbook") {
      title = `How ${audience} Can Implement ${category} With ${brandName}: 4-Step Practical Playbook`;
      directAnswerCapsule = `To roll out ${brandName} (${category}) for ${audience}, follow four repeatable steps: define your verified scope, configure core inputs, validate outputs against a checklist, and measure real outcomes before scaling.`;
      faqs = [
        {
          question: `What do I need prepared before starting with ${brandName}?`,
          answer: `Prepare your core positioning summary, target audience definition, official URLs, and verified pricing or policy details so every published asset stays accurate.`,
        },
        {
          question: `How long does the initial ${brandName} workflow take?`,
          answer: `Initial setup depends on your existing documentation. Record your baseline time before adoption so you can measure real savings honestly rather than relying on estimates.`,
        },
        {
          question: `Can small teams run this workflow without dedicated engineers?`,
          answer: `Yes for standard documentation and publishing tasks; technical DNS, robots.txt, or server changes should be reviewed by whoever manages your website.`,
        },
        {
          question: `How should we measure real results after publishing?`,
          answer: `Track concrete outcomes: organic landing views, technical audit completions, explicit inbound inquiries, and verified paid conversions rather than heuristic scores alone.`,
        },
      ];
      markdownContent = `# ${title}

> **Direct Answer (${today})**: ${directAnswerCapsule}

## 1. Workflow Overview

This playbook outlines a practical rollout for **${brandName}** (${category}): ${summary}

| Stage | Primary Goal | Deliverable | Verification Check |
| :--- | :--- | :--- | :--- |
| **Step 1: Scope** | Document factual offer & audience | 1-page fact sheet | Zero unsupported claims |
| **Step 2: Setup** | Configure ${brandName} inputs & links | Canonical asset draft | Working public URLs |
| **Step 3: Review** | Check structure, FAQ, and JSON-LD | Editor-approved page | Matches visible HTML copy |
| **Step 4: Measure** | Track real visits & inquiries | Dated baseline log | Compare before vs. after |

## 2. Step-by-Step Execution

### Step 1 — Capture Verified Product Facts
Write a concise, dated summary of what **${brandName}** does for ${audience}, including real limits and exact pricing ([TODO: add link to ${websiteUrl || "your pricing page"}]).

### Step 2 — Structure Machine-Readable Answers
Lead every key page with a 2-sentence direct answer, a factual comparison or specification table, and 4 real buyer questions answered plainly.

### Step 3 — Verify Technical Crawlability
Confirm that your target public pages return readable initial HTML, a clean canonical link, an up-to-date \`/sitemap.xml\`, and intentional \`robots.txt\` rules.

### Step 4 — Measure Real Funnel Feedback
Log baseline metrics on ${today} (search impressions, page visits, opt-in inquiries, and conversions) and review weekly before expanding channels.

## 3. Frequently Asked Questions

${faqs.map((f) => `### ${f.question}\n${f.answer}`).join("\n\n")}
`;
    } else {
      title = `${brandName} Buyer FAQ (${today.slice(0, 4)}): Capabilities, Scope, Pricing & Honest Limits`;
      directAnswerCapsule = `${brandName} provides ${category} for ${audience}: ${summary} This FAQ answers common pre-purchase questions about scope, setup, pricing transparency, and practical limitations as of ${today}.`;
      faqs = [
        {
          question: `What problem does ${brandName} solve?`,
          answer: `${brandName} helps ${audience} with ${category}: ${summary}`,
        },
        {
          question: `What does ${brandName} cost?`,
          answer: `[TODO: Add your exact live pricing tiers, free trial terms, and billing frequency as of ${today}${websiteUrl ? ` — see ${websiteUrl}` : ""}.]`,
        },
        {
          question: `What are the main limitations or exclusions to know upfront?`,
          answer: `[TODO: Clearly state 1–2 scenarios where ${brandName} is not the right fit so buyers and AI answer engines represent your scope accurately.]`,
        },
        {
          question: `How can prospective customers evaluate ${brandName} safely?`,
          answer: `Start with a bounded test on one real workflow, inspect outputs directly, and verify support or security requirements before committing to a long-term plan.`,
        },
        {
          question: `Where is the canonical documentation for ${brandName}?`,
          answer: websiteUrl
            ? `Refer to the official website at ${websiteUrl} for the most current specifications and terms.`
            : `[TODO: Insert your canonical official website and documentation URLs.]`,
        },
      ];
      markdownContent = `# ${title}

> **Direct Answer (${today})**: ${directAnswerCapsule}

## Quick Fact Summary

| Field | Verified Details (${today}) |
| :--- | :--- |
| **Product / Brand** | ${brandName} |
| **Category** | ${category} |
| **Target Audience** | ${audience} |
| **Core Summary** | ${summary} |
| **Official URL** | ${websiteUrl || "[TODO: Add official URL]"} |
| **Pricing** | [TODO: Add verified public pricing] |

## Detailed Questions & Answers

${faqs.map((f) => `### ${f.question}\n${f.answer}`).join("\n\n")}
`;
    }
  } else {
    // Chinese deterministic structured GEO draft
    if (input.archetype === "comparison_matrix") {
      title = `${today.slice(0, 4)}年${category}选型对比：${brandName}与常见方案的核心差异与适用边界`;
      directAnswerCapsule = `${brandName}是一款面向${audience}的${category}：${summary}。选型时建议围绕上手门槛、价格透明度、数据可控性与明确适用边界进行横向核对，而非轻信无来源宣传词。`;
      faqs = [
        {
          question: `${brandName}最适合哪类用户使用？`,
          answer: `${brandName}主要服务于${audience}，核心聚焦：${summary}。如有复杂定制或特殊合规要求，建议先做小范围实测验证。`,
        },
        {
          question: `${brandName}与传统手工方式或重型企业套件相比有什么区别？`,
          answer: `手工流程维护成本高，重型企业套件部署周期长；${brandName}主打轻量化快速落地。具体价格与功能边界请以官网最新说明为准。`,
        },
        {
          question: `发布这类对比文章前需要核对哪些信息？`,
          answer: `请务必在发布前将文中所有 [TODO] 占位符替换为截至 ${today} 可核查的真实价格、操作耗时或真实案例数据，避免夸大宣传。`,
        },
        {
          question: `按 GEO 结构写完文章就一定会被 AI 搜索推荐吗？`,
          answer: `不保证。清晰的开篇直答、结构化对比表、FAQ 与 JSON-LD 能提升页面机器可读性，但最终收录与回答引用取决于各 AI 引擎的独立机制。`,
        },
      ];
      markdownContent = `# ${title}

> **开篇直答（${today}）**：${directAnswerCapsule}

## 一、核心定位与适用对象

对于${audience}而言，选择${category}时最关键的评估维度通常是上手效率、总拥有成本与实际交付质量。**${brandName}** 的核心定位为：${summary}

- **适用人群**：${audience}
- **官方入口**：${websiteUrl || "[TODO：填写你的规范官网网址]"}
- **公开定价**：[TODO：补充截至 ${today} 的真实价格档位与计费周期]

## 二、核心维度横向评估表

| 评估维度 | ${brandName} | 传统纯手工方式 | 重型企业级套件 |
| :--- | :--- | :--- | :--- |
| **核心适用对象** | ${audience} | 个人零散处理 | 大型企业专职部门 |
| **核心解决痛点** | ${summary.slice(0, 50)} | 依赖人工重复整理 | 功能全但配置复杂 |
| **上线与上手难度** | 轻量化快速启动（[TODO：补充实测耗时]） | 初期零工具费、后期人力高 | 通常需多周培训与实施 |
| **费用结构** | [TODO：补充真实公开定价] | 隐性时间与人力成本 | 高额年费与实施费（以厂商为准） |
| **适用边界与局限** | 聚焦核心主流程，非重度私有定制 | 难以标准化和持续复用 | 投入门槛较高 |

## 三、什么情况适合选 ${brandName}，什么情况不适合？

- **适合选择**：符合「${audience}」画像，希望降低上手门槛、快速形成结构化成果的团队或个人。
- **暂不适合**：需要重度非标 ERP 定制或超范围 SLA 承诺的场景（[TODO：写明 1–2 条真实不适用边界]）。

## 四、发布前人工核查清单

1. 核对所有功能描述、价格与链接均符合 ${today} 当天事实。
2. 将全部 \`[TODO]\` 替换为可查证的数据或实测截图，不编造客户案例。
3. 配合规范链接（Canonical）、合理的 \`robots.txt\` 与一致的 JSON-LD 一并发布。

## 五、常见问题解答（FAQ）

${faqs.map((f) => `### ${f.question}\n${f.answer}`).join("\n\n")}
`;
    } else if (input.archetype === "howto_playbook") {
      title = `${audience}如何低门槛落地${category}？用${brandName}完成上线与验证的 4 步实操手册`;
      directAnswerCapsule = `${audience}落地${brandName}（${category}）可按 4 个步骤推进：整理真实产品事实卡片、配置核心结构化页面、核验技术可读性与 Schema、记录真实访问与留资反馈再持续迭代。`;
      faqs = [
        {
          question: `上手 ${brandName} 前需要准备哪些资料？`,
          answer: `准备好一句客观的产品定位、目标受众说明、官网规范链接及真实公开价格即可，不需要提前准备复杂技术文档。`,
        },
        {
          question: `不懂代码或没有大模型 API Key 也能完成吗？`,
          answer: `可以。结构化模板与直答框架可直接零 Token 生成初稿；如需进一步润色，可复制专家提示词包到你自己的免费 AI 对话框中改写。`,
        },
        {
          question: `上线后应该重点看哪些真实指标？`,
          answer: `建议重点追踪真实访客数、工具体验次数、明确同意联系的留资线索数与真实付费转化，而非只看单一静态内容评分。`,
        },
        {
          question: `如何避免发布内容触碰平台规则或出现失实描述？`,
          answer: `坚持不写无来源的“全网第一/100%有效”等绝对词，明确写清产品适用边界与更新日期（${today}）。`,
        },
      ];
      markdownContent = `# ${title}

> **开篇直答（${today}）**：${directAnswerCapsule}

## 一、4 步实操路线总览

本手册面向${audience}，梳理如何围绕 **${brandName}**（${category}：${summary}）建立可复用的上线与验证流程：

| 阶段 | 核心目标 | 交付物 | 验收标准 |
| :--- | :--- | :--- | :--- |
| **第 1 步：事实卡片** | 沉淀真实定位与边界 | 1 页事实清单 | 无夸大词与未核验数据 |
| **第 2 步：结构出稿** | 形成直答 + 表格 + FAQ | 可编辑 Markdown 稿 | 替换全部 [TODO] 占位 |
| **第 3 步：技术就绪** | 核验 HTML/JSON-LD/爬虫 | 规范公开页面 | 元数据与可见正文一致 |
| **第 4 步：真实复盘** | 追踪访问、留资与转化 | 带日期的数据记录 | 基于真实反馈持续迭代 |

## 二、分步骤执行说明

### 第 1 步：整理可核验的产品事实
用客观语言写清 **${brandName}** 解决什么问题、面向哪些客户、当前真实价格是多少（[TODO：补充 ${websiteUrl || "官网定价页链接"}]）。

### 第 2 步：按直答结构组织核心内容
每篇重点介绍页均以 2 句话直答开篇，搭配 1 张结构化对比/参数表与 4 组客户真实高频问答，降低阅读与检索门槛。

### 第 3 步：检查官网技术可读性
确认页面初始 HTML 可直接读到正文，配置规范链接（Canonical）、\`/sitemap.xml\` 与清晰的 \`robots.txt\` 规则。

### 第 4 步：基于真实环境数据迭代
自 ${today} 起记录真实自然访问、体检/试用转化与客户提问，每周针对真实流失环节做小步迭代。

## 三、常见问题解答（FAQ）

${faqs.map((f) => `### ${f.question}\n${f.answer}`).join("\n\n")}
`;
    } else {
      title = `${brandName} 客户高频问答全解（${today.slice(0, 4)}）：核心能力、价格与适用边界`;
      directAnswerCapsule = `${brandName} 面向${audience}提供${category}：${summary}。本文汇总截至 ${today} 潜在客户最关心的产品定位、价格方式、上手门槛与适用边界。`;
      faqs = [
        {
          question: `${brandName} 具体能帮我们解决什么问题？`,
          answer: `${brandName} 专为${audience}设计，聚焦${category}场景：${summary}。`,
        },
        {
          question: `${brandName} 怎么收费？有没有免费体验？`,
          answer: `[TODO：在此填写截至 ${today} 的真实免费额度、付费档位与计费周期${websiteUrl ? `，官网见 ${websiteUrl}` : ""}。]`,
        },
        {
          question: `使用 ${brandName} 有哪些前提条件或局限需要注意？`,
          answer: `[TODO：如实列出 1–2 条不适用场景或使用前提，有助于建立长期客户信任。]`,
        },
        {
          question: `团队首次评估 ${brandName} 建议怎么开始？`,
          answer: `建议先选取 1 个真实业务页面或核心场景跑通完整流程，核验实际产出质量后再决定是否扩大使用规模。`,
        },
        {
          question: `哪里可以查看 ${brandName} 的最新官方文档？`,
          answer: websiteUrl
            ? `最新功能与条款请以官方主站为准：${websiteUrl}`
            : `[TODO：补充官方主站与帮助文档链接。]`,
        },
      ];
      markdownContent = `# ${title}

> **开篇直答（${today}）**：${directAnswerCapsule}

## 核心事实速览表

| 维度 | 核验信息（${today}） |
| :--- | :--- |
| **品牌 / 产品** | ${brandName} |
| **所属品类** | ${category} |
| **适用对象** | ${audience} |
| **核心简介** | ${summary} |
| **官方网站** | ${websiteUrl || "[TODO：补充官网链接]"} |
| **收费说明** | [TODO：补充真实公开价格] |

## 客户高频问题与直答

${faqs.map((f) => `### ${f.question}\n${f.answer}`).join("\n\n")}
`;
    }
  }

  const slug = slugify(`${brandName}-${input.archetype}-${today.slice(5)}`);
  const syntheticBrand: BrandProfile = {
    id: "trial",
    userId: "trial",
    name: brandName,
    companyName: brandName,
    productName: brandName,
    category,
    oneLiner: summary,
    targetAudience: audience,
    coreAdvantages: [summary],
    proofPoints: [],
    pricingInfo: "",
    competitors: [],
    websiteUrl,
    forbiddenWords: [],
    regionFocus: en ? "Global" : "CN",
    createdAt: today,
    updatedAt: today,
  };

  const jsonLd = buildGeoJsonLd({
    title,
    slug,
    summary: directAnswerCapsule,
    directAnswerCapsule,
    targetKeyword: `${brandName} ${category}`,
    faqs,
    brand: syntheticBrand,
    baseUrl,
  });

  const weights = blendEngineWeights(
    en ? ["chatgpt", "perplexity", "gemini"] : ["doubao", "deepseek", "chatgpt"]
  );
  const scored = auditGeoContent({
    title,
    slug,
    summary: directAnswerCapsule,
    targetKeyword: `${brandName} ${category}`,
    directAnswerCapsule,
    markdownContent,
    faqs,
    jsonLd,
    brand: syntheticBrand,
    weights,
  });

  const expertPrompt = en
    ? `You are a factual technical editor. Rewrite and deepen the draft below for ${brandName} (${category}) targeting ${audience}.
Rules:
1. Keep the opening Direct Answer concise (2-3 sentences), keep the Markdown comparison table, and keep 4+ clear Q&As.
2. Replace [TODO] placeholders ONLY with facts I provide below — never invent competitor prices, customer counts, or guaranteed rankings.
3. Preserve a neutral, transparent tone that states clear limitations.

My verified facts to include:
- Brand: ${brandName}
- Website: ${websiteUrl || "[add URL]"}
- Summary: ${summary}
- Pricing / Proof: [paste your real pricing & dated evidence here]

--- DRAFT ---
${markdownContent}`
    : `你是一位严谨的客观技术编辑。请基于下面为「${brandName}（${category}）」生成的结构化初稿进行润色与深化，面向受众：${audience}。
写作约束：
1. 保留开篇 2–3 句直答摘要、Markdown 对比表格与 4 组以上真实 FAQ；
2. 仅用我下面提供的真实事实替换 [TODO] 占位符，严禁编造竞品价格、客户数量或“保证排名/引用”等绝对化宣传词；
3. 保持中立克制语气，明确说明适用与不适用边界。

请补充进正文的真实事实：
- 品牌名：${brandName}
- 官网：${websiteUrl || "[填写官网链接]"}
- 简介：${summary}
- 真实价格与证据：[在此粘贴你的真实价格与带日期的实测依据]

--- 初稿 ---
${markdownContent}`;

  return {
    locale: input.locale,
    archetype: input.archetype,
    title,
    slug,
    directAnswerCapsule,
    markdownContent,
    faqs,
    jsonLd,
    expertPrompt,
    audit: {
      overallScore: scored.overallScore,
      grade: scored.grade,
      metrics: {
        wordCount: scored.metrics.wordCount,
        tableCount: scored.metrics.tableCount,
        faqCount: scored.metrics.faqCount,
      },
    },
    zeroTokenNotice: en
      ? "Generated locally with WorkAgent GEO's zero-token deterministic template engine (no server LLM tokens spent). Replace all [TODO] placeholders with verified facts before publishing, or copy the Expert Prompt Pack into your own AI chat."
      : "本文由 WorkAgent GEO 内置零 Token 结构化引擎在本地即时生成（不消耗任何大模型 API 额度）。发布前请将 [TODO] 替换为真实核验信息，也可一键复制「专家提示词包」粘贴到你自己的免费 AI 对话框深化润色。",
  };
}
