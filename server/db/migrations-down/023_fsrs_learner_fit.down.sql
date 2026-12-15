-- Undo 023: drop the per-learner fit and its review history. Review cards themselves are untouched, so scheduling
-- returns to the FSRS-6 defaults (or SM-2 when SCHEDULER is not fsrs), exactly as before the migration.
DROP TABLE IF EXISTS review_events;
DROP TABLE IF EXISTS fsrs_params;
DELETE FROM schema_migrations WHERE name = '023_fsrs_learner_fit.sql';