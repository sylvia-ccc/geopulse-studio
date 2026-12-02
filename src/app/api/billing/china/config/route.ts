import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAuthUser } from "@/lib/api-auth";
import { forbiddenAdminPermissionResponse, hasAdminPermission } from "@/lib/admin-permissions";
import {
  getChinaPayAdminConfig,
  getChinaPayPublicConfig,
  updateChinaPayAdminConfig,
} from "@/lib/china-pay";

export const dynamic = "force-dynamic";

const updateSchema = z.object({
  enabled: z.boolean().optional(),
  payeeDisplayName: z.string().max(80).optional(),
  instructions: z.string().max(500).optional(),
  contactHint: z.string().max(140).optional(),
  wechatMchId: z.string().max(120).optional(),
  wechatAppId: z.string().max(120).optional(),
  wechatSerialNo: z.string().max(160).optional(),
  wechatApiV3Key: z.string().max(200).optional(),
  wechatPrivateKey: z.string().max(8000).optional(),
  alipayAppId: z.string().max(120).optional(),
  alipayPrivateKey: z.string().max(8000).optional(),
  alipayPublicKey: z.string().max(8000).optional(),
});

export async function GET(req: NextRequest) {
  const scope = req.nextUrl.searchParams.get("scope");
  if (scope === "admin") {
    const user = await requireAuthUser(req);
    if (!user || !hasAdminPermission(user, "billing")) {
      return forbiddenAdminPermissionResponse("微信与支付宝收款配置");
    }
    return NextResponse.json({ config: getChinaPayAdminConfig() });
  }
  return NextResponse.json({ config: getChinaPayPublicConfig() });
}

export async function PATCH(req: NextRequest) {
  const user = await requireAuthUser(req);
  if (!user || !hasAdminPermission(user, "billing")) {
    return forbiddenAdminPermissionResponse("微信与支付宝收款配置");
  }
  const body = await req.json().catch(() => null);
  const parsed = updateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "微信/支付宝收款配置参数无效" },
      { status: 400 }
    );
  }
  const config = updateChinaPayAdminConfig(parsed.data);
  return NextResponse.json({ ok: true, config });
}
