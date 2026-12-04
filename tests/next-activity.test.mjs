// FEA-9: next best activity and weekly plan (server/nextactivity.js): fixed learners give a fixed next activity, the
// plan fits the learner's minutes, the "can this fit" note promises nothing (English and Arabic), the route is behind
// NEXT_ACTIVITY_PLAN and writes nothing.
import {spawn} from 'node:child_process';
import {mkdtemp, rm, readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {freePort, stopServer} from './helpers.mjs';
import * as N from '../server/nextactivity.js';
import {SKILLS, PATTERNS, buildModel} from '../server/learnermodel.js';
import {feedbackPolicy} from '../server/feedback.js';
import {learnerDay} from '../server/learning.js';

let failures = 0;
const ok = (c, m) => { if (c) console.log('  PASS:', m); else { console.error('  FAIL:', m); failures++; } };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const NOW = Date.parse('2026-12-07T08:00:00Z');

// a learner model with every skill at `base`, some skills set, and pattern counts
const model = (base, skills = {}, patterns = {}, globalLevel = null) => ({
  skills: Object.fromEntries(SKILLS.map(s => [s, {estimate: skills[s] ?? base, confidence: 0.5}])),
  errorPatterns: PATTERNS.map(id => ({id, count: patterns[id] || 0})), globalLevel,
});

console.log('-- fixed learners give a fixed next activity');
{
  const weakWriting = N.nextBestActivity(model(60, {writing: 20}));
  ok(weakWriting.kind === 'writing' && weakWriting.reason.why === 'weak-skill' && weakWriting.reason.skill === 'writing' && weakWriting.minutes === 10, `weak writing -> ${weakWriting.kind} (${weakWriting.reason.why}, ${weakWriting.reason.skill})`);
  const weakReading = N.nextBestActivity(model(60, {reading: 15}));
  ok(weakReading.kind === 'story' && weakReading.reason.skill === 'reading', `weak reading -> ${weakReading.kind}`);
  const weakSpeaking = N.nextBestActivity(model(60, {'spoken-production': 10}));
  ok(weakSpeaking.kind === 'pronunciation', `weak spoken production -> ${weakSpeaking.kind}`);
  const manyDue = N.nextBestActivity(model(60, {writing: 20}), {due: 12});
  ok(manyDue.kind === 'review' && manyDue.reason.why === 'due-reviews' && manyDue.reason.due === 12 && manyDue.minutes === 5, `12 due cards -> ${manyDue.kind} first (memory before new practice)`);
  const travel = N.nextBestActivity(model(90), {settings: {goal: 'Travel & everyday life', minutes: 20}});
  ok(travel.kind === 'simulation' && travel.reason.why === 'goal', `strong skills, travel goal, 20 min -> ${travel.kind} (${travel.reason.why}: the goal is the largest part)`);
  const even = N.nextBestActivity(model(50), {settings: {goal: 'Travel & everyday life', minutes: 20}});
  ok(even.kind === 'simulation' && even.reason.why === 'weak-skill', `even skills at 50, travel goal -> ${even.kind} (${even.reason.why}: the skill part 0.5 is larger than the goal part 0.3)`);
  const pat = N.nextBestActivity(model(90, {}, {articles: 3}));
  ok(['writing', 'coach'].includes(pat.kind) && pat.reason.why === 'error-pattern' && pat.reason.pattern === 'articles', `strong skills, article errors -> ${pat.kind} (${pat.reason.why})`);
  const articles = N.nextBestActivity(model(60, {}, {articles: 3}), {settings: {level: 'A1'}});
  const pol = feedbackPolicy('A1', ['articles']);
  ok(['writing', 'coach'].includes(articles.kind) && articles.reason.pattern === 'articles' && articles.focus.pattern === 'articles' && articles.focus.action === (pol.raise[0] || pol.later[0]).action && articles.focus.explain === pol.explain && articles.focus.level === 'A1',
    `article errors at A1 -> ${articles.kind}, feedback focus ${articles.focus.pattern} / ${articles.focus.action} (from the feedback policy)`);
  const m = model(55, {writing: 30, listening: 40}, {'verb-tense': 2, vocabulary: 1});
  ok(JSON.stringify(N.nextBestActivity(m, {due: 3, settings: {goal: 'Study & university', minutes: 20}})) === JSON.stringify(N.nextBestActivity(structuredClone(m), {due: 3, settings: {goal: 'Study & university', minutes: 20}})), 'the same learner always gets the same next activity');
  const empty = N.nextBestActivity(buildModel({now: NOW}));
  ok(N.KINDS.includes(empty.kind) && empty.focus.level === 'A2' && empty.minutes <= 10, `a new learner with no evidence (10 min a day) gets ${empty.kind}, ${empty.minutes} min, focus level A2`);
  // fix 1: only activities that fit the daily minutes
  const fits = [5, 10, 14, 20].map(m => N.nextBestActivity(model(60, {'spoken-interaction': 5, listening: 5}), {settings: {minutes: m}}));
  ok(fits.every((f, i) => f.minutes <= [5, 10, 14, 20][i]) && fits[3].kind === 'simulation' && fits[0].minutes === 5, `the next activity fits the daily minutes (5, 10, 14, 20 min: ${fits.map(f => f.kind + ' ' + f.minutes).join(', ')})`);
  // two learners: each gets their own pick, whatever order they are asked in
  const A = model(60, {writing: 20}), Bm = model(60, {reading: 15});
  const a1 = N.nextBestActivity(A), b1 = N.nextBestActivity(Bm), a2 = N.nextBestActivity(A);
  ok(a1.kind === 'writing' && b1.kind === 'story' && JSON.stringify(a1) === JSON.stringify(a2), 'two learners get different picks, and asking for one does not change the other');
}

{
  const zero = N.nextBestActivity(model(100));
  ok(zero.reason.why === 'weak-skill' && zero.kind !== 'review', `every part of the score is 0 (no weak skill, no due cards): why is weak-skill, not due-reviews (${zero.kind})`);
}

console.log('-- settings and levels');
{
  ok(JSON.stringify(N.settingsFrom({})) === '{"goal":null,"minutes":10,"minutesSet":false,"level":"A2"}' && N.settingsFrom({minutes: 10}).minutesSet === true, 'defaults: no goal, 10 minutes (marked as not set), level A2');
  ok(N.settingsFrom({minutes: 1}).minutes === 5 && N.settingsFrom({minutes: 500}).minutes === 120 && N.settingsFrom({minutes: 'x'}).minutes === 10 && N.settingsFrom({goal: 'Be a pilot'}).goal === null, 'minutes are kept within 5..120; an unknown goal counts as none');
  let threw = false;
  try { N.nextBestActivity(model(60), {settings: {level: null}}); N.nextBestActivity(model(60), {settings: {level: 'Z9'}}); N.weeklyPlan(model(60), {settings: {level: undefined}}); } catch { threw = true; }
  ok(!threw && N.nextBestActivity(model(60), {settings: {level: null}}).focus.level === 'A2', 'a missing or unknown level falls back to A2 and never throws');
}

console.log('-- weekly plan');
{
  const w = N.weeklyPlan(model(60, {writing: 20}), {due: 4, cards: 10, settings: {minutes: 20, goal: 'Career & interviews'}, now: NOW});
  ok(w.days.length === 7 && w.days.every((d, i) => d.day === learnerDay(NOW + i * 86400000)), '7 days from today (learner days, Cairo time)');
  ok(w.days.every(d => d.minutes <= 20 && d.minutes === d.items.reduce((n, i) => n + i.minutes, 0) && new Set(d.items.map(i => i.kind)).size === d.items.length) && w.planned === w.days.reduce((n, d) => n + d.minutes, 0), 'each day fits the 20 minutes a day, with no activity twice in a day');
  const rdays = w.days.map((d, i) => d.items.some(x => x.kind === 'review') ? i : null).filter(i => i !== null);
  ok(rdays.join() === '0,2,4,6' && w.days.every(d => d.items.filter(x => x.kind === 'review').every(x => d.items[0] === x)), `a review today when cards are due, then every second day (days ${rdays.join(', ')})`);
  // fix 2: at 10 minutes a day with cards, the review does not crowd out the top-ranked activity
  const w10 = N.weeklyPlan(model(60, {writing: 20}), {due: 3, cards: 10, settings: {minutes: 10}, now: NOW});
  ok(w10.days[0].items.map(i => i.kind).join() === 'writing' && w10.days.some(d => d.items.some(i => i.kind === 'review')) && new Set(w10.days.map(d => d.items.map(i => i.kind).join())).size >= 3,
    `10 min a day with cards: weak writing leads day 0 (the review is dropped there) and reviews still appear (${w10.days.map(d => d.items.map(i => i.kind).join('+')).join(' | ')})`);
  const fresh = N.weeklyPlan(buildModel({now: NOW}), {due: 0, cards: 5, now: NOW});
  ok(new Set(fresh.days.map(d => d.items.map(i => i.kind).join())).size >= 3, `a new learner with cards at the default 10 minutes gets varied days (${fresh.days.map(d => d.items.map(i => i.kind).join('+')).join(' | ')})`);
  const first = N.weeklyPlan(model(60), {due: 12, cards: 12, settings: {minutes: 10}, now: NOW});
  ok(first.days[0].items[0].kind === 'review', 'with 10 or more due cards, the review stays first today even at 10 minutes');
  ok(new Set(w.days.map(d => d.items.map(i => i.kind).join())).size > 1, 'the days vary');
  const short = N.weeklyPlan(model(60), {settings: {minutes: 5}, now: NOW});
  ok(short.days.every(d => d.items.length === 1 && d.items[0].minutes === 5) && short.planned === 35, 'with 5 minutes a day, each day holds one 5-minute activity');
  const five = N.weeklyPlan(model(60), {due: 2, cards: 8, settings: {minutes: 5}, now: NOW});
  const fiveKinds = five.days.map(d => d.items.map(i => i.kind).join('+'));
  ok(five.days.every(d => d.minutes <= 5) && fiveKinds.filter(k => k === 'review').length >= 3 && fiveKinds.filter(k => k !== 'review').length >= 3 && fiveKinds.every((k, j) => j === 0 || k !== 'review' || fiveKinds[j - 1] !== 'review'),
    `at 5 minutes a day with cards, review days alternate with the top activity (${fiveKinds.join(' | ')})`);
  // the 7 days follow the Cairo day label, so a 25- or 23-hour day at a clock change neither repeats nor skips a day
  for (const [at, what] of [['2025-10-29T21:30:00Z', 'autumn: 25-hour day'], ['2025-04-24T21:30:00Z', 'spring: 23-hour day']]) {
    const t = Date.parse(at), labels = N.weeklyPlan(model(60), {now: t}).days.map(d => d.day);
    const consecutive = labels.every((l, j) => j === 0 || Date.parse(l) - Date.parse(labels[j - 1]) === 86400000);
    ok(labels[0] === learnerDay(t) && new Set(labels).size === 7 && consecutive, `Cairo clock change (${what}): 7 different consecutive days from ${labels[0]} to ${labels[6]}`);
  }
  ok(JSON.stringify(N.weeklyPlan(model(60), {due: 2, cards: 3, now: NOW})) === JSON.stringify(N.weeklyPlan(model(60), {due: 2, cards: 3, now: NOW})), 'the same learner on the same day always gets the same plan');
  const none = N.weeklyPlan(model(60), {due: 0, cards: 0, now: NOW});
  ok(none.days.every(d => !d.items.some(i => i.kind === 'review')), 'no review in the plan when the learner has no cards');
}

console.log('-- the "can this fit" note promises nothing (English and Arabic)');
{
  const notes = [
    N.weeklyPlan(model(60), {settings: {minutes: 20, goal: 'Travel & everyday life'}, now: NOW}).fit,
    N.weeklyPlan(model(60), {settings: {minutes: 5}, now: NOW}).fit,
    N.weeklyPlan(model(60), {due: 30, cards: 30, settings: {minutes: 120, goal: 'Personal growth'}, now: NOW}).fit,
  ];
  const PROMISE_EN = /fluen|guarantee|will (reach|become|be able|speak|improve)|you('ll| will) |level|\b[ABC][12]\b|by (the end|next|\d)|within \d+ (weeks|months)|weeks? to|months? to/i;
  const PROMISE_AR = /طلاق|نضمن|مضمون|ضمان|ستصل|ستتمكن|ستتحدث|مستوى|خلال \d+ (أسابيع|أشهر)/;
  ok(notes.every(n => n.en && n.ar && /[\u0600-\u06FF]/.test(n.ar) && !/[\u0600-\u06FF]/.test(n.en)), 'each note has an English and an Arabic text');
  ok(notes.every(n => !PROMISE_EN.test(n.en) && !PROMISE_AR.test(n.ar)), 'no note promises a level, fluency, a result or a date');
  ok(notes.every(n => n.en.includes('not a promise of results') && n.ar.includes('وليست وعدًا بنتائج')), 'each note says the plan is a suggestion, not a promise of results');
  ok(/140 minutes you set \(20 a day\)/.test(notes[0].en) && /7 days include practice linked to your goal/.test(notes[0].en) && /do not fit in the daily time you set/.test(notes[1].en) && !/goal/.test(notes[1].en) && !/goal/.test(notes[2].en), 'the note compares the planned minutes with the minutes set, names goal days only for a goal with activities, and says when long activities do not fit');
  // never-set minutes (the 10-minute default): a neutral form, no "you set"
  const dflt = N.weeklyPlan(model(60), {now: NOW}).fit, set10 = N.weeklyPlan(model(60), {settings: {minutes: 10}, now: NOW}).fit;
  ok(dflt.en.includes('out of your daily time (10 minutes a day).') && dflt.en.includes('do not fit in your daily time, so') && !/you set/.test(dflt.en) && dflt.ar.includes('من أصل وقتك اليومي (10 دقائق يوميًا).') && dflt.ar.includes('لا تتسع في وقتك اليومي،') && !dflt.ar.includes('حددته'),
    'minutes never set: the note says "your daily time", not "you set", in both languages');
  ok(set10.en.includes('out of the 70 minutes you set (10 a day).') && set10.en.includes('Some longer activities do not fit in the daily time you set, so the plan uses shorter ones.') && set10.ar.includes('بعض الأنشطة الأطول لا تتسع في الوقت اليومي الذي حددته، لذلك تستخدم الخطة أنشطة أقصر.'),
    'minutes set: the note says "you set" / "الذي حددته"');
  // fix 3: Arabic counted minutes and the goal-days sentence
  ok(notes[0].ar.includes('(20 دقيقة يوميًا)') && notes[1].ar.includes('(5 دقائق يوميًا)') && notes[1].ar.includes('من أصل 35 دقيقة') && N.weeklyPlan(model(60), {settings: {minutes: 10}, now: NOW}).fit.ar.includes('(10 دقائق يوميًا)'), 'Arabic minutes: دقائق for 3 to 10, دقيقة for 11 and up');
  ok(N.arMinutes(3) === '3 دقائق' && N.arMinutes(10) === '10 دقائق' && N.arMinutes(11) === '11 دقيقة' && N.arMinutes(140) === '140 دقيقة', 'arMinutes: 3 and 10 take دقائق, 11 and 140 take دقيقة');
  const g = n => N.fitNote({planned: 70, minutes: 10, goalDays: n, hasGoal: true});
  ok(g(1).en.includes('1 of the 7 days includes practice linked to your goal.') && g(1).ar.includes('يوم واحد من الأيام السبعة فيه تدريب مرتبط بهدفك.'), 'one goal day: "1 of the 7 days includes" / "يوم واحد ... فيه"');
  ok(g(2).en.includes('2 of the 7 days include practice') && g(2).ar.includes('يومان من الأيام السبعة فيهما تدريب مرتبط بهدفك.'), 'two goal days: "يومان ... فيهما"');
  ok(!/goal/.test(g(0).en) && !g(0).ar.includes('بهدفك') && g(0).en.includes('not a promise of results'), 'no goal day: the sentence is left out in both languages');
  console.log('  note (en): ' + notes[0].en);
  console.log('  note (ar): ' + notes[0].ar);
}

console.log('-- docs');
{
  const doc = await readFile(new URL('../docs/NEXT_ACTIVITY.md', import.meta.url), 'utf8');
  ok(/NEXT_ACTIVITY_PLAN=true/.test(doc) && /default taken, owner may change/i.test(doc) && /no new table/i.test(doc) && doc.includes('وليست وعدًا بنتائج') && doc.includes('not a promise of results'), 'docs/NEXT_ACTIVITY.md: the flag, the weights as defaults, no new table, and the note wording in both languages');
}

console.log('-- API');
{
  const dir = await mkdtemp(join(tmpdir(), 'usam-next-'));
  const procs = [];
  const baseEnv = {...process.env, NODE_ENV: 'test', REDIS_URL: '', RATE_LIMIT_PREFIX: 'next' + Date.now(), AUTH_IP_LIMIT: '1000', AUTH_EMAIL_LIMIT: '1000', LEADS_FILE: join(dir, 'l.jsonl'), CUSTOMER_DB_FILE: join(dir, 'db.json'), DATABASE_URL: '', ACCESS_ENFORCEMENT: 'open'};
  delete baseEnv.NEXT_ACTIVITY_PLAN;
  const start = async env => {
    const port = await freePort();
    const child = spawn(process.execPath, ['server/index.js'], {env: {...baseEnv, ...env, PORT: String(port)}, stdio: ['ignore', 'ignore', 'pipe', 'ipc']});
    procs.push(child);
    const o = `http://127.0.0.1:${port}`;
    for (let i = 0; i < 300; i++) { try { if ((await fetch(o + '/api/health')).ok) return {o, child}; } catch {} if (child.exitCode !== null) break; await sleep(100); }
    throw Error('server did not start');
  };
  const call = async (o, p, {method = 'GET', body, cookie} = {}) => { const r = await fetch(o + p, {method, headers: {...(body ? {'Content-Type': 'application/json'} : {}), ...(cookie ? {Cookie: cookie} : {})}, body: body ? JSON.stringify(body) : undefined}); let data = {}; try { data = await r.json(); } catch {} return {status: r.status, data, cookie: (r.headers.get('set-cookie') || '').split(';')[0]}; };
  const register = async o => (await call(o, '/api/customer/register', {method: 'POST', body: {name: 'Next Activity', email: `na-${Date.now()}-${Math.random().toString(36).slice(2, 6)}@example.com`, phone: '01000000000', password: 'correct-horse-battery-staple'}})).cookie;
  try {
    const off = await start({});
    const c0 = await register(off.o);
    ok((await call(off.o, '/api/customer/learning/plan', {cookie: c0})).status === 404 && (await call(off.o, '/api/customer/learning/plan')).status === 404, 'flag off: the plan route is 404, signed in or not');
    await stopServer(off.child);

    const on = await start({NEXT_ACTIVITY_PLAN: 'true'});
    ok((await call(on.o, '/api/customer/learning/plan')).status === 401, 'flag on: the plan needs sign-in');
    // two real accounts: learner A's practice does not change learner B's plan
    const A = await register(on.o), B = await register(on.o);
    const b1 = await call(on.o, '/api/customer/learning/plan', {cookie: B});
    const a1 = await call(on.o, '/api/customer/learning/plan', {cookie: A});
    for (const ref of ['story', 'airport']) await call(on.o, '/api/customer/learning/activities', {method: 'POST', cookie: A, body: {ref, title: 'Practice ' + ref, words: ['gate', 'ticket', 'platform']}});
    const a2 = await call(on.o, '/api/customer/learning/plan', {cookie: A});
    const b2 = await call(on.o, '/api/customer/learning/plan', {cookie: B});
    ok(b1.status === 200 && JSON.stringify(b1.data) === JSON.stringify(b2.data) && JSON.stringify(a1.data) !== JSON.stringify(a2.data), "learner A's activities change A's plan and leave B's plan unchanged");
    const nobody = await register(on.o);
    const n0 = await call(on.o, '/api/customer/learning/plan', {cookie: nobody});
    ok(n0.status === 200 && n0.data.next.kind !== 'review' && n0.data.next.minutes <= 10 && n0.data.week.days.every(d => d.items.length > 0 && !d.items.some(i => i.kind === 'review')) && n0.data.week.fit.ar.includes('يوميًا'),
      `a learner with no cards or activities gets a plan (${n0.data.next?.kind}, no review)`);
    const c = await register(on.o);
    await call(on.o, '/api/customer/learning/activities', {method: 'POST', cookie: c, body: {ref: 'story', title: 'The last train', words: ['platform', 'ticket']}});
    const before = JSON.stringify((await call(on.o, '/api/customer/export', {cookie: c})).data.reviewCards) + JSON.stringify((await call(on.o, '/api/customer/learning/history', {cookie: c})).data);
    const r = await call(on.o, '/api/customer/learning/plan', {cookie: c});
    const r2 = await call(on.o, '/api/customer/learning/plan', {cookie: c});
    const after = JSON.stringify((await call(on.o, '/api/customer/export', {cookie: c})).data.reviewCards) + JSON.stringify((await call(on.o, '/api/customer/learning/history', {cookie: c})).data);
    ok(r.status === 200 && N.KINDS.includes(r.data.next.kind) && r.data.week.days.length === 7 && r.data.week.fit.en && r.data.week.fit.ar, `flag on: the plan gives a next activity (${r.data.next?.kind}) and a 7-day plan with the note in English and Arabic`);
    ok(r.data.next.kind === 'review' || r.data.week.days[0].items.length > 0, 'the plan uses the learner\'s cards and model');
    ok(before === after && JSON.stringify(r.data.next) === JSON.stringify(r2.data.next), 'reading the plan writes nothing (cards and history unchanged) and gives the same next activity twice');
    await stopServer(on.child);

    // ACCESS_ENFORCEMENT=enforced: the route uses requireUser on purpose (read-only, behind its own flag), so it needs
    // sign-in but no subscription
    const enf = await start({NEXT_ACTIVITY_PLAN: 'true', ACCESS_ENFORCEMENT: 'enforced'});
    ok((await call(enf.o, '/api/customer/learning/plan')).status === 401, 'enforced access: signed out -> 401');
    const ec = await register(enf.o);
    const er = await call(enf.o, '/api/customer/learning/plan', {cookie: ec});
    ok(er.status === 200 && er.data.week?.days?.length === 7, 'enforced access: a signed-in learner without a subscription gets the plan (requireUser)');
    await stopServer(enf.child);
  } finally {
    for (const p of procs) try { p.kill(); } catch {}
    await sleep(300);
    await rm(dir, {recursive: true, force: true, maxRetries: 5, retryDelay: 200});
  }
  const src = await readFile(new URL('../server/nextactivity.js', import.meta.url), 'utf8');
  ok(!/\b(INSERT|UPDATE|DELETE)\b|upsert|\.query\(/.test(src), 'server/nextactivity.js has no database access (pure functions)');
}

if (failures) { console.error(`\nNext activity tests FAILED (${failures}).`); process.exit(1); }
console.log('\nNext activity tests passed.');
process.exit(0);
