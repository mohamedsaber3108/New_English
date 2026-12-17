-- 024_friends_duels (C14): friend codes, friend requests and seven-day friend duels.
-- Friend codes are random, shareable and never reveal an email address. A friendship row is one per pair (a unique
-- index on the two ids in either order). A duel is a seven-day XP race between two accepted friends; the score is
-- the sum of server-recorded learning XP in that window, so no browser can write a duel score.
-- Everything is additive; the down file removes the three tables.
CREATE TABLE friend_codes (
  user_id text PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  code text NOT NULL UNIQUE CHECK (code ~ '^[A-Z2-9]{8}$'),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE friendships (
  id bigserial PRIMARY KEY,
  requester_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  addressee_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status text NOT NULL CHECK (status IN ('pending', 'accepted', 'declined')),
  created_at timestamptz NOT NULL DEFAULT now(),
  responded_at timestamptz,
  CHECK (requester_id <> addressee_id)
);
CREATE UNIQUE INDEX friendships_pair ON friendships (LEAST(requester_id, addressee_id), GREATEST(requester_id, addressee_id));
CREATE INDEX friendships_addressee ON friendships (addressee_id, status);
CREATE TABLE duels (
  id text PRIMARY KEY,
  challenger_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  opponent_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  starts_at bigint NOT NULL,
  ends_at bigint NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  cancelled_at bigint,
  CHECK (challenger_id <> opponent_id AND ends_at > starts_at)
);
CREATE INDEX duels_players ON duels (challenger_id, opponent_id, ends_at DESC);
CREATE INDEX duels_xp_lookup ON learning_activities (user_id, created_at);
CREATE INDEX friendships_requester ON friendships (requester_id, status);
CREATE INDEX duels_opponent ON duels (opponent_id, ends_at DESC);