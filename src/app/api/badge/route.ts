import { NextRequest, NextResponse } from "next/server";
import { renderGeoBadgeSvg } from "@/lib/geo/badge";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const rawScore = Number(sp.get("score") ?? 0);
  const grade = sp.get("grade") || undefined;
  const label = sp.get("label") || "GEO Readiness";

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
