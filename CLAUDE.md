# CLAUDE.md

Automatically use context7 for code generation and library documentation.

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

TineX is a personal finance management application built with Next.js 15 (App Router), React 19, TypeScript, Firebase, Tailwind CSS 4 and Recharts 3; UI kit is coss ui on `@base-ui/react` (`components/ui`). It provides transaction tracking, budget management, analytics, and bank statement import capabilities with a dark/light, mobile-first UI.

**Branches**: v2 is released (2.0.0); work branches start from and PRs target `main` (production). The `v2` branch is frozen. Data changes may only add fields (no removals or renames): old backups and cached data must keep loading.

**Prototype**: the approved v2 prototype left the repo at tag `prototype-v2-final`; a copy lives in `../tinex-prototype-v2/` (run `npm install` there; the epic `visual` stage starts it on :3100). The emulator seed keeps a frozen copy of its mock data in `scripts/seed-emulator/mock/`.

## Development Commands

```bash
npm run dev       # Start development server on http://localhost:3000
npm run build     # Build for production
npm run lint      # Run ESLint
npm run type-check
```

**Important**: Always run `npm run build` before considering work complete. The build must succeed without errors.

## Architecture Overview

### Core Design Patterns

1. **Repository Pattern + data hooks**: All Firestore data access goes through repository classes in `core/repositories/`, and screens reach them only through the TanStack Query hooks in `hooks/data/` (`useAccountsQuery`, `useCreateTransfer`, `useFinanceData`, …). ESLint fails on `@/core/repositories/*` imports in `app/`, `components/`, `lib/` (legacy screens listed in `LEGACY_REPOSITORY_IMPORTS` only warn until their port). Every mutation declares the query keys it invalidates in `hooks/data/invalidation.ts` (`INVALIDATES`); keys live in `app/_providers/queryKeys.ts`. Single transaction / transfer writes patch the cached transactions list instead (`PATCHES_TRANSACTIONS`, `hooks/data/tx-cache.ts`): a full read costs one Firestore read per transaction. Changes from other devices reach the transactions list through a cheap check (`hooks/data/use-transactions-sync.ts`, `tx-sync.ts`: `count()` + `updatedAt > cursor`, ≈2 reads): every write to a transaction must set `updatedAt`. Queries are fresh for 5 min (transactions 12 h, accounts 1 min); never set `staleTime: 0` on a collection query. The persisted cache is dropped when `CACHE_BUSTER` changes (`app/_providers/queryClient.ts`: app version + `DATA_SCHEMA_VERSION`) — bump the schema version when cached shapes change.

2. **Repository Method Signature**: Transaction creation follows a specific pattern:
   ```typescript
   // CORRECT: TransactionRepository.create takes 3 separate arguments
   transactionRepository.create(userId, createInput, currency);
   ```

3. **Model Layer**: All data models are in `core/models/` and exported through `core/models/index.ts`. Always import models from the index file.

4. **Firebase Integration**: All Firebase configuration is in `lib/firebase.ts`. Use the exported `auth`, `db`, and `storage` instances.

### Directory Structure

```
app/            # Next.js App Router pages (dashboard, transactions, accounts, analytics, import, settings, api)
core/           # models/, repositories/, services/
modules/        # Feature-specific components and business logic (transactions, accounts, analytics, parsers, ...)
shared/         # components/ui/, services/, utils/, config/
```

### Modular Architecture Principles

**IMPORTANT**: Always prefer modular architecture. Create reusable modules instead of implementing logic directly in pages.

**When to create a module:** business logic that could be reused, complex feature UI, related grouped functionality, or code that should be testable in isolation.

**Module structure:**
```
modules/feature-name/
  index.ts              # Public API exports
  FeatureComponent.tsx
  featureLogic.ts
  types.ts              # (if needed)
```

### Key Implementation Details

#### 1. Transaction Time Handling

Transactions store BOTH date AND time. Forms have separate date and time inputs that are combined on submission: `new Date(\`${dateStr}T${timeStr}\`)`.

#### 2. PWA Support

The app is a Progressive Web App with service worker (`public/sw.js`) and manifest (`public/manifest.json`).

**PWA Icon Requirements**: Chrome requires separate icon entries for `"purpose": "any"` and `"purpose": "maskable"` — do NOT combine them.

**Service Worker**: Only cache truly static assets (manifest.json, icons). Don't try to cache Next.js dynamic routes in the install event.

#### 3. Finance core (`modules/finance`)

All money calculations (balances, feed, period totals, category period stats, runway, transfer losses, scheduled, budgets, wishlists) are pure functions over `FinanceData`, built once with `buildFinanceData({ accounts, transactions, categories, budgets, scheduled, rates, baseCurrency })`. Screens never sum money themselves. Rules: Total = all active accounts; Available (Home, `/v1/summary`) = money free to spend = active non-saving accounts − scheduled payments and future-dated expenses of the next 30 days on them − confirmed wishes (`availableBalance`, TNX-136); Runway spends non-saving accounts − confirmed wishes (scheduled payments are already in the spend); scheduled payments never change an account balance; a transfer is a Transfer Out / Transfer In pair (`pairId`), its fee leaves the source account, its loss counts only against the `marketRate` saved on Transfer Out.

#### 4. Currency Conversion

- Uses `shared/services/currencyService.ts` for all currency operations; `convertWith(rates, …)` converts synchronously with a rates table
- Exchange rates cached for 1 hour; calls `/api/currency` (keeps API key server-side)
- Has fallback rates if API fails; all conversions go through USD

#### 5. Bank Statement Import System

**Two Parser Systems** (historical reasons):

1. **Legacy PDF Parser** (`shared/services/trusteeParser.ts`):
   - Server-side only (uses `pdf-parse` CommonJS module), API route at `/api/parse-pdf`
   - Specific to Trustee bank format; creates hash for duplicate detection

2. **Modular Parser System** (`modules/parsers/`):
   - Registry pattern; supports CSV (PapaParse), XLSX, PDF
   - See `modules/parsers/core/ParserInterface.ts` for interface

**Recommended for new parsers**: Use the modular system in `modules/parsers/`.

**v2 Import Flow** (`app/import/page.tsx`, `modules/import`, TNX-96): Monobank CSV and PrivatBank PDF only (Trustee PDF and HomeBank QIF are unlinked; their parsers stay).
1. User drops a file; the bank is found from the content (`sniffStatement`; PDFs via `/api/detect-bank`), the account is guessed
2. Monobank CSV is parsed in the browser, a PrivatBank PDF on `/api/parse-pdf` (dates come back as ISO strings)
3. Review: rows whose hash is already in `importedTransactions` show as «Already imported», switched off; rows that match a transaction added from a bank notification in the chosen account (same kind and amount, ±5 min; a day-only row: same day, one match) show as «Already added from notifications», switched off (`matchNotifications`, TNX-133); categories come from history
4. Import (`useImportStatement`): one `importBatches` document, transactions with `importId`, hashes in `importedTransactions`, the account balance — in batched writes. Undo (`useUndoImport`) removes all of it and restores the balance

**Duplicate Prevention**:
- `ImportedTransactionRepository.getImportedHashes()` returns Set of hashes
- Check `existingHashes.has(parsed.hash)` before importing; store hash after successful import
- **IMPORTANT**: `TransactionRepository.delete()` automatically deletes the associated `importedTransactions` record to prevent false duplicate detection

#### 6. Analytics Charts

- Uses Recharts library (`AreaChart`, `Line`, `XAxis`, `YAxis`, `Tooltip`, `ResponsiveContainer`)
- Custom tooltip component with TypeScript interface (not `any`)
- Dynamic coloring based on positive/negative values; week-based navigation

#### 7. Firebase Collections

All collection names defined in `shared/config/constants.ts` as `FIREBASE_COLLECTIONS`. Always use constants, never hardcode collection names.

#### 8. Component Patterns

**Repository Usage in Components**:
```typescript
if (!user) return;
try {
  await repository.create(...);
  await loadData(user.uid); // Reload after mutation
} catch (error) {
  console.error('Failed to...', error);
}
```

**Bulk Data Deletion**:
```typescript
await Promise.all([
  transactionRepository.deleteAllForUser(userId),
  accountRepository.deleteAllForUser(userId),
  // etc.
]);
```

#### 9. API server (`server/`, api.tinex.liyard.cloud)

Hono + firebase-admin on the VPS (`scripts/deploy-server.sh`). firebase-admin bypasses the rules: handlers reach data only through `UserData` / `Ledger` (`server/src/v1/ledger.ts`), scoped to the caller's uid. Auth: `Authorization: Bearer` with a Firebase ID token (the app) or a personal API token (`tnx_…`, TNX-113). Public API `/v1` (TNX-114): CRUD for accounts, transactions, transfers, categories, budgets, scheduled, wishlists (+ items) and `/v1/summary` (Home numbers through `modules/finance`). Writes repeat the app's repository rules (balance `increment` in the same batch, `importedTransactions` cleanup, transfer pairs via `transferPairCreate` / `transferPairUpdate`, account delete cascade, category merge) — change both places together. Input: zod (`server/src/v1/schemas.ts`); every route must be in `server/src/openapi.ts` (test `v1-openapi`); docs page `/docs`. Transactions for the numbers are cached per user and refreshed with the TNX-121 change check (`server/src/v1/tx-cache.ts`). Rates: `CURRENCY_API_KEY`, else `TINEX_RATES_URL` (the app's `/api/currency`), else fallback. OAuth 2.1 for the Claude connector (TNX-115, `server/src/oauth/`, MCP spec 2026-07-28): resource metadata at `/.well-known/oauth-protected-resource[/mcp]`, server metadata at `/.well-known/oauth-authorization-server`, clients by Client ID Metadata Document or `/oauth/register`, `/oauth/authorize` (PKCE S256, `resource`) → consent on the app's `/connect` → `/oauth/token` (code, refresh rotated; a replayed refresh token revokes the connection), `/oauth/revoke`. OAuth tokens (`tnxo_`) open only `/mcp`; `/v1` refuses them. Secrets are stored as SHA-256 hashes in server-only collections (`oauthGrants`, `oauthTokens`, …); Settings · Connected apps disconnects (`/v1/connected-apps`). MCP server (TNX-116, `server/src/mcp/`): `/mcp` is stateless Streamable HTTP on `@modelcontextprotocol/sdk` (POST only, JSON answers), open to OAuth tokens and API tokens (`tnx_`, Claude Code `--header`). Every tool is a `/v1` call made inside the process (`callApi` in `app.ts`, same routes, checks and write rules) — add a tool in `server/src/mcp/tools.ts`, never logic of its own; read-only callers get only reading tools; delete tools need the confirmation code from their first call (`mcp/confirm.ts`). `GET /v1/analytics` gives the Analytics screen numbers with periods in the caller's `timeZone` (default Europe/Kyiv, `v1/time-zone.ts`). Nightly backup (TNX-117, `server/src/backup/` → `backup.cjs`, `tinex-backup.timer`): every collection to `/var/backups/tinex/daily/<day>/` (a Settings-restorable file per user + `all.json.gz`), 14 daily + 8 weekly; restore guide `server/deploy/BACKUP.md`. Web push (TNX-128, `server/src/push/`): VAPID keys in `VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY` (else `/v1/push` answers 503); devices in the server-only `pushSubscriptions` (id = SHA-256 of the endpoint, ≤10 per user, 404/410 from the push service deletes one); `/v1/push/{key,subscriptions,test}` are for the app only (not in openapi); `sendToUser` sends to every device of a person; `public/sw.js` shows the message and opens its `url`. Notification checks (TNX-129, `server/src/notify/`): inside the server process (it shares the transactions cache), at 09:00, 14:00 and 20:00 Europe/Kyiv (`startNotifySchedule`, up to 2 h late after a restart; `TINEX_NOTIFY=off` stops them); `dueNotices` (pure) gives budgets at 80 % / 100 % of the current window, tomorrow's scheduled payments (from 09:00) and the Sunday summary (from 20:00), filtered by `userSettings.notifications`; each goes out once per key in the server-only `notificationLog`, logged only after a device got it; the run logs its Firestore reads. Bank notifications (TNX-131, `server/src/bank/`, `/v1/bank-notifications`): the iPhone Shortcut posts each notification (`source` = app, `title`, `text`) with a `tnx_` write token; `bank/parse.ts` (pure) knows a transaction only by its exact shape — Privat24 (card mask, time only → day from receivedAt in Kyiv), monobank (emoji + amount, «Баланс»), Bybit Card («Authorization of …», UTC) — everything else is `ignored`; every notification is kept in the server-only `bankNotifications` (id = hash of person + app + text: the same notification twice adds one transaction); a «source + card → account» rule (`bankNotificationRules`, a card rule beats the source rule) adds the transaction at once through `Ledger.createTransactions` in the same batch as the notification (`notificationId`, `sourceName`, category from history, else the bank category, else Other; another currency converted with a note); without a rule it waits as `pending` until `POST /{id}/account` saves the rule and adds the waiting ones.

### Common Pitfalls

1. **CommonJS modules**: Use `require()` for `pdf-parse` and other CommonJS modules:
   ```typescript
   // eslint-disable-next-line @typescript-eslint/no-var-requires
   const pdf = require('pdf-parse');
   ```

2. **Repository method signatures**: Check the actual implementation before calling. `TransactionRepository.create` takes 3 arguments, not 1.

3. **PWA manifest icons**: Don't combine purposes like `"purpose": "any maskable"` — Chrome rejects this.

4. **ESLint compliance** (ESLint 9 flat config, `eslint.config.mjs`): lint fails on unused imports, `any` (warn in legacy `core/`, `modules/`, `shared/`) and the v2 bans (raw elements, native dialogs, `Intl` formatters). Always fix linting errors before finishing.

## Firebase Data Models

### Transaction
```typescript
{
  userId: string; accountId: string; type: 'income' | 'expense';
  amount: number; currency: string; description: string;
  date: Timestamp; categoryId: string; merchantName?: string;
  tags: string[]; createdAt: Timestamp; updatedAt: Timestamp;
}
```

### ImportedTransaction
```typescript
{
  userId: string; transactionId: string; hash: string;
  source: string; importDate: Timestamp; createdAt: Timestamp;
}
```

### Account
```typescript
{
  userId: string; name: string;
  type: 'cash' | 'bank_account' | 'credit_card' | 'investment' | 'other';
  currency: Currency; balance: number; isDefault: boolean;
  createdAt: Timestamp; updatedAt: Timestamp;
}
```

## Adding New Features

### Adding a New Bank Parser

**Option 1: Modular Parser System** (Recommended)

1. Create parser in `modules/parsers/implementations/csv/` (or pdf/xlsx)
2. Implement `BankParser` interface from `modules/parsers/core/ParserInterface.ts`:
   ```typescript
   export class MyBankParser implements BankParser {
     readonly id = 'mybank-csv';
     readonly name = 'My Bank CSV Parser';
     readonly bankName = 'My Bank';
     readonly supportedFormats = ['csv'];

     async supports(file: File): Promise<boolean> { ... }
     async parse(file: File): Promise<ParsedTransaction[]> { ... }
     validate(transactions: ParsedTransaction[]): ValidationResult { ... }
     getFormatDescription(): string { ... }
   }
   ```
3. Register in `modules/parsers/index.ts`

**Option 2: Legacy Parser** (simpler, less maintainable)

1. Create parser service in `shared/services/`
2. Export `ParsedTransaction` interface and `parseXXXPDF(buffer: Buffer)` function
3. Update import page and `ImportedTransactionRepository` calls

### Adding a New Page

1. Create `app/[pagename]/page.tsx` with `'use client'` directive
2. Check auth with `onAuthStateChanged`; the app shell (`components/tinex/app-shell.tsx`) adds the navigation; use `PageHeader` / `PageBody` from `components/tinex/page-header.tsx`
3. Add navigation link in `lib/nav.ts` or Settings page

## Environment Variables

Set Firebase vars in `.env.local`. Dev fallbacks exist in `lib/firebase.ts`.

## Testing Approach

- `npm test` — jest (`__tests__/**/*.test.ts`, node environment). Unit tests for pure logic: `__tests__/modules/finance/` (every calculation, plus golden numbers on the seed — `seed-golden.test.ts`, taken from the approved prototype), parsers, currency service, seed transform.
- `npm run test:epic` — self-tests of the epic harness.
- `npm run test:emu` — repository tests through the client SDK on the Firestore + Auth emulators (`emulator-tests/`, demo project, rules apply): atomic transaction writes and balances. `npm run test:server` — the API server tests.
- New calculations or pure helpers come with tests in `__tests__/` next to the matching path. Screens are checked by the harness `visual` stage and in the browser on the emulator (`npm run dev:emu`).

## Styling Conventions

TailwindCSS dark theme. Use `cn()` from `lib/utils.ts` for conditional classes. Lucide React for icons. Shared components in `components/ui/` and `components/tinex/` (see Component catalog).

## Version & Changelog

See `shared/config/version.ts` for version number and `CHANGELOG` array. Use `window.__showWhatsNew?.()` in browser console to test the popup.

**Rule: every final PR that changes behaviour for the user updates `CHANGELOG`** — add the change to the top entry (or start a new version entry and bump `APP_VERSION`; that also drops the persisted query cache). `isHighlight` changes (with a short `title`) appear in What's new, at most 4. Internal refactors, tests and tooling need no entry. The PR template (`.github/pull_request_template.md`) asks for it.

## Component catalog

Every reusable UI piece lives here. **Before creating a component, hook or helper, search this catalog (and `components/`, `lib/`, `modules/`) and reuse what exists.** A new shared component is allowed only when nothing here fits; add it to this catalog in the same PR. `npm run epic -- check` fails on a new component file that is not listed here, or whose name repeats an existing one.

v2 screens use only `components/ui` (coss ui on `@base-ui/react`) and `components/tinex` (Tinex parts built on it). Raw `<button>` / `<input>` / `<select>`, `alert` / `confirm` / `prompt`, and `Intl.NumberFormat` / `Intl.DateTimeFormat` outside `lib/prefs.tsx` / `lib/date-format.ts` are lint errors in screens. Money and dates: `useFormat()` (`lib/prefs.tsx`) and `dateFmt`, `shortDate`, `inDays` (`lib/date-format.ts`); date fields: `formatDay`, `parseDay`, `parseTime` with `prefs.dateFormat` (`lib/date-format.ts`); «3 accounts»: `plural` (`lib/utils.ts`); periods: `lib/period.ts`; icons: `lib/icons.ts` (category icons: `categoryIconName` resolves stored `iconName` / old `icon` names / emoji to a v2 name, already applied in `buildFinanceData`; the dialog writes `iconName` plus `prodIconName` for `main`); display shapes: `lib/view-types.ts`. `/design` (dev only) shows every part with sample values.

### `components/tinex` — Tinex parts

| Need | Component |
|---|---|
| Any amount of money (sign as text, never colour only; no «−0,00»); axis numbers: `useFormat().compact` | `components/tinex/money.tsx` |
| Category / account icon in a coloured square | `components/tinex/icon-tile.tsx` |
| Card surface (glow wrapper only with `glow`), list card with hairlines | `components/tinex/panel.tsx` |
| Dashboard widget: title strip inside the card | `components/tinex/widget-card.tsx` |
| Page title + back link + actions; page body width | `components/tinex/page-header.tsx` |
| Section title with «View all» / action | `components/tinex/section-header.tsx` |
| Transaction or transfer row (a bell marks one added from a bank notification, `fromNotification`) | `components/tinex/transaction-row.tsx` |
| Day of transactions with the day total | `components/tinex/day-group.tsx` |
| Category spending row with share and change | `components/tinex/category-row.tsx` |
| Scheduled payment / future transaction row | `components/tinex/upcoming-row.tsx` |
| Budget ring (Home) | `components/tinex/budget-ring.tsx` |
| Account tile (carousel) and account row (list) | `components/tinex/account-card.tsx` |
| Available / total balance hero, income / spent figure | `components/tinex/balance-hero.tsx` |
| Filter chip and chip row | `components/tinex/chip.tsx` |
| One-of-N text switch (`[value, label]` options, full width or `small`) — Budget period, wish status, currencies, repeat, theme | `components/tinex/segmented.tsx` |
| Period switcher with custom range dialog, period in the URL (`periodQuery` / `periodFromQuery`) | `components/tinex/period-switcher.tsx` |
| Amount input, account picker, category picker, currency picker (UAH / USD / EUR + More, `MAIN_CURRENCIES`), icon option cards (account type) | `components/tinex/pickers.tsx` |
| Colour and icon pickers (categories, accounts) | `components/tinex/style-pickers.tsx` |
| Date field (typed in the Settings date format or picked in the calendar, min / max) and 24-hour time field — never a native `type="date"` / `type="time"`, they follow the browser language | `components/tinex/date-field.tsx` |
| Form footer (main action), two-column form layout, form label | `components/tinex/form-actions.tsx` |
| Charts: balance, income vs spent, projection, category trend, spending, runway, budget history | `components/tinex/charts.tsx` |
| Loading skeleton of a screen, empty state, «Couldn't load this» block with Try again (`LoadError`) | `components/tinex/states.tsx` |
| App chrome: desktop sidebar, phone bottom bar, More sheet (nav in `lib/nav.ts`, badges `lib/nav-badges.ts`) | `components/tinex/app-shell.tsx` |
| Offline strip + «Back online» toast | `components/tinex/offline-banner.tsx` |
| «Couldn't save» error toast with the connection hint and optional Retry (`errorToast(title, retry?)`) | `components/tinex/error-toast.ts` |
| Confirmation dialog (`useConfirm()`, type-to-confirm for bulk deletions, optional secondary action such as «Export backup first») | `components/tinex/confirm-dialog.tsx` |
| What's new dialog (once per version via `seenVersion`; `openWhatsNew()`, `window.__showWhatsNew()`, `?whatsnew`; `RELEASE` version + date for Settings) | `components/tinex/whats-new.tsx` |

### `modules/dashboard` — Home

| Need | Component |
|---|---|
| Home layout: mobile column and desktop D3b rows, empty-state layouts (`LAYOUTS`) | `modules/dashboard/dashboard.tsx` |
| Widget registry: on / off is a dev switch (`enabled`), not a user setting | `modules/dashboard/registry.tsx` |
| Widgets: balance hero, Needs attention, budgets rings, Go to, accounts, coming up, spending, trend, savings, Get started | `modules/dashboard/widgets.tsx` |

### `modules/transactions` — Transactions and the add / edit dialog

| Need | Component |
|---|---|
| Add / Edit expense, income or transfer from anywhere: `useAddDialog().open({ mode, accountId, editId })` (shell «+», N key, rows); Delete with Undo | `modules/transactions/add-dialog.tsx` |
| Expense / income form (amount → name → date → account → category) | `modules/transactions/transaction-form.tsx` |
| Transfer form (You send / They receive, fee), add and edit as a pair | `modules/transactions/transfer-form.tsx` |
| List filter in the URL (`useTxFilter`), filter bar, day list with «Show more», Summary card, spending-by-category links | `modules/transactions/feed.tsx` |

### `modules/accounts` — Accounts

| Need | Component |
|---|---|
| Add / Edit account dialog (type, currency with conversion of the history, balance, Savings, Default), delete or archive (`DeleteAccountDialog`), archived strip with Restore (`ArchivedNote`) | `modules/accounts/account-dialog.tsx` |

### `modules/analytics` — Analytics

| Need | Component |
|---|---|
| Period summary (Spent vs previous, Income / Net / Saved), spending chart, insights, categories / income sources, Runway · today + over time, FX on transfers; transfers page summary and loss by pair | `modules/analytics/analytics-cards.tsx` |

### `modules/budgets` — Budgets

| Need | Component |
|---|---|
| Budget row (spent / limit, bar with the «today» mark, status line), the bar alone, status colour, period labels | `modules/budgets/budget-row.tsx` |
| New / Edit budget dialog (category grid, Monthly / Weekly, limit with currency, «You spend ~X» hint); Delete with confirmation | `modules/budgets/budget-dialog.tsx` |

### `modules/scheduled` — Scheduled payments

| Need | Component |
|---|---|
| Scheduled payment row (next date, amount, ≈ a month), repeat label, «in N days» / short date helpers | `modules/scheduled/scheduled-row.tsx` |
| New / Edit scheduled payment dialog (Expense / Income, amount, name, repeat in words + next dates, end date, account and category in the side panel); Delete with confirmation | `modules/scheduled/scheduled-dialog.tsx` |

### `modules/categories` — Categories

| Need | Component |
|---|---|
| Categories list row (icon, name, transaction count or «Not used»; opens the category page) | `modules/categories/category-list-row.tsx` |
| New / Edit category dialog (icon + name, Expense / Income locked once used, colours, icons, duplicate-name check); «Merge X into…» / delete (`MergeCategoryDialog`) | `modules/categories/category-dialog.tsx` |

### `modules/import` — Statement import

| Need | Component |
|---|---|
| Step 1: statement dropzone with the inline «can't read» card, «How to get a statement», Recent imports with Undo | `modules/import/import-start.tsx` |
| Step 2: Review (Statement card with account cards, To import summary, rows by day, Already imported, Already added from notifications, «Before import» row editor) | `modules/import/import-review.tsx` |
| Step 3: Done card with Open account / Import another file / Undo | `modules/import/import-done.tsx` |

Pure logic (bank sniffing, account guess, duplicates, category from history, totals, period) lives in `modules/import/logic.ts`; file reading in `modules/import/read-statement.ts`; the undo confirmation in `modules/import/use-undo-import.ts`.

### `modules/settings` — Settings

| Need | Component |
|---|---|
| Settings card row (icon, title + hint, control); Account (email, Sign out), Preferences (base currency, theme, number format), App (Install Tinex, version + What's new) | `modules/settings/settings-cards.tsx` |
| API tokens (TNX-113): list with Revoke, New token dialog (name, Read only / Read & write, expiry) that shows the token once with Copy; data from the Tinex server (`useApiTokensQuery`, `hooks/data/api-tokens.ts`) | `modules/settings/api-tokens-card.tsx` |
| Connected apps (TNX-115): «Connect Claude» (MCP address with Copy, link to the docs), apps allowed through OAuth (the Claude connector) with Disconnect; data from the Tinex server (`useConnectedAppsQuery`, `hooks/data/connected-apps.ts`) | `modules/settings/connected-apps-card.tsx` |
| Bank notifications (TNX-132): the Shortcut address with Copy and the docs link, notifications waiting for an account (picking one saves the «source + card → account» rule and adds every waiting one), rules with move / delete; anchor `#bank-notifications` (Needs attention on Home links here); data from the Tinex server (`usePendingBankNotificationsQuery`, `useBankRulesQuery`, `useSetBankRule`, `hooks/data/bank-notifications.ts`) | `modules/settings/bank-notifications-card.tsx` |
| Notifications (TNX-128): «This device» Turn on / Turn off web push (Home Screen hint on an iPhone in Safari), Send a test, a switch per kind (Budgets, Scheduled payments, Weekly summary → `userSettings.notifications`); browser state in `usePush` (`modules/settings/use-push.ts`), pure helpers in `modules/settings/push.ts`, server calls in `hooks/data/push.ts` | `modules/settings/notifications-card.tsx` |
| Data (Export backup, Restore from backup with «Not a Tinex backup» and a confirmation) and Danger zone (Delete all transactions, Delete all data with type «delete»); disabled on the v2 preview (`isV2Preview()`, `lib/channel.ts`) | `modules/settings/data-cards.tsx` |

Backup file logic (format, check, counts, file name) lives in `modules/settings/backup.ts`; the download in `modules/settings/use-backup.ts`; the PWA install states in `modules/settings/use-install-prompt.ts`. Whole-account writes go through `BackupRepository` (`useRestoreBackup`, `useDeleteAllTransactions`, `useDeleteAllData`).

### `modules/connect` — OAuth consent

| Need | Component |
|---|---|
| `/connect?request=…` consent screen: sign in first (`/auth?next=`), who asks and for what, Read & write / Read only, Allow / Cancel back to the app | `modules/connect/consent.tsx` |

`safeNextPath` (where `/auth` goes after sign-in, never off-site) and the connect paths live in `modules/connect/logic.ts`.

### `modules/wishlists` — Wishlists

| Need | Component |
|---|---|
| Wish row (★ toggles Confirmed, tap opens Edit, ↗ opens the shop link; Bought dimmed and struck through with the date), Confirmed / Wishes / Bought groups with a total each (Bought: the count) | `modules/wishlists/wish-row.tsx` |
| «Planning to buy» summary: Confirmed sum, «Buying them: Runway A → B mo», All wishes, Bought | `modules/wishlists/wish-summary.tsx` |
| New / Edit wish dialog (price + currency, name, shop link, status Wish / Confirmed / Bought with the Runway impact, list as cards, delete); New / Edit list dialog (preview + name, description, colours, icons, delete) | `modules/wishlists/wish-dialogs.tsx` |

Pure logic (list defaults, the category written for the old app, link check) lives in `modules/wishlists/logic.ts`; status resolution, mapping and groups in `modules/finance/wishlists.ts`; lists and items for the screens in `modules/wishlists/use-wishlists.ts`.

### `modules/welcome` — Landing

| Need | Component |
|---|---|
| Signed-out landing `/welcome`: header, hero with the balance card (no Runway), feature sections with the real dashboard widgets (inert), «more» cards, final CTA; money in USD via `PrefsOverride`; Sign in → `/auth`, Create account → `/auth?mode=signup` | `modules/welcome/landing.tsx` |

Static demo data (USD + one EUR account, dates around `now`, fallback rates, no Firebase) lives in `modules/welcome/demo-data.ts`.

### `components/ui` — coss ui kit

| Need | Component |
|---|---|
| Button, icon button, link button | `components/ui/button.tsx` |
| Text field, textarea, number, OTP, input with addons | `components/ui/input.tsx`, `components/ui/textarea.tsx`, `components/ui/number-field.tsx`, `components/ui/otp-field.tsx`, `components/ui/input-group.tsx` |
| Form layout: field + label + error, fieldset, form | `components/ui/field.tsx`, `components/ui/fieldset.tsx`, `components/ui/form.tsx`, `components/ui/label.tsx` |
| Choice: select, combobox, autocomplete, checkbox(es), radio, switch, slider | `components/ui/select.tsx`, `components/ui/combobox.tsx`, `components/ui/autocomplete.tsx`, `components/ui/checkbox.tsx`, `components/ui/checkbox-group.tsx`, `components/ui/radio-group.tsx`, `components/ui/switch.tsx`, `components/ui/slider.tsx` |
| Segmented control, toggle, toggle group, toolbar | `components/ui/segmented-control.tsx`, `components/ui/toggle.tsx`, `components/ui/toggle-group.tsx`, `components/ui/toolbar.tsx` |
| Dialog (bottom sheet on mobile, centred on desktop), confirm, sheet, drawer | `components/ui/dialog.tsx`, `components/ui/alert-dialog.tsx`, `components/ui/sheet.tsx`, `components/ui/drawer.tsx` |
| Toast (success / Undo / error with Retry / info) | `components/ui/toast.tsx` |
| Menu, context menu, popover, tooltip, preview card, command palette | `components/ui/menu.tsx`, `components/ui/context-menu.tsx`, `components/ui/popover.tsx`, `components/ui/tooltip.tsx`, `components/ui/preview-card.tsx`, `components/ui/command.tsx` |
| Inline message, badge, kbd, avatar, spinner, skeleton, empty block | `components/ui/alert.tsx`, `components/ui/badge.tsx`, `components/ui/kbd.tsx`, `components/ui/avatar.tsx`, `components/ui/spinner.tsx`, `components/ui/skeleton.tsx`, `components/ui/empty.tsx` |
| Progress, meter | `components/ui/progress.tsx`, `components/ui/meter.tsx` |
| Containers: card, frame, group, separator, scroll area, collapsible, accordion, tabs | `components/ui/card.tsx`, `components/ui/frame.tsx`, `components/ui/group.tsx`, `components/ui/separator.tsx`, `components/ui/scroll-area.tsx`, `components/ui/collapsible.tsx`, `components/ui/accordion.tsx`, `components/ui/tabs.tsx` |
| Table, pagination, breadcrumb | `components/ui/table.tsx`, `components/ui/pagination.tsx`, `components/ui/breadcrumb.tsx` |
| Calendar (date picker) | `components/ui/calendar.tsx` |
| Sidebar primitives (desktop shell) | `components/ui/sidebar.tsx` |

### Legacy (only the unlinked QIF import pages use it — never use in v2 screens)

| Group | Files |
|---|---|
| `modules/accounts` | `modules/accounts/AddAccountForm.tsx` |

## Epic harness (v2 port)

Every v2 port epic (TNX-85…TNX-101) goes through fixed stages, run by `scripts/epic.mjs`; skipping a stage is refused. Details: `.claude/skills/port-epic/SKILL.md`.

```bash
npm run epic -- start TNX-N --title "<ticket title>" [--base main] [--merge review|auto]
npm run epic -- plan TNX-N      # tmp/epics/TNX-N/plan.md filled
npm run epic -- check TNX-N     # type-check, lint, jest, build, catalog/duplicates, repository imports, additive models
npm run epic -- visual TNX-N    # prototype | v2 screenshots, 390/1440 × themes
npm run epic -- review TNX-N    # independent `claude -p` reviewer
npm run epic -- pr TNX-N        # PR into base + Kaneo report
npm run epic -- done TNX-N      # after merge
npm run epic -- status TNX-N
npm run epic -- board [--open]  # tmp/epics/board.html: every epic, stage pipeline, checks, review; regenerated after each stage
```

- check/visual/review are tied to the commit they ran on; any new commit means re-running them before `pr`.
- Base is `main` (default since the 2.0 release); `--merge=auto` is refused for base `main`.
- Firestore model fields may only be added (the `check` stage enforces it for `core/models`).
- Local-only dirty files (e.g. a modified `lib/firebase.ts`) go in `tmp/epics/local.json`: `{ "allowDirty": ["lib/firebase.ts"] }`.
