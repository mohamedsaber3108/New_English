-- 014_points_ledger (FEA-11): learning points, one row per award or manual change. Separate from money: it has no
-- amount, no currency and no link to wallet_ledger or orders, and nothing converts points into money.
-- UNIQUE (user_id, rule, source) is the anti-farming key: the same source (for example the same activity ref on the
-- same learner day, or the same review card on the same day) can earn points for a rule only once.
-- Manual changes (rule 'manual') carry the admin and a reason code; the audit log holds the full record.
CREATE TABLE points_ledger (
  id          text PRIMARY KEY,
  user_id     text NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  delta       integer NOT NULL CHECK (delta <> 0 AND delta BETWEEN -100000 AND 100000),
  rule        text NOT NULL,
  source      text NOT NULL,
  day         text NOT NULL,
  actor       text,
  reason      text,
  created_at  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, rule, source)
);
CREATE INDEX points_ledger_user_day_idx ON points_ledger (user_id, day, rule);
