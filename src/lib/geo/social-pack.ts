export interface SocialDistributionPack {
  xThread: string[];
  xIntentUrl: string;
  telegramPost: string;
  telegramShareUrl: string;
  communityPost: string;
}

function withUtm(url: string, source: string, medium: string, campaign: string): string {
  try {
    const u = new URL(url);
    if (!u.searchParams.has("utm_source")) u.searchParams.set("utm_source", source);
    if (!u.searchParams.has("utm_medium")) u.searchParams.set("utm_medium", medium);
    if (!u.searchParams.has("utm_campaign")) {
      u.searchParams.set("utm_campaign", campaign.slice(0, 48));
    }
    return u.toString();
  } catch {
    return url;
  }
}

function clampTweet(text: string, maxLen = 275): string {
  const clean = text.replace(/\s+/g, " ").trim();
  if (clean.length <= maxLen) return clean;
  return `${clean.slice(0, maxLen - 1).trimEnd()}…`;
}

export function buildArticleSocialPack(params: {
  title: string;
  capsule: string;
  articleUrl: string;
  language: "en" | "zh";
  geoScore?: number;
  campaign?: string;
}): SocialDistributionPack {
  const campaign = params.campaign || "article_share";
  const xUrl = withUtm(params.articleUrl, "x", "social", campaign);
  const tgUrl = withUtm(params.articleUrl, "telegram", "social", campaign);
  const commUrl = withUtm(params.articleUrl, "community", "social", campaign);
  const scoreBadge =
    typeof params.geoScore === "number" && params.geoScore > 0
      ? params.language === "zh"
        ? `（结构检查 ${params.geoScore}/100）`
        : ` (${params.geoScore}/100 technical check)`
      : "";

  if (params.language === "zh") {
    const t1 = clampTweet(
      `新指南上线：${params.title}${scoreBadge}\n\n核心结论：${params.capsule.slice(0, 120)}`
    );
    const t2 = clampTweet(
      `实操重点：\n1. 先核验 robots.txt 与原始 HTML 可抓取性\n2. 补齐 /llms.txt 与 Schema.org JSON-LD\n3. 将技术可访问性与真实 AI 引用分开记录，不虚构数据`
    );
    const t3 = clampTweet(`完整证据版指南 & 免费官网 AI 爬虫体检（免登录）：${xUrl} #GEO #AI搜索 #开源`);
    const telegramPost = [
      `📌 ${params.title}${scoreBadge}`,
      "",
      `核心摘要：${params.capsule}`,
      "",
      `✅ 完整指南（附可核验来源与 FAQ Schema）：${tgUrl}`,
      `🔍 免费官网 AI 爬虫体检 & 3 次零 Token 推广初稿：${withUtm(
        new URL("/audit", params.articleUrl).toString(),
        "telegram",
        "social",
        campaign
      )}`,
    ].join("\n");

    const communityPost = [
      `【技术实测分享】${params.title}`,
      "",
      `整理了一份可复现的 GEO / AI 搜索技术核验指南，重点把“爬虫允许规则、服务器日志、真实搜索引用”拆开验证，不写玄学承诺：`,
      params.capsule,
      "",
      `原文与免费体检工具：${commUrl}`,
    ].join("\n");

    return {
      xThread: [t1, t2, t3],
      xIntentUrl: `https://twitter.com/intent/tweet?text=${encodeURIComponent(
        clampTweet(`${params.title} — ${params.capsule.slice(0, 110)} ${xUrl} #GEO #AISEO`)
      )}`,
      telegramPost,
      telegramShareUrl: `https://t.me/share/url?url=${encodeURIComponent(tgUrl)}&text=${encodeURIComponent(
        `${params.title} — ${params.capsule.slice(0, 140)}`
      )}`,
      communityPost,
    };
  }

  const t1 = clampTweet(
    `New technical guide: ${params.title}${scoreBadge} — ${params.capsule.slice(0, 130)}`
  );
  const t2 = clampTweet(
    `Key takeaway: separate robots.txt permissions, server crawl logs, and observed AI citations. Verify each layer with dated evidence instead of guessing.`
  );
  const t3 = clampTweet(
    `Full evidence-backed guide + free no-login AI crawler audit: ${xUrl} #GEO #AISEO #OpenSource`
  );

  let auditOrigin = "https://geo.workagentpro.com";
  try {
    auditOrigin = new URL(params.articleUrl).origin;
  } catch {
    // keep default origin
  }
  const tgAuditUrl = withUtm(`${auditOrigin}/audit?lang=en&mode=article`, "telegram", "social", campaign);

  const telegramPost = [
    `📌 ${params.title}${scoreBadge}`,
    "",
    `Summary: ${params.capsule}`,
    "",
    `🔗 Read full guide: ${tgUrl}`,
    `🛠 Free AI crawler audit & 3 free zero-token GEO drafts: ${tgAuditUrl}`,
  ].join("\n");

  const communityPost = [
    `${params.title}`,
    "",
    params.capsule,
    "",
    `We documented the exact technical verification steps and limitations (open-source MIT workspace, no inflated ranking claims):`,
    commUrl,
  ].join("\n");

  return {
    xThread: [t1, t2, t3],
    xIntentUrl: `https://twitter.com/intent/tweet?text=${encodeURIComponent(
      clampTweet(`${params.title} — ${params.capsule.slice(0, 100)} ${xUrl} #GEO #AISEO`)
    )}`,
    telegramPost,
    telegramShareUrl: `https://t.me/share/url?url=${encodeURIComponent(tgUrl)}&text=${encodeURIComponent(
      `${params.title} — ${params.capsule.slice(0, 140)}`
    )}`,
    communityPost,
  };
}

export function buildAuditSocialPack(params: {
  origin: string;
  overallScore: number;
  grade: string;
  missingCount: number;
  auditPageUrl: string;
  language: "en" | "zh";
}): {
  xIntentUrl: string;
  telegramShareUrl: string;
  shareText: string;
} {
  let host = params.origin;
  try {
    host = new URL(params.origin).host;
  } catch {
    // keep raw origin
  }
  const xUrl = withUtm(params.auditPageUrl, "x", "audit_share", "public_audit");
  const tgUrl = withUtm(params.auditPageUrl, "telegram", "audit_share", "public_audit");

  const shareText =
    params.language === "zh"
      ? `刚用开源 GEO 工具给 ${host} 做了免费 AI 爬虫体检：得分 ${params.overallScore}/100（${params.grade} 级），定位 ${params.missingCount} 项可修复项（robots.txt / llms.txt / JSON-LD）。免登录即可测：`
      : `Just ran a free open-source AI crawler audit on ${host}: ${params.overallScore}/100 (Grade ${params.grade}) with ${params.missingCount} actionable fix(es) for robots.txt, /llms.txt & JSON-LD. Test your site free:`;

  return {
    shareText,
    xIntentUrl: `https://twitter.com/intent/tweet?text=${encodeURIComponent(
      clampTweet(`${shareText} ${xUrl} #GEO #AISEO`)
    )}`,
    telegramShareUrl: `https://t.me/share/url?url=${encodeURIComponent(tgUrl)}&text=${encodeURIComponent(
      shareText
    )}`,
  };
}
