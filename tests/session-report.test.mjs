// FEA-10: session report (server/sessionreport.js and GET /api/customer/learning/sessions/:id/report): the report
// matches the stored session, own learner only, read-only, behind SESSION_REPORT, English and Arabic text.
import {spawn} from 'node:child_process';
import {mkdtemp, rm, readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {freePort, stopServer} from './helpers.mjs';
import * as S from '../server/sessionreport.js';
import {createDb} from '../server/db/index.js';
import * as repo from '../server/db/repo.js';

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
  ok(r.skills.map(s => s.skill).join() === 'reading' && r.skills.every(s => s.score === 80 && s.evidence.activityId === 'a2' && s.evidence.scored && s.evidence.alsoPractised.join() === 'listening') && r.skills[0].estimate.value === 64, 'skills: only the kind\'s main skills (weight 0.5 or more; story = reading), with the stored score (80%) as evidence; listening only inside the evidence');
  const kinds = k => S.buildSessionReport({activity: {id: 'k', kind: k, ref: k, words: [], metrics: {}}}).skills.map(x => x.skill).join();
  ok(kinds('simulation') === 'spoken-interaction' && kinds('coach') === 'online-interaction,writing' && kinds('writing') === 'writing' && kinds('pronunciation') === 'spoken-production', 'simulation = spoken interaction, coach = online interaction and writing; lighter skills are left out');
  ok(r.text.lines.newWordsScope.en.includes('500') && r.text.lines.newWordsScope.ar.includes('500 جلسة'), 'the "new words" note says it compares with up to 500 earlier sessions');
  ok(r.next.kind === 'writing' && r.next.kindName.ar && r.session.id === 'a2' && r.text.lines.score.en === 'Score in this session: 80%' && r.text.lines.score.ar === 'نتيجتك في هذه الجلسة: 80%', 'the next session and the score line in both languages');
  const pr = S.buildSessionReport({activity: {id: 'p', kind: 'pronunciation', ref: 'pronunciation', words: ['three', 'think'], metrics: {score: 0.5, pronunciationTargets: ['Weather', 'three']}}});
  ok(pr.pronunciationTargets.join() === 'weather,three,think', `pronunciation targets: the session's own targets, plus its words when the score is under 70% (${pr.pronunciationTargets.join(', ')})`);
  const edge = v => S.buildSessionReport({activity: {id: 'p', kind: 'pronunciation', ref: 'pronunciation', words: ['three'], metrics: {score: v}}});
  ok(edge(0.695).skills[0].score === 70 && edge(0.695).pronunciationTargets.length === 0 && edge(0.694).skills[0].score === 69 && edge(0.694).pronunciationTargets.join() === 'three' && edge(0.695).text.lines.score.en === 'Score in this session: 70%',
    'the 70% rule uses the shown whole percentage: 0.695 shows 70% and is not under; 0.694 shows 69% and is');
  const good = S.buildSessionReport({activity: {id: 'p', kind: 'pronunciation', ref: 'pronunciation', words: ['three'], metrics: {score: 0.9}}});
  ok(good.pronunciationTargets.length === 0 && good.text.lines.pronunciation === S.TEXT.noPronunciation, 'a pronunciation session at 90% gives no targets');
  const empty = S.buildSessionReport({activity: {id: 'x', kind: 'coach', ref: 'coach', title: 'Coach', words: [], metrics: {}}});
  ok(empty.newWords.length === 0 && empty.repeatedErrors.length === 0 && empty.pronunciationTargets.length === 0 && empty.skills.every(s => s.score === null && !s.evidence.scored) && empty.next === null
    && empty.text.lines.score === S.TEXT.unscored && empty.text.lines.newWords === S.TEXT.noNewWords && empty.text.lines.repeatedErrors === S.TEXT.noRepeated, 'an empty session: no words, no errors, no targets, unscored, with the "none" lines');
}

console.log('-- lows (row 51b)');
{
  ok(S.TEXT.newWordsScope.en === 'New means the word did not appear in your earlier sessions (we compare up to your last 500).' && S.TEXT.newWordsScope.ar === 'الكلمة الجديدة هي التي لم تظهر في جلساتك السابقة (نقارن بآخر 500 جلسة).', 'the new-words note wording (English and Arabic)');
  ok(S.TEXT.repeated.en === 'Mistakes to keep working on' && S.TEXT.repeated.ar === 'أخطاء نواصل العمل عليها', 'the heading is "Mistakes to keep working on" / «أخطاء نواصل العمل عليها»');
  const ar = S.buildSessionReport({activity: {id: 'x', kind: 'story', ref: 'story', words: ['اهلا', 'مدرسة', 'مستشفى', 'Café'], metrics: {}}, earlier: [{id: 'e', words: ['أَهْلًا', 'مدرسـة', 'مستشفي', 'café']}]});
  ok(ar.newWords.length === 0 && S.cleanWord('إِسْتِقْبَال') === 'استقبال', `Arabic words compare without tashkeel, tatweel, alef or ya forms (new: ${ar.newWords.join(', ') || 'none'})`);
  const both = S.buildSessionReport({activity: {id: 'p', kind: 'pronunciation', ref: 'pronunciation', words: ['three'], metrics: {score: 0.5, pronunciationTargets: ['weather']}}});
  const marked = S.buildSessionReport({activity: {id: 'p', kind: 'pronunciation', ref: 'pronunciation', words: ['three'], metrics: {score: 0.9, pronunciationTargets: ['weather']}}});
  ok(both.text.lines.pronunciationReasons.length === 2 && both.text.lines.pronunciationReasons[1] === S.TEXT.pronunciationLow && marked.text.lines.pronunciationReasons.length === 1 && marked.text.lines.pronunciationReasons[0] === S.TEXT.pronunciationMarked && !('pronunciationReasons' in S.buildSessionReport({activity: {id: 'q', kind: 'coach', ref: 'coach', words: [], metrics: {}}}).text.lines), 'pronunciation targets come with a reason line (marked in the session, or a score under 70%)');
  // same-timestamp ties: (created_at, id), not created_at alone
  const db = await createDb({databaseUrl: '', dataDir: 'memory://'});
  try {
    await db.tx(q => repo.users.create(q, {id: 'u-tie', email: 'tie@example.com', name: 'Tie', password: 'x'}));
    const at = '2026-12-07T08:00:00.000Z';
    const mk = (id, words) => db.tx(q => repo.learning.insertActivity(q, {id, userId: 'u-tie', clientId: null, ref: 'story', kind: 'story', title: 'T', skill: 'Reading', words, summary: '', metrics: {}, xp: 0, day: '2026-12-07', createdAt: at}));
    await mk('00000000-0000-4000-8000-00000000000a', ['gate']);
    await mk('00000000-0000-4000-8000-00000000000b', ['gate', 'ticket']);
    const a = await repo.learning.activityById(db, 'u-tie', '00000000-0000-4000-8000-00000000000a'), b = await repo.learning.activityById(db, 'u-tie', '00000000-0000-4000-8000-00000000000b');
    const beforeA = await repo.learning.activitiesBefore(db, 'u-tie', a.createdAt, a.id, 500), beforeB = await repo.learning.activitiesBefore(db, 'u-tie', b.createdAt, b.id, 500);
    ok(beforeA.length === 0 && beforeB.length === 1 && beforeB[0].id === a.id && S.buildSessionReport({activity: b, earlier: beforeB}).newWords.join() === 'ticket', 'two sessions with the same time: the one with the smaller id counts as earlier, so the later report knows its words');
  } finally { await db.close(); }
}

console.log('-- English and Arabic text');
{
  const all = [];
  const walk = o => { if (o && typeof o === 'object' && 'en' in o && 'ar' in o) all.push(o); else if (o && typeof o === 'object') Object.values(o).forEach(walk); };
  walk(S.TEXT);
  ok(all.length >= 30 && all.every(t => t.en && AR.test(t.ar) && !AR.test(t.en)), `every learner-facing text has English and Arabic (${all.length} texts)`);
  ok(Object.isFrozen(S.TEXT) && all.every(Object.isFrozen), 'the text is deep-frozen');
  const N = S.TEXT.skillNames, H = S.TEXT.skillHints;
  ok(N.strategies.en === 'Communication strategies' && N.strategies.ar === 'استراتيجيات التواصل' && N.mediation.ar === 'الوساطة اللغوية' && H.mediation.en === 'explaining between people or languages' && H.mediation.ar === 'الشرح بين الأشخاص أو اللغات' && N['spoken-interaction'].ar === 'الحوار مع الآخرين' && N['spoken-production'].ar === 'التحدث', 'skill names: communication strategies, الوساطة اللغوية with its hint, الحوار مع الآخرين apart from التحدث');
  ok(S.TEXT.scored.en.endsWith('{score}') && S.TEXT.scored.ar.endsWith('{score}'), '{score} carries the number and its % sign, so the screen wraps them in one left-to-right span');
  ok(!all.some(t => /certif|fluen|guarantee/i.test(t.en) || /شهادة معتمدة|طلاقة|نضمن/.test(t.ar)) && S.TEXT.note.en.includes('not a test result'), 'the report promises nothing and says it is not a test result');
  const doc = await readFile(new URL('../docs/SESSION_REPORT.md', import.meta.url), 'utf8');
  ok(doc.includes(`${all.length} strings`) && /left-to-right span/.test(doc) && doc.includes('{score}'), `the doc gives the true string count (${all.length}) and the left-to-right note for {score}`);
  ok(/SESSION_REPORT=true/.test(doc) && doc.includes(S.TEXT.note.ar) && doc.includes(S.TEXT.unscored.ar) && /default taken, owner may change/i.test(doc), 'docs/SESSION_REPORT.md: the flag, the Arabic text and the defaults');
}

console.log('-- API');
{
  const dir = await mkdtemp(join(tmpdir(), 'usam-report-'));
  const procs = [];
  const baseEnv = {...process.env, NODE_ENV: 'test', REDIS_URL: '', RATE_LIMIT_PREFIX: 'rep' + Date.now(), AUTH_IP_LIMIT: '1000', AUTH_EMAIL_LIMIT: '1000', LEADS_FILE: join(dir, 'l.jsonl'), CUSTOMER_DB_FILE: join(dir, 'db.json'), DATABASE_URL: '', ACCESS_ENFORCEMENT: 'open'};
  delete baseEnv.SESSION_REPORT; delete baseEnv.SESSION_REPORT_RATE_LIMIT;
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
    const offRes = await fetch(off.o + '/api/customer/learning/sessions/00000000-0000-4000-8000-000000000000/report');
    ok(offRes.status === 404 && offRes.headers.get('cache-control') === 'no-store', 'flag off: the 404 is no-store');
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
    const ids = ['not-a-real-id!', 'aaaaaaaa', 'deadbeef-dead', `${s2.id}x`, s2.id.replace(/-/g, ''), '00000000-0000-0000-0000-000000000000'];
    const idr = await Promise.all(ids.map(i => report(on.o, A, encodeURIComponent(i))));
    ok(idr.every(x => x.status === 404), `a non-UUID or unknown id is 404, never 500 (${idr.map(x => x.status).join(',')})`);
    const nf = await fetch(on.o + '/api/customer/learning/sessions/00000000-0000-4000-8000-000000000000/report', {headers: {Cookie: A}});
    ok(nf.status === 404 && nf.headers.get('cache-control') === 'no-store', 'flag on: an unknown session 404 is no-store');
    await stopServer(on.child);

    // rate limit: its own prefix, per learner
    const lim = await start({SESSION_REPORT: 'true', SESSION_REPORT_RATE_LIMIT: '3'});
    const L1 = await register(lim.o);
    const ls = await act(lim.o, L1, {ref: 'story', title: 'Limit', words: ['gate']});
    const tries = [];
    for (let i = 0; i < 4; i++) tries.push(await fetch(lim.o + `/api/customer/learning/sessions/${ls.id}/report`, {headers: {Cookie: L1}}));
    ok(tries.slice(0, 3).every(r => r.status === 200) && tries[3].status === 429 && Number(tries[3].headers.get('retry-after')) > 0 && tries[3].headers.get('cache-control') === 'no-store', `rate limit: the 4th report in the window gets 429 with Retry-After (limit 3 for the test; ${tries.map(r => r.status).join(',')})`);
    ok((await call(lim.o, '/api/customer/me', {cookie: L1})).status === 200 && (await call(lim.o, '/api/customer/learning/history', {cookie: L1})).status === 200, 'rate limit: other routes are not limited by it (own key prefix)');
    const L2 = await register(lim.o), ls2 = await act(lim.o, L2, {ref: 'story', title: 'Limit 2', words: ['gate']});
    ok((await report(lim.o, L2, ls2.id)).status === 200, 'rate limit: another learner has their own count');
    await stopServer(lim.child);
  } finally {
    for (const p of procs) try { p.kill(); } catch {}
    await sleep(300);
    await rm(dir, {recursive: true, force: true, maxRetries: 5, retryDelay: 200});
  }
}

if (failures) { console.error(`\nSession report tests FAILED (${failures}).`); process.exit(1); }
console.log('\nSession report tests passed.');
process.exit(0);
