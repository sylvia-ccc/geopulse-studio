import { findUserByEmail, getDb } from "./db";
import { localizeSiteRecommendations } from "./geo/audit-localization";
import { buildIndustryPkComparison, type IndustryPkComparison } from "./geo/industry-pk";
import { generateRemediationKit } from "./geo/remediation-kit";
import { runLiveSiteGeoAudit, type SiteGeoAuditResult } from "./geo/site-auditor";
import { type SiteLanguageCode } from "./geo/site-language";
import { ensureIpGeoSchema } from "./ip-geo";
import {
  buildPersonalizedAuditEmail,
  computeLeadPriorityTier,
  createOutreachLead,
  getOutreachEmailConfig,
  getOutreachLeadById,
} from "./outreach";
import { partitionOutreachEmails } from "./outreach-email-filter";
import { searchPublicBusinessContacts } from "./public-contact-search";
import { buildShareableAuditReportUrl } from "./white-label";

// Skip self-domain, localhost, and huge search/consumer giants that are usually demo tests, not B2B prospects.
const SKIP_HARVEST_DOMAINS = new Set([
  "geo.workagentpro.com",
  "workagentpro.com",
  "localhost",
  "127.0.0.1",
  "baidu.com",
  "google.com",
  "bing.com",
  "openai.com",
  "anthropic.com",
  "perplexity.ai",
  "github.com",
  "qq.com",
  "weixin.qq.com",
  "youtube.com",
  "wikipedia.org",
  "reddit.com",
  "apple.com",
  "microsoft.com",
  "amazon.com",
  "example.com",
  "example.org",
]);

// In-process cooldown to avoid repeatedly re-crawling the same domain within 30 minutes.
const recentHarvestTimestamps = new Map<string, number>();

function cleanRootDomain(rawUrl: string): string {
  try {
    const normalized = /^https?:\/\//i.test(rawUrl.trim()) ? rawUrl.trim() : `https://${rawUrl.trim()}`;
    return new URL(normalized).hostname.replace(/^www\./i, "").toLowerCase();
  } catch {
    return "";
  }
}

export function shouldAutoHarvestDomain(rawUrl: string): boolean {
  const domain = cleanRootDomain(rawUrl);
  if (!domain || !domain.includes(".")) return false;
  if (SKIP_HARVEST_DOMAINS.has(domain)) return false;
  for (const blocked of SKIP_HARVEST_DOMAINS) {
    if (domain.endsWith(`.${blocked}`)) return false;
  }
  return true;
}

function resolveAdminOwnerId(): string | null {
  const ownerEmail =
    process.env.ADMIN_EMAIL || (process.env.NODE_ENV !== "production" ? "demo@geopulse.ai" : "");
  const admin = ownerEmail ? findUserByEmail(ownerEmail) : null;
  if (admin) return admin.id;
  const fallback = getDb()
    .prepare("SELECT id FROM users WHERE role = 'admin' ORDER BY created_at ASC LIMIT 1")
    .get() as { id?: string } | undefined;
  return fallback?.id || null;
}

function buildSnapshotFromLiveAudit(params: {
  full: SiteGeoAuditResult;
  localizedRecs: Array<{ severity: string; title: string; detail: string }>;
  industryPk: IndustryPkComparison | null;
  remediationPreview: { title: string; filename: string; code: string } | null;
  locale: "zh" | "en";
}): string {
  const { full, localizedRecs, industryPk, remediationPreview, locale } = params;
  const isEn = locale === "en";
  return JSON.stringify({
    origin: full.origin,
    targetUrl: full.targetUrl,
    overallScore: full.overallScore,
    grade: full.grade,
    ttfbMs: full.ttfbMs,
    checks: [
      {
        id: "robots",
        label: isEn ? "robots.txt AI Crawler Policy" : "robots.txt 爬虫访问协议",
        passed: full.checks.hasRobotsTxt,
        detail: isEn
          ? full.checks.hasRobotsTxt
            ? "Public /robots.txt detected"
            : "Missing /robots.txt"
          : full.checks.hasRobotsTxt
            ? "已配置公开 robots.txt"
            : "缺失 /robots.txt",
      },
      {
        id: "llms",
        label: isEn ? "/llms.txt AI Knowledge Index" : "/llms.txt AI 事实索引文件",
        passed: full.checks.hasLlmsTxt,
        detail: isEn
          ? full.checks.hasLlmsTxt
            ? "Plain-text /llms.txt deployed"
            : "Missing /llms.txt (major score gap)"
          : full.checks.hasLlmsTxt
            ? "已部署纯文本 /llms.txt"
            : "缺失 /llms.txt（核心丢分项）",
      },
      {
        id: "sitemap",
        label: isEn ? "sitemap.xml Discovery Map" : "sitemap.xml 站点地图",
        passed: full.checks.hasSitemapXml,
        detail: isEn
          ? full.checks.hasSitemapXml
            ? "/sitemap.xml accessible"
            : "Missing /sitemap.xml"
          : full.checks.hasSitemapXml
            ? "已提供 /sitemap.xml"
            : "缺失 /sitemap.xml",
      },
      {
        id: "jsonld",
        label: isEn ? "Schema.org JSON-LD Structured Data" : "Schema.org JSON-LD 结构化数据",
        passed: full.checks.hasJsonLd,
        detail: isEn
          ? full.checks.hasJsonLd
            ? "JSON-LD entity markup detected"
            : "Missing JSON-LD entity markup"
          : full.checks.hasJsonLd
            ? "已嵌入 JSON-LD 实体标记"
            : "缺失 JSON-LD 实体标记",
      },
      {
        id: "ssr",
        label: isEn ? "Server-Rendered Content Depth" : "首屏服务端渲染与文本丰度",
        passed: full.checks.isSsrRich,
        detail: isEn
          ? `~${full.checks.wordCount} readable words/chars on initial HTML`
          : `首屏直出约 ${full.checks.wordCount} 词`,
      },
    ],
    botPermissions: Object.fromEntries(
      full.botPermissions.map((b) => [b.bot, b.allowed ? "allowed" : "blocked"])
    ),
    topRecommendations: localizedRecs.slice(0, 5),
    industryPk,
    remediationPreview,
    locale,
    capturedAt: new Date().toISOString(),
  }).slice(0, 19_500);
}

/**
 * Automatically searches public business contact emails (official site, GitHub, RDAP, LinkedIn link,
 * optional search APIs) for an audited website, stores the full PDF diagnosis snapshot in `outreach_leads`,
 * and pre-drafts a tailored WorkAgent GEO email so the admin only needs 1 click to send.
 */
export async function autoHarvestAuditedDomainProspect(params: {
  fullAudit: SiteGeoAuditResult;
  baseUrl: string;
  locale?: "zh" | "en";
  force?: boolean;
}): Promise<{
  harvested: boolean;
  leadId?: string;
  domain: string;
  emailFound: string;
  emailCount: number;
  reason?: string;
}> {
  const { fullAudit, baseUrl, locale = "zh", force = false } = params;
  const domain = cleanRootDomain(fullAudit.origin || fullAudit.targetUrl);
  if (!shouldAutoHarvestDomain(fullAudit.origin || fullAudit.targetUrl)) {
    return { harvested: false, domain, emailFound: "", emailCount: 0, reason: "skipped_domain" };
  }

  const lastRun = recentHarvestTimestamps.get(domain) || 0;
  if (!force && Date.now() - lastRun < 30 * 60_000) {
    return { harvested: false, domain, emailFound: "", emailCount: 0, reason: "cooldown" };
  }
  recentHarvestTimestamps.set(domain, Date.now());

  const adminId = resolveAdminOwnerId();
  if (!adminId) {
    return { harvested: false, domain, emailFound: "", emailCount: 0, reason: "no_admin" };
  }

  ensureIpGeoSchema();
  const db = getDb();
  const existingRow = db
    .prepare(
      `SELECT id, status, email, unsubscribed FROM outreach_leads
       WHERE LOWER(website_url) LIKE ? OR LOWER(company_name) = ?
       ORDER BY updated_at DESC LIMIT 1`
    )
    .get(`%${domain}%`, domain) as
    | { id: string; status: string; email: string; unsubscribed: number }
    | undefined;

  // Never disturb already contacted, replied, won, or unsubscribed leads
  if (
    existingRow &&
    (existingRow.unsubscribed ||
      ["emailed", "contacted", "replied", "converted", "won", "unsubscribed"].includes(
        String(existingRow.status || "").toLowerCase()
      ))
  ) {
    return {
      harvested: false,
      leadId: existingRow.id,
      domain,
      emailFound: existingRow.email || "",
      emailCount: existingRow.email ? 1 : 0,
      reason: `preserved_${existingRow.status}`,
    };
  }

  // Run multi-source public business email search & website language detection
  const contactRes = await searchPublicBusinessContacts(fullAudit.origin || fullAudit.targetUrl).catch(
    () => null
  );
  const rawDiscoveredEmails = contactRes?.contacts.map((c) => c.email) || [];
  const partitioned = partitionOutreachEmails(rawDiscoveredEmails);
  const sendableEmails = partitioned.sendable.map((c) => c.email).slice(0, 4);
  const blockedCount = (contactRes?.blockedContacts.length || 0) + partitioned.blocked.length;

  const existingValidEmail =
    existingRow?.email && partitionOutreachEmails([existingRow.email]).sendable.length > 0
      ? existingRow.email.trim().toLowerCase()
      : "";
  const primaryEmail = existingValidEmail || sendableEmails[0] || "";

  // Match outreach & report language strictly to the target website's primary language
  const siteLanguage: SiteLanguageCode =
    fullAudit.detectedLanguage ||
    contactRes?.siteLanguage ||
    (locale === "en" ? "en" : "zh");
  const auditLocale: "zh" | "en" = siteLanguage === "zh" ? "zh" : "en";

  const localizedRecs = localizeSiteRecommendations(fullAudit, auditLocale);
  const missingTitles = localizedRecs.slice(0, 6).map((r) => r.title.slice(0, 160));
  const remediationKit = generateRemediationKit(fullAudit, auditLocale);
  const industryPk = buildIndustryPkComparison(fullAudit);
  const snapshotJson = buildSnapshotFromLiveAudit({
    full: fullAudit,
    localizedRecs: localizedRecs.map((r) => ({
      severity: r.severity,
      title: r.title,
      detail: r.detail,
    })),
    industryPk,
    remediationPreview: remediationKit[0]
      ? {
          title: remediationKit[0].title,
          filename: remediationKit[0].filename,
          code: remediationKit[0].code,
        }
      : null,
    locale: auditLocale,
  });

  const rawTitleName =
    contactRes?.companyName && contactRes.companyName !== domain
      ? contactRes.companyName
      : fullAudit.extractedMeta?.title?.split(/[|\-—–·]/)[0]?.trim() || domain;
  const commaParts = rawTitleName.split(/[，,]/).map((s) => s.trim()).filter(Boolean);
  const companyName =
    rawTitleName.length > 28 && commaParts.length >= 3
      ? (commaParts[commaParts.length - 1] || domain).slice(0, 40)
      : rawTitleName.slice(0, 48) || domain;

  const noteParts = [
    "自动体检收录",
    `官网语言：${siteLanguage.toUpperCase()}`,
    contactRes?.mailServerProvider ? `邮局：${contactRes.mailServerProvider}` : "",
    sendableEmails.length > 0
      ? `自动检出可发业务邮箱(${sendableEmails.length})：${sendableEmails.join(", ")}`
      : "未检出安全业务邮箱（可点「搜公开邮箱」或通过领英联系决策人）",
    blockedCount > 0 ? `已过滤合规/客服等高风险邮箱 ${blockedCount} 个` : "",
    contactRes?.linkedinCompanyUrl ? `领英：${contactRes.linkedinCompanyUrl}` : "",
  ].filter(Boolean);
  const sourceNote = noteParts.join(" | ").slice(0, 480);
  const sourceUrl = contactRes?.linkedinCompanyUrl || contactRes?.contactPageUrl || fullAudit.origin;
  const now = new Date().toISOString();

  const emailCfg = getOutreachEmailConfig();
  const tier = computeLeadPriorityTier(fullAudit.overallScore, missingTitles);

  const upsertSingleLead = (targetEmail: string, reuseLeadId?: string): string => {
    let targetLeadId = reuseLeadId || "";
    if (!targetLeadId && targetEmail) {
      const byEmail = db
        .prepare("SELECT id, status, unsubscribed FROM outreach_leads WHERE LOWER(email) = ? LIMIT 1")
        .get(targetEmail) as { id: string; status: string; unsubscribed: number } | undefined;
      if (byEmail) {
        if (
          byEmail.unsubscribed ||
          ["emailed", "contacted", "replied", "converted", "won", "unsubscribed"].includes(
            String(byEmail.status || "").toLowerCase()
          )
        ) {
          return byEmail.id;
        }
        targetLeadId = byEmail.id;
      }
    }
    if (!targetLeadId) {
      const created = createOutreachLead(adminId, {
        companyName,
        email: targetEmail,
        websiteUrl: fullAudit.origin || fullAudit.targetUrl,
        segment: "saas_growth",
        contactIntent: "audit_followup",
      });
      targetLeadId = created.id;
    }

    const baseReportUrl = targetEmail
      ? buildShareableAuditReportUrl(baseUrl, targetLeadId, targetEmail)
      : "";
    const reportUrl =
      baseReportUrl && siteLanguage !== "zh"
        ? `${baseReportUrl}${baseReportUrl.includes("?") ? "&" : "?"}lang=en`
        : baseReportUrl;

    const draft = buildPersonalizedAuditEmail({
      leadId: targetLeadId,
      companyName,
      contactName: "",
      websiteUrl: fullAudit.origin || fullAudit.targetUrl,
      segment: "saas_growth",
      auditScore: fullAudit.overallScore,
      auditGrade: fullAudit.grade,
      auditMissing: missingTitles,
      baseUrl,
      senderBrand: emailCfg.fromName || "WorkAgent GEO",
      locale: siteLanguage,
      reportUrl,
      isProactiveOutreach: true,
    });

    db.prepare(
      `UPDATE outreach_leads
       SET company_name = CASE WHEN company_name = '' THEN ? ELSE company_name END,
           email = CASE WHEN (email = '' OR ?) AND ? != '' THEN ? ELSE email END,
           site_language = ?,
           source = CASE WHEN source IN ('', 'manual') THEN 'auto_audit_harvest' ELSE source END,
           audit_score = ?,
           audit_grade = ?,
           audit_missing_json = ?,
           audit_snapshot_json = ?,
           priority_tier = ?,
           email_subject = ?,
           email_body = ?,
           status = CASE WHEN status = 'new' THEN 'audited' ELSE status END,
           source_url = ?,
           source_note = ?,
           updated_at = ?
       WHERE id = ?`
    ).run(
      companyName,
      !existingValidEmail ? 1 : 0,
      targetEmail,
      targetEmail,
      siteLanguage,
      fullAudit.overallScore,
      fullAudit.grade,
      JSON.stringify(missingTitles),
      snapshotJson,
      tier,
      draft.subject,
      draft.body,
      sourceUrl,
      sourceNote,
      now,
      targetLeadId
    );
    return targetLeadId;
  };

  const leadId = upsertSingleLead(primaryEmail, existingRow?.id || undefined);
  // Batch-ingest all other valid business emails discovered on this domain (up to 4 total)
  for (const extraEmail of sendableEmails) {
    if (extraEmail === primaryEmail) continue;
    upsertSingleLead(extraEmail);
  }

  const saved = getOutreachLeadById(leadId);
  return {
    harvested: true,
    leadId,
    domain,
    emailFound: saved?.email || primaryEmail,
    emailCount: sendableEmails.length,
  };
}

/**
 * Batch-harvests recent external audited domains from telemetry_events & visitor_sessions
 * that haven't been added to outreach_leads yet (bounded to `limit` sites per run).
 */
export async function syncHistoricalAuditedProspects(
  baseUrl: string,
  limit = 8
): Promise<{
  scannedCount: number;
  harvestedCount: number;
  withEmailCount: number;
  results: Array<{ domain: string; emailFound: string; score: number }>;
}> {
  const db = getDb();
  const since = new Date(Date.now() - 30 * 86400_000).toISOString();

  const candidateUrls = new Map<string, string>();

  // 1. Pull domains from visitor_sessions
  const sessRows = db
    .prepare(
      "SELECT audited_domains_json FROM visitor_sessions WHERE updated_at >= ? AND audited_domains_json != '[]' ORDER BY updated_at DESC LIMIT 60"
    )
    .all(since) as Array<{ audited_domains_json?: string }>;
  for (const row of sessRows) {
    try {
      const list = JSON.parse(String(row.audited_domains_json || "[]")) as Array<{
        url?: string;
        domain?: string;
      }>;
      for (const item of list) {
        const u = item.url || (item.domain ? `https://${item.domain}` : "");
        const dom = cleanRootDomain(u);
        if (dom && shouldAutoHarvestDomain(u) && !candidateUrls.has(dom)) {
          candidateUrls.set(dom, u);
        }
      }
    } catch {
      // ignore malformed json
    }
  }

  // 2. Pull domains from telemetry_events public_audit
  const telRows = db
    .prepare(
      "SELECT meta FROM telemetry_events WHERE event_type = 'public_audit' AND created_at >= ? ORDER BY created_at DESC LIMIT 80"
    )
    .all(since) as Array<{ meta?: string }>;
  for (const row of telRows) {
    const m = String(row.meta || "").match(/^site:(https?:\/\/[^\s(]+)/i);
    if (!m?.[1]) continue;
    const dom = cleanRootDomain(m[1]);
    if (dom && shouldAutoHarvestDomain(m[1]) && !candidateUrls.has(dom)) {
      candidateUrls.set(dom, m[1]);
    }
  }

  // Skip domains that already have an email in outreach_leads
  const existingLeads = db
    .prepare("SELECT website_url, email FROM outreach_leads WHERE website_url != ''")
    .all() as Array<{ website_url: string; email: string }>;
  const existingWithEmail = new Set(
    existingLeads
      .filter((l) => Boolean(l.email?.trim()))
      .map((l) => cleanRootDomain(l.website_url))
      .filter(Boolean)
  );

  const targets = Array.from(candidateUrls.entries())
    .filter(([dom]) => !existingWithEmail.has(dom))
    .slice(0, Math.max(1, Math.min(12, limit)));

  const results: Array<{ domain: string; emailFound: string; score: number }> = [];
  let harvestedCount = 0;
  let withEmailCount = 0;

  for (const [domain, url] of targets) {
    try {
      const audit = await runLiveSiteGeoAudit(url);
      const res = await autoHarvestAuditedDomainProspect({
        fullAudit: audit,
        baseUrl,
        locale: audit.detectedLanguage === "zh" ? "zh" : "en",
        force: true,
      });
      if (res.harvested) {
        harvestedCount++;
        if (res.emailFound) withEmailCount++;
        results.push({
          domain,
          emailFound: res.emailFound,
          score: audit.overallScore,
        });
      }
    } catch {
      // Skip unreachable sites cleanly
    }
  }

  return {
    scannedCount: targets.length,
    harvestedCount,
    withEmailCount,
    results,
  };
}
