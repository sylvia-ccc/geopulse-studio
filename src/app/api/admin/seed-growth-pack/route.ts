import { NextRequest, NextResponse } from "next/server";
import { getBaseUrl, requireAuthUser, unauthorizedResponse } from "@/lib/api-auth";
import { forbiddenAdminPermissionResponse, hasAdminPermission } from "@/lib/admin-permissions";
import { publishSmePlainLanguageGuides } from "@/lib/geo/sme-guides-publisher";
import { seedOfficialGeoGrowthPack } from "@/lib/marketplace";

export async function POST(req: NextRequest) {
  const user = await requireAuthUser(req);
  if (!user) return unauthorizedResponse();
  if (!hasAdminPermission(user, "autopilot")) {
    return forbiddenAdminPermissionResponse("自动发文与爆款追投队列");
  }

  const body = (await req.json().catch(() => ({}))) as { pack?: string };
  const baseUrl = getBaseUrl(req);

  if (body?.pack === "sme_guides") {
    const smeRes = publishSmePlainLanguageGuides(user.id, baseUrl);
    return NextResponse.json({
      ok: true,
      ...smeRes,
      message: `已上线 ${smeRes.createdCount} 篇中小企业大白话 GEO 科普指南（共 ${smeRes.articles.length} 篇在线，同步修复 ${smeRes.repairedJsonLdCount} 篇历史文章结构化数据）`,
    });
  }

  const result = seedOfficialGeoGrowthPack(user.id, baseUrl);
  return NextResponse.json({
    ok: true,
    ...result,
    message:
      result.createdCount > 0
        ? `已成功上线 ${result.createdCount} 篇 WorkAgent GEO 官方 GEO 推广文章并同步至 /llms.txt`
        : "3 篇 WorkAgent GEO 官方旗舰 GEO 文章均已在线运行中",
  });
}
