// ADM-12 learning-quality report (GET /api/admin/learning-quality, users.read). Aggregates only, from real records
// (repo.learningQuality): no learner id, name or typed text. Small counts are hidden as in the KPIs: a count of 1-4
// learners is sent as {value: null, suppressed: true} and the screen shows "<5"; a share built on a hidden count is
// hidden too, so it cannot be worked back. A failing query throws, so the route answers an error, never zeros.
import {learnerDay} from './learning.js';
import {periodDays} from './kpis.js';
import {getAssessment} from './engine.js';
import {scenarios, activities} from '../client/src/data.js';

export const SUPPRESS_BELOW = 5;
export const IDLE_DAYS = 14;
// Lesson ids of the app. A ref outside this list is counted under 'other', so a made-up ref is never shown by name.
export const KNOWN_LESSONS = [...new Set([...scenarios.map(s => s.id), ...activities.map(a => a.id), 'coach', 'story', 'writing', 'pronunciation'])];
// Review words the app itself teaches (scenario vocabulary). Only these are named in repeated errors.
export const KNOWN_WORDS = new Set(scenarios.flatMap(s => s.words.map(w => w.toLowerCase())));

const small = n => n > 0 && n < SUPPRESS_BELOW;
// A learner count: hidden when 1-4. Zero is shown (it names nobody).
export const learners = n => small(n) ? {value: null, suppressed: true} : {value: n, suppressed: false};
// A share of two counts (0-1, 3 decimals): hidden when either count is hidden or the base is 0.
const share = (part, base) => part.suppressed || base.suppressed || !base.value ? null : Math.round(part.value / base.value * 1000) / 1000;

export const DEFINITIONS = {
  completion: 'Learners who finished the lesson at least once in the period, out of all learners active in the period. Only finished activities are recorded, so starts that were never finished are not seen.',
  dropOff: `Learners whose most recent activity (ever) is this lesson, done in the period and at least ${IDLE_DAYS} days ago, out of the learners who finished it in the period. Available for periods of ${IDLE_DAYS + 1} days or more (a shorter period has no day that is ${IDLE_DAYS} days ago).`,
  difficulty: 'Placement answers in the period: the share of attempts answered correctly (lower is harder). Hidden when the right or the wrong answers are 1-4.',
  repeatedErrors: 'Review words a learner forgot at least twice (2+ lapses), reviewed in the period: learners and total lapses per word. Only words of the app vocabulary held by 5 or more learners are named; the rest are only counted.',
};

export async function qualityReport({db, repo, days = 30, now = Date.now()}) {
  const n = Math.min(90, Math.max(1, Math.floor(Number(days)) || 30));
  const list = periodDays(n, now);
  const idleBeforeDay = learnerDay(now - (IDLE_DAYS - 1) * 86400000);
  // Drop-off counts a last activity on a day in [period start, idleBeforeDay). idleBeforeDay is today - (IDLE_DAYS - 1),
  // the same day a 14-day period starts, so the window is empty until the period has IDLE_DAYS + 1 days. A shorter
  // period has no drop-off figure: it is sent as null (the screen shows "--" with a note), never as a made-up 0.
  const dropOffAvailable = n >= IDLE_DAYS + 1;
  const raw = await repo.learningQuality(await db(), {sinceDay: list[0], idleBeforeDay, knownRefs: KNOWN_LESSONS});
  const active = learners(raw.activeLearners);
  // every known lesson is listed, also one nobody finished (0); 'other' only when it has rows
  const byRef = new Map(raw.lessons.map(r => [r.ref, r]));
  const refs = [...KNOWN_LESSONS, ...(byRef.has('other') ? ['other'] : [])];
  const lessons = refs.map(ref => {
    const r = byRef.get(ref) || {learners: 0, completions: 0}, done = learners(r.learners);
    if (done.suppressed) return {ref, learners: done, completions: null, completionShare: null, stopped: dropOffAvailable ? {value: null, suppressed: true} : null, dropOffShare: null};
    const stopped = dropOffAvailable ? learners(raw.stopped[ref] || 0) : null;
    return {ref, learners: done, completions: r.completions, completionShare: share(done, active), stopped, dropOffShare: stopped ? share(stopped, done) : null};
  }).sort((a, b) => (b.learners.value ?? 0) - (a.learners.value ?? 0) || a.ref.localeCompare(b.ref));
  const byId = new Map(raw.questions.map(r => [r.id, r]));
  const questions = getAssessment().map(({id, skill, level, question}) => {
    const r = byId.get(id) || {attempts: 0, learners: 0, correct: 0}, who = learners(r.learners);
    if (who.suppressed) return {id, skill, level, question, learners: who, attempts: null, correctShare: null};
    // the share is hidden when the right or the wrong answers are 1-4 (a small group could be worked back)
    const hideShare = !r.attempts || small(r.correct) || small(r.attempts - r.correct);
    return {id, skill, level, question, learners: who, attempts: r.attempts, correctShare: hideShare ? null : Math.round(r.correct / r.attempts * 1000) / 1000, shareSuppressed: !!r.attempts && hideShare};
  });
  // only words of the app's own vocabulary are named; any other word (typed by a learner) is only counted
  const named = raw.errors.filter(r => r.learners >= SUPPRESS_BELOW && KNOWN_WORDS.has(String(r.word).toLowerCase())).sort((a, b) => b.learners - a.learners || b.lapses - a.lapses || a.word.localeCompare(b.word));
  return {
    generatedAt: new Date(now).toISOString(), timezone: 'Africa/Cairo', period: {from: list[0], to: list[list.length - 1], days: list.length},
    suppressBelow: SUPPRESS_BELOW, idleDays: IDLE_DAYS, minDropOffDays: IDLE_DAYS + 1, dropOffAvailable, definitions: DEFINITIONS,
    activeLearners: active, lessons, questions,
    repeatedErrors: {words: named.slice(0, 20).map(r => ({word: r.word, learners: {value: r.learners, suppressed: false}, lapses: r.lapses})), hiddenWords: raw.errors.length - named.length},
  };
}
