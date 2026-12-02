import { getDb } from "./db";
import { assertSafeExternalUrl } from "./ssrf";
import { detectAiBotFromUserAgent, detectGeneralBotFromUserAgent, shouldExcludeTelemetry } from "./telemetry";

export interface VisitorClickEvent {
  at: string;
  label: string;
  path: string;
  target?: string;
}

export interface VisitorAuditedDomain {
  domain: string;
  url: string;
  score: number;
  grade: string;
  at: string;
}

export interface VisitorSessionRecord {
  sessionId: string;
  firstPath: string;
  lastPath: string;
  landingReferrer: string;
  utmSource: string;
  utmMedium: string;
  utmCampaign: string;
  deviceType: "desktop" | "mobile";
  dwellSeconds: number;
  pageViews: number;
  clicks: VisitorClickEvent[];
  auditedDomains: VisitorAuditedDomain[];
  leadEmail: string;
  intentLevel: "hot" | "warm" | "cold";
  sourceLabel: string;
  createdAt: string;
  updatedAt: string;
  isHistoricalTelemetry?: boolean;
}

const RETENTION_MS = 90 * 86400_000;
const SESSION_ID_RE = /^vs_[a-zA-Z0-9_-]{8,48}$/;

export function isValidVisitorSessionId(id?: string | null): id is string {
  return Boolean(id && SESSION_ID_RE.test(id.trim()));
}

function cleanPath(raw?: string): string {
  if (!raw) return "/";
  try {
    return new URL(raw, "https://site.invalid").pathname.slice(0, 160);
  } catch {
    return "/";
  }
}

function cleanReferrerHost(raw?: string): string {
  if (!raw) return "";
  try {
    const u = new URL(raw);
    const host = u.hostname.toLowerCase();
    if (host === "geo.workagentpro.com" || host === "localhost" || host === "127.0.0.1") {
      return "";
    }
    return host.slice(0, 120);
  } catch {
    return raw.trim().slice(0, 120);
  }
}

function parseJsonArray<T>(raw: unknown): T[] {
  if (typeof raw !== "string" || !raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as T[]) : [];
  } catch {
    return [];
  }
}

export function formatSourceLabel(params: {
  utmSource?: string;
  utmMedium?: string;
  landingReferrer?: string;
}): string {
  const src = (params.utmSource || "").toLowerCase().trim();
  const ref = (params.landingReferrer || "").toLowerCase().trim();
  if (src === "wechat" || ref.includes("weixin.qq.com")) return "微信公众号";
  if (src === "cnblogs" || ref.includes("cnblogs.com")) return "博客园";
  if (src === "devto" || ref.includes("dev.to")) return "DEV.to";
  if (src === "bluesky" || ref.includes("bsky.app")) return "Bluesky";
  if (src === "telegram" || ref.includes("t.me")) return "Telegram";
  if (src === "github_pages" || ref.includes("github.io") || ref.includes("github.com")) return "GitHub";
  if (src === "homepage_hero") return "官网首屏直测";
  if (src === "article_inline") return "站内文章转化";
  if (ref.includes("google.")) return "Google 搜索";
  if (ref.includes("bing.")) return "Bing 搜索";
  if (ref.includes("baidu.")) return "百度搜索";
  if (ref.includes("chatgpt.com") || ref.includes("openai.com")) return "ChatGPT 推荐";
  if (ref.includes("perplexity.ai")) return "Perplexity 推荐";
  if (src) return src;
  if (ref) return ref;
  return "直接访问";
}

function computeIntentLevel(s: {
  dwellSeconds: number;
  clicks: VisitorClickEvent[];
  auditedDomains: VisitorAuditedDomain[];
  leadEmail: string;
}): "hot" | "warm" | "cold" {
  const highIntentClick = s.clicks.some((c) =>
    /(微信|支付宝|扫码|开通|499|代部署|注册|登录|PDF|复制|升级|pricing|checkout|register)/i.test(
      `${c.label} ${c.target || ""}`
    )
  );
  if (s.leadEmail || highIntentClick) return "hot";
  const hasLowScoreAudit = s.auditedDomains.some((d) => d.score < 70);
  if (s.auditedDomains.length > 0 && (s.dwellSeconds >= 35 || hasLowScoreAudit)) return "warm";
  if (s.dwellSeconds >= 60 || s.clicks.length >= 3) return "warm";
  return "cold";
}

function pruneOldSessions() {
  getDb()
    .prepare("DELETE FROM visitor_sessions WHERE updated_at < ?")
    .run(new Date(Date.now() - RETENTION_MS).toISOString());
}

export function recordVisitorBeacon(params: {
  sessionId: string;
  eventType: "pageview" | "dwell" | "click";
  path?: string;
  referrer?: string;
  utmSource?: string;
  utmMedium?: string;
  utmCampaign?: string;
  deviceType?: "desktop" | "mobile";
  dwellDeltaSec?: number;
  clickLabel?: string;
  clickTarget?: string;
  headers?: Pick<Headers, "get">;
}): boolean {
  if (!isValidVisitorSessionId(params.sessionId)) return false;
  const ua = params.headers?.get("user-agent") || "";
  if (shouldExcludeTelemetry(params.headers, ua)) return false;
  if (detectAiBotFromUserAgent(ua) || detectGeneralBotFromUserAgent(ua)) return false;

  try {
    pruneOldSessions();
    const db = getDb();
    const now = new Date().toISOString();
    const path = cleanPath(params.path);
    const refHost = cleanReferrerHost(params.referrer);
    const utmSource = (params.utmSource || "").trim().slice(0, 60);
    const utmMedium = (params.utmMedium || "").trim().slice(0, 60);
    const utmCampaign = (params.utmCampaign || "").trim().slice(0, 80);
    const deviceType = params.deviceType === "mobile" ? "mobile" : "desktop";
    const delta = Math.max(0, Math.min(600, Math.round(Number(params.dwellDeltaSec || 0))));

    const existing = db
      .prepare("SELECT * FROM visitor_sessions WHERE session_id = ?")
      .get(params.sessionId) as Record<string, unknown> | undefined;

    if (!existing) {
      const initialClicks: VisitorClickEvent[] =
        params.eventType === "click" && params.clickLabel?.trim()
          ? [
              {
                at: now,
                label: params.clickLabel.trim().slice(0, 80),
                path,
                ...(params.clickTarget ? { target: params.clickTarget.trim().slice(0, 120) } : {}),
              },
            ]
          : [];
      db.prepare(
        `INSERT INTO visitor_sessions (
          session_id, first_path, last_path, landing_referrer, utm_source, utm_medium, utm_campaign,
          device_type, dwell_seconds, page_views, clicks_json, audited_domains_json, lead_email,
          created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '[]', '', ?, ?)`
      ).run(
        params.sessionId,
        path,
        path,
        refHost,
        utmSource,
        utmMedium,
        utmCampaign,
        deviceType,
        delta,
        1,
        JSON.stringify(initialClicks),
        now,
        now
      );
      return true;
    }

    const nextPageViews =
      Number(existing.page_views || 1) + (params.eventType === "pageview" ? 1 : 0);
    const nextDwell = Math.min(
      86_400,
      Number(existing.dwell_seconds || 0) + (params.eventType === "dwell" ? delta : 0)
    );
    const clicks = parseJsonArray<VisitorClickEvent>(existing.clicks_json);
    if (params.eventType === "click" && params.clickLabel?.trim()) {
      const label = params.clickLabel.trim().slice(0, 80);
      const last = clicks[clicks.length - 1];
      // Avoid duplicate rapid double-clicks within 2 seconds
      if (!last || last.label !== label || Date.now() - Date.parse(last.at) > 2000) {
        clicks.push({
          at: now,
          label,
          path,
          ...(params.clickTarget ? { target: params.clickTarget.trim().slice(0, 120) } : {}),
        });
      }
    }
    const trimmedClicks = clicks.slice(-25);

    db.prepare(
      `UPDATE visitor_sessions
       SET last_path = ?,
           landing_referrer = CASE WHEN landing_referrer = '' AND ? != '' THEN ? ELSE landing_referrer END,
           utm_source = CASE WHEN utm_source = '' AND ? != '' THEN ? ELSE utm_source END,
           utm_medium = CASE WHEN utm_medium = '' AND ? != '' THEN ? ELSE utm_medium END,
           utm_campaign = CASE WHEN utm_campaign = '' AND ? != '' THEN ? ELSE utm_campaign END,
           dwell_seconds = ?,
           page_views = ?,
           clicks_json = ?,
           updated_at = ?
       WHERE session_id = ?`
    ).run(
      path,
      refHost,
      refHost,
      utmSource,
      utmSource,
      utmMedium,
      utmMedium,
      utmCampaign,
      utmCampaign,
      nextDwell,
      nextPageViews,
      JSON.stringify(trimmedClicks),
      now,
      params.sessionId
    );
    return true;
  } catch {
    return false;
  }
}

export function attachAuditToVisitorSession(params: {
  sessionId?: string | null;
  domain: string;
  url: string;
  score: number;
  grade: string;
  utmSource?: string;
  utmMedium?: string;
  referrer?: string;
}) {
  if (!isValidVisitorSessionId(params.sessionId)) return;
  try {
    const db = getDb();
    const now = new Date().toISOString();
    const cleanDomain = params.domain.replace(/^https?:\/\//i, "").replace(/\/.*$/, "").toLowerCase();
    const existing = db
      .prepare("SELECT audited_domains_json FROM visitor_sessions WHERE session_id = ?")
      .get(params.sessionId) as { audited_domains_json?: string } | undefined;

    const entry: VisitorAuditedDomain = {
      domain: cleanDomain,
      url: params.url.slice(0, 260),
      score: Math.max(0, Math.min(100, Math.round(params.score))),
      grade: params.grade.slice(0, 8),
      at: now,
    };

    if (!existing) {
      db.prepare(
        `INSERT INTO visitor_sessions (
          session_id, first_path, last_path, landing_referrer, utm_source, utm_medium, utm_campaign,
          device_type, dwell_seconds, page_views, clicks_json, audited_domains_json, lead_email,
          created_at, updated_at
        ) VALUES (?, '/audit', '/audit', ?, ?, ?, '', 'desktop', 0, 1, '[]', ?, '', ?, ?)`
      ).run(
        params.sessionId,
        cleanReferrerHost(params.referrer),
        (params.utmSource || "").slice(0, 60),
        (params.utmMedium || "").slice(0, 60),
        JSON.stringify([entry]),
        now,
        now
      );
      return;
    }

    const list = parseJsonArray<VisitorAuditedDomain>(existing.audited_domains_json).filter(
      (item) => item.domain !== cleanDomain
    );
    list.unshift(entry);
    db.prepare(
      "UPDATE visitor_sessions SET audited_domains_json = ?, updated_at = ? WHERE session_id = ?"
    ).run(JSON.stringify(list.slice(0, 15)), now, params.sessionId);
  } catch {
    // Non-critical tracking must never break audits
  }
}

export function attachLeadEmailToVisitorSession(sessionId: string | null | undefined, email: string) {
  if (!isValidVisitorSessionId(sessionId) || !email.trim()) return;
  try {
    getDb()
      .prepare("UPDATE visitor_sessions SET lead_email = ?, updated_at = ? WHERE session_id = ?")
      .run(email.trim().toLowerCase().slice(0, 254), new Date().toISOString(), sessionId);
  } catch {
    // ignore
  }
}

export function listVisitorProspectSessions(days = 30, limit = 80): {
  sessions: VisitorSessionRecord[];
  stats: {
    totalAuditSessions: number;
    avgDwellSeconds: number;
    highIntentCount: number;
    withEmailCount: number;
  };
} {
  const db = getDb();
  const safeDays = Math.max(1, Math.min(90, Math.floor(days)));
  const since = new Date(Date.now() - safeDays * 86400_000).toISOString();

  const rows = db
    .prepare(
      `SELECT * FROM visitor_sessions
       WHERE updated_at >= ?
         AND (audited_domains_json != '[]' OR lead_email != '' OR clicks_json != '[]' OR dwell_seconds >= 15)
       ORDER BY updated_at DESC
       LIMIT ?`
    )
    .all(since, limit) as Array<Record<string, unknown>>;

  const trackedSessions: VisitorSessionRecord[] = rows.map((r) => {
    const clicks = parseJsonArray<VisitorClickEvent>(r.clicks_json);
    const auditedDomains = parseJsonArray<VisitorAuditedDomain>(r.audited_domains_json);
    const leadEmail = String(r.lead_email || "");
    const dwellSeconds = Number(r.dwell_seconds || 0);
    const utmSource = String(r.utm_source || "");
    const utmMedium = String(r.utm_medium || "");
    const landingReferrer = String(r.landing_referrer || "");
    return {
      sessionId: String(r.session_id),
      firstPath: String(r.first_path || "/"),
      lastPath: String(r.last_path || "/"),
      landingReferrer,
      utmSource,
      utmMedium,
      utmCampaign: String(r.utm_campaign || ""),
      deviceType: r.device_type === "mobile" ? "mobile" : "desktop",
      dwellSeconds,
      pageViews: Number(r.page_views || 1),
      clicks,
      auditedDomains,
      leadEmail,
      intentLevel: computeIntentLevel({ dwellSeconds, clicks, auditedDomains, leadEmail }),
      sourceLabel: formatSourceLabel({ utmSource, utmMedium, landingReferrer }),
      createdAt: String(r.created_at),
      updatedAt: String(r.updated_at),
    };
  });

  // Also surface historical public_audit telemetry events that happened before v8.5 session tracking
  const trackedDomainSet = new Set<string>();
  for (const s of trackedSessions) {
    for (const d of s.auditedDomains) trackedDomainSet.add(`${d.domain}:${d.at.slice(0, 13)}`);
  }

  const histRows = db
    .prepare(
      `SELECT id, path, referrer_host, attribution_source, attribution_medium, attribution_campaign, meta, created_at
       FROM telemetry_events
       WHERE event_type = 'public_audit' AND created_at >= ?
       ORDER BY created_at DESC
       LIMIT 60`
    )
    .all(since) as Array<Record<string, unknown>>;

  const historicalSessions: VisitorSessionRecord[] = [];
  const seenHistoricalDomains = new Set<string>();
  for (const hr of histRows) {
    const meta = String(hr.meta || "");
    const match = meta.match(/^site:(https?:\/\/[^\s(]+)\s*\((\d+)\/100/i);
    if (!match) continue;
    const url = match[1];
    const score = Number(match[2]);
    let domain = "";
    try {
      domain = new URL(url).hostname.toLowerCase();
    } catch {
      continue;
    }
    if (domain === "geo.workagentpro.com" || domain === "localhost") continue;
    const createdAt = String(hr.created_at);
    const dedupKey = `${domain}:${createdAt.slice(0, 13)}`;
    if (trackedDomainSet.has(dedupKey) || seenHistoricalDomains.has(domain)) continue;
    seenHistoricalDomains.add(domain);

    const utmSource = String(hr.attribution_source || "");
    const utmMedium = String(hr.attribution_medium || "");
    const landingReferrer = cleanReferrerHost(String(hr.referrer_host || ""));
    const grade = score >= 90 ? "S" : score >= 75 ? "A" : score >= 60 ? "B" : score >= 40 ? "C" : "D";
    const auditedDomains: VisitorAuditedDomain[] = [{ domain, url, score, grade, at: createdAt }];
    historicalSessions.push({
      sessionId: `hist_${String(hr.id)}`,
      firstPath: String(hr.path || "/audit"),
      lastPath: String(hr.path || "/audit"),
      landingReferrer,
      utmSource,
      utmMedium,
      utmCampaign: String(hr.attribution_campaign || ""),
      deviceType: "desktop",
      dwellSeconds: 0,
      pageViews: 1,
      clicks: [],
      auditedDomains,
      leadEmail: "",
      intentLevel: score < 70 ? "warm" : "cold",
      sourceLabel: formatSourceLabel({ utmSource, utmMedium, landingReferrer }),
      createdAt,
      updatedAt: createdAt,
      isHistoricalTelemetry: true,
    });
  }

  const combined = [...trackedSessions, ...historicalSessions]
    .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt))
    .slice(0, limit);

  const dwellTracked = trackedSessions.filter((s) => s.dwellSeconds > 0);
  const avgDwellSeconds =
    dwellTracked.length > 0
      ? Math.round(dwellTracked.reduce((acc, s) => acc + s.dwellSeconds, 0) / dwellTracked.length)
      : 0;

  return {
    sessions: combined,
    stats: {
      totalAuditSessions: combined.filter((s) => s.auditedDomains.length > 0).length,
      avgDwellSeconds,
      highIntentCount: combined.filter((s) => s.intentLevel === "hot").length,
      withEmailCount: combined.filter((s) => Boolean(s.leadEmail)).length,
    },
  };
}

const EMAIL_EXTRACT_RE = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,12}/g;
const IGNORED_EMAIL_RE =
  /(@example\.|@sentry\.|@wixpress\.|@domain\.|@test\.|@localhost|\.png$|\.jpg$|\.jpeg$|\.webp$|\.svg$|\.gif$|noreply@|no-reply@|donotreply@)/i;

function scoreBusinessEmail(email: string, domain: string): number {
  const lower = email.toLowerCase();
  let score = 10;
  if (lower.endsWith(`@${domain}`) || lower.endsWith(`.${domain}`)) score += 50;
  if (/^(contact|hello|hi|sales|bd|business|marketing|info|support|service|press|team|pr)@/.test(lower)) {
    score += 30;
  }
  if (/^(privacy|legal|abuse|dmca|security|postmaster|webmaster)@/.test(lower)) {
    score -= 25;
  }
  return score;
}

/**
 * SSRF-safe public contact discovery: inspects ONLY publicly published homepage / contact HTML
 * of an audited domain to find publicly listed business contact emails (never scrapes private data).
 */
export async function discoverPublicContactForDomain(rawUrl: string): Promise<{
  websiteUrl: string;
  domain: string;
  emails: string[];
  contactPageUrl: string;
}> {
  const normalized = /^https?:\/\//i.test(rawUrl.trim()) ? rawUrl.trim() : `https://${rawUrl.trim()}`;
  const parsed = assertSafeExternalUrl(normalized);
  const origin = parsed.origin;
  const domain = parsed.hostname.replace(/^www\./i, "").toLowerCase();

  const candidates = [origin, `${origin}/contact`, `${origin}/about`];
  const found = new Set<string>();
  let contactPageUrl = "";

  for (const target of candidates) {
    try {
      const res = await fetch(target, {
        method: "GET",
        headers: {
          "User-Agent": "WorkAgentGEO-PublicAudit/1.0 (+https://geo.workagentpro.com)",
          Accept: "text/html,application/xhtml+xml",
        },
        signal: AbortSignal.timeout(5000),
      });
      if (!res.ok) continue;
      if (target.endsWith("/contact")) contactPageUrl = target;
      const html = (await res.text()).slice(0, 180_000);
      const matches = html.match(EMAIL_EXTRACT_RE) || [];
      for (const m of matches) {
        const clean = m.trim().toLowerCase();
        if (clean.length <= 80 && !IGNORED_EMAIL_RE.test(clean)) {
          found.add(clean);
        }
      }
      if (!contactPageUrl) {
        const linkMatch = html.match(/href=["']([^"']*(?:contact|about|lianxi)[^"']*)["']/i);
        if (linkMatch?.[1]) {
          try {
            contactPageUrl = new URL(linkMatch[1], origin).toString();
          } catch {
            // ignore
          }
        }
      }
      if (found.size >= 3) break;
    } catch {
      // ignore unreachable subpaths
    }
  }

  const emails = Array.from(found)
    .sort((a, b) => scoreBusinessEmail(b, domain) - scoreBusinessEmail(a, domain))
    .slice(0, 5);

  return {
    websiteUrl: origin,
    domain,
    emails,
    contactPageUrl: contactPageUrl || `${origin}/contact`,
  };
}
