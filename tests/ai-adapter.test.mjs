// SHC-6 / O19-13.5: the provider adapter. Unit part: provider declaration, budget before each call (ai_usage numbers and
// the plan cap), failover only on 429/5xx/timeout and at most once, output validation per task, and the flag that keeps
// the old path. Route part: a server with the flag on falls back to the guided scene on invalid output; with the flag off
// the same reply goes through as before. Fake providers only; no network outside 127.0.0.1.
import {spawn} from 'node:child_process';
import {createServer} from 'node:http';
import {mkdtemp, rm, readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {freePort, stopServer} from './helpers.mjs';
import {chat as aiChat} from '../server/ai.js';
import {AdapterError, CAPABILITIES, TASKS, adapterEnabled, createAdapter, defineProvider, openaiProvider, retryable, selectChat, validateOutput} from '../server/aiadapter.js';

let failures = 0;
const ok = (c, m) => { if (c) console.log('  PASS:', m); else { console.error('  FAIL:', m); failures++; } };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const fails = async (p, kind) => { try { await p; return false; } catch (e) { return e instanceof AdapterError && (!kind || e.kind === kind) ? e : false; } };

// a fake provider whose behaviour each test sets: reply text, an error, or a hang
const fake = (id, {caps = ['chat'], cost = 0, timeoutMs = 200, configured = true} = {}) => {
  const p = {calls: 0, next: {text: 'A fine reply.'}};
  p.provider = defineProvider({id, capabilities: caps, costMicroPerCall: cost, timeoutMs, configured: () => configured, call: async () => {
    p.calls++;
    const n = p.next;
    if (n.hang) await sleep(n.hang);
    if (n.error) throw n.error;
    return {text: n.text, usage: {prompt_tokens: 1, completion_tokens: 1}};
  }});
  return p;
};
const http = status => Object.assign(new Error('HTTP ' + status), {status});
const usage = (calls = 0, costMicroUsd = 0) => async () => ({calls, costMicroUsd});
const msgs = [{role: 'user', content: 'hi'}];

console.log('-- off by default: the old path');
ok(!adapterEnabled({}) && !adapterEnabled({AI_ADAPTER_ENABLED: 'false'}) && !adapterEnabled({AI_ADAPTER_ENABLED: '1'}) && adapterEnabled({AI_ADAPTER_ENABLED: 'true'}), 'only AI_ADAPTER_ENABLED=true turns the adapter on');
const anyAdapter = createAdapter({providers: [fake('a').provider], usageToday: usage()});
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

console.log('-- budget before each call');
{
  const a = fake('a');
  const ad = createAdapter({providers: [a.provider], usageToday: usage(5), env: {AI_DAILY_CAP_ESSENTIAL: '5'}});
  ok(await fails(ad.chat({feature: 'coach', messages: msgs, userId: 'u1', plan: 'essential'}), 'budget') && a.calls === 0, 'at the plan cap (5 calls today in ai_usage, cap 5): refused, the provider is not called');
  const ad2 = createAdapter({providers: [a.provider], usageToday: usage(4), env: {AI_DAILY_CAP_ESSENTIAL: '5'}});
  ok((await ad2.chat({feature: 'coach', messages: msgs, userId: 'u1', plan: 'essential'})).text === 'A fine reply.' && a.calls === 1, 'under the cap: called');
  const ad3 = createAdapter({providers: [a.provider], usageToday: usage(5), env: {AI_DAILY_CAP_ESSENTIAL: '5', AI_DAILY_CAP_PLUS: '9'}});
  ok((await ad3.chat({feature: 'coach', messages: msgs, userId: 'u1', plan: 'plus'})).provider === 'a', 'the cap is per plan (Plus has its own)');
  const c = fake('c', {cost: 300});
  const ad4 = createAdapter({providers: [c.provider], usageToday: usage(1, 800), env: {AI_DAILY_COST_CAP_MICRO: '1000'}});
  ok(await fails(ad4.chat({feature: 'coach', messages: msgs, userId: 'u1'}), 'budget') && c.calls === 0, 'cost cap: today 800 + this call 300 > 1000 -> refused before the call');
  const ad5 = createAdapter({providers: [c.provider], usageToday: usage(1, 700), env: {AI_DAILY_COST_CAP_MICRO: '1000'}});
  ok((await ad5.chat({feature: 'coach', messages: msgs, userId: 'u1'})).provider === 'c', 'cost cap: 700 + 300 = 1000 -> allowed');
  let reads = 0; const p1 = fake('p1'), p2 = fake('p2'); p1.next = {error: http(503)};
  const ad6 = createAdapter({providers: [p1.provider, p2.provider], usageToday: async () => { reads++; return {calls: 0, costMicroUsd: 0}; }});
  await ad6.chat({feature: 'coach', messages: msgs, userId: 'u1'});
  ok(reads === 2, 'the budget is checked again before the failover call');
  const n = fake('n'); const ad7 = createAdapter({providers: [n.provider], usageToday: async () => { throw new Error('should not be read'); }});
  ok((await ad7.chat({feature: 'coach', messages: msgs})).provider === 'n', 'no learner id: no ai_usage read (the route limiter is the cap, as today)');
}

console.log('-- failover: only 429, 5xx and timeout, at most once');
{
  const run = async (err, {hang} = {}) => { const a = fake('a', {timeoutMs: 50}), b = fake('b'); a.next = hang ? {hang, text: 'late'} : {error: err}; b.next = {text: 'From b.'}; const ad = createAdapter({providers: [a.provider, b.provider], usageToday: usage()}); let r = null, e = null; try { r = await ad.chat({feature: 'coach', messages: msgs}); } catch (x) { e = x; } return {r, e, a: a.calls, b: b.calls}; };
  const r429 = await run(http(429)), r500 = await run(http(500)), r503 = await run(Object.assign(new Error('x'), {kind: 'unavailable'})), rT = await run(null, {hang: 300});
  ok(r429.r?.provider === 'b' && r429.r.failovers === 1, '429 -> the next provider answers (1 failover)');
  ok(r500.r?.provider === 'b' && r503.r?.provider === 'b', '5xx and an unreachable provider -> fail over');
  ok(rT.r?.provider === 'b', 'a provider slower than its timeout -> fail over');
  const r400 = await run(http(400)), rAuth = await run(Object.assign(new Error('x'), {kind: 'rejected'}));
  ok(r400.e && r400.b === 0 && rAuth.e && rAuth.b === 0, '400 or a rejected request -> no failover, the error goes to the route');
  const x = fake('x'), y = fake('y'), z = fake('z'); x.next = y.next = z.next = {error: http(503)};
  const e = await fails(createAdapter({providers: [x.provider, y.provider, z.provider], usageToday: usage()}).chat({feature: 'coach', messages: msgs}));
  ok(e && x.calls === 1 && y.calls === 1 && z.calls === 0 && e.tried === 2, 'all down: two providers tried, never a third (cap of 1 failover)');
  ok(retryable({status: 429}) && retryable({status: 502}) && retryable({kind: 'timeout'}) && !retryable({status: 401}) && !retryable({kind: 'not_configured'}), 'retryable(): 429, 5xx, timeout yes; 401 and not configured no');
}

console.log('-- capabilities and configuration');
{
  const speechOnly = fake('s', {caps: ['speech']}), off = fake('o', {configured: false}), chatter = fake('c');
  const r = await createAdapter({providers: [speechOnly.provider, off.provider, chatter.provider], usageToday: usage()}).chat({feature: 'simulation', messages: msgs});
  ok(r.provider === 'c' && speechOnly.calls === 0 && off.calls === 0, 'providers without the task capability, or not configured, are skipped');
  ok(await fails(createAdapter({providers: [off.provider], usageToday: usage()}).chat({feature: 'coach', messages: msgs}), 'not_configured'), 'no configured provider -> not_configured (the route falls back)');
  ok(await fails(createAdapter({providers: [chatter.provider], usageToday: usage()}).chat({feature: 'essay', messages: msgs}), 'no_task'), 'an unknown task is refused');
}

console.log('-- output validation per task');
{
  ok(Object.keys(TASKS).join() === 'simulation,coach' && Object.values(TASKS).every(t => t.capability === 'chat' && t.schema.type === 'text'), 'a schema for each task the routes use (simulation, coach)');
  const a = fake('a'), b = fake('b'); const ad = createAdapter({providers: [a.provider, b.provider], usageToday: usage()});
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
  const child = spawn(process.execPath, ['server/index.js'], {env: {...process.env, NODE_ENV: 'test', PORT: String(port), DATABASE_URL: '', REDIS_URL: '', CUSTOMER_DB_FILE: join(dir, tag + '.json'), RATE_LIMIT_PREFIX: 'ad' + tag + Date.now(), ACCESS_ENFORCEMENT: 'open', OPENAI_API_KEY: 'sk-test-fake-key-not-real-000000000000', OPENAI_BASE_URL: providerUrl, AI_TIMEOUT_MS: '600', AI_ADAPTER_ENABLED: '', ...extra}, stdio: ['ignore', 'ignore', 'ignore', 'ipc']});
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
