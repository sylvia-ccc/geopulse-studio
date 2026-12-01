import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getBaseUrl, requireAuthUser, unauthorizedResponse } from "@/lib/api-auth";
import { forbiddenAdminPermissionResponse, hasAdminPermission } from "@/lib/admin-permissions";
import { getDb, listBrandsByUser } from "@/lib/db";
import {
  addGrowthTopic,
  deleteGrowthTopic,
  listGrowthTopics,
  runNextAutopilotJob,
  runZeroTokenBenchmarkSpotlight,
  seedOfficialAutopilotQueue,
} from "@/lib/autopilot";

function resolveAutopilotOwnerId(fallbackUserId: string): string {
  const row = getDb()
    .prepare(
      "SELECT id FROM users WHERE role = 'admin' AND email != 'demo@geopulse.ai' ORDER BY is_super_admin DESC, created_at ASC LIMIT 1"
    )
    .get();
  return row?.id ? String(row.id) : fallbackUserId;
}

function isAuthorizedCron(req: NextRequest): boolean {
  const cronSecret = process.env.CRON_SECRET?.trim();
  if (!cronSecret) return false;
  const auth = req.headers.get("authorization") || "";
  const token = auth.replace(/^Bearer\s+/i, "").trim();
  return token.length > 0 && token === cronSecret;
}

export async function GET(req: NextRequest) {
  const user = await requireAuthUser(req);
  if (!user) return unauthorizedResponse();
  if (!hasAdminPermission(user, "autopilot")) {
    return forbiddenAdminPermissionResponse("自动发文与爆款追投队列");
  }
  const ownerId = resolveAutopilotOwnerId(user.id);
  const topics = listGrowthTopics(ownerId);
  return NextResponse.json({ topics: topics.length > 0 ? topics : listGrowthTopics(user.id) });
}

const addTopicSchema = z.object({
  action: z
    .enum(["run_next", "run_benchmark_spotlight", "seed_official", "add_topic"])
    .default("run_next"),
  brandId: z.string().optional(),
  titleHint: z.string().max(180).optional(),
  keyword: z.string().max(160).optional(),
  language: z.enum(["en", "zh"]).optional().default("en"),
  archetype: z
    .enum([
      "comparison_matrix",
      "category_guide",
      "buyers_checklist",
      "howto_playbook",
      "faq_hub",
      "case_benchmark",
    ])
    .optional()
    .default("comparison_matrix"),
  skipExternalBlast: z.boolean().optional().default(false),
});

export async function POST(req: NextRequest) {
  const viaCron = isAuthorizedCron(req);
  const user = viaCron ? null : await requireAuthUser(req);
  if (!viaCron && !user) return unauthorizedResponse();
  if (!viaCron && user && !hasAdminPermission(user, "autopilot")) {
    return forbiddenAdminPermissionResponse("自动发文与爆款追投队列");
  }

  const body = await req.json().catch(() => ({}));
  const parsed = addTopicSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "请求参数无效" }, { status: 400 });
  }

  const baseUrl = getBaseUrl(req);
  const action = viaCron
    ? parsed.data.action === "run_benchmark_spotlight"
      ? "run_benchmark_spotlight"
      : "run_next"
    : parsed.data.action;
  const ownerId = user ? resolveAutopilotOwnerId(user.id) : undefined;

  if (action === "run_benchmark_spotlight") {
    const spotlight = await runZeroTokenBenchmarkSpotlight({
      baseUrl,
      userId: ownerId || user?.id,
      skipExternalBlast: parsed.data.skipExternalBlast,
    });
    if (!spotlight.ok) {
      return NextResponse.json({ error: spotlight.error }, { status: 400 });
    }
    return NextResponse.json(spotlight);
  }

  if (action === "seed_official") {
    const seeded = seedOfficialAutopilotQueue(ownerId || user!.id, baseUrl);
    return NextResponse.json(seeded, { status: 201 });
  }

  if (action === "add_topic") {
    if (!parsed.data.titleHint?.trim() || !parsed.data.keyword?.trim()) {
      return NextResponse.json({ error: "请填写标题与目标关键词" }, { status: 400 });
    }
    const targetOwnerId = ownerId || user!.id;
    let resolvedBrandId = parsed.data.brandId?.trim() || "";
    if (!resolvedBrandId) {
      const ownerBrands = listBrandsByUser(targetOwnerId);
      const userBrands = ownerBrands.length > 0 ? ownerBrands : listBrandsByUser(user!.id);
      resolvedBrandId = userBrands[0]?.id || "";
    }
    if (!resolvedBrandId) {
      return NextResponse.json({ error: "请先在品牌资产页创建至少一个品牌" }, { status: 400 });
    }
    const topic = addGrowthTopic({
      userId: targetOwnerId,
      brandId: resolvedBrandId,
      titleHint: parsed.data.titleHint.trim(),
      keyword: parsed.data.keyword.trim(),
      language: parsed.data.language,
      archetype: parsed.data.archetype,
    });
    return NextResponse.json({ topic }, { status: 201 });
  }

  const res = await runNextAutopilotJob({
    baseUrl,
    userId: ownerId || user?.id,
    skipExternalBlast: parsed.data.skipExternalBlast,
  });
  if (!res.ok) {
    return NextResponse.json({ error: res.error }, { status: 400 });
  }
  return NextResponse.json(res);
}

export async function DELETE(req: NextRequest) {
  const user = await requireAuthUser(req);
  if (!user) return unauthorizedResponse();
  if (!hasAdminPermission(user, "autopilot")) {
    return forbiddenAdminPermissionResponse("自动发文与爆款追投队列");
  }
  const id = req.nextUrl.searchParams.get("id");
  if (!id) return NextResponse.json({ error: "缺少 id" }, { status: 400 });
  return NextResponse.json({ ok: deleteGrowthTopic(id) });
}
