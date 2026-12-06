/**
 * Statement import (IM1), pure part: which bank a file is, which account it belongs to, which rows were
 * imported before, the category a known name gets from history, and the review numbers.
 * The file reading lives in read-statement.ts; saving and undo in hooks/data (useImportStatement, useUndoImport).
 */
import type { Account, Category, CategoryType, Currency, ImportBank } from '@/core/models';
import { isTransferCategory, round2 } from '@/modules/finance';

export type { ImportBank };

export const BANK_LABEL: Record<ImportBank, string> = { monobank: 'Monobank', privat: 'PrivatBank' };
export const BANK_FORMAT: Record<ImportBank, string> = { monobank: 'CSV', privat: 'PDF' };
/** Tile colour of a bank in the Statement card and Recent imports. */
export const BANK_COLOR: Record<ImportBank, string> = { monobank: '#64748b', privat: '#16a34a' };

/* ---------- step 1: what the file is ---------- */

export type StatementKind = 'monobank-csv' | 'pdf';

/**
 * The statement kind from the first bytes of the file, never from its extension: a Monobank CSV starts with its
 * English header ("Date and time", …, "Card currency amount, (UAH)", …); any PDF starts with "%PDF-" (which bank
 * it is, the server tells from the text). Anything else is a format we can't read.
 */
export function sniffStatement(head: string): StatementKind | null {
  const text = head.replace(/^﻿/, '').trimStart();
  if (text.startsWith('%PDF-')) return 'pdf';
  const header = text.split(/\r?\n/, 1)[0] ?? '';
  if (/date and time/i.test(header) && /card currency amount/i.test(header)) return 'monobank-csv';
  return null;
}

const BANK_WORD: Record<ImportBank, string> = { monobank: 'mono', privat: 'privat' };

/**
 * The account a statement most likely belongs to: an active account whose name mentions the bank («Mono»,
 * «Privat»; one in the statement currency first), else the default account if it is in the statement currency,
 * else any account in that currency, else the default one, else the first. '' when there is no active account.
 */
export function guessAccount(
  accounts: Pick<Account, 'id' | 'name' | 'currency' | 'isDefault' | 'archived'>[],
  bank: ImportBank,
  currency: Currency | string,
): string {
  const live = accounts.filter((a) => !a.archived);
  const named = live.filter((a) => a.name.toLowerCase().includes(BANK_WORD[bank]));
  const inCurrency = live.filter((a) => a.currency === currency);
  return (
    named.find((a) => a.currency === currency)?.id ??
    named[0]?.id ??
    inCurrency.find((a) => a.isDefault)?.id ??
    inCurrency[0]?.id ??
    live.find((a) => a.isDefault)?.id ??
    live[0]?.id ??
    ''
  );
}

/* ---------- step 2: review rows ---------- */

/** A parsed statement operation (both parsers give this shape; dates already Date objects). */
export interface ParsedRow {
  date: Date;
  description: string;
  amount: number;
  currency: string;
  type: 'income' | 'expense';
  hash: string;
}

/** A statement row as the person shapes it in the review. */
export interface ReviewRow {
  key: string;
  /** ISO date-time. */
  date: string;
  /** Name as it will be saved (editable). */
  name: string;
  /** Name as the statement wrote it (kept as `merchantName`; history matches it next time). */
  original: string;
  amount: number;
  kind: CategoryType;
  hash: string;
  categoryId: string | null;
  /** Category came from history and the person hasn't touched it. */
  auto: boolean;
  /** Imported before: id of the transaction it created ('' when unknown). Undefined for a new row. */
  duplicateOf?: string;
  /** Already added from a bank notification (TNX-133): id of that transaction in the chosen account. */
  notificationOf?: string;
}

/** Lower case, single spaces, trimmed: «  SILPO  Kyiv» and «silpo kyiv» are the same name. */
export const normName = (s: string) => s.trim().replace(/\s+/g, ' ').toLowerCase();

interface HistoryTx {
  type: string;
  description: string;
  merchantName?: string;
  categoryId: string;
  date: Date | string;
}

/**
 * Category a known name gets: the one used most often by transactions of the same kind whose name (or the
 * statement name it was imported under) matches; a tie goes to the most recent. Only existing, pickable categories
 * of that kind count. null when the name is new.
 */
export function categoryFromHistory(
  transactions: HistoryTx[],
  categories: Pick<Category, 'id' | 'name' | 'type'>[],
  name: string,
  kind: CategoryType,
): string | null {
  const key = normName(name);
  if (!key) return null;
  const valid = new Set(categories.filter((c) => c.type === kind && !isTransferCategory(c)).map((c) => c.id));
  const stats = new Map<string, { n: number; last: number }>();
  for (const t of transactions) {
    if (t.type !== kind || !valid.has(t.categoryId)) continue;
    if (normName(t.description) !== key && (!t.merchantName || normName(t.merchantName) !== key)) continue;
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
 * Review rows of a parsed statement, newest first: duplicates marked from the hashes imported before
 * (`imported`: hash → transaction id), categories from history (`auto`).
 */
export function buildReviewRows(
  parsed: ParsedRow[],
  imported: Record<string, string>,
  history: { transactions: HistoryTx[]; categories: Pick<Category, 'id' | 'name' | 'type'>[] },
): ReviewRow[] {
  return parsed
    .map((p, i) => ({ p, i }))
    .sort((a, b) => b.p.date.getTime() - a.p.date.getTime() || a.i - b.i)
    .map(({ p, i }) => {
      const categoryId = categoryFromHistory(history.transactions, history.categories, p.description, p.type);
      const row: ReviewRow = {
        key: `r${i}`,
        date: p.date.toISOString(),
        name: p.description.trim(),
        original: p.description.trim(),
        amount: p.amount,
        kind: p.type,
        hash: p.hash,
        categoryId,
        auto: !!categoryId,
      };
      if (Object.prototype.hasOwnProperty.call(imported, p.hash)) row.duplicateOf = imported[p.hash];
      return row;
    });
}

/** Neither imported before nor added from a notification. */
export const isFresh = (r: Pick<ReviewRow, 'duplicateOf' | 'notificationOf'>) => r.duplicateOf === undefined && r.notificationOf === undefined;

/** Ticks set by hand win; otherwise new rows are in, and rows already in Tinex (imported or from a notification) out. */
export const isIncluded = (r: Pick<ReviewRow, 'key' | 'duplicateOf' | 'notificationOf'>, picked: Record<string, boolean>) => picked[r.key] ?? isFresh(r);

interface NotificationTx {
  id: string;
  accountId: string;
  type: string;
  amount: number;
  date: Date | string;
  notificationId?: string;
}

/** How far apart a statement operation and its notification may be. */
export const NOTIFICATION_WINDOW_MS = 5 * 60_000;

/** A statement time of exactly 00:00:00 means the statement gave the day only. */
const dayOnly = (d: Date) => d.getHours() === 0 && d.getMinutes() === 0 && d.getSeconds() === 0 && d.getMilliseconds() === 0;

/**
 * Statement rows that are already in `accountId` as transactions added from a bank notification (TNX-133):
 * same account, kind and amount, at most 5 minutes apart (the closest pair first, each transaction once). A row
 * with the day only matches when that day has exactly one such transaction and no other row wants it.
 * Rows imported before (`duplicateOf`) are left alone. Returns row key → transaction id.
 */
export function matchNotifications(rows: ReviewRow[], transactions: NotificationTx[], accountId: string): Record<string, string> {
  const cands = transactions.filter((t) => t.notificationId && t.accountId === accountId);
  if (!cands.length) return {};
  const same = (r: ReviewRow, t: NotificationTx) => t.type === r.kind && round2(t.amount) === round2(r.amount);
  const open = rows.filter((r) => r.duplicateOf === undefined);
  const out: Record<string, string> = {};
  const used = new Set<string>();

  const pairs: { key: string; id: string; gap: number }[] = [];
  for (const r of open) {
    const at = new Date(r.date);
    if (dayOnly(at)) continue;
    for (const t of cands) {
      const gap = Math.abs(new Date(t.date).getTime() - at.getTime());
      if (gap <= NOTIFICATION_WINDOW_MS && same(r, t)) pairs.push({ key: r.key, id: t.id, gap });
    }
  }
  pairs.sort((a, b) => a.gap - b.gap);
  for (const p of pairs) {
    if (out[p.key] || used.has(p.id)) continue;
    out[p.key] = p.id;
    used.add(p.id);
  }

  const byDay = new Map<string, { rows: ReviewRow[]; ids: string[] }>();
  for (const r of open) {
    if (!dayOnly(new Date(r.date))) continue;
    const ids = cands.filter((t) => !used.has(t.id) && same(r, t) && dayKey(new Date(t.date).toISOString()) === dayKey(r.date)).map((t) => t.id);
    if (ids.length !== 1) continue;
    const k = ids[0];
    const g = byDay.get(k) ?? { rows: [], ids };
    g.rows.push(r);
    byDay.set(k, g);
  }
  for (const [id, g] of byDay) if (g.rows.length === 1) out[g.rows[0].key] = id;
  return out;
}

/** The rows with `notificationOf` set for the chosen account (called again when the account changes). */
export function withNotificationMatches(rows: ReviewRow[], transactions: NotificationTx[], accountId: string): ReviewRow[] {
  const m = matchNotifications(rows, transactions, accountId);
  return rows.map((r) => {
    const id = m[r.key];
    if (id === r.notificationOf) return r;
    if (id) return { ...r, notificationOf: id };
    const rest = { ...r };
    delete rest.notificationOf;
    return rest;
  });
}

export interface ReviewTotals {
  /** Rows that will be imported. */
  chosen: ReviewRow[];
  /** New rows (not imported before, not added from a notification). */
  fresh: ReviewRow[];
  /** Already imported rows. */
  old: ReviewRow[];
  /** Rows already added from a bank notification. */
  notified: ReviewRow[];
  /** Chosen rows still without a category. */
  missing: number;
  spent: number;
  income: number;
}

/** «To import»: what is ticked, its Spent / Income, and how many chosen rows still need a category. */
export function reviewTotals(rows: ReviewRow[], picked: Record<string, boolean>): ReviewTotals {
  const chosen = rows.filter((r) => isIncluded(r, picked));
  const sum = (kind: CategoryType) => round2(chosen.filter((r) => r.kind === kind).reduce((a, r) => a + r.amount, 0));
  return {
    chosen,
    fresh: rows.filter(isFresh),
    old: rows.filter((r) => r.duplicateOf !== undefined),
    notified: rows.filter((r) => r.duplicateOf === undefined && r.notificationOf !== undefined),
    missing: chosen.filter((r) => !r.categoryId).length,
    spent: sum('expense'),
    income: sum('income'),
  };
}

/** Label of the Import button: what blocks it, or what it will do. */
export function importLabel(t: Pick<ReviewTotals, 'missing' | 'chosen'>): string {
  if (t.missing) return `Pick ${t.missing} ${t.missing === 1 ? 'category' : 'categories'} first`;
  if (t.chosen.length) return `Import ${t.chosen.length} ${t.chosen.length === 1 ? 'transaction' : 'transactions'}`;
  return 'Nothing selected';
}

/** First and last operation of the statement (all rows, chosen or not). */
export function statementPeriod(rows: Pick<ReviewRow, 'date'>[]): { from: Date; to: Date } | null {
  if (!rows.length) return null;
  const times = rows.map((r) => new Date(r.date).getTime());
  return { from: new Date(Math.min(...times)), to: new Date(Math.max(...times)) };
}

const pad = (n: number) => String(n).padStart(2, '0');
/** Local calendar day of an ISO date-time (statements are in local time). */
export const dayKey = (iso: string) => {
  const d = new Date(iso);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

/** Rows by local day, in the order given (newest first from buildReviewRows). */
export function groupByDay<T extends { date: string }>(rows: T[]): { key: string; rows: T[] }[] {
  const out: { key: string; rows: T[] }[] = [];
  for (const r of rows) {
    const key = dayKey(r.date);
    const last = out[out.length - 1];
    if (last?.key === key) last.rows.push(r);
    else out.push({ key, rows: [r] });
  }
  return out;
}

/** Applies an edit from «Before import»: a changed kind drops a category of the other kind. */
export function editRow(r: ReviewRow, patch: { name: string; kind: CategoryType; categoryId: string | null }): ReviewRow {
  return { ...r, name: patch.name.trim() || r.original, kind: patch.kind, categoryId: patch.categoryId, auto: false };
}

/** Plural helper for row counts: «1 transaction», «3 transactions». */
export const txCount = (n: number) => `${n} ${n === 1 ? 'transaction' : 'transactions'}`;
