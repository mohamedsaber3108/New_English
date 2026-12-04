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
back have their old shape (no new fields). That holds also for a card FSRS reviewed earlier: with the flag off,
`learnerCard` in `server/learning.js` strips `stability`, `difficulty`, `fsrsState` and `fsrsStep` from the
`gradeReview` answer, the card list (`GET /customer/learning/reviews`) and the progress `reviews`. They stay in the
row; the personal-data export (`/customer/export`) still returns the whole row. `tests/fsrs.test.mjs` checks all of
this.

## Turning it on (deploy step)

1. Check the client's offline scheduler first. The client still runs its own local SM-2 scheduler for offline use;
   with FSRS on the server, the client could show SM-2 intervals that differ from the server's. Decide how the client
   shows the server's due dates before turning FSRS on. Not checked or changed in this PR.
2. In `server/sources.js`, set the `fsrs-6` row's `status` to `"in use"`, copy its credit into
   `client/src/attributions.js` (`tests/sources.test.mjs` checks the two match), and rebuild. The build then ships
   the full MIT notice (`licenses/fsrs-6.txt`, with "Copyright (c) 2022 Open Spaced Repetition") as
   `dist/licenses/fsrs-6.txt`, and the credit links to it, as for the fonts.
3. Set `SCHEDULER=fsrs` in the service environment.

Rollback: unset `SCHEDULER` first; run the 013 down file only with the flag off.

The startup configuration check (`server/config.js`) logs a warning when `SCHEDULER=fsrs` is set while the `fsrs-6`
row is not `"in use"`; `tests/config.test.mjs` checks it.

## Version choice

We use **FSRS-6**, the version of the current reference implementation (py-fsrs main, `fsrs/scheduler.py`), with its
21 default parameters; the last one is the decay. A first draft used FSRS-5 weights from memory that could not be
verified; they were replaced.

## Shape

The same as SM-2: `review(card, quality, now)` returns a new card with the next state and due date. The FSRS card has
every SM-2 field (`word`, `reps`, `interval`, `ease`, `due`, `lapses`) plus `stability` (days until recall falls to
90%) and `difficulty` (1 easy to 10 hard). SM-2 quality 0..5 (the app sends 2 for "again" and 4 for "good") maps to
FSRS ratings: below 3 again, 3 hard, 4 good, 5 easy.

Learning steps follow py-fsrs `Scheduler.review_card` (states: 1 learning, 2 review, 3 relearning):

- A new card starts in learning, step 0. Learning steps are 1 and 10 minutes; the relearning step is 10 minutes.
- In learning or relearning: Again goes back to the first step; Hard repeats the current step (on the first of two
  learning steps it waits halfway between them, 5.5 minutes); Good moves to the next step, and after the last step
  goes to review; Easy goes straight to review.
- In review: Again (a lapse) moves to relearning at 10 minutes, `lapses + 1`, `reps` 0, stability from the forget
  formula.
- Moving to review: interval = the time until predicted recall falls to 90% (desired retention 0.9, as py-fsrs), which
  equals the stability, rounded, at least 1 day, at most 36,500 (the py-fsrs maximum). Rounding: Python's `round`
  rounds half to even and JavaScript's `Math.round` rounds half up, so at an exact .5 (for example 2.5 days: Python
  2, ours 3) an interval can differ by one day. Stability is a floating-point number, so an exact .5 is rare; the
  reference vectors do not hit one.
- A second review on the same day uses the FSRS-6 short-term formula (`S * e^(w17 (G - 3 + w18)) * S^-w19`; good and
  easy never lower stability).

## Parameters and source

Source: **py-fsrs** by Open Spaced Repetition (https://github.com/open-spaced-repetition/py-fsrs), file
`fsrs/scheduler.py`, `DEFAULT_PARAMETERS` (FSRS-6). Licence: **MIT** (py-fsrs: "Copyright (c) 2022 Open Spaced
Repetition"; ts-fsrs is MIT too: "Copyright (c) 2026 Open Spaced Repetition"). The values and the licence were fetched
from GitHub by the Lead on 2026-12-04 and given to us. We wrote our own implementation; no code was copied and **no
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
- no fuzzing (above). Learning and relearning steps now match py-fsrs (1 and 10 minutes; 10 minutes).

**Reference vectors.** `tests/fsrs.test.mjs` runs three vectors taken from py-fsrs main, `tests/test_basic.py` (MIT),
given to us by the Lead. All three match:

| py-fsrs test | Input | Expected | Ours |
|---|---|---|---|
| `test_review_card` | new card, first review 2022-11-29T12:30:00Z, each next review at the due time; Good x6, Again, Again, Good x5 | whole-day intervals 0, 2, 11, 46, 163, 498, 0, 0, 2, 4, 7, 12, 21 | equal |
| `test_repeated_correct_reviews` | 10 Easy reviews, 1 microsecond apart | difficulty 1.0 | equal |
| `test_memo_state` | Again, Good x5, day gaps 0, 0, 1, 3, 8, 21 before each review | stability 53.62691, difficulty 6.3574867 (abs 1e-4) | within 1e-4 |

The tests also pin a golden snapshot from this implementation (six "good" reviews on time: 0, 2, 11, 46, 163, 498
days; a lapse after them: stability 6.890412507565337, difficulty 7.383202320049203, state relearning), so a change to
the formulas or parameters must be deliberate.

## What proves the row lock

`tests/fsrs.test.mjs` sends two reviews of one card at the same moment and checks that both apply in order. Locally
it runs on the embedded database (PGlite), which serves one query at a time, so it passes there even without the lock.
**Only the PostgreSQL run proves the row lock** (`SELECT ... FOR UPDATE`): the CI job "suites on Postgres 16 +
Redis 7" in `.github/workflows/ci.yml` (`CI` and `DATABASE_URL` set). Keep that job a required check, and keep it
without `continue-on-error`.

## Card state migration

Migration 013 (`013_review_cards_fsrs.sql`) adds four nullable columns to `review_cards`: `stability`,
`difficulty`, `fsrs_state` (1 learning, 2 review, 3 relearning) and `fsrs_step` (the learning or relearning step,
NULL in review). Every SM-2 card has them NULL; SM-2 writes them only to set them back to NULL (below). Why a migration: stability and difficulty are
fractional values, and the state and step carry the 1- and 10-minute steps between reviews; none fits the existing
columns without overwriting SM-2 data.

The two CHECK constraints (`fsrs_state` 1..3, `fsrs_step` >= 0) are added `NOT VALID` and then checked with
`VALIDATE CONSTRAINT` in separate statements; the down file drops them before the columns. Limit: the app's
migration runner wraps each file in one transaction, so the lock taken by `ADD COLUMN` is held until the file
commits, including the validate scan. The new columns are all NULL, so the scan finds nothing to refuse, but it still
reads `review_cards` once. On a large table, run the `VALIDATE CONSTRAINT` lines by hand outside the migration, or
move them to a later migration.

A card without FSRS state is written with the original SQL, which names only the SM-2 columns, so SM-2 keeps working
on a database where 013 has not run yet or was rolled back (tested). Only a card with FSRS state uses the wider
statement.

The first time FSRS reviews an SM-2 card, it converts it (`toFsrs`). Default taken, owner may change:

- a new card (never reviewed): starts in learning, step 0; its first rating sets the FSRS initial stability and
  difficulty;
- a reviewed card: starts in review; stability = its current SM-2 interval; difficulty from ease (2.5, the SM-2 default, gives 5; 1.3,
  the minimum, gives 10; 3.5 or more gives 1);
- elapsed time comes from `last_reviewed`, or the interval when there is none.

Nothing is lost: `ease` is kept as it was, and `reps`, `interval`, `due` and `lapses` are updated the way SM-2 reads
them. Switching back to SM-2 resets the FSRS state: an SM-2 review of a card that has FSRS state sets the four
FSRS columns to NULL in the same write (only this write names them; every other SM-2 write is the original
statement). Next time FSRS reviews the card, it starts fresh from the SM-2 card (`toFsrs`), not from a stability
that SM-2 has since made stale (for example after a lapse). `normalizeCard` and the SM-2 `review` build the card
from the SM-2 fields only, so they never carry old FSRS values into the write. `tests/fsrs.test.mjs` runs
SM-2, FSRS, SM-2 with a lapse, then FSRS, and checks the last review starts from the converted SM-2 card; it fails on
the old code. A card FSRS reviewed but SM-2 has not touched since keeps its state, and with the flag off the learner
gets it back without the FSRS fields. The down script removes only the two constraints and the four columns.

## Not done here

- Per-learner parameter optimisation (FSRS can fit parameters to a learner's history).
- Showing predicted recall in the review screen; the client still runs its own local scheduler for offline use
  (check it before turning FSRS on, step 1 above).
