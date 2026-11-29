import type { AcquisitionAttribution } from "@/types/geo";

export const EMPTY_ATTRIBUTION: AcquisitionAttribution = {
  source: "",
  medium: "",
  campaign: "",
  referrerHost: "",
};

function cleanToken(value: unknown, maxLen = 48): string {
  if (typeof value !== "string") return "";
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._-]/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, maxLen);
}

export function extractReferrerHost(value?: unknown): string {
  if (typeof value !== "string") return "";
  const trimmed = value.trim();
  if (!trimmed) return "";
  try {
    const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    const parsed = new URL(candidate);
    if (!["http:", "https:"].includes(parsed.protocol)) return "";
    const host = parsed.hostname.toLowerCase().replace(/\.$/, "");
    if (!host || !/^[a-z0-9.-]+$/.test(host) || host.length > 120) return "";
    return host;
  } catch {
    return "";
  }
}

/**
 * Sanitizes self-reported UTM / referrer host attribution.
 * Never retains full query strings, tokens, paths, or personal identifiers.
 */
export function sanitizeAttribution(
  input: unknown,
  referrerUrl?: string | null
): AcquisitionAttribution {
  const obj =
    input && typeof input === "object" && !Array.isArray(input)
      ? (input as Record<string, unknown>)
      : {};
  const referrerHost =
    extractReferrerHost(obj.referrerHost) || extractReferrerHost(referrerUrl);
  return {
    source: cleanToken(obj.source ?? obj.utm_source),
    medium: cleanToken(obj.medium ?? obj.utm_medium),
    campaign: cleanToken(obj.campaign ?? obj.utm_campaign),
    referrerHost,
  };
}

export function hasAttribution(a?: Partial<AcquisitionAttribution> | null): boolean {
  if (!a) return false;
  return Boolean(a.source || a.medium || a.campaign || a.referrerHost);
}
