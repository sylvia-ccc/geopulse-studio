import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { createUser, findUserByEmail, findUserById } from "@/lib/db";
import {
  DEMO_EMAIL,
  getSessionSecret,
  isDemoUser,
  sanitizeUser,
  SESSION_COOKIE_NAME,
  signSessionToken,
  verifyPassword,
} from "@/lib/auth";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { claimPendingPaymentCodesForUser } from "@/lib/payment-webhooks";
import { applyReferralOnRegistration, ensureUserReferralCode } from "@/lib/referrals";

const checkoutAuthSchema = z.object({
  email: z.string().email("请输入有效的邮箱地址"),
  password: z.string().min(6, "密码至少需要 6 位字符").max(120),
  name: z.string().max(50).optional().default(""),
  company: z.string().max(80).optional().default(""),
  referralCode: z.string().trim().max(32).optional().default(""),
});

/**
 * Unified Login-or-Auto-Register endpoint for checkout and post-payment onboarding:
 * - If email already exists: verifies password strictly (prevents account takeover) and signs in.
 * - If email does not exist yet: automatically creates a free account with the submitted credentials.
 * - In both cases: automatically claims any pending Stripe paid credit/plan codes minted for this email.
 */
export async function POST(req: NextRequest) {
  try {
    const ip = getClientIp(req.headers);
    const rl = checkRateLimit({ key: `chk-auth:${ip}`, limit: 25, windowMs: 60_000 });
    if (!rl.allowed) {
      return NextResponse.json(
        { error: `请求过于频繁，请 ${rl.retryAfterSec} 秒后再试` },
        { status: 429 }
      );
    }

    const body = await req.json().catch(() => null);
    const parsed = checkoutAuthSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "请输入有效的邮箱与至少 6 位密码" },
        { status: 400 }
      );
    }

    const cleanEmail = parsed.data.email.trim().toLowerCase();
    if (cleanEmail === DEMO_EMAIL) {
      return NextResponse.json(
        { error: "演示邮箱不可用于支付或登录，请填写您的个人邮箱" },
        { status: 403 }
      );
    }

    getSessionSecret();

    const existing = findUserByEmail(cleanEmail);
    if (existing) {
      if (isDemoUser(existing) || !verifyPassword(parsed.data.password, existing.passwordHash)) {
        return NextResponse.json(
          { error: "该邮箱已注册，密码不正确，请核对密码后重试" },
          { status: 401 }
        );
      }

      const claimed = claimPendingPaymentCodesForUser(existing.id, existing.email);
      const refreshed = findUserById(existing.id) || existing;
      const token = signSessionToken(refreshed.id);
      const res = NextResponse.json({
        user: sanitizeUser(refreshed),
        autoRegistered: false,
        claimedPurchases: claimed,
      });
      res.cookies.set(SESSION_COOKIE_NAME, token, {
        httpOnly: true,
        sameSite: "lax",
        secure: process.env.NODE_ENV === "production",
        path: "/",
        maxAge: 60 * 60 * 24 * 14,
      });
      return res;
    }

    if (cleanEmail === process.env.ADMIN_EMAIL?.trim().toLowerCase()) {
      return NextResponse.json({ error: "此邮箱不可用于公开自动注册" }, { status: 403 });
    }

    const derivedName =
      parsed.data.name.trim() || cleanEmail.split("@")[0].replace(/[^A-Za-z0-9._\u4e00-\u9fa5-]/g, "").slice(0, 40) || "WorkAgent GEO User";

    const created = createUser({
      email: cleanEmail,
      password: parsed.data.password,
      name: derivedName,
      company: parsed.data.company.trim(),
      plan: "free",
    });

    ensureUserReferralCode(created.id);
    const referralResult = applyReferralOnRegistration({
      newUserId: created.id,
      newUserEmail: created.email,
      referralCode: parsed.data.referralCode,
    });
    const claimed = claimPendingPaymentCodesForUser(created.id, created.email);
    const refreshed = findUserById(created.id) || created;

    const token = signSessionToken(refreshed.id);
    const res = NextResponse.json(
      {
        user: sanitizeUser(refreshed),
        autoRegistered: true,
        referralApplied: referralResult.applied,
        bonusCredits: referralResult.bonusCreditsReferred,
        claimedPurchases: claimed,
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
      { error: err instanceof Error ? err.message : "账号登录或自动注册失败" },
      { status: 500 }
    );
  }
}
