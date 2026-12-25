-- 030_consents (step 0.6): what a learner agreed to or refused, with the version of the text and the time.
-- kind: 'ai' (text to the AI provider abroad), 'speech' (audio heard by the browser's own service), 'age' (age range).
-- Every choice is a new row, so the history stays; the latest row counts. Removed with the learner. Additive only.
CREATE TABLE consents (
  id bigserial PRIMARY KEY,
  user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('ai', 'speech', 'age')),
  version text NOT NULL,
  choice text NOT NULL CHECK (choice IN ('yes', 'no', 'adult', 'under18')),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX consents_user ON consents (user_id, kind, id DESC);
