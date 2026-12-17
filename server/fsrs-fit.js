// C9: fit FSRS-6 to one learner's own review history. The learner's app only sends "again" or "good", so the target
// is binary recall; the fitter minimises log loss of the FSRS retrievability curve before each review.
//
// Safety and honesty:
// - nothing is fitted below MIN_FIT_REVIEWS reviews (60), and a fit needs both recalled and forgotten reviews;
// - the last 20% of the history is held out; fitted weights replace the defaults only when they beat the defaults
//   on those unseen reviews, so a learner with little or unusual history keeps the standard FSRS-6 schedule;
// - every weight is bounded (PARAM_BOUNDS), regularised towards the defaults, and the fit is capped to the learner's
//   last MAX_FIT_HISTORY reviews. One learner's parameters are never computed from another learner's reviews.
import {W, PARAM_BOUNDS, review, retrievability, validParams} from './fsrs.js';
import {newCard} from './scheduler.js';

const DAY = 86400000;
export const MIN_FIT_REVIEWS = 60;
export const MAX_FIT_HISTORY = 800;
export const FIT_EVERY_REVIEWS = 25;       // automatic refit cadence once a fit exists
export const FIT_REFRESH_DAYS = 7;         // and not more often than weekly
export const FIT_MIN_INTERVAL_MS = 3600000; // an explicit request cannot run a fit twice in an hour
const HOLDOUT = 0.2, MIN_VALIDATION = 12, IMPROVE_BY = 0.04, RELATIVE_IMPROVEMENT = 0.05, REGULARISATION = 0.001;
const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));

const cleanEvents = rows => (Array.isArray(rows) ? rows : []).map(e => ({
  word: String(e.word || '').slice(0, 40),
  reviewedAt: Number(e.reviewedAt),
  rating: Number(e.rating),
  quality: Number(e.quality),
  elapsedDays: Number(e.elapsedDays),
  prev: e.prev && typeof e.prev === 'object' ? e.prev : {},
})).filter(e => e.word && Number.isFinite(e.reviewedAt) && [1, 2, 3, 4].includes(e.rating) && e.quality >= 0 && e.quality <= 5)
  .sort((a, b) => a.reviewedAt - b.reviewedAt || a.word.localeCompare(b.word))
  .slice(-MAX_FIT_HISTORY);

const regularisation = p => REGULARISATION * p.reduce((sum, v, i) => sum + Math.pow((v - W[i]) / (Math.abs(W[i]) + 0.1), 2), 0);

// Replays every word's history with candidate weights. Returns the mean log loss and count for the train or held-out
// part (`from` is the first global event index scored). The state before a word's first stored review is the card
// the learner actually had; after that the replay uses the candidate weights.
export function scoreHistory(events, params, from = 0, wantValidation = false) {
  const cutoff = Math.floor(events.length * (1 - HOLDOUT));
  const start = wantValidation ? Math.max(from, cutoff) : 0;
  const end = wantValidation ? events.length : cutoff;
  if (end <= start) return {loss: 0, n: 0};
  const byWord = new Map();
  for (let i = 0; i < events.length; i++) {
    const e = events[i];
    if (!byWord.has(e.word)) byWord.set(e.word, []);
    byWord.get(e.word).push({e, i});
  }
  let loss = 0, n = 0;
  for (const rows of byWord.values()) {
    let card = null;
    for (const {e, i} of rows) {
      // Reseed after a gap (scheduler switched to SM-2 and back, or history was pruned): the stored last review is
      // newer than the replayed chain, so the replay must continue from what the learner actually had.
      const storedLast = Number(e.prev?.lastReviewed);
      if (!card) card = {...newCard(e.word, e.reviewedAt), ...e.prev, word: e.word};
      else if (Number.isFinite(storedLast) && storedLast > 0 && storedLast !== card.lastReviewed) card = {...newCard(e.word, e.reviewedAt), ...e.prev, word: e.word};
      if (i >= start && i < end && Number.isFinite(card.stability) && card.stability > 0) {
        const last = Number.isFinite(card.lastReviewed) && card.lastReviewed > 0 ? card.lastReviewed : null;
        const days = last !== null ? Math.max(0, (e.reviewedAt - last) / DAY) : (Number.isFinite(e.elapsedDays) ? e.elapsedDays : card.interval || 0);
        const p = clamp(retrievability(days, card.stability, params), 1e-5, 1 - 1e-5);
        const recalled = e.rating === 1 ? 0 : 1;
        loss += -(recalled ? Math.log(p) : Math.log(1 - p));
        n++;
      }
      card = {...review(card, e.quality, e.reviewedAt, {params}), lastReviewed: e.reviewedAt};
    }
  }
  return {loss: n ? loss / n : 0, n};
}

// Fits the 21 weights by coordinate descent on the training part, then accepts only a held-out improvement.
// events: review rows for ONE learner. Returns params (the defaults when not fitted) and the measurements.
export function fitParams(rows, {minReviews = MIN_FIT_REVIEWS} = {}) {
  const events = cleanEvents(rows);
  const base = {params: [...W], fitted: false, reviews: events.length, validationReviews: 0, baselineLoss: null, fittedLoss: null, trainLoss: null};
  if (events.length < minReviews) return base;
  const recalls = new Set(events.map(e => e.rating === 1 ? 0 : 1));
  if (recalls.size < 2) return base;
  const cutoff = Math.floor(events.length * (1 - HOLDOUT));
  const baselineVal = scoreHistory(events, W, cutoff, true);
  const baselineTrain = scoreHistory(events, W, 0, false);
  if (baselineVal.n < MIN_VALIDATION) return base;
  const validRecalls = new Set(events.slice(cutoff).map(e => e.rating === 1 ? 0 : 1));
  if (validRecalls.size < 2) return {...base, validationReviews: baselineVal.n, baselineLoss: baselineVal.loss};

  let best = [...W], bestTrain = baselineTrain.loss + regularisation(best);
  // Two passes; each weight tries a small additive step and a multiplicative step, both clipped to safe bounds.
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < 21; i++) {
      const [lo, hi] = PARAM_BOUNDS[i], step = Math.max(0.001, Math.abs(W[i]) * (pass ? 0.05 : 0.15));
      let winner = best, winnerLoss = bestTrain;
      for (const v of [best[i] + step, best[i] - step, best[i] * (pass ? 1.05 : 1.15), best[i] * (pass ? 0.95 : 0.85)]) {
        const candidate = [...best];
        candidate[i] = clamp(v, lo, hi);
        if (candidate[i] === best[i]) continue;
        const loss = scoreHistory(events, candidate, 0, false).loss + regularisation(candidate);
        if (loss < winnerLoss - 1e-9) { winner = candidate; winnerLoss = loss; }
      }
      best = winner; bestTrain = winnerLoss;
    }
  }
  const fittedVal = scoreHistory(events, best, cutoff, true);
  // The held-out gain must be clearly larger than fitting noise (absolute and relative), not just positive.
  const needed = Math.max(IMPROVE_BY, baselineVal.loss * RELATIVE_IMPROVEMENT);
  const accepted = validParams(best) && fittedVal.loss + regularisation(best) < baselineVal.loss - needed;
  return {
    params: accepted ? best : [...W],
    fitted: accepted,
    reviews: events.length,
    validationReviews: baselineVal.n,
    baselineLoss: baselineVal.loss,
    fittedLoss: fittedVal.loss,
    trainLoss: bestTrain,
  };
}

// State for the learner-facing status line: whether the scheduler uses FSRS, whether the weights are fitted, and
// when the last fit was attempted. `row` is the fsrs_params row (or null).
export const fitStatus = (row, env = process.env) => ({
  enabled: env.SCHEDULER === 'fsrs',
  fitted: !!(row && row.fitted),
  fittedAt: row ? row.fittedAt : null,
  reviewCount: row ? row.reviewCount : 0,
  baselineLoss: row?.baselineLoss ?? null,
  fittedLoss: row?.fittedLoss ?? null,
});