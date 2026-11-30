import { NextRequest, NextResponse } from "next/server";
import { getBaseUrl } from "@/lib/api-auth";
import { getIndexNowKey } from "@/lib/indexnow";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const key = getIndexNowKey(getBaseUrl(req));
  return new NextResponse(key, {
    status: 200,
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "public, max-age=3600",
    },
  });
}
