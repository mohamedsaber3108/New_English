-- Reverts 019_mpgs_checkout. Orders and their amounts are kept.
ALTER TABLE orders DROP COLUMN IF EXISTS gateway_session_id;
ALTER TABLE orders DROP COLUMN IF EXISTS payment_provider;
DELETE FROM schema_migrations WHERE name = '019_mpgs_checkout.sql';
