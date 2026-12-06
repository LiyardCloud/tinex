import { Hono } from 'hono';
import type { Account } from '@/core/models';
import { accountBalance, type FinanceData } from '@/modules/finance';
import type { AuthEnv } from '../auth';
import { financeOf, ledgerOf, list, type V1Context, type V1Deps } from './deps';
import { conflict, notFound, parseBody } from './http';
import { accountJson } from './map';
import { accountCreate, accountUpdate } from './schemas';

/** An account as the API shows it: `balance` is the balance now, as Home shows it (future-dated entries left out). */
export const accountView = (data: FinanceData, a: Account, now: Date) => ({ ...accountJson(a), balance: accountBalance(data, a, now) });

/** /v1/accounts — list, get, create, update, delete (with all its history, as in the app). */
export function accountRoutes(deps: V1Deps): Hono<AuthEnv> {
  const r = new Hono<AuthEnv>();

  r.get('/', async (c) => {
    const { data, now } = await financeOf(deps, ledgerOf(deps, c));
    return c.json(list(data.accounts.map((a) => accountView(data, a, now))));
  });

  const one = async (c: V1Context, id: string) => {
    const { data, now } = await financeOf(deps, ledgerOf(deps, c));
    const a = data.accountById.get(id);
    if (!a) throw notFound('account');
    return accountView(data, a, now);
  };

  r.get('/:id', async (c) => c.json(await one(c, c.req.param('id'))));

  r.post('/', async (c) => {
    const body = await parseBody(c, accountCreate);
    const id = await ledgerOf(deps, c).createAccount(body);
    return c.json(await one(c, id), 201);
  });

  r.patch('/:id', async (c) => {
    const id = c.req.param('id');
    const body = await parseBody(c, accountUpdate);
    const ledger = ledgerOf(deps, c);
    const { data, now } = await financeOf(deps, ledger);
    const account = data.accountById.get(id);
    if (!account) throw notFound('account');
    const { balance, ...fields } = body;
    if (fields.currency && fields.currency !== account.currency && (await ledger.accountHasHistory(id))) {
      throw conflict(
        'currency_locked',
        'This account has transactions or scheduled payments: change its currency in the app, which converts the history',
      );
    }
    // The balance you see is set as a change of the stored one (it also holds future-dated entries), like the app.
    const change = balance === undefined ? undefined : balance - accountBalance(data, account, now);
    await ledger.updateAccount(id, fields, change);
    return c.json(await one(c, id));
  });

  r.delete('/:id', async (c) => {
    await ledgerOf(deps, c).deleteAccount(c.req.param('id'));
    return c.body(null, 204);
  });

  return r;
}
