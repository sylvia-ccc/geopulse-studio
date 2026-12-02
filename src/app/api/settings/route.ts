import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAuthUser, unauthorizedResponse } from "@/lib/api-auth";
import { PLAN_QUOTAS, sanitizeUser } from "@/lib/auth";
import { updateUserSettings } from "@/lib/db";
import {
  discoverLlmConfig,
  inferLlmProviderFromUrl,
  normalizeLlmBaseUrl,
} from "@/lib/geo/llm-autodiscover";

const settingsSchema = z.object({
  name: z.string().min(1).max(60).optional(),
  company: z.string().max(100).optional(),
  plan: z.enum(["free", "pro", "enterprise"]).optional(),
  llmProvider: z.enum(["none", "openai", "deepseek", "gemini", "custom"]).optional(),
  llmBaseUrl: z.string().max(260).optional(),
  llmApiKey: z.string().max(260).optional(),
  llmModel: z.string().max(100).optional(),
  rotateApiKey: z.boolean().optional(),
});

export async function GET(req: NextRequest) {
  const user = await requireAuthUser(req);
  if (!user) return unauthorizedResponse();
  return NextResponse.json({
    user: sanitizeUser(user),
    plans: Object.values(PLAN_QUOTAS),
  });
}

export async function PATCH(req: NextRequest) {
  const user = await requireAuthUser(req);
  if (!user) return unauthorizedResponse();

  const body = await req.json();
  const parsed = settingsSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "设置参数格式有误" }, { status: 400 });
  }

  const updates = { ...parsed.data };
  if (
    updates.plan &&
    updates.plan !== user.plan &&
    process.env.COMMERCIAL_STRICT_BILLING === "true" &&
    user.role !== "admin"
  ) {
    return NextResponse.json(
      { error: "生产商用模式下请使用激活码兑换升级套餐" },
      { status: 403 }
    );
  }

  let autoDetected: {
    provider: string;
    platformLabel: string;
    recommendedModel: string;
    availableModels: string[];
  } | null = null;

  // Automatically normalize URL, infer provider, and detect model when user supplies URL + Key
  const explicitDisable = updates.llmProvider === "none";
  const effectiveBaseUrl =
    updates.llmBaseUrl !== undefined ? updates.llmBaseUrl.trim() : user.llmBaseUrl.trim();
  const effectiveApiKey =
    updates.llmApiKey !== undefined && updates.llmApiKey.trim()
      ? updates.llmApiKey.trim()
      : user.llmApiKey.trim();

  if (!explicitDisable && effectiveBaseUrl) {
    try {
      const normalized = normalizeLlmBaseUrl(effectiveBaseUrl);
      updates.llmBaseUrl = normalized;
      const inferred = inferLlmProviderFromUrl(normalized);
      if (!updates.llmProvider || updates.llmProvider === "none") {
        updates.llmProvider = inferred.provider;
      }
      const wantsAutoModel =
        (updates.llmModel === undefined && !user.llmModel.trim()) ||
        (updates.llmModel !== undefined && !updates.llmModel.trim());
      if (wantsAutoModel && effectiveApiKey) {
        const discovered = await discoverLlmConfig({
          baseUrl: normalized,
          apiKey: effectiveApiKey,
        }).catch(() => null);
        if (discovered) {
          updates.llmBaseUrl = discovered.normalizedBaseUrl;
          updates.llmProvider = discovered.provider;
          updates.llmModel = discovered.recommendedModel;
          autoDetected = {
            provider: discovered.provider,
            platformLabel: discovered.platformLabel,
            recommendedModel: discovered.recommendedModel,
            availableModels: discovered.availableModels,
          };
        } else if (inferred.preset?.defaultModel) {
          updates.llmModel = inferred.preset.defaultModel;
        }
      }
    } catch (err) {
      return NextResponse.json(
        { error: err instanceof Error ? err.message : "大模型接口地址不合法" },
        { status: 400 }
      );
    }
  }

  const updated = updateUserSettings(user.id, updates);
  if (!updated) {
    return NextResponse.json({ error: "用户不存在" }, { status: 404 });
  }

  return NextResponse.json({
    user: sanitizeUser(updated),
    quota: PLAN_QUOTAS[updated.plan],
    autoDetected,
  });
}
