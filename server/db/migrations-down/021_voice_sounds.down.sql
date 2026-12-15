-- Reverts 021_voice_sounds (practice history only).
DROP TABLE IF EXISTS voice_sound_events;
DELETE FROM schema_migrations WHERE name = '021_voice_sounds.sql';
