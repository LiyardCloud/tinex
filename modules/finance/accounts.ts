import type { Account, AccountConversionPlan, Currency } from '@/core/models';
import { conv, type FinanceData, round2 } from './data';
import { usdRate } from './transfers';

/** Savings are capital, not money to spend this month. The flag, not the type, decides (A1). */
export const isLiquid = (a: Account) => !a.isSaving && !a.archived;

/** Accounts that show in lists, pickers and balances. Archived ones keep only their history. */
export const activeAccounts = (data: Pick<FinanceData, 'accounts'>) => data.accounts.filter((a) => !a.archived);

/** The account Add starts with: the default one, else the first active one. */
export const defaultAccount = (data: Pick<FinanceData, 'accounts'>): Account | undefined =>
  activeAccounts(data).find((a) => a.isDefault) ?? activeAccounts(data)[0];

/** How much history an account has (delete / archive dialog). */
export function accountUsage(data: FinanceData, id: string) {
  return {
    transactions: data.transactions.filter((t) => t.accountId === id).length,
    transfers: data.transfers.filter((t) => t.fromAccountId === id || t.toAccountId === id).length,
  };
}

/**
 * Balance at `at`, in the account currency. The stored balance already holds every transaction, future-dated
 * ones too (TransactionRepository), so entries after `at` are taken back out. Transfer fees are not in the
 * stored balance; they are taken from the source account here (prototype rule: the fee leaves the account).
 */
export function accountBalance(data: FinanceData, account: Account, at: Date = new Date()): number {
  const t0 = at.getTime();
  let sum = account.balance;
  for (const t of data.transactions) {
    if (t.accountId !== account.id || t.date.getTime() <= t0) continue;
    sum -= t.type === 'income' ? t.amount : -t.amount;
  }
  for (const tr of data.transfers) {
    const past = tr.date.getTime() <= t0;
    if (tr.fromAccountId === account.id) sum += past ? -tr.fee : tr.amountFrom;
    if (tr.toAccountId === account.id && !past) sum -= tr.amountTo;
  }
  return round2(sum);
}

/**
 * Available = active accounts that are not savings; Total = every active account. Scheduled payments are
 * never subtracted (02.12, option A): they are a forecast, not money gone.
 */
export function balancesBase(data: FinanceData, base: Currency, now: Date = new Date()) {
  let total = 0;
  let liquid = 0;
  for (const a of activeAccounts(data)) {
    const v = conv(data, accountBalance(data, a, now), a.currency, base);
    total += v;
    if (isLiquid(a)) liquid += v;
  }
  return { total: round2(total), liquid: round2(liquid) };
}

/**
 * Moving an account with history to another currency (ST1): every amount on it is converted at today's rate
 * (`data.rates`), so its balance means the same money. Transfer legs keep their pair: the leg on this account
 * changes currency, the market rate saved on Transfer Out is restated against the new currency.
 * `balance` is the new stored balance (the form may adjust it afterwards).
 */
export function accountConversion(data: FinanceData, account: Account, to: Currency): AccountConversionPlan {
  const from = account.currency;
  const c = (n: number) => round2(conv(data, n, from, to));
  const unit = conv(data, 1, from, to);
  const rate = (had?: number) => (had !== undefined ? { exchangeRate: usdRate(data.rates, to) } : {});
  const transactions: AccountConversionPlan['transactions'] = data.transactions
    .filter((t) => t.accountId === account.id)
    .map((t) => ({ id: t.id, amount: c(t.amount), currency: to, ...rate(t.exchangeRate) }));
  for (const tr of data.transfers) {
    const out = tr.out;
    const inn = tr.in;
    if (out && out.accountId === account.id) {
      transactions.push({
        id: out.id,
        amount: c(out.amount),
        currency: to,
        ...(out.fee ? { fee: c(out.fee) } : {}),
        ...rate(out.exchangeRate),
        // Partner currency per 1 unit of this account: per 1 new unit now.
        ...(out.marketRate ? { marketRate: out.marketRate / unit } : {}),
      });
    }
    if (inn && inn.accountId === account.id) {
      transactions.push({ id: inn.id, amount: c(inn.amount), currency: to, ...rate(inn.exchangeRate) });
      // The partner's Transfer Out keeps «this account's currency per 1 of its own»: restate it.
      if (out?.marketRate && out.accountId !== account.id) transactions.push({ id: out.id, marketRate: out.marketRate * unit });
    }
  }
  const scheduled = data.scheduled.filter((s) => s.accountId === account.id).map((s) => ({ id: s.id, amount: c(s.amount), currency: to }));
  return { accountId: account.id, currency: to, balance: c(account.balance), rate: unit, transactions, scheduled };
}

/** An account's balance at `at`, converted to `base` (the «≈» line under a foreign-currency balance). */
export function accountBalanceIn(data: FinanceData, account: Account, base: Currency, at: Date = new Date()): number {
  return round2(conv(data, accountBalance(data, account, at), account.currency, base));
}

/** Sum of the accounts' balances in `base` (a group total on Accounts). */
export function accountsTotal(data: FinanceData, accounts: Account[], base: Currency, at: Date = new Date()): number {
  return round2(accounts.reduce((s, a) => s + conv(data, accountBalance(data, a, at), a.currency, base), 0));
}

/** Total, Available and the part of Total in savings, in `base` (the Accounts total card). */
export function balanceSplit(data: FinanceData, base: Currency, now: Date = new Date()) {
  const { total, liquid } = balancesBase(data, base, now);
  return { total, liquid, savings: round2(total - liquid) };
}
