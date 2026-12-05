# USAM Language: Technical Report

This report describes the code on the main branch of the English learning platform (product name: USAM Language). Every number in it was counted from the repository. Features that are built but switched off are called "built, not switched on". Planned work appears only in the Roadmap.

## Executive Summary

USAM Language is a paid, Arabic-first web platform for learning English. A visitor reads Arabic marketing pages, creates an account, takes a placement test, and then studies in an English learner workspace: a guided path, an AI coach, scenario practice, a pronunciation tool, spaced-repetition review and progress tracking. Staff run the business from a separate admin console.

What was built:

- A React web application (learner workspace, marketing site, admin console, one build with a lazy-loaded admin console) and a Node.js server with 114 HTTP route registrations and one WebSocket endpoint for group rooms.
- A PostgreSQL schema of 31 tables created by 16 forward migrations, 14 of which have a tested down script.
- An admin console with 16 sections, role-based access, two-factor sign-in, a tamper-evident audit log and approval rules for sensitive actions.
- A repeatable release process: build in a fresh folder, switch a symlink, restart, wait for a health check, and switch back automatically if the check fails.
- 527 commits and 103 merged pull requests, covered by 74 automated test suites and 13 browser test files.

Honest status: the core product (accounts, learning records, review, admin console, security controls, backups, deployment) is built and in production use. Several larger features are built, tested and merged but kept switched off by flags until the owner enables them: online payments, level certificates, the pronunciation lab screen, word entries, the weekly plan, the points ledger, the new placement test and the scenario engine. Payments in particular have never been run against the real payment provider.

## System Inventory

All counts were taken from the code on the main branch at the time of writing.

| Item | Count | How counted |
|---|---|---|
| Apps | 1 web app (one build, three areas: marketing and account pages, learner workspace, admin console) plus 1 Node.js API server | One client entry point; the admin console and the pronunciation lab load lazily; one server entry point |
| Screens and pages | 36 page routes: 22 marketing, account and policy routes, 13 learner workspace pages, 1 admin entry. Inside the admin entry: 16 console sections. Plus 1 server-rendered public certificate check page | Route list in the client router and the workspace page switch; admin sections from the section list |
| API endpoints | 114 HTTP route registrations (59 admin, 25 learner account and learning, 15 operations, 15 platform and public) plus 1 WebSocket endpoint | Router calls counted per server file |
| Backend modules | 53 JavaScript files under the server folder, in 6 areas: customer, admin and audit, operations, learning engines, content and scenarios, data layer | Tracked files under the server folder |
| Data tables | 31 | Table-creation statements across the migration files |
| Migrations | 16 forward, 14 with a down script | Files in the migration and down-script folders |
| Admin permissions and roles | 16 permissions, 9 roles | The permission and role tables in the admin module |
| Integrations | 5 external services (mail, AI, payments, Redis, object storage) plus the database | Config and adapter code |
| Background jobs | 3 in-process timers: expired-session and old-event cleanup, group-room heartbeat, per-member room heartbeat | Timer calls in server code |
| Scheduled tasks | 1 system timer (daily backup). The audit-retention script is run by hand | Deploy folder |
| Automated CI checks | 4 CI jobs: check-build-test-audit, full-history secret scan, tests on PostgreSQL and Redis, browser end-to-end | CI workflow file |
| Test files | 94 script files in the tests folder, of which 74 are suites run by `npm test` and 13 are browser journeys | Tracked files and the test scripts in package.json |
| Test cases | Not counted. The suites use plain assertions, not a test framework with named cases, so a case count would be invented | n/a |
| Commits and merged pull requests | 527 and 103 | Git history and the repository host |

## Product Overview

**Problem.** Adult learners in Egypt who want to improve their English face two poor choices: classroom courses that cost thousands of pounds for a few months, or free apps that are built for English speakers and do not explain things in Arabic. Neither one tracks what a learner is weak at and shapes the next lesson around it.

**Solution.** A subscription product priced for self-study (a monthly plan and a yearly plan paid once, in Egyptian pounds) that combines a guided learning path, scenario practice for real situations, an AI coach, and a review scheduler. The marketing and account pages are Arabic-first and right-to-left. The learner workspace is in English.

**Target users.**

- Learners: adults and young professionals who study English alone and want a level estimate, a daily plan and speaking practice.
- Groups: teams that request a group package through a contact form (a custom quote handled by staff).
- Staff: an owner, administrators, finance, support and read-only roles who manage learners, orders, prices, tickets and content.

**Main user journeys.**

1. Visit and decide. A visitor opens the home page, reads the method and pricing pages, and sees the plans. A contact form captures group requests and questions. A landing introduction can be skipped and respects reduced-motion settings.
2. Sign up and verify. The visitor registers, verifies the email address (when mail delivery is configured), and signs in with a server-side session cookie.
3. Find a level. The learner takes the placement test and gets a level estimate on the six-step CEFR scale (the platform calls it a "CEFR-style" level; it is our own estimate).
4. Learn daily. The workspace opens on a "Today" screen with a Continue card. The learner follows the path, practises scenarios (airport, café, interview, pitch, hotel, client call), chats with the AI coach, writes in the writing studio, and reviews due cards.
5. Pay and activate. Checkout is built, but it is not switched on. Today a staff member activates a subscription after verifying a bank transfer or cash payment, with a reason and a unique payment reference.
6. Get support. The learner opens a support ticket and sees staff replies and status.
7. Leave cleanly. The learner can export their data and delete their account with a password check.

## Feature Catalog

Features marked "built, not switched on" are merged and tested but off in production.

### Marketing site and acquisition

| Feature | What it does | Value |
|---|---|---|
| Eight public pages: home, languages, method, pricing, groups, contact, FAQ, about | Explain the product and the plans in Arabic | Converts visitors into sign-ups and leads |
| Interactive sample lesson | Lets a visitor try a lesson with no account | Lowers the barrier to sign up |
| Monthly and yearly plan switch with computed saving | Shows the yearly saving from the price data, as whole months or an amount | Prices on screen always match the price book |
| Contact and group request form | Stores a lead with team size and preferred time; limited to five per address per hour | Captures demand without a calendar integration |
| Landing intro animation | Short animated introduction with a keyboard focus trap and a skip control | Brand feel without trapping keyboard users |
| Official logo set | Mark, navigation logo and wordmark used on every page | Consistent brand |
| Editable landing text (admin) | Staff edit headline text, publish, and restore the built-in text | Copy changes without a release |
| Cookie and consent choices | Purpose-based consent; analytics events are refused without it | Privacy by default |
| Per-page title, language and direction | Each page sets its own title, language and text direction | Accessibility and search |

### Accounts and privacy

| Feature | What it does | Value |
|---|---|---|
| Registration, sign-in, sign-out | Passwords are hashed with scrypt; sessions are server-side with a secure cookie | Safe accounts |
| Sign-in and recovery throttling | 10 attempts per address and 20 per target email per window, shared across servers when Redis is used | Blocks guessing and email bombing |
| Email verification and password reset | One-time tokens sent by a mail provider | Verified learners, account recovery |
| Profile edit, password change, session list and revoke | Learners manage their own account and devices | Control and trust |
| Data export and account deletion | Export of the learner's own data; deletion with password check and a throttle on attempts | Privacy duties |
| Consent purposes | Separate consent for analytics and other purposes, with a send gate | Lawful data use |
| PII masker | Removes personal data from text before it is stored or sent to an AI provider | Data protection |

### Learning engine

| Feature | What it does | Value |
|---|---|---|
| Learner workspace with seven areas: Today, My path, AI coach, Practice studio, Immersion world, Review, My progress | The main learner interface | One place for all study |
| Learning path with five units, from first words to advanced precision | Gives a structured route from beginner to advanced | Clear progress |
| Placement test (six questions) and level profile | Estimates an overall level and per-skill levels | Starting point |
| Spaced-repetition review (SM-2) | Schedules review cards on the server; the same code runs in browser and server | Better retention |
| Learning records and XP | The server computes XP and streaks from recorded activities, on the Cairo calendar day, with a daily cap | The browser cannot fake progress |
| Six practice activities: AI conversation, real-world simulations, pronunciation, interactive stories, writing studio, group room | Varied practice | Engagement |
| Six guided scenarios (A1 to B2) | Role-plays with a goal, key words and a surprise event | Real-life speaking practice |
| AI coach (text) | Replies from an AI provider when configured; otherwise a built-in rule-based feedback | Works with or without a provider |
| Group rooms | Text rooms over WebSocket with four people per room, flood limits and entitlement checks; shared across servers through Redis | Practice with others |
| CEFR descriptor data | Level descriptions stored as data, locked until the owner approves them | Consistent level wording |
| Learner model and feedback policy | Library code that tracks skills and error patterns and decides how feedback is worded | Foundation for adaptive learning |
| Curriculum tables | Units, lessons and exercises stored in the database | Foundation for content in data (no editor yet) |
| Language registry and pack spec | A list of languages with an English pack; German, French, Spanish and Arabic are interest registrations only | Path to more languages |
| Source and licence registry | Lists the sources and licences of content and algorithms and shows credits | Legal clarity |
| FSRS scheduler (built, not switched on) | A newer review scheduler beside SM-2 | Better review timing when enabled |
| New placement test, version 2 (built, not switched on) | Four-skill adaptive placement | Better level estimate |
| Next activity and weekly plan (built, not switched on) | Suggests what to study next | Guided study |
| Session report (built, not switched on) | Summarises a study session | Feedback after practice |
| Points ledger (built, not switched on) | Records points earned by learners | Rewards |
| Scenario engine (built, not switched on) | Data-driven scenarios with a schema and engine | Scales scenario content |
| Pronunciation lab screen (built, not switched on) | Hear, repeat and compare, as a dedicated screen | Speaking practice |
| Word entries with source rows (built, not switched on) | Dictionary-style entries that record where each fact came from | Trustworthy vocabulary |
| CEFR-style certificate (built, not switched on) | A printable certificate with a public check page and QR code; admins can revoke and reissue | Proof of level |

### Payments and commerce

| Feature | What it does | Value |
|---|---|---|
| Price book (admin) | Prices and plans stored as data and edited in the console with step-up and audit | Change prices without a release |
| Orders and entitlements | An order creates an entitlement with an expiry; paid content is gated by it | Revenue protection |
| Access gate that fails closed | Paid content needs a valid entitlement; missing payment keys never open it | Safe default |
| Manual activation | Staff activate after verifying a bank or cash payment with a unique reference, a reason and a recent password check | Works before online payments |
| Refund record | Staff record a refund and the access is removed; the console does not move money | Clear books |
| Receipts | A receipt card for each paid order | Learner proof of payment |
| Online checkout and webhooks (built, not switched on) | Hosted checkout with signed callback checks and an event table | Ready once the provider is chosen |
| Wallet record ledger (table only) | A ledger table for credits and refunds with idempotency keys; nothing reads it yet | Foundation for later billing |
| AI usage metering and caps | Per-plan daily call caps and a cost cap, with usage stored by learner and day | Controls AI spend |

### Admin console (16 sections)

Overview, learners, learning quality, win-back, orders and subscriptions, prices and plans, support, leads, audit log, AI usage, inbox, administrators and roles, settings and flags, data export, landing text, and approvals.

| Feature | What it does | Value |
|---|---|---|
| Individual admin accounts with two-factor sign-in | Authenticator-app codes, a QR code at enrolment, eight recovery codes; required in production | Strong access control |
| Roles | Five base roles plus four starter roles (support agent, finance viewer, security auditor, AI workflow manager) | Least privilege |
| Field-level filtering | Each figure on the overview needs the permission of its own data; the server omits what the role may not read | No leaks through dashboards |
| Step-up and second approver | Sensitive actions need a fresh password and, for some, a second administrator | Fraud and error control |
| Tamper-evident audit log | A signed chain of entries with verification and a trimmed-entry archive | Accountability |
| KPI cards | Signups, active learners, paid orders and revenue; counts of 1 to 4 are hidden | Business view without privacy leaks |
| Learning-quality report | Shows where learners drop off and which review words are hardest | Content quality |
| Inbox and alert rules | Notifications that can be acknowledged or snoozed | Operations awareness |
| Quick search (command palette) | Keyboard-driven jump to any section | Speed |
| Win-back list and draft | Builds a list of lapsed learners and a message draft that needs approval; it sends nothing | Retention (sending is not built) |
| CSV export | Data export with step-up and a per-hour limit | Reporting, controlled |
| Settings and flags view | Read-only view of safety settings and the runtime switch for live AI | Transparent configuration |
| Live AI switch | Staff can turn live AI off for all learners, with reason and audit | Cost and safety control |
| Backup status | Shows the age of the last backup | Early warning |
| Engines card | Shows which internal engines are active | Visibility |
| Module registry | One list of console sections that tests keep in step with the routes | Consistent growth |

### Shared design system

A set of design tokens (colour, type, spacing, motion), a small UI kit (button, dialog, select, tabs, toast), Arabic right-to-left support, reduced-motion support, and an i18n helper with Arabic plurals and left-to-right wrappers for numbers.

### Every screen, by area

| Area | Screens |
|---|---|
| Marketing (8) | Home, languages, method, pricing, groups, contact, FAQ, about |
| Account and commerce (6) | Account (sign-in, sign-up, plans, orders, receipts, delete account), support centre, payment result, forgot password, reset password, verify email |
| Information and trust (7) | Privacy, terms, refund policy, acceptable use, accessibility statement, data and consent choices, resources library; plus the placement introduction |
| Learner workspace (13) | Today, My path, Practice studio, Immersion world (scenes), AI coach, pronunciation (and the lab, built, not switched on), writing studio, interactive stories, group room, review, My progress (with My certificate, built, not switched on), settings, How it works (engines) |
| Admin console (16 sections) | Overview, learners, learning quality, win-back, orders and subscriptions, prices and plans, support, leads, audit log, AI usage, inbox, administrators and roles, settings and flags, data export, landing text, approvals |
| Overlays | First-run onboarding, consent banner, landing intro animation, command palette (admin), dialogs and toasts, offline page |
| Server-rendered | Public certificate check page (built, not switched on) |

### User roles and what each can do

- **Visitor.** Reads public pages, tries the sample lesson, sends a contact or group request, takes the public placement questions.
- **Learner without access.** Can sign in and manage the account, but paid learning routes answer with an access error.
- **Learner with an active entitlement.** Uses the full workspace, the coach on the higher plan, and group rooms.
- **Admin roles (9).** Owner, administrator, finance, support, viewer, support agent, finance viewer, security auditor and AI workflow manager. They use 16 named permissions (for example read the overview, read or write learners, orders, support and leads, read the audit log, manage administrators, turn AI off, publish landing text, export data, change prices).

### Frontend structure

- **State.** React state hooks in the app shell, with the learner profile saved in browser storage and synced to the server after sign-in. The server is the source of truth for XP, streak and review cards. There is no external state library.
- **Routing.** Hash-based routes. After each route change, keyboard focus moves to the page heading.
- **Responsiveness.** One responsive stylesheet set with a mobile menu, light and dark themes, and a print layout for receipts and certificates.
- **Localization.** Marketing, account and admin text are Arabic with right-to-left layout; the learner workspace is English with Arabic help text where it matters. Each page sets its own language and direction. Numbers and Latin fragments are wrapped to stay left-to-right inside Arabic text. The messages file has Arabic plural rules.
- **Design system.** Token files for colour, type and motion, five UI kit components (button, dialog, select, tabs, toast), and shared admin state views (loading, empty, no permission, error, stale).
- **Offline.** A service worker caches public files only, with an offline page.

### API endpoint groups

| Group | Endpoints | What is in it |
|---|---|---|
| Admin: sign-in, two-factor, step-up | 9 | Login, second step, enrol, enable, disable, logout, session info, password change, step-up |
| Admin: dashboards and controls | 7 | Overview, KPIs, engines, backup status, AI usage, live-AI switch, settings |
| Admin: prices, quality, export, win-back, landing text | 12 | Price book (2), learning quality (1), CSV export (1), win-back (3), landing text (5) |
| Admin: inbox | 3 | List, acknowledge, snooze |
| Admin: learners | 9 | List, detail, suspend, revoke sessions, verify email, grant and revoke entitlement, placement level, points |
| Admin: certificates, orders, approvals | 8 | Revoke and reissue (2), orders list, activate, refund (3), approvals list, approve, reject (3) |
| Admin: support, leads, audit | 6 | Tickets (2), leads (2), audit list and verify (2) |
| Admin: administrators | 5 | Roles list, admin list, create, reset two-factor, change role or status |
| Learner: account | 5 | Catalog, register, login, logout, me |
| Learner: learning | 8 | Progress, activities, history, review list, review grade, weekly plan, session report, assessments |
| Learner: certificates | 3 | Issue, list, print |
| Learner: account tools | 4 | Data export, account edit, password change, profile save |
| Learner: commerce | 5 | Orders (2), payment webhook, access, delete account |
| Operations | 15 | Email verification and reset (4), preferences (2), sessions (3), support (2), receipt, landing text, events (2) |
| Platform and public | 15 | Health, readiness, metrics, leads, placement (3), certificate check (2), points, feedback, recommendation, simulation, report, coach |
| WebSocket | 1 | Group room |

### Backend modules

- **Customer:** accounts, sessions, orders, entitlements, access gate, payment webhook handler, certificates, data export.
- **Admin and audit:** roles and permissions, two-factor (TOTP), audit chain, alerts and inbox, win-back, export, landing text, settings, module registry.
- **Operations:** email flows, support, leads, events and consent, observability (logs, metrics).
- **Learning engines:** SM-2 and FSRS schedulers, learner model, feedback policy, placement (v1 and v2), next activity, session report, points, scenario engine, quality report, KPI calculations, CEFR data, language registry and English pack.
- **AI:** coach, provider adapter, budget and usage metering, PII masker.
- **Data layer:** repository, migrations, one-time import of the old single-document store, embedded and server database backends.
- **Realtime:** group rooms with Redis coordination, rate limiter with Redis support.

### Background jobs, scheduled tasks and notifications

- **In-process jobs (3).** A 15-minute cleanup of expired sessions and old analytics events, a 30-second WebSocket liveness check, and a heartbeat for each room member.
- **System timer (1).** A daily backup. Backup age is shown in the admin console.
- **Notifications.** Email for verification and password recovery (needs a mail provider). In-app admin inbox with alert rules, acknowledge and snooze. No SMS and no push notifications exist.
- **Files and media.** Learners upload no files. Brand images, fonts and an offline page ship with the build. CSV exports, receipts and certificates are generated on request and printed from the browser.

## Development Journey

The work ran in five phases. There are no dates here by design.

**Phase 1: Foundation.** The base product: React front end, Express server, relational storage with migrations, learner accounts, access enforcement that fails closed, the first admin console, rate limiting with Redis support, group rooms, structured logs and metrics, backup and restore scripts, and a load-test harness. A task ledger tracked every item.

**Phase 2: Core Product.** Learning records and XP computed on the server, SM-2 review, admin accounts with roles and an audit chain, two-factor sign-in, money-data hardening (unique transaction key, currency, payment event table), AI usage metering, and a service worker that caches public files only.

**Phase 3: Expansion.** The admin console grew into 16 sections (KPIs, inbox, win-back, export, price book, landing text, settings, command palette). The learning side gained a learner model, feedback policy, CEFR data, FSRS, placement v2, next activity, session report, points, scenarios, a pronunciation lab, word entries, a wallet record, curriculum tables, a language registry, source registry, consent purposes and a PII masker. A shared design system and UI kit landed.

**Phase 4: Hardening.** Reviews found small gaps and each was fixed in its own pull request: an unknown admin role now fails closed, a delete-account throttle, a pricing check that blocked a client-chosen plan name, contrast fixes, a focus trap on the intro, and Arabic coach error messages. Tests were added for the service worker, the route-permission table and a restore drill. Dependencies were updated and a full-history secret scan was added.

**Phase 5: Production.** Release scripts that build in a new folder and roll back automatically, a health endpoint that reports the deployed commit, deploy sheets with a backup first, a closeout checklist, and the last batch of branches merged into main. The live release was verified to run the code of the main branch at the time of the last deploy.

## Enhancements & Changes

### UX

- Learner home with a Continue card; learner home contrast fixes.
- Animated landing intro with a skip control, a focus trap and reduced-motion behaviour.
- Official logo set on all pages; the logo chip was fitted to the sidebar.
- Shared design tokens and a UI kit, used by both the learner and admin screens.
- Page language, direction and title set per page; Arabic coach error messages.
- Admin shell, grouped navigation, a quick-search palette and a landing text editor.

### Performance

- Releases serve a pre-built bundle; the service worker caches public static files only.
- A database advisory lock lets several servers start together safely.
- Added indexes for KPI queries and event traffic.
- A laptop load baseline exists (see Performance & Scalability).

### Security

- Access to paid content fails closed whatever the payment configuration is.
- Two-factor sign-in is required for admins; the server refuses to start in production without its key.
- Step-up password check, a second approver, and an audit chain that detects tampering.
- Unknown admin roles fail closed; admin overview fields are filtered by permission.
- A delete-account throttle with its own window setting.
- Unique transaction key and event table for payments; a pricing check that rejects odd plan names.
- Pinned versions of the CI actions, a full-history secret scan, and a dependency audit in CI.

### Data

- 16 migrations, each additive, 14 with a down script; the old single-document store is imported once.
- Tables for payment events, AI usage, approvals, notifications, price book, curriculum, wallet ledger, points, word entries and certificates.
- Retention rules for analytics events and audit entries; account deletion removes linked payment events.

### Integrations

- Mail provider for verification and recovery; AI provider adapter with a budget check, one failover and an output check; payment provider checkout code; Redis for shared limits and rooms.

### Operations

- Release folders with automatic rollback, a git commit shown on the health endpoint, a daily backup timer, a backup status view in the console, and restore scripts proven by a test.

## Architecture

Components:

- **Browser app** (React): marketing pages, learner workspace and admin console in one build; the admin console loads on demand. A service worker caches public files only.
- **Reverse proxy**: ends HTTPS, adds security headers, forwards web and WebSocket traffic to the app.
- **Application server** (Node.js and Express): serves the built app and the API, runs the learning, billing, admin and audit logic, and hosts the group-room WebSocket.
- **Database**: PostgreSQL in production; an embedded PostgreSQL (PGlite) for development and tests, behind the same repository layer.
- **Redis** (optional for one server, needed for several): shared rate limits and room membership.
- **External services**: mail provider, AI provider, payment provider.
- **Backup job**: a daily timer writes a checksummed dump and keeps a retention window.

```mermaid
flowchart LR
  V[Visitor or learner browser] -->|HTTPS| P[Reverse proxy]
  A[Admin browser] -->|HTTPS| P
  P -->|HTTP and WebSocket| S[Node.js app server]
  S --> D[(PostgreSQL)]
  S --> R[(Redis, optional)]
  S -->|mail| M[Mail provider]
  S -->|AI calls| AI[AI provider]
  S -.->|checkout, flag off| PAY[Payment provider]
  B[Daily backup job] --> D
  B --> F[(Backup files)]
```

The server is stateless except for the database and Redis, so more app servers can be added behind a load balancer. The server code is split by job: accounts and learning (customer), admin and audit, operations (health, leads, support, metrics), engines (a registry of internal engines), and content and scenario data.

## Technology Stack

| Technology | Why it fits |
|---|---|
| React 18 with Vite | Fast builds, small bundles, large ecosystem; lazy-loaded admin bundle |
| Node.js 20 and Express 4 | One language across client and server; simple, well-known HTTP layer |
| PostgreSQL 16 | Transactions, constraints and indexes for money and audit data |
| PGlite (embedded PostgreSQL) | Tests and development run on the same SQL as production with no install |
| Redis 7 | Shared rate limits and room state across servers |
| ws (WebSocket) | Light group-room transport |
| scrypt (Node crypto) | Memory-hard password hashing with no extra dependency |
| TOTP (RFC 6238) and AES-256-GCM | Standard two-factor codes; sealed secrets at rest |
| IBM Plex Sans Arabic, Manrope, DM Sans (self-hosted fonts) | Good Arabic and Latin type with no third-party font calls |
| lucide-react | Consistent icon set |
| Playwright core with Chrome, and axe-core | Browser journeys and automated accessibility checks |
| systemd and nginx-style reverse proxy | Standard, low-cost process and TLS handling |

The server has 13 runtime dependencies and 4 development dependencies, which keeps the supply-chain surface small.

## Infrastructure & Deployment

- **Hosting model.** One Linux virtual machine on a major cloud provider. The reverse proxy ends TLS and forwards to the app. The app runs as an unprivileged service user under systemd with no new privileges, a private temp folder and a read-only system view. The database can be local or a managed PostgreSQL service.
- **Containers.** None. The app runs directly as a Node process. This keeps the single-server setup simple.
- **CI.** The workflow defines four jobs: (1) syntax check, build, tests and dependency audit; (2) a full-history secret scan; (3) the same test suites on PostgreSQL 16 and Redis 7; (4) browser end-to-end tests in Chrome that cannot silently skip and run only after the first three pass. Actions are pinned to exact commits. The hosted CI service is disabled on the owner account, so the same checks run locally as the merge gate.
- **Deployment.** One script fetches the chosen commit, builds it in a new release folder, writes the commit hash into the release, switches a symlink, restarts the service and waits for the readiness check. If the check fails, it switches back and restarts the old release by itself. The last five releases are kept. Migrations run when the server starts, under a database lock.
- **Environments.** Production, a local development mode with an in-browser preview API, and an optional staging copy (not built here). The admin console shows an environment bar.
- **Backups.** A daily timer runs a dump script that checks the archive, records a checksum, applies retention and can copy to object storage. A restore script checks the checksum and restores in one transaction. A test restores a real dump and checks that the app and the audit chain still work.
- **Rollback.** Code: one command switches to the previous release. Schema: each migration after the first has a down script, run by hand after a backup. Migrations only add tables and columns, so older code keeps working on a newer schema.
- **Monitoring.** Structured JSON logs with request ids (no personal data, no query strings), a health endpoint and a readiness endpoint that both show the deployed commit, and a metrics endpoint protected by a token. Alerting and dashboards are not set up.

## Data Model Overview

The schema has 31 tables in these groups.

| Group | Main tables | Purpose |
|---|---|---|
| Accounts | users, sessions, security_tokens | Learners and their sign-in state |
| Commerce | orders, entitlements, payment_events, price_book, wallet_ledger | What was bought, what access it gives, how prices are set |
| Learning | learning_activities, review_cards, assessments, points_ledger | What each learner did, what is due, level results |
| Content | curriculum_units, curriculum_lessons, curriculum_exercises, content_sources, word_entries, word_entry_sources | Lessons and vocabulary, with sources |
| Credentials | certificates | Issued level certificates |
| Support and growth | support_tickets, leads, analytics_events | Tickets, enquiries and consented usage events |
| Administration | admins, admin_sessions, admin_approvals, admin_notifications | Staff accounts and sensitive-action approvals |
| Audit and meta | audit_log, audit_chain, audit_archive, ai_usage, meta | Signed audit trail, AI usage by learner and day, small settings |

Main relationships: a user has many sessions, orders, entitlements, learning activities, review cards, assessments and certificates. An order may have many payment events. Each curriculum unit has lessons, and each lesson has exercises. A word entry links to its sources. The wallet ledger and the points ledger keep only an opaque learner id with no foreign key, so history survives deletion of an account.

## Integrations & Third-party Services

| Service | Use | State |
|---|---|---|
| Mail provider | Verification and recovery email | Built; needs provider credentials |
| AI provider (OpenAI-compatible) | Live coach and scenes | Built; used only when a key is set. A provider adapter with budget check and failover is built, not switched on |
| Payment provider (Egyptian gateway) | Hosted checkout and signed callbacks | Built, not switched on. Never run against the real provider; tested with simulated signed callbacks |
| Redis | Shared rate limits and rooms | Optional with one server |
| PostgreSQL | Main data | In use |
| Object storage | Off-site backup copies | Optional setting in the backup script |
| Browser speech features | Pronunciation transcript compare | Used in the browser; no phoneme scoring |
| Open data and algorithms (FSRS, a word database) | Review scheduling and synonyms | Licence files are kept in the repository; the word database is held back until the owner confirms the licence use |

Integrations: 5 external services plus the database.

## Security & Data Protection

- **Authentication.** Learner passwords use scrypt. Sessions are server-side with HttpOnly cookies. Admin sessions use a separate cookie that is scoped to the admin API, with an absolute and an idle limit. A suspended admin or learner is cut off at once.
- **Admin two-factor.** TOTP codes verified against the standard test vectors, secrets sealed with AES-256-GCM, a two-step login, replay protection, recovery codes stored hashed, and a rule that the server will not start in production without the key and the setting.
- **Roles.** Nine admin roles. Each route has a named permission, kept in one table that tests check against the router. Nobody can change their own role, the last owner is protected, and an unknown stored role gets no access.
- **Sensitive actions.** A fresh password check, a written reason and an audit entry; some actions need a second approver.
- **Audit.** A signed chain of entries with key rotation, downgrade detection and a verify call.
- **Access to paid content.** Fails closed. Missing payment keys never open it.
- **Data handling.** Learners can export and delete their data. Deleting an account also deletes linked payment event rows. Analytics events are stored only with consent and are deleted after a retention window. A PII masker cleans text before it goes to an AI provider. Counts of 1 to 4 are hidden in admin KPIs.
- **Transport and headers.** HTTPS only with HSTS, no sniffing, strict referrer policy, a 1 MB body limit.
- **Abuse limits.** Per-address and per-account limits on sign-in, recovery, leads, exports, certificate checks and AI calls. Redis shares the limits across servers; if Redis is down the limits fall back to the local process.
- **Scanning.** A full-history secret scan blocks CI on any finding, a dependency audit runs on every build, CI actions are pinned to exact commits, and the repository keeps no real secrets. Secrets live in a service environment file outside the repository, and the config check never prints their values.
- **Known gap.** The history scan found three items, all test fixtures.

## Performance & Scalability

- **Design.** The app server is stateless apart from the database and Redis. Several instances can start at once because migrations take a database lock. Sessions live in storage, not memory. Rooms and limits use Redis when present. A test with two instances proves shared sessions, a shared room cap and cross-instance messages.
- **Measured (laptop only).** A load harness seeded 100,000 learners on PostgreSQL and measured about 2,200 reads per second and about 1,450 writes per second from one process, with p99 latency of 21 to 53 ms and no failures. Throughput did not depend on data size. These numbers come from a single laptop that also ran the load generator and the database.
- **Not measured.** Capacity on the real production server, with several instances and a managed database, has not been measured.
- **Front end.** The admin console and heavy screens load lazily. The service worker caches public static files. Each build has its own cache name and old caches are removed.
- **Limits that protect the system.** Message size limit and rate limit per room connection, API limit per address, and per-plan AI call caps.

## Quality & Engineering Practices

- **Automated tests.** 74 suites run in `npm test` (unit, API, data layer, admin, learning, privacy, money, backup and restore, accessibility contrast, and more) and 13 browser journeys run in `npm run test:e2e` (admin, learner, accessibility, offline, logo, UI kit, consent, certificate, pronunciation lab, practice simulation, back button, intro, language and motion). The tests directory holds 94 script files. Tests run on embedded PostgreSQL by default and on PostgreSQL 16 with Redis 7 in a dedicated CI job.
- **Static checks.** A syntax check across the server modules and a dependency-declaration check run before the build.
- **Code review.** Every change goes through a pull request. A reviewer reads the full diff and returns approve or changes with numbered findings.
- **The gate.** A change merges only when CI is green and a review approves. Anything that touches users, admin, money or data also needs three independent judges (security, engineering and product), who read the whole diff. Feature flags stay off and payments stay off unless the owner decides otherwise.
- **Rules for safe change.** Documented no-break rules: keep API contracts, additive migrations with a down file, new work behind a flag, and one consumer for billing.
- **Pull-request template.** Includes a definition of done.
- **Honest note.** The hosted CI service is disabled on the owner account. The same checks run locally and their results are pasted into each pull request.

## Scale of the Work

| Measure | Count |
|---|---|
| Commits on main | 527 |
| Merged pull requests | 103 |
| Tracked files | 370 |
| Server modules (JavaScript) | 53 files, 7,279 lines |
| Client source files | 60 files, 3,205 lines |
| Test and harness code | 94 files, 11,754 lines |
| SQL (migrations and down scripts) | 30 files, 686 lines |
| Scripts and deploy files | 15 files, 497 lines |
| Documentation files (excluding the blueprint) | 38 files, 3,869 lines |
| Product blueprint documents | 45 files |
| Database migrations | 16 (14 with down scripts) |
| Database tables | 31 |
| HTTP route registrations (server) | 114, of which 59 are admin routes, plus 1 WebSocket |
| Admin console sections | 16 |
| Test suites in `npm test` | 74 |
| Browser test files | 13 |

This is a substantial build. Test code is larger than the server code, which shows that behaviour was proved and not assumed. The platform has a full admin console, a signed audit trail, two-factor sign-in, a data layer with reversible migrations, tested backup and restore, shared rate limits, multi-server room coordination and a release process with automatic rollback. These are the parts that usually take a young product the longest, and they are in place before the first paying learner.

## Key Facts at a Glance

| Item | Value |
|---|---|
| Product | Paid, Arabic-first English learning platform |
| Front end | React 18 with Vite; one app with learner, marketing and a lazy-loaded admin console |
| Back end | Node.js 20 with Express 4 |
| Database | PostgreSQL 16 (embedded PostgreSQL for tests) |
| Commits | 527 |
| Merged pull requests | 103 |
| Migrations / tables | 16 / 31 |
| HTTP route registrations | 114 (59 admin) plus 1 WebSocket |
| Page routes / admin sections | 36 / 16 |
| Admin roles / permissions | 9 / 16 |
| Learner areas | 7 |
| Guided scenarios | 6 |
| Learning path units | 5 |
| Marketing pages | 8 |
| Test suites / browser files | 74 / 13 |
| Runtime / dev dependencies | 13 / 4 |
| External services | 5 (mail, AI, payments, Redis, object storage), all optional or switched off |
| Containers | 0 (runs as a systemd service) |

## Current Status

**Production for the core product; beta for the learning extras; partial for money.**

- In production use: marketing pages, accounts, learning records, review, the admin console and its security controls, manual activation, backups and the release process.
- Built, merged and not switched on: online payments, level certificates, session report, weekly plan, points, new placement test, FSRS scheduler, scenario engine, word entries, pronunciation lab screen, AI provider adapter.
- The live site runs the main-branch code that was verified after the last deploy. Certificates and payments are built but not switched on.

One honest line: the product runs and is safe to operate, but it cannot yet take online payments, and capacity on the real server is unmeasured.

## Roadmap

These are next steps and none of them is built or live.

1. **Switch on the built features, one flag at a time.** Before that, finish the review follow-ups for the pronunciation lab, word entries and session report so that each flag can be turned on safely.
2. **Online payments.** Owner chooses the provider and the selling entity; then run the sandbox test end to end and enable checkout.
3. **Account recovery mail and monitoring channels.** Choose a mail service, and set alerts for readiness failures, error rates, disk and database load.
4. **Staging environment and branch protection.** Give a rehearsal copy of the system and enforce review rules on the repository.
5. **Content tools.** Lesson editor, help centre and aligned reading.
6. **Front-end polish.** Motion system, state animations, back-button fix, honest copy, learner accessibility settings, brand colours and type scale.
7. **AI features.** Conversation director, group-room observer, drafts, gap report, pronunciation scoring, grammar correction and an evaluation harness with a pass line set by the owner.
8. **More languages.** German, French and Spanish are interest registrations until full packs exist.
9. **Legal and licence reviews** of terms, privacy text, word-database use and level descriptors.
10. **Admin follow-ups.** Narrow-role refinements and a documented repair step for a lone owner with a bad role.

## Technical Risks & Debt

- **Payments untested with the real provider.** Only simulated signed callbacks were tested. Run a sandbox test before launch.
- **Capacity unmeasured on production.** The load figures come from one laptop.
- **Single server.** One virtual machine means no automatic failover. Restoring from backup is the recovery path.
- **No alerting.** Problems are found by looking at logs and health checks.
- **Hosted CI disabled.** The merge gate relies on local runs pasted into pull requests.
- **Many features behind flags.** A large share of built code is not yet exercised by real learners, so defects may remain until each flag is switched on.
- **Forward-only migrations.** Rolling back code does not undo a schema change. Backups come first.
- **Heuristic learning engines.** Placement version 1, writing feedback and pronunciation compare are rule-based, not research-grade scoring.
- **Win-back sends nothing.** The list and draft exist, but no send path is built.
- **Branch protection not enforced on the repository.** Review rules are followed by process, not by a setting.
