import { createHash } from 'node:crypto';
import { Timestamp, type Firestore } from 'firebase-admin/firestore';
import { FIREBASE_COLLECTIONS } from '@/shared/config/constants';

/**
 * Web push subscriptions (TNX-128): one document per device, id = SHA-256 of the push endpoint, so the same device
 * subscribing again (or under another account) replaces its document. Server-only: firestore.rules have no match.
 */
export const MAX_DEVICES = 10;

export interface PushKeys {
  p256dh: string;
  auth: string;
}

export interface PushSubscriptionInput {
  endpoint: string;
  keys: PushKeys;
  /** «iPhone», «Mac · Chrome»: shown nowhere yet, kept to tell devices apart in the database. */
  device: string;
}

export interface PushSubscriptionDoc extends PushSubscriptionInput {
  userId: string;
  createdAt: Timestamp;
  lastSentAt: Timestamp | null;
}

export interface StoredSubscription extends PushSubscriptionDoc {
  id: string;
}

export const subscriptionId = (endpoint: string): string => createHash('sha256').update(endpoint).digest('hex');

const B64URL = /^[A-Za-z0-9_-]+={0,2}$/;

/** Checks a subscribe body (what `PushSubscription.toJSON()` gives, plus `device`); returns the input or a message for the 400. */
export function parseSubscription(body: unknown): PushSubscriptionInput | string {
  if (!body || typeof body !== 'object') return 'Send a JSON body';
  const b = body as Record<string, unknown>;
  const endpoint = typeof b.endpoint === 'string' ? b.endpoint : '';
  let url: URL | null = null;
  try {
    url = new URL(endpoint);
  } catch {
    url = null;
  }
  if (!url || url.protocol !== 'https:' || endpoint.length > 1000) return 'endpoint: an https URL from PushSubscription';
  const keys = (b.keys ?? {}) as Record<string, unknown>;
  const key = (k: string) => (typeof keys[k] === 'string' && (keys[k] as string).length <= 200 && B64URL.test(keys[k] as string) ? (keys[k] as string) : null);
  const p256dh = key('p256dh');
  const auth = key('auth');
  if (!p256dh || !auth) return 'keys: p256dh and auth from PushSubscription';
  const device = typeof b.device === 'string' ? b.device.trim().slice(0, 60) : '';
  return { endpoint, keys: { p256dh, auth }, device: device || 'Device' };
}

export class PushStore {
  constructor(private readonly db: Firestore) {}

  private get col() {
    return this.db.collection(FIREBASE_COLLECTIONS.PUSH_SUBSCRIPTIONS);
  }

  async list(uid: string): Promise<StoredSubscription[]> {
    const snap = await this.col.where('userId', '==', uid).get();
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as PushSubscriptionDoc) }))
      .sort((a, b) => a.createdAt.toMillis() - b.createdAt.toMillis());
  }

  /** Everyone with at least one device: the people a notification check looks at (reads only `userId`, one read per device). */
  async users(): Promise<{ uids: string[]; devices: number }> {
    const snap = await this.col.select('userId').get();
    return { uids: [...new Set(snap.docs.map((d) => d.get('userId') as string).filter(Boolean))], devices: snap.size };
  }

  /** Saves this device for `uid`; past MAX_DEVICES the oldest other devices are dropped. Returns the id. */
  async save(uid: string, input: PushSubscriptionInput, now = new Date()): Promise<string> {
    const id = subscriptionId(input.endpoint);
    const ref = this.col.doc(id);
    const existing = await ref.get();
    const prev = existing.exists ? (existing.data() as PushSubscriptionDoc) : null;
    // The same device subscribing again keeps its creation time; under another account it starts over.
    const createdAt = prev && prev.userId === uid ? prev.createdAt : Timestamp.fromDate(now);
    const doc: PushSubscriptionDoc = { userId: uid, endpoint: input.endpoint, keys: input.keys, device: input.device, createdAt, lastSentAt: prev?.userId === uid ? prev.lastSentAt : null };
    await ref.set(doc);
    const others = (await this.list(uid)).filter((s) => s.id !== id);
    const extra = others.length + 1 - MAX_DEVICES;
    if (extra > 0) await Promise.all(others.slice(0, extra).map((s) => this.col.doc(s.id).delete()));
    return id;
  }

  /** Removes this device if it belongs to `uid`; true when something was removed. */
  async remove(uid: string, endpoint: string): Promise<boolean> {
    const ref = this.col.doc(subscriptionId(endpoint));
    const snap = await ref.get();
    if (!snap.exists || (snap.data() as PushSubscriptionDoc).userId !== uid) return false;
    await ref.delete();
    return true;
  }

  /** The push service says the subscription is gone (404 / 410). */
  async drop(id: string): Promise<void> {
    await this.col.doc(id).delete();
  }

  async markSent(id: string, now = new Date()): Promise<void> {
    await this.col.doc(id).update({ lastSentAt: Timestamp.fromDate(now) });
  }
}
