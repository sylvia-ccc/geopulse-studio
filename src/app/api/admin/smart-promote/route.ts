import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { forbiddenAdminPermissionResponse, hasAdminPermission } from "@/lib/admin-permissions";
import { getBaseUrl, requireAuthUser, unauthorizedResponse } from "@/lib/api-auth";
import { runOneClickSmartPromote } from "@/lib/smart-promote";

export const dynamic = "force-dynamic";

const bodySchema = z
  .object({
    preferredLanguage: z.enum(["auto", "zh", "en"]).optional().default("auto"),
    skipExternalBlast: z.boolean().optional().default(false),
  })
  .optional();

export async function POST(req: NextRequest) {
  const user = await requireAuthUser(req);
  if (!user) return unauthorizedResponse();
  if (!hasAdminPermission(user, "autopilot")) {
    return forbiddenAdminPermissionResponse("一键智能出新文并推广");
  }

  const rawBody = await req.json().catch(() => ({}));
  const parsed = bodySchema.safeParse(rawBody);
  const opts = parsed.success && parsed.data ? parsed.data : { preferredLanguage: "auto" as const, skipExternalBlast: false };

  const result = await runOneClickSmartPromote({
    adminUserId: user.id,
    baseUrl: getBaseUrl(req),
    preferredLanguage: opts.preferredLanguage,
    skipExternalBlast: opts.skipExternalBlast,
  });

  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: 400 });
  }
  return NextResponse.json(result, { status: 201 });
}
