import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAuthUser, unauthorizedResponse } from "@/lib/api-auth";
import { getAuditLocale } from "@/lib/geo/audit-localization";
import {
  buildRemediationPlaybookMarkdown,
  generateRemediationKit,
} from "@/lib/geo/remediation-kit";
import { runLiveSiteGeoAudit } from "@/lib/geo/site-auditor";
import { normalizeAuditUrlInput } from "@/lib/geo/audit-url";
import { checkRateLimit } from "@/lib/rate-limit";
import {
  listSiteAuditSnapshots,
  saveSiteAuditSnapshot,
} from "@/lib/site-audit-history";

const auditSchema = z.object({
  url: z.string().min(4, "请输入需要体检的站点网址"),
  locale: z.enum(["en", "zh"]).optional(),
});

export async function GET(req: NextRequest) {
  const user = await requireAuthUser(req);
  if (!user) return unauthorizedResponse();
  const rawLimit = Number(req.nextUrl.searchParams.get("limit") || "20");
  const history = listSiteAuditSnapshots(user.id, rawLimit);
  return NextResponse.json(
    { history },
    { headers: { "Cache-Control": "no-store" } }
  );
}

export async function POST(req: NextRequest) {
  const user = await requireAuthUser(req);
  if (!user) return unauthorizedResponse();

  const rl = checkRateLimit({ key: `site-audit:${user.id}`, limit: 12, windowMs: 60_000 });
  if (!rl.allowed) {
    return NextResponse.json(
      { error: `体检请求过于频繁，请 ${rl.retryAfterSec} 秒后再试` },
      { status: 429 }
    );
  }

  try {
    const body = await req.json();
    const parsed = auditSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "请输入合法网址" },
        { status: 400 }
      );
    }

    const locale = getAuditLocale(parsed.data.locale);
    const { url: normalizedUrl } = normalizeAuditUrlInput(parsed.data.url);
    const report = await runLiveSiteGeoAudit(normalizedUrl, { allowHttpFallback: true });
    const { snapshot, comparison } = saveSiteAuditSnapshot(user.id, report);
    const remediationKit = generateRemediationKit(report, locale);
    const markdownPlaybook = buildRemediationPlaybookMarkdown(report, locale, comparison);
    const history = listSiteAuditSnapshots(user.id, 15);
    return NextResponse.json({
      report,
      snapshot,
      comparison,
      remediationKit,
      markdownPlaybook,
      history,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "官网 GEO 体检失败" },
      { status: 400 }
    );
  }
}
