"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ChevronDown, ChevronRight, Search, X } from "lucide-react";
import { useAddDialog } from "@/components/tinex/add-dialog";
import { chipClass, ChipRow } from "@/components/tinex/chip";
import { DayGroup } from "@/components/tinex/day-group";
import { IconTile } from "@/components/tinex/icon-tile";
import { Money } from "@/components/tinex/money";
import { TransactionRow } from "@/components/tinex/transaction-row";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Menu, MenuPopup, MenuRadioGroup, MenuRadioItem, MenuSeparator, MenuTrigger } from "@/components/ui/menu";
import { SegmentedControl, SegmentedControlItem } from "@/components/ui/segmented-control";
import { type FeedItem, groupByDay } from "@/lib/finance";
import { iconByName } from "@/lib/icons";
import type { Category, Currency, MockData } from "@/lib/mock/types";
import { periodLabel, periodOf, shiftPeriod, type Period } from "@/lib/period";
import { convert } from "@/lib/rates";
import { cn } from "@/lib/utils";

/* ---------- filter state ---------- */

export type KindFilter = "all" | "expense" | "income" | "transfer";
export type PeriodPick = "all" | "week" | "month" | "lastMonth" | "year";

export interface TxFilter {
  kind: KindFilter;
  period: PeriodPick;
  accountId?: string;
  categoryId?: string;
  query: string;
}

export const EMPTY_FILTER: TxFilter = { kind: "all", period: "all", query: "" };

const PERIODS: { id: PeriodPick; label: string }[] = [
  { id: "all", label: "All time" },
  { id: "week", label: "This week" },
  { id: "month", label: "This month" },
  { id: "lastMonth", label: "Last month" },
  { id: "year", label: "This year" },
];

export function pickPeriod(p: PeriodPick): Period | undefined {
  if (p === "week") return periodOf("week");
  if (p === "month") return periodOf("month");
  if (p === "lastMonth") return shiftPeriod(periodOf("month"), -1);
  if (p === "year") return periodOf("year");
  return undefined;
}

/** Filters start from the URL (`?kind=expense&cat=…&acc=…&period=month&q=…`) so a filtered view can be linked to. */
export function useTxFilter(): [TxFilter, (patch: Partial<TxFilter>) => void, () => void] {
  const [f, setF] = useState<TxFilter>(EMPTY_FILTER);
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const kind = q.get("kind") as KindFilter | null;
    const period = q.get("period") as PeriodPick | null;
    setF({
      kind: kind && ["expense", "income", "transfer"].includes(kind) ? kind : "all",
      period: period && PERIODS.some((p) => p.id === period) ? period : "all",
      accountId: q.get("acc") ?? undefined,
      categoryId: q.get("cat") ?? undefined,
      query: q.get("q") ?? "",
    });
  }, []);
  return [f, (patch) => setF((s) => ({ ...s, ...patch })), () => setF(EMPTY_FILTER)];
}

export const isFiltered = (f: TxFilter) => f.kind !== "all" || f.period !== "all" || !!f.accountId || !!f.categoryId || !!f.query.trim();

/* ---------- filter bar ---------- */

function FilterMenu({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: { id: string; label: string; color?: string }[];
  onChange: (id: string) => void;
}) {
  const current = options.find((o) => o.id === value);
  const active = value !== options[0].id;
  return (
    <Menu>
      <MenuTrigger className={chipClass(active)}>
        {active && current?.color && <span aria-hidden className="size-2 rounded-full" style={{ backgroundColor: current.color }} />}
        {active ? current?.label : label}
        <ChevronDown className="size-3.5 opacity-60" />
      </MenuTrigger>
      <MenuPopup align="start">
        <MenuRadioGroup value={value} onValueChange={(v) => onChange(v as string)}>
          {options.map((o, i) => (
            <span key={o.id}>
              {i === 1 && <MenuSeparator />}
              <MenuRadioItem value={o.id}>{o.label}</MenuRadioItem>
            </span>
          ))}
        </MenuRadioGroup>
      </MenuPopup>
    </Menu>
  );
}

/**
 * Search, type switch and three filter chips (period, account, category). An active chip shows its value
 * and is tinted; "Clear" resets everything. Prod had only All / Income / Expense and a separate
 * "Filtered view" card that only a link from Analytics could open.
 */
export function FilterBar({ data, f, set, clear }: { data: MockData; f: TxFilter; set: (p: Partial<TxFilter>) => void; clear: () => void }) {
  const cats = data.categories.filter((c) => f.kind === "all" || f.kind === "transfer" || c.kind === f.kind);
  return (
    <div className="flex flex-col gap-3">
      <div className="relative">
        <Search className="pointer-events-none absolute top-1/2 left-3 z-10 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input className="ps-7" placeholder="Search by name" value={f.query} onChange={(e) => set({ query: e.target.value })} aria-label="Search transactions" />
      </div>
      <SegmentedControl className="w-full">
        {(["all", "expense", "income", "transfer"] as const).map((k) => (
          <SegmentedControlItem
            key={k}
            className={cn("flex-1", f.kind === k && k === "expense" && "text-expense", f.kind === k && k === "income" && "text-income")}
            data-checked={f.kind === k ? "" : undefined}
            aria-pressed={f.kind === k}
            onClick={() => set({ kind: k, categoryId: k === "transfer" ? undefined : f.categoryId })}
          >
            {k === "all" ? "All" : k === "expense" ? "Expenses" : k === "income" ? "Income" : "Transfers"}
          </SegmentedControlItem>
        ))}
      </SegmentedControl>
      <ChipRow className="items-center">
        <FilterMenu label="Period" value={f.period} options={PERIODS} onChange={(id) => set({ period: id as PeriodPick })} />
        <FilterMenu
          label="Account"
          value={f.accountId ?? "any"}
          options={[{ id: "any", label: "Any account" }, ...data.accounts.map((a) => ({ id: a.id, label: a.name, color: a.color }))]}
          onChange={(id) => set({ accountId: id === "any" ? undefined : id })}
        />
        {f.kind !== "transfer" && (
          <FilterMenu
            label="Category"
            value={f.categoryId ?? "any"}
            options={[{ id: "any", label: "Any category" }, ...cats.map((c) => ({ id: c.id, label: c.name, color: c.color }))]}
            onChange={(id) => set({ categoryId: id === "any" ? undefined : id })}
          />
        )}
        {isFiltered(f) && (
          <button type="button" onClick={clear} className="inline-flex h-8 shrink-0 items-center gap-1 px-2 text-muted-foreground text-xs hover:text-foreground">
            <X className="size-3.5" />
            Clear
          </button>
        )}
      </ChipRow>
    </div>
  );
}

/* ---------- totals ---------- */

export interface FeedTotals {
  income: number;
  expense: number;
  count: number;
  byCategory: { category: Category; amount: number; count: number }[];
}

/** Income, spending and per-category spending of a feed, in base currency. Transfers only count as items. */
export function feedTotals(data: MockData, feed: FeedItem[], base: Currency): FeedTotals {
  let income = 0;
  let expense = 0;
  const cat = new Map<string, { amount: number; count: number }>();
  for (const it of feed) {
    if (it.type !== "tx") continue;
    const a = data.accounts.find((x) => x.id === it.tx.accountId);
    if (!a) continue;
    const v = convert(it.tx.amount, a.currency, base);
    if (it.tx.kind === "income") income += v;
    else {
      expense += v;
      const c = cat.get(it.tx.categoryId) ?? { amount: 0, count: 0 };
      cat.set(it.tx.categoryId, { amount: c.amount + v, count: c.count + 1 });
    }
  }
  const byCategory = [...cat.entries()]
    .map(([id, c]) => ({ category: data.categories.find((x) => x.id === id)!, ...c }))
    .filter((r) => r.category)
    .sort((a, b) => b.amount - a.amount);
  return { income, expense, count: feed.length, byCategory };
}

/* ---------- list ---------- */

const PAGE = 12;

/** Day cards; rows open the edit dialog. Transfers are not editable yet in the prototype. Shows 12 days, then "Show more". */
export function DayList({ data, feed, base, accountId }: { data: MockData; feed: FeedItem[]; base: Currency; /** Account page: amounts and day totals as they hit this account. */ accountId?: string }) {
  const { open } = useAddDialog();
  const [limit, setLimit] = useState(PAGE);
  const groups = useMemo(() => groupByDay(data, feed, base, accountId), [data, feed, base, accountId]);
  return (
    <div className="flex flex-col gap-4">
      {groups.slice(0, limit).map((g) => (
        <DayGroup key={g.key} group={g}>
          {g.items.map((it) => (
            <TransactionRow key={it.id} data={data} item={it} accountId={accountId} onSelect={it.type === "tx" ? () => open({ edit: it.tx }) : undefined} />
          ))}
        </DayGroup>
      ))}
      {groups.length > limit && (
        <Button variant="outline" className="self-center" onClick={() => setLimit((l) => l + PAGE)}>
          Show more
        </Button>
      )}
    </div>
  );
}

/* ---------- category rows (rail) ---------- */

/** Top spending categories of the current list; each opens its category page. */
export function CategoryLinks({ rows, total, period }: { rows: FeedTotals["byCategory"]; total: number; period: PeriodPick }) {
  return (
    <>
      {rows.slice(0, 6).map((r) => (
        <Link
          key={r.category.id}
          href={`/transactions/category/${r.category.id}${period !== "all" && period !== "lastMonth" ? `?unit=${period}` : ""}`}
          className="flex items-center gap-3 px-3 py-2.5 outline-none transition-colors hover:bg-surface-hover focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
        >
          <IconTile icon={iconByName(r.category.icon)} color={r.category.color} size="sm" />
          <span className="min-w-0 flex-1">
            <span className="flex items-baseline justify-between gap-2">
              <span className="truncate font-medium text-sm">{r.category.name}</span>
              <Money amount={-r.amount} className="text-sm" />
            </span>
            <span className="mt-1 block h-1 overflow-hidden rounded-full bg-divider">
              <span className="block h-full rounded-full" style={{ width: `${Math.max((r.amount / (total || 1)) * 100, 2)}%`, backgroundColor: r.category.color }} />
            </span>
          </span>
          <ChevronRight className="size-4 text-muted-foreground" />
        </Link>
      ))}
    </>
  );
}

export const periodText = (p: PeriodPick) => {
  const per = pickPeriod(p);
  return per ? periodLabel(per) : "All time";
};
