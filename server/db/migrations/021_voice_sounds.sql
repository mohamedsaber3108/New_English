-- 021_voice_sounds: the sounds each scored Voice Studio attempt named (passed or not), per learner. Additive.
-- Used only for the learner's own weak-sounds history (GET /platform/me/sounds). Rows older than 120 days are removed.
CREATE TABLE voice_sound_events (
  id          bigserial PRIMARY KEY,
  user_id     text NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  sound       text NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX voice_sound_events_user_time_idx ON voice_sound_events (user_id, created_at DESC);
