-- Rollback for 010_curriculum. Run by hand (the app never runs down files).
-- No app rollback is needed first ONLY until the first pull request that reads these tables is released. After that,
-- roll the app back to a release that does not read them before running this file.
-- Drops all curriculum rows (units, lessons, exercises, answer keys): copy them out first if they matter
-- (SELECT * FROM curriculum_units, curriculum_lessons, curriculum_exercises).
DROP TABLE IF EXISTS curriculum_exercises;
DROP TABLE IF EXISTS curriculum_lessons;
DROP TABLE IF EXISTS curriculum_units;
DELETE FROM schema_migrations WHERE name = '010_curriculum.sql';
