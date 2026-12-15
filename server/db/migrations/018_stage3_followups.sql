-- 018_stage3_followups: index for the inbox retention sweep (DELETE by created_at, in chunks). Additive.
CREATE INDEX learner_messages_created_idx ON learner_messages (created_at);
