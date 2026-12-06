#!/usr/bin/env node
// Epic harness: every v2 port epic goes through the same fixed stages.
//   npm run epic -- <stage> TNX-N [options]
//   start → plan → check → visual → review → pr → done      (+ `status`, and `board [--open]`)
// State and evidence live in tmp/epics/TNX-N/ (gitignored). See .claude/skills/port-epic/SKILL.md.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  STAGES, GateError, parseTicketId, slugify, assertCanRun, markStage, assertMergeMode, missingPlanSections, emptyPlanSections,
  section, parseRoutes, parseCriteria, parseEvidence, parseCatalog, componentFindings, repositoryImports,
  removedFields, parseVerdict, short, neutralizeForeignIds, secretFindings,
} from './epic/lib.mjs';
import { renderBoard } from './epic/board.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CFG = JSON.parse(fs.readFileSync(path.join(ROOT, 'scripts/epic/config.json'), 'utf8'));
const LOCAL = readJson(path.join(ROOT, 'tmp/epics/local.json')) || {};

// ---------- small utils ----------

function readJson(p) {
  try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch { return null; }
}

function sh(cmd, args, opts = {}) {
  const r = spawnSync(cmd, args, { cwd: ROOT, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, ...opts });
  if (opts.check !== false && r.status !== 0) {
    throw new GateError(`${cmd} ${args.join(' ')} failed (${r.status}):\n${(r.stderr || r.stdout || '').trim().slice(0, 2000)}`);
  }
  return opts.raw ? r.stdout || '' : (r.stdout || '').trim();
}

const git = (...a) => sh('git', a);
const head = () => git('rev-parse', 'HEAD');
const branch = () => git('rev-parse', '--abbrev-ref', 'HEAD');

function parseArgs(argv) {
  const [stage, id, ...rest] = argv;
  const opts = {};
  for (let i = 0; i < rest.length; i++) {
    const m = /^--([\w-]+)(?:=(.*))?$/.exec(rest[i]);
    if (!m) continue;
    opts[m[1]] = m[2] !== undefined ? m[2] : rest[i + 1] && !rest[i + 1].startsWith('--') ? rest[++i] : true;
  }
  return { stage, id, opts };
}

const dirOf = (id) => path.join(ROOT, 'tmp/epics', id);
const statePath = (id) => path.join(dirOf(id), 'state.json');
const loadState = (id) => readJson(statePath(id));
function saveState(id, s) {
  fs.mkdirSync(dirOf(id), { recursive: true });
  fs.writeFileSync(statePath(id), JSON.stringify(s, null, 2) + '\n');
}

/** Tracked changes (minus local allowDirty) and untracked files in source dirs make the tree dirty. */
function dirtyFiles() {
  const allow = new Set(LOCAL.allowDirty || []);
  // Porcelain lines are "XY path"; keep the raw output so a leading space in XY is not trimmed away.
  const tracked = sh('git', ['status', '--porcelain', '--untracked-files=no'], { raw: true })
    .split('\n').filter(Boolean).map((l) => l.slice(3)).filter((f) => !allow.has(f));
  const untracked = sh('git', ['ls-files', '--others', '--exclude-standard'])
    .split('\n').filter(Boolean)
    .filter((f) => /^(app|components|core|modules|shared|lib|scripts|public|__tests__)\//.test(f) || /^[^/]+\.(json|js|mjs|ts)$/.test(f));
  return [...tracked, ...untracked.map((f) => `${f} (untracked)`)];
}

function requireClean(what) {
  const d = dirtyFiles();
  if (d.length) throw new GateError(`Commit your work before "${what}" — results are tied to a commit. Dirty:\n  ${d.join('\n  ')}`);
}

function requireBranch(state) {
  if (branch() !== state.branch) throw new GateError(`You are on "${branch()}", this epic works on "${state.branch}".`);
}

function log(id, name, text) {
  fs.mkdirSync(dirOf(id), { recursive: true });
  fs.appendFileSync(path.join(dirOf(id), `${name}.log`), text.endsWith('\n') ? text : text + '\n');
}

function readPlan(id) {
  const p = path.join(dirOf(id), 'plan.md');
  return fs.existsSync(p) ? fs.readFileSync(p, 'utf8') : '';
}

// ---------- stages ----------

const stages = {
  start(id, opts) {
    const base = opts.base || CFG.defaultBase;
    const merge = opts.merge || 'review';
    assertMergeMode(merge, base);
    const prev = loadState(id);
    if (prev && !opts.restart) throw new GateError(`Epic ${id} already started on "${prev.branch}". Use --restart to begin again.`);
    requireClean('start');
    let br;
    if (opts.adopt) {
      br = branch();
      if (!br.includes(id)) throw new GateError(`--adopt: current branch "${br}" does not contain ${id}.`);
    } else {
      if (!opts.title) throw new GateError('start needs --title "<ticket title>" (used for the branch and the PR).');
      git('fetch', '-q', 'origin', base);
      git('checkout', '-q', base);
      git('merge', '-q', '--ff-only', `origin/${base}`);
      br = `feat/${id}-${slugify(opts.title)}`;
      git('checkout', '-q', '-b', br);
    }
    const title = opts.title || prev?.title || br.replace(/^.*?\d+-/, '').replace(/-/g, ' ');
    let s = { id, title, base, branch: br, merge, startedAt: new Date().toISOString(), stages: {} };
    s = markStage(s, 'start', { ok: true, sha: head() });
    saveState(id, s);
    const plan = path.join(dirOf(id), 'plan.md');
    if (!fs.existsSync(plan)) fs.copyFileSync(path.join(ROOT, 'scripts/epic/plan-template.md'), plan);
    return `Started ${id} on ${br} (base ${base}, merge ${merge}). Fill ${rel(plan)}, then run "plan".`;
  },

  plan(id, opts, s) {
    const text = readPlan(id);
    const missing = missingPlanSections(text);
    if (missing.length) throw new GateError(`plan.md is missing sections: ${missing.join(', ')}`);
    const empty = emptyPlanSections(text);
    if (empty.length) throw new GateError(`plan.md sections are still empty: ${empty.join(', ')}`);
    const criteria = parseCriteria(text);
    if (!criteria.length) throw new GateError('plan.md «Тікет» has no acceptance criteria ("- [ ] …"). Paste the ticket text.');
    return { result: `Plan ok: ${criteria.length} criteria, ${parseRoutes(text).length} routes.` };
  },

  check(id, opts, s) {
    requireClean('check');
    requireBranch(s);
    const out = [];
    let ok = true;
    fs.rmSync(path.join(dirOf(id), 'check.log'), { force: true });
    for (const c of CFG.checkCommands) {
      const t0 = Date.now();
      const r = spawnSync(c.cmd[0], c.cmd.slice(1), { cwd: ROOT, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
      const line = `${r.status === 0 ? 'PASS' : 'FAIL'} ${c.name} (${Math.round((Date.now() - t0) / 1000)} s)`;
      log(id, 'check', `===== ${line}\n${r.stdout || ''}${r.stderr || ''}`);
      out.push(line);
      if (r.status !== 0) ok = false;
    }
    const base = mergeBase(s);
    const added = git('diff', '--name-only', '--no-renames', '--diff-filter=A', `${base}...HEAD`).split('\n').filter(Boolean);
    const all = git('ls-files').split('\n').filter(Boolean);
    const catalog = parseCatalog(fs.readFileSync(path.join(ROOT, 'CLAUDE.md'), 'utf8'));
    const comp = componentFindings(added, all, catalog, CFG);
    comp.notInCatalog.forEach((f) => out.push(`FAIL component not in CLAUDE.md «Component catalog»: ${f}`));
    comp.duplicates.forEach((d) => out.push(`FAIL duplicate component name: ${d.file} ↔ ${d.existing.join(', ')}`));
    const imports = repositoryImports(git('diff', '-U0', `${base}...HEAD`), CFG);
    imports.forEach((i) => out.push(`FAIL direct core/repositories import (use query hooks): ${i}`));
    const removed = modelChanges(base);
    removed.forEach((f) => out.push(`FAIL model field removed/renamed (additive-only while v2 shares prod Firebase): ${f}`));
    const secrets = secretFindings(git('diff', '-U0', `${base}...HEAD`));
    secrets.forEach((f) => out.push(`FAIL secret in the diff (keys live only on the server): ${f}`));
    if (comp.notInCatalog.length || comp.duplicates.length || imports.length || removed.length || secrets.length) ok = false;
    else out.push('PASS components / repository imports / additive models / no secrets');
    log(id, 'check', out.join('\n'));
    return { ok, result: out.join('\n') };
  },

  async visual(id, opts, s) {
    requireClean('visual');
    requireBranch(s);
    const { runVisual } = await import('./epic/visual.mjs');
    const routes = parseRoutes(readPlan(id));
    fs.rmSync(path.join(dirOf(id), 'visual.log'), { force: true });
    const r = await runVisual({ root: ROOT, dir: dirOf(id), routes, cfg: CFG.visual, log: (t) => { log(id, 'visual', t); console.log(t); } });
    const summary = [
      `${r.ok ? 'PASS' : 'FAIL'} visual: ${routes.length} routes, ${r.failures.length} v2 failures`,
      ...r.failures.map((f) => `  ✗ ${f}`),
      ...r.notes.map((n) => `  · ${n}`),
      `  side-by-side: ${rel(r.htmlPath)}`,
    ].join('\n');
    fs.writeFileSync(path.join(dirOf(id), 'visual-summary.txt'), summary + '\n');
    return { ok: r.ok, result: summary };
  },

  review(id, opts, s) {
    requireClean('review');
    requireBranch(s);
    const base = mergeBase(s);
    const checklist = fs.readFileSync(path.join(ROOT, 'scripts/epic/review-checklist.md'), 'utf8').replaceAll('{base}', base);
    const prompt = `${checklist}\n\n---\n# Plan of this epic (${id}: ${s.title})\n\n${readPlan(id)}`;
    const args = ['-p', '--output-format', 'text', '--allowedTools', CFG.review.allowedTools, ...(CFG.review.extraArgs || [])];
    if (CFG.review.model) args.push('--model', CFG.review.model);
    console.log(`Running independent reviewer (${CFG.review.cmd} -p, clean context)…`);
    const r = spawnSync(CFG.review.cmd, args, { cwd: ROOT, input: prompt, encoding: 'utf8', timeout: CFG.review.timeoutMs, maxBuffer: 64 * 1024 * 1024 });
    const text = (r.stdout || '').trim();
    fs.writeFileSync(path.join(dirOf(id), 'review.md'), `# Review ${id} @ ${short(head())}\n\n${text}\n`);
    if (r.status !== 0) throw new GateError(`Reviewer failed (exit ${r.status}): ${(r.stderr || '').slice(0, 1000)}`);
    const blocking = parseVerdict(text);
    if (blocking === null) return { ok: false, result: 'FAIL reviewer output has no "VERDICT: BLOCKING=<n>" line — see review.md' };
    return { ok: blocking === 0, result: `${blocking === 0 ? 'PASS' : 'FAIL'} review: ${blocking} blocking finding(s) — ${rel(path.join(dirOf(id), 'review.md'))}` };
  },

  pr(id, opts, s) {
    requireClean('pr');
    requireBranch(s);
    const plan = readPlan(id);
    const criteria = parseCriteria(plan);
    const evidence = parseEvidence(plan);
    if (evidence.length !== criteria.length) {
      throw new GateError(`plan.md «Докази» has ${evidence.length} lines for ${criteria.length} criteria — one evidence line per criterion, same order.`);
    }
    git('push', '-q', '-u', 'origin', s.branch);
    const title = `${id}: ${s.title}`;
    let url = sh('gh', ['pr', 'view', s.branch, '--json', 'url', '-q', '.url'], { check: false });
    if (!url) {
      const body = `${neutralizeForeignIds(section(plan, '## Підсумок'), id)}\n\nTask: ${id}\n\n🤖 Generated with [Claude Code](https://claude.com/claude-code)`;
      url = sh('gh', ['pr', 'create', '--base', s.base, '--head', s.branch, '--title', title, '--body', body]).split('\n').pop();
    }
    let mergeNote = 'Merge mode: review — waits for the user\'s approval.';
    if (s.merge === 'auto') {
      const r = spawnSync('gh', ['pr', 'merge', url, '--auto', '--squash'], { cwd: ROOT, encoding: 'utf8' });
      mergeNote = r.status === 0 ? 'Merge mode: auto — GitHub auto-merge enabled (merges after green CI).' : `Merge mode: auto — could not enable auto-merge: ${(r.stderr || '').trim()}`;
    }
    const report = buildReport(id, s, plan, url, criteria, evidence);
    fs.writeFileSync(path.join(dirOf(id), 'report.md'), report);
    return { result: `PR: ${url}\n${mergeNote}\nKaneo report: ${rel(path.join(dirOf(id), 'report.md'))} — post it as a comment on ${id} now.`, extra: { pr: url } };
  },

  done(id, opts, s) {
    const st = sh('gh', ['pr', 'view', s.pr || s.branch, '--json', 'state', '-q', '.state'], { check: false });
    if (st !== 'MERGED') throw new GateError(`PR is not merged yet (state: ${st || 'unknown'}).`);
    if (dirtyFiles().length === 0) {
      git('checkout', '-q', s.base);
      git('pull', '-q', '--ff-only');
      sh('git', ['branch', '-D', s.branch], { check: false });
    }
    return { result: `Done. ${id} merged into ${s.base}. Update HANDOFF; Kaneo moves the task to Done on merge (check it).` };
  },
};

function mergeBase(s) {
  sh('git', ['fetch', '-q', 'origin', s.base], { check: false });
  return git('merge-base', `origin/${s.base}`, 'HEAD');
}

function modelChanges(base) {
  const dir = CFG.modelsDir;
  const files = git('ls-tree', '-r', '--name-only', base, `${dir}/`).split('\n').filter((f) => /\.ts$/.test(f));
  const removed = [];
  for (const f of files) {
    const before = sh('git', ['show', `${base}:${f}`], { check: false });
    const after = fs.existsSync(path.join(ROOT, f)) ? fs.readFileSync(path.join(ROOT, f), 'utf8') : '';
    removedFields(before, after).forEach((x) => removed.push(`${f}: ${x}`));
  }
  return removed;
}

function buildReport(id, s, plan, url, criteria, evidence) {
  const read = (n) => { try { return fs.readFileSync(path.join(dirOf(id), n), 'utf8').trim(); } catch { return ''; } };
  const checkLines = read('check.log').split('\n').filter((l) => /^(PASS|FAIL) /.test(l));
  const review = read('review.md');
  const blocking = parseVerdict(review);
  return `## Готово до рев'ю
PR: ${url}

## Що зроблено
${section(plan, '## Підсумок')}

## Критерії прийняття
${criteria.map((c, i) => `- [x] ${c} — доказ: ${evidence[i]}`).join('\n')}

## Перевірки harness (коміт ${short(s.stages.check?.sha)})
${checkLines.map((l) => `- ${l}`).join('\n')}
- ${read('visual-summary.txt').split('\n')[0] || 'visual: —'}
- Незалежне рев'ю (\`claude -p\`): ${blocking} блокуючих зауважень

## Відхилення / не зроблено
${section(plan, '## Відхилення') || 'немає'}

## Як перевірити за 2 хвилини
1. \`git fetch && git checkout ${s.branch}\`
2. \`npm run epic -- status ${id}\`
3. Відкрити PR-прев'ю Vercel і пройти маршрути з плану
`;
}

function rel(p) {
  return path.relative(ROOT, p);
}

function status(id) {
  const s = loadState(id);
  if (!s) return `${id}: not started.`;
  const hs = head();
  const lines = STAGES.map((st) => {
    const x = s.stages[st];
    if (!x) return `  ·  ${st}`;
    const stale = x.sha && ['check', 'visual', 'review'].includes(st) && x.sha !== hs ? ` (stale: ${short(x.sha)} ≠ HEAD ${short(hs)})` : '';
    return `  ${x.ok ? '✓' : '✗'}  ${st}${x.sha ? ' @' + short(x.sha) : ''}${stale}`;
  });
  return `${id} "${s.title}" — branch ${s.branch}, base ${s.base}, merge ${s.merge}${s.pr ? `, PR ${s.pr}` : ''}\n${lines.join('\n')}`;
}

// ---------- board ----------

const boardPath = () => path.join(ROOT, 'tmp/epics/board.html');

function readText(p) {
  try { return fs.readFileSync(p, 'utf8'); } catch { return null; }
}

/** Everything the board shows, read from tmp/epics/ and git. Rendering lives in epic/board.mjs. */
function collectEpics() {
  const root = path.join(ROOT, 'tmp/epics');
  if (!fs.existsSync(root)) return [];
  return fs.readdirSync(root, { withFileTypes: true })
    .filter((d) => d.isDirectory() && /^[A-Z]+-\d+$/.test(d.name))
    .map((d) => {
      const dir = path.join(root, d.name);
      const state = readJson(path.join(dir, 'state.json'));
      const head = state?.branch
        ? sh('git', ['rev-parse', '--verify', '-q', `refs/heads/${state.branch}`], { check: false }) || null
        : null;
      return {
        id: d.name,
        state,
        head,
        hasVisualHtml: fs.existsSync(path.join(dir, 'visual.html')),
        files: {
          plan: readText(path.join(dir, 'plan.md')),
          checkLog: readText(path.join(dir, 'check.log')),
          visualSummary: readText(path.join(dir, 'visual-summary.txt')),
          review: readText(path.join(dir, 'review.md')),
          report: readText(path.join(dir, 'report.md')),
        },
      };
    });
}

function writeBoard() {
  const html = renderBoard(collectEpics(), new Date(), { checkNames: CFG.checkCommands.map((c) => c.name) });
  fs.mkdirSync(path.dirname(boardPath()), { recursive: true });
  fs.writeFileSync(boardPath(), html);
  return boardPath();
}

/** Refresh the board after a stage; a board problem must never fail the stage. */
function refreshBoard() {
  try {
    writeBoard();
  } catch (e) {
    console.error(`(board not updated: ${e.message})`);
  }
}

function board(opts) {
  const file = writeBoard();
  console.log(`Board: ${rel(file)}`);
  if (opts.open) {
    const opener = process.platform === 'darwin' ? 'open' : process.platform === 'win32' ? 'explorer' : 'xdg-open';
    spawnSync(opener, [file], { stdio: 'ignore' });
  }
}

// ---------- main ----------

async function main() {
  const { stage, id: rawId, opts } = parseArgs(process.argv.slice(2));
  if (!stage || stage === 'help' || opts.help) {
    console.log('Usage: npm run epic -- <start|plan|check|visual|review|pr|done|status> TNX-N [options]\n' +
      '       npm run epic -- board [--open]\n' +
      '  start  --title "<title>" [--base v2|main] [--merge review|auto] [--adopt] [--restart]\n' +
      '  board  writes tmp/epics/board.html (every epic, stage pipeline, checks, review); --open opens it');
    return;
  }
  if (stage === 'board') return board({ open: rawId === '--open' || !!opts.open });
  const id = parseTicketId(rawId);
  if (stage === 'status') return console.log(status(id));
  if (stage === 'start') {
    console.log(stages.start(id, opts));
    return refreshBoard();
  }
  const s = loadState(id);
  const sha = head();
  assertCanRun(s, stage, sha);
  if (!stages[stage]) throw new GateError(`Unknown stage "${stage}".`);
  const r = await stages[stage](id, opts, s);
  const ok = r.ok !== false;
  let next = markStage(s, stage, { ok, sha });
  if (r.extra) next = { ...next, ...r.extra };
  saveState(id, next);
  refreshBoard();
  console.log(r.result);
  if (!ok) {
    console.error(`\n✗ ${stage} failed for ${id}. Fix, commit, and run it again.`);
    process.exit(1);
  }
  const after = STAGES[STAGES.indexOf(stage) + 1];
  console.log(`\n✓ ${stage} passed @${short(sha)}.${after ? ` Next: npm run epic -- ${after} ${id}` : ''}`);
}

main().catch((e) => {
  console.error(e instanceof GateError ? `✗ ${e.message}` : e);
  process.exit(e instanceof GateError ? 2 : 1);
});
