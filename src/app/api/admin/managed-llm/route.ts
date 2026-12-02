import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAuthUser, unauthorizedResponse } from "@/lib/api-auth";
import { forbiddenAdminPermissionResponse, hasAdminPermission } from "@/lib/admin-permissions";
import {
  discoverManagedLlmConfig,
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
  dailyCallCap: z.number().int().min(1).max(5000).optional(),
  dailyBudgetUsd: z.number().min(0.5).max(500).optional(),
  paidOnly: z.boolean().optional(),
  freeUserMaxCalls: z.number().int().min(0).max(20).optional(),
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

  try {
    // If admin provides baseUrl + apiKey without explicit model, auto-discover the best model first!
    let autoModel = parsed.data.model?.trim() || undefined;
    let autoBaseUrl = parsed.data.baseUrl?.trim() || undefined;
    let autoProvider = parsed.data.provider;
    if (!parsed.data.clearApiKey && autoBaseUrl && !autoModel) {
      const discovered = await discoverManagedLlmConfig({
        baseUrl: autoBaseUrl,
        apiKey: parsed.data.apiKey?.trim() || undefined,
      }).catch(() => null);
      if (discovered) {
        autoBaseUrl = discovered.normalizedBaseUrl;
        autoProvider = discovered.provider;
        autoModel = discovered.recommendedModel;
      }
    }

    const config = updateManagedLlmConfig({
      ...parsed.data,
      baseUrl: autoBaseUrl,
      provider: autoProvider,
      model: autoModel,
    });
    return NextResponse.json({
      ok: true,
      config,
      message: config.enabled
        ? `已开启平台资产池托管大模型（${config.platformLabel} · ${config.model} · ${config.creditCost} 积分/篇）`
        : "已保存平台托管大模型资产池配置（当前为关闭状态，客户仅用 0-Token 引擎或自带 Key）",
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "保存托管大模型配置失败" },
      { status: 400 }
    );
  }
}

const postSchema = z.object({
  action: z.enum(["test", "discover"]).optional().default("test"),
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
  const parsed = postSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "操作参数无效" }, { status: 400 });
  }

  try {
    if (parsed.data.action === "discover") {
      const discovered = await discoverManagedLlmConfig({
        baseUrl: parsed.data.baseUrl,
        apiKey: parsed.data.apiKey,
      });
      return NextResponse.json({ ok: true, discovered });
    }

    const result = await testManagedLlmConnection(parsed.data);
    return NextResponse.json(result, { status: result.ok ? 200 : 400 });
  } catch (err) {
    return NextResponse.json(
      { ok: false, message: err instanceof Error ? err.message : "地址校验或模型识别失败" },
      { status: 400 }
    );
  }
}
