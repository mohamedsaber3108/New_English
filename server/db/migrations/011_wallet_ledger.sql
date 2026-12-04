-- 011_wallet_ledger (row 36): an English-only RECORD ledger of credits, refunds and payment records. It records facts; it
-- never moves money and nothing here calls a payment provider. The net recorded amount is NOT stored: it is the sum of the rows
-- (server/db/repo.js wallet.netRecorded).
-- Append-only: the app inserts and reads, and never updates or deletes. Three guards: the repo has no update or delete
-- function; docs/audit-roles.sql gives the app role SELECT and INSERT only on this table (THIS is the real guard: re-run
-- that file after migrating); and the triggers below refuse UPDATE, DELETE and TRUNCATE for the app and any normal role.
-- A table owner or a superuser can still disable a trigger, so the triggers are a safety net, not a lock. A correction is a
-- new 'adjustment' row, never an edit.
-- A payment record must name its order (a CHECK). The reason is free text typed by an administrator: it must not hold
-- personal data (no name, email, phone or card details); the ledger is kept after an account is deleted.
-- Amounts are integer piastres (1 EGP = 100 piastres; orders.amount holds whole EGP, so an order's amount is x 100).
-- Sign: credit and payment_record are positive, refund is negative, adjustment is either (never zero).
-- user_id and order_reference are plain text with no foreign key on purpose: the ledger must survive the deletion of an
-- account or an order row, and it holds no name, email or phone (an opaque id only).
CREATE TABLE wallet_ledger (
  seq               bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  id                text NOT NULL UNIQUE,
  user_id           text NOT NULL,
  kind              text NOT NULL CHECK (kind IN ('credit', 'refund', 'payment_record', 'adjustment')),
  amount_piastres   bigint NOT NULL CHECK (amount_piastres <> 0 AND abs(amount_piastres) <= 100000000000),
  currency          text NOT NULL DEFAULT 'EGP' CHECK (currency = 'EGP'),
  order_reference   text,
  actor_type        text NOT NULL CHECK (actor_type IN ('admin', 'system')),
  actor_id          text,
  reason            text NOT NULL CHECK (char_length(btrim(reason)) >= 5 AND char_length(reason) <= 500),
  created_at        timestamptz NOT NULL DEFAULT now(),
  -- A caller-chosen key that makes a retry or a double click safe: the same key is stored once (UNIQUE). Required for a credit,
  -- a refund and an adjustment. A payment record has its own guard (one per order) and may leave the key empty.
  idempotency_key   text,
  CONSTRAINT wallet_ledger_idempotency_key_uniq UNIQUE (idempotency_key),
  CONSTRAINT wallet_ledger_idempotency_required_chk CHECK (kind = 'payment_record' OR idempotency_key IS NOT NULL),
  CONSTRAINT wallet_ledger_idempotency_format_chk CHECK (idempotency_key IS NULL OR idempotency_key ~ '^[A-Za-z0-9_.:-]{8,100}$'),
  CONSTRAINT wallet_ledger_sign_chk CHECK (
    (kind IN ('credit', 'payment_record') AND amount_piastres > 0) OR (kind = 'refund' AND amount_piastres < 0) OR kind = 'adjustment'),
  CONSTRAINT wallet_ledger_payment_order_chk CHECK (kind <> 'payment_record' OR order_reference IS NOT NULL),
  CONSTRAINT wallet_ledger_actor_chk CHECK (actor_type = 'system' OR actor_id IS NOT NULL)
);
CREATE INDEX wallet_ledger_user_idx ON wallet_ledger (user_id, seq);
CREATE INDEX wallet_ledger_order_idx ON wallet_ledger (order_reference) WHERE order_reference IS NOT NULL;
-- one payment record per order (a retry or a double click must not count a payment twice)
CREATE UNIQUE INDEX wallet_ledger_payment_once_idx ON wallet_ledger (order_reference) WHERE kind = 'payment_record';

CREATE FUNCTION wallet_ledger_append_only() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'wallet_ledger is append-only: % is not allowed (add an adjustment row instead)', TG_OP USING ERRCODE = '42501';
END;
$$;
CREATE TRIGGER wallet_ledger_no_row_change BEFORE UPDATE OR DELETE ON wallet_ledger FOR EACH ROW EXECUTE FUNCTION wallet_ledger_append_only();
CREATE TRIGGER wallet_ledger_no_truncate BEFORE TRUNCATE ON wallet_ledger FOR EACH STATEMENT EXECUTE FUNCTION wallet_ledger_append_only();
