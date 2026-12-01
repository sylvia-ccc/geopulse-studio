import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getBaseUrl, requireAuthUser } from "@/lib/api-auth";
import { sanitizeAttribution } from "@/lib/attribution";
import { getAuditLocale } from "@/lib/geo/audit-localization";
import {
  generateZeroTokenTrialArticle,
  PUBLIC_TRIAL_COOKIE,
  PUBLIC_TRIAL_LIMIT,
  readTrialCountFromCookie,
  signTrialCookie,
} from "@/lib/geo/public-trial";
import { extractBrandDraftFromUrl } from "@/lib/geo/site-auditor";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { recordTelemetryEvent } from "@/lib/telemetry";

const REGISTER_STUDIO_URL = "/login?mode=register&next=%2Fapp%3Ftab%3Dstudio";

const trialSchema = z
  .object({
    locale: z.enum(["en", "zh"]).optional(),
    archetype: z
      .enum(["comparison_matrix", "howto_playbook", "faq_hub"])
      .optional()
      .default("comparison_matrix"),
    brandName: z.string().trim().max(80).optional().default(""),
    category: z.string().trim().max(80).optional().default(""),
    summary: z.string().trim().max(320).optional().default(""),
    audience: z.string().trim().max(120).optional().default(""),
    websiteUrl: z.string().trim().max(260).optional().default(""),
    attribution: z
      .object({
        source: z.string().max(80).optional(),
        medium: z.string().max(80).optional(),
        campaign: z.string().max(80).optional(),
        referrerHost: z.string().max(160).optional(),
      })
      .optional(),
  })
  .refine(
    (d) => Boolean(d.websiteUrl) || (Boolean(d.brandName) && d.summary.length >= 10),
    {
      message: "请填写官网网址，或输入品牌名与至少 10 字的一句话简介",
    }
  );

export async function GET(req: NextRequest) {
  const user = await requireAuthUser(req);
  const used = readTrialCountFromCookie(req.cookies.get(PUBLIC_TRIAL_COOKIE)?.value);
  return NextResponse.json(
    {
      authenticated: Boolean(user),
      requiresAuth: !user,
      registerUrl: REGISTER_STUDIO_URL,
      used,
      limit: PUBLIC_TRIAL_LIMIT,
      remaining: Math.max(0, PUBLIC_TRIAL_LIMIT - used),
    },
    { headers: { "Cache-Control": "private, no-store" } }
  );
}

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  const locale = getAuditLocale((body as { locale?: unknown })?.locale);

  const user = await requireAuthUser(req);
  if (!user) {
    return NextResponse.json(
      {
        error:
          locale === "en"
            ? "Website audit is free without login. Create a free account to generate industry-matched GEO articles."
            : "官网 30 秒体检可免登录免费使用；如需生成全行业适配的 GEO 文章，请先免费注册账号（注册即送体验积分）。",
        requiresAuth: true,
        registerUrl: REGISTER_STUDIO_URL,
      },
      { status: 401, headers: { "Cache-Control": "private, no-store" } }
    );
  }

  const parsed = trialSchema.safeParse(body);

  if (!parsed.success) {
    return NextResponse.json(
      {
        error:
          locale === "en"
            ? "Enter your website URL, or provide a brand name and a 10+ character summary."
            : parsed.error.issues[0]?.message || "参数无效",
      },
      { status: 400 }
    );
  }

  const used = readTrialCountFromCookie(req.cookies.get(PUBLIC_TRIAL_COOKIE)?.value);
  if (used >= PUBLIC_TRIAL_LIMIT) {
    return NextResponse.json(
      {
        error:
          locale === "en"
            ? `You have used all ${PUBLIC_TRIAL_LIMIT} free zero-token article trials. Create a free account to continue with your workspace, or share your invite link for bonus credits.`
            : `您已用完 ${PUBLIC_TRIAL_LIMIT} 次免登录零 Token 生文体验。免费注册工作台可继续管理品牌与文章，邀请好友还能互赠免费积分。`,
        used,
        limit: PUBLIC_TRIAL_LIMIT,
        remaining: 0,
        limitReached: true,
      },
      { status: 429 }
    );
  }

  const ip = getClientIp(req.headers);
  const rl = checkRateLimit({
    key: `pub-try-gen:${ip}`,
    limit: 6,
    windowMs: 24 * 60 * 60_000,
  });
  if (!rl.allowed) {
    return NextResponse.json(
      {
        error:
          locale === "en"
            ? "Daily free trial rate limit reached for this network. Sign in for your workspace quota."
            : "当前网络今日免费体验次数已达上限，请免费注册登录工作台继续使用。",
        used,
        limit: PUBLIC_TRIAL_LIMIT,
        remaining: Math.max(0, PUBLIC_TRIAL_LIMIT - used),
      },
      { status: 429 }
    );
  }

  try {
    let brandName = parsed.data.brandName;
    let category = parsed.data.category;
    let summary = parsed.data.summary;
    let audience = parsed.data.audience;
    let websiteUrl = parsed.data.websiteUrl;

    if (websiteUrl && (!brandName || summary.length < 10)) {
      const normalized = /^https?:\/\//i.test(websiteUrl) ? websiteUrl : `https://${websiteUrl}`;
      const extracted = await extractBrandDraftFromUrl(normalized);
      brandName = brandName || extracted.name;
      category = category || extracted.category;
      summary = summary.length >= 10 ? summary : extracted.oneLiner;
      audience = audience || extracted.targetAudience;
      websiteUrl = extracted.websiteUrl;
    }

    if (!brandName || summary.length < 6) {
      return NextResponse.json(
        {
          error:
            locale === "en"
              ? "Could not extract enough brand details from that URL. Please enter a brand name and short summary."
              : "未能从该链接提取足够信息，请直接输入品牌名和一句话简介。",
        },
        { status: 400 }
      );
    }

    const article = generateZeroTokenTrialArticle({
      locale,
      archetype: parsed.data.archetype,
      brandName,
      category,
      summary,
      audience,
      websiteUrl,
      baseUrl: getBaseUrl(req),
    });

    const nextUsed = used + 1;
    const attribution = sanitizeAttribution(parsed.data.attribution, req.headers.get("referer"));
    recordTelemetryEvent({
      headers: req.headers,
      eventType: "public_audit",
      path: "/audit",
      userAgent: req.headers.get("user-agent") || "",
      referer: req.headers.get("referer") || "",
      attribution,
      meta: `trial_gen:${parsed.data.archetype} (${article.audit.overallScore}/100 · ${locale})`,
    });

    const res = NextResponse.json(
      {
        ok: true,
        used: nextUsed,
        limit: PUBLIC_TRIAL_LIMIT,
        remaining: Math.max(0, PUBLIC_TRIAL_LIMIT - nextUsed),
        article,
      },
      { headers: { "Cache-Control": "private, no-store" } }
    );
    res.cookies.set(PUBLIC_TRIAL_COOKIE, signTrialCookie(nextUsed), {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 60 * 60 * 24 * 30,
    });
    return res;
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : locale === "en"
              ? "Free article trial failed. Please check the URL or input and try again."
              : "免费生文体验失败，请检查网址或简介后重试。",
      },
      { status: 400 }
    );
  }
}
