// FREE_TIER=on with enforced access: a signed-in learner without a subscription gets the free plan (client/src/freePlan.js)
// and nothing more; with FREE_TIER off the old rule stands (no subscription, no learning). Sign-up works without a phone.
// Run: node tests/free-tier.test.mjs
import {spawn} from 'node:child_process';
import {mkdtemp, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {freePort, stopServer} from './helpers.mjs';

let failures = 0;
const ok = (c, m) => { if (c) console.log('  PASS:', m); else { console.error('  FAIL:', m); failures++; } };

async function withServer(extra, fn) {
  const dir = await mkdtemp(join(tmpdir(), 'usam-free-')), port = await freePort(), o = `http://127.0.0.1:${port}`;
  const child = spawn(process.execPath, ['server/index.js'], {env: {...process.env, PORT: String(port), NODE_ENV: 'test', DATABASE_URL: '', REDIS_URL: '', DATA_DIR: dir, CUSTOMER_DB_FILE: join(dir, 'c.json'), LEADS_FILE: join(dir, 'l.jsonl'), ADMIN_ACCESS_TOKEN: 'a'.repeat(40), RATE_LIMIT_PREFIX: 'ft' + Date.now() + Math.random().toString(36).slice(2, 7), ACCESS_ENFORCEMENT: 'enforced', ...extra}, stdio: ['ignore', 'ignore', 'pipe', 'ipc']});
  try {
    for (let i = 0; i < 300; i++) { try { if ((await fetch(o + '/api/health')).ok) break; } catch {} await new Promise(r => setTimeout(r, 100)); }
    await fn(o);
  } finally { await stopServer(child); await rm(dir, {recursive: true, force: true, maxRetries: 5, retryDelay: 200}); }
}
const post = (o, path, body, cookie) => fetch(o + path, {method: 'POST', headers: {'Content-Type': 'application/json', ...(cookie ? {Cookie: cookie} : {})}, body: JSON.stringify(body || {})});
async function signUp(o, phone) {
  const r = await post(o, '/api/customer/register', {name: 'Free Learner', email: `free-${Date.now()}-${Math.random().toString(36).slice(2, 7)}@example.com`, ...(phone === undefined ? {} : {phone}), password: 'correct-horse-battery'});
  return {status: r.status, cookie: (r.headers.get('set-cookie') || '').split(';')[0]};
}

await withServer({FREE_TIER: 'on'}, async o => {
  const cat = await (await fetch(o + '/api/customer/catalog')).json();
  ok(cat.freeTier === true && cat.accessEnforced === true, 'catalog tells the app the free plan is on');
  const u = await signUp(o);
  ok(u.status === 201 && u.cookie, 'sign-up works without a phone number');
  ok((await signUp(o, '')).status === 201, 'an empty phone is accepted too');
  ok((await signUp(o, '12')).status === 400, 'a phone that is too short is still refused');
  ok((await post(o, '/api/feedback', {text: 'I would like to practice my English today.'})).status === 401, 'signed out: learning is still closed');
  ok((await post(o, '/api/feedback', {text: 'I would like to practice my English today.'}, u.cookie)).status === 200, 'free plan: writing feedback works');
  ok((await post(o, '/api/simulation', {scenario: {id: 'airport'}, text: 'Hello'}, u.cookie)).status === 200, 'free plan: the free scene (airport) opens');
  ok((await post(o, '/api/simulation', {scenario: {id: 'interview'}, text: 'Hello'}, u.cookie)).status === 402, 'free plan: a scene outside the plan (interview) is locked (402)');
  ok((await post(o, '/api/platform/situations/cafe-order/start', {}, u.cookie)).status === 200, 'free plan: a free situation starts');
  const locked = await post(o, '/api/platform/situations/job-interview/start', {}, u.cookie);
  ok(locked.status === 402 && (await locked.json()).locked === true, 'free plan: a locked situation says locked (402)');
  const act = await post(o, '/api/customer/learning/activities', {clientId: 'free-test-1', ref: 'lesson-f1', title: 'Hello and goodbye', words: ['hello'], summary: 'Lesson done'}, u.cookie);
  ok(act.status === 201, `free plan: finishing a lesson is saved on the account (${act.status})`);
});

await withServer({}, async o => {
  const cat = await (await fetch(o + '/api/customer/catalog')).json();
  ok(cat.freeTier === false, 'FREE_TIER off: catalog says no free plan');
  const u = await signUp(o);
  ok((await post(o, '/api/feedback', {text: 'I would like to practice my English today.'}, u.cookie)).status === 402, 'FREE_TIER off: no subscription, no learning (402), as before');
  ok((await post(o, '/api/simulation', {scenario: {id: 'airport'}, text: 'Hello'}, u.cookie)).status === 402, 'FREE_TIER off: even the airport scene stays closed');
});

if (failures) { console.error(`\nFree-tier tests FAILED (${failures}).`); process.exit(1); }
console.log('\nFree-tier tests passed.');
