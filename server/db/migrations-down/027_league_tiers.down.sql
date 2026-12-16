-- Undo 027: remove the league tables. Every learner goes back to one shared weekly table, as before this upgrade.
DROP TABLE IF EXISTS league_tiers;
DROP TABLE IF EXISTS league_settlements;
DELETE FROM schema_migrations WHERE name = '027_league_tiers.sql';
