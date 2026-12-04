# Feedback policy by level (FEA-7)

`server/feedback.js` holds one table that decides how feedback is given, for each CEFR level (A1 to C2) and each of
the 8 error patterns of the learner model (`verb-tense`, `subject-verb-agreement`, `articles`, `prepositions`,
`word-order`, `spelling`, `punctuation`, `vocabulary`). `feedbackPolicy(level, patterns)` applies it to one learner
turn. It is data and pure functions only: **not wired into the coach or any AI prompt yet.**

**Every pedagogy choice below is a default taken, owner may change.** The direction comes from the requirements
matrix line for FEA-7: A1 direct corrections, B1 hints, C1 style, never correct everything, decided by severity and
communication value. The exact cells, limits and tones are ours.

## Actions

| Action | Meaning |
|---|---|
| `IGNORE` | say nothing about it |
| `DELAY` | keep it for the end-of-turn or session summary |
| `HINT` | point at the problem and let the learner find it |
| `REFORMULATE` | say it back correctly, without pointing at the error |
| `EXPLAIN` | give the rule briefly |
| `CORRECT` | give the correct form directly |
| `ASK_RETRY` | ask the learner to try the sentence again |

Each cell has an action, a timing (`now` or `later`) and a priority (1 first, 3 last). Priority follows communication
value: errors that block meaning (word order, vocabulary) come first, then verbs, then the small words, spelling and
punctuation.

## Per level (default taken, owner may change)

| Level | Max per turn | Explanation | Tone | In short |
|---|---|---|---|---|
| A1 | 2 | Arabic | encouraging | correct directly what blocks meaning; articles, prepositions, spelling later; punctuation ignored |
| A2 | 2 | Arabic | encouraging | as A1, with reformulation for verbs and articles |
| B1 | 2 | English | supportive | hints; a retry for verb tense; spelling and punctuation later |
| B2 | 3 | English | neutral | hints and reformulation; a retry for agreement; prepositions explained later |
| C1 | 3 | English | collegial | style: reformulate; verb tense explained later |
| C2 | 2 | English | collegial | reformulate, mostly later; spelling and punctuation ignored |

The corrected English form itself is always English; the "explanation" language is the language of the short why.

## The function

`feedbackPolicy(level, patterns)` takes the pattern ids found in one turn (repeats and unknown ids allowed) and returns:

| Field | Meaning |
|---|---|
| `raise` | the errors to raise now, in order (`order` 1, 2, ...), at most `maxPerTurn`, each with its `action` |
| `later` | the other errors, most important first; one over the limit becomes `DELAY` (kept for the summary, not lost) |
| `ignored` | errors whose cell is `IGNORE` |
| `unknown` | ids that are not one of the 8 patterns (not raised) |
| `explain`, `tone`, `maxPerTurn` | from the level policy |

The same set of errors in any order gives the same result. A missing level (`null`, `undefined` or `''`, a learner not placed yet) gets the A2 policy
(default taken, owner may change) and the answer has `levelFallback: true`. Any other unknown level throws.

**Never correct everything:** `maxPerTurn` is 1 to 3 and below the number of patterns, so a turn with many errors
raises a few and keeps the rest for later.

## Validator

`validatePolicy()` refuses: a missing level or cell, an unknown level, pattern, action, timing, explanation language
or tone, a priority outside 1..3, a `DELAY` that is not `later`, and a `maxPerTurn` outside 1..3 (or one that would
allow correcting everything).

Tests: `tests/feedback.test.mjs`. The pattern list is repeated in `server/feedback.js` so this row does not depend on
the learner model branch; the test compares the two once both are on main.

## Not done here

- Wiring into the coach, the scene report or any AI prompt.
- Severity per occurrence (the table works per pattern), and the learner's own preference for more or less correction.
