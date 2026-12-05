-- Rollback for 007_event_traffic. Run by hand (the app never runs down files).
-- Drops only the traffic marker; the events themselves stay. Code from 007 on inserts into this column, so roll the
-- app back to a release before 007 first.
ALTER TABLE analytics_events DROP COLUMN IF EXISTS traffic;
DELETE FROM schema_migrations WHERE name = '007_event_traffic.sql';
