import crypto from "crypto";
import type {
  AcquisitionAttribution,
  OutreachEmailConfig,
  OutreachLead,
  OutreachSegment,
} from "@/types/geo";
import { decryptSecret, encryptSecret } from "./crypto-vault";
import { findUserByEmail, findUserById, getCommercialSiteSettings, getDb, newId } from "./db";
import { runLiveSiteGeoAudit } from "./geo/site-auditor";
import { assertSafeExternalUrl } from "./ssrf";
import { recordTelemetryEvent } from "./telemetry";
import { getSessionSecret } from "./auth";
import { EMPTY_ATTRIBUTION, sanitizeAttribution } from "./attribution";
import { buildShareableAuditReportUrl } from "./white-label";
import { classifyOutreachEmail } from "./outreach-email-filter";
import {
  buildNonZhEnOutreachEmail,
  normalizeSiteLanguageCode,
  type SiteLanguageCode,
} from "./geo/site-language";
import { ensureIpGeoSchema } from "./ip-geo";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function getUnsubSecret(): string {
  return getSessionSecret();
}

export function signLeadClickToken(leadId: string): string {
  return crypto
    .createHmac("sha256", getUnsubSecret())
    .update(`click:${leadId}`)
    .digest("base64url")
    .slice(0, 20);
}

export function verifyLeadClickToken(leadId: string, sig: string): boolean {
  if (!leadId || !sig) return false;
  const expected = signLeadClickToken(leadId);
  const a = Buffer.from(expected, "utf-8");
  const b = Buffer.from(sig.trim(), "utf-8");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function computeLeadPriorityTier(score: number | null, missing: string[]): "A" | "B" | "C" {
  if (score == null) return "B";
  const blocksBots = missing.some((m) => /blocks/i.test(m));
  if (score < 65 || blocksBots) return "A";
  if (score < 85) return "B";
  return "C";
}

export function recordLeadAuditClick(leadId: string, sig: string): boolean {
  if (!verifyLeadClickToken(leadId, sig)) return false;
  const existing = getOutreachLeadById(leadId);
  if (!existing) return false;
  const now = new Date().toISOString();
  getDb()
    .prepare(
      `UPDATE outreach_leads
       SET click_count = COALESCE(click_count, 0) + 1, last_clicked_at = ?, updated_at = ?
       WHERE id = ?`
    )
    .run(now, now, leadId);
  recordTelemetryEvent({
    eventType: "outreach_click",
    path: "/audit",
    meta: "Signed audit link requested; human identity not verified",
  });
  return true;
}

export function signUnsubscribeToken(email: string): string {
  return crypto
    .createHmac("sha256", getUnsubSecret())
    .update(`unsub:${email.toLowerCase().trim()}`)
    .digest("base64url")
    .slice(0, 28);
}

export function verifyUnsubscribeToken(email: string, token: string): boolean {
  if (!email || !token) return false;
  const expected = signUnsubscribeToken(email);
  const a = Buffer.from(expected, "utf-8");
  const b = Buffer.from(token.trim(), "utf-8");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function buildUnsubscribeUrl(baseUrl: string, email: string): string {
  const clean = email.toLowerCase().trim();
  const token = signUnsubscribeToken(clean);
  return `${baseUrl.replace(/\/$/, "")}/api/outreach/unsubscribe?email=${encodeURIComponent(clean)}&token=${encodeURIComponent(token)}`;
}

// ---------------- Encrypted Email Provider Config ----------------

function getSiteVal(key: string): string {
  const row = getDb().prepare("SELECT value FROM site_settings WHERE key = ?").get(key);
  return row ? String(row.value) : "";
}

function setSiteVal(key: string, value: string) {
  getDb()
    .prepare(
      `INSERT INTO site_settings (key, value) VALUES (?, ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value`
    )
    .run(key, value);
}

export function countOutreachSentToday(userId?: string): number {
  const dayStart = `${new Date().toISOString().slice(0, 10)}T00:00:00.000Z`;
  const sql = "SELECT COUNT(*) AS cnt FROM email_send_attempts WHERE created_at >= ?";
  const row = userId
    ? getDb().prepare(`${sql} AND user_id = ?`).get(dayStart, userId)
    : getDb().prepare(sql).get(dayStart);
  return Number(row?.cnt || 0);
}

export function normalizeEmailSenderName(raw: string | undefined | null): string {
  const clean = (raw || "").trim();
  if (!clean || /^geopulse(?:\s+(?:studio|research))?$/i.test(clean)) {
    return "WorkAgent GEO";
  }
  return clean;
}

export function getOutreachEmailConfig(userId?: string): OutreachEmailConfig & { apiKeySecret: string } {
  const rawProvider = getSiteVal("outreach_provider") || "none";
  const provider = (["none", "resend", "brevo", "webhook"].includes(rawProvider)
    ? rawProvider
    : "none") as OutreachEmailConfig["provider"];
  const encKey = getSiteVal("outreach_apiKey_enc");
  const apiKeySecret = encKey ? decryptSecret(encKey) : "";
  const rawLimit = Number(getSiteVal("outreach_dailyLimit") || 20);
  const dailyLimit = Math.max(1, Math.min(100, Number.isFinite(rawLimit) ? rawLimit : 20));

  return {
    provider,
    fromName: normalizeEmailSenderName(getSiteVal("outreach_fromName")),
    fromEmail: getSiteVal("outreach_fromEmail") || "",
    replyTo: getSiteVal("outreach_replyTo") || "",
    webhookUrl: getSiteVal("outreach_webhookUrl") || "",
    dailyLimit,
    hasApiKey: Boolean(apiKeySecret),
    sentToday: countOutreachSentToday(userId),
    apiKeySecret,
  };
}

export function sanitizeOutreachConfig(
  cfg: OutreachEmailConfig & { apiKeySecret?: string }
): OutreachEmailConfig {
  const { apiKeySecret: _secret, ...safe } = cfg;
  return safe;
}

export function updateOutreachEmailConfig(
  updates: Partial<{
    provider: OutreachEmailConfig["provider"];
    fromName: string;
    fromEmail: string;
    replyTo: string;
    webhookUrl: string;
    dailyLimit: number;
    apiKey: string;
  }>
): OutreachEmailConfig {
  if (updates.provider !== undefined) setSiteVal("outreach_provider", updates.provider);
  if (updates.fromName !== undefined) {
    setSiteVal("outreach_fromName", normalizeEmailSenderName(updates.fromName));
  }
  if (updates.fromEmail !== undefined) setSiteVal("outreach_fromEmail", updates.fromEmail.trim());
  if (updates.replyTo !== undefined) setSiteVal("outreach_replyTo", updates.replyTo.trim());
  if (updates.webhookUrl !== undefined) setSiteVal("outreach_webhookUrl", updates.webhookUrl.trim());
  if (updates.dailyLimit !== undefined) {
    const clamped = Math.max(1, Math.min(100, Math.round(updates.dailyLimit)));
    setSiteVal("outreach_dailyLimit", String(clamped));
  }
  if (updates.apiKey !== undefined && updates.apiKey.trim()) {
    setSiteVal("outreach_apiKey_enc", encryptSecret(updates.apiKey.trim()));
  }
  return sanitizeOutreachConfig(getOutreachEmailConfig());
}

// ---------------- Leads CRUD & Unsubscribe / Suppression Blacklist ----------------

export function getEmailSuppressionReason(email: string): string {
  const clean = email.toLowerCase().trim();
  if (!clean) return "";
  const supRow = getDb()
    .prepare("SELECT reason FROM email_suppressions WHERE LOWER(email) = ? LIMIT 1")
    .get(clean);
  if (supRow?.reason) return String(supRow.reason);
  const globalOpt = getDb()
    .prepare("SELECT value FROM site_settings WHERE key = ?")
    .get(`unsub_blacklist:${clean}`);
  if (globalOpt) return "unsubscribed";
  const leadOpt = getDb()
    .prepare("SELECT id FROM outreach_leads WHERE LOWER(email) = ? AND unsubscribed = 1 LIMIT 1")
    .get(clean);
  return leadOpt ? "unsubscribed" : "";
}

export function isEmailUnsubscribed(email: string): boolean {
  return Boolean(getEmailSuppressionReason(email));
}

export function markEmailUnsubscribed(email: string, reason = "unsubscribed"): number {
  const clean = email.toLowerCase().trim();
  if (!clean) return 0;
  const now = new Date().toISOString();
  setSiteVal(`unsub_blacklist:${clean}`, now);
  getDb()
    .prepare(
      `INSERT INTO email_suppressions (email, reason, created_at)
       VALUES (?, ?, ?)
       ON CONFLICT(email) DO UPDATE SET reason = excluded.reason, created_at = excluded.created_at`
    )
    .run(clean, reason.slice(0, 64), now);
  const res = getDb()
    .prepare(
      `UPDATE outreach_leads SET unsubscribed = 1, status = 'unsubscribed', updated_at = ?
       WHERE LOWER(email) = ?`
    )
    .run(now, clean);
  return Number(res.changes || 0);
}

function mapLead(row: Record<string, unknown>): OutreachLead {
  let auditMissing: string[] = [];
  try {
    auditMissing = JSON.parse(String(row.audit_missing_json || "[]"));
  } catch {
    auditMissing = [];
  }
  let attribution: AcquisitionAttribution = { ...EMPTY_ATTRIBUTION };
  try {
    attribution = sanitizeAttribution(JSON.parse(String(row.attribution_json || "{}")));
  } catch {
    attribution = { ...EMPTY_ATTRIBUTION };
  }
  const email = String(row.email || "");
  const suppressionReason = email ? getEmailSuppressionReason(email) : "";
  return {
    id: String(row.id),
    userId: String(row.user_id),
    companyName: String(row.company_name),
    contactName: String(row.contact_name || ""),
    email,
    websiteUrl: String(row.website_url || ""),
    segment: String(row.segment || "agency_white_label") as OutreachSegment,
    source: (["inbound_audit", "visitor_radar", "auto_audit_harvest"].includes(
      String(row.source || "manual")
    )
      ? String(row.source)
      : "manual") as OutreachLead["source"],
    sourceUrl: String(row.source_url || ""),
    sourceNote: String(row.source_note || ""),
    contactIntent:
      String(row.contact_intent || "") === "agency_pilot" ? "agency_pilot" : "audit_followup",
    attribution,
    suppressionReason: suppressionReason || undefined,
    priorityTier: (["A", "B", "C"].includes(String(row.priority_tier || ""))
      ? String(row.priority_tier)
      : "") as OutreachLead["priorityTier"],
    auditScore: row.audit_score != null ? Number(row.audit_score) : null,
    auditGrade: String(row.audit_grade || ""),
    auditMissing,
    emailSubject: String(row.email_subject || ""),
    emailBody: String(row.email_body || ""),
    status: String(row.status || "new") as OutreachLead["status"],
    clickCount: Number(row.click_count || 0),
    lastClickedAt: row.last_clicked_at ? String(row.last_clicked_at) : null,
    followupCount: Number(row.followup_count || 0),
    lastSentAt: row.last_sent_at ? String(row.last_sent_at) : null,
    consentStatus: row.consent_status === "opted_in" ? "opted_in" : "unknown",
    consentEvidence: String(row.consent_evidence || ""),
    approvedAt: row.approved_at ? String(row.approved_at) : null,
    approvalHash: String(row.approval_hash || ""),
    unsubscribed: Boolean(row.unsubscribed) || Boolean(suppressionReason),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

export function listOutreachLeads(userId: string): OutreachLead[] {
  const rows = getDb()
    .prepare(
      `SELECT * FROM outreach_leads
       WHERE user_id = ?
       ORDER BY
         CASE WHEN click_count > 0 THEN 0 ELSE 1 END,
         CASE priority_tier WHEN 'A' THEN 0 WHEN 'B' THEN 1 WHEN 'C' THEN 2 ELSE 3 END,
         updated_at DESC
       LIMIT 200`
    )
    .all(userId);
  return rows.map(mapLead);
}

export function getOutreachLeadById(id: string): OutreachLead | null {
  const row = getDb().prepare("SELECT * FROM outreach_leads WHERE id = ?").get(id);
  return row ? mapLead(row) : null;
}

export function createOutreachLead(
  userId: string,
  data: {
    companyName: string;
    contactName?: string;
    email?: string;
    websiteUrl?: string;
    segment?: OutreachSegment;
    sourceUrl?: string;
    sourceNote?: string;
    contactIntent?: "audit_followup" | "agency_pilot";
    attribution?: Partial<AcquisitionAttribution>;
  }
): OutreachLead {
  const id = newId("lead");
  const now = new Date().toISOString();
  const cleanEmail = (data.email || "").toLowerCase().trim();
  const unsub = cleanEmail && isEmailUnsubscribed(cleanEmail) ? 1 : 0;
  const cleanAttr = sanitizeAttribution(data.attribution);
  getDb()
    .prepare(
      `INSERT INTO outreach_leads (
        id, user_id, company_name, contact_name, email, website_url, segment,
        source_url, source_note, contact_intent, attribution_json,
        audit_score, audit_grade, audit_missing_json, email_subject, email_body,
        status, unsubscribed, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, '', '[]', '', '', ?, ?, ?, ?)`
    )
    .run(
      id,
      userId,
      data.companyName.trim(),
      (data.contactName || "").trim(),
      cleanEmail,
      (data.websiteUrl || "").trim(),
      data.segment || "agency_white_label",
      (data.sourceUrl || "").trim().slice(0, 300),
      (data.sourceNote || "").trim().slice(0, 600),
      data.contactIntent === "agency_pilot" ? "agency_pilot" : "audit_followup",
      JSON.stringify(cleanAttr),
      unsub ? "unsubscribed" : "new",
      unsub,
      now,
      now
    );
  return getOutreachLeadById(id)!;
}

export function updateOutreachLead(
  id: string,
  userId: string,
  updates: Partial<{
    companyName: string;
    contactName: string;
    email: string;
    websiteUrl: string;
    segment: OutreachSegment;
    sourceUrl: string;
    sourceNote: string;
    contactIntent: "audit_followup" | "agency_pilot";
    emailSubject: string;
    emailBody: string;
    status: OutreachLead["status"];
    consentStatus: OutreachLead["consentStatus"];
    consentEvidence: string;
  }>
): OutreachLead | null {
  const existing = getOutreachLeadById(id);
  if (!existing || existing.userId !== userId) return null;
  const now = new Date().toISOString();
  const nextEmail =
    updates.email !== undefined ? updates.email.toLowerCase().trim() : existing.email;
  const suppressed = Boolean(nextEmail && isEmailUnsubscribed(nextEmail));
  const nextStatus = suppressed ? "unsubscribed" : (updates.status ?? existing.status);

  getDb()
    .prepare(
      `UPDATE outreach_leads SET
        company_name = ?, contact_name = ?, email = ?, website_url = ?, segment = ?,
        source_url = ?, source_note = ?, contact_intent = ?,
        email_subject = ?, email_body = ?, status = ?, unsubscribed = ?,
        consent_status = ?, consent_evidence = ?,
        approved_at = NULL, approval_hash = '', updated_at = ?
       WHERE id = ?`
    )
    .run(
      updates.companyName ?? existing.companyName,
      updates.contactName ?? existing.contactName,
      nextEmail,
      updates.websiteUrl ?? existing.websiteUrl,
      updates.segment ?? existing.segment,
      (updates.sourceUrl ?? existing.sourceUrl).trim().slice(0, 300),
      (updates.sourceNote ?? existing.sourceNote).trim().slice(0, 600),
      updates.contactIntent ?? existing.contactIntent,
      updates.emailSubject ?? existing.emailSubject,
      updates.emailBody ?? existing.emailBody,
      nextStatus,
      suppressed ? 1 : 0,
      updates.consentStatus ?? existing.consentStatus,
      (updates.consentEvidence ?? existing.consentEvidence).slice(0, 1000),
      now,
      id
    );
  return getOutreachLeadById(id);
}

export function deleteOutreachLead(id: string, userId: string): boolean {
  const res = getDb()
    .prepare("DELETE FROM outreach_leads WHERE id = ? AND user_id = ?")
    .run(id, userId);
  return res.changes > 0;
}

// ---------------- Value-First Personalized Audit Email Generator ----------------

export function buildPersonalizedAuditEmail(params: {
  leadId?: string;
  companyName: string;
  contactName: string;
  websiteUrl: string;
  segment: OutreachSegment;
  auditScore: number;
  auditGrade: string;
  auditMissing: string[];
  baseUrl: string;
  senderBrand: string;
  locale?: SiteLanguageCode;
  reportUrl?: string;
  isProactiveOutreach?: boolean;
}): { subject: string; body: string } {
  const brand = normalizeEmailSenderName(params.senderBrand);
  const cleanBase = params.baseUrl.replace(/\/$/, "");
  const lang: SiteLanguageCode = params.locale ? normalizeSiteLanguageCode(params.locale) : "en";
  const isZh = lang === "zh";
  const greeting = isZh
    ? params.contactName
      ? `${params.contactName}，你好：`
      : `${params.companyName} 团队，你好：`
    : params.contactName
      ? `Hi ${params.contactName},`
      : `Hi ${params.companyName} team,`;
  const domain = params.websiteUrl.replace(/^https?:\/\//i, "").replace(/\/.*$/, "") || params.companyName;
  const trackParams = params.leadId
    ? `&lid=${encodeURIComponent(params.leadId)}&lsig=${encodeURIComponent(signLeadClickToken(params.leadId))}`
    : "";
  const liveAuditLink = params.websiteUrl
    ? `${cleanBase}/audit?url=${encodeURIComponent(params.websiteUrl)}&auto=1${isZh ? "" : "&lang=en"}&utm_source=outreach&utm_medium=email${trackParams}`
    : `${cleanBase}/audit${isZh ? "" : "?lang=en"}&utm_source=outreach&utm_medium=email`;
  const localizedReportUrl = params.reportUrl
    ? !isZh && !/[?&]lang=/i.test(params.reportUrl)
      ? `${params.reportUrl}${params.reportUrl.includes("?") ? "&" : "?"}lang=en`
      : params.reportUrl
    : "";

  if (lang !== "zh" && lang !== "en") {
    return buildNonZhEnOutreachEmail({
      lang,
      companyName: params.companyName || domain,
      domain,
      auditScore: params.auditScore,
      auditGrade: params.auditGrade,
      auditMissing: params.auditMissing,
      reportUrl: localizedReportUrl,
      liveAuditLink,
      pricingUrl: `${cleanBase}/?lang=en&utm_source=email_report&utm_medium=email#pricing`,
      senderBrand: brand,
    });
  }

  const gapsList =
    params.auditMissing.length > 0
      ? params.auditMissing.map((m) => `- ${m}`).join("\n")
      : isZh
        ? "- 本次基础技术检查未发现明显缺失项"
        : "- No missing checks identified in this limited technical audit";

  const starterFixKit = isZh
    ? `--- 复制即用修复模板 1：/robots.txt（放行 AI 检索爬虫） ---
User-agent: OAI-SearchBot
Allow: /
User-agent: PerplexityBot
Allow: /
User-agent: GPTBot
Allow: /
User-agent: ClaudeBot
Allow: /
Sitemap: https://${domain}/sitemap.xml

--- 复制即用修复模板 2：/llms.txt（放在网站根目录） ---
# ${params.companyName || domain}
> 一句话清晰描述你们的核心产品、服务对象与核心优势。

## 核心页面
- 官网首页：https://${domain}/
- 产品与价格：https://${domain}/pricing
- 常见问题与指南：https://${domain}/docs`
    : `--- Copy-Paste Fix 1: /robots.txt (Allow Live AI Search Crawlers) ---
User-agent: OAI-SearchBot
Allow: /
User-agent: PerplexityBot
Allow: /
User-agent: GPTBot
Allow: /
User-agent: ClaudeBot
Allow: /
Sitemap: https://${domain}/sitemap.xml

--- Copy-Paste Fix 2: /llms.txt (Place at site root) ---
# ${params.companyName || domain}
> Concise 1-sentence factual description of what you offer and who you serve.

## Key Pages
- Home: https://${domain}/
- Pricing & Plans: https://${domain}/pricing
- Docs & FAQs: https://${domain}/docs`;

  if (isZh) {
    const trialUrl = `${cleanBase}/audit?mode=article&utm_source=email_report&utm_medium=email`;
    const pricingUrl = `${cleanBase}/?utm_source=email_report&utm_medium=email#pricing`;
    const pdfBlock = params.reportUrl
      ? `\n【专属完整诊断报告（支持一键导出 / 打印 PDF，可直接转发给研发或老板）】\n${params.reportUrl}\n`
      : "";
    const openingZh = params.isProactiveOutreach
      ? `我们刚通过 ${brand} 为贵司官网 ${domain} 完成了一次 2026 主流 AI 搜索引擎（ChatGPT / DeepSeek / 豆包 / Perplexity）收录技术检测（当前得分 ${params.auditScore}/100，${params.auditGrade} 级；评分反映公开页面技术可读性配置，不代表排名或引用保证）：`
      : `感谢你在 ${brand} 完成官网 AI 收录体检并订阅完整诊断报告。以下是针对 ${domain} 的实时公开检测结果（当前得分 ${params.auditScore}/100，${params.auditGrade} 级；评分反映公开页面技术可读性配置，不代表排名或引用保证）：`;
    return {
      subject: `【专属修复包 · 可存PDF】${domain} AI 收录诊断报告（${params.auditScore}/100）`,
      body: `${greeting}

${openingZh}
${pdfBlock}
【本次检测出的待优先修复项】
${gapsList}

【直接可复制上线的定制修复代码包（3 分钟提分）】
${starterFixKit}

修复上线后，点击下方链接即可免费一键复测最新得分：
${liveAuditLink}

下一步加速（告别手动发帖，抢占 DeepSeek / 豆包 / ChatGPT 推荐位）：
1. 免费试写 3 篇行业 GEO 推广稿（无需登录）：${trialUrl}
2. 省心代做：¥499 官网 GEO 代部署到 95+ 分，或一次性 ¥7 体验包（可 AI 写 5 篇行业文或发 1 篇永久高权收录页，不续费）：${pricingUrl}

此致，
${brand} 团队`,
    };
  }

  if (params.segment === "strategic_acquirer") {
    return {
      subject: `Technical AI crawler audit for ${domain} (${params.auditScore}/100) + open-source GEO workflow`,
      body: `${greeting}

I ran a technical AI crawler audit on ${domain} using ${brand} — it currently scores ${params.auditScore}/100 (Grade ${params.auditGrade}):
${gapsList}

Live interactive audit (free, no login): ${liveAuditLink}

Context: I built ${brand} (MIT open-source, Next.js 15 + TypeScript) combining technical crawler auditing, /llms.txt + JSON-LD hosting, white-label client reports, and configured official-API syndication (DEV.to, Bluesky, GitHub Pages, Qiita, Ghost, WordPress). Technical scores do not guarantee indexing or AI citations.

If your roadmap includes adding self-hosted GEO audit or client reporting capabilities, happy to share our technical overview or a walkthrough.

Best regards,
${brand} Team
Live Site: ${cleanBase}
GitHub: https://github.com/sylvia-ccc/geopulse-studio`,
    };
  }

  if (params.segment === "saas_growth") {
    const pdfLineEn = localizedReportUrl
      ? `\nFull Printable PDF Diagnosis Report (shareable with your team):\n${localizedReportUrl}\n`
      : "";
    const openingEn = params.isProactiveOutreach
      ? `We just ran a live AI Search crawl & citation readiness audit on ${domain} via ${brand}. Current score: ${params.auditScore}/100 (Grade ${params.auditGrade}; reflects public technical readiness signals, not guaranteed rankings or citations).`
      : `Thanks for running an AI Search crawl check on ${domain} via ${brand}. Current score: ${params.auditScore}/100 (Grade ${params.auditGrade}; reflects public technical readiness signals, not guaranteed rankings or citations).`;
    return {
      subject: `[Free Fix Kit] ${domain} scored ${params.auditScore}/100 on AI Search readiness`,
      body: `${greeting}

${openingEn}
${pdfLineEn}
Technical findings to review:
${gapsList}

Ready-to-paste starter fix templates:
${starterFixKit}

Re-test your domain live anytime free (no login required):
${liveAuditLink}

Want to test the full AI GEO workflow with zero recurring billing? Try our one-time $1 Starter Pack (write 5 AI GEO articles with zero API key setup, or publish 1 permanent /llms.txt-indexed page — combined with 6 free signup credits = 3 AI articles + 1 live indexed page): ${cleanBase}/?lang=en&utm_source=email_report&utm_medium=email#pricing

Best,
${brand} Team`,
    };
  }

  // Default: agency_white_label; willingness to pay remains to be validated.
  const agencyPdfLine = localizedReportUrl
    ? `\nPrintable PDF Diagnosis Report:\n${localizedReportUrl}\n`
    : "";
  return {
    subject: `Technical AI Search Audit for ${domain} (${params.auditScore}/100) — white-label GEO reporting`,
    body: `${greeting}

I ran a technical site audit on ${domain} — it scored ${params.auditScore}/100 (Grade ${params.auditGrade}), with a few technical findings to review:
${gapsList}
${agencyPdfLine}
View the interactive audit & copy-ready fix snippets free:
${liveAuditLink}

We built ${brand} to help agencies inspect crawl settings, share branded client reports, and publish through supported official APIs. Audit scores describe technical checks; they do not guarantee indexing, AI mentions, or revenue.

Open to testing a free white-label workspace for one of your clients?
Free Audit: ${cleanBase}/audit?lang=en

Best regards,
${brand} Team`,
  };
}

export async function auditLeadAndGenerateDraft(
  leadId: string,
  userId: string,
  baseUrl: string
): Promise<{ ok: true; lead: OutreachLead } | { ok: false; error: string }> {
  const lead = getOutreachLeadById(leadId);
  if (!lead || lead.userId !== userId) {
    return { ok: false, error: "线索不存在或无权操作" };
  }
  if (!lead.websiteUrl.trim()) {
    return { ok: false, error: "该线索未填写官网 URL，无法执行 AI 爬虫体检" };
  }

  const normalizedUrl = /^https?:\/\//i.test(lead.websiteUrl.trim())
    ? lead.websiteUrl.trim()
    : `https://${lead.websiteUrl.trim()}`;

  try {
    const report = await runLiveSiteGeoAudit(normalizedUrl);
    const missing: string[] = [];
    if (!report.checks.hasLlmsTxt) missing.push("Missing /llms.txt LLM knowledge index");
    if (!report.checks.hasJsonLd) missing.push("Missing Schema.org JSON-LD (Organization/Product/FAQPage)");
    if (!report.checks.hasRobotsTxt) missing.push("Missing explicit /robots.txt AI crawler allow rules");
    if (!report.checks.isSsrRich) missing.push(`Low SSR readable copy (${report.checks.wordCount} chars)`);
    for (const bot of report.botPermissions) {
      if (!bot.allowed) missing.push(`Robots policy blocks ${bot.bot} (${bot.engine})`);
    }
    if (missing.length === 0) {
      missing.push("No missing technical checks identified; review content accuracy and customer needs next");
    }

    const siteCfg = getCommercialSiteSettings();
    const detectedLang: SiteLanguageCode = report.detectedLanguage || "en";
    const priorityTier = computeLeadPriorityTier(report.overallScore, missing);
    const draft = buildPersonalizedAuditEmail({
      leadId: lead.id,
      companyName: lead.companyName,
      contactName: lead.contactName,
      websiteUrl: normalizedUrl,
      segment: lead.segment,
      auditScore: report.overallScore,
      auditGrade: report.grade,
      auditMissing: missing.slice(0, 4),
      baseUrl,
      senderBrand: siteCfg.brandTitle || "WorkAgent GEO",
      locale: detectedLang,
      isProactiveOutreach: lead.source !== "inbound_audit",
    });

    ensureIpGeoSchema();
    const now = new Date().toISOString();
    getDb()
      .prepare(
        `UPDATE outreach_leads SET
          website_url = ?, site_language = ?, priority_tier = ?, audit_score = ?, audit_grade = ?, audit_missing_json = ?,
          email_subject = ?, email_body = ?, approved_at = NULL, approval_hash = '',
          status = CASE WHEN status = 'new' THEN 'audited' ELSE status END,
          updated_at = ?
         WHERE id = ?`
      )
      .run(
        normalizedUrl,
        detectedLang,
        priorityTier,
        report.overallScore,
        report.grade,
        JSON.stringify(missing.slice(0, 5)),
        draft.subject,
        draft.body,
        now,
        lead.id
      );

    return { ok: true, lead: getOutreachLeadById(lead.id)! };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "目标网站体检请求失败",
    };
  }
}

export function draftFollowupForLead(
  leadId: string,
  userId: string,
  baseUrl: string
): { ok: true; lead: OutreachLead } | { ok: false; error: string } {
  const lead = getOutreachLeadById(leadId);
  if (!lead || lead.userId !== userId) return { ok: false, error: "线索不存在" };

  const cleanBase = baseUrl.replace(/\/$/, "");
  const siteCfg = getCommercialSiteSettings();
  const brand = siteCfg.brandTitle || "WorkAgent GEO";
  const domain = lead.websiteUrl.replace(/^https?:\/\//i, "").replace(/\/.*$/, "") || lead.companyName;
  const greeting = lead.contactName ? `Hi ${lead.contactName},` : `Hi ${lead.companyName} team,`;
  const clicked = lead.clickCount > 0;
  const auditUrl = lead.websiteUrl
    ? `${cleanBase}/audit?url=${encodeURIComponent(lead.websiteUrl)}&auto=1&lang=en&utm_source=outreach&utm_medium=email&lid=${encodeURIComponent(lead.id)}&lsig=${encodeURIComponent(signLeadClickToken(lead.id))}`
    : `${cleanBase}/audit?lang=en&utm_source=outreach&utm_medium=email`;

  const subject = clicked
    ? `Re: ${domain} AI Search Audit (${lead.auditScore ?? "--"}/100) — technical fix checklist`
    : `Quick follow-up: ${domain} technical readiness score (${lead.auditScore ?? "--"}/100)`;

  const body = clicked
    ? `${greeting}

Following up with the technical audit for ${domain} (${lead.auditScore ?? "--"}/100). This score covers crawl settings and structured content; it does not measure actual AI mentions.

If helpful, I can share the robots.txt + /llms.txt + JSON-LD fix checklist for ${domain} or set up a white-label sample report you can review.

Link again: ${auditUrl}

Best,
${brand} Team`
    : `${greeting}

Quick bump on the free technical audit I ran for ${domain} (${lead.auditScore ?? "--"}/100). The first finding to review is: ${lead.auditMissing[0] || "crawl settings and structured content"}. Any change should be checked against your crawler and content policies; citation improvements are not guaranteed.

Full live report (no login): ${auditUrl}

Happy to share a brief walkthrough if technical AI search readiness is on your roadmap.

Best,
${brand} Team`;

  const now = new Date().toISOString();
  getDb()
    .prepare(
      `UPDATE outreach_leads SET email_subject = ?, email_body = ?, approved_at = NULL, approval_hash = '', followup_count = COALESCE(followup_count, 0) + 1, updated_at = ? WHERE id = ?`
    )
    .run(subject, body, now, lead.id);

  return { ok: true, lead: getOutreachLeadById(lead.id)! };
}

export interface StoredAuditSnapshot {
  origin?: string;
  targetUrl?: string;
  overallScore?: number;
  grade?: string;
  ttfbMs?: number;
  checks?: Array<{ id?: string; label: string; passed: boolean; detail: string }>;
  botPermissions?: Record<string, string>;
  topRecommendations?: Array<{ severity: string; title: string; detail: string }>;
  industryPk?: {
    sectorNameZh: string;
    sectorNameEn: string;
    leaderName: string;
    leaderDomain: string;
    leaderScore: number;
    sectorAvgScore: number;
    scoreGap: number;
    potentialScore: number;
    businessSummaryZh: string;
    businessSummaryEn: string;
  } | null;
  remediationPreview?: {
    title: string;
    filename: string;
    code: string;
  } | null;
  locale?: "en" | "zh";
  capturedAt?: string;
}

export function getOutreachLeadAuditSnapshot(leadId: string): StoredAuditSnapshot | null {
  const row = getDb()
    .prepare("SELECT audit_snapshot_json FROM outreach_leads WHERE id = ?")
    .get(leadId) as { audit_snapshot_json?: string } | undefined;
  if (!row?.audit_snapshot_json) return null;
  try {
    return JSON.parse(String(row.audit_snapshot_json)) as StoredAuditSnapshot;
  } catch {
    return null;
  }
}

export function captureInboundAuditLead(params: {
  email: string;
  websiteUrl: string;
  companyName?: string;
  auditScore?: number | null;
  auditGrade?: string;
  auditMissing?: string[];
  auditSnapshotJson?: string;
  baseUrl: string;
  consent: true;
  consentEvidence?: string;
  contactIntent?: "audit_followup" | "agency_pilot";
  attribution?: Partial<AcquisitionAttribution>;
  telemetryHeaders?: Pick<Headers, "get">;
}): OutreachLead | null {
  if (params.consent !== true) return null;
  const ownerEmail =
    process.env.ADMIN_EMAIL || (process.env.NODE_ENV !== "production" ? "demo@geopulse.ai" : "");
  const admin = ownerEmail ? findUserByEmail(ownerEmail) : null;
  if (!admin) return null;
  const cleanEmail = params.email.toLowerCase().trim();
  const cleanAttr = sanitizeAttribution(params.attribution);
  const intent = params.contactIntent === "agency_pilot" ? "agency_pilot" : "audit_followup";
  const safeSnapshot =
    typeof params.auditSnapshotJson === "string" && params.auditSnapshotJson.length <= 20_000
      ? params.auditSnapshotJson
      : "";
  const now = new Date().toISOString();

  // Never overwrite a previously approved draft or remove an unsubscribe suppression.
  const existingRow = getDb()
    .prepare("SELECT id FROM outreach_leads WHERE user_id = ? AND LOWER(email) = ? LIMIT 1")
    .get(admin.id, cleanEmail);
  if (existingRow) {
    const existing = getOutreachLeadById(String(existingRow.id));
    if (existing && !existing.unsubscribed) {
      if (!existing.approvedAt) {
        getDb()
          .prepare(
            `UPDATE outreach_leads SET contact_intent = ?, attribution_json = ?,
             audit_score = COALESCE(?, audit_score), audit_grade = CASE WHEN ? != '' THEN ? ELSE audit_grade END,
             audit_missing_json = CASE WHEN ? != '[]' THEN ? ELSE audit_missing_json END,
             audit_snapshot_json = CASE WHEN ? != '' THEN ? ELSE audit_snapshot_json END,
             updated_at = ?
             WHERE id = ?`
          )
          .run(
            intent,
            JSON.stringify(cleanAttr),
            params.auditScore ?? null,
            params.auditGrade || "",
            params.auditGrade || "",
            JSON.stringify(params.auditMissing || []),
            JSON.stringify(params.auditMissing || []),
            safeSnapshot,
            safeSnapshot,
            now,
            existing.id
          );
      } else if (safeSnapshot) {
        getDb()
          .prepare("UPDATE outreach_leads SET audit_snapshot_json = ?, updated_at = ? WHERE id = ?")
          .run(safeSnapshot, now, existing.id);
      }
    }
    return existing ? getOutreachLeadById(existing.id) : null;
  }

  let fallbackName = "Content audit request";
  if (params.websiteUrl) {
    try {
      fallbackName = new URL(params.websiteUrl).hostname;
    } catch {
      fallbackName = params.websiteUrl.slice(0, 80);
    }
  }
  const companyName = params.companyName?.trim().slice(0, 120) || fallbackName;
  const lead = createOutreachLead(admin.id, {
    companyName,
    email: cleanEmail,
    websiteUrl: params.websiteUrl,
    segment: intent === "agency_pilot" ? "agency_white_label" : "saas_growth",
    contactIntent: intent,
    attribution: cleanAttr,
  });

  getDb()
    .prepare(
      `UPDATE outreach_leads SET
        source='inbound_audit', consent_status='opted_in', consent_evidence=?,
        audit_score=?, audit_grade=?, audit_missing_json=?, audit_snapshot_json=?, priority_tier=?,
        contact_intent=?, attribution_json=?, updated_at=?
       WHERE id=?`
    )
    .run(
      params.consentEvidence || `Requested ${intent} via website form at ${now}`,
      params.auditScore ?? null,
      params.auditGrade || "",
      JSON.stringify(params.auditMissing || []),
      safeSnapshot,
      computeLeadPriorityTier(params.auditScore ?? null, params.auditMissing || []),
      intent,
      JSON.stringify(cleanAttr),
      now,
      lead.id
    );
  recordTelemetryEvent({
    eventType: "inbound_lead",
    path: "/audit",
    headers: params.telemetryHeaders,
    attribution: cleanAttr,
    meta: intent === "agency_pilot" ? "Consented agency pilot request" : "Consented audit follow-up request",
  });
  return getOutreachLeadById(lead.id);
}

export function computeOutreachApprovalHash(lead: OutreachLead): string {
  return crypto
    .createHash("sha256")
    .update(
      JSON.stringify([
        lead.id,
        lead.email,
        lead.emailSubject,
        lead.emailBody,
        lead.consentStatus,
        lead.consentEvidence,
      ])
    )
    .digest("hex");
}

export type ApprovalSnapshotInput = Pick<
  OutreachLead,
  "email" | "emailSubject" | "emailBody" | "consentStatus" | "consentEvidence"
> &
  Partial<Pick<OutreachLead, "contactIntent" | "sourceUrl" | "sourceNote">>;

export function approveOutreachLead(
  leadId: string,
  userId: string,
  expectedSnapshot?: ApprovalSnapshotInput
): { ok: true; lead: OutreachLead } | { ok: false; error: string } {
  const lead = getOutreachLeadById(leadId);
  if (!lead || lead.userId !== userId) return { ok: false, error: "线索不存在" };
  if (expectedSnapshot) {
    for (const key of Object.keys(expectedSnapshot) as Array<keyof ApprovalSnapshotInput>) {
      if (expectedSnapshot[key] !== undefined && expectedSnapshot[key] !== lead[key]) {
        return { ok: false, error: "草稿已被其他窗口修改，请刷新后重新审核" };
      }
    }
  }
  if (!lead.email || !EMAIL_PATTERN.test(lead.email)) {
    return { ok: false, error: "联系方式尚未确认或邮箱格式无效，请先核实邮箱后再审核" };
  }
  if (lead.unsubscribed || isEmailUnsubscribed(lead.email)) {
    return { ok: false, error: "已退订或已触发退信/投诉拦截，禁止发送" };
  }
  if (lead.consentStatus !== "opted_in" || !lead.consentEvidence.trim()) {
    return { ok: false, error: "请记录收件人的许可依据；公开邮箱不代表同意营销" };
  }
  if (!lead.emailSubject.trim() || !lead.emailBody.trim()) {
    return { ok: false, error: "请先保存完整主题和正文" };
  }
  const hash = computeOutreachApprovalHash(lead);
  getDb()
    .prepare("UPDATE outreach_leads SET approved_at=?, approval_hash=? WHERE id=? AND user_id=?")
    .run(new Date().toISOString(), hash, leadId, userId);
  return { ok: true, lead: getOutreachLeadById(leadId)! };
}

export function listOutreachSendAttempts(userId: string) {
  return getDb()
    .prepare(
      `SELECT id, lead_id AS leadId, recipient, provider, status, message_id AS messageId,
              error, delivery_status AS deliveryStatus, provider_checked_at AS providerCheckedAt,
              created_at AS createdAt
       FROM email_send_attempts
       WHERE user_id=?
       ORDER BY created_at DESC
       LIMIT 50`
    )
    .all(userId);
}

// ---------------- Compliant Official Email API Sender (Resend / Brevo / Webhook) ----------------

export async function sendTransactionalEmail(params: {
  to: string;
  subject: string;
  text: string;
  replyTo?: string;
  idempotencyKey?: string;
  fetchImpl?: typeof fetch;
}): Promise<{ ok: true; messageId: string; provider: string } | { ok: false; error: string }> {
  const cfg = getOutreachEmailConfig();
  if (cfg.provider === "none") {
    return { ok: false, error: "尚未配置 Resend / Brevo 发信渠道，无法自动发送通知邮件" };
  }
  const recipient = params.to.trim().toLowerCase();
  if (!EMAIL_PATTERN.test(recipient)) {
    return { ok: false, error: "收件人邮箱格式无效" };
  }
  const fn = params.fetchImpl || fetch;
  const fromName = cfg.fromName || "WorkAgent GEO";
  const fromEmail = cfg.fromEmail || "noreply@workagentpro.com";
  const replyTo = (params.replyTo || cfg.replyTo || fromEmail).trim();

  const escape = (t: string) =>
    t
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  const linkedBody = params.text
    .trim()
    .split(/(https?:\/\/[^\s<>"']+)/g)
    .map((part, idx) =>
      idx % 2 === 1
        ? `<a href="${escape(part)}" style="color:#4f46e5;text-decoration:underline;">${escape(part)}</a>`
        : escape(part)
    )
    .join("");

  const html = `<div style="background:#f8fafc;padding:24px 12px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,'PingFang SC','Microsoft YaHei',sans-serif;color:#0f172a;">
  <div style="max-width:640px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:16px;overflow:hidden;">
    <div style="background:#0f172a;color:#ffffff;padding:18px 24px;">
      <div style="font-size:15px;font-weight:800;">${escape(fromName)}</div>
      <div style="font-size:12px;color:#cbd5e1;margin-top:2px;">订单核验与账户安全通知</div>
    </div>
    <div style="padding:24px;white-space:pre-wrap;font-size:14px;line-height:1.75;color:#1e293b;">${linkedBody}</div>
    <div style="border-top:1px solid #f1f5f9;background:#f8fafc;padding:14px 24px;font-size:12px;color:#64748b;">
      本邮件由 ${escape(fromName)} 系统自动发送，如需核对或咨询请回复 ${escape(replyTo)}。
    </div>
  </div>
</div>`;

  try {
    if (cfg.provider === "resend") {
      if (!cfg.apiKeySecret) return { ok: false, error: "请先绑定 Resend API Key" };
      const headers: Record<string, string> = {
        "Content-Type": "application/json",
        Authorization: `Bearer ${cfg.apiKeySecret}`,
      };
      if (params.idempotencyKey) headers["Idempotency-Key"] = params.idempotencyKey;
      const res = await fn("https://api.resend.com/emails", {
        method: "POST",
        headers,
        body: JSON.stringify({
          from: `${fromName} <${fromEmail}>`,
          to: [recipient],
          reply_to: replyTo,
          subject: params.subject,
          text: params.text.trim(),
          html,
        }),
        signal: AbortSignal.timeout(15_000),
      });
      const json = (await res.json().catch(() => ({}))) as { id?: string; message?: string };
      if (!res.ok) {
        return { ok: false, error: `Resend HTTP ${res.status}: ${json.message || "发送失败"}` };
      }
      return { ok: true, messageId: json.id || "resend_tx_ok", provider: "resend" };
    }

    if (cfg.provider === "brevo") {
      if (!cfg.apiKeySecret) return { ok: false, error: "请先绑定 Brevo API Key" };
      const res = await fn("https://api.brevo.com/v3/smtp/email", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "api-key": cfg.apiKeySecret,
        },
        body: JSON.stringify({
          sender: { name: fromName, email: fromEmail },
          to: [{ email: recipient }],
          replyTo: { email: replyTo },
          subject: params.subject,
          textContent: params.text.trim(),
          htmlContent: html,
        }),
        signal: AbortSignal.timeout(15_000),
      });
      const json = (await res.json().catch(() => ({}))) as { messageId?: string; message?: string };
      if (!res.ok) {
        return { ok: false, error: `Brevo HTTP ${res.status}: ${json.message || "发送失败"}` };
      }
      return { ok: true, messageId: json.messageId || "brevo_tx_ok", provider: "brevo" };
    }

    if (cfg.provider === "webhook") {
      if (!cfg.webhookUrl) return { ok: false, error: "请先配置发信 Webhook URL" };
      const safeUrl = assertSafeExternalUrl(cfg.webhookUrl);
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (cfg.apiKeySecret) headers["Authorization"] = `Bearer ${cfg.apiKeySecret}`;
      const res = await fn(safeUrl.toString(), {
        method: "POST",
        headers,
        body: JSON.stringify({
          event: "workagent.transactional_email",
          to: recipient,
          replyTo,
          subject: params.subject,
          text: params.text.trim(),
          html,
        }),
        signal: AbortSignal.timeout(15_000),
      });
      if (!res.ok) return { ok: false, error: `Webhook HTTP ${res.status}` };
      return { ok: true, messageId: "webhook_tx_ok", provider: "webhook" };
    }

    return { ok: false, error: "不支持的发信通道" };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "邮件发送网络异常",
    };
  }
}

export async function sendOutreachEmailToLead(params: {
  leadId: string;
  userId: string;
  baseUrl: string;
  approvalHash?: string;
}): Promise<{ ok: true; lead: OutreachLead; messageId: string } | { ok: false; error: string }> {
  const lead = getOutreachLeadById(params.leadId);
  if (!lead || lead.userId !== params.userId) {
    return { ok: false, error: "线索不存在或无权操作" };
  }
  if (!lead.email || !EMAIL_PATTERN.test(lead.email)) {
    return { ok: false, error: "收件人邮箱缺失或无效，请先核实联系方式" };
  }
  if (lead.unsubscribed || isEmailUnsubscribed(lead.email)) {
    return { ok: false, error: `邮箱 ${lead.email} 已在退订黑名单或退信拦截名单中，系统已强制拦截发送` };
  }
  if (lead.source !== "inbound_audit") {
    const emailCls = classifyOutreachEmail(lead.email);
    if (!emailCls.sendable) {
      return {
        ok: false,
        error: `系统已拦截高垃圾邮件风险邮箱 ${lead.email}（${emailCls.blockReason}）`,
      };
    }
  }
  if (!lead.emailSubject.trim() || !lead.emailBody.trim()) {
    return { ok: false, error: "请先执行「AI 体检并生成邮件草稿」或填写邮件主题与正文" };
  }

  const actor = findUserById(params.userId);
  if (!actor || actor.role !== "admin" || actor.email === "demo@geopulse.ai") {
    return { ok: false, error: "共享发信服务仅限站点管理员使用" };
  }
  if (lead.consentStatus !== "opted_in" || !lead.consentEvidence.trim()) {
    return { ok: false, error: "缺少收件人许可依据，不能发送营销邮件" };
  }
  if (
    !params.approvalHash ||
    !lead.approvedAt ||
    params.approvalHash !== lead.approvalHash ||
    params.approvalHash !== computeOutreachApprovalHash(lead)
  ) {
    return { ok: false, error: "草稿尚未审核或审核后已修改，请重新审核" };
  }
  const cfg = getOutreachEmailConfig();
  if (cfg.provider === "none") return { ok: false, error: "尚未配置官方邮件发送 API" };
  if (!cfg.fromEmail.trim() && cfg.provider !== "webhook") return { ok: false, error: "请填写发件人邮箱" };
  if ((cfg.provider === "resend" || cfg.provider === "brevo") && !cfg.apiKeySecret) {
    return { ok: false, error: "请先绑定邮件服务 API Key" };
  }
  if (cfg.provider === "webhook") {
    if (!cfg.webhookUrl) return { ok: false, error: "请填写发信 Webhook URL" };
    assertSafeExternalUrl(cfg.webhookUrl);
  }
  const db = getDb();
  const attemptId = newId("mail");
  const nowReserved = new Date().toISOString();
  db.exec("BEGIN IMMEDIATE");
  try {
    const prior = db
      .prepare(
        "SELECT status, message_id FROM email_send_attempts WHERE user_id=? AND lead_id=? AND approval_hash=?"
      )
      .get(params.userId, lead.id, params.approvalHash);
    if (prior) {
      db.exec("ROLLBACK");
      if (prior.status === "accepted") return { ok: true, lead, messageId: String(prior.message_id) };
      return {
        ok: false,
        error: "该审核版本已尝试发送，请检查发送记录；系统不会自动重发结果不明的邮件",
      };
    }
    if (countOutreachSentToday() >= cfg.dailyLimit) {
      db.exec("ROLLBACK");
      return {
        ok: false,
        error: `已达到今日安全发信上限（UTC 日限额 ${cfg.dailyLimit} 次），失败和结果不明的尝试也计入`,
      };
    }
    const recent = db
      .prepare("SELECT created_at FROM email_send_attempts ORDER BY created_at DESC LIMIT 1")
      .get();
    if (recent && Date.now() - Date.parse(String(recent.created_at)) < 1100) {
      db.exec("ROLLBACK");
      return { ok: false, error: "发送过快，请稍后再试（至少间隔 1.1 秒）" };
    }
    db.prepare(
      "INSERT INTO email_send_attempts(id,user_id,lead_id,recipient,approval_hash,provider,status,created_at,updated_at) VALUES(?,?,?,?,?,?,'reserved',?,?)"
    ).run(attemptId, params.userId, lead.id, lead.email, params.approvalHash, cfg.provider, nowReserved, nowReserved);
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
  const failAttempt = (error: string, status = "failed") => {
    db.prepare("UPDATE email_send_attempts SET status=?, error=?, updated_at=? WHERE id=?").run(
      status,
      error.slice(0, 500),
      new Date().toISOString(),
      attemptId
    );
    return { ok: false as const, error };
  };
  const unsubUrl = buildUnsubscribeUrl(params.baseUrl, lead.email);
  const fullText = `${lead.emailBody.trim()}\n\n---\nDon't want AI visibility reports from us? Open email preferences to unsubscribe: ${unsubUrl}`;
  const escape = (text: string) =>
    text
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  const linkedBody = lead.emailBody
    .trim()
    .split(/(https?:\/\/[^\s<>"']+)/g)
    .map((part, index) =>
      index % 2 === 1
        ? `<a href="${escape(part)}">${escape(part)}</a>`
        : escape(part)
    )
    .join("");
  const htmlBody = `<div style="background:#f8fafc;padding:24px 12px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,'PingFang SC','Microsoft YaHei',sans-serif;color:#0f172a;">
  <div style="max-width:640px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:16px;overflow:hidden;">
    <div style="background:#0f172a;color:#ffffff;padding:18px 24px;">
      <div style="font-size:15px;font-weight:800;letter-spacing:0.2px;">${escape(cfg.fromName || "WorkAgent GEO")}</div>
      <div style="font-size:12px;color:#cbd5e1;margin-top:2px;">AI Search Visibility & GEO Diagnosis Report</div>
    </div>
    <div style="padding:24px;white-space:pre-wrap;font-size:14px;line-height:1.75;color:#1e293b;">${linkedBody}</div>
    <div style="border-top:1px solid #f1f5f9;background:#f8fafc;padding:14px 24px;font-size:12px;color:#64748b;">
      Sent via ${escape(cfg.fromName || "WorkAgent GEO")}. <a href="${escape(unsubUrl)}" style="color:#64748b;">Unsubscribe / 退订</a>
    </div>
  </div>
</div>`;

  try {
    let messageId = "";

    if (cfg.provider === "resend") {
      if (!cfg.apiKeySecret) return { ok: false, error: "请先绑定 Resend API Key" };
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${cfg.apiKeySecret}`,
          "Idempotency-Key": attemptId,
        },
        body: JSON.stringify({
          from: `${cfg.fromName} <${cfg.fromEmail}>`,
          to: [lead.email],
          reply_to: cfg.replyTo || cfg.fromEmail,
          subject: lead.emailSubject,
          text: fullText,
          html: htmlBody,
          headers: {
            "List-Unsubscribe": `<${unsubUrl}>`,
          },
        }),
        signal: AbortSignal.timeout(15000),
      });
      const json = (await res.json().catch(() => ({}))) as { id?: string; message?: string };
      if (!res.ok) {
        return failAttempt(`Resend API HTTP ${res.status}: ${json.message || "发送失败"}`);
      }
      messageId = json.id || "resend_ok";
    } else if (cfg.provider === "brevo") {
      if (!cfg.apiKeySecret) return { ok: false, error: "请先绑定 Brevo API Key" };
      const res = await fetch("https://api.brevo.com/v3/smtp/email", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "api-key": cfg.apiKeySecret,
        },
        body: JSON.stringify({
          sender: { name: cfg.fromName, email: cfg.fromEmail },
          to: [{ email: lead.email, name: lead.contactName || lead.companyName }],
          replyTo: { email: cfg.replyTo || cfg.fromEmail },
          subject: lead.emailSubject,
          textContent: fullText,
          htmlContent: htmlBody,
          headers: {
            "List-Unsubscribe": `<${unsubUrl}>`,
          },
        }),
        signal: AbortSignal.timeout(15000),
      });
      const json = (await res.json().catch(() => ({}))) as { messageId?: string; message?: string };
      if (!res.ok) {
        return failAttempt(`Brevo API HTTP ${res.status}: ${json.message || "发送失败"}`);
      }
      messageId = json.messageId || "brevo_ok";
    } else if (cfg.provider === "webhook") {
      if (!cfg.webhookUrl) return { ok: false, error: "请先填写自定义发信 Webhook URL" };
      const safeUrl = assertSafeExternalUrl(cfg.webhookUrl);
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (cfg.apiKeySecret) headers["Authorization"] = `Bearer ${cfg.apiKeySecret}`;
      const res = await fetch(safeUrl.toString(), {
        method: "POST",
        redirect: "error",
        headers,
        body: JSON.stringify({
          event: "geopulse.outreach.email",
          fromName: cfg.fromName,
          fromEmail: cfg.fromEmail,
          to: lead.email,
          subject: lead.emailSubject,
          text: fullText,
          html: htmlBody,
          unsubscribeUrl: unsubUrl,
        }),
        signal: AbortSignal.timeout(15000),
      });
      if (!res.ok) {
        return failAttempt(`发信 Webhook HTTP ${res.status}`);
      }
      messageId = `wh_${Date.now()}`;
    }

    const now = new Date().toISOString();
    db.prepare(
      "UPDATE email_send_attempts SET status='accepted', message_id=?, updated_at=? WHERE id=?"
    ).run(messageId, now, attemptId);
    getDb()
      .prepare(`UPDATE outreach_leads SET status = 'emailed', last_sent_at = ?, updated_at = ? WHERE id = ?`)
      .run(now, now, lead.id);

    return { ok: true, lead: getOutreachLeadById(lead.id)!, messageId };
  } catch (err) {
    return failAttempt(err instanceof Error ? err.message : "邮件发送网络异常", "unknown");
  }
}

/**
 * Mode A strictly-consented inbound auto-responder:
 * Immediately sends the requested audit remediation report ONLY when a visitor
 * explicitly submitted their own email and checked consent on /audit.
 * Never emails unconsented, manually imported, or unsubscribed addresses.
 */
export async function autoFulfillInboundAuditLead(params: {
  leadId: string;
  locale: "en" | "zh";
  baseUrl: string;
}): Promise<{ sent: boolean; messageId?: string; reason: string }> {
  const lead = getOutreachLeadById(params.leadId);
  if (!lead) return { sent: false, reason: "lead_not_found" };
  if (lead.source !== "inbound_audit") return { sent: false, reason: "not_inbound_audit" };
  if (lead.consentStatus !== "opted_in" || !lead.consentEvidence.trim()) {
    return { sent: false, reason: "missing_opt_in_consent" };
  }
  if (lead.unsubscribed || isEmailUnsubscribed(lead.email)) {
    return { sent: false, reason: "suppressed_or_unsubscribed" };
  }
  if (lead.status !== "new") return { sent: false, reason: `already_${lead.status}` };

  const cfg = getOutreachEmailConfig();
  if (cfg.provider === "none") return { sent: false, reason: "provider_not_configured" };
  if ((cfg.provider === "resend" || cfg.provider === "brevo") && (!cfg.apiKeySecret || !cfg.fromEmail.trim())) {
    return { sent: false, reason: "provider_incomplete" };
  }

  const reportUrl = buildShareableAuditReportUrl(params.baseUrl, lead.id, lead.email);
  const draft = buildPersonalizedAuditEmail({
    leadId: lead.id,
    companyName: lead.companyName,
    contactName: lead.contactName,
    websiteUrl: lead.websiteUrl,
    segment: lead.segment,
    auditScore: lead.auditScore ?? 0,
    auditGrade: lead.auditGrade || "C",
    auditMissing: lead.auditMissing,
    baseUrl: params.baseUrl,
    senderBrand: cfg.fromName || "WorkAgent GEO",
    locale: params.locale,
    reportUrl,
  });

  const updated = updateOutreachLead(lead.id, lead.userId, {
    emailSubject: draft.subject,
    emailBody: draft.body,
  });
  if (!updated) return { sent: false, reason: "draft_update_failed" };

  const approved = approveOutreachLead(updated.id, updated.userId, {
    email: updated.email,
    emailSubject: updated.emailSubject,
    emailBody: updated.emailBody,
    consentStatus: "opted_in",
    consentEvidence: updated.consentEvidence,
    contactIntent: updated.contactIntent,
    sourceUrl: updated.sourceUrl,
    sourceNote: updated.sourceNote,
  });
  if (!approved.ok) return { sent: false, reason: approved.error };

  const sendRes = await sendOutreachEmailToLead({
    leadId: approved.lead.id,
    userId: approved.lead.userId,
    baseUrl: params.baseUrl,
    approvalHash: approved.lead.approvalHash,
  });
  if (!sendRes.ok) {
    return { sent: false, reason: sendRes.error };
  }
  return { sent: true, messageId: sendRes.messageId, reason: "auto_sent_mode_a" };
}
