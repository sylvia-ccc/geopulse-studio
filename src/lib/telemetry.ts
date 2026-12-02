import crypto from "node:crypto";
import { z } from "zod";
import type { AcquisitionAttribution, TelemetrySummary } from "@/types/geo";
import { getDb, newId } from "./db";
import { getSessionSecret } from "./auth";
import { EMPTY_ATTRIBUTION, hasAttribution, sanitizeAttribution } from "./attribution";
import {
  ensureIpGeoSchema,
  extractPublicClientIp,
  getCachedIpGeo,
  resolveIpGeo,
} from "./ip-geo";

// User agents are self-reported claims, never proof of operator identity or indexing.
const AI_BOT_PATTERNS: Array<{ name: string; regex: RegExp }> = [
  ...["GPTBot", "OAI-SearchBot", "ChatGPT-User", "PerplexityBot", "Perplexity-User",
    "ClaudeBot", "Claude-Web", "anthropic-ai", "Google-Extended", "GoogleOther",
    "Bytespider", "DeepSeekBot", "Googlebot", "bingbot"].map((name) => ({
      name, regex: new RegExp(`(?:^|[^a-z0-9_-])${name}(?=$|[^a-z0-9_-])`, "i"),
    })),
];

// Non-AI social previewers, generic search crawlers, and HTTP clients that should NOT pollute human article_view metrics.
const GENERAL_BOT_PATTERNS: Array<{ name: string; regex: RegExp }> = [
  { name: "facebookexternalhit", regex: /facebookexternalhit|meta-externalagent|hatchfeed/i },
  { name: "GooglebotImage", regex: /googlebot-image|googlebot-video|adsbot-google/i },
  { name: "ElevenlabsCrawler", regex: /elevenlabscrawler/i },
  { name: "Baiduspider", regex: /baiduspider/i },
  { name: "Amazonbot", regex: /amazonbot/i },
  { name: "YandexBot", regex: /yandexbot|yandex/i },
  { name: "ShapBot", regex: /shapbot/i },
  { name: "SkytabBot", regex: /skytabbot/i },
  { name: "LivelapBot", regex: /livelapbot/i },
  { name: "trendictionbot", regex: /trendictionbot/i },
  { name: "KeenableBot", regex: /keenablebot/i },
  { name: "Applebot", regex: /applebot/i },
  { name: "DuckDuckBot", regex: /duckduckbot/i },
  { name: "AhrefsBot", regex: /ahrefsbot/i },
  { name: "SemrushBot", regex: /semrushbot/i },
  { name: "PetalBot", regex: /petalbot/i },
  { name: "SogouSpider", regex: /sogou/i },
  { name: "360Spider", regex: /360spider|haosouspider/i },
  { name: "YisouSpider", regex: /yisouspider/i },
  { name: "SocialPreviewBot", regex: /twitterbot|linkedinbot|slackbot|telegrambot|whatsapp|discordbot/i },
  { name: "HttpClientBot", regex: /^(?:undici|curl\/|python-requests|go-http-client|axios\/|node-fetch|wget\/|java\/|okhttp)/i },
  { name: "HeadlessBot", regex: /headlesschrome|playwright|puppeteer/i },
  { name: "SpoofedBrowserScraper", regex: /firefox\/1(?:4[5-9]|5\d)\.|iphone os 13_2_3 like mac os x/i },
  { name: "GenericCrawler", regex: /(?:^|[^a-z])(?:crawler|spider|scraper|slurp|bot)(?:$|[^a-z])/i },
];

export function detectGeneralBotFromUserAgent(ua: string): string {
  const clean = (ua || "").trim();
  if (!clean) return "EmptyUA";
  for (const p of GENERAL_BOT_PATTERNS) {
    if (p.regex.test(clean)) return p.name;
  }
  return "";
}

/**
 * Identifies automated search/AI/social/headless crawlers that must NEVER trigger live
 * public site audits or pollute outreach_leads (e.g. Baiduspider-render visiting /audit?auto=1).
 * EmptyUA and curl/HttpClientBot are excluded here so local tests & manual CLI checks still work.
 */
export function isAutomatedAuditCrawler(ua: string): boolean {
  const clean = (ua || "").trim();
  if (!clean) return false;
  if (detectAiBotFromUserAgent(clean)) return true;
  const general = detectGeneralBotFromUserAgent(clean);
  return Boolean(general && general !== "EmptyUA" && general !== "HttpClientBot");
}

export function isTelemetryPrefetch(headers?: Pick<Headers, "get">): boolean {
  if (!headers) return false;
  return headers.get("next-router-prefetch") === "1" ||
    /prefetch|prerender/i.test([headers.get("purpose"), headers.get("sec-purpose"), headers.get("x-moz")].join(" "));
}

export function shouldExcludeTelemetry(headers?: Pick<Headers, "get">, userAgent = ""): boolean {
  return isTelemetryPrefetch(headers) || headers?.get("rsc") === "1" ||
    headers?.get("x-geopulse-test") === "1" ||
    /(?:geopulse|workagent)-(?:test|auditbot)/i.test(userAgent || headers?.get("user-agent") || "");
}

const TELEMETRY_RETENTION_MS = 90 * 86400_000;
const PRUNE_COOLDOWN_MS = 10 * 60_000;
const lastPruneByDb = new WeakMap<object, number>();

function pruneTelemetryEvents() {
  const db = getDb();
  const now = Date.now();
  const last = lastPruneByDb.get(db) || 0;
  if (process.env.NODE_ENV !== "test" && now - last < PRUNE_COOLDOWN_MS) return;
  lastPruneByDb.set(db, now);
  db.prepare("DELETE FROM telemetry_events WHERE created_at < ?")
    .run(new Date(now - TELEMETRY_RETENTION_MS).toISOString());
}

const publicTelemetryCache = new Map<string, { expiresAt: number; data: TelemetrySummary }>();

export function getCachedPublicTelemetrySummary(days = 30, ttlMs = 60_000): TelemetrySummary {
  const key = `d:${days}`;
  const now = Date.now();
  const hit = publicTelemetryCache.get(key);
  if (hit && hit.expiresAt > now) {
    return hit.data;
  }
  const data = getTelemetrySummary(days);
  publicTelemetryCache.set(key, { expiresAt: now + ttlMs, data });
  return data;
}

function cleanTelemetryPath(value: string): string {
  if (!value) return "";
  try { return new URL(value, "https://telemetry.invalid").pathname.slice(0, 200); }
  catch { return ""; }
}

const attributionSchema = z.object({
  source: z.string().max(48).default(""),
  medium: z.string().max(48).default(""),
  campaign: z.string().max(48).default(""),
  referrerHost: z.string().max(120).default(""),
});

const receiptSchema = z.object({
  websiteUrl: z.string().max(2048),
  auditScore: z.number().int().min(0).max(100),
  auditGrade: z.string().max(10),
  auditMissing: z.array(z.string().max(160)).max(6),
  attribution: attributionSchema.optional(),
  expiresAt: z.number().int(),
});
export type AuditReceipt = Omit<z.infer<typeof receiptSchema>, "expiresAt">;
const receiptGlobal = globalThis as typeof globalThis & { __geopulseAuditReceiptSecret?: string };
function receiptSecret() {
  if (process.env.NODE_ENV === "production" || process.env.SESSION_SECRET) return getSessionSecret();
  return receiptGlobal.__geopulseAuditReceiptSecret ??= crypto.randomBytes(32).toString("hex");
}
function receiptSignature(payload: string) {
  return crypto.createHmac("sha256", receiptSecret()).update(`public-audit:v1:${payload}`).digest("base64url");
}
export function signAuditReceipt(receipt: AuditReceipt): string {
  const sanitizedAttr = receipt.attribution ? sanitizeAttribution(receipt.attribution) : undefined;
  const cleanAttr = hasAttribution(sanitizedAttr) ? sanitizedAttr : undefined;
  const data = receiptSchema.parse({
    ...receipt,
    ...(cleanAttr ? { attribution: cleanAttr } : { attribution: undefined }),
    expiresAt: Date.now() + 60 * 60_000,
  });
  const payload = Buffer.from(JSON.stringify(data)).toString("base64url");
  return `${payload}.${receiptSignature(payload)}`;
}
export function verifyAuditReceipt(token: string): AuditReceipt | null {
  if (!token || token.length > 8192) return null;
  const [payload, signature, extra] = token.split(".");
  if (!payload || !signature || extra !== undefined) return null;
  try {
    const expected = Buffer.from(receiptSignature(payload));
    const supplied = Buffer.from(signature);
    if (expected.length !== supplied.length || !crypto.timingSafeEqual(expected, supplied)) return null;
    const parsed = receiptSchema.safeParse(JSON.parse(Buffer.from(payload, "base64url").toString()));
    if (!parsed.success || parsed.data.expiresAt <= Date.now()) return null;
    const { expiresAt: _expiresAt, attribution, ...rest } = parsed.data;
    const cleanAttr = attribution ? sanitizeAttribution(attribution) : undefined;
    return hasAttribution(cleanAttr) ? { ...rest, attribution: cleanAttr } : rest;
  } catch { return null; }
}

export function detectAiBotFromUserAgent(ua: string): string {
  const clean = ua || "";
  for (const p of AI_BOT_PATTERNS) {
    if (p.regex.test(clean)) return p.name;
  }
  return "";
}

export function recordTelemetryEvent(params: {
  eventType:
    | "ai_crawler_hit"
    | "bot_noise"
    | "public_audit"
    | "inbound_lead"
    | "outreach_click"
    | "article_view"
    | "report_view"
    | "llms_fetch";
  path: string;
  headers?: Pick<Headers, "get">;
  userAgent?: string;
  referer?: string;
  meta?: string;
  attribution?: Partial<AcquisitionAttribution>;
}) {
  if (shouldExcludeTelemetry(params.headers, params.userAgent)) return;
  try {
    pruneTelemetryEvents();
    const userAgent = params.userAgent || params.headers?.get("user-agent") || "";
    const aiBotName = detectAiBotFromUserAgent(userAgent);
    const generalBotName = aiBotName ? "" : detectGeneralBotFromUserAgent(userAgent);
    const botName = aiBotName || generalBotName;
    let finalType = params.eventType;
    if (aiBotName && ["article_view", "llms_fetch"].includes(params.eventType)) {
      finalType = "ai_crawler_hit";
    } else if (generalBotName && ["article_view", "report_view", "llms_fetch"].includes(params.eventType)) {
      finalType = "bot_noise";
    }
    const refererHeader = params.referer || params.headers?.get("referer") || "";
    const attr = sanitizeAttribution(params.attribution, refererHeader);
    ensureIpGeoSchema();
    const clientIp = extractPublicClientIp(params.headers);
    const cachedGeo = clientIp ? getCachedIpGeo(clientIp) : null;
    const headerCountry = (
      params.headers?.get("cf-ipcountry") ||
      params.headers?.get("x-vercel-ip-country") ||
      params.headers?.get("x-geo-country") ||
      params.headers?.get("x-country-code") ||
      ""
    )
      .trim()
      .toUpperCase();
    const countryCode =
      cachedGeo?.countryCode ||
      (/^[A-Z]{2}$/.test(headerCountry) && headerCountry !== "XX" ? headerCountry : "");
    const countryName = cachedGeo?.countryName || "";
    getDb()
      .prepare(
        `INSERT INTO telemetry_events (
          id, event_type, path, bot_name, user_agent, referer, meta,
          attribution_source, attribution_medium, attribution_campaign, referrer_host,
          client_ip, country_code, country_name, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        newId("tel"),
        finalType,
        cleanTelemetryPath(params.path),
        botName,
        userAgent.slice(0, 220),
        cleanTelemetryPath(params.referer || ""),
        (params.meta || "").slice(0, 240),
        attr.source,
        attr.medium,
        attr.campaign,
        attr.referrerHost,
        clientIp,
        countryCode,
        countryName,
        new Date().toISOString()
      );
    if (
      clientIp &&
      !cachedGeo &&
      !botName &&
      ["article_view", "report_view", "public_audit"].includes(finalType) &&
      process.env.NODE_ENV !== "test"
    ) {
      void resolveIpGeo(clientIp)
        .then((info) => {
          if (!info) return;
          try {
            getDb()
              .prepare(
                "UPDATE telemetry_events SET country_code = ?, country_name = ? WHERE client_ip = ? AND (country_code = '' OR country_name = '')"
              )
              .run(info.countryCode, info.countryName, clientIp);
          } catch {
            // ignore background enrichment failure
          }
        })
        .catch(() => {});
    }
  } catch {
    // Telemetry must never break primary request handling
  }
}

export function getTelemetrySummary(days = 7): TelemetrySummary {
  days = Number.isFinite(days) ? Math.max(1, Math.min(30, Math.floor(days))) : 7;
  const db = getDb();
  pruneTelemetryEvents();
  const since = new Date(Date.now() - days * 86400 * 1000).toISOString();

  const countBy = (sql: string, ...args: string[]) =>
    Number(db.prepare(sql).get(...args)?.cnt || 0);

  const totalEvents7d = countBy(
    "SELECT COUNT(*) AS cnt FROM telemetry_events WHERE created_at >= ?",
    since
  );
  const aiCrawlerHits7d = countBy(
    "SELECT COUNT(*) AS cnt FROM telemetry_events WHERE created_at >= ? AND bot_name != '' AND event_type IN ('ai_crawler_hit', 'article_view', 'report_view', 'llms_fetch')",
    since
  );
  const publicAudits7d = countBy(
    "SELECT COUNT(*) AS cnt FROM telemetry_events WHERE created_at >= ? AND event_type = 'public_audit'",
    since
  );
  const inboundLeads7d = countBy(
    "SELECT COUNT(*) AS cnt FROM telemetry_events WHERE created_at >= ? AND event_type = 'inbound_lead'",
    since
  );
  const outreachClicks7d = countBy(
    "SELECT COUNT(*) AS cnt FROM telemetry_events WHERE created_at >= ? AND event_type = 'outreach_click'",
    since
  );
  const articleViews7d = countBy(
    "SELECT COUNT(*) AS cnt FROM telemetry_events WHERE created_at >= ? AND event_type = 'article_view'",
    since
  );
  const reportViews7d = countBy(
    "SELECT COUNT(*) AS cnt FROM telemetry_events WHERE created_at >= ? AND event_type = 'report_view'",
    since
  );

  const botRows = db
    .prepare(
      `SELECT bot_name, COUNT(*) AS cnt, MAX(created_at) AS last_seen
       FROM telemetry_events
       WHERE created_at >= ? AND bot_name != '' AND event_type IN ('ai_crawler_hit', 'article_view', 'report_view', 'llms_fetch')
       GROUP BY bot_name
       ORDER BY cnt DESC
       LIMIT 10`
    )
    .all(since);

  const sourceRows = db
    .prepare(
      `SELECT attribution_source, attribution_medium, attribution_campaign, referrer_host,
         COUNT(*) AS events,
         SUM(CASE WHEN event_type = 'public_audit' THEN 1 ELSE 0 END) AS audits,
         SUM(CASE WHEN event_type = 'inbound_lead' THEN 1 ELSE 0 END) AS leads
       FROM telemetry_events
       WHERE created_at >= ? AND bot_name = ''
         AND (attribution_source != '' OR attribution_medium != '' OR attribution_campaign != '' OR referrer_host != '')
       GROUP BY attribution_source, attribution_medium, attribution_campaign, referrer_host
       ORDER BY leads DESC, audits DESC, events DESC
       LIMIT 12`
    )
    .all(since);

  const pathRows = db
    .prepare(
      `SELECT path, COUNT(*) AS cnt
       FROM telemetry_events
       WHERE created_at >= ? AND path != ''
       GROUP BY path
       ORDER BY cnt DESC
       LIMIT 8`
    )
    .all(since);

  const recentRows = db
    .prepare(
      `SELECT id, event_type, path, bot_name, meta, created_at
       FROM telemetry_events
       WHERE created_at >= ?
       ORDER BY created_at DESC
       LIMIT 20`
    )
    .all(since);

  return {
    totalEvents7d,
    aiCrawlerHits7d,
    publicAudits7d,
    inboundLeads7d,
    outreachClicks7d,
    articleViews7d,
    reportViews7d,
    botBreakdown: botRows.map((r) => ({
      botName: String(r.bot_name),
      count: Number(r.cnt || 0),
      lastSeen: String(r.last_seen || ""),
    })),
    sourceBreakdown: sourceRows.map((r) => ({
      source: String(r.attribution_source || ""),
      medium: String(r.attribution_medium || ""),
      campaign: String(r.attribution_campaign || ""),
      referrerHost: String(r.referrer_host || ""),
      events: Number(r.events || 0),
      audits: Number(r.audits || 0),
      leads: Number(r.leads || 0),
    })),
    topPaths: pathRows.map((r) => ({
      path: String(r.path),
      count: Number(r.cnt || 0),
    })),
    recentEvents: recentRows.map((r) => ({
      id: String(r.id),
      eventType: String(r.event_type),
      path: String(r.path),
      botName: String(r.bot_name),
      meta: String(r.meta),
      createdAt: String(r.created_at),
    })),
  };
}
