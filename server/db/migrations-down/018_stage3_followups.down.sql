-- Reverts 018_stage3_followups.
DROP INDEX IF EXISTS learner_messages_created_idx;
DELETE FROM schema_migrations WHERE name = '018_stage3_followups.sql';
