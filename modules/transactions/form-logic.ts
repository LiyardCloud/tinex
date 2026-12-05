import type { Category, CreateTransactionInput, Currency, Transaction } from '@/core/models';
import { SYSTEM_CATEGORIES } from '@/core/models/category';
import type { AccountView } from '@/lib/view-types';
import { accountBalance, activeAccounts, defaultAccount, type FinanceData, type FinanceTx, marketRateOf, round2, type TransferView } from '@/modules/finance';

const pad = (n: number) => String(n).padStart(2, '0');

/** Date and time inputs of a form (local time); now when no date is given. */
export function splitDate(d?: Date): { date: string; time: string } {
  const x = d ?? new Date();
  return { date: `${x.getFullYear()}-${pad(x.getMonth() + 1)}-${pad(x.getDate())}`, time: `${pad(x.getHours())}:${pad(x.getMinutes())}` };
}

/**
 * Active accounts with the balance the pickers show (today, without future-dated entries). `keep`: accounts an
 * edited entry already sits on stay in the list even when archived, so the form shows them as they are.
 */
export function pickerAccounts(data: FinanceData, now: Date = new Date(), keep: (string | undefined)[] = []): AccountView[] {
  const active = activeAccounts(data);
  const kept = keep.flatMap((id) => {
    const a = id ? data.accountById.get(id) : undefined;
    return a && !active.some((x) => x.id === a.id) ? [a] : [];
  });
  return [...active, ...kept].map((a) => ({ ...a, balance: accountBalance(data, a, now) }));
}

/** USD per 1 unit of the currency: the `exchangeRate` a transaction stores (same rule as the transfer legs). */
export const usdRateOf = (rates: Record<string, number>, c: Currency): number => (c === 'USD' ? 1 : rates[c] ? 1 / rates[c] : 1);

/** The account a new entry starts on: the asked one, else the default, else the first active one. */
export function startAccountId(data: FinanceData, accounts: AccountView[], preferred?: string): string {
  if (preferred && accounts.some((a) => a.id === preferred)) return preferred;
  const def = defaultAccount(data);
  return (def && accounts.some((a) => a.id === def.id) ? def.id : accounts[0]?.id) ?? '';
}

/**
 * «They receive» before the person types it: the sent sum in one currency, the market conversion otherwise (I4).
 * `rates`: 1 USD = rates[currency].
 */
export function autoReceived(rates: Record<string, number>, sent: number, from: Currency, to: Currency): number {
  if (!(sent > 0)) return 0;
  return from === to ? sent : round2(sent * marketRateOf(rates, from, to));
}

/** Ids of the Transfer Out / Transfer In system categories, or null when this user has none yet. */
export function transferCategoryIds(categories: Category[]): { outCategoryId: string; inCategoryId: string } | null {
  const out = categories.find((c) => c.name === SYSTEM_CATEGORIES.TRANSFER_OUT);
  const inc = categories.find((c) => c.name === SYSTEM_CATEGORIES.TRANSFER_IN);
  return out && inc ? { outCategoryId: out.id, inCategoryId: inc.id } : null;
}

/** What the edit dialog opens for an id: a plain transaction, or the transfer either of its legs belongs to. */
export type EditTarget = { type: 'tx'; tx: FinanceTx } | { type: 'transfer'; tr: TransferView };

export function findEditTarget(data: FinanceData, id: string): EditTarget | null {
  const tx = data.transactions.find((t) => t.id === id);
  if (tx) return { type: 'tx', tx };
  const tr = data.transfers.find((t) => t.id === id || t.out?.id === id || t.in?.id === id);
  return tr ? { type: 'transfer', tr } : null;
}

/** A deleted document as the input that creates it again (Undo): same fields and date, new id. */
export function recreateInput(t: Transaction | FinanceTx): { input: CreateTransactionInput; currency: Currency } {
  const input: CreateTransactionInput = {
    accountId: t.accountId,
    amount: t.amount,
    type: t.type,
    categoryId: t.categoryId,
    description: t.description,
    date: new Date(t.date),
    tags: t.tags ?? [],
  };
  const optional = ['sourceName', 'merchantName', 'notes', 'excludeFromAnalytics', 'exchangeRate', 'fee', 'pairId', 'marketRate'] as const;
  for (const k of optional) if (t[k] !== undefined) (input as unknown as Record<string, unknown>)[k] = t[k];
  return { input, currency: t.currency };
}
