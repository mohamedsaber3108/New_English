// Learning engine (server side): rules for recording activities, XP, streaks, skill evidence and review cards, plus
// the service functions that apply them in the database. Progress shown to the learner is computed from stored
// records; the browser can no longer set XP, streaks or review state directly.
import {buildModel, skillEvidence} from './learnermodel.js';
import {randomUUID} from 'node:crypto';
import {newCard, review as sm2, gradeFromBinary, normalizeCard} from './scheduler.js';
import {review as fsrsReview, schedulerName, ratingFromQuality, validParams} from './fsrs.js';
import {fitParams, fitStatus, MIN_FIT_REVIEWS, MAX_FIT_HISTORY, FIT_EVERY_REVIEWS, FIT_REFRESH_DAYS, FIT_MIN_INTERVAL_MS} from './fsrs-fit.js';
import {award as awardPoints, awardActivity, pointsLedgerEnabled} from './points.js';
import {streakFreezeEnabled, readFrozen, mergeDays} from './streakfreeze.js';

// ---------------------------------------------------------------- rules (pure)
export const KINDS = ['simulation', 'coach', 'story', 'writing', 'pronunciation'];
const KIND_BY_REF = {coach: 'coach', story: 'story', reader: 'story', writing: 'writing', pronunciation: 'pronunciation'};
// Same mapping the learner UI has always used for "evidence" per skill.
const SKILL_BY_KIND = {writing: 'Writing', story: 'Reading', pronunciation: 'Pronunciation', coach: 'Conversation', simulation: 'Functional English'};
export const XP_PER_ACTIVITY = 25;
export const DAILY_XP_ACTIVITIES = () => Number(process.env.LEARNING_DAILY_XP_ACTIVITIES || 20); // anti-farming cap
export const MAX_REVIEW_CARDS = 500;
export const MAX_WORDS_PER_ACTIVITY = 20;

// Learner calendar day in Cairo time (the product's primary market). Used for streaks and daily caps.
export function learnerDay(ts = Date.now()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', {timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit'}).formatToParts(new Date(ts)).map(x => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}`;
}
// Milliseconds from `ts` to the next midnight in Cairo (when the daily AI cap resets). At least 1 second.
// shortcut: on the two days a year when Cairo changes its clock this is off by one hour; fine for a "resets in about" message.
export function msUntilCairoMidnight(ts = Date.now()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', {timeZone: 'Africa/Cairo', hourCycle: 'h23', hour: '2-digit', minute: '2-digit', second: '2-digit'}).formatToParts(new Date(ts)).map(x => [x.type, x.value]));
  const sinceMidnight = (Number(p.hour) * 3600 + Number(p.minute) * 60 + Number(p.second)) * 1000 + (ts % 1000);
  return Math.max(1000, 86400000 - sinceMidnight);
}
const prevDay = d => { const t = new Date(d + 'T12:00:00Z'); t.setUTCDate(t.getUTCDate() - 1); return t.toISOString().slice(0, 10); };

// Streak freeze (feature 13): one missed day inside a streak is covered automatically, up to STREAK_FREEZES per 30 days
// of the streak. The Control Center sets it (gamification.streakFreezes, default 1; 0 turns freezes off) through
// setStreakFreezes, so the dashboard, the Trophy room and automation rules all count the same streak.
let STREAK_FREEZES = 0;
export const setStreakFreezes = n => { STREAK_FREEZES = Math.max(0, Math.min(3, Math.floor(Number(n) || 0))); };
export const streakFreezes = () => STREAK_FREEZES;
// {streak, frozen: [covered days, newest first], freezesLeft}. A streak survives until the end of the next day.
export function streakInfo(daysDesc, today = learnerDay(), {freezes = STREAK_FREEZES} = {}) {
  const set = new Set(daysDesc);
  let d = set.has(today) ? today : prevDay(today), n = 0, span = 0;
  const frozen = [];
  const allowed = () => freezes * (1 + Math.floor(span / 30));
  for (;;) {
    if (set.has(d)) { n++; span++; d = prevDay(d); continue; }
    // a single missed day, with activity the day before it, is covered while a freeze is left
    if (freezes > 0 && frozen.length < allowed() && set.has(prevDay(d))) { frozen.push(d); span++; d = prevDay(d); continue; }
    break;
  }
  if (!n) return {streak: 0, frozen: [], freezesLeft: freezes};
  return {streak: n, frozen, freezesLeft: Math.max(0, allowed() - frozen.length)};
}
// Consecutive active days ending today or yesterday, with any streak freezes applied.
export function streakFrom(daysDesc, today = learnerDay(), opts) { return streakInfo(daysDesc, today, opts).streak; }

const cleanText = (v, max) => String(v ?? '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, max);
// Validates and normalizes an activity submitted by the learner app. Throws {status: 400} on bad input.
export function parseActivity(body = {}) {
  const ref = cleanText(body.ref ?? body.id, 40).toLowerCase();
  if (!/^[a-z0-9][a-z0-9_-]{1,39}$/.test(ref)) throw Object.assign(Error('Invalid activity reference.'), {status: 400});
  const kind = Object.hasOwn(KIND_BY_REF, ref) ? KIND_BY_REF[ref] : 'simulation'; // own keys only: ref 'constructor' is a plain simulation
  const title = cleanText(body.title, 120);
  if (title.length < 2) throw Object.assign(Error('Activity title is required.'), {status: 400});
  const words = Array.isArray(body.words) ? [...new Set(body.words.map(w => cleanText(w, 40).toLowerCase()).filter(w => w.length >= 2))].slice(0, MAX_WORDS_PER_ACTIVITY) : [];
  const clientId = body.clientId == null ? null : cleanText(body.clientId, 64);
  if (clientId !== null && !/^[A-Za-z0-9_-]{8,64}$/.test(clientId)) throw Object.assign(Error('Invalid client id.'), {status: 400});
  const metrics = body.metrics && typeof body.metrics === 'object' && !Array.isArray(body.metrics) && JSON.stringify(body.metrics).length <= 2000 ? body.metrics : {};
  return {ref, kind, title, words, clientId, summary: cleanText(body.summary, 400), metrics, skill: SKILL_BY_KIND[kind]};
}

// FSRS state is carried only when the card has it, so an SM-2 card keeps exactly its old shape.
const toCardRow = c => ({word: c.word, reps: c.reps, interval: c.interval, ease: c.ease, due: c.due, lapses: c.lapses,
  ...(Number.isFinite(c.stability) && Number.isFinite(c.difficulty) ? {stability: c.stability, difficulty: c.difficulty, fsrsState: c.fsrsState, fsrsStep: c.fsrsStep ?? null} : {})});
// FEA-8: SCHEDULER=fsrs picks FSRS-6 (server/fsrs.js); anything else keeps SM-2, unchanged.
export const scheduleReview = (card, quality, now, env = process.env, params) => schedulerName(env) === 'fsrs' ? fsrsReview(card, quality, now, {params}) : sm2(card, quality, now);
// What the learner gets back: with the flag off, a card keeps its old shape even when its row holds FSRS state
// (from an earlier FSRS run); the state stays in the row. The data export still returns the whole row.
export const learnerCard = (card, env = process.env) => {
  if (schedulerName(env) === 'fsrs') return card;
  const {stability, difficulty, fsrsState, fsrsStep, ...old} = card;
  return old;
};

// ---------------------------------------------------------------- services (database)
// repo: server/db/repo.js; q: db or transaction handle.
export function createLearning(repo) {
  const L = repo.learning;

  // Converts a learner's legacy browser-synced blob (profile.sessions / reviews / xp) into records, once.
  async function ensureImported(q, user) {
    if (user.learningImported) return;
    await q.tx(async t => {
      const fresh = await L.lockImportFlag(t, user.id);
      if (fresh === null || fresh === true) return;
      const p = user.profile || {};
      const now = Date.now();
      let given = 0;
      for (const s of Array.isArray(p.sessions) ? p.sessions.slice(0, 60) : []) {
        let a; try { a = parseActivity({ref: s.id || 'practice', title: s.title || 'Practice', words: s.words, summary: s.summary}); } catch { continue; }
        const at = Number.isFinite(Date.parse(s.date)) ? new Date(s.date) : new Date(now);
        await L.insertActivity(t, {id: randomUUID(), userId: user.id, clientId: null, ...a, xp: XP_PER_ACTIVITY, day: learnerDay(at.getTime()), createdAt: at.toISOString()});
        given += XP_PER_ACTIVITY;
      }
      const rest = Math.max(0, Math.floor(Number(p.xp) || 0) - given);
      if (rest > 0) await L.insertActivity(t, {id: randomUUID(), userId: user.id, clientId: null, ref: 'legacy', kind: 'legacy', title: 'Earlier progress', skill: 'Functional English', words: [], summary: 'Progress recorded before server-side tracking.', metrics: {imported: true}, xp: rest, day: learnerDay(now), createdAt: new Date(now).toISOString()});
      for (const r of Array.isArray(p.reviews) ? p.reviews.slice(0, MAX_REVIEW_CARDS) : []) {
        const c = normalizeCard(r, now);
        if (c && /^.{2,40}$/.test(c.word)) await L.upsertCard(t, user.id, {...toCardRow(c), word: c.word.toLowerCase()}, now, {onlyIfMissing: true});
      }
      await L.setImported(t, user.id);
    });
    user.learningImported = true;
  }

  // Server-computed progress in the exact shape the learner UI uses for its profile object.
  async function progress(q, user) {
    await ensureImported(q, user);
    // Sequential on purpose: one pooled connection per request, even under load.
    const {xp, days, evidence, completed, last} = await L.summary(q, user.id);
    const recent = await L.recentActivities(q, user.id, 60);
    const cards = await L.cards(q, user.id);
    const latest = await L.latestAssessment(q, user.id);
    const assessments = latest ? await L.assessments(q, user.id) : [];
    const out = {
      skillEvidence: skillEvidence(buildModel({activities: recent, assessments}), assessments),
      xp, streak: streakFrom(streakFreezeEnabled() ? mergeDays(days, await readFrozen(q, user.id)) : days), lastActive: last ? new Date(last).toDateString() : '',
      evidence, completed, reviews: cards.map(c => learnerCard(c)),
      sessions: recent.map(a => ({id: a.ref, title: a.title, date: a.createdAt, words: a.words, summary: a.summary, score: null, xp: a.xp})),
    };
    if (latest) Object.assign(out, {level: latest.result.level, skills: latest.result.skills, assessmentDone: true, assessedAt: latest.createdAt});
    return out;
  }

  // Records a completed activity. Idempotent per clientId. XP only for the first N activities per learner day.
  async function recordActivity(db, user, body) {
    const a = parseActivity(body);
    await ensureImported(db, user);
    const now = Date.now(), day = learnerDay(now);
    const res = await db.tx(async t => {
      await L.lockUser(t, user.id); // serializes this learner's writes: daily cap and card count stay exact
      if (a.clientId) { const dup = await L.byClientId(t, user.id, a.clientId); if (dup) return {activity: dup, duplicate: true}; }
      const today = await L.countXpActivitiesOnDay(t, user.id, day);
      // Step 2.4: the first repeat of a task on a day earns XP, further repeats of it do not.
      const task = typeof a.metrics.task === 'string' ? a.metrics.task.slice(0, 80) : null;
      const same = task ? Number((await t.query("SELECT count(*) AS n FROM learning_activities WHERE user_id = $1 AND day = $2 AND metrics->>'task' = $3", [user.id, day, task])).rows[0].n) : 0;
      const xp = today < DAILY_XP_ACTIVITIES() && same < 2 ? XP_PER_ACTIVITY : 0;
      const activity = {id: randomUUID(), userId: user.id, ...a, xp, day, createdAt: new Date(now).toISOString()};
      await L.insertActivity(t, activity);
      // FEA-11: points in the same transaction (learner row locked above); nothing when POINTS_LEDGER is off
      const points = await awardActivity(t, {userId: user.id, activity, day, now});
      let added = 0;
      if (a.words.length) {
        let count = await L.cardCount(t, user.id);
        for (const w of a.words) {
          if (count >= MAX_REVIEW_CARDS) break;
          if (await L.upsertCard(t, user.id, toCardRow(newCard(w, now)), now, {onlyIfMissing: true})) { count++; added++; }
        }
      }
      return {activity: {id: activity.id, ref: a.ref, kind: a.kind, xp, createdAt: activity.createdAt, newCards: added, ...(pointsLedgerEnabled() ? {points} : {})}, duplicate: false};
    });
    return {...res, progress: await progress(db, user)};
  }

  // C9: fits this learner's FSRS weights from their own review history and stores them. It never reads another
  // learner's reviews. With fewer than 60 reviews, or no held-out improvement, the row keeps the FSRS-6 defaults.
  async function fitReviewTiming(db, userId, {now = Date.now()} = {}) {
    if (schedulerName() !== 'fsrs') return fitStatus(null);
    // One fit per learner per hour, claimed atomically: parallel requests cannot all run a fit.
    const claimed = await L.claimFsrsFit(db, userId, now, FIT_MIN_INTERVAL_MS);
    if (!claimed) {
      const current = await L.fsrsParams(db, userId);
      return {...fitStatus(current), reviewCount: current?.reviewCount || 0, reviewsUsed: 0, fresh: false};
    }
    const total = await L.reviewEventCount(db, userId);
    const events = await L.reviewEvents(db, userId, MAX_FIT_HISTORY);
    const result = fitParams(events);
    const row = {userId, params: result.params, fitted: result.fitted, fittedAt: now, reviewCount: Math.min(total, 1000),
      baselineLoss: result.baselineLoss, fittedLoss: result.fittedLoss};
    await L.saveFsrsParams(db, row);
    if (total > 1000) await L.pruneReviewEvents(db, userId, 1000);
    return {...fitStatus({...row, fittedAt: now}), reviewsUsed: result.reviews, validationReviews: result.validationReviews,
      baselineLoss: result.baselineLoss, fittedLoss: result.fittedLoss, fresh: true};
  }
  // After 60 reviews, and then every 25 reviews (at most weekly), refresh the learner's fit after a review.
  async function maybeFitFSRS(db, userId, {now, row, count}) {
    if (count < MIN_FIT_REVIEWS || schedulerName() !== 'fsrs') return null;
    // The first fit happens at the threshold even if the learner asked for one early; later fits are every
    // FIT_EVERY_REVIEWS and at most weekly.
    const firstFit = !row || row.reviewCount < MIN_FIT_REVIEWS;
    if (!firstFit && (count - row.reviewCount < FIT_EVERY_REVIEWS || now - row.fittedAt < FIT_REFRESH_DAYS * 86400000)) return null;
    try { return await fitReviewTiming(db, userId, {now}); } catch { return null; } // a fit never breaks a review
  }

  // Grades one review card (SM-2, or FSRS-6 under SCHEDULER=fsrs) and stores the new state.
  async function gradeReview(db, user, body) {
    const word = cleanText(body?.word, 40).toLowerCase();
    if (word.length < 2 || typeof body?.good !== 'boolean') throw Object.assign(Error('Send {word, good: true|false}.'), {status: 400});
    await ensureImported(db, user);
    const now = Date.now();
    let points = null, eventCount = 0, fitRow = null;
    const fsrsOn = schedulerName() === 'fsrs';
    const card = await db.tx(async t => {
      // with points on, the learner row is locked first, in the same order as recordActivity (no deadlock)
      if (pointsLedgerEnabled()) await L.lockUser(t, user.id);
      const current = await L.cardForUpdate(t, user.id, word);
      if (!current) throw Object.assign(Error('This word is not in your review list.'), {status: 404});
      // C9: the learner's own fitted weights, once they have some. Invalid or absent -> FSRS-6 defaults.
      if (fsrsOn) fitRow = await L.fsrsParams(t, user.id);
      const fitted = fitRow?.fitted && validParams(fitRow.params) ? fitRow.params : undefined;
      const quality = gradeFromBinary(body.good);
      const next = scheduleReview(current, quality, now, process.env, fitted);
      // An SM-2 step after FSRS state: empty the FSRS columns (stale once SM-2 moves the card); FSRS converts afresh.
      await L.upsertCard(t, user.id, toCardRow(next), now, {reviewed: true, clearFsrs: Number.isFinite(current.stability) && !Number.isFinite(next.stability)});
      // C9: remember what the card looked like and how the learner answered, for this learner's own fit. The event
      // and the new card commit together, so a failed review never leaves half a history.
      if (fsrsOn) {
        const last = Number.isFinite(current.lastReviewed) && current.lastReviewed > 0 ? current.lastReviewed : null;
        const elapsedDays = last !== null ? Math.max(0, (now - last) / 86400000) : (current.interval || 0);
        await L.insertReviewEvent(t, {userId: user.id, word, reviewedAt: now, rating: ratingFromQuality(quality), quality, elapsedDays,
          prev: {word: current.word, reps: current.reps, interval: current.interval, ease: current.ease, due: current.due, lapses: current.lapses, lastReviewed: current.lastReviewed,
            ...(Number.isFinite(current.stability) && Number.isFinite(current.difficulty) ? {stability: current.stability, difficulty: current.difficulty, fsrsState: current.fsrsState, fsrsStep: current.fsrsStep} : {})}});
        eventCount = await L.reviewEventCount(t, user.id);
        if (eventCount % 100 === 0) await L.pruneReviewEvents(t, user.id, 1000);
      }
      // FEA-11: a remembered card earns retrieval points once per card per learner day
      if (body.good) { const day = learnerDay(now); points = await awardPoints(t, {userId: user.id, rule: 'retrieval', source: `${word}:${day}`, day, now}); }
      return next;
    });
    if (fsrsOn) await maybeFitFSRS(db, user.id, {now, row: fitRow, count: eventCount});
    return {card: learnerCard(toCardRow(card)), reviews: (await L.cards(db, user.id)).map(c => learnerCard(c)), ...(pointsLedgerEnabled() ? {points: points ? [points] : []} : {})};
  }

  // FEA-5 retake rule: one completed placement v2 attempt per learner per `days` days. retryAt is when the next one is
  // allowed, or null when one is allowed now.
  async function placementV2RetryAt(q, userId, days, now = Date.now()) {
    const last = await L.lastPlacementV2Since(q, userId, new Date(now - days * 86400000).toISOString());
    return last ? new Date(Date.parse(last) + days * 86400000).toISOString() : null;
  }
  // How many completed v2 attempts the learner has stored (a count over all their rows): the item-order seed. Other
  // rows (overrides, v1 results) do not move it, so the seed cannot change in the middle of an attempt.
  async function placementV2Attempts(q, userId) {
    return L.placementV2Count(q, userId);
  }
  // Atomic: the learner row is locked (FOR UPDATE) for the check and the insert in one transaction, so of several
  // parallel attempts exactly one is stored; the others get {retryAt} and store nothing.
  async function recordPlacementV2(db, userId, answers, result, days) {
    return db.tx(async t => {
      await L.lockUser(t, userId);
      const now = Date.now(), retryAt = await placementV2RetryAt(t, userId, days, now);
      if (retryAt) return {stored: false, retryAt};
      const row = {id: randomUUID(), userId, kind: 'placement', answers, result, createdAt: new Date(now).toISOString()};
      await L.insertAssessment(t, row);
      return {stored: true, row};
    });
  }

  async function recordAssessment(db, userId, answers, result) {
    const row = {id: randomUUID(), userId, kind: 'placement', answers, result, createdAt: new Date().toISOString()};
    await L.insertAssessment(db, row);
    return row;
  }

  return {ensureImported, progress, recordActivity, gradeReview, fitReviewTiming, recordAssessment, placementV2RetryAt, recordPlacementV2, placementV2Attempts};
}
