# HANDOFF: read this first (25 December 2026)

**بالعربي:** المرحلة 0 خلصت واتدمجت. المرحلة 1 وخطوتين 2.1 و2.2 خلصوا وموجودين في PR 171. الخطوات 2.3 لـ 2.8 كودها مكتوب في نفس الـ PR، بس شاشاتها لسه ما اتجربتش في المتصفح. المراحل 3 و4 و5 و6 ما بدأتش. كمّل من "Next, in this order" تحت، ومتعيدش أي حاجة مكتوب عليها إنها خلصت.

Owner's rule for this work: build, test, push and **merge** when CI is green. This replaces "do not merge" and "stop for review" in the zip. Every other rule in the zip's `RULES.md` still applies.

## Where the code is
| What | Where |
|---|---|
| Release branch | `main` = `ba3ebd58` (3.5.0). Nothing from this upgrade is on `main` or on the server yet. |
| Phase 0 (0.1 to 0.6) | Merged into `english/integration` as `5db6eec8` (PR 170). |
| Phase 1, 2.1 to 2.8 | **PR 171**, branch `claude/project-thread-62u8ny` into `english/integration`. Look at the PR to see if it is merged yet. |
| PR 168 | Closed. Its useful parts are in PR 170. |

## State of each step
| Step | State |
|---|---|
| 0.1 to 0.6 | Done and merged. 0.6 waits for the lawyer's four answers (`docs/DATA_MAP.md`). |
| 1.1 to 1.6 | Done, in PR 171. The plans browser test passes. |
| 2.1, 2.2 | Done, in PR 171. |
| 2.3 seasons, 2.4 say it again, 2.5 missions, 2.6 mistakes | Server done and tested on the file store and on PostgreSQL. Screens written and they build. **Never opened in a browser with the switches on.** |
| 2.7 level test, first month; 2.8 Today, report | Rules tested (`tests/again.test.mjs`). The new addresses (`/api/assessment/sample`, `/platform/first-month`, `because` and `missed` in the plan, `short` in the report) have **no request test yet**. Screens as above. |
| Phases 3, 4, 5, 6 | Not started. |

## What was checked
- Last full `npm test`: 127 of 130 passed. The 3 failures were fixed and passed when run again, with 16 related tests. The full list was not run again after that.
- With all switches off, the `learner` and `stage3` browser tests pass on the final screens.
- The first CI run of PR 171 failed on one line in `tests/order-money.test.mjs`: it added up every order in a database that the CI suites share. The test now measures only its own orders, and passes on a local PostgreSQL. When this was written CI had not confirmed it, and the CI browser job was skipped in that run.

## Next, in this order
1. **PR 171**, if it is still open. Wait for CI. All green: squash-merge into `english/integration`. If something fails, fix it on the same branch. Everything from 2.3 to 2.8 is off by default.
2. **Finish phase 2** on a new branch from `english/integration`:
   - Add `tests/e2e/practice-loop.e2e.mjs`, like `plans.e2e.mjs`, with `SCENE_PLUS=on SEASONS=on MISSIONS=on ERROR_BANK=on SAY_AGAIN=on FIRST_MONTH=on PLACEMENT_V2=true NEXT_ACTIVITY_PLAN=true SESSION_REPORT=true`. Check: skip the level test and reach the first activity; the main button on Today shows at 360 px without scrolling; join a season and finish a day; a mission; a scene done twice shows both tries; the mistakes and sounds drills; Control Center > Practice content saves and hides an item. Fix what it finds.
   - Add request tests for the four new addresses above.
   - "Say it again" is in scenes, voice and writing. It is **not in the coach**: send `metrics.task` = `coach:<mode>` and show `<Again>`.
   - In `server/catalog.js`, `missions.daily` is still `later`. Make it real (its state follows `MISSIONS`), only when the number on the plan equals what the learner gets.
   - Tick the gates of phase 2. **Steps 2.1 to 2.3 must be merged by 25 January 2027** (Ramadan season). The season is hidden until `live: true` is set in Practice content.
3. **Phases 3, 4, 5, 6**, from `phases/` in the zip. When a step makes a plan line real, change its `later` in `server/catalog.js`: 3.4 writing checks, 3.7 packs, 4.1 memory, 4.2 roles and own scenes, 5.2 phone practice, 5.4 weekly report and pause.
4. **6.7 payments (bank) is the very last step.** It needs the owner and Alexandria Bank.
5. **Release:** a PR from `english/integration` to `main`. After it is merged, write the server commands for the owner.

## Do not break
- Migrations 030 to 033 are used. The next number is **034**. Never edit an old one; add a `.down.sql` in `server/db/migrations-down`.
- `client/src/styles.css` is frozen by a test. Use `client/src/practice/practice.css` or a new file.
- `docs/OWNER_LAST_STEPS.md` is generated: `node scripts/golive.mjs docs > docs/OWNER_LAST_STEPS.md` after any change in `server/golive.js`.
- Texts: learner in `client/src/i18n/areas/learner.en.js`, admin in `admin.en.js`. A new screen joins `FILES` in its i18n test. An unused text fails the test.
- New admin routes: `CONTROL_ROUTES`, `tests/route-table.mjs`, `server/modules.js`. New server files: `npm run check` in `package.json`.
- Plan ids stay `essential` and `plus`. No API field is renamed. New behaviour is off by default.
- Tests share one PostgreSQL database in CI: never check a total over all rows.
- No force-push on a branch that someone else uses, no skipped tests, no secrets in the repository.

## Decisions already taken
- One editor in the Control Center for missions, weekly goals, real-life tasks, seasons and mistakes.
- Recordings stay on the learner's device. A speaking or writing sample gives "starting", "building" or "comfortable", never a CEFR level.
- With missions on, the old daily challenge card is hidden. With `NEXT_ACTIVITY_PLAN` on, the old Today page is replaced; no page or address was removed.

## Waiting for the owner
- The lawyer's four answers, the AI key, and the bank.
- The 3.5.0 tag (GitHub refused it from the cloud):
  `git fetch origin && git tag -a english-release-3.5.0 ba3ebd58075ad1e7c6e36d267f84a1a6b072a474 -m "Release 3.5.0" && git push origin english-release-3.5.0`
- Nothing from this upgrade should be deployed until the release in step 5 above.
