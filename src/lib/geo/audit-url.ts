/**
 * Tolerant URL sanitizer for public GEO website audits.
 * Fixes common real-world copy-paste issues from WeChat / mobile keyboards:
 * - Zero-width spaces & leading/trailing whitespace
 * - Full-width punctuation (：／．。－) and Chinese quotes/brackets
 * - Pasted prose containing a domain or URL (e.g. "官网：www.lgcdz.com 帮测")
 * - Missing protocol (auto-prepends https:// while signaling fallback eligibility)
 */
export interface NormalizedAuditUrl {
  url: string;
  explicitProtocol: boolean;
}

function toHalfWidthUrlChars(input: string): string {
  return input
    .replace(/[\u200B-\u200D\uFEFF\u00A0]/g, " ")
    .replace(/[\uFF01-\uFF5E]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xfee0))
    .replace(/[。．｡]/g, ".")
    .replace(/[／]/g, "/")
    .replace(/[：]/g, ":");
}

export function normalizeAuditUrlInput(rawInput: string): NormalizedAuditUrl {
  const half = toHalfWidthUrlChars(String(rawInput || "")).trim();
  if (!half) {
    throw new Error("请输入要体检的官网网址（例如 example.com 或 https://example.com）");
  }

  // Normalize broken scheme typos like "https: //foo.com" or "http;//foo.com"
  const fixedScheme = half
    .replace(/\b(https?)\s*[:;]\s*\/{1,3}/gi, (_, proto: string) => `${proto.toLowerCase()}://`)
    .replace(/\b(https?):\/\/\s+/gi, (_, proto: string) => `${proto.toLowerCase()}://`);

  const stripTrailingNoise = (s: string) =>
    s.replace(/^[\s"'`(\[【《「『<]+/, "").replace(/[\s"'`),.;!?，。、；！？）】》」』>]+$/, "");

  // 1. Prefer an explicit http(s):// URL anywhere in the pasted string
  const explicitMatch = fixedScheme.match(/https?:\/\/[^\s"'<>，。、；！？）】》」』]+/i);
  if (explicitMatch?.[0]) {
    const cleaned = stripTrailingNoise(explicitMatch[0]);
    try {
      const parsed = new URL(cleaned);
      if (parsed.hostname && parsed.hostname.includes(".")) {
        return { url: parsed.toString(), explicitProtocol: true };
      }
    } catch {
      // Fall through to domain extraction
    }
  }

  // 2. Otherwise extract the first valid domain (+ optional port/path) from pasted input
  const domainMatch = fixedScheme.match(
    /(?:^|[\s"'`(\[【《「『<:=：])((?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24}(?::\d{2,5})?(?:\/[^\s"'<>，。、；！？）】》」』]*)?)/i
  );
  if (domainMatch?.[1]) {
    const candidate = stripTrailingNoise(domainMatch[1]);
    try {
      const parsed = new URL(`https://${candidate}`);
      return { url: parsed.toString(), explicitProtocol: false };
    } catch {
      // Fall through to friendly error
    }
  }

  // 3. Direct fallback attempt (handles localhost / IP when ALLOW_LOCAL_URLS=true in tests)
  const compact = stripTrailingNoise(fixedScheme.replace(/\s+/g, ""));
  const hasExplicit = /^https?:\/\//i.test(compact);
  const directCandidate = hasExplicit ? compact : `https://${compact}`;
  try {
    const parsed = new URL(directCandidate);
    if (!parsed.hostname) {
      throw new Error("invalid");
    }
    return { url: parsed.toString(), explicitProtocol: hasExplicit };
  } catch {
    throw new Error("网址格式有误，请输入完整域名或网址（例如 www.example.com 或 https://example.com）");
  }
}
