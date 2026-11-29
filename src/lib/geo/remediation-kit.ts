import type { AuditLocale } from "./audit-localization";
import type { SiteGeoAuditResult } from "./site-auditor";

export interface RemediationSnippet {
  id: "robots-txt" | "llms-txt" | "json-ld" | "head-metadata";
  severity: "critical" | "warning" | "tip";
  title: string;
  filename: string;
  summary: string;
  code: string;
  language: "text" | "markdown" | "json" | "html";
}

export interface SiteAuditComparison {
  previousSnapshotId: string;
  previousAuditedAt: string;
  previousScore: number;
  scoreDelta: number;
  newlyFixed: string[];
  regressed: string[];
}

function cleanSingleLine(value: string, maxLen = 180): string {
  return value.replace(/[\r\n\t]+/g, " ").replace(/\s+/g, " ").trim().slice(0, maxLen);
}

function escapeHtmlAttr(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function deriveSiteName(report: SiteGeoAuditResult): string {
  const rawTitle = cleanSingleLine(report.extractedMeta?.title || "", 90);
  if (rawTitle) {
    const firstSegment = rawTitle.split(/\s+[|\-—·:]\s+/)[0]?.trim();
    if (firstSegment && firstSegment.length >= 2) return firstSegment;
    return rawTitle;
  }
  const h1 = cleanSingleLine(report.extractedMeta?.h1 || "", 90);
  if (h1) return h1;
  try {
    return new URL(report.origin).hostname.replace(/^www\./i, "");
  } catch {
    return report.origin;
  }
}

/**
 * Builds deterministic, strictly observed-fact remediation snippets from a live site audit.
 * Never fabricates pricing, reviews, ratings, customer counts, or citation guarantees.
 */
export function generateRemediationKit(
  report: SiteGeoAuditResult,
  locale: AuditLocale = "en"
): RemediationSnippet[] {
  const en = locale === "en";
  const snippets: RemediationSnippet[] = [];
  const siteName = deriveSiteName(report);
  const observedDesc = cleanSingleLine(report.extractedMeta?.description || "", 180);
  const origin = (report.origin || report.targetUrl || "").replace(/\/$/, "");
  const targetUrl = report.targetUrl || origin;
  const checks = report.checks || ({} as SiteGeoAuditResult["checks"]);
  const botPermissions = Array.isArray(report.botPermissions) ? report.botPermissions : [];
  const auditedDate = (report.auditedAt || new Date().toISOString()).slice(0, 10);
  const blockedBots = botPermissions.filter((b) => !b.allowed);

  // 1. robots.txt AI crawler policy starter
  if (blockedBots.length > 0 || !checks.hasRobotsTxt) {
    const botsToInclude =
      blockedBots.length > 0
        ? blockedBots.map((b) => b.bot)
        : ["GPTBot", "OAI-SearchBot", "PerplexityBot", "ClaudeBot"];
    const blocks = botsToInclude
      .map((bot) => `User-agent: ${bot}\nAllow: /`)
      .join("\n\n");
    const policyNote = en
      ? "# Review each crawler's documented purpose against your policy before deploying.\n# Note: Google-Extended controls AI training/grounding, not Google Search indexing."
      : "# 上线前请按自身合规与数据策略核对各爬虫用途。\n# 说明：Google-Extended 控制 AI 训练/生成用途，不控制 Google 搜索收录。";
    const sitemapLine = checks.hasSitemapXml
      ? `\n\nSitemap: ${origin}/sitemap.xml`
      : `\n\n# Add your XML sitemap URL once available:\n# Sitemap: ${origin}/sitemap.xml`;

    snippets.push({
      id: "robots-txt",
      severity: blockedBots.length > 0 ? "critical" : "warning",
      title: en
        ? blockedBots.length > 0
          ? `robots.txt policy draft for ${blockedBots.length} blocked user agent(s)`
          : "Starter /robots.txt crawler policy"
        : blockedBots.length > 0
          ? `针对 ${blockedBots.length} 个被拦截爬虫的 robots.txt 放行草案`
          : "标准 /robots.txt 爬虫策略草案",
      filename: "robots.txt",
      summary: en
        ? "Explicit root-path rules for the checked user agents. Allowing a bot declares permission only; it does not confirm crawling or citations."
        : "针对已检测 User-agent 的根路径策略草案。放行仅声明权限，不证明已抓取或已引用。",
      code: `${policyNote}\n\nUser-agent: *\nAllow: /\n\n${blocks}${sitemapLine}`,
      language: "text",
    });
  }

  // 2. /llms.txt starter derived strictly from observed title/description/origin
  if (!checks.hasLlmsTxt) {
    const descLine =
      observedDesc ||
      (en
        ? "[TODO: Write a factual 1-sentence description of what your product/company does and who it serves.]"
        : "[TODO：用一句客观事实描述你的产品定位、适用对象与边界，避免无依据宣传词。]");
    const sitemapEntry = checks.hasSitemapXml
      ? `\n- [XML Sitemap](${origin}/sitemap.xml): Public canonical URL list`
      : "";
    const code = `# ${siteName}

> ${descLine}

## Canonical Pages
- [Home](${origin}/): ${observedDesc || (en ? "[TODO: Primary overview page]" : "[TODO：品牌与核心服务总览页]")}
- [Pricing & Plans](${origin}/pricing): ${en ? "[TODO: Replace with your real public pricing URL or remove]" : "[TODO：替换为真实公开价格页，如无可删去]"}
- [Documentation / Guides](${origin}/docs): ${en ? "[TODO: Replace with your factual docs or FAQ URL]" : "[TODO：替换为文档、指南或常见问题页]"}${sitemapEntry}

## Verification Notes
- Canonical host: ${origin}
- Last audited: ${auditedDate}
`;
    snippets.push({
      id: "llms-txt",
      severity: "critical",
      title: en ? "Starter /llms.txt index file" : "站点根目录 /llms.txt 索引文件草案",
      filename: "public/llms.txt",
      summary: en
        ? "Place at your domain root (/llms.txt) and replace every [TODO] line with verified public URLs. Optional proposal; adoption varies by tool."
        : "部署至域名根目录（/llms.txt），并将每处 [TODO] 替换为真实公开链接。该文件为可选提案，不同工具读取策略不同。",
      code,
      language: "markdown",
    });
  }

  // 3. Schema.org JSON-LD starter (only observed facts)
  if (!checks.hasJsonLd) {
    const orgNode: Record<string, unknown> = {
      "@type": "Organization",
      "@id": `${origin}/#organization`,
      name: siteName,
      url: origin,
    };
    if (observedDesc) orgNode.description = observedDesc;

    const webSiteNode: Record<string, unknown> = {
      "@type": "WebSite",
      "@id": `${origin}/#website`,
      name: siteName,
      url: origin,
      publisher: { "@id": `${origin}/#organization` },
    };

    const schemaObj = {
      "@context": "https://schema.org",
      "@graph": [orgNode, webSiteNode],
    };
    const jsonBlock = JSON.stringify(schemaObj, null, 2);
    snippets.push({
      id: "json-ld",
      severity: "critical",
      title: en
        ? "Schema.org Organization + WebSite JSON-LD starter"
        : "Schema.org Organization + WebSite JSON-LD 结构化数据草案",
      filename: "head-json-ld.html",
      summary: en
        ? "Populated only with observed page metadata. Validate against visible page copy before deploying; presence does not guarantee rich results or citations."
        : "仅填入页面实际观测到的基础元数据，上线前请确保与可见正文一致；部署结构化数据不保证搜索富展示或 AI 引用。",
      code: `<script type="application/ld+json">\n${jsonBlock}\n</script>`,
      language: "html",
    });
  }

  // 4. <head> Meta Description & Canonical snippet
  if (!checks.hasMetaDescription || !checks.hasCanonical) {
    const lines: string[] = [];
    if (!checks.hasCanonical) {
      lines.push(`<link rel="canonical" href="${escapeHtmlAttr(targetUrl)}" />`);
    }
    if (!checks.hasMetaDescription) {
      const placeholder = en
        ? `${siteName} — [TODO: factual 120-155 character summary matching visible page copy]`
        : `${siteName} — [TODO：补充 80-150 字与可见正文一致的客观页面摘要]`;
      lines.push(`<meta name="description" content="${escapeHtmlAttr(placeholder)}" />`);
    }
    snippets.push({
      id: "head-metadata",
      severity: "tip",
      title: en
        ? "<head> canonical URL & meta description patch"
        : "<head> Canonical 规范链接与 Meta Description 补全片段",
      filename: "head-meta.html",
      summary: en
        ? "Helps clarify the primary canonical URL and summary when pages are syndicated across multiple channels."
        : "在多渠道同步内容时明确主源规范链接与客观页面摘要。",
      code: lines.join("\n"),
      language: "html",
    });
  }

  return snippets;
}

export function buildRemediationPlaybookMarkdown(
  report: SiteGeoAuditResult,
  locale: AuditLocale = "en",
  comparison?: SiteAuditComparison | null
): string {
  const en = locale === "en";
  const snippets = generateRemediationKit(report, locale);
  const siteName = deriveSiteName(report);
  const lines: string[] = [];

  lines.push(
    en
      ? `# Technical AI Readiness & Remediation Playbook — ${siteName}`
      : `# 官网 AI 技术就绪检查与修复交付清单 — ${siteName}`
  );
  lines.push("");
  lines.push(`- **${en ? "Audited URL" : "检测网址"}**: ${report.targetUrl}`);
  lines.push(`- **${en ? "Audited At" : "检测时间"}**: ${report.auditedAt}`);
  lines.push(
    `- **${en ? "Heuristic Score" : "技术启发式评分"}**: ${report.overallScore}/100 (${report.grade}) · HTTP ${report.httpStatus} · TTFB ${report.ttfbMs}ms`
  );

  if (comparison) {
    const sign = comparison.scoreDelta > 0 ? `+${comparison.scoreDelta}` : `${comparison.scoreDelta}`;
    lines.push(
      `- **${en ? "Change vs Previous Audit" : "较上次体检变化"}**: ${comparison.previousScore} → ${report.overallScore} (${sign}) · ${en ? "Previous" : "上次"}: ${comparison.previousAuditedAt}`
    );
    if (comparison.newlyFixed.length > 0) {
      lines.push(
        `- **${en ? "Newly Fixed" : "本次新修复项"}**: ${comparison.newlyFixed.join(", ")}`
      );
    }
    if (comparison.regressed.length > 0) {
      lines.push(
        `- **${en ? "Needs Attention (Regressed)" : "本次回退项"}**: ${comparison.regressed.join(", ")}`
      );
    }
  }

  lines.push("");
  lines.push(en ? "## 1. Observed Technical Checks" : "## 1. 实时观测技术检查项");
  lines.push("");
  lines.push(en ? "| Check | Observed Status |" : "| 检查项 | 当前观测状态 |");
  lines.push("| :--- | :--- |");
  const checkRows: Array<[string, boolean]> = [
    ["/robots.txt", report.checks.hasRobotsTxt],
    ["/llms.txt", report.checks.hasLlmsTxt],
    ["/llms-full.txt", report.checks.hasLlmsFullTxt],
    ["/sitemap.xml", report.checks.hasSitemapXml],
    ["Schema.org JSON-LD", report.checks.hasJsonLd],
    [en ? `Initial HTML text (${report.checks.wordCount} chars)` : `HTML 初始正文（${report.checks.wordCount} 字符）`, report.checks.isSsrRich],
    ["Meta Description", report.checks.hasMetaDescription],
    ["Canonical Link", report.checks.hasCanonical],
  ];
  for (const [label, ok] of checkRows) {
    lines.push(`| ${label} | ${ok ? (en ? "Detected" : "已检测到") : (en ? "Not detected" : "未检测到")} |`);
  }

  lines.push("");
  lines.push(en ? "## 2. Root Robots.txt Policy Observations" : "## 2. 根路径 robots.txt 爬虫策略观察");
  lines.push("");
  lines.push(en ? "| User-Agent | Product / Engine | Root Rule |" : "| User-Agent | 对应生态 | 根路径策略 |");
  lines.push("| :--- | :--- | :--- |");
  for (const bot of report.botPermissions) {
    lines.push(
      `| \`${bot.bot}\` | ${bot.engine} | ${bot.allowed ? (en ? "No root block" : "未发现根路径拦截") : (en ? "Blocked at root" : "根路径拦截")} (${bot.rule}) |`
    );
  }

  lines.push("");
  lines.push(en ? "## 3. Tailored Remediation Snippets" : "## 3. 定制化修复代码片段");
  lines.push("");
  if (snippets.length === 0) {
    lines.push(
      en
        ? "No missing technical baseline snippets were triggered by this check. Review page factual accuracy, schema validation, and editorial cadence next."
        : "当前基础技术项均已检测到，未触发额外代码补全片段。建议下一步核验页面事实准确度、Schema 有效性及内容更新节奏。"
    );
  } else {
    for (const item of snippets) {
      lines.push(`### ${item.title} (\`${item.filename}\`)`);
      lines.push("");
      lines.push(item.summary);
      lines.push("");
      lines.push("```" + item.language);
      lines.push(item.code);
      lines.push("```");
      lines.push("");
    }
  }

  lines.push("---");
  lines.push(
    en
      ? "_Scope & Limits: Generated from live HTTP checks at request time by GeoPulse Studio. Robots policies and heuristic scores do not prove crawling, indexing, rankings, AI citations, or revenue._"
      : "_范围与声明：本清单由 GeoPulse Studio 基于请求时刻的公开页面检查生成。robots 放行状态与技术启发式评分不代表真实抓取、收录、排名、AI 引用或收入承诺。_"
  );
  return lines.join("\n");
}
