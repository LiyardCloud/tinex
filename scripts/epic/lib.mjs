// Pure helpers for the epic harness (no git, no processes) — covered by lib.test.mjs.

export const STAGES = ['start', 'plan', 'check', 'visual', 'review', 'pr', 'done'];

/** Stages whose result is tied to the commit they ran on. A new commit invalidates them. */
export const SHA_BOUND = ['check', 'visual', 'review'];

export const PLAN_SECTIONS = ['## Тікет', '## Підсумок', '## Файли', '## Компоненти', '## Маршрути', '## Докази'];

export class GateError extends Error {}

export function parseTicketId(id) {
  const m = /^([A-Z]+)-(\d+)$/.exec(String(id || '').trim().toUpperCase());
  if (!m) throw new GateError(`Ticket id must look like TNX-87, got "${id}"`);
  return `${m[1]}-${m[2]}`;
}

/**
 * Kaneo's GitHub integration moves every ticket whose id appears in PR text. Keep only `ownId`
 * linkable: other ids get a non-breaking hyphen (U+2011), so they read the same but do not match.
 */
export function neutralizeForeignIds(text, ownId) {
  return String(text).replace(/\b([A-Z][A-Z0-9]+)-(\d+)\b/g, (m, key, num) => (`${key}-${num}` === ownId ? m : `${key}\u2011${num}`));
}

export function slugify(text) {
  return String(text)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .split('-')
    .slice(0, 6)
    .join('-');
}

/**
 * Throws a GateError when `stage` may not run yet.
 * Rules: every earlier stage must have passed; check/visual/review and pr also need the
 * sha-bound stages before them to have passed on the current HEAD.
 */
export function assertCanRun(state, stage, headSha) {
  const idx = STAGES.indexOf(stage);
  if (idx < 0) throw new GateError(`Unknown stage "${stage}". Stages: ${STAGES.join(' → ')}`);
  if (stage === 'start') return;
  if (!state) throw new GateError(`No state for this epic. Run "start" first.`);
  for (const prev of STAGES.slice(0, idx)) {
    const s = state.stages?.[prev];
    if (!s?.ok) throw new GateError(`Stage "${prev}" has not passed yet. Run it before "${stage}".`);
    if (SHA_BOUND.includes(prev) && stage !== 'done' && s.sha !== headSha) {
      throw new GateError(
        `Stage "${prev}" passed on ${short(s.sha)}, but HEAD is ${short(headSha)}. ` +
          `Re-run ${SHA_BOUND.slice(0, SHA_BOUND.indexOf(prev) + 1).join(', ')} on the current commit.`,
      );
    }
  }
}

export function markStage(state, stage, { ok, sha, note } = {}) {
  const next = { ...state, stages: { ...(state.stages || {}) } };
  next.stages[stage] = { ok: !!ok, sha: sha || null, at: new Date().toISOString(), ...(note ? { note } : {}) };
  // A failed or re-run stage invalidates everything after it.
  for (const later of STAGES.slice(STAGES.indexOf(stage) + 1)) {
    if (later !== 'done') delete next.stages[later];
  }
  return next;
}

export function assertMergeMode(mode, base) {
  if (!['review', 'auto'].includes(mode)) throw new GateError(`--merge must be "review" or "auto", got "${mode}"`);
  if (mode === 'auto' && base === 'main') {
    throw new GateError('--merge=auto is not allowed for epics with base "main": those always need the user\'s review.');
  }
}

// ---------- plan.md ----------

export function missingPlanSections(text) {
  return PLAN_SECTIONS.filter((h) => !new RegExp(`^${escapeRe(h)}\\s*$`, 'm').test(text));
}

export function section(text, heading) {
  const re = new RegExp(`^${escapeRe(heading)}\\s*$`, 'm');
  const m = re.exec(text);
  if (!m) return '';
  const rest = text.slice(m.index + m[0].length);
  const end = rest.search(/^## /m);
  return (end < 0 ? rest : rest.slice(0, end)).replace(/<!--[\s\S]*?-->/g, '').trim();
}

/** Plan sections that must have content before `plan` passes («Докази» is filled later, before `pr`). */
export function emptyPlanSections(text) {
  return PLAN_SECTIONS.filter((h) => h !== '## Докази' && !section(text, h));
}

/** Routes for `visual`: lines like "- /accounts" or "- /dashboard | /" (v2 path | prototype path). */
export function parseRoutes(planText) {
  return section(planText, '## Маршрути')
    .split('\n')
    .map((l) => /^\s*-\s*(\/\S*)(?:\s*\|\s*(\/\S*))?/.exec(l))
    .filter(Boolean)
    .map((m) => ({ v2: m[1], prototype: m[2] || m[1] }));
}

/** Acceptance criteria from the ticket text: "- [ ] Title". */
export function parseCriteria(planText) {
  return section(planText, '## Тікет')
    .split('\n')
    .map((l) => /^\s*-\s*\[[ xX]\]\s*(.+?)\s*$/.exec(l))
    .filter(Boolean)
    .map((m) => m[1]);
}

/** Evidence lines in "## Докази": one bullet per criterion, in the same order. */
export function parseEvidence(planText) {
  return section(planText, '## Докази')
    .split('\n')
    .map((l) => /^\s*-\s*(.+?)\s*$/.exec(l))
    .filter(Boolean)
    .map((m) => m[1])
    .filter((t) => !/^(todo|—|-|\.\.\.)$/i.test(t));
}

// ---------- component catalog ----------

/** Paths in backticks inside the "## Component catalog" section of CLAUDE.md. */
export function parseCatalog(claudeMd) {
  const body = section(claudeMd, '## Component catalog');
  return [...body.matchAll(/`([^`\s]+\.(?:tsx|jsx|ts))`/g)].map((m) => m[1]);
}

export function isComponentPath(p, cfg) {
  if ((cfg.componentExclude || []).some((x) => p.startsWith(x))) return false;
  return new RegExp(cfg.componentPattern).test(p) && !/\/index\.(t|j)sx?$/.test(p) && !/\.test\./.test(p);
}

export function componentKey(p) {
  const base = p.split('/').pop().replace(/\.(tsx|jsx|ts|js)$/, '');
  return base.toLowerCase().replace(/[^a-z0-9]/g, '');
}

/**
 * New component files not in the catalog, and new files whose name repeats an existing component.
 * Files in `cfg.legacyComponentDirs` (the old kit the v2 kit replaces) do not count as twins.
 */
export function componentFindings(addedFiles, allFiles, catalog, cfg) {
  const legacy = cfg.legacyComponentDirs || [];
  const added = addedFiles.filter((p) => isComponentPath(p, cfg));
  const existing = allFiles.filter((p) => isComponentPath(p, cfg) && !legacy.some((d) => p.startsWith(d)));
  const notInCatalog = added.filter((p) => !catalog.includes(p));
  const duplicates = [];
  for (const p of added) {
    const twins = existing.filter((q) => q !== p && componentKey(q) === componentKey(p));
    if (twins.length) duplicates.push({ file: p, existing: twins });
  }
  return { notInCatalog, duplicates };
}

// ---------- repository imports ----------

const repoModule = (line) => /core\/repositories\/[\w./-]+/.exec(line)?.[0] ?? null;

/**
 * Added diff lines (unified diff, -U0) that import core/repositories from app/ or a components dir.
 * A changed import of a repository the file already imported (a removed line with the same module) is not new:
 * legacy screens may be edited until their port.
 */
export function repositoryImports(diffText, cfg) {
  const hits = [];
  const removed = new Map();
  let file = null;
  let oldFile = null;
  let line = 0;
  for (const raw of diffText.split('\n')) {
    if (raw.startsWith('--- ')) {
      oldFile = raw.startsWith('--- a/') ? raw.slice(6) : null;
      continue;
    }
    if (raw.startsWith('+++ ')) {
      file = raw.startsWith('+++ b/') ? raw.slice(6) : null;
      continue;
    }
    const h = /^@@ -\d+(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(raw);
    if (h) {
      line = Number(h[1]);
      continue;
    }
    if (raw.startsWith('-') && oldFile && /\b(from|import|require)\b/.test(raw)) {
      const mod = repoModule(raw);
      if (mod) removed.set(oldFile, (removed.get(oldFile) ?? new Set()).add(mod));
      continue;
    }
    if (!file) continue;
    if (raw.startsWith('+')) {
      const guarded = (cfg.repositoryGuardedDirs || []).some((d) => file.startsWith(d)) || /(^|\/)components\//.test(file);
      if (guarded && /core\/repositories/.test(raw) && /\b(from|import|require)\b/.test(raw)) {
        hits.push({ file, mod: repoModule(raw), text: `${file}:${line}: ${raw.slice(1).trim()}` });
      }
      line += 1;
    }
  }
  return hits.filter((h) => !(h.mod && removed.get(h.file)?.has(h.mod))).map((h) => h.text);
}

// ---------- secrets ----------

// Built from parts so this file never matches its own patterns.
const SECRET_LINE = [
  new RegExp('"private' + '_key"\\s*:'),
  new RegExp('-----BEGIN [A-Z ]*PRIVATE' + ' KEY-----'),
  new RegExp('"type"\\s*:\\s*"service' + '_account"'),
];
const SECRET_FILE = /(^|\/)(service-account[^/]*\.json|[^/]*-firebase-adminsdk-[^/]*\.json|[^/]*\.pem|\.env(\.[^/]*)?)$/;

/**
 * Secrets in a unified diff (-U0): added lines with a private key or a service-account JSON, and added files
 * whose name is a key file. Returns "file:line: reason" strings.
 */
export function secretFindings(diffText) {
  const hits = [];
  let file = null;
  let line = 0;
  for (const raw of diffText.split('\n')) {
    if (raw.startsWith('+++ ')) {
      file = raw.startsWith('+++ b/') ? raw.slice(6) : null;
      if (file && SECRET_FILE.test(file) && !/\.env\.example$/.test(file)) hits.push(`${file}: key or env file committed`);
      continue;
    }
    const h = /^@@ -\d+(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(raw);
    if (h) {
      line = Number(h[1]);
      continue;
    }
    if (!file || raw.startsWith('-')) continue;
    if (raw.startsWith('+')) {
      if (SECRET_LINE.some((re) => re.test(raw))) hits.push(`${file}:${line}: looks like a private key or service-account JSON`);
      line += 1;
    }
  }
  return hits;
}

// ---------- model fields ----------

/** { InterfaceName: Set(fields) } for `interface X {…}` and `type X = {…}` declarations. */
export function modelFields(source) {
  const out = {};
  const re = /(?:interface\s+([A-Za-z_$][\w$]*)[^{=]*\{|type\s+([A-Za-z_$][\w$]*)\s*=\s*\{)/g;
  let m;
  while ((m = re.exec(source))) {
    const name = m[1] || m[2];
    let depth = 1;
    let i = re.lastIndex;
    let buf = '';
    const fields = new Set();
    for (; i < source.length && depth > 0; i++) {
      const c = source[i];
      if (c === '{') depth++;
      else if (c === '}') depth--;
      if (depth === 1 && (c === '\n' || c === ';' || c === ',')) {
        const f = /^\s*(?:readonly\s+)?['"]?([A-Za-z_$][\w$]*)['"]?\??\s*:/.exec(buf);
        if (f) fields.add(f[1]);
        buf = '';
      } else if (depth === 1) buf += c;
    }
    const f = /^\s*(?:readonly\s+)?['"]?([A-Za-z_$][\w$]*)['"]?\??\s*:/.exec(buf);
    if (f) fields.add(f[1]);
    out[name] = new Set([...(out[name] || []), ...fields]);
    re.lastIndex = i;
  }
  return out;
}

/** Fields present in base but missing in head ("Account.balance"). A removed interface lists all its fields. */
export function removedFields(baseSource, headSource) {
  const before = modelFields(baseSource || '');
  const after = modelFields(headSource || '');
  const removed = [];
  for (const [name, fields] of Object.entries(before)) {
    for (const f of fields) if (!after[name]?.has(f)) removed.push(`${name}.${f}`);
  }
  return removed;
}

// ---------- review ----------

/** Number of blocking findings from the reviewer's last "VERDICT: BLOCKING=<n>" line; null if absent. */
export function parseVerdict(text) {
  const all = [...String(text).matchAll(/^VERDICT:\s*BLOCKING\s*=\s*(\d+)\s*$/gm)];
  return all.length ? Number(all[all.length - 1][1]) : null;
}

// ---------- misc ----------

export function short(sha) {
  return sha ? String(sha).slice(0, 7) : 'none';
}

function escapeRe(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
