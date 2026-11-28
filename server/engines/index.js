// Engine registry (ENL-ENG-01). Each engine wraps a module that already exists and says whether it works.
//
//   const engines = createEngineRegistry();
//   engines.register({id, name, owner, version, status, health});
//   await engines.report()  -> the GET /api/admin/engines body (docs/ADMIN_AI_CONTRACT.json $defs.enginesResponse)
//
// Engine fields
//   id       stable name, lower case ('scheduler'); the contract's `name`
//   name     human label ('SM-2 review scheduler'); owner: the module that owns it ('server/scheduler.js')
//   version  string; status: 'on' | 'off' | 'preview', or a function returning one (e.g. AI on only when configured)
//   health   async () => true | {ok, error} | throws. Must be cheap: no network calls to third parties.
// Every health check runs in parallel and is cut off after `timeoutMs` (500 ms); a timeout or throw is reported as
// last_error (degraded) and never reaches the caller. 'off' engines are not checked.
//
// Later (not in this PR): an event bus + outbox and a job runner (pg-boss on Postgres, no Redis), per the plan.

import {newCard, review} from '../scheduler.js';

const STATUSES = ['on', 'off', 'preview'];
export const ENGINE_TIMEOUT_MS = 500;

export function createEngineRegistry({timeoutMs = ENGINE_TIMEOUT_MS, now = () => Date.now()} = {}) {
  const engines = new Map(), state = new Map();
  const statusOf = e => { const s = typeof e.status === 'function' ? e.status() : e.status; return STATUSES.includes(s) ? s : 'off'; };

  function register(e) {
    if (!e || !/^[a-z][a-z0-9_]*$/.test(e.id || '')) throw Error('engine id must be lower case letters, digits or _');
    if (engines.has(e.id)) throw Error(`engine ${e.id} is already registered`);
    if (!e.name || !e.owner || typeof e.health !== 'function') throw Error(`engine ${e.id} needs name, owner and health()`);
    if (typeof e.status !== 'function' && !STATUSES.includes(e.status)) throw Error(`engine ${e.id} status must be on, off or preview`);
    engines.set(e.id, {version: '1', ...e});
    state.set(e.id, {lastOkAt: null, lastError: null, checkedAt: null});
    return e;
  }

  // Runs one health check with a time limit. Never throws.
  async function checkOne(e) {
    let timer;
    const limit = new Promise(resolve => { timer = setTimeout(() => resolve({ok: false, error: `health check timed out after ${timeoutMs} ms`}), timeoutMs); });
    const run = (async () => {
      try {
        const r = await e.health();
        if (r === true || r?.ok === true) return {ok: true};
        return {ok: false, error: String(r?.error || 'health check failed').slice(0, 200)};
      } catch (err) { return {ok: false, error: String(err?.message || err).slice(0, 200)}; }
    })();
    const r = await Promise.race([run, limit]);
    clearTimeout(timer);
    const s = state.get(e.id), at = now();
    s.checkedAt = at;
    if (r.ok) { s.lastOkAt = at; s.lastError = null; } else s.lastError = r.error;
    return r;
  }

  // Checks every engine that is not off (in parallel), then returns the status list.
  async function check() {
    await Promise.all([...engines.values()].filter(e => statusOf(e) !== 'off').map(checkOne));
    return list();
  }

  const list = () => [...engines.values()].map(e => {
    const s = state.get(e.id), status = statusOf(e);
    return {id: e.id, name: e.name, owner: e.owner, version: String(e.version), status, healthy: status === 'off' ? null : !s.lastError && s.lastOkAt != null, lastOkAt: s.lastOkAt, lastError: s.lastError, checkedAt: s.checkedAt};
  });

  // The contract shape (additionalProperties: false, so only these fields). Our own fields map as:
  //   contract name = id; description = "<name> (<owner>)", prefixed "Preview: " for preview engines; enabled = status !== 'off'.
  async function report() {
    const items = await check();
    return {
      generated_at: new Date(now()).toISOString(),
      engines: items.map(e => ({
        name: e.id,
        description: `${e.status === 'preview' ? 'Preview: ' : ''}${e.name} (${e.owner})`,
        version: e.version,
        enabled: e.status !== 'off',
        health: {last_ok_at: e.lastOkAt == null ? null : new Date(e.lastOkAt).toISOString(), last_error: e.lastError},
      })),
    };
  }

  return {register, get: id => engines.get(id), all: () => [...engines.values()], check, list, report};
}

// Registers the modules that exist today. Every health check is local and cheap (no third-party network call).
//   db: () => Promise<{query}>; repo: server/db/repo.js; limiter / hub: the running rate limiter and room hub.
export function registerCoreEngines(registry, {db, repo, limiter, hub, aiConfigured}) {
  registry.register({id: 'scheduler', name: 'SM-2 review scheduler', owner: 'server/scheduler.js', status: 'on',
    // Pure self-test: a new card reviewed once with "good" is due in one day.
    health: () => review(newCard('check', 0), 4, 0).interval === 1 || {ok: false, error: 'SM-2 self-test gave an unexpected interval'}});
  registry.register({id: 'learning', name: 'Learning activities and XP', owner: 'server/learning.js', status: 'on',
    health: async () => { await (await db()).query('SELECT 1 FROM learning_activities LIMIT 1'); return true; }});
  registry.register({id: 'ai', name: 'AI coach adapter', owner: 'server/ai.js', status: () => aiConfigured() ? 'on' : 'off',
    health: () => aiConfigured() || {ok: false, error: 'AI provider key is not set'}}); // configuration only, no provider call
  registry.register({id: 'ratelimit', name: `Rate limiter (${limiter.status().backend})`, owner: 'server/ratelimit.js', status: 'on',
    health: () => !limiter.status().degraded || {ok: false, error: 'Redis unreachable: limits are per instance (memory) until it is back'}});
  registry.register({id: 'audit', name: 'Audit chain', owner: 'server/audit.js', status: 'on',
    // Last recorded verification result (cheap); does not re-verify the whole chain.
    health: async () => {
      const last = (await repo.audit.list(await db(), {event: 'audit_verified', pageSize: 1})).items[0];
      if (!last || last.meta?.ok !== false) return true;
      return {ok: false, error: `last audit verification failed (${last.at})`};
    }});
  registry.register({id: 'rooms', name: `Group rooms over WebSocket (${hub.status().backend})`, owner: 'server/rooms.js', status: 'on',
    health: () => !hub.status().degraded || {ok: false, error: 'Redis unreachable: rooms work on this instance only'}});
  return registry;
}

// Express handler for GET /api/admin/engines (the permission check is done by the admin router).
export const enginesHandler = registry => async (_req, res) => {
  try { res.json(await registry.report()); }
  catch { res.status(500).json({error: 'Unexpected server error.'}); }
};
