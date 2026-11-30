import crypto from "node:crypto";

export const INDEXNOW_ENDPOINT = "https://api.indexnow.org/indexnow";
export const INDEXNOW_KEY_PATH = "/geopulse-indexnow.txt";

/**
 * Returns a stable, non-secret 32-char hexadecimal IndexNow verification key
 * for the given public origin. IndexNow keys are intentionally public and served
 * at /{keyLocation} so Bing (ChatGPT Search), Yandex, Seznam, and Naver can
 * verify domain ownership without manual API credentials.
 */
export function getIndexNowKey(baseUrl?: string): string {
  const configured = (process.env.INDEXNOW_KEY || "").trim();
  if (/^[a-zA-Z0-9-]{8,128}$/.test(configured)) {
    return configured;
  }
  const raw = (baseUrl || process.env.APP_URL || "https://geo.workagentpro.com").trim();
  let host = "geo.workagentpro.com";
  try {
    host = new URL(raw).host.toLowerCase();
  } catch {
    host = raw.replace(/^https?:\/\//i, "").split("/")[0].toLowerCase() || host;
  }
  return crypto.createHash("sha256").update(`geopulse-indexnow-v1:${host}`).digest("hex").slice(0, 32);
}

export interface IndexNowSubmitResult {
  ok: boolean;
  status: number;
  host: string;
  keyLocation: string;
  submittedCount: number;
  urls: string[];
  message: string;
}

export async function submitUrlsToIndexNow(params: {
  baseUrl: string;
  urls: string[];
  fetchImpl?: typeof fetch;
}): Promise<IndexNowSubmitResult> {
  const cleanBase = params.baseUrl.replace(/\/$/, "");
  const parsedBase = new URL(cleanBase);
  const host = parsedBase.host;
  const key = getIndexNowKey(cleanBase);
  const keyLocation = `${cleanBase}${INDEXNOW_KEY_PATH}`;

  const validUrls = Array.from(
    new Set(
      params.urls
        .map((u) => u.trim())
        .filter((u) => {
          try {
            const parsed = new URL(u);
            return (
              (parsed.protocol === "https:" || parsed.protocol === "http:") &&
              parsed.host === host
            );
          } catch {
            return false;
          }
        })
    )
  ).slice(0, 100);

  if (validUrls.length === 0) {
    return {
      ok: false,
      status: 400,
      host,
      keyLocation,
      submittedCount: 0,
      urls: [],
      message: "No valid same-host URLs provided for IndexNow submission.",
    };
  }

  const doFetch = params.fetchImpl || fetch;
  try {
    const res = await doFetch(INDEXNOW_ENDPOINT, {
      method: "POST",
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "User-Agent": "GeoPulse-Studio-IndexNow/5.5",
      },
      body: JSON.stringify({
        host,
        key,
        keyLocation,
        urlList: validUrls,
      }),
      signal: AbortSignal.timeout(12000),
    });

    const ok = res.status === 200 || res.status === 202;
    const bodyText = await res.text().catch(() => "");
    return {
      ok,
      status: res.status,
      host,
      keyLocation,
      submittedCount: validUrls.length,
      urls: validUrls,
      message: ok
        ? `IndexNow accepted ${validUrls.length} URL(s) (HTTP ${res.status}) for Bing/ChatGPT Search, Yandex & partner indexes.`
        : `IndexNow returned HTTP ${res.status}${bodyText ? `: ${bodyText.slice(0, 160)}` : ""}`,
    };
  } catch (error) {
    return {
      ok: false,
      status: 0,
      host,
      keyLocation,
      submittedCount: 0,
      urls: validUrls,
      message: error instanceof Error ? error.message : "IndexNow request failed",
    };
  }
}
