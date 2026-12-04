// FEA-10: session report (server/sessionreport.js and GET /api/customer/learning/sessions/:id/report): the report
// matches the stored session, own learner only, read-only, behind SESSION_REPORT, English and Arabic text.
import {spawn} from 'node:child_process';
import {mkdtemp, rm, readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {freePort, stopServer} from './helpers.mjs';
import * as S from '../server/sessionreport.js';

let failures = 0;
const ok = (c, m) => { if (c) console.log('  PASS:', m); else { console.error('  FAIL:', m); failures++; } };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const AR = /[\u0600-\u06FF]/;

console.log('-- report from a stored session');
{
  const earlier = [{id: 'e1', kind: 'story', words: ['gate', 'Platform'], metrics: {patterns: ['articles', 'made-up']}}];
  const activity = {id: 'a2', kind: 'story', ref: 'story', title: 'The last train', words: ['gate', 'ticket', 'platform', 'luggage'], metrics: {score: 80, patterns: ['articles', 'spelling']}, createdAt: '2026-12-07T08:00:00.000Z'};
  const r = S.buildSessionReport({activity, earlier, model: {skills: {reading: {estimate: 64, confidence: 0.4}}}, next: {kind: 'writing', minutes: 10, reason: {why: 'weak-skill'}}});
  ok(r.newWords.join() === 'ticket,luggage', `new words are the session's words never seen in an earlier session (${r.newWords.join(', ')})`);
  ok(r.repeatedErrors.length === 1 && r.repeatedErrors[0].id === 'articles' && r.repeatedErrors[0].sessionsBefore === 1 && r.repeatedErrors[0].name.ar, 'errors seen before: only patterns also stored in an earlier session (articles, not spelling), with English and Arabic names');
  ok(r.skills.map(s => s.skill).join() === 'reading,listening' && r.skills.every(s => s.score === 80 && s.evidence.activityId === 'a2' && s.evidence.scored) && r.skills[0].estimate.value === 64, 'skills: the session kind\'s skills, with its stored score (80%) as evidence and the current estimate');
  ok(r.next.kind === 'writing' && r.next.kindName.ar && r.session.id === 'a2' && r.text.lines.score.en === 'Score in this session: 80%' && r.text.lines.score.ar === 'نتيجتك في هذه الجلسة: 80%', 'the next session and the score line in both languages');
  const pr = S.buildSessionReport({activity: {id: 'p', kind: 'pronunciation', ref: 'pronunciation', words: ['three', 'think'], metrics: {score: 0.5, pronunciationTargets: ['Weather', 'three']}}});
  ok(pr.pronunciationTargets.join() === 'weather,three,think', `pronunciation targets: the session's own targets, plus its words when the score is under 70% (${pr.pronunciationTargets.join(', ')})`);
  const good = S.buildSessionReport({activity: {id: 'p', kind: 'pronunciation', ref: 'pronunciation', words: ['three'], metrics: {score: 0.9}}});
  ok(good.pronunciationTargets.length === 0 && good.text.lines.pronunciation === S.TEXT.noPronunciation, 'a pronunciation session at 90% gives no targets');
  const empty = S.buildSessionReport({activity: {id: 'x', kind: 'coach', ref: 'coach', title: 'Coach', words: [], metrics: {}}});
  ok(empty.newWords.length === 0 && empty.repeatedErrors.length === 0 && empty.pronunciationTargets.length === 0 && empty.skills.every(s => s.score === null && !s.evidence.scored) && empty.next === null
    && empty.text.lines.score === S.TEXT.unscored && empty.text.lines.newWords === S.TEXT.noNewWords && empty.text.lines.repeatedErrors === S.TEXT.noRepeated, 'an empty session: no words, no errors, no targets, unscored, with the "none" lines');
}

console.log('-- English and Arabic text');
{
  const all = [];
  const walk = o => { if (o && typeof o === 'object' && 'en' in o && 'ar' in o) all.push(o); else if (o && typeof o === 'object') Object.values(o).forEach(walk); };
  walk(S.TEXT);
  ok(all.length >= 30 && all.every(t => t.en && AR.test(t.ar) && !AR.test(t.en)), `every learner-facing text has English and Arabic (${all.length} texts)`);
  ok(Object.isFrozen(S.TEXT) && all.every(Object.isFrozen), 'the text is deep-frozen');
  ok(!all.some(t => /certif|fluen|guarantee/i.test(t.en) || /شهادة معتمدة|طلاقة|نضمن/.test(t.ar)) && S.TEXT.note.en.includes('not a test result'), 'the report promises nothing and says it is not a test result');
  const doc = await readFile(new URL('../docs/SESSION_REPORT.md', import.meta.url), 'utf8');
  ok(/SESSION_REPORT=true/.test(doc) && doc.includes(S.TEXT.note.ar) && doc.includes(S.TEXT.unscored.ar) && /default taken, owner may change/i.test(doc), 'docs/SESSION_REPORT.md: the flag, the Arabic text and the defaults');
}

console.log('-- API');
{
  const dir = await mkdtemp(join(tmpdir(), 'usam-report-'));
  const procs = [];
  const baseEnv = {...process.env, NODE_ENV: 'test', REDIS_URL: '', RATE_LIMIT_PREFIX: 'rep' + Date.now(), AUTH_IP_LIMIT: '1000', AUTH_EMAIL_LIMIT: '1000', LEADS_FILE: join(dir, 'l.jsonl'), CUSTOMER_DB_FILE: join(dir, 'db.json'), DATABASE_URL: '', ACCESS_ENFORCEMENT: 'open'};
  delete baseEnv.SESSION_REPORT;
  const start = async env => {
    const port = await freePort();
    const child = spawn(process.execPath, ['server/index.js'], {env: {...baseEnv, ...env, PORT: String(port)}, stdio: ['ignore', 'ignore', 'pipe', 'ipc']});
    procs.push(child);
    const o = `http://127.0.0.1:${port}`;
    for (let i = 0; i < 300; i++) { try { if ((await fetch(o + '/api/health')).ok) return {o, child}; } catch {} if (child.exitCode !== null) break; await sleep(100); }
    throw Error('server did not start');
  };
  const call = async (o, p, {method = 'GET', body, cookie} = {}) => { const r = await fetch(o + p, {method, headers: {...(body ? {'Content-Type': 'application/json'} : {}), ...(cookie ? {Cookie: cookie} : {})}, body: body ? JSON.stringify(body) : undefined}); let data = {}; try { data = await r.json(); } catch {} return {status: r.status, data, cookie: (r.headers.get('set-cookie') || '').split(';')[0]}; };
  const register = async o => (await call(o, '/api/customer/register', {method: 'POST', body: {name: 'Report Learner', email: `rep-${Date.now()}-${Math.random().toString(36).slice(2, 6)}@example.com`, phone: '01000000000', password: 'correct-horse-battery-staple'}})).cookie;
  const act = async (o, cookie, body) => (await call(o, '/api/customer/learning/activities', {method: 'POST', cookie, body})).data.activity;
  const report = (o, cookie, id) => call(o, `/api/customer/learning/sessions/${id}/report`, {cookie});
  try {
    const off = await start({});
    const c0 = await register(off.o);
    const a0 = await act(off.o, c0, {ref: 'story', title: 'The last train', words: ['gate']});
    ok((await report(off.o, c0, a0.id)).status === 404 && (await report(off.o, null, a0.id)).status === 404, 'flag off: the report route is 404, signed in or not');
    await stopServer(off.child);

    const on = await start({SESSION_REPORT: 'true'});
    const A = await register(on.o), B = await register(on.o);
    const s1 = await act(on.o, A, {ref: 'story', title: 'The last train', words: ['gate', 'platform'], metrics: {patterns: ['articles']}});
    await sleep(5);
    const s2 = await act(on.o, A, {ref: 'story', title: 'The night bus', words: ['gate', 'ticket', 'luggage'], metrics: {score: 75, patterns: ['articles', 'spelling']}});
    ok((await report(on.o, null, s2.id)).status === 401, 'flag on: signed out -> 401');
    const before = JSON.stringify((await call(on.o, '/api/customer/learning/history', {cookie: A})).data);
    const r = await report(on.o, A, s2.id);
    const after = JSON.stringify((await call(on.o, '/api/customer/learning/history', {cookie: A})).data);
    const stored = (await call(on.o, '/api/customer/learning/history', {cookie: A})).data.items.find(i => i.id === s2.id);
    const rep = r.data.report;
    ok(r.status === 200 && rep.session.id === s2.id && rep.session.title === 'The night bus' && rep.newWords.join() === 'ticket,luggage' && rep.repeatedErrors.map(e => e.id).join() === 'articles' && rep.skills.every(s => s.score === 75),
      `the report matches the stored sessions: new words ${rep?.newWords?.join(', ')}, repeated error articles, score 75%`);
    ok(stored && stored.words.filter(w => !['gate', 'platform'].includes(w)).join() === rep.newWords.join(), 'new words equal the stored words of this session minus the earlier session\'s words');
    ok(rep.next && rep.next.kindName?.ar && rep.text.title.ar === 'تقرير الجلسة', 'the report has a next session and the Arabic text');
    ok(before === after, 'reading the report writes nothing');
    const r1 = (await report(on.o, A, s1.id)).data.report;
    ok(r1.newWords.join() === 'gate,platform' && r1.repeatedErrors.length === 0, 'the first session: all its words are new, nothing repeated');
    // two learners: B cannot read A's session; B's own report knows nothing of A
    ok((await report(on.o, B, s2.id)).status === 404, "another learner's session id is 404 (own learner only)");
    const b1 = await act(on.o, B, {ref: 'story', title: 'The last train', words: ['gate', 'platform']});
    const rb = (await report(on.o, B, b1.id)).data.report;
    ok(rb.newWords.join() === 'gate,platform' && rb.repeatedErrors.length === 0, "learner B's report ignores learner A's sessions");
    // an empty session
    const e = await act(on.o, B, {ref: 'coach', title: 'Quick chat'});
    const re = await report(on.o, B, e.id);
    ok(re.status === 200 && re.data.report.newWords.length === 0 && re.data.report.repeatedErrors.length === 0 && re.data.report.pronunciationTargets.length === 0 && re.data.report.text.lines.score.en === S.TEXT.unscored.en, 'an empty session (no words, no metrics) gives an empty report with the "none" lines');
    ok((await report(on.o, A, 'not-a-real-id!')).status === 404 && (await report(on.o, A, '00000000-0000-0000-0000-000000000000')).status === 404, 'a malformed or unknown id is 404');
    await stopServer(on.child);
  } finally {
    for (const p of procs) try { p.kill(); } catch {}
    await sleep(300);
    await rm(dir, {recursive: true, force: true, maxRetries: 5, retryDelay: 200});
  }
}

if (failures) { console.error(`\nSession report tests FAILED (${failures}).`); process.exit(1); }
console.log('\nSession report tests passed.');
process.exit(0);
