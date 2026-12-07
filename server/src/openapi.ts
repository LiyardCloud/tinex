import { CURRENCIES, ACCOUNT_TYPES } from '@/core/models';
import { CATEGORY_ICON_NAMES } from '@/lib/category-icons';

/**
 * OpenAPI 3.1 description of /v1, served at /openapi.json and shown at /docs. Written by hand next to the zod
 * schemas (server/src/v1/schemas.ts); server/test/v1-openapi.test.ts checks every route is described.
 */

type Schema = Record<string, unknown>;
const ref = (name: string): Schema => ({ $ref: `#/components/schemas/${name}` });
const str = (description?: string, extra: Schema = {}): Schema => ({ type: 'string', ...(description ? { description } : {}), ...extra });
const num = (description?: string, extra: Schema = {}): Schema => ({ type: 'number', ...(description ? { description } : {}), ...extra });
const bool = (description?: string): Schema => ({ type: 'boolean', ...(description ? { description } : {}) });
const dt = (description?: string): Schema => str(description, { format: 'date-time' });
const nullable = (s: Schema): Schema => ({ anyOf: [s, { type: 'null' }] });
const obj = (properties: Record<string, Schema>, required: string[] = []): Schema => ({
  type: 'object',
  properties,
  ...(required.length ? { required } : {}),
  additionalProperties: false,
});
const arr = (items: Schema): Schema => ({ type: 'array', items });
const enumOf = (values: readonly string[], description?: string): Schema => str(description, { enum: [...values] });

const currency = enumOf(CURRENCIES.map((c) => c.value));
const money = num('Amount, rounded to cents', { exclusiveMinimum: 0 });
const kind = enumOf(['income', 'expense']);
const dateIn = str('ISO 8601 date-time (`2026-12-06T14:30:00+02:00`) or date (`2026-12-06`, 00:00 UTC)');
const color = str('Colour like `#3b82f6`', { pattern: '^#[0-9a-fA-F]{6}$' });
const tags = arr(str());

const schemas: Record<string, Schema> = {
  Error: obj(
    {
      error: str('Stable code: bad_request, unauthorized, forbidden, not_found, rate_limited, unavailable, internal, or a 409 reason such as transfer_leg'),
      message: str('For people'),
      details: { description: 'Field problems (400) or what blocks the change (409)' },
    },
    ['error', 'message'],
  ),

  Account: obj({
    id: str(),
    name: str(),
    type: enumOf(ACCOUNT_TYPES.map((t) => t.value)),
    currency,
    balance: num('Balance now, as Home shows it (future-dated entries left out, transfer fees taken)'),
    color: str(),
    icon: str(),
    isDefault: bool(),
    isSaving: bool('Savings count in Total, not in Available'),
    archived: bool('Hidden from lists and balances; history kept'),
    notes: str(),
    createdAt: dt(),
    updatedAt: dt(),
  }),
  AccountCreate: obj(
    {
      name: str(undefined, { minLength: 1, maxLength: 60 }),
      type: enumOf(ACCOUNT_TYPES.map((t) => t.value)),
      currency,
      balance: num('Starting balance (default 0)'),
      color,
      icon: str(),
      isDefault: bool(),
      isSaving: bool(),
      archived: bool(),
      notes: str(),
    },
    ['name', 'type', 'currency'],
  ),
  AccountUpdate: obj({
    name: str(),
    type: enumOf(ACCOUNT_TYPES.map((t) => t.value)),
    currency: { ...currency, description: 'Only for an account without history (409 currency_locked otherwise)' },
    balance: num('The balance now; stored as a change, like the app'),
    color,
    icon: str(),
    isDefault: bool(),
    isSaving: bool(),
    archived: bool(),
    notes: str(),
  }),

  Transaction: obj({
    id: str(),
    accountId: str(),
    type: enumOf(['income', 'expense', 'transfer'], '`transfer`: old records only'),
    amount: num(),
    currency,
    categoryId: str(),
    description: str(),
    date: dt(),
    tags,
    merchantName: str(),
    notes: str(),
    excludeFromAnalytics: bool(),
    transferId: str('Set on the two sides of a transfer'),
    importId: str('The statement import that added it'),
    notificationId: str('The bank notification it was added from (/v1/bank-notifications)'),
    sourceName: str(),
    createdAt: dt(),
    updatedAt: dt(),
  }),
  TransactionCreate: obj(
    {
      accountId: str(),
      type: kind,
      amount: money,
      categoryId: str('An income or expense category matching `type` (not Transfer In / Out)'),
      description: str(),
      date: { ...dateIn, description: `${dateIn.description}; default now` },
      tags,
      merchantName: str(),
      notes: str(),
      excludeFromAnalytics: bool(),
    },
    ['accountId', 'type', 'amount', 'categoryId'],
  ),
  TransactionUpdate: obj({
    accountId: str('Moving it takes the new account’s currency'),
    type: kind,
    amount: money,
    categoryId: str(),
    description: str(),
    date: dateIn,
    tags,
    merchantName: str(),
    notes: str(),
    excludeFromAnalytics: bool(),
  }),

  Transfer: obj({
    id: str('The pair id'),
    date: dt(),
    fromAccountId: nullable(str()),
    toAccountId: nullable(str()),
    amountFrom: num(),
    currencyFrom: nullable(currency),
    amountTo: num(),
    currencyTo: nullable(currency),
    fee: num('Leaves the source account'),
    marketRate: nullable(num('Target currency per 1 unit of the source when it was made')),
    notes: nullable(str()),
    outTransactionId: nullable(str()),
    inTransactionId: nullable(str()),
    createdAt: dt(),
  }),
  TransferCreate: obj(
    {
      fromAccountId: str(),
      toAccountId: str(),
      amountFrom: money,
      amountTo: { ...money, description: 'Received; default: the same sum, or its market conversion between currencies' },
      fee: num(undefined, { minimum: 0 }),
      date: dateIn,
      notes: str(),
    },
    ['fromAccountId', 'toAccountId', 'amountFrom'],
  ),
  TransferUpdate: obj({
    fromAccountId: str(),
    toAccountId: str(),
    amountFrom: money,
    amountTo: money,
    fee: nullable(num('null removes the fee', { minimum: 0 })),
    date: dateIn,
  }),

  Category: obj({
    id: str(),
    name: str(),
    type: kind,
    icon: str(),
    color: str(),
    system: bool('Transfer In / Out: cannot be changed or deleted'),
    createdAt: dt(),
    updatedAt: dt(),
  }),
  CategoryCreate: obj(
    { name: str(undefined, { minLength: 1, maxLength: 40 }), type: kind, icon: enumOf(CATEGORY_ICON_NAMES, 'Default Receipt'), color },
    ['name', 'type'],
  ),
  CategoryUpdate: obj({ name: str(), type: { ...kind, description: 'Locked once transactions or scheduled payments use it' }, icon: enumOf(CATEGORY_ICON_NAMES), color }),

  Budget: obj({
    id: str(),
    categoryId: str(),
    amount: num('Limit per period'),
    currency,
    period: enumOf(['week', 'month']),
    alertThreshold: num('Percent'),
    createdAt: dt(),
    updatedAt: dt(),
  }),
  BudgetCreate: obj(
    { categoryId: str('An expense category without a budget'), amount: money, currency: { ...currency, description: 'Default: your base currency' }, period: enumOf(['week', 'month'], 'Default month'), alertThreshold: num(undefined, { minimum: 1, maximum: 100 }) },
    ['categoryId', 'amount'],
  ),
  BudgetUpdate: obj({ categoryId: str(), amount: money, currency, period: enumOf(['week', 'month']), alertThreshold: num(undefined, { minimum: 1, maximum: 100 }) }),

  Scheduled: obj({
    id: str(),
    accountId: str(),
    type: kind,
    amount: num(),
    currency,
    description: str(),
    categoryId: str(),
    tags,
    nextDate: dt(),
    recurrence: enumOf(['once', 'weekly', 'monthly', 'yearly', 'daily'], '`daily`: old records only'),
    endDate: dt(),
    isActive: bool(),
    createdAt: dt(),
    updatedAt: dt(),
  }),
  ScheduledCreate: obj(
    {
      accountId: str(),
      type: kind,
      amount: money,
      description: str(),
      categoryId: str(),
      nextDate: dateIn,
      recurrence: enumOf(['once', 'weekly', 'monthly', 'yearly']),
      endDate: dateIn,
      tags,
    },
    ['accountId', 'type', 'amount', 'description', 'categoryId', 'nextDate', 'recurrence'],
  ),
  ScheduledUpdate: obj({
    accountId: str(),
    type: kind,
    amount: money,
    description: str(),
    categoryId: str(),
    nextDate: dateIn,
    recurrence: enumOf(['once', 'weekly', 'monthly', 'yearly']),
    endDate: nullable({ ...dateIn, description: 'null removes the end date' }),
    tags,
    isActive: bool('false pauses it'),
  }),

  Wishlist: obj({ id: str(), name: str(), description: str(), icon: str(), color: str(), createdAt: dt(), updatedAt: dt() }),
  WishlistCreate: obj({ name: str(), description: str(), icon: str(), color }, ['name']),
  WishlistUpdate: obj({ name: str(), description: str(), icon: str(), color }),
  Wish: obj({
    id: str(),
    wishlistId: str(),
    name: str(),
    amount: num(),
    currency,
    status: enumOf(['wish', 'confirmed', 'bought']),
    url: str(),
    boughtAt: dt(),
    createdAt: dt(),
    updatedAt: dt(),
  }),
  WishCreate: obj(
    { name: str(), amount: money, currency, status: enumOf(['wish', 'confirmed', 'bought'], 'Default wish'), url: str('http(s) link'), boughtAt: dateIn },
    ['name', 'amount', 'currency'],
  ),
  WishUpdate: obj({
    name: str(),
    amount: money,
    currency,
    status: enumOf(['wish', 'confirmed', 'bought']),
    url: str('Empty string removes the link'),
    boughtAt: dateIn,
    wishlistId: str('Moves it to another of your lists'),
  }),

  Analytics: obj({
    currency,
    timeZone: str('The zone the period is counted in'),
    at: dt('The moment the numbers are for'),
    rates: obj({ source: enumOf(['live', 'fallback']) }),
    period: obj({ unit: enumOf(['week', 'month', 'quarter', 'year', 'custom']), from: dt(), to: dt('Exclusive'), firstDay: str('Local day'), lastDay: str('Local day, inclusive'), current: bool('The period is running now') }),
    spent: num('Spent in the period up to now'),
    income: num(),
    net: num(),
    savedPercent: nullable(num('Net / income, %; null without income')),
    previous: obj({ from: dt(), to: dt('Cut at the same point while the period runs'), firstDay: str(), lastDay: str(), spent: num(), income: num(), net: num() }),
    categories: obj({
      expense: arr(obj({ categoryId: str(), name: str(), amount: num(), previous: num(), sharePercent: num(), count: num() })),
      income: arr(obj({ categoryId: str(), name: str(), amount: num(), previous: num(), sharePercent: num(), count: num() })),
    }),
  }),

  Summary: obj({
    currency,
    at: dt('The moment the numbers are for'),
    rates: obj({ source: enumOf(['live', 'fallback']) }),
    available: num('Money free to spend, as on Home: cash and card accounts (not savings) minus scheduled payments and future-dated expenses of the next 30 days and confirmed wishes'),
    total: num('All active accounts'),
    availableParts: obj({
      cashAndCards: num('Active accounts that are not savings'),
      savings: num('Active savings accounts'),
      scheduledNext30Days: num('Scheduled payments and future-dated expenses on cash and card accounts in the next 30 days'),
      confirmedWishes: num('Confirmed wishlist items'),
    }),
    accounts: arr(obj({ id: str(), name: str(), currency, balance: num('In the account currency'), balanceInCurrency: num(), available: bool('Not a savings account') })),
    period: obj({ from: dt(), to: dt(), income: num(), spent: num(), net: num() }),
    budgets: arr(
      obj({
        id: str(),
        categoryId: str(),
        category: nullable(str()),
        period: enumOf(['week', 'month']),
        currency,
        limit: num(),
        spent: num(),
        left: num(),
        status: enumOf(['ok', 'near', 'ahead', 'over']),
        from: dt(),
        to: dt(),
      }),
    ),
    runway: obj({
      months: nullable(num('Months `money` lasts at the spend of the last 3 full months; null: no spend')),
      monthlySpend: num(),
      runsOut: nullable(dt()),
      money: num('Cash and cards minus confirmed wishes (scheduled payments are already in the spend)'),
      withBudgets: obj({ months: nullable(num()), monthlySpend: num(), runsOut: nullable(dt()) }),
    }),
  }),
  BankNotificationCreate: obj(
    {
      source: str('App that showed the notification, as the Shortcut sends it: Privat24, monobank, Bybit (others are kept and ignored)', { minLength: 1, maxLength: 60 }),
      title: str('Notification title', { maxLength: 500 }),
      text: str('Notification text', { maxLength: 4000 }),
      raw: str('The whole notification, used when title and text are empty', { maxLength: 4500 }),
      receivedAt: dateIn,
    },
    ['source'],
  ),
  BankNotificationReceived: obj(
    {
      id: str(),
      status: enumOf(['added', 'pending', 'ignored'], 'added: a transaction; pending: waits for an account (no rule yet); ignored: not a transaction'),
      reason: enumOf(['no_rule', 'no_category', 'declined', 'not_a_transaction', 'unknown_source']),
      transactionId: str(),
      duplicate: bool('The same notification came before: nothing new was written (status 200)'),
    },
    ['id', 'status', 'duplicate'],
  ),
  BankNotification: obj({
    id: str(),
    app: str('As the Shortcut sent it'),
    source: nullable(enumOf(['privat24', 'monobank', 'bybit'])),
    sourceName: str(),
    title: str(),
    text: str(),
    receivedAt: dt(),
    status: enumOf(['added', 'pending', 'ignored']),
    reason: enumOf(['no_rule', 'no_category', 'declined', 'not_a_transaction', 'unknown_source']),
    transactionId: str(),
    parsed: obj({
      type: kind,
      amount: num('In `currency`'),
      currency,
      description: str('Merchant or operation'),
      bankCategory: nullable(str()),
      card: nullable(str('Card mask as the bank writes it, `4*27`')),
      date: dt(),
      balance: nullable(num('Card balance after the operation, as the bank wrote it')),
    }),
  }),
  BankRule: obj({
    id: str(),
    source: enumOf(['privat24', 'monobank', 'bybit']),
    sourceName: str(),
    card: nullable(str('null: every card of the source without a rule of its own')),
    accountId: str(),
    added: num('Waiting notifications this rule added now (create / change only)'),
    createdAt: dt(),
    updatedAt: dt(),
  }),
  BankRuleCreate: obj({ source: enumOf(['privat24', 'monobank', 'bybit']), card: nullable(str(undefined, { maxLength: 20 })), accountId: str() }, ['source', 'accountId']),
  BankRuleUpdate: obj({ accountId: str() }, ['accountId']),
  BankPickAccount: obj({ accountId: str() }, ['accountId']),
  BankPickResult: obj({ notification: ref('BankNotification'), rule: ref('BankRule'), added: num('Waiting notifications of this card added, this one included') }),
  Me: obj({ uid: str(), kind: enumOf(['firebase', 'token']), scope: enumOf(['read', 'write']) }),
};

const listOf = (item: string) => obj({ data: arr(ref(item)), nextCursor: nullable(str('Pass as `cursor` for the next page')) }, ['data', 'nextCursor']);

const errors = (...codes: number[]) =>
  Object.fromEntries(
    codes.map((code) => [
      String(code),
      {
        description:
          {
            400: 'Invalid input',
            401: 'Missing, unknown, revoked or expired token',
            403: 'Read-only token used for a change',
            404: 'Not found (or not yours)',
            409: 'Conflicts with the app’s rules (see `error`)',
            429: 'Too many requests (see Retry-After)',
          }[code] ?? 'Error',
        content: { 'application/json': { schema: ref('Error') } },
      },
    ]),
  );

const json = (schema: Schema, description = 'OK') => ({ description, content: { 'application/json': { schema } } });
const body = (name: string) => ({ required: true, content: { 'application/json': { schema: ref(name) } } });
const idParam = (name = 'id', description?: string) => ({ name, in: 'path', required: true, schema: str(), ...(description ? { description } : {}) });
const queryParam = (name: string, schema: Schema, description?: string) => ({ name, in: 'query', required: false, schema, ...(description ? { description } : {}) });
const paging = [queryParam('limit', { type: 'integer', minimum: 1, maximum: 200, default: 50 }), queryParam('cursor', str(), '`nextCursor` of the previous page')];

/** list / get / create / update / delete of one resource. */
function crud(
  path: string,
  tag: string,
  item: string,
  opts: { listParams?: unknown[]; listNote?: string; deleteNote?: string; deleteParams?: unknown[]; pathParams?: unknown[]; idName?: string } = {},
) {
  const pp = opts.pathParams ?? [];
  const id = opts.idName ?? 'id';
  const common = { tags: [tag] };
  return {
    [path]: {
      get: { ...common, operationId: `list${tag}`, summary: `List ${tag.toLowerCase()}`, description: opts.listNote, parameters: [...pp, ...(opts.listParams ?? [])], responses: { 200: json(listOf(item)), ...errors(400, 401, 429) } },
      post: { ...common, operationId: `create${item}`, summary: `Create`, parameters: pp, requestBody: body(`${item}Create`), responses: { 201: json(ref(item), 'Created'), ...errors(400, 401, 403, 404, 409, 429) } },
    },
    [`${path}/{${id}}`]: {
      get: { ...common, operationId: `get${item}`, summary: 'Get one', parameters: [...pp, idParam(id)], responses: { 200: json(ref(item)), ...errors(401, 404, 429) } },
      patch: { ...common, operationId: `update${item}`, summary: 'Change fields', parameters: [...pp, idParam(id)], requestBody: body(`${item}Update`), responses: { 200: json(ref(item)), ...errors(400, 401, 403, 404, 409, 429) } },
      delete: {
        ...common,
        operationId: `delete${item}`,
        summary: 'Delete',
        description: opts.deleteNote,
        parameters: [...pp, idParam(id), ...(opts.deleteParams ?? [])],
        responses: { 204: { description: 'Deleted' }, ...errors(400, 401, 403, 404, 409, 429) },
      },
    },
  };
}

export function openApiSpec(serverUrl: string) {
  return {
    openapi: '3.1.0',
    info: {
      title: 'Tinex API',
      version: '1',
      description: [
        'Your Tinex data: accounts, transactions, transfers, categories, budgets, scheduled payments, wishlists, and the numbers Home shows.',
        '',
        '**Auth**: `Authorization: Bearer <token>` — a personal API token from Settings → API tokens (`tnx_…`, read only or read & write).',
        '**Money**: amounts are positive; `type` says income or expense. Money is in the account’s currency; summary numbers in your base currency.',
        '**Dates**: ISO 8601. A date without a time means 00:00 UTC.',
        '**Lists** answer `{ data, nextCursor }`. Transactions and transfers come in pages, newest first; follow `nextCursor` until it is null (a page may hold fewer than `limit`).',
        '**Errors** answer `{ error, message, details? }`. Changes follow the app’s rules: a transaction moves its account’s balance, a transfer is a pair, deleting an account deletes its history.',
        '**Limits**: 120 requests a minute per token.',
        '',
        '## Connect Claude',
        `Tinex is also an MCP server at \`${serverUrl}/mcp\`: Claude reads your balances, transactions, analytics, budgets, scheduled payments and wishlists, and can add or change transactions, transfers, budgets and wishes. Deleting always takes two steps: Claude shows what it would delete and asks you first.`,
        '',
        '**Claude (claude.ai, desktop and mobile apps)**: open [claude.ai/customize/connectors](https://claude.ai/customize/connectors), choose **Add custom connector**, name it Tinex and paste the address above. Claude sends you to Tinex: sign in, pick **Read & write** or **Read only** and press **Allow**. Disconnect any time in Tinex: Settings → Connected apps. On a Team or Enterprise plan an Owner adds the connector for the organization.',
        '',
        '**Claude Code**: create an API token in Settings → API tokens, then run',
        '',
        '```',
        `claude mcp add --transport http tinex ${serverUrl}/mcp --header "Authorization: Bearer tnx_…"`,
        '```',
        '',
        'Check it with `/mcp` in Claude Code. A read-only token gives Claude only the reading tools.',
        '',
        '## Add transactions from bank notifications',
        'Tinex adds a transaction when Privat24, monobank or Bybit Card shows a payment notification on your iPhone (iOS 27 or later).',
        '',
        '1. Create a **Read & write** token in Settings → API tokens.',
        '2. In Shortcuts → Automation → **New automation** → **Notification**, choose the bank apps and **Run Immediately**.',
        `3. Add the action **Get Contents of URL**: \`${serverUrl}/v1/bank-notifications\`, method **POST**, header \`Authorization\` = \`Bearer tnx_…\`, request body **JSON** with \`source\` = App, \`title\` = Notification title, \`text\` = Notification body.`,
        '4. The first notification of each card waits in Tinex until you pick its account; the next ones go there at once.',
        '',
        'Notifications are not sent while the bank app is open, and an iPhone with previews off sends only «New message».',
      ].join('\n'),
    },
    servers: [{ url: serverUrl }],
    security: [{ bearer: [] }],
    tags: ['Summary', 'Accounts', 'Transactions', 'Transfers', 'Categories', 'Budgets', 'Scheduled', 'Wishlists', 'Wishes', 'Bank notifications'].map((name) => ({ name })),
    paths: {
      '/v1/me': { get: { tags: ['Summary'], operationId: 'me', summary: 'Who the token belongs to', responses: { 200: json(ref('Me')), ...errors(401, 429) } } },
      '/v1/summary': {
        get: {
          tags: ['Summary'],
          operationId: 'summary',
          summary: 'The numbers on Home',
          description: 'Available and Total, account balances now, income and spending of the period (this month by default, server time zone UTC), budgets, Runway — computed as Home computes them.',
          parameters: [queryParam('from', str(), 'Period start (with `to`)'), queryParam('to', str(), 'Period end, exclusive: `to=2027-01-01` for all of December 2026'), queryParam('currency', currency, 'Default: your base currency')],
          responses: { 200: json(ref('Summary')), ...errors(400, 401, 429) },
        },
      },
      '/v1/analytics': {
        get: {
          tags: ['Summary'],
          operationId: 'analytics',
          summary: 'The numbers of Analytics',
          description: 'Spent, income and net of a period up to now, the previous period cut at the same point, spending and income by category — computed as the Analytics screen computes them. Periods are counted in `timeZone` (default Europe/Kyiv), as the app counts them on your device.',
          parameters: [
            queryParam('period', enumOf(['week', 'month', 'quarter', 'year', 'custom']), 'Default month'),
            queryParam('offset', num(undefined, { maximum: 0 }), 'Periods back: -1 is the previous one'),
            queryParam('from', str(), 'With period=custom: first day, `2026-12-01`'),
            queryParam('to', str(), 'With period=custom: last day, inclusive'),
            queryParam('timeZone', str(), 'IANA zone, default Europe/Kyiv'),
            queryParam('currency', currency, 'Default: your base currency'),
          ],
          responses: { 200: json(ref('Analytics')), ...errors(400, 401, 429) },
        },
      },
      ...crud('/v1/accounts', 'Accounts', 'Account', { deleteNote: 'Deletes the account with all its history, as the app does: its transactions, the other side of its transfers (that account gets the money back) and its scheduled payments. To keep the history, archive it instead (`PATCH {"archived": true}`).' }),
      ...crud('/v1/transactions', 'Transactions', 'Transaction', {
        listNote: 'Income and expenses, newest first. Transfer sides are left out (see /v1/transfers).',
        listParams: [...paging, queryParam('accountId', str()), queryParam('categoryId', str(), 'Not together with accountId'), queryParam('from', str(), 'Date from (inclusive)'), queryParam('to', str(), 'Date to (exclusive)')],
        deleteNote: 'Also removes its statement-import record, so the row can be imported again. A transfer side answers 409 transfer_leg.',
      }),
      ...crud('/v1/transfers', 'Transfers', 'Transfer', { listParams: paging, deleteNote: 'Deletes both sides.' }),
      ...crud('/v1/categories', 'Categories', 'Category', {
        deleteNote: 'A category in use answers 409 category_in_use; pass `mergeInto` to move its transactions, scheduled payments, wishes and budget to another category first.',
        deleteParams: [queryParam('mergeInto', str(), 'Category of the same kind to move everything to')],
      }),
      ...crud('/v1/budgets', 'Budgets', 'Budget', { deleteNote: 'Switches the budget off, as the app does.' }),
      ...crud('/v1/scheduled', 'Scheduled', 'Scheduled'),
      ...crud('/v1/wishlists', 'Wishlists', 'Wishlist', { deleteNote: 'Deletes its wishes too.' }),
      ...crud('/v1/wishlists/{id}/items', 'Wishes', 'Wish', { pathParams: [idParam('id', 'Wishlist id')], idName: 'itemId' }),
      '/v1/bank-notifications': {
        post: {
          tags: ['Bank notifications'],
          operationId: 'receiveBankNotification',
          summary: 'Send a bank notification',
          description:
            'For the iPhone Shortcut. A transaction notification (Privat24, monobank, Bybit Card) is added at once to the account of its rule, marked with `notificationId`; without a rule it waits (`pending`). The same notification twice adds one transaction. Everything else is kept as `ignored`.',
          requestBody: body('BankNotificationCreate'),
          responses: { 201: json(ref('BankNotificationReceived'), 'Stored'), 200: json(ref('BankNotificationReceived'), 'Came before'), ...errors(400, 401, 403, 429) },
        },
        get: { tags: ['Bank notifications'], operationId: 'listPendingBankNotifications', summary: 'Notifications waiting for an account', description: 'Newest first.', responses: { 200: json(listOf('BankNotification')), ...errors(401, 429) } },
      },
      '/v1/bank-notifications/rules': {
        get: { tags: ['Bank notifications'], operationId: 'listBankRules', summary: 'Account rules', responses: { 200: json(listOf('BankRule')), ...errors(401, 429) } },
        post: {
          tags: ['Bank notifications'],
          operationId: 'createBankRule',
          summary: 'Set the account of a card or a source',
          description: 'Replaces the rule of the same source and card, and adds the notifications waiting for it.',
          requestBody: body('BankRuleCreate'),
          responses: { 201: json(ref('BankRule'), 'Saved'), ...errors(400, 401, 403, 429) },
        },
      },
      '/v1/bank-notifications/rules/{id}': {
        patch: { tags: ['Bank notifications'], operationId: 'updateBankRule', summary: 'Move a rule to another account', description: 'New notifications and the ones waiting for it go there; transactions added before stay where they are.', parameters: [idParam()], requestBody: body('BankRuleUpdate'), responses: { 200: json(ref('BankRule')), ...errors(400, 401, 403, 404, 429) } },
        delete: { tags: ['Bank notifications'], operationId: 'deleteBankRule', summary: 'Delete a rule', description: 'Its notifications wait for an account again. Transactions added before stay.', parameters: [idParam()], responses: { 204: { description: 'Deleted' }, ...errors(401, 403, 404, 429) } },
      },
      '/v1/bank-notifications/{id}': {
        get: { tags: ['Bank notifications'], operationId: 'getBankNotification', summary: 'Get one', parameters: [idParam()], responses: { 200: json(ref('BankNotification')), ...errors(401, 404, 429) } },
      },
      '/v1/bank-notifications/{id}/account': {
        post: {
          tags: ['Bank notifications'],
          operationId: 'pickBankNotificationAccount',
          summary: 'Pick the account of a waiting notification',
          description: 'Saves the rule of its source and card and adds every notification waiting for it.',
          parameters: [idParam()],
          requestBody: body('BankPickAccount'),
          responses: { 200: json(ref('BankPickResult')), ...errors(400, 401, 403, 404, 429) },
        },
      },
    },
    components: {
      securitySchemes: { bearer: { type: 'http', scheme: 'bearer', description: 'Personal API token (`tnx_…`) from Settings → API tokens' } },
      schemas,
    },
  };
}

/** /docs: Swagger UI from a CDN over /openapi.json. «Authorize» keeps the token in this tab only. */
export const DOCS_HTML = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>Tinex API</title>
<link rel="icon" href="data:," />
<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/swagger-ui-dist@5.17.14/swagger-ui.css" integrity="sha384-wxLW6kwyHktdDGr6Pv1zgm/VGJh99lfUbzSn6HNHBENZlCN7W602k9VkGdxuFvPn" crossorigin="anonymous" />
<style>body{margin:0;background:#fff}</style>
</head>
<body>
<div id="swagger-ui"></div>
<script src="https://cdn.jsdelivr.net/npm/swagger-ui-dist@5.17.14/swagger-ui-bundle.js" integrity="sha384-wmyclcVGX/WhUkdkATwhaK1X1JtiNrr2EoYJ+diV3vj4v6OC5yCeSu+yW13SYJep" crossorigin="anonymous"></script>
<script>
window.onload = () => {
  window.ui = SwaggerUIBundle({ url: '/openapi.json', dom_id: '#swagger-ui', deepLinking: true, tryItOutEnabled: true, displayRequestDuration: true });
};
</script>
</body>
</html>`;
