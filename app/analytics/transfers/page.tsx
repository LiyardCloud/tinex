"use client";

import { useMemo } from "react";
import Link from "next/link";
import { ArrowLeft, ArrowLeftRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PeriodSwitcher, usePeriodFromUrl } from "@/components/tinex/period-switcher";
import { EmptyState, LoadError, ScreenSkeleton } from "@/components/tinex/states";
import type { Currency } from "@/core/models";
import { useFinanceData } from "@/hooks/data";
import { periodNoun } from "@/lib/period";
import { PairsCard, TransferSummaryCard } from "@/modules/analytics";
import { buildFeed, type FinanceData } from "@/modules/finance";
import { DayList } from "@/modules/transactions";

/**
 * Transfers and what conversions cost (AN1, opened from «FX on transfers»). Prod /transfer-analytics: total loss over all
 * time, a running-loss chart, loss by pair, a history of cards and manual linking of unpaired legs. Here: the same
 * numbers for the selected period, loss by pair, and the transfers in the usual day list (each converted row says how
 * far below market it went; a transfer without a saved market rate shows no loss).
 */
export default function TransfersPage() {
  const { data, base, error, retry } = useFinanceData();
  return (
    <div className="mx-auto w-full max-w-3xl px-4 pt-6 pb-28 md:max-w-6xl md:px-8 md:pt-10 md:pb-10">
      <header className="mb-6 flex items-center gap-3">
        <Button variant="ghost" size="icon" aria-label="Back to analytics" render={<Link href="/analytics" />}>
          <ArrowLeft />
        </Button>
        <div className="min-w-0">
          <h1 className="truncate font-heading font-semibold text-2xl tracking-tight">Transfers</h1>
          <p className="text-muted-foreground text-xs">What currency conversions cost vs the market rate</p>
        </div>
      </header>
      {error ? <LoadError onRetry={retry} /> : data ? <Transfers data={data} base={base} /> : <ScreenSkeleton rows={4} />}
    </div>
  );
}

function Transfers({ data, base }: { data: FinanceData; base: Currency }) {
  const [period, setPeriod] = usePeriodFromUrl();
  const feed = useMemo(() => buildFeed(data, { kind: "transfer", period }), [data, period]);
  const props = { data, period, base };
  const summary = <TransferSummaryCard {...props} />;
  const pairs = <PairsCard {...props} />;

  return (
    <>
      <PeriodSwitcher value={period} onChange={setPeriod} className="mb-5" fullOnMobile custom />
      <div className="flex flex-col gap-5 md:grid md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] md:items-start md:gap-6">
        <div className="flex min-w-0 flex-col gap-5">
          <div className="flex flex-col gap-5 md:hidden">
            {summary}
            {pairs}
          </div>
          {feed.length === 0 ? (
            <EmptyState icon={ArrowLeftRight} title={`No transfers in this ${periodNoun(period)}`} description="Pick another period with the arrows above." />
          ) : (
            <section className="flex flex-col gap-3">
              <h2 className="px-0.5 font-semibold text-muted-foreground text-xs uppercase tracking-wider">History · {feed.length}</h2>
              <DayList data={data} feed={feed} base={base} />
            </section>
          )}
        </div>
        <aside className="hidden flex-col gap-6 md:sticky md:top-10 md:flex">
          {summary}
          {pairs}
        </aside>
      </div>
    </>
  );
}
