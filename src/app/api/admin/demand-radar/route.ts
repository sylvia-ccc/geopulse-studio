import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getBaseUrl, requireAuthUser, unauthorizedResponse } from "@/lib/api-auth";
import {
  forbiddenAdminPermissionResponse,
  hasAnyAdminPermission,
} from "@/lib/admin-permissions";
import {
  CHINESE_COMMUNITY_LAUNCHERS,
  RADAR_PRESETS,
  deleteDemandRadarItem,
  listDemandRadarItems,
  runLiveDemandRadarScan,
  updateDemandRadarItem,
} from "@/lib/demand-radar";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const actor = await requireAuthUser(req);
  if (!actor) return unauthorizedResponse();
  if (!hasAnyAdminPermission(actor, ["analytics", "users", "orders"])) {
    return forbiddenAdminPermissionResponse("全网高意向提问雷达");
  }

  const status = req.nextUrl.searchParams.get("status") || undefined;
  const platform = req.nextUrl.searchParams.get("platform") || undefined;
  const language = req.nextUrl.searchParams.get("language") || undefined;
  return NextResponse.json({
    items: listDemandRadarItems({ status, platform, language, limit: 80 }),
    presets: RADAR_PRESETS,
    chineseLaunchers: CHINESE_COMMUNITY_LAUNCHERS,
  });
}

const scanSchema = z.object({
  presetId: z.string().max(60).optional(),
  customQuery: z.string().max(180).optional(),
  scanAllPresets: z.boolean().optional(),
});

export async function POST(req: NextRequest) {
  const actor = await requireAuthUser(req);
  if (!actor) return unauthorizedResponse();
  if (!hasAnyAdminPermission(actor, ["analytics", "users", "orders"])) {
    return forbiddenAdminPermissionResponse("全网高意向提问雷达");
  }

  const body = await req.json().catch(() => ({}));
  const parsed = scanSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "雷达扫描参数无效" }, { status: 400 });
  }

  const result = await runLiveDemandRadarScan({
    presetId: parsed.data.presetId,
    customQuery: parsed.data.customQuery,
    scanAllPresets: parsed.data.scanAllPresets,
    baseUrl: getBaseUrl(req),
  });

  return NextResponse.json({
    ok: true,
    ...result,
    message: `全网雷达扫描完成：抓取 ${result.scannedCount} 条公开讨论，新增 ${result.addedCount} 条高意向待回复线索${result.repairedJapaneseCount > 0 ? `（并已自动校正 ${result.repairedJapaneseCount} 条日语帖草稿）` : ""}`,
  });
}

const patchSchema = z.object({
  id: z.string().min(1),
  status: z.enum(["new", "replied", "skipped"]).optional(),
  replyDraft: z.string().max(4000).optional(),
});

export async function PATCH(req: NextRequest) {
  const actor = await requireAuthUser(req);
  if (!actor) return unauthorizedResponse();
  if (!hasAnyAdminPermission(actor, ["analytics", "users", "orders"])) {
    return forbiddenAdminPermissionResponse("全网高意向提问雷达");
  }

  const body = await req.json().catch(() => null);
  const parsed = patchSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "更新参数无效" }, { status: 400 });
  }

  const updated = updateDemandRadarItem(parsed.data);
  if (!updated) return NextResponse.json({ error: "线索不存在" }, { status: 404 });
  return NextResponse.json({ ok: true, item: updated });
}

export async function DELETE(req: NextRequest) {
  const actor = await requireAuthUser(req);
  if (!actor) return unauthorizedResponse();
  if (!hasAnyAdminPermission(actor, ["analytics", "users", "orders"])) {
    return forbiddenAdminPermissionResponse("全网高意向提问雷达");
  }

  const id = req.nextUrl.searchParams.get("id")?.trim() || "";
  if (!id) return NextResponse.json({ error: "缺少 id" }, { status: 400 });
  return NextResponse.json({ ok: deleteDemandRadarItem(id) });
}
