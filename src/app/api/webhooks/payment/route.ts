import { NextRequest, NextResponse } from "next/server";
import {
  normalizeVerifiedPaymentPayload,
  processVerifiedPaymentEvent,
  verifyGenericWebhookSecret,
  verifyLemonSqueezySignature,
  verifyStripeWebhookSignature,
} from "@/lib/payment-webhooks";
import { getStripeConfig } from "@/lib/stripe";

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
    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Webhook 解析失败" },
      { status: 400 }
    );
  }
}
