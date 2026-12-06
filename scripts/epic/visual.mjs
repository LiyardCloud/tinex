// `visual` stage: screenshots the epic's routes in the prototype and the v2 app (390/1440 px × themes),
// fails on v2 horizontal overflow, console errors or a wrong theme class, and writes a side-by-side HTML.
// Checks taken from the prototype's final verification (tmp/shoot/verify.mjs, 02.12).
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const DEFAULT_CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

async function up(url) {
  try {
    const r = await fetch(url, { redirect: 'manual' });
    return r.status > 0;
  } catch {
    return false;
  }
}

/** Reuse a running app or start it; returns a stop() function. */
async function ensureApp(name, app, root, log, dir) {
  if (await up(app.url)) {
    // A server we did not start may run another branch's code → false PASS. Only reuse where allowed.
    if (app.reuse === false) {
      throw new Error(`${name}: ${app.url} is already in use. Stop that server so visual can start ${name} from this commit.`);
    }
    log(`${name}: reusing ${app.url}`);
    return () => {};
  }
  // The server's output goes to <epic dir>/<name>.log: a 500 in a screenshot is explained there.
  const logFile = path.join(dir, `${name}.log`);
  const out = fs.openSync(logFile, 'w');
  log(`${name}: starting ${app.cmd.join(' ')} in ${app.cwd} (log: ${path.relative(root, logFile)})`);
  const child = spawn(app.cmd[0], app.cmd.slice(1), { cwd: path.join(root, app.cwd), stdio: ['ignore', out, out], detached: true });
  fs.closeSync(out);
  const deadline = Date.now() + 180_000;
  while (Date.now() < deadline) {
    if (await up(app.url)) return () => { try { process.kill(-child.pid); } catch {} };
    await new Promise((r) => setTimeout(r, 1500));
  }
  try { process.kill(-child.pid); } catch {}
  throw new Error(`${name} did not come up at ${app.url} within 180 s`);
}

function initScriptFor(app, theme) {
  if (!app.initScript) return null;
  const value = JSON.stringify(app.initScript.value).replaceAll('{theme}', theme);
  return { key: app.initScript.localStorageKey, value };
}

const PROD_FIREBASE_HOSTS = /(firestore|identitytoolkit|securetoken|firebaseinstallations)\.googleapis\.com/;

/** Paths to compile before shooting: login page, the app's extra warm-up paths, then every route. */
export function warmUpPaths(name, app, routes) {
  const own = routes.map((r) => (name === 'prototype' ? r.prototype : r.v2));
  return [...new Set([app.login?.path, ...(app.warmup || []), ...own].filter(Boolean))];
}

/**
 * A dev server compiles a route on its first request. Two first compiles at once (the post-login
 * redirect and the next goto) hit Next 15's "Expected clientReferenceManifest" invariant, so every
 * path is requested once, one after another, before the screenshots.
 */
async function warmUp(name, app, routes, log) {
  for (const p of warmUpPaths(name, app, routes)) {
    try {
      await fetch(app.url + p, { signal: AbortSignal.timeout(180_000) });
    } catch (e) {
      log(`${name}: warm-up ${p} failed: ${String(e).slice(0, 120)}`);
    }
  }
  log(`${name}: warmed up`);
}

/** A "404 (Not Found)" console error for the route's own document when that document answered 404. */
export function isExpectedNotFound(text, location, routeUrl, routeStatus) {
  if (!routeUrl || !/status of 404/.test(text)) return false;
  const same = (a, b) => !!a && !!b && a.split('#')[0] === b.split('#')[0];
  // The main response arrives before goto() returns, so routeStatus may still be null here: the
  // document URL alone identifies it; a later 404 of the same URL with a non-404 status is not expected.
  return same(location, routeUrl) && (routeStatus === null || routeStatus === 404);
}

/** Signs in through the app's own login form (seed user from the emulator hook). */
async function login(page, app, cfg, errors) {
  const l = app.login;
  try {
    // Wait for hydration: a click before React attaches its handler submits the form natively and stays on the page.
    await page.goto(app.url + l.path, { waitUntil: 'load', timeout: 90_000 });
    await page.waitForTimeout(cfg.settleMs || 1500);
    await page.locator(l.emailSelector).first().fill(l.email);
    await page.locator(l.passwordSelector).first().fill(l.password);
    await page.locator(l.submitSelector).first().click();
    await page.waitForURL((u) => !u.pathname.startsWith(l.path), { timeout: 45_000 });
  } catch (e) {
    errors.push(`login as ${l.email} failed: ${String(e).slice(0, 160)}`);
  }
}

async function shoot(browser, app, route, vpName, vp, theme, file, cfg) {
  const ctx = await browser.newContext({ ...vp, colorScheme: theme });
  const init = initScriptFor(app, theme);
  if (init) {
    await ctx.addInitScript(({ key, value }) => {
      try { if (!sessionStorage.getItem('epic-init')) { localStorage.setItem(key, value); sessionStorage.setItem('epic-init', '1'); } } catch {}
    }, init);
  }
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e).slice(0, 200)));
  // The route's own document answering 404 (a not-found page under test) logs a resource error; that one is expected.
  let routeUrl = null;
  let routeStatus = null;
  page.on('console', (m) => {
    if (m.type() !== 'error') return;
    const t = m.text();
    if ((cfg.ignoreConsole || []).some((x) => t.includes(x))) return;
    if (isExpectedNotFound(t, m.location()?.url, routeUrl, routeStatus)) return;
    errors.push(t.slice(0, 200));
  });
  const emulated = !!(cfg.emulator && app.emulated);
  if (emulated) {
    // With the emulator hook on, any request to the real Firebase project is a failure.
    page.on('request', (r) => {
      if (PROD_FIREBASE_HOSTS.test(new URL(r.url()).host)) errors.push(`request to production Firebase: ${r.url().slice(0, 120)}`);
    });
    if (app.login) await login(page, app, cfg, errors);
  }
  let status = null;
  try {
    routeUrl = app.url + route;
    const resp = await page.goto(routeUrl, { waitUntil: 'domcontentloaded', timeout: 60_000 });
    status = resp?.status() ?? null;
    routeStatus = status;
    await page.waitForTimeout(cfg.settleMs || 1500);
  } catch (e) {
    errors.push(`navigation: ${String(e).slice(0, 160)}`);
  }
  const m = await page
    .evaluate(() => ({ sw: document.documentElement.scrollWidth, w: window.innerWidth, dark: document.documentElement.classList.contains('dark'), url: location.pathname }))
    .catch(() => ({ sw: 0, w: 0, dark: null, url: null }));
  await page.screenshot({ path: file, fullPage: false }).catch(() => {});
  await ctx.close();
  return {
    status,
    overflow: m.sw > m.w + 1 ? `${m.sw}px > ${m.w}px` : null,
    themeOk: m.dark === (theme === 'dark'),
    redirectedTo: m.url && m.url !== route.split('?')[0] ? m.url : null,
    errors,
  };
}

/**
 * Runs the matrix. Returns { ok, failures, notes, htmlPath }.
 * Only v2 problems fail the stage; prototype problems are listed as notes.
 */
export async function runVisual({ root, dir, routes, cfg, log }) {
  const { chromium } = await import('playwright-core');
  const notes = [];
  const failures = [];
  const shotsDir = path.join(dir, 'visual');
  fs.rmSync(shotsDir, { recursive: true, force: true });
  fs.mkdirSync(shotsDir, { recursive: true });

  if (!routes.length) {
    notes.push('No routes in plan.md «Маршрути» — nothing to screenshot.');
    const htmlPath = writeHtml(dir, [], notes);
    return { ok: true, failures, notes, htmlPath };
  }
  if (!cfg.emulator) notes.push('Emulator hook not configured (until TNX-86): v2 runs without seed data; auth-only routes may redirect.');

  const stops = [];
  const rows = [];
  try {
    if (cfg.emulator) {
      stops.push(await ensureApp('emulator', cfg.emulator, root, log, dir));
      log(`emulator: seeding (${cfg.emulator.seed.join(' ')})`);
      const seeded = spawnSync(cfg.emulator.seed[0], cfg.emulator.seed.slice(1), { cwd: path.join(root, cfg.emulator.cwd), encoding: 'utf8' });
      if (seeded.status !== 0) throw new Error(`emulator seed failed: ${(seeded.stderr || seeded.stdout || '').trim().slice(-300)}`);
      log((seeded.stdout || '').trim().split('\n')[0]);
      // The Tinex API server on the emulators (Settings reads API tokens from it, TNX-113).
      if (cfg.apiServer) stops.push(await ensureApp('apiServer', cfg.apiServer, root, log, dir));
    }
    for (const [name, app] of Object.entries(cfg.apps)) {
      stops.push(await ensureApp(name, app, root, log, dir));
      await warmUp(name, app, routes, log);
    }
    const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || DEFAULT_CHROME, headless: true });
    try {
      for (const r of routes) {
        for (const [vpName, vp] of Object.entries(cfg.viewports)) {
          const themes = [...new Set([...(cfg.apps.prototype?.themes || []), ...(cfg.apps.v2.themes || [])])];
          for (const theme of themes) {
            const row = { route: r.v2, protoRoute: r.prototype, vp: vpName, theme, cells: {} };
            for (const [name, app] of Object.entries(cfg.apps)) {
              if (!(app.themes || ['dark']).includes(theme)) continue;
              const rel = `visual/${name}${(name === 'prototype' ? r.prototype : r.v2).replace(/[/?=&]/g, '_') || '_root'}-${vpName}-${theme}.png`;
              const res = await shoot(browser, app, name === 'prototype' ? r.prototype : r.v2, vpName, vp, theme, path.join(dir, rel), cfg);
              row.cells[name] = { ...res, img: rel };
              const issues = [
                res.overflow && `horizontal overflow ${res.overflow}`,
                !res.themeOk && `theme class is not ${theme}`,
                ...res.errors.map((e) => `console: ${e}`),
              ].filter(Boolean);
              row.cells[name].issues = issues;
              const where = `${name} ${name === 'prototype' ? r.prototype : r.v2} @${vpName}/${theme}`;
              if (name === 'v2') {
                issues.forEach((i) => failures.push(`${where}: ${i}`));
                if (res.redirectedTo) notes.push(`${where}: redirected to ${res.redirectedTo}`);
              } else issues.forEach((i) => notes.push(`(prototype) ${where}: ${i}`));
              log(`${issues.length ? 'ISSUE' : 'ok   '} ${where}${issues.length ? ' — ' + issues.join('; ') : ''}`);
            }
            rows.push(row);
          }
        }
      }
    } finally {
      await browser.close();
    }
  } finally {
    stops.forEach((s) => s());
  }
  const htmlPath = writeHtml(dir, rows, notes, failures);
  return { ok: failures.length === 0, failures, notes, htmlPath };
}

function esc(s) {
  return String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
}

function writeHtml(dir, rows, notes, failures = []) {
  const cell = (c) =>
    c
      ? `<figure><img src="${esc(c.img)}" loading="lazy"><figcaption class="${c.issues.length ? 'bad' : 'good'}">${
          c.issues.length ? c.issues.map(esc).join('<br>') : 'no issues'
        }${c.redirectedTo ? `<br>→ ${esc(c.redirectedTo)}` : ''}</figcaption></figure>`
      : '<p class="muted">not rendered in this theme</p>';
  const body = rows
    .map((r) => `<section><h2>${esc(r.route)} <small>${esc(r.vp)} · ${esc(r.theme)}${r.protoRoute !== r.route ? ` · prototype ${esc(r.protoRoute)}` : ''}</small></h2><div class="pair"><div><h3>Prototype</h3>${cell(r.cells.prototype)}</div><div><h3>v2</h3>${cell(r.cells.v2)}</div></div></section>`)
    .join('\n');
  const html = `<!doctype html><meta charset="utf-8"><title>Visual — prototype | v2</title>
<style>body{font:14px system-ui;background:#111;color:#eee;margin:16px}h2{font-size:16px;margin:24px 0 8px}small{color:#999;font-weight:400}
.pair{display:grid;grid-template-columns:1fr 1fr;gap:16px}img{max-width:100%;border:1px solid #333}figure{margin:0}
.bad{color:#f87171}.good{color:#4ade80}.muted{color:#777}ul{color:#fbbf24}</style>
<h1>Visual check</h1>
${failures.length ? `<h3 class="bad">Failures (${failures.length})</h3><ul>${failures.map((f) => `<li>${esc(f)}</li>`).join('')}</ul>` : '<p class="good">No v2 failures.</p>'}
${notes.length ? `<h3>Notes</h3><ul>${notes.map((n) => `<li>${esc(n)}</li>`).join('')}</ul>` : ''}
${body}`;
  const p = path.join(dir, 'visual.html');
  fs.writeFileSync(p, html);
  return p;
}
