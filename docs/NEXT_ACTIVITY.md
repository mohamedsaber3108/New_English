# Next best activity and weekly plan (FEA-9)

`server/nextactivity.js` picks the learner's next activity and builds a 7-day plan. It is **off by default**:
`NEXT_ACTIVITY_PLAN=true` turns on `GET /api/customer/learning/plan`; without it the route is 404. No learner screen
uses it yet. The old `nextActivity` in `server/engine.js` (`/api/recommendation`) is unchanged.

## What it reads (read-only)

- The learner model (`server/learnermodel.js`, `learnerModel()`): skill estimates and error patterns.
- The feedback policy (`server/feedback.js`, `feedbackPolicy()`): how feedback is given at the learner's level.
- The review cards: how many are due, and whether the learner has any.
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
| due cards | up to 1 | review scores due / 10; from 10 due cards on, review comes first |

The answer has the reason as codes (`due-reviews`, `weak-skill` or `goal`, with the skill and pattern) and a feedback
focus: the first pattern the feedback policy would raise at the learner's level, with its action, the explanation
language and the tone. A missing or unknown level counts as A2, so the policy never throws.

Minutes per activity (our estimate): review 5, pronunciation 5, story 10, writing 10, coach 10, simulation 15.

## Weekly plan

Seven learner days from today (Cairo time). Each day fills the learner's minutes per day (5 to 120; 10 when not set)
with the ranked activities, one place further down the ranking each day so the days vary, and never the same activity
twice in a day. A short review opens the day when the learner has cards (today: only when some are due).

## The "can this fit" note

The note describes the plan and promises nothing: no level, no fluency, no result, no date. It compares the planned
minutes with the minutes the learner set, says when longer activities do not fit in a day, and counts the days with
practice linked to the goal. The judges review this wording. Example (20 minutes a day, travel goal, no cards; printed by the test):

- English: "This plan has about 125 minutes of practice this week, out of the 140 minutes you set (20 a day).
  5 of the 7 days include practice linked to your goal. This is a suggested plan, not a promise of results. You can
  change it at any time."
- Arabic: "في هذه الخطة نحو 125 دقيقة من التدريب هذا الأسبوع، من أصل 140 دقيقة حددتها (20 دقيقة يوميًا).
  5 من الأيام السبعة فيها تدريب مرتبط بهدفك. هذه خطة مقترحة، وليست وعدًا بنتائج. يمكنك تغييرها في أي وقت."

Extra sentence when the daily minutes are under 15: "Some longer activities do not fit in one day, so the plan uses
shorter ones." / "بعض الأنشطة الأطول لا تتسع في يوم واحد، لذلك تستخدم الخطة أنشطة أقصر."

`tests/next-activity.test.mjs` checks that every note has both languages, says it is not a promise of results, and
contains no promise words (fluency, guarantee, a CEFR level, "you will", a time to a result) in either language.

## Defaults

Every weight, duration, the review threshold (10 due cards), the goal-to-activity map and the 10-minute default are a
**default taken, owner may change**.

## Not done here

- No learner screen and no admin view.
- No stored plan, no plan history, no reminders.
