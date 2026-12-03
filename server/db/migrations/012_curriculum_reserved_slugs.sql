-- 012_curriculum_reserved_slugs (FEA-1 follow-up). A lesson slug is the ref that learning_activities store. The refs
-- coach, story, writing and pronunciation already mean an activity KIND in server/learning.js (KIND_BY_REF), and 'other'
-- is kept back for the same purpose, so a lesson may not use them as its slug (it would be counted as that kind).
-- Units are not refs, so their slugs are not restricted. New constraint only: no table or row changes.
ALTER TABLE curriculum_lessons ADD CONSTRAINT curriculum_lessons_slug_reserved_chk
  CHECK (slug NOT IN ('coach', 'story', 'writing', 'pronunciation', 'other'));
