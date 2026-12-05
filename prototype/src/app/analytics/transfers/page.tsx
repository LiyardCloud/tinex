"use client";

import { useMemo } from "react";
import Link from "next/link";
import { ArrowLeft, ArrowLeftRight } from "lucide-react";
import { WidgetCard } from "@/components/dashboard/widget-card";
import { PageSkeleton } from "@/components/page";
import { Money } from "@/components/tinex/money";
import { PeriodSwitcher, usePeriodFromUrl } from "@/components/tinex/period-switcher";
import { EmptyState } from "@/components/tinex/states";
import { DayList } from "@/components/transactions/feed";
import { Button } from "@/components/ui/button";
import { buildFeed, round2, transferLosses, transferPairs } from "@/lib/finance";
import { useMockData } from "@/lib/mock/store";
import type { Currency, MockData } from "@/lib/mock/types";
import { periodNoun, type Period } from "@/lib/period";
import { usePrefs } from "@/lib/prefs";
import { convert } from "@/lib/rates";

/**
 * Transfers and what conversions cost (AN1, opened from the "FX on transfers" card).
 * Prod /transfer-analytics: total loss, % of transferred, count, a running-loss chart, loss by pair, a history of cards.
 * Here: the same numbers for the selected period, loss by pair, and the transfers in the usual day list
 * (each converted row already says how far below market it went). No running-loss chart: with a few conversions a month it is a staircase.
 */
export default function TransfersPage() {
  const data = useMockData();
  return (
    <div className="mx-auto w-full max-w-3xl px-4 pt-6 pb-24 md:max-w-6xl md:px-8 md:pt-10 md:pb-10">
      <header className="mb-6 flex items-center gap-3">
        <Button variant="ghost" size="icon" aria-label="Back to analytics" render={<Link href="/analytics" />}>
          <ArrowLeft />
        </Button>
        <div className="min-w-0">
          <h1 className="truncate font-heading font-semibold text-2xl tracking-tight">Transfers</h1>
          <p className="text-muted-foreground text-xs">What currency conversions cost vs the market rate</p>
        </div>
      </header>
      {data ? <Transfers data={data} /> : <PageSkeleton />}
    </div>
  );
}

function Transfers({ data }: { data: MockData }) {
  const { baseCurrency: base } = usePrefs();
  const [period, setPeriod] = usePeriodFromUrl();
  const feed = useMemo(() => buildFeed(data, { kind: "transfer", period }), [data, period]);

  const summary = <Summary data={data} period={period} base={base} />;
  const pairs = <Pairs data={data} period={period} base={base} />;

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

function Summary({ data, period, base }: { data: MockData; period: Period; base: Currency }) {
  const { items, total } = transferLosses(data, period, base);
  const cur = (id: string) => data.accounts.find((a) => a.id === id)!.currency;
  const moved = round2(items.reduce((s, i) => s + convert(i.transfer.amountFrom, cur(i.transfer.fromAccountId), base), 0));
  const converted = items.filter((i) => i.converted).length;
  return (
    <WidgetCard title="Summary" className="flex flex-col gap-3 p-4">
      <div>
        <p className="text-muted-foreground text-xs">Vs market rate, fees included</p>
        <Money amount={total} sign="always" tone="auto" className="block font-bold text-3xl tracking-tight" />
        <p className="mt-1 text-muted-foreground text-xs">{moved ? `${Math.abs((total / moved) * 100).toFixed(2)}% of the money moved` : "Nothing moved"}</p>
      </div>
      <div className="grid grid-cols-2 gap-3 border-divider border-t pt-3">
        <div>
          <p className="text-muted-foreground text-xs">Moved</p>
          <Money amount={moved} whole className="block font-semibold text-sm" />
        </div>
        <div>
          <p className="text-muted-foreground text-xs">Transfers</p>
          <p className="font-semibold text-sm tabular-nums">
            {items.length} <span className="font-normal text-muted-foreground">· {converted} converted</span>
          </p>
        </div>
      </div>
    </WidgetCard>
  );
}

function Pairs({ data, period, base }: { data: MockData; period: Period; base: Currency }) {
  const pairs = transferPairs(data, transferLosses(data, period, base).items);
  return (
    <WidgetCard title="By currency pair" list>
      {pairs.length === 0 ? (
        <p className="p-4 text-muted-foreground text-sm">No conversions in this {periodNoun(period)}.</p>
      ) : (
        pairs.map((p) => (
          <div key={p.pair} className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm">
            <span>
              <span className="font-medium">{p.pair}</span>
              <span className="text-muted-foreground">
                {" "}
                · {p.count} {p.count === 1 ? "transfer" : "transfers"}
              </span>
            </span>
            <Money amount={p.lossBase} sign="always" tone="auto" />
          </div>
        ))
      )}
    </WidgetCard>
  );
}
