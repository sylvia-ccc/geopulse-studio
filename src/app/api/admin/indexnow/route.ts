import { NextRequest, NextResponse } from "next/server";
import { getBaseUrl, requireAuthUser, unauthorizedResponse } from "@/lib/api-auth";
import { forbiddenAdminPermissionResponse, hasAdminPermission } from "@/lib/admin-permissions";
import { listPublishedArticles } from "@/lib/db";
import { BENCHMARK_OBSERVATIONS } from "@/lib/geo/benchmarks-dataset";
import { submitUrlsToIndexNow } from "@/lib/indexnow";

export async function POST(req: NextRequest) {
  const user = await requireAuthUser(req);
  if (!user) return unauthorizedResponse();
  if (!hasAdminPermission(user, "analytics")) {
    return forbiddenAdminPermissionResponse("全站数据大盘与选题线索");
  }

  const baseUrl = getBaseUrl(req).replace(/\/$/, "");
  const body = (await req.json().catch(() => ({}))) as { urls?: string[] };

  let urls: string[] = [];
  if (Array.isArray(body.urls) && body.urls.length > 0) {
    urls = body.urls.filter((u): u is string => typeof u === "string");
  } else {
    const articles = listPublishedArticles();
    urls = [
      `${baseUrl}/`,
      `${baseUrl}/?lang=en`,
      `${baseUrl}/audit`,
      `${baseUrl}/audit?lang=en`,
      `${baseUrl}/tools/llms-txt-checker`,
      `${baseUrl}/tools/ai-crawler-audit`,
      `${baseUrl}/tools/free-geo-writer`,
      `${baseUrl}/benchmarks`,
      `${baseUrl}/hub`,
      `${baseUrl}/proof`,
      `${baseUrl}/proof?lang=en`,
      `${baseUrl}/llms.txt`,
      `${baseUrl}/rss.xml`,
      ...articles.map((a) => `${baseUrl}/p/${a.slug}`),
      ...BENCHMARK_OBSERVATIONS.map((item) => `${baseUrl}/check/${item.domain}`),
    ];
  }

  const result = await submitUrlsToIndexNow({ baseUrl, urls });
  return NextResponse.json(result, { status: result.ok ? 200 : 502 });
}
