"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ChevronDown, ChevronRight, ListFilter, Search, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Menu, MenuPopup, MenuRadioGroup, MenuRadioItem, MenuSeparator, MenuTrigger } from "@/components/ui/menu";
import { SegmentedControl, SegmentedControlItem } from "@/components/ui/segmented-control";
import { chipClass, ChipRow } from "@/components/tinex/chip";
import { DayGroup } from "@/components/tinex/day-group";
import { IconTile } from "@/components/tinex/icon-tile";
import { Money } from "@/components/tinex/money";
import { TransactionRow } from "@/components/tinex/transaction-row";
import { WidgetCard } from "@/components/tinex/widget-card";
import type { Currency } from "@/core/models";
import { iconByName } from "@/lib/icons";
import { cn } from "@/lib/utils";
import { activeAccounts, type FeedItem, type FeedTotals, type FinanceData, pickableCategories } from "@/modules/finance";
import { useAddDialog } from "./add-dialog";
import { dayGroupsOf, EMPTY_FILTER, filterSearch, isFiltered, parseFilter, PERIOD_PICKS, type PeriodPick, type TxFilter } from "./feed-logic";

/**
 * List filter kept in the URL (`?kind&cat&acc&period&q`): a reload or a shared link shows the same list.
 * Read once on mount, written with replaceState so typing in the search does not add history entries.
 */
export function useTxFilter(): [TxFilter, (patch: Partial<TxFilter>) => void, () => void] {
  const [f, setF] = useState<TxFilter>(EMPTY_FILTER);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    setF(parseFilter(window.location.search));
    setReady(true);
  }, []);
  useEffect(() => {
    if (!ready) return;
    const q = filterSearch(f);
    const url = `${window.location.pathname}${q ? `?${q}` : ""}`;
    if (url !== `${window.location.pathname}${window.location.search}`) window.history.replaceState(window.history.state, "", url);
  }, [f, ready]);
  return [f, (patch) => setF((s) => ({ ...s, ...patch })), () => setF(EMPTY_FILTER)];
}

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
 * Search by name, type switch and three filter chips (period, account, category). An active chip shows its
 * value and is tinted; «Clear» resets everything (T1). No «Filtered View» card.
 */
export function FilterBar({ data, f, set, clear }: { data: FinanceData; f: TxFilter; set: (p: Partial<TxFilter>) => void; clear: () => void }) {
  const cats = pickableCategories(data.categories).filter((c) => f.kind === "all" || f.kind === "transfer" || c.type === f.kind);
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
        <FilterMenu label="Period" value={f.period} options={PERIOD_PICKS} onChange={(id) => set({ period: id as PeriodPick })} />
        <FilterMenu
          label="Account"
          value={f.accountId ?? "any"}
          options={[{ id: "any", label: "Any account" }, ...activeAccounts(data).map((a) => ({ id: a.id, label: a.name, color: a.color }))]}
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
          <Button variant="ghost" size="sm" onClick={clear} className="h-8 shrink-0 gap-1 px-2 text-muted-foreground text-xs hover:text-foreground">
            <X className="size-3.5" />
            Clear
          </Button>
        )}
      </ChipRow>
    </div>
  );
}

/* ---------- summary ---------- */

/** Income, Spent and Net · N items of whatever the filters show; «Filtered» badge when filters are on (T1). */
export function SummaryCard({ totals, title, filtered }: { totals: FeedTotals; title: string; filtered: boolean }) {
  const net = totals.income - totals.expense;
  return (
    <WidgetCard
      title={title}
      action={
        filtered && (
          <span className="inline-flex items-center gap-1 rounded-full bg-primary/15 px-2 py-0.5 font-medium text-[11px] text-primary">
            <ListFilter className="size-3" />
            Filtered
          </span>
        )
      }
      className="flex flex-col gap-3 p-4"
    >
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
        <span className="text-muted-foreground">
          Net · {totals.count} {totals.count === 1 ? "item" : "items"}
        </span>
        <Money amount={net} sign="always" tone="auto" className="font-semibold" />
      </div>
    </WidgetCard>
  );
}

/* ---------- list ---------- */

const PAGE = 12;

/** Day cards, 12 days at a time with «Show more»; rows open the edit dialog (transfers too, as their pair). */
export function DayList({ data, feed, base, accountId }: { data: FinanceData; feed: FeedItem[]; base: Currency; /** Account page: amounts as they hit this account. */ accountId?: string }) {
  const { open } = useAddDialog();
  const [limit, setLimit] = useState(PAGE);
  const groups = useMemo(() => dayGroupsOf(data, feed, base, accountId), [data, feed, base, accountId]);
  return (
    <div className="flex flex-col gap-4">
      {groups.slice(0, limit).map((g) => (
        <DayGroup key={g.key} group={g}>
          {g.items.map((row) => (
            <TransactionRow key={row.id} row={row} onSelect={() => open({ editId: row.id })} />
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
          href={`/transactions/category/${r.category.id}?from=transactions${period !== "all" && period !== "lastMonth" ? `&unit=${period}` : ""}`}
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
