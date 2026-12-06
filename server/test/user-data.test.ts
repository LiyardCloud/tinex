import { deleteApp } from 'firebase-admin/app';
import { readConfig } from '../src/config';
import { adminApp, firestore } from '../src/firebase';
import { UserData } from '../src/user-data';
import { FIREBASE_COLLECTIONS } from '@/shared/config/constants';

// Isolation: firebase-admin bypasses the rules, so UserData must keep users apart (Firestore emulator).
const cfg = readConfig();
const db = firestore(cfg);
const stamp = Date.now();
const A = new UserData(db, `iso-a-${stamp}`);
const B = new UserData(db, `iso-b-${stamp}`);
const TX = FIREBASE_COLLECTIONS.TRANSACTIONS;

afterAll(async () => {
  await db.terminate();
  await deleteApp(adminApp(cfg));
});

describe('user data isolation', () => {
  it('B does not see, change or delete A\'s documents', async () => {
    const id = await A.create(TX, { amount: 10, description: 'A only' });
    expect((await A.list(TX)).map((d) => d.id)).toEqual([id]);
    expect(await B.list(TX)).toEqual([]);
    expect(await B.get(TX, id)).toBeNull();
    expect(await B.update(TX, id, { amount: 99 })).toBe(false);
    expect(await B.delete(TX, id)).toBe(false);
    expect((await A.get(TX, id))?.amount).toBe(10);
  });

  it('a create cannot be planted on another user, an update cannot move a document to another user', async () => {
    const id = await A.create(TX, { amount: 1, userId: B.uid, id: 'forged' });
    expect(id).not.toBe('forged');
    expect((await A.get(TX, id))?.userId).toBe(A.uid);
    expect(await B.get(TX, id)).toBeNull();
    expect(await A.update(TX, id, { userId: B.uid, amount: 2 })).toBe(true);
    const doc = await A.get(TX, id);
    expect(doc).toMatchObject({ userId: A.uid, amount: 2 });
    expect(await B.list(TX)).toEqual([]);
  });

  it('missing documents read as missing; only user collections are allowed', async () => {
    expect(await A.get(TX, 'no-such-doc')).toBeNull();
    expect(await A.delete(TX, 'no-such-doc')).toBe(false);
    await expect(A.list(FIREBASE_COLLECTIONS.API_TOKENS as never)).rejects.toThrow(/Not a user collection/);
    expect(() => new UserData(db, '')).toThrow();
  });

  it('A deletes its own document', async () => {
    const id = await A.create(TX, { amount: 3 });
    expect(await A.delete(TX, id)).toBe(true);
    expect(await A.get(TX, id)).toBeNull();
  });
});
