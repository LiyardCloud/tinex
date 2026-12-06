import { dehydrate, MutationObserver, QueryClient } from '@tanstack/react-query';
import { persistQueryClientRestore, type PersistedClient, type Persister } from '@tanstack/react-query-persist-client';
import { QUERY_KEYS } from '@/app/_providers/queryKeys';
import { CACHE_BUSTER, DATA_SCHEMA_VERSION, shouldPersistQuery } from '@/app/_providers/queryClient';
import { INVALIDATES, PATCHES_TRANSACTIONS, withInvalidation } from '@/hooks/data/invalidation';
import { APP_VERSION } from '@/shared/config/version';

const UID = 'uid-1';
const ENTITIES = ['transactions', 'accounts', 'categories', 'tags', 'userSettings', 'scheduledTransactions', 'budgets', 'wishlists', 'wishlistItems'] as const;

function seeded() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  for (const k of ENTITIES) qc.setQueryData(QUERY_KEYS[k](UID), [{ id: `${k}-1` }]);
  return qc;
}
const stale = (qc: QueryClient) => ENTITIES.filter((k) => qc.getQueryState(QUERY_KEYS[k](UID))?.isInvalidated);

describe('mutation invalidation', () => {
  it('a transfer refreshes balances and patches the transactions list, nothing else is read again', async () => {
    const qc = seeded();
    const run = jest.fn().mockResolvedValue(undefined);
    const patch = jest.fn().mockReturnValue({ remove: ['transactions-1'] });
    await new MutationObserver(qc, withInvalidation(qc, UID, 'createTransfer', run, patch)).mutate({ amount: 1 });
    expect(run).toHaveBeenCalledWith(UID, { amount: 1 });
    expect(stale(qc)).toEqual(['accounts']);
    expect(qc.getQueryData(QUERY_KEYS.transactions(UID))).toEqual([]);
  });

  it('a patch keeps the time of the last read (the fresh window does not restart)', async () => {
    const qc = seeded();
    const readAt = qc.getQueryState(QUERY_KEYS.transactions(UID))?.dataUpdatedAt;
    await new Promise((r) => setTimeout(r, 5));
    await new MutationObserver(qc, withInvalidation(qc, UID, 'deleteTransaction', async () => undefined, () => ({ remove: [] }))).mutate(undefined);
    expect(qc.getQueryState(QUERY_KEYS.transactions(UID))?.dataUpdatedAt).toBe(readAt);
  });

  it('a patch that cannot tell (null) reads the transactions list again', async () => {
    const qc = seeded();
    await new MutationObserver(qc, withInvalidation(qc, UID, 'updateTransaction', async () => undefined, () => null)).mutate(undefined);
    expect(stale(qc).sort()).toEqual(['accounts', 'transactions']);
  });

  it('no patch while a transactions read is running: the list is read again instead', async () => {
    const qc = seeded();
    // The first read hangs (started before the write); the read again after the write returns the server list.
    let reads = 0;
    const queryFn = () => (reads++ === 0 ? new Promise<never>(() => undefined) : Promise.resolve([{ id: 'from-server' }]));
    void qc.fetchQuery({ queryKey: QUERY_KEYS.transactions(UID), queryFn, staleTime: 0 }).catch(() => undefined);
    const patch = jest.fn().mockReturnValue({ remove: ['transactions-1'] });
    await new MutationObserver(qc, withInvalidation(qc, UID, 'deleteTransaction', async () => undefined, patch)).mutate(undefined);
    expect(patch).not.toHaveBeenCalled();
    expect(reads).toBe(2);
    expect(qc.getQueryData(QUERY_KEYS.transactions(UID))).toEqual([{ id: 'from-server' }]);
  });

  it('a patched write that fails reads transactions and balances again', async () => {
    const qc = seeded();
    const obs = new MutationObserver(qc, withInvalidation(qc, UID, 'createTransfer', async () => Promise.reject(new Error('leg 2')), () => ({})));
    await expect(obs.mutate(undefined)).rejects.toThrow('leg 2');
    expect(stale(qc).sort()).toEqual(['accounts', 'transactions']);
  });

  it('import hashes are marked stale after a delete but not read again', async () => {
    const qc = seeded();
    const read = jest.fn().mockResolvedValue({});
    await qc.fetchQuery({ queryKey: [...QUERY_KEYS.importedTransactions(UID), 'monobank'], queryFn: read });
    await new MutationObserver(qc, withInvalidation(qc, UID, 'deleteTransaction', async () => undefined, () => ({ remove: [] }))).mutate(undefined);
    expect(read).toHaveBeenCalledTimes(1);
    expect(qc.getQueryState([...QUERY_KEYS.importedTransactions(UID), 'monobank'])?.isInvalidated).toBe(true);
  });

  it('a category merge invalidates categories, transactions, scheduled, budgets and wishlist items', async () => {
    const qc = seeded();
    await new MutationObserver(qc, withInvalidation(qc, UID, 'mergeCategories', async () => undefined)).mutate(undefined);
    expect(stale(qc).sort()).toEqual(['budgets', 'categories', 'scheduledTransactions', 'transactions', 'wishlistItems']);
  });

  it('a failed mutation invalidates nothing', async () => {
    const qc = seeded();
    const obs = new MutationObserver(qc, withInvalidation(qc, UID, 'createTransaction', async () => Promise.reject(new Error('boom'))));
    await expect(obs.mutate(undefined)).rejects.toThrow('boom');
    expect(stale(qc)).toEqual([]);
  });

  it('a statement import and its undo refresh transactions, balances, hashes and the import list', () => {
    for (const name of ['importStatement', 'undoImport'] as const) {
      expect([...INVALIDATES[name]].sort()).toEqual(['accounts', 'importBatches', 'importedTransactions', 'transactions']);
    }
  });

  it('Settings bulk writes: delete all transactions refreshes balances and import history, delete all / restore refresh everything', () => {
    expect([...INVALIDATES.deleteAllTransactions].sort()).toEqual(['accounts', 'importBatches', 'importedTransactions', 'transactions']);
    // API tokens, connected apps and bank notifications / rules live on the Tinex server, not in the account's Firestore data: restore / delete all leave them.
    const every = Object.keys(QUERY_KEYS).filter((k) => !['all', 'apiTokens', 'connectedApps', 'bankPending', 'bankRules'].includes(k)).sort();
    expect([...INVALIDATES.deleteAllData].sort()).toEqual(every);
    expect([...INVALIDATES.restoreBackup].sort()).toEqual(every);
  });

  it('every mutation that writes transactions refreshes balances and either patches or reads the list again', () => {
    const patched: readonly string[] = PATCHES_TRANSACTIONS;
    for (const [name, keys] of Object.entries(INVALIDATES)) {
      if (!/Transactions?$|Transfer$/.test(name)) continue;
      expect(keys).toEqual(expect.arrayContaining(['accounts']));
      if (patched.includes(name)) expect(keys).not.toContain('transactions');
      else expect(keys).toContain('transactions');
    }
  });
});

describe('persisted cache', () => {
  const memory = (stored?: PersistedClient): Persister & { removed: boolean } => {
    const p = {
      removed: false,
      persistClient: async () => undefined,
      restoreClient: async () => stored,
      removeClient: async () => {
        p.removed = true;
      },
    };
    return p;
  };
  const snapshot = (buster: string): PersistedClient => {
    const qc = seeded();
    return { timestamp: Date.now(), buster, clientState: dehydrate(qc) };
  };

  it('the buster is the app version plus the data schema version', () => {
    expect(CACHE_BUSTER).toBe(`${APP_VERSION}+schema${DATA_SCHEMA_VERSION}`);
  });

  it('a cache saved under another buster is dropped, not shown', async () => {
    const qc = new QueryClient();
    const persister = memory(snapshot('1.3.0'));
    await persistQueryClientRestore({ queryClient: qc, persister, buster: CACHE_BUSTER });
    expect(qc.getQueryData(QUERY_KEYS.accounts(UID))).toBeUndefined();
    expect(persister.removed).toBe(true);
  });

  it('a cache with the current buster is restored', async () => {
    const qc = new QueryClient();
    await persistQueryClientRestore({ queryClient: qc, persister: memory(snapshot(CACHE_BUSTER)), buster: CACHE_BUSTER });
    expect(qc.getQueryData(QUERY_KEYS.accounts(UID))).toEqual([{ id: 'accounts-1' }]);
  });

  it('queries marked meta.persist = false stay out of localStorage', () => {
    const qc = new QueryClient();
    qc.setQueryData(QUERY_KEYS.accounts(UID), []);
    qc.getQueryCache().build(qc, { queryKey: QUERY_KEYS.wishlists(UID), meta: { persist: false } }).setData([]);
    const kept = dehydrate(qc, { shouldDehydrateQuery: shouldPersistQuery }).queries.map((q) => q.queryKey[1]);
    expect(kept).toEqual(['accounts']);
  });
});
