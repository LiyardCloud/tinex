import { cert, getApps, initializeApp, type App } from 'firebase-admin/app';
import { getFirestore, type Firestore } from 'firebase-admin/firestore';
import type { ServerConfig } from './config';

/**
 * The admin app for this process. On the emulator (FIRESTORE_EMULATOR_HOST) no key is needed;
 * in production the key file path comes from GOOGLE_APPLICATION_CREDENTIALS.
 * firebase-admin bypasses firestore.rules: every query must be scoped to the caller's userId.
 */
export function adminApp(cfg: ServerConfig): App {
  const existing = getApps()[0];
  if (existing) return existing;
  return initializeApp(
    cfg.emulator ? { projectId: cfg.projectId } : { projectId: cfg.projectId, credential: cert(cfg.credentialsPath as string) },
  );
}

export function firestore(cfg: ServerConfig): Firestore {
  return getFirestore(adminApp(cfg));
}
