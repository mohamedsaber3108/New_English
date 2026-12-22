# Learner journey, free plan and course (2026-12-22)

Asked for by the owner on 2026-12-22: sign-in felt odd, a new learner saw no content, and the course that the site
promised was not visible. This change fixes the path from the first visit to the first lesson.

## The path now

1. Landing: **Start now** goes straight to the sign-up form (`#account?new`), not to a page with one button.
2. Sign-up: name, email, password. The phone number is optional (still checked when given: 8 digits or more).
3. After sign-up or sign-in the learner lands in the learning space (`#home`). Add `?plan` or `?stay` to the account hash
   to stay on the account page (used by the pricing buttons).
4. Onboarding takes the name from the account, so it is not asked twice.
5. Home shows **Your next lesson**. The side menu has **My course** and **Library**.

## The course (`client/src/course/`)

| File | What it holds |
|---|---|
| `courseData.js` | 5 units (A1 to C1), 36 lessons, 216 words. Each lesson: goal, 6 words with Arabic meaning and an example, one sentence pattern with 2 examples, a speaking prompt and a link to practice (a situation, a reader text or a scene) |
| `course.js` | the quiz (seeded, same order every visit), done lessons, the lock rule, the next lesson, totals |
| `Course.jsx` | My course, the lesson page (Words, Pattern, Check, Speak, Done), Library, the upgrade panel, the side card and the home card |
| `CoursePreview.jsx` | "Inside the course" on the landing page: real counts, every unit with its first lessons, the free ones marked |

A finished lesson is saved like any activity (`ref: lesson-<id>`), so XP, review words and history work as before.

## Free plan (`FREE_TIER=on`, off by default)

With enforced access and no subscription:

| Content | Free | Source |
|---|---|---|
| Course lessons | f1, f2, f3 | `client/src/freePlan.js` |
| Situations | cafe-order, directions, airport-checkin | same |
| Reader texts | a1-morning, a1-market | same |
| Scenes | airport | same |

Everything else shows a lock and opens **Unlock the full course** (links to the plans). The server checks the same list:
locked situations and scenes return 402 `{locked: true}`; saving progress, review and feedback work for free learners.
With `FREE_TIER` off nothing changes: no subscription means the subscription page, as before.

Tests: `tests/course.test.mjs` (data, locks, quiz) and `tests/free-tier.test.mjs` (server, on and off).

## Look

- New logo: `client/src/Logo.jsx` + `logo.css` (SVG mark and live wordmark; see docs/SHARED_KIT.md).
- Landing: `client/src/landing-v2.css` (larger text and icon tiles, moving ticker, hover and scroll motion, all off for
  reduced motion).
