"use client";

import { useMemo, useState } from "react";
import { Archive, ChevronDown, Plus, Wallet } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from "@/components/ui/collapsible";
import { AccountRow } from "@/components/tinex/account-card";
import { BalanceChart } from "@/components/tinex/charts";
import { Money } from "@/components/tinex/money";
import { EmptyState, LoadError, ScreenSkeleton } from "@/components/tinex/states";
import { WidgetCard } from "@/components/tinex/widget-card";
import type { Account, Currency } from "@/core/models";
import { useFinanceData } from "@/hooks/data";
import { AccountDialog } from "@/modules/accounts";
import { accountBalance, activeAccounts, balancesBase, balanceSeries, conv, type FinanceData, isLiquid, round2 } from "@/modules/finance";

/**
 * Accounts (A1). Two groups instead of prod's one list: what you can spend (Available) and Savings &
 * investments, each with its sum. Archived accounts fold away at the bottom. Prod's «Manage categories» and
 * «All transactions» blocks are gone — both have their own pages.
 * Desktop: groups in the main column; the rail holds the total and the balance over 90 days.
 */
export default function AccountsPage() {
  const { data, base, error, retry } = useFinanceData();
  return (
    <div className="mx-auto w-full max-w-3xl px-4 pt-6 pb-28 md:max-w-6xl md:px-8 md:pt-10 md:pb-10">
      {error ? <LoadError onRetry={retry} /> : data ? <Accounts data={data} base={base} /> : <ScreenSkeleton rows={4} />}
    </div>
  );
}

function Accounts({ data, base }: { data: FinanceData; base: Currency }) {
  const [adding, setAdding] = useState(false);
  const active = activeAccounts(data);
  const archived = data.accounts.filter((a) => a.archived);
  const available = active.filter(isLiquid);
  const savings = active.filter((a) => !isLiquid(a));
  const bal = balancesBase(data, base);
  const sum = (xs: Account[]) => round2(xs.reduce((s, a) => s + conv(data, accountBalance(data, a), a.currency, base), 0));

  return (
    <>
      <header className="mb-6 flex items-center justify-between gap-3">
        <h1 className="font-heading font-semibold text-2xl tracking-tight">Accounts</h1>
        {data.accounts.length > 0 && (
          <Button size="sm" variant="outline" onClick={() => setAdding(true)}>
            <Plus />
            Add account
          </Button>
        )}
      </header>

      {data.accounts.length === 0 ? (
        <EmptyState
          icon={Wallet}
          title="No accounts yet"
          description="Add a card, cash or savings. Every transaction belongs to an account."
          className="py-16"
          action={
            <Button size="sm" onClick={() => setAdding(true)}>
              <Plus />
              Add account
            </Button>
          }
        />
      ) : (
        <div className="flex flex-col gap-5 md:grid md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] md:items-start md:gap-6">
          <div className="flex min-w-0 flex-col gap-5">
            <div className="md:hidden">
              <TotalCard total={bal.total} available={bal.liquid} savings={round2(bal.total - bal.liquid)} />
            </div>
            {available.length > 0 && <Group title="Available" accounts={available} sum={sum(available)} data={data} />}
            {savings.length > 0 && <Group title="Savings & investments" accounts={savings} sum={sum(savings)} data={data} />}
            {archived.length > 0 && <ArchivedGroup accounts={archived} data={data} />}
          </div>
          <aside className="hidden flex-col gap-6 md:sticky md:top-10 md:flex">
            <TotalCard total={bal.total} available={bal.liquid} savings={round2(bal.total - bal.liquid)} />
            {(data.transactions.length > 0 || data.transfers.length > 0) && <TotalChart data={data} base={base} />}
          </aside>
        </div>
      )}

      <AccountDialog open={adding} onOpenChange={setAdding} data={data} />
    </>
  );
}

function Group({ title, accounts, sum, data }: { title: string; accounts: Account[]; sum: number; data: FinanceData }) {
  return (
    <WidgetCard title={title} action={<Money amount={sum} whole tone="muted" className="text-xs" />} list>
      {accounts.map((a) => (
        <AccountRow key={a.id} account={a} balance={accountBalance(data, a)} />
      ))}
    </WidgetCard>
  );
}

function ArchivedGroup({ accounts, data }: { accounts: Account[]; data: FinanceData }) {
  return (
    <Collapsible>
      <CollapsibleTrigger className="group flex w-full items-center gap-2 rounded-lg px-1 py-2 text-muted-foreground text-sm outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring">
        <Archive className="size-4" />
        Archived · {accounts.length}
        <ChevronDown className="ms-auto size-4 transition-transform group-data-panel-open:rotate-180" />
      </CollapsibleTrigger>
      <CollapsiblePanel>
        <div className="mt-2 overflow-hidden rounded-xl border border-surface-border opacity-70">
          {accounts.map((a) => (
            <AccountRow key={a.id} account={a} balance={accountBalance(data, a)} />
          ))}
        </div>
      </CollapsiblePanel>
    </Collapsible>
  );
}

function TotalCard({ total, available, savings }: { total: number; available: number; savings: number }) {
  return (
    <WidgetCard title="Total" className="flex flex-col gap-3 p-4">
      <Money amount={total} whole tone={total < 0 ? "expense" : "none"} className="block font-bold text-3xl tracking-tight" />
      <div className="grid grid-cols-2 gap-3 border-divider border-t pt-3">
        <div>
          <p className="text-muted-foreground text-xs">Available</p>
          <Money amount={available} whole className="block font-semibold text-sm" />
        </div>
        <div>
          <p className="text-muted-foreground text-xs">Savings & investments</p>
          <Money amount={savings} whole className="block font-semibold text-saving text-sm" />
        </div>
      </div>
    </WidgetCard>
  );
}

function TotalChart({ data, base }: { data: FinanceData; base: Currency }) {
  const points = useMemo(() => {
    const end = new Date();
    const start = new Date(end);
    start.setDate(start.getDate() - 90);
    return balanceSeries(data, base, start, end);
  }, [data, base]);
  return (
    <WidgetCard title="Total · 90 days" className="p-3">
      <BalanceChart points={points} currency={base} height={160} yWidth={72} />
    </WidgetCard>
  );
}
