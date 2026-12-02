import { getDb } from "./db";

export interface IpGeoInfo {
  ip: string;
  countryCode: string;
  countryName: string;
  region: string;
  city: string;
  org: string;
  isp: string;
  isChina: boolean;
  isCloudAsn: boolean;
  resolvedAt: string;
}

const CHINA_CODES = new Set(["CN", "HK", "MO", "TW"]);

const CLOUD_ASN_RE =
  /(amazon|aws|google\s*cloud|google\s*llc|microsoft|azure|digitalocean|hetzner|ovh|linode|akamai|vultr|cloudflare|alibaba|aliyun|tencent|huawei\s*cloud|oracle\s*cloud|fastly|choopa|contabo|scaleway|fly\.io|render|vercel|byteplus|bytedance|ucloud|qcloud|leaseweb|datacamp|m247|packet|zenlayer)/i;

const initializedDbs = new WeakSet<object>();

export function ensureIpGeoSchema(): void {
  const db = getDb();
  if (initializedDbs.has(db)) return;
  db.exec(`
    CREATE TABLE IF NOT EXISTS ip_geo_cache (
      ip TEXT PRIMARY KEY,
      country_code TEXT NOT NULL DEFAULT '',
      country_name TEXT NOT NULL DEFAULT '',
      region TEXT NOT NULL DEFAULT '',
      city TEXT NOT NULL DEFAULT '',
      org TEXT NOT NULL DEFAULT '',
      isp TEXT NOT NULL DEFAULT '',
      is_china INTEGER NOT NULL DEFAULT 0,
      is_cloud_asn INTEGER NOT NULL DEFAULT 0,
      resolved_at TEXT NOT NULL
    );
  `);

  const alterColumns: Array<[string, string]> = [
    ["visitor_sessions", "client_ip TEXT NOT NULL DEFAULT ''"],
    ["visitor_sessions", "country_code TEXT NOT NULL DEFAULT ''"],
    ["visitor_sessions", "country_name TEXT NOT NULL DEFAULT ''"],
    ["visitor_sessions", "city TEXT NOT NULL DEFAULT ''"],
    ["visitor_sessions", "ip_org TEXT NOT NULL DEFAULT ''"],
    ["telemetry_events", "client_ip TEXT NOT NULL DEFAULT ''"],
    ["telemetry_events", "country_code TEXT NOT NULL DEFAULT ''"],
    ["telemetry_events", "country_name TEXT NOT NULL DEFAULT ''"],
    ["outreach_leads", "site_language TEXT NOT NULL DEFAULT ''"],
  ];

  for (const [table, colDef] of alterColumns) {
    try {
      db.exec(`ALTER TABLE ${table} ADD COLUMN ${colDef}`);
    } catch {
      // Column already exists
    }
  }
  initializedDbs.add(db);
}

export function normalizeClientIp(raw?: string | null): string {
  if (!raw) return "";
  const first = raw.split(",")[0]?.trim() || "";
  const cleaned = first.replace(/^::ffff:/i, "");
  if (
    !cleaned ||
    cleaned === "unknown" ||
    cleaned === "::1" ||
    cleaned.startsWith("127.") ||
    cleaned.startsWith("10.") ||
    cleaned.startsWith("192.168.") ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(cleaned) ||
    cleaned.startsWith("fc") ||
    cleaned.startsWith("fd") ||
    cleaned.startsWith("fe80:")
  ) {
    return "";
  }
  return cleaned.slice(0, 64);
}

export function extractPublicClientIp(headers?: Pick<Headers, "get">): string {
  if (!headers) return "";
  const candidates = [
    headers.get("cf-connecting-ip"),
    headers.get("x-real-ip"),
    headers.get("x-forwarded-for"),
  ];
  for (const c of candidates) {
    const clean = normalizeClientIp(c);
    if (clean) return clean;
  }
  return "";
}

export function countryCodeToFlag(code?: string | null): string {
  const c = (code || "").trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(c)) return "🌐";
  return String.fromCodePoint(...Array.from(c).map((ch) => 127397 + ch.charCodeAt(0)));
}

export function isCloudNetwork(org: string, isp: string): boolean {
  return CLOUD_ASN_RE.test(`${org} ${isp}`);
}

export function isLikelyCompanyOrigin(params: {
  countryCode?: string;
  org?: string;
  isp?: string;
  isCloudAsn?: boolean;
  auditedDomain?: string;
}): { isLikelyRealOffice: boolean; reason: string } {
  const org = (params.org || "").trim();
  const isp = (params.isp || "").trim();
  const cloud = params.isCloudAsn ?? isCloudNetwork(org, isp);
  if (!params.countryCode) {
    return { isLikelyRealOffice: false, reason: "" };
  }
  if (cloud) {
    return { isLikelyRealOffice: false, reason: "云服务器/代理机房 IP" };
  }
  const stem = (params.auditedDomain || "")
    .replace(/^www\./i, "")
    .split(".")[0]
    ?.toLowerCase();
  if (stem && stem.length >= 3 && `${org} ${isp}`.toLowerCase().includes(stem)) {
    return {
      isLikelyRealOffice: true,
      reason: `高度匹配：访问网络「${org || isp}」与被测域名一致`,
    };
  }
  return {
    isLikelyRealOffice: true,
    reason: org ? `真实本地/企业网络（${org}）` : "真实本地宽带/移动网络",
  };
}

export function getCachedIpGeo(rawIp: string): IpGeoInfo | null {
  ensureIpGeoSchema();
  const ip = normalizeClientIp(rawIp);
  if (!ip) return null;
  const row = getDb()
    .prepare("SELECT * FROM ip_geo_cache WHERE ip = ?")
    .get(ip) as Record<string, unknown> | undefined;
  if (!row) return null;
  return {
    ip: String(row.ip),
    countryCode: String(row.country_code || ""),
    countryName: String(row.country_name || ""),
    region: String(row.region || ""),
    city: String(row.city || ""),
    org: String(row.org || ""),
    isp: String(row.isp || ""),
    isChina: Boolean(Number(row.is_china || 0)),
    isCloudAsn: Boolean(Number(row.is_cloud_asn || 0)),
    resolvedAt: String(row.resolved_at || ""),
  };
}

export function saveIpGeoCache(info: IpGeoInfo): void {
  ensureIpGeoSchema();
  getDb()
    .prepare(
      `INSERT INTO ip_geo_cache (
        ip, country_code, country_name, region, city, org, isp, is_china, is_cloud_asn, resolved_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(ip) DO UPDATE SET
        country_code = excluded.country_code,
        country_name = excluded.country_name,
        region = excluded.region,
        city = excluded.city,
        org = excluded.org,
        isp = excluded.isp,
        is_china = excluded.is_china,
        is_cloud_asn = excluded.is_cloud_asn,
        resolved_at = excluded.resolved_at`
    )
    .run(
      info.ip,
      info.countryCode,
      info.countryName,
      info.region,
      info.city,
      info.org,
      info.isp,
      info.isChina ? 1 : 0,
      info.isCloudAsn ? 1 : 0,
      info.resolvedAt
    );
}

export async function resolveIpGeo(
  rawIp: string,
  fetchImpl: typeof fetch = fetch
): Promise<IpGeoInfo | null> {
  const ip = normalizeClientIp(rawIp);
  if (!ip) return null;
  const cached = getCachedIpGeo(ip);
  if (cached) return cached;
  if (process.env.NODE_ENV === "test" && fetchImpl === fetch) return null;

  let countryCode = "";
  let countryName = "";
  let region = "";
  let city = "";
  let org = "";
  let isp = "";

  try {
    const res = await fetchImpl(
      `http://ip-api.com/json/${encodeURIComponent(ip)}?fields=status,country,countryCode,regionName,city,isp,org,as`,
      { signal: AbortSignal.timeout(2500) }
    );
    if (res.ok) {
      const data = (await res.json()) as {
        status?: string;
        country?: string;
        countryCode?: string;
        regionName?: string;
        city?: string;
        isp?: string;
        org?: string;
        as?: string;
      };
      if (data.status === "success" && data.countryCode) {
        countryCode = String(data.countryCode).toUpperCase().slice(0, 8);
        countryName = String(data.country || countryCode).slice(0, 80);
        region = String(data.regionName || "").slice(0, 80);
        city = String(data.city || "").slice(0, 80);
        isp = String(data.isp || "").slice(0, 120);
        org = String(data.org || data.as || data.isp || "").slice(0, 140);
      }
    }
  } catch {
    // Fallback to ipwho.is below
  }

  if (!countryCode) {
    try {
      const res2 = await fetchImpl(`https://ipwho.is/${encodeURIComponent(ip)}`, {
        signal: AbortSignal.timeout(2500),
      });
      if (res2.ok) {
        const d2 = (await res2.json()) as {
          success?: boolean;
          country_code?: string;
          country?: string;
          region?: string;
          city?: string;
          connection?: { org?: string; isp?: string };
        };
        if (d2.success && d2.country_code) {
          countryCode = String(d2.country_code).toUpperCase().slice(0, 8);
          countryName = String(d2.country || countryCode).slice(0, 80);
          region = String(d2.region || "").slice(0, 80);
          city = String(d2.city || "").slice(0, 80);
          org = String(d2.connection?.org || d2.connection?.isp || "").slice(0, 140);
          isp = String(d2.connection?.isp || "").slice(0, 120);
        }
      }
    } catch {
      // Give up cleanly
    }
  }

  if (!countryCode) return null;

  const info: IpGeoInfo = {
    ip,
    countryCode,
    countryName,
    region,
    city,
    org,
    isp,
    isChina: CHINA_CODES.has(countryCode),
    isCloudAsn: isCloudNetwork(org, isp),
    resolvedAt: new Date().toISOString(),
  };
  saveIpGeoCache(info);
  return info;
}

/**
 * Resolves up to `limit` unenriched visitor_sessions and telemetry_events IPs in parallel.
 */
export async function enrichRecentVisitorGeo(
  limit = 15,
  fetchImpl: typeof fetch = fetch
): Promise<number> {
  ensureIpGeoSchema();
  const db = getDb();
  const sessRows = db
    .prepare(
      `SELECT DISTINCT client_ip FROM visitor_sessions
       WHERE client_ip != '' AND country_code = ''
       ORDER BY updated_at DESC LIMIT ?`
    )
    .all(limit) as Array<{ client_ip?: string }>;
  const telRows = db
    .prepare(
      `SELECT DISTINCT client_ip FROM telemetry_events
       WHERE client_ip != '' AND country_code = ''
         AND event_type IN ('article_view', 'report_view', 'public_audit')
       ORDER BY created_at DESC LIMIT ?`
    )
    .all(limit) as Array<{ client_ip?: string }>;

  const ipSet = new Set<string>();
  for (const r of [...sessRows, ...telRows]) {
    const clean = normalizeClientIp(r.client_ip);
    if (clean) ipSet.add(clean);
    if (ipSet.size >= limit) break;
  }
  const ips = Array.from(ipSet);
  if (ips.length === 0) return 0;

  let enriched = 0;
  await Promise.all(
    ips.map(async (ip) => {
      const info = await resolveIpGeo(ip, fetchImpl);
      if (!info) return;
      enriched++;
      db.prepare(
        `UPDATE visitor_sessions
         SET country_code = ?, country_name = ?, city = ?, ip_org = ?
         WHERE client_ip = ? AND country_code = ''`
      ).run(info.countryCode, info.countryName, info.city, info.org || info.isp, ip);
      db.prepare(
        `UPDATE telemetry_events
         SET country_code = ?, country_name = ?
         WHERE client_ip = ? AND country_code = ''`
      ).run(info.countryCode, info.countryName, ip);
    })
  );
  return enriched;
}
