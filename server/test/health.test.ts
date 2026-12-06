import { createApp } from '../src/app';
import { readConfig } from '../src/config';
import { deleteApp } from 'firebase-admin/app';
import { adminApp, firestore } from '../src/firebase';
import { APP_VERSION } from '@/shared/config/version';

// Runs on the Firestore emulator (FIRESTORE_EMULATOR_HOST is set by scripts/test-server.mjs).
const cfg = readConfig();
const db = firestore(cfg);
const app = createApp({ db, version: '1.2.3', commit: 'abc1234', startedAt: Date.now() - 5000 });

afterAll(async () => {
  await db.terminate();
  await deleteApp(adminApp(cfg));
});

describe('server skeleton', () => {
  it('GET /health answers with the server and app versions, no auth needed', async () => {
    const res = await app.request('/health');
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toEqual({ status: 'ok', server: '1.2.3', commit: 'abc1234', app: APP_VERSION, uptime: expect.any(Number) });
    expect(body.uptime).toBeGreaterThanOrEqual(5);
  });

  it('GET /ready reaches Firestore', async () => {
    const res = await app.request('/ready');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: 'ok', firestore: true });
  });

  it('GET /ready is 503 without Firestore', async () => {
    const res = await createApp({ db: null, version: 'x', commit: 'x' }).request('/ready');
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ status: 'unavailable', firestore: false });
  });

  it('unknown paths are a JSON 404', async () => {
    const res = await app.request('/no/such/path');
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: 'not_found', message: 'No such endpoint' });
  });

  it('errors return a JSON message without the stack or the error text', async () => {
    const broken = createApp({ db: null, version: 'x', commit: 'x' });
    broken.get('/boom', () => {
      throw new Error('secret detail at /etc/tinex-server/key.json');
    });
    const res = await broken.request('/boom');
    expect(res.status).toBe(500);
    const body = await res.text();
    expect(JSON.parse(body)).toEqual({ error: 'internal', message: 'Something went wrong' });
    expect(body).not.toMatch(/secret|key\.json|at /);
  });
});

describe('firestore outages', () => {
  it('quota exhausted or unavailable Firestore answers 503 with Retry-After, not 500', async () => {
    const broken = createApp({ db: null, version: 'x', commit: 'x' });
    broken.get('/quota', () => {
      throw Object.assign(new Error('8 RESOURCE_EXHAUSTED: Quota exceeded.'), { code: 8 });
    });
    const res = await broken.request('/quota');
    expect(res.status).toBe(503);
    expect(res.headers.get('Retry-After')).toBe('600');
    expect(await res.json()).toEqual({ error: 'unavailable', message: 'Data is unavailable right now, try again later' });
  });
});

describe('config', () => {
  it('production needs a project id and a key path; the emulator needs neither', () => {
    expect(() => readConfig({})).toThrow(/FIREBASE_PROJECT_ID/);
    expect(() => readConfig({ FIREBASE_PROJECT_ID: 'p' })).toThrow(/GOOGLE_APPLICATION_CREDENTIALS/);
    expect(readConfig({ FIRESTORE_EMULATOR_HOST: '127.0.0.1:8080' })).toMatchObject({ projectId: 'demo-tinex', emulator: true, host: '127.0.0.1', port: 8790 });
    expect(readConfig({ FIREBASE_PROJECT_ID: 'p', GOOGLE_APPLICATION_CREDENTIALS: '/k.json', PORT: '9000', HOST: '0.0.0.0' }))
      .toMatchObject({ projectId: 'p', credentialsPath: '/k.json', port: 9000, host: '0.0.0.0', emulator: false });
    expect(() => readConfig({ FIRESTORE_EMULATOR_HOST: 'x', PORT: 'abc' })).toThrow(/PORT/);
  });
});
