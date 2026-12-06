import type { Currency } from '@/core/models';
import { wallClock, zonedTime } from '../v1/time-zone';

/**
 * Bank notifications forwarded by an iPhone Shortcut (TNX-131), as pure functions: which bank sent it, and the
 * transaction in its text. A parser knows a transaction only by its exact shape; everything else (price alerts,
 * cashback offers, confirmations, declined payments) is ignored, so noise never changes a balance.
 */

export type BankSource = 'privat24' | 'monobank' | 'bybit';

/** The app names the Shortcut sends (`App` of the Notification trigger), lower-cased. Wallet repeats Privat24: not read. */
const SOURCES: Record<string, BankSource> = {
  privat24: 'privat24',
  'приват24': 'privat24',
  privatbank: 'privat24',
  monobank: 'monobank',
  mono: 'monobank',
  bybit: 'bybit',
};

/** How the source is named on transactions (`sourceName`) and in the app. */
export const SOURCE_NAMES: Record<BankSource, string> = { privat24: 'Privat24', monobank: 'monobank', bybit: 'Bybit Card' };

export const sourceOf = (app: string): BankSource | null => SOURCES[app.trim().toLowerCase()] ?? null;

export interface ParsedBankTx {
  kind: 'expense' | 'income';
  /** Positive, in `currency`. */
  amount: number;
  currency: Currency;
  /** Merchant or what the bank calls the operation: the transaction's name. */
  description: string;
  /** The bank's own category (Privat24) or a hint from the emoji (monobank). */
  bankCategory?: string;
  /** Card mask as the bank writes it (`4*27`), or null when the text names none. */
  card: string | null;
  date: Date;
  /** Card balance after the operation, when the bank tells it. */
  balance?: number;
}

export type IgnoreReason = 'declined' | 'not_a_transaction' | 'unknown_source';

export type ParseResult = { status: 'transaction'; tx: ParsedBankTx } | { status: 'ignored'; reason: IgnoreReason };

export interface BankNotificationInput {
  source: string;
  title: string;
  text: string;
}

const SYMBOLS: Record<string, Currency> = { '₴': 'UAH', грн: 'UAH', UAH: 'UAH', $: 'USD', USD: 'USD', '€': 'EUR', EUR: 'EUR' };
const CURRENCY = '(₴|грн|UAH|\\$|USD|€|EUR)';
/** «1 235.6», «80 089,34», «2.84»: digits with space / no-break space groups and an optional decimal part. */
const NUMBER = '(\\d[\\d \\u00a0\\u202f]*(?:[.,]\\d{1,2})?)';

export function parseMoney(s: string): number {
  const n = Number(s.replace(/[\s  ]/g, '').replace(',', '.'));
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : NaN;
}

const lines = (s: string) => s.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
const ignored = (reason: IgnoreReason): ParseResult => ({ status: 'ignored', reason });

/**
 * The moment a time-only stamp («17:20») means: that time in `tz` on the day the notification came, or the day
 * before when that would be in the future (a 03:15 auto-payment notified at 06:07 is today; 23:59 notified at
 * 00:01 is yesterday).
 */
export function timeOnDay(tz: string, receivedAt: Date, h: number, mi: number): Date {
  const w = wallClock(tz, receivedAt);
  const at = (d: number) => new Date(zonedTime(tz, w.y, w.m, d, h).getTime() + mi * 60_000);
  const today = at(w.d);
  return today.getTime() > receivedAt.getTime() + 5 * 60_000 ? at(w.d - 1) : today;
}

/** «Супермаркети та продукти. АТБ» → category + merchant; «Поповнення мобільного: +380…» → the operation only. */
function splitPrivat(rest: string): { description: string; bankCategory?: string } {
  const dot = rest.indexOf('. ');
  if (dot > 0) return { bankCategory: rest.slice(0, dot).trim(), description: rest.slice(dot + 2).trim() };
  const colon = rest.indexOf(':');
  if (colon > 0) return { bankCategory: rest.slice(0, colon).trim(), description: rest.slice(0, colon).trim() };
  return { description: rest.trim() };
}

const PRIVAT_FIRST = new RegExp(`^([+\\-−])${NUMBER}\\s?${CURRENCY}\\s+(.+)$`);
const PRIVAT_CARD = /^(\d\*\d{2,4})\s+(\d{1,2}):(\d{2})$/;
const PRIVAT_BALANCE = new RegExp(`^Бал\\.\\s*${NUMBER}\\s?${CURRENCY}`);

/**
 * Privat24: `-680.98₴ Супермаркети та продукти. АТБ` / `4*27 17:20` / `Бал. 80 089.34₴`, sometimes a
 * `Комісія 4₴` line (the amount already includes it). `Відмова. …` is a declined payment.
 */
function parsePrivat({ title, text }: BankNotificationInput, receivedAt: Date, tz: string): ParseResult {
  const ls = lines([title, text].filter(Boolean).join('\n'));
  if (ls[0]?.startsWith('Відмова')) return ignored('declined');
  const first = ls[0]?.match(PRIVAT_FIRST);
  const card = ls[1]?.match(PRIVAT_CARD);
  if (!first || !card) return ignored('not_a_transaction');
  const amount = parseMoney(first[2]);
  const currency = SYMBOLS[first[3]];
  if (!(amount > 0) || !currency) return ignored('not_a_transaction');
  const balanceLine = ls.map((l) => l.match(PRIVAT_BALANCE)).find(Boolean);
  return {
    status: 'transaction',
    tx: {
      kind: first[1] === '+' ? 'income' : 'expense',
      amount,
      currency,
      ...splitPrivat(first[4]),
      card: card[1],
      date: timeOnDay(tz, receivedAt, Number(card[2]), Number(card[3])),
      ...(balanceLine ? { balance: parseMoney(balanceLine[1]) } : {}),
    },
  };
}

/** monobank puts a category emoji before the amount. */
const MONO_EMOJI: Record<string, string> = {
  '🚕': 'Transport',
  '🚌': 'Transport',
  '⛽': 'Transport',
  '🛒': 'Products',
  '🍔': 'Restaurants & Cafes',
  '☕': 'Restaurants & Cafes',
  '🍽': 'Restaurants & Cafes',
  '💊': 'Healthcare',
  '🎬': 'Entertainment',
  '🛍': 'Shopping',
  '📱': 'Bills',
};

const MONO_TITLE = new RegExp(`^(.*?)\\s*([+\\-−]?)${NUMBER}\\s?${CURRENCY}\\s*$`);
const MONO_BALANCE = new RegExp(`^Баланс\\s*${NUMBER}\\s?${CURRENCY}`);

/** monobank: title `🚕 232.14₴` (income `+…`), text `<merchant>` / `Баланс 70 606.26₴`. */
function parseMono({ title, text }: BankNotificationInput, receivedAt: Date): ParseResult {
  const head = title.trim().match(MONO_TITLE);
  const ls = lines(text);
  const balanceIdx = ls.findIndex((l) => MONO_BALANCE.test(l));
  if (!head || balanceIdx < 1) return ignored('not_a_transaction');
  const amount = parseMoney(head[3]);
  const currency = SYMBOLS[head[4]];
  if (!(amount > 0) || !currency) return ignored('not_a_transaction');
  const emoji = head[1].replace(/️/g, '').trim();
  const bankCategory = MONO_EMOJI[emoji];
  return {
    status: 'transaction',
    tx: {
      kind: head[2] === '+' ? 'income' : 'expense',
      amount,
      currency,
      description: ls.slice(0, balanceIdx).join(' '),
      ...(bankCategory ? { bankCategory } : {}),
      card: null,
      date: receivedAt,
      balance: parseMoney(ls[balanceIdx].match(MONO_BALANCE)![1]),
    },
  };
}

const BYBIT_TEXT = new RegExp(`^Authorization of ${NUMBER} ([A-Z]{3}) at (.+?) was made on (\\d{4})-(\\d{2})-(\\d{2}) (\\d{2}):(\\d{2}):(\\d{2})\\.?$`);

/** Bybit Card: title `… Authorization Successful`, text `Authorization of 2.84 USD at <merchant> was made on 2026-11-29 21:06:44.` (UTC). */
function parseBybit({ title, text }: BankNotificationInput, receivedAt: Date): ParseResult {
  if (!/authorization successful/i.test(title)) return ignored('not_a_transaction');
  const m = text.trim().match(BYBIT_TEXT);
  if (!m) return ignored('not_a_transaction');
  const amount = parseMoney(m[1]);
  const currency = SYMBOLS[m[2]];
  if (!(amount > 0) || !currency) return ignored('not_a_transaction');
  const stamped = new Date(Date.UTC(+m[4], +m[5] - 1, +m[6], +m[7], +m[8], +m[9]));
  // The stamp is UTC in every sample; a stamp a day off (another zone) falls back to the moment it came.
  const date = Math.abs(stamped.getTime() - receivedAt.getTime()) < 6 * 3600_000 ? stamped : receivedAt;
  return { status: 'transaction', tx: { kind: 'expense', amount, currency, description: m[3].trim(), card: null, date } };
}

export function parseBankNotification(input: BankNotificationInput, receivedAt: Date, tz: string): ParseResult & { source: BankSource | null } {
  const source = sourceOf(input.source);
  if (!source) return { ...ignored('unknown_source'), source };
  const r = source === 'privat24' ? parsePrivat(input, receivedAt, tz) : source === 'monobank' ? parseMono(input, receivedAt) : parseBybit(input, receivedAt);
  return { ...r, source };
}
