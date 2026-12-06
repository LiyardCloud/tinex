"use client";

import { useMemo, useState } from "react";
import { CalendarClock, Plus } from "lucide-react";
import { Money } from "@/components/tinex/money";
import { EmptyState, LoadError, ScreenSkeleton } from "@/components/tinex/states";
import { WidgetCard } from "@/components/tinex/widget-card";
import { Button } from "@/components/ui/button";
import type { Currency } from "@/core/models";
import { useFinanceData } from "@/hooks/data";
import { dateFmt, inDays, shortDate } from "@/lib/date-format";
import { type FinanceData, type FinanceScheduled, nextOccurrence, scheduledAmountTotal, scheduledMonthly, scheduledMonthlyTotal, scheduledSummary } from "@/modules/finance";
import { repeatLabel, ScheduledDialog, ScheduledRow } from "@/modules/scheduled";

type Item = { s: FinanceScheduled; next: Date | null };

/**
 * Scheduled payments (S1). Prod: cards split into overdue / upcoming, each with Execute, Edit and Delete;
 * Execute created the transaction and moved the date.
 * Here (decisions 01.12): forecast only — nothing is executed, past dates simply roll to the next one;
 * Once / Weekly / Monthly / Yearly with an optional end date; a tap opens the payment page.
 * Grouped by how often (decision 01.12: won over grouping by date), with what each costs a month.
 */
export default function ScheduledPage() {
  const { data, base, error, retry } = useFinanceData();
  return (
    <div className="mx-auto w-full max-w-3xl px-4 pt-6 pb-28 md:max-w-6xl md:px-8 md:pt-10 md:pb-10">
      {error ? <LoadError onRetry={retry} /> : data ? <Scheduled data={data} base={base} /> : <ScreenSkeleton rows={4} />}
    </div>
  );
}

function Scheduled({ data, base }: { data: FinanceData; base: Currency }) {
  const [adding, setAdding] = useState(false);
  const items = useMemo<Item[]>(() => {
    const now = new Date();
    return data.scheduled.map((s) => ({ s, next: nextOccurrence(s, now) }));
  }, [data.scheduled]);
  const active = items.filter((i) => i.next);
  const ended = items.filter((i) => !i.next).sort((a, b) => (b.s.endDate ?? b.s.nextDate).getTime() - (a.s.endDate ?? a.s.nextDate).getTime());

  const summary = <ScheduledSummaryCard data={data} base={base} active={active} />;
  const note = (
    <p className="px-1 text-muted-foreground text-xs">
      Forecast only: a scheduled payment never turns into a transaction. Add the real one when it happens, or import the statement. Home and Runway count these ahead.
    </p>
  );

  return (
    <>
      <header className="mb-6 flex items-center justify-between gap-3">
        <h1 className="font-heading font-semibold text-2xl tracking-tight">Scheduled</h1>
        {items.length > 0 && (
          <Button size="sm" variant="outline" onClick={() => setAdding(true)}>
            <Plus />
            Add payment
          </Button>
        )}
      </header>

      {items.length === 0 ? (
        <EmptyState
          icon={CalendarClock}
          title="Nothing scheduled"
          description="Add rent, subscriptions or a salary. Home shows what is coming, and Runway counts it ahead."
          className="py-16"
          action={
            <Button size="sm" onClick={() => setAdding(true)}>
              <Plus />
              Add payment
            </Button>
          }
        />
      ) : (
        <div className="flex flex-col gap-5 md:grid md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] md:items-start md:gap-6">
          <div className="flex min-w-0 flex-col gap-5">
            <div className="md:hidden">{summary}</div>
            <ByRepeat data={data} base={base} items={active} />
            {ended.length > 0 && <Group title="Ended" aside={String(ended.length)} data={data} base={base} items={ended} />}
            <div className="md:hidden">{note}</div>
          </div>
          <aside className="hidden flex-col gap-4 md:sticky md:top-10 md:flex">
            {summary}
            {note}
          </aside>
        </div>
      )}

      <ScheduledDialog open={adding} onOpenChange={setAdding} data={data} />
    </>
  );
}

function Group({ title, aside, data, base, items }: { title: string; aside?: React.ReactNode; data: FinanceData; base: Currency; items: Item[] }) {
  if (items.length === 0) return null;
  return (
    <WidgetCard title={title} action={aside && <span className="text-muted-foreground text-xs">{aside}</span>} list>
      {items.map((i) => (
        <ScheduledRow key={i.s.id} data={data} s={i.s} next={i.next} base={base} />
      ))}
    </WidgetCard>
  );
}

/** Older «daily» payments get their own group after Weekly, so nothing stored is hidden. */
const ORDER: FinanceScheduled["repeat"][] = ["monthly", "weekly", "daily", "yearly", "once"];

/** Monthly / Weekly / Yearly / Once, each with its cost a month — a subscriptions view (S1: chosen over by-date). */
function ByRepeat({ data, base, items }: { data: FinanceData; base: Currency; items: Item[] }) {
  return (
    <>
      {ORDER.map((r) => {
        const list = items
          .filter((i) => i.s.repeat === r)
          .sort(
            (a, b) =>
              Number(a.s.kind === "income") - Number(b.s.kind === "income") ||
              scheduledMonthly(data, b.s, base) - scheduledMonthly(data, a.s, base) ||
              (a.next?.getTime() ?? 0) - (b.next?.getTime() ?? 0),
          );
        const expenses = list.filter((i) => i.s.kind === "expense");
        const perMonth = scheduledMonthlyTotal(data, expenses.map((i) => i.s), base);
        const aside =
          r === "once" ? (
            <GroupTotal data={data} base={base} items={list} />
          ) : expenses.length > 0 ? (
            <>
              −<Money amount={perMonth} currency={base} whole /> / mo
            </>
          ) : undefined;
        return <Group key={r} title={repeatLabel(r)} aside={aside} data={data} base={base} items={list} />;
      })}
    </>
  );
}

/** Sum of the expenses in a group (each counted once, at its next date), in the base currency. */
function GroupTotal({ data, base, items }: { data: FinanceData; base: Currency; items: Item[] }) {
  const exp = items.filter((i) => i.s.kind === "expense");
  if (exp.length === 0) return null;
  const sum = scheduledAmountTotal(data, exp.map((i) => i.s), base);
  return <Money amount={-sum} currency={base} whole />;
}

function ScheduledSummaryCard({ data, base, active }: { data: FinanceData; base: Currency; active: Item[] }) {
  const sum = scheduledSummary(data, base);
  const next = active.filter((i) => i.s.kind === "expense").sort((a, b) => (a.next?.getTime() ?? 0) - (b.next?.getTime() ?? 0))[0];
  const when = next?.next ? inDays(next.next) : null;
  return (
    <WidgetCard title="Regular payments" className="flex flex-col gap-3 p-4">
      <div>
        <p className="text-muted-foreground text-xs">A month, on average</p>
        <Money amount={sum.perMonth} currency={base} whole className="block font-bold text-3xl tracking-tight" />
        {sum.incomePerMonth > 0 && (
          <p className="mt-0.5 text-muted-foreground text-xs">
            Income expected <Money amount={sum.incomePerMonth} currency={base} whole /> a month · not counted
          </p>
        )}
      </div>
      <div className="grid grid-cols-2 gap-3 border-divider border-t pt-3">
        <div className="min-w-0">
          <p className="text-muted-foreground text-xs">Still due in {dateFmt({ month: "long" }).format(new Date())}</p>
          <p className="font-semibold text-sm">
            <Money amount={sum.leftThisMonth} currency={base} whole /> <span className="font-normal text-muted-foreground">· {sum.leftCount}</span>
          </p>
        </div>
        {next?.next && (
          <div className="min-w-0">
            <p className="text-muted-foreground text-xs">Next</p>
            <p className="truncate font-semibold text-sm">
              {next.s.name} <span className="font-normal text-muted-foreground">· {when === "today" || when === "tomorrow" ? when : shortDate(next.next)}</span>
            </p>
          </div>
        )}
      </div>
    </WidgetCard>
  );
}
