-- Rollback for 010_curriculum. Run by hand (the app never runs down files).
-- Nothing reads these tables yet, so the app does not need to be rolled back first. Drops all curriculum rows
-- (units, lessons, exercises): copy them out first if they matter (SELECT * FROM units, lessons, exercises).
DROP TABLE IF EXISTS exercises;
DROP TABLE IF EXISTS lessons;
DROP TABLE IF EXISTS units;
DELETE FROM schema_migrations WHERE name = '010_curriculum.sql';
