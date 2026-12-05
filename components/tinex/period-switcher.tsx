"use client";

import { useEffect, useId, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogFooter, DialogHeader, DialogPanel, DialogPopup, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { SegmentedControl, SegmentedControlItem } from "@/components/ui/segmented-control";
import { customPeriod, dayKey, isCurrentPeriod, PERIOD_UNITS, periodDays, periodLabel, periodOf, shiftPeriod, type Period, type PeriodUnit } from "@/lib/period";
import { cn } from "@/lib/utils";

/**
 * Week / Month / Quarter / Year + arrows. Arrows move by the selected unit
 * (prod arrows always moved by a week — TNX-46). Can't go past the current period.
 * `custom` (02.12, Analytics): a 5th segment opens From / To; arrows then move the range by its length.
 */
export function PeriodSwitcher({
  value,
  onChange,
  units = ["week", "month", "quarter", "year"],
  custom = false,
  fullOnMobile = false,
  className,
}: {
  /** Phones: unit switch and the period row each take the full width (T1 comment). */
  fullOnMobile?: boolean;
  value: Period;
  onChange: (p: Period) => void;
  units?: PeriodUnit[];
  /** Offer a custom From–To range. */
  custom?: boolean;
  className?: string;
}) {
  const [picking, setPicking] = useState(false);
  // A new key per opening: the dialog's fields start from the current range every time.
  const [pickKey, setPickKey] = useState(0);
  const openPicker = () => {
    setPickKey((k) => k + 1);
    setPicking(true);
  };
  const isCustom = value.unit === "custom";
  // A custom range may end in the future; stop once it reaches today.
  const atNow = isCustom ? value.end > new Date() : isCurrentPeriod(value);
  const anchor = () => (isCurrentPeriod(value) ? new Date() : value.start);
  const label = periodLabel(value);
  return (
    <div className={cn("flex flex-wrap items-center justify-between gap-2", fullOnMobile && "max-md:flex-col max-md:items-stretch", className)}>
      <SegmentedControl size="sm" className={cn(fullOnMobile && "max-md:w-full")}>
        {PERIOD_UNITS.filter((u) => units.includes(u.id)).map((u) => (
          <SegmentedControlItem
            key={u.id}
            className={cn(fullOnMobile && "max-md:flex-1")}
            data-checked={value.unit === u.id ? "" : undefined}
            aria-pressed={value.unit === u.id}
            onClick={() => onChange(periodOf(u.id, anchor()))}
          >
            {u.label}
          </SegmentedControlItem>
        ))}
        {custom && (
          <SegmentedControlItem className={cn(fullOnMobile && "max-md:flex-1")} data-checked={isCustom ? "" : undefined} aria-pressed={isCustom} onClick={openPicker}>
            Custom
          </SegmentedControlItem>
        )}
      </SegmentedControl>
      <div className={cn("flex items-center gap-1", fullOnMobile && "max-md:justify-between")}>
        <Button size="icon-sm" variant="ghost" aria-label="Previous period" onClick={() => onChange(shiftPeriod(value, -1))}>
          <ChevronLeft />
        </Button>
        {isCustom ? (
          <button type="button" onClick={openPicker} aria-label={`${label}, change dates`} className="min-w-36 rounded-md px-2 py-1 text-center font-medium text-sm tabular-nums underline decoration-dotted underline-offset-4 outline-none hover:bg-surface-hover focus-visible:ring-2 focus-visible:ring-ring">
            {label}
          </button>
        ) : (
          <span className="min-w-36 text-center font-medium text-sm tabular-nums">{label}</span>
        )}
        <Button size="icon-sm" variant="ghost" aria-label="Next period" disabled={atNow} onClick={() => onChange(shiftPeriod(value, 1))}>
          <ChevronRight />
        </Button>
      </div>
      {custom && <CustomRangeDialog key={pickKey} open={picking} onOpenChange={setPicking} value={value} onApply={onChange} />}
    </div>
  );
}

/** From / To, both inclusive, up to today. Opens on the current range. */
function CustomRangeDialog({ open, onOpenChange, value, onApply }: { open: boolean; onOpenChange: (o: boolean) => void; value: Period; onApply: (p: Period) => void }) {
  const today = dayKey(new Date());
  const lastDay = (p: Period) => {
    const d = new Date(p.end);
    d.setDate(d.getDate() - 1);
    return dayKey(d);
  };
  const formId = useId();
  const [from, setFrom] = useState(() => dayKey(value.start));
  const [to, setTo] = useState(() => {
    const last = lastDay(value);
    return last > today ? today : last;
  });
  const valid = !!from && !!to && from <= to && to <= today;
  const range = valid ? customPeriod(new Date(`${from}T00:00`), new Date(`${to}T00:00`)) : null;
  const apply = (e: React.FormEvent) => {
    e.preventDefault();
    if (!range) return;
    onApply(range);
    onOpenChange(false);
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogPopup className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Custom period</DialogTitle>
        </DialogHeader>
        <DialogPanel>
          <form id={formId} onSubmit={apply} className="flex flex-col gap-3">
            <div className="grid grid-cols-2 gap-3">
              <Field>
                <FieldLabel>From</FieldLabel>
                <Input type="date" value={from} max={to || today} onChange={(e) => setFrom(e.target.value)} />
              </Field>
              <Field>
                <FieldLabel>To</FieldLabel>
                <Input type="date" value={to} min={from} max={today} onChange={(e) => setTo(e.target.value)} />
              </Field>
            </div>
            <p className={cn("text-xs", valid ? "text-muted-foreground" : "text-expense")}>
              {range ? `${periodLabel(range)} · ${periodDays(range)} ${periodDays(range) === 1 ? "day" : "days"}` : from > to ? "From must be before To." : "Pick dates up to today."}
            </p>
          </form>
        </DialogPanel>
        <DialogFooter variant="bare">
          <DialogClose render={<Button type="button" variant="ghost" />}>Cancel</DialogClose>
          <Button type="submit" form={formId} disabled={!valid}>
            Apply
          </Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}

const UNITS: PeriodUnit[] = ["week", "month", "quarter", "year"];

/** Query that `usePeriodFromUrl` reads back: `unit=month&ago=2` or `unit=custom&from=2026-11-03&to=2026-11-20`. */
export function periodQuery(p: Period): string {
  if (p.unit === "custom") {
    const last = new Date(p.end);
    last.setDate(last.getDate() - 1);
    return `unit=custom&from=${dayKey(p.start)}&to=${dayKey(last)}`;
  }
  let ago = 0;
  let q = p;
  while (!isCurrentPeriod(q) && ago < 120) {
    q = shiftPeriod(q, 1);
    ago++;
  }
  return `unit=${p.unit}${ago ? `&ago=${ago}` : ""}`;
}

/** Reads back what `periodQuery` wrote; null when the query names no period. */
export function periodFromQuery(q: URLSearchParams): Period | null {
  const unit = q.get("unit");
  const from = q.get("from");
  const to = q.get("to");
  if (unit === "custom" && from && to && /^\d{4}-\d{2}-\d{2}$/.test(from) && /^\d{4}-\d{2}-\d{2}$/.test(to)) {
    return customPeriod(new Date(`${from}T00:00`), new Date(`${to}T00:00`));
  }
  if (!unit || !UNITS.includes(unit as PeriodUnit)) return null;
  const ago = Number(q.get("ago") ?? 0) || 0;
  return shiftPeriod(periodOf(unit as PeriodUnit), -ago);
}

/** Period state that `?unit=week|month|quarter|year&ago=N` or `?unit=custom&from=&to=` can preset (links and board shots). Defaults to this month. */
export function usePeriodFromUrl(): [Period, (p: Period) => void] {
  const [p, setP] = useState<Period>(() => periodOf("month"));
  useEffect(() => {
    const q = periodFromQuery(new URLSearchParams(window.location.search));
    if (q) setP(q);
  }, []);
  return [p, setP];
}
