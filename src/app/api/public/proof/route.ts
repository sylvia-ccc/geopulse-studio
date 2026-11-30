import { NextResponse } from "next/server";
import { getDb, listPublishedArticles } from "@/lib/db";
import { getTelemetrySummary } from "@/lib/telemetry";
import { SEARCH_VISIBILITY_BENCHMARKS } from "@/lib/geo/visibility-benchmarks";

export const dynamic = "force-dynamic";

export async function GET() {
  const telemetry7d = getTelemetrySummary(7);
  const telemetry30d = getTelemetrySummary(30);
  const publishedArticles = listPublishedArticles();
  const db = getDb();
  const userCountRow = db
    .prepare("SELECT COUNT(*) as cnt FROM users WHERE email != 'demo@geopulse.ai'")
    .get() as { cnt?: number } | undefined;
  const brandCountRow = db
    .prepare("SELECT COUNT(*) as cnt FROM brands")
    .get() as { cnt?: number } | undefined;
  const publishedChannelOrdersRow = db
    .prepare("SELECT COUNT(*) as cnt FROM distribution_orders WHERE status = 'published'")
    .get() as { cnt?: number } | undefined;

  return NextResponse.json(
    {
      observedAt: new Date().toISOString(),
      identityBasis: "user-agent-claim",
      disclaimer:
        "Live aggregated production telemetry excluding test probes and router prefetches. Crawler names reflect self-reported User-Agent strings, not independent bot verification or citation guarantees.",
      totals: {
        publishedArticles: publishedArticles.length,
        syndicatedChannelDeliveries: Number(publishedChannelOrdersRow?.cnt || 0),
        registeredAccounts: Number(userCountRow?.cnt || 0),
        activeBrands: Number(brandCountRow?.cnt || 0),
      },
      last7d: {
        totalEvents: telemetry7d.totalEvents7d,
        articleViews: telemetry7d.articleViews7d,
        publicAudits: telemetry7d.publicAudits7d,
        aiCrawlerHits: telemetry7d.aiCrawlerHits7d,
        botBreakdown: telemetry7d.botBreakdown,
      },
      last30d: {
        totalEvents: telemetry30d.totalEvents7d,
        articleViews: telemetry30d.articleViews7d,
        publicAudits: telemetry30d.publicAudits7d,
        aiCrawlerHits: telemetry30d.aiCrawlerHits7d,
      },
      searchVisibilityBenchmarks: SEARCH_VISIBILITY_BENCHMARKS,
    },
    {
      status: 200,
      headers: {
        "Cache-Control": "public, max-age=60",
      },
    }
  );
}
