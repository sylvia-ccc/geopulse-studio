import { NextResponse } from "next/server";
import {
  BENCHMARK_OBSERVATIONS,
  SELF_BENCHMARK_REFERENCE,
  computeBenchmarkSummary,
} from "@/lib/geo/benchmarks-dataset";

export const dynamic = "force-dynamic";

export async function GET() {
  const summary = computeBenchmarkSummary(BENCHMARK_OBSERVATIONS);
  return NextResponse.json(
    {
      methodology:
        "Live HTTP checks run with GeoPulse Studio's open-source runLiveSiteGeoAudit() engine against public root homepages, /robots.txt, /llms.txt, and /sitemap.xml. Scores measure technical crawler-readiness signals at observation time, not search rankings or AI citations.",
      summary,
      selfAuditReference: SELF_BENCHMARK_REFERENCE,
      sites: BENCHMARK_OBSERVATIONS,
    },
    {
      status: 200,
      headers: {
        "Cache-Control": "public, max-age=300",
      },
    }
  );
}
