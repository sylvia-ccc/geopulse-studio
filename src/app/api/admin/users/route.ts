import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getBaseUrl, requireAuthUser, unauthorizedResponse } from "@/lib/api-auth";
import {
  forbiddenAdminPermissionResponse,
  hasAdminPermission,
  hasAnyAdminPermission,
  isSuperAdminUser,
} from "@/lib/admin-permissions";
import { DEMO_EMAIL, hashPassword } from "@/lib/auth";
import {
  findUserById,
  getDb,
  hasAnySuperAdmin,
  listAllUsersForAdmin,
} from "@/lib/db";
import { adjustUserCredits, listCreditTransactions } from "@/lib/marketplace";
import {
  computeMemberActivationStage,
  getMemberGiftRecord,
  getMemberOpsSnapshotForAdmin,
  sendMemberWelcomeGiftEmail,
} from "@/lib/member-ops";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const actor = await requireAuthUser(req);
  if (!actor) return unauthorizedResponse();
  if (!hasAnyAdminPermission(actor, ["users", "credits_grant", "team_manage"])) {
    return forbiddenAdminPermissionResponse("用户资产与积分管理");
  }

  const inspectUserId = req.nextUrl.searchParams.get("inspectUserId")?.trim();
  if (inspectUserId) {
    const snapshot = getMemberOpsSnapshotForAdmin(inspectUserId);
    if (!snapshot) return NextResponse.json({ error: "用户不存在" }, { status: 404 });
    return NextResponse.json({ snapshot });
  }

  const txUserId = req.nextUrl.searchParams.get("txUserId")?.trim();
  if (txUserId) {
    const target = findUserById(txUserId);
    if (!target) return NextResponse.json({ error: "用户不存在" }, { status: 404 });
    return NextResponse.json({
      user: {
        id: target.id,
        email: target.email,
        name: target.name,
        creditsBalance: target.creditsBalance,
        plan: target.plan,
        planExpiresAt: target.planExpiresAt,
      },
      transactions: listCreditTransactions(target.id, 50),
    });
  }

  const q = (req.nextUrl.searchParams.get("q") || "").trim().toLowerCase();
  const planFilter = (req.nextUrl.searchParams.get("plan") || "").trim().toLowerCase();
  const roleFilter = (req.nextUrl.searchParams.get("role") || "").trim().toLowerCase();

  let users = listAllUsersForAdmin();
  if (q) {
    users = users.filter(
      (u) =>
        u.email.toLowerCase().includes(q) ||
        u.name.toLowerCase().includes(q) ||
        u.company.toLowerCase().includes(q)
    );
  }
  if (planFilter && ["free", "pro", "enterprise"].includes(planFilter)) {
    users = users.filter((u) => u.plan === planFilter);
  }
  if (roleFilter === "admin") {
    users = users.filter((u) => u.role === "admin");
  } else if (roleFilter === "user") {
    users = users.filter((u) => u.role === "user");
  }

  // Attach order counts, published article counts, activation funnel diagnosis, and welcome gift status per user
  const orderCountRows = getDb()
    .prepare("SELECT user_id, COUNT(*) AS cnt FROM distribution_orders GROUP BY user_id")
    .all();
  const ordersByUser = new Map<string, number>(
    orderCountRows.map((r) => [String(r.user_id), Number(r.cnt || 0)])
  );
  const pubCountRows = getDb()
    .prepare("SELECT user_id, COUNT(*) AS cnt FROM articles WHERE status = 'published' GROUP BY user_id")
    .all();
  const pubByUser = new Map<string, number>(
    pubCountRows.map((r) => [String(r.user_id), Number(r.cnt || 0)])
  );

  return NextResponse.json({
    users: users.map((u) => {
      const ordersCount = ordersByUser.get(u.id) || 0;
      const publishedArticlesCount = pubByUser.get(u.id) || 0;
      const draftArticlesCount = Math.max(0, u.articlesCount - publishedArticlesCount);
      const activation = computeMemberActivationStage({
        brandsCount: u.brandsCount,
        articlesCount: u.articlesCount,
        publishedArticlesCount,
        ordersCount,
        plan: u.plan,
      });
      const welcomeGift = getMemberGiftRecord(u.id);
      return {
        ...u,
        ordersCount,
        publishedArticlesCount,
        draftArticlesCount,
        activation,
        welcomeGift,
      };
    }),
  });
}

const giftPostSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("send_gift_email"),
    userId: z.string().min(1),
    creditsAmount: z.number().int().min(1).max(100).optional().default(8),
    forceResend: z.boolean().optional().default(false),
  }),
  z.object({
    action: z.literal("send_gift_email_batch"),
    creditsAmount: z.number().int().min(1).max(100).optional().default(8),
  }),
]);

export async function POST(req: NextRequest) {
  const actor = await requireAuthUser(req);
  if (!actor) return unauthorizedResponse();
  if (!hasAnyAdminPermission(actor, ["users", "credits_grant"])) {
    return forbiddenAdminPermissionResponse("发送会员积分礼遇邮件");
  }

  const body = await req.json().catch(() => null);
  const parsed = giftPostSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "操作参数无效" },
      { status: 400 }
    );
  }

  const baseUrl = getBaseUrl(req);

  if (parsed.data.action === "send_gift_email") {
    const res = await sendMemberWelcomeGiftEmail({
      userId: parsed.data.userId,
      baseUrl,
      creditsAmount: parsed.data.creditsAmount,
      forceResend: parsed.data.forceResend,
    });
    if (!res.ok) {
      return NextResponse.json({ error: res.error || "发送失败", result: res }, { status: 400 });
    }
    return NextResponse.json({
      ok: true,
      result: res,
      message: res.skipped
        ? `${res.email} 此前已收到过专属兑换码（${res.code}）`
        : `已向 ${res.email} 发送 +${parsed.data.creditsAmount} 积分专属兑换码（${res.code}）与一键直达兑换链接`,
    });
  }

  // Batch send to all real non-admin, non-demo registered members who have not received the gift email yet
  const allUsers = listAllUsersForAdmin().filter(
    (u) => u.role !== "admin" && u.email.toLowerCase() !== DEMO_EMAIL
  );
  const results: Array<{
    userId: string;
    email: string;
    ok: boolean;
    skipped?: boolean;
    code: string;
    error?: string;
  }> = [];

  for (const u of allUsers) {
    const r = await sendMemberWelcomeGiftEmail({
      userId: u.id,
      baseUrl,
      creditsAmount: parsed.data.creditsAmount,
      forceResend: false,
    });
    results.push({
      userId: u.id,
      email: u.email,
      ok: r.ok,
      skipped: r.skipped,
      code: r.code,
      error: r.error,
    });
  }

  const sentCount = results.filter((r) => r.ok && !r.skipped).length;
  const skippedCount = results.filter((r) => r.skipped).length;
  const failedCount = results.filter((r) => !r.ok && !r.skipped).length;

  return NextResponse.json({
    ok: true,
    sentCount,
    skippedCount,
    failedCount,
    results,
    message: `批量发送完成：新发送 ${sentCount} 人，跳过已发/退订 ${skippedCount} 人${failedCount > 0 ? `，失败 ${failedCount} 人` : ""}`,
  });
}

const patchSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("adjust_credits"),
    userId: z.string().min(1),
    delta: z.number().int().min(-1_000_000).max(100_000_000).refine((v) => v !== 0, "积分变动不能为 0"),
    reason: z.string().max(160).optional().default(""),
  }),
  z.object({
    action: z.literal("set_plan"),
    userId: z.string().min(1),
    plan: z.enum(["free", "pro", "enterprise"]),
    durationDays: z.number().int().min(0).max(3650).optional().default(30),
  }),
  z.object({
    action: z.literal("reset_password"),
    userId: z.string().min(1),
    newPassword: z.string().min(8, "新密码至少 8 位").max(128),
  }),
]);

export async function PATCH(req: NextRequest) {
  const actor = await requireAuthUser(req);
  if (!actor) return unauthorizedResponse();

  const body = await req.json().catch(() => null);
  const parsed = patchSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "操作参数无效" },
      { status: 400 }
    );
  }

  const target = findUserById(parsed.data.userId);
  if (!target) {
    return NextResponse.json({ error: "目标用户不存在" }, { status: 404 });
  }
  if (target.email.toLowerCase() === DEMO_EMAIL) {
    return NextResponse.json({ error: "禁止修改公共 Demo 演示账号" }, { status: 400 });
  }

  const actorIsSuper = isSuperAdminUser(actor) || (!hasAnySuperAdmin() && actor.role === "admin");

  if (parsed.data.action === "adjust_credits") {
    if (!hasAdminPermission(actor, "credits_grant")) {
      return forbiddenAdminPermissionResponse("加减积分与套餐调整");
    }
    if (target.isSuperAdmin && !actorIsSuper) {
      return NextResponse.json({ error: "普通协管员不可修改超级管理员积分" }, { status: 403 });
    }
    // Delegated collaborator safety cap per single grant (Super Admin has NO cap!)
    if (!actorIsSuper && Math.abs(parsed.data.delta) > 100_000) {
      return NextResponse.json(
        { error: "协管员单次积分调整上限为 ±100,000，超大额调整请由超级管理员执行" },
        { status: 403 }
      );
    }

    const note = parsed.data.reason.trim() || (parsed.data.delta > 0 ? "后台手动充值积分" : "后台手动扣减积分");
    const result = adjustUserCredits({
      userId: target.id,
      delta: parsed.data.delta,
      reason: `管理员(${actor.email})：${note}`,
      refId: `adm_${actor.id}`,
    });
    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: 400 });
    }
    return NextResponse.json({
      ok: true,
      userId: target.id,
      balanceAfter: result.balanceAfter,
      transaction: result.tx,
      message: `已为 ${target.email} ${parsed.data.delta > 0 ? `+${parsed.data.delta}` : parsed.data.delta} 积分，当前余额 ${result.balanceAfter}`,
    });
  }

  if (parsed.data.action === "set_plan") {
    if (!hasAdminPermission(actor, "credits_grant")) {
      return forbiddenAdminPermissionResponse("加减积分与套餐调整");
    }
    if (target.isSuperAdmin && !actorIsSuper) {
      return NextResponse.json({ error: "普通协管员不可修改超级管理员套餐" }, { status: 403 });
    }
    const expiresAt =
      parsed.data.plan === "free" || parsed.data.durationDays === 0
        ? null
        : new Date(Date.now() + parsed.data.durationDays * 86400 * 1000).toISOString();

    getDb()
      .prepare("UPDATE users SET plan = ?, plan_expires_at = ? WHERE id = ?")
      .run(parsed.data.plan, expiresAt, target.id);

    return NextResponse.json({
      ok: true,
      userId: target.id,
      plan: parsed.data.plan,
      planExpiresAt: expiresAt,
      message: `已将 ${target.email} 套餐调整为 ${parsed.data.plan.toUpperCase()}${expiresAt ? `（有效期 ${parsed.data.durationDays} 天）` : "（永久有效）"}`,
    });
  }

  // reset_password -> Super Admin only
  if (!actorIsSuper) {
    return forbiddenAdminPermissionResponse("重置用户密码（仅超级管理员）");
  }
  if (target.isSuperAdmin && target.id !== actor.id) {
    return NextResponse.json({ error: "不可重置其他超级管理员密码" }, { status: 403 });
  }
  const hashed = hashPassword(parsed.data.newPassword);
  getDb().prepare("UPDATE users SET password_hash = ? WHERE id = ?").run(hashed, target.id);
  return NextResponse.json({
    ok: true,
    userId: target.id,
    message: `已重置 ${target.email} 的登录密码`,
  });
}

export async function DELETE(req: NextRequest) {
  const actor = await requireAuthUser(req);
  if (!actor) return unauthorizedResponse();
  const actorIsSuper = isSuperAdminUser(actor) || (!hasAnySuperAdmin() && actor.role === "admin");
  if (!actorIsSuper) {
    return forbiddenAdminPermissionResponse("删除用户账号（仅超级管理员）");
  }

  const targetUserId = req.nextUrl.searchParams.get("userId")?.trim() || "";
  if (!targetUserId) {
    return NextResponse.json({ error: "缺少 userId 参数" }, { status: 400 });
  }
  if (targetUserId === actor.id) {
    return NextResponse.json({ error: "不能删除当前登录的超级管理员账号" }, { status: 400 });
  }
  const target = findUserById(targetUserId);
  if (!target) {
    return NextResponse.json({ error: "目标用户不存在" }, { status: 404 });
  }
  if (target.isSuperAdmin || target.email.toLowerCase() === DEMO_EMAIL) {
    return NextResponse.json({ error: "受保护账号不可删除" }, { status: 400 });
  }

  getDb().prepare("DELETE FROM users WHERE id = ?").run(target.id);
  return NextResponse.json({
    ok: true,
    message: `已删除用户账号 ${target.email}`,
  });
}
