import { z } from 'zod';
import { ACCOUNT_TYPES, CURRENCIES, type AccountType, type Currency } from '@/core/models';
import { CATEGORY_ICON_NAMES } from '@/lib/category-icons';

/**
 * Input of the public API, checked with zod (400 with field problems otherwise). Unknown fields are refused
 * (`strict`), so a typo is an error, not a silent no-op. Output shapes are in map.ts; both are in openapi.ts.
 */

const round2 = (n: number) => Math.round(n * 100) / 100;
const MAX_MONEY = 1e12;

export const currency = z.enum(CURRENCIES.map((c) => c.value) as [Currency, ...Currency[]]);
const accountType = z.enum(ACCOUNT_TYPES.map((t) => t.value) as [AccountType, ...AccountType[]]);
const id = z.string().min(1).max(128);
const text = (max: number) => z.string().trim().max(max);
const name = (max: number) => z.string().trim().min(1).max(max);
const color = z.string().regex(/^#[0-9a-fA-F]{6}$/, 'a colour like #3b82f6');

/** Money above zero, rounded to cents. */
const amount = z.number().finite().positive().max(MAX_MONEY).transform(round2);
/** Money of any sign (an account balance), rounded to cents. */
const signedMoney = z.number().finite().min(-MAX_MONEY).max(MAX_MONEY).transform(round2);

/** ISO 8601 date-time (`2026-12-06T14:30:00+02:00`) or a date (`2026-12-06`, 00:00 UTC). */
export const dateTime = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}([T ]\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?)?$/, 'an ISO 8601 date or date-time')
  .transform((s) => new Date(s))
  .refine((d) => !Number.isNaN(d.getTime()) && d.getUTCFullYear() >= 1970 && d.getUTCFullYear() <= 2200, 'a real date between 1970 and 2200');

const atLeastOne = <T extends z.ZodRawShape>(o: z.ZodObject<T, 'strict'>) =>
  o.refine((v) => Object.values(v).some((x) => x !== undefined), 'Send at least one field to change');

/* ---------- accounts ---------- */

export const accountCreate = z
  .object({
    name: name(60),
    type: accountType,
    currency,
    balance: signedMoney.default(0),
    color: color.optional(),
    icon: text(40).optional(),
    isDefault: z.boolean().optional(),
    isSaving: z.boolean().optional(),
    archived: z.boolean().optional(),
    notes: text(500).optional(),
  })
  .strict();

export const accountUpdate = atLeastOne(
  z
    .object({
      name: name(60).optional(),
      type: accountType.optional(),
      currency: currency.optional(),
      balance: signedMoney.optional(),
      color: color.optional(),
      icon: text(40).optional(),
      isDefault: z.boolean().optional(),
      isSaving: z.boolean().optional(),
      archived: z.boolean().optional(),
      notes: text(500).optional(),
    })
    .strict(),
);

/* ---------- transactions ---------- */

const txKind = z.enum(['income', 'expense']);
const tags = z.array(text(40)).max(20);

export const transactionCreate = z
  .object({
    accountId: id,
    type: txKind,
    amount,
    categoryId: id,
    description: text(200).default(''),
    date: dateTime.optional(),
    tags: tags.optional(),
    merchantName: text(200).optional(),
    notes: text(1000).optional(),
    excludeFromAnalytics: z.boolean().optional(),
  })
  .strict();

export const transactionUpdate = atLeastOne(
  z
    .object({
      accountId: id.optional(),
      type: txKind.optional(),
      amount: amount.optional(),
      categoryId: id.optional(),
      description: text(200).optional(),
      date: dateTime.optional(),
      tags: tags.optional(),
      merchantName: text(200).optional(),
      notes: text(1000).optional(),
      excludeFromAnalytics: z.boolean().optional(),
    })
    .strict(),
);

const limit = (max: number, dflt: number) => z.coerce.number().int().min(1).max(max).default(dflt);

export const transactionList = z
  .object({
    limit: limit(200, 50),
    cursor: z.string().max(200).optional(),
    accountId: id.optional(),
    categoryId: id.optional(),
    from: dateTime.optional(),
    to: dateTime.optional(),
  })
  .strict()
  .refine((q) => !(q.accountId && q.categoryId), 'Filter by accountId or categoryId, not both');

/* ---------- transfers ---------- */

export const transferCreate = z
  .object({
    fromAccountId: id,
    toAccountId: id,
    amountFrom: amount,
    /** Received amount; the market conversion of `amountFrom` when left out. */
    amountTo: amount.optional(),
    fee: z.number().finite().min(0).max(MAX_MONEY).transform(round2).optional(),
    date: dateTime.optional(),
    notes: text(1000).optional(),
  })
  .strict()
  .refine((t) => t.fromAccountId !== t.toAccountId, 'Pick two different accounts');

export const transferUpdate = atLeastOne(
  z
    .object({
      fromAccountId: id.optional(),
      toAccountId: id.optional(),
      amountFrom: amount.optional(),
      amountTo: amount.optional(),
      /** null removes the fee. */
      fee: z.number().finite().min(0).max(MAX_MONEY).transform(round2).nullable().optional(),
      date: dateTime.optional(),
    })
    .strict(),
);

export const transferList = z.object({ limit: limit(200, 50), cursor: z.string().max(200).optional() }).strict();

/* ---------- categories ---------- */

const categoryIcon = z.enum(CATEGORY_ICON_NAMES as unknown as [string, ...string[]], { message: 'one of the category icons listed in /docs (e.g. ShoppingCart)' });

export const categoryCreate = z
  .object({
    name: name(40),
    type: txKind,
    icon: categoryIcon.default('Receipt'),
    color: color.default('#6b7280'),
  })
  .strict();

export const categoryUpdate = atLeastOne(
  z
    .object({
      name: name(40).optional(),
      type: txKind.optional(),
      icon: categoryIcon.optional(),
      color: color.optional(),
    })
    .strict(),
);

export const categoryDelete = z.object({ mergeInto: id.optional() }).strict();

/* ---------- budgets ---------- */

const budgetPeriod = z.enum(['week', 'month']);

export const budgetCreate = z
  .object({
    categoryId: id,
    amount,
    currency: currency.optional(),
    period: budgetPeriod.default('month'),
    alertThreshold: z.number().int().min(1).max(100).optional(),
  })
  .strict();

export const budgetUpdate = atLeastOne(
  z
    .object({
      categoryId: id.optional(),
      amount: amount.optional(),
      currency: currency.optional(),
      period: budgetPeriod.optional(),
      alertThreshold: z.number().int().min(1).max(100).optional(),
    })
    .strict(),
);

/* ---------- scheduled payments ---------- */

const recurrence = z.enum(['once', 'weekly', 'monthly', 'yearly']);

export const scheduledCreate = z
  .object({
    accountId: id,
    type: txKind,
    amount,
    description: name(200),
    categoryId: id,
    nextDate: dateTime,
    recurrence,
    endDate: dateTime.optional(),
    tags: tags.optional(),
  })
  .strict();

export const scheduledUpdate = atLeastOne(
  z
    .object({
      accountId: id.optional(),
      type: txKind.optional(),
      amount: amount.optional(),
      description: name(200).optional(),
      categoryId: id.optional(),
      nextDate: dateTime.optional(),
      recurrence: recurrence.optional(),
      /** null removes the end date. */
      endDate: dateTime.nullable().optional(),
      tags: tags.optional(),
      isActive: z.boolean().optional(),
    })
    .strict(),
);

/* ---------- wishlists ---------- */

const shopUrl = z.string().trim().max(2000).regex(/^https?:\/\/\S+\.\S+/, 'an http(s) link');

export const wishlistCreate = z
  .object({ name: name(60), description: text(500).optional(), icon: text(40).optional(), color: color.optional() })
  .strict();

export const wishlistUpdate = atLeastOne(
  z
    .object({ name: name(60).optional(), description: text(500).optional(), icon: text(40).optional(), color: color.optional() })
    .strict(),
);

const wishStatus = z.enum(['wish', 'confirmed', 'bought']);

export const wishCreate = z
  .object({
    name: name(200),
    amount,
    currency,
    status: wishStatus.default('wish'),
    url: shopUrl.optional(),
    boughtAt: dateTime.optional(),
  })
  .strict();

export const wishUpdate = atLeastOne(
  z
    .object({
      name: name(200).optional(),
      amount: amount.optional(),
      currency: currency.optional(),
      status: wishStatus.optional(),
      /** Empty string removes the link. */
      url: z.union([shopUrl, z.literal('')]).optional(),
      boughtAt: dateTime.optional(),
      /** Moves the wish to another of your lists. */
      wishlistId: id.optional(),
    })
    .strict(),
);

/* ---------- summary ---------- */

export const summaryQuery = z
  .object({
    /** Period of the totals: this month (default) or an explicit range. */
    from: dateTime.optional(),
    to: dateTime.optional(),
    currency: currency.optional(),
  })
  .strict()
  .refine((q) => !!q.from === !!q.to, 'Send both from and to, or neither')
  .refine((q) => !q.from || !q.to || q.from < q.to, 'from must be before to');

/* ---------- analytics ---------- */

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'a day like 2026-12-06');

export const analyticsQuery = z
  .object({
    /** This week / month / quarter / year (default month), or a From–To range of days. */
    period: z.enum(['week', 'month', 'quarter', 'year', 'custom']).default('month'),
    /** Periods back from the chosen one: -1 is the previous month. */
    offset: z.coerce.number().int().min(-240).max(0).default(0),
    from: day.optional(),
    to: day.optional(),
    /** IANA zone the periods are counted in (default Europe/Kyiv). */
    timeZone: z.string().max(64).optional(),
    currency: currency.optional(),
  })
  .strict()
  .refine((q) => q.period !== 'custom' || (!!q.from && !!q.to), 'period=custom needs from and to')
  .refine((q) => q.period === 'custom' || (!q.from && !q.to), 'from and to go with period=custom');
