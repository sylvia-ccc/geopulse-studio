import Link from "next/link";
import type { Metadata } from "next";
import { ArrowLeft, Sparkles } from "lucide-react";
import { PublicAuditWidget } from "@/components/PublicAuditWidget";
import { AUDIT_COPY, getAuditLocale } from "@/lib/geo/audit-localization";

export const dynamic = "force-dynamic";

export async function generateMetadata(context: {
  searchParams: Promise<{ lang?: string }>;
}): Promise<Metadata> {
  const params = await context.searchParams;
  const locale = getAuditLocale(params?.lang);
  const copy = AUDIT_COPY[locale];
  const canonical = locale === "en" ? "/audit?lang=en" : "/audit";
  return {
    title: `${copy.pageTitle} — GeoPulse Studio`,
    description: copy.pageDescription,
    alternates: {
      canonical,
      languages: {
        en: "/audit?lang=en",
        zh: "/audit",
      },
    },
    openGraph: {
      type: "website",
      url: canonical,
      title: copy.pageTitle,
      description: copy.pageDescription,
      images: [
        {
          url: "/api/og?title=Free%20GEO%20Website%20Audit",
          width: 1200,
          height: 630,
          alt: copy.pageTitle,
        },
      ],
    },
    twitter: {
      card: "summary_large_image",
      title: copy.pageTitle,
      description: copy.pageDescription,
      images: ["/api/og?title=Free%20GEO%20Website%20Audit"],
    },
  };
}

export default async function PublicAuditPage(context: {
  searchParams: Promise<{ lang?: string }>;
}) {
  const params = await context.searchParams;
  const locale = getAuditLocale(params?.lang);
  const copy = AUDIT_COPY[locale];

  return (
    <div lang={locale} className="min-h-screen bg-slate-50 text-slate-900">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-6 py-4">
          <Link
            href="/"
            className="inline-flex items-center gap-2 text-sm font-bold text-slate-800 hover:text-indigo-600"
          >
            <ArrowLeft className="h-4 w-4" />
            {copy.home}
          </Link>
          <Link
            href="/login"
            className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-indigo-700"
          >
            <Sparkles className="h-3.5 w-3.5" />
            {copy.login}
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-6 py-12">
        <PublicAuditWidget initialLocale={locale} initialMode="site" />
      </main>
    </div>
  );
}
