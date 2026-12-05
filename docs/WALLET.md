# Wallet record ledger (row 36)

Status: the table and the repo layer exist; **nothing uses them yet** (no route, no learner screen, no admin screen).

**This is a record, not a wallet that holds money.** Nothing here moves money, nothing calls a payment provider, and no
code in this PR reads `PAYMOB_*`. The repo has no `PAYMENTS_ENABLED` setting: online checkout is on only when all four
`PAYMOB_*` keys are set (`server/customer.js`, `server/config.js`), and it stays off today. The ledger works the same
either way. This default (an English-only record ledger) was chosen for the owner and may be changed.

## Table `wallet_ledger` (migration `011_wallet_ledger.sql`, rollback in `migrations-down/`)

| Column | Meaning |
|---|---|
| `seq` | identity number; the order of the ledger |
| `id` | text id (uuid), unique |
| `user_id` | the learner's opaque id (no name, email or phone is stored) |
| `kind` | `credit`, `refund`, `payment_record` or `adjustment` |
| `amount_piastres` | whole number of piastres (1 EGP = 100). Never zero. Limit 1,000,000,000.00 EGP |
| `currency` | always `EGP` (a CHECK) |
| `order_reference` | the order (`USL-...`). **Required for a `payment_record`** (a CHECK); optional for the other kinds |
| `actor_type`, `actor_id` | who recorded it: an `admin` with an id, or `system` |
| `reason` | 5 to 500 characters, required. **Free text: it must never hold personal data** (see below) |
| `idempotency_key` | 8 to 100 characters of `A-Z a-z 0-9 _ . : -`, **unique**. Required for `credit`, `refund` and `adjustment`; a `payment_record` may leave it empty (it has its own one-per-order rule) |
| `created_at` | when |

- **Sign rule (a CHECK):** `credit` and `payment_record` are positive, `refund` is negative, `adjustment` is either.
- **Orders hold whole EGP** (`orders.amount`), so an order's amount in piastres is `amount x 100`.
- **A payment record must name its order**, and there is **one payment record per order** (a unique index), so a retry or a
  double click cannot count a payment twice. Refunds and credits may repeat for an order (partial refunds).
- **No foreign keys on purpose** (`user_id`, `order_reference`): the ledger survives the deletion of an account or an
  order row. It holds an opaque id only.

## Idempotency: a retry or a double click writes once

`wallet.insert` takes an `idempotencyKey`. The caller makes it once per intended entry (for example one random id when the
administrator opens the form) and sends the same key again on a retry or a double click.

- **Same key, same data** (user, kind, amount, order, actor and reason): nothing is written; the existing row comes back with
  `replayed: true`. This holds when two requests arrive at the same moment: the second waits for the first, then returns its row.
- **Same key, different data**: refused with **409** ("already used for a different entry"). Nothing is written.
- **Different keys**: both are written. Two real entries of the same amount are two keys.
- **No key** for a credit, refund or adjustment: refused (400). A `payment_record` needs no key; a second one for the same
  order is refused with 409.
- A route must **not write a second audit row for a replay** (`replayed: true`): one entry, one audit row.

## Append-only

Three guards, and they are not equal:

- **The grant is the real guard.** `docs/audit-roles.sql` gives the app role `SELECT` and `INSERT` only on this table, so
  the app cannot update or delete a row.
- **The repo** has no update, delete or remove function (`insert`, `listForUser`, `forOrder`, `netRecorded`, `totals`), and a
  test fails if one is added.
- **Triggers** on the table refuse `UPDATE`, `DELETE` and `TRUNCATE` for the app and for any normal role. A table owner or a
  superuser can disable a trigger, so the triggers are a safety net for mistakes, not a lock against someone with those
  rights.

A mistake is corrected with a new `adjustment` row (positive or negative) and a reason, never by editing a row.

## Deploy note

After `npm run db:migrate` (as the owner role), **re-run `docs/audit-roles.sql`** as the database administrator. Until you do,
the app role has no rights on `wallet_ledger` at all (and after any later change to that file it keeps the rights it had).
The grant is the real append-only guard, so a deploy without that step is not finished. See `docs/DEPLOYMENT.md`, the
migration step.

## The net recorded amount is computed

`wallet.netRecorded(q, userId)` is the sum of `amount_piastres` over the user's rows, in piastres, worked out on each call
(0 with no rows). `wallet.totals` gives the same rows grouped by kind. There is no stored column to drift. It is **the net
of everything recorded** (payments and credits in, refunds out), a statement of the record. **It is not a spendable
balance**, so it is not called one: never use it as a spend limit, an available amount or a check before giving access.
Nothing spends it in this PR. If a later PR lets learners spend credit, it must define which kinds count and add a `spend`
kind in its own migration.

## Before a route or screen uses it (not in this PR)

An admin route that calls `wallet.insert` must:

1. need its own permission (for example `wallet.write`, owner and administrator only), a step-up and a written reason;
2. **check that the order exists, and for a `payment_record` that the amount equals `orders.amount * 100`** (the ledger does
   not know the order, so this check is the route's job; a record that does not match the order is refused, and a
   different amount is recorded as an `adjustment` or a `refund`, never as the payment);
3. check that the user exists;
4. write an audit row in the same transaction as the insert (like `order_refund_recorded`), and none for a replay;
5. take the `idempotencyKey` from the form (made once per intended entry), never make a new one per request.

**Hard rule for the read route (admin reads are audited too).** Every admin read of ledger rows (a list, `forOrder` or
`totals`) must write an audit row once the read route exists: the administrator's id, the user id that was read, the number of
rows returned, and **no amounts**. The audit row is written in the same request as the read, and a read that is refused writes
none. The route PR may not merge without it, and its test must show the audit row.

A learner route may only read the learner's own rows. Nothing may call a payment provider from here. Recording a refund
here does not refund anyone: money is returned in the Paymob dashboard (docs/ADMIN_OPERATIONS.md, section 4).

## Personal data and retention (default taken; the owner may change it)

- **`reason` must not hold personal data**: no name, email, phone, address or card details. Write what happened ("refund
  after duplicate payment, ticket 123"), not who. An administrator sees a reminder when the screen is built; the repo cannot
  check free text.
- **Ledger rows are financial records.** They are kept after the learner deletes the account, for the accounting retention
  period, and they hold only the opaque user id, amounts, the order reference, the actor and the reason. The retention
  period is to be set by the owner. This is stated in `docs/PRIVACY_RETENTION.md` and on the privacy page.

## Rollback

`migrations-down/011_wallet_ledger.down.sql` drops the table and **deletes the ledger**. Export it first. It needs no app
rollback only until the first PR that uses the table is released.
