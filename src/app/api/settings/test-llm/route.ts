import { NextRequest, NextResponse } from "next/server";
import { requireAuthUser, unauthorizedResponse } from "@/lib/api-auth";
import {
  discoverLlmConfig,
  inferLlmProviderFromUrl,
  normalizeLlmBaseUrl,
} from "@/lib/geo/llm-autodiscover";

export async function POST(req: NextRequest) {
  const user = await requireAuthUser(req);
  if (!user) return unauthorizedResponse();

  const body = (await req.json().catch(() => ({}))) as {
    llmProvider?: string;
    llmBaseUrl?: string;
    llmApiKey?: string;
    llmModel?: string;
  };

  const apiKey = body.llmApiKey?.trim() || user.llmApiKey;
  if (!apiKey) {
    return NextResponse.json(
      { ok: false, error: "请先填写 API Key 再进行连通测试" },
      { status: 400 }
    );
  }

  const rawBaseUrl =
    body.llmBaseUrl?.trim() ||
    user.llmBaseUrl?.trim() ||
    ((body.llmProvider || user.llmProvider) === "deepseek"
      ? "https://api.deepseek.com/v1"
      : (body.llmProvider || user.llmProvider) === "gemini"
        ? "https://generativelanguage.googleapis.com/v1beta/openai"
        : (body.llmProvider || user.llmProvider) === "openai"
          ? "https://api.openai.com/v1"
          : "");

  if (!rawBaseUrl) {
    return NextResponse.json(
      { ok: false, error: "请先填写大模型 API 接口地址（URL）" },
      { status: 400 }
    );
  }

  let baseUrl = "";
  try {
    baseUrl = normalizeLlmBaseUrl(rawBaseUrl);
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "接口地址不合法" },
      { status: 400 }
    );
  }

  const inferred = inferLlmProviderFromUrl(baseUrl);
  let provider = inferred.provider;
  let platformLabel = inferred.platformLabel;
  let model = body.llmModel?.trim() || "";
  let availableModels: string[] = [];

  // Auto-discover available models & pick best chat model whenever URL+Key is tested
  try {
    const discovered = await discoverLlmConfig({ baseUrl, apiKey });
    baseUrl = discovered.normalizedBaseUrl;
    provider = discovered.provider;
    platformLabel = discovered.platformLabel;
    availableModels = discovered.availableModels;
    if (!model) {
      model = discovered.recommendedModel;
    }
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "模型自动识别失败" },
      { status: 400 }
    );
  }

  if (!model) {
    model =
      user.llmModel?.trim() ||
      inferred.preset?.defaultModel ||
      (provider === "deepseek"
        ? "deepseek-chat"
        : provider === "gemini"
          ? "gemini-2.5-flash"
          : "gpt-4o-mini");
  }

  try {
    const start = Date.now();
    const res = await fetch(`${baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        max_tokens: 16,
        messages: [{ role: "user", content: "Reply with OK only." }],
      }),
      signal: AbortSignal.timeout(15000),
    });

    const latencyMs = Date.now() - start;
    if (!res.ok) {
      const txt = await res.text().catch(() => "");
      return NextResponse.json(
        { ok: false, error: `HTTP ${res.status}: ${txt.slice(0, 120)}` },
        { status: 502 }
      );
    }

    return NextResponse.json({
      ok: true,
      provider,
      platformLabel,
      normalizedBaseUrl: baseUrl,
      model,
      availableModels,
      latencyMs,
      message: `连通成功！已自动识别「${platformLabel}」与模型 ${model}（延迟 ${latencyMs}ms）`,
    });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "连接超时" },
      { status: 502 }
    );
  }
}
