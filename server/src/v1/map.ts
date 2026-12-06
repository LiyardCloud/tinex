import type { DocumentData } from 'firebase-admin/firestore';
import type { Account, Budget, Category, ScheduledTransaction, Transaction } from '@/core/models';
import { toDate, wishStatus } from '@/modules/finance';
import { iso } from './http';

/**
 * Firestore documents → the app's models, the same way the app's repositories map them (defaults included), so
 * modules/finance sees on the server exactly what it sees on Home. Then models → the JSON the API answers with
 * (dates as ISO strings, no `userId`).
 */

type Raw = DocumentData & { id: string };
const date = (v: unknown): Date => (v ? toDate(v as Date) : new Date());
const optDate = (v: unknown): Date | undefined => (v ? toDate(v as Date) : undefined);

export const toAccount = (d: Raw): Account => ({
  id: d.id,
  userId: d.userId,
  name: d.name,
  type: d.type,
  currency: d.currency,
  balance: d.balance,
  color: d.color,
  icon: d.icon,
  isDefault: d.isDefault || false,
  isSaving: d.isSaving || false,
  archived: d.archived || false,
  notes: d.notes,
  createdAt: date(d.createdAt),
  updatedAt: date(d.updatedAt),
});

export const toTransaction = (d: Raw): Transaction => ({
  id: d.id,
  userId: d.userId,
  accountId: d.accountId,
  amount: d.amount,
  currency: d.currency,
  type: d.type,
  categoryId: d.categoryId,
  description: d.description,
  date: date(d.date),
  tags: d.tags || [],
  sourceId: d.sourceId,
  sourceName: d.sourceName,
  merchantName: d.merchantName,
  notes: d.notes,
  excludeFromAnalytics: d.excludeFromAnalytics,
  exchangeRate: d.exchangeRate,
  fee: d.fee,
  pairId: d.pairId,
  marketRate: d.marketRate,
  importId: d.importId,
  notificationId: d.notificationId,
  createdAt: date(d.createdAt),
  updatedAt: date(d.updatedAt),
});

export const toCategory = (d: Raw): Category => ({
  id: d.id,
  userId: d.userId,
  name: d.name,
  type: d.type,
  icon: d.icon,
  ...(d.iconName ? { iconName: d.iconName } : {}),
  color: d.color,
  isDefault: d.isDefault || false,
  createdAt: date(d.createdAt),
  updatedAt: date(d.updatedAt),
});

export const toBudget = (d: Raw): Budget => ({
  id: d.id,
  userId: d.userId,
  categoryId: d.categoryId,
  amount: d.amount,
  ...(d.currency ? { currency: d.currency } : {}),
  period: d.period,
  startDate: date(d.startDate),
  endDate: optDate(d.endDate),
  alertThreshold: d.alertThreshold || 80,
  isActive: d.isActive !== undefined ? d.isActive : true,
  createdAt: date(d.createdAt),
  updatedAt: date(d.updatedAt),
});

export const toScheduled = (d: Raw): ScheduledTransaction => ({
  id: d.id,
  userId: d.userId,
  accountId: d.accountId,
  type: d.type,
  amount: d.amount,
  currency: d.currency,
  description: d.description,
  categoryId: d.categoryId,
  tags: d.tags || [],
  fee: d.fee,
  nextDate: date(d.nextDate),
  recurrence: d.recurrence,
  endDate: optDate(d.endDate),
  isActive: d.isActive,
  createdAt: date(d.createdAt),
  updatedAt: date(d.updatedAt),
});

/* ---------- JSON answers ---------- */

/** Drops undefined fields so the JSON stays small and stable. */
const clean = <T extends Record<string, unknown>>(o: T) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T;

export const accountJson = (a: Account) =>
  clean({
    id: a.id,
    name: a.name,
    type: a.type,
    currency: a.currency,
    balance: a.balance,
    color: a.color,
    icon: a.icon,
    isDefault: a.isDefault,
    isSaving: a.isSaving ?? false,
    archived: a.archived ?? false,
    notes: a.notes,
    createdAt: iso(a.createdAt),
    updatedAt: iso(a.updatedAt),
  });

export const transactionJson = (t: Transaction) =>
  clean({
    id: t.id,
    accountId: t.accountId,
    type: t.type,
    amount: t.amount,
    currency: t.currency,
    categoryId: t.categoryId,
    description: t.description,
    date: iso(t.date),
    tags: t.tags,
    merchantName: t.merchantName,
    notes: t.notes,
    excludeFromAnalytics: t.excludeFromAnalytics,
    /** Set on the two legs of a transfer: the transfer id. */
    transferId: t.pairId,
    importId: t.importId,
    /** Auto-added from a bank notification (/v1/bank-notifications). */
    notificationId: t.notificationId,
    sourceName: t.sourceName,
    createdAt: iso(t.createdAt),
    updatedAt: iso(t.updatedAt),
  });

export const categoryJson = (c: Category, system: boolean) =>
  clean({
    id: c.id,
    name: c.name,
    type: c.type,
    icon: c.icon,
    color: c.color,
    /** Transfer Out / Transfer In: kept by the app, cannot be changed or deleted. */
    system,
    createdAt: iso(c.createdAt),
    updatedAt: iso(c.updatedAt),
  });

export const budgetJson = (b: Budget, baseCurrency: string) =>
  clean({
    id: b.id,
    categoryId: b.categoryId,
    amount: b.amount,
    currency: b.currency ?? baseCurrency,
    period: b.period,
    alertThreshold: b.alertThreshold,
    createdAt: iso(b.createdAt),
    updatedAt: iso(b.updatedAt),
  });

export const scheduledJson = (s: ScheduledTransaction) =>
  clean({
    id: s.id,
    accountId: s.accountId,
    type: s.type,
    amount: s.amount,
    currency: s.currency,
    description: s.description,
    categoryId: s.categoryId,
    tags: s.tags,
    nextDate: iso(s.nextDate),
    recurrence: s.recurrence,
    endDate: s.endDate ? iso(s.endDate) : undefined,
    isActive: s.isActive !== false,
    createdAt: iso(s.createdAt),
    updatedAt: iso(s.updatedAt),
  });

export const wishlistJson = (d: Raw) =>
  clean({
    id: d.id,
    name: d.name,
    description: d.description || '',
    icon: d.icon || 'Gift',
    color: d.color || '#ec4899',
    createdAt: iso(optDate(d.createdAt)),
    updatedAt: iso(optDate(d.updatedAt)),
  });

export const wishJson = (d: Raw) =>
  clean({
    id: d.id,
    wishlistId: d.wishlistId,
    name: d.name,
    amount: d.amount,
    currency: d.currency,
    status: wishStatus({ status: d.status, isConfirmed: d.isConfirmed }),
    url: d.url || undefined,
    boughtAt: d.boughtAt ? iso(toDate(d.boughtAt)) : undefined,
    createdAt: iso(optDate(d.createdAt)),
    updatedAt: iso(optDate(d.updatedAt)),
  });
