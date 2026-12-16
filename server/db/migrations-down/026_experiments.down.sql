-- Undo 026: remove the exposure records. Experiment definitions in the meta table are not read any more once the
-- code is rolled back, and every setting returns to its Control Center value.
DROP TABLE IF EXISTS experiment_exposures;
DELETE FROM schema_migrations WHERE name = '026_experiments.sql';