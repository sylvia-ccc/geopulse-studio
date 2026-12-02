import { getDb } from "./db";

export interface GithubDailyMetric {
  date: string;
  count: number;
  uniques: number;
}

export interface GithubReferrerItem {
  referrer: string;
  count: number;
  uniques: number;
}

export interface GithubPathItem {
  path: string;
  title: string;
  count: number;
  uniques: number;
}

export interface GithubCommercialDimension {
  id: string;
  label: string;
  score: number;
  status: "strong" | "growing" | "early";
  detail: string;
}

export interface GithubCommercialAssessment {
  overallScore: number;
  stageLabel: string;
  ciOrBotDominatedClones: boolean;
  cloneRealitySummary: string;
  valuationNote: string;
  dimensions: GithubCommercialDimension[];
  nextMilestones: string[];
}

export interface GithubRepoAnalytics {
  repo: string;
  repoUrl: string;
  available: boolean;
  trafficAccess: "live_token" | "public_only" | "cached_snapshot" | "unavailable";
  fetchedAt: string;
  stars: number;
  forks: number;
  watchers: number;
  openIssues: number;
  repoSizeKb: number;
  language: string;
  license: string;
  createdAt: string;
  pushedAt: string;
  topics: string[];
  releasesCount: number;
  latestReleaseTag: string;
  views14d: number | null;
  uniqueViews14d: number | null;
  clones14d: number | null;
  uniqueCloners14d: number | null;
  viewsSeries: GithubDailyMetric[];
  clonesSeries: GithubDailyMetric[];
  referrers: GithubReferrerItem[];
  popularPaths: GithubPathItem[];
  historySnapshots: Array<{
    date: string;
    stars: number;
    forks: number;
    views14d: number;
    uniqueViews14d: number;
    clones14d: number;
    uniqueCloners14d: number;
  }>;
  commercial: GithubCommercialAssessment;
}

const DEFAULT_REPO = "sylvia-ccc/geopulse-studio";
const CACHE_TTL_MS = 15 * 60_000;
const initializedDbs = new WeakSet<object>();

const memoryCache = new Map<string, { expiresAt: number; data: Omit<GithubRepoAnalytics, "commercial" | "historySnapshots"> }>();

export function clearGithubMetricsCache(): void {
  memoryCache.clear();
}

export function ensureGithubMetricsSchema(): void {
  const db = getDb();
  if (initializedDbs.has(db)) return;
  db.exec(`
    CREATE TABLE IF NOT EXISTS github_metrics_snapshots (
      snapshot_date TEXT PRIMARY KEY,
      repo TEXT NOT NULL,
      stars INTEGER NOT NULL DEFAULT 0,
      forks INTEGER NOT NULL DEFAULT 0,
      watchers INTEGER NOT NULL DEFAULT 0,
      open_issues INTEGER NOT NULL DEFAULT 0,
      views_14d INTEGER NOT NULL DEFAULT 0,
      unique_views_14d INTEGER NOT NULL DEFAULT 0,
      clones_14d INTEGER NOT NULL DEFAULT 0,
      unique_cloners_14d INTEGER NOT NULL DEFAULT 0,
      payload_json TEXT NOT NULL DEFAULT '{}',
      captured_at TEXT NOT NULL
    );
  `);
  initializedDbs.add(db);
}

export function evaluateGithubCommercialValue(params: {
  stars: number;
  forks: number;
  uniqueViews14d: number | null;
  clones14d: number | null;
  uniqueCloners14d: number | null;
  releasesCount: number;
  repoSizeKb: number;
  realUsers: number;
  publicAudits: number;
  stripeRevenueUsd: number;
  publishedArticles: number;
}): GithubCommercialAssessment {
  const views = params.uniqueViews14d ?? 0;
  const clones = params.clones14d ?? 0;
  const uniqueCloners = params.uniqueCloners14d ?? 0;

  // Honest anti-illusion check: detect when CI runs / repo indexers dominate clone counts
  const ciOrBotDominatedClones =
    params.clones14d !== null &&
    clones >= 25 &&
    views < 25 &&
    params.stars < 10 &&
    clones > Math.max(15, views * 5);

  const cloneRealitySummary =
    params.clones14d === null
      ? "当前仅拉取了 GitHub 公开元数据（Stars/Forks）。配置带 repo 权限的 GITHUB_METRICS_TOKEN 后，可实时同步近 14 天克隆数、独立访客与来路分布并按日永久存档。"
      : ciOrBotDominatedClones
        ? `近 14 天总克隆 ${clones} 次（${uniqueCloners} 个独立源），但仓库页独立访客仅 ${views} 人、Star ${params.stars}、Fork ${params.forks}。高克隆/低浏览比说明其中绝大部分来自 GitHub Actions CI 自动拉取与开源镜像/安全扫描机器人，并非真实开发者自然爆发；评估商业热度请优先看「独立访客、Star、Fork 与官网转化」。`
        : views >= 30 || params.stars >= 15
          ? `近 14 天独立访客 ${views} 人、克隆 ${clones} 次（${uniqueCloners} 独立源）、Star ${params.stars}、Fork ${params.forks}，已有真实开发者自然发现与代码拉取信号。`
          : `近 14 天独立访客 ${views} 人、克隆 ${clones} 次（${uniqueCloners} 独立源）、Star ${params.stars}，项目处于开源冷启动早期，尚未在 GitHub / HN / Reddit 形成大规模自然分发。`;

  // 1. Engineering & Product Asset Maturity (0-100)
  const assetScore = Math.min(
    95,
    55 +
      (params.repoSizeKb >= 500 ? 15 : 8) +
      (params.releasesCount > 0 ? 10 : 5) +
      (params.publishedArticles >= 20 ? 12 : Math.min(10, Math.floor(params.publishedArticles / 2)))
  );

  // 2. Open-Source Organic Discovery (0-100)
  const communityScore = Math.min(
    100,
    Math.round(
      Math.min(45, params.stars * 2.5) +
        Math.min(25, params.forks * 5) +
        Math.min(30, views * 0.6)
    )
  );

  // 3. Developer Adoption & Deployment Signal (0-100)
  const effectiveHumanClones = ciOrBotDominatedClones
    ? Math.min(uniqueCloners, Math.max(views * 2, params.stars * 3))
    : uniqueCloners;
  const adoptionScore = Math.min(
    100,
    Math.round(
      Math.min(45, effectiveHumanClones * 1.2) +
        Math.min(25, params.forks * 6) +
        Math.min(30, params.releasesCount * 5)
    )
  );

  // 4. SaaS Monetization & Commercial Traction (0-100)
  const commercialTractionScore = Math.min(
    100,
    Math.round(
      Math.min(25, params.publicAudits * 0.8) +
        Math.min(25, params.realUsers * 3.5) +
        Math.min(50, params.stripeRevenueUsd > 0 ? 20 + Math.min(30, params.stripeRevenueUsd * 0.15) : 0)
    )
  );

  const overallScore = Math.round(
    assetScore * 0.3 +
      communityScore * 0.25 +
      adoptionScore * 0.15 +
      commercialTractionScore * 0.3
  );

  const stageLabel =
    params.stripeRevenueUsd >= 500 && params.stars >= 100
      ? "成熟商业化资产（具备 3–5× ARR 并购溢价）"
      : params.stripeRevenueUsd > 0 || params.stars >= 30
        ? "已验证商业起步期（首个付费/口碑拐点）"
        : "完整产品资产 · 商业冷启动验证期";

  const valuationNote =
    params.stripeRevenueUsd >= 500
      ? `当前已产生实付营收（$${params.stripeRevenueUsd.toFixed(0)}）且代码资产完备，若推进至 100+ 真实 Star 与稳定 MRR，MicroAcquire/Acquire.com 市场参考估值区间为 3–5× ARR。`
      : `商业价值拆解：当前「产品工程完成度」已达 ${assetScore}/100（完整 GEO SaaS + 双支付 + 多渠道 API + 白标报告，具备高交付价值），但「零实付营收 + 早期 Star(${params.stars})」阶段在并购市场仅按源码资产计价（通常 $2K–$8K）。最快拉升商业价值的杠杆不是继续堆功能，而是：① 拿下前 3–5 笔真实付费（$1/$39/¥499 代部署）验证 PMF；② 通过 Show HN / Product Hunt / Awesome-GEO 拿到 50–100+ 真实 Star；③ 面向海外 SEO 代理商销售白标自部署授权（$499–$1,999/套）。`;

  const dimensions: GithubCommercialDimension[] = [
    {
      id: "asset",
      label: "代码与商业产品完成度",
      score: assetScore,
      status: assetScore >= 75 ? "strong" : "growing",
      detail: `MIT 开源全栈 Next.js + SQLite + 双通道支付 + ${params.publishedArticles} 篇站内 SEO 资产`,
    },
    {
      id: "community",
      label: "GitHub 开源自然发现度",
      score: communityScore,
      status: communityScore >= 50 ? "strong" : communityScore >= 20 ? "growing" : "early",
      detail: `Star ${params.stars} · Fork ${params.forks} · 近 14 天独立访客 ${views} 人`,
    },
    {
      id: "adoption",
      label: "开发者试用与克隆信号",
      score: adoptionScore,
      status: adoptionScore >= 50 ? "strong" : adoptionScore >= 20 ? "growing" : "early",
      detail: ciOrBotDominatedClones
        ? `原始克隆 ${clones} 次（含大量 CI/扫描器），扣噪后估算真实试用偏早期`
        : `独立克隆源 ${uniqueCloners} · Releases ${params.releasesCount}`,
    },
    {
      id: "traction",
      label: "商业营收与客户验证",
      score: commercialTractionScore,
      status: commercialTractionScore >= 55 ? "strong" : commercialTractionScore >= 25 ? "growing" : "early",
      detail: `公开体检 ${params.publicAudits} 次 · 注册用户 ${params.realUsers} 人 · Stripe 实付 $${params.stripeRevenueUsd.toFixed(2)}`,
    },
  ];

  const nextMilestones: string[] = [];
  if (params.stripeRevenueUsd <= 0) {
    nextMilestones.push("破零首单（最高权重）：用领英决策人外联 + 海外英文 PDF 报告拿下首笔 $1 / $39 或 ¥499 代部署成交。");
  }
  if (params.stars < 50) {
    nextMilestones.push("冲刺 50–100 真实 GitHub Star：在 Show HN、Product Hunt、Reddit r/SEO 与 Awesome-GEO 列表发布「200 强 AI 收录实测开源报告」。");
  }
  if (params.forks < 10) {
    nextMilestones.push("提升自部署 Fork 转化：在 README 顶部放 30 秒 Docker 一键启动 + 在线体检 Demo 截图，吸引海外 SEO 代理商白标采购。");
  }
  if (nextMilestones.length === 0) {
    nextMilestones.push("持续沉淀 MRR 与开源 Star 增长曲线，开启 Agency 白标源码授权与商业并购询价通道。");
  }

  return {
    overallScore,
    stageLabel,
    ciOrBotDominatedClones,
    cloneRealitySummary,
    valuationNote,
    dimensions,
    nextMilestones,
  };
}

function listGithubSnapshots(repo: string, limit = 14) {
  ensureGithubMetricsSchema();
  const rows = getDb()
    .prepare(
      `SELECT snapshot_date, stars, forks, views_14d, unique_views_14d, clones_14d, unique_cloners_14d
       FROM github_metrics_snapshots
       WHERE repo = ?
       ORDER BY snapshot_date DESC
       LIMIT ?`
    )
    .all(repo, limit) as Array<Record<string, unknown>>;
  return rows
    .map((r) => ({
      date: String(r.snapshot_date),
      stars: Number(r.stars || 0),
      forks: Number(r.forks || 0),
      views14d: Number(r.views_14d || 0),
      uniqueViews14d: Number(r.unique_views_14d || 0),
      clones14d: Number(r.clones_14d || 0),
      uniqueCloners14d: Number(r.unique_cloners_14d || 0),
    }))
    .reverse();
}

function saveDailyGithubSnapshot(
  repo: string,
  data: Omit<GithubRepoAnalytics, "commercial" | "historySnapshots">
): void {
  ensureGithubMetricsSchema();
  const today = new Date().toISOString().slice(0, 10);
  getDb()
    .prepare(
      `INSERT INTO github_metrics_snapshots (
        snapshot_date, repo, stars, forks, watchers, open_issues,
        views_14d, unique_views_14d, clones_14d, unique_cloners_14d,
        payload_json, captured_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(snapshot_date) DO UPDATE SET
        repo = excluded.repo,
        stars = excluded.stars,
        forks = excluded.forks,
        watchers = excluded.watchers,
        open_issues = excluded.open_issues,
        views_14d = CASE WHEN excluded.views_14d > 0 OR views_14d = 0 THEN excluded.views_14d ELSE views_14d END,
        unique_views_14d = CASE WHEN excluded.unique_views_14d > 0 OR unique_views_14d = 0 THEN excluded.unique_views_14d ELSE unique_views_14d END,
        clones_14d = CASE WHEN excluded.clones_14d > 0 OR clones_14d = 0 THEN excluded.clones_14d ELSE clones_14d END,
        unique_cloners_14d = CASE WHEN excluded.unique_cloners_14d > 0 OR unique_cloners_14d = 0 THEN excluded.unique_cloners_14d ELSE unique_cloners_14d END,
        payload_json = excluded.payload_json,
        captured_at = excluded.captured_at`
    )
    .run(
      today,
      repo,
      data.stars,
      data.forks,
      data.watchers,
      data.openIssues,
      data.views14d ?? 0,
      data.uniqueViews14d ?? 0,
      data.clones14d ?? 0,
      data.uniqueCloners14d ?? 0,
      JSON.stringify({
        viewsSeries: data.viewsSeries,
        clonesSeries: data.clonesSeries,
        referrers: data.referrers,
        popularPaths: data.popularPaths,
      }).slice(0, 20_000),
      data.fetchedAt
    );
}

export async function getGithubRepoAnalytics(params: {
  repo?: string;
  token?: string;
  realUsers: number;
  publicAudits: number;
  stripeRevenueUsd: number;
  publishedArticles: number;
  fetchImpl?: typeof fetch;
  forceRefresh?: boolean;
}): Promise<GithubRepoAnalytics> {
  const repo = (params.repo || process.env.GITHUB_METRICS_REPO || DEFAULT_REPO).trim();
  const token = (
    params.token ??
    process.env.GITHUB_METRICS_TOKEN ??
    process.env.GITHUB_TOKEN ??
    ""
  ).trim();
  const fn = params.fetchImpl || fetch;
  const repoUrl = `https://github.com/${repo}`;

  ensureGithubMetricsSchema();

  const cached = !params.forceRefresh ? memoryCache.get(repo) : undefined;
  let core: Omit<GithubRepoAnalytics, "commercial" | "historySnapshots"> | null =
    cached && cached.expiresAt > Date.now() ? cached.data : null;

  const canNetwork = !(process.env.NODE_ENV === "test" && !params.fetchImpl);

  if (!core && canNetwork) {
    const apiHeaders: Record<string, string> = {
      Accept: "application/vnd.github+json",
      "User-Agent": "WorkAgent-GEO-Analytics/8.22",
      "X-GitHub-Api-Version": "2022-11-28",
    };
    if (token) {
      apiHeaders.Authorization = `Bearer ${token}`;
    }

    const ghJson = async <T,>(url: string): Promise<T | null> => {
      try {
        const res = await fn(url, {
          headers: apiHeaders,
          signal: AbortSignal.timeout(4500),
        });
        if (!res.ok) return null;
        return (await res.json()) as T;
      } catch {
        return null;
      }
    };

    const base = `https://api.github.com/repos/${repo}`;
    const [repoData, releasesData, viewsData, clonesData, refData, pathData] = await Promise.all([
      ghJson<{
        stargazers_count?: number;
        forks_count?: number;
        subscribers_count?: number;
        open_issues_count?: number;
        size?: number;
        language?: string;
        license?: { spdx_id?: string } | null;
        created_at?: string;
        pushed_at?: string;
        topics?: string[];
      }>(base),
      ghJson<Array<{ tag_name?: string }>>(`${base}/releases?per_page=10`),
      token
        ? ghJson<{ count?: number; uniques?: number; views?: Array<{ timestamp: string; count: number; uniques: number }> }>(`${base}/traffic/views`)
        : Promise.resolve(null),
      token
        ? ghJson<{ count?: number; uniques?: number; clones?: Array<{ timestamp: string; count: number; uniques: number }> }>(`${base}/traffic/clones`)
        : Promise.resolve(null),
      token
        ? ghJson<Array<{ referrer: string; count: number; uniques: number }>>(`${base}/traffic/popular/referrers`)
        : Promise.resolve(null),
      token
        ? ghJson<Array<{ path: string; title: string; count: number; uniques: number }>>(`${base}/traffic/popular/paths`)
        : Promise.resolve(null),
    ]);

    if (repoData) {
      const hasTraffic = Boolean(viewsData || clonesData);
      const fetchedAt = new Date().toISOString();
      core = {
        repo,
        repoUrl,
        available: true,
        trafficAccess: hasTraffic ? "live_token" : "public_only",
        fetchedAt,
        stars: Number(repoData.stargazers_count || 0),
        forks: Number(repoData.forks_count || 0),
        watchers: Number(repoData.subscribers_count || 0),
        openIssues: Number(repoData.open_issues_count || 0),
        repoSizeKb: Number(repoData.size || 0),
        language: String(repoData.language || "TypeScript"),
        license: String(repoData.license?.spdx_id || "MIT"),
        createdAt: String(repoData.created_at || ""),
        pushedAt: String(repoData.pushed_at || ""),
        topics: Array.isArray(repoData.topics) ? repoData.topics.slice(0, 12) : [],
        releasesCount: Array.isArray(releasesData) ? releasesData.length : 0,
        latestReleaseTag: Array.isArray(releasesData) && releasesData[0]?.tag_name ? String(releasesData[0].tag_name) : "",
        views14d: viewsData ? Number(viewsData.count || 0) : null,
        uniqueViews14d: viewsData ? Number(viewsData.uniques || 0) : null,
        clones14d: clonesData ? Number(clonesData.count || 0) : null,
        uniqueCloners14d: clonesData ? Number(clonesData.uniques || 0) : null,
        viewsSeries: (viewsData?.views || []).map((v) => ({
          date: String(v.timestamp || "").slice(0, 10),
          count: Number(v.count || 0),
          uniques: Number(v.uniques || 0),
        })),
        clonesSeries: (clonesData?.clones || []).map((c) => ({
          date: String(c.timestamp || "").slice(0, 10),
          count: Number(c.count || 0),
          uniques: Number(c.uniques || 0),
        })),
        referrers: (refData || []).slice(0, 10).map((r) => ({
          referrer: String(r.referrer || ""),
          count: Number(r.count || 0),
          uniques: Number(r.uniques || 0),
        })),
        popularPaths: (pathData || []).slice(0, 8).map((p) => ({
          path: String(p.path || ""),
          title: String(p.title || ""),
          count: Number(p.count || 0),
          uniques: Number(p.uniques || 0),
        })),
      };
      memoryCache.set(repo, { expiresAt: Date.now() + CACHE_TTL_MS, data: core });
      saveDailyGithubSnapshot(repo, core);
    }
  }

  // Fallback to latest saved SQLite snapshot if offline or test env
  if (!core) {
    const snap = getDb()
      .prepare("SELECT * FROM github_metrics_snapshots WHERE repo = ? ORDER BY snapshot_date DESC LIMIT 1")
      .get(repo) as Record<string, unknown> | undefined;
    if (snap) {
      let extra: {
        viewsSeries?: GithubDailyMetric[];
        clonesSeries?: GithubDailyMetric[];
        referrers?: GithubReferrerItem[];
        popularPaths?: GithubPathItem[];
      } = {};
      try {
        extra = JSON.parse(String(snap.payload_json || "{}"));
      } catch {
        extra = {};
      }
      core = {
        repo,
        repoUrl,
        available: true,
        trafficAccess: "cached_snapshot",
        fetchedAt: String(snap.captured_at || ""),
        stars: Number(snap.stars || 0),
        forks: Number(snap.forks || 0),
        watchers: Number(snap.watchers || 0),
        openIssues: Number(snap.open_issues || 0),
        repoSizeKb: 0,
        language: "TypeScript",
        license: "MIT",
        createdAt: "",
        pushedAt: "",
        topics: [],
        releasesCount: 0,
        latestReleaseTag: "",
        views14d: Number(snap.views_14d || 0),
        uniqueViews14d: Number(snap.unique_views_14d || 0),
        clones14d: Number(snap.clones_14d || 0),
        uniqueCloners14d: Number(snap.unique_cloners_14d || 0),
        viewsSeries: extra.viewsSeries || [],
        clonesSeries: extra.clonesSeries || [],
        referrers: extra.referrers || [],
        popularPaths: extra.popularPaths || [],
      };
    } else {
      core = {
        repo,
        repoUrl,
        available: false,
        trafficAccess: "unavailable",
        fetchedAt: new Date().toISOString(),
        stars: 0,
        forks: 0,
        watchers: 0,
        openIssues: 0,
        repoSizeKb: 0,
        language: "TypeScript",
        license: "MIT",
        createdAt: "",
        pushedAt: "",
        topics: [],
        releasesCount: 0,
        latestReleaseTag: "",
        views14d: null,
        uniqueViews14d: null,
        clones14d: null,
        uniqueCloners14d: null,
        viewsSeries: [],
        clonesSeries: [],
        referrers: [],
        popularPaths: [],
      };
    }
  }

  const historySnapshots = listGithubSnapshots(repo, 14);
  const commercial = evaluateGithubCommercialValue({
    stars: core.stars,
    forks: core.forks,
    uniqueViews14d: core.uniqueViews14d,
    clones14d: core.clones14d,
    uniqueCloners14d: core.uniqueCloners14d,
    releasesCount: core.releasesCount,
    repoSizeKb: core.repoSizeKb,
    realUsers: params.realUsers,
    publicAudits: params.publicAudits,
    stripeRevenueUsd: params.stripeRevenueUsd,
    publishedArticles: params.publishedArticles,
  });

  return {
    ...core,
    historySnapshots,
    commercial,
  };
}
