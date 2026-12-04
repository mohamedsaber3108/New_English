# AI provider adapter (SHC-6 / O19-13.5)

`server/aiadapter.js` puts one adapter in front of the AI providers. It is **off by default**.

| Setting | Default | Effect |
|---|---|---|
| `AI_ADAPTER_ENABLED` | off | `true` routes the coach and the live scene through the adapter |
| `AI_COST_PER_CALL_MICRO_OPENAI` | 0 | estimated cost of one OpenAI call, millionths of a USD (0 = no estimate) |
| `AI_DAILY_COST_CAP_MICRO` | empty | per learner per Cairo day; empty = no cost cap |
| `AI_DAILY_CAP_ESSENTIAL`, `AI_DAILY_CAP_PLUS`, `AI_DAILY_REQUESTS_PER_USER` | as today | the per-plan call cap (`server/aiusage.js`) |

With the flag off, `selectChat()` returns `server/ai.js` `chat` itself, the same function as before. Nothing about the
call changes (`tests/ai-adapter.test.mjs` checks the function identity, that `server/index.js` calls nothing else, and
that a server with the flag off passes the provider reply through unchanged; `tests/ai.test.mjs` still runs the old path).

## Providers

A provider is declared with `defineProvider()`:

| Field | Meaning |
|---|---|
| `id` | lower-case name |
| `capabilities` | some of `chat`, `json`, `speech`, `transcribe` |
| `costMicroPerCall` | estimated cost of one call (whole number, 0 allowed) |
| `timeoutMs` | the adapter gives up after this |
| `configured()` | false = skipped |
| `call({messages, temperature, feature, userId})` | returns `{text, usage}` |

There is one network provider: `openaiProvider()`, which wraps the existing `server/ai.js` client. Its own single retry,
metrics, kill switch (ADM-13) and `ai_usage` numbers stay as they are. Its timeout is two attempts of `AI_TIMEOUT_MS`
plus the 400 ms pause, so the adapter never cuts `ai.js` short. Model names stay in config (`OPENAI_MODEL`). No new
provider and no new package were added; the tests use fake providers.

## What happens on each call

1. **Task.** The route's `feature` (`coach`, `simulation`) picks a task: the capability it needs and its output schema.
   The providers that have the capability and are configured are used in the order given.
2. **Budget reservation, before every call** (the failover call makes its own). `server/aibudget.js` `reserve()`
   runs in one transaction under `pg_advisory_xact_lock(hashtext('ai-budget:' || userId))`: today's calls in `ai_usage`
   (`repo.aiUsage.dayTotal`, all routes) plus the open reservations plus this one must stay within the plan's daily cap,
   and, when `AI_DAILY_COST_CAP_MICRO` is set, today's cost plus the open reservations' expected cost plus the provider's
   cost per call must stay within it. If it fits, a reservation is written in the same transaction, so a parallel call
   sees it. A refusal does not call the provider. After the call: `settle()` when the provider answered (its real numbers
   are already in `ai_usage`, written by the usage sink before the reply), `release()` when it failed or timed out.
   Anonymous learners have no `ai_usage` row; the route's per-request limiter stays their cap, as today.
   - **Storage:** the `meta` table, key `ai-budget:<userId>`, a JSON list of open reservations; no migration. The row
     is deleted when the list empties.
   - **Crash safety:** a reservation expires at reserve time + the provider timeout + 5 s. Expired entries stop
     counting and are pruned on the next reserve, settle or release, so a crashed instance holds a slot for at most one
     timeout. Clearing reservations at start was not chosen: with several instances it would drop the open calls of the
     others.
   - Between the usage write and `settle()` a call counts twice for a moment; that errs on the safe side.
   - `settle()` and `release()` never throw out of the call: a failure is counted (`ai_adapter_total` outcome
     `settle_failed` / `release_failed`) and logged with that fixed code only; the reply or the real error still reaches
     the route, and the reservation expires on its own.
   - The budget uses only `repo.aiUsage.dayTotal` and `repo.meta.get/set/remove`, plain SQL in the one repo module both
     backends use. Its tests run on the embedded database and, in CI (`CI` and `DATABASE_URL` set), on PostgreSQL too.
3. **Call with a timeout.** The adapter passes an `AbortSignal` to the provider; at the timeout it aborts it and
   rejects at once. `server/ai.js` hands the signal to `fetch` (with its own per-attempt timeout), so the request in
   flight is cancelled, no retry starts, and a late reply is never used. Without a signal `ai.js` behaves as before.
4. **Failover** to the next provider only for a retryable error: 429, 5xx, unreachable, or timeout. At most one
   failover, so at most two providers per request. Any other error (400, rejected, not configured) stops at once.
5. **Output check** against the task schema. `simulation`: text of 1 to 700 characters that does not speak as the
   learner or the system (`User:`, `Learner:`, `System:` at the start) or say "as an AI". `coach`: 1 to 1200 characters,
   not starting with `User:` or `System:`. JSON schemas (required fields and types) are supported for later tasks.
   Invalid output does not go to a second provider.

Any refusal, error or invalid output throws an `AdapterError`. The routes already catch errors: the live scene answers
with the rule-based guided turn, and the coach answers "temporarily unavailable" (it has no rule-based reply). So the
fallback needs no new route code.

Metrics: `ai_adapter_total{feature, provider, outcome}` with outcome `ok`, `invalid`, `retryable` or `error`. No text is
logged.

## Limits

- Only OpenAI is wired. Failover needs a second provider in the list in `server/index.js`; until one is added, a retryable
  error ends in the route fallback, as today.
- A second provider would have to report its own `ai_usage` numbers (the OpenAI client does this through its usage sink).
- `speech` and `transcribe` are declared capabilities only; no route uses them yet.
