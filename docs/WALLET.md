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
| `order_reference` | the order (`USL-...`) when there is one, else empty |
| `actor_type`, `actor_id` | who recorded it: an `admin` with an id, or `system` |
| `reason` | 5 to 500 characters, required |
| `created_at` | when |

- **Sign rule (a CHECK):** `credit` and `payment_record` are positive, `refund` is negative, `adjustment` is either.
- **Orders hold whole EGP** (`orders.amount`), so an order's amount in piastres is `amount x 100`.
- **One payment record per order** (a unique index), so a retry or a double click cannot count a payment twice.
  Refunds and credits may repeat for an order (partial refunds).
- **No foreign keys on purpose** (`user_id`, `order_reference`): the ledger survives the deletion of an account or an
  order row. It holds an opaque id only. If privacy rules later require removing it, that needs its own decision; the
  append-only rule below is deliberate.

## Append-only

- The repo's `wallet` object has `insert`, `listForUser`, `forOrder`, `balance` and `totals`. It has **no update,
  delete or remove function**, and a test fails if one is added.
- The table has triggers that refuse `UPDATE`, `DELETE` and `TRUNCATE` for every role.
- `docs/audit-roles.sql` gives the app role `SELECT` and `INSERT` only on this table. **After the migration, re-run
  `docs/audit-roles.sql`** as the database administrator (see `docs/DEPLOYMENT.md`, the migration step).
- A mistake is corrected with a new `adjustment` row (positive or negative) and a reason, never by editing a row.

## The balance is computed

`wallet.balance(q, userId)` is the sum of `amount_piastres` over the user's rows, in piastres, worked out on each call
(0 with no rows). `wallet.totals` gives the same rows grouped by kind. There is no balance column to drift. The balance
is **the net of everything recorded** (payments and credits in, refunds out). It is not a spendable amount: nothing
spends it in this PR. If a later PR lets learners spend credit, it must define which kinds count and add a `spend` kind
in its own migration.

## Before a route or screen uses it (not in this PR)

An admin route that calls `wallet.insert` must: need its own permission (for example `wallet.write`, owner and
administrator only), need a step-up and a written reason, check the order and the user exist, and write an audit row in
the same transaction as the insert (like `order_refund_recorded`). A learner route may only read the learner's own rows.
Nothing may call a payment provider from here. Recording a refund here does not refund anyone: money is returned in the
Paymob dashboard (docs/ADMIN_OPERATIONS.md, section 4).

## Rollback

`migrations-down/011_wallet_ledger.down.sql` drops the table and **deletes the ledger**. Export it first. It needs no app
rollback only until the first PR that uses the table is released.
