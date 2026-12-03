# Free plans register and stack-swap estimate (ADM-26)

Doc only. No code was changed and nothing was looked up on the internet: every row comes from a file in this repo, named in
the last column. The repo never states a provider's price or free-tier limit, so those cells say **unconfirmed** and must be
read from the provider's own page before anyone relies on them. Env names are listed without values.

"Plan we use now" is also **unconfirmed** wherever the repo only recommends a service (for example "EC2 t3.small or larger")
and does not say what the live account runs.

**Is anything live?** docs/DEPLOYMENT.md still says: "Nothing has been deployed to a real server yet." A live server now
exists, but the repo cannot confirm which plan or size it runs, so every "plan we use now" cell below stays unconfirmed
until someone reads it from the provider's console. DEPLOYMENT.md is behind on this and should be updated.

## 1. Register

| Service or package | What it is for | Plan we use now | Free-tier limit | What happens when we pass it | Env names | Source |
|---|---|---|---|---|---|---|
| AWS EC2 (server) | Runs the Node app and Nginx | unconfirmed (docs suggest "EC2 t3.small or larger") | unconfirmed | unconfirmed. The app has no host-limit handling | `PORT`, `NODE_ENV`, `SITE_ORIGIN` | docs/DEPLOYMENT.md (prerequisites table), docs/EC2.md, scripts/deploy.sh ("EC2 or any VM") |
| PostgreSQL 16: AWS RDS (recommended) or a local Postgres | All data: accounts, orders, audit log, content | unconfirmed (docs say "RDS recommended") | unconfirmed | The app opens at most `PG_POOL_MAX` connections per instance. The repo notes that instances x pool must stay at or under the database's `max_connections`. Past that, new connections fail | `DATABASE_URL`, `PGSSL`, `PGSSL_REJECT_UNAUTHORIZED`, `PG_POOL_MAX`, `PG_CONNECT_TIMEOUT_MS` | docs/DEPLOYMENT.md, .env.example, server/db/index.js |
| PGlite (embedded PostgreSQL, npm package `@electric-sql/pglite`) | Database when `DATABASE_URL` is not set (dev, tests, staging) | Open source package, no account | none (runs in our process) | Single process only. Two instances on one directory is not supported | `PGLITE_DATA_DIR`, `CUSTOMER_DB_FILE` | .env.example, docs/DEPLOYMENT.md, package.json |
| Redis 7 (AWS ElastiCache or local) | Shared rate limits and group rooms across instances | Not used with one instance. Needed only with 2 or more instances | unconfirmed | If Redis is unreachable the limiter falls back to a per-instance memory window. The limit still applies, but N instances allow up to N times the limit until Redis returns | `REDIS_URL`, `RATE_LIMIT_PREFIX`, `RATELIMIT_CONNECT_WAIT_MS` | server/ratelimit.js (header comment), server/rooms.js, docs/DEPLOYMENT.md |
| AWS S3 (off-site backups) | Copies of database backups | unconfirmed (optional; only when `BACKUP_S3_URI` is set) | unconfirmed | unconfirmed. The upload runs `aws s3 cp` with server-side encryption. A failed backup run is recorded as `backup-failed` in the status file the admin console reads | `BACKUP_S3_URI`, `BACKUP_DIR`, `BACKUP_RETENTION_DAYS`, `BACKUP_STATUS_FILE` | scripts/backup.sh, docs/BACKUP_RESTORE.md |
| Let's Encrypt via certbot | HTTPS certificate for Nginx | Free certificate | unconfirmed (the repo states no issuance limit) | unconfirmed. Renewal runs from a certbot timer; a failed renewal ends in an expired certificate | `SITE_ORIGIN` (must be https for Paymob) | deploy/nginx.conf, docs/DEPLOYMENT.md (TLS section) |
| DNS provider | A record for the domain | unconfirmed (the repo does not name the provider) | unconfirmed | unconfirmed | `SITE_ORIGIN` | docs/DEPLOYMENT.md |
| Resend (email) | Email verification and password reset | unconfirmed | unconfirmed | If the provider answers with an error, sending throws `email_provider` and the learner gets no email. With no key set, nothing is sent. With `REQUIRE_VERIFIED_EMAIL=true` that means learners cannot verify and so cannot pay (config warns) | `RESEND_API_KEY`, `EMAIL_FROM`, `REQUIRE_VERIFIED_EMAIL` | server/operations.js (`sendEmail`), server/config.js, docs/DEPLOYMENT.md, docs/PRIVACY_RETENTION.md |
| OpenAI API, or any OpenAI-compatible endpoint (live AI coach and scenes) | Live coach and simulation replies | unconfirmed (optional; model defaults to `gpt-4o-mini`) | unconfirmed. No free tier is claimed in the repo | The adapter retries once on 429, 5xx or timeout, then fails the call. Without a key, or when an administrator switches live AI off, the app uses its built-in rule-based feedback. The app caps each learner at 150 live turns per Cairo day by default (per-plan caps are possible). The app cannot stop spend made outside it, so the repo says to set a hard spend ceiling in the provider account | `OPENAI_API_KEY`, `OPENAI_MODEL`, `OPENAI_BASE_URL`, `AI_TIMEOUT_MS`, `AI_MAX_TOKENS`, `AI_DAILY_REQUESTS_PER_USER`, `AI_DAILY_CAP_ESSENTIAL`, `AI_DAILY_CAP_PLUS`, `AI_PRICE_IN_PER_1K_MICRO`, `AI_PRICE_OUT_PER_1K_MICRO` | server/ai.js, server/aiusage.js, .env.example, docs/DEPLOYMENT.md, docs/PRIVACY_RETENTION.md |
| Paymob (card payments) | Online checkout | Off today. Checkout stays disabled until all four keys are set | unconfirmed (fees and limits are not in the repo) | With any key missing, checkout is off and orders are activated by hand. The main path is the admin console: `POST /admin/orders/:reference/activate` (Orders section; needs `orders.write`, a step-up, a reason and a verified payment reference). `npm run admin:activate` is the older command-line path. docs/DEPLOYMENT.md still names only the command and is behind on the console route. The repo says this flow has only been tested against simulated signed webhooks, never against Paymob itself | `PAYMOB_SECRET_KEY`, `PAYMOB_PUBLIC_KEY`, `PAYMOB_INTEGRATION_IDS`, `PAYMOB_HMAC_SECRET`, `SITE_ORIGIN` | server/customer.js, server/config.js, server/admin.js (route comment: "replaces scripts/activate-manual.mjs"), docs/ADMIN_OPERATIONS.md (section 4, manual payment), docs/DEPLOYMENT.md (section 9), docs/PRIVACY_RETENTION.md, README.md |
| Fonts: npm packages `@fontsource/dm-sans`, `@fontsource/ibm-plex-sans`, `@fontsource/ibm-plex-sans-arabic`, `@fontsource/manrope` | Page fonts, served from our own server | No outside service at run time (fonts are self-hosted) | none | not applicable. No request to a font service is made. A search of `client/index.html`, `client/src`, `server` and `deploy` found no Google Fonts or CDN address | none | package.json, server/index.js (comment "Fonts are self-hosted") |
| GitHub (source, pull requests) | Code hosting and review | unconfirmed | unconfirmed | unconfirmed | none | docs/DEPLOYMENT.md (deploy key), .github/ |
| GitHub Actions (CI) | check, build, test, `npm audit`, secret scan, Postgres 16 and Redis 7 suites, browser e2e on `ubuntu-24.04` | unconfirmed | unconfirmed (job timeouts in the file: 20, 10, 25 and 25 minutes) | A job that runs past its timeout fails. Whether the account runs out of free minutes is unconfirmed | none (`CHROME_PATH` and `PG_TOOLS_LOCAL` are set inside the workflow) | .github/workflows/ci.yml |
| gitleaks action (secret scan in CI) | Blocks a pull request that contains a secret | Free only for personal-account repos, per the comment in the workflow | An organisation repo needs a gitleaks licence key | The `secret-scan` job fails, so the e2e job (which needs it) does not run | `GITHUB_TOKEN` (supplied by GitHub). The licence key name for an organisation repo is not in the file: unconfirmed | .github/workflows/ci.yml |
| Docker images `postgres:16` and `redis:7` (CI service containers) | Test databases in CI | Public images | unconfirmed (the repo does not mention image-pull limits) | unconfirmed | none | .github/workflows/ci.yml |
| npm registry | `npm ci` and `npm audit --omit=dev` in CI and on deploy | Free public registry | unconfirmed | unconfirmed | none | package.json, package-lock.json, .github/workflows/ci.yml |
| NodeSource package repository (`deb.nodesource.com`) | Install-time only: server preparation runs its setup script to install Node.js 20 | Free public repository | unconfirmed | If it is unreachable or changes its script, a new server cannot be prepared with the documented steps. A running server is not affected | none | docs/DEPLOYMENT.md (section 3, server preparation) |
| CloudWatch agent / Prometheus scraper | Optional log shipping and metrics | unconfirmed (docs say "if you use AWS"; no alerting is configured) | unconfirmed | Nothing is configured, so nothing alerts | `LOG_LEVEL`, `METRICS_TOKEN` | docs/DEPLOYMENT.md (observability), server/observability.js |
| Hosted static preview (site host not named) | Demo of the site with the in-browser preview API | unconfirmed. README says the preview "is never deployed", but docs/PRICING_AND_RELEASE.md talks about a "hosted static preview". The two files disagree | unconfirmed | unconfirmed | `VITE_STATIC_PREVIEW` (build flag) | README.md, docs/PRICING_AND_RELEASE.md, client/.env.static |

Other npm packages (`express`, `react`, `react-dom`, `lucide-react`, `pg`, `redis`, `ws`, `dotenv`, `vite`, `playwright-core`,
`axe-core`, `@vitejs/plugin-react`) run inside our own process and need no account. Their licences were not checked for this
register.

### Conflicts found in the docs

- docs/EC2.md describes a single-process JSON-file store. docs/DEPLOYMENT.md and server/db/index.js use PostgreSQL (or PGlite).
  Treat DEPLOYMENT.md as current; EC2.md is older.
- README.md and docs/PRICING_AND_RELEASE.md disagree about a hosted static preview (see the last table row).

## 2. Stack-swap estimate: the three riskiest items

Why these three: each is an outside service we cannot run ourselves, each sits on a path that earns or spends money, and the
repo has no fallback for it except a manual or rule-based one. The AWS bundle (EC2, RDS, S3) is not in the top three because
`scripts/deploy.sh` runs on "EC2 or any VM" and the database is standard PostgreSQL, so a move is mostly env names and a
backup command.

Sizes: **S** = under a day, config or one function. **M** = a few days, several files and tests. **L** = a week or more, data
and flows change. These are rough estimates from reading the files, not measured.

| # | Item | Why it is risky | What a swap touches | Env names involved | Size |
|---|---|---|---|---|---|
| 1 | **Paymob** to another payment provider | Money. Checkout, signed callback, refund and reconciliation all depend on its field names. Never tested against the real provider | Server: `server/customer.js` (about 15 Paymob references: create the payment, check the signed callback, set the order state), `server/index.js` (raw-body capture for `/api/paymob/webhook` and the route), `server/config.js` (the four-key check), `server/db/repo.js` (`byPaymob`, the `paymob_order_id` column map, admin search). Database: `orders.paymob_order_id` and its index (migration 001), the provider-event table (migration 003); a new migration, and a decision on old rows. Client: `client/src/Customer.jsx`, `PortalExtras.jsx`, `Admin.jsx` (wording and result pages). Tests: `tests/money-data`, `access-enforcement`, `abuse-limits`, `config`, `privacy`, `helpers`. Docs: DEPLOYMENT.md section 9, EC2.md, PRIVACY_RETENTION.md. Outside the repo: new merchant account, callback URLs, a sandbox payment, failure, refund and duplicate-callback run | `PAYMOB_SECRET_KEY`, `PAYMOB_PUBLIC_KEY`, `PAYMOB_INTEGRATION_IDS`, `PAYMOB_HMAC_SECRET`, `SITE_ORIGIN` (the new provider needs its own names) | **L** |
| 2 | **OpenAI** to another AI provider | Spend we cannot cap from inside the app. Vendor outage turns off live coach | If the new provider is OpenAI-compatible: env only, with `OPENAI_BASE_URL`, `OPENAI_API_KEY`, `OPENAI_MODEL`, plus new `AI_PRICE_*` values. Size **S**. If it uses another request shape: rewrite the one call in `server/ai.js` (about 60 lines, one `chat` function) and the cost estimate in `server/aiusage.js`; check `server/engines/index.js` and `server/settings.js` (labels and status); update `tests/ai.test.mjs`, `tests/ai-usage.test.mjs`, `tests/settings.test.mjs`; update the processor table in docs/PRIVACY_RETENTION.md and the key list in docs/DEPLOYMENT.md. Size **M** | `OPENAI_API_KEY`, `OPENAI_MODEL`, `OPENAI_BASE_URL`, `AI_TIMEOUT_MS`, `AI_MAX_TOKENS`, `AI_PRICE_IN_PER_1K_MICRO`, `AI_PRICE_OUT_PER_1K_MICRO` | **S** if compatible, **M** if not |
| 3 | **Resend** to another email provider | Learners cannot verify email, so with `REQUIRE_VERIFIED_EMAIL=true` they cannot pay | One function: `sendEmail` in `server/operations.js` (one HTTPS call to the provider). Also `server/config.js` (the warning that checks the two env names) and `server/index.js` (the "email configured" flag). Tests that clear or set these names: `tests/helpers.mjs`, `tests/config.test.mjs`, `tests/admin-inbox.test.mjs`, `tests/admin-winback.test.mjs`. Docs: DEPLOYMENT.md, EC2.md, PRIVACY_RETENTION.md. Outside the repo: verify the sending domain (DNS records) and test delivery, expiry, reuse rejection and session invalidation (the check list in EC2.md) | `RESEND_API_KEY`, `EMAIL_FROM` (rename if the new provider needs a different key set) | **S** |

### What this estimate does not cover

- Prices, free-tier sizes and provider terms: not in the repo, so not estimated.
- The cost of data moves (Paymob order history, mail suppression lists).
- Provider-side steps that cannot be read from the repo (domain verification waiting time, merchant approval).
