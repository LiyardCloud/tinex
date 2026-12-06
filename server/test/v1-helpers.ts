import { deleteApp } from 'firebase-admin/app';
import { Timestamp, type Firestore } from 'firebase-admin/firestore';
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
