-- 026_experiments (C19): A/B tests on engine settings.
-- The experiments themselves (name, setting, test value, split, status) live in the meta table like the other
-- Control Center lists. This table records who was shown which variant, once per learner per experiment, so the
-- outcome (did they come back, how much XP) can be read per variant. The learner id is the only personal field and
-- the row is removed with the learner. Everything is additive; the down file removes the table.
CREATE TABLE experiment_exposures (
  experiment_id text NOT NULL,
  user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  variant text NOT NULL CHECK (variant IN ('A', 'B')),
  exposed_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (experiment_id, user_id)
);
CREATE INDEX experiment_exposures_user ON experiment_exposures (user_id);