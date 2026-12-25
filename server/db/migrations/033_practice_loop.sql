-- 033_practice_loop (steps 2.3, 2.5, 2.6): seasons, missions and the mistakes a learner made. Additive only.
-- Nothing the learner wrote or said is stored: only which task was done and when. All rows go with the account.
CREATE TABLE season_members (
  user_id     text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  season_id   text NOT NULL,
  season      jsonb NOT NULL,                       -- the season's titles and dates when the learner joined (for the certificate)
  honour      boolean NOT NULL DEFAULT false,       -- yes to a first name on the honour board
  joined_at   timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz,                          -- the reward is given once, when this is set
  number      text UNIQUE,                          -- the season certificate
  PRIMARY KEY (user_id, season_id)
);
CREATE INDEX season_members_board ON season_members (season_id, finished_at) WHERE honour;
CREATE TABLE season_days (
  user_id   text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  season_id text NOT NULL,
  day       integer NOT NULL CHECK (day BETWEEN 1 AND 60),
  done_at   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, season_id, day)
);
CREATE TABLE mission_days (
  user_id    text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  day        text NOT NULL,
  slot       smallint NOT NULL CHECK (slot BETWEEN 1 AND 3),
  mission_id text NOT NULL,
  other_id   text,                                  -- slot 3 offers two; null once the learner chose
  swapped    boolean NOT NULL DEFAULT false,
  started_at timestamptz,
  done_at    timestamptz,
  PRIMARY KEY (user_id, day, slot)
);
CREATE INDEX mission_days_mission ON mission_days (mission_id);
CREATE TABLE mission_weeks (
  user_id    text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  week       text NOT NULL,                         -- the Monday, Cairo time
  goal_id    text,
  goal_done  timestamptz,
  real_id    text,
  real_done  timestamptz,
  PRIMARY KEY (user_id, week)
);
CREATE TABLE error_events (
  id         bigserial PRIMARY KEY,
  user_id    text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  item_id    text NOT NULL,
  source     text NOT NULL CHECK (source IN ('scene', 'writing', 'coach', 'drill')),
  was_right  boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX error_events_user ON error_events (user_id, id DESC);
