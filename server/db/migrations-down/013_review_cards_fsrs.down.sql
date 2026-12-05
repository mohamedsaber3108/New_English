-- Rollback for 013_review_cards_fsrs. Run by hand (the app never runs down files), only with SCHEDULER not set to fsrs.
-- Removes the FSRS state (the two CHECK constraints and the four 013 columns); the SM-2 state of every card is
-- untouched, so SM-2 carries on.
ALTER TABLE review_cards DROP CONSTRAINT IF EXISTS review_cards_fsrs_step_check;
ALTER TABLE review_cards DROP CONSTRAINT IF EXISTS review_cards_fsrs_state_check;
ALTER TABLE review_cards DROP COLUMN IF EXISTS fsrs_step;
ALTER TABLE review_cards DROP COLUMN IF EXISTS fsrs_state;
ALTER TABLE review_cards DROP COLUMN IF EXISTS difficulty;
ALTER TABLE review_cards DROP COLUMN IF EXISTS stability;
DELETE FROM schema_migrations WHERE name = '013_review_cards_fsrs.sql';
