-- 013_review_cards_fsrs (FEA-8): FSRS state next to the SM-2 state of a review card.
-- Both columns are NULL for every SM-2 card (the default scheduler never writes them). Under SCHEDULER=fsrs the first
-- review fills them; the SM-2 columns (reps, interval_days, ease, due, lapses) stay as they are and keep being updated,
-- so switching the flag back loses nothing. Why a migration: stability is a fractional number of days and difficulty
-- a 1..10 score; neither fits the existing columns without overwriting SM-2 data.
ALTER TABLE review_cards ADD COLUMN stability double precision;
ALTER TABLE review_cards ADD COLUMN difficulty double precision;
