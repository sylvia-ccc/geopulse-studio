import { extractPublicClientIp, getCachedIpGeo } from "@/lib/ip-geo";
import type { AuditLocale } from "./audit-localization";

const GREATER_CHINA_CODES = new Set(["CN", "HK", "MO", "TW"]);

/**
 * Resolves the best display locale ("en" | "zh") for a visitor request:
 * 1. Explicit `?lang=en` or `?lang=zh` always wins.
 * 2. Edge/Proxy country headers (`cf-ipcountry`, `x-vercel-ip-country`, `x-geo-country`, `x-country-code`):
 *    any known non-China country automatically gets English ("en").
 * 3. Cached IP Geo lookup for client IP: known overseas IP automatically gets English ("en").
 * 4. Browser `Accept-Language` header: if present and primary language is NOT Chinese (`zh*`),
 *    automatically serves English ("en").
 * 5. Fallback default (when no signal is present, e.g., internal tests): `fallback` ("zh").
 */
export function resolveRequestLocale(
  reqHeaders?: Pick<Headers, "get"> | null,
  explicitLang?: string | null,
  fallback: AuditLocale = "zh"
): AuditLocale {
  const cleanExplicit = (explicitLang || "").trim().toLowerCase();
  if (cleanExplicit === "en") return "en";
  if (cleanExplicit === "zh") return "zh";

  if (!reqHeaders) return fallback;

  const countryHdr = (
    reqHeaders.get("cf-ipcountry") ||
    reqHeaders.get("x-vercel-ip-country") ||
    reqHeaders.get("x-geo-country") ||
    reqHeaders.get("x-country-code") ||
    ""
  )
    .trim()
    .toUpperCase();

  if (countryHdr && /^[A-Z]{2}$/.test(countryHdr) && countryHdr !== "XX" && countryHdr !== "T1") {
    return GREATER_CHINA_CODES.has(countryHdr) ? "zh" : "en";
  }

  const clientIp = extractPublicClientIp(reqHeaders);
  if (clientIp) {
    try {
      const cached = getCachedIpGeo(clientIp);
      if (cached?.countryCode) {
        return cached.isChina ? "zh" : "en";
      }
    } catch {
      // Non-fatal if DB unavailable in isolated unit test
    }
  }

  const acceptLang = (reqHeaders.get("accept-language") || "").trim().toLowerCase();
  if (acceptLang) {
    const primary = acceptLang.split(",")[0]?.split(";")[0]?.trim() || "";
    if (primary && !primary.startsWith("zh")) {
      return "en";
    }
    if (primary.startsWith("zh")) {
      return "zh";
    }
  }

  return fallback;
}
