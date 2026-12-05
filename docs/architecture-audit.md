# Architecture audit after the v2 port

Date: 2026-12-05, branch `v2` after the Landing port (d9ecd75). Epic TNX-100.

How it was measured: a script walked every `.ts/.tsx/.js/.mjs` file outside `prototype/`, `node_modules/`, `.next*/`, `tmp/`, `test-data/` (321 files incl. 12 `.js/.mjs` scripts and configs, 1 602 import lines, all resolved; the module map counts the 309 `.ts/.tsx` ones) and built the import graph. «Dead» = not reachable from any `app/**/{page,layout,route,error,not-found}` file; barrel `index.ts` imports are followed name by name. Line counts include blank lines. ESLint: `npx eslint . -f json`.

## Summary

| # | Problem | Number | Verdict |
|---|---|---|---|
| 1 | Dead code | 75 files / 10 658 lines (28 %) unreachable; 33 of them (4 618) are unused `components/ui` kit files | Task TNX-103 (kit files stay) |
| 2 | Data-hook bypass | 13 repository imports in 6 files, **0 in reachable v2 code**; ESLint ban misses `modules/`, `shared/` | In TNX-103 |
| 3 | Two parser systems | v2 uses only `shared/services/{monobank,privat}Parser`; `modules/parsers` is dead except QIF (unlinked pages) | In TNX-103 (needs a decision) |
| 4 | Thin tests on live paths | Monobank CSV (main v2 import) 2 cases, `lib/period` / `lib/date-format` 0; 58 of 220 cases (26 %) test dead code | Task TNX-104 |
| 5 | Copied helpers in v2 dialogs | `errorToast` ×7, `Segmented`/`Segments` ×3, `MAIN_CURRENCIES` ×3, `plural` ×3, `round2` ×3, `SummaryCard` ×3 | Task TNX-105 |
| 6 | Money math in pages | 8 places in 4 pages + 4 in modules outside `modules/finance` | Task TNX-106 |
| 7 | Layering | 12 imports go the wrong way, none causes a bug | Nothing to do |
| 8 | Files > 300 lines | 21 files; v2 ones are 307–436 lines | Nothing to do |
| 9 | `any` / warnings | 26 `any` (16 in `core/repositories`), 153 warnings, 26 of them in code v2 reaches | Nothing to do now |

## 1. Module map

| Area | Files | Lines |
|---|---|---|
| app | 39 | 5 359 |
| components/ui (coss ui kit) | 55 | 7 859 |
| components/tinex | 24 | 2 142 |
| core/models | 16 | 890 |
| core/repositories | 15 | 2 637 |
| hooks/data (+ root hook) | 6 | 609 |
| lib | 15 | 1 038 |
| modules/finance | 12 | 1 400 |
| modules/transactions | 8 | 1 409 |
| modules/analytics | 5 | 1 140 |
| modules/wishlists | 9 | 1 139 |
| modules/parsers | 11 | 1 133 |
| modules/budgets | 8 | 1 083 |
| modules/import | 7 | 893 |
| modules/accounts | 4 | 609 |
| modules/settings | 6 | 603 |
| modules/dashboard | 4 | 481 |
| modules/ai-chat | 2 | 446 |
| modules/welcome | 3 | 410 |
| modules/categories | 3 | 340 |
| modules/scheduled | 3 | 328 |
| shared/components | 19 | 2 012 |
| shared/services | 4 | 879 |
| shared/config | 3 | 462 |
| shared/utils | 4 | 368 |
| shared/hooks | 1 | 93 |
| __tests__ | 21 | 2 453 |
| **Total ts/tsx (with scripts, tests)** | **309** | **38 504** |

Main dependency edges (import lines):

```
app ──► components/tinex 75, lib 33, components/ui 26, core/models 17, hooks/data 16, modules/finance 14, other modules 28
components/tinex ──► lib 48, components/ui 20
components/ui ──► lib 54
hooks/data ──► core/repositories 24, app/_providers 4, modules/finance 2
core/repositories ──► core/models 15, lib 15, shared/config 14
modules/finance ──► core/models 12, lib 12, shared/services 3
```

The intended flow holds: screens → `hooks/data` → `core/repositories` → Firestore; money → `modules/finance`; UI → `components/tinex` → `components/ui`. `core/` imports nothing above it.

## 2. Data-hook bypass

13 imports of `core/repositories` outside `core/` and `hooks/data/`, in 6 files:

| File | Reachable |
|---|---|
| `app/import/qif/page.tsx:11`, `app/import/qif/preview/page.tsx:19-22` | only via the unlinked QIF pages |
| `modules/ai-chat/AIChatSidebar.tsx:9-13` | dead |
| `modules/budgets/BudgetForm.tsx:10`, `modules/budgets/budgetProgressService.ts:7` | dead |
| `shared/components/ui/WhatsNewPopup.tsx:15` | dead |

Reachable v2 code: **0**. `firebase/firestore` outside `core/` and `lib/firebase.ts`: only the seed script. The ESLint ban covers `app/`, `components/`, `lib/` only, so the 8 lines in `modules/` and `shared/` pass lint. Fix with the dead code (TNX-103): delete them and extend the ban to `modules/**`, `shared/**`.

## 3. Parser systems

| File | Lines | Used by | Status |
|---|---|---|---|
| `shared/services/monobankParser.ts` | 174 | `modules/import/read-statement.ts` | v2 (CSV in the browser) |
| `shared/services/privatParser.ts` | 233 | `app/api/parse-pdf` | v2 (PDF) |
| `shared/services/trusteeParser.ts` | 229 | tests only (import commented out in `parse-pdf`) | dead |
| `modules/parsers/implementations/qif/*` | 261 | the 2 QIF pages (not in nav, link only to each other) | legacy, unlinked |
| `modules/parsers/{core,utils,implementations/csv,index}` | 872 | nobody outside the folder | dead |

`app/api/detect-bank` reads `pdf-parse` itself and still checks Trustee markers. Tests: privat 11, trustee 10, monobank 2, `modules/parsers` 0.

CLAUDE.md says «use the modular system for new parsers», the opposite of what v2 does. Proposal (TNX-103): keep one system — the `shared/services` parsers v2 uses — delete `modules/parsers` core/utils/GenericCSV, fix CLAUDE.md. Removing QIF pages and the Trustee parser **reverses the TNX-96 decision «their parsers stay»**, so TNX-103 asks for the user's decision before that part.

## 4. Tests

Jest: 21 files, 220 cases. By area: modules/finance 52, shared/services 38, dead `budgetUtils` 28, dead `SpendingTrendAnalyzer` 20, modules/import 17, lib 14, modules/transactions 12, hooks/data 10, settings 9, seed 7, dashboard 6, wishlists 4, welcome 3.

0 tests: `core/repositories` (15 files), `components/tinex`, `lib/period.ts`, `lib/date-format.ts`, `lib/prefs.tsx`, modules accounts / categories / scheduled. 58 cases (26 %) test dead code.

Worth doing: Monobank parser (the main import path has 2 cases, a wrong sign or currency imports wrong money) and `lib/period` (every period total on every screen) — TNX-104, estimate 2–3 h. Repositories are thin Firestore wrappers checked by smokes on the emulator; unit tests there would mock Firestore and prove little — not worth it.

## 5. Duplication

Copied in v2 code (grep of top-level names defined in 2+ files):

| Name | Copies |
|---|---|
| `errorToast` | 7 dialogs (settings/data-cards, wish-dialogs, add-dialog, account-dialog, budget-dialog, scheduled-dialog, category-dialog) |
| `Segmented` (byte-identical) + `Segments` | wish-dialogs:380, budget-dialog:211, settings-cards:94 |
| `MAIN_CURRENCIES` | tinex/pickers, wish-dialogs, budget-dialog |
| `plural` | settings/backup, account-dialog, category-dialog |
| `round2` | finance/data, BackupRepository, ImportBatchRepository |
| `SummaryCard` | app/budgets, app/scheduled, transactions/feed (catalog) |
| `shortDate`, `inDays` | wish-row / scheduled-row, upcoming-row / scheduled-row |
| `cn` | `lib/utils.ts` (90 importers) and `shared/utils/cn.ts` (24, all legacy but `/changelog`) |

TNX-105, estimate 2 h. Small local names (`short`, `pad`, `Group`, `Figure`) are 3–6-line page helpers — not worth sharing.

Catalog: 21 files in `components/`, `modules/`, `shared/components` are in neither catalog table nor its prose — all of `modules/finance` (described in its own section), `modules/parsers` (dead), `feed-logic.ts` / `form-logic.ts`, and 4 dead legacy files missing from the Legacy table. Legacy table: 29 files, 0 reachable from v2 pages except `shared/components/layout/PageHeader` (used by `/changelog`), 4 only via QIF, 24 dead (4 765 lines).

## 6. Money math outside `modules/finance`

Pages (regex `.reduce(`, `amount *`, `conv(`, `Math.round(`): `app/accounts/page.tsx:39` (sum of balances with `conv`), `app/accounts/[id]:103`, `app/scheduled/[id]:72,90,134` (average, `amount × left`), `app/scheduled/page.tsx:122,141`, `app/budgets/[id]:68`. Modules: `transactions/feed-logic.ts:107-118`, `analytics/analytics-cards.tsx:257,394`, `import/logic.ts:179`, `accounts/account-dialog.tsx:136-253` (currency re-plan). Other pages: 0; their `useMemo` calls wrap finance functions.

Each is a few lines and they look right, but none is tested and CLAUDE.md forbids it. TNX-106 moves the page ones and the two analytics sums into `modules/finance` with tests, estimate 2–3 h. Import totals and the account currency re-plan stay where they are (module-level logic, import totals are tested).

## 7. Layering — nothing to do

12 imports point «up»: `hooks/data` → `app/_providers` (queryKeys, AuthProvider) 4; `hooks/data` → `modules/finance` 2; `components/tinex/app-shell` → `modules/transactions/add-dialog` and AuthProvider; `modules/settings/settings-cards` → AuthProvider; `lib/nav-badges` → hooks/data and modules/finance; 5 in dead `shared/components`. None creates a cycle that breaks the build or a bug; moving `queryKeys` / `AuthProvider` out of `app/_providers` would touch ~40 files for a cosmetic gain. The 5 in `shared/components` go with TNX-103.

## 8. Files over 300 lines — nothing to do

21 files. Legacy / dead: QIF preview 981, QIF 484, AIChatSidebar 440, `/api/chat` 398, PresetSelector 392 (go with TNX-103). Kit: sidebar 740, drawer 640, combobox 441, menu 352, context-menu 342, toast 331, autocomplete 303 (vendor code, not edited). v2: analytics-cards 436, wish-dialogs 390, account-dialog 387, dashboard/widgets 378, TransactionRepository 360, BackupRepository 320, import-review 319, add-dialog 310, category-dialog 307. The v2 ones are a dialog or a set of cards each, with pure logic already split out; TNX-105 trims 20–40 lines from each dialog. Splitting further gives no measurable gain.

## 9. `any`, eslint-disable, console — nothing to do now

ESLint: 0 errors, 153 warnings — 99 in dead code, tests or scripts, 28 only via QIF, 26 in reachable v2 code (15 `any` in `core/repositories`, 3 in `core/models/import-source.ts`, 3 unused variables, 2 unused disable comments, 2 in `/changelog`'s legacy PageHeader). `eslint-disable`: 8, 4 of them unused. `console.log`: 24 (11 in dead `BottomNav` / `InstallPWA`, 11 in tests, 2 in `app/layout.tsx`). After TNX-103 about 26 warnings remain; the repository `any` are Firestore `DocumentData` mappings — typing them is churn without a bug behind it.

## Not worth doing (with reason)

- Unused `components/ui` kit files (33, 4 618 lines): vendored coss ui, not in the bundle when unused, cheaper to keep than re-add.
- Layering (12 imports): no bug, high churn.
- Splitting v2 files of 300–436 lines: each is one cohesive dialog / card set.
- Unit tests for repositories: mock-only, smokes on the emulator cover them.
- Typing `any` in repositories: warnings only, no defect found.

## New tasks

| Ticket | Title | Priority | Estimate |
|---|---|---|---|
| TNX-103 | Remove dead code left after the v2 port (QIF / Trustee part needs a decision) | medium | 3–4 h |
| TNX-104 | Tests for the Monobank parser and period helpers | medium | 2–3 h |
| TNX-105 | Extract shared dialog helpers | low | 2 h |
| TNX-106 | Move money math out of pages into the finance core | low | 2–3 h |
