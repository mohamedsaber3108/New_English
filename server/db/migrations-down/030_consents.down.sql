-- Undo 030: remove the consent records. Export them first: they are the proof of consent (docs/DATA_MAP.md).
DROP TABLE IF EXISTS consents;
DELETE FROM schema_migrations WHERE name = '030_consents.sql';
