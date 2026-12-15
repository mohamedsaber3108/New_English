// Pack 11 (C9): FSRS-6 review timing fitted to each learner's own review history.
// Pure checks for the fitter and bounds, then database checks for history, per-learner isolation and the migration.
import {readFile} from 'node:fs/promises';
import * as F from '../server/fsrs.js';
import {fitParams, fitStatus, MIN_FIT_REVIEWS} from '../server/fsrs-fit.js';
import {newCard, gradeFromBinary} from '../server/scheduler.js';
import {createLearning, scheduleReview} from '../server/learning.js';
import {createDb} from '../server/db/index.js';
import * as repo from '../server/db/repo.js';

let failures = 0;
const ok = (c, m) => { if (c) console.log('  PASS:', m); else { console.error('  FAIL:', m); failures++; } };
const DAY = 86400000, T0 = Date.parse('2026-01-01T08:00:00Z');
const GOOD = gradeFromBinary(true), AGAIN = gradeFromBinary(false);
let seed = 42;
const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };

// A synthetic learner who reviews when the card is due; their recall follows `trueW`, which may differ from FSRS-6.
function historyFor(trueW, words = 12, reviews = 12) {
  const events = [];
  seed = 42;
  for (let w = 0; w < words; w++) {
    let card = newCard('w' + w, T0), t = T0;
    for (let k = 0; k < reviews; k++) {
      const prev = {...card}, last = card.lastReviewed || 0, elapsed = last ? (t - last) / DAY : 0;
      const p = card.stability ? F.retrievability(elapsed, card.stability, trueW) : 0.5;
      const recalled = rnd() < p, quality = recalled ? GOOD : AGAIN;
      events.push({word: 'w' + w, reviewedAt: t, rating: recalled ? 3 : 1, quality, elapsedDays: elapsed, prev});
      card = {...F.review(card, quality, t, {params: trueW}), lastReviewed: t};
      t = card.due;
    }
  }
  return events.sort((a, b) => a.reviewedAt - b.reviewedAt);
}

console.log('-- fitted weights are bounded and optional');
const custom = [...F.W]; custom[2] = 5; // initial stability for "good" (default w2 = 2.3065)
ok(F.validParams(F.W) && F.validParams(custom) && !F.validParams(null) && !F.validParams([1, 2]) && !F.validParams([...F.W.slice(0, 20), 99]), '21 finite weights inside the bounds are accepted; anything else is refused');
const firstCustom = F.review(newCard('gate', T0), GOOD, T0, {params: custom});
const firstDefault = F.review(newCard('gate', T0), GOOD, T0);
const firstBad = F.review(newCard('gate', T0), GOOD, T0, {params: [1]});
ok(firstCustom.stability === 5 && firstDefault.stability === F.W[2] && JSON.stringify(firstBad) === JSON.stringify(firstDefault), 'fitted weights change the schedule; bad params fall back to the defaults exactly');
ok(JSON.stringify(scheduleReview(newCard('x', T0), GOOD, T0, {SCHEDULER: 'fsrs'}, custom)) === JSON.stringify(F.review(newCard('x', T0), GOOD, T0, {params: custom})) && JSON.stringify(scheduleReview(newCard('x', T0), GOOD, T0, {}, custom)) === JSON.stringify(scheduleReview(newCard('x', T0), GOOD, T0, {})), 'scheduleReview passes params only under SCHEDULER=fsrs; SM-2 is untouched');

console.log('-- fitter');
const few = fitParams(historyFor(F.W, 4, 10));
ok(few.reviews < MIN_FIT_REVIEWS && !few.fitted && JSON.stringify(few.params) === JSON.stringify(F.W), 'fewer than 60 reviews keeps the standard weights');
const flat = fitParams(historyFor(F.W).map(e => ({...e, rating: 3, quality: GOOD})));
ok(!flat.fitted && flat.reviews >= MIN_FIT_REVIEWS, 'a history with only successful recalls is not enough to claim a personal fit');
const different = [...F.W]; different[2] = 5; different[8] = 1.2; different[11] = 2.2; different[20] = 0.2;
const learned = fitParams(historyFor(different));
ok(learned.fitted && learned.reviews >= MIN_FIT_REVIEWS && learned.validationReviews >= 12 && learned.fittedLoss < learned.baselineLoss && F.validParams(learned.params), `a history from different memory timings is fitted and better on held-out reviews (${learned.baselineLoss?.toFixed(3)} -> ${learned.fittedLoss?.toFixed(3)})`);
const standard = fitParams(historyFor(F.W));
ok(standard.reviews === 144 && standard.fittedLoss !== null, 'the fitter measures held-out loss even when it keeps the defaults');

console.log('-- database, history and per-learner scheduling');
const db = await createDb({databaseUrl: '', dataDir: 'memory://'});
const saved = process.env.SCHEDULER;
try {
  process.env.SCHEDULER = 'fsrs';
  const learning = createLearning(repo);
  await db.tx(q => repo.users.create(q, {id: 'u-fit', email: 'fit@example.com', name: 'Fit', password: 'x'}));
  await db.tx(q => repo.users.create(q, {id: 'u-other', email: 'other@example.com', name: 'Other', password: 'x'}));
  // This learner's fitted weights are stored directly, so the next review must use them.
  await db.tx(q => repo.learning.saveFsrsParams(q, {userId: 'u-fit', params: custom, fitted: true, fittedAt: T0, reviewCount: 70, baselineLoss: 0.5, fittedLoss: 0.4}));
  await db.tx(q => repo.learning.upsertCard(q, 'u-fit', {word: 'gate', reps: 0, interval: 0, ease: 2.5, due: T0, lapses: 0}, T0));
  await db.tx(q => repo.learning.upsertCard(q, 'u-other', {word: 'gate', reps: 0, interval: 0, ease: 2.5, due: T0, lapses: 0}, T0));
  const fit = await learning.gradeReview(db, {id: 'u-fit', learningImported: true}, {word: 'gate', good: true});
  const other = await learning.gradeReview(db, {id: 'u-other', learningImported: true}, {word: 'gate', good: true});
  ok(fit.card.stability === 5 && other.card.stability === F.W[2], 'a fitted learner uses their own weights; another learner still gets the defaults (no shared fit)');
  const events = await repo.learning.reviewEvents(db, 'u-fit');
  ok(events.length === 1 && events[0].rating === 3 && events[0].quality === GOOD && events[0].prev.word === 'gate' && !('stability' in events[0].prev), 'the review is logged with its rating and the card as it was before');
  ok((await repo.learning.reviewEvents(db, 'u-other')).length === 1, 'the other learner has only their own review history');
  await db.tx(q => repo.learning.saveFsrsParams(q, {userId: 'u-fit', params: [1, 2], fitted: true, fittedAt: T0, reviewCount: 70}));
  await db.tx(q => repo.learning.upsertCard(q, 'u-fit', {word: 'bad', reps: 0, interval: 0, ease: 2.5, due: T0, lapses: 0}, T0));
  const bad = await learning.gradeReview(db, {id: 'u-fit', learningImported: true}, {word: 'bad', good: true});
  ok(bad.card.stability === F.W[2], 'a corrupt stored fit falls back to the standard weights');
  // explicit fit: below the threshold is a no-op; the same hour returns the stored status without a second run.
  const early = await learning.fitReviewTiming(db, 'u-other', {now: T0 + 10});
  ok(early.reviewCount === 1 && !early.fitted && early.fresh === true, 'an explicit fit with too little history stores no personal weights');
  const second = await learning.fitReviewTiming(db, 'u-other', {now: T0 + 20});
  ok(second.fresh === false, 'a fit cannot be run twice in an hour');
  // The 60th review triggers an automatic fit attempt for this learner.
  await db.tx(q => repo.users.create(q, {id: 'u-auto', email: 'auto@example.com', name: 'Auto', password: 'x'}));
  await db.tx(q => repo.learning.upsertCard(q, 'u-auto', {word: 'fitme', reps: 0, interval: 0, ease: 2.5, due: T0, lapses: 0}, T0));
  const seedEvents = [];
  for (let i = 0; i < MIN_FIT_REVIEWS - 1; i++) seedEvents.push({userId: 'u-auto', word: 'fitme', reviewedAt: T0 + i * DAY, rating: i % 3 ? 3 : 1, quality: i % 3 ? GOOD : AGAIN, elapsedDays: 1, prev: {word: 'fitme', reps: i, interval: 1, ease: 2.5, due: T0, lapses: 0, stability: 2, difficulty: 5, fsrsState: 2, fsrsStep: null}});
  for (const e of seedEvents) await db.tx(q => repo.learning.insertReviewEvent(q, e));
  await learning.gradeReview(db, {id: 'u-auto', learningImported: true}, {word: 'fitme', good: true});
  const autoRow = await repo.learning.fsrsParams(db, 'u-auto');
  ok(autoRow && autoRow.reviewCount === MIN_FIT_REVIEWS && autoRow.fittedAt > 0 && (autoRow.fitted === false || F.validParams(autoRow.params)), `the ${MIN_FIT_REVIEWS}th review fits automatically (row stored; fitted=${autoRow?.fitted})`);
  ok(fitStatus(autoRow).enabled === true && fitStatus({...autoRow, fitted: true}, {}).enabled === false, 'fit status reports FSRS and the fit, not the weights');
  await db.tx(q => repo.users.create(q, {id: 'u-claim', email: 'claim@example.com', name: 'Claim', password: 'x'}));
  const claim1 = await db.tx(q => repo.learning.claimFsrsFit(q, 'u-claim', T0, 3600000));
  const claim2 = await db.tx(q => repo.learning.claimFsrsFit(q, 'u-claim', T0 + 1000, 3600000));
  const claim3 = await db.tx(q => repo.learning.claimFsrsFit(q, 'u-claim', T0 + 3600001, 3600000));
  ok(claim1 === true && claim2 === false && claim3 === true, 'the fit slot is claimed atomically: parallel requests cannot both fit, and the next hour opens one slot');
  // event cap
  for (let i = 0; i < 50; i++) await db.tx(q => repo.learning.insertReviewEvent(q, {userId: 'u-auto', word: 'x', reviewedAt: T0 + i, rating: 3, quality: GOOD, elapsedDays: 1, prev: {}}));
  await db.tx(q => repo.learning.pruneReviewEvents(q, 'u-auto', 20));
  ok(await repo.learning.reviewEventCount(db, 'u-auto') === 20, 'review history can be capped for one learner');
} finally {
  if (saved === undefined) delete process.env.SCHEDULER; else process.env.SCHEDULER = saved;
  await db.tx(q => q.query("DELETE FROM users WHERE id IN ('u-fit','u-other','u-auto','u-claim')"));
}

console.log('-- migration 023 down');
{
  const plain = await createDb({databaseUrl: '', dataDir: 'memory://'});
  try {
    const names = async () => (await plain.query("SELECT table_name FROM information_schema.tables WHERE table_schema='public'")).rows.map(r => r.table_name);
    const up = await names();
    ok(up.includes('review_events') && up.includes('fsrs_params') && plain.applied.includes('023_fsrs_learner_fit.sql'), 'up: both tables exist and the migration is recorded');
    await plain.tx(async q => q.exec(await readFile(new URL('../server/db/migrations-down/023_fsrs_learner_fit.down.sql', import.meta.url), 'utf8')));
    const down = await names();
    ok(!down.includes('review_events') && !down.includes('fsrs_params') && (await plain.query("SELECT 1 FROM schema_migrations WHERE name='023_fsrs_learner_fit.sql'")).rows.length === 0, 'down: both tables and the migration record are gone');
  } finally { await plain.close(); }
}
await db.close();

if (failures) { console.error(`\nPack 11 tests FAILED (${failures}).`); process.exit(1); }
console.log('\nPack 11 tests passed.');
process.exit(0);