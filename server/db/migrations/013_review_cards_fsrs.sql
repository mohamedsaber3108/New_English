-- 013_review_cards_fsrs (FEA-8): FSRS state next to the SM-2 state of a review card.
-- All four columns are NULL for every SM-2 card (the default scheduler never writes them). Under SCHEDULER=fsrs a
-- review fills them; the SM-2 columns (reps, interval_days, ease, due, lapses) stay as they are and keep being updated.
-- An SM-2 review of a card with FSRS state sets the four back to NULL, so FSRS later starts fresh from the SM-2 card.
-- Why a migration: stability is a fractional number of days and difficulty a 1..10 score; neither fits the existing
-- columns without overwriting SM-2 data.
-- fsrs_state (1 learning, 2 review, 3 relearning) and fsrs_step (the learning or relearning step, NULL in review)
-- follow the py-fsrs card, so the 1- and 10-minute steps carry over between reviews.
-- The nullable columns without a default are a catalogue change only (no table rewrite). The CHECK constraints are
-- added NOT VALID and then validated in a separate statement, so adding them does not scan the table.
ALTER TABLE review_cards ADD COLUMN stability double precision;
ALTER TABLE review_cards ADD COLUMN difficulty double precision;
ALTER TABLE review_cards ADD COLUMN fsrs_state smallint;
ALTER TABLE review_cards ADD COLUMN fsrs_step smallint;
ALTER TABLE review_cards ADD CONSTRAINT review_cards_fsrs_state_check CHECK (fsrs_state IN (1, 2, 3)) NOT VALID;
ALTER TABLE review_cards ADD CONSTRAINT review_cards_fsrs_step_check CHECK (fsrs_step >= 0) NOT VALID;
ALTER TABLE review_cards VALIDATE CONSTRAINT review_cards_fsrs_state_check;
ALTER TABLE review_cards VALIDATE CONSTRAINT review_cards_fsrs_step_check;
