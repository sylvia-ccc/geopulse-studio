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
]);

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
