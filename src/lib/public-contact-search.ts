import dns from "node:dns/promises";
import { assertSafeExternalUrl } from "./ssrf";
import { BENCHMARK_OBSERVATIONS } from "./geo/benchmarks-dataset";
import { classifyOutreachEmail } from "./outreach-email-filter";
import { detectWebsiteLanguage, type SiteLanguageCode } from "./geo/site-language";

export type PublicEmailSourceType =
  | "site_homepage"
  | "site_contact_page"
  | "site_legal_page"
  | "site_llms_security"
  | "github_org"
  | "rdap_public"
  | "linkedin_web_search"
  | "web_search";

export interface DiscoveredPublicEmail {
  email: string;
  roleLabel: string;
  sourceType: PublicEmailSourceType;
  sourceLabel: string;
  sourceUrl: string;
  confidence: "high" | "medium";
}

export interface BlockedPublicEmail {
  email: string;
  roleLabel: string;
  blockReason: string;
  sourceLabel: string;
}

export interface PublicContactSearchResult {
  query: string;
  companyName: string;
  domain: string;
  websiteUrl: string;
  siteLanguage: SiteLanguageCode;
  contactPageUrl: string;
  linkedinCompanyUrl: string;
  mailServerProvider: string;
  hasValidMx: boolean;
  contacts: DiscoveredPublicEmail[];
  blockedContacts: BlockedPublicEmail[];
  sourcesChecked: string[];
  quickSearchLinks: Array<{ label: string; url: string }>;
}

const EMAIL_RE = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,14}(?![a-zA-Z0-9_-])/g;
const OBFUSCATED_EMAIL_RE =
  /([a-zA-Z0-9._%+-]{2,40})\s*(?:\[at\]|\(at\)|（at）|\s+at\s+)\s*([a-zA-Z0-9.-]{2,80})\s*(?:\[dot\]|\(dot\)|\.)\s*([a-zA-Z]{2,12})(?![a-zA-Z0-9_-])/gi;

const IGNORED_EMAIL_RE =
  /(@\d+x\.|@\d+\.\d+|@example\.|@sentry\.|@wixpress\.|@domain\.|@test\.|@localhost|@email\.|@yourcompany\.|@company\.|domainsbyproxy|whoisguard|privacyguardian|contactprivacy|identity-protect|withheldforprivacy|proxy\.dreamhost|godaddy\.com|namecheap\.com|\.(?:png|jpe?g|webp|avif|svg|gif|ico|bmp|mp4|mp3|webm|mov|avi|wav|ogg|woff2?|ttf|eot|otf|css|js|mjs|cjs|json|xml|map|pdf|zip)$|noreply@|no-reply@|donotreply@|mailer-daemon@|webpack@|react@)/i;

const LINKEDIN_COMPANY_RE = /https?:\/\/(?:[a-z]{2,3}\.)?linkedin\.com\/company\/[a-zA-Z0-9_%-]+\/?/i;

function classifyEmailRole(email: string): {
  roleLabel: string;
  weight: number;
  sendable: boolean;
  blockReason: string;
} {
  const cls = classifyOutreachEmail(email);
  return {
    roleLabel: cls.roleLabel,
    weight: cls.weight,
    sendable: cls.sendable,
    blockReason: cls.blockReason,
  };
}

export function extractPublicEmailsFromText(text: string): string[] {
  const found = new Set<string>();
  const normalizedText = text
    .replace(/&#64;|%40/gi, "@")
    .replace(/&#46;/gi, ".");

  const plainMatches = normalizedText.match(EMAIL_RE) || [];
  for (const m of plainMatches) {
    const clean = m.trim().replace(/^[.,;:]+|[.,;:]+$/g, "").toLowerCase();
    if (clean.length >= 6 && clean.length <= 80 && !IGNORED_EMAIL_RE.test(clean)) {
      found.add(clean);
    }
  }

  let obf: RegExpExecArray | null;
  OBFUSCATED_EMAIL_RE.lastIndex = 0;
  while ((obf = OBFUSCATED_EMAIL_RE.exec(normalizedText)) !== null) {
    const candidate = `${obf[1]}@${obf[2]}.${obf[3]}`.toLowerCase().trim();
    if (candidate.length >= 6 && candidate.length <= 80 && !IGNORED_EMAIL_RE.test(candidate)) {
      found.add(candidate);
    }
  }

  return Array.from(found);
}

function classifyMxHost(exchange: string): string {
  const h = exchange.toLowerCase();
  if (h.includes("google") || h.includes("gmail") || h.includes("aspmx")) return "Google Workspace";
  if (h.includes("outlook") || h.includes("protection.outlook") || h.includes("microsoft")) {
    return "Microsoft 365";
  }
  if (h.includes("qq.com") || h.includes("exmail")) return "腾讯企业邮";
  if (h.includes("mxhichina") || h.includes("aliyun")) return "阿里企业邮";
  if (h.includes("163.com") || h.includes("netease") || h.includes("qiye.163")) return "网易企业邮";
  if (h.includes("feishu") || h.includes("larksuite")) return "飞书企业邮";
  if (h.includes("zoho")) return "Zoho Mail";
  if (h.includes("mimecast") || h.includes("proofpoint")) return "企业邮件网关";
  return exchange;
}

async function checkDomainMx(domain: string): Promise<{ hasValidMx: boolean; provider: string }> {
  try {
    const records = await Promise.race([
      dns.resolveMx(domain),
      new Promise<never>((_, reject) => setTimeout(() => reject(new Error("mx_timeout")), 2500)),
    ]);
    if (!Array.isArray(records) || records.length === 0) {
      return { hasValidMx: false, provider: "未检测到 MX 邮件服务器" };
    }
    const primary = [...records].sort((a, b) => a.priority - b.priority)[0];
    return {
      hasValidMx: true,
      provider: classifyMxHost(primary.exchange || ""),
    };
  } catch {
    return { hasValidMx: false, provider: "MX 暂不可达" };
  }
}

function looksLikeDomainOrUrl(input: string): boolean {
  const clean = input.trim();
  if (/^https?:\/\//i.test(clean)) return true;
  return /^[a-z0-9-]+(\.[a-z0-9-]+)+(\/.*)?$/i.test(clean);
}

async function resolveCompanyToDomain(query: string): Promise<{
  companyName: string;
  websiteUrl: string;
  domain: string;
  githubOrgEmail?: string;
  githubOrgUrl?: string;
}> {
  const clean = query.trim();
  if (looksLikeDomainOrUrl(clean)) {
    const normalized = /^https?:\/\//i.test(clean) ? clean : `https://${clean}`;
    const parsed = assertSafeExternalUrl(normalized);
    const domain = parsed.hostname.replace(/^www\./i, "").toLowerCase();
    return {
      companyName: domain,
      websiteUrl: parsed.origin,
      domain,
    };
  }

  // 1. Check built-in 200+ benchmark dataset by company name or domain fragment
  const lower = clean.toLowerCase();
  const benchmarkMatch = BENCHMARK_OBSERVATIONS.find(
    (b) =>
      b.name.toLowerCase().includes(lower) ||
      b.domain.toLowerCase().includes(lower)
  );
  if (benchmarkMatch) {
    const parsed = assertSafeExternalUrl(`https://${benchmarkMatch.domain}`);
    return {
      companyName: benchmarkMatch.name,
      websiteUrl: parsed.origin,
      domain: parsed.hostname.replace(/^www\./i, "").toLowerCase(),
    };
  }

  // 2. Try official GitHub Public Organization Search API
  try {
    const searchRes = await fetch(
      `https://api.github.com/search/users?q=${encodeURIComponent(clean)}+type:org&per_page=3`,
      {
        headers: {
          Accept: "application/vnd.github+json",
          "User-Agent": "WorkAgentGEO-PublicContactLookup/1.0",
        },
        signal: AbortSignal.timeout(4500),
      }
    );
    if (searchRes.ok) {
      const json = (await searchRes.json()) as { items?: Array<{ login?: string }> };
      const topLogin = json.items?.[0]?.login;
      if (topLogin) {
        const orgRes = await fetch(`https://api.github.com/orgs/${encodeURIComponent(topLogin)}`, {
          headers: {
            Accept: "application/vnd.github+json",
            "User-Agent": "WorkAgentGEO-PublicContactLookup/1.0",
          },
          signal: AbortSignal.timeout(4500),
        });
        if (orgRes.ok) {
          const org = (await orgRes.json()) as {
            name?: string;
            blog?: string;
            email?: string;
            html_url?: string;
          };
          if (org.blog?.trim()) {
            const blogNorm = /^https?:\/\//i.test(org.blog.trim())
              ? org.blog.trim()
              : `https://${org.blog.trim()}`;
            try {
              const parsed = assertSafeExternalUrl(blogNorm);
              return {
                companyName: org.name?.trim() || clean,
                websiteUrl: parsed.origin,
                domain: parsed.hostname.replace(/^www\./i, "").toLowerCase(),
                githubOrgEmail: org.email?.trim() || undefined,
                githubOrgUrl: org.html_url || `https://github.com/${topLogin}`,
              };
            } catch {
              // ignore unsafe blog URL
            }
          }
        }
      }
    }
  } catch {
    // ignore GitHub search network error
  }

  throw new Error(
    `暂未从公开组织库自动匹配到「${clean}」的官网域名，请直接输入该公司官网域名（例如 company.com）进行全网公开邮箱检索`
  );
}

async function fetchPublicPageText(url: string): Promise<string | null> {
  try {
    assertSafeExternalUrl(url);
    const res = await fetch(url, {
      method: "GET",
      headers: {
        "User-Agent": "WorkAgentGEO-PublicAudit/1.0 (+https://geo.workagentpro.com)",
        Accept: "text/html,text/plain,application/xhtml+xml",
      },
      signal: AbortSignal.timeout(4500),
    });
    if (!res.ok) return null;
    const ct = (res.headers.get("content-type") || "").toLowerCase();
    if (ct && !/(html|text|json|xml)/.test(ct)) return null;
    return (await res.text()).slice(0, 220_000);
  } catch {
    return null;
  }
}

async function searchOptionalWebApiEmails(params: {
  domain: string;
  companyName: string;
}): Promise<Array<{ email: string; sourceUrl: string; sourceLabel: string; isLinkedIn?: boolean }>> {
  const results: Array<{ email: string; sourceUrl: string; sourceLabel: string; isLinkedIn?: boolean }> = [];
  const serperKey = process.env.SERPER_API_KEY?.trim();
  const braveKey = process.env.BRAVE_SEARCH_API_KEY?.trim();

  const queries = [
    {
      q: `"@${params.domain}" OR (site:${params.domain} contact email)`,
      isLinkedIn: false,
    },
    {
      q: `site:linkedin.com/company ("${params.domain}" OR "${params.companyName}") ("@${params.domain}" OR email OR contact)`,
      isLinkedIn: true,
    },
  ];

  if (serperKey) {
    for (const itemQ of queries) {
      try {
        const res = await fetch("https://google.serper.dev/search", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-API-KEY": serperKey,
          },
          body: JSON.stringify({ q: itemQ.q, num: 6 }),
          signal: AbortSignal.timeout(5000),
        });
        if (res.ok) {
          const data = (await res.json()) as {
            organic?: Array<{ link?: string; snippet?: string; title?: string }>;
          };
          for (const item of data.organic || []) {
            const emails = extractPublicEmailsFromText(`${item.title || ""} ${item.snippet || ""}`);
            for (const email of emails) {
              results.push({
                email,
                sourceUrl: item.link || `https://${params.domain}`,
                sourceLabel: itemQ.isLinkedIn
                  ? "领英公开公司主页索引"
                  : "全网搜索公开索引 (Google)",
                isLinkedIn: itemQ.isLinkedIn,
              });
            }
          }
        }
      } catch {
        // ignore optional search error
      }
    }
  } else if (braveKey) {
    for (const itemQ of queries) {
      try {
        const res = await fetch(
          `https://api.search.brave.com/res/v1/web/search?q=${encodeURIComponent(itemQ.q)}&count=6`,
          {
            headers: {
              Accept: "application/json",
              "X-Subscription-Token": braveKey,
            },
            signal: AbortSignal.timeout(5000),
          }
        );
        if (res.ok) {
          const data = (await res.json()) as {
            web?: { results?: Array<{ url?: string; description?: string; title?: string }> };
          };
          for (const item of data.web?.results || []) {
            const emails = extractPublicEmailsFromText(
              `${item.title || ""} ${item.description || ""}`
            );
            for (const email of emails) {
              results.push({
                email,
                sourceUrl: item.url || `https://${params.domain}`,
                sourceLabel: itemQ.isLinkedIn
                  ? "领英公开公司主页索引"
                  : "全网搜索公开索引 (Brave)",
                isLinkedIn: itemQ.isLinkedIn,
              });
            }
          }
        }
      } catch {
        // ignore optional search error
      }
    }
  }

  return results;
}

async function queryPublicRdapEmails(domain: string): Promise<string[]> {
  try {
    const res = await fetch(`https://rdap.org/domain/${encodeURIComponent(domain)}`, {
      headers: {
        Accept: "application/rdap+json, application/json",
        "User-Agent": "WorkAgentGEO-PublicContactLookup/1.0",
      },
      signal: AbortSignal.timeout(3500),
    });
    if (!res.ok) return [];
    const txt = (await res.text()).slice(0, 60_000);
    return extractPublicEmailsFromText(txt).filter(
      (e) => e.endsWith(`@${domain}`) || e.endsWith(`.${domain}`)
    );
  } catch {
    return [];
  }
}

async function queryGitHubPublicOrgEmails(domain: string): Promise<
  Array<{ email: string; sourceUrl: string }>
> {
  const brandSlug = domain.split(".")[0]?.toLowerCase() || "";
  if (!brandSlug || brandSlug.length < 2) return [];
  const out: Array<{ email: string; sourceUrl: string }> = [];

  try {
    // Direct org lookup by domain brand slug
    const res = await fetch(`https://api.github.com/orgs/${encodeURIComponent(brandSlug)}`, {
      headers: {
        Accept: "application/vnd.github+json",
        "User-Agent": "WorkAgentGEO-PublicContactLookup/1.0",
      },
      signal: AbortSignal.timeout(4000),
    });
    if (res.ok) {
      const org = (await res.json()) as {
        email?: string | null;
        blog?: string | null;
        html_url?: string;
      };
      const blogMatches =
        !org.blog || org.blog.toLowerCase().includes(domain) || org.email?.toLowerCase().includes(domain);
      if (org.email && blogMatches && !IGNORED_EMAIL_RE.test(org.email)) {
        out.push({
          email: org.email.trim().toLowerCase(),
          sourceUrl: org.html_url || `https://github.com/${brandSlug}`,
        });
      }
    }
  } catch {
    // ignore GitHub API timeout or rate limit
  }

  return out;
}

/**
 * Multi-source SSRF-safe public business email discovery:
 * 1. Official website homepage + discovered contact/about/privacy/terms/press links + mailto/JSON-LD
 * 2. Official /llms.txt & /.well-known/security.txt
 * 3. GitHub Public Organization profile API
 * 4. Optional Serper / Brave public web search API (when configured in server .env)
 * 5. DNS MX verification to confirm the domain actively receives email
 */
export async function searchPublicBusinessContacts(
  rawQuery: string
): Promise<PublicContactSearchResult> {
  const query = rawQuery.trim();
  if (!query || query.length < 2) {
    throw new Error("请输入公司名称或官网域名（例如 company.com）");
  }

  const resolved = await resolveCompanyToDomain(query);
  const { websiteUrl, domain, companyName } = resolved;
  const sourcesChecked: string[] = [];
  const emailMap = new Map<string, DiscoveredPublicEmail>();

  const registerEmail = (
    email: string,
    sourceType: PublicEmailSourceType,
    sourceLabel: string,
    sourceUrl: string
  ) => {
    const clean = email.trim().toLowerCase();
    if (!clean || IGNORED_EMAIL_RE.test(clean)) return;
    const sameDomain = clean.endsWith(`@${domain}`) || clean.endsWith(`.${domain}`);
    const role = classifyEmailRole(clean);
    const confidence: "high" | "medium" = sameDomain ? "high" : "medium";
    const existing = emailMap.get(clean);
    // Keep highest-trust source when seen multiple times
    if (!existing || (existing.confidence === "medium" && confidence === "high")) {
      emailMap.set(clean, {
        email: clean,
        roleLabel: role.roleLabel,
        sourceType,
        sourceLabel,
        sourceUrl,
        confidence,
      });
    }
  };

  if (resolved.githubOrgEmail) {
    registerEmail(
      resolved.githubOrgEmail,
      "github_org",
      "GitHub 官方组织公开资料",
      resolved.githubOrgUrl || `https://github.com/${domain.split(".")[0]}`
    );
  }

  // 1. Fetch homepage + MX + GitHub org + RDAP + optional web/LinkedIn search concurrently
  const [homeHtml, mxInfo, ghEmails, rdapEmails, webEmails] = await Promise.all([
    fetchPublicPageText(websiteUrl),
    checkDomainMx(domain),
    queryGitHubPublicOrgEmails(domain),
    queryPublicRdapEmails(domain),
    searchOptionalWebApiEmails({ domain, companyName }),
  ]);

  sourcesChecked.push(`官网首页 (${websiteUrl})`);
  for (const g of ghEmails) {
    registerEmail(g.email, "github_org", "GitHub 官方组织公开资料", g.sourceUrl);
  }
  if (ghEmails.length > 0) sourcesChecked.push("GitHub 公开组织档案");

  for (const rEmail of rdapEmails) {
    registerEmail(
      rEmail,
      "rdap_public",
      "IANA RDAP 公开域名注册信息",
      `https://rdap.org/domain/${domain}`
    );
  }
  if (rdapEmails.length > 0) sourcesChecked.push("RDAP 域名公开注册信息");

  for (const w of webEmails) {
    registerEmail(
      w.email,
      w.isLinkedIn ? "linkedin_web_search" : "web_search",
      w.sourceLabel,
      w.sourceUrl
    );
  }
  if (webEmails.length > 0) sourcesChecked.push("全网/领英公开搜索索引");

  // Discover real contact/about/privacy links & official LinkedIn company URL from homepage HTML
  const discoveredSubUrls = new Set<string>();
  let contactPageUrl = "";
  let linkedinCompanyUrl = "";
  if (homeHtml) {
    const liMatch = homeHtml.match(LINKEDIN_COMPANY_RE);
    if (liMatch?.[0]) linkedinCompanyUrl = liMatch[0];

    for (const email of extractPublicEmailsFromText(homeHtml)) {
      registerEmail(email, "site_homepage", "官网首页公开信息", websiteUrl);
    }

    const linkRe = /href=["']([^"'#]+)["']/gi;
    let m: RegExpExecArray | null;
    while ((m = linkRe.exec(homeHtml)) !== null) {
      const href = m[1].trim();
      if (/^mailto:/i.test(href)) {
        const mailtoAddr = href.replace(/^mailto:/i, "").split("?")[0].trim();
        for (const email of extractPublicEmailsFromText(mailtoAddr)) {
          registerEmail(email, "site_homepage", "官网首页 mailto 链接", websiteUrl);
        }
        continue;
      }
      if (/(contact|about|support|help|press|media|privacy|terms|legal|company|impressum|lianxi|guanyu)/i.test(href)) {
        try {
          const full = new URL(href, websiteUrl);
          if (full.origin === websiteUrl) {
            const cleanUrl = `${full.origin}${full.pathname}`;
            discoveredSubUrls.add(cleanUrl);
            if (!contactPageUrl && /(contact|lianxi)/i.test(full.pathname)) {
              contactPageUrl = cleanUrl;
            }
          }
        } catch {
          // ignore malformed href
        }
      }
    }
  }

  // Standard business contact/about/partner/press paths (avoiding privacy/security pages that only hold spam-risk compliance mailboxes)
  const standardPaths = [
    `${websiteUrl}/contact`,
    `${websiteUrl}/contact-us`,
    `${websiteUrl}/about`,
    `${websiteUrl}/about-us`,
    `${websiteUrl}/partners`,
    `${websiteUrl}/press`,
    `${websiteUrl}/company`,
    `${websiteUrl}/llms.txt`,
  ];
  const subTargets = Array.from(new Set([...discoveredSubUrls, ...standardPaths])).slice(0, 8);

  const subResults = await Promise.all(
    subTargets.map(async (url) => ({ url, text: await fetchPublicPageText(url) }))
  );

  for (const { url, text } of subResults) {
    if (!text) continue;
    if (!linkedinCompanyUrl) {
      const liSub = text.match(LINKEDIN_COMPANY_RE);
      if (liSub?.[0]) linkedinCompanyUrl = liSub[0];
    }
    const lowerPath = new URL(url).pathname.toLowerCase();
    if (!contactPageUrl && /(contact|lianxi)/.test(lowerPath)) {
      contactPageUrl = url;
    }
    const sourceType: PublicEmailSourceType =
      lowerPath.includes("llms.txt") || lowerPath.includes("security.txt")
        ? "site_llms_security"
        : /(privacy|terms|legal|impressum)/.test(lowerPath)
          ? "site_legal_page"
          : "site_contact_page";
    const sourceLabel =
      sourceType === "site_llms_security"
        ? `官网 ${lowerPath}`
        : sourceType === "site_legal_page"
          ? "官网隐私/条款公开页"
          : "官网联系/关于页面";
    const emails = extractPublicEmailsFromText(text);
    if (emails.length > 0) {
      sourcesChecked.push(lowerPath);
      for (const email of emails) {
        registerEmail(email, sourceType, sourceLabel, url);
      }
    }
  }

  const siteLanguage = detectWebsiteLanguage({
    html: homeHtml || "",
    domain,
  });

  const allDiscovered = Array.from(emailMap.values());
  const blockedContacts: BlockedPublicEmail[] = [];
  const sendableContacts: DiscoveredPublicEmail[] = [];

  for (const item of allDiscovered) {
    const cls = classifyEmailRole(item.email);
    if (!cls.sendable) {
      blockedContacts.push({
        email: item.email,
        roleLabel: cls.roleLabel,
        blockReason: cls.blockReason,
        sourceLabel: item.sourceLabel,
      });
    } else {
      sendableContacts.push({
        ...item,
        roleLabel: cls.roleLabel,
      });
    }
  }

  const contacts = sendableContacts
    .sort((a, b) => {
      const aDomainBonus = a.email.endsWith(`@${domain}`) || a.email.endsWith(`.${domain}`) ? 100 : 0;
      const bDomainBonus = b.email.endsWith(`@${domain}`) || b.email.endsWith(`.${domain}`) ? 100 : 0;
      const aWeight = aDomainBonus + classifyEmailRole(a.email).weight;
      const bWeight = bDomainBonus + classifyEmailRole(b.email).weight;
      return bWeight - aWeight;
    })
    .slice(0, 12);

  return {
    query,
    companyName,
    domain,
    websiteUrl,
    siteLanguage,
    contactPageUrl: contactPageUrl || `${websiteUrl}/contact`,
    linkedinCompanyUrl,
    mailServerProvider: mxInfo.provider,
    hasValidMx: mxInfo.hasValidMx,
    contacts,
    blockedContacts: blockedContacts.slice(0, 12),
    sourcesChecked: Array.from(new Set(sourcesChecked)),
    quickSearchLinks: [
      {
        label: "Google 搜公开邮箱",
        url: `https://www.google.com/search?q=${encodeURIComponent(`"@${domain}" OR (site:${domain} contact email)`)}`,
      },
      {
        label: "Bing 搜企业联系邮箱",
        url: `https://www.bing.com/search?q=${encodeURIComponent(`"@${domain}" 联系 邮箱 OR contact`)}`,
      },
      ...(linkedinCompanyUrl
        ? [{ label: "领英官方公司主页", url: linkedinCompanyUrl }]
        : []),
      {
        label: "领英搜市场/增长负责人",
        url: `https://www.google.com/search?q=${encodeURIComponent(`site:linkedin.com/in "${companyName}" (CMO OR Marketing OR SEO OR Growth OR Founder)`)}`,
      },
    ],
  };
}
