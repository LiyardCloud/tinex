import type { Context } from 'hono';
import type { Firestore } from 'firebase-admin/firestore';
import type { Currency } from '@/core/models';
import { buildFinanceData, type FinanceData } from '@/modules/finance';
import type { AuthEnv } from '../auth';
import type { Rates, RatesSource } from '../rates';
import { Ledger } from './ledger';
import type { TransactionsCache } from './tx-cache';

export interface V1Deps {
  db: Firestore;
  rates: RatesSource;
  txCache: TransactionsCache;
  /** The moment numbers are computed for (tests pin it). */
  now: () => Date;
}

export type V1Context = Context<AuthEnv>;

/** The caller's data; never a uid from the request. */
export const ledgerOf = (deps: V1Deps, c: V1Context) => new Ledger(deps.db, c.var.caller.uid);

/**
 * modules/finance over the caller's data, built as Home builds it (useFinanceData). `wishes`: read the wishlist
 * items too — only Available and Runway need them (TNX-136); account balances do not.
 */
export async function financeOf(
  deps: V1Deps,
  ledger: Ledger,
  { wishes = false }: { wishes?: boolean } = {},
): Promise<{ data: FinanceData; base: Currency; rates: Rates; now: Date }> {
  const now = deps.now();
  const rates = await deps.rates();
  const input = await ledger.financeInput(rates.rates, deps.txCache, now, undefined, { wishes });
  return { data: buildFinanceData(input), base: input.baseCurrency, rates, now };
}

/** A list answer: every list has the same shape; only transactions and transfers have more than one page. */
export const list = <T>(data: T[], nextCursor: string | null = null) => ({ data, nextCursor });
