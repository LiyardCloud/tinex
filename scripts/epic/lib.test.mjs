// Self-tests for the epic harness: npm run test:epic
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  assertCanRun, markStage, assertMergeMode, GateError, missingPlanSections, emptyPlanSections, parseRoutes, parseCriteria,
  parseEvidence, parseCatalog, componentFindings, repositoryImports, removedFields, parseVerdict, parseTicketId,
  neutralizeForeignIds, secretFindings,
} from './lib.mjs';

const cfg = {
  componentPattern: '(^|/)components/.+\\.(tsx|jsx)$',
  componentExclude: ['prototype/'],
  repositoryGuardedDirs: ['app/'],
};

const passed = (sha) => {
  let s = { stages: {} };
  for (const st of ['start', 'plan']) s = markStage(s, st, { ok: true });
  for (const st of ['check', 'visual', 'review']) s = markStage(s, st, { ok: true, sha });
  return s;
};

test('stage order: pr right after start names the missing stage', () => {
  const s = markStage({ stages: {} }, 'start', { ok: true });
  assert.throws(() => assertCanRun(s, 'pr', 'a'), (e) => e instanceof GateError && /"plan"/.test(e.message));
});

test('stage order: unknown stage and missing state are refused', () => {
  assert.throws(() => assertCanRun({ stages: {} }, 'deploy', 'a'), /Unknown stage/);
  assert.throws(() => assertCanRun(null, 'plan', 'a'), /Run "start"/);
});

test('sha: a new commit invalidates check/visual/review for pr', () => {
  const s = passed('aaa');
  assert.doesNotThrow(() => assertCanRun(s, 'pr', 'aaa'));
  assert.throws(() => assertCanRun(s, 'pr', 'bbb'), /passed on aaa.*HEAD is bbb/);
});

test('sha: visual needs check on the current commit', () => {
  let s = markStage({ stages: {} }, 'start', { ok: true });
  s = markStage(s, 'plan', { ok: true });
  s = markStage(s, 'check', { ok: true, sha: 'aaa' });
  assert.throws(() => assertCanRun(s, 'visual', 'bbb'), /"check" passed on aaa/);
});

test('re-running a stage drops the later ones', () => {
  const s = markStage(passed('aaa'), 'check', { ok: false, sha: 'bbb' });
  assert.equal(s.stages.visual, undefined);
  assert.equal(s.stages.review, undefined);
  assert.throws(() => assertCanRun(s, 'visual', 'bbb'), /"check" has not passed/);
});

test('merge mode: auto refused for base main, allowed for v2', () => {
  assert.throws(() => assertMergeMode('auto', 'main'), /not allowed/);
  assert.doesNotThrow(() => assertMergeMode('auto', 'v2'));
  assert.throws(() => assertMergeMode('yolo', 'v2'), /review" or "auto/);
});

test('ticket id is normalised', () => {
  assert.equal(parseTicketId('tnx-87'), 'TNX-87');
  assert.throws(() => parseTicketId('87'), GateError);
});

const plan = `# x
## Тікет
- [ ] First criterion
  Перевірка: a
- [x] Second
## Підсумок
s
## Файли
f
## Компоненти
c
## Маршрути
- /accounts
- /dashboard | /
## Докази
- ev one
- ev two
`;

test('plan: sections, routes, criteria, evidence', () => {
  assert.deepEqual(missingPlanSections(plan), []);
  assert.deepEqual(missingPlanSections('## Тікет\n'), ['## Підсумок', '## Файли', '## Компоненти', '## Маршрути', '## Докази']);
  assert.deepEqual(parseRoutes(plan), [{ v2: '/accounts', prototype: '/accounts' }, { v2: '/dashboard', prototype: '/' }]);
  assert.deepEqual(parseCriteria(plan), ['First criterion', 'Second']);
  assert.deepEqual(parseEvidence(plan), ['ev one', 'ev two']);
});

test('plan: template comments do not count as content', () => {
  const t = '## Тікет\n<!-- paste -->\n## Підсумок\nx\n## Файли\n## Компоненти\nc\n## Маршрути\nнемає\n## Докази\n';
  assert.deepEqual(emptyPlanSections(t), ['## Тікет', '## Файли']);
});

test('catalog: new component outside the catalog and a duplicate name', () => {
  const md = '# A\n## Component catalog\n| x | `components/tinex/money.tsx` |\n## Next\n`components/other.tsx`';
  const catalog = parseCatalog(md);
  assert.deepEqual(catalog, ['components/tinex/money.tsx']);
  const all = ['components/tinex/money.tsx', 'components/foo/money.tsx', 'components/tinex/dummy-card.tsx', 'prototype/src/components/x.tsx'];
  const r = componentFindings(['components/tinex/dummy-card.tsx', 'components/foo/money.tsx', 'prototype/src/components/x.tsx'], all, catalog, cfg);
  assert.deepEqual(r.notInCatalog, ['components/tinex/dummy-card.tsx', 'components/foo/money.tsx']);
  assert.deepEqual(r.duplicates, [{ file: 'components/foo/money.tsx', existing: ['components/tinex/money.tsx'] }]);
});

test('catalog: the legacy kit does not count as a twin of the v2 kit', () => {
  const all = ['components/ui/button.tsx', 'shared/components/ui/Button.tsx', 'components/tinex/page-header.tsx', 'shared/components/layout/PageHeader.tsx'];
  const added = ['components/ui/button.tsx', 'components/tinex/page-header.tsx'];
  const legacyCfg = { ...cfg, legacyComponentDirs: ['shared/components/ui/', 'shared/components/layout/'] };
  assert.deepEqual(componentFindings(added, all, added, legacyCfg).duplicates, []);
  assert.equal(componentFindings(added, all, added, { ...cfg, legacyComponentDirs: [] }).duplicates.length, 2);
});

test('repository imports: only added lines in guarded dirs', () => {
  const diff = [
    'diff --git a/app/x/page.tsx b/app/x/page.tsx',
    '+++ b/app/x/page.tsx',
    '@@ -1,0 +3,2 @@',
    "+import { accountRepository } from '@/core/repositories/AccountRepository';",
    '+const a = 1;',
    '+++ b/core/services/s.ts',
    '@@ -1,0 +1 @@',
    "+import { x } from '@/core/repositories/X';",
  ].join('\n');
  assert.deepEqual(repositoryImports(diff, cfg), ["app/x/page.tsx:3: import { accountRepository } from '@/core/repositories/AccountRepository';"]);
});

test('repository imports: a changed import of a repository the file already had is not new', () => {
  const cfg = { repositoryGuardedDirs: ['app/'] };
  const diff = [
    'diff --git a/app/s/page.tsx b/app/s/page.tsx',
    '--- a/app/s/page.tsx',
    '+++ b/app/s/page.tsx',
    '@@ -16,2 +16 @@',
    "-import { scheduledTransactionRepository, advanceNextDate } from '@/core/repositories/ScheduledTransactionRepository';",
    "-import { transactionRepository } from '@/core/repositories/TransactionRepository';",
    "+import { scheduledTransactionRepository } from '@/core/repositories/ScheduledTransactionRepository';",
    '@@ -30,0 +29 @@',
    "+import { accountRepository } from '@/core/repositories/AccountRepository';",
  ].join('\n');
  assert.deepEqual(repositoryImports(diff, cfg), ["app/s/page.tsx:29: import { accountRepository } from '@/core/repositories/AccountRepository';"]);
});

test('models: removed and renamed fields are reported, added ones are fine', () => {
  const base = 'export interface Account {\n  id: string;\n  balance: number;\n  isDefault?: boolean;\n}\nexport type Rate = { from: string; to: string };';
  const head = 'export interface Account {\n  id: string;\n  amount: number;\n  isDefault?: boolean;\n  color?: string;\n}\nexport type Rate = { from: string; to: string; at?: Date };';
  assert.deepEqual(removedFields(base, head), ['Account.balance']);
  assert.deepEqual(removedFields(base, base + '\nexport interface New { x: number }'), []);
  assert.deepEqual(removedFields(base, ''), ['Account.id', 'Account.balance', 'Account.isDefault', 'Rate.from', 'Rate.to']);
});

test('models: nested object types do not leak fields', () => {
  const src = 'export interface T {\n  meta: {\n    inner: string;\n  };\n  name: string;\n}';
  assert.deepEqual(removedFields(src, 'export interface T {\n  meta: { other: string };\n  name: string;\n}'), []);
});

test('review verdict: last VERDICT line wins, absent → null', () => {
  assert.equal(parseVerdict('text\nVERDICT: BLOCKING=2\nmore\nVERDICT: BLOCKING=0'), 0);
  assert.equal(parseVerdict('no verdict'), null);
});

test('neutralizeForeignIds keeps only the own ticket id linkable', () => {
  const out = neutralizeForeignIds('TNX-88 ports finance; badges wait for TNX-89 and TNX-101 (see AOT-7).', 'TNX-88');
  assert.equal(out, 'TNX-88 ports finance; badges wait for TNX\u201189 and TNX\u2011101 (see AOT\u20117).');
  assert.ok(!/\bTNX-(89|101)\b/.test(out));
  assert.equal(neutralizeForeignIds('no ids here, utf-8 ok', 'TNX-1'), 'no ids here, utf-8 ok');
});

test('secrets: a private key or service-account JSON in the diff is found; ordinary code is not', () => {
  const key = '-----BEGIN ' + 'PRIVATE KEY-----';
  const diff = [
    '+++ b/server/src/firebase.ts', '@@ -0,0 +1,2 @@', "+const path = process.env.GOOGLE_APPLICATION_CREDENTIALS;", "+const x = 'private' + '_key';",
    '+++ b/server/creds.json', '@@ -0,0 +1,3 @@', '+{', '+  "type": "service' + '_account",', `+  "private` + `_key": "${key}\\n"`,
    '+++ b/server/service-account.json', '@@ -0,0 +1 @@', '+{}',
    '+++ b/server/.env.example', '@@ -0,0 +1 @@', '+PORT=8790',
  ].join('\n');
  const hits = secretFindings(diff);
  assert.deepEqual(hits, [
    'server/creds.json:2: looks like a private key or service-account JSON',
    'server/creds.json:3: looks like a private key or service-account JSON',
    'server/service-account.json: key or env file committed',
  ]);
});
