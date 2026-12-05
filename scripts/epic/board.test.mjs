// Self-tests for the board renderer: npm run test:epic
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { renderBoard, stageStatus, checkLines, reviewSummary, prUrl, esc } from './board.mjs';

const NOW = new Date('2026-12-05T12:00:00Z');
const at = '2026-12-05T10:00:00.000Z';

function epic(over = {}) {
  return {
    id: 'TNX-1',
    head: 'bbb',
    hasVisualHtml: false,
    state: {
      id: 'TNX-1', title: 'Accounts', base: 'v2', branch: 'feat/TNX-1-accounts', merge: 'review', startedAt: at,
      stages: {
        start: { ok: true, sha: 'aaa', at },
        plan: { ok: true, sha: 'aaa', at },
        check: { ok: true, sha: 'aaa', at },
        visual: { ok: false, sha: 'bbb', at },
      },
    },
    files: {},
    ...over,
  };
}

test('stage status: stale when a SHA-bound stage ran on another commit than HEAD', () => {
  assert.equal(stageStatus('check', { ok: true, sha: 'aaa' }, 'bbb'), 'stale');
  assert.equal(stageStatus('check', { ok: true, sha: 'bbb' }, 'bbb'), 'passed');
  assert.equal(stageStatus('plan', { ok: true, sha: 'aaa' }, 'bbb'), 'passed', 'plan is not SHA-bound');
  assert.equal(stageStatus('visual', { ok: false, sha: 'aaa' }, 'bbb'), 'failed');
  assert.equal(stageStatus('review', undefined, 'bbb'), 'none');
  assert.equal(stageStatus('check', { ok: true, sha: 'aaa' }, null), 'passed', 'branch gone → not stale');
});

test('board: stale and failed pills are rendered, branch gone is shown', () => {
  const html = renderBoard([epic()], NOW);
  assert.match(html, /class="pill stale" title="check: stale @aaa ≠ HEAD bbb"/);
  assert.match(html, /class="pill failed" title="visual: failed @bbb"/);
  assert.match(html, /class="pill none" title="review: not run"/);
  const gone = renderBoard([epic({ head: null })], NOW);
  assert.match(gone, /branch gone/);
  assert.doesNotMatch(gone, /pill stale/);
});

test('board: everything from epic files is HTML-escaped', () => {
  const e = epic();
  e.state.title = '<script>alert(1)</script>';
  e.state.branch = 'feat/"><img src=x onerror=alert(2)>';
  e.state.stages.plan.note = '<b>note</b>';
  e.files = {
    review: '# Review\n<script>alert(3)</script>\nISSUE (blocking)\nVERDICT: BLOCKING=1\n',
    plan: '## Тікет\n- [ ] <i>crit</i>\n\n## Докази\n- <svg onload=alert(4)>\n',
    checkLog: 'PASS <script>x</script> (1 s)\nPASS components / repository imports / additive models <u>\n',
    visualSummary: 'FAIL visual: <iframe>\n',
  };
  const html = renderBoard([e], NOW);
  assert.equal((html.match(/<script/g) || []).length, 1, 'only the board\'s own script tag');
  for (const bad of ['<img', '<b>note', '<i>crit', '<svg', '<iframe', '<u>']) assert.ok(!html.includes(bad), `${bad} leaked`);
  assert.match(html, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
  assert.match(html, /&lt;svg onload=alert\(4\)&gt;/);
  assert.equal(esc(`<a href="x">'&`), '&lt;a href=&quot;x&quot;&gt;&#39;&amp;');
});

test('board: non-http PR urls are not linked', () => {
  assert.equal(prUrl(epic({ state: { pr: 'javascript:alert(1)' } })), null);
  assert.equal(prUrl(epic({ files: { report: 'x\nPR: https://github.com/o/r/pull/7\n' } })), 'https://github.com/o/r/pull/7');
});

test('board: a missing review.md, plan.md and check.log are handled', () => {
  const html = renderBoard([epic({ files: {} })], NOW);
  assert.match(html, /No review\.md yet/);
  assert.match(html, /No plan\.md/);
  assert.match(html, /No check\.log yet/);
  assert.equal(reviewSummary(null), null);
  assert.doesNotThrow(() => renderBoard([{ id: 'TNX-2', state: null, head: null, files: {} }], NOW));
  assert.match(renderBoard([], NOW), /No epics yet/);
});

test('review summary: verdict and issue counts', () => {
  const r = reviewSummary('ISSUE (blocking)\nx\nISSUE (non-blocking)\nISSUE (blocking)\nVERDICT: BLOCKING=2\n');
  assert.deepEqual(r, { verdict: 2, blocking: 2, nonBlocking: 1 });
  assert.equal(reviewSummary('no verdict').verdict, null);
});

test('check lines: harness lines only, jest suites and section headers dropped', () => {
  const log = [
    '===== PASS type-check (2 s)', 'PASS __tests__/a.test.ts', 'FAIL __tests__/b.test.ts',
    'PASS type-check (2 s)', 'FAIL lint (3 s)', 'PASS other-tool (1 s)',
    'FAIL component not in CLAUDE.md «Component catalog»: components/x.tsx',
    'PASS components / repository imports / additive models',
  ].join('\n');
  const lines = checkLines(log, ['type-check', 'lint']);
  assert.deepEqual(lines.map((l) => `${l.ok ? 'PASS' : 'FAIL'} ${l.text}`), [
    'PASS type-check (2 s)', 'FAIL lint (3 s)',
    'FAIL component not in CLAUDE.md «Component catalog»: components/x.tsx',
    'PASS components / repository imports / additive models',
  ]);
});

test('board: acceptance criteria are paired with their evidence', () => {
  const e = epic({ files: { plan: '## Тікет\n- [ ] One\n- [ ] Two\n\n## Докази\n- proof one\n' } });
  const html = renderBoard([e], NOW);
  assert.match(html, /One<\/div><div class="evidence">proof one/);
  assert.match(html, /Two<\/div><div class="evidence muted">no evidence yet/);
});

test('board: done epics are marked for the filter and listed after active ones', () => {
  const e = epic();
  e.state.stages = { done: { ok: true, sha: 'aaa', at } };
  assert.match(renderBoard([e, epic({ id: 'TNX-3' })], NOW), /data-done="0"[\s\S]*data-done="1"/);
});
