// FEA-9: next best activity and a weekly plan, from the learner model (server/learnermodel.js) and the feedback policy
// (server/feedback.js), both read-only. Pure functions: nothing is stored; the plan is worked out again on each request.
// Behind NEXT_ACTIVITY_PLAN=true (GET /api/customer/learning/plan). No learner screen uses it yet.
//
// Every weight and duration here is a DEFAULT TAKEN, OWNER MAY CHANGE (docs/NEXT_ACTIVITY.md).
import {KIND_SKILLS, SKILLS} from './learnermodel.js';
import {feedbackPolicy, LEVELS} from './feedback.js';
import {learnerDay} from './learning.js';

// The activities a plan can hold: the learner model's activity kinds plus the review of due cards.
export const KINDS = ['review', 'simulation', 'coach', 'story', 'writing', 'pronunciation'];
// Minutes one activity takes in the plan (our estimate).
export const DURATION = {review: 5, simulation: 15, coach: 10, story: 10, writing: 10, pronunciation: 5};
// How much each signal counts in the ranking.
export const WEIGHTS = {skill: 1, pattern: 0.4, goal: 0.3};
// From this many due cards on, the review comes first (memory before new practice).
export const REVIEW_FIRST_AT = 10;
// Which activities practise an error pattern.
export const PATTERN_KINDS = {
  'verb-tense': ['writing', 'coach'], 'subject-verb-agreement': ['writing', 'coach'], articles: ['writing', 'coach'],
  prepositions: ['writing', 'coach'], 'word-order': ['writing', 'coach'], spelling: ['writing', 'review'],
  punctuation: ['writing'], vocabulary: ['review', 'story'],
};
// Which activities fit a goal (the six goals of the onboarding in client/src/main.jsx). Other goals: none.
export const GOAL_KINDS = {
  'Travel & everyday life': ['simulation', 'pronunciation'], 'Career & interviews': ['simulation', 'coach'],
  'Study & university': ['story', 'writing'], 'Freelancing & clients': ['coach', 'writing'],
  'Entrepreneurship & business': ['simulation', 'coach'], 'Personal growth': [],
};
export const DEFAULT_MINUTES = 10, MIN_MINUTES = 5, MAX_MINUTES = 120, DEFAULT_LEVEL = 'A2';

// The learner's settings with defaults: minutes 5..120 (default 10), a known goal or none, a known level or A2.
export function settingsFrom({goal, minutes, level} = {}) {
  const m = Number(minutes);
  return {
    goal: Object.hasOwn(GOAL_KINDS, goal) ? goal : null,
    minutes: Number.isFinite(m) && m > 0 ? Math.min(MAX_MINUTES, Math.max(MIN_MINUTES, Math.round(m))) : DEFAULT_MINUTES,
    minutesSet: Number.isFinite(m) && m > 0, // false: the 10-minute default, so the note does not claim the learner set it
    level: LEVELS.includes(level) ? level : DEFAULT_LEVEL,
  };
}

// Ranks every activity for one learner. model: buildModel() output; due: number of due review cards.
// Returns [{kind, score, skill, pattern, parts}] best first; parts holds the weighted share of each signal (skill,
// pattern, goal, due). Ties keep the KINDS order, so the same input gives the same order. Review is ranked only
// when cards are due.
export function rankActivities(model, {due = 0, goal = null} = {}) {
  const need = s => 1 - (model?.skills?.[s]?.estimate ?? 50) / 100; // 0 (strong) .. 1 (weak)
  const seen = (model?.errorPatterns || []).filter(p => p.count > 0).sort((a, b) => b.count - a.count); // stable: ties keep the PATTERNS order
  const goalKinds = GOAL_KINDS[goal] || [];
  const rows = KINDS.filter(k => k !== 'review' || due > 0).map(kind => {
    const parts = {skill: 0, pattern: 0, goal: 0, due: 0};
    let skill = null, pattern = null;
    if (kind === 'review') {
      parts.due = Math.min(1, due / REVIEW_FIRST_AT) * WEIGHTS.skill;
    } else {
      const ws = Object.entries(KIND_SKILLS[kind]);
      const total = ws.reduce((n, [, w]) => n + w, 0);
      parts.skill = WEIGHTS.skill * ws.reduce((n, [s, w]) => n + w * need(s), 0) / total;
      skill = ws.slice().sort((a, b) => b[1] * need(b[0]) - a[1] * need(a[0]) || SKILLS.indexOf(a[0]) - SKILLS.indexOf(b[0]))[0][0];
    }
    const p = seen.find(x => (PATTERN_KINDS[x.id] || []).includes(kind));
    if (p) { parts.pattern = WEIGHTS.pattern; pattern = p.id; }
    if (goalKinds.includes(kind)) parts.goal = WEIGHTS.goal;
    const score = kind === 'review' && due >= REVIEW_FIRST_AT ? Infinity : parts.skill + parts.pattern + parts.goal + parts.due;
    return {kind, score, skill, pattern, parts, order: KINDS.indexOf(kind)};
  });
  return rows.sort((a, b) => b.score - a.score || a.order - b.order).map(({order, ...r}) => r);
}

// The feedback focus for an activity: the first pattern the feedback policy would raise now at the learner's level.
const focusFor = (level, model) => {
  const ids = (model?.errorPatterns || []).filter(p => p.count > 0).map(p => p.id);
  const pol = feedbackPolicy(LEVELS.includes(level) ? level : DEFAULT_LEVEL, ids);
  const top = pol.raise[0] || pol.later[0] || null;
  return {level: pol.level, explain: pol.explain, tone: pol.tone, pattern: top?.pattern || null, action: top?.action || null};
};

// The reason code is the largest part of the winning score: 'due-reviews', 'weak-skill', 'error-pattern' or 'goal'
// (ties in that order).
// Starts at 0 with weak-skill, so a score with every part 0 is labelled weak-skill, not due-reviews.
const WHY = [['due', 'due-reviews'], ['skill', 'weak-skill'], ['pattern', 'error-pattern'], ['goal', 'goal']];
const whyOf = parts => WHY.reduce((best, [k, code]) => parts[k] > best.v ? {v: parts[k], code} : best, {v: 0, code: 'weak-skill'}).code;
// The kinds that fit in the learner's daily minutes; when none does, the shortest.
const fitting = (ranked, minutes) => {
  const fit = ranked.filter(r => DURATION[r.kind] <= minutes);
  if (fit.length) return fit;
  const shortest = Math.min(...ranked.map(r => DURATION[r.kind]));
  return ranked.filter(r => DURATION[r.kind] === shortest);
};

// The one next activity, with the reason as codes (no learner text). Only an activity that fits the daily minutes.
export function nextBestActivity(model, {due = 0, settings = {}} = {}) {
  const s = settingsFrom(settings);
  const best = fitting(rankActivities(model, {due, goal: s.goal}), s.minutes)[0];
  return {kind: best.kind, minutes: DURATION[best.kind], reason: {why: whyOf(best.parts), skill: best.skill, pattern: best.pattern, due}, focus: focusFor(s.level, model)};
}

// Arabic counted nouns: 3 to 10 take the plural (دقائق); 11 and up, the singular (دقيقة).
export const arMinutes = n => n === 1 ? 'دقيقة واحدة' : n === 2 ? 'دقيقتان' : n >= 3 && n <= 10 ? `${n} دقائق` : `${n} دقيقة`;
const goalSentence = n => n <= 0 ? null
  : n === 1 ? {en: '1 of the 7 days includes practice linked to your goal.', ar: 'يوم واحد من الأيام السبعة فيه تدريب مرتبط بهدفك.'}
  : n === 2 ? {en: '2 of the 7 days include practice linked to your goal.', ar: 'يومان من الأيام السبعة فيهما تدريب مرتبط بهدفك.'}
  : {en: `${n} of the 7 days include practice linked to your goal.`, ar: `${n} من الأيام السبعة فيها تدريب مرتبط بهدفك.`};

// The "can this fit" note. It describes the plan only and promises nothing (no level, no date, no fluency).
// English and Arabic; the judges review this wording.
export function fitNote({planned, minutes, goalDays, hasGoal, minutesSet = true}) {
  const week = minutes * 7;
  const en = [minutesSet
    ? `This plan has about ${planned} minutes of practice this week, out of the ${week} minutes you set (${minutes} a day).`
    : `This plan has about ${planned} minutes of practice this week, out of your daily time (${minutes} minutes a day).`];
  const ar = [minutesSet
    ? `في هذه الخطة نحو ${arMinutes(planned)} من التدريب هذا الأسبوع، من أصل ${arMinutes(week)} حددتها (${arMinutes(minutes)} يوميًا).`
    : `في هذه الخطة نحو ${arMinutes(planned)} من التدريب هذا الأسبوع، من أصل وقتك اليومي (${arMinutes(minutes)} يوميًا).`];
  if (minutes < DURATION.simulation) {
    en.push(minutesSet ? 'Some longer activities do not fit in the daily time you set, so the plan uses shorter ones.' : 'Some longer activities do not fit in your daily time, so the plan uses shorter ones.');
    ar.push(minutesSet ? 'بعض الأنشطة الأطول لا تتسع في الوقت اليومي الذي حددته، لذلك تستخدم الخطة أنشطة أقصر.' : 'بعض الأنشطة الأطول لا تتسع في وقتك اليومي، لذلك تستخدم الخطة أنشطة أقصر.');
  }
  const g = hasGoal ? goalSentence(goalDays) : null;
  if (g) { en.push(g.en); ar.push(g.ar); }
  en.push('This is a suggested plan, not a promise of results. You can change it at any time.');
  ar.push('هذه خطة مقترحة، وليست وعدًا بنتائج. يمكنك تغييرها في أي وقت.');
  return {en: en.join(' '), ar: ar.join(' ')};
}

// Calendar days after a Cairo day label (YYYY-MM-DD), counted on the label itself, so a 23- or 25-hour day at a clock
// change can never repeat or skip a day.
export const addDays = (label, n) => new Date(Date.parse(label + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10);

// Days between two planned reviews when the learner has cards but none is due yet (our estimate).
export const REVIEW_EVERY_DAYS = 2;

// A 7-day plan from today (learner days in Cairo time). Each day fills the learner's minutes with the activities that
// fit, starting one place further down the ranking each day for variety. A review is planned today when cards are due,
// then every second day while the learner has cards; it is dropped on a day that the top-ranked activity leads when it
// would leave no room for it (except today when the review comes first). Minutes are at least 5, so a day is never empty.
export function weeklyPlan(model, {due = 0, cards = 0, settings = {}, now = Date.now()} = {}) {
  const s = settingsFrom(settings);
  const all = rankActivities(model, {due, goal: s.goal});
  const ranked = fitting(all.filter(r => r.kind !== 'review'), s.minutes);
  const top = ranked[0];
  const reviewFirst = all[0]?.kind === 'review' && all[0].score === Infinity;
  const goalKinds = GOAL_KINDS[s.goal] || [];
  const days = [];
  let lastReview = -Infinity;
  const today = learnerDay(now);
  for (let d = 0; d < 7; d++) {
    const items = [];
    let left = s.minutes;
    let review = d === 0 ? due > 0 : cards > 0 && d - lastReview >= REVIEW_EVERY_DAYS;
    const blocksTop = ranked[d % ranked.length] === top && DURATION.review + DURATION[top.kind] > s.minutes;
    // When the day is too short for both, the review and the top activity take turns: the review keeps the day only
    // if the top activity had the day before (so at 5 minutes a day with cards, review days alternate with it).
    const topYesterday = d > 0 && days[d - 1].items.some(i => i.kind === top.kind);
    if (review && blocksTop && !(d === 0 && reviewFirst) && !topYesterday) review = false;
    if (review && left >= DURATION.review) { items.push({kind: 'review', minutes: DURATION.review}); left -= DURATION.review; lastReview = d; }
    for (let j = 0; j < ranked.length && left > 0; j++) {
      const r = ranked[(d + j) % ranked.length];
      if (DURATION[r.kind] <= left && !items.some(i => i.kind === r.kind)) { items.push({kind: r.kind, minutes: DURATION[r.kind], skill: r.skill}); left -= DURATION[r.kind]; }
    }
    days.push({day: addDays(today, d), items, minutes: s.minutes - left});
  }
  const planned = days.reduce((n, d) => n + d.minutes, 0);
  const goalDays = days.filter(d => d.items.some(i => goalKinds.includes(i.kind))).length;
  return {days, planned, minutesPerDay: s.minutes, goal: s.goal, fit: fitNote({planned, minutes: s.minutes, goalDays, hasGoal: goalKinds.length > 0, minutesSet: s.minutesSet})};
}

// Step 2.8: the reason in one plain line. A mistake the learner made at least twice in the last two weeks is the best reason.
const KIND_NAME = {review: 'your words are due', simulation: 'speaking in a real scene', coach: 'a talk with the coach', story: 'reading', writing: 'writing', pronunciation: 'clear speech'};
export function because(next, missed = null) {
  if (missed?.times >= 2) return `Because you missed "${missed.right}" ${missed.times === 2 ? 'twice' : `${missed.times} times`}.`;
  const r = next.reason;
  if (r.why === 'due-reviews') return `Because ${r.due} word${r.due === 1 ? ' is' : 's are'} ready to come back today.`;
  if (r.why === 'goal') return `Because ${KIND_NAME[next.kind]} fits the goal you chose.`;
  if (r.why === 'error-pattern' && r.pattern) return `Because ${r.pattern.replace(/-/g, ' ')} came up in your last sessions.`;
  return `Because ${KIND_NAME[next.kind]} is where you have practised least so far.`;
}

export const nextActivityPlanEnabled = (env = process.env) => env.NEXT_ACTIVITY_PLAN === 'true';
