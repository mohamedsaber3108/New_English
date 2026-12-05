# english remaining work (2026-12-05)

Live: `c378982ea92cae2482d3551ba426d7b988d919ed`. Main: `54d6665`. Nothing here is built by this closeout.
Owner order of 2026-12-04: final deploy phase, no new development. "Not built" rows are queued only.

| Item | Kind | Priority | Size | What it needs |
|---|---|---|---|---|
| Redeploy main 54d6665 (PRs 36, 30, 51, 47, 45, 41) | not deployed | P1 | S | A DEPLOY_NOW sheet from the english Lead (pending). Until then: `deploy.sh` with `DEPLOY_REF` set to the main sha, backup first. See VERIFY_COMMANDS.md section 5. |
| PR 43 ADM-10b KPI follow-ups, branch `fix-kpi-followups` 3c53d9c | not merged | P1 | S | chat-3 says merged or merging; not on main 54d6665. Confirm after fetch. Adds migration 006 (index on orders): run at a quiet time. |
| PR 42 learner home contrast, branch `fix-learner-home-contrast` eb1cd90 | not merged | P1 | S | Same: confirm merge. |
| ADM-10c, branch `fix-kpi-overview-small-counts` 6bc4dc0 | not merged | P2 | S | Merge after PR 43. Open its PR. |
| PR 46 ADM-11 event catalog, branch `feat-event-catalog` 19949cf | not merged | P2 | M | Merge main in, judges, tester. Adds migration 007. |
| PR 50 ADM-12 learning-quality report, branch `feat-learning-quality` e556ae2 | not merged | P2 | S | Merge main in, judges. |
| PR 49 ADM-14 price book, branch `feat-price-book` 63167f9 | not merged | P1 | M | Money change. Needs 3 judges and a tester. Adds migration 008. Prices stay EGP 300 / 450. |
| Migrations 006, 007, 008 | not deployed | P1 | S | They are not on main. They arrive with PRs 43, 46, 49. The runner sorts by name, so they apply after 015 on a live database. 006 needs a quiet time. Check names before deploy: `ls server/db/migrations`. |
| SHC-3 i18n helper, branch `feat-i18n-helper` 1a830cc | not merged | P3 | S | No PR exists. Merge main in, open PR, Reviewer. |
| Row 56 CEFR certificate, branch `feat-cefr-certificate` 7e6e763 | not merged | P3 | M | Stopped by owner order. No PR, not reviewed. Migration 016. No "CEFR certified" wording. Flag CERTIFICATES stays off. |
| Branch `fix-service-worker-safety` 14082e0 | not merged | P3 | S | Superseded by PR 8. Owner decides to delete later. Do not delete now. |
| Branch `test-ci-red-proof` da22c12 | not merged | P3 | S | Deliberate failing test. Never merge. Owner decides to delete later. |
| Judges lows, queued: ADM-9b `fix-admin-roles-lows`, SEC-hotfix-c `fix-role-lookup-lows`, FEA-5c, FEA-10c, FEA-11b, FEA-12c | not built | P2 | M | Final-phase order: not started. Local worktree only; none are pushed. |
| FEA-13b pronunciation lab lows | not built | P1 | M | Must be done before VITE_PRONUNCIATION_LAB is turned on. Flag stays off. |
| FEA-14b word entries lows, branch `fix-word-entries-lows` | not built | P1 | M | Must be done before any learner sees word entries. One uncommitted edit in `server/content/word-entries.js`, local only. WORD_ENTRIES stays off. |
| FEA-10 session report 500-session note | not built | P1 | S | Must ship before any learner screen. Flag SESSION_REPORT stays off. |
| ADM-9 follow-up: only-owner repair step in `docs/ADMIN_OPERATIONS.md` | not built | P2 | S | Docs from judges PR 51 low 1. |
| Lesson editor (ADM-21), help centre (FEA-16), aligned reading (FEA-17) | not built | P3 | L | Owner stopped new development. |
| Frontend queue: FE-6 motion, FE-11 state animations, FE-2 Back fix, FE-16 honest copy, FE-13, FE-14, FE-15, FE-18, FE-7, FE-8, FE-9, FE-a11y2, FE-1 format | not built | P3 | L | Queued in PRS.md rows 8-18, 69, 77. FE-1 last, because it touches every open branch. |
| AI queue: AI-3, 5, 8, 9, 6, 7, 16; TST-5, TST-6; FEA-19, FEA-20 | not built | P3 | L | Queued rows 59-70. |
| Browser Back fix and a11y baseline | not built | P2 | M | Matrix FE-2, FE-3. Baseline run on a31d224: 6 of 8 e2e files passed; logo and sw-offline fixes are PR 35 (merged) and PR 36 (merged, not deployed). |
| Admin sign-in with MFA, 14 sections, CSV step-up, win-back sends nothing | not deployed | P1 | S | Built and deployed but not checked live. Owner or chat-3 runs the Admin check in `DEPLOY_NOW_c378982.md` section 4. |
| Node >=20.3, review_cards count, flags-off grep, MFA env count, audit-roles.sql re-run | not deployed | P1 | S | Sheet pre-check results were not reported. Confirm they were done, or run them. |
| Live payments (Paymob), PAYMENTS_ENABLED | blocked | P3 | L | Owner picks the payment provider. Stays off. |
| Account recovery mail (SEC-11) | blocked | P3 | M | Owner buys a mail service. |
| Staging, deploy key, sandbox accounts (SEC-12) | blocked | P3 | M | Server access from the owner. |
| Branch protection (SEC-13) | blocked | P2 | S | Owner GitHub setting. |
| Licence and law reviews (SEC-10, 16, FEA-18, AI-14, FE-22) | blocked | P3 | M | Owner or lawyer review. |
| Monitoring channels, SSO, final prices and coupons, admin AI agents, AI spend ceiling, paid voice, free tier, more languages, shared repos, content ownership | blocked | P3 | L | Owner decision or budget (PRS.md blocked rows). |
| AI-16 golden-set pass line | blocked | P3 | S | Owner sets the number. |
| Q-D1 public domain for English_Website | owner decision | P1 | S | Owner states the public URL. Needed for VERIFY_COMMANDS.md section 3. |
| Q-2 product scope and content ownership | owner decision | P2 | M | QUESTIONS.md: who is the learner, who writes content, pilot group of 30. |
| Q-3 payment provider and selling entity | owner decision | P3 | M | QUESTIONS.md. |
| Q-4, Q-5, Q-6, Q-7, Q-8, Q-10, Q-11, Q-12 | owner decision | P3 | S | Audience, SEO, design direction, monthly report, animation reference, model router, Languages product mapping, audit retention. Defaults are in QUESTIONS.md. |
| CEFR descriptors locked, WordNet synonyms held (tier C), owner approval | owner decision | P3 | S | Owner confirms the descriptors and the WordNet licence use. |
| E-9 price test plan | owner decision | P3 | S | Owner approves the test itself. |
| Previous audit file (O19-14.1, OD-35) | owner decision | P3 | S | Owner sends the english audit file. |
| Unverified facts F-1 to F-10 in QUESTIONS.md (live data size, secrets in history, real MFA authenticator, GitHub branch rules) | owner decision | P2 | M | Server access and one manual MFA test. |

| Merge closeout docs (`closeout/2026-12-05`, `closeout/2026-12-05-pass2`) | not merged | P3 | S | Docs only. Open a PR when the Lead wants these files on main. |

Counts: 39 items.

## Frozen work in flight (owner freeze)

Read from GitHub and git at the time of writing: no pull request is open, and 2 branches are not merged into main (listed below). Other branch names in the table above are merged and need no action.

- `test-ci-red-proof` (branch, no PR): a deliberately failing test that proves CI goes red. Left as is on purpose. Never merge. Owner decides later whether to delete it.
- `fix-service-worker-safety` (branch, no PR): superseded by PR 8, which is merged. Nothing is left to build. Owner decides later whether to delete it.
- `fix-word-entries-lows` (local branch only, not pushed): one uncommitted edit in the word entries content file was stopped. Left: finish the word entries review follow-ups before any learner sees word entries. Flag WORD_ENTRIES stays off.
- PR 104 lows (merged certificate work): QR code needs an accessible label (aria-label), and the re-share warning is missing. Left: one small follow-up PR for both. Flag CERTIFICATES stays off until done.
- PR 49 low (merged price book): a live status region (aria-live) is missing on the price book screen. Left: one small follow-up PR with a test.
