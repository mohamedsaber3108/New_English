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

A role is valid only when it is one of the roles in `server/admin.js` (`isRole`, an own key of `ROLES`). An account
whose stored role is anything else (an old role name, or a value such as `constructor`) fails closed: the right
password gets 403 "no valid role" with no session (audited as `admin_login_failed`, reason `unknown_role`), and an
existing session gets 403 on every route. An owner fixes it by giving the account a valid role.

If the only owner account has the stale role, no owner can sign in to fix it. Then the database owner fixes it with
`psql` (table `admins`, column `role`; e-mail is unique ignoring case), for example:
`psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -c "UPDATE admins SET role = 'owner' WHERE lower(email) = lower('<owner email>');"`.
Check that it reports `UPDATE 1`, then the owner signs in again. This change bypasses the console, so it is not in the
admin audit log; only the database log records it. Write it down (who, when, which account, why).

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

## Starter roles (ADM-9)

Narrower jobs on the existing permissions (no new permission for them, no ladder; none of them gets `prices.write`). Roles live in `server/admin.js` (`ROLES`);
`admins.role` is plain text, so no migration. Only an owner can create an owner; the other roles are given by any
holder of `admins.write`, as before.

| Role | Arabic | Permissions | Can it touch payments? |
|---|---|---|---|
| `support_agent` | موظف دعم | `dashboard.read`, `users.read`, `support.read`, `support.write` | no: a learner's page shows the plan and expiry, not the orders |
| `finance_viewer` | مالية (عرض فقط) | `dashboard.read`, `orders.read`, `audit.read` | reads orders; cannot activate, refund or grant |
| `security_auditor` | مدقق أمني | `dashboard.read`, `audit.read`, `admins.read` | no |
| `ai_workflow_manager` | مدير الذكاء الاصطناعي | `dashboard.read`, `ai.write` | no; sees AI rows per learner by opaque id only |

Default taken, owner may change: `content_editor` is not shipped yet. It would have nothing to open until the content
module (A-4) exists, so it comes with A-4.

`dashboard.read` opens the overview, but each figure also needs the permission of its own data. The server leaves out
what the role may not read (it is not sent as 0), and the screen hides that card.

| Route | Field | Also needs |
|---|---|---|
| `/admin/overview` | `users`, `suspended`, `verified`, `activeEntitlements` | `users.read` |
| `/admin/overview` | `paidOrders`, `pendingOrders`, `refundedOrders`, `revenuePaidEGP` | `orders.read` |
| `/admin/overview` | `openTickets` / `newLeads` | `support.read` / `leads.read` |
| `/admin/kpis` | `signups`, `activeLearners` / `paidOrders`, `revenueEGP` | `users.read` / `orders.read`; the card hides when none remain |
| `/admin/ai-usage` | `perLearnerDay`, `nearLimit`, `topLearners` | `users.read` or `ai.write`; others get caps, totals per day and the live state |
| `/admin/users/:id` | `orders` | `orders.read` |
| `/admin/users`, `/admin/users/:id` | `subscription.source` (how it was paid) | `orders.read` |

## Module registry (ADM-8)

- `server/modules.js` lists each console section, the permission that opens it and every admin route its screen
  uses. A section is shown only when all of its routes are registered and the role may open it (the admin session
  carries the list as `modules`).
- `tests/admin-modules.test.mjs` fails when the registry, the router and the route-permission table
  (`tests/route-table.mjs`, also used by `tests/route-permissions.test.mjs`) do not name the same routes. A new admin
  route needs an entry in both.
- A section with a missing route stays hidden. In production (`NODE_ENV=production`) the server also logs one
  warning per section, `admin module hidden: route not registered`, with the section id and the missing routes.

## CSV export (ADM-20)

- The section **تصدير البيانات** downloads a CSV of learners or orders (`POST /api/admin/export/:dataset`,
  `server/exports.js`). It needs its own permission `data.export` (owner and administrator by default; finance,
  support and viewer do not have it) AND the dataset's read permission (`users.read` for learners, `orders.read` for
  orders), a recent password re-entry and a reason. Others get 403.
- Every download writes one audit row in the same transaction as the read: `data_exported` with the dataset, the
  number of rows, the reason, the file name and the sha256 of the file. Refused tries write no export row.
- Learners: id, name, email, status, email verified, created, English plan and expiry. No password, phone, token or MFA
  data. Orders: reference, dates, learner id, plan, term, amount, currency, status, paid, expiry, refunded.
- The file is UTF-8 with a BOM (Excel shows Arabic). A cell starting with `=`, `+`, `-`, `@`, tab or carriage return
  gets a leading apostrophe, so a learner-typed value can never run as a spreadsheet formula.
- One file holds up to 10,000 rows, newest first, so a larger dataset drops the oldest rows (the response says
  `truncated`).
- Every download uses up the password re-entry: the next download asks for the password again. At most 10 downloads per
  administrator per hour (counted from the audit log), then 429 (`EXPORT_LIMIT_PER_HOUR` changes it).
- **Exported files are outside the deletion promise and the retention periods** (docs/PRIVACY_RETENTION.md): delete
  the file after use. Deleting a learner's account does not change a file already exported.

## Landing page text (ADM-23)

- The section **نصوص الصفحة الرئيسية** (`/api/admin/landing`, `server/landing.js`) edits the home page text: hero title
  (two lines), subtitle, main button and up to 12 FAQ items. It needs `content.write` (owner and administrator by
  default; finance, support and viewer do not have it).
- **English and Arabic.** Each block has two boxes: English (saved as `heroTitleEn`, `heroEmEn`, `heroSubtitleEn`, `ctaEn`) and Arabic
  (the old names). A question has an English pair (`qEn`, `aEn`), an Arabic pair (`q`, `a`), or both. The English page shows the English
  text and the Arabic page the Arabic text. A box left empty keeps the built-in text of that page, in that language. A question needs both
  halves of a pair; one with no complete pair is dropped. The same rules (no HTML, no price, length limits, no repeated question) apply
  to the English text. Text saved before the English boxes existed loads as it was, with empty English boxes. The two fixed billing
  answers always show after the published questions, in the language of the page.
- **Draft, then publish.** Saving makes the next version number (a new draft replaces the old unpublished one) and
  visitors do not see it. Publishing needs the password again (step-up), a reason, and the version number that was read,
  so a save made in between gives 409 instead of publishing text nobody read. Two saves at once get two version numbers.
- **Plain text only.** The server refuses anything that looks like an HTML tag, removes control characters, limits each
  block (title 80, subtitle 300, button 40, question 150, answer 600 characters) and refuses unknown block names. The page
  prints the text as text (React escapes it); nothing is inserted as HTML. It also removes the bidi embedding, override
  and isolate controls (U+202A to U+202E and U+2066 to U+2069), which can make text read differently from what was
  checked. It also removes the zero-width characters U+200B, U+200C, U+2060 and U+FEFF (before the price check, so a price
  split by one of them is still refused). The plain direction marks U+200E and U+200F stay.
- **No prices.** An amount next to جنيه, EGP or ج.م (Latin or Arabic-Indic digits, either order) is refused with the
  message "Prices are not allowed in landing text: they live on the pricing page." Only digits next to a currency are
  caught; an amount written in words is not.
- **FAQ.** Each question may appear once: a repeat (same text after trimming, spaces and letter case) is refused. The page
  uses the position in the list as the item key. The Pricing page FAQ and the Home FAQ read the same published list.
- **Fixed billing items.** The two built-in answers «هل فيه نسخة مجانية؟» and «كيف أسجل أو أدفع؟» say that the contact form
  charges nothing and where online payment appears. They are not in the console form and a published list cannot remove or
  edit them: they are always shown after the published items, on Home, Pricing and the FAQ page. On Home and Pricing (4
  items at most) the published items give way, never these two. A published question that repeats one of them is replaced
  by the fixed item. The console help text says so. Their wording lives in `client/src/landingContent.js` (`BILLING_FAQS`).
- **Visitors** get the published version from `GET /api/landing-content` (public, `Cache-Control: public, max-age=30`: a
  restore or a switch back to the built-in text shows within 30 seconds; the failure answer is `no-store`. The route sits
  under the global per-IP limit, `API_RATE_LIMIT_PER_MIN`, default 120 a minute, set in `server/index.js`. The page shows
  its built-in text first and swaps when the answer arrives). A block that is
  empty or missing keeps the built-in text, and so does the whole page when nothing is published or the read fails. A
  failed read is logged as `landing content read failed` with the error code only.
- **Way back.** Publishing keeps the previous published text in full. Two buttons, each needing the password again, a
  reason and the version that was shown (409 if it changed), and each audited:
  - **استرجاع النص المنشور السابق** (`POST /api/admin/landing/restore`): the previous text goes live under a new version
    number; the text it replaces becomes the previous one, so a second click undoes the first.
  - **العودة إلى النص الأصلي للصفحة** (`POST /api/admin/landing/builtin`): nothing is published, visitors see the page's
    own text, and the text that was live is kept as the previous one (restore brings it back).
  Neither touches an unpublished draft. The **نشر المسودة** button stays disabled while the form differs from the saved
  draft (save first, then publish).
- **Audit:** `landing_draft_saved`, `landing_published`, `landing_restored` and `landing_reverted_to_builtin` (who, versions,
  blocks, reason, a hash of the text; not the text). The meta row `landing_content` keeps the draft, the published version,
  the previous published version with its text, and the last 30 history lines (not their text).
- The section sits in the "الإدارة والأمان" navigation group.
- Not included: no second approver, no HTML or images, only one previous version is kept (not a full text history).

## Win-back list and draft (ADM-19)

- The section **استعادة المتعلمين** (`GET /api/admin/winback`, `users.read`) lists learners to win back. **Sending is
  OFF**: there is no send route and the screen has no send button. Nothing here contacts anyone.
- Who (`server/winback.js`, `repo.winbackCandidates`): last learning activity 60-90 Cairo days ago (legacy imports left
  out), learning activity on at least 2 different days in total (the last active day counts as one; this is the
  "confirmed activity"), email verified, learning reminders on (`preferences.learning`, on by default), **an explicit
  yes to the account choice «العروض والأخبار»** (`preferences.marketing` is true; it is off by default, and a missing
  value is not a yes), account active. A learner who turned reminders off, or has not said yes to offers and news, is
  left out; they are counted together as "opted out" (one number). Deleted accounts have no row, so they never
  appear. Default taken, owner may change: the 60-90 day window and 2 active days. One condition (`CONTACT_OK` in
  `repo.js`) decides this for the list and for every count, so they always agree.
- **Each read of the list is audited**: one `winback_list_viewed` row per `GET /api/admin/winback` with the admin id and
  role, the eligible count as the viewer saw it (null when it was hidden as "<5"), the list length and whether the
  list was cut. No learner id or other personal data is in the row.
- All counts (eligible, holdout, contactable, opted out) come from SQL `COUNT` over every candidate; the list on the
  screen shows the first 500 and says so when there are more.
- Holdout: a stable 10% by a hash of the learner id is marked as a comparison group that would get no message. The
  database counts it with the same hash (`sha256`, first 16 bits, mod 100) as `winback.js`.
- **A future send PR must re-check every rule at send time** for each learner (still idle, email still verified,
  reminders still on, the offers-and-news choice still a yes, account still active and not deleted, not in the holdout)
  and send only the approved draft whose hash it re-reads under the draft row lock. This list is a planning snapshot,
  not a send list.
- Learners are shown by opaque id, last active day and activity count only. Counts of 1-4 show "<5"; a group under 5
  shows no list, and when the holdout or the contactable group is 1-4 both are hidden with the per-row flag.
- Draft: one plain text of 20-1000 characters. Saving needs `users.write` and a reason. Approving needs
  `users.write`, a recent password re-entry, a reason, the version and the text hash that were read (else 409), and a
  different administrator from the one who last edited it. Saving and approving both lock the draft row
  (`SELECT ... FOR UPDATE`), so two saves or a save and an approval never interleave. Editing clears the approval. Both are audited
  (`winback_draft_saved`, `winback_draft_approved`) with the version, length and a hash, not the text. The draft lives in
  the `meta` table (`winback_draft`), so there is no migration.
## Quick search (ADM-18)

- **Ctrl+K** (Windows, Linux) or **Cmd+K** (macOS), or the button **بحث سريع**, opens a search dialog. It works on an
  Arabic keyboard too (the physical K key).
- It lists the sections this role can open (the same list as the navigation) and common actions that open a section:
  find a learner, activate a manual payment, record a refund, open tickets, new leads, the live-AI switch, verify the
  audit log, add an administrator, review approvals. An action that needs a write permission (`orders.write`,
  `ai.write`, `admins.write`) is shown only to a role that has it. Nothing is shown for a forbidden section.
- Search ignores diacritics and tatweel and treats أ/إ/آ/ا, ى/ي and ة/ه as the same letter; English words work too.
- Arrow keys move, Enter opens, Esc closes and puts focus back where it was. `client/src/palette.js` (rules) and
  `client/src/AdminPalette.jsx` (the dialog); no new package.

- The console takes Ctrl+K (Cmd+K on macOS) from the browser while it is open: in some browsers that key normally
  focuses the address or search bar. It is not taken while the password or reason dialog is open. On macOS only Cmd+K
  opens it (Ctrl+K stays a text-editing key); elsewhere only Ctrl+K. The page behind is inert while it is open.

## Inbox and alert rules (ADM-16)

- The section **التنبيهات** (`GET /api/admin/notifications`, `dashboard.read`) is an in-app inbox. Nothing is sent
  by email, WhatsApp or any other outside channel.
- Rules live in `server/alerts.js` (`ALERT_RULES`). Each says what it watches, when it fires, the impact and the
  section where it is handled. Opening the inbox checks every rule: a rule whose condition holds raises (or refreshes)
  its notification, one that clears resolves it. A rule that comes back later is a new occurrence (open again).

| Rule | Fires when | Section (who sees it) |
|---|---|---|
| `backup` | no backup report, the last attempt failed, or the last good backup is older than 26 h | overview (`dashboard.read`) |
| `config` | one or more server configuration warnings | overview (`dashboard.read`) |
| `ai_off` | the live-AI switch is off | AI usage (`dashboard.read`) |
| `approvals` | a two-person approval is pending (not expired) | approvals (`orders.write` or `admins.write`) |
| `orders_waiting` | an order has waited for contact more than 48 h | orders (`orders.read`) |
| `tickets_waiting` | a support ticket is open more than 48 h | support (`support.read`) |

- Titles and details are fixed text plus a count: never a name, email, phone, order reference or message.
- **تمت المتابعة** (acknowledge, `POST .../:id/ack`) and **أجّل** (snooze 1, 4, 24 or 72 h, `POST .../:id/snooze`)
  need a reason and are audited (`notification_acknowledged`, `notification_snoozed`). Seeing an alert is not enough
  to act on it: acting needs the write permission of what it is about (`actPerm`): `admins.write` for backup and
  config, `ai.write` for ai_off, `orders.write` for waiting orders, `support.write` for old tickets, and for approvals
  the same as the approvals screen (`orders.write` or `admins.write`). Others get 403 and see no buttons.
- The approvals count follows the kinds a role can decide (refunds: `orders.write`; administrator changes:
  `admins.write`), as the approvals screen does; a role with none of them pending sees no approvals alert.
- Opening the inbox evaluates every rule in one transaction behind an advisory lock (`pg_advisory_xact_lock`, with
  `SET LOCAL lock_timeout = '5s'`), so two consoles or instances opening it at once never interleave a raise with a
  resolve. The backup file and config findings are read before the lock is taken.
- The stored approvals count is the global one, so it is never sent: an open approvals alert carries the role's own
  count, a resolved one `count: null`.
- Only the owner can acknowledge or snooze the backup and config alerts (they need `admins.write`).
- The migration runner records migrations by file name, not by the highest number, so `008_price_book.sql` still
  applies if `009_admin_notifications.sql` is already live.
- Table `admin_notifications` (migration `009_admin_notifications.sql`, rollback in `migrations-down/`: roll the app
  back first; the audit log keeps every acknowledge and snooze).

## Price book (ADM-14, FEA-21, O19-10.3)

- Prices are data: table `price_book` (migration `008_price_book.sql`, rollback in `migrations-down/`), one row per
  plan, term and currency, in minor units (piastres: `30000` = EGP 300), with `effective_from`. The seed is the old code
  prices: Essential EGP 300 monthly / 3000 yearly, Plus EGP 450 / 4500.
- Checkout (`POST /api/customer/orders`) and `GET /api/customer/catalog` read the price in force now. The learner and
  marketing screens show `catalog.prices` and hold no price numbers; a saving claim is worked out from the book
  (`client/src/pricing.js`). The fixed billing answers of the landing FAQ (`BILLING_FAQS`, `client/src/landingContent.js`)
  state no amount either. If the book cannot be read, the catalog still answers 200 with `prices: null`,
  `pricesAvailable: false` (access rules unchanged, nobody is signed out) and the screens say "السعر غير متاح الآن"
  with a contact link and no pay button; only order creation answers 503. A plan or term with no row answers 503.
- Plan and term from the request are checked against the lists (`PLANS`, `TERMS`) before any lookup (400 otherwise).
- The learner confirms the amount shown; the order sends it as `expectedAmount`, and if the price changed in between the
  server answers 409 with the current price and creates nothing. Paymob and the webhook use `order.amount`.
- An order copies its amount when it is created, so a price change never alters an existing order (or its payment
  check).
- The section **الأسعار والباقات** (`GET /api/admin/prices`, `orders.read`) shows the prices in force and the
  history. A change (`POST /api/admin/prices`) is a new row, never an edit. It needs `prices.write` (owner only by
  default; the administrator role does not get it), a recent password re-entry, a reason, and it is audited as
  `price_changed` with before and after. It may start now or later; it cannot start in the past. Whole pounds only for
  now, because `orders.amount` is whole EGP.
- Online payment stays off: the price book does not change `checkoutAvailable` (Paymob keys and an https
  `SITE_ORIGIN` are still needed).
- Rollback: roll the app back first, then run the down file by hand. Price changes made after 008 go with the table.
  A rolled-back app charges the prices written in its code (EGP 300/450 monthly, 3000/4500 yearly), not the book;
  existing orders keep their amount either way.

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
- Small learner counts are hidden: a day with 1 to 4 new or active learners shows "<5" (the API sends `value: null,
  suppressed: true`), and the period total is hidden too while any day is hidden. Order and revenue figures are not
  hidden.
- The hiding is display level only. It keeps small daily counts off the KPI card; it is not access control. Anyone with
  `users.read` still sees the learner list with each account's creation date. The overview shows totals only; its
  learner counts need `users.read`, and learner rows come only from the users routes, which need `users.read`.
- The overview cards above the KPIs are current totals, not per-day counts: learners, verified, paid and refunded
  orders count everything so far; suspended accounts, active subscriptions, pending orders, open tickets and new leads
  count the current state. None is a per-day number, so they are shown as numbers and the "<5" rule does not apply.
- The queries filter on the raw timestamps from 00:00 Cairo time, so `users_created_at_idx` (001) and
  `orders_paid_at_idx` (migration 006, down file `server/db/migrations-down/006_kpi_indexes.down.sql`) can be used.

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
