import { serve } from '@hono/node-server';
import type { Firestore } from 'firebase-admin/firestore';
import { createApp } from './app';
import { readConfig } from './config';
import { firestore } from './firebase';
import { log } from './log';

const cfg = readConfig();
let db: Firestore | null = null;
try {
  db = firestore(cfg);
} catch (err) {
  log('error', 'firebase init failed', { error: (err as Error).message });
}

const app = createApp({ db, version: cfg.version, commit: cfg.commit });
const server = serve({ fetch: app.fetch, hostname: cfg.host, port: cfg.port }, (info) => {
  log('info', 'listening', { host: cfg.host, port: info.port, version: cfg.version, commit: cfg.commit, emulator: cfg.emulator });
});

const stop = (signal: string) => {
  log('info', 'stopping', { signal });
  server.close((err) => process.exit(err ? 1 : 0));
  setTimeout(() => process.exit(1), 10_000).unref();
};
process.on('SIGINT', () => stop('SIGINT'));
process.on('SIGTERM', () => stop('SIGTERM'));
