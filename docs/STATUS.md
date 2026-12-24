# Where we are: every request and its state (2026-12-24)

One list for the owner, Claude and Kiro. Checked by Claude against GitHub on 2026-12-24. Kiro must keep this list true:
every reply from Kiro names the rows it changed.

Keys: ✅ done and live · 🚀 done, goes live with release 3.4.0 · 🔌 built, off until the owner turns it on ·
⛔ waiting on the owner (money, a key or a yes) · 🔨 not built yet (who builds it)

## 1. Deploy

| # | Item | State |
|---|---|---|
| 1.1 | Release 3.4.0 on `main` (`1ee7f6b`): PRs 162-166 + course screens | ✅ merged, tagged. Ready to deploy |
| 1.2 | Deploy on the server | ⛔ owner runs deploy command (live is `8be7e8e` = 3.2.0) |
| 1.3 | Free plan on (`FREE_TIER=on`) | ✅ on (`"freeTier":true`) |
| 1.4 | Tag `english-release-3.4.0` on `1ee7f6b` | ✅ pushed (annotated) |

## 2. The owner's requests in this thread

| # | Request | State |
|---|---|---|
| 2.1 | Stage 3: engines, Control Center, animation, English app | ✅ live since 3.0 |
| 2.2 | Review follow-ups (automation limits, broadcast limit, message cleanup, audit in one step) | ✅ live |
| 2.3 | Packs 1-25 (Kiro) | ✅ live |
| 2.4 | English marketing pages and learner screens, EN / ع switch | ✅ live (3.1) |
| 2.5 | Offline lessons | 🔌 live code, `OFFLINE_PACKS=on` |
| 2.6 | Sign-up in one step, phone optional, no second name question | ✅ live (3.2.0) |
| 2.7 | A learner sees content before paying (free plan, locks, upgrade panel) | ✅ live (3.2.0), free plan on |
| 2.8 | A real course: 5 units, 36 lessons, 216 words, My course, Library | ✅ live (3.2.0) |
| 2.9 | New logo | ✅ live (3.2.0) |
| 2.10 | Landing: fonts, icons, animation, "Inside the course" | ✅ live (3.2.0) |
| 2.11 | English admin pages | ✅ live (3.2.0) |
| 2.12 | 30 features + 30-50 repos research | ✅ doc "USAM Language: الخطوة الجاية" |
| 2.13 | Delete old branches | ⛔ owner runs the command in `merged-branches-2026-12-21.md` (GitHub refuses deletes from the cloud) |

## 3. Built, waiting for a key or a yes (from PROGRESS.md and K1-K5)

| # | Item | Switch | What the owner gives |
|---|---|---|---|
| 3.1 | Payments (Mastercard / Bank of Alexandria) | `PAYMENTS_ENABLED`, `MPGS_*` | merchant keys + privacy text |
| 3.2 | Password reset email (K1) | `EMAIL_PROVIDER=ses` | Amazon SES keys and a verified sender |
| 3.3 | Weekly progress email (K4) | `WEEKLY_EMAIL=on` | needs 3.2 first |
| 3.4 | Example sentences (K2) | `SENTENCES=on` + run the import | yes to Tatoeba (CC-BY, attribution shown) |
| 3.5 | Grammar check (K3, C7) | `LANGUAGETOOL_URL` | a small server, or yes to run it on this one |
| 3.6 | Live AI coach, AI scene drafts (A4, C4, C5) | `OPENAI_API_KEY` | key + monthly limit |
| 3.7 | Teacher mode (C15) | `TEACHER_MODE=on`, `TEACHER_EMAILS` | teacher emails |
| 3.8 | FSRS review timing (C9) | `SCHEDULER=fsrs` | yes |
| 3.9 | Automatic learner messages | `STAGE3_AUTOMATION=on` | yes |
| 3.10 | Push reminders (C12, D6) | VAPID keys | yes to generate them |
| 3.11 | Error tracking (D25) | Sentry DSN | DSN |
| 3.12 | Whisper fallback for Safari and Firefox (C3) | CPU server | decision |
| 3.13 | Lesson stats in Control Center (K5) | none | 🚀 3.3.0 |

## 4. Not built yet (next work, no conflicts)

| # | Item | Who | Files |
|---|---|---|---|
| 4.1 | Natural voice for every course word and example | Claude | `client/src/course/**`, `scripts/tts-*` |
| 4.2 | First-visit tour | Claude | `client/src/tour/**`, `main.jsx` |
| 4.3 | Tap a word to see its meaning (reader, lessons, situations) | Claude | `client/src/dict/**`, Reader, Situations |
| 4.4 | 7-day free trial of the full course (with the free plan) | Claude | `server/customer.js`, `freePlan.js` |
| 4.5 | Sound-by-sound pronunciation scoring (C1, PR 143 proposal) | Claude, after the owner says yes to a ~30 MB browser model | `client/src/stage3/**` |
| 4.6 | Unit test at the end of each unit + certificate per level | ✅ [PR 163](https://github.com/mohamedsaber3108/New_English/pull/163) merged (`UNIT_TESTS=on`; server + API + course screen) | `server/unit-tests.js`, `server/certificates.js` |
| 4.7 | Streak freeze and daily goal in minutes | ✅ [PR 164](https://github.com/mohamedsaber3108/New_English/pull/164) merged (`STREAK_FREEZE=on`; server + API + course screen) | `server/goals.js`, `server/streakfreeze.js` |
| 4.8 | Referral code (a friend subscribes, you get a free week) | ✅ [PR 165](https://github.com/mohamedsaber3108/New_English/pull/165) merged (`REFERRALS=on`; server + API + course screen) | `server/referrals.js`, migration 029 |
| 4.9 | Lesson editor in the Control Center (add and edit lessons without code) | ✅ [PR 166](https://github.com/mohamedsaber3108/New_English/pull/166) merged (admin tab + course screen) | `server/coursecms.js`, `client/src/AdminControl.jsx` |
| 4.10 | k6 load test on a staging copy (D27) | Kiro, needs a staging copy | `deploy/load/**` |
