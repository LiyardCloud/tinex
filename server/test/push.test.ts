import { FIREBASE_COLLECTIONS as C } from '@/shared/config/constants';
import type { PushSender } from '../src/push/send';
import { TokenStore } from '../src/tokens';
import { MAX_DEVICES, parseSubscription, subscriptionId } from '../src/push/store';
import { client, closeDb, db, makeApp, newUid } from './v1-helpers';

/** TNX-128: /v1/push — subscribe a device, unsubscribe it, send a test; gone subscriptions are deleted. */
const VAPID = { publicKey: 'BPublicKeyForTests', privateKey: 'private', subject: 'https://tinex.example' };

type Sent = { endpoint: string; payload: string; topic: string; ttl: number };
let sent: Sent[] = [];
/** Endpoints the fake push service answers with this status instead of 201. */
const failing = new Map<string, number>();
const sender: PushSender = async (sub, payload, options) => {
  const status = failing.get(sub.endpoint);
  if (status) throw Object.assign(new Error(`push service ${status}`), { statusCode: status });
  sent.push({ endpoint: sub.endpoint, payload, topic: options.topic, ttl: options.TTL });
  return { statusCode: 201 };
};

const app = makeApp({ vapid: VAPID, pushSender: sender });
afterAll(closeDb);
beforeEach(() => {
  sent = [];
  failing.clear();
});

const KEYS = { p256dh: 'BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM', auth: 'tBHItJI5svbpez7KI4CCXg' };
const sub = (n: string, device = 'iPhone') => ({ endpoint: `https://web.push.apple.com/${n}`, keys: KEYS, device });

describe('/v1/push', () => {
  it('only the signed-in app: an API token is refused', async () => {
    const { token } = await new TokenStore(db).create(newUid('push'), { name: 'Script', scope: 'write', expiresInDays: null });
    const res = await app.request('/v1/push/key', { headers: { Authorization: `Bearer ${token}` } });
    expect(res.status).toBe(403);
  });

  it('key → the public VAPID key', async () => {
    const api = client(app, newUid('push'));
    expect(await api('GET', '/v1/push/key')).toEqual({ status: 200, body: { publicKey: VAPID.publicKey } });
  });

  it('subscribe → stored by endpoint hash; test → every device gets the message; unsubscribe → gone', async () => {
    const uid = newUid('push');
    const api = client(app, uid);
    const a = sub(`a-${uid}`);
    const b = sub(`b-${uid}`, 'Mac · Chrome');
    expect((await api('POST', '/v1/push/subscriptions', a)).status).toBe(201);
    expect((await api('POST', '/v1/push/subscriptions', b)).status).toBe(201);
    // The same device again: still one document.
    expect((await api('POST', '/v1/push/subscriptions', a)).body).toEqual({ id: subscriptionId(a.endpoint) });
    const stored = await db.collection(C.PUSH_SUBSCRIPTIONS).doc(subscriptionId(a.endpoint)).get();
    expect(stored.data()).toMatchObject({ userId: uid, endpoint: a.endpoint, keys: KEYS, device: 'iPhone' });

    const test = await api('POST', '/v1/push/test');
    expect(test.body).toEqual({ sent: 2, removed: 0, failed: 0 });
    expect(sent.map((s) => s.endpoint).sort()).toEqual([a.endpoint, b.endpoint].sort());
    expect(JSON.parse(sent[0].payload)).toEqual({ title: 'Tinex', body: expect.any(String), url: '/settings', tag: 'test' });
    expect(sent[0]).toMatchObject({ topic: 'test', ttl: 12 * 60 * 60 });
    expect((await db.collection(C.PUSH_SUBSCRIPTIONS).doc(subscriptionId(a.endpoint)).get()).data()?.lastSentAt).toBeTruthy();

    expect((await api('DELETE', '/v1/push/subscriptions', { endpoint: a.endpoint })).status).toBe(204);
    expect((await db.collection(C.PUSH_SUBSCRIPTIONS).doc(subscriptionId(a.endpoint)).get()).exists).toBe(false);
    expect((await api('POST', '/v1/push/test')).body).toEqual({ sent: 1, removed: 0, failed: 0 });
  });

  it('a subscription the push service no longer knows (404 / 410) is deleted; other errors are only counted', async () => {
    const uid = newUid('push');
    const api = client(app, uid);
    const gone = sub(`gone-${uid}`);
    const missing = sub(`missing-${uid}`);
    const busy = sub(`busy-${uid}`);
    for (const s of [gone, missing, busy]) await api('POST', '/v1/push/subscriptions', s);
    failing.set(gone.endpoint, 410);
    failing.set(missing.endpoint, 404);
    failing.set(busy.endpoint, 503);
    expect((await api('POST', '/v1/push/test')).body).toEqual({ sent: 0, removed: 2, failed: 1 });
    const left = await db.collection(C.PUSH_SUBSCRIPTIONS).where('userId', '==', uid).get();
    expect(left.docs.map((d) => d.data().endpoint)).toEqual([busy.endpoint]);
  });

  it("another user can't remove a device that isn't theirs; the device moves to whoever subscribes it last", async () => {
    const owner = client(app, newUid('push'));
    const otherUid = newUid('push');
    const other = client(app, otherUid);
    const s = sub(`shared-${otherUid}`);
    await owner('POST', '/v1/push/subscriptions', s);
    await other('DELETE', '/v1/push/subscriptions', { endpoint: s.endpoint });
    expect((await db.collection(C.PUSH_SUBSCRIPTIONS).doc(subscriptionId(s.endpoint)).get()).exists).toBe(true);
    await other('POST', '/v1/push/subscriptions', s);
    expect((await owner('POST', '/v1/push/test')).body).toEqual({ sent: 0, removed: 0, failed: 0 });
    expect((await other('POST', '/v1/push/test')).body).toEqual({ sent: 1, removed: 0, failed: 0 });
  });

  it(`more than ${MAX_DEVICES} devices: the oldest go`, async () => {
    const uid = newUid('push');
    const api = client(app, uid);
    for (let i = 0; i < MAX_DEVICES + 2; i++) await api('POST', '/v1/push/subscriptions', sub(`d${i}-${uid}`));
    const left = await db.collection(C.PUSH_SUBSCRIPTIONS).where('userId', '==', uid).get();
    expect(left.size).toBe(MAX_DEVICES);
    expect(left.docs.map((d) => d.data().endpoint)).not.toContain(sub(`d0-${uid}`).endpoint);
  });

  it('bad bodies → 400; no VAPID keys → 503', async () => {
    const api = client(app, newUid('push'));
    expect((await api('POST', '/v1/push/subscriptions', { endpoint: 'http://insecure.example/x', keys: KEYS })).status).toBe(400);
    expect((await api('POST', '/v1/push/subscriptions', { endpoint: 'https://ok.example/x', keys: { p256dh: 'not base64!', auth: 'x' } })).status).toBe(400);
    expect((await api('DELETE', '/v1/push/subscriptions', {})).status).toBe(400);
    const off = client(makeApp(), newUid('push'));
    expect((await off('GET', '/v1/push/key')).status).toBe(503);
  });
});

describe('parseSubscription', () => {
  it('trims the device name and defaults it', () => {
    expect(parseSubscription({ endpoint: 'https://x.example/1', keys: KEYS, device: '  ' })).toMatchObject({ device: 'Device' });
    expect(parseSubscription({ endpoint: 'https://x.example/1', keys: KEYS, device: 'a'.repeat(80) })).toMatchObject({ device: 'a'.repeat(60) });
  });
});
