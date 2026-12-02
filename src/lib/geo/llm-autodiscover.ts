import type { UserAccount } from "@/types/geo";
import { assertSafeExternalUrl } from "@/lib/ssrf";
import { LLM_PROVIDER_PRESETS, type LlmProviderPreset } from "./llm-presets";

export type DetectedLlmProvider = Exclude<UserAccount["llmProvider"], "none">;

export interface LlmAutoDiscoverResult {
  provider: DetectedLlmProvider;
  platformLabel: string;
  normalizedBaseUrl: string;
  recommendedModel: string;
  availableModels: string[];
  source: "live_models_api" | "preset_fallback" | "default_fallback";
  warning?: string;
}

const NON_CHAT_MODEL_RE =
  /(embed|embedding|whisper|tts|speech|dall-e|imagen|moderation|rerank|bge-|audio|realtime|transcribe|omni-moderation|sora|veo|cogview|wanx|flux|sdxl|stable-diffusion|midjourney|kolors)/i;

const PREFERRED_MODEL_PATTERNS: RegExp[] = [
  /^deepseek-chat$/i,
  /^deepseek[-/].*(v3|chat)/i,
  /^gpt-4o-mini$/i,
  /^gpt-4\.1-mini$/i,
  /^gpt-4o$/i,
  /^gemini-2\.5-flash$/i,
  /^gemini-2\.0-flash$/i,
  /^qwen-plus$/i,
  /^qwen-max$/i,
  /^qwen.*72b.*instruct/i,
  /^glm-4-plus$/i,
  /^glm-4-flash$/i,
  /^moonshot-v1-8k$/i,
  /^doubao-1-5-pro/i,
  /^claude-3\.?5-sonnet/i,
  /^claude-sonnet-4/i,
];

/**
 * Normalizes a user-pasted LLM endpoint URL:
 * - adds https:// if scheme is omitted
 * - strips trailing /chat/completions, /models, and trailing slashes
 * - enforces SSRF safety via assertSafeExternalUrl
 */
export function normalizeLlmBaseUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    throw new Error("请输入大模型 API 接口地址（URL）");
  }
  const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  const parsed = assertSafeExternalUrl(withScheme);

  let pathname = parsed.pathname.replace(/\/+$/, "");
  pathname = pathname.replace(/\/chat\/completions$/i, "");
  pathname = pathname.replace(/\/completions$/i, "");
  pathname = pathname.replace(/\/models$/i, "");
  pathname = pathname.replace(/\/+$/, "");

  const host = parsed.hostname.toLowerCase();
  // Auto-append standard OpenAI-compatible path when user only pastes bare domain
  if (!pathname) {
    if (host.includes("generativelanguage.googleapis.com")) {
      pathname = "/v1beta/openai";
    } else if (host.includes("open.bigmodel.cn")) {
      pathname = "/api/paas/v4";
    } else if (host.includes("dashscope.aliyuncs.com")) {
      pathname = "/compatible-mode/v1";
    } else if (host.includes("ark.") && host.includes("volces.com")) {
      pathname = "/api/v3";
    } else if (
      host.includes("deepseek.com") ||
      host.includes("openai.com") ||
      host.includes("siliconflow.cn") ||
      host.includes("moonshot.cn") ||
      host.includes("openrouter.ai") ||
      host.includes("groq.com") ||
      host.includes("together.xyz") ||
      host.includes("x.ai") ||
      host.includes("perplexity.ai")
    ) {
      pathname = "/v1";
    }
  }

  return `${parsed.origin}${pathname}`;
}

export function inferLlmProviderFromUrl(baseUrl: string): {
  provider: DetectedLlmProvider;
  platformLabel: string;
  preset: LlmProviderPreset | null;
} {
  let host = "";
  try {
    host = new URL(baseUrl).hostname.toLowerCase();
  } catch {
    host = baseUrl.toLowerCase();
  }

  for (const preset of LLM_PROVIDER_PRESETS) {
    try {
      const presetHost = new URL(preset.baseUrl).hostname.toLowerCase();
      if (host === presetHost || host.endsWith(`.${presetHost}`)) {
        return {
          provider: preset.providerKey,
          platformLabel: preset.name,
          preset,
        };
      }
    } catch {
      // ignore invalid preset URL
    }
  }

  if (host.includes("deepseek")) {
    return { provider: "deepseek", platformLabel: "DeepSeek", preset: LLM_PROVIDER_PRESETS[0] };
  }
  if (host.includes("generativelanguage.googleapis.com") || host.includes("gemini")) {
    return {
      provider: "gemini",
      platformLabel: "Google Gemini",
      preset: LLM_PROVIDER_PRESETS.find((p) => p.id === "gemini") || null,
    };
  }
  if (host.includes("openai.com")) {
    return {
      provider: "openai",
      platformLabel: "OpenAI",
      preset: LLM_PROVIDER_PRESETS.find((p) => p.id === "openai") || null,
    };
  }
  if (host.includes("groq.com")) {
    return { provider: "custom", platformLabel: "Groq", preset: null };
  }
  if (host.includes("together.xyz")) {
    return { provider: "custom", platformLabel: "Together AI", preset: null };
  }
  if (host.includes("anthropic.com")) {
    return { provider: "custom", platformLabel: "Anthropic 兼容接口", preset: null };
  }
  if (host.includes("volces.com")) {
    return {
      provider: "custom",
      platformLabel: "火山方舟 · 豆包",
      preset: LLM_PROVIDER_PRESETS.find((p) => p.id === "doubao") || null,
    };
  }

  return { provider: "custom", platformLabel: "OpenAI 兼容接口", preset: null };
}

export function extractModelIdsFromPayload(payload: unknown): string[] {
  if (!payload || typeof payload !== "object") return [];
  const obj = payload as Record<string, unknown>;
  const ids: string[] = [];

  if (Array.isArray(obj.data)) {
    for (const item of obj.data) {
      if (item && typeof item === "object" && typeof (item as { id?: unknown }).id === "string") {
        const id = (item as { id: string }).id.trim();
        if (id) ids.push(id);
      } else if (typeof item === "string" && item.trim()) {
        ids.push(item.trim());
      }
    }
  } else if (Array.isArray(obj.models)) {
    for (const item of obj.models) {
      if (item && typeof item === "object") {
        const rec = item as { id?: unknown; name?: unknown };
        const raw = typeof rec.id === "string" ? rec.id : typeof rec.name === "string" ? rec.name : "";
        const cleaned = raw.replace(/^models\//, "").trim();
        if (cleaned) ids.push(cleaned);
      } else if (typeof item === "string" && item.trim()) {
        ids.push(item.replace(/^models\//, "").trim());
      }
    }
  }

  return Array.from(new Set(ids));
}

export function rankChatModels(models: string[], presetDefault?: string): {
  recommendedModel: string;
  sortedModels: string[];
} {
  const unique = Array.from(new Set(models.map((m) => m.trim()).filter(Boolean)));
  const chatOnly = unique.filter((m) => !NON_CHAT_MODEL_RE.test(m));
  const pool = chatOnly.length > 0 ? chatOnly : unique;

  const scoreModel = (id: string): number => {
    if (presetDefault && id.toLowerCase() === presetDefault.toLowerCase()) return 1000;
    for (let i = 0; i < PREFERRED_MODEL_PATTERNS.length; i++) {
      if (PREFERRED_MODEL_PATTERNS[i].test(id)) return 900 - i * 10;
    }
    if (/(chat|instruct|flash|mini|plus|pro|sonnet|v3)/i.test(id)) return 200;
    return 100;
  };

  const sorted = [...pool].sort((a, b) => {
    const diff = scoreModel(b) - scoreModel(a);
    return diff !== 0 ? diff : a.localeCompare(b);
  });

  return {
    recommendedModel: sorted[0] || presetDefault || "",
    sortedModels: sorted.slice(0, 60),
  };
}

async function fetchModelsAt(url: string, apiKey: string): Promise<{
  status: number;
  models: string[];
}> {
  const res = await fetch(url, {
    method: "GET",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      Accept: "application/json",
    },
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) {
    return { status: res.status, models: [] };
  }
  const data = await res.json().catch(() => null);
  return { status: res.status, models: extractModelIdsFromPayload(data) };
}

/**
 * Automatically detects LLM provider, normalized Base URL, available chat models,
 * and best recommended model using only the user's API URL and API Key.
 */
export async function discoverLlmConfig(params: {
  baseUrl: string;
  apiKey: string;
}): Promise<LlmAutoDiscoverResult> {
  const apiKey = params.apiKey.trim();
  if (!apiKey) {
    throw new Error("请填写 API Key");
  }

  let normalizedBaseUrl = normalizeLlmBaseUrl(params.baseUrl);
  const inferred = inferLlmProviderFromUrl(normalizedBaseUrl);
  const fallbackModel =
    inferred.preset?.defaultModel ||
    (inferred.provider === "deepseek"
      ? "deepseek-chat"
      : inferred.provider === "gemini"
        ? "gemini-2.5-flash"
        : "gpt-4o-mini");

  let authErrorStatus = 0;
  let fetchedModels: string[] = [];

  try {
    const first = await fetchModelsAt(`${normalizedBaseUrl}/models`, apiKey);
    if (first.status === 401 || first.status === 403) {
      authErrorStatus = first.status;
    } else if (first.models.length > 0) {
      fetchedModels = first.models;
    } else if (!/\/v\d/i.test(new URL(normalizedBaseUrl).pathname)) {
      // User pasted a custom relay bare host like https://my-relay.example.com — retry /v1/models
      const withV1 = `${normalizedBaseUrl}/v1`;
      const second = await fetchModelsAt(`${withV1}/models`, apiKey);
      if (second.status === 401 || second.status === 403) {
        authErrorStatus = second.status;
      } else if (second.models.length > 0) {
        normalizedBaseUrl = withV1;
        fetchedModels = second.models;
      }
    }
  } catch {
    // Network timeout or endpoint without /models — fall back cleanly below
  }

  if (authErrorStatus === 401 || authErrorStatus === 403) {
    throw new Error(`API Key 认证失败（HTTP ${authErrorStatus}），请检查密钥是否正确或余额是否充足`);
  }

  if (fetchedModels.length > 0) {
    const ranked = rankChatModels(fetchedModels, inferred.preset?.defaultModel);
    return {
      provider: inferred.provider,
      platformLabel: inferred.platformLabel,
      normalizedBaseUrl,
      recommendedModel: ranked.recommendedModel || fallbackModel,
      availableModels: ranked.sortedModels,
      source: "live_models_api",
    };
  }

  if (inferred.preset) {
    return {
      provider: inferred.provider,
      platformLabel: inferred.platformLabel,
      normalizedBaseUrl,
      recommendedModel: inferred.preset.defaultModel,
      availableModels: inferred.preset.models,
      source: "preset_fallback",
      warning: "该接口未公开 /models 列表，已根据平台自动匹配推荐模型",
    };
  }

  return {
    provider: inferred.provider,
    platformLabel: inferred.platformLabel,
    normalizedBaseUrl,
    recommendedModel: fallbackModel,
    availableModels: [fallbackModel],
    source: "default_fallback",
    warning: "该中转未返回 /models 列表，已默认选用兼容模型（可在高级选项按需微调）",
  };
}
