import { NextRequest, NextResponse } from "next/server";
import { forbiddenAdminPermissionResponse, hasAdminPermission } from "@/lib/admin-permissions";
import { requireAuthUser } from "@/lib/api-auth";
import { readChinaPayProofImage } from "@/lib/china-pay";

export const dynamic = "force-dynamic";

/**
 * Private admin-only endpoint to inspect a buyer's uploaded WeChat/Alipay payment screenshot.
 * Strictly gated by `billing` admin permission — never publicly readable.
 */
export async function GET(req: NextRequest) {
  const user = await requireAuthUser(req);
  if (!user || !hasAdminPermission(user, "billing")) {
    return forbiddenAdminPermissionResponse("查看付款截图凭证");
  }
  const orderId = (req.nextUrl.searchParams.get("orderId") || "").trim();
  if (!orderId) {
    return NextResponse.json({ error: "缺少 orderId" }, { status: 400 });
  }
  const img = readChinaPayProofImage(orderId);
  if (!img) {
    return NextResponse.json({ error: "该订单未上传付款截图" }, { status: 404 });
  }
  return new NextResponse(new Uint8Array(img.buffer), {
    status: 200,
    headers: {
      "Content-Type": img.mime,
      "Cache-Control": "private, no-store, max-age=0",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
