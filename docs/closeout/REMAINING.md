# english remaining work (refreshed 2026-12-10)

Main: `679594b`. Read from git and GitHub on 2026-12-10. The earlier 2026-12-05 list is replaced by this one.

## Done since 2026-12-05 (now on main)

PRs 43, 46, 49, 50, 102, 103 and 104 are merged: KPI follow-ups, event catalog, price book, learning-quality report,
i18n helper, small-count KPIs and the CEFR certificate. Migrations 006, 007, 008 and 016 came with them.
The certificate QR label and the re-share warning were fixed in 9301cb1 before PR 104 merged.

## Open pull requests

| PR | What | State |
|---|---|---|
| 107 | This audit and this list (docs only) | merging 2026-12-12 |
| 108 | Price book save result in an always-mounted live region (PR 49 low) | merged 2026-12-12 as f2cacd3 |

Deploy target after both: the merge commit of PR 107. Deploy sheet: `usam-ops-status/outputs/english/DEPLOY.md`.

## Left on purpose

| Item | Reason |
|---|---|
| Branch `test-ci-red-proof` | Deliberate failing test. Never merge. Owner decides on delete. |
| Branch `fix-service-worker-safety` | Superseded by PR 8. Owner decides on delete. |
| Local branch `fix-word-entries-lows` | Its uncommitted edit conflicts with the reviewed wording on main (`tests/word-entries.test.mjs` pins the "work on a project" mistake) and its English reason held Arabic text, which the validator refuses. Main's reviewed entries are kept. Nothing to build. |

## Not built, needs a decision, a service or money

| Item | Needs |
|---|---|
| Live payments (Paymob), PAYMENTS_ENABLED | Owner picks the provider; sandbox E2E first |
| Account recovery mail | A mail service (spend) |
| Live AI coach and live simulation | An AI provider key (spend) and the spend ceiling |
| Phoneme-level pronunciation score | A scoring service or a calibrated model, plus human-rated calibration |
| Writing grammar engine | A grammar service or an AI key |
| Voice rooms | WebRTC or LiveKit hosting (spend) |
| Background job queue and media storage | Infrastructure decision |
| Staging, deploy key, branch protection | Owner server and GitHub settings |
| Licence and legal reviews | Owner or lawyer |
| Lesson editor, help centre, aligned reading, frontend and AI queues | Owner lifted the stop on new development? Queued in PRS.md |
| Turning on flags WORD_ENTRIES, SESSION_REPORT, CERTIFICATES, VITE_PRONUNCIATION_LAB | Owner approval after a live check |
| Deploy of main 679594b | Owner-run deploy block with backup first |
