// ENL-ENG-01: engine registry, GET /api/admin/engines handler, and the response checked against the shared contract
// (docs/ADMIN_AI_CONTRACT.json $defs.enginesResponse) with a small hand-written checker (no schema library).
import {readFile} from 'node:fs/promises';
import {createEngineRegistry, registerCoreEngines, enginesHandler, ENGINE_TIMEOUT_MS} from '../server/engines/index.js';

let failures = 0;
const ok = (c, m) => { if (c) console.log('  PASS:', m); else { console.error('  FAIL:', m); failures++; } };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const contract = JSON.parse(await readFile(new URL('../docs/ADMIN_AI_CONTRACT.json', import.meta.url), 'utf8'));

// Tiny JSON Schema subset: type (incl. arrays of types), required, additionalProperties:false, properties, items,
// oneOf, const, pattern, $ref to #/$defs/x, format date-time. Enough for the engines shape; returns a list of errors.
function check(schema, value, path = '$') {
  if (schema.$ref) return check(contract.$defs[schema.$ref.replace('#/$defs/', '')], value, path);
  if (schema.oneOf) { const passing = schema.oneOf.filter(s => check(s, value, path).length === 0).length; return passing === 1 ? [] : [`${path}: matches ${passing} of oneOf`]; }
  const errs = [];
  const typeOf = v => v === null ? 'null' : Array.isArray(v) ? 'array' : typeof v === 'number' && Number.isInteger(v) ? 'integer' : typeof v;
  if (schema.type) { const types = [].concat(schema.type), t = typeOf(value); if (!types.includes(t) && !(t === 'integer' && types.includes('number'))) return [`${path}: type ${t}, expected ${types.join('|')}`]; }
  if ('const' in schema && value !== schema.const) errs.push(`${path}: not ${schema.const}`);
  if (schema.pattern && typeof value === 'string' && !new RegExp(schema.pattern).test(value)) errs.push(`${path}: does not match ${schema.pattern}`);
  if (schema.format === 'date-time' && typeof value === 'string' && !(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d+)?(Z|[+-]\d\d:\d\d)$/.test(value) && !Number.isNaN(Date.parse(value)))) errs.push(`${path}: not a date-time`);
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    for (const k of schema.required || []) if (!(k in value)) errs.push(`${path}.${k}: missing`);
    if (schema.additionalProperties === false) for (const k of Object.keys(value)) if (!(k in (schema.properties || {}))) errs.push(`${path}.${k}: not allowed`);
    for (const [k, s] of Object.entries(schema.properties || {})) if (k in value) errs.push(...check(s, value[k], `${path}.${k}`));
  }
  if (Array.isArray(value) && schema.items) value.forEach((v, i) => errs.push(...check(schema.items, v, `${path}[${i}]`)));
  return errs;
}
const validate = body => check({$ref: '#/$defs/enginesResponse'}, body);

// ---- the checker itself catches bad shapes ----
console.log('-- contract checker');
ok(validate({generated_at: '2026-11-28T10:00:00.000Z', engines: []}).length === 0, 'an empty valid response passes');
ok(validate({engines: []}).some(e => /generated_at: missing/.test(e)), 'a missing generated_at is caught');
ok(validate({generated_at: 'yesterday', engines: []}).some(e => /date-time/.test(e)), 'a bad date is caught');
ok(validate({generated_at: '2026-11-28T10:00:00Z', engines: [{name: 'x', description: 'd', version: '1', enabled: true, health: {last_ok_at: null, last_error: null}, extra: 1}]}).some(e => /extra: not allowed/.test(e)), 'an extra engine field is caught (additionalProperties false)');
ok(validate({generated_at: '2026-11-28T10:00:00Z', engines: [{name: 'x', description: 'd', version: 1, enabled: 'yes', health: {}}]}).length >= 4, 'wrong types and missing health fields are caught');

// ---- registry ----
console.log('-- registry');
{
  const r = createEngineRegistry();
  r.register({id: 'good', name: 'Good engine', owner: 'server/good.js', status: 'on', health: () => true});
  ok(r.get('good')?.name === 'Good engine' && r.all().length === 1, 'register + get + all');
  let threw = false; try { r.register({id: 'good', name: 'x', owner: 'y', status: 'on', health: () => true}); } catch { threw = true; }
  ok(threw, 'a duplicate id is refused');
  threw = false; try { r.register({id: 'Bad Id', name: 'x', owner: 'y', status: 'on', health: () => true}); } catch { threw = true; }
  ok(threw, 'an invalid id is refused');
  threw = false; try { r.register({id: 'nostatus', name: 'x', owner: 'y', status: 'maybe', health: () => true}); } catch { threw = true; }
  ok(threw, 'an unknown status is refused');
  threw = false; try { r.register({id: 'nohealth', name: 'x', owner: 'y', status: 'on'}); } catch { threw = true; }
  ok(threw, 'an engine without health() is refused');
  r.register({id: 'broken', name: 'Broken', owner: 'server/broken.js', status: 'on', health: () => { throw Error('boom'); }});
  r.register({id: 'slow', name: 'Slow', owner: 'server/slow.js', status: 'on', health: () => sleep(5000).then(() => true)});
  r.register({id: 'sleeping', name: 'Off engine', owner: 'server/off.js', status: 'off', health: () => { throw Error('must not run'); }});
  r.register({id: 'beta', name: 'Beta engine', owner: 'server/beta.js', status: 'preview', health: async () => ({ok: false, error: 'not ready'})});
  const t0 = Date.now(), list = await r.check(), took = Date.now() - t0, by = Object.fromEntries(list.map(e => [e.id, e]));
  ok(took < ENGINE_TIMEOUT_MS + 400, `checks run in parallel and are cut off at ${ENGINE_TIMEOUT_MS} ms (all took ${took} ms)`);
  ok(by.good.healthy === true && by.good.lastError === null && by.good.lastOkAt != null, 'a healthy engine reports ok with a last_ok time');
  ok(by.broken.healthy === false && by.broken.lastError === 'check failed', 'a throwing health check is reported as the fixed text "check failed" (degraded), not thrown');
  ok(by.slow.healthy === false && by.slow.lastError === 'timeout', 'a slow health check times out and is reported as "timeout" (degraded)');
  ok(by.sleeping.status === 'off' && by.sleeping.checkedAt === null && by.sleeping.healthy === null, 'an engine that is off is not checked');
  ok(by.beta.status === 'preview' && by.beta.lastError === 'not ready', 'a preview engine is checked and can report its own error');
  const body = await r.report(), errs = validate(body);
  ok(errs.length === 0, `report() matches the contract enginesResponse${errs.length ? ' - ' + errs.join('; ') : ''}`);
  const e = Object.fromEntries(body.engines.map(x => [x.name, x]));
  ok(e.sleeping.enabled === false && e.good.enabled === true && e.beta.description === 'Preview: Beta engine' && e.good.description === 'Good engine', 'contract mapping: enabled from status, description = name, preview prefix from the explicit status');
  ok(!JSON.stringify(body).includes('server/'), 'no source file path (owner) is sent in the response');
  ok(by.beta.status === 'preview' && by.good.status === 'on', 'preview is an explicit internal status, not parsed from text');
  ok(e.slow.health.last_ok_at === null && !Number.isNaN(Date.parse(e.good.health.last_ok_at)), 'last_ok_at is an ISO time, or null when the engine never passed');
}

// ---- handler (what GET /api/admin/engines runs after the permission check), including a timing-out engine ----
console.log('-- handler');
{
  const r = createEngineRegistry();
  r.register({id: 'hang', name: 'Hanging', owner: 'server/hang.js', status: 'on', health: () => new Promise(() => {})});
  r.register({id: 'fine', name: 'Fine', owner: 'server/fine.js', status: 'on', health: () => true});
  let code = 200, sent;
  const res = {status(c) { code = c; return this; }, json(b) { sent = b; return this; }};
  const t0 = Date.now(); await enginesHandler(r)({}, res); const took = Date.now() - t0;
  ok(code === 200 && validate(sent).length === 0, 'the handler answers 200 with a contract-valid body');
  ok(took < ENGINE_TIMEOUT_MS + 400 && sent.engines.find(x => x.name === 'hang').health.last_error === 'timeout' && sent.engines.find(x => x.name === 'fine').health.last_error === null, `a hanging engine does not block the route (${took} ms) and is reported degraded`);
}

// ---- an error message with a host and port never reaches the response; it is logged on the server ----
console.log('-- error text');
{
  const r = createEngineRegistry();
  r.register({id: 'dbish', name: 'DB-ish', owner: 'server/db.js', status: 'on', health: async () => { throw Error('connect ECONNREFUSED 10.1.2.3:5432 (user=usam_app host=db.internal)'); }});
  const lines = [], write = process.stderr.write.bind(process.stderr);
  process.stderr.write = (chunk, ...rest) => { lines.push(String(chunk)); return true; };
  let body;
  try { body = await r.report(); } finally { process.stderr.write = write; }
  const text = JSON.stringify(body);
  ok(body.engines[0].health.last_error === 'check failed' && !/10\.1\.2\.3|5432|db\.internal|ECONNREFUSED|usam_app/.test(text), 'a thrown error with host, port and user is replaced by "check failed" in the response');
  ok(lines.some(l => /engine health check failed/.test(l) && /10\.1\.2\.3:5432/.test(l) && /"engine":"dbish"/.test(l)), 'the real error is written to the server log with the engine id');
}

// ---- the real core engines, with fakes for the running services ----
console.log('-- core engines');
{
  let degraded = false, aiOn = false, payOn = false, pending = 3, aiUsageOk = true, auditQueries = 0;
  const NOW = Date.parse('2026-11-29T12:00:00Z');
  let backup = {configured: false};
  const fakeDb = {query: async sql => {
    if (/learning_activities|payment_events/.test(sql)) return {rows: []};
    if (/ai_usage/.test(sql)) { if (aiUsageOk) return {rows: []}; throw Error('relation "ai_usage" does not exist'); }
    if (/admin_approvals/.test(sql)) return {rows: [{n: String(pending)}]};
    if (/FROM audit_log WHERE event = 'audit_verified' ORDER BY seq DESC LIMIT 1/.test(sql) && !/count/i.test(sql)) { auditQueries++; return {rows: [{at: '2026-11-28T09:00:00Z', meta: {ok: false}}]}; }
    throw Error('unexpected ' + sql);
  }};
  const fakeRepo = {audit: {list: async () => { throw Error('audit engine must not use repo.audit.list (it runs a count query)'); }}};
  const r = registerCoreEngines(createEngineRegistry({now: () => NOW}), {db: async () => fakeDb, repo: fakeRepo, limiter: {status: () => ({backend: 'memory', degraded})}, hub: {status: () => ({backend: 'memory', degraded})}, aiConfigured: () => aiOn, paymentConfigured: () => payOn, readBackupStatus: async () => backup, now: () => NOW});
  ok(JSON.stringify(r.all().map(e => e.id)) === JSON.stringify(['scheduler', 'learning', 'ai', 'ratelimit', 'audit', 'rooms', 'payments', 'ai_metering', 'backup', 'approvals']), 'the 10 existing modules are registered (6 core + payments, ai_metering, backup, approvals)');
  let by = Object.fromEntries((await r.check()).map(e => [e.id, e]));
  ok(by.scheduler.healthy && by.learning.healthy && by.ratelimit.healthy && by.rooms.healthy, 'scheduler self-test, learning table, rate limiter and rooms report healthy');
  ok(by.payments.healthy && by.payments.detail === 'provider not configured (payments stubbed)', 'payments: webhook table reachable, provider not configured is reported (no provider call)');
  ok(by.ai_metering.healthy, 'AI metering: ai_usage reachable');
  ok(by.approvals.healthy && by.approvals.detail === '3 pending', 'approvals: pending count is reported');
  ok(by.backup.healthy === false && /no backup status recorded/.test(by.backup.lastError), 'backup: no status file -> degraded');
  backup = {configured: true, lastBackup: {at: '2026-11-29T02:00:00Z', result: 'ok'}, lastAttempt: {at: '2026-11-29T02:00:00Z', result: 'ok'}};
  by = Object.fromEntries((await r.check()).map(e => [e.id, e]));
  ok(by.backup.healthy === true && /last good backup 2026-11-29T02:00:00Z/.test(by.backup.detail), 'backup: a 10-hour-old good backup is healthy');
  backup = {configured: true, lastBackup: {at: '2026-11-28T09:00:00Z', result: 'ok'}, lastAttempt: {at: '2026-11-28T09:00:00Z', result: 'ok'}};
  by = Object.fromEntries((await r.check()).map(e => [e.id, e]));
  ok(by.backup.healthy === false && /27 h old \(limit 26 h\)/.test(by.backup.lastError), `backup: older than 26 h -> degraded (${by.backup.lastError})`);
  backup = {configured: true, lastBackup: {at: '2026-11-29T02:00:00Z', result: 'ok'}, lastAttempt: {at: '2026-11-29T11:00:00Z', result: 'failed'}};
  by = Object.fromEntries((await r.check()).map(e => [e.id, e]));
  ok(by.backup.healthy === false && /last backup attempt failed/.test(by.backup.lastError), 'backup: last attempt failed -> degraded even with a recent good backup');
  backup = {configured: false, problem: 'malformed'};
  by = Object.fromEntries((await r.check()).map(e => [e.id, e]));
  ok(by.backup.healthy === false && /malformed/.test(by.backup.lastError), 'backup: a malformed status file -> degraded');
  aiUsageOk = false; payOn = true; pending = 0;
  by = Object.fromEntries((await r.check()).map(e => [e.id, e]));
  ok(by.ai_metering.healthy === false && by.ai_metering.lastError === 'check failed', 'AI metering: table not reachable -> degraded with the fixed text (the DB message is not sent)');
  ok(by.payments.detail === 'provider configured' && by.approvals.detail === '0 pending', 'payments and approvals details follow the current state');
  const rep = await r.report();
  ok(rep.engines.find(e => e.name === 'approvals').description === 'Second-approver requests - 0 pending', 'the detail is shown in the contract description');
  ok(!JSON.stringify(rep).includes('server/') && !JSON.stringify(rep).includes('scripts/'), 'no source paths in the core report');
  aiUsageOk = true;
  ok(by.ai.status === 'off' && by.ai.checkedAt === null, 'AI is off (not checked) when no provider key is set');
  ok(by.audit.healthy === false && /last audit verification failed/.test(by.audit.lastError), 'audit reports the last failed chain verification');
  ok(auditQueries >= 1, 'audit reads only the newest audit_verified row (one LIMIT 1 query, no count)');
  degraded = true; aiOn = true;
  by = Object.fromEntries((await r.check()).map(e => [e.id, e]));
  ok(by.ratelimit.healthy === false && by.rooms.healthy === false && /Redis unreachable/.test(by.ratelimit.lastError), 'Redis trouble shows as degraded for the rate limiter and rooms');
  ok(by.ai.status === 'on' && by.ai.healthy === true, 'AI is on and healthy once configured (no provider call is made)');
  ok(validate(await r.report()).length === 0, 'the core report matches the contract');
}

if (failures) { console.error(`\nEngine tests FAILED (${failures}).`); process.exit(1); }
// Admin engines card checks (follow-up to #22/#23). Run from here so package.json stays unchanged; it exits 1 on failure.
console.log('-- admin engines card');
await import('./admin-engines-ui.test.mjs');
console.log('\nEngine tests passed.');
process.exit(0);
