import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getBaseUrl } from "@/lib/api-auth";
import {
  DEMO_EMAIL,
  getSessionSecret,
  isDemoUser,
  SESSION_COOKIE_NAME,
  signSessionToken,
} from "@/lib/auth";
import { findUserByEmail, findUserById, getDb } from "@/lib/db";
import { sendTransactionalEmail } from "@/lib/outreach";
import {
  signPaymentMagicLoginToken,
  verifyPaymentMagicLoginToken,
} from "@/lib/payment-webhooks";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

/**
 * 1-click magic sign-in link delivered exclusively to the Stripe buyer's verified checkout email.
 * Never grants admin access; validates HMAC signature, expiry, and matching non-admin user.
 */
export async function GET(req: NextRequest) {
  const token = (req.nextUrl.searchParams.get("token") || "").trim();
  const lang = req.nextUrl.searchParams.get("lang") === "zh" ? "zh" : "en";
  const baseUrl = getBaseUrl(req).replace(/\/$/, "");

  const verified = verifyPaymentMagicLoginToken(token);
  if (!verified) {
    return NextResponse.redirect(
      `${baseUrl}/login?mode=checkout&billing=success&lang=${lang}&magic=expired`,
      302
    );
  }

  const user = findUserById(verified.userId);
  if (
    !user ||
    user.email.toLowerCase() !== verified.email ||
    isDemoUser(user) ||
    user.role === "admin" ||
    user.isSuperAdmin
  ) {
    return NextResponse.redirect(
      `${baseUrl}/login?mode=checkout&billing=success&lang=${lang}&magic=invalid`,
      302
    );
  }

  getSessionSecret();
  const sessionToken = signSessionToken(user.id);
  const targetTab = verified.sku.startsWith("credits_") || !verified.sku ? "marketplace" : "settings";
  const dest = `${baseUrl}/app?tab=${targetTab}&billing=success${verified.sku ? `&sku=${encodeURIComponent(verified.sku)}` : ""}&lang=${lang}`;

  const res = NextResponse.redirect(dest, 302);
  res.cookies.set(SESSION_COOKIE_NAME, sessionToken, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 14,
  });
  return res;
}

const resendSchema = z.object({
  email: z.string().trim().email("Please enter a valid email address").max(254),
  locale: z.enum(["en", "zh"]).optional().default("en"),
});

/**
 * Allows a guest returning from Stripe to request a fresh 1-click sign-in email
 * sent exclusively to their verified Stripe checkout email (zero email enumeration).
 */
export async function POST(req: NextRequest) {
  const ip = getClientIp(req.headers);
  const rl = checkRateLimit({ key: `pay-magic:${ip}`, limit: 6, windowMs: 10 * 60_000 });
  if (!rl.allowed) {
    return NextResponse.json(
      { error: `Too many requests. Please try again in ${rl.retryAfterSec}s.` },
      { status: 429 }
    );
  }

  const body = await req.json().catch(() => null);
  const parsed = resendSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid email address" },
      { status: 400 }
    );
  }

  const cleanEmail = parsed.data.email.toLowerCase();
  const isEn = parsed.data.locale === "en";
  const genericMsg = isEn
    ? "If a completed Stripe payment matches this email, we have sent a 1-click sign-in link to your inbox."
    : "如该邮箱有已完成的 Stripe 付款记录，我们已向您的收件箱发送一键登录链接，请查收邮件。";

  if (cleanEmail === DEMO_EMAIL) {
    return NextResponse.json({ ok: true, message: genericMsg });
  }

  const user = findUserByEmail(cleanEmail);
  if (!user || isDemoUser(user) || user.role === "admin" || user.isSuperAdmin) {
    return NextResponse.json({ ok: true, message: genericMsg });
  }

  const paidOrder = getDb()
    .prepare(
      `SELECT product_sku FROM payment_webhook_events
       WHERE LOWER(buyer_email) = ?
         AND provider = 'stripe'
         AND action_taken NOT LIKE 'starter_pack_limit_reached:%'
       ORDER BY created_at DESC LIMIT 1`
    )
    .get(cleanEmail) as { product_sku?: string } | undefined;

  if (!paidOrder) {
    return NextResponse.json({ ok: true, message: genericMsg });
  }

  const baseUrl = getBaseUrl(req).replace(/\/$/, "");
  const magicToken = signPaymentMagicLoginToken({
    userId: user.id,
    email: user.email,
    sku: String(paidOrder.product_sku || "credits_10"),
    ttlSec: 3600 * 2,
  });
  const magicUrl = `${baseUrl}/api/auth/payment-signin?token=${encodeURIComponent(magicToken)}&lang=${parsed.data.locale}`;

  if (process.env.NODE_ENV !== "test") {
    void sendTransactionalEmail({
      to: user.email,
      subject: isEn
        ? "[WorkAgent GEO] Your 1-Click Workspace Sign-In Link"
        : "【WorkAgent GEO】您的付费工作台一键登录链接",
      text: isEn
        ? `Hi ${user.name},\n\nClick the link below to sign straight into your WorkAgent GEO workspace (valid for 2 hours):\n${magicUrl}\n\nYour credits/plan are already active on account ${user.email}.\n\nBest,\nWorkAgent GEO Team`
        : `${user.name}，你好：\n\n点击下方链接即可免密一键进入您的 WorkAgent GEO 工作台（2 小时内有效）：\n${magicUrl}\n\n您的已购积分/套餐已自动到账至账号 ${user.email}。\n\nWorkAgent GEO 团队`,
    }).catch(() => {});
  }

  return NextResponse.json({ ok: true, sent: true, message: genericMsg });
}
