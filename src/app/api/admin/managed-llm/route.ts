import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAuthUser, unauthorizedResponse } from "@/lib/api-auth";
import { forbiddenAdminPermissionResponse, hasAdminPermission } from "@/lib/admin-permissions";
import {
  getManagedLlmPublicConfig,
  getManagedLlmUsageSummary,
  testManagedLlmConnection,
  updateManagedLlmConfig,
} from "@/lib/managed-llm";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const actor = await requireAuthUser(req);
  if (!actor) return unauthorizedResponse();
  if (!hasAdminPermission(actor, "billing")) {
    return forbiddenAdminPermissionResponse("平台托管大模型配置");
  }
  return NextResponse.json({
    config: getManagedLlmPublicConfig(),
    usage: getManagedLlmUsageSummary(),
  });
}

const patchSchema = z.object({
  enabled: z.boolean().optional(),
  provider: z.enum(["deepseek", "gemini", "openai", "custom"]).optional(),
  baseUrl: z.string().max(260).optional(),
  model: z.string().max(120).optional(),
  apiKey: z.string().max(320).optional(),
  clearApiKey: z.boolean().optional(),
  creditCost: z.number().int().min(1).max(20).optional(),
});

export async function PATCH(req: NextRequest) {
  const actor = await requireAuthUser(req);
  if (!actor) return unauthorizedResponse();
  if (!hasAdminPermission(actor, "billing")) {
    return forbiddenAdminPermissionResponse("平台托管大模型配置");
  }

  const body = await req.json().catch(() => null);
  const parsed = patchSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "配置参数无效" },
      { status: 400 }
    );
  }

  const config = updateManagedLlmConfig(parsed.data);
  return NextResponse.json({
    ok: true,
    config,
    message: config.enabled
      ? `已开启平台托管大模型精写（${config.model} · ${config.creditCost} 积分/篇）`
      : "已保存平台托管大模型配置（当前为关闭状态，用户仅用 0-Token 引擎或自带 Key）",
  });
}

const testSchema = z.object({
  provider: z.enum(["deepseek", "gemini", "openai", "custom"]).optional(),
  baseUrl: z.string().max(260).optional(),
  model: z.string().max(120).optional(),
  apiKey: z.string().max(320).optional(),
});

export async function POST(req: NextRequest) {
  const actor = await requireAuthUser(req);
  if (!actor) return unauthorizedResponse();
  if (!hasAdminPermission(actor, "billing")) {
    return forbiddenAdminPermissionResponse("平台托管大模型配置");
  }

  const body = await req.json().catch(() => ({}));
  const parsed = testSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "测试参数无效" }, { status: 400 });
  }

  try {
    const result = await testManagedLlmConnection(parsed.data);
    return NextResponse.json(result, { status: result.ok ? 200 : 400 });
  } catch (err) {
    return NextResponse.json(
      { ok: false, message: err instanceof Error ? err.message : "地址校验失败" },
      { status: 400 }
    );
  }
}
