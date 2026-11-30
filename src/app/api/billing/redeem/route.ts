import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAuthUser, unauthorizedResponse } from "@/lib/api-auth";
import { isDemoUser, PLAN_QUOTAS, sanitizeUser } from "@/lib/auth";
import { findUserById, redeemActivationCode } from "@/lib/db";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";

const redeemSchema = z.object({
  code: z.string().trim().min(6, "请输入完整的商用激活码").max(64),
});

export async function POST(req: NextRequest) {
  const user = await requireAuthUser(req);
  if (!user) return unauthorizedResponse();
  if (isDemoUser(user)) {
    return NextResponse.json({ error: "演示账号不可使用激活码，请使用个人账号" }, { status: 403 });
  }

  const ip = getClientIp(req.headers);
  const userRl = checkRateLimit({ key: `redeem:user:${user.id}`, limit: 5, windowMs: 10 * 60_000 });
  const ipRl = checkRateLimit({ key: `redeem:ip:${ip}`, limit: 10, windowMs: 10 * 60_000 });
  if (!userRl.allowed || !ipRl.allowed) {
    const retryAfter = Math.max(userRl.retryAfterSec, ipRl.retryAfterSec);
    return NextResponse.json(
      { error: `兑换尝试过于频繁，请 ${retryAfter} 秒后再试` },
      { status: 429 }
    );
  }

  const body = await req.json();
  const parsed = redeemSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "激活码格式有误" },
      { status: 400 }
    );
  }

  const result = redeemActivationCode(user.id, parsed.data.code);
  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: 400 });
  }

  const updated = findUserById(user.id)!;
  return NextResponse.json({
    ok: true,
    codeType: result.codeType,
    plan: result.plan,
    durationDays: result.durationDays,
    expiresAt: result.expiresAt,
    creditsAdded: result.creditsAdded,
    creditsBalance: result.creditsBalance,
    user: sanitizeUser(updated),
    quota: PLAN_QUOTAS[updated.plan],
  });
}
