-- 010_curriculum (FEA-1): curriculum as data. Units hold lessons, lessons hold exercises. Each row is a draft or
-- published; learners only ever read published rows, and only inside a published parent (server/db/repo.js
-- curriculum.*). New tables only: no existing table or row changes, and nothing reads these tables yet.
-- Order is the `position` column; rows with the same position are ordered by id, so the order is always the same.
-- A slug is the stable name used outside the table (for lessons it is the ref that learning_activities already store,
-- e.g. 'cafe'), so the later switch from client/src/data.js keeps every learner's history valid. The slug rule is the
-- same as the activity ref rule in server/learning.js (parseActivity): lower-case letters, digits, '_' and '-', 2 to 40
-- characters, starting with a letter or digit.
-- published_at is set exactly when status = 'published' (a CHECK on each table).
CREATE TABLE curriculum_units (
  id            text PRIMARY KEY,
  slug          text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9][a-z0-9_-]{1,39}$'),
  title         text NOT NULL,
  summary       text NOT NULL DEFAULT '',
  level         text NOT NULL DEFAULT '',
  position      integer NOT NULL DEFAULT 0 CHECK (position >= 0),
  status        text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published')),
  published_at  timestamptz,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT curriculum_units_published_at_chk CHECK ((status = 'published') = (published_at IS NOT NULL))
);
CREATE INDEX curriculum_units_status_position_idx ON curriculum_units (status, position, id);

CREATE TABLE curriculum_lessons (
  id            text PRIMARY KEY,
  unit_id       text NOT NULL REFERENCES curriculum_units (id) ON DELETE RESTRICT,
  slug          text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9][a-z0-9_-]{1,39}$'),
  title         text NOT NULL,
  summary       text NOT NULL DEFAULT '',
  level         text NOT NULL DEFAULT '',
  position      integer NOT NULL DEFAULT 0 CHECK (position >= 0),
  status        text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published')),
  published_at  timestamptz,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT curriculum_lessons_published_at_chk CHECK ((status = 'published') = (published_at IS NOT NULL))
);
CREATE INDEX curriculum_lessons_unit_position_idx ON curriculum_lessons (unit_id, position, id);

-- kind is free text on purpose (the exercise types will grow). `content` is what a learner may see (prompt, option
-- texts, media). The answer key lives in its OWN column, answer_key, which no learner read selects: learner reads
-- name their columns and leave answer_key out, so a new key name can never leak (there is no deny-list).
CREATE TABLE curriculum_exercises (
  id            text PRIMARY KEY,
  lesson_id     text NOT NULL REFERENCES curriculum_lessons (id) ON DELETE RESTRICT,
  kind          text NOT NULL,
  position      integer NOT NULL DEFAULT 0 CHECK (position >= 0),
  content       jsonb NOT NULL DEFAULT '{}',
  answer_key    jsonb NOT NULL DEFAULT '{}',
  status        text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published')),
  published_at  timestamptz,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT curriculum_exercises_published_at_chk CHECK ((status = 'published') = (published_at IS NOT NULL))
);
CREATE INDEX curriculum_exercises_lesson_position_idx ON curriculum_exercises (lesson_id, position, id);
