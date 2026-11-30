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
| admin audit log | 12 months | `AUDIT_RETENTION_DAYS`, run `npm run audit:retention` (docs/ADMIN_OPERATIONS.md) |
| backups | 30 days | `BACKUP_RETENTION_DAYS` in `scripts/backup.sh` |
| account, learning data, orders, tickets | until the learner deletes the account | - |
| leads | until handled and deleted on request | - |

## Providers

| Provider | When | What is sent | Not sent |
|---|---|---|---|
| OpenAI (or the endpoint in `OPENAI_BASE_URL`) | coach and live scenes, only when `OPENAI_API_KEY` is set | message text, level, goal, scene text | name, email, phone, user id |
| Paymob | checkout, only when all `PAYMOB_*` keys and an https `SITE_ORIGIN` are set (off today) | order reference, amount, and the billing name, email and phone Paymob requires; the card is typed on Paymob's page | card data never reaches this server |
| Resend | verification and password-reset email, only when `RESEND_API_KEY` is set | the email address and the message | password |

The coach and the live scene show a line under the message box: messages go to OpenAI; do not share names, phone numbers or passwords.
