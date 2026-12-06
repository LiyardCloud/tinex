"use client";

import { useMemo } from "react";
import Link from "next/link";
import { Plus, Receipt, SearchX, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { WidgetCard } from "@/components/tinex/widget-card";
import { EmptyState, LoadError, ScreenSkeleton } from "@/components/tinex/states";
import type { Currency } from "@/core/models";
import { useFinanceData } from "@/hooks/data";
import { buildFeed, feedTotals, type FinanceData } from "@/modules/finance";
import { CategoryLinks, DayList, FilterBar, SummaryCard, useAddDialog, useTxFilter } from "@/modules/transactions";
import { feedFilterOf, isFiltered, periodText } from "@/modules/transactions/feed-logic";

/**
 * All transactions and transfers, newest first, in day cards (T1).
 * Phones: filters, the Summary card, the days. No count next to the title: Summary already says «N items».
 * Desktop 2fr / 1fr: the list; the rail holds the Summary and the top categories of whatever the filters show.
 * Rows open the same dialog as Add, in edit mode — the separate detail page and «Change category» sheet are gone.
 */
export default function TransactionsPage() {
  const { data, base, error, retry } = useFinanceData();
  return (
    <div className="mx-auto w-full max-w-3xl px-4 pt-6 pb-28 md:max-w-6xl md:px-8 md:pt-10 md:pb-10">
      <header className="mb-6">
        <h1 className="font-heading font-semibold text-2xl tracking-tight">Transactions</h1>
      </header>
      {error ? <LoadError onRetry={retry} /> : data ? <Transactions data={data} base={base} /> : <ScreenSkeleton rows={4} />}
    </div>
  );
}

function Transactions({ data, base }: { data: FinanceData; base: Currency }) {
  const [f, set, clear] = useTxFilter();
  const feed = useMemo(() => buildFeed(data, feedFilterOf(f)), [data, f]);
  const totals = useMemo(() => feedTotals(data, feed, base), [data, feed, base]);
  const none = data.transactions.length === 0 && data.transfers.length === 0;
  const summary = <SummaryCard totals={totals} title={`Summary · ${periodText(f.period)}`} filtered={isFiltered(f)} />;

  if (none) return <NoTransactions />;
  return (
    <div className="flex flex-col gap-5 md:grid md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] md:items-start md:gap-6">
      <div className="flex min-w-0 flex-col gap-5">
        <FilterBar data={data} f={f} set={set} clear={clear} />
        {/* Phones: the same Summary card as the desktop rail (T1: a plain text line looked flat). */}
        <div className="md:hidden">{summary}</div>
        {feed.length === 0 ? (
          <EmptyState
            icon={SearchX}
            title="Nothing matches these filters"
            description="Try another period or account, or clear the filters."
            action={
              <Button variant="outline" size="sm" onClick={clear}>
                Clear filters
              </Button>
            }
          />
        ) : (
          <DayList data={data} feed={feed} base={base} />
        )}
      </div>
      <aside className="hidden flex-col gap-6 md:sticky md:top-10 md:flex">
        {summary}
        {totals.byCategory.length > 0 && (
          <WidgetCard title="Spending by category" list>
            <CategoryLinks rows={totals.byCategory} total={totals.expense} period={f.period} />
          </WidgetCard>
        )}
      </aside>
    </div>
  );
}

function NoTransactions() {
  const { open } = useAddDialog();
  return (
    <EmptyState
      icon={Receipt}
      title="No transactions yet"
      description="Add your first one or import a bank statement to fill in the past months."
      className="py-16"
      action={
        <div className="flex flex-wrap justify-center gap-2">
          <Button size="sm" onClick={() => open()}>
            <Plus />
            Add transaction
          </Button>
          <Button size="sm" variant="outline" render={<Link href="/import" />}>
            <Upload />
            Import statement
          </Button>
        </div>
      }
    />
  );
}
