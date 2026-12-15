-- 023_fsrs_learner_fit (C9): per-learner FSRS-6 timing.
-- review_events keeps the learner's own review history while SCHEDULER=fsrs, so the 21 FSRS weights can be fitted to
-- how they actually remember. Each row stores the card as it was BEFORE the review and the rating the learner gave;
-- the fitter replays that history, so it never needs to read another learner's data.
-- fsrs_params holds one row per learner: the fitted weights, or the defaults with fitted=false when there is not
-- enough history (60 reviews) or the fit did not beat the defaults on held-out reviews. No parameters means the
-- FSRS-6 defaults, exactly as before this migration. Everything is additive; the down file removes both tables.
CREATE TABLE review_events (
  id bigserial PRIMARY KEY,
  user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  word text NOT NULL,
  reviewed_at bigint NOT NULL,
  rating smallint NOT NULL CHECK (rating BETWEEN 1 AND 4),
  quality smallint NOT NULL CHECK (quality BETWEEN 0 AND 5),
  elapsed_days double precision NOT NULL,
  prev jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX review_events_user_time ON review_events (user_id, reviewed_at DESC, id DESC);
CREATE TABLE fsrs_params (
  user_id text PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  params jsonb NOT NULL,
  fitted boolean NOT NULL DEFAULT false,
  fitted_at bigint NOT NULL,
  review_count integer NOT NULL,
  baseline_loss double precision,
  fitted_loss double precision
);