import { createHash } from 'node:crypto';
import { FieldValue, Timestamp, type Firestore } from 'firebase-admin/firestore';
import type { Account, Category, CreateTransactionInput, Currency } from '@/core/models';
import { isTransferCategory, round2 } from '@/modules/finance';
import { categoryFromHistory, normName } from '@/modules/import/logic';
import { convertWith } from '@/shared/services/currencyService';
import { FIREBASE_COLLECTIONS as C } from '@/shared/config/constants';
import type { Ledger } from '../v1/ledger';
import type { TransactionsCache } from '../v1/tx-cache';
import { parseBankNotification, SOURCE_NAMES, type BankSource, type IgnoreReason, type ParsedBankTx } from './parse';

/**
 * The bank-notification inbox (TNX-131). Every notification is kept (raw text + what it became) in
 * `bankNotifications`, id = hash of the person and the text, so the same notification sent twice is stored once and
 * adds one transaction. A transaction notification with a «source + card → account» rule (`bankNotificationRules`)
 * becomes a transaction at once, in the same batch as its notification document; without a rule it waits as
 * `pending` until the person picks the account, which saves the rule and adds every waiting one of that card.
 */

export type NotificationStatus = 'added' | 'pending' | 'ignored';

export interface StoredParsed {
  kind: 'expense' | 'income';
  amount: number;
  currency: Currency;
  description: string;
  bankCategory?: string;
  card: string | null;
  date: Timestamp;
  balance?: number;
}

export interface BankNotificationDoc {
  userId: string;
  /** The app name as the Shortcut sent it. */
  app: string;
  source: BankSource | null;
  title: string;
  text: string;
  receivedAt: Timestamp;
  status: NotificationStatus;
  reason?: IgnoreReason | 'no_rule' | 'no_category';
  parsed?: StoredParsed;
  transactionId?: string;
  ruleId?: string;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface RuleDoc {
  userId: string;
  source: BankSource;
  /** Card mask; null: every notification of the source. */
  card: string | null;
  accountId: string;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface ReceiveInput {
  app: string;
  title: string;
  text: string;
  receivedAt: Date;
}

export interface ReceiveResult {
  id: string;
  status: NotificationStatus;
  reason?: string;
  transactionId?: string;
  /** The same notification came before: nothing new was written. */
  duplicate: boolean;
}

/** Firestore «document already exists» (gRPC ALREADY_EXISTS). */
const exists = (err: unknown) => (err as { code?: unknown }).code === 6;

const hash = (...parts: (string | null)[]) => createHash('sha256').update(parts.map((p) => p ?? '').join('\u0000')).digest('hex').slice(0, 40);

export const notificationId = (uid: string, app: string, title: string, text: string) => hash(uid, app.trim().toLowerCase(), title.trim(), text.trim());
export const ruleId = (uid: string, source: BankSource, card: string | null) => hash(uid, source, card);

/** Privat24 categories (and monobank emoji hints) → names of the app's default categories. */
const BANK_CATEGORIES: Record<string, string> = {
  'супермаркети та продукти': 'Products',
  'продукти': 'Products',
  'ресторани, кафе, бари': 'Restaurants & Cafes',
  'кафе та ресторани': 'Restaurants & Cafes',
  'доставка їжі': 'Delivery Food',
  'дім та ремонт': 'Home',
  'поповнення мобільного': 'Bills',
  'комунальні послуги': 'Bills',
  'транспорт': 'Transport',
  'таксі': 'Transport',
  'аптеки': 'Healthcare',
  'медицина': 'Healthcare',
  'розваги': 'Entertainment',
  'одяг та взуття': 'Shopping',
  'покупки': 'Shopping',
  'освіта': 'Education',
  'підписки': 'Subscriptions',
};

/**
 * The category of an auto-added transaction: the one its name had before (as the app's form and the statement
 * import pick it), else the bank's category matched by name, else Other / Other Income, else any of that kind.
 */
export function pickCategory(
  history: Parameters<typeof categoryFromHistory>[0],
  categories: Category[],
  tx: Pick<ParsedBankTx, 'kind' | 'description' | 'bankCategory'>,
): string | null {
  const fromHistory = categoryFromHistory(history, categories, tx.description, tx.kind);
  if (fromHistory) return fromHistory;
  const pickable = categories.filter((c) => c.type === tx.kind && !isTransferCategory(c));
  const byName = (name: string | undefined) => (name ? pickable.find((c) => normName(c.name) === normName(name))?.id : undefined);
  const bank = tx.bankCategory ? normName(tx.bankCategory) : '';
  return byName(tx.bankCategory) ?? byName(BANK_CATEGORIES[bank]) ?? byName(tx.kind === 'income' ? 'Other Income' : 'Other') ?? pickable[0]?.id ?? null;
}

/** What the transaction gets from a parsed notification and its account (amount converted when the currencies differ). */
export function transactionInput(
  tx: ParsedBankTx,
  source: BankSource,
  account: Account,
  categoryId: string,
  rates: Record<string, number>,
  id: string,
): CreateTransactionInput {
  const same = tx.currency === account.currency;
  return {
    accountId: account.id,
    type: tx.kind,
    amount: same ? tx.amount : round2(convertWith(rates, tx.amount, tx.currency, account.currency)),
    categoryId,
    description: tx.description || SOURCE_NAMES[source],
    merchantName: tx.description || undefined,
    date: tx.date,
    sourceName: SOURCE_NAMES[source],
    notificationId: id,
    ...(same ? {} : { notes: `${tx.amount} ${tx.currency} from the notification` }),
  };
}

const toParsed = (s: StoredParsed): ParsedBankTx => ({ ...s, date: s.date.toDate() });
const fromParsed = (p: ParsedBankTx): StoredParsed => {
  const out: StoredParsed = { kind: p.kind, amount: p.amount, currency: p.currency, description: p.description, card: p.card, date: Timestamp.fromDate(p.date) };
  if (p.bankCategory) out.bankCategory = p.bankCategory;
  if (p.balance !== undefined && Number.isFinite(p.balance)) out.balance = p.balance;
  return out;
};

export interface InboxDeps {
  db: Firestore;
  txCache: TransactionsCache;
  rates: () => Promise<{ rates: Record<string, number> }>;
  now: () => Date;
  tz: string;
}

export class BankInbox {
  constructor(private readonly deps: InboxDeps) {}

  private col(name: string) {
    return this.deps.db.collection(name);
  }

  /** The account the rule of this card (or of the whole source) points to, if it still exists and is not archived. */
  async ruleFor(ledger: Ledger, source: BankSource, card: string | null): Promise<{ id: string; account: Account } | null> {
    const ids = card ? [ruleId(ledger.uid, source, card), ruleId(ledger.uid, source, null)] : [ruleId(ledger.uid, source, null)];
    const snaps = await this.deps.db.getAll(...ids.map((id) => this.col(C.BANK_NOTIFICATION_RULES).doc(id)));
    for (const snap of snaps) {
      const rule = snap.data() as RuleDoc | undefined;
      if (!snap.exists || rule?.userId !== ledger.uid) continue;
      const account = await ledger.account(rule.accountId).catch(() => null);
      if (account && !account.archived) return { id: snap.id, account };
    }
    return null;
  }

  private async context(ledger: Ledger) {
    const now = this.deps.now();
    const [history, categories, rates] = await Promise.all([this.deps.txCache.get(ledger, now), ledger.categories(), this.deps.rates()]);
    return { history, categories, rates: rates.rates };
  }

  async receive(ledger: Ledger, input: ReceiveInput): Promise<ReceiveResult> {
    const id = notificationId(ledger.uid, input.app, input.title, input.text);
    const ref = this.col(C.BANK_NOTIFICATIONS).doc(id);
    const known = await ref.get();
    if (known.exists) {
      const d = known.data() as BankNotificationDoc;
      if (d.userId === ledger.uid) return { id, status: d.status, reason: d.reason, transactionId: d.transactionId, duplicate: true };
    }
    const parsed = parseBankNotification({ source: input.app, title: input.title, text: input.text }, input.receivedAt, this.deps.tz);
    const now = Timestamp.now();
    const base = {
      userId: ledger.uid,
      app: input.app,
      source: parsed.source,
      title: input.title,
      text: input.text,
      receivedAt: Timestamp.fromDate(input.receivedAt),
      createdAt: now,
      updatedAt: now,
    };
    try {
      if (parsed.status === 'ignored') {
        await ref.create({ ...base, status: 'ignored', reason: parsed.reason } satisfies BankNotificationDoc);
        return { id, status: 'ignored', reason: parsed.reason, duplicate: false };
      }
      const source = parsed.source!;
      const rule = await this.ruleFor(ledger, source, parsed.tx.card);
      const stored = { ...base, parsed: fromParsed(parsed.tx) };
      const pending = { ...stored, status: 'pending', reason: 'no_rule' } satisfies BankNotificationDoc;
      if (!rule) {
        await ref.create(pending);
        return { id, status: 'pending', reason: 'no_rule', duplicate: false };
      }
      const ctx = await this.context(ledger);
      const categoryId = pickCategory(ctx.history, ctx.categories, parsed.tx);
      if (!categoryId) {
        await ref.create({ ...pending, reason: 'no_category' });
        return { id, status: 'pending', reason: 'no_category', duplicate: false };
      }
      try {
        const [transactionId] = await ledger.createTransactions(
          [{ input: transactionInput(parsed.tx, source, rule.account, categoryId, ctx.rates, id), currency: rule.account.currency }],
          (batch, ids) => batch.create(ref, { ...stored, status: 'added', transactionId: ids[0], ruleId: rule.id } satisfies BankNotificationDoc),
        );
        return { id, status: 'added', transactionId, duplicate: false };
      } catch (err) {
        // The rule's account was deleted a moment ago: keep the notification waiting instead of losing it.
        if ((err as { status?: unknown }).status !== 404) throw err;
        await ref.create(pending);
        return { id, status: 'pending', reason: 'no_rule', duplicate: false };
      }
    } catch (err) {
      // The same notification arrived twice at once: the other request stored it.
      if (!exists(err)) throw err;
      const d = (await ref.get()).data() as BankNotificationDoc;
      return { id, status: d.status, reason: d.reason, transactionId: d.transactionId, duplicate: true };
    }
  }

  async get(uid: string, id: string): Promise<(BankNotificationDoc & { id: string }) | null> {
    const snap = await this.col(C.BANK_NOTIFICATIONS).doc(id).get();
    const d = snap.data() as BankNotificationDoc | undefined;
    return snap.exists && d?.userId === uid ? { ...d, id } : null;
  }

  /** Notifications waiting for an account, newest first. */
  async pending(uid: string): Promise<(BankNotificationDoc & { id: string; readAt: Timestamp })[]> {
    const snap = await this.col(C.BANK_NOTIFICATIONS).where('userId', '==', uid).where('status', '==', 'pending').get();
    return snap.docs
      .map((d) => ({ ...(d.data() as BankNotificationDoc), id: d.id, readAt: d.updateTime }))
      .sort((a, b) => b.receivedAt.toMillis() - a.receivedAt.toMillis());
  }

  async rules(uid: string): Promise<(RuleDoc & { id: string })[]> {
    const snap = await this.col(C.BANK_NOTIFICATION_RULES).where('userId', '==', uid).get();
    return snap.docs.map((d) => ({ ...(d.data() as RuleDoc), id: d.id })).sort((a, b) => a.source.localeCompare(b.source) || (a.card ?? '').localeCompare(b.card ?? ''));
  }

  async rule(uid: string, id: string): Promise<(RuleDoc & { id: string }) | null> {
    const snap = await this.col(C.BANK_NOTIFICATION_RULES).doc(id).get();
    const d = snap.data() as RuleDoc | undefined;
    return snap.exists && d?.userId === uid ? { ...d, id } : null;
  }

  /** Saves «source + card → account» (replacing the old one) and adds every waiting notification it covers. */
  async setRule(ledger: Ledger, source: BankSource, card: string | null, accountId: string): Promise<{ rule: RuleDoc & { id: string }; added: number }> {
    const id = ruleId(ledger.uid, source, card);
    const ref = this.col(C.BANK_NOTIFICATION_RULES).doc(id);
    const old = await ref.get();
    const now = Timestamp.now();
    const rule: RuleDoc = { userId: ledger.uid, source, card, accountId, createdAt: (old.data() as RuleDoc | undefined)?.createdAt ?? now, updatedAt: now };
    await ref.set(rule);
    const added = await this.addPending(ledger, source, card);
    return { rule: { ...rule, id }, added };
  }

  async deleteRule(uid: string, id: string): Promise<boolean> {
    const rule = await this.rule(uid, id);
    if (!rule) return false;
    await this.col(C.BANK_NOTIFICATION_RULES).doc(id).delete();
    return true;
  }

  /** Turns waiting notifications of `source` (and `card`, null = any card the rule covers) into transactions. */
  async addPending(ledger: Ledger, source: BankSource, card: string | null): Promise<number> {
    const waiting = (await this.pending(ledger.uid)).filter((n) => n.source === source && n.parsed && (card === null || n.parsed.card === card));
    if (!waiting.length) return 0;
    const ctx = await this.context(ledger);
    let added = 0;
    for (const n of waiting.reverse()) {
      const tx = toParsed(n.parsed!);
      const rule = await this.ruleFor(ledger, source, tx.card);
      const categoryId = rule ? pickCategory(ctx.history, ctx.categories, tx) : null;
      if (!rule || !categoryId) continue;
      const ref = this.col(C.BANK_NOTIFICATIONS).doc(n.id);
      try {
        // Only if nobody changed it since it was read: two picks at once must not add it twice.
        await ledger.createTransactions([{ input: transactionInput(tx, source, rule.account, categoryId, ctx.rates, n.id), currency: rule.account.currency }], (batch, ids) =>
          batch.update(ref, { status: 'added', reason: FieldValue.delete(), transactionId: ids[0], ruleId: rule.id, updatedAt: Timestamp.now() }, { lastUpdateTime: n.readAt }),
        );
        added++;
      } catch (err) {
        // FAILED_PRECONDITION: the other request added it.
        if ((err as { code?: unknown }).code !== 9) throw err;
      }
    }
    return added;
  }
}
