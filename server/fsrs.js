// FEA-8: FSRS-5 scheduler, behind the flag SCHEDULER=fsrs (default sm2: server/scheduler.js stays in charge).
//
// Same shape as the SM-2 step in server/scheduler.js: review(card, quality, now) -> a NEW card with the next state and
// due date. Pure, deterministic, dependency-free (no package: this is our own implementation of the published FSRS-5
// formulas). Parameters and formulas: the open-spaced-repetition project (FSRS-5 default weights); see docs/FSRS.md,
// where the values are listed with their source and the points still to check against it.
//
// The card keeps every SM-2 field ({word, reps, interval, ease, due, lapses}) and adds two:
//   stability:  days until recall probability falls to 90% (FSRS "S")
//   difficulty: 1 (easy) .. 10 (hard) (FSRS "D")
// An SM-2 card has no stability. The first FSRS review converts it (toFsrs), then steps it; nothing is dropped: ease
// is kept as it was, reps, interval, due and lapses are updated the same way SM-2 would read them.

const DAY = 86400000;
const RELEARN_MS = 10 * 60 * 1000;       // after "again": back in 10 minutes, as SM-2 does
const MAX_INTERVAL_DAYS = 36500;
export const DESIRED_RETENTION = 0.9;    // the interval is the time until predicted recall falls to 90%

// FSRS-5 default parameters w0..w18 (open-spaced-repetition, FSRS-5 defaults). See docs/FSRS.md.
export const W = Object.freeze([0.40255, 1.18385, 3.173, 15.69105, 7.1949, 0.5345, 1.4604, 0.0046, 1.54575, 0.1192, 1.01925, 1.9395, 0.11, 0.29605, 2.2698, 0.2315, 2.9898, 0.51655, 0.6621]);
export const DECAY = -0.5;
export const FACTOR = 19 / 81;           // so that recall is exactly 90% when elapsed time equals stability

const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
const round = (x, d = 6) => Math.round(x * 10 ** d) / 10 ** d; // fixed precision: same output on every machine

// Ratings: 1 again, 2 hard, 3 good, 4 easy. The app has a good/again pair; SM-2 quality 0..5 is mapped so that the
// same UI grade works under either scheduler: below 3 -> again, 3 -> hard, 4 -> good, 5 -> easy.
export const ratingFromQuality = q => { const v = Number(q); return !(v >= 3) ? 1 : v >= 5 ? 4 : v >= 4 ? 3 : 2; };

export const retrievability = (elapsedDays, s) => Math.pow(1 + FACTOR * Math.max(0, elapsedDays) / s, DECAY);
export const intervalFor = (s, r = DESIRED_RETENTION) => s / FACTOR * (Math.pow(r, 1 / DECAY) - 1);
export const initStability = g => Math.max(0.1, W[g - 1]);
export const initDifficulty = g => clamp(W[4] - Math.exp(W[5] * (g - 1)) + 1, 1, 10);

export function nextDifficulty(d, g) {
  const delta = -W[6] * (g - 3);
  const damped = d + delta * (10 - d) / 9;                  // linear damping (FSRS-5)
  return clamp(W[7] * initDifficulty(4) + (1 - W[7]) * damped, 1, 10); // mean reversion towards D0(easy)
}
export function recallStability(d, s, r, g) {
  const hard = g === 2 ? W[15] : 1, easy = g === 4 ? W[16] : 1;
  return s * (Math.exp(W[8]) * (11 - d) * Math.pow(s, -W[9]) * (Math.exp(W[10] * (1 - r)) - 1) * hard * easy + 1);
}
export function forgetStability(d, s, r) {
  const sf = W[11] * Math.pow(d, -W[12]) * (Math.pow(s + 1, W[13]) - 1) * Math.exp(W[14] * (1 - r));
  return Math.min(sf, s);                                    // after a lapse, never more stable than before
}
export const shortTermStability = (s, g) => s * Math.exp(W[17] * (g - 3 + W[18])); // a second review on the same day

// Converts an SM-2 card into FSRS state, the first time FSRS reviews it. Default taken, owner may change:
//   a new card (never reviewed) gets no state here: its first rating sets the initial S and D;
//   a reviewed card keeps its schedule: stability = its current interval (SM-2 also aims at high recall at that point),
//   difficulty from ease: 2.5 (the SM-2 default) -> 5, 1.3 (the SM-2 minimum) -> 10, 3.5 or more -> 1.
export function toFsrs(card) {
  if (Number.isFinite(card?.stability) && Number.isFinite(card?.difficulty)) return {stability: card.stability, difficulty: card.difficulty};
  const reviewed = (card?.reps | 0) > 0 || (card?.lapses | 0) > 0 || (card?.interval || 0) > 0;
  if (!reviewed) return null;
  const ease = Number.isFinite(card.ease) ? card.ease : 2.5;
  return {stability: Math.max(0.1, card.interval || 1), difficulty: round(clamp(ease < 2.5 ? 5 + (2.5 - ease) / 1.2 * 5 : 5 - (ease - 2.5) * 4, 1, 10))};
}

// Pure FSRS step. card: an SM-2 or FSRS card; quality: SM-2 quality 0..5 (gradeFromBinary gives 2 or 4); now: epoch ms.
// lastReviewed (epoch ms) on the card gives the elapsed time; without it, the card's interval is used.
export function review(card, quality, now = Date.now()) {
  const g = ratingFromQuality(quality);
  const base = {word: card.word, reps: card.reps | 0, interval: card.interval || 0, ease: Number.isFinite(card.ease) ? card.ease : 2.5, lapses: card.lapses | 0};
  const state = toFsrs(card);
  let s, d;
  if (!state) { s = initStability(g); d = initDifficulty(g); }
  else {
    const elapsed = Number.isFinite(card.lastReviewed) && card.lastReviewed > 0 ? (now - card.lastReviewed) / DAY : base.interval;
    d = nextDifficulty(state.difficulty, g);
    if (elapsed < 1 && Number.isFinite(card.lastReviewed) && card.lastReviewed > 0) s = shortTermStability(state.stability, g);
    else {
      const r = retrievability(elapsed, state.stability);
      s = g === 1 ? forgetStability(state.difficulty, state.stability, r) : recallStability(state.difficulty, state.stability, r, g);
    }
  }
  s = round(Math.max(0.1, s)); d = round(d);
  if (g === 1) return {...base, reps: 0, interval: 0, due: now + RELEARN_MS, lapses: base.lapses + 1, stability: s, difficulty: d};
  const interval = clamp(Math.round(intervalFor(s)), 1, MAX_INTERVAL_DAYS);
  return {...base, reps: base.reps + 1, interval, due: now + interval * DAY, stability: s, difficulty: d};
}

// The switch. SCHEDULER=fsrs turns FSRS on; anything else (or unset) keeps SM-2.
export const schedulerName = (env = process.env) => env.SCHEDULER === 'fsrs' ? 'fsrs' : 'sm2';
