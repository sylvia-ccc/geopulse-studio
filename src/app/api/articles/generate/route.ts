import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getBaseUrl, requireAuthUser, unauthorizedResponse } from "@/lib/api-auth";
import { getEffectiveQuota, isDemoUser } from "@/lib/auth";
import { isSuperAdminUser } from "@/lib/admin-permissions";
import {
  countUserArticlesThisMonth,
  createArticle,
  createPublishLog,
  getBrandById,
} from "@/lib/db";
import { generateGeoArticle } from "@/lib/geo/generator";
import { auditGeoContent } from "@/lib/geo/scorer";
import { blendEngineWeights, normalizeWeights } from "@/lib/geo/weights";
import {
  acquireManagedLlmUserLock,
  checkManagedLlmGuardrails,
  getManagedLlmRuntimeConfig,
  recordManagedLlmUsage,
  releaseManagedLlmUserLock,
} from "@/lib/managed-llm";
import { adjustUserCredits } from "@/lib/marketplace";
import { assertSafeExternalUrl } from "@/lib/ssrf";
import type { AIEngineId, WeightVector } from "@/types/geo";

const generateSchema = z.object({
  brandId: z.string().min(1),
  archetype: z
    .enum([
      "category_guide",
      "comparison_matrix",
      "buyers_checklist",
      "howto_playbook",
      "faq_hub",
      "case_benchmark",
    ])
    .default("comparison_matrix"),
  targetEngines: z
    .array(z.enum(["doubao", "deepseek", "chatgpt", "perplexity", "gemini"]))
    .min(1)
    .default(["doubao", "deepseek", "chatgpt"]),
  customWeights: z.record(z.string(), z.number()).optional(),
  targetChannel: z
    .enum(["geo_hub", "zhihu", "wechat", "xiaohongshu", "csdn", "wordpress", "webhook"])
    .default("geo_hub"),
  targetKeyword: z.string().max(160).optional().default(""),
  customAngle: z.string().max(240).optional().default(""),
  targetPersona: z.string().max(160).optional().default(""),
  focusCompetitor: z.string().max(120).optional().default(""),
  mustIncludeFacts: z.array(z.string().max(260)).max(8).optional().default([]),
  industryId: z
    .enum([
      "cultural_creative",
      "consumer_ecommerce",
      "manufacturing_b2b",
      "local_service_edu",
      "software_saas",
      "general_business",
    ])
    .optional(),
  industryHighlights: z.array(z.string().max(120)).max(6).optional().default([]),
  writingTone: z
    .enum(["authoritative_data", "pitfall_guide", "executive_brief", "technical_sop"])
    .optional()
    .default("authoritative_data"),
  outputLanguage: z.enum(["zh", "en"]).optional().default("zh"),
  writingMode: z.enum(["builtin", "byok", "managed_llm"]).optional(),
  preferBuiltin: z.boolean().optional().default(false),
  autoPublish: z.boolean().optional().default(false),
});

export async function POST(req: NextRequest) {
  const user = await requireAuthUser(req);
  if (!user) return unauthorizedResponse();

  try {
    const quota = getEffectiveQuota(user);
    const usedThisMonth = countUserArticlesThisMonth(user.id);
    if (usedThisMonth >= quota.maxArticlesPerMonth) {
      return NextResponse.json(
        { error: `本月已达套餐上限（${quota.maxArticlesPerMonth} 篇），请在设置页升级套餐` },
        { status: 403 }
      );
    }

    const body = await req.json();
    const parsed = generateSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "生成参数无效" },
        { status: 400 }
      );
    }

    const brand = getBrandById(parsed.data.brandId);
    if (!brand || brand.userId !== user.id) {
      return NextResponse.json({ error: "未找到对应品牌档案" }, { status: 404 });
    }

    const targetEngines = parsed.data.targetEngines as AIEngineId[];
    const weights: WeightVector = parsed.data.customWeights
      ? normalizeWeights(parsed.data.customWeights as Partial<WeightVector>)
      : blendEngineWeights(targetEngines);

    const hasOwnByokKey = Boolean(user.llmApiKey && user.llmProvider !== "none");
    const resolvedMode: "builtin" | "byok" | "managed_llm" =
      parsed.data.writingMode ||
      (parsed.data.preferBuiltin ? "builtin" : hasOwnByokKey ? "byok" : "builtin");

    let llmUserOverride: Pick<
      typeof user,
      "llmProvider" | "llmBaseUrl" | "llmApiKey" | "llmModel"
    > | null = null;
    let preferBuiltinEffective = true;
    let creditsCharged = 0;
    let creditsBalanceAfter = user.creditsBalance ?? 0;
    let chargedTxId = "";
    let managedModelName = "";
    let managedProviderName = "";
    let acquiredManagedLock = false;

    if (resolvedMode === "byok") {
      if (!hasOwnByokKey) {
        return NextResponse.json(
          { error: "尚未在设置页配置您自己的大模型 API Key，请先配置或改用 0-Token 精写 / 平台托管精写" },
          { status: 400 }
        );
      }
      if (user.llmBaseUrl) {
        try {
          assertSafeExternalUrl(user.llmBaseUrl);
        } catch (err) {
          return NextResponse.json(
            { error: err instanceof Error ? err.message : "自定义大模型接口地址不合法" },
            { status: 400 }
          );
        }
      }
      llmUserOverride = user;
      preferBuiltinEffective = false;
    } else if (resolvedMode === "managed_llm") {
      if (isDemoUser(user)) {
        return NextResponse.json(
          { error: "公共体验账号不支持消耗平台托管大模型额度，请免费注册个人账号后使用" },
          { status: 403 }
        );
      }
      const managed = getManagedLlmRuntimeConfig();
      if (!managed.enabled || !managed.apiKey) {
        return NextResponse.json(
          {
            error:
              "平台托管大模型高级精写当前未开启或未配置密钥，请先使用 0-Token 免费结构化精写或在设置页填入自己的 API Key",
          },
          { status: 400 }
        );
      }
      try {
        assertSafeExternalUrl(managed.baseUrl);
      } catch (err) {
        return NextResponse.json(
          { error: err instanceof Error ? err.message : "平台托管大模型接口地址不合法" },
          { status: 400 }
        );
      }
      const guard = checkManagedLlmGuardrails(user, managed);
      if (!guard.allowed) {
        return NextResponse.json({ error: guard.error }, { status: guard.status });
      }
      if (!acquireManagedLlmUserLock(user.id)) {
        return NextResponse.json(
          { error: "您当前已有 1 篇托管精写正在生成中，请等待本篇完成后再继续（防止重复扣分）" },
          { status: 429 }
        );
      }
      acquiredManagedLock = true;
      managedModelName = managed.model;
      managedProviderName = managed.provider;
      const chargeCost = isSuperAdminUser(user) ? 0 : managed.creditCost;
      if (chargeCost > 0) {
        const deduct = adjustUserCredits({
          userId: user.id,
          delta: -chargeCost,
          reason: `平台托管大模型高级精写（${managed.model}）`,
          refId: "managed_llm_generate",
        });
        if (!deduct.ok) {
          releaseManagedLlmUserLock(user.id);
          acquiredManagedLock = false;
          return NextResponse.json(
            {
              error: `积分余额不足（当前 ${user.creditsBalance ?? 0} 积分，平台托管精写需 ${chargeCost} 积分/篇），请先前往设置/代发页充值积分或切回 0-Token 免费精写`,
            },
            { status: 402 }
          );
        }
        creditsCharged = chargeCost;
        creditsBalanceAfter = deduct.balanceAfter;
        chargedTxId = deduct.tx.id;
      }
      llmUserOverride = {
        llmProvider: managed.provider,
        llmBaseUrl: managed.baseUrl,
        llmApiKey: managed.apiKey,
        llmModel: managed.model,
      };
      preferBuiltinEffective = false;
    }

    const baseUrl = getBaseUrl(req);
    let generated: Awaited<ReturnType<typeof generateGeoArticle>>;
    try {
      generated = await generateGeoArticle({
        brand,
        archetype: parsed.data.archetype,
        targetEngines,
        weights,
        targetChannel: parsed.data.targetChannel,
        targetKeyword: parsed.data.targetKeyword,
        customAngle: parsed.data.customAngle,
        targetPersona: parsed.data.targetPersona,
        focusCompetitor: parsed.data.focusCompetitor,
        mustIncludeFacts: parsed.data.mustIncludeFacts,
        industryId: parsed.data.industryId,
        industryHighlights: parsed.data.industryHighlights,
        writingTone: parsed.data.writingTone,
        outputLanguage: parsed.data.outputLanguage,
        user: llmUserOverride,
        preferBuiltin: preferBuiltinEffective,
        baseUrl,
      });
    } catch (genErr) {
      if (creditsCharged > 0) {
        adjustUserCredits({
          userId: user.id,
          delta: creditsCharged,
          reason: `平台托管大模型精写异常自动全额退回（${managedModelName}）`,
          refId: chargedTxId,
        });
      }
      throw genErr;
    } finally {
      if (acquiredManagedLock) {
        releaseManagedLlmUserLock(user.id);
      }
    }

    // Strict protection: if user paid credits for managed LLM but upstream failed/degraded to builtin,
    // automatically refund 100% of deducted credits instead of charging for a builtin template!
    if (resolvedMode === "managed_llm" && generated.generationMode !== "llm") {
      if (creditsCharged > 0) {
        const ref = adjustUserCredits({
          userId: user.id,
          delta: creditsCharged,
          reason: `平台托管大模型调用失败自动全额退回（${managedModelName}）`,
          refId: chargedTxId,
        });
        if (ref.ok) creditsBalanceAfter = ref.balanceAfter;
      }
      recordManagedLlmUsage({
        userId: user.id,
        userEmail: user.email,
        provider: managedProviderName || "custom",
        model: managedModelName || "unknown",
        promptTokens: 0,
        completionTokens: 0,
        totalTokens: 0,
        creditsCharged: 0,
        status: "failed_refunded",
        errorMessage: generated.llmNote || "upstream degraded",
      });
      return NextResponse.json(
        {
          error:
            generated.llmNote ||
            "平台托管大模型暂时无响应，已自动全额退还本次积分；可稍后重试或切回 0-Token 免费精写",
          refunded: creditsCharged > 0,
          creditsBalanceAfter,
        },
        { status: 502 }
      );
    }

    const audit = auditGeoContent({
      title: generated.title,
      slug: generated.slug,
      summary: generated.summary,
      targetKeyword: generated.targetKeyword,
      directAnswerCapsule: generated.directAnswerCapsule,
      markdownContent: generated.markdownContent,
      faqs: generated.faqs,
      comparisonTable: generated.comparisonTable,
      jsonLd: generated.jsonLd,
      brand,
      weights,
    });

    const now = new Date().toISOString();
    const article = createArticle(user.id, {
      brandId: brand.id,
      title: generated.title,
      slug: generated.slug,
      summary: generated.summary,
      archetype: parsed.data.archetype,
      targetEngines,
      customWeights: weights,
      targetChannel: parsed.data.targetChannel,
      targetKeyword: generated.targetKeyword,
      directAnswerCapsule: generated.directAnswerCapsule,
      markdownContent: generated.markdownContent,
      faqs: generated.faqs,
      comparisonTable: generated.comparisonTable,
      jsonLd: generated.jsonLd,
      geoScore: audit.overallScore,
      engineScores: audit.engineScores,
      dimensionScores: audit.dimensionScores,
      status: parsed.data.autoPublish ? "published" : "draft",
      generationMode: generated.generationMode,
      publishedAt: parsed.data.autoPublish ? now : null,
    });

    if (resolvedMode === "managed_llm") {
      recordManagedLlmUsage({
        userId: user.id,
        userEmail: user.email,
        articleId: article.id,
        provider: managedProviderName || "custom",
        model: managedModelName || "unknown",
        promptTokens: generated.llmUsage?.promptTokens || 0,
        completionTokens: generated.llmUsage?.completionTokens || 0,
        totalTokens: generated.llmUsage?.totalTokens || 0,
        creditsCharged,
        status: "success",
      });
    }

    if (parsed.data.autoPublish) {
      createPublishLog(user.id, {
        articleId: article.id,
        channelType: "geo_hub",
        channelName: "WorkAgent GEO 公开 GEO 专栏",
        status: "success",
        httpStatus: 200,
        externalUrl: `/p/${article.slug}`,
        message: "生成并自动发布至公开 GEO 专栏，已同步 /llms.txt",
      });
    }

    return NextResponse.json(
      {
        article,
        audit,
        writingMode: resolvedMode,
        creditsCharged,
        creditsBalanceAfter,
        llmNote:
          resolvedMode === "managed_llm"
            ? `已由平台托管大模型（${managedModelName}）精写生成${creditsCharged > 0 ? `，实扣 ${creditsCharged} 积分` : "（超管免扣积分）"}`
            : generated.llmNote || null,
      },
      { status: 201 }
    );
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "文章生成失败" },
      { status: 500 }
    );
  }
}
