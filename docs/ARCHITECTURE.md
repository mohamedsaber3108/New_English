# Architecture (A2)

How the English site is built, where each part lives, and the rules that keep it safe. Read from the code on the integration branch, December 2026.

## Shape

One Node process (Express) serves the API, the WebSocket for practice rooms and the built web app. nginx sits in front (TLS, HSTS, body limit). PostgreSQL 16 holds the data. Redis is optional (shared rate limits). Nothing else runs next to it.

| Part | Where | Job |
|---|---|---|
| Web app | `client/src` (React, built by Vite into `dist`) | Learner screens, administrator console |
| Service worker | `client/public/sw.js`, `sw-policy.js` | Caches public static files only; pages, `/api`, `/admin` and account paths are never cached |
| Entry | `server/index.js` | Headers and page policy, rate limits, routers, WebSocket rooms, static files, shutdown |
| Learner accounts, orders, sessions | `server/customer.js`, `server/operations.js` | Sign-in, payments, tickets, export, delete |
| Administrator API | `server/admin.js`, `server/modules.js` | Roles and permissions, MFA, step-up, approvals, audit |
| Learning | `server/learning.js`, `scheduler.js`, `fsrs*.js`, `placement.js`, `cefr.js` | Activities, review timing (SM-2 or FSRS), placement, levels |
| Stage 3 engines | `server/stage3/*` | Situations, voice, gamification, daily challenge, automation, Control Center, A/B tests, audience builder |
| Social and classes | `server/social.js`, `server/teacher.js` | Friends and duels, teacher mode |
| Data | `server/db/*` | One SQL layer, two drivers (PostgreSQL in production, PGlite in tests), migrations 001 to 027 |
| Payments | `server/mpgs.js` and the Paymob code in `customer.js` | Mastercard Gateway (Bank of Alexandria) and Paymob, both behind flags |

## A request, start to end

1. nginx passes the request to Node with the real client address appended last in `X-Forwarded-For`.
2. `server/index.js` sets the security headers and the page policy (scripts from this site only), counts the request against the rate limit, and checks `Origin` on `/api` writes that send one (a different site is refused).
3. The router checks the session cookie (learner: `SameSite=Lax`; administrator: `SameSite=Strict`, its own path) and the permission for the route.
4. The handler runs SQL through `server/db` (parameters only) and answers JSON. A handler that fails reaches one shared error handler (`server/observability.js`).
5. Sensitive administrator actions also need a recent step-up (password, plus the authenticator code when MFA is on), a written reason, and write an audit row in the same transaction as the change.

## Data

- One migration file per change, applied in order at start-up under an advisory lock; 003 to 027 each have a down file in `server/db/migrations-down` (001 and 002 are the base schema). Migrations only add tables, columns and indexes.
- The Control Center settings, automation rules, custom scenes and A/B tests live in one small key-value table (`meta`), read through a short cache. Only the Control Center settings keep a version history with one-click rollback; rules, scenes and tests are changed in place and every change is in the audit log.
- Learner activity is one table (`learning_activities`) read by day and by user; the plan for when it gets large is `docs/ARCHIVE_PLAN.md`.

## Switches (all off unless named)

Mastercard payments (`PAYMENTS_ENABLED` with `PAYMENT_PROVIDER=mpgs`; Paymob has its own four `PAYMOB_*` keys), AI drafts (`OPENAI_API_KEY`), grammar checks (`LANGUAGETOOL_URL`), FSRS (`SCHEDULER=fsrs`), teacher mode (`TEACHER_MODE=on`), automation (`STAGE3_AUTOMATION=on`). Every learning engine can also be switched off in the Control Center. The settings only the owner can set are in the last table of `DEPLOY.md` (more are named in the code and in `docs/DEPLOYMENT.md`).

## Rules the code follows

- A feature that needs a key or a server is built behind a flag and stays off until the owner sets it.
- Content made by AI stays a draft until a person approves it.
- Learner names are shown to other learners as first name and initial; in the league other learners get a one-way alias, never a real id (friends and duel opponents see each other's id, because they chose to connect).
- Every administrator action that changes data has a reason and an audit row; the audit log is hash-chained.
- No secret is committed; the secret scan runs on the full history in CI.

## How a change gets in

One branch and one pull request per change into `english/integration`; an independent read-only review (the first nine packs were reviewed late, see A9 in `PROGRESS.md`); the full local suite (`npm run check`, `npm run build:app`, `npm test`, and the browser suite for screens); then CI on the head (check/build/test/audit, secret scan, suites on PostgreSQL 16 and Redis 7, browser tests in Chrome); merge only on the reviewed commit. `main` and the live server are changed only by the owner, with `DEPLOY.md`.

## Known limits

- Rate limits and the practice-room hub are shared between instances only when `REDIS_URL` is set; without it each process counts for itself.
- A league is read up to 20000 learners; a week nobody opened the league is not settled.
- Activity metrics sent by the browser are not proven (see `docs/SECURITY_REVIEW.md`, M1).
