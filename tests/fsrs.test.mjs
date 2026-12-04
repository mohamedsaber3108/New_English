// FEA-8: FSRS-6 behind SCHEDULER=fsrs, next to SM-2. Same shape as SM-2; intervals grow on success and shrink on a
// lapse; deterministic; SM-2 cards convert on their first FSRS review with nothing lost; with the flag off, SM-2 is
// unchanged (pure function and the stored card through gradeReview).
import {readFile} from 'node:fs/promises';
import * as F from '../server/fsrs.js';
import {newCard, review as sm2, gradeFromBinary} from '../server/scheduler.js';
import {scheduleReview, createLearning, learnerCard} from '../server/learning.js';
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
ok(goods.slice(1).every((c, i, a) => i === 0 || c.interval > a[i - 1].interval) && goods.slice(1).every((c, i, a) => i === 0 || c.stability > a[i - 1].stability), `after the learning steps, intervals and stability grow with each success (${goods.map(c => c.interval).join(', ')} days)`);
ok(goods[0].interval === 0 && goods[0].due - T0 === 10 * 60 * 1000 && goods[0].fsrsState === F.STATE.learning && goods[0].fsrsStep === 1 && goods[0].stability === F.W[2] && goods[1].fsrsState === F.STATE.review && goods[1].interval === 2, 'a new card: the first "good" sets S = w2 and moves to the 10-minute learning step; the next "good" graduates it to review (2 days)');
const lapse = run([GOOD, GOOD, GOOD, AGAIN]);
ok(lapse[3].interval === 0 && lapse[3].due - lapse[2].due === 10 * 60 * 1000 && lapse[3].lapses === 1 && lapse[3].reps === 0, 'a lapse: back in 10 minutes, lapses + 1, reps reset (as SM-2 reads them)');
ok(lapse[3].stability < lapse[2].stability && lapse[3].difficulty > lapse[2].difficulty, `a lapse lowers stability (${lapse[2].stability} -> ${lapse[3].stability}) and raises difficulty`);
const after = F.review(lapse[3], GOOD, lapse[3].due + DAY);
ok(after.interval >= 1 && after.interval < lapse[2].interval, `the next success after a lapse gives a shorter interval than before it (${after.interval} < ${lapse[2].interval})`);
const easy = F.review(newCard('x', T0), 5, T0), hard = F.review(newCard('x', T0), 3, T0);
ok(easy.fsrsState === F.STATE.review && easy.interval > 0 && hard.fsrsState === F.STATE.learning && hard.due - T0 === 5.5 * 60 * 1000 && f1.due - T0 === 10 * 60 * 1000, 'a new card: easy goes straight to review; hard repeats the first step at 5.5 minutes (halfway between 1 and 10), good moves to 10 minutes');
ok(F.ratingFromQuality(0) === 1 && F.ratingFromQuality(2) === 1 && F.ratingFromQuality(3) === 2 && F.ratingFromQuality(4) === 3 && F.ratingFromQuality(5) === 4, 'SM-2 quality maps to FSRS ratings: <3 again, 3 hard, 4 good, 5 easy');

console.log('-- deterministic, and the formulas hold');
ok(JSON.stringify(run([GOOD, GOOD, AGAIN, GOOD])) === JSON.stringify(run([GOOD, GOOD, AGAIN, GOOD])), 'the same history gives the same schedule');
ok(Math.abs(F.retrievability(10, 10) - 0.9) < 1e-12 && Math.abs(F.intervalFor(10) - 10) < 1e-9, 'recall is 90% when elapsed time equals stability, so the interval at 90% retention equals stability');
ok(F.initStability(1) === F.W[0] && F.initStability(4) === F.W[3] && F.initDifficulty(1) > F.initDifficulty(4), 'initial stability per rating is w0..w3; again is harder than easy');
ok(F.W.length === 21 && Object.isFrozen(F.W) && F.DECAY === -F.W[20] && F.W[20] === 0.1542 && Math.abs(F.FACTOR - (Math.pow(0.9, 1 / F.DECAY) - 1)) < 1e-15, '21 FSRS-6 parameters, frozen; the decay is -w20 (0.1542) and FACTOR = 0.9^(1/DECAY) - 1');
ok(F.FUZZ === false, 'interval fuzzing is off (py-fsrs has it on by default): schedules are deterministic');
ok(F.forgetStability(5, 30, 0.9) <= 30, 'after a lapse, stability never exceeds what it was');
// golden schedule from this implementation (snapshot): a change to the formulas or weights must be deliberate
const golden = run([GOOD, GOOD, GOOD, GOOD, GOOD, GOOD]).map(c => c.interval).join(',');
ok(golden === '0,2,11,46,163,498', `golden schedule for six "good" reviews on time: ${golden} days`);
const goldenLapse = run([GOOD, GOOD, GOOD, GOOD, GOOD, GOOD, AGAIN]).at(-1);
ok(Math.abs(goldenLapse.stability - 6.890412507565337) < 1e-9 && Math.abs(goldenLapse.difficulty - 7.383202320049203) < 1e-9 && goldenLapse.fsrsState === F.STATE.relearning, `golden lapse state: stability ${goldenLapse.stability}, difficulty ${goldenLapse.difficulty}`);

console.log('-- py-fsrs reference vectors (py-fsrs main, tests/test_basic.py, MIT)');
{
  const Q = {Again: 2, Hard: 3, Good: 4, Easy: 5};
  const card0 = () => ({word: 'ref', reps: 0, interval: 0, ease: 2.5, due: 0, lapses: 0});
  const step = (c, rating, t) => ({...F.review(c, Q[rating], t), lastReviewed: t});
  // test_review_card: fuzzing off, a new card, first review 2022-11-29T12:30:00Z, each next review at the due time
  let c = card0(), t = Date.parse('2022-11-29T12:30:00Z');
  const ivals = [];
  for (const r of ['Good', 'Good', 'Good', 'Good', 'Good', 'Good', 'Again', 'Again', 'Good', 'Good', 'Good', 'Good', 'Good']) { c = step(c, r, t); ivals.push(Math.floor((c.due - t) / DAY)); t = c.due; }
  ok(ivals.join() === '0,2,11,46,163,498,0,0,2,4,7,12,21', `test_review_card: whole-day intervals ${ivals.join(', ')} (expected 0, 2, 11, 46, 163, 498, 0, 0, 2, 4, 7, 12, 21)`);
  // test_repeated_correct_reviews: 10 Easy reviews of a new card, 1 microsecond apart (here the same millisecond)
  c = card0(); t = Date.parse('2022-11-29T12:30:00Z');
  for (let i = 0; i < 10; i++) c = step(c, 'Easy', t);
  ok(c.difficulty === 1, `test_repeated_correct_reviews: 10 Easy reviews give difficulty exactly 1.0 (${c.difficulty})`);
  // test_memo_state: ratings with day gaps added to the review time before each review
  c = card0(); t = Date.parse('2022-11-29T12:30:00Z');
  const ratings = ['Again', 'Good', 'Good', 'Good', 'Good', 'Good'], gaps = [0, 0, 1, 3, 8, 21];
  for (let i = 0; i < ratings.length; i++) { t += gaps[i] * DAY; c = step(c, ratings[i], t); }
  ok(Math.abs(c.stability - 53.62691) < 1e-4 && Math.abs(c.difficulty - 6.3574867) < 1e-4, `test_memo_state: stability ${c.stability.toFixed(5)} (53.62691), difficulty ${c.difficulty.toFixed(7)} (6.3574867), within 1e-4`);
}

console.log('-- aligned with py-fsrs');
ok(F.MIN_STABILITY === 0.001 && F.review({word: 'w', reps: 3, interval: 1, ease: 2.5, due: T0, lapses: 0, stability: 0.0001, difficulty: 10, lastReviewed: T0 - 30 * DAY}, AGAIN, T0).stability >= 0.001, 'minimum stability is 0.001, as py-fsrs');
const d0easy = F.initDifficulty(4, false);
ok(Math.abs(d0easy - (F.W[4] - Math.exp(F.W[5] * 3) + 1)) < 1e-12 && d0easy < -4.7 && d0easy > -4.8 && F.initDifficulty(4) === 1, `mean reversion uses the unclamped initial difficulty of Easy (${d0easy.toFixed(4)}, about -4.77); the clamped one is 1`);
ok(Math.abs(F.nextDifficulty(5, 3) - (F.W[7] * d0easy + (1 - F.W[7]) * 5)) < 1e-12, 'nextDifficulty(5, good) = w7 * D0(easy, unclamped) + (1 - w7) * 5');
const card19 = {word: 'w', reps: 2, interval: 3, ease: 2.5, due: T0, lapses: 0, stability: 3, difficulty: 5};
const at1 = F.review({...card19, lastReviewed: T0 - 1 * DAY}, GOOD, T0), at19 = F.review({...card19, lastReviewed: T0 - 1.9 * DAY}, GOOD, T0), at2 = F.review({...card19, lastReviewed: T0 - 2 * DAY}, GOOD, T0);
ok(JSON.stringify(at19) === JSON.stringify(at1) && JSON.stringify(at2) !== JSON.stringify(at1), 'retrievability uses whole elapsed days, as py-fsrs (.days): 1.9 days counts as 1');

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
// The same checks run on the embedded database here and, when CI and DATABASE_URL are set, on PostgreSQL. The test
// learners are created fresh and removed afterwards, so a shared CI database is left as it was.
const dbChecks = async (db, tag) => {
  const okT = (c, m) => ok(c, `${tag}: ${m}`);
  const saved = process.env.SCHEDULER;
  const ids = ['u-fs-' + tag, 'u-par-' + tag];
  const fresh = async id => db.tx(async q => { await q.query('DELETE FROM users WHERE id = $1', [id]); await repo.users.create(q, {id, email: id + '@example.com', name: 'FSRS ' + id, password: 'x'}); });
  try {
    okT((await db.query("SELECT 1 FROM schema_migrations WHERE name = '013_review_cards_fsrs.sql'")).rows.length === 1, 'migration 013 is applied');
    const learning = createLearning(repo);
    await fresh(ids[0]);
    const user = {id: ids[0], learningImported: true};
    const ok = okT; // the checks below report with the backend tag
    const uid = ids[0];
    for (const w of ['gate', 'luggage']) await db.tx(q => repo.learning.upsertCard(q, uid, {word: w, reps: 2, interval: 6, ease: 2.5, due: T0, lapses: 0}, T0 - 6 * DAY, {reviewed: true}));
    // flag off: exactly the SM-2 result is stored, and no FSRS state appears
    delete process.env.SCHEDULER;
    const before = (await repo.learning.cards(db, uid)).find(c => c.word === 'gate');
    const r1 = await learning.gradeReview(db, user, {word: 'gate', good: true});
    const expect = sm2(before, GOOD, Date.now());
    ok(r1.card.interval === expect.interval && r1.card.reps === expect.reps && r1.card.ease === expect.ease && !('stability' in r1.card), `flag off: gradeReview stores the SM-2 step (interval ${r1.card.interval}, reps ${r1.card.reps}) and no FSRS fields`);
    ok(r1.reviews.every(c => !('stability' in c)), 'flag off: the cards the learner gets back have their old shape');
    // flag on: the first FSRS review converts and stores the state, keeping the SM-2 columns
    process.env.SCHEDULER = 'fsrs';
    const r2 = await learning.gradeReview(db, user, {word: 'luggage', good: true});
    const row = (await db.query("SELECT * FROM review_cards WHERE user_id = $1 AND word = 'luggage'", [uid])).rows[0];
    ok(Number.isFinite(r2.card.stability) && Number(row.stability) === r2.card.stability && Number(row.difficulty) === r2.card.difficulty && Number(row.ease) === 2.5 && Number(row.reps) === 3, 'flag on: the first review stores FSRS state; ease is kept and reps updated in the SM-2 columns');
    // fix 3: a card with FSRS state, read with the flag off, comes back in the old shape (the row keeps the state)
    delete process.env.SCHEDULER;
    const FSRS_KEYS = ['stability', 'difficulty', 'fsrsState', 'fsrsStep'];
    const oldShape = c => FSRS_KEYS.every(k => !(k in c));
    const prog = await learning.progress(db, user);
    ok(prog.reviews.every(oldShape) && Number.isFinite((await repo.learning.cards(db, uid)).find(c => c.word === 'luggage').stability), 'flag off: a card with FSRS state comes back without stability, difficulty or step fields (progress list); the row keeps them');
    // back to SM-2: an SM-2 step on a row with FSRS state empties the four FSRS columns (they would be stale)
    const r3 = await learning.gradeReview(db, user, {word: 'luggage', good: true});
    const row2 = (await db.query("SELECT * FROM review_cards WHERE user_id = $1 AND word = 'luggage'", [uid])).rows[0];
    ok(oldShape(r3.card) && r3.reviews.every(oldShape) && Number(row2.reps) === 4 && ['stability', 'difficulty', 'fsrs_state', 'fsrs_step'].every(k => row2[k] === null), 'switching back to SM-2: the SM-2 step is stored and the four FSRS columns are NULL; the answer has the old shape');
    // round trip SM-2 -> FSRS -> SM-2 (a lapse) -> FSRS: the second FSRS review starts from the converted SM-2 card,
    // not from the stability the first FSRS review left behind
    {
      const w = 'ticket';
      await db.tx(q => repo.learning.upsertCard(q, uid, {word: w, reps: 3, interval: 15, ease: 2.5, due: T0, lapses: 0}, T0 - 15 * DAY, {reviewed: true}));
      process.env.SCHEDULER = 'fsrs';
      const f1 = await learning.gradeReview(db, user, {word: w, good: true});
      delete process.env.SCHEDULER;
      await learning.gradeReview(db, user, {word: w, good: false});
      const sm2Card = (await repo.learning.cards(db, uid)).find(c => c.word === w);
      process.env.SCHEDULER = 'fsrs';
      const now = Date.now();
      const fromSm2 = F.review(sm2Card, GOOD, now), fromStale = F.review({...sm2Card, stability: f1.card.stability, difficulty: f1.card.difficulty, fsrsState: f1.card.fsrsState, fsrsStep: f1.card.fsrsStep}, GOOD, now);
      const f2 = await learning.gradeReview(db, user, {word: w, good: true});
      delete process.env.SCHEDULER;
      ok(!('stability' in sm2Card) && sm2Card.lapses === 1 && f2.card.stability === fromSm2.stability && f2.card.difficulty === fromSm2.difficulty && f2.card.stability !== fromStale.stability,
        `round trip SM-2 -> FSRS -> SM-2 lapse -> FSRS: the second FSRS review starts from the converted SM-2 card (stability ${f2.card.stability}; from the stale state it would be ${fromStale.stability})`);
    }
    ok(oldShape(learnerCard({word: 'w', reps: 1, interval: 1, ease: 2.5, due: T0, lapses: 0, stability: 3, difficulty: 5, fsrsState: 2, fsrsStep: null}, {})) && 'stability' in learnerCard({word: 'w', stability: 3, difficulty: 5}, {SCHEDULER: 'fsrs'}), 'learnerCard strips FSRS fields only when SCHEDULER is not fsrs');
    // two reviews of one card at the same moment: the row lock (SELECT ... FOR UPDATE in one transaction) makes them
    // run one after the other, so both apply in order and neither update is lost
    for (const sched of ['sm2', 'fsrs']) {
      if (sched === 'fsrs') process.env.SCHEDULER = 'fsrs'; else delete process.env.SCHEDULER;
      await fresh(ids[1]);
      const pu = {id: ids[1], learningImported: true}, word = 'platform';
      await db.tx(q => repo.learning.upsertCard(q, ids[1], {word, reps: 2, interval: 6, ease: 2.5, due: T0, lapses: 0}, T0 - 6 * DAY, {reviewed: true}));
      const results = await Promise.allSettled([learning.gradeReview(db, pu, {word, good: true}), learning.gradeReview(db, pu, {word, good: true})]);
      const final = (await repo.learning.cards(db, ids[1])).find(c => c.word === word);
      const passed = results.filter(r => r.status === 'fulfilled');
      okT(passed.length === 2 && final.reps === 4 && passed.map(r => r.value.card.reps).sort().join() === '3,4', `${sched}: two reviews of one card at once both apply in order (reps 2 -> 3 -> 4, final ${final.reps}); no lost update`);
      if (sched === 'fsrs') okT(Number.isFinite(final.stability) && passed.some(r => r.value.card.stability === final.stability), 'fsrs: the stored FSRS state is the one the second review computed');
    }
    const learningSrc = await readFile(new URL('../server/learning.js', import.meta.url), 'utf8'), repoSrc = await readFile(new URL('../server/db/repo.js', import.meta.url), 'utf8');
    okT(/const card = await db\.tx\(async t => \{\s*(?:\/\/[^\n]*\n\s*)?(?:if \(pointsLedgerEnabled\(\)\) await L\.lockUser\(t, user\.id\);\s*)?const current = await L\.cardForUpdate\(t, user\.id, word\);[^]*?scheduleReview\(current[^]*?await L\.upsertCard\(t,/.test(learningSrc) && /SELECT \* FROM review_cards WHERE user_id = \$1 AND word = \$2 FOR UPDATE/.test(repoSrc), 'gradeReview reads the card FOR UPDATE, computes and writes it in one transaction');
  } finally {
    if (saved === undefined) delete process.env.SCHEDULER; else process.env.SCHEDULER = saved;
    await db.tx(async q => { for (const id of ids) await q.query('DELETE FROM users WHERE id = $1', [id]); }); // cards go with them (cascade)
  }
};
{
  const mem = await createDb({databaseUrl: '', dataDir: 'memory://'});
  try { await dbChecks(mem, 'embedded'); } finally { await mem.close(); }
  const pgUrl = process.env.CI && process.env.DATABASE_URL;
  if (pgUrl) {
    const pg = await createDb({databaseUrl: pgUrl, dataDir: 'memory://'});
    ok(pg.backend === 'postgres', `CI: the second run uses PostgreSQL (backend ${pg.backend})`);
    try { await dbChecks(pg, 'postgres'); } finally { await pg.close(); }
  } else console.log('  (the database checks also run on PostgreSQL in CI, where DATABASE_URL is set)');
}

console.log('-- migration 013: up and down');
{
  const db = await createDb({databaseUrl: '', dataDir: 'memory://'});
  try {
    const cols = async () => (await db.query("SELECT column_name FROM information_schema.columns WHERE table_name = 'review_cards' ORDER BY ordinal_position")).rows.map(r => r.column_name);
    const up = await cols();
    ok(up.includes('stability') && up.includes('difficulty') && db.applied.includes('013_review_cards_fsrs.sql'), 'up: review_cards has stability and difficulty, and 013 is recorded');
    const checks = (await db.query("SELECT conname, convalidated FROM pg_constraint WHERE conname IN ('review_cards_fsrs_state_check', 'review_cards_fsrs_step_check') ORDER BY conname")).rows;
    const mig = await readFile(new URL('../server/db/migrations/013_review_cards_fsrs.sql', import.meta.url), 'utf8');
    ok(checks.length === 2 && checks.every(c => c.convalidated) && (mig.match(/NOT VALID;/g) || []).length === 2 && (mig.match(/VALIDATE CONSTRAINT/g) || []).length === 2, 'up: the two CHECK constraints are added NOT VALID, then validated in separate statements');
    let badState = false;
    try { await db.tx(async q => { await repo.users.create(q, {id: 'u-chk', email: 'chk@example.com', name: 'Chk', password: 'x'}); await q.query("INSERT INTO review_cards (user_id, word, reps, interval_days, ease, due, lapses, created_at, fsrs_state) VALUES ('u-chk', 'gate', 0, 0, 2.5, 0, 0, 0, 7)"); }); } catch (e) { badState = /review_cards_fsrs_state_check/.test(e.message); }
    ok(badState, 'up: the CHECK constraint refuses fsrs_state 7');
    // an SM-2 write must work on a database without the two columns (before 013, or after its down script)
    const plain = await createDb({databaseUrl: '', dataDir: 'memory://'});
    try {
      await plain.tx(async q => q.exec(await readFile(new URL('../server/db/migrations-down/013_review_cards_fsrs.down.sql', import.meta.url), 'utf8')));
      const pc = (await plain.query("SELECT column_name FROM information_schema.columns WHERE table_name = 'review_cards'")).rows.map(r => r.column_name);
      ok(!pc.includes('stability') && !pc.includes('difficulty'), 'a database without the FSRS columns (013 rolled back)');
      await plain.tx(q => repo.users.create(q, {id: 'u-plain', email: 'plain@example.com', name: 'Plain', password: 'x'}));
      await plain.tx(q => repo.learning.upsertCard(q, 'u-plain', {word: 'gate', reps: 2, interval: 6, ease: 2.5, due: T0, lapses: 0}, T0 - 6 * DAY, {reviewed: true}));
      const savedS = process.env.SCHEDULER; delete process.env.SCHEDULER;
      let res = null, err = null;
      try { res = await createLearning(repo).gradeReview(plain, {id: 'u-plain', learningImported: true}, {word: 'gate', good: true}); } catch (e) { err = e; } finally { if (savedS !== undefined) process.env.SCHEDULER = savedS; }
      ok(!err && res.card.reps === 3 && !('stability' in res.card) && res.reviews.length === 1, `without the columns, SM-2 inserts and reviews work as before (${err ? err.message : 'reps ' + res.card.reps})`);
      const insertOnly = await plain.tx(q => repo.learning.upsertCard(q, 'u-plain', {word: 'luggage', reps: 0, interval: 0, ease: 2.5, due: T0, lapses: 0}, T0, {onlyIfMissing: true}));
      ok(insertOnly === true, 'and the insert-only path (legacy import) works too');
    } finally { await plain.close(); }
    const repoSrc2 = await readFile(new URL('../server/db/repo.js', import.meta.url), 'utf8');
    const upsert = repoSrc2.slice(repoSrc2.indexOf('async upsertCard'), repoSrc2.indexOf('async insertAssessment'));
    const sm2Path = upsert.slice(0, upsert.indexOf('// FSRS state'));
    ok(/if \(!fs\) \{[^]*?INSERT INTO review_cards \(user_id, word, reps, interval_days, ease, due, lapses, last_reviewed, created_at\) VALUES/.test(sm2Path) && /const reset = clearFsrs && !onlyIfMissing \? ', stability = NULL, difficulty = NULL, fsrs_state = NULL, fsrs_step = NULL' : '';/.test(sm2Path) && sm2Path.split('stability').length === 3,
      'the SM-2 path uses the original SQL; it names the FSRS columns only to empty them when clearFsrs is set (a row with FSRS state)');
    await db.tx(q => repo.users.create(q, {id: 'u-mig', email: 'mig@example.com', name: 'Mig', password: 'x'}));
    await db.tx(q => repo.learning.upsertCard(q, 'u-mig', {word: 'gate', reps: 3, interval: 15, ease: 2.4, due: T0, lapses: 1, stability: 12.5, difficulty: 6}, T0, {reviewed: true}));
    await db.tx(async q => q.exec(await readFile(new URL('../server/db/migrations-down/013_review_cards_fsrs.down.sql', import.meta.url), 'utf8')));
    const down = await cols();
    ok(['stability', 'difficulty', 'fsrs_state', 'fsrs_step'].every(c => !down.includes(c)) && down.join() === up.filter(c => !['stability', 'difficulty', 'fsrs_state', 'fsrs_step'].includes(c)).join(), `down: only the four new columns are removed (${down.length} columns left)`);
    ok((await db.query("SELECT 1 FROM schema_migrations WHERE name = '013_review_cards_fsrs.sql'")).rows.length === 0, 'down: the migration record is removed');
    const r = (await db.query("SELECT * FROM review_cards WHERE user_id = 'u-mig'")).rows[0];
    ok(Number(r.reps) === 3 && Number(r.interval_days) === 15 && Number(r.ease) === 2.4 && Number(r.lapses) === 1, 'down: the SM-2 state of the card is untouched');
    const upSql = await readFile(new URL('../server/db/migrations/013_review_cards_fsrs.sql', import.meta.url), 'utf8');
    await db.tx(async q => { await q.exec(upSql); await q.query("INSERT INTO schema_migrations (name) VALUES ('013_review_cards_fsrs.sql')"); });
    ok((await cols()).join() === up.join(), 'up again after down: the same columns as before');
  } finally { await db.close(); }
}

console.log('-- docs and registry');
const doc = await readFile(new URL('../docs/FSRS6.md', import.meta.url), 'utf8');
ok(F.W.every(w => doc.includes(String(w))) && /py-fsrs/.test(doc) && /SCHEDULER=fsrs/.test(doc) && /Fuzzing is off/.test(doc) && /MIT/.test(doc), 'docs/FSRS6.md lists the 21 parameters with their source (py-fsrs, MIT), the flag, and that fuzzing is off');
const {SOURCES} = await import('../server/sources.js');
const row = SOURCES.find(s => s.id === 'fsrs-6');
const LICENSE_URL = 'https://github.com/open-spaced-repetition/py-fsrs/blob/main/LICENSE';
ok(row && row.files.includes('server/fsrs.js') && row.status === 'not used' && row.tier === 'B' && /^MIT/.test(row.licence) && row.verified === LICENSE_URL && row.attribution.startsWith('FSRS algorithm by Open Spaced Repetition (MIT licence)') && row.attribution.includes(LICENSE_URL), 'server/sources.js registers FSRS-6: tier B, MIT, the credit and the LICENSE URL, not used while the flag is off');
ok(!SOURCES.some(s => s.id === 'fsrs-5'), 'the old FSRS-5 row is gone');
const srcDoc = await readFile(new URL('../docs/SOURCES.md', import.meta.url), 'utf8');
ok(srcDoc.includes('"FSRS algorithm by Open Spaced Repetition (MIT licence)"') && srcDoc.includes(LICENSE_URL) && srcDoc.includes('| fsrs-6 |'), 'docs/SOURCES.md has the FSRS credit and the LICENSE URL');
const pkg = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));
ok(!Object.keys({...pkg.dependencies, ...pkg.devDependencies}).some(d => /fsrs/i.test(d)), 'no new package: our own implementation');

if (failures) { console.error(`\nFSRS tests FAILED (${failures}).`); process.exit(1); }
console.log('\nFSRS tests passed.');
