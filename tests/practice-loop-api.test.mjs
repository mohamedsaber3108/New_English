// Phase 2 request coverage: the four routes that had no request test in the handoff.
import {spawn} from 'node:child_process';
import {mkdtemp, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {ERROR_BANK} from '../server/content/error-bank.js';
import {freePort, stopServer} from './helpers.mjs';

let failures = 0;
const ok = (condition, message) => { if (condition) console.log('  PASS:', message); else { console.error('  FAIL:', message); failures++; } };
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const password = 'correct-horse-battery-staple';

const root = await mkdtemp(join(tmpdir(), 'usam-practice-api-'));
const baseEnv = {
  ...process.env,
  NODE_ENV: 'test',
  DATABASE_URL: '',
  REDIS_URL: '',
  ACCESS_ENFORCEMENT: 'open',
  AUTH_IP_LIMIT: '1000',
  AUTH_EMAIL_LIMIT: '1000',
  LEADS_FILE: join(root, 'leads.jsonl'),
  CUSTOMER_DB_FILE: join(root, 'customers.json'),
  AUDIT_HMAC_KEY: 'p'.repeat(48),
  RATE_LIMIT_PREFIX: 'practice-api-' + Date.now(),
};
const processes = [];
const start = async extra => {
  const port = await freePort();
  const data = await mkdtemp(join(root, 'server-'));
  const env = {...baseEnv, ...extra, PORT: String(port), CUSTOMER_DB_FILE: join(data, 'customers.json'), LEADS_FILE: join(data, 'leads.jsonl')};
  const child = spawn(process.execPath, ['server/index.js'], {env, stdio: ['ignore', 'ignore', 'pipe', 'ipc']});
  processes.push(child);
  const origin = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 300; i++) {
    try { if ((await fetch(origin + '/api/health')).ok) return {origin, child}; } catch {}
    if (child.exitCode !== null) break;
    await sleep(100);
  }
  throw new Error('server did not start');
};
const call = async (origin, path, {method = 'GET', body, cookie} = {}) => {
  const response = await fetch(origin + path, {
    method,
    headers: {...(body ? {'Content-Type': 'application/json'} : {}), ...(cookie ? {Cookie: cookie} : {})},
    body: body ? JSON.stringify(body) : undefined,
  });
  let data = {};
  try { data = await response.json(); } catch {}
  return {response, data, cookie: (response.headers.get('set-cookie') || '').split(';')[0]};
};
const register = async origin => {
  const email = `practice-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@example.com`;
  const result = await call(origin, '/api/customer/register', {method: 'POST', body: {name: 'Practice Learner', email, phone: '01000000000', password}});
  if (result.response.status !== 201) throw new Error(`register failed: ${result.response.status}`);
  return result.cookie;
};

try {
  console.log('-- flags off');
  const off = await start({});
  const offCookie = await register(off.origin);
  ok((await call(off.origin, '/api/assessment/sample', {method: 'POST', cookie: offCookie, body: {kind: 'speak', text: 'I work in Cairo every day.', seconds: 8}})).response.status === 404, 'sample route is off');
  ok((await call(off.origin, '/api/platform/first-month', {cookie: offCookie})).response.status === 404, 'first-month route is off');
  ok((await call(off.origin, '/api/customer/learning/plan', {cookie: offCookie})).response.status === 404, 'plan route is off');
  ok((await call(off.origin, '/api/customer/learning/sessions/00000000-0000-4000-8000-000000000000/report', {cookie: offCookie})).response.status === 404, 'report route is off');
  await stopServer(off.child);

  console.log('-- flags on');
  const on = await start({PLACEMENT_V2: 'true', FIRST_MONTH: 'on', ERROR_BANK: 'on', NEXT_ACTIVITY_PLAN: 'true', SESSION_REPORT: 'true'});
  const cookie = await register(on.origin);
  const sample = await call(on.origin, '/api/assessment/sample', {method: 'POST', cookie, body: {kind: 'speak', text: 'I work in Cairo every day.', seconds: 8}});
  ok(sample.response.status === 200 && ['starting', 'building', 'comfortable'].includes(sample.data.band) && sample.data.words >= 5 && !('text' in sample.data), 'sample returns a band without storing the sample text');
  const month = await call(on.origin, '/api/platform/first-month', {cookie});
  ok(month.response.status === 200 && month.data.weeks?.length === 4 && month.data.weeks[0].steps.length > 0, 'first-month returns four promises');
  const firstPlan = await call(on.origin, '/api/customer/learning/plan', {cookie});
  ok(firstPlan.response.status === 200 && typeof firstPlan.data.because === 'string' && firstPlan.data.because.length > 10, 'plan returns one because line');

  const item = ERROR_BANK.find(x => x.wrong && x.right && x.match?.length);
  const wrong = item.wrong.replace(/\s+/g, ' ').trim();
  await call(on.origin, '/api/feedback', {method: 'POST', cookie, body: {text: wrong}});
  await call(on.origin, '/api/feedback', {method: 'POST', cookie, body: {text: wrong}});
  const missedPlan = await call(on.origin, '/api/customer/learning/plan', {cookie});
  ok(missedPlan.response.status === 200 && missedPlan.data.missed?.times >= 2 && missedPlan.data.because.includes(missedPlan.data.missed.right), 'plan exposes a repeated missed error and explains it');

  const activity = await call(on.origin, '/api/customer/learning/activities', {method: 'POST', cookie, body: {ref: 'practice-loop-api', title: 'Practice loop request test', words: ['practice'], metrics: {score: 80}}});
  const activityId = activity.data.activity?.id;
  const report = await call(on.origin, `/api/customer/learning/sessions/${activityId}/report`, {cookie});
  ok(report.response.status === 200 && report.data.short?.well && report.data.short?.fix && report.data.short?.back, 'session report returns the short three-line result');
  await stopServer(on.child);
} finally {
  for (const child of processes) if (child.exitCode === null) await stopServer(child);
  await rm(root, {recursive: true, force: true, maxRetries: 5, retryDelay: 200});
}

if (failures) { console.error(`\nPractice loop API tests failed: ${failures}`); process.exit(1); }
console.log('\nPractice loop API tests passed.');
