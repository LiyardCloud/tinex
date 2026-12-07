"use client";

import { useState } from "react";
import { Inbox, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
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
import { AccountPicker, AmountInput, CategoryPicker } from "@/components/tinex/pickers";
import { SectionHeader } from "@/components/tinex/section-header";
import { EmptyState, ScreenSkeleton } from "@/components/tinex/states";
import { ColourPicker, IconPicker } from "@/components/tinex/style-pickers";
import { TransactionRow } from "@/components/tinex/transaction-row";
import { UpcomingRow } from "@/components/tinex/upcoming-row";
import { WidgetCard } from "@/components/tinex/widget-card";
import { iconByName } from "@/lib/icons";
import { periodOf } from "@/lib/period";
import {
  DEMO_ACCOUNTS,
  DEMO_BALANCE,
  DEMO_BREAKDOWN,
  DEMO_CATEGORIES,
  DEMO_DAYS,
  DEMO_MONTHS,
  DEMO_PROJECTION,
  DEMO_ROWS,
  DEMO_UPCOMING,
} from "./demo-data";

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

/** Catalog of the shared v2 components with made-up sample values (dev only, see page.tsx). */
export function DesignCatalog() {
  const [period, setPeriod] = useState(() => periodOf("month"));
  const [chip, setChip] = useState("all");
  const [account, setAccount] = useState(DEMO_ACCOUNTS[0].id);
  const [category, setCategory] = useState<string | null>(DEMO_CATEGORIES[0].id);
  const [amount, setAmount] = useState("412.60");
  const [colour, setColour] = useState("#22c55e");
  const [icon, setIcon] = useState("ShoppingCart");
  const catOf = (id: string) => DEMO_CATEGORIES.find((c) => c.id === id);

  return (
    <>
      <PageHeader title="Design system" description="Shared v2 components (components/ui, components/tinex). Dev only." />
      <PageBody className="space-y-10">
        <Block id="tokens" title="Tokens" note="app/globals.css. Light theme uses the same green as dark.">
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
            {DEMO_CATEGORIES.map((c) => (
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

        <Block id="hero" title="Balance hero" note="Available = cards + cash minus the next 30 days of planned spending and confirmed wishes, total balance under it, runway on the right.">
          <div className="grid gap-4 lg:grid-cols-2">
            <BalanceHero available={27330.5} total={36720.4} income={52000} expense={18630.2} runwayMonths={4.2} />
            <Panel className="flex gap-3 p-4">
              <StatFigure kind="income" label="Income" amount={52000} />
              <StatFigure kind="expense" label="Spent" amount={18630.2} upcoming={1190} />
            </Panel>
          </div>
        </Block>

        <Block id="accounts" title="Accounts" note="Carousel tiles are not cut off (prod cut the last card). Savings are amber.">
          <div className="-mx-4 flex gap-3 overflow-x-auto px-4 pb-2 scrollbar-hide">
            {DEMO_ACCOUNTS.map((a) => (
              <AccountTile key={a.id} account={a} balance={a.balance} />
            ))}
          </div>
          <ListPanel className="max-w-xl">
            {DEMO_ACCOUNTS.slice(0, 3).map((a, i) => (
              <AccountRow key={a.id} account={a} balance={a.balance} selected={i === 1} />
            ))}
          </ListPanel>
        </Block>

        <Block id="rows" title="Transaction rows" note="Category bar on the left (prod). States: expense, income, cross-currency transfer with hidden loss, future (pending, not in balance), selected.">
          <ListPanel className="max-w-xl">
            {DEMO_ROWS.map((r) => (
              <TransactionRow key={r.id} row={r} href="#rows" />
            ))}
            <TransactionRow row={DEMO_ROWS[0]} href="#rows" selected />
          </ListPanel>
        </Block>

        <Block id="days" title="Day groups" note="Date and day total outside the card, rows of the day inside. Same-minute entries keep the order they were typed.">
          <div className="max-w-xl space-y-4">
            {DEMO_DAYS.map((g) => (
              <DayGroup key={g.key} group={g}>
                {g.items.map((r) => (
                  <TransactionRow key={r.id} row={r} href="#days" />
                ))}
              </DayGroup>
            ))}
          </div>
        </Block>

        <Block id="upcoming" title="Upcoming" note="Forecast only, no Execute. Expected income is shown but not counted.">
          <ListPanel className="max-w-xl">
            {DEMO_UPCOMING.map((u) => (
              <UpcomingRow key={u.id} item={u} category={catOf(u.categoryId)} />
            ))}
          </ListPanel>
        </Block>

        <Block id="budgets" title="Budget rings (Home)" note="Normal, close to limit (≥80%), over. State is also written as text.">
          <Panel className="flex gap-2 overflow-x-auto p-4 scrollbar-hide">
            {[0.42, 0.86, 1.12].map((ratio, i) => (
              <BudgetRing key={ratio} category={DEMO_CATEGORIES[i]} spent={5000 * ratio} limit={5000} currency="UAH" />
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
            {DEMO_BREAKDOWN.map((r) => (
              <CategoryBreakdownRow key={r.category.id} row={r} />
            ))}
          </ListPanel>
        </Block>

        <Block id="charts" title="Charts" note="Balance axis fits the data (prod chart started at zero and looked flat).">
          <div className="grid gap-4 lg:grid-cols-3">
            <Panel className="p-4">
              <SectionHeader title="Balance · 30 days" />
              <BalanceChart points={DEMO_BALANCE} />
            </Panel>
            <Panel className="p-4">
              <SectionHeader title="Income vs spent" />
              <TrendChart months={DEMO_MONTHS} />
            </Panel>
            <Panel className="p-4">
              <SectionHeader title="Runway projection" />
              <ProjectionChart points={DEMO_PROJECTION} />
            </Panel>
          </div>
        </Block>

        <Block id="widget" title="Widget card" note="Title strip inside the card, so widgets line up across columns (I3 → I4).">
          <div className="grid max-w-3xl gap-4 md:grid-cols-2">
            <WidgetCard title="Upcoming" href="#widget" list>
              {DEMO_UPCOMING.slice(0, 2).map((u) => (
                <UpcomingRow key={u.id} item={u} category={catOf(u.categoryId)} />
              ))}
            </WidgetCard>
            <WidgetCard title="Accounts" action={<Money amount={27330.5} whole tone="muted" className="text-xs" />} className="p-4">
              <p className="text-muted-foreground text-sm">Body with padding.</p>
            </WidgetCard>
          </div>
        </Block>

        <Block id="pickers" title="Form controls" note="Amount, account and category pickers of the add/edit forms (the forms come with TNX-90).">
          <Panel className="max-w-3xl space-y-4 p-4">
            <AmountInput value={amount} onChange={setAmount} currency="UAH" tone="expense" />
            <AccountPicker accounts={DEMO_ACCOUNTS} value={account} onChange={setAccount} />
            <CategoryPicker categories={DEMO_CATEGORIES.filter((c) => c.type === "expense")} value={category} onChange={setCategory} />
            <ColourPicker value={colour} onChange={setColour} />
            <IconPicker value={icon} onChange={setIcon} color={colour} />
          </Panel>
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
