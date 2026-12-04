# Learner model (FEA-6)

`server/learnermodel.js` computes, per learner, an estimate for each of 8 skills and the learner's error patterns. It
reads rows that already exist and **stores nothing new** (no migration). It is not used by any screen or AI prompt yet.

## Skills

The same 8 skills as the CEFR descriptors (`server/cefr.js`, FEA-4; the list is repeated in `learnermodel.js` so this row
does not depend on that branch, and the test compares the two once both are on main):
`listening`, `reading`, `spoken-interaction`, `spoken-production`, `writing`, `online-interaction`, `mediation`,
`strategies`.

Each skill has:

| Field | Meaning |
|---|---|
| `estimate` | 0 to 100; 50 with no evidence |
| `confidence` | 0 to 1: evidence / (evidence + 4). One activity gives 0.2, four give 0.5, twelve give 0.75 |
| `evidence` | the weighted amount of evidence |
| `lastUpdated` | time of the newest evidence, or null |

The estimate is a Beta mean: it starts at Beta(1, 1); every piece of evidence adds `weight x outcome` to the successes
and `weight x (1 - outcome)` to the failures. The weight is how direct the evidence is, times an age factor that halves
every 60 days, so recent work counts more.

| Source | Skill evidence |
|---|---|
| `learning_activities`, kind `simulation` | `spoken-interaction` (1), `listening` (0.5) |
| kind `coach` (typed chat) | `online-interaction` (1), `writing` (0.5) |
| kind `story` | `reading` (1), `listening` (0.3) |
| kind `writing` | `writing` (1) |
| kind `pronunciation` | `spoken-production` (1) |
| `assessments` (placement, graded on the server) | Reading items -> `reading`, Listening items -> `listening`, right = 1, wrong = 0 |

**Default taken, owner may change:** an activity row has no score today (the app records completions), so a finished
activity counts as outcome 0.7. When an activity carries `metrics.score` (0..1, or 0..100) that score is used. Legacy
import rows are not evidence. `mediation` and `strategies` have no evidence source yet, so they stay at 50 with
confidence 0 until an activity kind feeds them.

The global level is derived: the latest placement level (`globalLevel`), as the app shows today.

## Error patterns

A small fixed set of ids: `verb-tense`, `subject-verb-agreement`, `articles`, `prepositions`, `word-order`,
`spelling`, `punctuation`, `vocabulary`. Each has a `count`, a `lastSeen` time and up to 3 recent `examples`. An
example names the source and the item (`{source: 'placement', ref: 'g1', at}`), **never learner text**.

What feeds them today:

| Source | Pattern |
|---|---|
| a wrong placement answer on `g1` or `g2` (our own grammar items) | `verb-tense` |
| a wrong placement answer on `v1` or `v2` | `vocabulary` |
| each lapse of a review card | `vocabulary` |
| `metrics.patterns` on an activity (ids from the fixed set only; others ignored) | that pattern |

`classifyText(text)` groups one piece of learner text into pattern ids with simple rules (for example "Yesterday I go"
-> `verb-tense`, "a apple" -> `articles`, "in Monday" -> `prepositions`, "Always I drink" -> `word-order`, a short list
of common misspellings -> `spelling`, no end punctuation on 5+ words -> `punctuation`). It returns ids only.

**Gap: the coach and the writing feedback are not recorded today.** `/api/feedback` and the scene report return their
signals to the browser, and the coach conversation is not stored, so there are no server-side mistakes from them to
group. To use them, a later row can either have those routes record `classifyText()` ids for a signed-in learner (a
small table, migration 013: user id, pattern id, source, time; ids only), or have the app send the ids in
`metrics.patterns`, which the model already reads (browser-reported, so weaker). Nothing is added in this row.

## Reading it

- `buildModel({activities, assessments, cards, now})`: pure; reads ids, kinds, refs, scores, counts and times only.
- `learnerModel(q, repo, userId)`: reads the learner's latest 500 activities, their assessments and review cards, and
  builds the model. For later screens.
- `adminSummary(model)`: numbers only, for admins and logs: per skill `estimate`, `confidence`, `evidence`; per pattern a
  count; the activity count and the global level. No learner id, no examples, no refs, no words, no text.

The module logs nothing. Tests: `tests/learner-model.test.mjs`.

## Not done here

- Mastered and unstable concepts, goals, time and accessibility needs (the rest of the FEA-6 matrix line).
- Recording coach and feedback mistakes (see the gap above).
- Any screen, route or AI prompt that uses the model.
