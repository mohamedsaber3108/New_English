// FEA-8: FSRS-6 scheduler, behind the flag SCHEDULER=fsrs (default sm2: server/scheduler.js stays in charge).
//
// Same shape as the SM-2 step in server/scheduler.js: review(card, quality, now) -> a NEW card with the next state and
// due date. Pure, deterministic, dependency-free (no package: our own implementation of the FSRS-6 formulas). The 21
// default parameters are those of py-fsrs (open-spaced-repetition, MIT), fsrs/scheduler.py DEFAULT_PARAMETERS; the
// last one is the decay. py-fsrs fuzzes intervals by default; we do NOT (deterministic schedules). See docs/FSRS6.md.
//
// The card keeps every SM-2 field ({word, reps, interval, ease, due, lapses}) and adds four (migration 013):
//   stability:  days until recall probability falls to 90% (FSRS "S")
//   difficulty: 1 (easy) .. 10 (hard) (FSRS "D")
//   fsrsState:  1 learning, 2 review, 3 relearning (py-fsrs State)
//   fsrsStep:   the index of the current learning or relearning step, or null in review
// An SM-2 card has no stability. The first FSRS review converts it (toFsrs), then steps it; nothing is dropped: ease
// is kept as it was, reps, interval, due and lapses are updated the same way SM-2 would read them. The step logic
// follows py-fsrs Scheduler.review_card; tests/fsrs.test.mjs runs the py-fsrs reference vectors.

const DAY = 86400000;
// Steps as py-fsrs defaults: learning 1 and 10 minutes, relearning 10 minutes (sub-day, before the card reaches review).
export const LEARNING_STEPS_MS = Object.freeze([60 * 1000, 10 * 60 * 1000]);
export const RELEARNING_STEPS_MS = Object.freeze([10 * 60 * 1000]);
export const STATE = Object.freeze({learning: 1, review: 2, relearning: 3}); // py-fsrs State values
const MAX_INTERVAL_DAYS = 36500;
export const DESIRED_RETENTION = 0.9;    // the interval is the time until predicted recall falls to 90%

// FSRS-6 default parameters w0..w20 (py-fsrs main, fsrs/scheduler.py DEFAULT_PARAMETERS). w20 is the decay.
export const W = Object.freeze([0.212, 1.2931, 2.3065, 8.2956, 6.4133, 0.8334, 3.0194, 0.001, 1.8722, 0.1666, 0.796, 1.4835, 0.0614, 0.2629, 1.6483, 0.6014, 1.8729, 0.5425, 0.0912, 0.0658, 0.1542]);
export const DECAY = -W[20];
export const FACTOR = Math.pow(0.9, 1 / DECAY) - 1; // so that recall is exactly 90% when elapsed time equals stability
export const FUZZ = false;               // py-fsrs fuzzes intervals by default; off here so schedules are deterministic

const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));

// Ratings: 1 again, 2 hard, 3 good, 4 easy. The app has a good/again pair; SM-2 quality 0..5 is mapped so that the
// same UI grade works under either scheduler: below 3 -> again, 3 -> hard, 4 -> good, 5 -> easy.
export const ratingFromQuality = q => { const v = Number(q); return !(v >= 3) ? 1 : v >= 5 ? 4 : v >= 4 ? 3 : 2; };

export const retrievability = (elapsedDays, s) => Math.pow(1 + FACTOR * Math.max(0, elapsedDays) / s, DECAY);
export const intervalFor = (s, r = DESIRED_RETENTION) => s / FACTOR * (Math.pow(r, 1 / DECAY) - 1);
export const MIN_STABILITY = 0.001;    // as py-fsrs (STABILITY_MIN)
export const initStability = g => Math.max(MIN_STABILITY, W[g - 1]);
// clamp=false gives the raw value, which py-fsrs uses for mean reversion (D0(easy) is about -4.77 with FSRS-6)
export const initDifficulty = (g, clampIt = true) => { const d = W[4] - Math.exp(W[5] * (g - 1)) + 1; return clampIt ? clamp(d, 1, 10) : d; };

export function nextDifficulty(d, g) {
  const delta = -W[6] * (g - 3);
  const damped = d + delta * (10 - d) / 9;                  // linear damping
  return clamp(W[7] * initDifficulty(4, false) + (1 - W[7]) * damped, 1, 10); // mean reversion towards the unclamped D0(easy), as py-fsrs
}
export function recallStability(d, s, r, g) {
  const hard = g === 2 ? W[15] : 1, easy = g === 4 ? W[16] : 1;
  return s * (Math.exp(W[8]) * (11 - d) * Math.pow(s, -W[9]) * (Math.exp(W[10] * (1 - r)) - 1) * hard * easy + 1);
}
export function forgetStability(d, s, r) {
  const longTerm = W[11] * Math.pow(d, -W[12]) * (Math.pow(s + 1, W[13]) - 1) * Math.exp(W[14] * (1 - r));
  return Math.min(longTerm, s / Math.exp(W[17] * W[18]));   // FSRS-6: capped by the short-term term (below s)
}
// A second review on the same day (FSRS-6): S * e^(w17 (G - 3 + w18)) * S^(-w19); good and easy never lower S.
export function shortTermStability(s, g) {
  let inc = Math.exp(W[17] * (g - 3 + W[18])) * Math.pow(s, -W[19]);
  if (g >= 3) inc = Math.max(inc, 1);
  return s * inc;
}


// Converts an SM-2 card into FSRS state, the first time FSRS reviews it. Default taken, owner may change:
//   a new card (never reviewed) gets no state here: it starts in learning, step 0, and its first rating sets S and D;
//   a reviewed card starts in review with its schedule kept: stability = its current interval (SM-2 also aims at high
//   recall at that point), difficulty from ease: 2.5 (the SM-2 default) -> 5, 1.3 (the SM-2 minimum) -> 10, 3.5+ -> 1.
export function toFsrs(card) {
  if (Number.isFinite(card?.stability) && Number.isFinite(card?.difficulty)) {
    const st = [1, 2, 3].includes(card.fsrsState) ? card.fsrsState : STATE.review;
    return {stability: card.stability, difficulty: card.difficulty, state: st, step: st === STATE.review ? null : (Number.isInteger(card.fsrsStep) ? card.fsrsStep : 0)};
  }
  const reviewed = (card?.reps | 0) > 0 || (card?.lapses | 0) > 0 || (card?.interval || 0) > 0;
  if (!reviewed) return null;
  const ease = Number.isFinite(card.ease) ? card.ease : 2.5;
  return {stability: Math.max(MIN_STABILITY, card.interval || 1), difficulty: clamp(ease < 2.5 ? 5 + (2.5 - ease) / 1.2 * 5 : 5 - (ease - 2.5) * 4, 1, 10), state: STATE.review, step: null};
}

const nextIntervalDays = s => clamp(Math.round(intervalFor(s)), 1, MAX_INTERVAL_DAYS);
// py-fsrs: the "hard" step on the first learning step is halfway between the first two steps (or 1.5x a single one)
const hardStep = (steps, step) => step === 0 && steps.length === 1 ? steps[0] * 1.5 : step === 0 && steps.length >= 2 ? (steps[0] + steps[1]) / 2 : steps[step];

// Pure FSRS step, following py-fsrs Scheduler.review_card (fuzzing off). card: an SM-2 or FSRS card; quality: SM-2
// quality 0..5 (gradeFromBinary gives 2 or 4); now: epoch ms. lastReviewed (epoch ms) gives the elapsed time in WHOLE
// days, as py-fsrs; a card with no lastReviewed uses its interval.
export function review(card, quality, now = Date.now()) {
  const g = ratingFromQuality(quality);
  const base = {word: card.word, reps: card.reps | 0, interval: card.interval || 0, ease: Number.isFinite(card.ease) ? card.ease : 2.5, lapses: card.lapses | 0};
  const prev = toFsrs(card);
  const last = Number.isFinite(card.lastReviewed) && card.lastReviewed > 0 ? card.lastReviewed : null;
  const days = last !== null ? Math.max(0, Math.floor((now - last) / DAY)) : base.interval;
  let state = prev ? prev.state : STATE.learning, step = prev ? prev.step : 0, s, d;
  if (!prev) { s = initStability(g); d = initDifficulty(g); }
  else {
    if (last !== null && days < 1) s = shortTermStability(prev.stability, g);
    else {
      const r = retrievability(days, prev.stability);
      s = g === 1 ? forgetStability(prev.difficulty, prev.stability, r) : recallStability(prev.difficulty, prev.stability, r, g);
    }
    d = nextDifficulty(prev.difficulty, g);
  }
  s = Math.max(MIN_STABILITY, s);
  // where the card goes next, and after how long
  let waitMs;
  const toReview = () => { state = STATE.review; step = null; waitMs = nextIntervalDays(s) * DAY; };
  if (state === STATE.learning || state === STATE.relearning) {
    const steps = state === STATE.learning ? LEARNING_STEPS_MS : RELEARNING_STEPS_MS;
    if (!steps.length || (step >= steps.length && g >= 2)) toReview();
    else if (g === 1) { step = 0; waitMs = steps[0]; }
    else if (g === 2) waitMs = hardStep(steps, step);
    else if (g === 3) { if (step + 1 >= steps.length) toReview(); else { step += 1; waitMs = steps[step]; } }
    else toReview();
  } else if (g === 1) {
    if (!RELEARNING_STEPS_MS.length) waitMs = nextIntervalDays(s) * DAY;
    else { state = STATE.relearning; step = 0; waitMs = RELEARNING_STEPS_MS[0]; }
  } else waitMs = nextIntervalDays(s) * DAY;
  const fs = {stability: s, difficulty: d, fsrsState: state, fsrsStep: step};
  const interval = state === STATE.review ? Math.round(waitMs / DAY) : 0; // SM-2 reads interval in days; steps are 0
  // SM-2 fields, read the same way: again resets reps and counts a lapse, any pass adds a rep
  if (g === 1) return {...base, reps: 0, interval, due: now + waitMs, lapses: base.lapses + 1, ...fs};
  return {...base, reps: base.reps + 1, interval, due: now + waitMs, ...fs};
}

// The switch. SCHEDULER=fsrs turns FSRS on; anything else (or unset) keeps SM-2.
export const schedulerName = (env = process.env) => env.SCHEDULER === 'fsrs' ? 'fsrs' : 'sm2';
