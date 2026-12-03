# Privacy: deletion, retention and providers (SEC-7)

The learner-facing text is the privacy page (`#privacy`, `client/src/Customer.jsx`). This file is the operator view.
Keep the two in step.

## Account deletion

`DELETE /api/customer/account` (password required) runs in one transaction:

| Data | How it goes |
|---|---|
| account, sessions, entitlements, orders, support tickets, security tokens | `users` row deleted; foreign keys cascade |
| learning activities, review cards, assessments, AI usage counts | foreign keys cascade (migrations 002, 004) |
| payment events (provider payloads) | `paymentEvents.removeForUser`, before the orders go |
| usage events (`analytics_events`) | `analytics.removeForUser` (no foreign key: anonymous rows have no user) |
| audit log | chained rows keep only the pseudonymous user id (rewriting them would break tamper evidence); older rows have the id cleared |
| browser data | the account screen clears the local profile and the service worker caches |

Not removed by deletion:
- contact-form leads (matched by nothing but the email the person typed); removed on request through support.
- backups, until they age out (below).
- the legacy JSON file (`CUSTOMER_DB_FILE`) if it is still on disk after the one-time import. Remove it after the import is checked.

## Retention

| Data | Kept | Set by |
|---|---|---|
| learner sessions | 30 days at most | `server/customer.js` `maxAge`; expired rows purged every 15 minutes |
| usage events | 180 days | `ANALYTICS_RETENTION_DAYS` (default taken, owner may change); purged every 15 minutes |
| admin audit log | up to 12 months when the retention job runs | `AUDIT_RETENTION_DAYS` (365); the job is manual: an operator runs `npm run audit:retention` with the retention role (docs/ADMIN_OPERATIONS.md). Without it, rows are kept longer |
| backups, local copies | 30 days | `BACKUP_RETENTION_DAYS` in `scripts/backup.sh` (prunes local files only) |
| backups, off-site copy (`BACKUP_S3_URI`) | the bucket's own rule | not pruned by the script; the operator must set a bucket lifecycle rule of 30 days or less |
| room text messages | not stored | sent live to room members (Redis pub/sub when `REDIS_URL` is set); not written to the database or logs |
| room membership (display name: the account first name, or free text up to 24 characters on open deployments; room code) | while in the room, then about 3 minutes | memory, or a Redis hash whose 180 s expiry is set on join and again on every heartbeat (`server/rooms.js`) |
| account, learning data, orders, tickets | until the learner deletes the account | - |
| leads | until handled and deleted on request | - |

When `ANALYTICS_RETENTION_DAYS`, `BACKUP_RETENTION_DAYS` or `AUDIT_RETENTION_DAYS` changes, edit the privacy page text (`client/src/Customer.jsx`, `policies.privacy`) in the same change, because the page states the numbers.

## Usage events: catalog and metrics (ADM-11)

`POST /api/events` stores only the events listed in `server/events.js` (`EVENT_CATALOG`). `GET /api/events/catalog` returns the same list and the metric dictionary (`METRIC_DICTIONARY`), with no data.

| Rule | How |
|---|---|
| no password, message, token or other typed text | only the meta keys the catalog lists are kept, each one value of a fixed list (`cta.id` from `CTA_IDS`, `activity` from `ACTIVITY_IDS`: the scenario ids plus coach, pronunciation, writing, story and review; plan, term, category, choice) or a whole number 0-100000. No free string fits, so anything else is dropped |
| no tokens in the path | only a known page name is kept (`PAGES`, the app's hash routes), stored as `/#<page>`; the query string and anything after the first hash segment are dropped (`/#reset-password/abc?x` is stored as `/#reset-password`). Any other path is stored as null |
| consent respected | an event is stored only when the request has `consent: 'analytics'`, which the browser sends only after the visitor chose "السماح بالقياس" (`client/src/analytics.js`). Without it the answer is 202 `{stored:false}` and nothing is written. The `consent` event itself records the choice without a user id: the banner sends it for both buttons ("الضروري فقط" and "السماح بالقياس", `recordConsent`, no cookie), so `analytics_opt_in_share` counts both, and the privacy page says the choice is recorded without identifiers |
| test and demo traffic apart | each row has `traffic`: `test` when the environment (`APP_ENV` when set, else `NODE_ENV`) is `development`, `test`, `staging` or `local`, the same rule as the console's environment bar (`client/src/environment.js`), so `APP_ENV=prod` or `live` counts as production; `demo` in production when the request has header `X-Usam-Traffic: demo` (or `traffic: 'demo'`); otherwise `live`. Every metric counts `live` rows only |

The `traffic` column comes from migration `007_event_traffic.sql` (rows that exist become `live`). The rollback is `server/db/migrations-down/007_event_traffic.down.sql`: roll the app back to a release before 007 first, because the code from 007 on writes the column.

## Providers

| Provider | When | What is sent | Not sent |
|---|---|---|---|
| OpenAI (or the endpoint in `OPENAI_BASE_URL`) | coach and live scenes, only when `OPENAI_API_KEY` is set | message text, level, goal, scene text | name, email, phone, user id |
| Paymob | checkout, only when all `PAYMOB_*` keys and an https `SITE_ORIGIN` are set (off today) | order reference, amount, and the billing name, email and phone Paymob requires; the card is typed on Paymob's page | card data never reaches this server |
| Resend | verification and password-reset email, only when `RESEND_API_KEY` is set | the email address and the message | password |
| The browser's speech service | voice typing and read-aloud (Web Speech API) | the voice, processed by the browser's own provider (in Chrome that is Google); this server never receives audio | - |

The coach and the live scene show a line under the message box, in English and Arabic (`lang="ar" dir="rtl"`): messages go to OpenAI, voice uses the browser's speech service, do not share names, phone numbers or passwords.
