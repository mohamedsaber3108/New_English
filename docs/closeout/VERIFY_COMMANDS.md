# english verify commands (2026-12-05)

Live: `c378982ea92cae2482d3551ba426d7b988d919ed`. Main when written: `54d6665`. No secrets here; env vars are named only.

## 1. On a laptop

```
git fetch --all --prune
git rev-parse origin/main
```
Expect: `54d6665...` (or a newer sha if PRs merged since 2026-12-05).

```
git branch -r --no-merged origin/main
```
Expect these 10 product branches, plus `closeout/2026-12-05` (and `closeout/2026-12-05-pass2` once published). Fewer once PRs 42, 43, 46, 49, 50 merge:
`english/feat-cefr-certificate`, `english/feat-event-catalog`, `english/feat-i18n-helper`, `english/feat-learning-quality`, `english/feat-price-book`, `english/fix-kpi-followups`, `english/fix-kpi-overview-small-counts`, `english/fix-learner-home-contrast`, `english/fix-service-worker-safety`, `english/test-ci-red-proof`.

```
git merge-base --is-ancestor c378982ea92cae2482d3551ba426d7b988d919ed origin/main && echo LIVE_IS_IN_MAIN
```
Expect: `LIVE_IS_IN_MAIN`.

```
git log --oneline c378982..origin/main
```
Expect: the PR 36, 30, 51, 47, 45, 41 merges and their branch commits (what a redeploy adds).

## 2. On the server (English_Website)

```
cat /opt/usam-language/current/REVISION
```
Expect: `c378982ea92cae2482d3551ba426d7b988d919ed`.

```
sudo -u usam-language git -C /opt/usam-language/repo rev-parse HEAD
```
Expect: the sha last deployed (`c378982e...` today). After a fetch on the server, compare with main:
```
sudo -u usam-language git -C /opt/usam-language/repo fetch origin
sudo -u usam-language git -C /opt/usam-language/repo rev-parse origin/main
```
Expect: `54d6665...`. The two shas differ until you redeploy.

```
curl -fsS http://127.0.0.1:4100/api/health
```
Expect: 200 and `"revision":"c378982ea92cae2482d3551ba426d7b988d919ed"`.

Migrations applied (needs `DATABASE_URL` in the env; do not print it):
```
psql "$DATABASE_URL" -c "SELECT name FROM schema_migrations ORDER BY name;"
```
Expect: 001 to 005 and 009 to 015, each once. 006, 007, 008 are not there yet.

## 3. Public checks

The public domain is not known (❓, owner question Q-D1). Replace `PUBLIC_URL` with it. On the server, use `http://127.0.0.1:4100` instead.

```
curl -s -o /dev/null -w '%{http_code}\n' PUBLIC_URL/
curl -s -o /dev/null -w '%{http_code}\n' PUBLIC_URL/api/health
curl -s PUBLIC_URL/api/ready
curl -s -o /dev/null -w '%{http_code}\n' PUBLIC_URL/api/customer/learning/plan
curl -s -o /dev/null -w '%{http_code}\n' PUBLIC_URL/api/assessment/v2
curl -s -o /dev/null -w '%{http_code}\n' PUBLIC_URL/api/customer/learning/points
curl -s -o /dev/null -w '%{http_code}\n' -X POST PUBLIC_URL/api/events
curl -s -o /dev/null -w '%{http_code}\n' PUBLIC_URL/verify/USL-0000-0000-0000-0000
```
Expect, in order: `200`, `200`, `{"ready":true,"revision":"c378982..."}`, `404`, `404`, `404`, `403` (no consent), `200` with the app page (main has no certificate route, so the single-page app serves its index; chat-3 saw 200 on the server on 12-04; the sheet line saying 404 was wrong). The 404s mean the flags are off, as intended.

Not checked yet (do these by hand): admin sign-in with MFA (14 sections), a learner review grade, CSV export asks for step-up, win-back sends nothing.

## 4. Build and tests (repo root, Node 20.3 or newer)

```
npm ci
npm run check
npm test
npm run build:app
```
Expect: each exits 0. `npm test` runs the whole list in `package.json` (it needs the host to have the test services; Postgres and Redis tests and `npm run test:e2e` need services and Chrome). Optional: `npm audit --omit=dev` shows 0 vulnerabilities, `npm ls ws` shows 8.23.0.

## 5. Redeploy to main

No DEPLOY_NOW sheet covers main `54d6665` yet. The english Lead is writing it (pending). The newest sheet is `outputs/english/DEPLOY_NOW_c378982.md` (live a31d224 to c378982), in the usam-ops-status repo. Do not use it as is.

Until the new sheet arrives, this is the same method, with the main sha as `DEPLOY_REF`:

1. Backup. Take an EBS snapshot (write its id down). Then:
```
sudo -u usam-language /opt/usam-language/current/scripts/backup.sh
```
Expect: a backup file name printed. Write it down.

2. Pre-checks (stop on any fail):
```
sudo -u usam-language /usr/bin/node -v
sudo grep -c -E '^(PAYMENTS_ENABLED|SCHEDULER|AI_ADAPTER_ENABLED|NEXT_ACTIVITY_PLAN|PLACEMENT_V2|PLACEMENT_TIME_LIMITS|SESSION_REPORT|SCENARIO_ENGINE|POINTS_LEDGER|WORD_ENTRIES|VITE_PRONUNCIATION_LAB|ADMIN_LEGACY_TOKEN)=' /etc/usam-language.env
sudo grep -c -E '^(ADMIN_REQUIRE_MFA=true|ADMIN_MFA_KEY=.{32,})$' /etc/usam-language.env
```
Expect: `v20.3.0` or newer; `0`; `2`.

3. Deploy at a quiet time (migration 006 is an index on `orders` and briefly blocks writes; it only exists once PR 43 is on main):
```
sudo -u usam-language DEPLOY_REF=<main sha> /opt/usam-language/repo/scripts/deploy.sh
```
Expect: `Deployed <main sha first 8>`. The script waits for `/api/ready` and rolls back by itself if it fails. Migrations run at start-up in name order, so 006, 007, 008 (if on main) apply after 015.

4. Check: section 2 and 3 above, with the new sha. Re-run `docs/audit-roles.sql` as the DB admin if a migration added tables.

5. Undo:
```
sudo -u usam-language /opt/usam-language/repo/scripts/deploy.sh rollback
```
Or set `DEPLOY_REF=c378982ea92cae2482d3551ba426d7b988d919ed` and run `deploy.sh` again. The migrations are additive, so the old code runs on the new schema. Data damage: restore the backup from step 1.

Flags that must stay off (check with the grep above): PAYMENTS_ENABLED, SCHEDULER, AI_ADAPTER_ENABLED, NEXT_ACTIVITY_PLAN, PLACEMENT_V2, PLACEMENT_TIME_LIMITS, SESSION_REPORT, SCENARIO_ENGINE, POINTS_LEDGER, WORD_ENTRIES, VITE_PRONUNCIATION_LAB, ADMIN_LEGACY_TOKEN.
