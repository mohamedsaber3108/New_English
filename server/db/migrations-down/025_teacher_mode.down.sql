-- Undo 025: remove assignments, completions, class members and classes. Learning records are untouched.
DROP TABLE IF EXISTS assignment_completions;
DROP TABLE IF EXISTS assignments;
DROP TABLE IF EXISTS class_members;
DROP TABLE IF EXISTS classes;
DELETE FROM schema_migrations WHERE name = '025_teacher_mode.sql';