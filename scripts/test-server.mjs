#!/usr/bin/env node
// Server tests on the Firestore + Auth emulators: reuses running emulators (npm run emu), otherwise starts them
// for the run with `firebase emulators:exec`. Never touches production Firebase (demo-* project).
import { spawnSync } from 'node:child_process';
import net from 'node:net';

const JEST = 'npx jest -c server/jest.config.js --silent';
const env = {
  ...process.env,
  FIRESTORE_EMULATOR_HOST: '127.0.0.1:8080',
  FIREBASE_AUTH_EMULATOR_HOST: '127.0.0.1:9099',
  FIREBASE_PROJECT_ID: 'demo-tinex',
  GCLOUD_PROJECT: 'demo-tinex',
  TINEX_LOG: 'silent',
};
delete env.GOOGLE_APPLICATION_CREDENTIALS;

const up = (port) =>
  new Promise((resolve) => {
    const s = net.connect({ host: '127.0.0.1', port }, () => (s.destroy(), resolve(true)));
    s.on('error', () => resolve(false));
    s.setTimeout(1000, () => (s.destroy(), resolve(false)));
  });

const running = (await up(8080)) && (await up(9099));
const r = running
  ? spawnSync(JEST, { shell: true, stdio: 'inherit', env })
  : spawnSync('npx', ['-y', 'firebase-tools@15.38.1', 'emulators:exec', '--only', 'auth,firestore', '--project', 'demo-tinex', JEST], { stdio: 'inherit', env });
process.exit(r.status ?? 1);
