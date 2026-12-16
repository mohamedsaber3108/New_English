-- 025_teacher_mode (C15): classes, members, assignments and completions, on only when TEACHER_MODE=on.
-- A teacher creates a class and shares an 8-character code; learners join with it. Assignments are simple links to
-- existing practice (scene, reader, writing, review) or a custom task. Completions are recorded by the learner and
-- read by the class teacher. No learner data is public: a class is visible only to its teacher and its members.
-- Everything is additive; the down file removes the four tables.
CREATE TABLE classes (
  id text PRIMARY KEY,
  teacher_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name text NOT NULL,
  code text NOT NULL UNIQUE CHECK (code ~ '^[A-Z2-9]{8}$'),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX classes_teacher ON classes (teacher_id, created_at DESC);
CREATE TABLE class_members (
  class_id text NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
  learner_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  joined_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (class_id, learner_id)
);
CREATE INDEX class_members_learner ON class_members (learner_id, joined_at DESC);
CREATE TABLE assignments (
  id text PRIMARY KEY,
  class_id text NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
  teacher_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('scene', 'reader', 'review', 'writing', 'custom')),
  ref text,
  note text NOT NULL DEFAULT '',
  due_at bigint,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX assignments_class ON assignments (class_id, created_at DESC);
CREATE INDEX assignments_teacher ON assignments (teacher_id);
CREATE TABLE assignment_completions (
  assignment_id text NOT NULL REFERENCES assignments(id) ON DELETE CASCADE,
  learner_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  completed_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (assignment_id, learner_id)
);
CREATE INDEX assignment_completions_learner ON assignment_completions (learner_id);