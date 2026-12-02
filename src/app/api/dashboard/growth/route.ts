import { NextRequest, NextResponse } from "next/server";
import { requireAuthUser, unauthorizedResponse } from "@/lib/api-auth";
import { getDb, listArticlesByUser, listPublishLogs } from "@/lib/db";
import {
  computeSiteAuditComparison,
  listSiteAuditSnapshots,
  type SiteAuditSnapshot,
} from "@/lib/site-audit-history";

export const dynamic = "force-dynamic";

export interface DashboardGrowthPayload {
  auditProgression: {
    primaryDomain: string;
    firstScore: number | null;
    latestScore: number | null;
    delta: number | null;
    totalAudits: number;
    newlyFixed: string[];
    timeline: Array<{
      id: string;
      date: string;
      fullDate: string;
      score: number;
      grade: string;
    }>;
    domains: Array<{
      domain: string;
      firstScore: number;
      latestScore: number;
      delta: number;
      runs: number;
      latestGrade: string;
      latestAt: string;
    }>;
  };
  crawlerStats: {
    totalCrawlerHits30d: number;
    totalHumanViews30d: number;
    crawledArticlesCount: number;
    publishedArticlesCount: number;
    syndicatedDeliveriesCount: number;
    dailyTrend14d: Array<{
      date: string;
      label: string;
      aiBots: number;
      humanViews: number;
    }>;
    botBreakdown: Array<{
      botName: string;
      hits: number;
      lastSeen: string;
    }>;
  };
  articleIndexing: Array<{
    id: string;
    title: string;
    slug: string;
    geoScore: number;
    status: "draft" | "published";
    views: number;
    crawlerHits: number;
    crawlers: string[];
    channels: string[];
    indexedStatus: "crawled" | "syndicated" | "published" | "draft";
    updatedAt: string;
  }>;
}

function toShortDate(iso: string): string {
  try {
    const d = new Date(iso);
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${m}-${day}`;
  } catch {
    return iso.slice(5, 10);
  }
}

function buildAuditProgression(snapshots: SiteAuditSnapshot[]) {
  if (snapshots.length === 0) {
    return {
      primaryDomain: "",
      firstScore: null,
      latestScore: null,
      delta: null,
      totalAudits: 0,
      newlyFixed: [] as string[],
      timeline: [],
      domains: [],
    };
  }

  // Group by origin (snapshots are newest-first)
  const byOrigin = new Map<string, SiteAuditSnapshot[]>();
  for (const snap of snapshots) {
    const list = byOrigin.get(snap.origin) || [];
    list.push(snap);
    byOrigin.set(snap.origin, list);
  }

  const domains = Array.from(byOrigin.entries()).map(([origin, list]) => {
    const chronological = [...list].reverse();
    const first = chronological[0];
    const latest = chronological[chronological.length - 1];
    return {
      domain: origin.replace(/^https?:\/\//i, ""),
      origin,
      firstScore: first.overallScore,
      latestScore: latest.overallScore,
      delta: latest.overallScore - first.overallScore,
      runs: chronological.length,
      latestGrade: latest.grade,
      latestAt: latest.createdAt,
      chronological,
    };
  });

  // Prefer the most recent domain that has >= 2 runs (real before/after comparison), else most recent overall
  const primary =
    domains.find((d) => d.runs >= 2) ||
    domains[0];

  let newlyFixed: string[] = [];
  if (primary && primary.chronological.length >= 2) {
    const first = primary.chronological[0];
    const latest = primary.chronological[primary.chronological.length - 1];
    const cmp = computeSiteAuditComparison(first, {
      targetUrl: latest.targetUrl,
      origin: latest.origin,
      auditedAt: latest.createdAt,
      overallScore: latest.overallScore,
      grade: latest.grade as "S" | "A" | "B" | "C" | "D",
      httpStatus: latest.httpStatus,
      ttfbMs: latest.ttfbMs,
      checks: latest.checks,
      botPermissions: latest.botPermissions,
      extractedMeta: { title: "", description: "", h1: "", llmsPreview: "" },
      recommendations: [],
    });
    newlyFixed = cmp.newlyFixed;
  }

  const timeline = primary.chronological.slice(-10).map((s) => ({
    id: s.id,
    date: toShortDate(s.createdAt),
    fullDate: s.createdAt,
    score: s.overallScore,
    grade: s.grade,
  }));

  return {
    primaryDomain: primary.domain,
    firstScore: primary.firstScore,
    latestScore: primary.latestScore,
    delta: primary.delta,
    totalAudits: snapshots.length,
    newlyFixed,
    timeline,
    domains: domains.slice(0, 6).map(({ domain, firstScore, latestScore, delta, runs, latestGrade, latestAt }) => ({
      domain,
      firstScore,
      latestScore,
      delta,
      runs,
      latestGrade,
      latestAt,
    })),
  };
}

export async function GET(req: NextRequest) {
  const user = await requireAuthUser(req);
  if (!user) return unauthorizedResponse();

  const db = getDb();
  const snapshots = listSiteAuditSnapshots(user.id, 40);
  const articles = listArticlesByUser(user.id);
  const publishLogs = listPublishLogs(user.id, 120);

  const auditProgression = buildAuditProgression(snapshots);

  // Build path lookup for all user's published articles
  const publishedArticles = articles.filter((a) => a.status === "published");
  const slugByPath = new Map<string, string>();
  for (const a of publishedArticles) {
    slugByPath.set(`/p/${a.slug}`, a.slug);
  }

  // Group successful external/internal channel publications per article
  const channelsByArticleId = new Map<string, Set<string>>();
  let syndicatedDeliveriesCount = 0;
  for (const log of publishLogs) {
    if (log.status !== "success") continue;
    syndicatedDeliveriesCount += 1;
    const set = channelsByArticleId.get(log.articleId) || new Set<string>();
    set.add(log.channelName);
    channelsByArticleId.set(log.articleId, set);
  }

  // Prepare 14-day bucket map
  const now = new Date();
  const dailyMap = new Map<string, { date: string; label: string; aiBots: number; humanViews: number }>();
  for (let i = 13; i >= 0; i--) {
    const d = new Date(now.getTime() - i * 86400_000);
    const isoDay = d.toISOString().slice(0, 10);
    dailyMap.set(isoDay, {
      date: isoDay,
      label: `${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`,
      aiBots: 0,
      humanViews: 0,
    });
  }

  const crawlerHitsBySlug = new Map<string, number>();
  const crawlerNamesBySlug = new Map<string, Set<string>>();
  const botGlobalCounts = new Map<string, { hits: number; lastSeen: string }>();
  let totalCrawlerHits30d = 0;
  let totalHumanViews30d = 0;

  if (publishedArticles.length > 0) {
    const since30d = new Date(Date.now() - 30 * 86400_000).toISOString();
    const paths = Array.from(slugByPath.keys());
    const placeholders = paths.map(() => "?").join(",");

    const telRows = db
      .prepare(
        `SELECT event_type, path, bot_name, created_at
         FROM telemetry_events
         WHERE created_at >= ?
           AND path IN (${placeholders})
           AND event_type IN ('ai_crawler_hit', 'article_view', 'bot_noise')`
      )
      .all(since30d, ...paths) as Array<{
      event_type: string;
      path: string;
      bot_name: string;
      created_at: string;
    }>;

    for (const r of telRows) {
      const slug = slugByPath.get(r.path);
      if (!slug) continue;
      const dayKey = String(r.created_at || "").slice(0, 10);
      const bucket = dailyMap.get(dayKey);

      const isBot = Boolean(r.bot_name) && r.event_type !== "article_view";
      if (isBot || r.event_type === "ai_crawler_hit") {
        const bot = (r.bot_name || "AI Crawler").trim();
        totalCrawlerHits30d += 1;
        crawlerHitsBySlug.set(slug, (crawlerHitsBySlug.get(slug) || 0) + 1);
        const set = crawlerNamesBySlug.get(slug) || new Set<string>();
        set.add(bot);
        crawlerNamesBySlug.set(slug, set);

        const prev = botGlobalCounts.get(bot);
        if (!prev || r.created_at > prev.lastSeen) {
          botGlobalCounts.set(bot, { hits: (prev?.hits || 0) + 1, lastSeen: r.created_at });
        } else {
          botGlobalCounts.set(bot, { hits: prev.hits + 1, lastSeen: prev.lastSeen });
        }
        if (bucket) bucket.aiBots += 1;
      } else if (r.event_type === "article_view") {
        totalHumanViews30d += 1;
        if (bucket) bucket.humanViews += 1;
      }
    }
  }

  const botBreakdown = Array.from(botGlobalCounts.entries())
    .map(([botName, v]) => ({ botName, hits: v.hits, lastSeen: v.lastSeen }))
    .sort((a, b) => b.hits - a.hits)
    .slice(0, 8);

  const articleIndexing = articles
    .slice(0, 15)
    .map((a) => {
      const crawlerHits = crawlerHitsBySlug.get(a.slug) || 0;
      const crawlers = Array.from(crawlerNamesBySlug.get(a.slug) || []);
      const channels = Array.from(channelsByArticleId.get(a.id) || []);
      let indexedStatus: "crawled" | "syndicated" | "published" | "draft" = "draft";
      if (a.status === "published") {
        if (crawlerHits > 0) indexedStatus = "crawled";
        else if (channels.length > 1) indexedStatus = "syndicated";
        else indexedStatus = "published";
      }
      return {
        id: a.id,
        title: a.title,
        slug: a.slug,
        geoScore: a.geoScore,
        status: a.status,
        views: a.views,
        crawlerHits,
        crawlers,
        channels,
        indexedStatus,
        updatedAt: a.updatedAt,
      };
    })
    .sort((a, b) => {
      // Prioritize crawled -> published -> higher crawlerHits -> views
      const rank = { crawled: 3, syndicated: 2, published: 1, draft: 0 };
      const rDiff = rank[b.indexedStatus] - rank[a.indexedStatus];
      if (rDiff !== 0) return rDiff;
      if (b.crawlerHits !== a.crawlerHits) return b.crawlerHits - a.crawlerHits;
      return b.views - a.views;
    });

  const crawledArticlesCount = publishedArticles.filter(
    (a) => (crawlerHitsBySlug.get(a.slug) || 0) > 0
  ).length;

  const payload: DashboardGrowthPayload = {
    auditProgression,
    crawlerStats: {
      totalCrawlerHits30d,
      totalHumanViews30d,
      crawledArticlesCount,
      publishedArticlesCount: publishedArticles.length,
      syndicatedDeliveriesCount,
      dailyTrend14d: Array.from(dailyMap.values()),
      botBreakdown,
    },
    articleIndexing,
  };

  return NextResponse.json(payload, { headers: { "Cache-Control": "no-store" } });
}
