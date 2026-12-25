-- 032_scene_plus (step 2.1): what a scene partner remembers about a learner, and one row for each finished scene.
-- Written only with SCENE_PLUS=on and only for a signed-in learner. Removed with the learner. Additive only.
CREATE TABLE scene_memory (
  user_id    text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  partner    text NOT NULL,
  key        text NOT NULL CHECK (key ~ '^[a-z][a-z0-9_]{0,39}$'),
  value      text NOT NULL CHECK (length(value) BETWEEN 1 AND 60),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, partner, key)
);
-- helped = the learner used a hint, an Arabic line or a suggestion. feeling: 1 hard, 2 so-so, 3 good (null: not answered).
CREATE TABLE scene_plays (
  id           text PRIMARY KEY,
  user_id      text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  situation_id text NOT NULL,
  status       text NOT NULL CHECK (status IN ('success', 'failed')),
  score        integer NOT NULL CHECK (score BETWEEN 0 AND 100),
  stars        integer NOT NULL CHECK (stars BETWEEN 0 AND 3),
  helped       boolean NOT NULL,
  feeling      smallint CHECK (feeling BETWEEN 1 AND 3),
  created_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX scene_plays_user ON scene_plays (user_id, created_at DESC);
