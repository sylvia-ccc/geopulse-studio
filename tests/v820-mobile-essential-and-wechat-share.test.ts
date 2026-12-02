import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import React from "react";
import { afterAll, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

(globalThis as unknown as { React: typeof React }).React = React;

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => "/",
}));

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "geopulse-v820-"));
process.env.GEOPULSE_DATA_DIR = tmpDir;
process.env.GEOPULSE_DB_PATH = path.join(tmpDir, "test.sqlite");
process.env.SESSION_SECRET = "test-v820-mobile-essential-and-wechat-share-secret-32c";
process.env.APP_URL = "https://geo.workagentpro.com";

describe("v8.20.0 Mobile Essential Funnel & Locale-Aware Sharing (WeChat/Moments + Poster/PDF in ZH; X/TG in EN)", () => {
  afterAll(() => {
    vi.restoreAllMocks();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it("WeChatShareBar hides X and Telegram in ZH (showing WeChat/Moments + PDF) and keeps X and Telegram in EN", async () => {
    const { WeChatShareBar } = await import("@/components/WeChatShareBar");

    const zhHtml = renderToStaticMarkup(
      React.createElement(WeChatShareBar, {
        locale: "zh",
        shareTitle: "2026 行业实测榜",
        shareText: "实测数据",
        shareUrl: "https://geo.workagentpro.com/benchmarks?lang=zh",
        xIntentUrl: "https://twitter.com/intent/tweet?text=test",
        telegramShareUrl: "https://t.me/share/url?url=test",
      })
    );
    expect(zhHtml).toContain("分享到微信 / 朋友圈");
    expect(zhHtml).toContain("保存 PDF");
    expect(zhHtml).not.toContain("twitter.com");
    expect(zhHtml).not.toContain("t.me/share");
    expect(zhHtml).not.toContain("Telegram");

    const enHtml = renderToStaticMarkup(
      React.createElement(WeChatShareBar, {
        locale: "en",
        shareTitle: "2026 Benchmark",
        shareText: "Live data",
        shareUrl: "https://geo.workagentpro.com/benchmarks",
        xIntentUrl: "https://twitter.com/intent/tweet?text=test",
        telegramShareUrl: "https://t.me/share/url?url=test",
      })
    );
    expect(enHtml).toContain("Share on X");
    expect(enHtml).toContain("Share on Telegram");
    expect(enHtml).toContain("twitter.com/intent/tweet");
    expect(enHtml).toContain("t.me/share/url");
    expect(enHtml).not.toContain("朋友圈");
  });

  it("hides X/Telegram links on Chinese /benchmarks?lang=zh and /proof while keeping them on English views", async () => {
    const BenchmarksPage = (await import("@/app/benchmarks/page")).default;
    const PublicProofPage = (await import("@/app/proof/page")).default;

    const benchZhHtml = renderToStaticMarkup(
      await BenchmarksPage({ searchParams: Promise.resolve({ lang: "zh" }) })
    );
    expect(benchZhHtml).toContain("分享到微信 / 朋友圈");
    expect(benchZhHtml).not.toContain("twitter.com/intent/tweet");
    expect(benchZhHtml).not.toContain("t.me/share/url");

    const benchEnHtml = renderToStaticMarkup(
      await BenchmarksPage({ searchParams: Promise.resolve({}) })
    );
    expect(benchEnHtml).toContain("Share on X");
    expect(benchEnHtml).toContain("Share on Telegram");

    const proofZhHtml = renderToStaticMarkup(
      await PublicProofPage({ searchParams: Promise.resolve({}) })
    );
    expect(proofZhHtml).toContain("分享到微信 / 朋友圈");
    expect(proofZhHtml).not.toContain("twitter.com/intent/tweet");
    expect(proofZhHtml).not.toContain("t.me/share/url");

    const proofEnHtml = renderToStaticMarkup(
      await PublicProofPage({ searchParams: Promise.resolve({ lang: "en" }) })
    );
    expect(proofEnHtml).toContain("Share on X");
    expect(proofEnHtml).toContain("Share on Telegram");
  });

  it("streamlines mobile homepage to essential hook -> audit/rank -> proof -> convert while keeping desktop sections intact", async () => {
    const LandingPage = (await import("@/app/page")).default;
    const zhHtml = renderToStaticMarkup(
      await LandingPage({ searchParams: Promise.resolve({}) })
    );

    // Essential funnel remains visible on mobile (no 'hidden' on #free-audit)
    expect(zhHtml).toContain('id="free-audit" class="mx-auto max-w-5xl px-4 py-8 sm:px-6 sm:py-14"');
    // Desktop-only heavy educational sections hidden on mobile, preserved on md+
    expect(zhHtml).toContain('id="why-geo" class="hidden border-y border-slate-200 bg-white py-14 md:block"');
    expect(zhHtml).toContain('id="weights" class="mx-auto hidden max-w-7xl px-6 py-12 md:block"');
    expect(zhHtml).toContain('id="workflow" class="hidden border-y border-slate-200 bg-white py-16 md:block"');
  });
});
