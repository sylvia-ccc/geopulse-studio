import { getDb, newId } from "./db";

export type RadarPlatform = "hackernews" | "github" | "reddit" | "devto" | "v2ex";
export type RadarStatus = "new" | "replied" | "skipped";

export interface DemandRadarItem {
  id: string;
  externalId: string;
  platform: RadarPlatform;
  title: string;
  url: string;
  author: string;
  snippet: string;
  matchedKeyword: string;
  intentScore: number;
  language: "en" | "zh" | "ja";
  replyDraft: string;
  status: RadarStatus;
  publishedAt: string;
  createdAt: string;
  updatedAt: string;
}

export interface RadarPreset {
  id: string;
  label: string;
  queryEn: string;
  queryZh: string;
  description: string;
}

export const RADAR_PRESETS: RadarPreset[] = [
  {
    id: "all_geo",
    label: "全网 GEO & AI 收录核心词（推荐）",
    queryEn: "llms.txt OR GPTBot OR \"AI search\" OR \"generative engine optimization\"",
    queryZh: "GEO DeepSeek 豆包 收录 SEO",
    description: "覆盖 llms.txt、GPTBot 拦截、ChatGPT/Perplexity 引用及国内 DeepSeek/豆包官网收录求助",
  },
  {
    id: "llms_crawler",
    label: "llms.txt & AI 爬虫放行配置",
    queryEn: "llms.txt OR OAI-SearchBot OR PerplexityBot OR ClaudeBot robots.txt",
    queryZh: "llms.txt robots.txt AI 爬虫",
    description: "专门抓正在研究 robots.txt / llms.txt 技术配置的站长和开发者",
  },
  {
    id: "geo_tools",
    label: "GEO 工具选型 & 竞品替代提问",
    queryEn: "Profound OR Otterly OR Peec AI OR \"GEO tool\" OR \"AI visibility tool\"",
    queryZh: "GEO 工具 推荐 优化",
    description: "抓正在问「哪款 GEO / AI 可见度工具好用」的高付费意向买家",
  },
  {
    id: "chatgpt_cite",
    label: "如何让 ChatGPT / Perplexity 推荐产品",
    queryEn: "\"get cited by ChatGPT\" OR \"appear in Perplexity\" OR \"rank in ChatGPT\"",
    queryZh: "怎么让 AI 搜到 官网 产品 推荐",
    description: "抓正在问「怎么让 AI 搜到我们公司/产品」的老板与市场负责人",
  },
];

export const CHINESE_COMMUNITY_LAUNCHERS = [
  {
    platform: "知乎问答（近 7 天）",
    label: "搜「怎么让 DeepSeek / 豆包搜到官网 / GEO」",
    url: "https://www.zhihu.com/search?type=content&q=GEO+%E6%80%8E%E4%B9%88%E8%AE%A9+DeepSeek+%E8%B1%86%E5%8C%85+%E6%90%9C%E5%88%B0+%E5%AE%98%E7%BD%91",
    suggestedAngle: "先拆解 robots.txt + 首屏 SSR + 第三方信源三步，再附免费 30 秒体检链接（带 utm_source=zhihu）",
  },
  {
    platform: "知乎问答（选型类）",
    label: "搜「GEO 优化工具 / 怎么做 GEO 权重」",
    url: "https://www.zhihu.com/search?type=content&q=GEO+%E4%BC%98%E5%8C%96%E5%B7%A5%E5%85%B7+%E6%80%8E%E4%B9%88%E6%8F%90%E9%AB%98%E6%9D%83%E9%87%8D",
    suggestedAngle: "分享 60 家真实官网实测数据（硅基流动 94 vs DeepSeek 58），附开源工具链接",
  },
  {
    platform: "V2EX 站长/创业者",
    label: "搜「V2EX SEO / llms.txt / AI 收录」",
    url: "https://www.google.com/search?q=site:v2ex.com+(llms.txt+OR+GEO+OR+%22AI+%E6%94%B6%E5%BD%95%22+OR+GPTBot)&tbs=qdr:m",
    suggestedAngle: "以独立开发者口吻交流技术细节，透明标注 MIT 开源免费检测工具",
  },
  {
    platform: "掘金 / SegmentFault",
    label: "搜「掘金 llms.txt / GEO / AI 爬虫」",
    url: "https://www.google.com/search?q=(site:juejin.cn+OR+site:segmentfault.com)+(llms.txt+OR+GEO+OR+GPTBot+OR+%22DeepSeek+%E6%94%B6%E5%BD%95%22)&tbs=qdr:m",
    suggestedAngle: "直接贴复制即用的 robots.txt / llms.txt 模板并附在线检测入口",
  },
];

function mapRadarRow(r: Record<string, unknown>): DemandRadarItem {
  return {
    id: String(r.id),
    externalId: String(r.external_id),
    platform: String(r.platform) as RadarPlatform,
    title: String(r.title),
    url: String(r.url),
    author: String(r.author || ""),
    snippet: String(r.snippet || ""),
    matchedKeyword: String(r.matched_keyword || ""),
    intentScore: Number(r.intent_score || 50),
    language:
      String(r.language || "en") === "ja"
        ? "ja"
        : String(r.language || "en") === "zh"
          ? "zh"
          : "en",
    replyDraft: String(r.reply_draft || ""),
    status: String(r.status || "new") as RadarStatus,
    publishedAt: String(r.published_at || r.created_at),
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at || r.created_at),
  };
}

export function scoreDemandIntent(params: {
  title: string;
  snippet: string;
  publishedAt?: string;
}): { score: number; language: "en" | "zh" | "ja"; matchedKeyword: string } {
  const text = `${params.title} ${params.snippet}`.trim();
  const lower = text.toLowerCase();
  const kanaCount = (text.match(/[\u3040-\u30ff]/g) || []).length;
  const cjkCount = (text.match(/[\u4e00-\u9fff]/g) || []).length;
  const language: "en" | "zh" | "ja" =
    kanaCount >= 2 ? "ja" : cjkCount >= 5 ? "zh" : "en";

  let score = 35;
  const matched: string[] = [];

  const highSignals: Array<[RegExp, number, string]> = [
    [/llms\.txt/i, 24, "llms.txt"],
    [/oai-searchbot|gptbot|perplexitybot|claudebot/i, 24, "AI crawlers"],
    [/generative engine optimization|\bgeo\b/i, 18, "GEO"],
    [/profound|otterly|peec ai|athenahq|scrunch/i, 22, "GEO tool alternative"],
    [/chatgpt|perplexity|deepseek|豆包|元宝|kimi/i, 14, "AI search engines"],
    [/robots\.txt|json-ld|schema\.org/i, 12, "Technical SEO/GEO"],
    [/\?|how to|anyone|best tool|alternative|recommend|怎么|如何|求推荐|搜不到|收录/i, 16, "Active question"],
  ];

  for (const [rx, pts, label] of highSignals) {
    if (rx.test(lower) || rx.test(text)) {
      score += pts;
      matched.push(label);
    }
  }

  if (params.publishedAt) {
    const ageDays = (Date.now() - Date.parse(params.publishedAt)) / 86400_000;
    if (Number.isFinite(ageDays)) {
      if (ageDays <= 7) score += 12;
      else if (ageDays <= 30) score += 6;
    }
  }

  return {
    score: Math.min(100, Math.max(20, score)),
    language,
    matchedKeyword: matched.slice(0, 3).join(" · ") || "AI Search / GEO",
  };
}

export function buildValueFirstReplyDraft(params: {
  platform: RadarPlatform;
  title: string;
  snippet: string;
  language: "en" | "zh" | "ja";
  baseUrl?: string;
}): string {
  const base = (params.baseUrl || "https://geo.workagentpro.com").replace(/\/$/, "");
  const auditUrl = `${base}/audit?${params.language === "zh" ? "" : "lang=en&"}utm_source=${params.platform}&utm_medium=demand_radar&utm_campaign=qa_reply`;
  const benchUrl = `${base}/benchmarks?${params.language === "zh" ? "lang=zh&" : ""}utm_source=${params.platform}&utm_medium=demand_radar`;
  const combined = `${params.title} ${params.snippet}`.toLowerCase();

  if (params.language === "ja") {
    return `実装・検証のご参考までに、主要60サイト（Zapier / Supabase / Cloudflare / Canva 等）を実測して見えてきた実務上のポイントを共有します：

1. robots.txt では学習クローラ（GPTBot / ClaudeBot）と検索・ユーザー起動クローラ（OAI-SearchBot / PerplexityBot / ChatGPT-User）を明確に分けて設定するのが安全です。検索系まで誤ブロックしているサイトが意外と多く見られます。
2. /llms.txt 単体で即引用が増えるわけではありませんが、実測60サイトのうち65%が既に導入しており、JSON-LD（Schema.org）と組み合わせて配置しているサイトは技術的なAI可読性スコアが平均90点超と非常に安定しています。

（開示：登録不要・30秒で robots.txt / llms.txt / JSON-LD をチェックし、コピーして使える設定テンプレートを出力できる MIT オープンソースの検証ツールを運用しています：${auditUrl} ／ 60サイトの公開ベンチマーク：${benchUrl} ）`;
  }

  if (params.language === "zh") {
    return `分享一个实测踩坑经验，供参考：
1. 先排查技术底座：很多官网被 DeepSeek / 豆包 / ChatGPT 漏抓，不是文章不够，而是 robots.txt 或 CDN 防火墙把 AI 检索爬虫（如 OAI-SearchBot / PerplexityBot）挡在了外面，或者纯前端渲染导致首屏 HTML 几乎是空的。
2. 补齐 /llms.txt 与 Schema JSON-LD：我们刚实测了 60 家头部网站（硅基流动 94 分 vs DeepSeek 58 分、Canva 24 分），配齐 /llms.txt + JSON-LD 的站点平均技术就绪分高出 30 分以上。
3. 多做第三方高权重信源交叉验证（技术专栏、问答、行业对比表），比只在官网堆形容词有效得多。

（透明说明：我维护了一个 MIT 开源的免费检测小工具，不用注册 30 秒就能测出官网 AI 爬虫放行状态并直接给复制即用的 robots.txt / llms.txt 代码：${auditUrl} ；60 站行业实测榜在这里：${benchUrl} ）`;
  }

  if (/llms\.txt/.test(combined)) {
    return `One nuance we noticed after running a live HTTP check across 60 major AI & SaaS sites (Zapier, Supabase, Cloudflare, Canva, DeepSeek, etc.):

- /llms.txt alone doesn't force ChatGPT or Perplexity to cite you — live crawlability (keeping OAI-SearchBot & PerplexityBot unblocked in robots.txt/WAF) and clean SSR HTML matter way more first.
- That said, 65% of the 60 sites we audited already ship /llms.txt as a low-cost machine summary for coding agents and custom retrievers, and sites pairing it with valid Schema.org JSON-LD averaged 90+/100 on technical readiness.

(Full disclosure: I built an MIT open-source 30-second checker if you want to verify your robots.txt / crawler status & copy starter snippets free with no signup: ${auditUrl} — and the open 60-site dataset is here: ${benchUrl})`;
  }

  if (/profound|otterly|peec|athenahq|scrunch|tool|alternative/.test(combined)) {
    return `Before paying $99-$500/mo for a prompt-monitoring dashboard, it's usually worth checking the technical layer first — a surprising number of B2B sites accidentally block OAI-SearchBot / PerplexityBot at the CDN/robots.txt level or serve JS-only pricing pages that AI retrievers skip.

Once crawlability + JSON-LD + comparison tables are solid, tracking citations makes much more sense.

(Disclosure: I maintain an MIT open-source alternative that runs free 30-second crawler & /llms.txt checks with no login and generates copy-paste remediation files: ${auditUrl} — happy to share how we structured our 60-site benchmark too: ${benchUrl})`;
  }

  return `Three practical things that consistently move the needle for AI search visibility (ChatGPT Search, Perplexity, Claude):

1. Separate training vs. search bots in robots.txt: even if you block GPTBot/ClaudeBot for training, keep OAI-SearchBot and PerplexityBot explicitly allowed — otherwise live retrieval can't read your page.
2. Render core comparison tables, pricing, and FAQs in raw SSR HTML with clean Schema.org JSON-LD (many AI bots skip heavy client-side JS bundles).
3. Earn third-party consensus mentions (detailed technical guides, benchmarks, and community threads), since LLMs cross-check external sources rather than trusting homepage slogans.

(Full disclosure: I built an MIT open-source 30s technical AI crawler checker — free, no signup, exports tailored robots.txt & /llms.txt fixes: ${auditUrl} | 60-site open benchmark: ${benchUrl})`;
}

export function splitRadarTerms(query: string, maxTerms = 3): string[] {
  const parts = query
    .split(/\s+OR\s+/i)
    .map((p) => p.replace(/^["']+|["']+$/g, "").trim())
    .filter((p) => p.length >= 2);
  const seen = new Set<string>();
  const out: string[] = [];
  for (const p of parts) {
    const key = p.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      out.push(p);
    }
    if (out.length >= maxTerms) break;
  }
  return out.length > 0 ? out : ["llms.txt", "GPTBot", "generative engine optimization"];
}

export function isRelevantGeoThread(title: string, snippet = ""): boolean {
  const titleText = title.trim();
  const combined = `${titleText} ${snippet}`.trim();
  if (!titleText) return false;

  // High-confidence GEO / AI crawler / AI visibility signals in title or combined text
  const strongRx =
    /llms\.txt|oai-searchbot|gptbot|perplexitybot|claudebot|generative engine optimi[sz]ation|ai search visibility|ai visibility|profound|otterly|peec ai|athenahq|scrunch|\bgeo\b.{0,28}(seo|ai|search|citation|visibility|tool|optimi[sz]|优化|收录|权重|工具)|(seo|geo|cite|cited|citation|rank|ranking|visibility|appear|recommend|crawl|crawler|index|indexed|收录|排名|爬虫|robots\.txt|json-ld|schema\.org|canonical|sitemap|搜不到).{0,48}(ai|llm|chatgpt|perplexity|claude|deepseek|豆包|元宝|kimi|geo)|(ai|llm|chatgpt|perplexity|claude|deepseek|豆包|元宝|kimi).{0,48}(seo|geo|cite|cited|citation|rank|ranking|visibility|crawl|crawler|index|indexed|robots\.txt|llms\.txt|收录|排名|推荐.*(官网|产品|公司|品牌)|官网.*推荐|搜不到)/i;

  return strongRx.test(combined);
}

interface RawCandidate {
  externalId: string;
  platform: RadarPlatform;
  title: string;
  url: string;
  author: string;
  snippet: string;
  publishedAt: string;
}

async function fetchHackerNewsSingle(term: string): Promise<RawCandidate[]> {
  try {
    const url = `https://hn.algolia.com/api/v1/search_by_date?query=${encodeURIComponent(term)}&tags=(story,ask_hn)&hitsPerPage=6`;
    const res = await fetch(url, {
      headers: { "User-Agent": "WorkAgent GEO-DemandRadar/6.9" },
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return [];
    const data = (await res.json()) as {
      hits?: Array<{
        objectID?: string;
        title?: string;
        story_title?: string;
        story_text?: string;
        url?: string;
        author?: string;
        created_at?: string;
      }>;
    };
    return (data.hits || [])
      .filter((h) => Boolean(h.title || h.story_title))
      .map((h) => ({
        externalId: `hn:${h.objectID}`,
        platform: "hackernews" as const,
        title: String(h.title || h.story_title || "").trim(),
        url: `https://news.ycombinator.com/item?id=${encodeURIComponent(String(h.objectID || ""))}`,
        author: String(h.author || ""),
        snippet: String(h.story_text || h.url || "").replace(/<[^>]+>/g, " ").slice(0, 260),
        publishedAt: String(h.created_at || new Date().toISOString()),
      }));
  } catch {
    return [];
  }
}

async function fetchHackerNews(query: string): Promise<RawCandidate[]> {
  const terms = splitRadarTerms(query, 3);
  const batches = await Promise.all(terms.map((t) => fetchHackerNewsSingle(t)));
  const seen = new Set<string>();
  const out: RawCandidate[] = [];
  for (const batch of batches) {
    for (const item of batch) {
      if (seen.has(item.externalId)) continue;
      if (!isRelevantGeoThread(item.title, item.snippet)) continue;
      seen.add(item.externalId);
      out.push(item);
    }
  }
  return out.slice(0, 12);
}

async function fetchGitHubIssuesSingle(term: string): Promise<RawCandidate[]> {
  try {
    const q = `"${term.replace(/"/g, "")}" in:title is:issue state:open`;
    const url = `https://api.github.com/search/issues?q=${encodeURIComponent(q)}&sort=updated&order=desc&per_page=6`;
    const res = await fetch(url, {
      headers: {
        "User-Agent": "WorkAgent GEO-DemandRadar/6.9",
        Accept: "application/vnd.github+json",
      },
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return [];
    const data = (await res.json()) as {
      items?: Array<{
        id?: number;
        title?: string;
        html_url?: string;
        body?: string;
        user?: { login?: string };
        updated_at?: string;
        created_at?: string;
      }>;
    };
    return (data.items || [])
      .filter((it) => Boolean(it.title && it.html_url))
      .map((it) => ({
        externalId: `gh:${it.id}`,
        platform: "github" as const,
        title: String(it.title || "").trim(),
        url: String(it.html_url || ""),
        author: String(it.user?.login || ""),
        snippet: String(it.body || "").replace(/\s+/g, " ").slice(0, 260),
        publishedAt: String(it.updated_at || it.created_at || new Date().toISOString()),
      }));
  } catch {
    return [];
  }
}

async function fetchGitHubIssues(query: string): Promise<RawCandidate[]> {
  const terms = splitRadarTerms(query, 2);
  const batches = await Promise.all(terms.map((t) => fetchGitHubIssuesSingle(t)));
  const seen = new Set<string>();
  const out: RawCandidate[] = [];
  for (const batch of batches) {
    for (const item of batch) {
      if (seen.has(item.externalId)) continue;
      if (!isRelevantGeoThread(item.title, item.snippet)) continue;
      seen.add(item.externalId);
      out.push(item);
    }
  }
  return out.slice(0, 10);
}

async function fetchRedditSearch(query: string): Promise<RawCandidate[]> {
  try {
    const url = `https://www.reddit.com/search.json?q=${encodeURIComponent(query)}&sort=new&t=month&limit=10`;
    const res = await fetch(url, {
      headers: { "User-Agent": "WorkAgent GEOStudio/6.9 (+https://geo.workagentpro.com)" },
      signal: AbortSignal.timeout(7000),
    });
    if (!res.ok) return [];
    const data = (await res.json()) as {
      data?: {
        children?: Array<{
          data?: {
            id?: string;
            title?: string;
            selftext?: string;
            permalink?: string;
            subreddit?: string;
            author?: string;
            created_utc?: number;
          };
        }>;
      };
    };
    return (data.data?.children || [])
      .map((c) => c.data)
      .filter(
        (d): d is NonNullable<typeof d> =>
          Boolean(d?.title && d?.permalink) &&
          isRelevantGeoThread(String(d?.title || ""), String(d?.selftext || ""))
      )
      .map((d) => ({
        externalId: `reddit:${d.id}`,
        platform: "reddit" as const,
        title: `[r/${d.subreddit || "reddit"}] ${String(d.title || "").trim()}`,
        url: `https://www.reddit.com${d.permalink}`,
        author: String(d.author || ""),
        snippet: String(d.selftext || "").replace(/\s+/g, " ").slice(0, 260),
        publishedAt: d.created_utc
          ? new Date(d.created_utc * 1000).toISOString()
          : new Date().toISOString(),
      }));
  } catch {
    return [];
  }
}

async function fetchDevToDiscussions(): Promise<RawCandidate[]> {
  try {
    const urls = [
      "https://dev.to/api/articles?tag=seo&per_page=20",
      "https://dev.to/api/articles?tag=ai&per_page=25",
    ];
    const batches = await Promise.all(
      urls.map(async (u) => {
        const res = await fetch(u, {
          headers: { "User-Agent": "WorkAgent GEO-DemandRadar/6.9" },
          signal: AbortSignal.timeout(7000),
        });
        if (!res.ok) return [];
        return (await res.json()) as Array<{
          id?: number;
          title?: string;
          url?: string;
          description?: string;
          published_at?: string;
          user?: { username?: string };
        }>;
      })
    );
    const seen = new Set<number>();
    const out: RawCandidate[] = [];
    for (const rows of batches) {
      for (const r of rows) {
        if (!r.id || seen.has(r.id)) continue;
        if (r.user?.username === "geopulse_research") continue;
        if (!isRelevantGeoThread(String(r.title || ""), String(r.description || ""))) continue;
        seen.add(r.id);
        out.push({
          externalId: `devto:${r.id}`,
          platform: "devto" as const,
          title: String(r.title || "").trim(),
          url: String(r.url || ""),
          author: String(r.user?.username || ""),
          snippet: String(r.description || "").slice(0, 260),
          publishedAt: String(r.published_at || new Date().toISOString()),
        });
      }
    }
    return out.slice(0, 10);
  } catch {
    return [];
  }
}

async function fetchV2exTopics(): Promise<RawCandidate[]> {
  try {
    const res = await fetch("https://www.v2ex.com/api/topics/latest.json", {
      headers: { "User-Agent": "WorkAgent GEO-DemandRadar/6.9" },
      signal: AbortSignal.timeout(7000),
    });
    if (!res.ok) return [];
    const rows = (await res.json()) as Array<{
      id?: number;
      title?: string;
      url?: string;
      content?: string;
      created?: number;
      member?: { username?: string };
    }>;
    return rows
      .filter((r) => isRelevantGeoThread(String(r.title || ""), String(r.content || "")))
      .slice(0, 8)
      .map((r) => ({
        externalId: `v2ex:${r.id}`,
        platform: "v2ex" as const,
        title: String(r.title || "").trim(),
        url: String(r.url || `https://www.v2ex.com/t/${r.id}`),
        author: String(r.member?.username || ""),
        snippet: String(r.content || "").replace(/\s+/g, " ").slice(0, 260),
        publishedAt: r.created ? new Date(r.created * 1000).toISOString() : new Date().toISOString(),
      }));
  } catch {
    return [];
  }
}

export function listDemandRadarItems(params?: {
  status?: string;
  platform?: string;
  language?: string;
  limit?: number;
}): DemandRadarItem[] {
  const where: string[] = [];
  const args: Array<string | number> = [];
  if (params?.status && ["new", "replied", "skipped"].includes(params.status)) {
    where.push("status = ?");
    args.push(params.status);
  }
  if (
    params?.platform &&
    ["hackernews", "github", "reddit", "devto", "v2ex"].includes(params.platform)
  ) {
    where.push("platform = ?");
    args.push(params.platform);
  }
  if (params?.language && ["en", "zh", "ja"].includes(params.language)) {
    where.push("language = ?");
    args.push(params.language);
  }
  const limit = Math.max(1, Math.min(200, params?.limit || 80));
  const sql = `SELECT * FROM demand_radar_items ${where.length ? `WHERE ${where.join(" AND ")}` : ""} ORDER BY CASE WHEN status = 'new' THEN 0 WHEN status = 'replied' THEN 1 ELSE 2 END, intent_score DESC, published_at DESC LIMIT ?`;
  const rows = getDb().prepare(sql).all(...args, limit);
  return rows.map(mapRadarRow);
}

/**
 * Repairs any historical Japanese threads (containing Hiragana/Katakana) that were
 * previously tagged as 'zh' or 'en' and updates their untouched 'new' reply drafts.
 */
export function repairJapaneseRadarItems(baseUrl?: string): number {
  const db = getDb();
  const rows = db
    .prepare("SELECT * FROM demand_radar_items WHERE language != 'ja'")
    .all() as Array<Record<string, unknown>>;
  let repaired = 0;
  const now = new Date().toISOString();
  const updateAll = db.prepare(
    "UPDATE demand_radar_items SET language = 'ja', reply_draft = ?, updated_at = ? WHERE id = ?"
  );
  const updateLangOnly = db.prepare(
    "UPDATE demand_radar_items SET language = 'ja', updated_at = ? WHERE id = ?"
  );
  for (const r of rows) {
    const title = String(r.title || "");
    const snippet = String(r.snippet || "");
    if (!/[\u3040-\u30ff]{2,}/.test(`${title} ${snippet}`)) continue;
    if (String(r.status) === "new") {
      const jaDraft = buildValueFirstReplyDraft({
        platform: String(r.platform) as RadarPlatform,
        title,
        snippet,
        language: "ja",
        baseUrl,
      });
      updateAll.run(jaDraft, now, String(r.id));
    } else {
      updateLangOnly.run(now, String(r.id));
    }
    repaired += 1;
  }
  return repaired;
}

export async function runLiveDemandRadarScan(params: {
  presetId?: string;
  customQuery?: string;
  scanAllPresets?: boolean;
  baseUrl?: string;
}): Promise<{
  scannedCount: number;
  addedCount: number;
  repairedJapaneseCount: number;
  byPlatform: Record<string, number>;
  items: DemandRadarItem[];
}> {
  const repairedJapaneseCount = repairJapaneseRadarItems(params.baseUrl);

  const queries = params.scanAllPresets
    ? RADAR_PRESETS.map((p) => p.queryEn)
    : [
        (params.customQuery || "").trim() ||
          (RADAR_PRESETS.find((p) => p.id === params.presetId) || RADAR_PRESETS[0]).queryEn,
      ];

  const [hnBatches, ghBatches, redditBatches, devto, v2ex] = await Promise.all([
    Promise.all(queries.map((q) => fetchHackerNews(q))),
    Promise.all(queries.map((q) => fetchGitHubIssues(q))),
    Promise.all(queries.map((q) => fetchRedditSearch(q))),
    fetchDevToDiscussions(),
    fetchV2exTopics(),
  ]);

  const dedupe = (list: RawCandidate[]) => {
    const seen = new Set<string>();
    return list.filter((it) => {
      if (seen.has(it.externalId)) return false;
      seen.add(it.externalId);
      return true;
    });
  };

  const hn = dedupe(hnBatches.flat());
  const gh = dedupe(ghBatches.flat());
  const reddit = dedupe(redditBatches.flat());

  const all: RawCandidate[] = [...hn, ...gh, ...reddit, ...devto, ...v2ex];
  const byPlatform: Record<string, number> = {
    hackernews: hn.length,
    github: gh.length,
    reddit: reddit.length,
    devto: devto.length,
    v2ex: v2ex.length,
  };

  const db = getDb();
  const now = new Date().toISOString();
  const insertStmt = db.prepare(`
    INSERT OR IGNORE INTO demand_radar_items (
      id, external_id, platform, title, url, author, snippet, matched_keyword,
      intent_score, language, reply_draft, status, published_at, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'new', ?, ?, ?)
  `);

  let addedCount = 0;
  for (const item of all) {
    if (!item.title || !item.url) continue;
    const scored = scoreDemandIntent({
      title: item.title,
      snippet: item.snippet,
      publishedAt: item.publishedAt,
    });
    const draft = buildValueFirstReplyDraft({
      platform: item.platform,
      title: item.title,
      snippet: item.snippet,
      language: scored.language,
      baseUrl: params.baseUrl,
    });
    const res = insertStmt.run(
      newId("rad"),
      item.externalId,
      item.platform,
      item.title.slice(0, 240),
      item.url.slice(0, 500),
      item.author.slice(0, 80),
      item.snippet.slice(0, 320),
      scored.matchedKeyword,
      scored.score,
      scored.language,
      draft,
      item.publishedAt,
      now,
      now
    );
    if (Number(res.changes || 0) > 0) addedCount += 1;
  }

  return {
    scannedCount: all.length,
    addedCount,
    repairedJapaneseCount,
    byPlatform,
    items: listDemandRadarItems({ limit: 80 }),
  };
}

export function updateDemandRadarItem(params: {
  id: string;
  status?: RadarStatus;
  replyDraft?: string;
}): DemandRadarItem | null {
  const db = getDb();
  const existing = db.prepare("SELECT * FROM demand_radar_items WHERE id = ?").get(params.id);
  if (!existing) return null;
  const nextStatus = params.status || String(existing.status || "new");
  const nextDraft =
    params.replyDraft !== undefined ? params.replyDraft : String(existing.reply_draft || "");
  db.prepare(
    "UPDATE demand_radar_items SET status = ?, reply_draft = ?, updated_at = ? WHERE id = ?"
  ).run(nextStatus, nextDraft, new Date().toISOString(), params.id);
  const updated = db.prepare("SELECT * FROM demand_radar_items WHERE id = ?").get(params.id);
  return updated ? mapRadarRow(updated) : null;
}

export function deleteDemandRadarItem(id: string): boolean {
  const res = getDb().prepare("DELETE FROM demand_radar_items WHERE id = ?").run(id);
  return Number(res.changes || 0) > 0;
}
