-- Undo 033: removes season, mission and mistake records. XP, activities and review cards stay.
DROP TABLE IF EXISTS season_days;
DROP TABLE IF EXISTS season_members;
DROP TABLE IF EXISTS mission_days;
DROP TABLE IF EXISTS mission_weeks;
DROP TABLE IF EXISTS error_events;
DELETE FROM schema_migrations WHERE name = '033_practice_loop.sql';
