import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { createUser, findUserByEmail, findUserById } from "@/lib/db";
import {
  DEMO_EMAIL,
  getSessionSecret,
  sanitizeUser,
  SESSION_COOKIE_NAME,
  signSessionToken,
} from "@/lib/auth";
import { applyReferralOnRegistration, ensureUserReferralCode } from "@/lib/referrals";
import { claimPendingPaymentCodesForUser } from "@/lib/payment-webhooks";

const registerSchema = z.object({
  email: z.string().email("请输入有效的邮箱地址"),
  password: z.string().min(6, "密码至少需要 6 位字符"),
  name: z.string().min(1, "请输入姓名或昵称").max(50),
  company: z.string().max(80).optional().default(""),
  referralCode: z.string().trim().max(32).optional().default(""),
});

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = registerSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "参数格式有误" },
        { status: 400 }
      );
    }

    const email = parsed.data.email.trim().toLowerCase();
    if (email === DEMO_EMAIL || email === process.env.ADMIN_EMAIL?.trim().toLowerCase()) {
      return NextResponse.json({ error: "此邮箱不可用于公开注册" }, { status: 403 });
    }
    // Validate deployment configuration before creating an account.
    getSessionSecret();

    const existing = findUserByEmail(parsed.data.email);
    if (existing) {
      return NextResponse.json({ error: "该邮箱已注册，请直接登录" }, { status: 409 });
    }

    const user = createUser({
      email: parsed.data.email,
      password: parsed.data.password,
      name: parsed.data.name,
      company: parsed.data.company,
      plan: "free",
    });

    ensureUserReferralCode(user.id);
    const referralResult = applyReferralOnRegistration({
      newUserId: user.id,
      newUserEmail: user.email,
      referralCode: parsed.data.referralCode,
    });
    const claimedPurchases = claimPendingPaymentCodesForUser(user.id, user.email);
    const refreshedUser = findUserById(user.id) || user;

    const token = signSessionToken(refreshedUser.id);
    const res = NextResponse.json(
      {
        user: sanitizeUser(refreshedUser),
        referralApplied: referralResult.applied,
        bonusCredits: referralResult.bonusCreditsReferred,
        claimedPurchases,
      },
      { status: 201 }
    );
    res.cookies.set(SESSION_COOKIE_NAME, token, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 60 * 60 * 24 * 14,
    });
    return res;
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "注册失败" },
      { status: 500 }
    );
  }
}
