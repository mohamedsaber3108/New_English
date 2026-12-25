-- Undo 032: removes the partner memory and the scene results. Learning activities are not touched.
DROP TABLE IF EXISTS scene_memory;
DROP TABLE IF EXISTS scene_plays;
DELETE FROM schema_migrations WHERE name = '032_scene_plus.sql';
