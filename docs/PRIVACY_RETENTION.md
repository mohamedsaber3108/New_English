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
| wallet ledger (`wallet_ledger`, migration 011; nothing writes to it yet) | **kept**: rows are financial records, with no foreign key to the account, and hold only the opaque user id, amounts, the order reference, who recorded it (the administrator's id) and why (the reason, which must not contain personal data). Default taken; the owner may change it |
| browser data | the account screen clears the local profile and the service worker caches |

Not removed by deletion:
- contact-form leads (matched by nothing but the email the person typed); removed on request through support.
- backups, until they age out (below).
- CSV files an administrator exported (ADM-20, docs/ADMIN_OPERATIONS.md "CSV export"): once downloaded they are outside the
  deletion promise and the retention periods. The administrator must delete them after use; the audit log records
  who exported what, when and why.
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
| wallet ledger rows (credits, refunds, payment records; each with the administrator's id and the reason) | after account deletion, for the accounting retention period (to be set by the owner; not set yet) | `docs/WALLET.md`; append-only, so a row is not edited or deleted by the app |
| account, learning data, orders, tickets | until the learner deletes the account | - |
| leads | until handled and deleted on request | - |

When `ANALYTICS_RETENTION_DAYS`, `BACKUP_RETENTION_DAYS` or `AUDIT_RETENTION_DAYS` changes, edit the privacy page text (`client/src/Customer.jsx`, `policies.privacy`) in the same change, because the page states the numbers.

## Usage events: catalog and metrics (ADM-11)

`POST /api/events` stores only the events listed in `server/events.js` (`EVENT_CATALOG`). `GET /api/events/catalog` returns the same list and the metric dictionary (`METRIC_DICTIONARY`), with no data.

| Rule | How |
|---|---|
| no password, message, token or other typed text | only the meta keys the catalog lists are kept, each one value of a fixed list (`cta.id` from `CTA_IDS`, `activity` from `ACTIVITY_IDS`: the scenario ids plus coach, pronunciation, writing, story and review; plan, term, category, choice) or a whole number 0-100000. No free string fits, so anything else is dropped |
| no tokens in the path | only a known page name is kept (`PAGES`, the app's hash routes), stored as `/#<page>`; the query string and anything after the first hash segment are dropped (`/#reset-password/abc?x` is stored as `/#reset-password`). Any other path is stored as null |
| consent respected | the SHC-4 server rule below: every event, the `consent` event too, needs `X-Consent-Analytics: 1`, else 403 and nothing is written. The browser sends events only through `sendOptional` (`client/src/send.js`). A stored `consent` event has no user id. No screen sends the `consent` event today, so `analytics_opt_in_share` has no data |
| test and demo traffic apart | each row has `traffic`: `test` when the environment (`APP_ENV` when set, else `NODE_ENV`) is `development`, `test`, `staging` or `local`, the same rule as the console's environment bar (`client/src/environment.js`), so `APP_ENV=prod` or `live` counts as production; `demo` in production when the request has header `X-Usam-Traffic: demo` (or `traffic: 'demo'`); otherwise `live`. Every metric counts `live` rows only |

The `traffic` column comes from migration `007_event_traffic.sql` (rows that exist become `live`). The rollback is `server/db/migrations-down/007_event_traffic.down.sql`: roll the app back to a release before 007 first, because the code from 007 on writes the column.

## Consent purposes (SHC-4)

One list, `PURPOSES` in `client/src/consent.js`, feeds the consent banner and the "your choices" part of the privacy page.

| Purpose | Default | What it covers |
|---|---|---|
| necessary | always on | theme, language, local progress and the consent choice itself, in the browser only |
| analytics | off until allowed | anonymous usage events sent to this server only (`POST /api/events`, kept `ANALYTICS_RETENTION_DAYS`) |

- The choice is stored in the browser (`usam.language.consent`) as `{v: 1, policy, necessary: true, analytics, at}`.
  There is no server-side record.
- **Policy version.** The choice is stored with `POLICY_VERSION` (`client/src/consent.js`, a date). Bump it whenever the
  analytics purpose text changes: a choice made under another version (or an old value without one, such as the
  plain strings `necessary` / `analytics`) reads as "not chosen yet", so the banner returns once and asks again.
- **One send gate.** Every optional send goes through `sendOptional(purpose, payload)` in `client/src/send.js`. It
  returns without sending unless `hasConsent(purpose)` (for usage events, `hasConsent('analytics')`; no stored choice
  means no), and its request carries `X-Consent-Analytics: 1`. It uses
  `fetch` with `keepalive`, not `sendBeacon`, because a beacon cannot carry that header. `tests/consent.test.mjs` fails if
  `/api/events`, `sendBeacon` or an events `fetch` appears in any other client file (with a positive control). Today
  nothing calls the gate: the client sends no analytics events at all.
- **Server rule (default taken, owner may change).** `POST /api/events` exists and every event it accepts is optional
  analytics. It answers 403 and stores nothing unless the request carries `X-Consent-Analytics: 1`. The check runs
  before the JSON parser, so a request without consent gets 403 even with a bad or malformed body (400 only with
  consent). The server sets no CORS headers anywhere, and the custom header forces a preflight, so pages on other sites
  cannot send it. That route is the only writer of usage events (`analytics.add` has no other caller).
- **The send scan** catches any string that is the events path (`'events'`, `'/events'`, `'api/events'`,
  `` `${base}/events` ``), so a call through any helper (`api('events')`, `customerApi('events')`) is caught too.
- **Speech is not analytics.** Read-aloud and voice typing go to the browser's speech service only when the learner
  presses a voice button. They stay outside the analytics gate; instead `fromUserGesture()` (`navigator.userActivation`)
  lets them start only inside a click or key handler. Browsers without that API rely on the call sites, which are all
  click handlers with no await before the call (checked). A click's activation lasts about 5 seconds in Chrome; the
  e2e shows a scripted click 5.6 s later does not start speech, and nothing starts on its own.
- **No server-side proof of consent.** The choice lives only in the browser. The header is the browser's own statement,
  so the server can refuse events sent without it, but it holds no record that a learner agreed.
- The learner can change the choice at any time on the privacy page. A choice made in another tab is picked up too.
- The analytics text says events are deleted after 180 days. That number lives once in `client/src/consent.js`
  (`ANALYTICS_RETENTION_DAYS`, the default of the server setting); `tests/consent.test.mjs` fails if it, the server
  default in `server/customer.js` or the privacy page text in `client/src/Customer.jsx` disagree.
- Page loads send nothing out: before a choice, loading the public pages, the workspace (`#home`) and the coach
  (`#coach`) makes no request to another origin (service-worker requests included), no usage event, no speech-service
  call and no beacon (`tests/e2e/consent.e2e.mjs`, with positive controls that prove each counter works).
- The coach, checkout and email send data only when the learner uses them. The coach has its line under the message
  box and checkout says it moves to Paymob's page (`Customer.jsx`). The email screens (verify, password reset) do not
  name Resend yet; the privacy page does. **Default taken, owner may change:** the
  analytics choice does not cover those features; the privacy page says so.

## Providers

The learner-facing data-flow table on the privacy page comes from `PROVIDERS` in `client/src/consent.js`: when each provider
runs, what is sent, what is not, what our own logs keep, and when it is off. Keep it and this table in step:
`tests/consent.test.mjs` checks that the "Our logs" and "Off when" cells below equal the English text kept in that test
(not in `consent.js`, which ships to the browser and must hold no internal names), that
the Arabic cells carry the same key facts, and that the code still does what each claim says. The legal wording stays
with the owner.

| Provider | When | What is sent | Not sent | Our logs | Off when |
|---|---|---|---|---|---|
| OpenAI (or the endpoint in `OPENAI_BASE_URL`) | coach and live scenes, only when `OPENAI_API_KEY` is set | message text, level, goal, scene text | name, email, phone, user id | counts only (requests, tokens, cost) in the metrics and `ai_usage`; no message text | without `OPENAI_API_KEY`, or when an administrator turns live AI off (ADM-13 switch) |
| Paymob | checkout, only when all `PAYMOB_*` keys and an https `SITE_ORIGIN` are set | order reference, amount, and the billing name, email and phone Paymob requires; the card is typed on Paymob's page | card data never reaches this server | the provider reply as received (`payment_events.raw_body`, it includes the billing data); replies linked to the learner's orders are deleted with the account (a reply that matched no order stays); payment log lines carry event and order ids, not the reply | until all `PAYMOB_*` keys and an https `SITE_ORIGIN` are set |
| Resend | verification and password-reset email, only when `RESEND_API_KEY` is set | the email address and the message | password | no message text and no address in the logs | without `RESEND_API_KEY` and `EMAIL_FROM` |
| The browser's speech service | voice typing and read-aloud (Web Speech API) | the voice, processed by the browser's own provider (in Chrome that is Google); this server never receives audio | - | nothing (this server never receives audio) | until the learner presses a voice button |

The coach and the live scene show a line under the message box, in English and Arabic (`lang="ar" dir="rtl"`): messages go to OpenAI, voice uses the browser's speech service, do not share names, phone numbers or passwords.
