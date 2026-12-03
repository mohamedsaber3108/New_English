# Admin Operations Runbook

The operations console is at `https://<your-domain>/#admin`. Staff sign in with individual accounts; every action
is permission-checked on the server and recorded in a tamper-evident audit log.

## 1. First-time setup

1. Generate an audit signing key and set it in the service environment (`/etc/usam-language.env`):
   ```bash
   node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
   # AUDIT_HMAC_KEY=<value>
   ```
   Keep this key out of the database and out of database backups. Without it the audit chain still detects
   naive edits but cannot resist a deliberate rewrite by someone with database access.
2. Create the first owner (the password is read from the environment or stdin, never from arguments):
   ```bash
   ADMIN_PASSWORD='a-long-unique-password' npm run admin:create -- --email you@your-domain --name "Your Name" --role owner
   ```
   With the JSON store, run this while the service is stopped (or restart it afterwards). With PostgreSQL it takes
   effect immediately.
   **Production refuses to start** unless `ADMIN_REQUIRE_MFA=true` and `ADMIN_MFA_KEY` (32+ characters,
   `openssl rand -hex 32`) are both set. Set both in `/etc/usam-language.env` BEFORE the first start.
3. **First-admin bootstrap (MFA required).** The owner from step 2 has no MFA yet. That is expected: with
   `ADMIN_REQUIRE_MFA=true` an admin without MFA can still sign in with the password, but can only open the
   **الأمان** (security) tab to enrol. Enrol straight away (section 7), save the recovery codes, then use the console.
   Do not turn the flag off to "get in": the server would refuse to start.
4. Sign in at `#admin`, open **المشرفون والأدوار**, and create accounts for staff with the least privileged role
   that fits their job. Share temporary passwords over a secure channel; staff change them from the console header.

## 2. Migrating from the shared ADMIN_ACCESS_TOKEN

The shared token is disabled by default. If staff still depend on it while accounts are being created:

1. Set `ADMIN_LEGACY_TOKEN=true` (keeps `ADMIN_ACCESS_TOKEN`) - the token becomes **read-only** and every use is
   written to the audit log as `admin_legacy_token_used`.
2. Create named admin accounts (section 1).
3. Remove `ADMIN_LEGACY_TOKEN` and `ADMIN_ACCESS_TOKEN` and restart.

## 3. Roles

| Role | Can do |
|---|---|
| owner | everything, including creating administrators and granting owner |
| admin | all operations except managing administrator accounts |
| finance | view users/orders, activate manual payments, record refunds, grant/revoke entitlements, read audit |
| support | view users/orders, manage support tickets and leads |
| viewer | read-only users, orders, tickets, leads |

Guards: nobody can change their own role or status; the last active owner cannot be removed; disabling an admin or
changing their role ends their sessions immediately.

## 4. Common procedures

- **Manual payment (bank transfer, cash):** reconcile the amount in the bank/merchant records first. Orders →
  select the `بانتظار تأكيد الدفع` order → *تفعيل بعد التحقق من الدفع* → enter the verified payment reference and a
  reason. A payment reference can only be used once. Never activate based on a screenshot alone.
- **Refund:** issue the refund in the Paymob merchant dashboard (this console does **not** move money), then
  Orders → paid order → *تسجيل استرداد* with a reason. The access the order paid for is removed.
- **Goodwill / support extension:** Users → learner → *منح اشتراك يدوي* (plan, days, reason).
- **Abuse or chargeback:** Users → learner → *إيقاف الحساب*. This ends their sessions and blocks sign-in until
  reactivated.

## 5. Audit log

- Audit → *تحقق من السجل* recomputes the whole chain. A failure names the first broken entry.
- Rotating the key: move the old value to `AUDIT_HMAC_PREVIOUS_KEYS` (comma-separated), set a new
  `AUDIT_HMAC_KEY`, restart. History keeps verifying.
- Retention (default taken, owner may change: Q-12 / OD-27): 12 months in `audit_log`, then archive-then-delete.
  `node scripts/audit-retention.mjs` copies rows older than `AUDIT_RETENTION_DAYS` (default 365, minimum 30) to
  `audit_archive`, deletes them from `audit_log` and moves the chain anchor, so verification still passes. Run it
  monthly with the **retention** database role. `AUDIT_MAX_ENTRIES` (optional, default off) also caps the hot store.
  The newest entry is never removed. Archived rows stay in `audit_archive`; export them before dropping that table.
- Insert-only audit (deploy step, not a migration): run `docs/audit-roles.sql` once as a database administrator
  with the real role names, for example `psql "$ADMIN_URL" -v app_role=usam_app -v retention_role=usam_audit_retention -f docs/audit-roles.sql`.
  The app role then can read and add `audit_log` rows and move the chain head (`audit_chain.seq`, `head`), but cannot
  DELETE from `audit_log` or UPDATE it (except the `legacy` column used by account erasure). Leave `AUDIT_MAX_ENTRIES`
  unset for the app (it would need DELETE); the app logs a warning at start-up if both are set.
  The chain head row must stay updatable by the app, so it is protected by the HMAC chain, not by the grant.
  Try this on a copy first. With restricted roles the app does not run migrations (`DB_SKIP_MIGRATIONS=1`): run
  `npm run db:migrate` as the table-owner role before each restart that ships a new migration, then re-run
  `docs/audit-roles.sql` if the migration added tables. `/api/ready` answers 503 (and the app logs an error) while the
  schema and the migration files differ.
  `tests/audit-retention.test.mjs` checks the grants when `DATABASE_URL` is set (skipped on PGlite).

## 5b. Sensitive actions (step-up and second approver)

- Refund, manual entitlement grant or revoke, administrator create, role or status change and MFA reset need the
  password entered again (Admin console asks; valid 5 minutes) and a written reason of at least 5 characters, stored in
  the audit entry. Without it the API answers 403 `{stepUp:true}`.
- Manual payment activation and learner suspend/reactivate also need step-up (and a reason).
- Refunds and administrator role/status changes also need a **different** administrator with the permission to approve
  (console: *طلبات الموافقة*, or `POST /api/admin/approvals/:id/approve`). Requests expire after 24 hours (an expired
  request no longer blocks a new one). The requester cannot approve. Role changes need a second owner: create one
  first (`npm run admin:create`).
- Single-administrator exception: **disabling** an account (not a role change) is applied at once, with step-up and a
  reason, when no other active administrator holds `admins.write`. The audit entry is marked `singleAdmin: true`.
- Restricted database roles: run migrations once as the owner (`DATABASE_URL=<owner url> npm run db:migrate`), then start
  the app and `npm run audit:retention` with `DB_SKIP_MIGRATIONS=1` (PostgreSQL only; the retention script sets it itself).
  Account erasure updates only `audit_log.legacy`, which is granted as a column privilege in `docs/audit-roles.sql`.
- Not built: admin export of a learner's data (no such admin route exists), bulk grants, price changes, API key rotation.
- Entries reference people by opaque ids only, so deleting a learner account does not rewrite the log.

## 5c. Engines (overview card «المحركات», `GET /api/admin/engines`)

- Each engine runs a cheap local health check when the page asks (parallel, 500 ms each, no third-party calls).
- `last_ok_at` = the last time a request saw the engine healthy (checks run per request, not on a timer).
- `last_error` is a short fixed text (for example `timeout`, `check failed`, `no backup status recorded yet`). The real
  error behind `check failed` is only in the server log (`engine health check failed`, with the engine id).

## 6. Sessions

Admin sessions last at most 8 hours (`ADMIN_SESSION_MS`) and expire after 30 minutes idle (`ADMIN_IDLE_MS`).
The admin cookie is HttpOnly, SameSite=Strict and scoped to `/api/admin`.

## 7. Two-factor authentication (TOTP)

- Set `ADMIN_MFA_KEY` (random, 32+ bytes, kept out of the database) and `ADMIN_REQUIRE_MFA=true` in production
  (both are required: the server exits at start-up with a clear message if either is missing).
  With `ADMIN_REQUIRE_MFA=true` an admin without MFA can sign in but can do nothing except enroll.
- Enroll: console header → **الأمان** → *ابدأ الإعداد*. Add the setup key to an authenticator app (Google/Microsoft
  Authenticator, 1Password, …), confirm a 6-digit code, then store the 8 recovery codes shown once.
  The setup key is shown as text (grouped in fours) next to the `otpauth://` link.
  A QR code is not displayed yet (TODO).
- Sign-in becomes two steps: password, then code (or a one-time recovery code). A challenge allows 5 attempts and
  expires after 5 minutes; codes cannot be replayed.
- Lost phone: the owner opens **المشرفون والأدوار** → *إعادة ضبط التحقق* on that admin (after verifying their
  identity out of band), with a reason. The admin re-enrolls at next sign-in. The reset is audited.
- Losing `ADMIN_MFA_KEY` makes enrolled secrets unreadable: every MFA admin would need a reset by an owner — and if
  all owners are enrolled, use `npm run admin:create` to create a recovery owner. Back the key up separately.

## Module registry (ADM-8)

- `server/modules.js` lists each console section, the permission that opens it and every admin route its screen
  uses. A section is shown only when all of its routes are registered and the role may open it (the admin session
  carries the list as `modules`).
- `tests/admin-modules.test.mjs` fails when the registry, the router and the route-permission table
  (`tests/route-permissions.test.mjs`) do not name the same routes. A new admin route needs an entry in both.

## Learning quality (ADM-12)

The section **جودة التعلّم** (`GET /api/admin/learning-quality?days=7|30|90`, `users.read`) shows aggregates only,
from real records (`repo.learningQuality`, `server/quality.js`). No learner id, name or typed text is sent. A count of
1-4 learners is sent as `{value: null, suppressed: true}` and shown as "<5"; a share built on a hidden count is
hidden too. A failed query shows an error with a retry, never zeros. Legacy imports are left out, as in the KPIs.

| Measure | Definition | Source |
|---|---|---|
| completion per lesson | learners who finished the lesson in the period, out of all active learners. Only finished activities are recorded, so unfinished starts are not seen | `learning_activities` |
| drop-off per lesson | learners whose most recent activity (ever) is this lesson, done in the period and 14+ days ago, out of those who finished it | `learning_activities` |
| question difficulty | share of placement attempts answered correctly, per question | `assessments.result.detail` |
| repeated errors | review words forgotten 2+ times: learners and lapses per word; a word held by fewer than 5 learners is not named, only counted | `review_cards.lapses` |

A lesson id the app does not know is counted as `other`, never by name. Every known lesson is listed, also one nobody
finished (0). Drop-off needs a day 14 or more days ago inside the period, so it is available for periods of 15 days or
more; for 7 or 14 days it is `null` and the screen shows
"--" with a note. A question's correct share is hidden when the right or the wrong answers are 1-4. Repeated errors
name only words of the app's own vocabulary (the scenario words in `client/src/data.js`); any other word is only
counted. The review period starts at Cairo midnight with Cairo's offset that day (summer time included), computed in
SQL.

Suppression is display level: each report hides its own small counts, so subtracting two reports (say 30 days minus 7
days) can expose a small difference. That is accepted here because the report shows aggregates of learning activity
only (no identity, no typed text) to staff who already hold `users.read`, which opens each learner's own page.

## Overview KPIs (ADM-10)

- The overview card **المؤشرات اليومية** (`GET /api/admin/kpis`, `dashboard.read`) shows new learners, active learners,
  paid orders and recorded revenue per Cairo day for the last 14 days, each with its definition, source, period and
  last update, as a chart and a table with the same numbers.
- The figures count surviving accounts only. Deleting an account removes its `users`, `orders` and
  `learning_activities` rows, so earlier days can go down afterwards.
- They are not a finance ledger. For money, use the payment provider's records and the audit log
  (`order_manually_activated`, `order_refund_recorded`).

## Settings and feature flags (ADM-7)

- Section **الإعدادات والمفاتيح** (`admins.read`: owner and admin, `GET /api/admin/settings`) shows every flag that code
  reads today, read-only. It never shows a secret value. Each value is coloured by risk (for example
  `ADMIN_REQUIRE_MFA=true` is the safe one), with its meaning in Arabic.
- The env values come from the environment of the instance that answered the request; with several instances they can
  differ per instance.
- The screen lists flags; it never writes one.
- Audit rows and a revert exist only for the AI switch (`ai_live_off`, ADM-13), on the AI usage screen.
- Nothing else on this screen can be changed, so there is nothing here to audit or revert.
- Server environment, never switchable from the console (change the environment and restart): `ACCESS_ENFORCEMENT`,
  `REQUIRE_VERIFIED_EMAIL`, `ADMIN_REQUIRE_MFA`, `ADMIN_LEGACY_TOKEN`. These guard access, sign-in and paid content, so
  one administrator must not be able to turn them off.
- Runtime (database, `meta` table): `ai_live_off`. It is changed on the AI usage screen (ADM-13: step-up, reason,
  audit, and turning it back on is the revert).
- A new flag is listed here only when code reads it. No flag store table and no secret field exist until a real
  runtime flag or secret needs them.

## AI usage and the live-AI switch (ADM-13)

- Section **استخدام الذكاء الاصطناعي** (`dashboard.read`): cost per learner per day (ids only), the daily cap per
  plan (`AI_DAILY_CAP_ESSENTIAL`, `AI_DAILY_CAP_PLUS`), and learners at 80% or more of today's cap. Cost shows "—"
  until `AI_PRICE_IN_PER_1K_MICRO` / `AI_PRICE_OUT_PER_1K_MICRO` are set. A failed load shows the error.
- Kill switch: `POST /api/admin/ai/live` with `{off: true|false, reason}`. Needs the `ai.write` permission (owner and
  admin roles), a fresh password (step-up) and a reason. Audited as `ai_live_turned_off` / `ai_live_turned_on`.
- While off, the coach answers 503 with a pause message (English and Arabic) and scenes continue in guided mode; no
  request reaches the provider. The state is stored in the database (`meta.ai_live_off`), so every instance follows it
  within about 3 seconds. If the database cannot be read, live AI counts as off.
- Turn it back on from the same screen. No restart or deploy is needed.
