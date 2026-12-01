import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAuthUser, unauthorizedResponse } from "@/lib/api-auth";
import {
  ADMIN_PERMISSION_META,
  DELEGABLE_ADMIN_PERMISSIONS,
  forbiddenAdminPermissionResponse,
  hasAdminPermission,
} from "@/lib/admin-permissions";
import {
  grantOrCreateCollaboratorAdmin,
  hasAnySuperAdmin,
  listAdminTeamMembers,
  listAllUsersForAdmin,
  revokeCollaboratorAdmin,
  updateCollaboratorAdminPermissions,
} from "@/lib/db";
import type { AdminPermission } from "@/types/geo";

export const dynamic = "force-dynamic";

function canManageTeam(user: Awaited<ReturnType<typeof requireAuthUser>>): boolean {
  if (!user) return false;
  return hasAdminPermission(user, "team_manage", {
    allowLegacyTeamManage: !hasAnySuperAdmin(),
  });
}

export async function GET(req: NextRequest) {
  const user = await requireAuthUser(req);
  if (!user) return unauthorizedResponse();
  if (!canManageTeam(user)) {
    return forbiddenAdminPermissionResponse("管理员团队与权限分配（仅超级管理员）");
  }

  const members = listAdminTeamMembers();
  const candidates = listAllUsersForAdmin()
    .filter((u) => u.role !== "admin" && u.email !== "demo@geopulse.ai")
    .slice(0, 50)
    .map((u) => ({
      id: u.id,
      email: u.email,
      name: u.name,
      company: u.company,
      plan: u.plan,
      createdAt: u.createdAt,
    }));

  return NextResponse.json({
    members,
    candidates,
    permissionCatalog: ADMIN_PERMISSION_META,
    delegablePermissions: DELEGABLE_ADMIN_PERMISSIONS,
  });
}

const permEnum = z.enum([
  "analytics",
  "users",
  "credits_grant",
  "orders",
  "content_manage",
  "channels",
  "billing",
  "autopilot",
]);

const grantSchema = z.object({
  email: z.string().email("请输入有效的邮箱地址").max(160),
  name: z.string().max(80).optional().default(""),
  password: z.string().max(128).optional().default(""),
  permissions: z.array(permEnum).min(1, "请至少勾选 1 项管理权限"),
});

export async function POST(req: NextRequest) {
  const user = await requireAuthUser(req);
  if (!user) return unauthorizedResponse();
  if (!canManageTeam(user)) {
    return forbiddenAdminPermissionResponse("管理员团队与权限分配（仅超级管理员）");
  }

  const body = await req.json().catch(() => null);
  const parsed = grantSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "授权参数无效" },
      { status: 400 }
    );
  }

  const result = grantOrCreateCollaboratorAdmin({
    email: parsed.data.email,
    name: parsed.data.name,
    password: parsed.data.password,
    permissions: parsed.data.permissions as AdminPermission[],
  });

  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: 400 });
  }

  return NextResponse.json(
    {
      created: result.created,
      member: result.member,
      message: result.created
        ? `已新建协管员账号 ${result.member.email} 并开放 ${result.member.adminPermissions.length} 项权限`
        : `已将 ${result.member.email} 设为协管员并开放 ${result.member.adminPermissions.length} 项权限`,
    },
    { status: result.created ? 201 : 200 }
  );
}

const patchSchema = z.object({
  userId: z.string().min(1),
  permissions: z.array(permEnum).min(1, "请至少保留 1 项权限"),
});

export async function PATCH(req: NextRequest) {
  const user = await requireAuthUser(req);
  if (!user) return unauthorizedResponse();
  if (!canManageTeam(user)) {
    return forbiddenAdminPermissionResponse("管理员团队与权限分配（仅超级管理员）");
  }

  const body = await req.json().catch(() => null);
  const parsed = patchSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "权限更新参数无效" },
      { status: 400 }
    );
  }

  const result = updateCollaboratorAdminPermissions({
    actorUserId: user.id,
    targetUserId: parsed.data.userId,
    permissions: parsed.data.permissions as AdminPermission[],
  });
  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: 400 });
  }
  return NextResponse.json({
    member: result.member,
    message: `已更新 ${result.member.email} 的权限配置`,
  });
}

export async function DELETE(req: NextRequest) {
  const user = await requireAuthUser(req);
  if (!user) return unauthorizedResponse();
  if (!canManageTeam(user)) {
    return forbiddenAdminPermissionResponse("管理员团队与权限分配（仅超级管理员）");
  }

  const targetUserId = req.nextUrl.searchParams.get("userId") || "";
  if (!targetUserId) {
    return NextResponse.json({ error: "缺少 userId 参数" }, { status: 400 });
  }

  const result = revokeCollaboratorAdmin({
    actorUserId: user.id,
    targetUserId,
  });
  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: 400 });
  }
  return NextResponse.json({ ok: true, message: "已撤销该账号的管理员权限" });
}
