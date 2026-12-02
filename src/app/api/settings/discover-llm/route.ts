import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAuthUser, unauthorizedResponse } from "@/lib/api-auth";
import { checkRateLimit } from "@/lib/rate-limit";
import { discoverLlmConfig } from "@/lib/geo/llm-autodiscover";

const discoverSchema = z.object({
  llmBaseUrl: z.string().trim().min(4, "请输入大模型 API 接口地址（URL）").max(260),
  llmApiKey: z.string().trim().max(260).optional(),
});

export async function POST(req: NextRequest) {
  const user = await requireAuthUser(req);
  if (!user) return unauthorizedResponse();

  const rl = checkRateLimit({
    key: `discover-llm:${user.id}`,
    limit: 20,
    windowMs: 10 * 60_000,
  });
  if (!rl.allowed) {
    return NextResponse.json(
      { ok: false, error: `操作过于频繁，请 ${rl.retryAfterSec} 秒后重试` },
      { status: 429 }
    );
  }

  const body = await req.json().catch(() => ({}));
  const parsed = discoverSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: parsed.error.issues[0]?.message || "参数格式有误" },
      { status: 400 }
    );
  }

  const apiKey = parsed.data.llmApiKey || user.llmApiKey;
  if (!apiKey) {
    return NextResponse.json(
      { ok: false, error: "请先填写 API Key（首次配置必填）" },
      { status: 400 }
    );
  }

  try {
    const result = await discoverLlmConfig({
      baseUrl: parsed.data.llmBaseUrl,
      apiKey,
    });
    return NextResponse.json({
      ok: true,
      ...result,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "自动识别模型失败";
    const status = /SSRF|不合法|仅允许|认证失败/.test(message) ? 400 : 502;
    return NextResponse.json({ ok: false, error: message }, { status });
  }
}
