-- 022_activity_day_index: the weekly league reads XP by learner day (upgrade 15). Additive.
CREATE INDEX IF NOT EXISTS learning_activities_day_idx ON learning_activities (day, user_id);
