# Security review (A6), December 2026

A read-only pass over the server by an independent reviewer (code read, nothing run against production). Result: 0 critical, 0 high, 2 medium, 11 low, 6 informational. This file lists each finding, what was done, and what is left. Pack 22 holds the fixes.

## What was checked and found sound

- Learner session cookie: HttpOnly, SameSite=Lax, Secure in production, a new token at every sign-in, only the hash is stored, sessions end on logout, reset and password change.
- Administrator sessions: SameSite=Strict, own cookie path, 8-hour limit, 30-minute idle limit, MFA stage grants nothing, TOTP replay blocked, recovery codes stored hashed, MFA secrets sealed.
- Passwords: scrypt N=2^17, random salt, constant-time compare, dummy hash for unknown accounts.
- Authorization: every `/admin/*` route goes through `requireAdmin(permission)`; learner resources (friends, duels, classes, assignments, messages, certificates, sessions) are scoped to the owner or the teacher in SQL.
- CSRF: Origin check on every non-GET under `/api`, plus SameSite.
- SQL: parameterised everywhere; the only text put into queries is fixed constants. The broadcast audience builder takes field names and operators from a table.
- SSRF: LanguageTool, OpenAI and Mastercard addresses come from the environment only; the Mastercard host must end in `.mastercard.com`; redirects are refused.
- Payments: Paymob HMAC with constant-time compare and amount, currency and order re-checks; Mastercard notifications are re-read from the gateway.
- Logs and errors: no queries, cookies or bodies in logs; clients get generic 500 answers; metrics need a token.
- Page policy: scripts from this site only, no inline script.

## Findings and what happened

| # | Finding | Severity | Status |
|---|---|---|---|
| M1 | The browser sends the metrics of an activity (for example a pronunciation score), so a learner can post a perfect score and claim league, duel or challenge XP | Medium | **Accepted for now, written down.** No money is involved. Limits that already hold: 20 rewarded activities a day, 25 XP each. The real fix is to record scene and pronunciation results on the server, but those two routes are public (no learner is signed in), so it needs a signed result token. Planned, not built. |
| M2 | The password reset hashed a new password before checking the token, so a made-up token cost a full 128 MiB hash; the limit counted one IPv6 address, not the /64; nothing capped hashes in parallel | Medium | **Fixed in pack 22.** The token is checked first (a read); a client is counted by its IPv6 /64; at most `SCRYPT_CONCURRENCY` (4) hashes run together, `SCRYPT_QUEUE` (64) wait, the rest get a 503 "server busy" with `Retry-After`. Administrator sign-in and step-up go first and are never refused for a full queue. |
| L1 | One sign-in budget for learners and administrators, so a flood against a learner account could lock out an administrator | Low | **Fixed for the budget** (administrators have their own). Still true: 20 bad tries on one administrator email block that email's sign-in for 15 minutes. Left as is: it is the brute-force protection. |
| L2 | Administrator step-up asks for the password only | Low | **Fixed in pack 23.** An administrator with MFA on must give the password and an authenticator code (or an unused recovery code) for a step-up; the same code cannot be used twice; the answer does not say which one was wrong. `ADMIN_STEP_UP_CODE=off` turns the extra code off. |
| L3 | MFA disable/enable, administrator password change and learner password change have no per-session attempt counter | Low | **Not done.** They are behind 120 requests a minute per address. |
| L4 | One owner can reset another administrator's MFA with no second approver | Low | **Owner decision.** Role changes already need a second approver; the same could apply here. |
| L5 | A manual plan grant has no second approver | Low | **Owner decision.** It needs step-up and is audited. |
| L6 | The forgot-password route waited for the email only when the account exists (a timing difference); registration answers 409 for an existing email | Low | **Mostly fixed in pack 22** (the email is sent without waiting; creating the reset token still takes a few milliseconds only when the account exists). The 409 on registration stays: the learner needs to know the email is taken. |
| L7 | Async handlers without try/catch left the request hanging when the database failed | Low | **Fixed in pack 22** for the learner and operations routers (`server/asyncRoutes.js`): a failure goes to the shared error handler at once. |
| L8 | Order creation had only the per-address limit | Low | **Fixed in pack 22:** 10 orders an hour per learner (`ORDER_CREATE_LIMIT`). |
| L9 | The Mastercard return page kept a made-up `ref` in memory before checking its shape | Low | **Fixed in pack 22:** the shape is checked first. |
| L10 | The practice-room WebSocket had no Origin check and no connection limit | Low | **Fixed in pack 22:** Origin must be this site (host and port as the browser used them); 100 sockets per address (`ROOM_SOCKETS_PER_IP`). Room codes stay at 4 or more characters (a longer code needs a client change). |
| L11 | The learner data export listed raw order fields (administrator ids, gateway ids) | Low | **Fixed in pack 22:** the same fields as the Orders screen. |
| I1 | `engines.node` allows Node 20, which no longer gets security fixes | Info | **Owner:** check `node --version` on the server; Node 22 is the one to run. |
| I2 | The certificate Print button used an inline handler that the page policy blocks | Info | **Fixed in pack 22** (a one-line script served from this site). |
| I3 | `connect-src` allowed web sockets to any host | Info | **Fixed in pack 22:** this site only. |
| I4 | Without `SITE_ORIGIN`, certificate and QR links use the Host header | Info | **Left as a warning** (a fatal check could stop a deploy). Make sure `SITE_ORIGIN` is set in `/etc/usam-language.env`. |
| I5 | `/api/health` and `/api/ready` show the revision and storage kind | Info | Left: used by the deploy checks. |
| I6 | `AUDIT_HMAC_KEY` is only a warning when missing in production | Info | Left as a warning for the same reason as I4. Set it. |

## Not read in this pass (next pass)

`rooms.js`, `engine.js`, `placement.js`, `points.js`, `prices.js`, `events.js`, `settings.js`, `kpis.js`, `quality.js`, `alerts.js`, `winback.js`, `audit.js`, `aibudget.js`, `aiusage.js`, `scenarios/*`, `engines/*`, the Stage 3 pure modules (`control`, `automation`, `roleplay`, `pronounce`, `experiments`, `aidraft`, `soundlib`, `gamify`), the second half of `learning.js` and `db/repo.js`, `db/migrations`, `scripts/*`, `deploy/*`, and every client file except the payment page. The client was not searched for `dangerouslySetInnerHTML`.

## New settings (all optional)

| Setting | Default | Meaning |
|---|---|---|
| `SCRYPT_CONCURRENCY` | 4 | password hashes at the same time |
| `SCRYPT_QUEUE` | 64 | hashes waiting before a 503 |
| `ORDER_CREATE_LIMIT` | 10 | orders per learner per hour |
| `ADMIN_STEP_UP_CODE` | on | `off` stops asking administrators with MFA for the authenticator code at a step-up |
| `ROOM_SOCKETS_PER_IP` | 100 | practice-room sockets per address (a school or office behind one address shares it) |
