import { z, type ZodRawShape, type ZodTypeAny } from 'zod';
import {
  analyticsQuery,
  budgetCreate,
  budgetUpdate,
  currency,
  transactionCreate,
  transactionList,
  transactionUpdate,
  transferCreate,
  transferList,
  transferUpdate,
  wishCreate,
  wishlistCreate,
  wishUpdate,
} from '../v1/schemas';

/**
 * The Tinex MCP tools. Each one is a call of the public API (/v1): the same input checks (the /v1 zod schemas),
 * the same write rules, the same numbers. A tool only names the route and fills it from the arguments.
 */

/** The fields of a /v1 schema, without its object-wide refinements (the route checks those again). */
function shapeOf(schema: ZodTypeAny): ZodRawShape {
  let s: ZodTypeAny = schema;
  while (s instanceof z.ZodEffects) s = s.innerType();
  if (!(s instanceof z.ZodObject)) throw new Error('shapeOf: not an object schema');
  return s.shape as ZodRawShape;
}

export interface ApiCall {
  method: 'GET' | 'POST' | 'PATCH' | 'DELETE';
  path: string;
  query?: Record<string, unknown>;
  body?: Record<string, unknown>;
}

export interface ToolDef {
  name: string;
  title: string;
  description: string;
  input: ZodRawShape;
  /** Changes data: hidden from read-only connections. */
  write: boolean;
  call: (args: Record<string, unknown>) => ApiCall;
}

/** A deletion: described first, deleted only with the confirmation code from that description. */
export interface DeleteDef {
  name: string;
  title: string;
  description: string;
  /** What is deleted, for the confirmation code and the text. */
  kind: string;
  input: ZodRawShape;
  /** The id the confirmation is bound to. */
  key: (args: Record<string, unknown>) => string;
  /** Reads what would be deleted (and proves it exists and is the person's). */
  read: (args: Record<string, unknown>) => ApiCall;
  remove: (args: Record<string, unknown>) => ApiCall;
}

const id = (what: string) => z.string().min(1).max(128).describe(`Id of the ${what}`);
const enc = encodeURIComponent;
const without = (args: Record<string, unknown>, ...keys: string[]) => Object.fromEntries(Object.entries(args).filter(([k]) => !keys.includes(k)));

const MONEY_NOTE = 'Money is in the account currency; amounts are positive (the type says income or expense).';
const DATE_NOTE = 'Dates are ISO 8601 (2026-12-06 or 2026-12-06T14:30:00+02:00).';

export const TOOLS: ToolDef[] = [
  {
    name: 'get_overview',
    title: 'Overview',
    description:
      'The Home screen numbers: Available (money free to spend: cash and cards minus the next 30 days of scheduled payments and future-dated expenses, and confirmed wishes) and Total balance, every active account with its balance, income and spending of this month (server time, UTC), budgets with how much is left, and Runway (how many months the money lasts). For spending of a period in the person\'s time zone use get_analytics.',
    input: { currency: currency.optional().describe('Show money in this currency (default: the base currency)') },
    write: false,
    call: (a) => ({ method: 'GET', path: '/v1/summary', query: a }),
  },
  {
    name: 'get_analytics',
    title: 'Spending and income for a period',
    description:
      'The Analytics screen numbers: how much was spent and earned in a period up to now, net and saved %, the previous period cut at the same point, and spending and income by category. Use it for questions like «how much did I spend this month» or «what did I spend most on last week». Periods are counted in the person\'s time zone (default Europe/Kyiv; pass timeZone when you know theirs). offset -1 is the previous period; period=custom takes from and to (days, inclusive).',
    input: shapeOf(analyticsQuery),
    write: false,
    call: (a) => ({ method: 'GET', path: '/v1/analytics', query: a }),
  },
  {
    name: 'list_accounts',
    title: 'Accounts',
    description: 'Every account (including archived) with its type, currency and balance now.',
    input: {},
    write: false,
    call: () => ({ method: 'GET', path: '/v1/accounts' }),
  },
  {
    name: 'list_transactions',
    title: 'Transactions',
    description: `Income and expenses, newest first, filtered by account or category and by date (from / to). Transfers between accounts are not here: see list_transfers. Pages: pass nextCursor back as cursor. ${DATE_NOTE}`,
    input: shapeOf(transactionList),
    write: false,
    call: (a) => ({ method: 'GET', path: '/v1/transactions', query: a }),
  },
  {
    name: 'list_transfers',
    title: 'Transfers',
    description: 'Transfers between the person\'s accounts, newest first: sent and received amounts, fee, the market rate and the loss on conversion.',
    input: shapeOf(transferList),
    write: false,
    call: (a) => ({ method: 'GET', path: '/v1/transfers', query: a }),
  },
  {
    name: 'list_categories',
    title: 'Categories',
    description: 'Income and expense categories with their ids (add_transaction and add_budget need a category id).',
    input: {},
    write: false,
    call: () => ({ method: 'GET', path: '/v1/categories' }),
  },
  {
    name: 'list_budgets',
    title: 'Budgets',
    description: 'Budgets: category, limit, monthly or weekly. Spent and left of the current window are in get_overview.',
    input: {},
    write: false,
    call: () => ({ method: 'GET', path: '/v1/budgets' }),
  },
  {
    name: 'list_scheduled',
    title: 'Scheduled payments',
    description: 'Scheduled (recurring) payments and income: amount, next date, repeat. They are a forecast and never change a balance.',
    input: {},
    write: false,
    call: () => ({ method: 'GET', path: '/v1/scheduled' }),
  },
  {
    name: 'list_wishlists',
    title: 'Wishlists',
    description: 'Wishlists with their ids; list_wishes shows what is in one.',
    input: {},
    write: false,
    call: () => ({ method: 'GET', path: '/v1/wishlists' }),
  },
  {
    name: 'list_wishes',
    title: 'Wishes of a list',
    description: 'The wishes of one wishlist: name, price and currency, status (wish, confirmed, bought), shop link.',
    input: { wishlistId: id('wishlist') },
    write: false,
    call: (a) => ({ method: 'GET', path: `/v1/wishlists/${enc(String(a.wishlistId))}/items` }),
  },

  {
    name: 'add_transaction',
    title: 'Add a transaction',
    description: `Adds an expense or income to an account and changes its balance. Find accountId with list_accounts and categoryId with list_categories (its type must match). Leave date out for now. ${MONEY_NOTE} ${DATE_NOTE}`,
    input: shapeOf(transactionCreate),
    write: true,
    call: (a) => ({ method: 'POST', path: '/v1/transactions', body: a }),
  },
  {
    name: 'update_transaction',
    title: 'Change a transaction',
    description: `Changes fields of an expense or income (send only what changes); the balances follow. Transfers are changed with update_transfer. ${DATE_NOTE}`,
    input: { id: id('transaction'), ...shapeOf(transactionUpdate) },
    write: true,
    call: (a) => ({ method: 'PATCH', path: `/v1/transactions/${enc(String(a.id))}`, body: without(a, 'id') }),
  },
  {
    name: 'add_transfer',
    title: 'Add a transfer',
    description: `Moves money between two of the person\'s accounts. amountFrom leaves the source account; amountTo arrives (leave it out to convert at the market rate when the currencies differ); fee also leaves the source. ${DATE_NOTE}`,
    input: shapeOf(transferCreate),
    write: true,
    call: (a) => ({ method: 'POST', path: '/v1/transfers', body: a }),
  },
  {
    name: 'update_transfer',
    title: 'Change a transfer',
    description: `Changes a transfer (both sides together); send only what changes. fee null removes the fee. ${DATE_NOTE}`,
    input: { id: id('transfer'), ...shapeOf(transferUpdate) },
    write: true,
    call: (a) => ({ method: 'PATCH', path: `/v1/transfers/${enc(String(a.id))}`, body: without(a, 'id') }),
  },
  {
    name: 'add_budget',
    title: 'Add a budget',
    description: 'A monthly or weekly spending limit for an expense category (one budget per category).',
    input: shapeOf(budgetCreate),
    write: true,
    call: (a) => ({ method: 'POST', path: '/v1/budgets', body: a }),
  },
  {
    name: 'update_budget',
    title: 'Change a budget',
    description: 'Changes a budget\'s limit, currency, period or category; send only what changes.',
    input: { id: id('budget'), ...shapeOf(budgetUpdate) },
    write: true,
    call: (a) => ({ method: 'PATCH', path: `/v1/budgets/${enc(String(a.id))}`, body: without(a, 'id') }),
  },
  {
    name: 'add_wishlist',
    title: 'Add a wishlist',
    description: 'A new wishlist (a named group of wishes).',
    input: shapeOf(wishlistCreate),
    write: true,
    call: (a) => ({ method: 'POST', path: '/v1/wishlists', body: a }),
  },
  {
    name: 'add_wish',
    title: 'Add a wish',
    description: 'Adds a wish (something to buy) with its price to a wishlist. Status: wish, confirmed (planning to buy) or bought.',
    input: { wishlistId: id('wishlist'), ...shapeOf(wishCreate) },
    write: true,
    call: (a) => ({ method: 'POST', path: `/v1/wishlists/${enc(String(a.wishlistId))}/items`, body: without(a, 'wishlistId') }),
  },
  {
    name: 'update_wish',
    title: 'Change a wish',
    description: 'Changes a wish: price, name, status (bought sets the date), link, or moves it to another list (moveTo).',
    input: { wishlistId: id('wishlist the wish is in now'), wishId: id('wish'), ...without(shapeOf(wishUpdate), 'wishlistId'), moveTo: id('wishlist to move the wish to').optional() } as ZodRawShape,
    write: true,
    call: (a) => {
      const { moveTo, ...rest } = without(a, 'wishlistId', 'wishId');
      return {
        method: 'PATCH',
        path: `/v1/wishlists/${enc(String(a.wishlistId))}/items/${enc(String(a.wishId))}`,
        body: moveTo === undefined ? rest : { ...rest, wishlistId: moveTo },
      };
    },
  },
];

const CONFIRM_NOTE =
  'Two steps: call without confirm to see what would be deleted and get a confirmation code; show it to the person and ask; only after they agree call again with confirm set to that code. Without the code nothing is deleted.';
const confirmField = { confirm: z.string().max(64).optional().describe('The confirmation code from the first call, after the person agreed') };

export const DELETES: DeleteDef[] = [
  {
    name: 'delete_transaction',
    title: 'Delete a transaction',
    description: `Deletes an expense or income and gives its amount back to the account balance. ${CONFIRM_NOTE}`,
    kind: 'transaction',
    input: { id: id('transaction'), ...confirmField },
    key: (a) => String(a.id),
    read: (a) => ({ method: 'GET', path: `/v1/transactions/${enc(String(a.id))}` }),
    remove: (a) => ({ method: 'DELETE', path: `/v1/transactions/${enc(String(a.id))}` }),
  },
  {
    name: 'delete_transfer',
    title: 'Delete a transfer',
    description: `Deletes both sides of a transfer; both balances go back. ${CONFIRM_NOTE}`,
    kind: 'transfer',
    input: { id: id('transfer'), ...confirmField },
    key: (a) => String(a.id),
    read: (a) => ({ method: 'GET', path: `/v1/transfers/${enc(String(a.id))}` }),
    remove: (a) => ({ method: 'DELETE', path: `/v1/transfers/${enc(String(a.id))}` }),
  },
  {
    name: 'delete_budget',
    title: 'Delete a budget',
    description: `Deletes a budget (transactions stay). ${CONFIRM_NOTE}`,
    kind: 'budget',
    input: { id: id('budget'), ...confirmField },
    key: (a) => String(a.id),
    read: (a) => ({ method: 'GET', path: `/v1/budgets/${enc(String(a.id))}` }),
    remove: (a) => ({ method: 'DELETE', path: `/v1/budgets/${enc(String(a.id))}` }),
  },
  {
    name: 'delete_wish',
    title: 'Delete a wish',
    description: `Deletes a wish from a wishlist. ${CONFIRM_NOTE}`,
    kind: 'wish',
    input: { wishlistId: id('wishlist'), wishId: id('wish'), ...confirmField },
    key: (a) => `${a.wishlistId}/${a.wishId}`,
    read: (a) => ({ method: 'GET', path: `/v1/wishlists/${enc(String(a.wishlistId))}/items/${enc(String(a.wishId))}` }),
    remove: (a) => ({ method: 'DELETE', path: `/v1/wishlists/${enc(String(a.wishlistId))}/items/${enc(String(a.wishId))}` }),
  },
];
