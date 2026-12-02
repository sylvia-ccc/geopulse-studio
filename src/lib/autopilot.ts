import type { ArticleArchetype, GrowthTopic } from "@/types/geo";
import {
  createArticle,
  createBrand,
  listBrandsByUser,
  createPublishLog,
  findUserByEmail,
  getBrandById,
  getArticleById,
  getDb,
  newId,
} from "./db";
import { buildGeoJsonLd } from "./geo/schema";
import { buildVerifiedAutopilotContent } from "./autopilot-content";
import { submitUrlsToIndexNow } from "./indexnow";
import { BENCHMARK_OBSERVATIONS, BENCHMARK_SNAPSHOT_DATE, type BenchmarkSiteObservation } from "./geo/benchmarks-dataset";
import { isArticleSuitableForWechat } from "./geo/wechat-formatter";
import { evaluateChannelPacing } from "./geo/channel-weights";
import { inspectGeoArticleSafety } from "./content-safety";

function makeCleanSlug(title: string): string {
  const ascii = title
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, " ")
    .trim()
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 72);
  return ascii || `geo-autopilot-${Date.now().toString(36)}`;
}
import { auditGeoContent } from "./geo/scorer";
import { blendEngineWeights } from "./geo/weights";
import {
  getPlatformAccountWithSecret,
  listPlatformAccounts,
  submitGlobalBlastOrder,
  type PlatformAccountWithSecret,
} from "./marketplace";

function mapTopic(row: Record<string, unknown>): GrowthTopic {
  let targetAccountIds: string[] = [];
  let publishedUrls: string[] = [];
  try {
    targetAccountIds = JSON.parse(String(row.target_account_ids_json || "[]"));
  } catch {
    targetAccountIds = [];
  }
  try {
    publishedUrls = JSON.parse(String(row.published_urls_json || "[]"));
  } catch {
    publishedUrls = [];
  }
  return {
    id: String(row.id),
    userId: String(row.user_id),
    brandId: String(row.brand_id),
    titleHint: String(row.title_hint),
    keyword: String(row.keyword),
    language: String(row.language) === "zh" ? "zh" : "en",
    archetype: String(row.archetype || "comparison_matrix") as ArticleArchetype,
    targetAccountIds,
    status: String(row.status || "queued") as GrowthTopic["status"],
    articleId: String(row.article_id || ""),
    publishedUrls,
    errorMsg: String(row.error_msg || ""),
    createdAt: String(row.created_at),
    executedAt: row.executed_at ? String(row.executed_at) : null,
  };
}

export function listGrowthTopics(userId?: string): GrowthTopic[] {
  const db = getDb();
  const rows = userId
    ? db
        .prepare("SELECT * FROM growth_topics WHERE user_id = ? ORDER BY CASE WHEN status='queued' THEN 0 ELSE 1 END, created_at ASC LIMIT 80")
        .all(userId)
    : db
        .prepare("SELECT * FROM growth_topics ORDER BY CASE WHEN status='queued' THEN 0 ELSE 1 END, created_at ASC LIMIT 80")
        .all();
  return rows.map(mapTopic);
}

export function addGrowthTopic(params: {
  userId: string;
  brandId: string;
  titleHint: string;
  keyword: string;
  language?: "en" | "zh";
  archetype?: ArticleArchetype;
  targetAccountIds?: string[];
}): GrowthTopic {
  const id = newId("gtp");
  const now = new Date().toISOString();
  getDb()
    .prepare(
      `INSERT INTO growth_topics (
        id, user_id, brand_id, title_hint, keyword, language, archetype,
        target_account_ids_json, status, article_id, published_urls_json, error_msg, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'queued', '', '[]', '', ?)`
    )
    .run(
      id,
      params.userId,
      params.brandId,
      params.titleHint.trim(),
      params.keyword.trim(),
      params.language || "en",
      params.archetype || "comparison_matrix",
      JSON.stringify(params.targetAccountIds || []),
      now
    );
  const row = getDb().prepare("SELECT * FROM growth_topics WHERE id = ?").get(id)!;
  return mapTopic(row);
}

export function deleteGrowthTopic(id: string): boolean {
  const res = getDb().prepare("DELETE FROM growth_topics WHERE id = ? AND status != 'processing'").run(id);
  return res.changes > 0;
}

const OFFICIAL_AUTOPILOT_TOPICS: Array<{
  titleHint: string;
  keyword: string;
  language: "en" | "zh";
  archetype: ArticleArchetype;
}> = [
  {
    titleHint: "How to Evaluate a White-Label GEO Workflow for Agency Clients",
    keyword: "white label GEO agency software 2026 open source AI SEO retainers",
    language: "en",
    archetype: "howto_playbook",
  },
  {
    titleHint: "How to Verify AI Crawler Access: GPTBot, PerplexityBot & ClaudeBot",
    keyword: "free AI crawler audit tool GPTBot PerplexityBot llms.txt checker 2026",
    language: "en",
    archetype: "comparison_matrix",
  },
  {
    titleHint: "How to Measure B2B SaaS Mentions in AI Search Results",
    keyword: "get B2B SaaS cited by ChatGPT Search Perplexity GEO guide 2026",
    language: "en",
    archetype: "howto_playbook",
  },
  {
    titleHint: "Self-Hosted GEO Stack vs Enterprise AI Visibility Tools: Total Cost of Ownership (2026)",
    keyword: "self hosted GEO tool Profound Scrunch AI alternative pricing 2026",
    language: "en",
    archetype: "comparison_matrix",
  },
  {
    titleHint: "Official API Content Syndication for GEO: DEV.to vs GitHub Pages vs Bluesky vs WordPress",
    keyword: "canonical content syndication API GEO AI search authority 2026",
    language: "en",
    archetype: "category_guide",
  },
  {
    titleHint: "代运营机构如何核验白标 GEO 客户报告的证据？",
    keyword: "白标 GEO 代运营 开源平台 客户报告 DeepSeek 豆包",
    language: "zh",
    archetype: "howto_playbook",
  },
];

export function seedOfficialAutopilotQueue(adminUserId: string, baseUrl: string): {
  addedCount: number;
  topics: GrowthTopic[];
} {
  const db = getDb();
  // Queue seeding must never call the legacy published marketing-article pack.
  db.exec("SAVEPOINT autopilot_seed");
  try {
    const brand = listBrandsByUser(adminUserId).find((item) => item.name === "WorkAgent GEO") ||
      createBrand(adminUserId, {
        name: "WorkAgent GEO", companyName: "WorkAgent GEO Open-Source Project",
        productName: "WorkAgent GEO", category: "Content editing and API publishing",
        oneLiner: "An MIT-licensed workspace for content editing and configured API publishing.",
        targetAudience: "Content teams and agencies", coreAdvantages: [], proofPoints: [],
        pricingInfo: "Review configured checkout and service terms before quoting prices.",
        competitors: [], websiteUrl: baseUrl.replace(/\/$/, ""), forbiddenWords: [], regionFocus: "Both",
      });
    const existingTitles = new Set(db.prepare(
      "SELECT title_hint FROM growth_topics WHERE user_id = ?"
    ).all(adminUserId).map((row) => String(row.title_hint).toLowerCase()));
    let addedCount = 0;
    for (const spec of OFFICIAL_AUTOPILOT_TOPICS) {
      if (existingTitles.has(spec.titleHint.toLowerCase())) continue;
      addGrowthTopic({ userId: adminUserId, brandId: brand.id, ...spec, targetAccountIds: [] });
      addedCount += 1;
    }
    const topics = listGrowthTopics(adminUserId);
    db.exec("RELEASE SAVEPOINT autopilot_seed");
    return { addedCount, topics };
  } catch (error) {
    db.exec("ROLLBACK TO SAVEPOINT autopilot_seed");
    db.exec("RELEASE SAVEPOINT autopilot_seed");
    throw error;
  }
}

// Removing this marker is an explicit editorial acknowledgement, separate from
// the mechanical GEO score. Scores do not establish factual accuracy or citations.
export const AUTOPILOT_REVIEW_MARKER = "<!-- autopilot-review-required -->";

function buildEditorialDraft(topic: GrowthTopic, brandName: string) {
  const zh = topic.language === "zh";
  const capsule = zh
    ? `选题：${topic.titleHint}。本文为待核验编辑草稿，涉及 ${brandName} 与 ${topic.keyword} 的结论需由编辑补充证据。`
    : `Research topic: ${topic.titleHint}. This editorial draft needs verified evidence before drawing conclusions about ${brandName} and ${topic.keyword}.`;
  const markdown = zh
    ? `${AUTOPILOT_REVIEW_MARKER}

> 编辑审核：请完成以下核验、替换占位内容并移除此审核标记，再通过编辑器发布。

## 研究问题
${topic.titleHint}

目标关键词：${topic.keyword}

## 可核验事实与来源
- 补充原始来源 URL、观察日期、测试方法及适用范围。
- 定价、竞品能力、客户成果与平台规则必须逐项核验，不得凭空填写。

## 方法与观察
补充本选题独有的实测步骤、样本及结果，避免重复的推广模板。

## 局限与适用范围
技术可抓取性与内容评分不代表收录、排名或 AI 引用保证。

## 编辑发布检查
核对事实与来源；检查原创性、授权及目标渠道规则；确认本篇有独立价值。`
    : `${AUTOPILOT_REVIEW_MARKER}

> Editorial review: verify the evidence, replace the research prompts, and remove this marker before publishing through the editor.

## Research question
${topic.titleHint}

Target keyword: ${topic.keyword}

## Facts and primary sources
- Add primary-source URLs, observation dates, test methods, and scope.
- Verify pricing, competitor capabilities, customer outcomes, and platform rules individually.

## Method and observations
Add topic-specific steps, samples, and findings. Replace repeated promotional copy with original evidence.

## Limitations and applicability
Crawler access and content scores do not guarantee indexing, rankings, or AI citations.

## Editorial publication check
Verify facts and sources, originality, permissions, channel rules, and the independent value of this article.`;
  return { capsule, markdown, faqs: [] as Array<{ question: string; answer: string }> };
}

export async function runNextAutopilotJob(params: {
  baseUrl: string;
  userId?: string;
  skipExternalBlast?: boolean;
}): Promise<
  | {
      ok: true;
      ran: boolean;
      topic?: GrowthTopic;
      articleSlug?: string;
      geoScore?: number;
      publishedUrls?: string[];
      message: string;
    }
  | { ok: false; error: string }
> {
  const db = getDb();
  const configuredOwner = process.env.ADMIN_EMAIL?.trim()
    ? findUserByEmail(process.env.ADMIN_EMAIL.trim()) : null;
  const targetUserId = params.userId || (
    configuredOwner?.role === "admin" && configuredOwner.email !== "demo@geopulse.ai"
      ? configuredOwner.id : undefined
  );
  if (!targetUserId) {
    return { ok: false, error: "未找到管理员账号以执行 Autopilot" };
  }

  // Claim in one SQLite write. A concurrent worker cannot select the same topic.
  // Reviewed drafts are eligible only after an editor removes the review marker
  // and explicitly publishes the existing article through the normal editor.
  const nextRow = db.prepare(`
    UPDATE growth_topics SET status = 'processing', error_msg = ''
    WHERE id = (
      SELECT t.id FROM growth_topics t
      WHERE t.user_id = ? AND (
        t.status = 'queued' OR (
          t.status = 'review_pending' AND EXISTS (
            SELECT 1 FROM articles a WHERE a.id = t.article_id
              AND a.user_id = t.user_id AND a.brand_id = t.brand_id
              AND a.status = 'published' AND instr(a.markdown_content, ?) = 0
          )
        )
      )
      ORDER BY CASE WHEN t.status = 'review_pending' THEN 0 ELSE 1 END,
        t.created_at ASC, t.id ASC LIMIT 1
    ) AND status IN ('queued', 'review_pending')
    RETURNING *
  `).get(targetUserId, AUTOPILOT_REVIEW_MARKER);

  if (!nextRow) {
    return { ok: true, ran: false, message: "没有可执行选题；待审核草稿须经编辑核验后发布" };
  }

  const topic = mapTopic(nextRow);
  let articleId = topic.articleId;
  const publishedUrls: string[] = [...topic.publishedUrls];
  const customerNote = `GEO Autopilot scheduled syndication (${topic.id})`;
  try {
    const brand = getBrandById(topic.brandId);
    if (!brand || brand.userId !== targetUserId) throw new Error("关联品牌不存在或无权访问");
    const cleanBase = params.baseUrl.replace(/\/$/, "");
    let article = articleId ? getArticleById(articleId) : null;

    if (!articleId) {
      const verified = buildVerifiedAutopilotContent(topic, cleanBase);
      const engines = ["doubao", "deepseek", "chatgpt", "perplexity", "gemini"] as const;
      const weights = blendEngineWeights([...engines]);
      const draft = verified || buildEditorialDraft(topic, brand.name);
      const { capsule, faqs } = draft;
      const markdown = verified ? `<!-- autopilot-template:${verified.key} -->\n${verified.markdown}` : draft.markdown;
      const title = verified?.title || topic.titleHint;
      const slug = `${makeCleanSlug(title)}-${brand.id.slice(-6)}`;
      const summary = capsule.slice(0, 175);
      const jsonLd = buildGeoJsonLd({
        title, slug, summary, directAnswerCapsule: capsule,
        targetKeyword: topic.keyword, faqs, publishedAt: new Date().toISOString(),
        brand, baseUrl: cleanBase,
      });
      const audit = auditGeoContent({
        title, slug, summary, targetKeyword: topic.keyword,
        directAnswerCapsule: capsule, markdownContent: markdown, faqs, jsonLd, brand, weights,
      });
      db.exec("SAVEPOINT autopilot_draft");
      try {
        if (verified) {
          // First write obtains the SQLite writer lock before article creation.
          // The unique key survives topic deletion and prevents repeated template publication.
          const reservation = db.prepare("INSERT OR IGNORE INTO autopilot_template_publications(user_id,template_key,article_id) VALUES(?,?,'')").run(targetUserId, verified.key);
          if (!reservation.changes) {
            const prior = db.prepare("SELECT article_id FROM autopilot_template_publications WHERE user_id=? AND template_key=?").get(targetUserId,verified.key);
            const existing = prior ? getArticleById(String(prior.article_id)) : null;
            if (!existing) throw new Error("该教程的历史发布记录需要核查；未重复创建内容");
            const urls = existing.status === "published" ? [`${cleanBase}/p/${existing.slug}`] : [];
            db.prepare("UPDATE growth_topics SET status=?, article_id=?, published_urls_json=?, error_msg=?, executed_at=? WHERE id=?").run(existing.status === "published" ? "published" : "review_pending",existing.id,JSON.stringify(urls),"已复用同主题教程；本次未重复发布或外部分发",new Date().toISOString(),topic.id);
            db.exec("RELEASE SAVEPOINT autopilot_draft");
            return {ok:true,ran:true,topic:mapTopic(db.prepare("SELECT * FROM growth_topics WHERE id=?").get(topic.id)!),articleSlug:existing.slug,publishedUrls:urls,message:"该主题已有教程，已复用现有内容；本次未重复发文或推送渠道"};
          }
        }
        article = createArticle(targetUserId, {
          brandId: brand.id, title, slug, summary,
          archetype: topic.archetype, targetEngines: [...engines], customWeights: weights,
          targetChannel: "geo_hub", targetKeyword: topic.keyword,
          directAnswerCapsule: capsule, markdownContent: markdown, faqs,
          comparisonTable: null, jsonLd, geoScore: audit.overallScore,
          engineScores: audit.engineScores, dimensionScores: audit.dimensionScores,
          status: verified ? "published" : "draft", generationMode: "builtin",
          publishedAt: verified ? new Date().toISOString() : null,
        });
        articleId = article.id;
        if (verified) db.prepare("UPDATE autopilot_template_publications SET article_id=? WHERE user_id=? AND template_key=?").run(article.id,targetUserId,verified.key);
        db.prepare(`UPDATE growth_topics SET status = ?, article_id = ?,
          error_msg = ?, executed_at = ? WHERE id = ? AND status = 'processing'`).run(
          verified ? "processing" : "review_pending", article.id,
          verified ? "" : "选题超出有来源的教程范围；请补充事实、来源和原创观察后在编辑器发布",
          new Date().toISOString(), topic.id,
        );
        db.exec("RELEASE SAVEPOINT autopilot_draft");
      } catch (error) {
        db.exec("ROLLBACK TO SAVEPOINT autopilot_draft");
        db.exec("RELEASE SAVEPOINT autopilot_draft");
        articleId = "";
        throw error;
      }
      if (!verified) return {
        ok: true, ran: true,
        topic: mapTopic(db.prepare("SELECT * FROM growth_topics WHERE id = ?").get(topic.id)!),
        articleSlug: article!.slug, geoScore: article!.geoScore, publishedUrls: [],
        message: `已创建《${article!.title}》待核验草稿；选题超出有来源教程范围，尚未发布`,
      };
    }

    if (!article || article.userId !== targetUserId || article.brandId !== topic.brandId ||
        article.status !== "published" || article.markdownContent.includes(AUTOPILOT_REVIEW_MARKER)) {
      throw new Error("关联文章尚未完成编辑审核并发布");
    }
    const primaryUrl = `${cleanBase}/p/${article.slug}`;
    if (!publishedUrls.includes(primaryUrl)) publishedUrls.push(primaryUrl);
    // Persist the local publication before any external side effect.
    db.prepare("UPDATE growth_topics SET published_urls_json = ? WHERE id = ?").run(
      JSON.stringify(publishedUrls), topic.id,
    );

    if (!params.skipExternalBlast) {
      const autoAccounts = listPlatformAccounts(false).filter((a) => a.deliveryMode === "auto_api");
      let targetIds: string[];
      if (topic.targetAccountIds.length > 0) {
        targetIds = [...new Set(topic.targetAccountIds)];
      } else {
        const candidates = autoAccounts.filter(
          (a) => a.platformType !== "geo_network" && a.platformType !== "qiita"
        );
        targetIds = selectAntiBanPacedAccounts(candidates, topic.language).eligible.map((a) => a.id);
      }
      const accounts: PlatformAccountWithSecret[] = [];
      const wechatSafe = topic.language === "zh" && isArticleSuitableForWechat(article.title, article.markdownContent);
      for (const id of targetIds) {
        const account = getPlatformAccountWithSecret(id);
        if (!account || !account.enabled || account.deliveryMode !== "auto_api") {
          throw new Error(`目标渠道不可用：${id}`);
        }
        // Automatically skip Chinese-only channels for English / non-Chinese articles
        if (!wechatSafe && (account.platformType === "wechat_official" || account.platformType === "cnblogs")) {
          continue;
        }
        accounts.push(account);
      }
      if (accounts.length > 0) {
        const blast = await submitGlobalBlastOrder({
          userId: targetUserId,
          article,
          accounts,
          customerNote,
          baseUrl: cleanBase,
          adminFreeOps: true,
        });
        if (!blast.ok) throw new Error(`外部分发失败：${blast.error}`);
        const failures: string[] = [];
        for (const result of blast.results) {
          if (result.status === "published" && result.publishedUrl) {
            if (!publishedUrls.includes(result.publishedUrl)) publishedUrls.push(result.publishedUrl);
          } else failures.push(result.platformName);
        }
        if (blast.results.length !== accounts.length || failures.length > 0) {
          throw new Error(`外部分发未全部完成：${failures.join("、") || "缺少渠道结果"}；请核对渠道订单，勿重复推送已成功入口`);
        }
      }
    }

    createPublishLog(targetUserId, {
      articleId: article.id, channelType: "geo_hub", channelName: "GEO Autopilot 有来源内容分发",
      status: "success", httpStatus: 200, externalUrl: primaryUrl,
      message: "已记录通过来源教程检查或编辑核验的文章及本次分发结果",
    });
    db.prepare(`UPDATE growth_topics SET status = 'published', article_id = ?,
      published_urls_json = ?, error_msg = '', executed_at = ? WHERE id = ? AND status = 'processing'`).run(
      article.id, JSON.stringify(publishedUrls), new Date().toISOString(), topic.id,
    );
    if (!params.skipExternalBlast) {
      // Best-effort IndexNow notification for Bing / ChatGPT Search & partner indexes
      void submitUrlsToIndexNow({
        baseUrl: cleanBase,
        urls: [primaryUrl, `${cleanBase}/hub`, `${cleanBase}/llms.txt`],
      }).catch(() => undefined);
    }
    return {
      ok: true, ran: true,
      topic: mapTopic(db.prepare("SELECT * FROM growth_topics WHERE id = ?").get(topic.id)!),
      articleSlug: article.slug, geoScore: article.geoScore, publishedUrls,
      message: `已完成《${article.title}》本次配置渠道的分发记录，共 ${publishedUrls.length} 个公开入口`,
    };
  } catch (error) {
    // Preserve confirmed external URLs even if a publisher throws after a partial
    // side effect. Failed topics require manual reconciliation, never auto-retry.
    if (articleId) {
      const delivered = db.prepare(`SELECT published_url FROM distribution_orders
        WHERE user_id = ? AND article_id = ? AND customer_note = ? AND status = 'published'`).all(
        targetUserId, articleId, customerNote,
      );
      for (const row of delivered) {
        const url = String(row.published_url || "");
        if (url && !publishedUrls.includes(url)) publishedUrls.push(url);
      }
    }
    const message = error instanceof Error ? error.message : "Autopilot 执行失败";
    db.prepare(`UPDATE growth_topics SET status = 'failed', article_id = ?,
      published_urls_json = ?, error_msg = ?, executed_at = ? WHERE id = ?`).run(
      articleId, JSON.stringify(publishedUrls), message, new Date().toISOString(), topic.id,
    );
    return { ok: false, error: message };
  }
}

export function selectAntiBanPacedAccounts<
  T extends { id: string; platformType: string; name: string },
>(
  candidates: T[],
  articleLanguage: "zh" | "en",
  nowDate = new Date()
): { eligible: T[]; skipped: Array<{ name: string; platformType: string; reason: string }> } {
  const db = getDb();
  const utcDayPrefix = nowDate.toISOString().slice(0, 10);
  const utcHour = nowDate.getUTCHours();
  const eligible: T[] = [];
  const skipped: Array<{ name: string; platformType: string; reason: string }> = [];

  for (const acc of candidates) {
    const todayRow = db
      .prepare(
        "SELECT COUNT(*) AS cnt FROM distribution_orders WHERE platform_account_id = ? AND status = 'published' AND substr(created_at, 1, 10) = ?"
      )
      .get(acc.id, utcDayPrefix) as { cnt?: number } | undefined;
    const lastRow = db
      .prepare(
        "SELECT created_at FROM distribution_orders WHERE platform_account_id = ? AND status = 'published' ORDER BY created_at DESC LIMIT 1"
      )
      .get(acc.id) as { created_at?: string } | undefined;

    const publishedTodayCount = Number(todayRow?.cnt || 0);
    const hoursSinceLastPublish = lastRow?.created_at
      ? Math.max(0, (nowDate.getTime() - Date.parse(lastRow.created_at)) / 3600_000)
      : null;

    const decision = evaluateChannelPacing({
      platformType: acc.platformType,
      articleLanguage,
      publishedTodayCount,
      hoursSinceLastPublish:
        hoursSinceLastPublish !== null && Number.isFinite(hoursSinceLastPublish)
          ? hoursSinceLastPublish
          : null,
      utcHour,
    });

    if (decision.eligible) {
      eligible.push(acc);
    } else {
      skipped.push({ name: acc.name, platformType: acc.platformType, reason: decision.reason });
    }
  }

  return { eligible, skipped };
}

export interface BenchmarkSpotlightSpec {
  slug: string;
  language: "en" | "zh";
  leaderDomain: string;
  challengerDomain: string;
  sectorLabel: string;
  title: string;
  keyword: string;
  /** Real high-intent buyer AI queries in this SEO->GEO vertical (prevents cookie-cutter boilerplate) */
  buyerQueries?: string[];
  /** Sector-specific GEO monetization & remediation insight */
  industryTakeaway?: string;
}

/**
 * Own-site editorial velocity cap to prevent Google Scaled Content Abuse / Link-Farm flags.
 * Even when Linux cron triggers every hour (0 * * * *), the spotlight publisher enforces
 * at most 6 deep data-backed reports per 24h spaced >= 3 hours apart.
 */
export const AUTOPILOT_SAFE_LIMITS = {
  maxSpotlightsPer24h: 6,
  minIntervalMinutes: 180,
};

export function checkAutopilotVelocityGuard(params?: {
  nowMs?: number;
  maxPer24h?: number;
  minIntervalMinutes?: number;
}): { allowed: true } | { allowed: false; reason: string } {
  const nowMs = params?.nowMs ?? Date.now();
  const maxPer24h = params?.maxPer24h ?? AUTOPILOT_SAFE_LIMITS.maxSpotlightsPer24h;
  const minIntervalMinutes = params?.minIntervalMinutes ?? AUTOPILOT_SAFE_LIMITS.minIntervalMinutes;
  const since24h = new Date(nowMs - 24 * 60 * 60 * 1000).toISOString();

  const recent = getDb()
    .prepare(
      `SELECT created_at FROM articles
       WHERE status = 'published' AND archetype = 'case_benchmark' AND created_at >= ?
       ORDER BY created_at DESC`
    )
    .all(since24h) as Array<{ created_at: string }>;

  if (recent.length >= maxPer24h) {
    return {
      allowed: false,
      reason: `防外链农场与防刷屏节流：近 24 小时已自动发布 ${recent.length} 篇行业实测（安全上限 ${maxPer24h} 篇/天），本小时自动静默跳过。`,
    };
  }

  if (recent.length > 0 && minIntervalMinutes > 0) {
    const lastMs = Date.parse(recent[0].created_at);
    if (Number.isFinite(lastMs)) {
      const elapsedMin = (nowMs - lastMs) / 60_000;
      if (elapsedMin < minIntervalMinutes) {
        const waitMin = Math.max(1, Math.ceil(minIntervalMinutes - elapsedMin));
        return {
          allowed: false,
          reason: `防风控自然节流：距上一篇自动实测仅 ${Math.floor(elapsedMin)} 分钟（最小间隔 ${minIntervalMinutes} 分钟，还需 ${waitMin} 分钟），本小时自动跳过以保持自然编辑节奏。`,
        };
      }
    }
  }

  return { allowed: true };
}

export const ZERO_TOKEN_BENCHMARK_SPOTLIGHTS: BenchmarkSpotlightSpec[] = [
  {
    slug: "ai-crawler-benchmark-zapier-vs-lemonsqueezy-2026",
    language: "en",
    leaderDomain: "zapier.com",
    challengerDomain: "lemonsqueezy.com",
    sectorLabel: "Growth & Payments SaaS",
    title: "Zapier (100/100) vs Lemon Squeezy (61/100): What Live AI Crawler Audits Show About SaaS /llms.txt & JSON-LD",
    keyword: "zapier vs lemon squeezy ai crawler llms.txt benchmark 2026",
  },
  {
    slug: "cn-ai-audit-siliconflow-vs-deepseek-llms-txt-2026",
    language: "zh",
    leaderDomain: "siliconflow.cn",
    challengerDomain: "deepseek.com",
    sectorLabel: "国产与开源 AI 大模型平台",
    title: "硅基流动（94 分）vs DeepSeek（58 分）：国产 AI 官网 /llms.txt 与 JSON-LD 实测差距拆解",
    keyword: "硅基流动 DeepSeek 官网 AI 收录分 llms.txt 实测 2026",
  },
  {
    slug: "ai-crawler-benchmark-flyio-vs-canva-2026",
    language: "en",
    leaderDomain: "fly.io",
    challengerDomain: "canva.com",
    sectorLabel: "Cloud & Design Platforms",
    title: "Fly.io (100/100) vs Canva (24/100): How Blocking GPTBot & Skipping /llms.txt Changes AI Search Readiness",
    keyword: "fly.io vs canva gptbot claudebot robots.txt benchmark 2026",
  },
  {
    slug: "cn-ai-audit-dify-vs-coze-ssr-llms-txt-2026",
    language: "zh",
    leaderDomain: "dify.ai",
    challengerDomain: "coze.cn",
    sectorLabel: "AI 智能体与应用开发平台",
    title: "Dify（83 分）vs 扣子 Coze（44 分）：为什么纯前端渲染官网容易被 AI 搜索引擎漏抓？",
    keyword: "Dify 扣子 Coze 官网 AI 收录 SSR llms.txt 实测 2026",
  },
  {
    slug: "ai-crawler-benchmark-mistral-vs-openai-2026",
    language: "en",
    leaderDomain: "mistral.ai",
    challengerDomain: "openai.com",
    sectorLabel: "Foundation AI Labs",
    title: "Mistral AI (94/100) vs OpenAI (61/100): Technical AI Search Readiness Audit of Root Domains (2026)",
    keyword: "mistral vs openai llms.txt json-ld ai crawler audit 2026",
  },
  {
    slug: "cn-saas-audit-mailchimp-vs-intercom-llms-txt-2026",
    language: "zh",
    leaderDomain: "mailchimp.com",
    challengerDomain: "intercom.com",
    sectorLabel: "跨境营销与自动化 SaaS",
    title: "Mailchimp（94 分）vs Intercom（60 分）：出海 SaaS 官网配齐 JSON-LD 到底差多少分？",
    keyword: "出海 SaaS Mailchimp Intercom GEO JSON-LD 实测 2026",
  },
  {
    slug: "ai-crawler-benchmark-supabase-vs-figma-2026",
    language: "en",
    leaderDomain: "supabase.com",
    challengerDomain: "figma.com",
    sectorLabel: "Developer & Design SaaS",
    title: "Supabase (100/100) vs Figma (48/100): Live robots.txt, /llms.txt & Schema.org Readiness Comparison",
    keyword: "supabase vs figma ai crawler audit robots.txt 2026",
  },
  {
    slug: "cn-cloud-audit-railway-vs-miro-llms-txt-2026",
    language: "zh",
    leaderDomain: "railway.com",
    challengerDomain: "miro.com",
    sectorLabel: "云原生与在线协作工具",
    title: "Railway（94 分）vs Miro（58 分）：2026 云原生与协作 SaaS 官网 AI 可见度技术底座对比",
    keyword: "Railway Miro 官网 GEO 收录 llms.txt 对比 2026",
  },
  {
    slug: "ai-crawler-benchmark-klaviyo-vs-paddle-2026",
    language: "en",
    leaderDomain: "klaviyo.com",
    challengerDomain: "paddle.com",
    sectorLabel: "E-Commerce & Billing Infrastructure",
    title: "Klaviyo (91/100) vs Paddle (61/100): Why E-Commerce SaaS Leads /llms.txt Adoption in 2026",
    keyword: "klaviyo vs paddle ecommerce saas llms.txt geo benchmark 2026",
  },
  {
    slug: "cn-ai-audit-cohere-vs-zhipuai-llms-txt-2026",
    language: "zh",
    leaderDomain: "cohere.com",
    challengerDomain: "zhipuai.cn",
    sectorLabel: "企业级大模型平台",
    title: "Cohere（91 分）vs 智谱 GLM（57 分）：企业级 AI 官网补齐 /llms.txt 与结构化标签实测",
    keyword: "Cohere 智谱 GLM 官网 GEO llms.txt 实测 2026",
  },
  {
    slug: "ai-crawler-benchmark-make-vs-airtable-2026",
    language: "en",
    leaderDomain: "make.com",
    challengerDomain: "airtable.com",
    sectorLabel: "Workflow Automation SaaS",
    title: "Make (94/100) vs Airtable (61/100): Technical Checklist for Getting Automation SaaS Cited by AI",
    keyword: "make vs airtable ai search readiness llms.txt checklist 2026",
  },
  {
    slug: "cn-cloud-audit-render-vs-datadog-llms-txt-2026",
    language: "zh",
    leaderDomain: "render.com",
    challengerDomain: "datadoghq.com",
    sectorLabel: "云基础设施与可观测性",
    title: "Render（92 分）vs Datadog（69 分）：为什么有 /llms.txt 却少了 JSON-LD 依然丢 20 多分？",
    keyword: "Render Datadog 官网 JSON-LD llms.txt AI 收录 2026",
  },
  {
    slug: "cn-hardware-audit-anker-vs-dji-llms-txt-2026",
    language: "zh",
    leaderDomain: "anker.com",
    challengerDomain: "dji.com",
    sectorLabel: "出海消费硬件与智能设备",
    title: "安克创新（95 分）vs 大疆（61 分）：2026 出海硬件龙头官网 AI 搜索就绪度深度拆解",
    keyword: "安克创新 大疆 官网 GEO llms.txt 实测对比 2026",
  },
  {
    slug: "cn-ev-audit-siemens-vs-tesla-byd-2026",
    language: "zh",
    leaderDomain: "siemens.com",
    challengerDomain: "tesla.com",
    sectorLabel: "新能源车与工业智能制造",
    title: "西门子（89 分）vs 特斯拉（40 分）与比亚迪（53 分）：制造业官网如何被 AI 优先推荐？",
    keyword: "西门子 特斯拉 比亚迪 制造业官网 GEO 实测 2026",
  },
  {
    slug: "cn-cultural-audit-popmart-vs-lego-moma-2026",
    language: "zh",
    leaderDomain: "popmart.com",
    challengerDomain: "lego.com",
    sectorLabel: "文创潮玩与博物馆 IP",
    title: "泡泡玛特（49 分）vs 乐高（34 分）与 MoMA（26 分）：文创潮玩官网的 AI 收录盲区与 3 步修复",
    keyword: "泡泡玛特 乐高 文创潮玩官网 GEO AI 收录 2026",
  },
  {
    slug: "cn-edtech-audit-coursera-vs-duolingo-mayo-2026",
    language: "zh",
    leaderDomain: "coursera.org",
    challengerDomain: "duolingo.com",
    sectorLabel: "国际教育、医疗与专业咨询",
    title: "Coursera（76 分）vs 多邻国（36 分）与梅奥诊所（40 分）：知识服务型官网 GEO 实测启示",
    keyword: "Coursera 多邻国 教育医疗官网 GEO llms.txt 2026",
  },
  {
    slug: "ai-crawler-benchmark-anker-vs-patagonia-2026",
    language: "en",
    leaderDomain: "anker.com",
    challengerDomain: "patagonia.com",
    sectorLabel: "Global Consumer Hardware & DTC",
    title: "Anker (95/100) vs Patagonia (40/100): What DTC Brands Can Copy to Win AI Search in 2026",
    keyword: "anker vs patagonia dtc ecommerce llms.txt ai search 2026",
  },
  {
    slug: "ai-crawler-benchmark-siemens-vs-tesla-2026",
    language: "en",
    leaderDomain: "siemens.com",
    challengerDomain: "tesla.com",
    sectorLabel: "EV & Industrial Manufacturing",
    title: "Siemens (89/100) vs Tesla (40/100): 2026 Industrial & EV AI Search Readiness Audit",
    keyword: "siemens vs tesla ai crawler readiness llms.txt benchmark 2026",
  },
  {
    slug: "cn-geo-platforms-otterly-vs-profound-audit-2026",
    language: "zh",
    leaderDomain: "otterly.ai",
    challengerDomain: "tryprofound.com",
    sectorLabel: "全球 GEO 与 AI 搜索监测平台",
    title: "卖 GEO 的公司自己考几分？Otterly.AI（100 分）vs Profound（71 分）与全球 13 家平台实测",
    keyword: "GEO 平台测评 Otterly Profound Peec AI llms.txt 2026",
  },
  {
    slug: "cn-outbound-ecoflow-roborock-vs-dreame-temu-2026",
    language: "zh",
    leaderDomain: "ecoflow.com",
    challengerDomain: "dreametech.com",
    sectorLabel: "中国出海硬件与智能家居品牌",
    title: "正浩 EcoFlow（100 分）与石头（97 分）vs 追觅（68 分）：中国出海硬件为何抢先上线 AI Agent 购物指南？",
    keyword: "正浩 EcoFlow 石头科技 追觅 中国出海品牌 GEO llms.txt 2026",
  },
  {
    slug: "cn-outbound-ev-xpeng-vs-nio-oneplus-2026",
    language: "zh",
    leaderDomain: "xpeng.com",
    challengerDomain: "oneplus.com",
    sectorLabel: "中国智能车与消费电子出海",
    title: "小鹏汽车（94 分）vs 蔚来（76 分）与一加（40 分）：2026 出海科技官网 AI 搜索收录差距拆解",
    keyword: "小鹏汽车 蔚来 一加 出海官网 AI 搜索收录 GEO 2026",
  },
  {
    slug: "cn-outbound-ecommerce-shein-vs-temu-manus-2026",
    language: "zh",
    leaderDomain: "shein.com",
    challengerDomain: "temu.com",
    sectorLabel: "跨境电商与 AI 应用出海",
    title: "SHEIN（78 分）vs Temu（17 分）与 Manus（58 分）：为什么出海大厂官网会被 AI 爬虫读成空白？",
    keyword: "SHEIN Temu Manus 跨境电商官网 GEO AI 爬虫实测 2026",
  },
  {
    slug: "ai-crawler-benchmark-geo-platforms-otterly-vs-profound-2026",
    language: "en",
    leaderDomain: "otterly.ai",
    challengerDomain: "tryprofound.com",
    sectorLabel: "GEO & AI Search Visibility Platforms",
    title: "Do GEO Platforms Practice What They Preach? Otterly.AI (100) vs Profound (71) Live Audit",
    keyword: "profound vs otterly ai geo platform llms.txt audit 2026",
  },
  {
    slug: "ai-crawler-benchmark-replit-elevenlabs-vs-reddit-2026",
    language: "en",
    leaderDomain: "replit.com",
    challengerDomain: "reddit.com",
    sectorLabel: "Global Internet & AI Consumer Giants",
    title: "Replit (95/100) & ElevenLabs (94/100) vs Reddit (6/100): How Global Internet Giants Split on AI Crawlers",
    keyword: "replit elevenlabs reddit gptbot llms.txt ai crawler benchmark 2026",
  },
  {
    slug: "cn-crossborder-saas-airwallex-worldfirst-vs-shoplazza-pingpong-2026",
    language: "zh",
    leaderDomain: "airwallex.com",
    challengerDomain: "shoplazza.com",
    sectorLabel: "跨境电商 SaaS 与全球收款支付",
    title: "空中云汇（91 分）与万里汇（91 分）vs 店匠（58 分）与 PingPong（58 分）：跨境 SaaS 官网 AI 搜索就绪度拆解",
    keyword: "空中云汇 万里汇 店匠 PingPong 跨境支付 SaaS GEO 实测 2026",
  },
  {
    slug: "cn-beauty-tea-florasis-judydoll-vs-heytea-chagee-2026",
    language: "zh",
    leaderDomain: "florasis.com",
    challengerDomain: "heytea.com",
    sectorLabel: "国货美妆与新茶饮出海",
    title: "花西子（97 分）与橘朵（97 分）vs 喜茶（32 分）与霸王茶姬（29 分）：美妆出海为何狂甩茶饮 60 分？",
    keyword: "花西子 橘朵 喜茶 霸王茶姬 出海品牌 GEO llms.txt 2026",
  },
  {
    slug: "cn-enterprise-erp-kingdee-vs-yonyou-sap-dingtalk-2026",
    language: "zh",
    leaderDomain: "kingdee.com",
    challengerDomain: "yonyou.com",
    sectorLabel: "企业级 ERP / CRM 与协同办公",
    title: "金蝶（94 分 S 级）vs 用友（46 分）、SAP（47 分）与钉钉（32 分）：国产 ERP 官网已率先上线中文 /llms.txt",
    keyword: "金蝶 用友 SAP 钉钉 企业软件官网 GEO llms.txt 2026",
  },
  {
    slug: "ai-crawler-benchmark-crossborder-airwallex-vs-wise-payoneer-2026",
    language: "en",
    leaderDomain: "airwallex.com",
    challengerDomain: "wise.com",
    sectorLabel: "Cross-Border Payments & E-Commerce SaaS",
    title: "Airwallex (91/100) & WorldFirst (91/100) vs Wise (68/100): 2026 Cross-Border Fintech AI Search Audit",
    keyword: "airwallex vs wise payoneer llms.txt ai crawler benchmark 2026",
  },
  {
    slug: "ai-crawler-benchmark-enterprise-rippling-kingdee-vs-sap-workday-2026",
    language: "en",
    leaderDomain: "rippling.com",
    challengerDomain: "sap.com",
    sectorLabel: "Enterprise ERP, HR & CRM Software",
    title: "Rippling (94/100) & Kingdee (94/100) vs SAP (47/100) & Workday (53/100): Enterprise SaaS GEO Readiness 2026",
    keyword: "rippling salesforce sap workday llms.txt ai crawler audit 2026",
  },
  {
    slug: "cn-data-infra-pingcap-grafana-vs-databricks-2026",
    language: "zh",
    leaderDomain: "pingcap.com",
    challengerDomain: "databricks.com",
    sectorLabel: "数据仓库、向量数据库与 AI 数据底座",
    title: "PingCAP TiDB（100 分）与 Zilliz（94 分）vs Databricks（72 分）：为何数据底座 93% 已部署 /llms.txt？",
    keyword: "PingCAP TiDB Zilliz ClickHouse Databricks GEO llms.txt 2026",
  },
  {
    slug: "cn-cybersecurity-snyk-paloalto-vs-vanta-1password-2026",
    language: "zh",
    leaderDomain: "snyk.io",
    challengerDomain: "vanta.com",
    sectorLabel: "网络安全、零信任与合规 SaaS",
    title: "Snyk（86 分）与 Palo Alto（82 分）vs Vanta（61 分）：高客单网络安全 B2B 如何靠 GEO 抢占选型推荐？",
    keyword: "Snyk Palo Alto Wiz CrowdStrike Vanta 网络安全 GEO 实测 2026",
  },
  {
    slug: "cn-fintech-brex-ibkr-vs-docusign-moomoo-2026",
    language: "zh",
    leaderDomain: "brex.com",
    challengerDomain: "moomoo.com",
    sectorLabel: "B2B 金融、海外券商与财税合规",
    title: "Brex（95 分）与盈透证券（94 分）vs DocuSign（73 分）与富途 Moomoo（58 分）：金融科技 GEO 实测榜",
    keyword: "Brex 盈透证券 Adyen Plaid 富途 Moomoo 金融科技 GEO 2026",
  },
  {
    slug: "cn-medtech-veeva-vs-mindray-garmin-philips-2026",
    language: "zh",
    leaderDomain: "veeva.com",
    challengerDomain: "garmin.com",
    sectorLabel: "医疗器械、智能健康与生命科学",
    title: "Veeva（91 分）vs 迈瑞医疗（76 分）、飞利浦（53 分）与佳明（47 分）：医疗健康为何是最大 GEO 蓝海？",
    keyword: "Veeva 迈瑞医疗 Oura 飞利浦 佳明 医疗器械 GEO llms.txt 2026",
  },
  {
    slug: "ai-crawler-benchmark-data-infra-grafana-pingcap-vs-databricks-2026",
    language: "en",
    leaderDomain: "grafana.com",
    challengerDomain: "databricks.com",
    sectorLabel: "Data Warehouses & AI Data Infrastructure",
    title: "Why 93% of Data & AI Infra Leaders Ship /llms.txt: Grafana (100) & PingCAP (100) vs Databricks (72)",
    keyword: "grafana pingcap clickhouse pinecone databricks llms.txt 2026",
  },
  {
    slug: "ai-crawler-benchmark-medtech-veeva-vs-oura-garmin-philips-2026",
    language: "en",
    leaderDomain: "veeva.com",
    challengerDomain: "garmin.com",
    sectorLabel: "MedTech, Health Wearables & Life Sciences",
    title: "MedTech's 10% /llms.txt Gap: Veeva (91/100) vs Oura (76), Philips (53) & Garmin (47)",
    keyword: "veeva oura dexcom philips garmin medtech geo llms.txt 2026",
  },
  // --- v8.14.0 High-WTP SEO->GEO Verticals & 2026 Industry Hotspots (12 new real-data spotlights) ---
  {
    slug: "cn-seo-agency-loudface-vs-siege-media-geo-transition-2026",
    language: "zh",
    leaderDomain: "loudface.co",
    challengerDomain: "siegemedia.com",
    sectorLabel: "传统 SEO / 内容代运营机构转型 GEO",
    title: "传统 SEO 机构都在抢跑 GEO？LoudFace（100 分）vs Siege Media（76 分）官网实测",
    keyword: "SEO 机构转型 GEO 代运营白标工具 官网 AI 收录 2026",
    buyerQueries: [
      "国内靠谱的 GEO 代运营公司怎么选？",
      "SEO 机构如何把现有客户平滑升级成 GEO 按月托管服务？",
    ],
    industryTakeaway:
      "传统 SEO 代理商是最先感受到客户流失并主动为白标 GEO 工具付费的群体；把「免费体检 + 结构化改造 + 爬虫实证报告」打包成月度服务，单客续费率远高于纯发外链。",
  },
  {
    slug: "ai-crawler-benchmark-seo-agencies-loudface-vs-siegemedia-2026",
    language: "en",
    leaderDomain: "loudface.co",
    challengerDomain: "siegemedia.com",
    sectorLabel: "SEO & Content Marketing Agencies Moving to GEO",
    title: "How Top SEO Agencies Adapt to GEO: LoudFace (100/100) vs Siege Media (76/100) Live Audit",
    keyword: "seo agency geo white label audit loudface siege media 2026",
    buyerQueries: [
      "Which B2B SEO agencies offer ChatGPT & Perplexity GEO retainers?",
      "How do agencies audit and prove AI crawler indexing for clients?",
    ],
    industryTakeaway:
      "Agencies transitioning from traditional link-building to GEO win high-margin retainers by pairing live crawler audits with verifiable /llms.txt and Schema.org deliverables rather than bulk link farms.",
  },
  {
    slug: "cn-seo-giants-semrush-cal-vs-shopify-webflow-2026",
    language: "zh",
    leaderDomain: "semrush.com",
    challengerDomain: "webflow.com",
    sectorLabel: "传统 SEO 软件与独立站建站平台",
    title: "SEO 巨头如何布局 AI 搜索？Semrush（94 分）vs Shopify（78 分）与 Webflow（76 分）实测",
    keyword: "Semrush Shopify Webflow 独立站 SEO 转 GEO 实测 2026",
    buyerQueries: [
      "独立站做了 3 年传统 SEO，怎么升级才能让 ChatGPT Search 和 Perplexity 推荐？",
      "Shopify 和 Webflow 官网怎么无痛添加 /llms.txt 与 FAQ 结构化数据？",
    ],
    industryTakeaway:
      "过去重仓 Google/百度 SEO 的独立站与建站工具团队，只需在现有内容资产之上补齐 /llms.txt 导航与无 JS 依赖的 JSON-LD，就能以极低改造成本拿下 AI 搜索新增流量。",
  },
  {
    slug: "cn-hotspot-ai-coding-cursor-heygen-vs-bolt-github-2026",
    language: "zh",
    leaderDomain: "heygen.com",
    challengerDomain: "bolt.new",
    sectorLabel: "2026 热点赛道：AI 编程与 AI 视频出海工具",
    title: "2026 最火 AI 应用流量战：HeyGen（100 分）与 Cursor（94 分）vs Bolt.new（76 分）实测",
    keyword: "HeyGen Cursor Bolt.new AI 工具出海 GEO 搜索流量 2026",
    buyerQueries: [
      "2026 年做 AI 编程工具和 AI 视频生成，哪家适合中小团队出海使用？",
      "新上线的 AI SaaS 产品如何快速被 Perplexity 和 DeepSeek 识别并推荐？",
    ],
    industryTakeaway:
      "AI 工具赛道竞争最卷但用户付费最快；HeyGen 与 Cursor 均在根目录完整开放 AI 搜索爬虫并输出清晰的产品事实与定价页，确保新品发布 48 小时内进入主流大模型回答。",
  },
  {
    slug: "ai-crawler-benchmark-hotspot-cursor-mintlify-vs-bolt-2026",
    language: "en",
    leaderDomain: "mintlify.com",
    challengerDomain: "bolt.new",
    sectorLabel: "2026 Hotspot: AI Coding Agents & Developer Docs",
    title: "2026 AI DevTools Visibility: Mintlify (100) & Cursor (94) vs Bolt.new (76) & GitHub (71)",
    keyword: "cursor mintlify bolt.new ai coding agent llms.txt geo 2026",
    buyerQueries: [
      "Best AI coding IDE and documentation stack for engineering teams in 2026?",
      "Why do Mintlify-powered docs get cited more frequently by ChatGPT Search?",
    ],
    industryTakeaway:
      "Developer tools capture organic trials directly inside ChatGPT and Claude coding sessions — publishing machine-readable /llms.txt docs and clean SSR pricing tables converts engineers with zero ad spend.",
  },
  {
    slug: "cn-industrial-b2b-siemens-vs-schneider-bambulab-2026",
    language: "zh",
    leaderDomain: "siemens.com",
    challengerDomain: "bambulab.com",
    sectorLabel: "高客单工业制造、自动化设备与 3D 打印出海",
    title: "工业制造与外贸 B2B 获客新拐点：西门子（89 分）vs 施耐德（50 分）与拓竹科技（26 分）",
    keyword: "工业制造 外贸工厂 B2B 设备官网 GEO 优化 DeepSeek 推荐 2026",
    buyerQueries: [
      "国内工业自动化设备和 3D 打印机源头厂家哪家技术稳定？",
      "外贸 B2B 工厂官网怎么做才能被海外买家在 ChatGPT 里搜到？",
    ],
    industryTakeaway:
      "工业制造与外贸设备是传统百度/Google 竞价单次点击 ¥50–¥200 的重资产赛道，但 80% 官网仍停留在图片型静态展示页；率先补齐技术参数表、型号 FAQ 与 /llms.txt 的工厂能低成本拦截高客单询盘。",
  },
  {
    slug: "cn-tax-hr-intuit-rippling-vs-ramp-2026",
    language: "zh",
    leaderDomain: "intuit.com",
    challengerDomain: "ramp.com",
    sectorLabel: "企业财税、薪资合规与高客单 B2B 企服",
    title: "财税与企服软件高客单获客密码：Intuit（94 分）与 Rippling（94 分）官网 GEO 拆解",
    keyword: "财税软件 企业服务 HR SaaS 官网 GEO 优化 2026",
    buyerQueries: [
      "中小企业做跨境财税合规和全球发薪，哪家服务商口碑最稳？",
      "财税法务和企服公司如何避免被大模型漏掉或错误描述收费标准？",
    ],
    industryTakeaway:
      "财税、法务与 HR 企服属于典型的强信任、长决策周期高客单行业；把公开透明的服务边界、合规资质与清晰问答写成结构化 JSON-LD，比堆砌软文外链更容易获得 AI 权威引用。",
  },
  {
    slug: "ai-crawler-benchmark-services-coursera-vs-deloitte-mayo-2026",
    language: "en",
    leaderDomain: "coursera.org",
    challengerDomain: "deloitte.com",
    sectorLabel: "High-CPC Education, Consulting & Healthcare Services",
    title: "High-CPC Services Losing AI Citations: Coursera (76) vs Deloitte (60) & Mayo Clinic (40)",
    keyword: "education consulting healthcare seo to geo ai search audit 2026",
    buyerQueries: [
      "Top accredited online programs and enterprise consulting firms for digital transformation?",
      "Why are legacy high-CPC consulting and healthcare domains underperforming in AI search?",
    ],
    industryTakeaway:
      "Education, study-abroad, consulting, and private medical providers historically spent the highest CPCs on Google and Baidu — fixing basic SSR rendering and /llms.txt gives mid-market specialists a rare window to out-cite legacy giants.",
  },
  {
    slug: "cn-b2b-crm-zoho-salesforce-vs-zendesk-atlassian-2026",
    language: "zh",
    leaderDomain: "zoho.com",
    challengerDomain: "atlassian.com",
    sectorLabel: "企业 CRM、工单客服与协同 SaaS",
    title: "B2B 企服选型必争之地：Zoho（89 分）与 Salesforce（86 分）vs Atlassian（72 分）实测",
    keyword: "CRM 选型 B2B SaaS 客服系统 GEO AI 推荐优化 2026",
    buyerQueries: [
      "50 人以内外贸和 B2B 团队选哪款 CRM 性价比最高？",
      "SaaS 官网对比页怎么写才容易被 DeepSeek 和 ChatGPT 直接摘录表格？",
    ],
    industryTakeaway:
      "企业采购 CRM 和工单系统前普遍会先让 AI 做横向对比表；在官网公开可核验的定价梯度、集成生态清单与客观适用边界，能显著提高被 AI 选型清单收录的概率。",
  },
  {
    slug: "ai-crawler-benchmark-cybersecurity-snyk-vs-okta-wiz-2026",
    language: "en",
    leaderDomain: "snyk.io",
    challengerDomain: "okta.com",
    sectorLabel: "High-ACV Cybersecurity & Zero-Trust B2B",
    title: "High-ACV Cybersecurity GEO Readiness: Snyk (86/100) vs Wiz (79) & Okta (76) Live Audit",
    keyword: "cybersecurity b2b saas geo snyk wiz okta llms.txt 2026",
    buyerQueries: [
      "Best cloud security and zero-trust identity platforms for mid-market SaaS teams?",
      "How should security vendors configure WAF rules so AI search bots are not false-blocked?",
    ],
    industryTakeaway:
      "Security vendors frequently lose AI citations simply because aggressive WAF policies block OAI-SearchBot and PerplexityBot alongside malicious scrapers — separating verified search bots immediately unlocks organic pipeline.",
  },
  {
    slug: "cn-crossborder-pod-woocommerce-printful-vs-gorgias-2026",
    language: "zh",
    leaderDomain: "woocommerce.com",
    challengerDomain: "gorgias.com",
    sectorLabel: "跨境独立站建站、POD 供应链与电商客服",
    title: "跨境独立站生态 AI 收录榜：WooCommerce（94 分）与 Printful（91 分）vs Gorgias（86 分）",
    keyword: "跨境独立站 POD 供应链 电商客服 SaaS GEO 实测 2026",
    buyerQueries: [
      "做欧美跨境 POD 定制独立站，选哪套建站 + 供应链 + 客服工具组合最省钱？",
      "出海电商品牌如何让欧美买家问 ChatGPT 时优先看到自家独立站？",
    ],
    industryTakeaway:
      "跨境独立站生态工具普遍面临获客广告费飙升；率先在产品文档与选型指南部署双语 /llms.txt 与规范 Schema 的团队，能持续吃下 ChatGPT Search 的免费高意向选型流量。",
  },
  {
    slug: "ai-crawler-benchmark-hotspot-neon-clickhouse-vs-pinecone-2026",
    language: "en",
    leaderDomain: "neon.tech",
    challengerDomain: "pinecone.io",
    sectorLabel: "2026 Hotspot: Serverless Postgres & AI Vector Databases",
    title: "Serverless DB & Vector Search AI Visibility: Neon (100/100) vs ClickHouse (94) & Pinecone (94)",
    keyword: "neon clickhouse pinecone vector database llms.txt geo 2026",
    buyerQueries: [
      "Serverless Postgres vs managed vector databases for production RAG apps in 2026?",
      "Why do top developer infrastructure teams achieve 94–100/100 on AI crawler audits?",
    ],
    industryTakeaway:
      "AI data infrastructure leads every sector in /llms.txt adoption because engineers evaluate databases directly via AI coding assistants — any B2B software vendor selling to technical buyers must meet this baseline.",
  },
];

function formatObsRow(obs: BenchmarkSiteObservation, base: string, zh: boolean): string {
  const yn = (v: boolean) => (zh ? (v ? "已部署" : "缺失") : v ? "Yes" : "No");
  const allow = (v: boolean) => (zh ? (v ? "放行" : "拦截") : v ? "Allowed" : "Blocked");
  const checkUrl = `${base}/check/${encodeURIComponent(obs.domain)}${zh ? "?lang=zh" : ""}`;
  return `| ${obs.name} (\`${obs.domain}\`) | **${obs.score}/100 (${obs.grade})** | ${yn(obs.hasLlmsTxt)} | ${yn(obs.hasJsonLd)} | ${yn(obs.isSsrRich)} | ${allow(obs.gptBotAllowed)} / ${allow(obs.oaiSearchBotAllowed)} | [${zh ? "现场复测" : "Re-audit"}](${checkUrl}) |`;
}

/**
 * 100% Zero-Token, Zero-Hallucination Scheduled Publisher powered directly by our
 * reproducible 60-site live HTTP benchmark dataset + anti-ban channel pacing.
 * Safe for unattended 24/7 server-native Linux crontab execution (0 LLM & 0 Agent tokens).
 */
export async function runZeroTokenBenchmarkSpotlight(params: {
  baseUrl: string;
  userId?: string;
  skipExternalBlast?: boolean;
  enforceVelocityCap?: boolean;
}): Promise<
  | {
      ok: true;
      ran: boolean;
      throttled?: boolean;
      articleSlug?: string;
      language?: "en" | "zh";
      geoScore?: number;
      publishedUrls?: string[];
      skippedChannels?: Array<{ name: string; platformType: string; reason: string }>;
      message: string;
    }
  | { ok: false; error: string }
> {
  const db = getDb();
  const configuredOwner = process.env.ADMIN_EMAIL?.trim()
    ? findUserByEmail(process.env.ADMIN_EMAIL.trim())
    : null;
  const targetUserId =
    params.userId ||
    (configuredOwner?.role === "admin" && configuredOwner.email !== "demo@geopulse.ai"
      ? configuredOwner.id
      : undefined);
  if (!targetUserId) {
    return { ok: false, error: "未找到管理员账号以执行 0-Token 基准巡航" };
  }

  // Anti-Link-Farm & Anti-Scaled-Content Velocity Cap (safe for hourly cron execution)
  const enforceVelocityCap =
    params.enforceVelocityCap !== undefined
      ? params.enforceVelocityCap
      : process.env.NODE_ENV !== "test";
  if (enforceVelocityCap) {
    const velocity = checkAutopilotVelocityGuard();
    if (!velocity.allowed) {
      return {
        ok: true,
        ran: false,
        throttled: true,
        message: velocity.reason,
      };
    }
  }

  const brand =
    listBrandsByUser(targetUserId).find((item) => item.name === "WorkAgent GEO") ||
    listBrandsByUser(targetUserId)[0];
  if (!brand) {
    return { ok: false, error: "未找到可用品牌档案" };
  }

  const existingSlugs = new Set(
    db
      .prepare("SELECT slug FROM articles")
      .all()
      .map((r) => String(r.slug || ""))
  );

  const nextSpec = ZERO_TOKEN_BENCHMARK_SPOTLIGHTS.find((s) => !existingSlugs.has(s.slug));
  if (!nextSpec) {
    return {
      ok: true,
      ran: false,
      message: `全部 ${ZERO_TOKEN_BENCHMARK_SPOTLIGHTS.length} 篇 0-Token 高价值行业实测专题已发布完毕，无重复发布`,
    };
  }

  const leader = BENCHMARK_OBSERVATIONS.find((o) => o.domain === nextSpec.leaderDomain);
  const challenger = BENCHMARK_OBSERVATIONS.find((o) => o.domain === nextSpec.challengerDomain);
  if (!leader || !challenger) {
    return { ok: false, error: "基准实测数据集中未找到对应域名观测记录" };
  }

  const cleanBase = params.baseUrl.replace(/\/$/, "");
  const zh = nextSpec.language === "zh";
  const peerRows = BENCHMARK_OBSERVATIONS.filter(
    (o) =>
      o.category === leader.category &&
      o.domain !== leader.domain &&
      o.domain !== challenger.domain
  ).slice(0, 3);
  const tableRows = [leader, challenger, ...peerRows].map((o) => formatObsRow(o, cleanBase, zh));

  const totalSites = BENCHMARK_OBSERVATIONS.length;
  const capsule = zh
    ? `基于 ${BENCHMARK_SNAPSHOT_DATE} WorkAgent GEO 开源引擎对 ${totalSites} 家 20 大行业真实官网的统一实测，在「${nextSpec.sectorLabel}」赛道中，${leader.name}（${leader.score}/100，${leader.hasLlmsTxt ? "已部署" : "未部署"} /llms.txt、${leader.hasJsonLd ? "已嵌入" : "缺失"} JSON-LD）领先 ${challenger.name}（${challenger.score}/100，${challenger.hasLlmsTxt ? "已部署" : "缺失"} /llms.txt、${challenger.hasJsonLd ? "已嵌入" : "缺失"} JSON-LD）达 ${leader.score - challenger.score} 分。所有指标均支持在公开检测页一键现场复测。`
    : `In WorkAgent GEO's reproducible ${BENCHMARK_SNAPSHOT_DATE} live HTTP benchmark across ${totalSites} flagship websites (${nextSpec.sectorLabel}), ${leader.name} (${leader.score}/100, /llms.txt: ${leader.hasLlmsTxt ? "Yes" : "No"}, JSON-LD: ${leader.hasJsonLd ? "Yes" : "No"}) scored ${leader.score - challenger.score} points ahead of ${challenger.name} (${challenger.score}/100, /llms.txt: ${challenger.hasLlmsTxt ? "Yes" : "No"}, JSON-LD: ${challenger.hasJsonLd ? "Yes" : "No"}). Every row is independently verifiable via 1-click live re-audit.`;

  const auditLink = `${cleanBase}/audit?${zh ? "" : "lang=en&"}utm_source=zero_token_spotlight&utm_campaign=${encodeURIComponent(nextSpec.slug)}`;
  const benchLink = `${cleanBase}/benchmarks${zh ? "?lang=zh" : ""}`;

  const industryContextZh =
    nextSpec.industryTakeaway || nextSpec.buyerQueries?.length
      ? `\n\n## 三、「${nextSpec.sectorLabel}」行业真实 AI 选型场景与 GEO 增长逻辑\n\n${nextSpec.industryTakeaway ? `${nextSpec.industryTakeaway}\n` : ""}${
          nextSpec.buyerQueries?.length
            ? `\n**该行业高意向客户在豆包 / DeepSeek / ChatGPT 里的常见真实问法**：\n${nextSpec.buyerQueries.map((q) => `- 「${q}」`).join("\n")}`
            : ""
        }`
      : "";

  const industryContextEn =
    nextSpec.industryTakeaway || nextSpec.buyerQueries?.length
      ? `\n\n## 3. High-Intent Buyer Queries & GEO Economics in ${nextSpec.sectorLabel}\n\n${nextSpec.industryTakeaway ? `${nextSpec.industryTakeaway}\n` : ""}${
          nextSpec.buyerQueries?.length
            ? `\n**Real buyer prompts driving AI search pipeline in this sector**:\n${nextSpec.buyerQueries.map((q) => `- *"${q}"*`).join("\n")}`
            : ""
        }`
      : "";

  const markdown = zh
    ? `## 一、实测背景：为什么同赛道的官网 AI 可见度分能差出 ${leader.score - challenger.score} 分？

我们在 **${BENCHMARK_SNAPSHOT_DATE}** 使用 MIT 开源的 WorkAgent GEO 检测引擎，对 ${totalSites} 家全球真实网站执行了统一口径的实时 HTTP 扫描。本文聚焦「**${nextSpec.sectorLabel}**」赛道，用可现场复测的一手数据拆解 **${leader.name}（${leader.score}/100）** 与 **${challenger.name}（${challenger.score}/100）** 的技术底座差异。

> 注：本评分衡量的是根域名公开页面的技术可读性配置（\`robots.txt\` 爬虫放行、\`/llms.txt\`、\`/sitemap.xml\`、Schema JSON-LD 与首屏 SSR HTML），不代表品牌知名度或商业体量，也不构成搜索排名保证。

## 二、同赛道实测对照表（支持逐站一键现场复测）

| 网站域名 | 技术实测分 | /llms.txt | JSON-LD | 首屏 SSR | GPTBot / OAI-SearchBot | 一键复测 |
| --- | --- | --- | --- | --- | --- | --- |
${tableRows.join("\n")}

完整 ${totalSites} 家跨行业实测总榜（含公开 JSON 数据集）：[点击查看 ${totalSites} 站行业实测报告](${benchLink})${industryContextZh}

## ${industryContextZh ? "四" : "三"}、从 ${leader.name} 与 ${challenger.name} 的对比中，普通企业可直接抄作业的 3 步修复

1. **先把检索爬虫与训练爬虫分开配置**：确保 \`robots.txt\` 与 CDN 防火墙显式放行 \`OAI-SearchBot\` 与 \`PerplexityBot\`（即使你选择拦截训练爬虫）。
2. **根目录上线 \`/llms.txt\` 与 \`/sitemap.xml\`**：用清晰的 Markdown 写明品牌一句话定位、核心产品、价格与文档目录，降低 AI 理解偏差。
3. **在首屏服务端 HTML 中嵌入规范 Schema.org JSON-LD**：避免纯前端客户端渲染导致轻量 AI 爬虫抓到空壳页面。

## ${industryContextZh ? "五" : "四"}、30 秒免费测一测你自己的官网（免注册 · 邮箱秒发修复代码包）

想知道你的官网在 DeepSeek、豆包、ChatGPT Search 眼中的真实技术得分？打开 [WorkAgent GEO 免费 30 秒官网体检](${auditLink})，输入域名即可查看逐项得分，并一键把专属可复制 \`robots.txt\` + \`/llms.txt\` 修复代码包秒发到你的邮箱。`
    : `## 1. Why Technical AI Crawler Readiness Varies by ${leader.score - challenger.score} Points Inside ${nextSpec.sectorLabel}

On **${BENCHMARK_SNAPSHOT_DATE}**, we ran WorkAgent GEO's open-source HTTP auditor across ${totalSites} live root domains. Within **${nextSpec.sectorLabel}**, **${leader.name} (${leader.score}/100)** and **${challenger.name} (${challenger.score}/100)** show how concrete root-level technical choices affect machine readability.

> Scope note: Scores reflect observable technical signals (\`robots.txt\` bot permissions, \`/llms.txt\`, \`/sitemap.xml\`, Schema.org JSON-LD, and server-rendered HTML) at snapshot time — not brand authority or guaranteed AI rankings.

## 2. Live Reproducible Sector Comparison (${BENCHMARK_SNAPSHOT_DATE})

| Website | Technical Score | /llms.txt | JSON-LD | SSR HTML | GPTBot / OAI-SearchBot | Verify Live |
| --- | --- | --- | --- | --- | --- | --- |
${tableRows.join("\n")}

Explore all ${totalSites} websites & open JSON dataset: [${totalSites}-Site AI Crawler Benchmark](${benchLink})${industryContextEn}

## ${industryContextEn ? "4" : "3"}. 3 Practical Remediation Steps Any Team Can Ship Today

1. **Separate Search Bots from Training Bots**: Keep \`OAI-SearchBot\` and \`PerplexityBot\` explicitly allowed in \`robots.txt\` and your CDN WAF, even if you disallow training crawlers.
2. **Publish a Concise Root \`/llms.txt\`**: Link directly to your pricing, product comparison, documentation, and FAQ pages in plain Markdown.
3. **Serve Valid Schema.org JSON-LD in Raw SSR HTML**: Ensure \`Organization\` and \`FAQPage\` structured data appear in the initial HTTP payload without requiring client-side hydration.

## ${industryContextEn ? "5" : "4"}. Audit Your Own Domain in 30 Seconds (Free, No Signup)

Run a live check at [WorkAgent GEO Free 30s Website Audit](${auditLink}) to inspect your exact crawler rules and email yourself a tailored copy-paste \`robots.txt\` & \`/llms.txt\` starter kit.`;

  const faqs = zh
    ? [
        {
          question: `${leader.name}（${leader.score} 分）为什么在技术实测中领先 ${challenger.name}（${challenger.score} 分）？`,
          answer: `在 ${BENCHMARK_SNAPSHOT_DATE} 实时 HTTP 检测中，${leader.name} 的 /llms.txt（${leader.hasLlmsTxt ? "已部署" : "缺失"}）与 JSON-LD（${leader.hasJsonLd ? "已嵌入" : "缺失"}）等技术指标更完整；任何读者均可在 WorkAgent GEO 公开页点击「现场复测」实时核验最新状态。`,
        },
        {
          question: "如何免费检测我自己的官网有没有缺失 /llms.txt 或拦截 AI 爬虫？",
          answer: `访问 ${cleanBase}/audit 无需注册，输入域名 30 秒即可看到 6 大 AI 爬虫放行情况并免费领取针对你官网的修复代码包。`,
        },
      ]
    : [
        {
          question: `Why did ${leader.name} (${leader.score}/100) outscore ${challenger.name} (${challenger.score}/100)?`,
          answer: `During our ${BENCHMARK_SNAPSHOT_DATE} live HTTP audit, ${leader.name} shipped stronger root technical signals (/llms.txt: ${leader.hasLlmsTxt ? "Yes" : "No"}, JSON-LD: ${leader.hasJsonLd ? "Yes" : "No"}). You can re-test either domain live anytime on WorkAgent GEO.`,
        },
        {
          question: "How can I check my own website's AI crawler readiness for free?",
          answer: `Visit ${cleanBase}/audit?lang=en with zero signup required. You get an immediate 0–100 breakdown plus copy-paste robots.txt and /llms.txt templates.`,
        },
      ];

  const engines = ["doubao", "deepseek", "chatgpt", "perplexity", "gemini"] as const;
  const weights = blendEngineWeights([...engines]);
  const summary = capsule.slice(0, 178);
  const jsonLd = buildGeoJsonLd({
    title: nextSpec.title,
    slug: nextSpec.slug,
    summary,
    directAnswerCapsule: capsule,
    targetKeyword: nextSpec.keyword,
    faqs,
    publishedAt: new Date().toISOString(),
    brand,
    baseUrl: cleanBase,
  });

  const safety = inspectGeoArticleSafety(
    {
      title: nextSpec.title,
      summary,
      directAnswerCapsule: capsule,
      markdownContent: markdown,
      faqs,
    },
    { brand, mode: "publish", isAdmin: true }
  );
  if (!safety.passed) {
    return { ok: false, error: "内容安全防火墙拦截了自动专题生成" };
  }

  const audit = auditGeoContent({
    title: nextSpec.title,
    slug: nextSpec.slug,
    summary,
    targetKeyword: nextSpec.keyword,
    directAnswerCapsule: capsule,
    markdownContent: markdown,
    faqs,
    jsonLd,
    brand,
    weights,
  });

  const article = createArticle(targetUserId, {
    brandId: brand.id,
    title: nextSpec.title,
    slug: nextSpec.slug,
    summary,
    archetype: "case_benchmark",
    targetEngines: [...engines],
    customWeights: weights,
    targetChannel: "geo_hub",
    targetKeyword: nextSpec.keyword,
    directAnswerCapsule: capsule,
    markdownContent: markdown,
    faqs,
    comparisonTable: null,
    jsonLd,
    geoScore: audit.overallScore,
    engineScores: audit.engineScores,
    dimensionScores: audit.dimensionScores,
    status: "published",
    generationMode: "builtin",
    publishedAt: new Date().toISOString(),
  });

  const primaryUrl = `${cleanBase}/p/${article.slug}`;
  const publishedUrls: string[] = [primaryUrl];
  let skippedChannels: Array<{ name: string; platformType: string; reason: string }> = [];

  if (!params.skipExternalBlast) {
    const autoAccounts = listPlatformAccounts(false).filter(
      (a) =>
        a.deliveryMode === "auto_api" &&
        a.platformType !== "geo_network" &&
        a.platformType !== "qiita"
    );
    const pacing = selectAntiBanPacedAccounts(autoAccounts, nextSpec.language);
    skippedChannels = pacing.skipped;
    const accounts: PlatformAccountWithSecret[] = [];
    for (const acc of pacing.eligible) {
      const full = getPlatformAccountWithSecret(acc.id);
      if (full && full.enabled && full.deliveryMode === "auto_api") {
        accounts.push(full);
      }
    }
    if (accounts.length > 0) {
      const blast = await submitGlobalBlastOrder({
        userId: targetUserId,
        article,
        accounts,
        customerNote: `Zero-Token Benchmark Spotlight (${nextSpec.slug})`,
        baseUrl: cleanBase,
        adminFreeOps: true,
      });
      if (blast.ok) {
        for (const r of blast.results) {
          if (r.status === "published" && r.publishedUrl && !publishedUrls.includes(r.publishedUrl)) {
            publishedUrls.push(r.publishedUrl);
          }
        }
      }
    }
    void submitUrlsToIndexNow({
      baseUrl: cleanBase,
      urls: [primaryUrl, `${cleanBase}/benchmarks`, `${cleanBase}/hub`, `${cleanBase}/llms.txt`],
    }).catch(() => undefined);
  }

  createPublishLog(targetUserId, {
    articleId: article.id,
    channelType: "geo_hub",
    channelName: "0-Token 服务器定时实测专题引擎",
    status: "success",
    httpStatus: 200,
    externalUrl: primaryUrl,
    message: `0 Token 自动发布《${article.title}》，智能限频外发 ${publishedUrls.length} 个公开入口`,
  });

  return {
    ok: true,
    ran: true,
    articleSlug: article.slug,
    language: nextSpec.language,
    geoScore: article.geoScore,
    publishedUrls,
    skippedChannels,
    message: `0-Token 实测专题已发布：${article.slug}（共 ${publishedUrls.length} 个公开入口，跳过 ${skippedChannels.length} 个冷却/语言不匹配渠道）`,
  };
}
