-- Rollback for 016_certificates. Run by hand (the app never runs down files), only with CERTIFICATES not set to true.
-- Removes every certificate: their numbers then fail verify. Placement results and the audit log are untouched.
DROP TABLE IF EXISTS certificates;
DELETE FROM schema_migrations WHERE name = '016_certificates.sql';
