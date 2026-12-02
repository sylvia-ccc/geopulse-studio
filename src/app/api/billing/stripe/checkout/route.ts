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
  email: z.string().trim().max(254).optional(),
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

  const rawUser = await requireAuthUser(req).catch(() => null);
  const user = rawUser && rawUser.email !== "demo@geopulse.ai" ? rawUser : null;
  const isEn = parsed.data.locale === "en";
  const rawGuestEmail = (parsed.data.email || "").trim().toLowerCase();
  const prefilledEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawGuestEmail) ? rawGuestEmail : "";

  // Payment-first flow: guests launch Stripe Checkout immediately without a login wall.
  // Once paid, the verified Stripe webhook auto-creates their account from Stripe's buyer email & name.
  if (parsed.data.sku === "credits_10") {
    const checkUserId = user?.id;
    const checkEmail = user?.email || prefilledEmail;
    if ((checkUserId || checkEmail) && hasClaimedStarterPack({ userId: checkUserId, email: checkEmail })) {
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
    prefilledEmail: user ? undefined : prefilledEmail || undefined,
    locale: parsed.data.locale,
  });

  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: 400 });
  }
  return NextResponse.json({
    ...result,
    guestCheckout: !user,
  });
}
