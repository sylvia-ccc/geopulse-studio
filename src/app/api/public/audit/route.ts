import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { runLiveSiteGeoAudit } from "@/lib/geo/site-auditor";
import { normalizeAuditUrlInput } from "@/lib/geo/audit-url";
import { auditGeoContent } from "@/lib/geo/scorer";
import { blendEngineWeights } from "@/lib/geo/weights";
import { parseExternalAiMarkdown } from "@/lib/geo/prompt-pack";
import {
  getAuditLocale,
  localizeContentIssue,
  localizeContentStrengths,
  localizeSiteRecommendations,
} from "@/lib/geo/audit-localization";
import { resolveRequestLocale } from "@/lib/geo/request-locale";
import { generateRemediationKit } from "@/lib/geo/remediation-kit";
import { buildIndustryPkComparison } from "@/lib/geo/industry-pk";
import { sanitizeAttribution } from "@/lib/attribution";
import { getBaseUrl } from "@/lib/api-auth";
import { autoHarvestAuditedDomainProspect } from "@/lib/auto-prospect-harvest";
import { recordLeadAuditClick } from "@/lib/outreach";
import {
  detectAiBotFromUserAgent,
  detectGeneralBotFromUserAgent,
  isAutomatedAuditCrawler,
  recordTelemetryEvent,
  signAuditReceipt,
  shouldExcludeTelemetry,
} from "@/lib/telemetry";
import { attachAuditToVisitorSession } from "@/lib/visitor-tracking";

const attributionInputSchema = z
  .object({
    source: z.string().max(80).optional(),
    medium: z.string().max(80).optional(),
    campaign: z.string().max(80).optional(),
    referrerHost: z.string().max(160).optional(),
  })
  .optional();

const publicAuditSchema = z.discriminatedUnion("mode", [
  z.object({
    mode: z.literal("site"),
    url: z.string().trim().min(3, "请输入要体检的官网网址").max(500),
    locale: z.enum(["en", "zh"]).optional(),
    lid: z.string().max(40).optional(),
    lsig: z.string().max(40).optional(),
    sessionId: z.string().max(52).optional(),
    attribution: attributionInputSchema,
  }),
  z.object({
    mode: z.literal("content"),
    locale: z.enum(["en", "zh"]).optional(),
    brandName: z.string().max(80).optional().default(""),
    category: z.string().max(80).optional().default(""),
    content: z.string().min(20, "请粘贴至少 20 字的品牌文案或文章草稿").max(12000),
    attribution: attributionInputSchema,
  }),
]);

export async function POST(req: NextRequest) {
  const ua = req.headers.get("user-agent") || "";
  if (isAutomatedAuditCrawler(ua)) {
    return NextResponse.json(
      { error: "Automated crawlers cannot trigger live site audits" },
      { status: 403 }
    );
  }

  const ip = getClientIp(req.headers);
  const rl = checkRateLimit({ key: `pub-audit:${ip}`, limit: 12, windowMs: 10 * 60_000 });
  if (!rl.allowed) {
    return NextResponse.json(
      { error: `免费体验次数已达频率限制，请登录账号解锁不限次体检（或 ${rl.retryAfterSec} 秒后重试）` },
      { status: 429 }
    );
  }

  try {
    const body = await req.json();
    const parsed = publicAuditSchema.safeParse(body);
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

    if (parsed.data.mode === "site") {
      const { url: normalized } = normalizeAuditUrlInput(parsed.data.url);
      const full = await runLiveSiteGeoAudit(normalized, { allowHttpFallback: true });
      if (parsed.data.lid && parsed.data.lsig && !shouldExcludeTelemetry(req.headers)) {
        recordLeadAuditClick(parsed.data.lid, parsed.data.lsig);
      }
      const localizedRecs = localizeSiteRecommendations(full, locale);
      const remediationKit = generateRemediationKit(full, locale);
      const industryPk = buildIndustryPkComparison(full);
      const isHumanBrowser =
        !detectAiBotFromUserAgent(ua) && !detectGeneralBotFromUserAgent(ua);
      recordTelemetryEvent({
        headers: req.headers,
        eventType: "public_audit",
        path: "/audit",
        userAgent: ua,
        referer: req.headers.get("referer") || "",
        attribution,
        meta: `site:${full.origin} (${full.overallScore}/100 · ${locale})`,
      });
      if (!shouldExcludeTelemetry(req.headers)) {
        attachAuditToVisitorSession({
          sessionId: parsed.data.sessionId,
          domain: full.origin,
          url: full.targetUrl,
          score: full.overallScore,
          grade: full.grade,
          utmSource: attribution.source,
          utmMedium: attribution.medium,
          referrer: req.headers.get("referer") || "",
          headers: req.headers,
        });
        // Non-blocking background auto-harvest ONLY for genuine human browser visits (never curl/scripts/bots)
        if (process.env.NODE_ENV !== "test" && isHumanBrowser) {
          void autoHarvestAuditedDomainProspect({
            fullAudit: full,
            baseUrl: getBaseUrl(req),
            locale,
          }).catch(() => {});
        }
      }
      return NextResponse.json({
        mode: "site",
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
          botPermissions: full.botPermissions.map((b) => ({
            ...b,
            engine:
              locale === "en" && b.bot === "Bytespider"
                ? "ByteDance / TikTok AI"
                : b.engine,
          })),
          topRecommendations: localizedRecs.slice(0, 3).map((r) => ({
            id: r.id,
            severity: r.severity,
            title: r.title,
            detail: r.detail,
          })),
          totalRecommendations: localizedRecs.length,
          remediationPreview: remediationKit[0] || null,
          remediationTotalCount: remediationKit.length,
          industryPk,
        },
      });
    }

    const extracted = parseExternalAiMarkdown(parsed.data.content);
    const weights = blendEngineWeights(["doubao", "deepseek", "chatgpt", "perplexity", "gemini"]);
    const audit = auditGeoContent({
      title: extracted.title,
      directAnswerCapsule: extracted.directAnswerCapsule,
      markdownContent: extracted.markdownContent,
      faqs: extracted.faqs,
      jsonLd: "",
      brand: parsed.data.brandName
        ? {
            id: "pub",
            userId: "pub",
            name: parsed.data.brandName,
            companyName: parsed.data.brandName,
            productName: parsed.data.brandName,
            category: parsed.data.category || "",
            oneLiner: "",
            targetAudience: "",
            coreAdvantages: [],
            proofPoints: [],
            pricingInfo: "",
            competitors: [],
            websiteUrl: "",
            forbiddenWords: [],
            regionFocus: locale === "en" ? "Global" : "CN",
            createdAt: "",
            updatedAt: "",
          }
        : null,
      weights,
    });

    const localizedIssues = audit.issues.map((issue) => localizeContentIssue(issue, locale));
    const localizedStrengths = localizeContentStrengths(audit, locale);

    recordTelemetryEvent({
      headers: req.headers,
      eventType: "public_audit",
      path: "/audit",
      userAgent: req.headers.get("user-agent") || "",
      referer: req.headers.get("referer") || "",
      attribution,
      meta: `content (${audit.overallScore}/100 · ${locale})`,
    });
    return NextResponse.json({
      mode: "content",
      locale,
      auditToken: signAuditReceipt({
        websiteUrl: "",
        auditScore: audit.overallScore,
        auditGrade: audit.grade,
        auditMissing: localizedIssues.slice(0, 6).map((r) => r.title.slice(0, 160)),
        attribution,
      }),
      audit: {
        overallScore: audit.overallScore,
        grade: audit.grade,
        engineScores: audit.engineScores,
        dimensionScores: audit.dimensionScores,
        metrics: audit.metrics,
        topIssues: localizedIssues.slice(0, 3),
        totalIssues: localizedIssues.length,
        strengths: localizedStrengths.slice(0, 3),
      },
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "体检失败，请检查链接或内容" },
      { status: 400 }
    );
  }
}
