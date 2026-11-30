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
| `npm run build:app` | pass / fail / blocked / not run | |
| targeted test files | pass / fail / blocked / not run | |
| full `npm test` (local storage) | pass / fail / blocked / not run | PASS n / FAIL n |
| `npm audit --omit=dev` | pass / fail / blocked / not run | |
| secret scan (gitleaks, full history) | pass / fail / blocked / not run | |
| `npm test` on Postgres 16 + Redis 7 | pass / fail / blocked / not run | PASS n / FAIL n |
| e2e (`npm run test:e2e`, Chrome) | pass / fail / blocked / not run | where it ran. e2e exits 0 when Chrome is missing: that is not run, not pass |
| local-CI gate | pass / fail / blocked / not run | GitHub Actions is off on the account, so the Lead runs: `npm run check`; `npm run build` (static preview build, `vite build --mode static`); `npm run build:app` (the app build: what CI builds, and what `npm test` builds through `scripts/ensure-dist.mjs` when `dist/` is missing); `npm test`; `node --check tests/e2e/<file>` (syntax only, not an e2e run) |

Every row above `local-CI gate` except "targeted test files" is a job step in `.github/workflows/ci.yml`. While Actions is off they do not run on GitHub; mark them "not run" unless you ran them yourself.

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
