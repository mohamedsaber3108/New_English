# FSRS-6 scheduler (FEA-8)

`server/fsrs.js` is an FSRS-6 scheduler next to the existing SM-2 one (`server/scheduler.js`). It is **off by
default**: `SCHEDULER=fsrs` turns it on; anything else, or no value, keeps SM-2 exactly as before.

## Flag

| `SCHEDULER` | Scheduler |
|---|---|
| unset, `sm2`, anything else | SM-2 (`server/scheduler.js`), unchanged |
| `fsrs` | FSRS-6 (`server/fsrs.js`) |

`scheduleReview(card, quality, now)` in `server/learning.js` picks one; `gradeReview` (the review route) calls it.
With the flag off it returns exactly the SM-2 result, the stored card is the SM-2 card, and the cards the learner gets
back have their old shape (no new fields). `tests/fsrs.test.mjs` checks all three.

## Version choice

We use **FSRS-6**, the version of the current reference implementation (py-fsrs main, `fsrs/scheduler.py`), with its
21 default parameters; the last one is the decay. A first draft used FSRS-5 weights from memory that could not be
verified; they were replaced.

## Shape

The same as SM-2: `review(card, quality, now)` returns a new card with the next state and due date. The FSRS card has
every SM-2 field (`word`, `reps`, `interval`, `ease`, `due`, `lapses`) plus `stability` (days until recall falls to
90%) and `difficulty` (1 easy to 10 hard). SM-2 quality 0..5 (the app sends 2 for "again" and 4 for "good") maps to
FSRS ratings: below 3 again, 3 hard, 4 good, 5 easy.

- Again: back in 10 minutes (the py-fsrs relearning step), `lapses + 1`, `reps` 0, stability from the forget formula.
- Hard, good, easy: interval = the time until predicted recall falls to 90% (desired retention 0.9, as py-fsrs), which
  equals the stability, rounded, at least 1 day, at most 36,500 (the py-fsrs maximum).
- A second review on the same day uses the FSRS-6 short-term formula (`S * e^(w17 (G - 3 + w18)) * S^-w19`; good and
  easy never lower stability).

## Parameters and source

Source: **py-fsrs** by Open Spaced Repetition (https://github.com/open-spaced-repetition/py-fsrs), file
`fsrs/scheduler.py`, `DEFAULT_PARAMETERS` (FSRS-6). Licence: **MIT** (py-fsrs: "Copyright (c) 2022 Open Spaced
Repetition"; ts-fsrs is MIT too: "Copyright (c) 2026 Open Spaced Repetition"). The values and the licence were fetched
from GitHub by the Lead on 2026-12-05 and given to us. We wrote our own implementation; no code was copied and **no
package was added** (so no 7-day age check applies). Registered in `server/sources.js` as `fsrs-6`: tier B,
attribution "FSRS algorithm by Open Spaced Repetition (MIT licence)" with the LICENSE URL, verified by that URL, status "not used"
while the flag is off.

FSRS-6 default parameters `w0`..`w20`:

| | Values |
|---|---|
| w0..w3 (initial stability for again, hard, good, easy) | 0.212, 1.2931, 2.3065, 8.2956 |
| w4..w7 (difficulty: initial, rating effect, change, mean reversion) | 6.4133, 0.8334, 3.0194, 0.001 |
| w8..w10 (stability after recall) | 1.8722, 0.1666, 0.796 |
| w11..w14 (stability after a lapse) | 1.4835, 0.0614, 0.2629, 1.6483 |
| w15, w16 (hard penalty, easy bonus) | 0.6014, 1.8729 |
| w17..w19 (same-day reviews) | 0.5425, 0.0912, 0.0658 |
| w20 (decay) | 0.1542 |

`DECAY = -w20`, `FACTOR = 0.9^(1/DECAY) - 1`, recall `R(t, S) = (1 + FACTOR t / S)^DECAY`.

**Fuzzing is off.** py-fsrs fuzzes intervals by default (a small random spread so cards do not bunch up). We turn it off
(`FUZZ = false`) so the schedule is deterministic and testable. Default taken, owner may change.

**Aligned with py-fsrs** (after the Reviewer's check):
- mean reversion in the difficulty update uses the unclamped initial difficulty of Easy (about -4.77 with FSRS-6;
  `clamp=False` in the reference), not a value clamped to 1;
- recall uses whole elapsed days (`.days` in the reference), not fractional days; under 1 whole day the same-day
  formula applies;
- the minimum stability is 0.001, as the reference.

**Differences from py-fsrs** (default taken, owner may change):
- no learning steps (py-fsrs uses 1 and 10 minutes for a new card): a new card's first "good" goes straight to review
  at the interval of its initial stability; the 10-minute relearning step after "again" is kept;
- no fuzzing (above).

**Reference values:** the tests pin a golden schedule from this implementation (six "good" reviews on time: 2, 11,
46, 163, 497, 1346 days; a lapse after them: stability 9.444601, difficulty 7.383202), so a change to the formulas or
parameters must be deliberate. They are not values published by the project; add its own test vectors when convenient.

## Card state migration

Migration 013 (`013_review_cards_fsrs.sql`) adds two nullable columns to `review_cards`: `stability` and
`difficulty`. Every SM-2 card has them NULL; SM-2 never writes them. Why a migration: both are fractional values that
do not fit the existing columns without overwriting SM-2 data.

A card without FSRS state is written with the original SQL, which names only the SM-2 columns, so SM-2 keeps working
on a database where 013 has not run yet or was rolled back (tested). Only a card with FSRS state uses the wider
statement.

The first time FSRS reviews an SM-2 card, it converts it (`toFsrs`). Default taken, owner may change:

- a new card (never reviewed): no conversion; its first rating sets the FSRS initial stability and difficulty;
- a reviewed card: stability = its current SM-2 interval; difficulty from ease (2.5, the SM-2 default, gives 5; 1.3,
  the minimum, gives 10; 3.5 or more gives 1);
- elapsed time comes from `last_reviewed`, or the interval when there is none.

Nothing is lost: `ease` is kept as it was, and `reps`, `interval`, `due` and `lapses` are updated the way SM-2 reads
them. Switching back to SM-2 keeps the FSRS state in the row (an SM-2 write never clears it), so switching again
continues from it. The down script removes only the two columns.

## Not done here

- Per-learner parameter optimisation (FSRS can fit parameters to a learner's history).
- Showing predicted recall in the review screen; the client still runs its own local scheduler for offline use.
