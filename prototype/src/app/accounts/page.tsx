"use client";

import { Page, PageSkeleton } from "@/components/page";
import { Card, CardHeader, CardPanel } from "@/components/ui/card";
import { accountBalance, useMockData } from "@/lib/mock/store";
import { useFormat } from "@/lib/prefs";
import { t } from "@/lib/i18n";

/** Balances only; account detail, dates and charts are TNX-28. */
export default function AccountsPage() {
  const data = useMockData();
  const f = useFormat();
  if (!data) {
    return (
      <Page title={t.nav.accounts}>
        <PageSkeleton />
      </Page>
    );
  }
  const rows = data.accounts.map((a) => ({ a, balance: accountBalance(data, a) }));
  const total = rows.reduce((s, r) => s + f.toBase(r.balance, r.a.currency), 0);
  return (
    <Page title={t.nav.accounts}>
      <Card className="mb-4">
        <CardHeader>
          <div className="text-muted-foreground text-sm">{t.common.total}</div>
          <div className="font-heading font-semibold text-2xl tabular-nums">{f.money(total)}</div>
        </CardHeader>
      </Card>
      <Card>
        <CardPanel>
          <ul className="divide-y" data-testid="account-list">
            {rows.map(({ a, balance }) => (
              <li key={a.id} className="flex items-center gap-3 py-3">
                <span className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: a.color }} />
                <div className="min-w-0 flex-1">
                  <div className="truncate font-medium text-sm">{a.name}</div>
                  <div className="text-muted-foreground text-xs capitalize">
                    {a.type} · {a.currency}
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-sm tabular-nums" data-account={a.id}>
                    {f.money(balance, a.currency)}
                  </div>
                  {a.currency !== f.baseCurrency && (
                    <div className="text-muted-foreground text-xs tabular-nums">≈ {f.money(f.toBase(balance, a.currency))}</div>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </CardPanel>
      </Card>
    </Page>
  );
}
