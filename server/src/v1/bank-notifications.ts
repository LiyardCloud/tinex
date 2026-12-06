import { Hono } from 'hono';
import { z } from 'zod';
import type { AuthEnv } from '../auth';
import { BankInbox, type BankNotificationDoc, type RuleDoc } from '../bank/inbox';
import { SOURCE_NAMES, sourceOf, type BankSource } from '../bank/parse';
import { ledgerOf, list, type V1Deps } from './deps';
import { badRequest, iso, notFound, parseBody } from './http';
import type { Ledger } from './ledger';
import { DEFAULT_TIME_ZONE } from './time-zone';

/** A notification older than this, or from the future, is taken as received now (a wrong clock on the phone). */
const MAX_AGE_MS = 30 * 86_400_000;

const notificationCreate = z
  .object({
    source: z.string().trim().min(1).max(60).describe('App that showed the notification (Shortcut: App)'),
    title: z.string().max(500).optional(),
    text: z.string().max(4000).optional(),
    raw: z.string().max(4500).optional(),
    receivedAt: z.coerce.date().optional(),
  })
  .passthrough();

const sourceField = z
  .string()
  .trim()
  .transform((s, ctx) => {
    const src = sourceOf(s) ?? (Object.keys(SOURCE_NAMES).includes(s) ? (s as BankSource) : null);
    if (!src) ctx.addIssue({ code: 'custom', message: 'one of privat24, monobank, bybit' });
    return src as BankSource;
  });

const ruleCreate = z.object({
  source: sourceField,
  card: z.string().trim().min(1).max(20).nullable().optional(),
  accountId: z.string().min(1),
});
const ruleUpdate = z.object({ accountId: z.string().min(1) });
const pickAccount = z.object({ accountId: z.string().min(1) });

const notificationJson = (n: BankNotificationDoc & { id: string }) => ({
  id: n.id,
  app: n.app,
  source: n.source,
  sourceName: n.source ? SOURCE_NAMES[n.source] : n.app,
  title: n.title,
  text: n.text,
  receivedAt: iso(n.receivedAt.toDate()),
  status: n.status,
  ...(n.reason ? { reason: n.reason } : {}),
  ...(n.transactionId ? { transactionId: n.transactionId } : {}),
  ...(n.parsed
    ? {
        parsed: {
          type: n.parsed.kind,
          amount: n.parsed.amount,
          currency: n.parsed.currency,
          description: n.parsed.description,
          bankCategory: n.parsed.bankCategory ?? null,
          card: n.parsed.card,
          date: iso(n.parsed.date.toDate()),
          balance: n.parsed.balance ?? null,
        },
      }
    : {}),
});

const ruleJson = (r: RuleDoc & { id: string }) => ({
  id: r.id,
  source: r.source,
  sourceName: SOURCE_NAMES[r.source],
  card: r.card,
  accountId: r.accountId,
  createdAt: iso(r.createdAt.toDate()),
  updatedAt: iso(r.updatedAt.toDate()),
});

async function checkAccount(ledger: Ledger, id: string) {
  const account = await ledger.account(id).catch(() => {
    throw badRequest('accountId: no such account');
  });
  if (account.archived) throw badRequest('accountId: the account is archived');
  return account;
}

/**
 * /v1/bank-notifications (TNX-131): the iPhone Shortcut posts each bank notification here; a transaction one is
 * added to the account of its rule at once, without a rule it waits (`pending`) for the person to pick the account.
 */
export function bankNotificationRoutes(deps: V1Deps, tz = DEFAULT_TIME_ZONE): Hono<AuthEnv> {
  const r = new Hono<AuthEnv>();
  const inbox = new BankInbox({ db: deps.db, txCache: deps.txCache, rates: deps.rates, now: deps.now, tz });

  r.post('/', async (c) => {
    const body = await parseBody(c, notificationCreate);
    const now = deps.now();
    const title = body.title ?? '';
    let text = body.text ?? '';
    if (!title.trim() && !text.trim() && body.raw) text = body.raw;
    if (!title.trim() && !text.trim()) throw badRequest('Send the notification: title and text (or raw)');
    const at = body.receivedAt;
    const receivedAt = at && at.getTime() <= now.getTime() + 5 * 60_000 && at.getTime() >= now.getTime() - MAX_AGE_MS ? at : now;
    const ledger = ledgerOf(deps, c);
    const res = await inbox.receive(ledger, { app: body.source, title: title.trim(), text: text.trim(), receivedAt });
    return c.json(res, res.duplicate ? 200 : 201);
  });

  r.get('/', async (c) => c.json(list((await inbox.pending(c.var.caller.uid)).map(notificationJson))));

  r.get('/rules', async (c) => c.json(list((await inbox.rules(c.var.caller.uid)).map(ruleJson))));

  r.post('/rules', async (c) => {
    const body = await parseBody(c, ruleCreate);
    const ledger = ledgerOf(deps, c);
    await checkAccount(ledger, body.accountId);
    const { rule, added } = await inbox.setRule(ledger, body.source, body.card ?? null, body.accountId);
    return c.json({ ...ruleJson(rule), added }, 201);
  });

  r.patch('/rules/:id', async (c) => {
    const body = await parseBody(c, ruleUpdate);
    const ledger = ledgerOf(deps, c);
    const old = await inbox.rule(ledger.uid, c.req.param('id'));
    if (!old) throw notFound('rule');
    await checkAccount(ledger, body.accountId);
    const { rule, added } = await inbox.setRule(ledger, old.source, old.card, body.accountId);
    return c.json({ ...ruleJson(rule), added });
  });

  r.delete('/rules/:id', async (c) => {
    if (!(await inbox.deleteRule(c.var.caller.uid, c.req.param('id')))) throw notFound('rule');
    return c.body(null, 204);
  });

  r.get('/:id', async (c) => {
    const n = await inbox.get(c.var.caller.uid, c.req.param('id'));
    if (!n) throw notFound('notification');
    return c.json(notificationJson(n));
  });

  r.post('/:id/account', async (c) => {
    const body = await parseBody(c, pickAccount);
    const ledger = ledgerOf(deps, c);
    const n = await inbox.get(ledger.uid, c.req.param('id'));
    if (!n) throw notFound('notification');
    if (n.status !== 'pending' || !n.source || !n.parsed) throw badRequest('This notification is not waiting for an account');
    await checkAccount(ledger, body.accountId);
    const { rule, added } = await inbox.setRule(ledger, n.source, n.parsed.card, body.accountId);
    const after = await inbox.get(ledger.uid, n.id);
    return c.json({ notification: notificationJson(after!), rule: ruleJson(rule), added });
  });

  return r;
}
