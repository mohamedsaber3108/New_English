-- 027_league_tiers (D15): leagues with promotion and demotion.
-- A learner with no row is in the first league (Bronze). On the first league read of a new week the server settles the
-- week that just ended: league_settlements has one row per settled week (the primary key lets only one request win),
-- and league_tiers holds each learner's league (0 Bronze to 4 Diamond), the week it last changed and the direction.
-- Everything is additive; the down file removes both tables.
CREATE TABLE league_tiers (
  user_id text PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  tier smallint NOT NULL CHECK (tier BETWEEN 0 AND 4),
  changed_week date NOT NULL,
  moved smallint NOT NULL CHECK (moved IN (-1, 1))
);
CREATE TABLE league_settlements (
  week_start date PRIMARY KEY,
  settled_at timestamptz NOT NULL DEFAULT now(),
  moved integer NOT NULL DEFAULT 0
);
