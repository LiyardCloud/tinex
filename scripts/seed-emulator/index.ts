// npm run seed — fills the local Firebase emulators with the prototype's data in production format.
// Emulator only: it connects to the emulator hosts before any request and refuses non-demo projects.
// Every run wipes the emulator first, so the data is always the same.
import { initializeApp } from 'firebase/app';
import { connectAuthEmulator, createUserWithEmailAndPassword, getAuth } from 'firebase/auth';
import { Timestamp, connectFirestoreEmulator, doc, getFirestore, writeBatch } from 'firebase/firestore';
import { createSeed } from '../../prototype/src/lib/mock/seed';
import { APP_VERSION } from '../../shared/config/version';
import { FIREBASE_COLLECTIONS } from '../../shared/config/constants';
import { toProduction, type Doc, type SeedDocs } from './transform';

const PROJECT_ID = process.env.SEED_PROJECT_ID || 'demo-tinex';
const HOST = process.env.SEED_EMULATOR_HOST || '127.0.0.1';
const AUTH_PORT = 9099;
const FIRESTORE_PORT = 8080;
export const SEED_EMAIL = process.env.SEED_EMAIL || 'demo@tinex.test';
const SEED_PASSWORD = process.env.SEED_PASSWORD || 'tinex-demo-password';

const COLLECTION: Record<keyof SeedDocs, string> = {
  accounts: FIREBASE_COLLECTIONS.ACCOUNTS,
  categories: FIREBASE_COLLECTIONS.CATEGORIES,
  transactions: FIREBASE_COLLECTIONS.TRANSACTIONS,
  budgets: FIREBASE_COLLECTIONS.BUDGETS,
  scheduledTransactions: FIREBASE_COLLECTIONS.SCHEDULED_TRANSACTIONS,
  wishlists: FIREBASE_COLLECTIONS.WISHLISTS,
  wishlistItems: FIREBASE_COLLECTIONS.WISHLIST_ITEMS,
  userSettings: FIREBASE_COLLECTIONS.USER_SETTINGS,
};

function fail(msg: string): never {
  console.error(`✗ seed: ${msg}`);
  process.exit(1);
}

async function reachable(url: string) {
  try {
    await fetch(url);
    return true;
  } catch {
    return false;
  }
}

/** Firestore wants Timestamps and rejects undefined values. */
function toFirestore(d: Doc): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(d)) {
    if (k === 'id' || v === undefined) continue;
    out[k] = v instanceof Date ? Timestamp.fromDate(v) : v;
  }
  return out;
}

async function main() {
  if (!PROJECT_ID.startsWith('demo-')) fail(`project "${PROJECT_ID}" is not a demo-* project; the seed only writes to emulators.`);
  const fsBase = `http://${HOST}:${FIRESTORE_PORT}`;
  const authBase = `http://${HOST}:${AUTH_PORT}`;
  if (!(await reachable(fsBase)) || !(await reachable(authBase))) {
    fail(`emulators are not running at ${HOST}:${FIRESTORE_PORT}/${AUTH_PORT}. Start them with "npm run emu".`);
  }

  // Wipe both emulators so every run gives the same data.
  await fetch(`${fsBase}/emulator/v1/projects/${PROJECT_ID}/databases/(default)/documents`, { method: 'DELETE' });
  await fetch(`${authBase}/emulator/v1/projects/${PROJECT_ID}/accounts`, { method: 'DELETE' });

  const app = initializeApp({ projectId: PROJECT_ID, apiKey: 'demo-api-key', authDomain: `${PROJECT_ID}.firebaseapp.com` }, 'seed');
  const auth = getAuth(app);
  connectAuthEmulator(auth, authBase, { disableWarnings: true });
  const db = getFirestore(app);
  connectFirestoreEmulator(db, HOST, FIRESTORE_PORT);

  // Writing as the seed user (not an admin) also checks that firestore.rules accept the production data shape.
  const { user } = await createUserWithEmailAndPassword(auth, SEED_EMAIL, SEED_PASSWORD);
  const now = new Date();
  const docs = toProduction(createSeed(now), user.uid, now, APP_VERSION);

  const writes = (Object.keys(COLLECTION) as (keyof SeedDocs)[]).flatMap((k) => docs[k].map((d) => ({ col: COLLECTION[k], d })));
  for (let i = 0; i < writes.length; i += 400) {
    const batch = writeBatch(db);
    for (const { col, d } of writes.slice(i, i + 400)) batch.set(doc(db, col, d.id), toFirestore(d));
    await batch.commit();
  }

  const transfers = docs.transactions.filter((t) => t.pairId).length / 2;
  console.info(
    `✓ seed: ${docs.accounts.length} accounts, ${docs.transactions.length - transfers * 2} transactions, ${transfers} transfers ` +
      `(${transfers * 2} paired transactions), ${docs.budgets.length} budgets, ${docs.scheduledTransactions.length} scheduled, ` +
      `${docs.wishlists.length} wishlists (${docs.wishlistItems.length} items), ${docs.categories.length} categories → ${PROJECT_ID}`,
  );
  console.info(`  sign in as ${SEED_EMAIL} (password: SEED_PASSWORD env or the default in scripts/seed-emulator/index.ts)`);
  process.exit(0);
}

main().catch((e) => fail(e instanceof Error ? e.message : String(e)));
