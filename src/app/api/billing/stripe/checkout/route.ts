import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getBaseUrl, requireAuthUser } from "@/lib/api-auth";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import {
  createStripeCheckoutSession,
  getPublicStripeAvailability,
  type StripeSku,
} from "@/lib/stripe";

export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json({ stripe: getPublicStripeAvailability() });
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

  const user = await requireAuthUser(req);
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
