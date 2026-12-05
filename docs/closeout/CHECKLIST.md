# english closeout checklist (2026-12-05)

| Item | Value |
|---|---|
| Project | english (New_English, product name USAM Language, server English_Website) |
| Live sha | `c378982ea92cae2482d3551ba426d7b988d919ed` (PR 98 merge) |
| Live evidence | Owner ran `scripts/deploy.sh` on 2026-12-04 21:41 UTC. Server printed "Deployed c378982e". `/api/ready` returned `{"ready":true,"revision":"c378982..."}`. Reported by chat-3. Owner server output 2026-12-04 21:41: `/api/ready` revision c378982, migrations 001-005 and 009-015 applied, local checks passed. |
| Main sha | `54d6665` (merge of PR 41), checked with `git log origin/main` on 2026-12-05 |
| Live vs main | Live is an ancestor of main (exit 0). Main is not an ancestor of live (exit 1). Main is 6 PR merges ahead: 36, 30, 51, 47, 45, 41. |
| Public domain | ❓ not known to chat-3. Owner question Q-D1 in REMAINING.md. |
| Date | 2026-12-05 |

Marks: ✅ proven, ❌ no, ❓ unclear (reason in Notes).
Deployed ✅ means the live sha contains the merge (`git merge-base --is-ancestor <merge> c378982` exit 0). Spot-checked: 6adff83, 793a4d5, 7a1f615 exit 0; 5d90e42 exit 1. Other merges before c378982 are ancestors by first-parent order.
Verified live ✅ only for what chat-3 or the owner ran on 2026-12-04: `/` and `/api/health` 200; `/api/ready` ready with revision; `/api/customer/learning/plan`, `/api/assessment/v2`, `/api/customer/learning/points` 404 (flags off); POST `/api/events` without consent 403; logs clean; ws 8.23.0; migrations 001-005 and 009-015 applied. Nothing else was checked live, so most rows are ❓.
"Last week" = requested on or after 2026-11-27 (W). Rows without W were requested earlier but built or merged in the last week; most rows come from the owner orders of 2026-11-30 (order 019) and 2026-11-28 (orders 016-018).

## Feature table

| Feature | Requested | Built | Merged to main | Deployed | Verified live | Notes |
|---|---|---|---|---|---|---|
| CI workflow, Actions sha pins (SEC-1, SEC-2) | ✅ | ✅ | ✅ | ✅ | ❓ | PR 1 0440ef2, PR 13 f55bbc3. GitHub Actions is disabled on the account; a local CI gate is used. Nothing to check live. |
| Route-permission table, restore drill, secret scan (ADM-1, SEC-4, SEC-3) | ✅ | ✅ | ✅ | ✅ | ❓ | PR 3 5de8ee6, PR 5 cf2b115; scan is a doc only (3 findings, all test fixtures). |
| Service-worker public files only (FE-5) | ✅ | ✅ | ✅ | ✅ | ❓ | PR 8 c021c42. PR 4 closed, superseded. |
| Page lang/dir/title, reduced motion (FE-4) | ✅ | ✅ | ✅ | ✅ | ❓ | PR 10 aa1eccc. |
| MFA required, fail-closed limits (ADM-3) | ✅ | ✅ | ✅ | ✅ | ❓ | PR 15 5c0109a. Sheet step 7 (env count 2) was not reported back. |
| Money data hardening (FEA-22) | ✅ | ✅ | ✅ | ✅ | ❓ | PR 16 73236cf, migration 003. Applied (001-005 present). |
| AI usage metering and caps (AI-1) | ✅ | ✅ | ✅ | ✅ | ❓ | PR 18 801d988, PR 21 40e67eb, migration 004. |
| Step-up, second approver, audit retention 12 months (ADM-2) | ✅ | ✅ | ✅ | ✅ | ❓ | PR 20 a050884, migration 005. Retention is "default taken, owner may change". |
| Backup status view (ADM-6) | ✅ | ✅ | ✅ | ✅ | ❓ | PR 19 7e098bc. |
| axe accessibility test (TST-1) | ✅ | ✅ | ✅ | ✅ | ❓ | PR 17 b6379a1. Test only. |
| Engines card, admin engines follow-ups (O19-11.6) | ✅ | ✅ | ✅ | ✅ | ❓ | PR 23 e1da172, PR 26 8bf3ca9. |
| Design tokens back-port, landing intro (FE-10), USAM logo (UI-01) | ✅ W | ✅ | ✅ | ✅ | ❓ | PR 22 8333c91, PR 24 9555363, PR 25 73b7a5b. `/` returned 200; the intro and logo were not looked at. |
| Health and ready show git sha (SEC-6) | ✅ W | ✅ | ✅ | ✅ | ✅ | PR 27 6adff83. `/api/ready` returned revision c378982. |
| MFA QR at enrolment (ADM-4) | ✅ W | ✅ | ✅ | ✅ | ❓ | PR 28 a31d224. Needs a real authenticator test (matrix F-9). |
| Admin acceptance test set (TST-3) | ✅ W | ✅ | ✅ | ✅ | ❓ | PR 29 132dbae. Tests only. |
| Privacy: delete account, retention, provider notice (SEC-7, SEC-7b) | ✅ W | ✅ | ✅ | ✅ | ❓ | PR 31 0064927, PR 38 7a1f615 (delete throttle). |
| PR template, Definition of Done (TST-7, SEC-8) | ✅ W | ✅ | ✅ | ✅ | ❓ | PR 32 caf600e. Repo file only. |
| Learner home: Continue card (FE-12) | ✅ W | ✅ | ✅ | ✅ | ❓ | PR 33 5c379dc. |
| Admin: AI usage panel, flags, KPIs, shell, module registry (ADM-13, 7, 10, 5, 8) | ✅ W | ✅ | ✅ | ✅ | ❓ | PR 34 647e561, PR 37 77a3a32, PR 39 48cd366, PR 40 baa9c4b, PR 44 924864f. Admin sign-in with MFA and 14 sections not reported. |
| Order plan/term hotfix (SEC-hotfix) | ✅ W | ✅ | ✅ | ✅ | ❓ | PR 48 f022576. |
| Admin: inbox, Cmd+K palette, win-back, CSV export (ADM-16, 18, 19, 20) | ✅ W | ✅ | ✅ | ✅ | ❓ | PR 52 8f203c6 (migration 009), PR 53 8dc6998, PR 54 983fba4, PR 56 bbbabe5, PR 55 8ecae74. Migration 009 applied. Win-back sends nothing (send route absent). |
| Landing CMS and follow-ups (ADM-23) | ✅ W | ✅ | ✅ | ✅ | ❓ | PR 58 ff89b51, PR 63 0db87b8. |
| Curriculum tables (FEA-1) | ✅ W | ✅ | ✅ | ✅ | ❓ | PR 57 e9ba977 (010), PR 61 149df6a, 012. Applied. Lesson editor not built (see below). |
| Wallet ledger, record only (O19-10.1) | ✅ W | ✅ | ✅ | ✅ | ❓ | PR 62 3c9e903, migration 011. Applied. No money moves; PAYMENTS_ENABLED off. Grants re-run (audit-roles.sql) not reported. |
| Docs: free plans, deployment update | ✅ W | ✅ | ✅ | ✅ | ❓ | PR 59 9da95bf, PR 60 e50e2ad. Docs only. |
| Design tokens, UI kit and follow-ups (SHC-1, SHC-2) | ✅ W | ✅ | ✅ | ✅ | ❓ | PR 64 4e57d63, PR 67 b170c18, PR 68 f309a07. |
| CI Postgres lane fix, ws 8.23.0 (CI-PG, DEP-WS) | ✅ W | ✅ | ✅ | ✅ | ✅ | PR 65 2ab74be, PR 66 bfe33a4. ws 8.23.0 reported on the server. |
| Source and licence registry (SHC-5) | ✅ W | ✅ | ✅ | ✅ | ❓ | PR 69 615d015, PR 72 c6fc34d. |
| AI provider adapter, Node >=20.3 (SHC-6) | ✅ W | ✅ | ✅ | ✅ | ❓ | PR 70 bbe4b0c, PR 73 76d0bec, PR 76 40192be. Adapter off by default. Sheet Node gate result not reported. |
| Consent purposes, send gate (SHC-4) | ✅ W | ✅ | ✅ | ✅ | ✅ | PR 71 793a4d5, PR 77 d8cd1a7. POST `/api/events` without consent gave 403. |
| PII masker (SHC-7) | ✅ W | ✅ | ✅ | ✅ | ❓ | PR 74 7d723a0, PR 79 cf5b31e, PR 81 170a8e7. |
| Language registry and pack spec (SHC-8) | ✅ W | ✅ | ✅ | ✅ | ❓ | PR 75 d7c1eda, PR 78 c98e60f. |
| Logo chip fits the sidebar (UI-01b) | ✅ W | ✅ | ✅ | ✅ | ❓ | PR 35 759e44c. |
| CEFR descriptors as data (FEA-4) | ✅ W | ✅ | ✅ | ✅ | ❓ | PR 80 398d83b, PR 87 5b2c80f. Descriptors locked until the owner confirms. |
| Learner model, feedback policy (FEA-6, FEA-7) | ✅ W | ✅ | ✅ | ✅ | ❓ | PR 82 f86a702, PR 83 9235a16, PR 88 8cc7641. Library code. |
| FSRS scheduler beside SM-2 (FEA-8) | ✅ W | ✅ | ✅ | ✅ | ❓ | PR 84 458542a, migration 013. SCHEDULER stays unset. Migration applied. Flag-off behaviour not checked live. |
| Placement test v2 (FEA-5) | ✅ W | ✅ | ✅ | ✅ | ✅ | PR 85 e2c4506, PR 89 9eb7319, PR 92 cf6d362, PR 94 1c890fe. `/api/assessment/v2` returned 404 (flag off, as designed). The feature itself is off. |
| Next activity and weekly plan (FEA-9) | ✅ W | ✅ | ✅ | ✅ | ✅ | PR 86 49671d7, PR 90 16cc943. `/api/customer/learning/plan` 404 (flag off, as designed). |
| Session report (FEA-10) | ✅ W | ✅ | ✅ | ✅ | ❓ | PR 91 bcbc3af, PR 93 80d1d2c. Flag SESSION_REPORT off. 500-session note must ship before any learner screen. |
| Points ledger (FEA-11) | ✅ W | ✅ | ✅ | ✅ | ✅ | PR 96 7a7ecde, migration 014. `/api/customer/learning/points` 404 (flag off). Table applied. |
| Scenario schema, Simulation in Practice (FEA-12) | ✅ W | ✅ | ✅ | ✅ | ❓ | PR 95 9a2fd83. SCENARIO_ENGINE off. |
| Pronunciation lab v1 (FEA-13) | ✅ W | ✅ | ✅ | ✅ | ❓ | PR 97 86adffc. Flag VITE_PRONUNCIATION_LAB off; build has it off. |
| Word entries with source rows (FEA-14) | ✅ W | ✅ | ✅ | ✅ | ❓ | PR 98 c378982, migration 015. WORD_ENTRIES off. Migration applied. |
| Service-worker offline e2e (TST-sw) | ✅ W | ✅ | ✅ | ❌ | ❌ | PR 36 5d90e42. Test only. Not in live (exit 1). |
| Landing intro focus trap (FE-10b) | ✅ W | ✅ | ✅ | ❌ | ❌ | PR 30 cd1cf2d. Not in live. |
| Unknown admin role fails closed (SEC-hotfix-b) | ✅ W | ✅ | ✅ | ❌ | ❌ | PR 51 2007a42. Not in live. Judges ACCEPT. |
| Module registry lows (ADM-8b) | ✅ W | ✅ | ✅ | ❌ | ❌ | PR 47 2d2dcfb. Not in live. |
| Starter admin roles, field filtering (ADM-9) | ✅ W | ✅ | ✅ | ❌ | ❌ | PR 45 e7813a9. No migration. content_editor held until the content module. Not in live. |
| Coach errors in Arabic (ADM-13b) | ✅ W | ✅ | ✅ | ❌ | ❌ | PR 41 54d6665. Not in live. |
| Learner home contrast fix (FE-a11y) | ✅ W | ✅ | ❌ | ❌ | ❌ | PR 42, branch `fix-learner-home-contrast` eb1cd90. Chat-3 says merged or merging, but it is not on main 54d6665. Re-check after the next fetch. |
| KPI follow-ups, small counts hidden (ADM-10b) | ✅ W | ✅ | ❌ | ❌ | ❌ | PR 43, branch `fix-kpi-followups` 3c53d9c. Adds migration 006 (index on orders, needs a quiet time). Not on main 54d6665. |
| KPI review nits (ADM-10c) | ✅ W | ✅ | ❌ | ❌ | ❌ | Branch `fix-kpi-overview-small-counts` 6bc4dc0. Waits for PR 43. |
| Event catalog and metric dictionary (ADM-11) | ✅ W | ✅ | ❌ | ❌ | ❌ | PR 46, branch `feat-event-catalog` 19949cf. Adds migration 007. Open. |
| Learning-quality report (ADM-12) | ✅ W | ✅ | ❌ | ❌ | ❌ | PR 50, branch `feat-learning-quality` e556ae2. Open. |
| Price book as data and plan admin (ADM-14, FEA-21) | ✅ W | ✅ | ❌ | ❌ | ❌ | PR 49, branch `feat-price-book` 63167f9. Adds migration 008. Touches prices (money). Open, being prepared by the english Lead. |
| i18n helper and Ltr wrapper (SHC-3) | ✅ W | ✅ | ❌ | ❌ | ❌ | Branch `feat-i18n-helper` 1a830cc. No PR found. |
| CEFR-style certificate and verify page (FEA-15) | ✅ W | ❓ | ❌ | ❌ | ❌ | Branch `feat-cefr-certificate` 7e6e763. Stopped by the owner order of 2026-12-04. Not reviewed, no PR. Adds migration 016. Complete is unclear. |
| Lows queued after judges (ADM-9b, FEA-5c/10c/11b/12c/13b/14b, SEC-hotfix-c) | ✅ W | ❌ | ❌ | ❌ | ❌ | Final-phase order: not built. Local only: `fix-word-entries-lows` has an uncommitted edit. See REMAINING.md. |
| Lesson editor (ADM-21), help centre (FEA-16), aligned reading (FEA-17) | ✅ W | ❌ | ❌ | ❌ | ❌ | Queued or not started; owner stopped new development. |
| Motion system, state animations, Back-button fix, honest copy, learner a11y settings, onboarding tour, coach avatar, modes menu (FE-6, 11, 2, 16, 13, 14, 15, 18) | ✅ W | ❌ | ❌ | ❌ | ❌ | Queued in PRS.md (rows 8-15). Back e2e exists and passed (24 checks) in the baseline; the FE-2 fix itself is not built. |
| Brand colours by role, type scale, backgrounds (FE-7, 8, 9), teal contrast (FE-a11y2) | ✅ W | ❌ | ❌ | ❌ | ❌ | Queued (rows 16-18, 77). |
| Format-only commit (FE-1), tool study (FEA-19), competitor study (FEA-20), server p95, Semgrep and Lighthouse gate (TST-5, TST-6) | ✅ W | ❌ | ❌ | ❌ | ❌ | Queued. |
| AI director, group-room observer, AI drafts, gap report, pronunciation scoring, grammar correction, eval harness (AI-3, 5, 8, 9, 6, 7, 16) | ✅ W | ❌ | ❌ | ❌ | ❌ | Queued; AI-16 pass line is an owner value. |
| Live payments, Paymob (O19-10.4, FEA-23) | ✅ W | ❌ | ❌ | ❌ | ❌ | Blocked by owner: payment provider. PAYMENTS_ENABLED stays off. |
| Account recovery mail (SEC-11), staging and deploy key (SEC-12), branch protection (SEC-13) | ✅ W | ❌ | ❌ | ❌ | ❌ | Blocked by owner: mail service, server access, GitHub setting. |
| Monitoring channels, SSO, prices and coupons, admin AI agents, provider spend ceiling, paid voice, free tier and more languages (SEC-14, 15, ADM-15, 22, AI-2, 15, FEA-25/28/32) | ✅ W | ❌ | ❌ | ❌ | ❌ | Blocked by owner: decision, budget or numbers. |
| Rows rejected in the matrix (ADM-24/25/27, SHC-9/12/13, FE-19/20/21, FEA-26/27/30/31, AI-12/13/18, SEC-17/18, TST-12/13) | ✅ W | ❌ | ❌ | ❌ | ❌ | Rejected with reasons in the matrix. No build planned. |

## Branches (remote, not merged into origin/main 54d6665)

| Branch | Last commit | State | Notes |
|---|---|---|---|
| `origin/english/feat-cefr-certificate` | 7e6e763, 2026-12-04 16:08, FEA-15 CEFR-style level certificate with a public check page | unfinished | Row 56. Stopped. Not reviewed, no PR. Migration 016. |
| `origin/closeout/2026-12-05` | d51b2e6, docs: english closeout checklist, remaining work, verify commands (pass 1) | complete, docs only | Added in pass 2. Pass 1 branch, one commit on main 54d6665, not merged. Pass 2 branch `closeout/2026-12-05-pass2` builds on it. |
| `origin/english/feat-event-catalog` | 19949cf, 2026-12-03 17:23, ADM-11 review: one environment rule for the bar and traffic; consent event for both choices | complete (open PR 46) | Reviewer APPROVE. Migration 007. Base may be old; main must be merged in. |
| `origin/english/feat-i18n-helper` | 1a830cc, 2026-12-04 00:14, SHC-3: i18n helper (t, Arabic plurals, Latin-digit formatting, Cairo time) and Ltr component | complete, no PR | 1488 tests passed at build time. Main not merged in. |
| `origin/english/feat-learning-quality` | e556ae2, 2026-12-03 19:06, ADM-12 nits: review words grouped by lower(word); texts state the real 15-day drop-off rule | complete (open PR 50) | Reviewer APPROVE. |
| `origin/english/feat-price-book` | 63167f9, 2026-12-03 19:00, Price book: price scan over all client sources, focus on the confirm button | complete (open PR 49, money) | Reviewer APPROVE. Migration 008. Needs 3 judges and tester. |
| `origin/english/fix-kpi-followups` | 3c53d9c, 2026-12-04 22:41, Merge origin/main into english/fix-kpi-followups | complete (PR 43) | Judges ACCEPT on 3c53d9c. Migration 006. |
| `origin/english/fix-kpi-overview-small-counts` | 6bc4dc0, 2026-12-03 16:31, Docs: overview cards are current totals, not per-day counts | complete, waits for PR 43 | ADM-10c. |
| `origin/english/fix-learner-home-contrast` | eb1cd90, 2026-12-04 23:13, Merge origin/main into english/fix-learner-home-contrast | complete (PR 42) | Reviewer APPROVE. |
| `origin/english/fix-service-worker-safety` | 14082e0, 2026-11-27 02:49, fix: keep offline files on sign-out, strict sw build stamp... (U-5 review r1) | superseded | PR 4 closed; replaced by PR 8 (branch `fix-service-worker-safety-r2`, merged c021c42). |
| `origin/english/test-ci-red-proof` | da22c12, 2026-11-27 01:37, test: deliberately failing assertion (CI red proof, do not merge) | duplicate / do not merge | PR 2 closed. Proof only. |

Unmerged remote branches: 11 (10 product branches plus the pass 1 closeout docs branch).

Row counts (67 rows): 6 deployed and verified live ✅, 37 deployed but not verified live ❓, 24 not deployed or not built ❌.

## Pass 2 (2026-12-05): 67 feature rows and 11 branches checked, 5 fixed

Checked from scratch against origin/main `54d6665` (unchanged since pass 1) and live `c378982`.

- Every merge sha cited in the table is on the first-parent history of live `c378982`, except the six PRs marked not deployed. Spot checks: 759e44c (PR 35) is an ancestor of live (exit 0), 5d90e42 (PR 36) is not (exit 1), live is an ancestor of main (exit 0). The six rows marked not deployed (36, 30, 51, 47, 45, 41) are exactly the six merges in `c378982..origin/main`.
- Migrations 006, 007, 008 are not on main (`server/db/migrations` has 001-005 and 009-015). PRs 42 and 43 are still not on main. PRs 46, 49, 50 are open and not merged.
- The 6 verified-live rows each cite a check by chat-3 or the owner. Kept.
- Row counts re-counted: 6 + 37 + 24 = 67. Correct.
- The 10 product branch last commits match `git branch -r --no-merged origin/main -v`.

Fixes:
1. Branches: added `origin/closeout/2026-12-05` (pass 1 docs branch). Count changed from 10 to 11.
2. Header: live evidence now names the owner's 21:41 output (ready revision, migrations 001-005 and 009-015, local checks).
3. VERIFY_COMMANDS section 1: expected branch list now includes the closeout branches.
4. VERIFY_COMMANDS section 3: added the `/verify/USL-0000-0000-0000-0000` 404 check from DEPLOY_NOW_c378982.md section 4.
5. REMAINING: added an item to merge the closeout docs. Count 38 to 39.

Spot-checked VERIFY_COMMANDS against DEPLOY_NOW_c378982.md: backup.sh path, node -v gate, flags-off grep, MFA env grep, deploy.sh with DEPLOY_REF, rollback form, REVISION file. All match.

Missing-item check: PRS.md in the status folder is a stale 2-line file, so REQUIREMENTS_MATRIX-4.md (58 queue rows) was used. No unmapped row found.
Not checked: the public URL (unknown), the live server, PR state on GitHub (no network).
