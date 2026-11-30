"use client";

import Link from "next/link";
import { PageSkeleton, Page } from "@/components/page";
import { TransactionRow } from "@/components/transactions/transaction-row";
import { Card, CardAction, CardHeader, CardPanel, CardTitle } from "@/components/ui/card";
import { accountBalance, sortByDateDesc, useMockData } from "@/lib/mock/store";
import { useFormat } from "@/lib/prefs";
import { t } from "@/lib/i18n";

export default function DashboardPage() {
  const data = useMockData();
  const f = useFormat();

  if (!data) {
    return (
      <Page title={t.nav.dashboard}>
        <PageSkeleton />
      </Page>
    );
  }

  const balances = data.accounts.map((a) => ({ account: a, balance: accountBalance(data, a) }));
  const total = balances.reduce((s, b) => s + f.toBase(b.balance, b.account.currency), 0);
  const now = new Date().toISOString();
  const recent = sortByDateDesc(data.transactions.filter((tx) => tx.date <= now)).slice(0, 6);

  return (
    <Page title={t.nav.dashboard}>
      <div className="flex flex-col gap-4">
        <Card>
          <CardHeader>
            <div className="text-muted-foreground text-sm">{t.dashboard.available}</div>
            <div data-testid="total-balance" className="font-heading font-semibold text-3xl tabular-nums tracking-tight">
              {f.money(total)}
            </div>
          </CardHeader>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>{t.dashboard.accounts}</CardTitle>
            <CardAction><Link href="/accounts" className="text-muted-foreground text-sm hover:text-foreground">
              {t.common.seeAll}
            </Link></CardAction>
          </CardHeader>
          <CardPanel>
            <ul className="divide-y">
              {balances.map(({ account, balance }) => (
                <li key={account.id} className="flex items-center gap-3 py-2.5">
                  <span className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: account.color }} />
                  <span className="flex-1 truncate text-sm">{account.name}</span>
                  <span className="text-sm tabular-nums">{f.money(balance, account.currency)}</span>
                </li>
              ))}
            </ul>
          </CardPanel>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>{t.dashboard.recent}</CardTitle>
            <CardAction><Link href="/transactions" className="text-muted-foreground text-sm hover:text-foreground">
              {t.common.seeAll}
            </Link></CardAction>
          </CardHeader>
          <CardPanel>
            <ul className="divide-y">
              {recent.map((tx) => (
                <TransactionRow
                  key={tx.id}
                  tx={tx}
                  account={data.accounts.find((a) => a.id === tx.accountId)}
                  category={data.categories.find((c) => c.id === tx.categoryId)}
                />
              ))}
            </ul>
          </CardPanel>
        </Card>
      </div>
    </Page>
  );
}
