"use client";

import { useState } from "react";
import { Inbox, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PrototypeSwitches } from "@/components/shell/app-shell";
import { AccountRow, AccountTile } from "@/components/tinex/account-card";
import { BalanceHero, StatFigure } from "@/components/tinex/balance-hero";
import { BudgetRing } from "@/components/tinex/budget-ring";
import { CategoryBreakdownRow } from "@/components/tinex/category-row";
import { BalanceChart, ProjectionChart, TrendChart } from "@/components/tinex/charts";
import { Chip, ChipRow } from "@/components/tinex/chip";
import { DayGroup } from "@/components/tinex/day-group";
import { IconTile } from "@/components/tinex/icon-tile";
import { Money } from "@/components/tinex/money";
import { PageBody, PageHeader } from "@/components/tinex/page-header";
import { ListPanel, Panel } from "@/components/tinex/panel";
import { PeriodSwitcher } from "@/components/tinex/period-switcher";
import { SectionHeader } from "@/components/tinex/section-header";
import { EmptyState, ScreenSkeleton } from "@/components/tinex/states";
import { TransactionForm } from "@/components/tinex/transaction-form";
import { TransactionRow } from "@/components/tinex/transaction-row";
import { TransferForm } from "@/components/tinex/transfer-form";
import { UpcomingRow } from "@/components/tinex/upcoming-row";
import {
  balanceSeries,
  balancesBase,
  budgetProgress,
  buildFeed,
  categoryBreakdown,
  endOfMonth,
  groupByDay,
  monthlySeries,
  periodTotals,
  runway,
  upcoming,
  upcomingTotals,
} from "@/lib/finance";
import { iconByName } from "@/lib/icons";
import { accountBalance, useMockData } from "@/lib/mock/store";
import { periodOf } from "@/lib/period";
import { usePrefs } from "@/lib/prefs";

const TOKENS = [
  ["background", "Page"],
  ["card", "Card"],
  ["surface", "Translucent surface"],
  ["border", "Border"],
  ["primary", "Primary (green)"],
  ["income", "Income"],
  ["expense", "Expense"],
  ["saving", "Savings"],
  ["warning", "Warning"],
  ["muted-foreground", "Secondary text"],
] as const;

function Block({ id, title, note, children }: { id: string; title: string; note?: string; children: React.ReactNode }) {
  return (
    <section id={id} className="scroll-mt-20 space-y-3">
      <div>
        <h2 className="font-bold text-base tracking-tight">{title}</h2>
        {note && <p className="mt-0.5 max-w-2xl text-muted-foreground text-xs">{note}</p>}
      </div>
      {children}
    </section>
  );
}

export default function DesignPage() {
  const data = useMockData();
  const { baseCurrency } = usePrefs();
  const [period, setPeriod] = useState(() => periodOf("month"));
  const [chip, setChip] = useState("all");

  if (!data) {
    return (
      <>
        <PageHeader title="Design system" />
        <PageBody>
          <ScreenSkeleton />
        </PageBody>
      </>
    );
  }

  const now = new Date();
  const month = periodOf("month");
  const bal = balancesBase(data, baseCurrency);
  const totals = periodTotals(data, month, baseCurrency);
  const up = upcoming(data, endOfMonth());
  const upT = upcomingTotals(up, baseCurrency);
  const feed = buildFeed(data);
  const groups = groupByDay(data, feed, baseCurrency).slice(0, 2);
  const future = feed.find((i) => new Date(i.date) > now);
  const transfer = feed.find((i) => i.type === "transfer" && data.accounts.find((a) => a.id === i.tr.fromAccountId)!.currency !== data.accounts.find((a) => a.id === i.tr.toAccountId)!.currency);
  const income = feed.find((i) => i.type === "tx" && i.tx.kind === "income" && new Date(i.date) <= now);
  const expense = feed.find((i) => i.type === "tx" && i.tx.kind === "expense" && new Date(i.date) <= now);
  const budgets = budgetProgress(data);
  const ringSamples = [
    { ...budgets[0], spent: budgets[0].budget.limit * 0.42 },
    { ...budgets[1], spent: budgets[1].budget.limit * 0.86 },
    { ...budgets[2], spent: budgets[2].budget.limit * 1.12 },
  ];
  const cats = categoryBreakdown(data, period, baseCurrency).slice(0, 3);
  const start = new Date(now);
  start.setDate(start.getDate() - 30);
  const series = balanceSeries(data, baseCurrency, start, now);
  const editTx = data.transactions.find((t) => t.kind === "expense" && new Date(t.date) <= now)!;

  return (
    <>
      <PageHeader title="Design system" description="Tinex components, systematized from the production app" actions={<PrototypeSwitches className="hidden w-64 sm:flex" />} />
      <PageBody className="space-y-10">
        <Panel variant="subtle" className="p-4 text-sm">
          <p>Every screen is built only from these parts: the production look, made consistent.</p>
          <PrototypeSwitches className="mt-3 sm:hidden" />
        </Panel>

        <Block id="tokens" title="Tokens" note="Taken from the production app. Light theme now uses the same green as dark (prod light was blue).">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
            {TOKENS.map(([name, label]) => (
              <div key={name} className="overflow-hidden rounded-xl border">
                <div className="h-12 border-b" style={{ background: `var(--${name})` }} />
                <div className="p-2">
                  <p className="font-medium text-xs">{label}</p>
                  <p className="font-mono text-[10px] text-muted-foreground">--{name}</p>
                </div>
              </div>
            ))}
          </div>
          <Panel className="space-y-1 p-4">
            <p className="font-bold text-4xl tracking-tight">Display 36 bold</p>
            <p className="font-bold text-lg tracking-tight">Page title 18 bold</p>
            <p className="font-semibold text-muted-foreground text-xs uppercase tracking-wider">Section 12 uppercase</p>
            <p className="font-medium text-sm">Row title 14 medium</p>
            <p className="text-muted-foreground text-xs">Meta 12 · Inter · radius 12 cards, 16 account tiles</p>
          </Panel>
        </Block>

        <Block id="money" title="Money" note="One formatter for every amount. The sign is always written, never color-only (TNX-19, TNX-22).">
          <Panel className="flex flex-wrap gap-x-6 gap-y-2 p-4 text-sm">
            <Money amount={1520.5} sign="always" tone="auto" />
            <Money amount={-842.1} sign="always" tone="auto" />
            <Money amount={18450} />
            <Money amount={-120} currency="USD" tone="auto" />
            <Money amount={2600} currency="EUR" tone="muted" />
          </Panel>
        </Block>

        <Block id="buttons" title="Buttons">
          <Panel className="flex flex-wrap gap-2 p-4">
            <Button>
              <Plus />
              Add transaction
            </Button>
            <Button variant="outline">Outline</Button>
            <Button variant="secondary">Secondary</Button>
            <Button variant="ghost">Ghost</Button>
            <Button variant="destructive-outline">Delete</Button>
            <Button disabled>Disabled</Button>
          </Panel>
        </Block>

        <Block id="icons" title="Icon tiles" note="Colored tile = category or account. Glow only on account tiles, as in prod.">
          <Panel className="flex flex-wrap items-center gap-3 p-4">
            {data.categories.map((c) => (
              <IconTile key={c.id} icon={iconByName(c.icon)} color={c.color} />
            ))}
            <IconTile icon={iconByName("PiggyBank")} color="#f59e0b" size="lg" />
            <IconTile icon={iconByName("CreditCard")} color="#6366f1" size="sm" />
          </Panel>
        </Block>

        <Block id="headers" title="Section header">
          <Panel className="space-y-3 p-4">
            <SectionHeader title="Accounts" href="/accounts" />
            <SectionHeader title="Recent" />
          </Panel>
        </Block>

        <Block id="hero" title="Balance hero" note="Available = cards + cash, total balance under it, runway on the right.">
          <div className="grid gap-4 lg:grid-cols-2">
            <BalanceHero liquid={bal.liquid} total={bal.total} income={totals.income} expense={totals.expense} />
            <Panel className="flex gap-3 p-4">
              <StatFigure kind="income" label="Income" amount={totals.income} />
              <StatFigure kind="expense" label="Spent" amount={totals.expense} upcoming={upT.expense} />
            </Panel>
          </div>
        </Block>

        <Block id="accounts" title="Accounts" note="Carousel tiles are not cut off (prod cut the last card). Savings are amber.">
          <div className="-mx-4 flex gap-3 overflow-x-auto px-4 pb-2 scrollbar-hide">
            {data.accounts.map((a) => (
              <AccountTile key={a.id} account={a} balance={accountBalance(data, a)} />
            ))}
          </div>
          <ListPanel className="max-w-xl">
            {data.accounts.slice(0, 3).map((a, i) => (
              <AccountRow key={a.id} account={a} balance={accountBalance(data, a)} selected={i === 1} />
            ))}
          </ListPanel>
        </Block>

        <Block id="rows" title="Transaction rows" note="Category bar on the left (prod). States: expense, income, cross-currency transfer with hidden loss, future (pending, not in balance), selected.">
          <ListPanel className="max-w-xl">
            {expense && <TransactionRow data={data} item={expense} href="#rows" />}
            {income && <TransactionRow data={data} item={income} href="#rows" />}
            {transfer && <TransactionRow data={data} item={transfer} href="#rows" />}
            {future && <TransactionRow data={data} item={future} href="#rows" />}
            {expense && <TransactionRow data={data} item={expense} href="#rows" selected />}
          </ListPanel>
        </Block>

        <Block id="days" title="Day groups" note="Date and day total outside the card, rows of the day inside. Same-minute entries keep the order they were typed.">
          <div className="max-w-xl space-y-4">
            {groups.map((g) => (
              <DayGroup key={g.key} group={g}>
                {g.items.map((i) => (
                  <TransactionRow key={i.id} data={data} item={i} href="#days" />
                ))}
              </DayGroup>
            ))}
          </div>
        </Block>

        <Block id="upcoming" title="Upcoming" note="Forecast only, no Execute. Expected income is shown but not counted.">
          <ListPanel className="max-w-xl">
            {up.slice(0, 4).map((u) => (
              <UpcomingRow key={u.id} data={data} item={u} />
            ))}
          </ListPanel>
        </Block>

        <Block id="budgets" title="Budget rings (Home)" note="Normal, close to limit (≥80%), over. State is also written as text.">
          <Panel className="flex gap-2 overflow-x-auto p-4 scrollbar-hide">
            {ringSamples.map((b) => (
              <BudgetRing key={b.budget.id} category={b.category} spent={b.spent} limit={b.budget.limit} currency={b.budget.currency} />
            ))}
          </Panel>
        </Block>

        <Block id="controls" title="Period and filters" note="Arrows move by the selected unit. Can't go into the future.">
          <Panel className="space-y-4 p-4">
            <PeriodSwitcher custom value={period} onChange={setPeriod} />
            <ChipRow>
              {["all", "expense", "income", "transfer"].map((c) => (
                <Chip key={c} pressed={chip === c} onClick={() => setChip(c)}>
                  {c[0].toUpperCase() + c.slice(1)}
                </Chip>
              ))}
              <Chip color="#22c55e">Groceries</Chip>
            </ChipRow>
          </Panel>
        </Block>

        <Block id="categories" title="Category breakdown" note="All categories of the period (not top-5), share and change vs previous period.">
          <ListPanel className="max-w-xl">
            {cats.map((r) => (
              <CategoryBreakdownRow key={r.category.id} row={r} />
            ))}
          </ListPanel>
        </Block>

        <Block id="charts" title="Charts" note="Balance axis fits the data (prod chart started at zero and looked flat).">
          <div className="grid gap-4 lg:grid-cols-3">
            <Panel className="p-4">
              <SectionHeader title="Balance · 30 days" />
              <BalanceChart points={series} />
            </Panel>
            <Panel className="p-4">
              <SectionHeader title="Income vs spent" />
              <TrendChart months={monthlySeries(data, baseCurrency)} />
            </Panel>
            <Panel className="p-4">
              <SectionHeader title="Runway projection" />
              <ProjectionChart points={runway(data, baseCurrency, "current").points} />
            </Panel>
          </div>
        </Block>

        <Block id="forms" title="Forms" note="One form for add and edit: account → amount → name → category → date/time. Edit saves only on Save. Transfer: same controls, fee folded.">
          <div className="grid max-w-3xl gap-4">
            <Panel className="p-4">
              <SectionHeader title="Add" className="mb-3" />
              <TransactionForm data={data} />
            </Panel>
            <Panel className="p-4">
              <SectionHeader title="Edit" className="mb-3" />
              <TransactionForm data={data} initial={editTx} />
            </Panel>
            <Panel className="p-4">
              <SectionHeader title="Transfer" className="mb-3" />
              <TransferForm data={data} />
            </Panel>
          </div>
        </Block>

        <Block id="states" title="Empty and loading" note="Loading shows skeletons in the final layout — never an empty state (prod flashed “No Accounts”).">
          <div className="grid gap-4 lg:grid-cols-2">
            <EmptyState icon={Inbox} title="No transactions in this period" description="Try another period or clear the filters." action={<Button size="sm" variant="outline">Clear filters</Button>} />
            <div className="max-h-72 overflow-hidden">
              <ScreenSkeleton rows={2} />
            </div>
          </div>
        </Block>
      </PageBody>
    </>
  );
}
