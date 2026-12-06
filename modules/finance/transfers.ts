import type { Account, CreateTransactionInput, Currency, UpdateTransactionInput } from '@/core/models';
import { convertWith } from '@/shared/services/currencyService';
import type { Period } from '@/lib/period';
import { conv, currencyOf, type FinanceData, inSpan, round2, type TransferView } from './data';

export interface TransferLoss {
  transfer: TransferView;
  /** Negative = money lost vs the market rate, fee included, in base currency. 0 when no market rate was saved. */
  lossBase: number;
  /** Rate spread vs market, percent (negative = worse than market). */
  spreadPct: number;
  converted: boolean;
  /** False for older transfers saved without a market rate: their loss is unknown and counts as 0. */
  hasRate: boolean;
}

/**
 * The one place transfer losses are counted (Home, Analytics, Transfers). Loss = what arrived minus what the
 * market rate saved at the time would have given, minus the fee. A same-currency transfer has rate 1 and loses
 * only its fee. One-sided transfers (older data) are left out.
 */
export function transferLosses(data: FinanceData, p: Period, base: Currency): { items: TransferLoss[]; total: number } {
  const items: TransferLoss[] = [];
  for (const tr of data.transfers) {
    if (!tr.out || !tr.in || !inSpan(p, tr.date)) continue;
    const from = currencyOf(data, tr.fromAccountId, base);
    const to = currencyOf(data, tr.toAccountId, base);
    const converted = from !== to;
    const rate = converted ? tr.marketRate : 1;
    if (!rate) {
      items.push({ transfer: tr, lossBase: 0, spreadPct: 0, converted, hasRate: false });
      continue;
    }
    const market = tr.amountFrom * rate;
    const spread = tr.amountTo - market;
    const lossBase = conv(data, spread, to, base) - conv(data, tr.fee, from, base);
    items.push({ transfer: tr, lossBase: round2(lossBase), spreadPct: market ? (spread / market) * 100 : 0, converted, hasRate: true });
  }
  return { items, total: round2(items.reduce((s, i) => s + i.lossBase, 0)) };
}

/** Money sent by the transfers, in `base` (the Transfers page summary). */
export function transfersMoved(data: FinanceData, items: TransferLoss[], base: Currency): number {
  return round2(items.reduce((s, i) => s + conv(data, i.transfer.amountFrom, currencyOf(data, i.transfer.fromAccountId, base), base), 0));
}

/** Converted transfers grouped by currency pair («USD → UAH»), worst first. */
export function transferPairs(data: FinanceData, items: TransferLoss[], base: Currency) {
  const map = new Map<string, { pair: string; count: number; lossBase: number }>();
  for (const i of items) {
    if (!i.converted || !i.hasRate) continue;
    const pair = `${currencyOf(data, i.transfer.fromAccountId, base)} → ${currencyOf(data, i.transfer.toAccountId, base)}`;
    const e = map.get(pair) ?? { pair, count: 0, lossBase: 0 };
    map.set(pair, { pair, count: e.count + 1, lossBase: round2(e.lossBase + i.lossBase) });
  }
  return [...map.values()].sort((a, b) => a.lossBase - b.lossBase);
}

/** Leg rate as production stores it: USD per 1 unit of the leg currency. */
/** USD per 1 unit of the currency: the `exchangeRate` a transaction stores. */
export const usdRate = (rates: Record<string, number>, c: Currency) => (c === 'USD' ? 1 : rates[c] ? 1 / rates[c] : 1);

/** Market rate now: target currency per 1 unit of source. */
export const marketRateOf = (rates: Record<string, number>, from: Currency, to: Currency) => convertWith(rates, 1, from, to);

export interface TransferInput {
  from: Account;
  to: Account;
  amountFrom: number;
  amountTo: number;
  fee?: number;
  date: Date;
  notes?: string;
}

/**
 * The Transfer Out / Transfer In pair for a new transfer, with the market rate at this moment on Transfer Out.
 * `rates` come from currencyService (fetchExchangeRates).
 */
export function transferPairCreate(
  t: TransferInput,
  ids: { pairId: string; outCategoryId: string; inCategoryId: string },
  rates: Record<string, number>,
): { out: CreateTransactionInput & { currency: Currency }; in: CreateTransactionInput & { currency: Currency } } {
  const common = { date: t.date, tags: [], pairId: ids.pairId, ...(t.notes ? { notes: t.notes } : {}) };
  return {
    out: {
      ...common,
      accountId: t.from.id,
      currency: t.from.currency,
      type: 'expense',
      amount: Math.abs(t.amountFrom),
      categoryId: ids.outCategoryId,
      description: `To ${t.to.name}`,
      exchangeRate: usdRate(rates, t.from.currency),
      marketRate: marketRateOf(rates, t.from.currency, t.to.currency),
      ...(t.fee ? { fee: Math.abs(t.fee) } : {}),
    },
    in: {
      ...common,
      accountId: t.to.id,
      currency: t.to.currency,
      type: 'income',
      amount: Math.abs(t.amountTo),
      categoryId: ids.inCategoryId,
      description: `From ${t.from.name}`,
      exchangeRate: usdRate(rates, t.to.currency),
    },
  };
}

export interface TransferChanges {
  fromAccount?: Account;
  toAccount?: Account;
  amountFrom?: number;
  amountTo?: number;
  /** null removes the fee. */
  fee?: number | null;
  date?: Date;
}

/**
 * Updates for both legs of an edited transfer: amount, account, date and fee stay in step on both sides.
 * The leg rates follow the accounts' currencies; the market rate is taken again only when the currency pair
 * changes (an amount fix keeps the rate of its day; an older transfer without a rate stays without one).
 */
export function transferPairUpdate(
  tr: TransferView,
  changes: TransferChanges,
  accounts: Account[],
  rates: Record<string, number>,
): { out: UpdateTransactionInput; in: UpdateTransactionInput } {
  if (!tr.out || !tr.in) throw new Error('transferPairUpdate: both legs are needed');
  const byId = (id: string | undefined) => accounts.find((a) => a.id === id);
  const from = changes.fromAccount ?? byId(tr.fromAccountId);
  const to = changes.toAccount ?? byId(tr.toAccountId);
  if (!from || !to) throw new Error('transferPairUpdate: unknown account');
  if (from.id === to.id) throw new Error('transferPairUpdate: same account on both sides');
  const pairChanged = from.currency !== tr.out.currency || to.currency !== tr.in.currency;
  const date = changes.date ? { date: changes.date } : {};
  const out: UpdateTransactionInput = {
    id: tr.out.id,
    accountId: from.id,
    currency: from.currency,
    amount: Math.abs(changes.amountFrom ?? tr.amountFrom),
    description: `To ${to.name}`,
    exchangeRate: usdRate(rates, from.currency),
    ...date,
  };
  if (changes.fee !== undefined) out.fee = changes.fee ? Math.abs(changes.fee) : undefined;
  if (pairChanged) out.marketRate = marketRateOf(rates, from.currency, to.currency);
  const inLeg: UpdateTransactionInput = {
    id: tr.in.id,
    accountId: to.id,
    currency: to.currency,
    amount: Math.abs(changes.amountTo ?? tr.amountTo),
    description: `From ${from.name}`,
    exchangeRate: usdRate(rates, to.currency),
    ...date,
  };
  return { out, in: inLeg };
}
