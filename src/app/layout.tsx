import type { Metadata } from "next";
import "./globals.css";
import { VisitorBehaviorTracker } from "@/components/VisitorBehaviorTracker";

const APP_URL = process.env.APP_URL || process.env.NEXT_PUBLIC_APP_URL || "https://geo.workagentpro.com";

const VERIFICATION_OTHER: Record<string, string> = {};
if (process.env.BING_SITE_VERIFICATION) {
  VERIFICATION_OTHER["msvalidate.01"] = process.env.BING_SITE_VERIFICATION;
}
if (process.env.BAIDU_SITE_VERIFICATION) {
  VERIFICATION_OTHER["baidu-site-verification"] = process.env.BAIDU_SITE_VERIFICATION;
}

export const metadata: Metadata = {
  metadataBase: new URL(APP_URL),
  ...(process.env.GOOGLE_SITE_VERIFICATION || Object.keys(VERIFICATION_OTHER).length > 0
    ? {
        verification: {
          ...(process.env.GOOGLE_SITE_VERIFICATION
            ? { google: process.env.GOOGLE_SITE_VERIFICATION }
            : {}),
          ...(Object.keys(VERIFICATION_OTHER).length > 0 ? { other: VERIFICATION_OTHER } : {}),
        },
      }
    : {}),
  alternates: {
    types: {
      "application/rss+xml": `${APP_URL.replace(/\/$/, "")}/rss.xml`,
    },
  },
  title: {
    default: "WorkAgent GEO — Open-Source GEO & Global AI Search Publishing Engine",
    template: "%s | WorkAgent GEO",
  },
  description:
    "Open-source commercial Generative Engine Optimization (GEO) platform: free 3s AI crawler audit (/audit), 8-dim bilingual scoring, /llms.txt + 4-in-1 JSON-LD hosting, white-label client reports, and 1-click official-API syndication to DEV.to, Bluesky, GitHub Pages, Qiita & Telegraph.",
  keywords: [
    "WorkAgent GEO",
    "WorkAgentPro",
    "GeoPulse Studio",
    "GEO",
    "Generative Engine Optimization",
    "AI SEO",
    "llms.txt",
    "ChatGPT Search SEO",
    "Perplexity Optimization",
    "Open Source GEO Tool",
    "White Label GEO Agency",
  ],
  openGraph: {
    type: "website",
    siteName: "WorkAgent GEO",
    title: "WorkAgent GEO — Open-Source GEO & Official-API Global Syndication",
    description:
      "Audit AI crawlers (GPTBot, PerplexityBot, ClaudeBot), host /llms.txt + JSON-LD, share white-label client reports, and auto-syndicate across 6 global official APIs.",
    images: [{ url: "/api/og", width: 1200, height: 630, alt: "WorkAgent GEO — Open-Source Commercial GEO Engine" }],
  },
  twitter: {
    card: "summary_large_image",
    title: "WorkAgent GEO — Open-Source GEO & AI Search Publishing Engine",
    description:
      "Free 3s Website AI Crawler Audit + 8-Dim GEO Scoring + 1-Click Global Official-API Syndication.",
    images: ["/api/og"],
  },
};

const ORG_ENTITY_JSON_LD = JSON.stringify({
  "@context": "https://schema.org",
  "@type": "Organization",
  "@id": `${APP_URL.replace(/\/$/, "")}/#organization`,
  name: "WorkAgent GEO",
  alternateName: ["GeoPulse Studio", "WorkAgentPro GEO", "GeoPulse"],
  url: APP_URL.replace(/\/$/, ""),
  parentOrganization: {
    "@type": "Organization",
    name: "WorkAgentPro",
    url: "https://workagentpro.com",
  },
  sameAs: [
    "https://workagentpro.com",
    "https://github.com/sylvia-ccc/geopulse-studio",
  ],
});

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="zh-CN">
      <body className="min-h-screen bg-slate-50 text-slate-900 antialiased">
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: ORG_ENTITY_JSON_LD }}
        />
        <VisitorBehaviorTracker />
        {children}
      </body>
    </html>
  );
}
