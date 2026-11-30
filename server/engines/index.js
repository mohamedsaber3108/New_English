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
//   health   async () => true | {ok, detail?} | {ok: false, error} | throws. Must be cheap: no network calls to third
//            parties. `error` and `detail` are fixed texts written by the engine (they reach the admin UI).
// Every health check runs in parallel and is cut off after `timeoutMs` (500 ms). A timeout is reported as last_error
// 'timeout'; a thrown error as 'check failed', and its real message is only logged on the server (it can hold hosts,
// ports or SQL). Neither ever reaches the caller as an exception. 'off' engines are not checked.
// last_ok_at = the last time a request to GET /api/admin/engines saw the engine healthy (checks run per request).
//
// Later (not in this PR): an event bus + outbox and a job runner (pg-boss on Postgres, no Redis), per the plan.

import {newCard, review} from '../scheduler.js';
import {log} from '../observability.js';

export const CHECK_FAILED = 'check failed', CHECK_TIMEOUT = 'timeout';
export const PREVIEW_PREFIX = 'Preview: '; // the only place preview status shows in the contract output (no status field there)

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
    state.set(e.id, {lastOkAt: null, lastError: null, checkedAt: null, detail: null});
    return e;
  }

  // Runs one health check with a time limit. Never throws.
  async function checkOne(e) {
    let timer;
    const limit = new Promise(resolve => { timer = setTimeout(() => { log('warn', 'engine health check timed out', {engine: e.id, timeoutMs}); resolve({ok: false, error: CHECK_TIMEOUT}); }, timeoutMs); });
    const run = (async () => {
      try {
        const r = await e.health();
        const detail = r?.detail == null ? null : String(r.detail).slice(0, 120);
        if (r === true || r?.ok === true) return {ok: true, detail};
        return {ok: false, detail, error: String(r?.error || 'health check failed').slice(0, 200)};
      } catch (err) {
        log('error', 'engine health check failed', {engine: e.id, error: String(err?.message || err).slice(0, 500)}); // server log only
        return {ok: false, error: CHECK_FAILED};
      }
    })();
    const r = await Promise.race([run, limit]);
    clearTimeout(timer);
    const s = state.get(e.id), at = now();
    s.checkedAt = at;
    if ('detail' in r) s.detail = r.detail;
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
    return {id: e.id, name: e.name, owner: e.owner, version: String(e.version), status, healthy: status === 'off' ? null : !s.lastError && s.lastOkAt != null, lastOkAt: s.lastOkAt, lastError: s.lastError, checkedAt: s.checkedAt, detail: s.detail};
  });

  // The contract shape (additionalProperties: false, so only these fields). Our own fields map as:
  //   contract name = id; description = "<name>", prefixed PREVIEW_PREFIX when the explicit status is 'preview' and
  //   followed by " - <detail>" when the last health check returned one (e.g. "3 pending"); enabled = status !== 'off'.
  //   `owner` (a source path) stays internal and is never sent.
  async function report() {
    const items = await check();
    return {
      generated_at: new Date(now()).toISOString(),
      engines: items.map(e => ({
        name: e.id,
        description: `${e.status === 'preview' ? PREVIEW_PREFIX : ''}${e.name}${e.detail ? ' - ' + e.detail : ''}`,
        version: e.version,
        enabled: e.status !== 'off',
        health: {last_ok_at: e.lastOkAt == null ? null : new Date(e.lastOkAt).toISOString(), last_error: e.lastError},
      })),
    };
  }

  return {register, get: id => engines.get(id), all: () => [...engines.values()], check, list, report};
}

// Registers the modules that exist today. Every health check is local and cheap (no third-party network call).
//   db: () => Promise<{query}>; repo: server/db/repo.js; limiter / hub: the running rate limiter and room hub;
//   aiConfigured / paymentConfigured: () => boolean; readBackupStatus: () => the A-7 status (server/admin.js).
// The backup status is degraded when the last good backup is older than this, or the last attempt failed.
export const BACKUP_STALE_MS = 26 * 3600 * 1000;

export function registerCoreEngines(registry, {db, repo, limiter, hub, aiConfigured, paymentConfigured = () => false, readBackupStatus = async () => ({configured: false}), now = () => Date.now()}) {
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
    // Newest recorded verification result only (one indexed row, no count); does not re-verify the whole chain.
    health: async () => {
      const last = (await (await db()).query("SELECT at, meta FROM audit_log WHERE event = 'audit_verified' ORDER BY seq DESC LIMIT 1")).rows[0];
      if (!last || last.meta?.ok !== false) return true;
      return {ok: false, error: `last audit verification failed (${last.at})`};
    }});
  registry.register({id: 'rooms', name: `Group rooms over WebSocket (${hub.status().backend})`, owner: 'server/rooms.js', status: 'on',
    health: () => !hub.status().degraded || {ok: false, error: 'Redis unreachable: rooms work on this instance only'}});
  // Payments (E-6): the webhook event table is reachable; whether the provider is configured is reported, not called.
  registry.register({id: 'payments', name: 'Payments and webhook events', owner: 'server/customer.js', status: 'on',
    health: async () => { await (await db()).query('SELECT 1 FROM payment_events LIMIT 1'); return {ok: true, detail: paymentConfigured() ? 'provider configured' : 'provider not configured (payments stubbed)'}; }});
  registry.register({id: 'ai_metering', name: 'AI usage metering', owner: 'server/aiusage.js', status: 'on',
    health: async () => { await (await db()).query('SELECT 1 FROM ai_usage LIMIT 1'); return true; }});
  // Backup status file (A-7) written by scripts/backup.sh; read only.
  registry.register({id: 'backup', name: 'Backup status', owner: 'scripts/backup.sh', status: 'on',
    health: async () => {
      const s = await readBackupStatus();
      if (!s.configured) return {ok: false, error: s.problem ? `backup status file is ${s.problem}` : 'no backup status recorded yet'};
      if (s.lastAttempt?.result === 'failed') return {ok: false, error: `last backup attempt failed (${s.lastAttempt.at})`};
      if (!s.lastBackup?.at) return {ok: false, error: 'no successful backup recorded'};
      const age = now() - Date.parse(s.lastBackup.at);
      if (age > BACKUP_STALE_MS) return {ok: false, error: `last good backup is ${Math.round(age / 3600000)} h old (limit 26 h)`};
      return {ok: true, detail: `last good backup ${s.lastBackup.at}`};
    }});
  // Second-approver requests (A-1): how many wait for a decision.
  registry.register({id: 'approvals', name: 'Second-approver requests', owner: 'server/admin.js', status: 'on',
    health: async () => {
      const n = Number((await (await db()).query("SELECT count(*) AS n FROM admin_approvals WHERE status = 'pending'")).rows[0].n);
      return {ok: true, detail: `${n} pending`};
    }});
  return registry;
}

// Express handler for GET /api/admin/engines (the permission check is done by the admin router).
export const enginesHandler = registry => async (_req, res) => {
  try { res.json(await registry.report()); }
  catch { res.status(500).json({error: 'Unexpected server error.'}); }
};
