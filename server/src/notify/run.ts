import type { Firestore } from 'firebase-admin/firestore';
import { notificationPrefs, NUMBER_FORMATS, type NumberFormat } from '@/core/models';
import { buildFinanceData } from '@/modules/finance';
import { FIREBASE_COLLECTIONS as C } from '@/shared/config/constants';
import { log } from '../log';
import { type PushSender, sendToUser } from '../push/send';
import type { PushStore } from '../push/store';
import type { RatesSource } from '../rates';
import { Ledger } from '../v1/ledger';
import { DEFAULT_TIME_ZONE, wallClock, zonedTime } from '../v1/time-zone';
import type { TransactionsCache } from '../v1/tx-cache';
import { dueNotices } from './events';
import { NotificationLog } from './log';

export interface NotifierDeps {
  db: Firestore;
  store: PushStore;
  send: PushSender;
  rates: RatesSource;
  /** The same cache the API uses: a check costs ~2 reads for transactions when nothing changed (TNX-121). */
  txCache: TransactionsCache;
  /** Periods, «tomorrow» and the check hours are counted in this zone. */
  tz?: string;
}

export interface RunReport {
  users: number;
  /** Notifications delivered to at least one device. */
  sent: number;
  /** Due but already in the log. */
  skipped: number;
  /** People whose check failed (logged). */
  errors: number;
  /** Firestore documents read by the run, an estimate of the bill (an empty query or a count is one read). */
  reads: number;
}

/** Firestore out of its daily quota or unreachable: the rest of this run would fail the same way. */
const unavailable = (err: unknown) => {
  const code = (err as { code?: unknown }).code;
  return code === 8 || code === 14;
};

/**
 * One notification check (TNX-129): everyone with a push device, their switches and data, the notices due now
 * (`dueNotices`), minus what the log already has. A notice is logged once some device got it; when none did
 * (push service down) the next check tries again.
 */
export class Notifier {
  private readonly log: NotificationLog;
  readonly tz: string;

  constructor(private readonly deps: NotifierDeps) {
    this.log = new NotificationLog(deps.db);
    this.tz = deps.tz ?? DEFAULT_TIME_ZONE;
  }

  /** `only`: check just these people (tests); default everyone with a device. */
  async run(now = new Date(), only?: string[]): Promise<RunReport> {
    const report: RunReport = { users: 0, sent: 0, skipped: 0, errors: 0, reads: 0 };
    let users = only;
    if (!users) {
      const all = await this.deps.store.users();
      users = all.uids;
      report.reads += Math.max(1, all.devices);
    }
    report.users = users.length;
    if (!users.length) return report;
    const rates = await this.deps.rates();
    for (const uid of users) {
      try {
        await this.runFor(uid, rates.rates, now, report);
      } catch (err) {
        report.errors++;
        log('warn', 'notify failed', { error: (err as Error).message });
        if (unavailable(err)) break;
      }
    }
    return report;
  }

  private async runFor(uid: string, rates: Record<string, number>, now: Date, report: RunReport) {
    const settings = (await this.deps.db.collection(C.USER_SETTINGS).doc(uid).get()).data() ?? {};
    report.reads += 1;
    const prefs = notificationPrefs(settings.notifications);
    if (!prefs.budgets && !prefs.scheduled && !prefs.weekly) return;
    const input = await new Ledger(this.deps.db, uid).financeInput(rates, this.deps.txCache, now, report, { wishes: false });
    const numberFormat = NUMBER_FORMATS.includes(settings.numberFormat) ? (settings.numberFormat as NumberFormat) : undefined;
    const due = dueNotices({ data: buildFinanceData(input), base: input.baseCurrency, tz: this.tz, now, numberFormat }, prefs);
    if (!due.length) return;
    const done = await this.log.sent(uid, due.map((n) => n.key));
    report.reads += due.length;
    for (const notice of due) {
      if (done.has(notice.key)) {
        report.skipped++;
        continue;
      }
      const result = await sendToUser(this.deps.store, this.deps.send, uid, notice.message, now);
      // sendToUser lists the person's devices first.
      report.reads += Math.max(1, result.sent + result.removed + result.failed);
      if (result.sent > 0) {
        report.sent++;
        await this.log.mark(uid, [notice.key, ...notice.settles], now);
      }
    }
  }
}

/** Check hours in the person's zone: morning, afternoon, evening. */
export const CHECK_HOURS = [9, 14, 20] as const;
/** A check missed by more than this (the server was down) is skipped: its notices come with the next one. */
export const CATCH_UP_MS = 2 * 60 * 60 * 1000;

/** The latest check time at or before `now` today in `tz`, or null before the first one. */
export function lastCheck(tz: string, now: Date): Date | null {
  const w = wallClock(tz, now);
  let last: Date | null = null;
  for (const h of CHECK_HOURS) {
    const at = zonedTime(tz, w.y, w.m, w.d, h);
    if (at <= now) last = at;
  }
  return last;
}

/**
 * Runs the checks inside the server process (it holds the transactions cache): a tick every minute starts a check
 * when a check time has passed and was not run yet, up to CATCH_UP_MS late (a restart soon after a check time
 * runs it again; the log keeps it from repeating anything).
 */
export function startNotifySchedule(notifier: Notifier, { tickMs = 60_000, now = () => new Date() } = {}): () => void {
  let done = 0;
  let running = false;
  const tick = async () => {
    const at = now();
    const slot = lastCheck(notifier.tz, at);
    if (running || !slot || slot.getTime() <= done || at.getTime() - slot.getTime() > CATCH_UP_MS) return;
    running = true;
    done = slot.getTime();
    try {
      const report = await notifier.run(at);
      log('info', 'notify', { slot: slot.toISOString(), ...report });
    } catch (err) {
      log('warn', 'notify run failed', { error: (err as Error).message });
    } finally {
      running = false;
    }
  };
  const timer = setInterval(() => void tick(), tickMs);
  timer.unref();
  void tick();
  return () => clearInterval(timer);
}
