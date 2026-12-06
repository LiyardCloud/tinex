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
  const optional = ['sourceName', 'merchantName', 'notes', 'excludeFromAnalytics', 'exchangeRate', 'fee', 'pairId', 'marketRate', 'importId', 'notificationId'] as const;
  for (const k of optional) if (t[k] !== undefined) (input as unknown as Record<string, unknown>)[k] = t[k];
  return { input, currency: t.currency };
}

/* ---------- Add form helpers (TNX-124) ---------- */

type NamedTx = { type: string; categoryId: string; description: string; merchantName?: string; date: Date | string };

/** Most used category among `matches` (a tie goes to the most recent), null when none. */
function mostUsed(matches: NamedTx[]): string | null {
  const stats = new Map<string, { n: number; last: number }>();
  for (const t of matches) {
    const s = stats.get(t.categoryId) ?? { n: 0, last: 0 };
    s.n += 1;
    s.last = Math.max(s.last, new Date(t.date).getTime());
    stats.set(t.categoryId, s);
  }
  let best: string | null = null;
  let top = { n: 0, last: 0 };
  for (const [id, s] of stats) if (s.n > top.n || (s.n === top.n && s.last > top.last)) [best, top] = [id, s];
  return best;
}

/**
 * The category a new entry gets from its name while the person types (the old form did this): the one past entries
 * with the same name used most (statement names count too, as on import); else a category named like the entry
 * («Taxi» → Taxi, «Кафе Пузата хата» → Кафе); else the most used one of past names that start with what is typed
 * (at least 3 letters). Only `categories` (pickable, of the entry's kind) count. null: leave the choice as it is.
 */
export function categoryForName(transactions: NamedTx[], categories: Pick<Category, 'id' | 'name'>[], name: string, kind: 'income' | 'expense'): string | null {
  const key = normName(name);
  if (key.length < 3) return null;
  const valid = new Set(categories.map((c) => c.id));
  const own = transactions.filter((t) => t.type === kind && valid.has(t.categoryId));
  const names = (t: NamedTx) => [normName(t.description), ...(t.merchantName ? [normName(t.merchantName)] : [])];

  const exact = mostUsed(own.filter((t) => names(t).includes(key)));
  if (exact) return exact;

  const words = key.split(' ');
  const byName = categories.find((c) => normName(c.name) === key) ?? categories.find((c) => words.includes(normName(c.name)));
  if (byName) return byName.id;

  return mostUsed(own.filter((t) => names(t).some((n) => n.startsWith(key))));
}

const normName = (s: string) => s.trim().replace(/\s+/g, ' ').toLowerCase();

/** How many entries each account and category had in the last `days` days (up to `now`). */
export function usageCounts(transactions: { accountId: string; categoryId: string; date: Date | string }[], now: Date = new Date(), days = 30): Map<string, number> {
  const from = now.getTime() - days * 86_400_000;
  const counts = new Map<string, number>();
  for (const t of transactions) {
    const at = new Date(t.date).getTime();
    if (at < from || at > now.getTime()) continue;
    for (const id of [t.accountId, t.categoryId]) counts.set(id, (counts.get(id) ?? 0) + 1);
  }
  return counts;
}

/** Most used first (the pickers of the Add form); equal ones keep their order. */
export function byUsage<T extends { id: string }>(items: T[], counts: Map<string, number>): T[] {
  return items
    .map((it, i) => ({ it, i, n: counts.get(it.id) ?? 0 }))
    .sort((a, b) => b.n - a.n || a.i - b.i)
    .map((x) => x.it);
}
