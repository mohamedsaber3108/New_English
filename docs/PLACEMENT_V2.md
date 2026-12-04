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
| right x3, then wrong | A2 B1 B2 C1 B2 B1 | B2 | 6 items |

## Levels (default taken, owner may change)

- A skill's level is the highest level passed, with no failed level below it. Passed: at least as many right as
  wrong answers at that level, so a 1-1 tie counts as passed. Failed: more wrong than right. With nothing passed, A1.
  Why ties pass: the walk asks a level a second time only after a change of direction, so a 1-1 tie means the learner
  answered that level right once. "Right x3, then wrong" (A2 B1 B2 right, C1 wrong, then B2 and B1 wrong) gives B2,
  not A2. A learner who always picks the same option position still gets A1 (tested).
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

Unknown item ids and answers that are not whole numbers are dropped (filtered first, then capped at 100).

## Retake rule

Default taken, owner may change: **one completed v2 attempt per learner per 7 days** (`RETAKE_DAYS` in
`server/placement.js`).

- A signed-in learner with a stored v2 result from the last 7 days gets `429` with `{error: "retake_too_soon",
  retryAt, message: {en, ar}}` and a `Retry-After` header, on every step. Nothing is stored.
- The check and the insert run in one transaction with the learner's row locked (`SELECT ... FOR UPDATE`), so of
  several parallel complete attempts exactly one is stored and the others get `429` (tested with 6 at once, on the
  default store and on the CI PostgreSQL lane).
- Only stored v2 results (`kind = 'placement'`, `result.version = 2`) count. v1 results and admin overrides do not.
- Anonymous attempts are graded and never stored, so the rule does not apply to them; the rate limit does.

## Rate limit

`POST /api/assessment/v2` is limited to **30 calls per 10 minutes per signed-in learner**
(`PLACEMENT_V2_RATE_LIMIT`) and, counted separately, **120 calls per 10 minutes per address when signed out**
(`PLACEMENT_V2_ANON_RATE_LIMIT`), so a small group behind one address is not blocked: 120 calls is about 17 full
tests per 10 minutes (a full test takes at most 7 calls). A value in the environment counts only when it is a positive
whole number; anything else (text, 0, a negative, a fraction) uses the default, so a bad value can never switch the
limit off (tested). It uses the shared limiter (`server/ratelimit.js`) with its own key
prefix `placement-v2:`, so it does not share a count with any other route. Over the limit: `429` with `Retry-After`
and a message in English and Arabic. A full test takes at most 7 calls. There is no separate item route. The general
`/api` limit applies as well. Tested.

## Level override

No earlier admin path set a learner's level, so this PR adds one:

`POST /api/admin/users/:id/placement-level` with `{level, skill?, reason, note?}`

- Needs an admin session with `users.write` (owner and administrator roles; finance, support and viewer get 403).
  There is no teacher role yet.
- It needs a fresh step-up (the admin re-enters their password, as for the other sensitive admin actions);
  without it the answer is 403 with `stepUp: true`.
- `reason` is one of a fixed list: `teacher-interview`, `retest-in-class`, `data-error`, `other`. A `note` (3 to 200
  characters) is allowed, and required, only with `other`. Free text in `reason` is refused. The reason and the note
  go into the audit row only.
- `level` is A1 to C2. Without `skill` it sets the overall level; with `skill` (Listening, Reading, Grammar or
  Vocabulary) it sets that skill's level and score, on a v2 result only.
- It copies the learner's latest result with the new level into a new `assessments` row of kind
  `placement-override` (no migration), with `override: {skill, from, to, at, basedOn}`. The learner can read this row (assessment history,
data export), so it never holds the admin or the reason: those are only in the audit row (tested). The profile level
  and the learner model read the latest row, so they follow. The copy has an empty `detail`, so the learner model does
  not count the same answers twice.
- It writes an audit row `placement_level_overridden`: who (the admin), the learner, the old and the new level, the
  skill and the reason.
- A learner with no placement result gets 409. An override does not reset the retake rule.

Tested: role checks (also in `tests/route-permissions.test.mjs`), the fixed reason list (free text refused, a note only
with `other`, 3 to 200 characters), a fresh step-up (and an expired one refused), and the audit row. The audit list
in the admin console shows the reason and the note as plain text: the note loses control characters (C0, DEL, C1)
and invisible or direction characters (U+061C, U+200B-U+200F, U+202A-U+202E, U+2060-U+206F, U+FEFF) on input, the
list drops them again and escapes the text, and a value cut at 200 characters ends with "..."
(`client/src/auditText.js`). No CSV export reads audit meta (the exports are learners and orders); the CSV cell
guard puts an apostrophe before a value that starts with = + - @.

## Key probing (known limit)

The test is adaptive, so the next item shows whether the last answer was right. The weekly rule limits stored
results, not probing. Anyone can send partial answers and read which item comes next, within the rate limit. The
whole key can be learned in about an hour. Rotation only changes the item order: for a signed-in learner, which of
the two items in a level comes first depends on the learner and on how many v2 attempts they have stored (a count of
all their stored v2 results, so it cannot change in the middle of an attempt). It does not hide the key.

Treat v2 as a self-estimate; use the admin override or a teacher check where it matters. The real fix is a larger or
rotating item bank (later).

## Instructions in English and Arabic

For the v2 screen PR (`INSTRUCTIONS` in `server/placement.js`). The first step returns `intro` and `timing`; every
item has its skill's `instruction`; the result has `message`; a blocked retake has the retake `message`. `{level}` and
`{date}` are filled in by the server. The judges review this wording.

| Text | English | Arabic |
|---|---|---|
| intro | This test has four short parts: listening, reading, grammar and vocabulary. The questions get easier or harder based on your answers. There is no time limit unless this site has turned one on. | يتكوّن هذا الاختبار من أربعة أجزاء قصيرة: الاستماع والقراءة والقواعد والمفردات. تصبح الأسئلة أسهل أو أصعب حسب إجاباتك. لا يوجد وقت محدد للإجابة إلا إذا فعّله الموقع. |
| timing | Some listening questions can have a time limit. You can turn time limits off, or make them ten times as long. | قد يكون لبعض أسئلة الاستماع وقت محدد. يمكنك إيقاف الوقت المحدد، أو جعله عشرة أضعاف. |
| timing: default | Keep the default | الإعداد الافتراضي |
| timing: off | No time limits | بدون وقت محدد |
| timing: extend | More time (ten times as long) | وقت أطول (عشرة أضعاف) |
| result | Your starting level is {level}. This is a first estimate from our own questions, not a certificate. Speaking and writing are not tested here. You can take the test again after 7 days. | مستواك المبدئي هو {level}. هذا تقدير أولي من أسئلتنا، وليس شهادة. لا يقيس هذا الاختبار التحدث والكتابة. يمكنك إعادة الاختبار بعد 7 أيام. |
| retake | You can take the placement test again after {date}. | يمكنك إعادة اختبار تحديد المستوى بعد {date}. |
| Listening | Listen, then choose the correct answer. | استمع، ثم اختر الإجابة الصحيحة. |
| Reading | Read, then choose the correct answer. | اقرأ، ثم اختر الإجابة الصحيحة. |
| Grammar | Choose the correct answer. | اختر الإجابة الصحيحة. |
| Vocabulary | Choose the word or meaning that fits. | اختر الكلمة أو المعنى المناسب. |

The screen must set `dir="rtl"` and `lang="ar"` on the Arabic text, and wrap the filled-in date and level code in a
left-to-right span (`<bdi dir="ltr">`), so "2026-12-11" and "B1" do not flip inside the Arabic sentence.

The retake `{date}` is the learner's day in Cairo time (`learnerDay`) of `retryAt`, and the text says "after" that day.

## Stored result

The result keeps the v1 shape that the app and the learner model (`server/learnermodel.js`) read:

- `correct`, `total`, `level` (overall), `confidence`;
- `skills`: the 8 skill scores 0..100. The tested skills get a score from their level (A1 35, A2 46, B1 57, B2 68,
  C1 79, C2 90). Speaking, Writing, Pronunciation and Fluency keep the v1 starting values;
- `detail`: `{id, skill, level, correct}` per item asked.

It adds `version: 2` and `skillLevels` (a level per skill). The learner model takes Reading and Listening items as
skill evidence, as for v1. Its error patterns come from v1 item ids, so v2 answers add no error pattern yet.

## Not done here

- No learner screen. The client still runs v1. A v2 screen (with the time choice, the Arabic text above and RTL) is a
  later PR.
- The Listening `audio` field is the transcript; the screen must play it (text to speech) and not show it.
- No new table and no migration.
- The 30-volunteer agreement run (above).
