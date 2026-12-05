-- 016_certificates (FEA-15): a learner's CEFR-style level certificate. The number is random (not derived from the
-- learner); a public verify page shows only what the learner chose to share. Revoke and reissue keep the old row
-- (status revoked, with the reason and the certificate that replaced it), so an old number fails verify.
CREATE TABLE certificates (
  id             text PRIMARY KEY,
  number         text NOT NULL UNIQUE,
  user_id        text NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  level          text NOT NULL CHECK (level IN ('A1', 'A2', 'B1', 'B2', 'C1', 'C2')),
  skill_levels   jsonb NOT NULL DEFAULT '{}',
  assessment_id  text,
  share_name     boolean NOT NULL DEFAULT false,
  display_name   text,
  issued_at      timestamptz NOT NULL DEFAULT now(),
  status         text NOT NULL DEFAULT 'valid' CHECK (status IN ('valid', 'revoked')),
  revoked_at     timestamptz,
  revoke_reason  text,
  replaced_by    text,
  CHECK (share_name OR display_name IS NULL)
);
CREATE INDEX certificates_user_idx ON certificates (user_id, issued_at DESC);
