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
2. **Budget, before every call** (the failover call too). For a signed-in learner: today's calls in `ai_usage`
   (`repo.aiUsage.dayTotal`, all routes) plus this one must stay within the plan's daily cap. When
   `AI_DAILY_COST_CAP_MICRO` is set, today's estimated cost plus the provider's cost per call must stay within it. A
   refusal does not call the provider. Anonymous learners have no `ai_usage` row; the route's per-request limiter stays
   their cap, as today.
3. **Call with a timeout.**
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
