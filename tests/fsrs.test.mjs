// FEA-8: FSRS-5 behind SCHEDULER=fsrs, next to SM-2. Same shape as SM-2; intervals grow on success and shrink on a
// lapse; deterministic; SM-2 cards convert on their first FSRS review with nothing lost; with the flag off, SM-2 is
// unchanged (pure function and the stored card through gradeReview).
import {readFile} from 'node:fs/promises';
import * as F from '../server/fsrs.js';
import {newCard, review as sm2, gradeFromBinary} from '../server/scheduler.js';
import {scheduleReview, createLearning} from '../server/learning.js';
import {createDb} from '../server/db/index.js';
import * as repo from '../server/db/repo.js';

let failures = 0;
const ok = (c, m) => { if (c) console.log('  PASS:', m); else { console.error('  FAIL:', m); failures++; } };
const DAY = 86400000, T0 = Date.parse('2026-12-05T08:00:00Z');
const GOOD = gradeFromBinary(true), AGAIN = gradeFromBinary(false);
// review on the due date each time, recording when it was reviewed
const run = (grades, card = newCard('gate', T0), start = T0) => {
  const out = []; let c = card, t = start;
  for (const g of grades) { c = {...F.review(c, g, t), lastReviewed: t}; out.push(c); t = c.due; }
  return out;
};

console.log('-- shape and flag');
const f1 = F.review(newCard('gate', T0), GOOD, T0);
ok(['word', 'reps', 'interval', 'ease', 'due', 'lapses', 'stability', 'difficulty'].every(k => k in f1), 'an FSRS card has every SM-2 field plus stability and difficulty');
ok(F.schedulerName({}) === 'sm2' && F.schedulerName({SCHEDULER: 'SM2'}) === 'sm2' && F.schedulerName({SCHEDULER: 'FSRS'}) === 'sm2' && F.schedulerName({SCHEDULER: 'fsrs'}) === 'fsrs', 'only SCHEDULER=fsrs turns FSRS on; the default is sm2');
const cards = [newCard('a', T0), {word: 'b', reps: 3, interval: 15, ease: 2.36, due: T0, lapses: 1}, {word: 'c', reps: 0, interval: 0, ease: 1.3, due: T0, lapses: 4}];
ok(cards.every(c => [GOOD, AGAIN, 0, 3, 5].every(q => JSON.stringify(scheduleReview(c, q, T0, {})) === JSON.stringify(sm2(c, q, T0)))), 'flag off: scheduleReview gives exactly the SM-2 result for every card and grade');
ok(JSON.stringify(scheduleReview(cards[1], GOOD, T0, {SCHEDULER: 'fsrs'})) === JSON.stringify(F.review(cards[1], GOOD, T0)), 'flag on: scheduleReview gives the FSRS result');

console.log('-- intervals grow on success, shrink on a lapse');
const goods = run([GOOD, GOOD, GOOD, GOOD, GOOD]);
ok(goods.every((c, i) => i === 0 || c.interval > goods[i - 1].interval) && goods.every((c, i) => i === 0 || c.stability > goods[i - 1].stability), `intervals and stability grow with each success (${goods.map(c => c.interval).join(', ')} days)`);
ok(goods[0].interval === 3 && goods[0].stability === F.W[2], 'the first "good" uses the FSRS-5 initial stability for Good (w2 = 3.173, 3 days)');
const lapse = run([GOOD, GOOD, GOOD, AGAIN]);
ok(lapse[3].interval === 0 && lapse[3].due - lapse[2].due === 10 * 60 * 1000 && lapse[3].lapses === 1 && lapse[3].reps === 0, 'a lapse: back in 10 minutes, lapses + 1, reps reset (as SM-2 reads them)');
ok(lapse[3].stability < lapse[2].stability && lapse[3].difficulty > lapse[2].difficulty, `a lapse lowers stability (${lapse[2].stability} -> ${lapse[3].stability}) and raises difficulty`);
const after = F.review(lapse[3], GOOD, lapse[3].due + DAY);
ok(after.interval >= 1 && after.interval < lapse[2].interval, `the next success after a lapse gives a shorter interval than before it (${after.interval} < ${lapse[2].interval})`);
const easy = F.review(newCard('x', T0), 5, T0), hard = F.review(newCard('x', T0), 3, T0);
ok(easy.interval > f1.interval && hard.interval < f1.interval, 'easy gives a longer first interval than good, hard a shorter one');
ok(F.ratingFromQuality(0) === 1 && F.ratingFromQuality(2) === 1 && F.ratingFromQuality(3) === 2 && F.ratingFromQuality(4) === 3 && F.ratingFromQuality(5) === 4, 'SM-2 quality maps to FSRS ratings: <3 again, 3 hard, 4 good, 5 easy');

console.log('-- deterministic, and the formulas hold');
ok(JSON.stringify(run([GOOD, GOOD, AGAIN, GOOD])) === JSON.stringify(run([GOOD, GOOD, AGAIN, GOOD])), 'the same history gives the same schedule');
ok(Math.abs(F.retrievability(10, 10) - 0.9) < 1e-12 && Math.abs(F.intervalFor(10) - 10) < 1e-9, 'recall is 90% when elapsed time equals stability, so the interval at 90% retention equals stability');
ok(F.initStability(1) === F.W[0] && F.initStability(4) === F.W[3] && F.initDifficulty(1) > F.initDifficulty(4), 'initial stability per rating is w0..w3; again is harder than easy');
ok(F.W.length === 19 && Object.isFrozen(F.W), '19 FSRS-5 weights, frozen');
ok(F.forgetStability(5, 30, 0.9) <= 30, 'after a lapse, stability never exceeds what it was');
// golden schedule from this implementation (snapshot): a change to the formulas or weights must be deliberate
const golden = run([GOOD, GOOD, GOOD, GOOD, GOOD, GOOD]).map(c => c.interval).join(',');
ok(golden === '3,11,35,101,269,669', `golden schedule for six "good" reviews on time: ${golden} days`);
const goldenLapse = run([GOOD, GOOD, GOOD, GOOD, GOOD, GOOD, AGAIN]).at(-1);
ok(goldenLapse.stability === 11.898737 && goldenLapse.difficulty === 6.765399, `golden lapse state: stability ${goldenLapse.stability}, difficulty ${goldenLapse.difficulty}`);

console.log('-- SM-2 cards convert on their first FSRS review, nothing lost');
const old = {word: 'luggage', reps: 4, interval: 20, ease: 2.6, due: T0, lapses: 2, lastReviewed: T0 - 20 * DAY};
ok(F.toFsrs(newCard('n', T0)) === null, 'a new card has no FSRS state yet: its first rating sets it');
const conv = F.toFsrs(old);
ok(conv.stability === 20 && conv.difficulty > 4 && conv.difficulty < 5, `a reviewed SM-2 card converts: stability = its interval (20), difficulty from ease 2.6 (${conv.difficulty})`);
ok(F.toFsrs({...old, ease: 2.5}).difficulty === 5 && F.toFsrs({...old, ease: 1.3}).difficulty === 10 && F.toFsrs({...old, ease: 3.6}).difficulty === 1, 'ease 2.5 -> difficulty 5, 1.3 -> 10, 3.5 or more -> 1');
const next = F.review(old, GOOD, T0);
ok(next.word === old.word && next.ease === old.ease && next.lapses === old.lapses && next.reps === old.reps + 1 && next.interval > old.interval && Number.isFinite(next.stability), 'after the first FSRS review: word, ease and lapses kept, reps + 1, a longer interval, FSRS state added');
const again = F.review(next, GOOD, next.due);
ok(F.toFsrs(next).stability === next.stability && again.stability > next.stability, 'later reviews use the stored FSRS state, not the conversion');

console.log('-- through gradeReview and the database');
{
  const db = await createDb({databaseUrl: '', dataDir: 'memory://'});
  const saved = process.env.SCHEDULER;
  try {
    ok(db.applied.includes('013_review_cards_fsrs.sql'), 'migration 013 is applied');
    const learning = createLearning(repo);
    await db.tx(q => repo.users.create(q, {id: 'u-fs', email: 'fs@example.com', name: 'FSRS Tester', password: 'x'}));
    const user = {id: 'u-fs', learningImported: true};
    for (const w of ['gate', 'luggage']) await db.tx(q => repo.learning.upsertCard(q, 'u-fs', {word: w, reps: 2, interval: 6, ease: 2.5, due: T0, lapses: 0}, T0 - 6 * DAY, {reviewed: true}));
    // flag off: exactly the SM-2 result is stored, and no FSRS state appears
    delete process.env.SCHEDULER;
    const before = (await repo.learning.cards(db, 'u-fs')).find(c => c.word === 'gate');
    const r1 = await learning.gradeReview(db, user, {word: 'gate', good: true});
    const expect = sm2(before, GOOD, Date.now());
    ok(r1.card.interval === expect.interval && r1.card.reps === expect.reps && r1.card.ease === expect.ease && !('stability' in r1.card), `flag off: gradeReview stores the SM-2 step (interval ${r1.card.interval}, reps ${r1.card.reps}) and no FSRS fields`);
    ok(r1.reviews.every(c => !('stability' in c)), 'flag off: the cards the learner gets back have their old shape');
    // flag on: the first FSRS review converts and stores the state, keeping the SM-2 columns
    process.env.SCHEDULER = 'fsrs';
    const r2 = await learning.gradeReview(db, user, {word: 'luggage', good: true});
    const row = (await db.query("SELECT * FROM review_cards WHERE user_id = 'u-fs' AND word = 'luggage'")).rows[0];
    ok(Number.isFinite(r2.card.stability) && Number(row.stability) === r2.card.stability && Number(row.difficulty) === r2.card.difficulty && Number(row.ease) === 2.5 && Number(row.reps) === 3, 'flag on: the first review stores FSRS state; ease is kept and reps updated in the SM-2 columns');
    // back to SM-2: the FSRS state stays in the row (COALESCE), nothing is lost
    delete process.env.SCHEDULER;
    await learning.gradeReview(db, user, {word: 'luggage', good: true});
    const row2 = (await db.query("SELECT * FROM review_cards WHERE user_id = 'u-fs' AND word = 'luggage'")).rows[0];
    ok(Number(row2.stability) === r2.card.stability && Number(row2.reps) === 4, 'switching back to SM-2 keeps the FSRS state in the row; SM-2 carries on');
  } finally { if (saved === undefined) delete process.env.SCHEDULER; else process.env.SCHEDULER = saved; await db.close(); }
}

console.log('-- docs and registry');
const doc = await readFile(new URL('../docs/FSRS.md', import.meta.url), 'utf8');
ok(F.W.every(w => doc.includes(String(w))) && /open-spaced-repetition/.test(doc) && /SCHEDULER=fsrs/.test(doc) && /unconfirmed/.test(doc), 'docs/FSRS.md lists the 19 weights with their source, the flag, and what is unconfirmed');
const {SOURCES} = await import('../server/sources.js');
const row = SOURCES.find(s => s.id === 'fsrs-5');
ok(row && row.files.includes('server/fsrs.js') && row.status === 'not used' && row.tier === 'C' && /unconfirmed/.test(row.licence), 'server/sources.js registers FSRS-5 (licence unconfirmed, tier C, off by default)');
const pkg = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));
ok(!Object.keys({...pkg.dependencies, ...pkg.devDependencies}).some(d => /fsrs/i.test(d)), 'no new package: our own implementation');

if (failures) { console.error(`\nFSRS tests FAILED (${failures}).`); process.exit(1); }
console.log('\nFSRS tests passed.');
