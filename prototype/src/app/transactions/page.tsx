"use client";

import { Page, PageSkeleton } from "@/components/page";
import { TransactionRow } from "@/components/transactions/transaction-row";
import { Empty, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { sortByDateDesc, useMockData } from "@/lib/mock/store";
import { t } from "@/lib/i18n";

/** Plain list for now; grouping by day, search and filters are TNX-28. */
export default function TransactionsPage() {
  const data = useMockData();
  if (!data) {
    return (
      <Page title={t.nav.transactions}>
        <PageSkeleton />
      </Page>
    );
  }
  const list = sortByDateDesc(data.transactions);
  return (
    <Page title={t.nav.transactions} actions={<span className="text-muted-foreground text-sm tabular-nums">{list.length}</span>}>
      {list.length === 0 ? (
        <Empty>
          <EmptyHeader>
            <EmptyTitle>{t.tx.empty}</EmptyTitle>
          </EmptyHeader>
        </Empty>
      ) : (
        <ul className="divide-y" data-testid="tx-list">
          {list.map((tx) => (
            <TransactionRow
              key={tx.id}
              tx={tx}
              account={data.accounts.find((a) => a.id === tx.accountId)}
              category={data.categories.find((c) => c.id === tx.categoryId)}
            />
          ))}
        </ul>
      )}
    </Page>
  );
}
