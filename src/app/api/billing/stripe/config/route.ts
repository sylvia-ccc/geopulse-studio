import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getBaseUrl, requireAuthUser } from "@/lib/api-auth";
import { forbiddenAdminPermissionResponse, hasAdminPermission } from "@/lib/admin-permissions";
import { listPaymentWebhookEvents } from "@/lib/payment-webhooks";
import {
  provisionStripeCatalog,
  sanitizeStripeConfig,
  testStripeConnection,
  updateStripeConfig,
} from "@/lib/stripe";

export const dynamic = "force-dynamic";

async function requireAdmin(req: NextRequest) {
  const user = await requireAuthUser(req);
  if (!user || !hasAdminPermission(user, "billing")) return null;
  return user;
}

const forbidden = () => forbiddenAdminPermissionResponse("收款与兑换码配置");

export async function GET(req: NextRequest) {
  if (!(await requireAdmin(req))) return forbidden();
  return NextResponse.json({
    config: sanitizeStripeConfig(),
    receipts: listPaymentWebhookEvents(30),
  });
}

const patchSchema = z.object({
  secretKey: z.string().max(300).optional(),
  webhookSecret: z.string().max(300).optional(),
  skuPrices: z
    .object({
      pro_monthly: z.string().max(120).optional(),
      enterprise_monthly: z.string().max(120).optional(),
      credits_10: z.string().max(120).optional(),
      credits_100: z.string().max(120).optional(),
      credits_300: z.string().max(120).optional(),
      credits_1000: z.string().max(120).optional(),
    })
    .optional(),
  paymentLinkSkus: z.record(z.string(), z.string()).optional(),
  paymentLinkUrls: z
    .object({
      pro_monthly: z.string().max(300).optional(),
      enterprise_monthly: z.string().max(300).optional(),
      credits_10: z.string().max(300).optional(),
      credits_100: z.string().max(300).optional(),
      credits_300: z.string().max(300).optional(),
      credits_1000: z.string().max(300).optional(),
    })
    .optional(),
  allowTestMode: z.boolean().optional(),
});

export async function PATCH(req: NextRequest) {
  if (!(await requireAdmin(req))) return forbidden();
  const body = await req.json().catch(() => null);
  const parsed = patchSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Stripe 配置参数无效" }, { status: 400 });
  }
  try {
    const config = updateStripeConfig(parsed.data);
    return NextResponse.json({ config });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "保存 Stripe 配置失败" },
      { status: 400 }
    );
  }
}

const actionSchema = z.object({
  action: z.enum(["test_connection", "provision_catalog"]),
  createWebhook: z.boolean().optional().default(true),
});

export async function POST(req: NextRequest) {
  if (!(await requireAdmin(req))) return forbidden();
  const body = await req.json().catch(() => null);
  const parsed = actionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "无效的 Stripe 操作参数" }, { status: 400 });
  }

  if (parsed.data.action === "test_connection") {
    const res = await testStripeConnection();
    return NextResponse.json(res, { status: res.ok ? 200 : 400 });
  }

  const res = await provisionStripeCatalog({
    baseUrl: getBaseUrl(req),
    createWebhook: parsed.data.createWebhook,
  });
  return NextResponse.json(res, { status: res.ok ? 200 : 400 });
}
