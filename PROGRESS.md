# USAM Language: progress

Updated: 2026-12-21. Live: `088cc5d` (checked after a rollback on 2026-12-21, 17:15 UTC). Main: `c09b5c2` (release PR 149, deployed and checked once, then rolled back by the owner; not live now).
Status keys: ✅ done (merged, builds, tests pass) · 🟡 in progress or partial · ❌ not started · ⛔ blocked (needs the owner)

**Overall: about 88% (see the count at the end).**

## Summary (2026-12-17)

**Merged into `english/integration`** (each pack: its own branch, the full local suite and green CI; independent review as listed in A9):
- Packs 1-11 (pack 1 is on `main`; the rest are on the integration branch): reader and listening, scene funnel and challenge calendar, learner timeline and bulk actions, weak sounds with IPA,
  scheduled settings and OR rules, calendar-week league and cohorts, Arabic help, hints and hidden achievements, AI scene drafts and
  grammar checks (off until a key or server is set), per-learner FSRS timing (`SCHEDULER=fsrs`).
- Packs 12-16: pitch overlay, friends and duels, teacher mode, A/B tests, visual scene editor; browser tests for the new screens.
- Pack 17: editable achievements. Pack 18: leagues with promotion and demotion (migration 027). Pack 19: custom audiences for broadcasts.
- Pack 20: captions and keyboard-only scene player. Pack 21: view as the learner (read only). Pack 22: fixes from the security pass over
  the main server routes (`docs/SECURITY_REVIEW.md`). Pack 23: step-up needs the authenticator code when MFA is on. Pack 24 (this change): architecture doc and the summary.
  Pack 25 (PR 141): fixes from the late review of packs 2-9.
- `DEPLOY.md`: copy-paste deploy steps with the undo. Nothing was deployed and nothing was merged into `main`.

**Blocked, and why:** live payments (bank test merchant and new privacy text), live AI (key and limit), Whisper and
grammar server (hosting), push and email (keys, provider), error tracking (endpoint), Tatoeba (licence). See "Needs from me".

**Still partial (the code is there, one piece is missing):** C1 sound-by-sound scoring (needs a phoneme model: a download-size decision),
C16 offline lesson packs (the service worker deliberately caches no page or private data; a pack needs a design decision),
D27 load test at scale (needs a staging copy), D28 archive (a plan; no data change until the table is big),
A3 and A5 (they close with C1 and C16).

**What you need to do:** merge [PR 118](https://github.com/mohamedsaber3108/New_English/pull/118)
(`english/integration` → `main`), then run `DEPLOY.md` steps 2-6.

## A. Audit request (2026-12-10)

| # | Task | Status | Evidence |
|---|---|---|---|
| A1 | Phase 1: discovery and audit | ✅ | PR 107, `docs/AUDIT_2026-12-10.md` |
| A2 | Phase 2: architecture assessment | ✅ | `docs/ARCHITECTURE.md` (parts, request path, data, switches, rules, how a change gets in, known limits); engines registry in `server/engines` |
| A3 | Phase 3: learning features (14 areas) | 🟡 | placement v2, CEFR, FSRS, scenes, voice, gamification exist; gaps in section D |
| A4 | Phase 4: AI engines | ⛔ | adapter, budget, usage, masking built; live calls need an AI key |
| A5 | Phase 5: UX of all journeys | 🟡 | Stage 3 screens; packs below |
| A6 | Phase 6: security, performance | ✅ | pack 22: a security pass over the main server routes by an independent reviewer (the files it did not read are listed in `docs/SECURITY_REVIEW.md`) (0 critical, 0 high, 2 medium, 11 low, 6 info); 12 findings fixed (reset cost, IPv6 /64 limits, parallel hash cap, hanging async routes, order limit, WebSocket origin and cap, export fields, print button, page policy) and the rest written in `docs/SECURITY_REVIEW.md` with owner decisions (step-up with authenticator code, second approver) and one accepted risk (forged activity metrics, no money involved). Performance: load script in D27 |
| A7 | Phase 7: implement fixes | ✅ | PRs 107-139: each finding of the audit (`docs/AUDIT_2026-12-10.md`) and of the security pass is fixed, or written down with its reason in `docs/closeout/REMAINING.md` and `docs/SECURITY_REVIEW.md` (open there: forged activity metrics, three small items L3-L5, sound-by-sound scoring); each PR had its own branch, the local suite and green CI |
| A8 | Phase 8: tests | ✅ | `npm test`, Postgres lane and browser e2e green in CI |
| A9 | Phase 9: second review | ✅ | an independent read-only reviewer on every feature pack from pack 10 on (PRs 123-139), each re-checked after its fixes; packs 2-9 (PRs 113-122) had none when they merged and were reviewed late by three reviewers (no High finding; the Mediums and cheap Lows are fixed in pack 25, PR 141); a security pass over the main server routes (pack 22, `docs/SECURITY_REVIEW.md`) |
| A10 | Checklist with five statuses | ✅ | this file |
| A11 | Final summary | ✅ | this file: summary at the top, one row per task, the count at the end, "Needs from me" at the bottom; `DEPLOY.md` for the steps |

## B. Delivery tasks

| # | Task | Status | Evidence |
|---|---|---|---|
| B1 | Finish what was left (price page live region) | ✅ | PR 108 |
| B2 | Deploy commands every time | ✅ | sheets in `usam-ops-status/outputs/english/` |
| B3 | Stage 3 zip: check, apply, deploy | ✅ | PR 109, live as `ff3028a` |
| B4 | Stage 3 follow-ups: check, apply, deploy | ✅ | PR 110, live as `d322649` |
| B5 | Mastercard payments (Bank of Alexandria) | ✅ code / ⛔ go-live | PR 111, live as `94c2bea` with payments off |
| B6 | Pack 1: engagement | ✅ | PR 112 (merged, not yet deployed) |
| B7 | Pack 2: reader and listening | ✅ | PR 113 (into `english/integration`) |
| B8 | Pack 3: Control Center tools | ✅ | PR 114 (into `english/integration`) |
| B9 | Pack 4: learner timeline and bulk actions | ✅ | PR 115 (into `english/integration`) |
| B10 | Pack 5: weak sounds and IPA practice | ✅ | PR 116 (into `english/integration`) |
| B11 | DEPLOY.md and morning summary | ✅ | PR 117 |
| B12 | Pack 6: scheduled changes, OR groups, idle canvas | ✅ | PR 119 |
| B13 | Pack 7: league week, cohorts, load script, archive plan | ✅ | PR 120 |
| B14 | Pack 8: Arabic help, Stage 3 browser tests | ✅ | PR 121 |
| B15 | Pack 9: adaptive hints, hidden achievements | ✅ | PR 122 |
| B16 | Pack 10: AI scene drafts, grammar checks | ✅ | [#123](https://github.com/mohamedsaber3108/New_English/pull/123) |
| B17 | Pack 11: per-learner FSRS review timing | ✅ | [#124](https://github.com/mohamedsaber3108/New_English/pull/124) |
| B18 | Pack 12: shadowing with a pitch overlay | ✅ | [#125](https://github.com/mohamedsaber3108/New_English/pull/125) |
| B19 | Pack 13: friends and duels | ✅ | [#128](https://github.com/mohamedsaber3108/New_English/pull/128) |
| B20 | Pack 14: teacher mode | ✅ | [#129](https://github.com/mohamedsaber3108/New_English/pull/129) |
| B21 | Pack 15: A/B tests on engine settings | ✅ | [#130](https://github.com/mohamedsaber3108/New_English/pull/130) |
| B22 | Pack 16: visual scene editor | ✅ | [#131](https://github.com/mohamedsaber3108/New_English/pull/131) |
| B23 | Browser test for the screens of packs 13 to 16 (friends and duels, classes for teacher and learner, experiments, scene editor) | ✅ | `tests/e2e/pack-ui.e2e.mjs`, runs in CI with the other browser tests. It found one wrong message (a hidden draft said "live"), fixed |
| B24 | Pack 17: achievements the team can edit (title and target) | ✅ | PR 133, Control Center > Achievements; with no edits learners see exactly the old texts |

## C. New features (owner list of 20)

| # | Feature | Status | Notes |
|---|---|---|---|
| C1 | Sound-level pronunciation feedback with IPA | 🟡 | pack 5: IPA for 22 sound-practice sentences (our own broad transcription); the engine names the swapped sound. Scoring each sound from audio needs a phoneme model (decision: browser model download size); proposal for the owner in `docs/C1_SOUND_SCORING_PROPOSAL.md` (options, sizes, expected accuracy, a test with volunteers); nothing is built until the owner says yes |
| C2 | Tips for Arabic speakers | ✅ | PR 110 |
| C3 | Whisper fallback (Safari, Firefox) | ⛔ | needs a CPU server |
| C4 | Live AI conversation partner by voice | ⛔ | needs an AI key and voice hosting |
| C5 | AI drafts a new situation | ✅ code / ⛔ needs `OPENAI_API_KEY` | pack 10: Control Center > Situations > "Draft with AI"; the draft is hidden until an admin saves it; audited; tested with a fake provider |
| C6 | Graded reader, tap a word | ✅ | pack 2: `client/src/Reader.jsx`, 6 texts A1-B1, meanings in English and Arabic, saved words go to review; unit and browser tests |
| C7 | Grammar feedback (LanguageTool) | ✅ code / ⛔ needs a LanguageTool server | pack 10: "Check grammar" in the writing studio when `LANGUAGETOOL_URL` is set; tested with a fake server |
| C8 | Adaptive placement test | ✅ | already built: `server/placement.js`, flag `PLACEMENT_V2` (off) |
| C9 | Review timing fitted per learner | ✅ | pack 11: each learner's FSRS-6 weights fit their own review history (after 60 reviews, weekly after that), kept only when they beat the defaults on held-out reviews; runs with `SCHEDULER=fsrs` |
| C10 | Example sentences with audio (Tatoeba) | ⛔ | licence (CC-BY) and attribution decision |
| C11 | Shadowing with pitch overlay | ✅ | pack 12: Voice Studio > Shadowing shows a model melody and the learner's own pitch line, with a match score. Pitch is measured in the browser; no audio is uploaded. The model is a guide, not a teacher's recording |
| C12 | Web push reminders | ⛔ | needs VAPID keys and a push library decision |
| C13 | Streak freeze | ✅ | PR 112 |
| C14 | Friends and duels | ✅ | pack 13: friend codes, requests and seven-day XP duels; scores come from server-recorded learning XP, names are shortened and no email or phone is shared |
| C15 | Teacher mode | ✅ code / ⛔ needs `TEACHER_MODE=on` and `TEACHER_EMAILS` | pack 14: classes joined by an 8-character code, assignments and completions, teacher view with shortened names, completions and 7-day XP. Off by default; teachers are the verified emails the owner lists |
| C16 | Offline lesson packs | 🟡 | built by Claude in [PR 146](https://github.com/mohamedsaber3108/New_English/pull/146) (branch `claude/c16-offline-packs`, behind `OFFLINE_PACKS=on`, notes in `docs/OFFLINE_PACKS.md`); open, CI green, not merged |
| C17 | Scene words into review | ✅ | already built: activity words become review cards (`server/learning.js`) |
| C18 | Listening lessons with clickable transcript | ✅ | pack 2: each sentence plays on click, "listen to all" marks the current sentence |
| C19 | A/B tests on engine settings | ✅ | pack 15: Control Center > Experiments. One setting, B for 10-90% of signed-in learners (stable hash, not told), comeback rate and XP per group with a z-test, up to 3 running. Only per-learner settings can be tested; it never changes the Control Center value itself. Audited |
| C20 | Arabic help toggle for beginners | ✅ | pack 8: Voice Studio, Situations and the reader; off by default; remembered in the browser |

## D. Upgrades (owner list of 30)

| # | Upgrade | Status |
|---|---|---|
| D1 | Schedule a settings change | ✅ pack 6 (applied as a new version at its time, audited, can be cancelled) |
| D2 | Broadcast reach preview | ✅ PR 112 |
| D3 | Audience builder | ✅ pack 19: Broadcast has a custom audience of up to 6 rules (days since last practice, total XP, days since sign-up, plan) joined by all-of or any-of; live count and plain-words description before sending; checked on the server, values are query parameters; audit log records the audience in words; the 3 fixed audiences stay; no migration |
| D4 | Rules with OR groups | ✅ pack 6 (groups A-D; old rules unchanged) |
| D5 | Weekly cap on automatic messages | ✅ PR 112 |
| D6 | Channels (push, email) | ⛔ needs push keys and an email service |
| D7 | Message templates with live preview | ✅ pack 3 |
| D8 | Visual scene editor | ✅ pack 16 (Control Center > Situations: forms for steps, answers and goals, a map of steps with warnings for unreachable steps and goals, live server checks and a try-it panel; the JSON view stays; no database change) |
| D9 | Import and export scenes | ✅ pack 3 (all checked before any is saved, audited) |
| D10 | Scene drop-off report | ✅ pack 3 (anonymous counts, migration 020) |
| D11 | Adaptive hints in scenes | ✅ pack 9 (after 3 misses in a scene the next hint shows at once; Control Center switch) |
| D12 | Weak-sounds history | ✅ pack 5 (`GET /platform/me/sounds`, last 8 weeks) |
| D13 | Sentence library by weak sounds | ✅ pack 5 ("For you" tab) |
| D14 | Rate limit on scoring | ✅ PR 112 |
| D15 | Weekly league reset | ✅ pack 7 calendar week; pack 18 five leagues (Bronze to Diamond): on the first league read of a new week the server settles the week that ended, the top places go up and the bottom places go down (one settlement per week, safe with many servers); table shows your league only; migration 027 with down file; flags: none (uses the existing promote/demote numbers in Control Center > Gamification) |
| D16 | Achievements editable by admin | ✅ pack 17 (Control Center > Achievements: change a title or the number; the text follows the number; limits per achievement; audited; the unlock celebration and the learner page follow it) |
| D17 | Challenge calendar | ✅ pack 3 |
| D18 | Lighter motion on light devices | ✅ PR 112 |
| D19 | Ambient canvas only when idle | ✅ pack 6 |
| D20 | Strings into an i18n file | ✅ all screens read their texts through `t()`: marketing, account and trust pages (English and Arabic tables, EN \| ع switch), learner screens (669 English texts, `areas/learner.en.js`) and the administrator console (`areas/admin.en.js`, English only). Left on purpose: legal texts (Arabic, owner's wording), emails (Arabic), learning content and saved values (plain strings). Landing editor now has English boxes next to the Arabic ones (English page reads them; an empty box keeps the built-in text). Still to do: connect the offline lessons panel to its keys (Claude), the English consent wording (owner approval) |
| D21 | Captions and keyboard-only scene player | ✅ pack 20: captions of the partner's line (on by default, larger text, kept on the device); cursor goes to the reply box after each answer and to the result at the end; Esc stops voice and microphone; reply ideas are buttons; the conversation log can be reached and scrolled by keyboard and says who spoke; goal progress bar; toggles say if they are on; checked with a real Chrome keyboard-only run |
| D22 | Bulk user actions | ✅ pack 4 (suspend, reactivate, message; up to 100; step-up, reason, audit; all or nothing) |
| D23 | View as learner (read-only) | ✅ pack 21: Learners > pick a learner > View as this learner: level, daily goal, streak, achievements, league place, inbox with read state, and which parts of the app are on or off for them; the numbers use the learner's own A/B group. Needs users.read; every opening is an audit row (who looked at whom); it only reads (no league settlement, no A/B exposure, no message marked read); no email or phone in the view; no migration |
| D24 | Learner timeline | ✅ pack 4 |
| D25 | Error tracking and traces | ⛔ needs a Sentry or OpenTelemetry endpoint |
| D26 | Browser e2e for Stage 3 screens | ✅ pack 8 (`tests/e2e/stage3.e2e.mjs`, in CI) |
| D27 | Load test at 100k learners (k6) | 🟡 pack 7: `deploy/load/k6-learner-flow.js`, a smoke and load test of the public learner routes at N virtual users, with pass lines; running it needs a staging copy (not the live site); 100k-learner data is not simulated |
| D28 | Partition or archive activities | 🟡 pack 7: `docs/ARCHIVE_PLAN.md` with size thresholds; no data change until needed |
| D29 | CSP nonces, stricter step-up | ✅ pack 23: administrators with MFA need the authenticator code (or a recovery code) as well as the password at a step-up; no replay of a code; same answer for a wrong password or code; audit records the factor. The page policy already has no inline script (nonces are not needed, pack 22 also narrowed web sockets to this site); `style-src 'unsafe-inline'` stays because React style attributes need it (accepted, written in `docs/SECURITY_REVIEW.md`) |
| D30 | Retention cohorts and engine effect | ✅ weekly signup cohorts, weeks 1-4 (Control Center > Insights, pack 7); engine effect per test: comeback rate and XP per group with a significance check (Control Center > Experiments, pack 15) |

## Count

Rows: 85. Done ✅ 72, partial 🟡 6, blocked ⛔ 7, not started ❌ 0.
Weighted (✅ 1, 🟡 0.5): 88% of rows. Some ✅ rows are built but wait for a key or server from the owner (marked in the row).

## Needs from me (owner)

| What | Where it is used | What to give |
|---|---|---|
| Bank test merchant, gateway host, integration password, notification secret | B5 payments (`docs/PAYMENTS_MPGS.md`) | values for `MPGS_*` in `/etc/usam-language.env` |
| Privacy policy and terms naming the Mastercard Gateway and Bank of Alexandria | B5 | approved text (legal) |
| AI provider key and a monthly spend limit | A4, C4, C5 (scene drafts are built and wait for the key) | `OPENAI_API_KEY` (or chosen provider) and a number |
| A small CPU server, or yes to run Whisper and LanguageTool on this one | C3, C7 (grammar checks are built and wait for `LANGUAGETOOL_URL`) | decision |
| Who may teach: the verified emails for `TEACHER_EMAILS`, and a yes to switch on `TEACHER_MODE=on` (default taken: off, no teachers) | C15 | decision |
| Whether to switch review timing to FSRS (`SCHEDULER=fsrs`). It replaces SM-2; per-learner fits start after 60 reviews and only beat the defaults when held-out reviews are better | C9 | decision |
| Privacy page: one line saying writing sent to "Check grammar" goes to our own grammar server and is not stored (the studio already shows this notice in English and Arabic; LanguageTool keeps no texts by default, and our request log stores no bodies) | C7 | text (legal text is yours) |
| Push notification keys (VAPID) | C12, D6 | yes to generate them on the server |
| Email service for password reset and channels | D6 | provider choice |
| Error tracking endpoint | D25 | Sentry DSN or OTLP URL |
| Tatoeba licence and attribution | C10 | yes or no |
| Turn on automatic messages | Stage 3 | `STAGE3_AUTOMATION=on` after a dry run |
| Delete the two old branches | repo | yes or no |
| Free disk space on the Kiro work host (not the AWS site server) | local test runs: the disk reached 99% overnight and some local suite runs failed with "no space left"; GitHub CI is the reference | clean old files on that host |

## Decisions I made

- Payments: Mastercard Hosted Checkout; pay only after reading the order back from the gateway. Partial refunds and disputes go to manual review.
- Streak freeze: one per 30 days of streak by default; admins can change it or turn it off.
- Privacy text is not changed in code without the owner (legal text).
- Features that need money or keys are built behind flags where possible, and stay off.
- Overnight work goes to the branch `english/integration` (one PR per pack). Nothing is merged into `main` and nothing is deployed; the owner merges `english/integration` into `main` in the morning.
- Scene drop-off counts are anonymous (scene, step, day, count). The public scene routes can be called by anyone, so the counts can be inflated; they are rate-limited (pack 1) and only shown to admins.

## Deploy commands (latest milestone)

Live now: `088cc5d1f18190db5af8a233bb11b984c7f9a033` (packs 1-25). Checked on the server after the rollback: `ready 200`, `home 200`,
`funnel 401`, `"paymentConfigured":false`, 0 errors.

The release `c09b5c27e210ecdf7ddf9bb0d091da9b55d98097` (PR 149: English pages and learner screens, offline lessons off) is on `main`. The owner
deployed it on 2026-12-21 and the check was good (`revision` `c09b5c2`, `ready 200`, `home 200`, `funnel 401`, `"offlinePacks":false`, 0 errors),
then rolled back to `088cc5d` at 17:15 UTC. The reason is not recorded here; ask before deploying it again.

Every release has its own dated deploy sheet written by Claude (backup, deploy, check, undo). An undo always names the full commit of the
version that was live before, never a file. While `088cc5d` is live and `c09b5c2` is the next release, the undo of that release is:

```bash
sudo -u usam-language DEPLOY_REF=088cc5d1f18190db5af8a233bb11b984c7f9a033 /opt/usam-language/repo/scripts/deploy.sh
```

Node 20 on the server is correct (`engines` asks for 20.3 or higher). `deploy.sh` pulls, installs, builds, restarts and waits for `/api/ready`;
migrations run at start-up. No new port, security group or DNS change.
