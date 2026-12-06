import { type Firestore, Timestamp } from 'firebase-admin/firestore';
import { FIREBASE_COLLECTIONS as C } from '@/shared/config/constants';

/**
 * Notifications already sent (TNX-129), so a check that runs again (the next slot, a restart) never repeats one.
 * One document per person and key (`<uid>__budget:<id>:<window>:80`); a few a day per person, kept for good.
 */
export class NotificationLog {
  constructor(private readonly db: Firestore) {}

  private ref(uid: string, key: string) {
    return this.db.collection(C.NOTIFICATION_LOG).doc(`${uid}__${key}`);
  }

  /** The keys of `keys` already sent to `uid` (one read per key). */
  async sent(uid: string, keys: string[]): Promise<Set<string>> {
    if (!keys.length) return new Set();
    const snaps = await this.db.getAll(...keys.map((k) => this.ref(uid, k)));
    return new Set(snaps.filter((s) => s.exists).map((s) => s.get('key') as string));
  }

  async mark(uid: string, keys: string[], now = new Date()): Promise<void> {
    if (!keys.length) return;
    const batch = this.db.batch();
    for (const key of keys) batch.set(this.ref(uid, key), { userId: uid, key, sentAt: Timestamp.fromDate(now) });
    await batch.commit();
  }
}
