# Unit tests and level certificates (STATUS 4.6)

Off unless `UNIT_TESTS=on`. Level certificates are issued only when `CERTIFICATES=true` as well. No migration: the state of each learner and unit is one `meta` row (`unit-test:<user id>:<unit id>`).

## The rules (defaults taken, owner may change)

- One test per course unit (`foundation` A1, `everyday` A2, `independent` B1, `confident` B2, `mastery` C1).
- It opens when the learner has finished every lesson of the unit (a learning activity with ref `lesson-<id>`).
- 12 questions from the unit's own words: 8 "what does it mean", 4 "fill the gap". Four options each.
- Pass mark 80% (10 of 12). At most 5 starts per learner, per unit, per Cairo day.
- The questions come from a random seed kept on the server for the attempt. The browser never gets the answers, and an attempt can be submitted once.
- A pass gives one valid certificate per unit (`assessment_id` = `unit:<unit id>`). Passing again returns the same certificate. The placement certificate is separate and is never replaced by it.

## API (signed-in learner, 404 when off)

| Call | Answer |
|---|---|
| `GET /api/customer/unit-tests` | each unit: `ready`, `best`, `passed`, `certificate`, `attemptsToday` |
| `POST /api/customer/unit-tests/:unit/start` | `{attemptId, questions: [{id, kind, prompt, options}]}`; 409 if lessons are not all finished; 429 after 5 a day |
| `POST /api/customer/unit-tests/:unit/submit` `{attemptId, answers: [option text per question], shareName?}` | `{score, total, passed, review: [{prompt, answer}], certificate}`; `certificateOff: true` when passed but certificates are off |

## Not in this PR

The learner screens live in `client/src/course/**`, which Kiro does not edit. Claude can call the three routes above from the unit page and show the certificate through the existing certificates screen.

## Undo

Delete `UNIT_TESTS` from `/etc/usam-language.env` and restart. Certificates already issued stay valid; an admin can revoke them in the usual way.
