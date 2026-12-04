-- Rollback for 014_points_ledger. Run by hand (the app never runs down files), only with POINTS_LEDGER not set to true.
-- Removes the points ledger. XP (learning_activities.xp), wallets and orders are untouched.
DROP TABLE IF EXISTS points_ledger;
DELETE FROM schema_migrations WHERE name = '014_points_ledger.sql';
