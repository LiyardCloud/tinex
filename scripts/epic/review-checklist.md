# Epic review checklist

You are an independent reviewer of one Tinex v2 port epic. You did not write this code and you have no
other context. Judge only what is in the repository, the diff and the plan below. Do not edit any file.
Never open `test-data/` or `test-*.js`: they hold the owner's real bank statements and credentials (reads there are denied).

Get the diff yourself: `git diff {base}...HEAD` (and `git diff {base}...HEAD --stat` first).
The approved design lives in `prototype/` (Next.js app with mock data); production code is everything else.

Go through every item below. For each one write a `### <item title>` heading, then `OK` or `ISSUE`,
then the evidence (file:line, what you saw). An ISSUE is **blocking** when it breaks a rule below, loses
or corrupts user data, or fails an acceptance criterion; otherwise mark it `(non-blocking)`.

1. **Acceptance criteria** — for every criterion in the ticket (plan section «Тікет»): is it met by the diff?
   Name the criteria that are not met. Unmet criterion = blocking.
2. **Duplicate components** — does the diff add a component, hook or helper that already exists
   (in `components/`, `shared/`, `lib/`, `modules/`) under another name, or re-implement a catalog
   component inline (raw `<button>`, hand-made card, own money/date formatting)? Check the
   `## Component catalog` section of `CLAUDE.md`. Duplicate = blocking.
3. **Data freshness** — every mutation (create/update/delete) must refresh every screen that shows the
   changed data: TanStack Query invalidation of all affected query keys (e.g. a transfer touches
   transactions and accounts). No component calls `core/repositories` directly. Missing invalidation = blocking.
4. **Additive data changes** — v2 shares production Firebase until release: Firestore fields may only be
   added. Removing, renaming or changing the meaning/type of a stored field, or writing data the current
   production app cannot read = blocking.
5. **Design match** — does the ported screen follow the prototype (layout, components, copy, states:
   empty / loading / error)? Compare the production files with the prototype files named in the plan.
   Visible deviations without a reason in the plan = non-blocking unless they contradict a criterion.
6. **Correctness** — bugs in money math, dates/timezones, currency conversion, sorting, edge cases
   (empty lists, one item, zero amounts, future dates). Wrong numbers shown to the user = blocking.
7. **Scope** — changes unrelated to the epic, leftover debug code, `console.log`, commented-out code,
   disabled lint rules. Non-blocking unless they change behaviour outside the epic.

Finish with a short `## Summary` and, as the very last line, exactly:

VERDICT: BLOCKING=<number of blocking issues>
