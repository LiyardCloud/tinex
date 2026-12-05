"use client";

import { ChartColumn, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PeriodSwitcher, usePeriodFromUrl } from "@/components/tinex/period-switcher";
import { EmptyState, LoadError, ScreenSkeleton } from "@/components/tinex/states";
import type { Currency } from "@/core/models";
import { useFinanceData } from "@/hooks/data";
import { CategoriesCard, FxCard, InsightsCard, PeriodSummaryCard, RunwayCards, SpendingCard } from "@/modules/analytics";
import type { FinanceData } from "@/modules/finance";
import { useAddDialog } from "@/modules/transactions";

/**
 * Analytics (AN1 rev3). Prod: preset picker, Balance Trend with an account select, top-5 categories, ignored, Transfer
 * Gain over all time, a transaction count and the period bar at the bottom. Here: only the period switcher on top;
 * spending over the period against the previous one, insights, every category with its change (each opens its page on
 * the same period), runway (the same forecast as Home) and FX on transfers with its own page.
 * Desktop: chart and categories in the main column; summary, runway and FX in the rail.
 */
export default function AnalyticsPage() {
  const { data, base, error, retry } = useFinanceData();
  return (
    <div className="mx-auto w-full max-w-3xl px-4 pt-6 pb-28 md:max-w-6xl md:px-8 md:pt-10 md:pb-10">
      <header className="mb-6">
        <h1 className="font-heading font-semibold text-2xl tracking-tight">Analytics</h1>
      </header>
      {error ? <LoadError onRetry={retry} /> : data ? <Analytics data={data} base={base} /> : <ScreenSkeleton rows={4} />}
    </div>
  );
}

function Analytics({ data, base }: { data: FinanceData; base: Currency }) {
  const [period, setPeriod] = usePeriodFromUrl();
  const { open } = useAddDialog();

  if (data.transactions.length === 0 && data.transfers.length === 0) {
    return (
      <EmptyState
        icon={ChartColumn}
        title="Nothing to analyse yet"
        description="Spending, categories and runway show up after your first transactions."
        className="py-16"
        action={
          <Button size="sm" onClick={() => open()}>
            <Plus />
            Add transaction
          </Button>
        }
      />
    );
  }

  const props = { data, period, base };
  const summary = <PeriodSummaryCard {...props} />;
  const runway = <RunwayCards data={data} base={base} />;
  const fx = <FxCard {...props} />;

  return (
    <>
      <PeriodSwitcher value={period} onChange={setPeriod} className="mb-5" fullOnMobile custom />
      <div className="flex flex-col gap-5 md:grid md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] md:items-start md:gap-6">
        <div className="flex min-w-0 flex-col gap-5">
          <div className="md:hidden">{summary}</div>
          <SpendingCard {...props} />
          <InsightsCard {...props} />
          <CategoriesCard {...props} kind="expense" />
          <CategoriesCard {...props} kind="income" />
          <div className="flex flex-col gap-5 md:hidden">
            {runway}
            {fx}
          </div>
        </div>
        <aside className="hidden flex-col gap-6 md:sticky md:top-10 md:flex">
          {summary}
          {runway}
          {fx}
        </aside>
      </div>
    </>
  );
}
