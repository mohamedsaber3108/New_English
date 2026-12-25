# Where we are: every request and its state (2026-12-23)

One list for the owner, Claude and Kiro. Checked by Claude against GitHub on 2026-12-23. Kiro must keep this list true:
every reply from Kiro names the rows it changed.

Keys: ✅ done and live · 🚀 done, goes live with release 3.3.0 · 🔌 built, off until the owner turns it on ·
⛔ waiting on the owner (money, a key or a yes) · 🔨 not built yet (who builds it)

## 0. Upgrade package of 2026-12-24 (done by Claude in place of Kiro)

Live features and switches: Control Center, Go-live. Owner's commands: `docs/OWNER_LAST_STEPS.md`.

| Step | What | State |
|---|---|---|
| 0.1 | Go-live panel | ✅ merged |
| 0.2 | `scripts/enable.sh` and `scripts/disable.sh` | ✅ merged |
| 0.3 | Ten visible faults fixed; every learner page fits 360 px | ✅ merged |
| 0.4 | Scene partner: off-topic replies accepted 1.4% (was 18%), random games won 0 of 2,400 | ✅ merged |
| 0.5 | No invented skill numbers | ✅ merged |
| 0.6 | Masking on every AI call, consent for AI and microphone, age question (off), data map, incident plan | ✅ merged. ⛔ lawyer: `docs/DATA_MAP.md` |
| 1.1, 1.2 | Plan catalog, one access check, full control in Prices & plans, versions and restore | 🔌 `catalog` |
| 1.3, 1.4 | Dollar prices, 13 currencies, taxes, exact orders and receipts | 🔌 `currencies`, then "Use the 2026 prices" |
| 1.5 | Monthly stop on the AI bill; the self-test names the model | 🔌 `ai` |
| 1.6 | Coach messages per month, rollover, gifts, top-up | 🔌 `allowance`, `topup` |
| 2.1 | Scene fields: Arabic help, partner memory, silence, map, three faces | 🔌 `scenes-plus` |
| 2.2 | Five new scenes (17 in all) | ✅ |
| 2.3 | Seasons and the Ramadan season. Server tested; screens built, **not yet checked in a browser with the switch on** | 🚧 `seasons` |
| 2.4 | Say it again, better. Server tested; screens built, **not yet checked in a browser with the switch on** | 🚧 `say-again` |
| 2.5 | Missions that fit the learner. Server tested; screens built, **not yet checked in a browser with the switch on** | 🚧 `missions` |
| 2.6 | Mistakes from Arabic: bank, drill, lost sounds. Server tested; screens built, **not yet checked in a browser with the switch on** | 🚧 `error-bank` |
| 2.7 | Level test v2, samples, first month. Server tested; screens built, **not yet checked in a browser with the switch on** | 🚧 `placement` `first-month` |
| 2.8 | One next step and the short report. Server tested; screens built, **not yet checked in a browser with the switch on** | 🚧 `today` `report` |

## 1. Deploy

| # | Item | State |
|---|---|---|
| 1.1 | Release 3.3.0 on `main` (`460dfc1`): PRs 150-160 | ✅ merged (PR 161). Not live yet: Claude gives the owner the deploy commands |
| 1.2 | Deploy on the server | ✅ 3.2.0 (`8be7e8e`) live since 2026-12-23 15:24 Cairo (ready 200, errors 0). 3.3.0 (Kiro K1-K5, all off by default) follows after PR 161 |
| 1.3 | Free plan on (`FREE_TIER=on`) | ✅ on (`"freeTier":true`) |
| 1.4 | Tag `english-release-3.3.0` on `460dfc1` | ✅ pushed (`de926c3`, annotated, points to `460dfc1`). Tag `english-release-3.2.0` on `8be7e8e` is pushed too |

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
| 4.6 | Unit test at the end of each unit + certificate per level | 🟡 Kiro: [PR 163](https://github.com/mohamedsaber3108/New_English/pull/163) (`UNIT_TESTS=on`; server and API only, the screens are Claude's) | `server/unit-tests.js`, `server/certificates.js` |
| 4.7 | Streak freeze and daily goal in minutes | 🟡 Kiro: [PR 164](https://github.com/mohamedsaber3108/New_English/pull/164) (`STREAK_FREEZE=on`; server and API only) | `server/goals.js`, `server/streakfreeze.js` |
| 4.8 | Referral code (a friend subscribes, you get a free week) | 🟡 Kiro: [PR 165](https://github.com/mohamedsaber3108/New_English/pull/165) (`REFERRALS=on`; server and API only) | `server/referrals.js`, migration 029 |
| 4.9 | Lesson editor in the Control Center (add and edit lessons without code) | 🟡 Kiro: [PR 166](https://github.com/mohamedsaber3108/New_English/pull/166) (admin tab Lessons; learner screen is Claude's) | `server/coursecms.js`, `client/src/AdminControl.jsx` |
| 4.10 | k6 load test on a staging copy (D27) | Kiro, needs a staging copy | `deploy/load/**` |
