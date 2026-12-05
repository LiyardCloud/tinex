"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowLeft, Pencil, Receipt } from "lucide-react";
import { AccountDialog, ArchivedNote } from "@/components/accounts/account-dialog";
import { WidgetCard } from "@/components/dashboard/widget-card";
import { PageSkeleton } from "@/components/page";
import { BalanceChart } from "@/components/tinex/charts";
import { IconTile } from "@/components/tinex/icon-tile";
import { Money } from "@/components/tinex/money";
import { Panel } from "@/components/tinex/panel";
import { EmptyState } from "@/components/tinex/states";
import { DayList } from "@/components/transactions/feed";
import { Button } from "@/components/ui/button";
import { balanceSeries, buildFeed, isLiquid, periodTotals } from "@/lib/finance";
import { accountColor, accountIcon, ACCOUNT_TYPE_LABEL } from "@/lib/icons";
import { accountBalance, useMockData } from "@/lib/mock/store";
import type { Account, MockData } from "@/lib/mock/types";
import { periodOf } from "@/lib/period";
import { usePrefs } from "@/lib/prefs";
import { convert } from "@/lib/rates";

/**
 * One account (A1). Prod: a hero with Txns / Income / Spent, an "Account settings" card
 * (currency, type, Mark saving, Delete) and the list. Here the settings live in the Edit dialog;
 * the page is the balance, this month in / out, the balance over 90 days and the history.
 * No Add / Transfer buttons here (A1 comment): the Add in the nav bar does both.
 * Desktop: hero + history in the main column; chart and details in the rail.
 */
export default function AccountPage() {
  const data = useMockData();
  const { id } = useParams<{ id: string }>();
  const account = data?.accounts.find((a) => a.id === id);
  return (
    <div className="mx-auto w-full max-w-3xl px-4 pt-6 pb-24 md:max-w-6xl md:px-8 md:pt-10 md:pb-10">
      {!data ? <PageSkeleton /> : account ? <AccountView data={data} account={account} /> : <p className="text-muted-foreground text-sm">Account not found.</p>}
    </div>
  );
}

function AccountView({ data, account }: { data: MockData; account: Account }) {
  const { baseCurrency } = usePrefs();
  const [editing, setEditing] = useState(false);
  const feed = useMemo(() => buildFeed(data, { accountId: account.id }), [data, account.id]);
  const balance = accountBalance(data, account);
  const month = periodTotals(data, periodOf("month"), baseCurrency, account.id);
  const color = accountColor(account);
  const points = useMemo(() => {
    const end = new Date();
    const start = new Date(end);
    start.setDate(start.getDate() - 90);
    return balanceSeries(data, baseCurrency, start, end, account.id);
  }, [data, baseCurrency, account.id]);

  const chart = feed.length > 0 && (
    <WidgetCard title="Balance · 90 days" className="p-3">
      <BalanceChart points={points} currency={account.currency} color={color} height={160} yWidth={60} />
    </WidgetCard>
  );

  return (
    <>
      <header className="mb-6 flex items-center gap-3">
        <Button variant="ghost" size="icon" aria-label="Back to accounts" render={<Link href="/accounts" />}>
          <ArrowLeft />
        </Button>
        <IconTile icon={accountIcon(account)} color={color} size="lg" />
        <div className="min-w-0 flex-1">
          <h1 className="truncate font-heading font-semibold text-2xl tracking-tight">{account.name}</h1>
          <p className="flex items-center gap-1.5 text-muted-foreground text-xs">
            {ACCOUNT_TYPE_LABEL[account.type]} · {account.currency}
            {account.isDefault && <span className="rounded-full bg-primary/15 px-1.5 py-px font-medium text-[10px] text-primary">Default</span>}
          </p>
        </div>
        {/* Icon only (A1 comment). */}
        <Button variant="outline" size="icon" aria-label="Edit account" onClick={() => setEditing(true)}>
          <Pencil />
        </Button>
      </header>

      <div className="flex flex-col gap-5 md:grid md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] md:items-start md:gap-6">
        <div className="flex min-w-0 flex-col gap-5">
          {account.archived && <ArchivedNote account={account} />}
          <Panel variant="tint" glow tint={color} className="p-4 md:p-5">
            <p className="font-medium text-muted-foreground text-xs uppercase tracking-widest">{isLiquid(account) || account.archived ? "Balance" : "Savings · not in available"}</p>
            <Money amount={balance} currency={account.currency} tone={balance < 0 ? "expense" : "none"} className="mt-1 block font-bold text-4xl tracking-tight md:text-5xl" />
            {account.currency !== baseCurrency && (
              <p className="mt-1 text-muted-foreground text-xs">
                ≈ <Money amount={convert(balance, account.currency, baseCurrency)} />
              </p>
            )}
            <div className="mt-4 grid grid-cols-2 gap-3 border-divider border-t pt-3">
              <div>
                <p className="text-muted-foreground text-xs">In · this month</p>
                <Money amount={month.income} currency={account.currency} tone={month.income ? "income" : "none"} className="block font-semibold text-sm" />
              </div>
              <div>
                <p className="text-muted-foreground text-xs">Out · this month</p>
                <Money amount={-month.expense} currency={account.currency} tone={month.expense ? "expense" : "none"} className="block font-semibold text-sm" />
              </div>
            </div>
          </Panel>

          {chart && <div className="md:hidden">{chart}</div>}

          {feed.length === 0 ? (
            <EmptyState icon={Receipt} title="No transactions yet" description="Add the first one, or import a bank statement for this account." />
          ) : (
            <section className="flex flex-col gap-3">
              <h2 className="px-0.5 font-semibold text-muted-foreground text-xs uppercase tracking-wider">History · {feed.length}</h2>
              <DayList data={data} feed={feed} base={baseCurrency} accountId={account.id} />
            </section>
          )}
        </div>

        <aside className="hidden flex-col gap-6 md:sticky md:top-10 md:flex">
          {chart}
          <Details account={account} />
        </aside>
      </div>

      <AccountDialog open={editing} onOpenChange={setEditing} data={data} account={account} />
    </>
  );
}

/** Desktop rail: what prod showed in "Account settings", read-only. Changing it is Edit. */
function Details({ account }: { account: Account }) {
  const rows: [string, React.ReactNode][] = [
    ["Type", ACCOUNT_TYPE_LABEL[account.type]],
    ["Currency", account.currency],
    ["In available balance", isLiquid(account) ? "Yes" : "No"],
    ["Default for new transactions", account.isDefault ? "Yes" : "No"],
  ];
  return (
    <WidgetCard title="Details" list>
      {rows.map(([k, v]) => (
        <div key={k} className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm">
          <span className="text-muted-foreground">{k}</span>
          <span className="font-medium">{v}</span>
        </div>
      ))}
    </WidgetCard>
  );
}
