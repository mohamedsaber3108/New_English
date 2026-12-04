# Placement test v2 (FEA-5)

`server/placement.js` is an adaptive placement test per skill: Listening, Reading, Grammar and Vocabulary. It is
**off by default**. `PLACEMENT_V2=true` turns on `POST /api/assessment/v2`; without it that route is 404.
`/api/assessment` (GET and POST) stays the v1 test (`server/engine.js`) in both cases.

## Item levels are our own estimates

The bank has 48 items of our own writing: 2 per skill and CEFR level, A1 to C2. **The level of each item is our own
estimate.** No item has been calibrated against real learners. Default taken, owner may change.

**Out of scope here:** the agreement run with 30 volunteers (comparing v2 levels with a teacher's rating). Until it
runs, treat a v2 level as a first estimate, as the result's `confidence` text says.

## Stop rule

Per skill, the walk is:

- start at A2;
- after a right answer, go up one level; after a wrong one, go down one level (it stays at A1 or C2 at the ends);
- stop after 2 changes of direction, or after 6 items, or when the next level has no unused item (both items at the
  bottom or the top are used).

The test is stateless. The client sends every answer so far; the server replays the walk, so the same answers always
give the same next item and the same result. `tests/placement-v2.test.mjs` checks fixed answer patterns:

| Answers | Path | Skill level | Why it stops |
|---|---|---|---|
| all right | A2 B1 B2 C1 C2 C2 | C2 | 6 items |
| all wrong | A2 A1 A1 | A1 | no unused A1 item |
| right, wrong, right | A2 B1 A2 | A2 | 2 changes of direction |
| right, right, wrong, right | A2 B1 B2 B1 | B1 | 2 changes of direction |
| right x3, then wrong | A2 B1 B2 C1 B2 B1 | A2 | 6 items |

## Levels (default taken, owner may change)

- A skill's level is the highest level where the learner got more items right than wrong. With none, A1.
- The overall level is the lower middle of the four skill levels (for A1, A2, B1, C2 it is A2).
- Speaking and writing are not tested here.

## Time limits (WCAG 2.2.1 Timing Adjustable)

No item is timed by default. Only Listening items carry a limit (90 seconds to answer), and it applies only when the
deployment sets `PLACEMENT_TIME_LIMITS=on`. Even then the learner can send `time: "off"` to remove limits, or
`time: "extend"` to get ten times as long (900 seconds). Each item in a step has `timeLimitSec`: a number, or `null`
for untimed. Tested.

## API

`POST /api/assessment/v2` with `{answers: {itemId: optionIndex}, time}`:

- not done: `{done: false, next: [one item per unfinished skill], answered}`. Items never include the answer.
- done: `{done: true, ...result, stored}`. For a signed-in learner the result is stored like v1 (an `assessments`
  row of kind `placement`), so the profile level and skills come from it.

Unknown item ids and answers that are not whole numbers are dropped.

## Stored result

The result keeps the v1 shape that the app and the learner model (`server/learnermodel.js`) read:

- `correct`, `total`, `level` (overall), `confidence`;
- `skills`: the 8 skill scores 0..100. The tested skills get a score from their level (A1 35, A2 46, B1 57, B2 68,
  C1 79, C2 90). Speaking, Writing, Pronunciation and Fluency keep the v1 starting values;
- `detail`: `{id, skill, level, correct}` per item asked.

It adds `version: 2` and `skillLevels` (a level per skill). The learner model takes Reading and Listening items as
skill evidence, as for v1. Its error patterns come from v1 item ids, so v2 answers add no error pattern yet.

## Not done here

- No learner screen. The client still runs v1. A v2 screen (with the time choice) is a later PR.
- No new table and no migration.
- The 30-volunteer agreement run (above).
