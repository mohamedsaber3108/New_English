-- Rollback for 009_admin_notifications. Run by hand (the app never runs down files).
-- Roll the app back to a release before 009 first: from 009 on, the console inbox reads and writes this table.
-- Only inbox state is lost (raised alerts, acknowledgements, snoozes); the audit log keeps every acknowledge and snooze.
DROP TABLE IF EXISTS admin_notifications;
DELETE FROM schema_migrations WHERE name = '009_admin_notifications.sql';
