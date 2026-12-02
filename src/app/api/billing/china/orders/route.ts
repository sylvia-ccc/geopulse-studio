import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAuthUser, unauthorizedResponse } from "@/lib/api-auth";
import { forbiddenAdminPermissionResponse, hasAdminPermission } from "@/lib/admin-permissions";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import {
  confirmChinaPayOrder,
  createChinaPayOrder,
  getChinaPayPublicConfig,
  listChinaPayOrders,
  rejectChinaPayOrder,
  VALID_CHINA_PAY_SKUS,
  type ChinaPaySku,
} from "@/lib/china-pay";

export const dynamic = "force-dynamic";

const createOrderSchema = z.object({
  sku: z.enum(VALID_CHINA_PAY_SKUS as [ChinaPaySku, ...ChinaPaySku[]]),
  method: z.enum(["wechat", "alipay"]),
  buyerEmail: z.string().trim().max(254).email("请输入有效的接收账号邮箱"),
  payerNote: z.string().trim().max(140).optional().default(""),
  tradeNoLast4: z.string().trim().max(24).optional().default(""),
});

const reviewSchema = z.object({
  orderId: z.string().min(4).max(80),
  action: z.enum(["confirm", "reject"]),
  reason: z.string().max(200).optional().default(""),
});

export async function GET(req: NextRequest) {
  const user = await requireAuthUser(req);
  if (!user) return unauthorizedResponse();
  const scope = req.nextUrl.searchParams.get("scope");
  if (scope === "admin") {
    if (!hasAdminPermission(user, "billing")) {
      return forbiddenAdminPermissionResponse("查看与核销微信/支付宝订单");
    }
    return NextResponse.json({ orders: listChinaPayOrders({ limit: 80 }) });
  }
  return NextResponse.json({
    orders: listChinaPayOrders({ userId: user.id, buyerEmail: user.email, limit: 20 }),
  });
}

export async function POST(req: NextRequest) {
  const ip = getClientIp(req.headers);
  const rl = checkRateLimit({ key: `china-pay-order:${ip}`, limit: 10, windowMs: 10 * 60_000 });
  if (!rl.allowed) {
    return NextResponse.json({ error: "提交订单过于频繁，请稍后再试" }, { status: 429 });
  }

  const pub = getChinaPayPublicConfig();
  if (!pub.enabled) {
    return NextResponse.json({ error: "微信/支付宝收款通道暂未开启" }, { status: 400 });
  }

  const body = await req.json().catch(() => null);
  const parsed = createOrderSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "订单参数无效" },
      { status: 400 }
    );
  }
  if (parsed.data.method === "wechat" && !pub.wechatQrAvailable) {
    return NextResponse.json({ error: "暂未上传微信收款码" }, { status: 400 });
  }
  if (parsed.data.method === "alipay" && !pub.alipayQrAvailable) {
    return NextResponse.json({ error: "暂未上传支付宝收款码" }, { status: 400 });
  }

  const authUser = await requireAuthUser(req);
  const order = createChinaPayOrder({
    userId: authUser?.id || "",
    buyerEmail: parsed.data.buyerEmail,
    sku: parsed.data.sku,
    method: parsed.data.method,
    payerNote: parsed.data.payerNote,
    tradeNoLast4: parsed.data.tradeNoLast4,
  });

  return NextResponse.json({ ok: true, order }, { status: 201 });
}

export async function PATCH(req: NextRequest) {
  const user = await requireAuthUser(req);
  if (!user || !hasAdminPermission(user, "billing")) {
    return forbiddenAdminPermissionResponse("核销微信/支付宝订单");
  }

  const body = await req.json().catch(() => null);
  const parsed = reviewSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "核销参数无效" }, { status: 400 });
  }

  if (parsed.data.action === "confirm") {
    const res = confirmChinaPayOrder(parsed.data.orderId, user.id);
    if (!res.ok) return NextResponse.json({ error: res.error }, { status: 400 });
    return NextResponse.json(res);
  }

  const res = rejectChinaPayOrder(parsed.data.orderId, user.id, parsed.data.reason);
  if (!res.ok) return NextResponse.json({ error: res.error }, { status: 400 });
  return NextResponse.json(res);
}
