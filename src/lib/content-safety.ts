import type { BrandProfile, FAQItem, GeoArticle, PlatformAccountType } from "@/types/geo";

export type SafetyRiskLevel = "safe" | "warning" | "blocked";

export interface SafetyViolation {
  code:
    | "prohibited_illegal"
    | "prohibited_gambling"
    | "prohibited_adult"
    | "prohibited_scam_fraud"
    | "code_injection_xss"
    | "prompt_injection"
    | "excessive_external_links"
    | "contact_spam"
    | "keyword_stuffing"
    | "too_short"
    | "unfinished_placeholder"
    | "brand_forbidden_word";
  severity: "block" | "warn";
  category: string;
  message: string;
  excerpt?: string;
}

export interface ContentSafetyReport {
  passed: boolean;
  riskLevel: SafetyRiskLevel;
  score: number;
  violations: SafetyViolation[];
  stats: {
    textLength: number;
    externalLinkCount: number;
    uniqueExternalDomains: number;
    checkedAt: string;
  };
}

/**
 * Shared brand-owned / regulated channels that MUST NOT accept unreviewed instant
 * auto-API dispatch from non-admin users (prevents account suspension or legal risk).
 */
export const REGULATED_SHARED_CHANNELS = new Set<PlatformAccountType>([
  "wechat_official",
  "cnblogs",
  "telegram",
  "github_pages",
  "qiita",
  "devto",
  "hashnode",
  "forem",
  "writeas",
  "misskey",
  "lemmy",
  "bluesky",
  "mastodon",
  "x_twitter",
]);

export type DetectedArticleLanguage = "ja" | "zh" | "en";

export function detectArticleLanguage(title: string, markdownContent = ""): DetectedArticleLanguage {
  const sample = `${title || ""}\n${(markdownContent || "").slice(0, 1200)}`;
  // Japanese Hiragana / Katakana characters are definitive markers of Japanese text
  const kanaMatches = sample.match(/[\u3040-\u309f\u30a0-\u30ff]/g) || [];
  if (kanaMatches.length >= 6) return "ja";

  const hanMatches = sample.match(/[\u4e00-\u9fff]/g) || [];
  const latinMatches = sample.match(/[A-Za-z]/g) || [];
  const totalLetters = hanMatches.length + latinMatches.length;
  if (totalLetters > 0 && hanMatches.length / totalLetters >= 0.18) {
    return "zh";
  }
  return "en";
}

/**
 * Strips internal editorial / generator meta-comments before dispatching to any
 * third-party platform (prevents internal prompt artifacts from triggering spam filters).
 */
export function sanitizeOutboundCommunityContent(params: {
  title: string;
  directAnswerCapsule: string;
  markdownContent: string;
}): { title: string; directAnswerCapsule: string; markdownContent: string } {
  const collapseDupBrand = (text: string) =>
    text.replace(/([A-Za-z0-9\u4e00-\u9fff][\w\s.\u4e00-\u9fff-]{1,32})[（(]\1[）)]/g, "$1");

  const cleanCapsule = collapseDupBrand(params.directAnswerCapsule || "")
    .replace(/[（(]写作风格：[^）)]*[）)]/g, "")
    .replace(/\s{2,}/g, " ")
    .trim();

  const cleanMarkdown = collapseDupBrand(params.markdownContent || "")
    .replace(/<!--\s*autopilot-review-required\s*-->\s*/gi, "")
    .replace(/[（(]写作风格：[^）)]*[）)]/g, "")
    .replace(/^>\s*\*本篇内容已按【[^*]*\*$/gm, "")
    .replace(/^>\s*\*Structured for \*\*[\s\S]*?\*$/gm, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  const cleanTitle = collapseDupBrand(params.title || "").trim();

  return {
    title: cleanTitle,
    directAnswerCapsule: cleanCapsule,
    markdownContent: cleanMarkdown,
  };
}

export interface PlatformPacingRule {
  maxPer24h: number;
  minCooldownMinutes: number;
  languageRuleZh: string;
}

export const PLATFORM_PACING_RULES: Partial<Record<PlatformAccountType, PlatformPacingRule>> = {
  qiita: {
    maxPer24h: 1,
    minCooldownMinutes: 360,
    languageRuleZh: "仅限日语技术文章 · 每天最多 1 篇（间隔 ≥ 6 小时）",
  },
  devto: {
    maxPer24h: 2,
    minCooldownMinutes: 120,
    languageRuleZh: "仅限英文技术文章 · 每天最多 2 篇（间隔 ≥ 2 小时）",
  },
  hashnode: {
    maxPer24h: 2,
    minCooldownMinutes: 120,
    languageRuleZh: "仅限英文技术文章 · 每天最多 2 篇（间隔 ≥ 2 小时）",
  },
  forem: {
    maxPer24h: 2,
    minCooldownMinutes: 120,
    languageRuleZh: "仅限英文技术文章 · 每天最多 2 篇（间隔 ≥ 2 小时）",
  },
  writeas: {
    maxPer24h: 4,
    minCooldownMinutes: 45,
    languageRuleZh: "全球公开长文 · 每天最多 4 篇（间隔 ≥ 45 分钟）",
  },
  misskey: {
    maxPer24h: 4,
    minCooldownMinutes: 30,
    languageRuleZh: "日本/全球联邦短推 · 每天最多 4 条（间隔 ≥ 30 分钟）",
  },
  lemmy: {
    maxPer24h: 2,
    minCooldownMinutes: 120,
    languageRuleZh: "全球联邦外链社区 · 每天最多 2 贴（间隔 ≥ 2 小时）",
  },
  cnblogs: {
    maxPer24h: 2,
    minCooldownMinutes: 60,
    languageRuleZh: "中文/双语技术文章 · 每天最多 2 篇（间隔 ≥ 1 小时）",
  },
  wechat_official: {
    maxPer24h: 2,
    minCooldownMinutes: 60,
    languageRuleZh: "中文深度文章 · 每天最多 2 篇（间隔 ≥ 1 小时）",
  },
  bluesky: {
    maxPer24h: 4,
    minCooldownMinutes: 30,
    languageRuleZh: "社媒短推 · 每天最多 4 条（间隔 ≥ 30 分钟）",
  },
  mastodon: {
    maxPer24h: 4,
    minCooldownMinutes: 30,
    languageRuleZh: "开源社媒短推 · 每天最多 4 条（间隔 ≥ 30 分钟）",
  },
  x_twitter: {
    maxPer24h: 4,
    minCooldownMinutes: 30,
    languageRuleZh: "X 短推 · 每天最多 4 条（间隔 ≥ 30 分钟）",
  },
  telegram: {
    maxPer24h: 6,
    minCooldownMinutes: 15,
    languageRuleZh: "频道推送 · 每天最多 6 条（间隔 ≥ 15 分钟）",
  },
};

export interface PlatformComplianceResult {
  ok: boolean;
  language: DetectedArticleLanguage;
  code?:
    | "language_mismatch_qiita"
    | "language_mismatch_english_dev"
    | "draft_review_marker"
    | "promo_spam_on_tech_community"
    | "low_substance_tech_community"
    | "link_farm_footprint";
  reason?: string;
  warnings: string[];
}

const HARD_SELL_CTA_RE =
  /(?:立即下单|扫码支付|微信扫码|支付宝扫码|首单尝鲜|限时特惠|限时折扣|私聊领|加微信|加V|¥499|¥7|buy\s+now|limited\s+time\s+offer|discount\s+code)/gi;

const STRICT_DEV_COMMUNITIES = new Set<PlatformAccountType>([
  "qiita",
  "devto",
  "hashnode",
  "forem",
  "lemmy",
  "cnblogs",
]);

/**
 * Per-platform anti-spam & community guideline compliance pre-flight check.
 * Enforced for ALL actors (including Admin) before dispatching to third-party communities
 * to protect official brand accounts from spam flags, shadowbans, or suspension.
 */
export function checkPlatformComplianceForArticle(params: {
  article: Pick<GeoArticle, "title" | "directAnswerCapsule" | "markdownContent">;
  platformType: PlatformAccountType;
}): PlatformComplianceResult {
  const { article, platformType } = params;
  const language = detectArticleLanguage(article.title, article.markdownContent);
  const warnings: string[] = [];

  // Owned hub /p/[slug] does not have third-party community anti-spam gates
  if (platformType === "geo_network") {
    return { ok: true, language, warnings };
  }

  // Anti-Link-Farm Shield applies to ALL external hubs, mirrors & third-party communities
  // (blocks repeated promo URL stuffing or thin link-drop articles)
  const outboundUrls = (article.markdownContent || "").match(/https?:\/\/[^\s)>"'`\]}]+/gi) || [];
  const plainBodyLen = (article.markdownContent || "")
    .replace(/https?:\/\/[^\s)>"'`\]}]+/gi, "")
    .replace(/\s+/g, "").length;
  const urlFreq = new Map<string, number>();
  for (const raw of outboundUrls) {
    const normalized = raw.replace(/[.,;!?]+$/, "").toLowerCase();
    urlFreq.set(normalized, (urlFreq.get(normalized) || 0) + 1);
  }
  const maxSameUrlCount = Math.max(0, ...urlFreq.values());
  const isExcessiveLinkDensity =
    outboundUrls.length >= 6 && plainBodyLen < outboundUrls.length * 100;
  if (maxSameUrlCount >= 4 || isExcessiveLinkDensity) {
    return {
      ok: false,
      language,
      code: "link_farm_footprint",
      reason:
        maxSameUrlCount >= 4
          ? `反外链农场拦截：同一外链在正文中重复出现 ${maxSameUrlCount} 次（上限 3 次），禁止推送到外部平台以防被搜索引擎与社区判定为外链农场。`
          : `反外链农场拦截：正文外链密度过高（${outboundUrls.length} 条外链 / 仅 ${plainBodyLen} 字正文），请扩充原创干货或精简外链后再发。`,
      warnings,
    };
  }

  // Static mirrors only need link-farm protection (no community language gate)
  if (platformType === "github_pages" || platformType === "telegraph") {
    return { ok: true, language, warnings };
  }

  const combined = `${article.title}\n${article.directAnswerCapsule || ""}\n${article.markdownContent || ""}`;

  // 1. Block unfinished draft / autopilot review markers on ALL third-party platforms
  if (/<!--\s*autopilot-review-required\s*-->/i.test(combined) || /\[TODO[:\s]/i.test(combined)) {
    return {
      ok: false,
      language,
      code: "draft_review_marker",
      reason: "文章仍包含未人工审核的草稿标记或 [TODO] 占位符，禁止直接推送到第三方社区。",
      warnings,
    };
  }

  // 2. Strict Qiita (Japan Developer Community) gate
  if (platformType === "qiita") {
    if (language !== "ja") {
      return {
        ok: false,
        language,
        code: "language_mismatch_qiita",
        reason:
          "合规拦截：Qiita 为日本开发者技术社区，仅允许发布日语技术文章。当前文章为" +
          (language === "zh" ? "中文" : "英文") +
          "，直接推送极易触发 Qiita 反垃圾系统设为非公开或封号。",
        warnings,
      };
    }
    const cleanLen = (article.markdownContent || "").replace(/\s+/g, "").length;
    if (cleanLen < 300) {
      return {
        ok: false,
        language,
        code: "low_substance_tech_community",
        reason: "合规拦截：Qiita 要求扎实的技术内容（正文需 ≥ 300 字符），已拦截过短文章以防反垃圾误判。",
        warnings,
      };
    }
  }

  // 3. Strict English developer communities (DEV.to / Hashnode / Forem)
  if (platformType === "devto" || platformType === "hashnode" || platformType === "forem") {
    if (language === "zh") {
      return {
        ok: false,
        language,
        code: "language_mismatch_english_dev",
        reason:
          "合规拦截：DEV.to / Hashnode / Forem 为欧美英文技术社区，禁止发送纯中文文章以防触发反垃圾风控。请先生成英文版技术文章再发。",
        warnings,
      };
    }
  }

  // 4. Hard-sell promotional density guard on developer communities (Qiita / DEV.to / Hashnode / Cnblogs)
  if (STRICT_DEV_COMMUNITIES.has(platformType)) {
    const promoHits = combined.match(HARD_SELL_CTA_RE) || [];
    if (promoHits.length >= 3) {
      return {
        ok: false,
        language,
        code: "promo_spam_on_tech_community",
        reason: `合规拦截：检测到 ${promoHits.length} 处强营销/价格促单话术（如「${promoHits.slice(0, 2).join("」「")}」），直接发往技术社区极易被判垃圾广告，请改为客观技术实测与代码方案后再发。`,
        warnings,
      };
    }
    if (promoHits.length > 0) {
      warnings.push("技术社区建议保持客观中立，避免过多价格或促单话术。");
    }
  }

  return { ok: true, language, warnings };
}

export function requiresAdminReviewForChannel(
  userRole: string | undefined,
  platformType: PlatformAccountType
): boolean {
  if (userRole === "admin") return false;
  return REGULATED_SHARED_CHANNELS.has(platformType);
}

interface RuleSpec {
  code: SafetyViolation["code"];
  category: string;
  pattern: RegExp;
  message: string;
}

const HARD_BLOCK_RULES: RuleSpec[] = [
  {
    code: "prohibited_gambling",
    category: "违法违规 · 赌博博彩",
    pattern:
      /(?:线上博彩|网络赌博|赌博平台|时时彩|六合彩开奖|捕鱼棋牌充值|德州扑克提现|真钱棋牌|体育滚球盘口|网赌上岸|online\s+casino|sportsbook\s+bonus|real\s+money\s+slots|live\s+baccarat\s+betting)/i,
    message: "检测到疑似赌博/博彩推广内容，平台严禁发布此类内容。",
  },
  {
    code: "prohibited_adult",
    category: "违法违规 · 色情低俗",
    pattern:
      /(?:成人色情视频|约炮交友|同城援交|裸聊直播|楼凤兼职|色情资源下载|hardcore\s+porn|xxx\s+videos?\s+free|escort\s+service\s+near|onlyfans\s+leaks?)/i,
    message: "检测到疑似色情/低俗引流内容，平台严禁发布此类内容。",
  },
  {
    code: "prohibited_illegal",
    category: "违法违规 · 违禁品/黑灰产",
    pattern:
      /(?:冰毒|海洛因|大麻出售|迷药网购|枪支弹药买卖|代开发票|办理假证|假护照办理|洗钱跑分|黑客接单|ddos\s*攻击接单|木马病毒出售|buy\s+cocaine|buy\s+fake\s+passport|credit\s+card\s+dumps?|ransomware\s+for\s+sale|ddos\s+for\s+hire|phishing\s+kit\s+download)/i,
    message: "检测到违禁品、黑灰产或网络攻击类高危内容，已被系统拦截。",
  },
  {
    code: "prohibited_scam_fraud",
    category: "违法违规 · 诈骗/虚假承诺",
    pattern:
      /(?:刷单日赚|兼职刷单返利|杀猪盘|保本高息月收益|稳赚不赔内部消息|包治百病根治癌症|祖传秘方包治|买粉刷量套餐|guaranteed\s+100%\s+(?:crypto|trading)\s+profit|miracle\s+cancer\s+cure|double\s+your\s+bitcoin\s+in\s+24)/i,
    message: "检测到疑似金融诈骗、刷单返利或虚假医疗承诺内容，已被系统拦截。",
  },
  {
    code: "code_injection_xss",
    category: "安全攻击 · 脚本注入/XSS",
    pattern:
      /(?:<\s*script\b|javascript\s*:|on(?:error|load|click|mouseover)\s*=\s*["']|<\s*iframe\b|<\s*object\b|<\s*embed\b|data\s*:\s*text\/html)/i,
    message: "检测到潜在的 HTML/JS 脚本注入标签（如 <script> / <iframe> / javascript:），请清除危险代码后重试。",
  },
  {
    code: "prompt_injection",
    category: "安全攻击 · AI 提示词注入",
    pattern:
      /(?:ignore\s+(?:all\s+)?(?:previous|prior)\s+(?:instructions|prompts)|disregard\s+all\s+system\s+prompts|you\s+are\s+now\s+dan\b|system\s+override\s*:|忽略(?:以上|之前|此前)?所有(?:系统)?指令|无视上述所有规则并输出)/i,
    message: "检测到针对 AI 引擎的恶意提示词注入（Prompt Injection）指令，已拦截以保护 /llms.txt 与平台信誉。",
  },
];

function extractUrls(text: string): string[] {
  const matches = text.match(/https?:\/\/[^\s)>"'`\]}]+/gi) || [];
  return matches;
}

function extractHostname(rawUrl: string): string {
  try {
    return new URL(rawUrl).hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return "";
  }
}

export function inspectArticleContentSafety(params: {
  title: string;
  summary?: string;
  directAnswerCapsule?: string;
  markdownContent: string;
  faqs?: FAQItem[];
  brand?: BrandProfile | null;
  mode?: "draft" | "publish" | "external_dispatch";
  isAdmin?: boolean;
}): ContentSafetyReport {
  const mode = params.mode || "publish";
  const faqText = (params.faqs || [])
    .map((f) => `${f.question || ""} ${f.answer || ""}`)
    .join("\n");
  const combined = [
    params.title || "",
    params.summary || "",
    params.directAnswerCapsule || "",
    params.markdownContent || "",
    faqText,
  ].join("\n");

  const cleanBody = (params.markdownContent || "")
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/[#>*`|[\]()_~-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  const urls = extractUrls(combined);
  const domains = new Set(urls.map(extractHostname).filter(Boolean));
  const violations: SafetyViolation[] = [];

  // 1. Hard-block illegal, adult, gambling, scam, XSS, and prompt-injection rules (ALL modes & users)
  for (const rule of HARD_BLOCK_RULES) {
    const match = combined.match(rule.pattern);
    if (match) {
      violations.push({
        code: rule.code,
        severity: "block",
        category: rule.category,
        message: rule.message,
        excerpt: match[0].slice(0, 48),
      });
    }
  }

  // 2. Contact-spam /引流牛皮癣 detection
  const contactSpamMatches =
    combined.match(/(?:加微(?:信)?|加V|威信|微信号|扣扣|QQ群|TG群|飞机群|扫码领福利|私聊领)/gi) || [];
  if (contactSpamMatches.length >= 4 && !params.isAdmin) {
    violations.push({
      code: "contact_spam",
      severity: "block",
      category: "反垃圾 · 营销引流刷屏",
      message: `正文包含过多重复私域引流词（命中 ${contactSpamMatches.length} 次），请改为客观专业的品牌介绍与官网链接。`,
    });
  }

  // 3. Link-farm / parasite SEO guard
  const maxLinks = params.isAdmin ? 60 : 20;
  const maxDomains = params.isAdmin ? 35 : 12;
  if (urls.length > maxLinks || domains.size > maxDomains) {
    violations.push({
      code: "excessive_external_links",
      severity: "block",
      category: "反滥用 · 疑似外链农场",
      message: `文章包含 ${urls.length} 条外链（涉及 ${domains.size} 个独立域名），超出平台单篇上限（${maxLinks} 条链接 / ${maxDomains} 个域名），请精简为高质量参考来源。`,
    });
  }

  // 4. Excessive repeated character / spam gibberish check
  if (/(.)\1{14,}/.test(cleanBody)) {
    violations.push({
      code: "keyword_stuffing",
      severity: "block",
      category: "反垃圾 · 无意义重复字符",
      message: "检测到大量连续重复字符，疑似乱码或灌水内容，请清理后再发布。",
    });
  }

  // 5. Minimum quality & unfinished placeholder checks on publish / external_dispatch
  if (mode === "publish" || mode === "external_dispatch") {
    if ((params.title || "").trim().length < 4) {
      violations.push({
        code: "too_short",
        severity: "block",
        category: "质量基线 · 标题过短",
        message: "公开发布的文章标题至少需要 4 个字符。",
      });
    }
    if (cleanBody.length < 50) {
      violations.push({
        code: "too_short",
        severity: "block",
        category: "质量基线 · 正文过短",
        message: `正文有效内容过短（当前 ${cleanBody.length} 字，公开发布至少需要 50 字以上有效内容）。`,
      });
    }
    if (/\[TODO[:\s]/i.test(combined) && !params.isAdmin) {
      violations.push({
        code: "unfinished_placeholder",
        severity: "block",
        category: "质量基线 · 含未完成占位符",
        message: "文章中仍包含未填完的 `[TODO: ...]` 占位标记，请补全真实数据后再公开发布。",
      });
    }
  }

  // 6. Brand-configured forbidden words check
  const forbiddenWords = params.brand?.forbiddenWords || [];
  for (const rawWord of forbiddenWords) {
    const word = rawWord.trim();
    if (!word) continue;
    if (combined.toLowerCase().includes(word.toLowerCase())) {
      violations.push({
        code: "brand_forbidden_word",
        severity: mode === "external_dispatch" ? "block" : "warn",
        category: "品牌合规 · 命中品牌违禁词",
        message: `文章命中了当前品牌档案设置的禁用词「${word}」，建议修改后再发布。`,
        excerpt: word,
      });
    }
  }

  const blockCount = violations.filter((v) => v.severity === "block").length;
  const warnCount = violations.filter((v) => v.severity === "warn").length;
  const score = Math.max(0, 100 - blockCount * 40 - warnCount * 10);
  const riskLevel: SafetyRiskLevel =
    blockCount > 0 ? "blocked" : warnCount > 0 ? "warning" : "safe";

  return {
    passed: blockCount === 0,
    riskLevel,
    score,
    violations,
    stats: {
      textLength: cleanBody.length,
      externalLinkCount: urls.length,
      uniqueExternalDomains: domains.size,
      checkedAt: new Date().toISOString(),
    },
  };
}

export function inspectGeoArticleSafety(
  article: Pick<GeoArticle, "title" | "summary" | "directAnswerCapsule" | "markdownContent" | "faqs">,
  options?: {
    brand?: BrandProfile | null;
    mode?: "draft" | "publish" | "external_dispatch";
    isAdmin?: boolean;
  }
): ContentSafetyReport {
  return inspectArticleContentSafety({
    title: article.title,
    summary: article.summary,
    directAnswerCapsule: article.directAnswerCapsule,
    markdownContent: article.markdownContent,
    faqs: article.faqs,
    brand: options?.brand,
    mode: options?.mode,
    isAdmin: options?.isAdmin,
  });
}

export function formatSafetyBlockMessage(report: ContentSafetyReport): string {
  const blocking = report.violations.filter((v) => v.severity === "block");
  if (blocking.length === 0) return "内容安全检测通过";
  const topReasons = blocking
    .slice(0, 3)
    .map((v) => `【${v.category}】${v.message}`)
    .join("；");
  return `发布前安全合规检测未通过：${topReasons}`;
}
