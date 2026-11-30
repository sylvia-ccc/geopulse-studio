import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getBaseUrl, requireAuthUser } from "@/lib/api-auth";
import { hasClaimedStarterPack } from "@/lib/payment-webhooks";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import {
  createStripeCheckoutSession,
  getPublicStripeAvailability,
  type StripeSku,
} from "@/lib/stripe";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const user = await requireAuthUser(req).catch(() => null);
  const starterPackClaimed =
    user && user.email !== "demo@geopulse.ai"
      ? hasClaimedStarterPack({ userId: user.id, email: user.email })
      : false;
  return NextResponse.json({
    stripe: {
      ...getPublicStripeAvailability(),
      starterPackClaimed,
    },
  });
}

const checkoutSchema = z.object({
  sku: z.enum([
    "pro_monthly",
    "enterprise_monthly",
    "credits_10",
    "credits_100",
    "credits_300",
    "credits_1000",
  ]),
  locale: z.enum(["en", "zh"]).optional(),
});

export async function POST(req: NextRequest) {
  const ip = getClientIp(req.headers);
  const rl = checkRateLimit({ key: `stripe-chk:${ip}`, limit: 15, windowMs: 10 * 60_000 });
  if (!rl.allowed) {
    return NextResponse.json(
      { error: `请求过于频繁，请 ${rl.retryAfterSec} 秒后再试` },
      { status: 429 }
    );
  }

  const body = await req.json().catch(() => null);
  const parsed = checkoutSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "无效的商品 SKU 参数" }, { status: 400 });
  }

  const user = await requireAuthUser(req).catch(() => null);
  const isEn = parsed.data.locale === "en";
  if (!user || user.email === "demo@geopulse.ai") {
    const targetTab = parsed.data.sku.startsWith("credits_") ? "marketplace" : "settings";
    const nextPath = encodeURIComponent(
      isEn ? `/app?tab=${targetTab}&lang=en` : `/app?tab=${targetTab}`
    );
    const loginUrl = isEn
      ? `/login?lang=en&mode=checkout&sku=${encodeURIComponent(parsed.data.sku)}&next=${nextPath}`
      : `/login?mode=checkout&sku=${encodeURIComponent(parsed.data.sku)}&next=${nextPath}`;
    return NextResponse.json(
      {
        error: isEn
          ? "Enter your email & password to continue (new emails are registered automatically) so credits apply directly to your account."
          : "请先输入邮箱与密码（未注册将自动为您创建账号）再继续付款，确保积分/套餐直接充值到您的账户。",
        requireAuth: true,
        loginUrl,
      },
      { status: 401 }
    );
  }

  if (parsed.data.sku === "credits_10") {
    if (hasClaimedStarterPack({ userId: user.id, email: user.email })) {
      return NextResponse.json(
        {
          error: isEn
            ? "Your account has already claimed the one-time $1 Starter Pack. Choose 100, 300, or 1,000 credits to top up."
            : "当前账号已领取过 $1 新手体验包（限购 1 次），如需更多积分请选择 100 / 300 / 1,000 积分包。",
          starterPackClaimed: true,
        },
        { status: 409 }
      );
    }
  }

  const result = await createStripeCheckoutSession({
    sku: parsed.data.sku as StripeSku,
    baseUrl: getBaseUrl(req),
    user: user ? { id: user.id, email: user.email } : null,
    locale: parsed.data.locale,
  });

  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: 400 });
  }
  return NextResponse.json(result);
}
