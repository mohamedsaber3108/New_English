// FEA-5: placement test v2 (server/placement.js): item bank, adaptive stop rule with fixed answer patterns, time
// limits (WCAG 2.2.1), the stored result shape, and the flag on the API (/api/assessment keeps v1).
import {spawn} from 'node:child_process';
import {mkdtemp, rm, readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {freePort, stopServer} from './helpers.mjs';
import * as P from '../server/placement.js';
import {getAssessment} from '../server/engine.js';
import {buildModel} from '../server/learnermodel.js';

let failures = 0;
const ok = (c, m) => { if (c) console.log('  PASS:', m); else { console.error('  FAIL:', m); failures++; } };
const sleep = ms => new Promise(r => setTimeout(r, ms));

// Answers one skill by a fixed pattern of right (true) and wrong (false) answers, asking the server walk each time.
// The key is read through walk(): a right answer is the item's answer, a wrong one the next option.
const KEY = {};
const answerBy = (skill, pattern, answers = {}) => {
  for (let i = 0; ; i++) {
    const w = P.walk(skill, answers);
    if (w.done) return {answers, w};
    const right = pattern[Math.min(i, pattern.length - 1)];
    KEY[w.next.id] = w.next.answer;
    answers[w.next.id] = right ? w.next.answer : (w.next.answer + 1) % w.next.options.length;
  }
};
const path = w => w.asked.map(a => a.level + (a.correct ? '+' : '-')).join(' ');

console.log('-- item bank');
{
  const B = P.BANK;
  ok(B.length === 48 && P.SKILLS.every(s => P.LEVELS.every(l => B.filter(i => i.skill === s && i.level === l).length === 2)), `two items per skill and level: ${B.length} items (4 skills x 6 levels x 2)`);
  ok(new Set(B.map(i => i.id)).size === B.length && B.every(i => /^p2-[lrgv]-[abc][12]-[12]$/.test(i.id) && i.options.length === 3 && new Set(i.options).size === 3 && Number.isInteger(i.answer) && i.answer >= 0 && i.answer < 3 && i.question), 'ids are unique, each item has 3 different options and an answer among them');
  ok(B.filter(i => i.skill === 'Listening').every(i => i.audio && i.timeLimitSec === 90) && B.filter(i => i.skill === 'Reading').every(i => i.text && !i.timeLimitSec), 'Listening items have audio text and a 90 s limit (off by default); Reading items have a text and no limit');
  ok(Object.isFrozen(B) && B.every(Object.isFrozen), 'the bank is frozen');
  // the key is spread over the option positions, so always picking one position does not place a learner high
  const spread = P.SKILLS.map(s => { const items = B.filter(i => i.skill === s), c = [0, 0, 0]; items.forEach(i => c[i.answer]++); return {s, c, max: Math.max(...c) / items.length}; });
  ok(spread.every(x => x.max <= 0.4), `per skill, no option position is the right answer for more than 40% of items (${spread.map(x => x.s + ' ' + x.c.join('/')).join(', ')})`);
  const same = [0, 1, 2].map(k => { const a = {}; for (let n = 0; n < 30; n++) { const st = P.placementStep(a); if (st.done) return st.result.level; for (const it of st.next) a[it.id] = k; } return null; });
  ok(same.every(l => l === 'A1'), `always picking the same option position places a learner at A1 (first, middle, last: ${same.join(', ')})`);
  const v1 = new Set(getAssessment().map(q => q.id));
  ok(P.SKILLS.join() === 'Listening,Reading,Grammar,Vocabulary' && P.START_LEVEL === 'A2' && P.MAX_ITEMS === 6 && P.MAX_TURNS === 2, 'skills, start level A2, at most 6 items, stop after 2 changes of direction');
  const first = P.placementStep({});
  ok(!first.done && first.next.length === 4 && first.next.every(i => i.level === 'A2' && !('answer' in i) && !v1.has(i.id) && i.id.startsWith('p2-')), 'the first step asks one A2 item per skill, without the answer, with ids apart from v1');
}

console.log('-- stop rule (fixed answer patterns)');
const cases = [
  ['all right', [true], 'A2+ B1+ B2+ C1+ C2+ C2+', 'C2', 'stops at 6 items'],
  ['all wrong', [false], 'A2- A1- A1-', 'A1', 'stops when the bottom level has no unused item'],
  ['right, wrong, right', [true, false, true], 'A2+ B1- A2+', 'A2', 'stops after 2 changes of direction'],
  ['right, right, wrong, right', [true, true, false, true], 'A2+ B1+ B2- B1+', 'B1', 'stops after 2 changes of direction'],
  ['right x3, then wrong', [true, true, true, false], 'A2+ B1+ B2+ C1- B2- B1-', 'A2', 'stops at 6 items with one change of direction'],
  ['wrong, right, wrong', [false, true, false], 'A2- A1+ A2-', 'A1', 'stops after 2 changes of direction'],
];
for (const [name, pattern, want, level, why] of cases) {
  const {w} = answerBy('Grammar', pattern);
  ok(path(w) === want && P.skillLevel(w.asked) === level, `${name}: ${path(w)} -> ${P.skillLevel(w.asked)} (${why})`);
}
ok(P.overallLevel(['A1', 'B1', 'B2', 'C1']) === 'B1' && P.overallLevel(['A2', 'A2', 'C2', 'C2']) === 'A2' && P.overallLevel(['B1', 'B1', 'B1', 'B1']) === 'B1', 'the overall level is the lower middle of the four skill levels');

console.log('-- a whole test and its result');
{
  let answers = {};
  answerBy('Listening', [true, true, false, true], answers);
  answerBy('Reading', [true], answers);
  answerBy('Grammar', [false], answers);
  answerBy('Vocabulary', [true, false, true], answers);
  const step = P.placementStep(answers), again = P.placementStep({...answers});
  const r = step.result;
  ok(step.done && JSON.stringify(step) === JSON.stringify(again), 'the same answers always give the same result');
  ok(JSON.stringify(r.skillLevels) === JSON.stringify({Listening: 'B1', Reading: 'C2', Grammar: 'A1', Vocabulary: 'A2'}) && r.level === 'A2', `a level per skill and an overall level: ${JSON.stringify(r.skillLevels)}, overall ${r.level}`);
  ok(['correct', 'total', 'level', 'skills', 'detail', 'confidence'].every(k => k in r) && Object.keys(r.skills).join() === 'Speaking,Listening,Reading,Writing,Grammar,Vocabulary,Pronunciation,Fluency' && r.detail.every(d => typeof d.id === 'string' && P.SKILLS.includes(d.skill) && typeof d.correct === 'boolean') && r.version === 2,
    'the result keeps the v1 shape (correct, total, level, the 8 skill scores, detail {id, skill, correct}, confidence) and adds version 2');
  ok(r.skills.Reading === 90 && r.skills.Grammar === 35 && r.skills.Speaking === 45 && r.total === r.detail.length, 'skill scores follow the skill levels (A1 35 to C2 90); skills not tested keep the v1 starting values');
  const m = buildModel({assessments: [{id: 'a', result: r, createdAt: new Date().toISOString()}]});
  ok(m.skills.reading.evidence > 0 && m.skills.listening.evidence > 0 && m.globalLevel === 'A2', 'the learner model reads the v2 result (reading and listening evidence, the overall level)');
  ok(!JSON.stringify(P.placementStep({})).includes('"answer"') && !JSON.stringify(P.placementStep(Object.fromEntries(Object.entries(answers).slice(0, 5)))).includes('"answer"'), 'no step sent to the client contains an answer key');
  const clean = P.cleanAnswers({'p2-g-a2-1': 1, 'p2-g-a2-2': '1', v1: 0, 'nope': 2, 'p2-r-a2-1': 1.5, 'p2-r-a2-2': -1});
  ok(JSON.stringify(clean) === '{"p2-g-a2-1":1}' && JSON.stringify(P.cleanAnswers([1])) === '{}' && JSON.stringify(P.cleanAnswers(null)) === '{}', 'cleanAnswers keeps only known v2 item ids with whole-number options');
}

console.log('-- time limits (WCAG 2.2.1)');
{
  const items = P.placementStep({}).next;
  const listen = P.walk('Listening', {}).next, read = P.walk('Reading', {}).next;
  ok(items.every(i => i.timeLimitSec === null) && P.timeLimit(listen, {env: {}}) === null, 'no item is timed by default');
  ok(P.timeLimit(listen, {env: {PLACEMENT_TIME_LIMITS: 'on'}}) === 90 && P.timeLimit(read, {env: {PLACEMENT_TIME_LIMITS: 'on'}}) === null, 'with limits on, only Listening items are timed (90 s)');
  ok(P.timeLimit(listen, {env: {PLACEMENT_TIME_LIMITS: 'on'}, time: 'off'}) === null, 'the learner can switch a limit off');
  ok(P.timeLimit(listen, {env: {PLACEMENT_TIME_LIMITS: 'on'}, time: 'extend'}) === 900, 'the learner can extend a limit ten times (900 s)');
}

console.log('-- docs');
{
  const doc = await readFile(new URL('../docs/PLACEMENT_V2.md', import.meta.url), 'utf8');
  ok(/our own estimates/i.test(doc) && /30 volunteers/.test(doc) && /out of scope/i.test(doc) && /PLACEMENT_V2=true/.test(doc) && /2\.2\.1/.test(doc), 'docs/PLACEMENT_V2.md: item levels are our own estimates, the 30-volunteer run is out of scope, the flag and WCAG 2.2.1');
}

console.log('-- API');
{
  const dir = await mkdtemp(join(tmpdir(), 'usam-place-'));
  const procs = [];
  const baseEnv = {...process.env, NODE_ENV: 'test', REDIS_URL: '', RATE_LIMIT_PREFIX: 'place' + Date.now(), AUTH_IP_LIMIT: '1000', AUTH_EMAIL_LIMIT: '1000', LEADS_FILE: join(dir, 'l.jsonl'), CUSTOMER_DB_FILE: join(dir, 'db.json'), DATABASE_URL: ''};
  delete baseEnv.PLACEMENT_V2; delete baseEnv.PLACEMENT_TIME_LIMITS;
  const start = async env => {
    const port = await freePort();
    const child = spawn(process.execPath, ['server/index.js'], {env: {...baseEnv, ...env, PORT: String(port)}, stdio: ['ignore', 'ignore', 'pipe', 'ipc']});
    procs.push(child);
    const o = `http://127.0.0.1:${port}`;
    for (let i = 0; i < 300; i++) { try { if ((await fetch(o + '/api/health')).ok) return {o, child}; } catch {} if (child.exitCode !== null) break; await sleep(100); }
    throw Error('server did not start');
  };
  const call = async (o, p, {method = 'GET', body, cookie} = {}) => { const r = await fetch(o + p, {method, headers: {...(body ? {'Content-Type': 'application/json'} : {}), ...(cookie ? {Cookie: cookie} : {})}, body: body ? JSON.stringify(body) : undefined}); let data = {}; try { data = await r.json(); } catch {} return {status: r.status, data, cookie: (r.headers.get('set-cookie') || '').split(';')[0]}; };
  // runs the whole test through the API, answering every item right
  const runAll = async (o, cookie, time) => {
    const answers = {};
    for (let i = 0; i < 30; i++) {
      const r = await call(o, '/api/assessment/v2', {method: 'POST', cookie, body: {answers, ...(time ? {time} : {})}});
      if (r.data.done || r.status !== 200) return r;
      for (const it of r.data.next) answers[it.id] = KEY[it.id] ?? P.walk(it.skill, answers).next.answer;
    }
    return null;
  };
  try {
    const off = await start({});
    const v1 = await call(off.o, '/api/assessment');
    ok((await call(off.o, '/api/assessment/v2', {method: 'POST', body: {answers: {}}})).status === 404, 'flag off: /api/assessment/v2 is 404');
    ok(v1.status === 200 && v1.data.questions.map(q => q.id).join() === getAssessment().map(q => q.id).join() && v1.data.questions.every(q => !('answer' in q)), 'flag off: GET /api/assessment is still v1');
    ok((await call(off.o, '/api/assessment', {method: 'POST', body: {answers: {v1: 0}}})).data.stored === false, 'flag off: POST /api/assessment still grades v1');
    await stopServer(off.child);

    const on = await start({PLACEMENT_V2: 'true'});
    ok((await call(on.o, '/api/assessment')).data.questions.length === getAssessment().length, 'flag on: /api/assessment stays v1 by default');
    const first = await call(on.o, '/api/assessment/v2', {method: 'POST', body: {}});
    ok(first.status === 200 && first.data.done === false && first.data.next.length === 4 && !JSON.stringify(first.data).includes('"answer"') && first.data.next.every(i => i.timeLimitSec === null), 'flag on: the first step gives four untimed A2 items with no answer key');
    const anon = await runAll(on.o);
    ok(anon?.data.done === true && anon.data.stored === false && anon.data.level === 'C2' && anon.data.version === 2, `flag on: an anonymous learner finishes the test (all right: ${anon?.data.level}); it is not stored`);
    const reg = await call(on.o, '/api/customer/register', {method: 'POST', body: {name: 'Placement V2', email: `p2-${Date.now()}@example.com`, phone: '01000000000', password: 'correct-horse-battery-staple'}});
    const mine = await runAll(on.o, reg.cookie, 'extend');
    const me = (await call(on.o, '/api/customer/me', {cookie: reg.cookie})).data.profile;
    ok(mine?.data.stored === true && me.level === 'C2' && me.assessmentDone === true && me.skills.Reading === 90, 'flag on: a signed-in learner\'s result is stored; the profile level and skills come from it, as for v1');
    await stopServer(on.child);
  } finally {
    for (const p of procs) try { p.kill(); } catch {}
    await sleep(300);
    await rm(dir, {recursive: true, force: true, maxRetries: 5, retryDelay: 200});
  }
}

if (failures) { console.error(`\nPlacement v2 tests FAILED (${failures}).`); process.exit(1); }
console.log('\nPlacement v2 tests passed.');
process.exit(0);
