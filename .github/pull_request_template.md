## What and why

<!-- One or two sentences. Link the row or task id (for example SEC-7). -->

## What changes on screen

<!-- What a learner or an administrator will see differently. Write "nothing" if nothing changes. -->

## Definition of Done

- [ ] The change does what the task says, and nothing more.
- [ ] No rule in `docs/NO_BREAK_RULES.md` is broken (or the break is named below with the owner's approval).
- [ ] New logic has a test; a test that must fail without the change was seen failing.
- [ ] `npm run check` passes.
- [ ] Docs updated where behaviour, settings or operations changed.
- [ ] No secret, key or real customer data in the diff, the tests or this text.

## Tests

Keep each line true. A test that was blocked or not run stays "blocked" or "not run". Never write "pass" for a test that did not run.

| Test | Result | Count or note |
|---|---|---|
| `npm run check` | pass / fail / blocked / not run | |
| targeted test files | pass / fail / blocked / not run | |
| full `npm test` | pass / fail / blocked / not run | PASS n / FAIL n |
| e2e (`tests/e2e`) | pass / fail / blocked / not run | where it ran |

## Evidence

<!-- Log lines, counts, screenshots, the saved diff path. Say where each one came from. -->

## Rollback

<!-- How to undo: revert the merge commit, a flag to turn off, a down migration to run. -->

## Database and settings

Names only. Never paste values.

- Migrations: <!-- e.g. 006_x.sql with 006_x.down.sql, or "none" -->
- Environment variables added or changed: <!-- e.g. ANALYTICS_RETENTION_DAYS (default 180), or "none" -->
- Feature flags: <!-- name and default, or "none" -->

## Runtime and dependency changes

<!-- Node, npm packages, database or OS changes. Write "none". A runtime or major version bump needs the owner's approval first. -->

## Figures

Mark every number that was not measured in this PR as **unverified**, with its source (for example "about 2 MB, unverified, from the vendor page").
