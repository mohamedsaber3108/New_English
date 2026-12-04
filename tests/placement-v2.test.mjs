// FEA-5: placement test v2 (server/placement.js): item bank, adaptive stop rule with fixed answer patterns, time
// limits (WCAG 2.2.1), the stored result shape, and the flag on the API (/api/assessment keeps v1).
import {spawn} from 'node:child_process';
import {mkdtemp, rm, readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomBytes} from 'node:crypto';
import {freePort, stopServer} from './helpers.mjs';
import * as P from '../server/placement.js';
import {auditMetaText} from '../client/src/auditText.js';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {getAssessment} from '../server/engine.js';
import {buildModel} from '../server/learnermodel.js';
import {learnerDay, createLearning} from '../server/learning.js';
import {createDb} from '../server/db/index.js';
import * as repo from '../server/db/repo.js';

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
// seed: the item-order seed the server uses for a signed-in learner (`${userId}:${attempts}`), or null signed out
const allRight = (seed = null) => { const a = {}; for (let n = 0; n < 30; n++) { const st = P.placementStep(a, {seed}); if (st.done) return a; for (const it of st.next) a[it.id] = P.BANK.find(b => b.id === it.id).answer; } };

console.log('-- item bank');
{
  const B = P.BANK;
  ok(B.length === 48 && P.SKILLS.every(s => P.LEVELS.every(l => B.filter(i => i.skill === s && i.level === l).length === 2)), `two items per skill and level: ${B.length} items (4 skills x 6 levels x 2)`);
  ok(new Set(B.map(i => i.id)).size === B.length && B.every(i => /^p2-[lrgv]-[abc][12]-[12]$/.test(i.id) && i.options.length === 3 && new Set(i.options).size === 3 && Number.isInteger(i.answer) && i.answer >= 0 && i.answer < 3 && i.question), 'ids are unique, each item has 3 different options and an answer among them');
  ok(B.filter(i => i.skill === 'Listening').every(i => i.audio && i.timeLimitSec === 90) && B.filter(i => i.skill === 'Reading').every(i => i.text && !i.timeLimitSec), 'Listening items have audio text and a 90 s limit (off by default); Reading items have a text and no limit');
  ok(Object.isFrozen(B) && B.every(i => Object.isFrozen(i) && Object.isFrozen(i.options)), 'the bank is frozen, options arrays too');
  ok(P.SKILLS.every(s => new Set(B.filter(i => i.skill === s && i.level === 'A2').map(i => i.answer)).size === 2), 'in each skill, the two A2 items have their answer in different positions');
  const longest = B.filter(i => { const L = i.options.map(o => o.length), r = L[i.answer], o = Math.max(...L.filter((_, k) => k !== i.answer)); return r > o * 1.3 && r - o >= 6; });
  ok(longest.length === 0 && !B.some(i => i.options.includes('streamside')), `the right option is never clearly the longest (${longest.map(i => i.id).join(', ') || 'none'}), and every option is a real word`);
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
  ['right x3, then wrong', [true, true, true, false], 'A2+ B1+ B2+ C1- B2- B1-', 'B2', 'stops at 6 items with one change of direction; B1 and B2 are 1-1 ties (passed), C1 failed'],
  ['wrong, right, wrong', [false, true, false], 'A2- A1+ A2-', 'A1', 'stops after 2 changes of direction'],
];
for (const [name, pattern, want, level, why] of cases) {
  const {w} = answerBy('Grammar', pattern);
  ok(path(w) === want && P.skillLevel(w.asked) === level, `${name}: ${path(w)} -> ${P.skillLevel(w.asked)} (${why})`);
}
ok(P.skillLevel([{level: 'A2', correct: true}, {level: 'B1', correct: false}, {level: 'A2', correct: true}, {level: 'B2', correct: true}]) === 'A2', 'a pass above a failed level does not count (B2 passed, B1 failed -> A2)');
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
  const junk = Object.fromEntries([...Array(150).keys()].map(i => ['junk' + i, 0]));
  ok(JSON.stringify(P.cleanAnswers({...junk, 'p2-g-a2-1': 1})) === '{"p2-g-a2-1":1}', 'cleanAnswers filters before it caps: 150 junk keys first do not push out a real answer');
  ok(JSON.stringify(clean) === '{"p2-g-a2-1":1}' && JSON.stringify(P.cleanAnswers([1])) === '{}' && JSON.stringify(P.cleanAnswers(null)) === '{}', 'cleanAnswers keeps only known v2 item ids with whole-number options');
}

console.log('-- item order on a retake (key probing limit)');
{
  const firsts = seed => P.SKILLS.map(sk => P.walk(sk, {}, seed).next.id).join();
  const seeds = [...Array(6).keys()].map(n => firsts(`learner-1:${n}`));
  ok(firsts(null) === P.SKILLS.map(sk => P.BANK.find(i => i.skill === sk && i.level === 'A2').id).join() && firsts('learner-1:0') === firsts('learner-1:0'), 'no seed: bank order; the same seed always gives the same order (stable within an attempt)');
  ok(new Set(seeds).size > 1, `different attempts start levels on different items (${new Set(seeds).size} different first-item sets over 6 attempts)`);
  const full = allRight('learner-1:3'), st = P.placementStep(full, {seed: 'learner-1:3'});
  ok(st.done && st.result.level === 'C2' && JSON.stringify(P.placementStep(full, {seed: 'learner-1:3'})) === JSON.stringify(st), 'a seeded attempt replays the same way and grades the same');
  ok(P.BANK.length === 48 && P.SKILLS.every(sk => P.BANK.filter(i => i.skill === sk).map(i => i.answer).sort().join() === '0,0,0,0,1,1,1,1,2,2,2,2'), 'the bank and the answer keys are unchanged (48 items, 4/4/4 per skill)');
}

console.log('-- the item-order seed counts every stored v2 attempt');
{
  const db = await createDb({databaseUrl: '', dataDir: 'memory://'});
  try {
    const learning = createLearning(repo), uid = 'u-seed';
    await db.tx(q => repo.users.create(q, {id: uid, email: 'seed@example.com', name: 'Seed', password: 'x'}));
    const add = (kind, result, at) => db.tx(q => repo.learning.insertAssessment(q, {id: 'as-' + Math.random().toString(36).slice(2), userId: uid, kind, answers: {}, result, createdAt: new Date(at).toISOString()}));
    const t0 = Date.parse('2026-01-01T00:00:00Z');
    await add('placement', {version: 2, level: 'B1'}, t0);
    await add('placement', {version: 2, level: 'B2'}, t0 + 8 * 86400000);
    for (let i = 0; i < 55; i++) await add(i % 2 ? 'placement-override' : 'placement', i % 2 ? {version: 2, level: 'A2'} : {level: 'A2'}, t0 + 9 * 86400000 + i * 1000);
    const n1 = await learning.placementV2Attempts(db, uid);
    await add('placement-override', {version: 2, level: 'C1'}, t0 + 20 * 86400000);
    const n2 = await learning.placementV2Attempts(db, uid);
    ok(n1 === 2 && n2 === 2, `the seed counts all stored v2 attempts, not the latest 50 rows: 2 attempts behind 55 newer v1 and override rows (got ${n1}); a new override does not change it (${n2})`);
  } finally { await db.close(); }
}

console.log('-- the "other" note in the audit list');
{
  const note = P.overrideReasonFrom({reason: 'other', note: 'moved \u202Eclass\u202C <b>A2</b>\u200F\u061C\u0085\u2061\n'});
  ok(note.note === 'moved class <b>A2</b>', `the note loses control and bidi-control characters on input (${JSON.stringify(note.note)})`);
  const text = auditMetaText({reason: 'other', note: '<img src=x onerror=alert(1)>\u202Eevil', skill: null});
  const html = renderToStaticMarkup(React.createElement('bdi', {className: 'ad-meta', dir: 'ltr'}, text));
  ok(text === 'reason: other · note: <img src=x onerror=alert(1)> evil' && html.includes('&lt;img src=x onerror=alert(1)&gt;') && !html.includes('<img') && !html.includes('\u202E'), 'the audit list shows the note as escaped plain text (no HTML, no bidi override), next to the reason');
  const hidden = auditMetaText({reason: 'other', note: 'a\u061Cb\u0085c\u2060d\u206Fe'});
  ok(hidden === 'reason: other · note: a b c d e', `the audit list also drops U+061C, C1 controls and U+2060-U+206F (${JSON.stringify(hidden)})`);
  const long = auditMetaText({reason: 'other', note: 'x'.repeat(250)});
  ok(long.endsWith('x'.repeat(200) + '...') && !auditMetaText({reason: 'other', note: 'x'.repeat(200)}).endsWith('...'), 'a value cut at 200 characters ends with "..."');
  // no CSV export reads audit meta (the export datasets are learners and orders); the CSV cell guard covers formula starts
  const {DATASETS, cell} = await import('../server/exports.js');
  ok(Object.keys(DATASETS).join() === 'learners,orders' && ['=1+1', '+cmd', '-2', '@SUM(A1)'].every(v => cell(v).startsWith("'")) && cell(P.overrideReasonFrom({reason: 'other', note: '=HYPERLINK("x")'}).note).startsWith('"\'='), 'audit meta is not in any CSV export; the CSV cell guard neutralises = + - @ starts, also for a note');
  ok(auditMetaText({reason: 'teacher-interview'}) === 'reason: teacher-interview' && auditMetaText({}) === '—' && auditMetaText({count: 3, x: {a: 1}}) === 'count: 3 · x: {"a":1}', 'other audit rows show as before');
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

console.log('-- Arabic and English instructions (for the screen PR)');
{
  const T = P.INSTRUCTIONS, ar = /[\u0600-\u06FF]/;
  const texts = [T.intro, T.timing, T.result, T.retake, ...Object.values(T.timing.choices), ...Object.values(T.skills)];
  ok(Object.isFrozen(T) && texts.every(Object.isFrozen) && Object.isFrozen(T.timing.choices) && Object.isFrozen(T.skills), 'INSTRUCTIONS is deep-frozen');
  ok(T.intro.en.includes('unless this site has turned one on') && T.intro.ar.includes('إلا إذا فعّله الموقع.') && T.timing.en.includes('ten times as long') && T.timing.ar.includes('جعله عشرة أضعاف') && T.timing.choices.extend.en === 'More time (ten times as long)' && T.timing.choices.extend.ar === 'وقت أطول (عشرة أضعاف)', 'the timing and intro wording (this site, ten times as long / عشرة أضعاف)');
  ok(texts.every(t => t.en && ar.test(t.ar) && !ar.test(t.en)) && Object.keys(T.skills).join() === P.SKILLS.join() && Object.keys(T.timing.choices).join() === P.TIME_CHOICES.join(), 'intro, timing choice, result, retake and per-skill instructions exist in English and Arabic');
  const first = P.placementStep({});
  ok(first.intro === T.intro && first.timing === T.timing && first.next.every(i => i.instruction === T.skills[i.skill]) && !('intro' in P.placementStep({[first.next[0].id]: 0})), 'the first step carries the intro and timing text; every item carries its skill instruction');
  const done = (() => { const a = {}; for (let n = 0; n < 30; n++) { const st = P.placementStep(a); if (st.done) return st; for (const it of st.next) a[it.id] = 0; } })();
  ok(done.message.en.includes(`level is ${done.result.level}.`) && done.message.ar.includes(`مستواك المبدئي هو ${done.result.level}.`) && /not a certificate/.test(done.message.en) && done.message.ar.includes('وليس شهادة'), 'the result message names the level and says it is a first estimate, not a certificate, in both languages');
}

console.log('-- docs');
{
  const doc = await readFile(new URL('../docs/PLACEMENT_V2.md', import.meta.url), 'utf8');
  ok(['Retake rule', 'Rate limit', 'Level override'].every(h => doc.includes('## ' + h)) && doc.includes('/api/admin/users/:id/placement-level') && /7 days/.test(doc) && doc.includes(P.INSTRUCTIONS.intro.ar) && doc.includes(P.INSTRUCTIONS.result.ar), 'docs/PLACEMENT_V2.md: retake rule, rate limit, override path and the Arabic instructions');
  ok(/our own estimates/i.test(doc) && /30 volunteers/.test(doc) && /out of scope/i.test(doc) && /PLACEMENT_V2=true/.test(doc) && /2\.2\.1/.test(doc), 'docs/PLACEMENT_V2.md: item levels are our own estimates, the 30-volunteer run is out of scope, the flag and WCAG 2.2.1');
}

console.log('-- API');
// The full answer set that a learner who gets everything right sends at the end (read through the server walk).
const rnd = () => randomBytes(24).toString('hex'); // passwords and keys are generated per run (secret scan)
async function apiSuite(label, extraEnv) {
  const dir = await mkdtemp(join(tmpdir(), 'usam-place-'));
  const procs = [];
  const PW = rnd(), RUN = 'p2' + Date.now();
  const baseEnv = {...process.env, NODE_ENV: 'test', REDIS_URL: '', RATE_LIMIT_PREFIX: RUN, AUTH_IP_LIMIT: '1000', AUTH_EMAIL_LIMIT: '1000', API_RATE_LIMIT_PER_MIN: '100000', AUDIT_HMAC_KEY: rnd(), ADMIN_MFA_KEY: rnd(), LEADS_FILE: join(dir, 'l.jsonl'), CUSTOMER_DB_FILE: join(dir, 'db.json'), ...extraEnv};
  delete baseEnv.PLACEMENT_V2; delete baseEnv.PLACEMENT_TIME_LIMITS; delete baseEnv.PLACEMENT_V2_RATE_LIMIT; delete baseEnv.PLACEMENT_V2_ANON_RATE_LIMIT;
  const start = async env => {
    const port = await freePort();
    const child = spawn(process.execPath, ['server/index.js'], {env: {...baseEnv, ...env, PORT: String(port)}, stdio: ['ignore', 'ignore', 'pipe', 'ipc']});
    procs.push(child);
    const o = `http://127.0.0.1:${port}`;
    for (let i = 0; i < 300; i++) { try { if ((await fetch(o + '/api/health')).ok) return {o, child}; } catch {} if (child.exitCode !== null) break; await sleep(100); }
    throw Error('server did not start');
  };
  const call = async (o, p, {method = 'GET', body, cookie} = {}) => { const r = await fetch(o + p, {method, headers: {...(body ? {'Content-Type': 'application/json'} : {}), ...(cookie ? {Cookie: cookie} : {})}, body: body ? JSON.stringify(body) : undefined}); let data = {}; try { data = await r.json(); } catch {} return {status: r.status, data, cookie: (r.headers.get('set-cookie') || '').split(';')[0], retryAfter: r.headers.get('retry-after')}; };
  const v2 = (o, cookie, body) => call(o, '/api/assessment/v2', {method: 'POST', cookie, body});
  const register = async (o, tag) => (await call(o, '/api/customer/register', {method: 'POST', body: {name: 'Placement ' + tag, email: `${tag}-${RUN}-${Math.random().toString(36).slice(2, 6)}@example.com`, phone: '01000000000', password: 'correct-horse-battery-staple'}})).cookie;
  const runAll = async (o, cookie, time) => {
    const answers = {};
    for (let i = 0; i < 30; i++) {
      const r = await v2(o, cookie, {answers, ...(time ? {time} : {})});
      if (r.data.done || r.status !== 200) return r;
      for (const it of r.data.next) answers[it.id] = P.BANK.find(b => b.id === it.id).answer;
    }
    return null;
  };
  const cli = (args, extra) => new Promise(r => { const p = spawn(process.execPath, args, {env: {...baseEnv, ...extra}, stdio: 'ignore'}); p.on('exit', r); });
  try {
    const off = await start({});
    const v1 = await call(off.o, '/api/assessment');
    ok((await v2(off.o, null, {answers: {}})).status === 404, `${label}: flag off: /api/assessment/v2 is 404`);
    ok(v1.status === 200 && v1.data.questions.map(q => q.id).join() === getAssessment().map(q => q.id).join() && v1.data.questions.every(q => !('answer' in q)), `${label}: flag off: GET /api/assessment is still v1`);
    ok((await call(off.o, '/api/assessment', {method: 'POST', body: {answers: {v1: 0}}})).data.stored === false, `${label}: flag off: POST /api/assessment still grades v1`);
    await stopServer(off.child);

    // rate limit: its own prefix, per learner (per address when signed out)
    const lim = await start({PLACEMENT_V2: 'true', PLACEMENT_V2_ANON_RATE_LIMIT: '5', PLACEMENT_V2_RATE_LIMIT: '2'});
    const tries = [];
    for (let i = 0; i < 6; i++) tries.push(await v2(lim.o, null, {answers: {}}));
    ok(tries.slice(0, 5).every(r => r.status === 200) && tries[5].status === 429 && Number(tries[5].retryAfter) > 0 && tries[5].data.errorAr, `${label}: rate limit: the 6th call in the window gets 429 with Retry-After (signed-out limit 5 for the test)`);
    ok((await call(lim.o, '/api/assessment')).status === 200 && (await call(lim.o, '/api/assessment', {method: 'POST', body: {answers: {}}})).status === 200, `${label}: rate limit: other routes are not limited by it (own key prefix)`);
    const lc = await register(lim.o, 'lim');
    const lt = [await v2(lim.o, lc, {answers: {}}), await v2(lim.o, lc, {answers: {}}), await v2(lim.o, lc, {answers: {}})];
    ok(lt[0].status === 200 && lt[1].status === 200 && lt[2].status === 429, `${label}: rate limit: a signed-in learner has their own count, apart from the address (limit 2 for the test)`);
    ok(P.limitFrom('9'.repeat(30), 30) === 30 && P.limitFrom('9'.repeat(400), 120) === 120 && P.limitFrom(String(Number.MAX_SAFE_INTEGER + 2), 30) === 30 && P.limitFrom('1000000', 30) === 1000000, 'a very large limit (past the safe integer range, or 400 digits that would round to Infinity) uses the default; a large safe one is kept');
    ok(['abc', '0', '-5', '2.5', '', ' ', undefined, '1e3'].every(v => P.limitFrom(v, 30) === 30) && P.limitFrom('5', 30) === 5 && P.limitFrom(' 12 ', 30) === 12, 'a rate limit from the environment counts only as a positive whole number; anything else uses the default');
    ok(P.RATE_LIMIT.limit === 30 && P.RATE_LIMIT.anonLimit === 120, 'defaults: 30 per learner and 120 per address (signed out) per 10 minutes');
    await stopServer(lim.child);

    // a bad limit in the environment falls back to the default; it never switches the limit off or blocks everyone
    const badEnv = await start({PLACEMENT_V2: 'true', PLACEMENT_V2_ANON_RATE_LIMIT: '-1', PLACEMENT_V2_RATE_LIMIT: 'abc'});
    const be = await Promise.all([...Array(3)].map(() => v2(badEnv.o, null, {answers: {}})));
    ok(be.every(r => r.status === 200), `${label}: PLACEMENT_V2_ANON_RATE_LIMIT=-1 and PLACEMENT_V2_RATE_LIMIT=abc use the defaults (calls answered: ${be.map(r => r.status).join(',')})`);
    await stopServer(badEnv.child);

    const ownerEmail = `owner-${RUN}@example.com`;
    ok(await cli(['scripts/create-admin.mjs', '--email', ownerEmail, '--name', 'Owner', '--role', 'owner'], {ADMIN_PASSWORD: PW}) === 0, `${label}: owner account created`);
    const on = await start({PLACEMENT_V2: 'true'});
    ok((await call(on.o, '/api/assessment')).data.questions.length === getAssessment().length, `${label}: flag on: /api/assessment stays v1 by default`);
    const first = await v2(on.o, null, {});
    ok(first.status === 200 && first.data.done === false && first.data.next.length === 4 && !JSON.stringify(first.data).includes('"answer"') && first.data.next.every(i => i.timeLimitSec === null) && first.data.intro?.ar, `${label}: flag on: the first step gives four untimed A2 items, no answer key, the intro in both languages`);
    const anon = await runAll(on.o);
    ok(anon?.data.done === true && anon.data.stored === false && anon.data.level === 'C2' && anon.data.version === 2 && anon.data.message?.ar, `${label}: an anonymous learner finishes (all right: ${anon?.data.level}); it is not stored`);

    // retake rule: one stored attempt per learner per 7 days
    const c = await register(on.o, 'me');
    const mine = await runAll(on.o, c, 'extend');
    const me = (await call(on.o, '/api/customer/me', {cookie: c})).data;
    ok(mine?.data.stored === true && me.profile.level === 'C2' && me.profile.assessmentDone === true && me.profile.skills.Reading === 90, `${label}: a signed-in learner's result is stored; the profile level and skills come from it, as for v1`);
    const again = await v2(on.o, c, {answers: {}});
    const days = (Date.parse(again.data.retryAt) - Date.now()) / 86400000;
    ok(again.status === 429 && again.data.error === 'retake_too_soon' && days > 6.9 && days <= 7 && Number(again.retryAfter) > 6.9 * 86400 && again.data.message.en === `You can take the placement test again after ${learnerDay(Date.parse(again.data.retryAt))}.` && again.data.message.ar === `يمكنك إعادة اختبار تحديد المستوى بعد ${learnerDay(Date.parse(again.data.retryAt))}.`, `${label}: retake within 7 days: 429 with retryAt ${again.data.retryAt?.slice(0, 10)} (in ${days.toFixed(2)} days) and Retry-After`);
    const full = await v2(on.o, c, {answers: allRight(`${me.user.id}:1`)});
    const hist = (await call(on.o, '/api/customer/learning/assessments', {cookie: c})).data.assessments;
    ok(full.status === 429 && hist.length === 1, `${label}: a blocked complete attempt stores nothing (1 row)`);
    // parallel: several complete attempts at once store exactly one row
    const pc = await register(on.o, 'par');
    const pid = (await call(on.o, '/api/customer/me', {cookie: pc})).data.user.id;
    const par = await Promise.all([...Array(6)].map(() => v2(on.o, pc, {answers: allRight(`${pid}:0`)})));
    const ph = (await call(on.o, '/api/customer/learning/assessments', {cookie: pc})).data.assessments;
    ok(par.filter(r => r.status === 200 && r.data.stored === true).length === 1 && par.filter(r => r.status === 429).length === 5 && ph.length === 1, `${label}: 6 parallel complete attempts: exactly one stored (${par.map(r => r.status).join(',')}; rows ${ph.length})`);

    // level override by an admin: role check, reason required, audit row
    const login = async email => (await call(on.o, '/api/admin/auth/login', {method: 'POST', body: {email, password: PW}})).cookie;
    const owner = await login(ownerEmail);
    await call(on.o, '/api/admin/auth/step-up', {method: 'POST', cookie: owner, body: {password: PW}});
    const supEmail = `support-${RUN}@example.com`;
    ok((await call(on.o, '/api/admin/admins', {method: 'POST', cookie: owner, body: {email: supEmail, name: 'Support person', role: 'support', password: PW, reason: 'placement test account'}})).status === 201, `${label}: support account created`);
    const support = await login(supEmail);
    const uid = me.user.id, url = `/api/admin/users/${uid}/placement-level`;
    ok((await call(on.o, url, {method: 'POST', cookie: support, body: {level: 'B1', reason: 'teacher-interview'}})).status === 403, `${label}: override: a support admin (no users.write) gets 403`);
    ok((await call(on.o, url, {method: 'POST', body: {level: 'B1', reason: 'teacher-interview'}})).status === 401, `${label}: override: no admin session -> 401`);
    const noReason = await call(on.o, url, {method: 'POST', cookie: owner, body: {level: 'B1'}});
    ok(noReason.status === 400 && /reason/i.test(noReason.data.error), `${label}: override: the reason is required (400)`);
    const bad = await Promise.all([{reason: 'teacher interview'}, {reason: 'data-error', note: 'typo in score'}, {reason: 'other'}, {reason: 'other', note: 'x'.repeat(201)}].map(b => call(on.o, url, {method: 'POST', cookie: owner, body: {level: 'B1', ...b}})));
    ok(bad.every(r => r.status === 400), `${label}: override: free text, a note with a listed reason, "other" without a note and a note over 200 characters are refused (${bad.map(r => r.status).join(',')})`);
    // a fresh admin session without the step-up (re-entered password) is refused
    const fresh = await login(ownerEmail);
    const noStep = await call(on.o, url, {method: 'POST', cookie: fresh, body: {level: 'B1', reason: 'teacher-interview'}});
    ok(noStep.status === 403 && noStep.data.stepUp === true, `${label}: override: without a fresh step-up -> 403 (stepUp)`);
    ok((await call(on.o, url, {method: 'POST', cookie: owner, body: {level: 'D9', reason: 'teacher-interview'}})).status === 400, `${label}: override: an unknown level is refused (400)`);
    const ov = await call(on.o, url, {method: 'POST', cookie: owner, body: {level: 'B1', reason: 'teacher-interview'}});
    const sk = await call(on.o, url, {method: 'POST', cookie: owner, body: {level: 'A2', skill: 'Reading', reason: 'other', note: 'reading check with teacher'}});
    const me2 = (await call(on.o, '/api/customer/me', {cookie: c})).data.profile;
    ok(ov.status === 200 && ov.data.placement.level === 'B1' && sk.status === 200 && sk.data.placement.skillLevels.Reading === 'A2' && me2.level === 'B1' && me2.skills.Reading === 46, `${label}: override: the overall level (C2 -> B1) and one skill (Reading C2 -> A2) change what the learner's profile shows`);
    const auditRows = (await call(on.o, '/api/admin/audit?event=placement_level_overridden', {cookie: owner})).data.items || [];
    const a1 = auditRows.find(e => e.meta?.to === 'B1'), a2 = auditRows.find(e => e.meta?.skill === 'Reading');
    ok(auditRows.length === 2 && a1?.actor?.type === 'admin' && a1.target?.id === uid && a1.meta.from === 'C2' && a1.meta.reason === 'teacher-interview' && !('note' in a1.meta) && a2?.meta.reason === 'other' && a2.meta.note === 'reading check with teacher' && a2?.meta.from === 'C2' && a2.meta.to === 'A2', `${label}: override: each writes an audit row (who, learner, old level, new level, reason)`);
    // privacy: the learner's own rows carry no admin id and no reason; only the audit row has them
    const ownRows = (await call(on.o, '/api/customer/learning/assessments', {cookie: c})).data.assessments;
    const exp = JSON.stringify((await call(on.o, '/api/customer/export', {cookie: c})).data);
    const adminId = a1?.actor?.id;
    const ovRow = ownRows.find(r => r.kind === 'placement-override');
    ok(ovRow && Object.keys(ovRow.result.override).sort().join() === 'at,basedOn,from,skill,to' && !JSON.stringify(ownRows).includes('teacher-interview') && !JSON.stringify(ownRows).includes('reading check') && !JSON.stringify(ownRows).includes('"by"') && !(adminId && JSON.stringify(ownRows).includes(adminId)),
      `${label}: privacy: the learner's assessments hold only from, to, skill, at and basedOn (no admin, no reason)`);
    ok(exp.includes('placement-override') && !exp.includes('teacher-interview') && !exp.includes('reading check with teacher') && !exp.includes('"by"') && !(adminId && exp.includes(adminId)), `${label}: privacy: the data export has no reason and no admin id`);
    const nobody = await register(on.o, 'none');
    const nid = (await call(on.o, '/api/customer/me', {cookie: nobody})).data.user.id;
    ok((await call(on.o, `/api/admin/users/${nid}/placement-level`, {method: 'POST', cookie: owner, body: {level: 'B1', reason: 'teacher-interview'}})).status === 409, `${label}: override: a learner with no placement result -> 409`);
    ok((await v2(on.o, c, {answers: {}})).status === 429, `${label}: an override does not reset the retake rule`);
    await stopServer(on.child);

    // an expired step-up: the override is refused again once ADMIN_STEP_UP_MS has passed
    const expSrv = await start({PLACEMENT_V2: 'true', ADMIN_STEP_UP_MS: '3000'});
    const eLogin = (await call(expSrv.o, '/api/admin/auth/login', {method: 'POST', body: {email: ownerEmail, password: PW}})).cookie;
    await call(expSrv.o, '/api/admin/auth/step-up', {method: 'POST', cookie: eLogin, body: {password: PW}});
    const freshUp = await call(expSrv.o, '/api/admin/users/no-such-user/placement-level', {method: 'POST', cookie: eLogin, body: {level: 'B1', reason: 'teacher-interview'}});
    await sleep(3300);
    const stale = await call(expSrv.o, '/api/admin/users/no-such-user/placement-level', {method: 'POST', cookie: eLogin, body: {level: 'B1', reason: 'teacher-interview'}});
    ok(freshUp.status === 404 && stale.status === 403 && stale.data.stepUp === true, `${label}: override: a fresh step-up passes (then 404 for an unknown learner); once it has expired -> 403 stepUp (${freshUp.status}, ${stale.status})`);
    await stopServer(expSrv.child);
  } finally {
    for (const p of procs) try { p.kill(); } catch {}
    await sleep(300);
    await rm(dir, {recursive: true, force: true, maxRetries: 5, retryDelay: 200});
  }
}
await apiSuite('default', {DATABASE_URL: ''});
if (process.env.DATABASE_URL) {
  const {default: pg} = await import('pg');
  const admin = new pg.Client({connectionString: process.env.DATABASE_URL}); await admin.connect();
  const name = 'usam_place_' + Date.now();
  await admin.query(`CREATE DATABASE ${name}`);
  const u = new URL(process.env.DATABASE_URL); u.pathname = '/' + name;
  try { await apiSuite('postgres', {DATABASE_URL: u.toString()}); }
  finally { await admin.query(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`); await admin.end(); }
} else console.log('  (DATABASE_URL not set: the API checks also run on PostgreSQL in CI)');

if (failures) { console.error(`\nPlacement v2 tests FAILED (${failures}).`); process.exit(1); }
console.log('\nPlacement v2 tests passed.');
process.exit(0);
