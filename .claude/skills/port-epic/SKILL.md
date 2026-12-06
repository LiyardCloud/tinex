---
name: port-epic
description: Work on a Tinex v2 port epic (Kaneo TNX-85…TNX-101, or any task that ports a prototype screen into production) through the fixed harness stages start → plan → check → visual → review → pr → done. Use whenever you pick up, continue, finish or open a PR for a v2 port epic, or the user says "візьми TNX-…", "port the … screen", "next epic".
---

# Port epic workflow

Every v2 port epic goes through `scripts/epic.mjs`. Do not open PRs, skip stages or post the Kaneo
report by hand — the script refuses out-of-order stages and ties results to commits.

## Before you start
1. Read the ticket in Kaneo (`get_task_by_ticket_id`) and its relations; a ticket blocked by an open one → tell the user.
2. Ask the user for the merge mode if they did not say it: `review` (default — they approve the PR) or
   `auto` (merge after green CI). `auto` is refused for base `main`.
3. Local-only modified files (never committed, e.g. `lib/firebase.ts`) → `tmp/epics/local.json`:
   `{ "allowDirty": ["lib/firebase.ts"] }`.

## Stages
```bash
npm run epic -- start TNX-N --title "<ticket title>" [--merge review|auto] [--base main]
```
Creates `feat/TNX-N-<slug>` from fresh `main` (the base since the 2.0 release) and `tmp/epics/TNX-N/plan.md` from the template.

**plan** — fill `tmp/epics/TNX-N/plan.md`, then `npm run epic -- plan TNX-N`:
- «Тікет»: paste the ticket text (acceptance criteria as `- [ ] …`).
- «Файли»: prototype file → production file.
- «Компоненти»: catalog components you will use (CLAUDE.md «Component catalog»). Every new
  component: path + why nothing in the catalog fits; add it to the catalog in this PR.
- «Маршрути»: `- /v2-route` or `- /v2-route | /prototype-route` for screenshots; `немає` if no screens.

**implement** — port the screen. Rules:
- Reuse catalog components; never re-create a button, card, sheet, money or date formatter.
- Data only through the query/mutation hooks; every mutation invalidates all affected query keys.
  No `core/repositories` imports in `app/` or components.
- Firestore model fields may only be added (old backups and cached data must keep loading).
- Commit. Results of check/visual/review are tied to the commit.

**check** — `npm run epic -- check TNX-N`: type-check, lint, jest, server tests on the Firestore/Auth emulator
(`npm run test:server`), repository tests on the emulators (`npm run test:emu`), harness self-tests, build, new components in catalog and not duplicated, no new repository
imports, no removed model fields, no secrets (private keys, service-account JSON, `.env`) in the diff.
Log: `tmp/epics/TNX-N/check.log`.

**visual** — `npm run epic -- visual TNX-N`: starts the Firebase emulators, seeds them (`npm run seed`), signs in as the seed user, then shoots the prototype (:3100, copy in `../tinex-prototype-v2`, tag `prototype-v2-final`) and v2 (:3200, `dev:emu`) at 390/1440 px × themes. Any request to production Firebase fails the stage.
Fails on v2 horizontal overflow, console errors, wrong theme class. Open `tmp/epics/TNX-N/visual.html`
and compare the pairs yourself; fix visible deviations from the prototype.

**Server epics** (`server/`, TNX-108 and after): «Маршрути» is `немає` unless the epic adds a screen (Settings),
so `visual` passes without screenshots. Server tests live in `server/test/` (not in CI; `check` runs them on the
emulator). Deploy is manual: `scripts/deploy-server.sh` over SSH to the VPS, no GitHub Actions. The service-account
key lives only on the VPS (`/etc/tinex-server/`), never in the repo or on this machine. Evidence: test names and
`curl https://api.tinex.liyard.cloud/…` after a deploy of the branch.

**review** — `npm run epic -- review TNX-N`: an independent `claude -p` reviewer with a clean context and
`scripts/epic/review-checklist.md`. Fix every blocking finding, commit, and re-run check → visual → review.
Non-blocking findings: fix or explain in plan «Відхилення».

**pr** — fill plan «Докази» (one line of real evidence per criterion, same order — command + output,
screenshot path, link), then `npm run epic -- pr TNX-N`. It pushes, opens `TNX-N: <title>` into the base
and writes `tmp/epics/TNX-N/report.md`. **Immediately post `report.md` as a Kaneo comment on the ticket**
(`create_task_comment`). Never invent evidence.

**done** — after the merge: `npm run epic -- done TNX-N`; check the ticket moved to Done; update HANDOFF.

**board** — `npm run epic -- board [--open]` writes `tmp/epics/board.html`: one row per epic with the stage
pipeline (passed / failed / stale = check/visual/review ran on another commit than the branch HEAD / not run),
PR link and last update; click a row for stage SHAs, check lines, visual summary, review verdict and the
acceptance criteria with evidence. Every stage run regenerates it; a board error never fails a stage.

## Ticket ids in GitHub text
Kaneo moves every ticket whose id appears in a PR title, body or commit message. Only the epic's own id
may appear there; the `pr` stage rewrites other ids in the body with a non-breaking hyphen. Helper PRs
(into the integration branch) carry no ticket id at all — write «епік 89», not the id.

## When a stage fails
Read the message — it names the missing stage, the stale commit or the failing check. Fix, commit, re-run
from the first failed stage. After three failed attempts on the same problem, stop and ask the user.
