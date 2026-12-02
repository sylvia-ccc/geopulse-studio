import { NextRequest, NextResponse } from "next/server";
import { getBaseUrl } from "@/lib/api-auth";
import { sendTransactionalEmail } from "@/lib/outreach";
import {
  normalizeVerifiedPaymentPayload,
  processVerifiedPaymentEvent,
  signPaymentMagicLoginToken,
  verifyGenericWebhookSecret,
  verifyLemonSqueezySignature,
  verifyStripeWebhookSignature,
} from "@/lib/payment-webhooks";
import { getStripeConfig, STRIPE_SKU_CATALOG } from "@/lib/stripe";

export async function POST(req: NextRequest) {
  const rawBody = await req.text();
  if (Buffer.byteLength(rawBody, "utf8") > 131072) {
    return NextResponse.json({ error: "Webhook payload too large" }, { status: 413 });
  }

  const stripeSig = req.headers.get("stripe-signature") || "";
  const lsSig = req.headers.get("x-signature") || "";
  const genericSig = req.headers.get("x-geopulse-webhook-secret") || "";

  let ingress: "stripe" | "lemonsqueezy" | "generic";
  let stripeCfg: ReturnType<typeof getStripeConfig> | undefined;

  // Each provider signature header authenticates ONLY against its own verifier;
  // an invalid provider signature must never fall back to a different verifier.
  if (stripeSig) {
    stripeCfg = getStripeConfig();
    if (!stripeCfg.webhookSecret) {
      return NextResponse.json(
        { error: "服务器尚未配置 STRIPE_WEBHOOK_SECRET，暂拒处理 Stripe 回调" },
        { status: 503 }
      );
    }
    if (!verifyStripeWebhookSignature(rawBody, stripeSig, stripeCfg.webhookSecret)) {
      return NextResponse.json({ error: "Stripe Webhook 签名校验失败" }, { status: 401 });
    }
    ingress = "stripe";
  } else {
    const secret = process.env.PAYMENT_WEBHOOK_SECRET?.trim() || "";
    if (!secret) {
      return NextResponse.json(
        { error: "服务器尚未配置 PAYMENT_WEBHOOK_SECRET，暂拒处理支付回调" },
        { status: 503 }
      );
    }
    if (lsSig) {
      if (!verifyLemonSqueezySignature(rawBody, lsSig, secret)) {
        return NextResponse.json({ error: "Webhook 签名校验失败" }, { status: 401 });
      }
      ingress = "lemonsqueezy";
    } else if (verifyGenericWebhookSecret(genericSig, secret)) {
      ingress = "generic";
    } else {
      return NextResponse.json({ error: "Webhook 签名校验失败" }, { status: 401 });
    }
  }

  try {
    const parsed = JSON.parse(rawBody);
    const normalized = normalizeVerifiedPaymentPayload(
      parsed,
      ingress,
      process.env.PAYMENT_LEMONSQUEEZY_VARIANT_SKUS || "",
      stripeCfg
        ? {
            priceSkus: stripeCfg.priceSkus,
            paymentLinkSkus: stripeCfg.paymentLinkSkus,
            allowTestMode: stripeCfg.allowTestMode,
          }
        : undefined
    );
    if ("ignored" in normalized) {
      return NextResponse.json({ ok: true, ignored: normalized.ignored });
    }
    const result = processVerifiedPaymentEvent(normalized.event);

    // Non-blocking welcome + 1-click magic sign-in email for auto-created Stripe buyers
    if (result.autoCreatedUser && !result.duplicate && process.env.NODE_ENV !== "test") {
      const { id, email, name, initialPassword } = result.autoCreatedUser;
      const baseUrl = getBaseUrl(req).replace(/\/$/, "");
      const magicToken = signPaymentMagicLoginToken({
        userId: id,
        email,
        sku: normalized.event.sku,
        ttlSec: 86400 * 2,
      });
      const magicUrl = `${baseUrl}/api/auth/payment-signin?token=${encodeURIComponent(magicToken)}&lang=en`;
      const loginUrl = `${baseUrl}/login?mode=checkout&billing=success&email=${encodeURIComponent(email)}&lang=en`;
      const skuSpec = STRIPE_SKU_CATALOG[normalized.event.sku];
      const skuName = skuSpec?.name || normalized.event.sku;

      void sendTransactionalEmail({
        to: email,
        subject: `[WorkAgent GEO] Payment Confirmed — Your Account & Credits Are Ready`,
        idempotencyKey: `welcome_paid_${normalized.event.eventId}`,
        text: `Hi ${name},

Thank you for your purchase on WorkAgent GEO! Your order (${skuName}) has been confirmed and credited to your new workspace automatically.

1-Click Instant Sign-In (valid 48 hours):
${magicUrl}

Your Auto-Created Account Credentials:
- Account Name: ${name}
- Email: ${email}
- Initial Password: ${initialPassword}
- Sign-In Page: ${loginUrl}

Your purchased credits/plan (plus 6 free welcome credits) are already in your balance. You can update your password anytime in Workspace → Settings.

Best regards,
WorkAgent GEO Team`,
      }).catch(() => {});
    }

    // Never expose initialPassword in webhook HTTP response
    const safeResponse = result.autoCreatedUser
      ? {
          ...result,
          autoCreatedUser: {
            id: result.autoCreatedUser.id,
            email: result.autoCreatedUser.email,
            name: result.autoCreatedUser.name,
          },
        }
      : result;

    return NextResponse.json(safeResponse);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Webhook 解析失败" },
      { status: 400 }
    );
  }
}
