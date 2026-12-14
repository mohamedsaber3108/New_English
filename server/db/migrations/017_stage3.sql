-- 017_stage3: Control Center storage for the Stage 3 engines.
-- In-app messages to learners (written by automation rules or by an admin broadcast).
CREATE TABLE learner_messages (
  id          text PRIMARY KEY,
  user_id     text NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  source      text NOT NULL,              -- 'automation:<rule id>' | 'broadcast' | 'admin'
  period_key  text,                       -- automation cooldown key; one message per learner per key
  title       text NOT NULL,
  body        text NOT NULL,
  tone        text NOT NULL DEFAULT 'info' CHECK (tone IN ('info', 'success', 'warning')),
  created_at  timestamptz NOT NULL DEFAULT now(),
  read_at     timestamptz
);
CREATE UNIQUE INDEX learner_messages_period_key ON learner_messages (user_id, period_key) WHERE period_key IS NOT NULL;
CREATE INDEX learner_messages_user_time_idx ON learner_messages (user_id, created_at DESC);

-- One row per automation run (scheduled or started by an admin), for the Control Center log.
CREATE TABLE automation_runs (
  id          text PRIMARY KEY,
  started_at  timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz,
  trigger     text NOT NULL,              -- 'schedule' | 'manual' | 'dry-run'
  actor       text,
  rules       integer NOT NULL DEFAULT 0,
  matched     integer NOT NULL DEFAULT 0,
  acted       integer NOT NULL DEFAULT 0,
  detail      jsonb NOT NULL DEFAULT '{}'
);
CREATE INDEX automation_runs_time_idx ON automation_runs (started_at DESC);
CREATE INDEX learning_activities_ref_idx ON learning_activities (ref text_pattern_ops); -- serves ref LIKE 'situation-%'
