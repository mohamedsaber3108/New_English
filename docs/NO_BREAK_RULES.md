# No-break rules

Every pull request keeps these rules. A PR that must break one names it in the PR text and waits for the owner.

## 1. Keep API contracts

- Do not remove or rename an `/api` route, a response field, or a status code that a client uses.
- Add fields instead of changing them. A new required request field needs a default for old clients.
- Admin routes keep the permission table in `tests/route-permissions.test.mjs` up to date; a new route without a table entry fails the test.
- Contracts written down stay true: `docs/ADMIN_AI_CONTRACT.json` (`additionalProperties: false` means a new field needs a contract change first).
- Error answers stay JSON with an `error` string. Unknown `/api` paths stay a JSON 404.

## 2. Additive migrations with a down file

- A migration only adds: new tables, new columns with a default or null, new indexes.
- Each new `server/db/migrations/NNN_name.sql` has `server/db/migrations-down/NNN_name.down.sql`.
- Never edit a migration that is already on `main`. Write a new one.
- Dropping or renaming a column takes two releases: stop using it first, remove it later.
- A migration that can fail on real data (for example a unique index) checks first and stops with a clear message.
- Back up before running migrations on a live database (`docs/BACKUP_RESTORE.md`).

## 3. Behind a flag

- New behaviour that touches learners, money or AI spend ships off by default behind an environment setting.
- Payments stay off until the owner turns them on. Do not change how `paymentEnabled()` decides.
- The flag name and its default go in `.env.example` and in the PR text.
- Turning the flag off must bring back the old behaviour with a restart, no deploy (environment settings are read at start).

## 4. One billing consumer

- `POST /api/paymob/webhook` is the only code that marks an order paid from the payment provider.
- Do not add a second webhook, poller or script that changes order or entitlement state from provider data.
- Manual activation stays in the admin route with step-up, a reason and the audit entry.
- Each provider event is stored once (`payment_events`); replays answer 200 and change nothing.

## 5. Adoption checklist for a new component

Before a new screen part, server module or engine is merged:

- [ ] It reuses what exists (design tokens, `Notice`, `Badge`, `adminApi`, `repo`, the engine registry) instead of a copy.
- [ ] Arabic text is right-to-left; English inside it carries `lang="en" dir="ltr"`.
- [ ] Keyboard works, focus is visible, reduced motion is respected.
- [ ] Loading, empty, error and no-permission states are shown in words, not only by colour.
- [ ] It sends no secret or personal data to the browser, a log or a provider beyond what the privacy page says (`docs/PRIVACY_RETENTION.md`, added by SEC-7).
- [ ] It has a test, and it is listed in the `npm test` script.
- [ ] A new server file is added to `npm run check`.
- [ ] A new engine is registered in `server/engines/` and shows in `GET /api/admin/engines`.
- [ ] A new npm package was approved by the owner first.
