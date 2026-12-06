#!/usr/bin/env node
// Bundles server/src into server/dist/server.cjs and backup.cjs (repo code included via the @/ alias) plus a package.json
// with the runtime dependencies that stay external (firebase-admin loads its protos from disk).
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'server/dist');
const EXTERNAL = ['firebase-admin'];

const sh = (cmd) => execSync(cmd, { cwd: ROOT, encoding: 'utf8' }).trim();
const dirty = sh('git status --porcelain -- server shared core modules lib package.json') ? '-dirty' : '';
const commit = sh('git rev-parse --short HEAD') + dirty;
const version = new Date().toISOString().slice(0, 16).replace(/[-:T]/g, '');

fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });

// server.cjs: the API (tinex-server.service); backup.cjs: the nightly backup job (tinex-backup.service, TNX-117).
for (const [entry, out] of [['server/src/index.ts', 'server.cjs'], ['server/src/backup/main.ts', 'backup.cjs']]) await build({
  entryPoints: [path.join(ROOT, entry)],
  outfile: path.join(OUT, out),
  bundle: true,
  platform: 'node',
  target: 'node22',
  format: 'cjs',
  tsconfig: path.join(ROOT, 'tsconfig.json'),
  external: EXTERNAL.flatMap((p) => [p, `${p}/*`]),
  sourcemap: true,
  legalComments: 'none',
  banner: { js: `process.env.TINEX_SERVER_VERSION ??= ${JSON.stringify(version)}; process.env.TINEX_SERVER_COMMIT ??= ${JSON.stringify(commit)};` },
  logLevel: 'warning',
});

const rootPkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
const dependencies = Object.fromEntries(EXTERNAL.map((p) => [p, rootPkg.dependencies[p]]));
fs.writeFileSync(
  path.join(OUT, 'package.json'),
  JSON.stringify({ name: 'tinex-server', private: true, version: '0.0.0', engines: { node: '>=22' }, dependencies }, null, 2) + '\n',
);
// Lock the runtime dependency tree so the server installs exactly what was tested (`npm ci` on the VPS).
execSync('npm install --package-lock-only --omit=dev --no-audit --no-fund --loglevel=error', { cwd: OUT, stdio: 'inherit' });
fs.writeFileSync(path.join(OUT, 'release.json'), JSON.stringify({ version, commit }) + '\n');
console.info(`server/dist: server.cjs + backup.cjs (${commit}, ${version}), deps: ${Object.entries(dependencies).map(([k, v]) => `${k}@${v}`).join(', ')}`);
