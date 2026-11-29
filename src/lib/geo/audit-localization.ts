import type { DiagnosticIssue, GeoAuditResult } from "@/types/geo";
import type { SiteGeoAuditResult } from "./site-auditor";

export type AuditLocale = "en" | "zh";
export function getAuditLocale(value: unknown): AuditLocale { return value === "en" ? "en" : "zh"; }

export const AUDIT_COPY = {
  en: {
    badge: "Free · No account required", title: "Check your website’s technical readiness",
    intro: "Inspect a public page’s crawler rules, HTML content and structured data, or review the structure of a content draft.",
    limits: "These are technical and content heuristic checks, not live AI visibility measurements. Robots policies do not prove crawling, indexing or citations. Scores do not predict rankings or revenue; completion time depends on the website.",
    language: "Language", site: "Website audit", content: "Content review", website: "Public website URL",
    urlPlaceholder: "https://your-company.com", sampleSite: "Use our public demo URL (sample)",
    brand: "Brand or product name (optional)", category: "Category (optional)", draft: "Content draft",
    draftPlaceholder: "Paste at least 20 characters of your product description or article draft.",
    sampleContent: "Load fictional sample text", sampleNote: "Samples are demonstration inputs, not customer results or evidence of AI citations.",
    sampleBrand: "Harbor Books", sampleCategory: "Bookkeeping software",
    sampleDraft: "Harbor Books is a fictional bookkeeping application for small teams. This sample marketing draft says it is unbeatable and guaranteed #1, without providing sources, pricing details or limitations. Use it only to explore the content review.",
    siteHelp: "Checks one public page plus robots.txt, llms.txt and sitemap.xml on its origin. Only submit a website you are authorized to assess.",
    contentHelp: "Local rules inspect headings, answers, tables, evidence signals and tone. No AI engine is queried; pasted JSON-LD is not evaluated by this draft review.",
    run: "Run free website audit", runContent: "Review content structure", loading: "Running checks… This may take several seconds.",
    auditError: "The audit could not be completed. Check the public URL or draft and try again.",
    score: "Heuristic score", grade: "Grade", responseTime: "Page fetch time", results: "Audit results", findings: "Findings",
    siteSummary: "Technical readiness checks", contentSummary: "Content structure review", shown: "Showing", of: "of", findingsCount: "findings",
    html: "HTML body", sitemap: "Sitemap", robots: "robots.txt", detected: "Detected", notDetected: "Not detected", policy: "Robots policy observations",
    policyHelp: "A simplified root-rule check for the named user agents. An allowed policy does not confirm crawler activity or citations; Google-Extended is not a search indexing control.",
    allowed: "No root block detected", blocked: "Root block detected", noFindings: "No recommendations were triggered by these checks. This is not a complete accessibility, SEO or security audit.",
    workspace: "Use the workspace to review edits and prepare a branded report.", login: "Open workspace / sign in",
    contactTitle: "Discuss the findings or an agency pilot",
    contactIntro: "Optional: save a contact request with this audit. No email is sent automatically and no marketing subscription is created.",
    email: "Contact email", company: "Company or agency (optional)", purpose: "What would you like to discuss?",
    followup: "Audit findings and possible fixes", pilot: "Agency report delivery pilot",
    pilotNote: "A pilot starts with a scope discussion about authorized client sites, report delivery and review. Pricing, timing and deliverables require a separate agreement. This request creates no charge or service commitment.",
    consent: "I agree to store my email, optional company name and this audit result, and to be contacted about my selected request.",
    capture: "Request contact", saving: "Saving request…", captureError: "Your contact request could not be saved. Please try again.",
    success: "Your contact request and audit result have been saved. The team may contact you about your selected request. No email was sent automatically and no marketing subscription was created.",
    home: "GeoPulse Studio home", pageTitle: "Free Website Audit for Agencies", pageDescription: "Run technical website and content heuristic checks without an account. Review crawler policies, HTML and structured data, then optionally discuss an agency reporting pilot.",
  },
  zh: {
    badge: "免费体验 · 无需登录", title: "检查官网的技术就绪情况",
    intro: "检测公开页面的爬虫规则、HTML 正文和结构化数据，也可检查文案草稿的内容结构。",
    limits: "这是技术与内容启发式检查，不是真实 AI 可见度测量。robots 规则不代表已抓取、已收录或已引用。评分不能预测排名或收入；完成时间取决于目标网站。",
    language: "语言", site: "官网技术体检", content: "文案结构检查", website: "公开官网网址",
    urlPlaceholder: "https://your-company.com", sampleSite: "使用我们的公开演示网址（样例）",
    brand: "品牌或产品名（可选）", category: "所属品类（可选）", draft: "文案草稿",
    draftPlaceholder: "粘贴产品介绍或文章草稿，至少 20 字。", sampleContent: "载入虚构文案样例",
    sampleNote: "样例仅用于演示输入，不是客户成果，也不证明 AI 引用。", sampleBrand: "轻舟云账", sampleCategory: "小微企业记账软件",
    sampleDraft: "轻舟云账是一款虚构的小微企业记账软件。这段样例文案声称它全网第一、绝对最强、100%有效，却没有给出来源、价格细节或使用限制。请仅用于体验内容结构检查。",
    siteHelp: "检查一个公开页面，以及同源的 robots.txt、llms.txt 和 sitemap.xml。请仅提交你有权评估的网站。",
    contentHelp: "通过本地规则检查标题、直答、表格、证据线索和语气，不调用任何 AI 引擎；此草稿检查不解析粘贴的 JSON-LD。",
    run: "免费体检官网", runContent: "检查文案结构", loading: "正在检查，可能需要数秒…",
    auditError: "未能完成体检，请检查公开网址或文案后重试。", score: "启发式评分", grade: "等级", responseTime: "页面获取耗时", results: "体检结果", findings: "检查发现",
    siteSummary: "技术就绪检查", contentSummary: "文案结构检查", shown: "展示", of: "／", findingsCount: "项发现",
    html: "HTML 正文", sitemap: "站点地图", robots: "robots.txt", detected: "已检测到", notDetected: "未检测到", policy: "Robots 规则观察",
    policyHelp: "针对所列 User-agent 的简化根路径规则检查。规则放行不代表实际爬取或引用；Google-Extended 不是搜索收录控制项。",
    allowed: "未发现根路径拦截", blocked: "发现根路径拦截", noFindings: "当前检查未触发优化建议。这不是完整的无障碍、SEO 或安全审计。",
    workspace: "进入工作台审核修改并准备代理商品牌报告。", login: "进入工作台／登录",
    contactTitle: "讨论体检发现或代理商试点", contactIntro: "可选：保存联系请求与本次体检。不会自动发送邮件，也不会自动订阅营销邮件。",
    email: "联系邮箱", company: "公司或代理商名称（可选）", purpose: "你希望讨论什么？", followup: "体检发现与可能的修复", pilot: "代理商报告交付试点",
    pilotNote: "试点先讨论获授权客户网站、报告交付和审核范围。价格、时间与交付物需另行约定。提交请求不会扣费，也不构成服务承诺。",
    consent: "我同意保存邮箱、可选公司名称与本次体检结果，并由团队就所选请求联系我。",
    capture: "请求联系", saving: "正在保存…", captureError: "联系请求保存失败，请稍后重试。",
    success: "已保存联系请求与本次体检结果。团队可就所选请求联系你；本次提交没有自动发送邮件，也没有创建营销订阅。",
    home: "GeoPulse Studio 首页", pageTitle: "免费官网技术体检与文案检查", pageDescription: "免登录进行官网与文案启发式检查，查看爬虫规则、HTML 正文及结构化数据，并可选择讨论代理商报告交付试点。",
  },
} as const;

type Finding = { id: string; severity: "critical" | "warning" | "tip"; title: string; detail: string };

/** Stable IDs are tied to observed checks, never translated source-text matching. */
export function localizeSiteRecommendations(report: SiteGeoAuditResult, locale: AuditLocale): Finding[] {
  const en = locale === "en";
  const findings: Finding[] = [];
  const add = (id: string, severity: Finding["severity"], titleEn: string, titleZh: string, detailEn: string, detailZh: string) => findings.push({ id, severity, title: en ? titleEn : titleZh, detail: en ? detailEn : detailZh });
  const blocked = report.botPermissions.filter((bot) => !bot.allowed).map((bot) => bot.bot);
  if (blocked.length) add("robots-root-block", "critical", `Root robots rules block ${blocked.length} user agent(s): ${blocked.join(", ")}`, `Robots 根路径规则拦截 ${blocked.length} 个 User-agent：${blocked.join("、")}`, "Review each user agent’s purpose and your access policy before changing robots.txt. This observation does not measure citations or confirm actual crawler behavior.", "修改 robots.txt 前，请核对各 User-agent 的用途与你的访问策略。本项观察不测量引用，也不确认真实爬虫行为。");
  if (!report.checks.hasLlmsTxt) add("missing-llms-txt", "critical", "No usable /llms.txt index detected", "未检测到可用的 /llms.txt 索引", "An optional llms.txt file can describe key pages for tools that choose to read it. Adoption varies; adding it does not guarantee discovery, indexing or citations.", "可选的 llms.txt 可为选择读取它的工具描述重要页面。支持情况各异，添加文件不保证被发现、收录或引用。");
  if (!report.checks.hasJsonLd) add("missing-json-ld", "critical", "No recognized JSON-LD types detected", "未检测到可识别的 JSON-LD 类型", "Add relevant Schema.org data that accurately describes the visible page. Presence alone does not validate the data or guarantee a search feature.", "可添加与可见页面内容一致的 Schema.org 数据。检测到数据不代表已验证其正确性，也不保证获得搜索展示功能。");
  if (!report.checks.isSsrRich) add("sparse-html-body", "warning", `Limited HTML text detected (${report.checks.wordCount ?? 0} non-whitespace characters)`, `HTML 正文较少（${report.checks.wordCount ?? 0} 个非空白字符）`, "Check whether important text is delivered in the initial HTML. This character-count heuristic does not prove how the page renders in every crawler.", "检查重要正文是否在初始 HTML 中返回。字符数启发式检查不能证明所有爬虫的渲染行为。");
  if (!report.checks.hasSitemapXml) add("missing-sitemap", "warning", "No valid /sitemap.xml detected", "未检测到有效的 /sitemap.xml", "Consider an XML sitemap listing canonical public pages. This check only looks at the standard root path; a sitemap may exist elsewhere.", "可考虑用 XML 站点地图列出规范公开页面。本项仅检查根目录标准路径，站点地图可能位于其他地址。");
  if (!report.checks.hasMetaDescription || !report.checks.hasCanonical) add("incomplete-page-metadata", "tip", "Review the meta description and canonical URL", "检查元描述与 Canonical 规范链接", "At least one metadata element was not detected. Use an accurate description and the intended canonical URL for this page.", "至少有一项元数据未检测到。请提供准确的页面描述和预期的规范链接。");
  return findings;
}

const ISSUE_COPY: Record<string, { en: [string, string]; zh: [string, string] }> = {
  "missing-direct-answer": { en: ["Opening answer is unclear or too short", "Start with a concise definition or answer, then describe the audience, scope and limitations."], zh: ["开篇直答不清晰或过短", "先给出简明定义或答案，再说明适用对象、范围与限制。"] },
  "missing-comparison-table": { en: ["No comparison table detected", "Where useful, add a factual comparison table with consistent criteria and sources. A table is not appropriate for every page."], zh: ["未检测到对比表格", "如有必要，可添加标准一致、有来源的事实对比表；并非每个页面都需要表格。"] },
  "low-faq-count": { en: ["Limited FAQ coverage", "Consider answering relevant customer questions directly. The rule uses a four-question threshold; more questions do not guarantee better results."], zh: ["FAQ 覆盖较少", "可考虑直接回答真实客户问题。此规则使用四组问答阈值，增加问题数量不保证改善效果。"] },
  "weak-schema": { en: ["Structured data was not assessed from this draft", "This public draft review passes no JSON-LD to the scorer. Inspect the published page separately and use only schema types supported by its visible content."], zh: ["本次草稿未评估结构化数据", "公开草稿检查未向评分器传入 JSON-LD。请单独检查已发布页面，仅使用可见内容支持的 Schema 类型。"] },
  "promotional-tone": { en: ["Review promotional language and limitations", "Replace unsupported superlatives with sourced claims and explain where the product is and is not suitable. This rule does not measure an AI model’s trust."], zh: ["检查营销语气与适用边界", "用有来源的陈述替代无依据的绝对化宣传，并说明适用与不适用情况。本规则不测量 AI 模型的信任度。"] },
  "low-evidence": { en: ["Few numeric or dated evidence signals", "Add relevant, checkable sources where needed. Numeric patterns alone do not establish factual accuracy."], zh: ["数字或日期证据线索较少", "按需要补充相关且可核对的来源。数字模式本身不证明事实准确。"] },
  "weak-entity": { en: ["Brand and category context could be clearer", "Use the correct brand name and a consistent category in the title and opening where relevant. Avoid keyword repetition."], zh: ["品牌与品类上下文可更清晰", "在相关的标题和开篇使用正确品牌名与一致的品类描述，避免重复堆砌关键词。"] },
};

export function localizeContentIssue(issue: DiagnosticIssue, locale: AuditLocale): DiagnosticIssue {
  const copy = ISSUE_COPY[issue.id]?.[locale];
  return { ...issue, title: copy?.[0] ?? (locale === "en" ? "Review this content finding" : "请检查这项内容发现"), detail: copy?.[1] ?? (locale === "en" ? "A content rule was triggered. Review the draft before publication." : "内容规则已触发，请在发布前人工审核草稿。") };
}

export function localizeContentStrengths(audit: GeoAuditResult, locale: AuditLocale): string[] {
  const en = locale === "en";
  const values: string[] = [];
  if (audit.dimensionScores.directAnswer >= 75) values.push(en ? "The opening meets the direct-answer rule." : "开篇符合直答规则。");
  if (audit.metrics.tableCount > 0) values.push(en ? `${audit.metrics.tableCount} structured table(s) detected.` : `检测到 ${audit.metrics.tableCount} 张结构化表格。`);
  if (audit.metrics.faqCount >= 4) values.push(en ? `${audit.metrics.faqCount} FAQ pairs detected.` : `检测到 ${audit.metrics.faqCount} 组 FAQ。`);
  return values;
}
