import { serve } from '@hono/node-server';
import type { Firestore } from 'firebase-admin/firestore';
import { createApp } from './app';
import { readConfig } from './config';
import { getAuth } from 'firebase-admin/auth';
import { adminApp, firestore } from './firebase';
import { log } from './log';
import { Notifier, startNotifySchedule } from './notify/run';
import { webPushSender } from './push/send';
import { PushStore } from './push/store';
import { ratesSource } from './rates';
import { TransactionsCache } from './v1/tx-cache';

const cfg = readConfig();
let db: Firestore | null = null;
try {
  db = firestore(cfg);
} catch (err) {
  log('error', 'firebase init failed', { error: (err as Error).message });
}

// Firebase ID tokens: signature, expiry and project are checked by firebase-admin (the Auth emulator in dev).
const verifyIdToken = db ? (token: string) => getAuth(adminApp(cfg)).verifyIdToken(token) : null;
const rates = ratesSource();
const txCache = new TransactionsCache();
const app = createApp({ db, version: cfg.version, commit: cfg.commit, verifyIdToken, publicUrl: cfg.publicUrl, vapid: cfg.vapid, rates, txCache });
// Notification checks at 09:00, 14:00 and 20:00 Kyiv (TNX-129): only with push keys; TINEX_NOTIFY=off stops them.
const notify = db && cfg.vapid && process.env.TINEX_NOTIFY !== 'off';
if (db && cfg.vapid && notify) startNotifySchedule(new Notifier({ db, store: new PushStore(db), send: webPushSender(cfg.vapid), rates, txCache }));
const server = serve({ fetch: app.fetch, hostname: cfg.host, port: cfg.port }, (info) => {
  log('info', 'listening', { host: cfg.host, port: info.port, version: cfg.version, commit: cfg.commit, emulator: cfg.emulator, push: Boolean(cfg.vapid), notify: Boolean(notify) });
});

const stop = (signal: string) => {
  log('info', 'stopping', { signal });
  server.close((err) => process.exit(err ? 1 : 0));
  setTimeout(() => process.exit(1), 10_000).unref();
};
process.on('SIGINT', () => stop('SIGINT'));
process.on('SIGTERM', () => stop('SIGTERM'));
