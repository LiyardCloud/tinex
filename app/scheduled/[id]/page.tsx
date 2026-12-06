"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowLeft, CalendarClock, History, Pencil } from "lucide-react";
import { IconTile } from "@/components/tinex/icon-tile";
import { Money } from "@/components/tinex/money";
import { Panel } from "@/components/tinex/panel";
import { EmptyState, LoadError, ScreenSkeleton } from "@/components/tinex/states";
import { WidgetCard } from "@/components/tinex/widget-card";
import { Button } from "@/components/ui/button";
import type { Currency } from "@/core/models";
import { useFinanceData } from "@/hooks/data";
import { dateFmt, inDays, shortDate } from "@/lib/date-format";
import { iconByName } from "@/lib/icons";
import { currencyOf, type FinanceData, type FinanceScheduled, nextOccurrence, occurrences, round2, scheduledHistory, scheduledMonthly } from "@/modules/finance";
import { repeatLabel, ScheduledDialog } from "@/modules/scheduled";
import { DayList } from "@/modules/transactions";

const longDate = (d: Date) => dateFmt({ weekday: "short", day: "numeric", month: "short", year: "numeric" }).format(d);

/**
 * One scheduled payment (S1 decision 01.12: its own page). Prod had none — only the card in the list.
 * Next payment, what it costs a month and a year, the next dates (up to the end date), and the past
 * transactions with the same name and category — the real history, since nothing is executed here.
 * Desktop: hero + history left; next dates in the rail.
 */
export default function ScheduledPaymentPage() {
  const { data, base, error, retry } = useFinanceData();
  const { id } = useParams<{ id: string }>();
  const payment = data?.scheduled.find((s) => s.id === id);
  return (
    <div className="mx-auto w-full max-w-3xl px-4 pt-6 pb-28 md:max-w-6xl md:px-8 md:pt-10 md:pb-10">
      {error ? (
        <LoadError onRetry={retry} />
      ) : !data ? (
        <ScreenSkeleton rows={4} />
      ) : payment ? (
        <PaymentView data={data} base={base} s={payment} />
      ) : (
        <EmptyState
          icon={CalendarClock}
          title="Payment not found"
          description="It may have been deleted."
          className="py-16"
          action={
            <Button size="sm" variant="outline" render={<Link href="/scheduled" />}>
              Back to scheduled
            </Button>
          }
        />
      )}
    </div>
  );
}

function PaymentView({ data, base, s }: { data: FinanceData; base: Currency; s: FinanceScheduled }) {
  const [editing, setEditing] = useState(false);
  const cat = data.categories.find((c) => c.id === s.categoryId);
  const account = data.accountById.get(s.accountId);
  const currency = currencyOf(data, s.accountId, base);
  const color = cat?.color ?? "#64748b";
  const income = s.kind === "income";
  const now = useMemo(() => new Date(), []);
  const next = nextOccurrence(s, now);
  const dates = useMemo(() => occurrences(s, now, new Date(now.getFullYear() + 3, now.getMonth(), now.getDate()), 6), [s, now]);
  const left = s.endDate ? occurrences(s, now, s.endDate) : null;
  const history = useMemo(() => scheduledHistory(data, s, now), [data, s, now]);
  // Average only the matches in the payment's currency, so amounts from other accounts don't mix.
  const paid = history.flatMap((f) => (f.type === "tx" && f.tx.currency === currency ? [f.tx.amount] : []));
  const average = paid.length ? round2(paid.reduce((a, b) => a + b, 0) / paid.length) : 0;
  const monthly = scheduledMonthly(data, s, base);
  const signed = (n: number) => (income ? n : -n);

  const datesCard = dates.length > 0 && (
    <WidgetCard title={left ? `Next dates · ${left.length} left` : "Next dates"} list>
      {dates.map((d) => (
        <div key={d.toISOString()} className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm">
          <span>
            {longDate(d)}
            {d.getTime() - now.getTime() < 31 * 86_400_000 && <span className="text-muted-foreground text-xs"> · {inDays(d, now)}</span>}
          </span>
          <Money amount={signed(s.amount)} currency={currency} sign="always" tone={income ? "muted" : "expense"} />
        </div>
      ))}
      {left && s.endDate && left.length > dates.length && <p className="px-4 py-2.5 text-muted-foreground text-xs">and {left.length - dates.length} more until {shortDate(s.endDate)}</p>}
      {left && s.endDate && (
        <p className="border-divider border-t px-4 py-2.5 text-muted-foreground text-xs">
          <Money amount={s.amount * left.length} currency={currency} whole /> still to pay until {shortDate(s.endDate)}
        </p>
      )}
    </WidgetCard>
  );

  return (
    <>
      <header className="mb-6 flex items-center gap-3">
        <Button variant="ghost" size="icon" aria-label="Back to scheduled" render={<Link href="/scheduled" />}>
          <ArrowLeft />
        </Button>
        <IconTile icon={cat ? iconByName(cat.icon) : CalendarClock} color={color} size="lg" />
        <div className="min-w-0 flex-1">
          <h1 className="truncate font-heading font-semibold text-2xl tracking-tight">{s.name}</h1>
          <p className="truncate text-muted-foreground text-xs">
            {repeatLabel(s.repeat)} · {account?.name ?? "No account"} · {cat?.name ?? "No category"}
          </p>
        </div>
        <Button variant="outline" size="icon" aria-label="Edit scheduled payment" onClick={() => setEditing(true)}>
          <Pencil />
        </Button>
      </header>

      <div className="flex flex-col gap-5 md:grid md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] md:items-start md:gap-6">
        <div className="flex min-w-0 flex-col gap-5">
          <Panel variant="tint" tint={color} className="p-4 md:p-5">
            <p className="font-medium text-muted-foreground text-xs uppercase tracking-widest">{next ? (income ? "Next expected" : "Next payment") : "Ended"}</p>
            <Money amount={signed(s.amount)} currency={currency} sign="always" tone={!next || income ? "muted" : "expense"} className="mt-1 block font-bold text-4xl tracking-tight md:text-5xl" />
            <p className="mt-1 text-muted-foreground text-sm">
              {next ? (
                <>
                  {longDate(next)} · {inDays(next, now)}
                </>
              ) : (
                `Last date ${shortDate(s.endDate ?? s.nextDate)} · not counted any more`
              )}
            </p>
            <div className="mt-4 grid grid-cols-3 gap-3 border-divider border-t pt-3">
              <Figure label="A month">{s.repeat === "once" || !next ? "—" : <Money amount={monthly} currency={base} whole />}</Figure>
              {!next ? (
                <Figure label="Still to pay">—</Figure>
              ) : left ? (
                <Figure label="Still to pay">
                  <Money amount={s.amount * left.length} currency={currency} whole />
                </Figure>
              ) : (
                <Figure label="A year">{s.repeat === "once" ? "—" : <Money amount={monthly * 12} currency={base} whole />}</Figure>
              )}
              <Figure label={s.repeat === "once" ? "Repeat" : "Ends"}>{s.repeat === "once" ? "Once" : s.endDate ? shortDate(s.endDate) : "Never"}</Figure>
            </div>
            {income && <p className="mt-3 text-muted-foreground text-xs">Expected income is shown, but Home and Runway don&apos;t count it.</p>}
            {currency !== base && s.repeat !== "once" && <p className="mt-3 text-muted-foreground text-xs">Month and year in {base}, at today&apos;s rate.</p>}
          </Panel>

          {datesCard && <div className="md:hidden">{datesCard}</div>}

          {history.length === 0 ? (
            <EmptyState icon={History} title="No past payments found" description={`Transactions named “${s.name}” in ${cat?.name ?? "this category"} show up here. Scheduled never adds them by itself.`} />
          ) : (
            <section className="flex flex-col gap-3">
              <div className="flex items-baseline justify-between gap-3 px-0.5">
                <h2 className="font-semibold text-muted-foreground text-xs uppercase tracking-wider">Paid before · {history.length}</h2>
                {paid.length > 0 && (
                  <span className="text-muted-foreground text-xs">
                    avg <Money amount={average} currency={currency} whole />
                  </span>
                )}
              </div>
              <DayList data={data} feed={history} base={base} />
            </section>
          )}
        </div>

        <aside className="hidden flex-col gap-6 md:sticky md:top-10 md:flex">{datesCard}</aside>
      </div>

      <ScheduledDialog open={editing} onOpenChange={setEditing} data={data} payment={s} />
    </>
  );
}

function Figure({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <p className="text-muted-foreground text-xs">{label}</p>
      <p className="truncate font-semibold text-sm tabular-nums">{children}</p>
    </div>
  );
}
