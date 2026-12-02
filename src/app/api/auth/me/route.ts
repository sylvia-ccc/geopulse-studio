import { NextRequest, NextResponse } from "next/server";
import { requireAuthUser, unauthorizedResponse } from "@/lib/api-auth";
import { getEffectiveQuota, sanitizeUser } from "@/lib/auth";
import {
  countUserArticlesThisMonth,
  listArticlesByUser,
  listBrandsByUser,
  listCitationChecks,
  listPublishChannels,
} from "@/lib/db";
import { getUserReferralSummary } from "@/lib/referrals";
import { getManagedLlmPublicConfig } from "@/lib/managed-llm";
import { getMemberGiftRecord } from "@/lib/member-ops";

export async function GET(req: NextRequest) {
  const user = await requireAuthUser(req);
  if (!user) return unauthorizedResponse();

  const brands = listBrandsByUser(user.id);
  const articles = listArticlesByUser(user.id);
  const channels = listPublishChannels(user.id);
  const citations = listCitationChecks(user.id);
  const articlesThisMonth = countUserArticlesThisMonth(user.id);
  const quota = getEffectiveQuota(user);

  const publishedCount = articles.filter((a) => a.status === "published").length;
  const avgGeoScore =
    articles.length > 0
      ? Math.round(articles.reduce((acc, a) => acc + a.geoScore, 0) / articles.length)
      : 0;
  const citationHitRate =
    citations.length > 0
      ? Math.round((citations.filter((c) => c.mentioned).length / citations.length) * 100)
      : 0;

  const managedLlm = getManagedLlmPublicConfig();
  const welcomeGift = getMemberGiftRecord(user.id);
  const unclaimedWelcomeGift =
    welcomeGift.code && welcomeGift.codeStatus === "active"
      ? {
          code: welcomeGift.code,
          creditsAmount: welcomeGift.creditsAmount || 8,
        }
      : null;

  return NextResponse.json({
    user: sanitizeUser(user),
    quota,
    managedLlm: {
      enabled: managedLlm.enabled && managedLlm.configured,
      configured: managedLlm.configured,
      provider: managedLlm.provider,
      model: managedLlm.model,
      creditCost: managedLlm.creditCost,
    },
    unclaimedWelcomeGift,
    referral: getUserReferralSummary(user.id),
    usage: {
      brandsCount: brands.length,
      articlesTotal: articles.length,
      articlesThisMonth,
      publishedCount,
      channelsCount: channels.length,
      avgGeoScore,
      citationHitRate,
      citationsCount: citations.length,
    },
  });
}
