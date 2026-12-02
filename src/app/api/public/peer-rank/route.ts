import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { runLiveSiteGeoAudit } from "@/lib/geo/site-auditor";
import { normalizeAuditUrlInput } from "@/lib/geo/audit-url";
import {
  getAuditLocale,
  localizeSiteRecommendations,
} from "@/lib/geo/audit-localization";
import { resolveRequestLocale } from "@/lib/geo/request-locale";
import { generateRemediationKit } from "@/lib/geo/remediation-kit";
import { buildIndustryPkComparison } from "@/lib/geo/industry-pk";
import {
  computeIndustryPeerRank,
  isValidPeerRankIndustryId,
  PEER_RANK_INDUSTRIES,
  type PeerRankIndustryId,
} from "@/lib/geo/peer-ranking";
import { sanitizeAttribution } from "@/lib/attribution";
import {
  isAutomatedAuditCrawler,
  recordTelemetryEvent,
  signAuditReceipt,
  shouldExcludeTelemetry,
} from "@/lib/telemetry";
import { attachAuditToVisitorSession } from "@/lib/visitor-tracking";

const peerRankRequestSchema = z.object({
  url: z.string().trim().min(3, "请输入公司官网域名（例如 yourcompany.com）").max(500),
  industryId: z.string().trim().max(48).optional().default("auto"),
  companyName: z.string().trim().max(80).optional().default(""),
  locale: z.enum(["en", "zh"]).optional(),
  sessionId: z.string().max(52).optional(),
  attribution: z
    .object({
      source: z.string().max(80).optional(),
      medium: z.string().max(80).optional(),
      campaign: z.string().max(80).optional(),
      referrerHost: z.string().max(160).optional(),
    })
    .optional(),
});

export async function GET() {
  return NextResponse.json({
    industries: PEER_RANK_INDUSTRIES,
    totalBenchmarks: PEER_RANK_INDUSTRIES.find((i) => i.id === "all")?.peerCount || 200,
  });
}

export async function POST(req: NextRequest) {
  const ua = req.headers.get("user-agent") || "";
  if (isAutomatedAuditCrawler(ua)) {
    return NextResponse.json(
      { error: "Automated crawlers cannot trigger live peer ranking tests" },
      { status: 403 }
    );
  }

  const ip = getClientIp(req.headers);
  const rl = checkRateLimit({ key: `pub-peer-rank:${ip}`, limit: 15, windowMs: 10 * 60_000 });
  if (!rl.allowed) {
    return NextResponse.json(
      {
        error: `测试过于频繁，请 ${rl.retryAfterSec} 秒后重试，或免费登录账号解锁不限次检测`,
      },
      { status: 429 }
    );
  }

  try {
    const body = await req.json();
    const parsed = peerRankRequestSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "参数无效" },
        { status: 400 }
      );
    }

    const locale = parsed.data.locale
      ? getAuditLocale(parsed.data.locale)
      : resolveRequestLocale(req.headers, undefined, "zh");
    const attribution = sanitizeAttribution(parsed.data.attribution, req.headers.get("referer"));
    const { url: normalized } = normalizeAuditUrlInput(parsed.data.url);

    const full = await runLiveSiteGeoAudit(normalized, { allowHttpFallback: true });
    const industryPk = buildIndustryPkComparison(full);

    const resolvedIndustryId: PeerRankIndustryId =
      parsed.data.industryId && parsed.data.industryId !== "auto" && isValidPeerRankIndustryId(parsed.data.industryId)
        ? parsed.data.industryId
        : industryPk.sectorCategory;

    const localizedRecs = localizeSiteRecommendations(full, locale);
    const remediationKit = generateRemediationKit(full, locale);

    const localizedBots = full.botPermissions.map((b) => ({
      ...b,
      engine:
        locale === "en" && b.bot === "Bytespider"
          ? "ByteDance / TikTok AI"
          : b.engine,
    }));

    const peerRanking = computeIndustryPeerRank({
      domain: full.origin,
      companyName: parsed.data.companyName || full.extractedMeta.title?.split(/[-—|_·:：]/)[0]?.trim() || "",
      score: full.overallScore,
      grade: full.grade,
      industryId: resolvedIndustryId,
      checks: full.checks,
      botPermissions: localizedBots,
    });

    recordTelemetryEvent({
      headers: req.headers,
      eventType: "public_audit",
      path: "/rank",
      userAgent: ua,
      referer: req.headers.get("referer") || "",
      attribution,
      meta: `peer-rank:${full.origin} (#${peerRanking.rank}/${peerRanking.totalPeers} in ${resolvedIndustryId} · ${full.overallScore}/100 · ${locale})`,
    });

    if (!shouldExcludeTelemetry(req.headers)) {
      attachAuditToVisitorSession({
        sessionId: parsed.data.sessionId,
        domain: full.origin,
        url: full.targetUrl,
        score: full.overallScore,
        grade: full.grade,
        utmSource: attribution.source || "peer_rank",
        utmMedium: attribution.medium || "rank_test",
        referrer: req.headers.get("referer") || "",
        headers: req.headers,
      });
    }

    return NextResponse.json({
      locale,
      auditToken: signAuditReceipt({
        websiteUrl: full.targetUrl,
        auditScore: full.overallScore,
        auditGrade: full.grade,
        auditMissing: localizedRecs.slice(0, 6).map((r) => r.title.slice(0, 160)),
        attribution,
      }),
      report: {
        targetUrl: full.targetUrl,
        origin: full.origin,
        overallScore: full.overallScore,
        grade: full.grade,
        ttfbMs: full.ttfbMs,
        checks: full.checks,
        botPermissions: localizedBots,
        topRecommendations: localizedRecs.slice(0, 4),
        totalRecommendations: localizedRecs.length,
        remediationPreview: remediationKit[0] || null,
        remediationTotalCount: remediationKit.length,
        industryPk,
      },
      peerRanking,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "同行排名测试失败，请检查官网地址后重试" },
      { status: 400 }
    );
  }
}
