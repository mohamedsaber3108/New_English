-- Rollback for 011_wallet_ledger. Run by hand (the app never runs down files).
-- No app rollback is needed first ONLY until the first pull request that reads or writes this table is released. After
-- that, roll the app back before running it.
-- This DELETES the ledger (the table is a financial record): export it first (SELECT * FROM wallet_ledger ORDER BY seq).
-- Dropping the table removes its triggers with it.
DROP TABLE IF EXISTS wallet_ledger;
DROP FUNCTION IF EXISTS wallet_ledger_append_only();
DELETE FROM schema_migrations WHERE name = '011_wallet_ledger.sql';
