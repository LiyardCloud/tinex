"use client";

import { useMemo } from "react";
import Link from "next/link";
import { ListFilter, Plus, Receipt, SearchX, Upload } from "lucide-react";
import { WidgetCard } from "@/components/dashboard/widget-card";
import { PageSkeleton } from "@/components/page";
import { useAddDialog } from "@/components/tinex/add-dialog";
import { Money } from "@/components/tinex/money";
import { EmptyState } from "@/components/tinex/states";
import { CategoryLinks, DayList, feedTotals, FilterBar, type FeedTotals, isFiltered, periodText, pickPeriod, useTxFilter } from "@/components/transactions/feed";
import { Button } from "@/components/ui/button";
import { buildFeed } from "@/lib/finance";
import { useMockData } from "@/lib/mock/store";
import type { MockData } from "@/lib/mock/types";
import { usePrefs } from "@/lib/prefs";

/**
 * All transactions and transfers, newest first, in day cards (T1).
 * Phones: filters on top, the Summary card, the days. No count next to the title: Summary already says "N items" (T1). Desktop: same list in the main column;
 * the rail holds the summary and the top categories of whatever the filters show (each opens its category page).
 * Rows open the same dialog as Add, in edit mode — prod's separate detail page and "Change category" sheet are gone.
 */
export default function TransactionsPage() {
  const data = useMockData();
  return (
    <div className="mx-auto w-full max-w-3xl px-4 pt-6 pb-24 md:max-w-6xl md:px-8 md:pt-10 md:pb-10">
      {data ? <Transactions data={data} /> : <PageSkeleton />}
    </div>
  );
}

function Transactions({ data }: { data: MockData }) {
  const { baseCurrency } = usePrefs();
  const [f, set, clear] = useTxFilter();
  const feed = useMemo(
    () => buildFeed(data, { kind: f.kind === "all" ? undefined : f.kind, accountId: f.accountId, categoryId: f.categoryId, period: pickPeriod(f.period), query: f.query }),
    [data, f],
  );
  const totals = useMemo(() => feedTotals(data, feed, baseCurrency), [data, feed, baseCurrency]);
  const none = data.transactions.length === 0 && data.transfers.length === 0;

  return (
    <>
      <header className="mb-6 flex items-baseline justify-between gap-3">
        <h1 className="font-heading font-semibold text-2xl tracking-tight">Transactions</h1>
      </header>
      {none ? (
        <NoTransactions />
      ) : (
        <div className="flex flex-col gap-5 md:grid md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] md:items-start md:gap-6">
          <div className="flex min-w-0 flex-col gap-5">
            <FilterBar data={data} f={f} set={set} clear={clear} />
            {/* Phones: the same Summary card as the desktop rail (T1: the plain text line looked flat). */}
            <div className="md:hidden">
              <SummaryCard totals={totals} title={`Summary · ${periodText(f.period)}`} filtered={isFiltered(f)} />
            </div>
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
              <DayList data={data} feed={feed} base={baseCurrency} />
            )}
          </div>
          <aside className="hidden flex-col gap-6 md:sticky md:top-10 md:flex">
            <SummaryCard totals={totals} title={`Summary · ${periodText(f.period)}`} filtered={isFiltered(f)} />
            {totals.byCategory.length > 0 && (
              <WidgetCard title="Spending by category" list>
                <CategoryLinks rows={totals.byCategory} total={totals.expense} period={f.period} />
              </WidgetCard>
            )}
          </aside>
        </div>
      )}
    </>
  );
}

function SummaryCard({ totals, title, filtered }: { totals: FeedTotals; title: string; filtered: boolean }) {
  const net = totals.income - totals.expense;
  return (
    <WidgetCard
      title={title}
      // Filters on: a "Filtered" badge in the header instead of a footnote (T1 comment).
      action={
        filtered && (
          <span className="inline-flex items-center gap-1 rounded-full bg-primary/15 px-2 py-0.5 font-medium text-[11px] text-primary">
            <ListFilter className="size-3" />
            Filtered
          </span>
        )
      }
      className="flex flex-col gap-3 p-4">
      <div className="grid grid-cols-2 gap-3">
        <div>
          <p className="text-muted-foreground text-xs">Income</p>
          <Money amount={totals.income} tone={totals.income ? "income" : "none"} className="block font-semibold text-lg" />
        </div>
        <div>
          <p className="text-muted-foreground text-xs">Spent</p>
          <Money amount={-totals.expense} tone={totals.expense ? "expense" : "none"} className="block font-semibold text-lg" />
        </div>
      </div>
      <div className="flex items-baseline justify-between border-divider border-t pt-3 text-sm">
        <span className="text-muted-foreground">Net · {totals.count} {totals.count === 1 ? "item" : "items"}</span>
        <Money amount={net} sign="always" tone="auto" className="font-semibold" />
      </div>
    </WidgetCard>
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
