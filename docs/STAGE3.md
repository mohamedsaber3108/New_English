# Stage 3 — engines, Control Center, live motion, English platform (v3.0.0)

## Learner engines (server/stage3, all pure + tested)
| Engine | What it does | API |
|---|---|---|
| Voice & pronunciation | Word alignment (Needleman-Wunsch), sound keys, accuracy/completeness/fluency score, per-word verdicts, tips | `POST /api/platform/pronunciation/score` |
| Situations role-play | 12 branching scenes (café, airport, hotel, doctor, returns, directions, interview, phone booking, meeting, bank, small talk, complaint) with intent matching, goals, hints, stars | `POST /api/platform/situations/:id/start`, `/turn` |
| Gamification | Levels from server-side XP, 12 achievements, weekly league, daily ring | `GET /api/platform/me`, `/leaderboard` |
| Daily challenge | Deterministic challenge per day (speak/situation/listen/words/write), server-awarded reward XP (idempotent) | `GET /api/platform/challenge`, `POST .../complete` |
| Automation | Rules (field/op/value → message, bonus XP, admin digest), cooldown periods, leased scheduler, run log | admin only |
| Announcements & inbox | Banner + learner inbox, admin broadcast (all/active/subscribers) | `GET /api/platform/messages` |

Every engine can be switched off from the dashboard; a switched-off engine answers 503 and disappears from the learner menu.

## Admin Control Center (`#admin` → Learning engines → Control Center)
* Engines: every parameter of every engine (numbers, toggles, enums, lists, text) with validation, diff preview, written reason, audited.
* Version history of the configuration with one-click rollback.
* Automation: edit/enable rules, run now (dry run or real), run log.
* Situations: create/edit/delete custom scenes with a JSON editor and validator.
* Broadcast (step-up required) and Insights (engine usage, top scenes, weak words).
* New permission `engines.write` (owner, admin).

## Frontend
* Motion engine (`client/src/stage3/motion.*`): ambient particles, scroll reveal, count-up, progress rings, confetti, ripple, typing dots, live mic bars. Admin can set motion full/subtle/off; `prefers-reduced-motion` is respected.
* New screens: Voice studio (repeat / shadowing / dictation, karaoke highlight, live mic meter), Situations (gallery + chat scene player with TTS and mic), Achievements (trophy room, league), Today boost card, inbox bell, announcement banner.
* Original palette kept (mint, gold, teal, lilac, blue, coral).
* Learner app and the whole admin console are in English (Arabic names kept as search aliases in the command palette).

## Database
Migration `017_stage3.sql` (+ down file): `learner_messages`, `automation_runs`, index on `learning_activities(ref text_pattern_ops)` (serves `ref LIKE 'situation-%'`). Additive. The index build briefly blocks writes to `learning_activities`; deploy at a quiet time. Config lives in the `meta` table.

## Ops
* The automation scheduler is OFF unless `STAGE3_AUTOMATION=on` is set. Admins can still dry-run and run rules by hand (a live run needs a password step-up).
* Health: `s3_*` engines appear in `GET /api/admin/engines`.
* Tests: `npm run test:stage3` (also part of `npm test`).

## Remaining / next
* Marketing & acquisition pages stay Arabic-first on purpose (Egyptian market); translating them is a content decision.
* Speech recognition depends on the browser's Web Speech API (Chrome/Edge best); scoring works on typed or transcribed text everywhere.
* Playwright e2e suite (`npm run test:e2e`) was not re-run after the admin translation.

## Review hardening (2026-12-14)
An independent security review asked for changes. All were fixed before merge:
* Inherited names such as `constructor` no longer crash pronunciation scoring, situation turns, saved learner state or rule validation (`Object.hasOwn` checks).
* The daily challenge reward needs a recorded result from today that meets the target (stars, score or a writing record). The claim alone gives nothing (409).
* The leaderboard needs sign-in, strips markup from names and caches the table for 60 seconds.
* Read-only admins see run counts only, with no learner ids or names.
* A live automation run, and saving rules that message learners or give XP, need a password step-up. Live runs and broadcasts are audited before they act.
* Automation skips learners already reached in the period, reads streaks only for the learners it checks. Since the follow-ups it reads every learner in id order, in pages of 2,000.
* Custom situations: at most 8 intents per node, 20 phrases per intent, 60 characters per phrase, 400 per line; null nodes, unknown goals and wrong types are refused.

## Follow-ups (stage3/followups)
* Automation reads every learner in keyset pages of 2,000 (no 20,000 cap); dry runs report the full count.
* Broadcasts send in batches of 5,000 until every matching learner has the message (no 50,000 cap); the same title, text, tone and audience on the same UTC day is one broadcast, so a retry, a double click or a part-way failure never sends twice.
* Inbox retention: `automation.messageRetentionDays` (default 90). Read messages older than that, and any message older than twice that, are deleted on each automation run.
* Engine, rule and situation saves write their audit row inside the same transaction; a failed audit write leaves nothing changed.
* Voice engine: tips for Arabic speakers. The score names the swapped sound (p/b, v/f, th, ch/sh, short vowels, vowel before clusters) with a fix, shown first in tips and as chips in the Voice studio. Switch: `voice.arabicSpeakerTips`.
* Tests: `tests/stage3-scale.test.mjs` (5,203 learners) and new cases in `tests/stage3.test.mjs`.

## Follow-up review (2026-12-15)
* Broadcast key: a hash of title, text, tone, audience and UTC day, stored as `period_key`; the unique `(user_id, period_key)` index stops doubles. The page cursor comes from the database, in its own order.
* Retention keeps automation messages while the longest message rule cooldown lasts, because they are the record that a rule already reached a learner.
* Retention deletes in chunks of 5,000 (at most 200 chunks a run). Migration `018_stage3_followups.sql` adds an index on `learner_messages(created_at)` for it. Additive.
* Automation page size is clamped to 100-5,000.

## Pack 1: engagement (2026-12-15)
* Streak freeze (feature 13): one missed day inside a streak is covered automatically, up to `gamification.streakFreezes` per 30 days of the streak (Control Center, default 1, 0 = off). The dashboard, the Trophy room and automation rules count the same streak. The Trophy room shows the freezes left.
* Broadcast reach preview (upgrade 2): the Broadcast screen shows how many learners the chosen audience reaches before sending; first names only for admins with `users.read`. After sending it also says how many already had the message.
* Weekly cap (upgrade 5): `automation.maxMessagesPerWeek` (default 3, 0 = no limit) limits automatic messages per learner per 7 days. Broadcasts do not count.
* Practice rate limit (upgrade 14): pronunciation scoring and scene turns have their own limit per IP (`PRACTICE_RATE_LIMIT_PER_MIN`, default 40). Only the POST routes are limited; lists and catalogs are not.
* Light devices (upgrade 18): with data saver, a 2G/3G connection, or 2 GB of memory or less, full motion drops to subtle and the ambient canvas does not start.
* Tests: `tests/pack1.test.mjs`.
