-- 010_curriculum (FEA-1): curriculum as data. Units hold lessons, lessons hold exercises. Each row is a draft or
-- published; learners only ever read published rows, and only inside a published parent (server/db/repo.js
-- curriculum.*). New tables only: no existing table or row changes, and nothing reads these tables yet.
-- Order is the `position` column; rows with the same position are ordered by id, so the order is always the same.
-- A slug is the stable name used outside the table (for lessons it is the ref that learning_activities already store,
-- e.g. 'cafe'), so the later switch from client/src/data.js keeps every learner's history valid.
CREATE TABLE units (
  id            text PRIMARY KEY,
  slug          text NOT NULL UNIQUE,
  title         text NOT NULL,
  summary       text NOT NULL DEFAULT '',
  level         text NOT NULL DEFAULT '',
  position      integer NOT NULL DEFAULT 0 CHECK (position >= 0),
  status        text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published')),
  published_at  timestamptz,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX units_status_position_idx ON units (status, position, id);

CREATE TABLE lessons (
  id            text PRIMARY KEY,
  unit_id       text NOT NULL REFERENCES units (id) ON DELETE RESTRICT,
  slug          text NOT NULL UNIQUE,
  title         text NOT NULL,
  summary       text NOT NULL DEFAULT '',
  level         text NOT NULL DEFAULT '',
  position      integer NOT NULL DEFAULT 0 CHECK (position >= 0),
  status        text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published')),
  published_at  timestamptz,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX lessons_unit_position_idx ON lessons (unit_id, position, id);
CREATE INDEX lessons_status_idx ON lessons (status);

-- kind is free text on purpose (the exercise types will grow); content is the exercise itself (prompt, options,
-- answer key). The answer key never goes to a learner through the repo's learner reads.
CREATE TABLE exercises (
  id            text PRIMARY KEY,
  lesson_id     text NOT NULL REFERENCES lessons (id) ON DELETE RESTRICT,
  kind          text NOT NULL,
  position      integer NOT NULL DEFAULT 0 CHECK (position >= 0),
  content       jsonb NOT NULL DEFAULT '{}',
  status        text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published')),
  published_at  timestamptz,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX exercises_lesson_position_idx ON exercises (lesson_id, position, id);
CREATE INDEX exercises_status_idx ON exercises (status);
