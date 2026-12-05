// Pure renderer for the epic board (tmp/epics/board.html). No fs, no git — epic.mjs gathers the data.
// Covered by board.test.mjs.
import { STAGES, SHA_BOUND, parseCriteria, parseEvidence, parseVerdict, short } from './lib.mjs';

/**
 * @typedef {object} EpicData
 * @property {string} id                 "TNX-87"
 * @property {object|null} state         state.json, or null when it is missing/unreadable
 * @property {string|null} head          current HEAD of state.branch; null when the branch is gone
 * @property {{plan?: string|null, checkLog?: string|null, visualSummary?: string|null,
 *             review?: string|null, report?: string|null}} files   raw file contents (null = missing)
 * @property {boolean} [hasVisualHtml]   TNX-N/visual.html exists
 */

export function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

/** 'passed' | 'failed' | 'stale' | 'none'. Stale = a SHA-bound stage that ran on another commit than the branch HEAD. */
export function stageStatus(stage, rec, head) {
  if (!rec) return 'none';
  if (!rec.ok) return 'failed';
  if (SHA_BOUND.includes(stage) && head && rec.sha && rec.sha !== head) return 'stale';
  return 'passed';
}

const HARNESS_PREFIXES = [
  'components / repository imports / additive models',
  'component not in CLAUDE.md',
  'duplicate component name:',
  'direct core/repositories import',
  'model field removed/renamed',
];

/**
 * Harness check lines from check.log: "PASS|FAIL <name> (<n> s)" for the configured check names
 * (any name when `checkNames` is not given) plus the components/repository/models lines.
 * Jest suite lines ("PASS __tests__/…") and the "===== " section headers are dropped. Last run wins per line.
 */
export function checkLines(log, checkNames) {
  const out = [];
  for (const line of String(log || '').split('\n')) {
    const m = /^(PASS|FAIL) (.+?)\s*$/.exec(line);
    if (!m) continue;
    const rest = m[2];
    const named = /^([\w-]+) \((\d+) s\)$/.exec(rest);
    const isCheck = named && (!checkNames || checkNames.includes(named[1]));
    if (isCheck || HARNESS_PREFIXES.some((p) => rest.startsWith(p))) {
      if (!out.some((o) => o.text === rest && o.ok === (m[1] === 'PASS'))) out.push({ ok: m[1] === 'PASS', text: rest });
    }
  }
  return out;
}

/** { blocking, nonBlocking, verdict } from review.md; null when there is no review. */
export function reviewSummary(text) {
  if (text == null) return null;
  const issues = [...String(text).matchAll(/^\W*ISSUE\s*\((blocking|non-blocking)\)/gim)].map((m) => m[1].toLowerCase());
  return {
    verdict: parseVerdict(text),
    blocking: issues.filter((i) => i === 'blocking').length,
    nonBlocking: issues.filter((i) => i === 'non-blocking').length,
  };
}

export function prUrl(epic) {
  const url = epic.state?.pr || /^PR:\s*(\S+)/m.exec(epic.files?.report || '')?.[1] || null;
  return url && /^https?:\/\//.test(url) ? url : null;
}

export function isDone(epic) {
  return !!epic.state?.stages?.done?.ok;
}

export function lastUpdated(epic) {
  const s = epic.state || {};
  const times = [s.startedAt, ...Object.values(s.stages || {}).map((x) => x?.at)].filter(Boolean).map((t) => Date.parse(t)).filter((t) => !Number.isNaN(t));
  return times.length ? new Date(Math.max(...times)) : null;
}

// ---------- formatting ----------

const ICON = { passed: '✓', failed: '✗', stale: '↻', none: '·' };
const LABEL = { passed: 'passed', failed: 'failed', stale: 'stale', none: 'not run' };

function fmtTime(date) {
  if (!date) return '—';
  const d = date instanceof Date ? date : new Date(date);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toISOString().slice(0, 16).replace('T', ' ') + ' UTC';
}

function ago(date, now) {
  if (!date) return '';
  const min = Math.round((now.getTime() - date.getTime()) / 60000);
  if (min < 1) return 'just now';
  if (min < 60) return `${min} min ago`;
  const h = Math.round(min / 60);
  if (h < 48) return `${h} h ago`;
  return `${Math.round(h / 24)} d ago`;
}

function pills(epic) {
  const st = epic.state?.stages || {};
  return `<ol class="pipeline" aria-label="Stages">${STAGES.map((stage) => {
    const status = stageStatus(stage, st[stage], epic.head);
    const rec = st[stage];
    const tip = `${stage}: ${LABEL[status]}${rec?.sha ? ` @${short(rec.sha)}` : ''}${status === 'stale' ? ` ≠ HEAD ${short(epic.head)}` : ''}`;
    return `<li class="pill ${status}" title="${esc(tip)}"><span aria-hidden="true">${ICON[status]}</span> ${esc(stage)}<span class="sr"> ${LABEL[status]}</span></li>`;
  }).join('')}</ol>`;
}

function prLink(epic) {
  const url = prUrl(epic);
  if (!url) return '<span class="muted">—</span>';
  const num = /\/pull\/(\d+)/.exec(url)?.[1];
  return `<a href="${esc(url)}" target="_blank" rel="noopener">${num ? `#${esc(num)}` : 'PR'}</a>`;
}

function headCell(epic) {
  if (!epic.state?.branch) return '<span class="muted">—</span>';
  return epic.head ? `<code class="headsha" title="branch HEAD">@${esc(short(epic.head))}</code>` : '<span class="warn">branch gone</span>';
}

// ---------- detail sections ----------

function stagesTable(epic) {
  const st = epic.state?.stages || {};
  const rows = STAGES.map((stage) => {
    const rec = st[stage];
    const status = stageStatus(stage, rec, epic.head);
    return `<tr><td><span class="dot ${status}" aria-hidden="true">${ICON[status]}</span> ${esc(stage)}</td>` +
      `<td class="${status}">${LABEL[status]}</td>` +
      `<td>${rec?.sha ? `<code>${esc(short(rec.sha))}</code>` : '<span class="muted">—</span>'}</td>` +
      `<td>${rec ? esc(fmtTime(rec.at)) : '<span class="muted">—</span>'}</td>` +
      `<td>${rec?.note ? esc(rec.note) : ''}</td></tr>`;
  }).join('');
  return `<div class="scroll"><table class="stages"><thead><tr><th>Stage</th><th>Status</th><th>SHA</th><th>At</th><th>Note</th></tr></thead><tbody>${rows}</tbody></table></div>`;
}

function checksBlock(epic, checkNames) {
  const lines = checkLines(epic.files?.checkLog, checkNames);
  if (!lines.length) return '<p class="muted">No check.log yet.</p>';
  return `<ul class="checks">${lines.map((l) => `<li class="${l.ok ? 'passed' : 'failed'}"><b>${l.ok ? 'PASS' : 'FAIL'}</b> ${esc(l.text)}</li>`).join('')}</ul>`;
}

function visualBlock(epic) {
  const summary = epic.files?.visualSummary;
  const link = epic.hasVisualHtml ? `<p><a href="${esc(epic.id)}/visual.html">Open side-by-side ${esc(epic.id)}/visual.html</a></p>` : '';
  if (!summary) return `<p class="muted">No visual run yet.</p>${link}`;
  return `<pre>${esc(summary.trim())}</pre>${link}`;
}

function reviewBlock(epic) {
  const r = reviewSummary(epic.files?.review);
  if (!r) return '<p class="muted">No review.md yet.</p>';
  const verdict = r.verdict === null
    ? '<span class="failed">no VERDICT line</span>'
    : `<span class="${r.verdict === 0 ? 'passed' : 'failed'}">VERDICT: BLOCKING=${r.verdict}</span>`;
  return `<p class="verdict">${verdict} · ${r.blocking} blocking · ${r.nonBlocking} non-blocking issue${r.nonBlocking === 1 ? '' : 's'}</p>` +
    `<details class="raw"><summary>review.md</summary><pre>${esc(epic.files.review.trim())}</pre></details>`;
}

function criteriaBlock(epic) {
  const plan = epic.files?.plan;
  if (!plan) return '<p class="muted">No plan.md.</p>';
  const criteria = parseCriteria(plan);
  if (!criteria.length) return '<p class="muted">plan.md has no acceptance criteria yet.</p>';
  const evidence = parseEvidence(plan);
  return `<ol class="criteria">${criteria.map((c, i) => `<li><div class="crit">${esc(c)}</div>${evidence[i]
    ? `<div class="evidence">${esc(evidence[i])}</div>`
    : '<div class="evidence muted">no evidence yet</div>'}</li>`).join('')}</ol>`;
}

function epicRow(epic, now, checkNames) {
  const s = epic.state || {};
  const done = isDone(epic);
  const updated = lastUpdated(epic);
  return `<details class="epic" data-done="${done ? '1' : '0'}">
<summary class="row">
  <span class="c-id"><span class="chev" aria-hidden="true">›</span><b>${esc(epic.id)}</b>${done ? ' <span class="badge done">done</span>' : ''}</span>
  <span class="c-title">${s.title ? esc(s.title) : '<span class="muted">(no state.json)</span>'}</span>
  <span class="c-branch"><span class="lbl">branch</span><code>${esc(s.branch || '—')}</code> ${headCell(epic)}</span>
  <span class="c-base"><span class="lbl">base</span>${esc(s.base || '—')}</span>
  <span class="c-merge"><span class="lbl">merge</span>${esc(s.merge || '—')}</span>
  <span class="c-stages">${pills(epic)}</span>
  <span class="c-pr"><span class="lbl">PR</span>${prLink(epic)}</span>
  <span class="c-upd"><span class="lbl">updated</span><span title="${esc(fmtTime(updated))}">${esc(ago(updated, now) || '—')}</span></span>
</summary>
<div class="detail">
  <section><h3>Stages</h3>${stagesTable(epic)}</section>
  <section><h3>Checks${s.stages?.check?.sha ? ` <code>@${esc(short(s.stages.check.sha))}</code>` : ''}</h3>${checksBlock(epic, checkNames)}</section>
  <section><h3>Visual</h3>${visualBlock(epic)}</section>
  <section><h3>Review</h3>${reviewBlock(epic)}</section>
  <section class="wide"><h3>Acceptance criteria</h3>${criteriaBlock(epic)}</section>
</div>
</details>`;
}

const CSS = `
:root{color-scheme:light dark;--bg:#f6f7f9;--panel:#fff;--panel2:#f0f2f5;--fg:#16181d;--muted:#667085;--line:#e3e6eb;
--ok:#137a3d;--okbg:#e3f5ea;--bad:#b42318;--badbg:#fde8e7;--stale:#975a00;--stalebg:#fdf1d8;--nonebg:#eef0f3;--accent:#2f5fd0}
@media (prefers-color-scheme:dark){:root{--bg:#0f1115;--panel:#171a20;--panel2:#1e222a;--fg:#e7e9ee;--muted:#8b93a3;--line:#2a2f39;
--ok:#4ade80;--okbg:#12301f;--bad:#f87171;--badbg:#3a1618;--stale:#fbbf24;--stalebg:#3a2c0c;--nonebg:#222630;--accent:#8ab4ff}}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--fg);font:14px/1.45 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
main{max-width:1400px;margin:0 auto;padding:24px 16px 48px}
header{display:flex;flex-wrap:wrap;gap:12px 24px;align-items:flex-end;justify-content:space-between;margin-bottom:16px}
h1{font-size:22px;margin:0}
.sub{color:var(--muted);font-size:13px;margin-top:2px}
code{font:12px/1.4 ui-monospace,SFMono-Regular,Menlo,monospace}
a{color:var(--accent)}
.muted{color:var(--muted)}.warn{color:var(--stale);font-size:12px}
.filter{display:inline-flex;border:1px solid var(--line);border-radius:8px;overflow:hidden;background:var(--panel)}
.filter button{font:inherit;border:0;background:none;color:var(--fg);padding:6px 12px;cursor:pointer}
.filter button+button{border-left:1px solid var(--line)}
.filter button[aria-pressed="true"]{background:var(--fg);color:var(--bg)}
.list{border:1px solid var(--line);border-radius:10px;background:var(--panel);overflow:hidden}
.row,.head{display:grid;grid-template-columns:118px minmax(0,1.3fr) minmax(0,1.2fr) 44px 56px 448px 40px 76px;gap:12px;align-items:center;padding:10px 14px}
.head{font-size:12px;color:var(--muted);text-transform:uppercase;letter-spacing:.04em;border-bottom:1px solid var(--line);background:var(--panel2)}
.row>*{min-width:0}
.epic+.epic{border-top:1px solid var(--line)}
summary{cursor:pointer;list-style:none}summary::-webkit-details-marker{display:none}
.row:hover{background:var(--panel2)}
.chev{display:inline-block;width:14px;color:var(--muted);transition:transform .15s}
details[open]>summary .chev{transform:rotate(90deg)}
.c-title{overflow-wrap:anywhere}
.c-branch code{overflow-wrap:anywhere}
.lbl{display:none}
.badge{font-size:11px;padding:1px 6px;border-radius:999px;background:var(--okbg);color:var(--ok)}
.pipeline{display:flex;flex-wrap:wrap;gap:4px;margin:0;padding:0;list-style:none}
.pill{font-size:11.5px;padding:2px 7px;border-radius:999px;white-space:nowrap;border:1px solid transparent}
.pill.passed{background:var(--okbg);color:var(--ok)}
.pill.failed{background:var(--badbg);color:var(--bad);font-weight:600}
.pill.stale{background:var(--stalebg);color:var(--stale);border-style:dashed;border-color:currentColor}
.pill.none{background:var(--nonebg);color:var(--muted)}
td.passed,li.passed b,.verdict .passed,.dot.passed{color:var(--ok)}
td.failed,li.failed b,.verdict .failed,.dot.failed{color:var(--bad)}
td.stale,.dot.stale{color:var(--stale)}td.none,.dot.none{color:var(--muted)}
.sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)}
.detail{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:20px 28px;padding:6px 18px 20px 38px;border-top:1px dashed var(--line)}
.detail section{min-width:0}.detail .wide{grid-column:1/-1}
h3{font-size:13px;text-transform:uppercase;letter-spacing:.04em;color:var(--muted);margin:14px 0 8px}h3 code{text-transform:none;letter-spacing:0}
.headsha{color:var(--muted);white-space:nowrap}
.scroll{overflow-x:auto}
table.stages{border-collapse:collapse;width:100%;font-size:13px}
.stages th,.stages td{text-align:left;padding:4px 10px 4px 0;border-bottom:1px solid var(--line);vertical-align:top}
.stages th{font-weight:500;color:var(--muted);font-size:12px}
.stages td:nth-child(-n+3){white-space:nowrap}
ul.checks{list-style:none;margin:0;padding:0}ul.checks li{padding:2px 0;overflow-wrap:anywhere}
ul.checks b{font:600 12px ui-monospace,Menlo,monospace;margin-right:4px}
pre{margin:0;padding:10px 12px;background:var(--panel2);border-radius:8px;white-space:pre-wrap;overflow-wrap:anywhere;font:12px/1.5 ui-monospace,SFMono-Regular,Menlo,monospace}
details.raw{margin-top:8px}details.raw>summary{color:var(--accent);margin-bottom:6px}details.raw>summary::before{content:'▸ show '}details.raw[open]>summary::before{content:'▾ hide '}
details.raw pre{max-height:480px;overflow:auto}
.verdict{margin:0}
ol.criteria{margin:0;padding-left:22px}ol.criteria li{margin-bottom:8px}
.crit{font-weight:500;overflow-wrap:anywhere}.evidence{color:var(--muted);font-size:13px;overflow-wrap:anywhere}
.empty{padding:24px;text-align:center;color:var(--muted)}
@media (max-width:1100px){
 .head{display:none}
 .row{grid-template-columns:1fr auto;grid-template-areas:"id upd" "title title" "branch branch" "meta meta" "stages stages";gap:6px 10px;padding:12px}
 .c-id{grid-area:id}.c-upd{grid-area:upd;text-align:right;font-size:12px;color:var(--muted)}
 .c-title{grid-area:title}.c-branch{grid-area:branch;font-size:12px}.c-stages{grid-area:stages}
 .c-base,.c-merge,.c-pr{grid-area:meta;font-size:12px}
 .c-base{justify-self:start}.c-merge{justify-self:center}.c-pr{justify-self:end}
 .lbl{display:inline;color:var(--muted);font-size:11px;text-transform:uppercase;letter-spacing:.04em;margin-right:5px}
 .c-upd .lbl{display:none}
 .detail{grid-template-columns:minmax(0,1fr);padding:4px 12px 16px}
 .stages th:nth-child(2),.stages td:nth-child(2){display:none}
}`;

const JS = `(function(){var b=document.querySelectorAll('.filter button'),e=document.querySelectorAll('.epic'),n=document.getElementById('none');
function f(m){var v=0;b.forEach(function(x){x.setAttribute('aria-pressed',String(x.dataset.f===m))});
e.forEach(function(x){var s=m==='all'||(m==='done')===(x.dataset.done==='1');x.hidden=!s;if(s)v++});n.hidden=v>0;try{localStorage.setItem('epic-board-filter',m)}catch(_){}}
b.forEach(function(x){x.addEventListener('click',function(){f(x.dataset.f)})});var m='all';try{m=localStorage.getItem('epic-board-filter')||'all'}catch(_){}f(m)})();`;

/**
 * Self-contained board HTML (inline CSS/JS, no external resources).
 * @param {EpicData[]} epics
 * @param {Date} now        generation time, used for "x min ago"
 * @param {{checkNames?: string[]}} [opts]  names of config.checkCommands; filters check.log lines
 */
export function renderBoard(epics, now = new Date(), opts = {}) {
  const sorted = [...epics].sort((a, b) => (isDone(a) - isDone(b)) || ((lastUpdated(b)?.getTime() || 0) - (lastUpdated(a)?.getTime() || 0)));
  const done = sorted.filter(isDone).length;
  const rows = sorted.map((e) => epicRow(e, now, opts.checkNames)).join('\n');
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Epic board</title><style>${CSS}</style></head>
<body><main>
<header><div><h1>Epic board</h1><div class="sub">${sorted.length - done} active · ${done} done · generated ${esc(fmtTime(now))} · <code>npm run epic -- board</code></div></div>
<div class="filter" role="group" aria-label="Filter epics"><button type="button" data-f="all" aria-pressed="true">All</button><button type="button" data-f="active" aria-pressed="false">Active</button><button type="button" data-f="done" aria-pressed="false">Done</button></div></header>
<div class="list">
<div class="head" aria-hidden="true"><span>Epic</span><span>Title</span><span>Branch · HEAD</span><span>Base</span><span>Merge</span><span>Stages</span><span>PR</span><span>Updated</span></div>
${rows || ''}
<div class="empty" id="none"${sorted.length ? ' hidden' : ''}>No epics${sorted.length ? ' in this filter' : ' yet — start one with <code>npm run epic -- start TNX-N</code>'}.</div>
</div>
</main><script>${JS}</script></body></html>
`;
}
