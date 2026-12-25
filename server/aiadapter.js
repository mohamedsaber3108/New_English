// SHC-6 / O19-13.5: one adapter in front of the AI providers. Off by default (AI_ADAPTER_ENABLED=true turns it on);
// with the flag off, routes call server/ai.js chat() exactly as before (selectChat below returns that same function).
//
// A provider declares its capabilities, an estimated cost per call and a timeout, and implements call(). The adapter:
//   1. reserves the budget before each call (server/aibudget.js): one call against the plan's daily cap and the
//      provider's cost per call against AI_DAILY_COST_CAP_MICRO, checked and reserved in one locked transaction, so
//      parallel calls cannot all pass the cap; after the call it settles the reservation, on failure it releases it;
//   2. calls the first provider that has the task's capability, with an AbortSignal that fires at the provider's
//      timeout (the fetch in ai.js is cancelled, and a late reply is never used); on a retryable error (429, 5xx,
//      timeout) it fails over to the next one, at most once, with its own reservation; any other error stops at once;
//   3. checks the output against the task's schema.
// Any refusal, error or invalid output throws an AdapterError. The routes already catch errors and answer with the
// rule-based feedback (the guided scene) or "temporarily unavailable", so a fallback needs no new route code.
// No text is logged; metrics carry the task, provider and outcome only.
import {chat as openaiChat, aiConfigured, AiError} from './ai.js';
import {inc, log} from './observability.js';

export const CAPABILITIES = ['chat', 'json', 'speech', 'transcribe'];
export const adapterEnabled = (env = process.env) => env.AI_ADAPTER_ENABLED === 'true';

export class AdapterError extends Error { constructor(message, kind, detail = {}) { super(message); this.kind = kind; Object.assign(this, detail); } }

// ---- providers ----
export function defineProvider({id, capabilities, costMicroPerCall = 0, timeoutMs, configured = () => true, call}) {
  if (!/^[a-z][a-z0-9-]{0,30}$/.test(String(id || ''))) throw new Error('provider id must be lower-case letters, digits or -');
  if (!Array.isArray(capabilities) || !capabilities.length || !capabilities.every(c => CAPABILITIES.includes(c))) throw new Error(`provider ${id}: capabilities must be some of ${CAPABILITIES.join(', ')}`);
  if (!(Number.isInteger(costMicroPerCall) && costMicroPerCall >= 0)) throw new Error(`provider ${id}: costMicroPerCall must be a whole number >= 0`);
  if (!(Number.isInteger(timeoutMs) && timeoutMs > 0)) throw new Error(`provider ${id}: timeoutMs must be a whole number > 0`);
  if (typeof call !== 'function') throw new Error(`provider ${id}: call() is required`);
  return Object.freeze({id, capabilities: Object.freeze([...capabilities]), costMicroPerCall, timeoutMs, configured, call});
}

// The only network provider: the existing OpenAI-compatible client in server/ai.js (its own single retry, metrics and
// ai_usage numbers are unchanged). Cost per call: AI_COST_PER_CALL_MICRO_OPENAI (default 0: an estimate is never invented).
// Timeout: two attempts of AI_TIMEOUT_MS plus the 400 ms pause between them, so the adapter does not cut ai.js short.
// The adapter's signal is passed to ai.js, which hands it to fetch: a timeout cancels the request itself.
export const openaiProvider = (env = process.env) => defineProvider({
  id: 'openai', capabilities: ['chat'],
  costMicroPerCall: Math.max(0, Math.floor(Number(env.AI_COST_PER_CALL_MICRO_OPENAI) || 0)),
  timeoutMs: 2 * Math.max(1, Math.floor(Number(env.AI_TIMEOUT_MS) || 20000)) + 400,
  configured: aiConfigured,
  call: ({messages, temperature, feature, userId, signal}) => openaiChat({messages, temperature, feature, userId, signal}),
});

// ---- output schemas, one per task ----
// text: a non-empty string within the length bounds that matches none of `reject`. json: a JSON object whose `required`
// keys have the given types ('string', 'number', 'boolean', 'array').
export const TASKS = {
  simulation: {capability: 'chat', schema: {type: 'text', min: 1, max: 700, reject: [/^\s*(user|learner|system)\s*:/i, /\bas an ai\b/i]}},
  coach: {capability: 'chat', schema: {type: 'text', min: 1, max: 1200, reject: [/^\s*(user|system)\s*:/i]}},
};
export function validateOutput(schema, text) {
  if (typeof text !== 'string') return {ok: false, why: 'not text'};
  if (schema.type === 'text') {
    const t = text.trim();
    if (t.length < schema.min || t.length > schema.max) return {ok: false, why: 'length'};
    if ((schema.reject || []).some(r => r.test(t))) return {ok: false, why: 'rejected pattern'};
    return {ok: true, value: t};
  }
  if (schema.type === 'json') {
    let v; try { v = JSON.parse(text); } catch { return {ok: false, why: 'not json'}; }
    if (!v || typeof v !== 'object' || Array.isArray(v)) return {ok: false, why: 'not an object'};
    for (const [k, type] of Object.entries(schema.required || {})) {
      const good = type === 'array' ? Array.isArray(v[k]) : typeof v[k] === type;
      if (!good) return {ok: false, why: `field ${k}`};
    }
    return {ok: true, value: v};
  }
  return {ok: false, why: 'unknown schema'};
}

// ---- errors that may fail over ----
export const retryable = e => ['rate_limited', 'unavailable', 'timeout'].includes(e?.kind) || e?.status === 429 || (Number(e?.status) >= 500 && Number(e?.status) < 600) || e?.name === 'TimeoutError';

// Runs call(signal) and gives up at `ms`: the signal is aborted (the provider's fetch is cancelled) and the promise
// rejects with a timeout at once, so a reply that arrives later is never used.
export function callWithTimeout(call, ms) {
  const ac = new AbortController();
  let t;
  const timer = new Promise((_, rej) => { t = setTimeout(() => { ac.abort(new AdapterError('provider timed out', 'timeout')); rej(new AdapterError('provider timed out', 'timeout')); }, ms); });
  return Promise.race([Promise.resolve().then(() => call(ac.signal)), timer]).finally(() => clearTimeout(t));
}

// ---- the adapter ----
// budget: {reserve({userId, day, plan, costMicro, ttlMs}) -> id, settle(userId, id), release(userId, id)}
// (server/aibudget.js). day() gives the learner's Cairo day. Without a user id (an anonymous learner) nothing is
// reserved: the per-request limiter in the route stays the only cap, as today.
export function createAdapter({providers, budget, day = () => new Date().toISOString().slice(0, 10), tasks = TASKS, maxFailovers = 1}) {
  const list = providers.filter(Boolean);
  return {
    providers: list.map(p => p.id),
    // Same arguments and result as ai.js chat(): {text, usage, provider}.
    async chat({messages, temperature = 0.7, feature = 'chat', userId = null, plan = 'essential', cap = null}) {
      const task = tasks[feature];
      if (!task) throw new AdapterError(`no task "${feature}"`, 'no_task');
      const usable = list.filter(p => p.capabilities.includes(task.capability) && p.configured());
      if (!usable.length) throw new AdapterError('no configured provider for this task', 'not_configured');
      let last, tried = 0;
      for (const provider of usable.slice(0, 1 + maxFailovers)) {
        tried++;
        // every call reserves its own budget, the failover call too; a refusal throws before the provider is called
        let rid = null;
        if (userId) {
          try { rid = await budget.reserve({userId, day: day(), plan, cap, costMicro: provider.costMicroPerCall, ttlMs: provider.timeoutMs}); }
          catch (e) { if (e?.kind === 'budget') throw new AdapterError(e.message, 'budget', {cap: e.cap, costCap: e.costCap}); throw e; }
        }
        let spent = false;
        try {
          const out = await callWithTimeout(signal => provider.call({messages, temperature, feature, userId, signal}), provider.timeoutMs);
          spent = true; // the provider answered: the call counts, valid or not
          const v = validateOutput(task.schema, out?.text);
          if (!v.ok) { inc('ai_adapter_total', {feature, provider: provider.id, outcome: 'invalid'}); throw new AdapterError('provider output failed validation', 'invalid_output', {why: v.why, provider: provider.id}); }
          inc('ai_adapter_total', {feature, provider: provider.id, outcome: 'ok'});
          return {text: typeof v.value === 'string' ? v.value : JSON.stringify(v.value), value: v.value, usage: out.usage || null, provider: provider.id, failovers: tried - 1};
        } catch (e) {
          if (e instanceof AdapterError && e.kind === 'invalid_output') throw e; // invalid output: rule-based fallback, no second provider
          inc('ai_adapter_total', {feature, provider: provider.id, outcome: retryable(e) ? 'retryable' : 'error'});
          last = e;
          if (!retryable(e)) break;
        } finally {
          // never throw from here: a failed settle or release must not replace the reply or the real error. The
          // reservation then expires on its own (provider timeout + grace). Fixed code only, no ids or text.
          if (rid) { try { await (spent ? budget.settle(userId, rid) : budget.release(userId, rid)); } catch { inc('ai_adapter_total', {feature, provider: provider.id, outcome: spent ? 'settle_failed' : 'release_failed'}); log('warn', 'ai budget reservation not closed', {code: spent ? 'settle_failed' : 'release_failed'}); } }
        }
      }
      throw new AdapterError('AI providers unavailable', last instanceof AiError || last instanceof AdapterError ? last.kind : 'unavailable', {tried});
    },
  };
}

// The switch the routes use. Flag off (the default): the original ai.js chat, the same function object.
export const selectChat = ({env = process.env, chat = openaiChat, adapter}) => adapterEnabled(env) && adapter ? adapter.chat : chat;
