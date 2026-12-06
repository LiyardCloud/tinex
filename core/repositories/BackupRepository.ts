import {
  collection,
  doc,
  getDocs,
  increment,
  query,
  Timestamp,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db } from '@/lib/firebase';
import type { BackupData, BackupRecord, RestorableBackup } from '@/core/models';
import { CURRENCIES, DATE_FORMATS, NUMBER_FORMATS, notificationPrefs } from '@/core/models';
import { FIREBASE_COLLECTIONS } from '@/shared/config/constants';
import { accountRepository } from './AccountRepository';
import { analyticsPresetRepository } from './AnalyticsPresetRepository';
import { budgetRepository } from './BudgetRepository';
import { categoryRepository } from './CategoryRepository';
import { importBatchRepository } from './ImportBatchRepository';
import { importedTransactionRepository } from './ImportedTransactionRepository';
import { scheduledTransactionRepository } from './ScheduledTransactionRepository';
import { tagRepository } from './TagRepository';
import { transactionRepository } from './TransactionRepository';
import { userSettingsRepository } from './UserSettingsRepository';
import { wishlistItemRepository } from './WishlistItemRepository';
import { wishlistRepository } from './WishlistRepository';

type Op = (b: ReturnType<typeof writeBatch>) => void;

// Firestore allows 500 writes per commit.
const WRITES_PER_COMMIT = 450;

const round2 = (n: number) => Math.round(n * 100) / 100;

/** What a transaction did to its account balance (income adds, expense takes); 0 for anything else. */
const effect = (type: unknown, amount: number) => (type === 'income' ? amount : type === 'expense' ? -amount : 0);

/* ---------- reading backup values (JSON: dates are strings, nothing is guaranteed) ---------- */

/** ISO string (or a serialized Firestore Timestamp `{ seconds }`) → Timestamp; anything else → null. */
function ts(v: unknown): Timestamp | null {
  if (v && typeof v === 'object' && typeof (v as { seconds?: unknown }).seconds === 'number') {
    return new Timestamp((v as { seconds: number }).seconds, 0);
  }
  if (typeof v !== 'string' && typeof v !== 'number') return null;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : Timestamp.fromDate(d);
}
const str = (v: unknown, fallback = ''): string => (typeof v === 'string' ? v : fallback);
const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : Number(v) || 0);
const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);
/** `{ [key]: value }` when the backup has a value, `{}` otherwise (Firestore rejects undefined fields). */
const opt = (key: string, v: unknown): Record<string, unknown> => (v === undefined || v === null || v === '' ? {} : { [key]: v });

/**
 * Settings · Data and Danger zone (ST1): the whole-account operations — export a backup, restore one, delete all
 * transactions, delete everything. Each orchestrates the entity repositories (their `deleteAllForUser`) and
 * writes in batched commits.
 */
export class BackupRepository {
  /** Everything a backup holds, read fresh from Firestore. Scheduled payments include ended ones. */
  async collect(userId: string): Promise<BackupData> {
    const [transactions, accounts, categories, tags, budgets, wishlists, wishlistItems, scheduledTransactions, userSettings] = await Promise.all([
      transactionRepository.getByUserId(userId),
      accountRepository.getByUserId(userId),
      categoryRepository.getByUserId(userId),
      tagRepository.getByUserId(userId),
      budgetRepository.getByUserId(userId),
      wishlistRepository.getAll(userId),
      wishlistItemRepository.getByUserId(userId),
      scheduledTransactionRepository.getAllByUserId(userId),
      userSettingsRepository.get(userId),
    ]);
    return { transactions, accounts, categories, tags, budgets, wishlists, wishlistItems, scheduledTransactions, userSettings };
  }

  /**
   * Delete all transactions: transactions and transfers, their import hashes and the import history. Each account
   * goes back to its starting balance (what it had before its transactions), like deleting them one by one.
   * Resolves with the number of transactions removed.
   */
  async deleteAllTransactions(userId: string): Promise<number> {
    const txs = await getDocs(query(collection(db, FIREBASE_COLLECTIONS.TRANSACTIONS), where('userId', '==', userId)));
    const accounts = await getDocs(query(collection(db, FIREBASE_COLLECTIONS.ACCOUNTS), where('userId', '==', userId)));
    const live = new Set(accounts.docs.map((d) => d.id));
    const stamp = Timestamp.now();

    // Balance updates ride in the same commit as the transactions they undo, so a failed commit never leaves
    // a balance out of step with the transactions that are left.
    const chunk = WRITES_PER_COMMIT - 50;
    for (let i = 0; i < txs.docs.length; i += chunk) {
      const part = txs.docs.slice(i, i + chunk);
      const back = new Map<string, number>();
      for (const d of part) {
        const t = d.data();
        back.set(t.accountId, (back.get(t.accountId) ?? 0) - effect(t.type, num(t.amount)));
      }
      const ops: Op[] = part.map((d) => (b) => b.delete(d.ref));
      for (const [accountId, delta] of back) {
        if (!live.has(accountId) || round2(delta) === 0) continue;
        ops.push((b) => b.update(doc(db, FIREBASE_COLLECTIONS.ACCOUNTS, accountId), { balance: increment(round2(delta)), updatedAt: stamp }));
      }
      await this.commit(ops);
    }

    await importedTransactionRepository.deleteAllForUser(userId);
    await importBatchRepository.deleteAllForUser(userId);
    return txs.docs.length;
  }

  /**
   * Delete all data: transactions, accounts, budgets, scheduled payments, wishlists and their items, tags, import
   * hashes and history, analytics presets; categories go back to the defaults. Settings (base currency, number
   * format) stay. Sequential, so a failure stops before the next entity.
   */
  async deleteAllData(userId: string): Promise<void> {
    await this.wipe(userId);
    await categoryRepository.createDefaultCategories(userId);
  }

  /**
   * Restore from backup: wipes the account like Delete all data, then writes the backup with fresh ids and
   * remapped references (accounts, categories, tags, wishlists, transfer pairs). Base currency and number
   * format come from the backup when it has them.
   */
  async restore(userId: string, backup: RestorableBackup): Promise<void> {
    const d = backup.data;
    await this.wipe(userId);

    const now = Timestamp.now();
    const ops: Op[] = [];
    const newRef = (col: string) => doc(collection(db, col));
    const add = (col: string, data: Record<string, unknown>) => {
      const ref = newRef(col);
      ops.push((b) => b.set(ref, data));
      return ref.id;
    };
    const stamps = (r: BackupRecord) => ({ createdAt: ts(r.createdAt) ?? now, updatedAt: ts(r.updatedAt) ?? now });

    const accountIds = new Map<string, string>();
    for (const a of d.accounts) {
      const id = add(FIREBASE_COLLECTIONS.ACCOUNTS, {
        userId,
        name: str(a.name, 'Account'),
        type: str(a.type, 'other'),
        currency: str(a.currency, 'USD'),
        balance: num(a.balance),
        isDefault: a.isDefault === true,
        ...opt('color', a.color),
        ...opt('icon', a.icon),
        ...(typeof a.isSaving === 'boolean' ? { isSaving: a.isSaving } : {}),
        ...(a.archived === true ? { archived: true } : {}),
        ...opt('notes', a.notes),
        ...stamps(a),
      });
      accountIds.set(str(a.id), id);
    }

    const categoryIds = new Map<string, string>();
    const withParent: Array<[Record<string, unknown>, string]> = [];
    for (const c of d.categories) {
      const data: Record<string, unknown> = {
        userId,
        name: str(c.name, 'Category'),
        type: str(c.type, 'expense'),
        icon: str(c.icon),
        ...opt('iconName', c.iconName),
        color: str(c.color, '#6b7280'),
        isDefault: c.isDefault === true,
        ...stamps(c),
      };
      categoryIds.set(str(c.id), add(FIREBASE_COLLECTIONS.CATEGORIES, data));
      if (str(c.parentId)) withParent.push([data, str(c.parentId)]);
    }
    // main still reads parentId (subcategories); writes run after this, so the mapped id lands in the batch.
    for (const [data, parent] of withParent) {
      const mapped = categoryIds.get(parent);
      if (mapped) data.parentId = mapped;
    }

    const tagIds = new Map<string, string>();
    for (const t of d.tags) {
      const id = add(FIREBASE_COLLECTIONS.TAGS, { userId, name: str(t.name), color: str(t.color, '#6b7280'), ...stamps(t) });
      tagIds.set(str(t.id), id);
    }

    const mapId = (m: Map<string, string>, v: unknown) => m.get(str(v)) ?? str(v);
    const pairIds = new Map<string, string>();
    for (const t of d.transactions) {
      const pair = str(t.pairId);
      if (pair && !pairIds.has(pair)) pairIds.set(pair, crypto.randomUUID());
      add(FIREBASE_COLLECTIONS.TRANSACTIONS, {
        userId,
        accountId: mapId(accountIds, t.accountId),
        amount: num(t.amount),
        currency: str(t.currency, 'USD'),
        type: str(t.type, 'expense'),
        categoryId: mapId(categoryIds, t.categoryId),
        description: str(t.description),
        date: ts(t.date) ?? now,
        tags: strings(t.tags).map((id) => tagIds.get(id) ?? id),
        ...opt('sourceName', t.sourceName),
        ...opt('sourceId', t.sourceId),
        ...opt('merchantName', t.merchantName),
        ...opt('notes', t.notes),
        ...(typeof t.excludeFromAnalytics === 'boolean' ? { excludeFromAnalytics: t.excludeFromAnalytics } : {}),
        ...opt('exchangeRate', t.exchangeRate),
        ...opt('fee', t.fee),
        ...opt('marketRate', t.marketRate),
        ...(pair ? { pairId: pairIds.get(pair) } : {}),
        // Restored now: other devices pick up changed transactions by `updatedAt` (TNX-121); every id is new.
        createdAt: ts(t.createdAt) ?? now,
        updatedAt: now,
      });
    }

    for (const b of d.budgets) {
      add(FIREBASE_COLLECTIONS.BUDGETS, {
        userId,
        categoryId: mapId(categoryIds, b.categoryId),
        amount: num(b.amount),
        ...opt('currency', b.currency),
        period: str(b.period, 'monthly'),
        startDate: ts(b.startDate) ?? now,
        ...opt('endDate', ts(b.endDate)),
        alertThreshold: typeof b.alertThreshold === 'number' ? b.alertThreshold : 80,
        isActive: b.isActive !== false,
        ...stamps(b),
      });
    }

    const wishlistIds = new Map<string, string>();
    for (const w of d.wishlists) {
      const id = add(FIREBASE_COLLECTIONS.WISHLISTS, {
        userId,
        name: str(w.name, 'Wishlist'),
        ...opt('description', w.description),
        ...opt('icon', typeof w.icon === 'string' ? w.icon : undefined),
        ...opt('color', typeof w.color === 'string' ? w.color : undefined),
        ...stamps(w),
      });
      wishlistIds.set(str(w.id), id);
    }

    for (const item of d.wishlistItems) {
      add(FIREBASE_COLLECTIONS.WISHLIST_ITEMS, {
        userId,
        wishlistId: mapId(wishlistIds, item.wishlistId),
        name: str(item.name),
        amount: num(item.amount),
        currency: str(item.currency, 'USD'),
        categoryId: mapId(categoryIds, item.categoryId),
        isConfirmed: item.isConfirmed === true,
        ...opt('status', ['wish', 'confirmed', 'bought'].includes(str(item.status)) ? item.status : undefined),
        ...opt('url', typeof item.url === 'string' ? item.url : undefined),
        ...opt('boughtAt', ts(item.boughtAt)),
        addedAt: ts(item.addedAt) ?? now,
        ...stamps(item),
      });
    }

    for (const s of d.scheduledTransactions) {
      add(FIREBASE_COLLECTIONS.SCHEDULED_TRANSACTIONS, {
        userId,
        accountId: mapId(accountIds, s.accountId),
        type: str(s.type, 'expense'),
        amount: num(s.amount),
        currency: str(s.currency, 'USD'),
        description: str(s.description),
        categoryId: mapId(categoryIds, s.categoryId),
        tags: strings(s.tags).map((id) => tagIds.get(id) ?? id),
        nextDate: ts(s.nextDate) ?? now,
        recurrence: str(s.recurrence, 'monthly'),
        isActive: s.isActive !== false,
        ...opt('fee', s.fee),
        ...opt('endDate', ts(s.endDate)),
        ...opt('lastExecutedAt', ts(s.lastExecutedAt)),
        ...stamps(s),
      });
    }

    for (let i = 0; i < ops.length; i += WRITES_PER_COMMIT) await this.commit(ops.slice(i, i + WRITES_PER_COMMIT));

    const settings = d.userSettings;
    const baseCurrency = CURRENCIES.find((c) => c.value === settings?.baseCurrency)?.value;
    const numberFormat = NUMBER_FORMATS.find((f) => f === settings?.numberFormat);
    const dateFormat = DATE_FORMATS.find((f) => f === settings?.dateFormat);
    const notifications = settings?.notifications ? notificationPrefs(settings.notifications) : undefined;
    if (baseCurrency || numberFormat || dateFormat || notifications) {
      await userSettingsRepository.getOrCreate(userId);
      await userSettingsRepository.update(userId, {
        ...(baseCurrency ? { baseCurrency } : {}),
        ...(numberFormat ? { numberFormat } : {}),
        ...(dateFormat ? { dateFormat } : {}),
        ...(notifications ? { notifications } : {}),
      });
    }
  }

  /** Everything but settings, one entity after another; categories end up empty. */
  private async wipe(userId: string): Promise<void> {
    const steps: (() => Promise<unknown>)[] = [
      () => this.deleteAllTransactions(userId),
      () => scheduledTransactionRepository.deleteAllForUser(userId),
      () => budgetRepository.deleteAllForUser(userId),
      () => wishlistItemRepository.deleteAllForUser(userId),
      () => wishlistRepository.deleteAllForUser(userId),
      () => analyticsPresetRepository.deleteAllForUser(userId),
      () => tagRepository.deleteAllForUser(userId),
      () => accountRepository.deleteAllForUser(userId),
      () => categoryRepository.deleteAllForUser(userId),
    ];
    for (const step of steps) await step();
    // The active analytics preset was just deleted.
    const settings = await userSettingsRepository.get(userId);
    if (settings?.activeAnalyticsPresetId) await userSettingsRepository.update(userId, { activeAnalyticsPresetId: null });
  }

  private async commit(ops: Op[]): Promise<void> {
    const b = writeBatch(db);
    ops.forEach((op) => op(b));
    await b.commit();
  }
}

export const backupRepository = new BackupRepository();
