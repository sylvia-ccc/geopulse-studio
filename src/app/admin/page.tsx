import { Suspense } from "react";
import type { Metadata } from "next";
import { AdminConsoleShell } from "@/components/AdminConsoleShell";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "系统运营管理后台",
  robots: { index: false, follow: false, nocache: true },
};

export default function AdminConsolePage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-slate-950 text-sm font-semibold text-slate-200">
          正在加载独立运营管理中心...
        </div>
      }
    >
      <AdminConsoleShell />
    </Suspense>
  );
}
