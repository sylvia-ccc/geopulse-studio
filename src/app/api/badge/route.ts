import { NextRequest, NextResponse } from "next/server";
import { renderGeoBadgeSvg } from "@/lib/geo/badge";
import { findBenchmarkByDomain } from "@/lib/geo/benchmarks-dataset";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const domain = sp.get("domain")?.trim() || "";
  const benchmark = domain ? findBenchmarkByDomain(domain) : null;
  const scoreParam = sp.get("score");
  const rawScore =
    scoreParam !== null && scoreParam !== ""
      ? Number(scoreParam)
      : benchmark
        ? benchmark.score
        : 0;
  const grade = sp.get("grade") || benchmark?.grade || undefined;
  const label = sp.get("label") || "WorkAgent GEO";

  const svg = renderGeoBadgeSvg({
    score: Number.isFinite(rawScore) ? rawScore : 0,
    grade,
    label,
  });

  return new NextResponse(svg, {
    status: 200,
    headers: {
      "Content-Type": "image/svg+xml; charset=utf-8",
      "Cache-Control": "public, max-age=3600, s-maxage=3600",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
