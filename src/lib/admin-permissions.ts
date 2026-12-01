import { NextResponse } from "next/server";
import type { AdminPermission, UserAccount } from "@/types/geo";
import { isDemoUser } from "./auth";

export const DELEGABLE_ADMIN_PERMISSIONS: readonly AdminPermission[] = [
  "analytics",
  "users",
  "credits_grant",
  "orders",
  "content_manage",
  "channels",
  "billing",
  "autopilot",
] as const;

export const ALL_ADMIN_PERMISSIONS: readonly AdminPermission[] = [
  ...DELEGABLE_ADMIN_PERMISSIONS,
  "team_manage",
] as const;

export interface AdminPermissionMeta {
  id: AdminPermission;
  label: string;
  description: string;
  superAdminOnly?: boolean;
}

export const ADMIN_PERMISSION_META: readonly AdminPermissionMeta[] = [
  {
    id: "analytics",
    label: "全站数据大盘与选题线索",
    description: "查看访问量、AI 爬虫收录、热文线索、转化漏斗、外部体检域名及触发 IndexNow 推送",
  },
  {
    id: "orders",
    label: "内容安全复核与代发工单",
    description: "审核普通用户提交的高权重渠道订单，放行发布或驳回并自动退还积分",
  },
  {
    id: "channels",
    label: "官方发布渠道管理",
    description: "配置/上下架 9 大分发渠道账号凭据，并享受管理员自有官方通道免扣积分自发",
  },
  {
    id: "billing",
    label: "收款与兑换码配置",
    description: "生成/作废积分或套餐激活码、查看 Stripe 实付配置与站点商业参数",
  },
  {
    id: "autopilot",
    label: "自动发文与爆款追投队列",
    description: "把热文线索加入自动追发选题池，管理与手动触发 GEO Autopilot 任务",
  },
  {
    id: "users",
    label: "用户资产与线索管理",
    description: "查看平台注册用户、积分流水与留资 CRM 线索状态跟进",
  },
  {
    id: "credits_grant",
    label: "加减积分与套餐调整",
    description: "给任意普通用户直接充值/扣减积分、调整 Pro/Enterprise 套餐与到期日（全程写入账本流水）",
  },
  {
    id: "content_manage",
    label: "全站文章内容审核与上下架",
    description: "查看全站所有用户的文章，执行安全自检、强制下架转草稿、重新上架或彻底删除违规内容",
  },
  {
    id: "team_manage",
    label: "管理员团队与权限分配",
    description: "仅超级管理员：新增协管员、分配或回收细分后台权限、撤销管理员身份",
    superAdminOnly: true,
  },
] as const;

export function sanitizeDelegablePermissions(raw: unknown): AdminPermission[] {
  if (!Array.isArray(raw)) return [];
  const allowed = new Set<string>(DELEGABLE_ADMIN_PERMISSIONS);
  const out: AdminPermission[] = [];
  for (const item of raw) {
    const str = String(item || "").trim();
    if (allowed.has(str) && !out.includes(str as AdminPermission)) {
      out.push(str as AdminPermission);
    }
  }
  return out;
}

type PermissionSubject = Pick<UserAccount, "id" | "email" | "role" | "isSuperAdmin" | "adminPermissions"> & {
  rawAdminPermissions?: string[];
};

export function isSuperAdminUser(user: PermissionSubject | null | undefined): boolean {
  if (!user) return false;
  if (isDemoUser(user)) return false;
  return user.role === "admin" && Boolean(user.isSuperAdmin);
}

/**
 * Resolves effective admin permissions for a user.
 * - Regular users and demo accounts always have [].
 * - Super admins have ALL_ADMIN_PERMISSIONS (including team_manage).
 * - Delegated admins strictly receive their explicit delegable list (never team_manage).
 * - Legacy pre-RBAC admins (raw wildcard "*") receive all operational permissions.
 */
export function resolveEffectiveAdminPermissions(
  user: PermissionSubject | null | undefined,
  opts?: { allowLegacyTeamManage?: boolean }
): AdminPermission[] {
  if (!user || isDemoUser(user) || user.role !== "admin") return [];
  if (user.isSuperAdmin) return [...ALL_ADMIN_PERMISSIONS];

  const hasExplicitPerms =
    user.rawAdminPermissions !== undefined || user.adminPermissions !== undefined;
  const raw = user.rawAdminPermissions ?? (user.adminPermissions as string[] | undefined) ?? [];
  if (!hasExplicitPerms || raw.includes("*")) {
    return opts?.allowLegacyTeamManage
      ? [...ALL_ADMIN_PERMISSIONS]
      : [...DELEGABLE_ADMIN_PERMISSIONS];
  }
  return sanitizeDelegablePermissions(raw);
}

export function hasAdminPermission(
  user: PermissionSubject | null | undefined,
  permission: AdminPermission,
  opts?: { allowLegacyTeamManage?: boolean }
): boolean {
  const effective = resolveEffectiveAdminPermissions(user, opts);
  return effective.includes(permission);
}

export function hasAnyAdminPermission(
  user: PermissionSubject | null | undefined,
  permissions: AdminPermission[]
): boolean {
  const effective = resolveEffectiveAdminPermissions(user);
  return permissions.some((p) => effective.includes(p));
}

export function forbiddenAdminPermissionResponse(permissionLabel?: string) {
  return NextResponse.json(
    {
      error: permissionLabel
        ? `当前账号无「${permissionLabel}」管理权限，请联系超级管理员在后台授权`
        : "仅具备对应权限的平台管理员可执行此操作",
    },
    { status: 403 }
  );
}
