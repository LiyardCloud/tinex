import { deleteApp } from 'firebase-admin/app';
import { Timestamp, type Firestore } from 'firebase-admin/firestore';
import type { Account, Budget, Category, ScheduledTransaction, Transaction } from '@/core/models';
import type { FinanceInput, FinanceWish } from '@/modules/finance';
import { FIREBASE_COLLECTIONS as C } from '@/shared/config/constants';
import type { SeedDocs } from '../../scripts/seed-emulator/transform';
import { createApp, type AppDeps } from '../src/app';
import { readConfig } from '../src/config';
import { adminApp, firestore } from '../src/firebase';
import { fixedRates } from '../src/rates';

/**
 * Shared setup of the /v1 tests (Firestore emulator, scripts/test-server.mjs). A caller is signed in with a fake
 * ID token `uid:<uid>` (the auth path itself is covered by auth.test.ts); every test user gets a fresh uid.
 */
export const cfg = readConfig();
export const db: Firestore = firestore(cfg);

export const RATES = { USD: 1, EUR: 0.9, UAH: 40 };

export function makeApp(extra: Partial<AppDeps> = {}) {
  return createApp({
    db,
    version: 't',
    commit: 't',
    verifyIdToken: async (t) => {
      if (!t.startsWith('uid:')) throw new Error('bad token');
      return { uid: t.slice(4) };
    },
    rateLimit: 100_000,
    ipRateLimit: 100_000,
    rates: fixedRates(RATES),
    ...extra,
  });
}

export const newUid = (tag: string) => `${tag}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

/** Answers are read field by field in the tests; their shapes are checked by the assertions themselves. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = any;

export interface Res<T = Json> {
  status: number;
  body: T;
}

/** A caller: `api('GET', '/v1/accounts')`, `api('POST', '/v1/accounts', {...})`. */
export function client(app: ReturnType<typeof createApp>, uid: string) {
  return async <T = Json>(method: string, path: string, body?: unknown): Promise<Res<T>> => {
    const res = await app.request(path, {
      method,
      headers: { Authorization: `Bearer uid:${uid}`, 'Content-Type': 'application/json' },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
    const text = await res.text();
    return { status: res.status, body: text ? JSON.parse(text) : null };
  };
}

/** Reads a stored document as it is (no API in between). */
export async function stored(collection: string, id: string) {
  return (await db.collection(collection).doc(id).get()).data();
}

/** Writes documents as the seed does (Dates → Timestamps), with ids prefixed so test users never collide. */
export async function writeDocs(collection: string, docs: (Record<string, unknown> & { id: string })[]) {
  for (let i = 0; i < docs.length; i += 400) {
    const batch = db.batch();
    for (const d of docs.slice(i, i + 400)) {
      const { id, ...rest } = d;
      const data = Object.fromEntries(
        Object.entries(rest)
          .filter(([, v]) => v !== undefined)
          .map(([k, v]) => [k, v instanceof Date ? Timestamp.fromDate(v) : v]),
      );
      batch.set(db.collection(collection).doc(id), data);
    }
    await batch.commit();
  }
}

export async function closeDb() {
  await db.terminate();
  await deleteApp(adminApp(cfg));
}

/** Seed ids are fixed («acc-1»): every id and reference gets the user's prefix, so runs never collide. */
const REFS = ['accountId', 'categoryId', 'wishlistId'] as const;

const SEED_COLLECTIONS: Record<keyof SeedDocs, string> = {
  accounts: C.ACCOUNTS,
  categories: C.CATEGORIES,
  transactions: C.TRANSACTIONS,
  budgets: C.BUDGETS,
  scheduledTransactions: C.SCHEDULED_TRANSACTIONS,
  wishlists: C.WISHLISTS,
  wishlistItems: C.WISHLIST_ITEMS,
  userSettings: C.USER_SETTINGS,
};

/** The emulator seed of `uid` with prefixed ids, by collection: `seedDocs(uid, docs)('accounts')`. */
export function seedDocs(uid: string, docs: SeedDocs) {
  return (k: keyof SeedDocs) =>
    docs[k].map((d) => {
      const out: Record<string, unknown> & { id: string } = { ...d, id: d.id === uid ? uid : `${uid}-${d.id}` };
      for (const r of REFS) if (typeof d[r] === 'string' && d[r]) out[r] = `${uid}-${d[r]}`;
      return out;
    });
}

/** Writes the whole seed of `uid` (prefixed ids). */
export async function writeSeed(uid: string, docs: SeedDocs) {
  const p = seedDocs(uid, docs);
  for (const k of Object.keys(SEED_COLLECTIONS) as (keyof SeedDocs)[]) await writeDocs(SEED_COLLECTIONS[k], p(k));
}

const byId = (a: { id: string }, b: { id: string }) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

/**
 * The seed as the app's query hooks hand it to buildFinanceData: transactions newest first, accounts default first
 * then oldest (Firestore breaks ties by document id), active budgets only. Base currency UAH.
 */
export function seedInput(uid: string, docs: SeedDocs, rates: Record<string, number>): FinanceInput & { baseCurrency: 'UAH' } {
  const p = (k: keyof SeedDocs) => seedDocs(uid, docs)(k) as unknown[];
  return {
    accounts: (p('accounts') as Account[]).sort(
      (a, b) => Number(b.isDefault) - Number(a.isDefault) || (a.createdAt as Date).getTime() - (b.createdAt as Date).getTime() || byId(a, b),
    ),
    transactions: (p('transactions') as Transaction[]).sort((a, b) => (b.date as Date).getTime() - (a.date as Date).getTime() || byId(b, a)),
    categories: p('categories') as Category[],
    budgets: (p('budgets') as Budget[]).filter((b) => b.isActive !== false),
    scheduled: p('scheduledTransactions') as ScheduledTransaction[],
    wishlistItems: p('wishlistItems') as FinanceWish[],
    wishlists: p('wishlists') as { id: string }[],
    rates,
    baseCurrency: 'UAH',
  };
}
