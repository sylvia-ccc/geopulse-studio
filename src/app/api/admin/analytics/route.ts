import { NextRequest, NextResponse } from "next/server";
import { requireAuthUser, unauthorizedResponse } from "@/lib/api-auth";
import { forbiddenAdminPermissionResponse, hasAdminPermission } from "@/lib/admin-permissions";
import {
  buildConversionFunnel,
  buildWinningContentInsights,
  normalizeChannelLabel,
  parsePublicAuditMeta,
  type AuditedSiteLeadClue,
  type ChannelRoiMetric,
} from "@/lib/admin-growth-insights";
import { DEMO_EMAIL } from "@/lib/auth";
import { getDb, listPublishedArticles } from "@/lib/db";
import { BENCHMARK_OBSERVATIONS } from "@/lib/geo/benchmarks-dataset";
import {
  countryCodeToFlag,
  ensureIpGeoSchema,
  enrichRecentVisitorGeo,
  isCloudNetwork,
  isLikelyCompanyOrigin,
  type IpGeoInfo,
} from "@/lib/ip-geo";
import { STRIPE_SKU_CATALOG, type StripeSku } from "@/lib/stripe";
import { getTelemetrySummary } from "@/lib/telemetry";
import { getGithubRepoAnalytics } from "@/lib/github-metrics";

export const dynamic = "force-dynamic";

function forbiddenAdmin() {
  return forbiddenAdminPermissionResponse("全站数据大盘与选题线索");
}

export async function GET(req: NextRequest) {
  const user = await requireAuthUser(req);
  if (!user) return unauthorizedResponse();
  if (!hasAdminPermission(user, "analytics")) return forbiddenAdmin();

  const rawDays = Number(req.nextUrl.searchParams.get("days") || "30");
  const days = Math.max(1, Math.min(90, Number.isFinite(rawDays) ? Math.floor(rawDays) : 30));
  const sinceIso = new Date(Date.now() - days * 86400 * 1000).toISOString();
  const since24hIso = new Date(Date.now() - 86400 * 1000).toISOString();
  const since7dIso = new Date(Date.now() - 7 * 86400 * 1000).toISOString();

  ensureIpGeoSchema();
  if (process.env.NODE_ENV !== "test") {
    await enrichRecentVisitorGeo(15).catch(() => 0);
  }
  const db = getDb();
  const telemetry = getTelemetrySummary(days);

  // 1. Traffic summary (24h + selected period)
  const todayRequests = Number(
    db
      .prepare("SELECT COUNT(*) AS cnt FROM telemetry_events WHERE created_at >= ?")
      .get(since24hIso)?.cnt || 0
  );
  const llmsTxtFetches = Number(
    db
      .prepare(
        "SELECT COUNT(*) AS cnt FROM telemetry_events WHERE created_at >= ? AND event_type = 'llms_fetch'"
      )
      .get(sinceIso)?.cnt || 0
  );
  const humanPageViews = telemetry.articleViews7d + telemetry.reportViews7d;

  // 2. Daily trend (last min(days, 30) days, padded with 0-value days for clean charting)
  const trendDays = Math.min(days, 30);
  const trendSinceIso = new Date(Date.now() - trendDays * 86400 * 1000).toISOString();
  const eventDayRows = db
    .prepare(
      `SELECT substr(created_at, 1, 10) AS day,
              COUNT(*) AS total,
              SUM(CASE WHEN event_type IN ('article_view', 'report_view') THEN 1 ELSE 0 END) AS human_views,
              SUM(CASE WHEN event_type = 'ai_crawler_hit' THEN 1 ELSE 0 END) AS crawler_hits,
              SUM(CASE WHEN event_type = 'public_audit' THEN 1 ELSE 0 END) AS audits,
              SUM(CASE WHEN event_type = 'inbound_lead' THEN 1 ELSE 0 END) AS leads
       FROM telemetry_events
       WHERE created_at >= ?
       GROUP BY day
       ORDER BY day ASC`
    )
    .all(trendSinceIso);
  const userDayRows = db
    .prepare(
      `SELECT substr(created_at, 1, 10) AS day, COUNT(*) AS cnt
       FROM users
       WHERE email != ? AND created_at >= ?
       GROUP BY day`
    )
    .all(DEMO_EMAIL, trendSinceIso);

  const eventByDay = new Map(eventDayRows.map((r) => [String(r.day), r]));
  const userByDay = new Map(userDayRows.map((r) => [String(r.day), Number(r.cnt || 0)]));
  const dailySeries: Array<{
    date: string;
    total: number;
    humanViews: number;
    crawlerHits: number;
    audits: number;
    leads: number;
    newUsers: number;
  }> = [];
  for (let i = trendDays - 1; i >= 0; i--) {
    const dayStr = new Date(Date.now() - i * 86400 * 1000).toISOString().slice(0, 10);
    const ev = eventByDay.get(dayStr);
    dailySeries.push({
      date: dayStr,
      total: Number(ev?.total || 0),
      humanViews: Number(ev?.human_views || 0),
      crawlerHits: Number(ev?.crawler_hits || 0),
      audits: Number(ev?.audits || 0),
      leads: Number(ev?.leads || 0),
      newUsers: userByDay.get(dayStr) || 0,
    });
  }

  // 3. Indexing & Search/AI Crawler Coverage (distinct URLs crawled per engine!)
  const publishedArticles = listPublishedArticles().length;
  const programmaticCheckPages = BENCHMARK_OBSERVATIONS.length;
  const staticCorePages = 12;
  const totalSitemapUrls = staticCorePages + publishedArticles + programmaticCheckPages;

  const crawlerCoverageRows = db
    .prepare(
      `SELECT bot_name,
              COUNT(*) AS hits,
              COUNT(DISTINCT path) AS distinct_paths,
              MAX(created_at) AS last_seen
       FROM telemetry_events
       WHERE created_at >= ? AND event_type = 'ai_crawler_hit' AND bot_name != ''
       GROUP BY bot_name
       ORDER BY hits DESC
       LIMIT 20`
    )
    .all(sinceIso);

  const crawlerCoverage = crawlerCoverageRows.map((r) => ({
    botName: String(r.bot_name),
    hits: Number(r.hits || 0),
    distinctPaths: Number(r.distinct_paths || 0),
    lastSeen: String(r.last_seen),
  }));

  const uniqueCrawledPaths = Number(
    db
      .prepare(
        `SELECT COUNT(DISTINCT path) AS cnt
         FROM telemetry_events
         WHERE created_at >= ? AND event_type = 'ai_crawler_hit' AND path != ''`
      )
      .get(sinceIso)?.cnt || 0
  );

  // 4. Top 15 Visited Pages (Human vs AI Crawlers side by side)
  const topPageRows = db
    .prepare(
      `SELECT path,
              COUNT(*) AS total,
              SUM(CASE WHEN event_type IN ('article_view', 'report_view') THEN 1 ELSE 0 END) AS human_views,
              SUM(CASE WHEN event_type = 'ai_crawler_hit' THEN 1 ELSE 0 END) AS crawler_hits
       FROM telemetry_events
       WHERE created_at >= ? AND path != ''
       GROUP BY path
       ORDER BY total DESC
       LIMIT 15`
    )
    .all(sinceIso);

  const topPages = topPageRows.map((r) => ({
    path: String(r.path),
    total: Number(r.total || 0),
    humanViews: Number(r.human_views || 0),
    crawlerHits: Number(r.crawler_hits || 0),
  }));

  // 5. AI Citation & Site Audit Inventory
  const citationRow = db
    .prepare(
      `SELECT COUNT(*) AS total,
              SUM(CASE WHEN mentioned = 1 THEN 1 ELSE 0 END) AS cited
       FROM citation_checks`
    )
    .get();
  const totalCitations = Number(citationRow?.total || 0);
  const citedCount = Number(citationRow?.cited || 0);
  const auditSnapshots = Number(
    db.prepare("SELECT COUNT(*) AS cnt FROM site_audit_snapshots").get()?.cnt || 0
  );

  // 6. Multi-channel Syndication Reach
  const channelOrderRows = db
    .prepare(
      `SELECT platform_name, platform_type,
              COUNT(*) AS total_orders,
              SUM(CASE WHEN status = 'published' THEN 1 ELSE 0 END) AS published_count,
              MAX(CASE WHEN status = 'published' THEN updated_at ELSE NULL END) AS last_published_at
       FROM distribution_orders
       GROUP BY platform_name, platform_type
       ORDER BY published_count DESC, total_orders DESC`
    )
    .all();

  const channelReach = channelOrderRows.map((r) => ({
    platformName: String(r.platform_name),
    platformType: String(r.platform_type),
    totalOrders: Number(r.total_orders || 0),
    publishedCount: Number(r.published_count || 0),
    lastPublishedAt: r.last_published_at ? String(r.last_published_at) : null,
  }));

  // 7. Users, Credits & Live Stripe Revenue
  const userStatsRow = db
    .prepare(
      `SELECT COUNT(*) AS real_users,
              SUM(CASE WHEN plan IN ('pro', 'enterprise') THEN 1 ELSE 0 END) AS paid_users,
              SUM(credits_balance) AS total_credits,
              SUM(CASE WHEN created_at >= ? THEN 1 ELSE 0 END) AS new_users_7d,
              SUM(CASE WHEN created_at >= ? THEN 1 ELSE 0 END) AS new_users_period
       FROM users
       WHERE email != ?`
    )
    .get(since7dIso, sinceIso, DEMO_EMAIL);

  const paymentRows = db
    .prepare(
      `SELECT event_id, provider, buyer_email, product_sku, action_taken, created_at
       FROM payment_webhook_events
       WHERE provider = 'stripe'
         AND action_taken NOT LIKE 'starter_pack_limit_reached:%'
       ORDER BY created_at DESC
       LIMIT 100`
    )
    .all();

  let stripeRevenueCents = 0;
  const payingEmailSet = new Set<string>();
  const recentPayments = paymentRows.slice(0, 20).map((r) => {
    const sku = String(r.product_sku) as StripeSku;
    const cents = STRIPE_SKU_CATALOG[sku]?.defaultAmountUsdCents || 0;
    return {
      eventId: String(r.event_id),
      buyerEmail: String(r.buyer_email),
      productSku: sku,
      amountUsd: Number((cents / 100).toFixed(2)),
      actionTaken: String(r.action_taken),
      createdAt: String(r.created_at),
    };
  });
  for (const r of paymentRows) {
    const sku = String(r.product_sku) as StripeSku;
    stripeRevenueCents += STRIPE_SKU_CATALOG[sku]?.defaultAmountUsdCents || 0;
    if (r.buyer_email) payingEmailSet.add(String(r.buyer_email).toLowerCase());
  }

  // 8. Inbound Leads & Outreach Leads
  const recentLeadRows = db
    .prepare(
      `SELECT id, company_name, contact_name, email, website_url, segment, audit_score, status, created_at
       FROM outreach_leads
       ORDER BY created_at DESC
       LIMIT 20`
    )
    .all();
  const recentLeads = recentLeadRows.map((r) => ({
    id: String(r.id),
    companyName: String(r.company_name || ""),
    contactName: String(r.contact_name || ""),
    email: String(r.email || ""),
    websiteUrl: String(r.website_url || ""),
    segment: String(r.segment || ""),
    auditScore: r.audit_score !== null && r.audit_score !== undefined ? Number(r.audit_score) : null,
    status: String(r.status || ""),
    createdAt: String(r.created_at),
  }));

  // 9. Actionable Content Growth Intelligence: Winning Articles, Topic Clusters & Replication Clues
  const publishedArticleList = listPublishedArticles();
  const articleTelemetryRows = db
    .prepare(
      `SELECT path,
              SUM(CASE WHEN event_type IN ('article_view', 'report_view') THEN 1 ELSE 0 END) AS human_views,
              SUM(CASE WHEN event_type = 'ai_crawler_hit' THEN 1 ELSE 0 END) AS crawler_hits,
              COUNT(DISTINCT CASE WHEN event_type = 'ai_crawler_hit' AND bot_name != '' THEN bot_name ELSE NULL END) AS distinct_bots
       FROM telemetry_events
       WHERE created_at >= ? AND path LIKE '/p/%'
       GROUP BY path`
    )
    .all(sinceIso);

  const channelCountRows = db
    .prepare(
      `SELECT article_id, COUNT(DISTINCT platform_type) AS cnt
       FROM distribution_orders
       WHERE status = 'published'
       GROUP BY article_id`
    )
    .all();
  const channelCountsByArticleId = new Map<string, number>(
    channelCountRows.map((r) => [String(r.article_id), Number(r.cnt || 0)])
  );

  const { winningArticles, topicClusters } = buildWinningContentInsights({
    articles: publishedArticleList.map((a) => ({
      id: a.id,
      slug: a.slug,
      title: a.title,
      geoScore: a.geoScore,
      targetKeyword: a.targetKeyword,
      archetype: a.archetype,
    })),
    articleTelemetry: articleTelemetryRows.map((r) => ({
      path: String(r.path || ""),
      humanViews: Number(r.human_views || 0),
      crawlerHits: Number(r.crawler_hits || 0),
      distinctBots: Number(r.distinct_bots || 0),
    })),
    channelCountsByArticleId,
  });

  // 10. Channel Attribution ROI (grouped by human-readable acquisition channel)
  const channelRoiMap = new Map<string, { visits: number; audits: number; leads: number }>();
  for (const s of telemetry.sourceBreakdown || []) {
    const label = normalizeChannelLabel(s.source, s.referrerHost);
    const prev = channelRoiMap.get(label) || { visits: 0, audits: 0, leads: 0 };
    prev.visits += Number(s.events || 0);
    prev.audits += Number(s.audits || 0);
    prev.leads += Number(s.leads || 0);
    channelRoiMap.set(label, prev);
  }
  const channelRoi: ChannelRoiMetric[] = Array.from(channelRoiMap.entries())
    .map(([channel, stats]) => ({
      channel,
      visits: stats.visits,
      audits: stats.audits,
      leads: stats.leads,
      auditRatePct: stats.visits > 0 ? Number(((stats.audits / stats.visits) * 100).toFixed(1)) : 0,
    }))
    .sort((a, b) => b.audits - a.audits || b.visits - a.visits)
    .slice(0, 12);

  // 11. Recently Audited External Websites (real prospect demand clues)
  const auditEventRows = db
    .prepare(
      `SELECT meta, attribution_source, referrer_host, created_at
       FROM telemetry_events
       WHERE created_at >= ? AND event_type = 'public_audit' AND meta LIKE 'site:%'
       ORDER BY created_at DESC
       LIMIT 30`
    )
    .all(sinceIso);
  const recentAuditedSites: AuditedSiteLeadClue[] = [];
  for (const r of auditEventRows) {
    const parsed = parsePublicAuditMeta(String(r.meta || ""));
    if (!parsed) continue;
    recentAuditedSites.push({
      domain: parsed.domain,
      score: parsed.score,
      locale: parsed.locale,
      source: normalizeChannelLabel(String(r.attribution_source || ""), String(r.referrer_host || "")),
      createdAt: String(r.created_at),
    });
  }

  // 12. Queued Autopilot topics count + End-to-end Conversion Funnel
  const queuedTopicsCount = Number(
    db.prepare("SELECT COUNT(*) AS cnt FROM growth_topics WHERE status IN ('queued', 'review_pending')").get()
      ?.cnt || 0
  );

  const funnel = buildConversionFunnel({
    humanPageViews,
    publicAudits: telemetry.publicAudits7d,
    newUsersPeriod: Number(userStatsRow?.new_users_period || 0),
    inboundLeads: telemetry.inboundLeads7d,
    stripePaidOrders: paymentRows.length,
  });

  // 13. Granular Real Human Reader Country / City / Org Breakdown (IP Geo)
  const geoMap = new Map<string, IpGeoInfo>();
  const geoCacheRows = db
    .prepare("SELECT * FROM ip_geo_cache")
    .all() as Array<Record<string, unknown>>;
  for (const g of geoCacheRows) {
    geoMap.set(String(g.ip), {
      ip: String(g.ip),
      countryCode: String(g.country_code || ""),
      countryName: String(g.country_name || ""),
      region: String(g.region || ""),
      city: String(g.city || ""),
      org: String(g.org || ""),
      isp: String(g.isp || ""),
      isChina: Boolean(Number(g.is_china || 0)),
      isCloudAsn: Boolean(Number(g.is_cloud_asn || 0)),
      resolvedAt: String(g.resolved_at || ""),
    });
  }

  const humanTelemetryRows = db
    .prepare(
      `SELECT id, event_type, path, attribution_source, referrer_host, meta,
              client_ip, country_code, country_name, created_at
       FROM telemetry_events
       WHERE created_at >= ?
         AND bot_name = ''
         AND event_type IN ('article_view', 'report_view', 'public_audit')
       ORDER BY created_at DESC
       LIMIT 250`
    )
    .all(sinceIso) as Array<Record<string, unknown>>;

  const countryAgg = new Map<
    string,
    {
      countryCode: string;
      countryName: string;
      flag: string;
      readers: number;
      audits: number;
      ips: Set<string>;
      realOfficeHits: number;
      cloudHits: number;
    }
  >();

  let trackedIpEventsCount = 0;
  const recentHumanReaders: Array<{
    id: string;
    eventType: string;
    path: string;
    source: string;
    countryCode: string;
    countryName: string;
    flag: string;
    city: string;
    org: string;
    isCloudAsn: boolean;
    isLikelyRealOffice: boolean;
    originNote: string;
    auditedDomain: string;
    createdAt: string;
  }> = [];

  for (const r of humanTelemetryRows) {
    const clientIp = String(r.client_ip || "");
    const geo = clientIp ? geoMap.get(clientIp) : undefined;
    const countryCode = String(r.country_code || geo?.countryCode || "");
    const countryName = String(r.country_name || geo?.countryName || (countryCode || "未采集 IP（旧记录）"));
    const city = geo?.city || "";
    const org = geo?.org || geo?.isp || "";
    const isCloud = geo ? geo.isCloudAsn : isCloudNetwork(org, "");
    const parsedMeta = parsePublicAuditMeta(String(r.meta || ""));
    const auditedDomain = parsedMeta?.domain || "";
    const originCheck = isLikelyCompanyOrigin({
      countryCode,
      org,
      isp: geo?.isp || "",
      isCloudAsn: isCloud,
      auditedDomain,
    });
    const evType = String(r.event_type || "");
    const isAudit = evType === "public_audit";

    if (clientIp || countryCode) {
      trackedIpEventsCount++;
      const key = countryCode || "UNKNOWN";
      const prev = countryAgg.get(key) || {
        countryCode: key,
        countryName: countryCode ? countryName : "待解析",
        flag: countryCodeToFlag(countryCode),
        readers: 0,
        audits: 0,
        ips: new Set<string>(),
        realOfficeHits: 0,
        cloudHits: 0,
      };
      if (isAudit) prev.audits++;
      else prev.readers++;
      if (clientIp) prev.ips.add(clientIp);
      if (originCheck.isLikelyRealOffice) prev.realOfficeHits++;
      else if (isCloud) prev.cloudHits++;
      countryAgg.set(key, prev);
    }

    if (recentHumanReaders.length < 25) {
      recentHumanReaders.push({
        id: String(r.id),
        eventType: evType,
        path: String(r.path || "/"),
        source: normalizeChannelLabel(String(r.attribution_source || ""), String(r.referrer_host || "")),
        countryCode,
        countryName,
        flag: countryCodeToFlag(countryCode),
        city,
        org,
        isCloudAsn: isCloud,
        isLikelyRealOffice: originCheck.isLikelyRealOffice,
        originNote: originCheck.reason,
        auditedDomain,
        createdAt: String(r.created_at),
      });
    }
  }

  const humanReaderCountries = Array.from(countryAgg.values())
    .map((c) => ({
      countryCode: c.countryCode,
      countryName: c.countryName,
      flag: c.flag,
      readers: c.readers,
      audits: c.audits,
      total: c.readers + c.audits,
      uniqueIps: c.ips.size,
      realOfficeHits: c.realOfficeHits,
      cloudHits: c.cloudHits,
    }))
    .sort((a, b) => b.total - a.total)
    .slice(0, 15);

  const forceGithubRefresh = req.nextUrl.searchParams.get("refreshGithub") === "1";
  const githubMetrics = await getGithubRepoAnalytics({
    realUsers: Number(userStatsRow?.real_users || 0),
    publicAudits: telemetry.publicAudits7d,
    stripeRevenueUsd: Number((stripeRevenueCents / 100).toFixed(2)),
    publishedArticles,
    forceRefresh: forceGithubRefresh,
  });

  return NextResponse.json({
    days,
    generatedAt: new Date().toISOString(),
    overview: {
      totalRequests: telemetry.totalEvents7d,
      todayRequests,
      humanPageViews,
      articleViews: telemetry.articleViews7d,
      reportViews: telemetry.reportViews7d,
      aiCrawlerHits: telemetry.aiCrawlerHits7d,
      activeCrawlerEngines: crawlerCoverage.length,
      llmsTxtFetches,
      publicAudits: telemetry.publicAudits7d,
      auditSnapshots,
      inboundLeads: telemetry.inboundLeads7d,
      realUsers: Number(userStatsRow?.real_users || 0),
      newUsers7d: Number(userStatsRow?.new_users_7d || 0),
      newUsersPeriod: Number(userStatsRow?.new_users_period || 0),
      paidUsers: Number(userStatsRow?.paid_users || 0),
      totalCreditsBalance: Number(userStatsRow?.total_credits || 0),
      stripePaidOrders: paymentRows.length,
      stripeRevenueUsd: Number((stripeRevenueCents / 100).toFixed(2)),
      payingCustomers: payingEmailSet.size,
      queuedTopicsCount,
    },
    indexing: {
      publishedArticles,
      programmaticCheckPages,
      staticCorePages,
      totalSitemapUrls,
      uniqueCrawledPaths,
      llmsTxtFetches,
      crawlerCoverage,
      citations: {
        total: totalCitations,
        cited: citedCount,
        hitRate: totalCitations > 0 ? Math.round((citedCount / totalCitations) * 100) : 0,
      },
    },
    funnel,
    winningArticles,
    topicClusters,
    channelRoi,
    recentAuditedSites,
    githubMetrics,
    humanReaderGeo: {
      countries: humanReaderCountries,
      recentReaders: recentHumanReaders,
      trackedIpEventsCount,
      uniqueCountriesCount: humanReaderCountries.filter((c) => c.countryCode !== "UNKNOWN").length,
    },
    dailySeries,
    topPages,
    sourceBreakdown: telemetry.sourceBreakdown || [],
    channelReach,
    recentPayments,
    recentLeads,
  });
}
