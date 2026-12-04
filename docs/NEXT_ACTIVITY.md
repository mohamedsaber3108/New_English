# Next best activity and weekly plan (FEA-9)

`server/nextactivity.js` picks the learner's next activity and builds a 7-day plan. It is **off by default**:
`NEXT_ACTIVITY_PLAN=true` turns on `GET /api/customer/learning/plan`; without it the route is 404, signed in or
not. No learner screen uses it yet.

Access: the route uses `requireUser` (sign-in only, no subscription check) on purpose while the flag is off by
default: it is read-only and shows no paid content. With `ACCESS_ENFORCEMENT=enforced` it still needs sign-in (401
signed out) and works for a signed-in learner without a subscription (tested). Revisit this when the screen ships. The old `nextActivity` in `server/engine.js` (`/api/recommendation`) is unchanged.

## What it reads (read-only)

- The learner model (`server/learnermodel.js`, `learnerModel()`): skill estimates and error patterns.
- The feedback policy (`server/feedback.js`, `feedbackPolicy()`): how feedback is given at the learner's level.
- The review cards: how many are due and how many there are, as two counts in one query (the cards themselves are
  not read for this).
- The profile: `goal` and `minutes` (the daily plan the learner chose at onboarding).

It writes nothing. There is **no new table** and no migration; the plan is worked out again on each request. The
route does not run the legacy profile import either, so reading the plan never writes. Tested: cards and history are
the same before and after.

## Next activity

Each activity gets a score. The best score wins; ties keep a fixed order, so the same learner always gets the same
activity (tested with fixed learners).

| Signal | Weight | How |
|---|---|---|
| weak skill | 1 | the activity's skills (the learner model's `KIND_SKILLS`), weighted by how weak each is (100 minus the estimate) |
| error pattern | 0.4 | the activity practises a pattern the learner has shown (writing and coach for grammar patterns, review and story for vocabulary) |
| goal | 0.3 | the activity fits the onboarding goal (for example travel: simulation and pronunciation) |
| due cards | up to 1 | review scores due / 10; from 10 due cards on, review comes first; no due cards, no review |

Only an activity that fits in the learner's daily minutes can be picked (at 10 minutes a day, never the 15-minute
simulation). If none fits, the shortest one is used.

The answer has the reason as codes: `why` is the largest part of the winning score (`due-reviews`, `weak-skill`,
`error-pattern` or `goal`, ties in that order; when every part is 0 it is `weak-skill`), with the skill and pattern, and a feedback
focus: the first pattern the feedback policy would raise at the learner's level, with its action, the explanation
language and the tone. A missing or unknown level counts as A2, so the policy never throws.

Minutes per activity (our estimate): review 5, pronunciation 5, story 10, writing 10, coach 10, simulation 15.

## Weekly plan

The week is the **rolling 7 days** from today, in **Cairo time** (owner default): today's Cairo day label, then the
next six calendar days counted on the label, so a 23- or 25-hour day at a clock change never repeats or skips a day
(tested across both Cairo clock changes). Each day fills the learner's minutes per day (5 to 120; 10 when not set)
with the ranked activities that fit, one place further down the ranking each day so the days vary, and never the
same activity twice in a day.

A short review (5 minutes) opens the day today when cards are due, then every second day while the learner has cards.
On a day the top-ranked activity leads, the review is dropped when both do not fit (at 10 minutes a day, a 10-minute
writing task wins over the review). When the day is too short for both (5 minutes a day), the review and the top
activity take turns: the review keeps a review day only if the top activity had the day before. With 10 or more due
cards the review stays first today.

## The "can this fit" note

The note describes the plan and promises nothing: no level, no fluency, no result, no date. It compares the planned
minutes with the learner's daily time, says when longer activities do not fit in it, and counts the days with
practice linked to the goal. The judges review this wording. Example (20 minutes a day, travel goal, no cards; printed by the test):

- English: "This plan has about 125 minutes of practice this week, out of the 140 minutes you set (20 a day).
  5 of the 7 days include practice linked to your goal. This is a suggested plan, not a promise of results. You can
  change it at any time."
- Arabic: "في هذه الخطة نحو 125 دقيقة من التدريب هذا الأسبوع، من أصل 140 دقيقة حددتها (20 دقيقة يوميًا).
  5 من الأيام السبعة فيها تدريب مرتبط بهدفك. هذه خطة مقترحة، وليست وعدًا بنتائج. يمكنك تغييرها في أي وقت."

Arabic numbers of minutes: دقائق for 3 to 10 and دقيقة for 11 and up (so "10 دقائق يوميًا" and "140 دقيقة").
Goal days: one day is "1 of the 7 days includes practice linked to your goal." / "يوم واحد من الأيام السبعة فيه
تدريب مرتبط بهدفك."; two days is "يومان من الأيام السبعة فيهما تدريب مرتبط بهدفك."; with no goal day the sentence
is left out in both languages.

Extra sentence when the daily minutes are under 15: "Some longer activities do not fit in the daily time you set, so
the plan uses shorter ones." / "بعض الأنشطة الأطول لا تتسع في الوقت اليومي الذي حددته، لذلك تستخدم الخطة أنشطة أقصر."

"You set" only when the learner set minutes. When they never did (the 10-minute default), the note uses a neutral
form:

- "This plan has about N minutes of practice this week, out of your daily time (10 minutes a day)." /
  "في هذه الخطة نحو N دقيقة من التدريب هذا الأسبوع، من أصل وقتك اليومي (10 دقائق يوميًا)."
- "Some longer activities do not fit in your daily time, so the plan uses shorter ones." /
  "بعض الأنشطة الأطول لا تتسع في وقتك اليومي، لذلك تستخدم الخطة أنشطة أقصر."

`tests/next-activity.test.mjs` checks that every note has both languages, says it is not a promise of results, and
contains no promise words (fluency, guarantee, a CEFR level, "you will", a time to a result) in either language.

## Defaults

Every weight, duration, the review threshold (10 due cards), the review every second day, the goal-to-activity map and the 10-minute default are a
**default taken, owner may change**.

## Not done here

- No learner screen and no admin view.
- No stored plan, no plan history, no reminders.
