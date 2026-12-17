-- Reverts 022_activity_day_index (an index only).
DROP INDEX IF EXISTS learning_activities_day_idx;
DELETE FROM schema_migrations WHERE name = '022_activity_day_index.sql';
