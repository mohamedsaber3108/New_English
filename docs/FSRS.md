# FSRS-5 scheduler (FEA-8)

`server/fsrs.js` is an FSRS-5 scheduler next to the existing SM-2 one (`server/scheduler.js`). It is **off by
default**: `SCHEDULER=fsrs` turns it on; anything else, or no value, keeps SM-2 exactly as before.

## Flag

| `SCHEDULER` | Scheduler |
|---|---|
| unset, `sm2`, anything else | SM-2 (`server/scheduler.js`), unchanged |
| `fsrs` | FSRS-5 (`server/fsrs.js`) |

`scheduleReview(card, quality, now)` in `server/learning.js` picks one; `gradeReview` (the review route) calls it.
With the flag off it returns exactly the SM-2 result, the stored card is the SM-2 card, and the cards the learner gets
back have their old shape (no new fields). `tests/fsrs.test.mjs` checks all three.

## Shape

The same as SM-2: `review(card, quality, now)` returns a new card with the next state and due date. The FSRS card has
every SM-2 field (`word`, `reps`, `interval`, `ease`, `due`, `lapses`) plus `stability` (days until recall falls to
90%) and `difficulty` (1 easy to 10 hard). SM-2 quality 0..5 (the app sends 2 for "again" and 4 for "good") maps to
FSRS ratings: below 3 again, 3 hard, 4 good, 5 easy.

- Again: back in 10 minutes (as SM-2), `lapses + 1`, `reps` 0, stability from the forget formula (never above what it
  was).
- Hard, good, easy: interval = the time until predicted recall falls to 90% (the desired retention), which equals the
  stability, rounded, at least 1 day, at most 36,500.
- A second review on the same day uses the FSRS-5 short-term formula.

## Parameters and source

The formulas and the default weights are those of **FSRS-5** from the **open-spaced-repetition** project
(https://github.com/open-spaced-repetition: the ts-fsrs package and the fsrs4anki wiki, "The Algorithm"). We wrote
our own implementation; no code was copied and **no package was added** (so no 7-day age check applies).

FSRS-5 default weights `w0`..`w18`:

| | Values |
|---|---|
| w0..w3 (initial stability for again, hard, good, easy) | 0.40255, 1.18385, 3.173, 15.69105 |
| w4..w7 (difficulty: initial, rating effect, damping, mean reversion) | 7.1949, 0.5345, 1.4604, 0.0046 |
| w8..w10 (stability after recall) | 1.54575, 0.1192, 1.01925 |
| w11..w14 (stability after a lapse) | 1.9395, 0.11, 0.29605, 2.2698 |
| w15, w16 (hard penalty, easy bonus) | 0.2315, 2.9898 |
| w17, w18 (same-day reviews) | 0.51655, 0.6621 |

`DECAY = -0.5`, `FACTOR = 19/81`, recall `R(t, S) = (1 + FACTOR t / S)^DECAY`.

**Unconfirmed:** this machine has no network, so the values and the licence were written from our knowledge of the
FSRS-5 defaults and not checked against the source here. The requirements matrix says the ts-fsrs package is MIT. The
source is registered in `server/sources.js` as `fsrs-5`: tier C, licence unconfirmed, not used (off by default). The
owner should confirm the licence and the 19 values against the source before turning the flag on.

**Reference values:** without the source at hand, the tests do not compare against values published by the project.
They pin a golden schedule from this implementation instead (six "good" reviews on time: 3, 11, 35, 101, 269, 669
days; a lapse after them: stability 11.898737, difficulty 6.765399), so a change to the formulas or weights must be
deliberate. Add the project's own test vectors when the source is checked.

## Card state migration

Migration 013 (`013_review_cards_fsrs.sql`) adds two nullable columns to `review_cards`: `stability` and
`difficulty`. Every SM-2 card has them NULL; SM-2 never writes them. Why a migration: both are fractional values that
do not fit the existing columns without overwriting SM-2 data.

The first time FSRS reviews an SM-2 card, it converts it (`toFsrs`). Default taken, owner may change:

- a new card (never reviewed): no conversion; its first rating sets the FSRS-5 initial stability and difficulty;
- a reviewed card: stability = its current SM-2 interval; difficulty from ease (2.5, the SM-2 default, gives 5; 1.3,
  the minimum, gives 10; 3.5 or more gives 1);
- elapsed time comes from `last_reviewed`, or the interval when there is none.

Nothing is lost: `ease` is kept as it was, and `reps`, `interval`, `due` and `lapses` are updated the way SM-2 reads
them. Switching back to SM-2 keeps the FSRS state in the row (an SM-2 write never clears it), so switching again
continues from it. The down script removes only the two columns.

## Not done here

- Per-learner parameter optimisation (FSRS can fit weights to a learner's history).
- Showing predicted recall in the review screen; the client still runs its own local scheduler for offline use.
