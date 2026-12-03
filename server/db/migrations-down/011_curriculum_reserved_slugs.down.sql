-- Rollback for 011_curriculum_reserved_slugs. Run by hand (the app never runs down files).
-- Safe at any time: it only removes a constraint. Lessons already saved keep their slugs.
ALTER TABLE curriculum_lessons DROP CONSTRAINT IF EXISTS curriculum_lessons_slug_reserved_chk;
DELETE FROM schema_migrations WHERE name = '011_curriculum_reserved_slugs.sql';
