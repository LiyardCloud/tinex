import { serve } from '@hono/node-server';
import type { Firestore } from 'firebase-admin/firestore';
import { createApp } from './app';
import { readConfig } from './config';
import { getAuth } from 'firebase-admin/auth';
import { adminApp, firestore } from './firebase';
import { log } from './log';

const cfg = readConfig();
let db: Firestore | null = null;
try {
  db = firestore(cfg);
} catch (err) {
  log('error', 'firebase init failed', { error: (err as Error).message });
}

// Firebase ID tokens: signature, expiry and project are checked by firebase-admin (the Auth emulator in dev).
const verifyIdToken = db ? (token: string) => getAuth(adminApp(cfg)).verifyIdToken(token) : null;
const app = createApp({ db, version: cfg.version, commit: cfg.commit, verifyIdToken, publicUrl: cfg.publicUrl, vapid: cfg.vapid });
const server = serve({ fetch: app.fetch, hostname: cfg.host, port: cfg.port }, (info) => {
  log('info', 'listening', { host: cfg.host, port: info.port, version: cfg.version, commit: cfg.commit, emulator: cfg.emulator, push: Boolean(cfg.vapid) });
});

const stop = (signal: string) => {
  log('info', 'stopping', { signal });
  server.close((err) => process.exit(err ? 1 : 0));
  setTimeout(() => process.exit(1), 10_000).unref();
};
process.on('SIGINT', () => stop('SIGINT'));
process.on('SIGTERM', () => stop('SIGTERM'));
