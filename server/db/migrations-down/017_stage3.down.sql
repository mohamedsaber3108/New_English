-- Reverts 017_stage3.
DROP INDEX IF EXISTS learning_activities_ref_idx;
DROP TABLE IF EXISTS automation_runs;
DROP TABLE IF EXISTS learner_messages;
DELETE FROM schema_migrations WHERE name = '017_stage3.sql';
