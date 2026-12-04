// FEA-11: points ledger (migration 014, server/points.js) behind POINTS_LEDGER: anti-farming (once per source, daily
// caps), configurable rules, separate from money, manual change with reason, step-up and audit, own learner only.
import {spawn} from 'node:child_process';
import {mkdtemp, rm, readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomBytes} from 'node:crypto';
import {freePort, stopServer} from './helpers.mjs';
import * as Pt from '../server/points.js';
import {createDb} from '../server/db/index.js';
import * as repo from '../server/db/repo.js';

let failures = 0;
const ok = (c, m) => { if (c) console.log('  PASS:', m); else { console.error('  FAIL:', m); failures++; } };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const ON = {POINTS_LEDGER: 'true'};

console.log('-- rules');
{
  const d = Pt.rulesFrom({});
  ok(d.practice.points === 10 && d.practice.dailyCap === 10 && d.retrieval.points === 2 && d.speaking.points === 15 && d['pronunciation-improved'].points === 20, 'default rules: practice 10 (10 a day), speaking 15 (3), improved pronunciation 20 (2), retrieval 2 (50)');
  const o = Pt.rulesFrom({POINTS_RULES: JSON.stringify({practice: {points: 5, dailyCap: 3}, retrieval: {points: -1, dailyCap: 'x'}, madeUp: {points: 99}})});
  ok(o.practice.points === 5 && o.practice.dailyCap === 3 && o.retrieval.points === 2 && o.retrieval.dailyCap === 50 && !('madeUp' in o) && Pt.rulesFrom({POINTS_RULES: '{bad'}).practice.points === 10, 'POINTS_RULES changes known rules with positive whole numbers only; bad values and unknown rules are ignored');
  const big = Pt.rulesFrom({POINTS_RULES: JSON.stringify({practice: {points: 1e12, dailyCap: 3}, speaking: {points: 5, dailyCap: 500}, retrieval: {points: '5'}, 'pronunciation-improved': {points: 100000, dailyCap: 100}})});
  ok(big.practice.points === 10 && big.practice.dailyCap === 10 && big.speaking.points === 15 && big.speaking.dailyCap === 3 && big.retrieval.points === 2 && big['pronunciation-improved'].points === 100000 && big['pronunciation-improved'].dailyCap === 100,
    'POINTS_RULES: points above 100000, a cap above 100 or a string make that rule keep its default as a whole; the maximums themselves are allowed');
  ok([true, [5], '5', 2.5, null, {}, 1e5].every(d => Pt.manualFrom({delta: d, reason: 'goodwill'}).error) && Pt.manualFrom({delta: -7, reason: 'correction'}).delta === -7, 'a manual delta must be a real JSON whole number: true, [5], "5", 2.5 are refused');
  ok(Pt.pointsLedgerEnabled({}) === false && Pt.pointsLedgerEnabled(ON) === true, 'POINTS_LEDGER is off by default');
  const stripped = Pt.manualFrom({delta: 3, reason: 'other', note: 'a\u061Cb\u0085c\u2060d\u206Fe\u202Ef\u0007g'}).note;
  ok(stripped === 'a b c d e f g', `the note loses U+061C, C1 controls, U+2060-U+206F, bidi and C0 characters (${JSON.stringify(stripped)})`);
  ok(Pt.manualFrom({delta: 50, reason: 'goodwill'}).delta === 50 && Pt.manualFrom({delta: 0, reason: 'goodwill'}).error && Pt.manualFrom({delta: 2.5, reason: 'goodwill'}).error && Pt.manualFrom({delta: 20000, reason: 'goodwill'}).error && Pt.manualFrom({delta: 5, reason: 'because'}).error && Pt.manualFrom({delta: 5, reason: 'goodwill', note: 'x y z'}).error && Pt.manualFrom({delta: 5, reason: 'other'}).error && Pt.manualFrom({delta: -5, reason: 'other', note: 'typo \u202Efix'}).note === 'typo fix',
    'a manual change: a whole delta (not 0, at most 10000), a reason from the list, a note only with "other" (control characters removed)');
}

console.log('-- ledger (embedded database)');
{
  const db = await createDb({databaseUrl: '', dataDir: 'memory://'});
  try {
    const cols = (await db.query("SELECT column_name FROM information_schema.columns WHERE table_name = 'points_ledger' ORDER BY ordinal_position")).rows.map(r => r.column_name);
    ok(db.applied.includes('014_points_ledger.sql') && cols.join() === 'id,user_id,delta,rule,source,day,actor,reason,created_at', `migration 014 creates points_ledger (${cols.join(', ')})`);
    ok(!cols.some(c => /amount|currency|piastre|price|wallet|order/.test(c)), 'separate from money: no amount, currency, wallet or order column');
    const uid = 'u-pts';
    await db.tx(q => repo.users.create(q, {id: uid, email: 'pts@example.com', name: 'Pts', password: 'x'}));
    const day = '2026-12-07', now = Date.parse('2026-12-07T08:00:00Z');
    const act = (ref, extra = {}) => ({id: 'a-' + Math.random().toString(36).slice(2), ref, kind: extra.kind || 'story', metrics: extra.metrics || {}, createdAt: new Date(extra.at ?? now).toISOString()});
    ok((await db.tx(q => Pt.awardActivity(q, {userId: uid, activity: act('story'), day, now, env: {}}))).length === 0 && await Pt.balance(db, uid) === 0, 'flag off: no points, no row');
    const first = await db.tx(q => Pt.awardActivity(q, {userId: uid, activity: act('story'), day, now, env: ON}));
    const again = await db.tx(q => Pt.awardActivity(q, {userId: uid, activity: act('story'), day, now, env: ON}));
    ok(first.length === 1 && first[0].points === 10 && again.length === 0 && await Pt.balance(db, uid) === 10, 'repeat farming gives nothing: the same activity again on the same day earns no points');
    for (let i = 0; i < 12; i++) await db.tx(q => Pt.awardActivity(q, {userId: uid, activity: act('scene-' + i), day, now, env: ON}));
    const sum = await Pt.summary(db, uid, day, ON);
    ok(sum.today.practice.count === 10 && sum.today.practice.cap === 10 && sum.balance === 100, `the daily cap: at most 10 practice awards a day (${sum.today.practice.count}), balance ${sum.balance}`);
    const nextDay = await db.tx(q => Pt.awardActivity(q, {userId: uid, activity: act('story'), day: '2026-12-08', now: now + 864e5, env: ON}));
    ok(nextDay.length === 1, 'the next learner day, the same activity earns again');
    const r1 = await db.tx(q => Pt.award(q, {userId: uid, rule: 'retrieval', source: 'gate:' + day, day, now, env: ON}));
    const r2 = await db.tx(q => Pt.award(q, {userId: uid, rule: 'retrieval', source: 'gate:' + day, day, now, env: ON}));
    ok(r1?.points === 2 && r2 === null, 'retrieval: once per card per day');
    // pronunciation on a fresh learner (the first one has used today's practice cap)
    const pu = 'u-pts-2';
    await db.tx(q => repo.users.create(q, {id: pu, email: 'pts2@example.com', name: 'Pts2', password: 'x'}));
    const p1 = await db.tx(q => Pt.awardActivity(q, {userId: pu, activity: act('pronunciation', {kind: 'pronunciation', metrics: {score: 60}, at: now}), day, now, env: ON}));
    const p2 = await db.tx(async q => { const a = act('pronunciation', {kind: 'pronunciation', metrics: {score: 80}, at: now + 1000}); await repo.learning.insertActivity(q, {id: a.id, userId: pu, clientId: null, ref: a.ref, kind: a.kind, title: 'P', skill: 'Pronunciation', words: [], summary: '', metrics: a.metrics, xp: 0, day, createdAt: a.createdAt}); return Pt.awardActivity(q, {userId: pu, activity: a, day, now: now + 1000, env: ON}); });
    ok(p1.map(x => x.rule).join() === 'practice,speaking', `a pronunciation activity: practice and speaking (${p1.map(x => x.rule).join(', ')})`);
    // p1 was not stored as an activity, so store one scored 60 before the 80 to compare with
    await db.tx(q => repo.learning.insertActivity(q, {id: 'a-prev', userId: pu, clientId: null, ref: 'pronunciation', kind: 'pronunciation', title: 'P', skill: 'Pronunciation', words: [], summary: '', metrics: {score: 60}, xp: 0, day, createdAt: new Date(now - 1000).toISOString()}));
    const p3 = await db.tx(q => Pt.awardActivity(q, {userId: pu, activity: {id: 'a-new', ref: 'pronunciation', kind: 'pronunciation', metrics: {score: 85}, createdAt: new Date(now + 2000).toISOString()}, day, now: now + 2000, env: ON}));
    const p4 = await db.tx(q => Pt.awardActivity(q, {userId: pu, activity: {id: 'a-low', ref: 'pronunciation', kind: 'pronunciation', metrics: {score: 50}, createdAt: new Date(now + 3000).toISOString()}, day, now: now + 3000, env: ON}));
    ok(p2.length === 0, 'a second pronunciation activity on the same ref and day earns no second practice or speaking award');
    ok(p3.some(x => x.rule === 'pronunciation-improved' && x.points === 20) && !p4.some(x => x.rule === 'pronunciation-improved'), 'a better pronunciation score than the last one on that ref earns improved-pronunciation points; a lower one does not');
    const before = await Pt.balance(db, uid);
    const adj = await db.tx(q => Pt.adjust(q, {userId: uid, delta: -5, reason: 'correction', actor: 'admin-1', day}));
    const tooMuch = await db.tx(q => Pt.adjust(q, {userId: uid, delta: -(before + 100), reason: 'correction', actor: 'admin-1', day}));
    ok(adj.before === before && adj.after === before - 5 && tooMuch.error && await Pt.balance(db, uid) === before - 5, 'a manual change moves the balance; one that would go below 0 is refused');
    const own = await Pt.recent(db, uid);
    ok(own.length > 0 && own.every(r => Object.keys(r).join() === 'rule,delta,day,createdAt'), 'the learner\'s own rows hold rule, delta, day and time only (no admin, no reason)');
    ok((await db.query('SELECT count(*) AS n FROM wallet_ledger')).rows[0].n == 0 && !/wallet|orders|entitlement/.test((await readFile(new URL('../server/points.js', import.meta.url), 'utf8')).split('\n').filter(l => !l.trim().startsWith('//')).join('\n')), 'separate from money: no wallet rows, and points.js never touches wallets, orders or entitlements');
    // down file
    const plain = await createDb({databaseUrl: '', dataDir: 'memory://'});
    try {
      await plain.tx(async q => q.exec(await readFile(new URL('../server/db/migrations-down/014_points_ledger.down.sql', import.meta.url), 'utf8')));
      ok((await plain.query("SELECT 1 FROM information_schema.tables WHERE table_name = 'points_ledger'")).rows.length === 0 && (await plain.query("SELECT 1 FROM schema_migrations WHERE name = '014_points_ledger.sql'")).rows.length === 0, 'the down file removes the table and the migration record');
      ok(JSON.stringify(await Pt.exportRows(plain, 'anyone')) === '{"total":0,"rows":[]}', 'after the down file, the export still works: no points ({total: 0, rows: []})');
    } finally { await plain.close(); }
  } finally { await db.close(); }
}

console.log('-- API');
{
  const rnd = () => randomBytes(24).toString('hex');
  const dir = await mkdtemp(join(tmpdir(), 'usam-pts-'));
  const procs = [], PW = rnd(), RUN = 'pt' + Date.now();
  const baseEnv = {...process.env, NODE_ENV: 'test', REDIS_URL: '', DATABASE_URL: '', RATE_LIMIT_PREFIX: RUN, AUTH_IP_LIMIT: '1000', AUTH_EMAIL_LIMIT: '1000', API_RATE_LIMIT_PER_MIN: '100000', AUDIT_HMAC_KEY: rnd(), ADMIN_MFA_KEY: rnd(), LEADS_FILE: join(dir, 'l.jsonl'), CUSTOMER_DB_FILE: join(dir, 'db.json'), ACCESS_ENFORCEMENT: 'open'};
  delete baseEnv.POINTS_LEDGER; delete baseEnv.POINTS_RULES;
  const start = async env => {
    const port = await freePort();
    const child = spawn(process.execPath, ['server/index.js'], {env: {...baseEnv, ...env, PORT: String(port)}, stdio: ['ignore', 'ignore', 'pipe', 'ipc']});
    procs.push(child);
    const o = `http://127.0.0.1:${port}`;
    for (let i = 0; i < 300; i++) { try { if ((await fetch(o + '/api/health')).ok) return {o, child}; } catch {} if (child.exitCode !== null) break; await sleep(100); }
    throw Error('server did not start');
  };
  const call = async (o, p, {method = 'GET', body, cookie} = {}) => { const r = await fetch(o + p, {method, headers: {...(body ? {'Content-Type': 'application/json'} : {}), ...(cookie ? {Cookie: cookie} : {})}, body: body ? JSON.stringify(body) : undefined}); let data = {}; try { data = await r.json(); } catch {} return {status: r.status, data, cookie: (r.headers.get('set-cookie') || '').split(';')[0]}; };
  const register = async o => (await call(o, '/api/customer/register', {method: 'POST', body: {name: 'Points Learner', email: `pt-${RUN}-${Math.random().toString(36).slice(2, 6)}@example.com`, phone: '01000000000', password: 'correct-horse-battery-staple'}})).cookie;
  const act = (o, cookie, body) => call(o, '/api/customer/learning/activities', {method: 'POST', cookie, body});
  const cli = (args, extra) => new Promise(r => { const p = spawn(process.execPath, args, {env: {...baseEnv, ...extra}, stdio: 'ignore'}); p.on('exit', r); });
  try {
    const off = await start({});
    const c0 = await register(off.o);
    const a0 = await act(off.o, c0, {ref: 'story', title: 'The last train', words: ['gate']});
    ok((await call(off.o, '/api/customer/learning/points', {cookie: c0})).status === 404 && (await call(off.o, '/api/customer/learning/points')).status === 404 && !('points' in a0.data.activity) && a0.data.activity.xp === 25, 'flag off: the points route is 404 for everyone; an activity answer has no points field and XP is as before');
    await stopServer(off.child);

    const ownerEmail = `owner-${RUN}@example.com`;
    ok(await cli(['scripts/create-admin.mjs', '--email', ownerEmail, '--name', 'Owner', '--role', 'owner'], {ADMIN_PASSWORD: PW}) === 0, 'owner account created');
    const on = await start(ON);
    ok((await call(on.o, '/api/customer/learning/points')).status === 401, 'flag on: signed out -> 401');
    const A = await register(on.o), B = await register(on.o);
    const x1 = await act(on.o, A, {ref: 'story', title: 'The last train', words: ['gate', 'ticket']});
    const x2 = await act(on.o, A, {ref: 'story', title: 'The last train', words: ['gate']});
    ok(x1.data.activity.points.map(p => p.rule + ':' + p.points).join() === 'practice:10' && x2.data.activity.points.length === 0 && x2.data.activity.xp === 25, 'the same activity twice on one day: points once; XP is unchanged by the ledger');
    const g1 = await call(on.o, '/api/customer/learning/reviews', {method: 'POST', cookie: A, body: {word: 'gate', good: true}});
    const g2 = await call(on.o, '/api/customer/learning/reviews', {method: 'POST', cookie: A, body: {word: 'gate', good: true}});
    const g3 = await call(on.o, '/api/customer/learning/reviews', {method: 'POST', cookie: A, body: {word: 'ticket', good: false}});
    ok(g1.data.points.map(p => p.rule).join() === 'retrieval' && g2.data.points.length === 0 && g3.data.points.length === 0, 'a remembered card earns retrieval points once a day; a forgotten one earns none');
    const sa = (await call(on.o, '/api/customer/learning/points', {cookie: A})).data.points, sb = (await call(on.o, '/api/customer/learning/points', {cookie: B})).data.points;
    ok(sa.balance === 12 && sa.today.practice.count === 1 && sa.recent.length === 2 && sb.balance === 0 && sb.recent.length === 0, `own learner only: A has 12 points, B has 0 (${sa.balance}, ${sb.balance})`);

    // manual change: role, reason, step-up, audit
    const login = async email => (await call(on.o, '/api/admin/auth/login', {method: 'POST', body: {email, password: PW}})).cookie;
    const owner = await login(ownerEmail);
    const uid = (await call(on.o, '/api/customer/me', {cookie: A})).data.user.id, url = `/api/admin/users/${uid}/points`;
    const noStep = await call(on.o, url, {method: 'POST', cookie: owner, body: {delta: 50, reason: 'goodwill'}});
    ok(noStep.status === 403 && noStep.data.stepUp === true, 'manual change: without a fresh step-up -> 403');
    await call(on.o, '/api/admin/auth/step-up', {method: 'POST', cookie: owner, body: {password: PW}});
    const supEmail = `support-${RUN}@example.com`;
    await call(on.o, '/api/admin/admins', {method: 'POST', cookie: owner, body: {email: supEmail, name: 'Support person', role: 'support', password: PW, reason: 'points test account'}});
    const support = await login(supEmail);
    ok((await call(on.o, url, {method: 'POST', cookie: support, body: {delta: 50, reason: 'goodwill'}})).status === 403, 'manual change: a support admin (no users.write) -> 403');
    const noReason = await call(on.o, url, {method: 'POST', cookie: owner, body: {delta: 50}});
    ok(noReason.status === 400 && /reason/i.test(noReason.data.error), 'manual change: the reason is required');
    const plus = await call(on.o, url, {method: 'POST', cookie: owner, body: {delta: 50, reason: 'goodwill'}});
    const below = await call(on.o, url, {method: 'POST', cookie: owner, body: {delta: -1000, reason: 'correction'}});
    ok(plus.status === 200 && plus.data.points.balance === 62 && below.status === 409, `manual change: +50 gives 62; one below 0 is refused (${plus.status}, ${below.status})`);
    const auditRows = (await call(on.o, '/api/admin/audit?event=points_adjusted', {cookie: owner})).data.items || [];
    ok(auditRows.length === 1 && auditRows[0].actor?.type === 'admin' && auditRows[0].target?.id === uid && auditRows[0].meta.delta === 50 && auditRows[0].meta.before === 12 && auditRows[0].meta.after === 62 && auditRows[0].meta.reason === 'goodwill', 'manual change: the audit row holds who, the learner, the delta, the balance before and after, and the reason');
    const mine = JSON.stringify((await call(on.o, '/api/customer/learning/points', {cookie: A})).data);
    ok(mine.includes('"manual"') && !mine.includes('goodwill') && !mine.includes(auditRows[0]?.actor?.id || 'none'), "the learner sees the manual row's points, not the admin or the reason");
    const exp = (await call(on.o, '/api/customer/export', {cookie: A})).data;
    ok(exp.points?.total === 62 && exp.points.rows.length === 3 && exp.points.rows.map(r => r.rule).join() === 'practice,retrieval,manual' && exp.points.rows[2].source === 'manual' && !JSON.stringify(exp.points).includes('goodwill') && !JSON.stringify(exp.points).includes(auditRows[0]?.actor?.id || 'none'), 'the data export holds every points row and the total (62); the manual row has no admin and no reason');
    ok(JSON.stringify((await call(on.o, '/api/customer/export', {cookie: B})).data.points) === '{"total":0,"rows":[]}', "another learner's export has only their own points (none)");
    await stopServer(on.child);

    // an oversized POINTS_RULES does not break recording or grading
    const odd = await start({...ON, POINTS_RULES: JSON.stringify({practice: {points: 1e12, dailyCap: 1e6}, retrieval: {points: 999999999}})});
    const oc = await register(odd.o);
    const oa = await act(odd.o, oc, {ref: 'story', title: 'Odd rules', words: ['gate']});
    const og = await call(odd.o, '/api/customer/learning/reviews', {method: 'POST', cookie: oc, body: {word: 'gate', good: true}});
    ok(oa.status === 201 && oa.data.activity.points[0].points === 10 && og.status === 200 && og.data.points[0].points === 2, `an oversized rule falls back to the default: recordActivity and gradeReview still work (${oa.status}, ${og.status})`);
    await stopServer(odd.child);
  } finally {
    for (const p of procs) try { p.kill(); } catch {}
    await sleep(300);
    await rm(dir, {recursive: true, force: true, maxRetries: 5, retryDelay: 200});
  }
}

console.log('-- parallel (default store, and PostgreSQL when DATABASE_URL is set)');
async function parallelSuite(label, extraEnv) {
  const dir = await mkdtemp(join(tmpdir(), 'usam-ptpar-'));
  const procs = [];
  const env = {...process.env, NODE_ENV: 'test', REDIS_URL: '', RATE_LIMIT_PREFIX: 'pp' + Date.now(), AUTH_IP_LIMIT: '1000', AUTH_EMAIL_LIMIT: '1000', API_RATE_LIMIT_PER_MIN: '100000', LEADS_FILE: join(dir, 'l.jsonl'), CUSTOMER_DB_FILE: join(dir, 'db.json'), ACCESS_ENFORCEMENT: 'open', ...ON, POINTS_RULES: JSON.stringify({practice: {points: 10, dailyCap: 3}}), ...extraEnv};
  try {
    const port = await freePort();
    const child = spawn(process.execPath, ['server/index.js'], {env: {...env, PORT: String(port)}, stdio: ['ignore', 'ignore', 'pipe', 'ipc']});
    procs.push(child);
    const o = `http://127.0.0.1:${port}`;
    for (let i = 0; i < 300; i++) { try { if ((await fetch(o + '/api/health')).ok) break; } catch {} await sleep(100); }
    const post = (cookie, body) => fetch(o + '/api/customer/learning/activities', {method: 'POST', headers: {'Content-Type': 'application/json', Cookie: cookie}, body: JSON.stringify(body)}).then(r => r.json());
    const reg = async () => (await fetch(o + '/api/customer/register', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({name: 'Par', email: `par-${Date.now()}-${Math.random().toString(36).slice(2, 6)}@example.com`, phone: '01000000000', password: 'correct-horse-battery-staple'})})).headers.get('set-cookie').split(';')[0];
    const total = async cookie => (await (await fetch(o + '/api/customer/learning/points', {headers: {Cookie: cookie}})).json()).points;
    const A = await reg(), B = await reg();
    const distinct = await Promise.all([...Array(6)].map((_, i) => post(A, {ref: 'scene-' + i, title: 'Scene ' + i})));
    const same = await Promise.all([...Array(6)].map(() => post(B, {ref: 'story', title: 'The last train'})));
    const won = rs => rs.reduce((n, r) => n + (r.activity?.points || []).length, 0);
    const ta = await total(A), tb = await total(B);
    ok(distinct.every(r => r.activity) && won(distinct) === 3 && ta.today.practice.count === 3 && ta.balance === 30, `${label}: 6 parallel activities with distinct refs give at most the cap (3) awards (${won(distinct)}, balance ${ta.balance})`);
    ok(same.every(r => r.activity) && won(same) === 1 && tb.today.practice.count === 1 && tb.balance === 10, `${label}: 6 parallel activities with the same ref give exactly one award (${won(same)})`);
    // one card graded "remembered" 6 times at once: exactly one retrieval award
    const C = await reg();
    await post(C, {ref: 'story', title: 'Cards', words: ['gate']});
    const grades = await Promise.all([...Array(6)].map(() => fetch(o + '/api/customer/learning/reviews', {method: 'POST', headers: {'Content-Type': 'application/json', Cookie: C}, body: JSON.stringify({word: 'gate', good: true})}).then(r => r.json())));
    const tc = await total(C);
    ok(grades.every(g => g.card) && grades.reduce((n, g) => n + (g.points || []).length, 0) === 1 && tc.today.retrieval.count === 1, `${label}: one card graded 6 times at once gives exactly one retrieval award (${tc.today.retrieval.count})`);
    await stopServer(child);
  } finally {
    for (const p of procs) try { p.kill(); } catch {}
    await sleep(300);
    await rm(dir, {recursive: true, force: true, maxRetries: 5, retryDelay: 200});
  }
}
await parallelSuite('default', {DATABASE_URL: ''});
if (process.env.DATABASE_URL) {
  const {default: pg} = await import('pg');
  const admin = new pg.Client({connectionString: process.env.DATABASE_URL}); await admin.connect();
  const name = 'usam_points_' + Date.now();
  await admin.query(`CREATE DATABASE ${name}`);
  const u = new URL(process.env.DATABASE_URL); u.pathname = '/' + name;
  try { await parallelSuite('postgres', {DATABASE_URL: u.toString()}); }
  finally { await admin.query(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`); await admin.end(); }
} else console.log('  (DATABASE_URL not set: the parallel checks also run on PostgreSQL in CI)');

console.log('-- docs');
{
  const doc = await readFile(new URL('../docs/POINTS.md', import.meta.url), 'utf8');
  ok(/POINTS_LEDGER=true/.test(doc) && /014_points_ledger/.test(doc) && /separate from money/i.test(doc) && /default taken, owner may change/i.test(doc) && /POINTS_RULES/.test(doc), 'docs/POINTS.md: the flag, the migration, separate from money, the rules and their defaults');
}

if (failures) { console.error(`\nPoints tests FAILED (${failures}).`); process.exit(1); }
console.log('\nPoints tests passed.');
process.exit(0);
