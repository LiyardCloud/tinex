"use client";

import { Dashboard } from "@/components/dashboard/dashboard";
import { PageSkeleton } from "@/components/page";
import { useMockData } from "@/lib/mock/store";
import { t } from "@/lib/i18n";

/** Overview only: balance, what needs attention, budgets, shortcuts. Transactions live on their own page. */
export default function DashboardPage() {
  const data = useMockData();
  return (
    <div className="mx-auto w-full max-w-3xl px-4 pt-6 pb-24 md:max-w-6xl md:px-8 md:pt-10 md:pb-10">
      <header className="mb-6">
        <h1 className="font-heading font-semibold text-2xl tracking-tight">{t.nav.dashboard}</h1>
      </header>
      {data ? <Dashboard data={data} /> : <PageSkeleton />}
    </div>
  );
}
