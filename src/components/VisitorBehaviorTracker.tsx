"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";

const SESSION_KEY = "wg_visitor_sid";

export function getOrCreateVisitorSessionId(): string {
  if (typeof window === "undefined") return "";
  try {
    let sid = window.sessionStorage.getItem(SESSION_KEY);
    if (!sid || !/^vs_[a-zA-Z0-9_-]{8,48}$/.test(sid)) {
      const rand =
        typeof crypto !== "undefined" && "randomUUID" in crypto
          ? crypto.randomUUID().replace(/-/g, "").slice(0, 16)
          : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
      sid = `vs_${rand}`;
      window.sessionStorage.setItem(SESSION_KEY, sid);
    }
    return sid;
  } catch {
    return "";
  }
}

function sendBeaconPayload(payload: Record<string, unknown>) {
  try {
    const body = JSON.stringify(payload);
    if (typeof navigator !== "undefined" && typeof navigator.sendBeacon === "function") {
      const blob = new Blob([body], { type: "application/json" });
      navigator.sendBeacon("/api/public/track", blob);
      return;
    }
    void fetch("/api/public/track", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body,
      keepalive: true,
    }).catch(() => {});
  } catch {
    // Tracking must never affect user experience
  }
}

function isTrackablePublicPath(pathname: string): boolean {
  if (!pathname) return false;
  return !pathname.startsWith("/admin") && !pathname.startsWith("/app") && !pathname.startsWith("/api");
}

export function VisitorBehaviorTracker() {
  const pathname = usePathname() || "/";

  useEffect(() => {
    // Persist user's explicit ?lang=en|zh choice into a 1-year cookie so navigation across
    // pages respects manual language switching even when auto-geo defaults differently.
    if (typeof window !== "undefined") {
      try {
        const sp = new URLSearchParams(window.location.search);
        const explicitLang = (sp.get("lang") || "").trim().toLowerCase();
        if (explicitLang === "en" || explicitLang === "zh") {
          document.cookie = `geo_lang=${explicitLang}; path=/; max-age=31536000; samesite=lax`;
        }
      } catch {
        // ignore cookie restrictions
      }
    }

    if (!isTrackablePublicPath(pathname)) return;
    const sessionId = getOrCreateVisitorSessionId();
    if (!sessionId) return;

    const params = new URLSearchParams(window.location.search);
    const deviceType = window.innerWidth < 768 ? "mobile" : "desktop";

    // 1. Record pageview with landing source & UTM attribution
    sendBeaconPayload({
      sessionId,
      eventType: "pageview",
      path: pathname,
      referrer: document.referrer || "",
      utmSource: params.get("utm_source") || "",
      utmMedium: params.get("utm_medium") || "",
      utmCampaign: params.get("utm_campaign") || "",
      deviceType,
    });

    // 2. Track active dwell time while tab is visible
    let lastTick = Date.now();
    const flushDwell = () => {
      if (document.visibilityState !== "visible") {
        lastTick = Date.now();
        return;
      }
      const now = Date.now();
      const deltaSec = Math.round((now - lastTick) / 1000);
      lastTick = now;
      if (deltaSec >= 3) {
        sendBeaconPayload({
          sessionId,
          eventType: "dwell",
          path: pathname,
          dwellDeltaSec: Math.min(300, deltaSec),
        });
      }
    };

    const interval = window.setInterval(flushDwell, 15_000);
    const onVisibility = () => {
      if (document.visibilityState === "hidden") {
        const deltaSec = Math.round((Date.now() - lastTick) / 1000);
        lastTick = Date.now();
        if (deltaSec >= 2) {
          sendBeaconPayload({
            sessionId,
            eventType: "dwell",
            path: pathname,
            dwellDeltaSec: Math.min(300, deltaSec),
          });
        }
      } else {
        lastTick = Date.now();
      }
    };
    const onPageHide = () => {
      const deltaSec = Math.round((Date.now() - lastTick) / 1000);
      lastTick = Date.now();
      if (deltaSec >= 2) {
        sendBeaconPayload({
          sessionId,
          eventType: "dwell",
          path: pathname,
          dwellDeltaSec: Math.min(300, deltaSec),
        });
      }
    };

    // 3. Delegated high-signal click tracking on buttons and links
    const onClick = (ev: MouseEvent) => {
      const el = (ev.target as HTMLElement | null)?.closest("button, a");
      if (!el) return;
      const customLabel = el.getAttribute("data-track");
      const rawText = (customLabel || el.textContent || el.getAttribute("aria-label") || "")
        .replace(/\s+/g, " ")
        .trim();
      if (!rawText) return;
      const href = el.tagName === "A" ? el.getAttribute("href") || "" : "";
      sendBeaconPayload({
        sessionId,
        eventType: "click",
        path: pathname,
        clickLabel: rawText.slice(0, 64),
        clickTarget: href.slice(0, 120),
      });
    };

    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", onPageHide);
    document.addEventListener("click", onClick, true);

    return () => {
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", onPageHide);
      document.removeEventListener("click", onClick, true);
      onPageHide();
    };
  }, [pathname]);

  return null;
}
