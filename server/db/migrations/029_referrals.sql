-- 029_referrals (STATUS 4.8): a referral code per learner, and who was referred by whom.
-- A friend who signs up with a code and then pays gives the sender a free week (see server/referrals.js, REFERRALS=on).
-- Additive only. A learner can be referred once (referred_id is unique) and never by themselves. The rows are removed
-- with the learner. The down file removes both tables.
CREATE TABLE referral_codes (
  user_id text PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  code text NOT NULL UNIQUE CHECK (code ~ '^[A-Z2-9]{8}$'),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE referrals (
  id text PRIMARY KEY,
  referrer_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  referred_id text NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  code text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  rewarded_at timestamptz,
  order_reference text,
  reward_days integer CHECK (reward_days IS NULL OR reward_days BETWEEN 1 AND 31),
  CHECK (referrer_id <> referred_id)
);
CREATE INDEX referrals_referrer ON referrals (referrer_id);
