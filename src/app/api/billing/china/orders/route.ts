import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getBaseUrl, requireAuthUser, unauthorizedResponse } from "@/lib/api-auth";
import { forbiddenAdminPermissionResponse, hasAdminPermission } from "@/lib/admin-permissions";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import {
  confirmChinaPayOrder,
  countPendingChinaPayOrdersByEmail,
  createChinaPayOrder,
  detectSafeQrImageType,
  getChinaPayOrderById,
  getChinaPayPublicConfig,
  listChinaPayOrders,
  notifyAdminNewChinaPayOrder,
  notifyBuyerChinaPayConfirmed,
  notifyBuyerChinaPayRejected,
  rejectChinaPayOrder,
  saveChinaPayProofImage,
  VALID_CHINA_PAY_SKUS,
  type ChinaPaySku,
} from "@/lib/china-pay";

export const dynamic = "force-dynamic";

const createOrderSchema = z.object({
  sku: z.enum(VALID_CHINA_PAY_SKUS as [ChinaPaySku, ...ChinaPaySku[]]),
  method: z.enum(["wechat", "alipay"]),
  buyerEmail: z.string().trim().max(254).email("请输入有效的接收账号邮箱"),
  payerNote: z.string().trim().max(140).optional().default(""),
  tradeNoLast4: z
    .string()
    .trim()
    .min(2, "请填写微信/支付宝账单后 4 位或付款人昵称（至少 2 个字符），用于管理员核对实收")
    .max(24, "付款凭证不能超过 24 个字符"),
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

  let rawInput: Record<string, unknown> | null = null;
  let proofBuffer: Buffer | null = null;

  const contentType = (req.headers.get("content-type") || "").toLowerCase();
  if (contentType.includes("multipart/form-data")) {
    const form = await req.formData().catch(() => null);
    if (!form) {
      return NextResponse.json({ error: "表单数据解析失败" }, { status: 400 });
    }
    rawInput = {
      sku: String(form.get("sku") || ""),
      method: String(form.get("method") || ""),
      buyerEmail: String(form.get("buyerEmail") || ""),
      payerNote: String(form.get("payerNote") || ""),
      tradeNoLast4: String(form.get("tradeNoLast4") || ""),
    };
    const file = form.get("proof");
    if (file instanceof File && file.size > 0) {
      if (file.size > 3_000_000) {
        return NextResponse.json({ error: "付款截图不能超过 3MB" }, { status: 400 });
      }
      const candidateBuf = Buffer.from(await file.arrayBuffer());
      if (!detectSafeQrImageType(candidateBuf)) {
        return NextResponse.json(
          { error: "付款截图仅支持标准 PNG / JPG / WEBP 图片文件" },
          { status: 400 }
        );
      }
      proofBuffer = candidateBuf;
    }
  } else {
    rawInput = await req.json().catch(() => null);
  }

  const parsed = createOrderSchema.safeParse(rawInput);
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

  // Anti-spam: prevent flooding fake pending orders for the same email
  if (countPendingChinaPayOrdersByEmail(parsed.data.buyerEmail) >= 2) {
    return NextResponse.json(
      { error: "该邮箱已有 2 笔待核对付款申报，请等待管理员核实后再提交，避免重复下单" },
      { status: 429 }
    );
  }

  const authUser = await requireAuthUser(req);
  // STRICT SECURITY INVARIANT: createChinaPayOrder ONLY inserts a `pending` verification ticket.
  // It NEVER grants credits, upgrades plans, or mints redemption codes!
  const created = createChinaPayOrder({
    userId: authUser?.id || "",
    buyerEmail: parsed.data.buyerEmail,
    sku: parsed.data.sku,
    method: parsed.data.method,
    payerNote: parsed.data.payerNote,
    tradeNoLast4: parsed.data.tradeNoLast4,
  });

  if (proofBuffer) {
    const savedProof = saveChinaPayProofImage(created.id, proofBuffer);
    if (!savedProof.ok) {
      return NextResponse.json({ error: savedProof.error }, { status: 400 });
    }
  }

  const order = getChinaPayOrderById(created.id) || created;

  // Immediately push an email alert to the administrator so they can verify real receipt in WeChat/Alipay
  const alertRes = await notifyAdminNewChinaPayOrder({
    order,
    baseUrl: getBaseUrl(req),
  }).catch((err) => ({
    ok: false,
    adminEmail: "",
    error: err instanceof Error ? err.message : "通知失败",
  }));

  return NextResponse.json(
    {
      ok: true,
      order: getChinaPayOrderById(order.id) || order,
      adminNotified: alertRes.ok,
      verificationRequired: true,
    },
    { status: 201 }
  );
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

  const baseUrl = getBaseUrl(req);

  if (parsed.data.action === "confirm") {
    const res = confirmChinaPayOrder(parsed.data.orderId, user.id);
    if (!res.ok) return NextResponse.json({ error: res.error }, { status: 400 });

    let buyerNotified = false;
    let buyerNotifyError = "";
    if (!res.duplicate) {
      const mailRes = await notifyBuyerChinaPayConfirmed({
        order: res.order,
        baseUrl,
      }).catch((err) => ({
        ok: false,
        error: err instanceof Error ? err.message : "邮件通知异常",
      }));
      buyerNotified = mailRes.ok;
      buyerNotifyError = mailRes.ok ? "" : mailRes.error || "";
    }

    return NextResponse.json({
      ...res,
      order: getChinaPayOrderById(res.order.id) || res.order,
      buyerNotified,
      buyerNotifyError,
    });
  }

  const res = rejectChinaPayOrder(parsed.data.orderId, user.id, parsed.data.reason);
  if (!res.ok) return NextResponse.json({ error: res.error }, { status: 400 });

  const rejMail = await notifyBuyerChinaPayRejected({
    order: res.order,
    baseUrl,
  }).catch(() => ({ ok: false }));

  return NextResponse.json({
    ...res,
    buyerNotified: rejMail.ok,
  });
}
