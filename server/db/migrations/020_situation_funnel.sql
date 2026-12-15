-- 020_situation_funnel: anonymous step counts for each scene (upgrade 10, drop-off report). Additive.
-- One row per scene, step and day; no learner id, no text. 'start' and '_end:<status>' are the first and last steps.
CREATE TABLE situation_funnel (
  situation_id text NOT NULL,
  node         text NOT NULL,
  day          text NOT NULL,
  visits       integer NOT NULL DEFAULT 0,
  PRIMARY KEY (situation_id, node, day)
);
CREATE INDEX situation_funnel_day_idx ON situation_funnel (day);
