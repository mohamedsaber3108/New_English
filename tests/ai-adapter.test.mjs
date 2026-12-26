// SHC-6 / O19-13.5: the provider adapter. Unit part: provider declaration, budget reservations before each call (one
// locked transaction on a real embedded database: parallel calls, settle, release, expiry), the timeout aborting the
// call, failover only on 429/5xx/timeout and at most once, output validation per task, and the flag that keeps
// the old path. Route part: a server with the flag on falls back to the guided scene on invalid output; with the flag off
// the same reply goes through as before. Fake providers only; no network outside 127.0.0.1.
import {spawn} from 'node:child_process';
import {createServer} from 'node:http';
import {mkdtemp, rm, readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {freePort, stopServer} from './helpers.mjs';
import {chat as aiChat} from '../server/ai.js';
import {AdapterError, CAPABILITIES, TASKS, adapterEnabled, callWithTimeout, createAdapter, defineProvider, openaiProvider, retryable, selectChat, validateOutput} from '../server/aiadapter.js';
import {GRACE_MS, createBudget} from '../server/aibudget.js';
import {createDb} from '../server/db/index.js';
import * as repo from '../server/db/repo.js';

let failures = 0;
const ok = (c, m) => { if (c) console.log('  PASS:', m); else { console.error('  FAIL:', m); failures++; } };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const fails = async (p, kind) => { try { await p; return false; } catch (e) { return e instanceof AdapterError && (!kind || e.kind === kind) ? e : false; } };

// a fake provider whose behaviour each test sets: reply text, an error, or a hang
const fake = (id, {caps = ['chat'], cost = 0, timeoutMs = 200, configured = true} = {}) => {
  const p = {calls: 0, next: {text: 'A fine reply.'}};
  p.provider = defineProvider({id, capabilities: caps, costMicroPerCall: cost, timeoutMs, configured: () => configured, call: async ({signal, userId}) => {
    p.calls++;
    p.signal = signal;
    const n = p.next;
    if (n.hang) await sleep(n.hang);
    p.abortedBeforeReply = !!signal?.aborted;
    if (n.error) throw n.error;
    if (p.onSuccess) await p.onSuccess(userId); // plays the provider's usage sink (ai_usage written before the reply)
    return {text: n.text, usage: {prompt_tokens: 1, completion_tokens: 1}};
  }});
  return p;
};
const http = status => Object.assign(new Error('HTTP ' + status), {status});
// a budget that always allows, for the tests that are not about the budget
const noBudget = {reserve: async () => 'r', settle: async () => {}, release: async () => {}};
const msgs = [{role: 'user', content: 'hi'}];

console.log('-- off by default: the old path');
ok(!adapterEnabled({}) && !adapterEnabled({AI_ADAPTER_ENABLED: 'false'}) && !adapterEnabled({AI_ADAPTER_ENABLED: '1'}) && adapterEnabled({AI_ADAPTER_ENABLED: 'true'}), 'only AI_ADAPTER_ENABLED=true turns the adapter on');
const anyAdapter = createAdapter({providers: [fake('a').provider], budget: noBudget});
ok(selectChat({env: {}, chat: aiChat, adapter: anyAdapter}) === aiChat, 'flag off: the routes get server/ai.js chat itself (the same function)');
ok(selectChat({env: {AI_ADAPTER_ENABLED: 'true'}, chat: aiChat, adapter: anyAdapter}) === anyAdapter.chat, 'flag on: the routes get the adapter');
const index = await readFile(new URL('../server/index.js', import.meta.url), 'utf8');
ok(/const aiChat=selectChat\(\{chat,adapter:createAdapter\(/.test(index) && (index.match(/\bawait chat\(/g) || []).length === 0 && (index.match(/\bawait aiChat\(/g) || []).length === 2, 'server/index.js: the coach and the live scene call aiChat (selectChat), nothing calls chat() directly');

console.log('-- providers declare capabilities, cost and timeout');
ok(CAPABILITIES.join() === 'chat,json,speech,transcribe', 'known capabilities: chat, json, speech, transcribe');
const bad = [{id: 'X'}, {id: 'ok', capabilities: ['telepathy'], timeoutMs: 1, call() {}}, {id: 'ok', capabilities: ['chat'], timeoutMs: 0, call() {}}, {id: 'ok', capabilities: ['chat'], costMicroPerCall: -1, timeoutMs: 1, call() {}}, {id: 'ok', capabilities: ['chat'], timeoutMs: 1}];
ok(bad.every(d => { try { defineProvider(d); return false; } catch { return true; } }), 'a provider with a bad id, unknown capability, no timeout, negative cost or no call() is refused');
const oa = openaiProvider({AI_TIMEOUT_MS: '1000', AI_COST_PER_CALL_MICRO_OPENAI: '250'});
ok(oa.id === 'openai' && oa.capabilities.join() === 'chat' && oa.costMicroPerCall === 250 && oa.timeoutMs === 2400, 'the OpenAI provider wraps ai.js: chat only, cost from AI_COST_PER_CALL_MICRO_OPENAI, timeout two attempts plus the pause');
ok(openaiProvider({}).costMicroPerCall === 0, 'no cost setting: cost 0 (an estimate is never invented)');

console.log('-- budget: reserved before each call, in one locked transaction (embedded database; PostgreSQL in CI)');
// The same checks run on the embedded database here and, when CI and DATABASE_URL are set, on real PostgreSQL (as
// wallet.test does). Both use the one repo module (server/db/repo.js) the server uses with either backend.
// `created` collects every learner id the checks make, so the caller can remove them afterwards (see cleanUp).
const budgetChecks = async (db, tag, created) => {
  const okT = (c, m) => ok(c, `${tag}: ${m}`);
  const DAY = '2026-12-04';
  let clock = Date.parse('2026-12-04T10:00:00Z');
  const env = {AI_DAILY_CAP_ESSENTIAL: '5', AI_DAILY_CAP_PLUS: '9'};
  const budget = createBudget({db: async () => db, repo, now: () => clock, env});
  // a fresh learner each run (a CI database is reused): the old row, its usage (cascade) and its reservations go first
  const user = async id => { created.add(id); return db.tx(async q => { await q.query('DELETE FROM users WHERE id = $1', [id]); await repo.meta.remove(q, 'ai-budget:' + id); await repo.users.create(q, {id, email: id + '@example.com', name: 'Budget ' + id, password: 'x'}); }); };
  const spend = (id, n, cost = 0) => db.tx(async q => { for (let i = 0; i < n; i++) await repo.aiUsage.add(q, {userId: id, day: DAY, route: 'coach', costMicro: cost}); });
  const adapterFor = (providers, e = env) => createAdapter({providers, budget: createBudget({db: async () => db, repo, now: () => clock, env: e}), day: () => DAY});

  // the blocker: N parallel calls at the cap minus 1 -> exactly one passes
  await user('u-par'); await spend('u-par', 4);
  const slow = fake('slow', {timeoutMs: 2000}); slow.next = {hang: 150, text: 'One reply.'};
  slow.onSuccess = id => spend(id, 1); // the usage row is written only after the call, as in ai.js
  const N = 6;
  const results = await Promise.allSettled(Array.from({length: N}, () => adapterFor([slow.provider]).chat({feature: 'coach', messages: msgs, userId: 'u-par', plan: 'essential'})));
  const passed = results.filter(r => r.status === 'fulfilled').length, refused = results.filter(r => r.status === 'rejected' && r.reason?.kind === 'budget').length;
  okT(passed === 1 && refused === N - 1 && slow.calls === 1, `${N} parallel calls at 4 of 5: exactly 1 passes and ${N - 1} get the budget refusal (passed ${passed}, refused ${refused}, provider calls ${slow.calls})`);
  okT((await repo.aiUsage.dayTotal(db, {userId: 'u-par', day: DAY})).calls === 5 && (await budget.open('u-par')).length === 0, 'after it: 5 calls in ai_usage, no reservation left open (settled)');

  // settle: the reservation is removed and the real numbers (written by the usage sink) remain
  await user('u-set');
  const ok1 = fake('ok1'); ok1.onSuccess = id => spend(id, 1, 42);
  let seenOpen = -1; const peek = fake('peek'); peek.onSuccess = async id => { seenOpen = (await budget.open(id)).length; await spend(id, 1, 42); };
  await adapterFor([peek.provider]).chat({feature: 'coach', messages: msgs, userId: 'u-set'});
  const t1 = await repo.aiUsage.dayTotal(db, {userId: 'u-set', day: DAY});
  okT(seenOpen === 1 && (await budget.open('u-set')).length === 0 && t1.calls === 1 && t1.costMicroUsd === 42, 'settle: during the call one reservation is open; after it, none, and ai_usage holds the real cost (42)');
  okT((await db.query("SELECT 1 FROM meta WHERE key = 'ai-budget:u-set'")).rows.length === 0, 'an empty reservation list leaves no meta row behind');

  // release: a failed call frees its reservation and spends nothing
  await user('u-rel'); await spend('u-rel', 4);
  const down = fake('down'); down.next = {error: http(400)};
  okT(await fails(adapterFor([down.provider]).chat({feature: 'coach', messages: msgs, userId: 'u-rel'})) && (await budget.open('u-rel')).length === 0, 'release: a failed call leaves no reservation open');
  const after = fake('after');
  okT((await adapterFor([after.provider]).chat({feature: 'coach', messages: msgs, userId: 'u-rel'})).provider === 'after', 'and the released slot can be used by the next call (4 of 5 again)');
  const late = fake('late', {timeoutMs: 40}); late.next = {hang: 120, text: 'Too late.'};
  await user('u-to');
  okT(await fails(adapterFor([late.provider]).chat({feature: 'coach', messages: msgs, userId: 'u-to'}), 'timeout') && (await budget.open('u-to')).length === 0, 'release on timeout: the reservation is freed');

  // a failover call makes its own reservation
  await user('u-fo');
  let reserves = 0; const counting = createBudget({db: async () => db, repo, now: () => clock, env}); const wrapped = {...counting, reserve: a => { reserves++; return counting.reserve(a); }};
  const f1 = fake('f1'), f2 = fake('f2'); f1.next = {error: http(503)};
  await createAdapter({providers: [f1.provider, f2.provider], budget: wrapped, day: () => DAY}).chat({feature: 'coach', messages: msgs, userId: 'u-fo'});
  okT(reserves === 2 && (await counting.open('u-fo')).length === 0, 'the failover call reserves again (2 reservations, both closed)');
  await user('u-fo2'); await spend('u-fo2', 4);
  const g1 = fake('g1'), g2 = fake('g2'); g1.next = {error: http(503)};
  const fo = await adapterFor([g1.provider, g2.provider]).chat({feature: 'coach', messages: msgs, userId: 'u-fo2'});
  okT(fo.provider === 'g2', 'at 4 of 5, the failed first call is released, so the failover call fits');

  // caps per plan, and the cost cap counts open reservations
  await user('u-plan'); await spend('u-plan', 5);
  okT(await fails(adapterFor([fake('p').provider]).chat({feature: 'coach', messages: msgs, userId: 'u-plan', plan: 'essential'}), 'budget'), 'at 5 of 5 (Essential): refused before the call');
  okT((await adapterFor([fake('p').provider]).chat({feature: 'coach', messages: msgs, userId: 'u-plan', plan: 'plus'})).provider === 'p', 'Plus has its own cap (9)');
  await user('u-cost'); await spend('u-cost', 1, 400);
  const costly = fake('costly', {cost: 300, timeoutMs: 2000}); costly.next = {hang: 100, text: 'Paid reply.'};
  const costEnv = {...env, AI_DAILY_COST_CAP_MICRO: '1000'};
  const cr = await Promise.allSettled([1, 2, 3].map(() => adapterFor([costly.provider], costEnv).chat({feature: 'coach', messages: msgs, userId: 'u-cost'})));
  okT(cr.filter(r => r.status === 'fulfilled').length === 2 && cr.filter(r => r.reason?.kind === 'budget').length === 1, 'cost cap 1000, spent 400, 300 per call, 3 at once: 2 pass (400 + 300 + 300), the 3rd is refused');

  // crash safety: a reservation that was never settled expires after the timeout plus the grace time
  await user('u-crash'); await spend('u-crash', 4);
  await budget.reserve({userId: 'u-crash', day: DAY, plan: 'essential', ttlMs: 1000}); // the instance "crashes" here
  okT(await fails(adapterFor([fake('x').provider]).chat({feature: 'coach', messages: msgs, userId: 'u-crash'}), 'budget'), 'an open reservation from a crashed call still counts while it can be in flight');
  clock += 1000 + GRACE_MS + 1;
  okT((await adapterFor([fake('x').provider]).chat({feature: 'coach', messages: msgs, userId: 'u-crash'})).provider === 'x' && (await budget.open('u-crash')).length === 0, 'after its timeout plus the grace time it expires: the call fits and the stale entry is pruned');

  // the lock is the per-learner advisory lock named in the code
  const src = await readFile(new URL('../server/aibudget.js', import.meta.url), 'utf8');
  okT(/pg_advisory_xact_lock\(hashtext\(\$1\)\)/.test(src) && /'ai-budget:' \+ userId/.test(src), "reserve, settle and release run under pg_advisory_xact_lock(hashtext('ai-budget:' || userId))");

  // no learner id: nothing reserved (the route limiter stays the cap)
  const anon = fake('anon'); const never = {reserve: async () => { throw new Error('should not reserve'); }};
  okT((await createAdapter({providers: [anon.provider], budget: never}).chat({feature: 'coach', messages: msgs})).provider === 'anon', 'no learner id: no reservation');
};
{
  // Removes what the checks wrote: the learners (their ai_usage rows go with them, ON DELETE CASCADE) and their
  // ai-budget:<id> meta keys. Runs in a finally, so the shared CI database is left as it was even after a failure.
  const cleanUp = async (db, created) => {
    const ids = [...created];
    await db.tx(async q => { for (const id of ids) { await repo.meta.remove(q, 'ai-budget:' + id); await q.query('DELETE FROM users WHERE id = $1', [id]); } });
    const left = ids.length ? (await db.query(`SELECT (SELECT count(*) FROM users WHERE id = ANY($1)) AS u, (SELECT count(*) FROM ai_usage WHERE user_id = ANY($1)) AS a, (SELECT count(*) FROM meta WHERE key = ANY($2)) AS m`, [ids, ids.map(id => 'ai-budget:' + id)])).rows[0] : {u: 0, a: 0, m: 0};
    return {ids: ids.length, users: Number(left.u), usage: Number(left.a), meta: Number(left.m)};
  };
  const run = async (db, tag) => {
    const created = new Set();
    let after = null;
    try { await budgetChecks(db, tag, created); } finally { after = await cleanUp(db, created); }
    ok(after.ids >= 9 && after.users === 0 && after.usage === 0 && after.meta === 0, `${tag}: afterwards the test's ${after.ids} learners, their ai_usage rows and their ai-budget meta keys are gone (${after.users}, ${after.usage}, ${after.meta} left)`);
  };
  const mem = await createDb({databaseUrl: '', dataDir: 'memory://'});
  try { await run(mem, 'embedded'); } finally { await mem.close(); }
  const pgUrl = process.env.CI && process.env.DATABASE_URL;
  if (pgUrl) {
    const pg = await createDb({databaseUrl: pgUrl, dataDir: 'memory://'});
    ok(pg.backend === 'postgres', `CI: the second run uses PostgreSQL (backend ${pg.backend})`);
    try { await run(pg, 'postgres'); } finally { await pg.close(); }
  } else console.log('  (the budget checks also run on PostgreSQL in CI, where DATABASE_URL is set)');
}

console.log('-- the budget uses repo functions that both backends share');
{
  // server/customer.js builds one repo for either backend: the same module, plain SQL. The budget calls only these.
  const cust = await readFile(new URL('../server/customer.js', import.meta.url), 'utf8'), bsrc = await readFile(new URL('../server/aibudget.js', import.meta.url), 'utf8');
  const used = [...new Set([...bsrc.matchAll(/repo\.(\w+)\.(\w+)\(/g)].map(m => m[1] + '.' + m[2]))].sort();
  // repo imports: a binding named repo (from any file) or a module file whose name starts with "repo";
  // ./sessionreport.js is neither
  const repoImports = cust.split('\n').filter(l => /^import\b/.test(l)).map(l => ({l, p: /['"]([^'"]+)['"];?\s*$/.exec(l)?.[1]})).filter(({l, p}) => /\brepo\b/i.test(l.split(/\bfrom\b/)[0]) || (p && /(^|\/)repo[^/]*$/i.test(p))).map(({p}) => p);
  ok(repoImports.join() === './db/repo.js', `server/customer.js imports one repo module for both backends (${repoImports.join(', ')})`);
  ok(used.join() === 'aiUsage.dayTotal,meta.get,meta.remove,meta.set' && used.every(n => { const [a, b] = n.split('.'); return typeof repo[a]?.[b] === 'function'; }), `the budget uses only ${used.join(', ')}, and each exists on the repo`);
  const repoSrc = await readFile(new URL('../server/db/repo.js', import.meta.url), 'utf8');
  const metaSql = repoSrc.slice(repoSrc.indexOf('export const meta'), repoSrc.indexOf('};', repoSrc.indexOf('export const meta')));
  ok(/ON CONFLICT \(key\) DO UPDATE/.test(metaSql) && /\$2::jsonb/.test(metaSql) && /DELETE FROM meta WHERE key = \$1/.test(metaSql), 'meta get, set and remove are plain PostgreSQL (ON CONFLICT, jsonb), no PGlite-only feature');
  const db = await readFile(new URL('../server/db/index.js', import.meta.url), 'utf8');
  ok(/new pg\.Pool\(/.test(db) && /BEGIN/.test(db) && /COMMIT/.test(db), 'on PostgreSQL, tx() runs on one pooled client between BEGIN and COMMIT, so the advisory xact lock holds for the whole reservation');
}

console.log('-- settle and release never throw out of the call');
{
  const p = fake('p');
  const brokenSettle = {reserve: async () => 'r1', settle: async () => { throw new Error('db down'); }, release: async () => { throw new Error('db down'); }};
  const r = await createAdapter({providers: [p.provider], budget: brokenSettle}).chat({feature: 'coach', messages: msgs, userId: 'u-x'});
  ok(r.text === 'A fine reply.', 'a settle that throws: the reply is still returned');
  const q = fake('q'); q.next = {error: http(400)};
  const e = await fails(createAdapter({providers: [q.provider], budget: brokenSettle}).chat({feature: 'coach', messages: msgs, userId: 'u-x'}));
  ok(e && e.kind === 'unavailable' && e.tried === 1 && e.message === 'AI providers unavailable' && q.calls === 1, `a release that throws: the real error reaches the route (kind ${e?.kind}, tried ${e?.tried}), not the release error`);
  const a1 = fake('a1'), a2 = fake('a2'); a1.next = {error: http(503)};
  ok((await createAdapter({providers: [a1.provider, a2.provider], budget: brokenSettle}).chat({feature: 'coach', messages: msgs, userId: 'u-x'})).provider === 'a2', 'a release that throws does not stop the failover');
  // spy on the log line (warn goes to stderr as one JSON line): the fixed code, and nothing else of the learner
  const lines = [], write = process.stderr.write.bind(process.stderr);
  process.stderr.write = (chunk, ...rest) => { const s = String(chunk); if (s.includes('ai budget reservation not closed')) { lines.push(JSON.parse(s)); return true; } return write(chunk, ...rest); };
  try {
    await createAdapter({providers: [fake('s1').provider], budget: brokenSettle}).chat({feature: 'coach', messages: [{role: 'user', content: 'my mail a@b.co'}], userId: 'u-secret'});
    const z = fake('z'); z.next = {error: http(400)};
    await createAdapter({providers: [z.provider], budget: brokenSettle}).chat({feature: 'coach', messages: msgs, userId: 'u-secret'}).catch(() => {});
  } finally { process.stderr.write = write; }
  ok(lines.length === 2 && lines[0].code === 'settle_failed' && lines[1].code === 'release_failed' && lines.every(l => l.level === 'warn' && Object.keys(l).sort().join() === 'code,level,msg,ts'), `a failed settle or release logs one warn line with only its fixed code (${lines.map(l => l.code).join(', ')})`);
  ok(lines.every(l => !JSON.stringify(l).includes('u-secret') && !JSON.stringify(l).includes('a@b.co') && !JSON.stringify(l).includes('r1')), 'the line carries no learner id, reservation id or text');
}

console.log('-- timeout aborts the call, and a late reply is not used');
{
  const late = fake('late', {timeoutMs: 40}), next = fake('next'); late.next = {hang: 120, text: 'Late reply.'}; next.next = {text: 'On time.'};
  const r = await createAdapter({providers: [late.provider, next.provider], budget: noBudget}).chat({feature: 'coach', messages: msgs});
  await sleep(150);
  ok(r.text === 'On time.' && late.signal?.aborted === true && late.abortedBeforeReply === true, 'the slow provider gets an aborted signal at its timeout; its late reply is dropped and the next provider answers');
  let used = null; await callWithTimeout(async () => { await sleep(80); used = 'late'; return {text: 'late'}; }, 20).catch(() => {});
  ok(used === null, 'callWithTimeout rejects at the timeout, before a late reply exists');
  // ai.js passes the signal to fetch: the request in flight is cancelled
  let closed = false, got = 0;
  const slowSrv = createServer((req, res) => { got++; req.on('close', () => { if (!res.writableEnded) closed = true; }); setTimeout(() => { if (!res.destroyed) { res.writeHead(200, {'Content-Type': 'application/json'}); res.end(JSON.stringify({choices: [{message: {content: 'Too late.'}}]})); } }, 500); });
  await new Promise(r2 => slowSrv.listen(0, '127.0.0.1', r2));
  const saved = {k: process.env.OPENAI_API_KEY, b: process.env.OPENAI_BASE_URL, t: process.env.AI_TIMEOUT_MS};
  Object.assign(process.env, {OPENAI_API_KEY: 'sk-test-fake-key-not-real-000000000000', OPENAI_BASE_URL: `http://127.0.0.1:${slowSrv.address().port}/v1`, AI_TIMEOUT_MS: '5000'});
  const ac = new AbortController(); setTimeout(() => ac.abort(), 60);
  const t0 = Date.now(); let err = null, reply = null;
  try { reply = await aiChat({messages: msgs, feature: 'coach', signal: ac.signal}); } catch (e) { err = e; }
  const took = Date.now() - t0;
  await sleep(100);
  ok(reply === null && err?.kind === 'timeout' && took < 400 && got === 1, `ai.js chat with an aborted signal: rejects as a timeout in ${took} ms, does not retry (${got} request)`);
  ok(closed, 'the provider sees the request closed before it could answer (fetch was cancelled)');
  for (const [k, v] of [['OPENAI_API_KEY', saved.k], ['OPENAI_BASE_URL', saved.b], ['AI_TIMEOUT_MS', saved.t]]) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
  slowSrv.close();
}

console.log('-- failover: only 429, 5xx and timeout, at most once');
{
  const run = async (err, {hang} = {}) => { const a = fake('a', {timeoutMs: 50}), b = fake('b'); a.next = hang ? {hang, text: 'late'} : {error: err}; b.next = {text: 'From b.'}; const ad = createAdapter({providers: [a.provider, b.provider], budget: noBudget}); let r = null, e = null; try { r = await ad.chat({feature: 'coach', messages: msgs}); } catch (x) { e = x; } return {r, e, a: a.calls, b: b.calls}; };
  const r429 = await run(http(429)), r500 = await run(http(500)), r503 = await run(Object.assign(new Error('x'), {kind: 'unavailable'})), rT = await run(null, {hang: 300});
  ok(r429.r?.provider === 'b' && r429.r.failovers === 1, '429 -> the next provider answers (1 failover)');
  ok(r500.r?.provider === 'b' && r503.r?.provider === 'b', '5xx and an unreachable provider -> fail over');
  ok(rT.r?.provider === 'b', 'a provider slower than its timeout -> fail over');
  const r400 = await run(http(400)), rAuth = await run(Object.assign(new Error('x'), {kind: 'rejected'}));
  ok(r400.e && r400.b === 0 && rAuth.e && rAuth.b === 0, '400 or a rejected request -> no failover, the error goes to the route');
  const x = fake('x'), y = fake('y'), z = fake('z'); x.next = y.next = z.next = {error: http(503)};
  const e = await fails(createAdapter({providers: [x.provider, y.provider, z.provider], budget: noBudget}).chat({feature: 'coach', messages: msgs}));
  ok(e && x.calls === 1 && y.calls === 1 && z.calls === 0 && e.tried === 2, 'all down: two providers tried, never a third (cap of 1 failover)');
  ok(retryable({status: 429}) && retryable({status: 502}) && retryable({kind: 'timeout'}) && !retryable({status: 401}) && !retryable({kind: 'not_configured'}), 'retryable(): 429, 5xx, timeout yes; 401 and not configured no');
}

console.log('-- capabilities and configuration');
{
  const speechOnly = fake('s', {caps: ['speech']}), off = fake('o', {configured: false}), chatter = fake('c');
  const r = await createAdapter({providers: [speechOnly.provider, off.provider, chatter.provider], budget: noBudget}).chat({feature: 'simulation', messages: msgs});
  ok(r.provider === 'c' && speechOnly.calls === 0 && off.calls === 0, 'providers without the task capability, or not configured, are skipped');
  ok(await fails(createAdapter({providers: [off.provider], budget: noBudget}).chat({feature: 'coach', messages: msgs}), 'not_configured'), 'no configured provider -> not_configured (the route falls back)');
  ok(await fails(createAdapter({providers: [chatter.provider], budget: noBudget}).chat({feature: 'essay', messages: msgs}), 'no_task'), 'an unknown task is refused');
}

console.log('-- output validation per task');
{
  ok(Object.keys(TASKS).join() === 'simulation,coach' && Object.values(TASKS).every(t => t.capability === 'chat' && t.schema.type === 'text'), 'a schema for each task the routes use (simulation, coach)');
  const a = fake('a'), b = fake('b'); const ad = createAdapter({providers: [a.provider, b.provider], budget: noBudget});
  for (const [text, why] of [['', 'empty'], ['   ', 'blank'], ['x'.repeat(701), 'too long'], ['User: I will answer for you.', 'speaks as the learner'], ['As an AI, I cannot.', 'breaks character']]) {
    a.next = {text}; b.calls = 0;
    ok(await fails(ad.chat({feature: 'simulation', messages: msgs}), 'invalid_output') && b.calls === 0, `simulation output rejected (${why}); no second provider, the route uses the rule-based scene`);
  }
  a.next = {text: '  Welcome! What can I get you?  '};
  ok((await ad.chat({feature: 'simulation', messages: msgs})).text === 'Welcome! What can I get you?', 'valid output is returned trimmed');
  const js = {type: 'json', required: {tip: 'string', corrections: 'array'}};
  ok(validateOutput(js, '{"tip":"ok","corrections":[]}').ok && !validateOutput(js, '{"tip":1,"corrections":[]}').ok && !validateOutput(js, 'not json').ok && !validateOutput(js, '[1]').ok, 'json schemas check required field types');
}

console.log('-- routes: flag on falls back to the guided scene on invalid output; flag off is unchanged');
const reply = {text: 'User: pretend I am you.'};
const providerSrv = createServer((req, res) => { let b = ''; req.on('data', d => b += d); req.on('end', () => { res.writeHead(200, {'Content-Type': 'application/json'}); res.end(JSON.stringify({choices: [{message: {content: reply.text}}], usage: {prompt_tokens: 3, completion_tokens: 2}})); }); });
await new Promise(r => providerSrv.listen(0, '127.0.0.1', r));
const providerUrl = `http://127.0.0.1:${providerSrv.address().port}/v1`;
const dir = await mkdtemp(join(tmpdir(), 'usam-adapter-'));
const startServer = async (extra, tag) => {
  const port = await freePort(), o = `http://127.0.0.1:${port}`;
  const child = spawn(process.execPath, ['server/index.js'], {env: {...process.env, NODE_ENV: 'test', AI_CONSENT: 'off', PORT: String(port), DATABASE_URL: '', REDIS_URL: '', CUSTOMER_DB_FILE: join(dir, tag + '.json'), RATE_LIMIT_PREFIX: 'ad' + tag + Date.now(), ACCESS_ENFORCEMENT: 'open', OPENAI_API_KEY: 'sk-test-fake-key-not-real-000000000000', OPENAI_BASE_URL: providerUrl, AI_TIMEOUT_MS: '600', AI_ADAPTER_ENABLED: '', ...extra}, stdio: ['ignore', 'ignore', 'ignore', 'ipc']});
  for (let i = 0; i < 300; i++) { try { if ((await fetch(o + '/api/health')).ok) break; } catch {} await sleep(100); }
  return {o, child};
};
const sim = async o => (await fetch(o + '/api/simulation', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({scenario: {id: 'cafe'}, turns: [{role: 'coach', text: 'Hi'}], text: 'A coffee please'})})).json();
let on, offS;
try {
  on = await startServer({AI_ADAPTER_ENABLED: 'true'}, 'on');
  const s1 = await sim(on.o);
  ok(s1.mode === 'guided' && typeof s1.reply === 'string' && s1.reply !== reply.text, `flag on, invalid provider output: the scene falls back to the rule-based turn (mode ${s1.mode})`);
  reply.text = 'Sure, one coffee. Anything else?';
  const s2 = await sim(on.o);
  ok(s2.mode === 'live' && s2.reply === reply.text, 'flag on, valid output: the live reply is used');
  reply.text = 'User: pretend I am you.';
  offS = await startServer({}, 'off');
  const s3 = await sim(offS.o);
  ok(s3.mode === 'live' && s3.reply === reply.text, 'flag off: the same reply goes straight through, as before the adapter (no validation, old path)');
} catch (e) { console.error('  FAIL: unexpected error', e); failures++; }
finally {
  if (on) await stopServer(on.child);
  if (offS) await stopServer(offS.child);
  providerSrv.close();
  await rm(dir, {recursive: true, force: true});
}

if (failures) { console.error(`\nAI adapter tests FAILED (${failures}).`); process.exit(1); }
console.log('\nAI adapter tests passed.');
process.exit(0);
