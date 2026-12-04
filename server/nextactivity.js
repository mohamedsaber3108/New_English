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
    level: LEVELS.includes(level) ? level : DEFAULT_LEVEL,
  };
}

// Ranks every activity for one learner. model: buildModel() output; due: number of due review cards.
// Returns [{kind, score, skill, pattern}] best first; ties keep the KINDS order, so the same input gives the same order.
export function rankActivities(model, {due = 0, goal = null} = {}) {
  const need = s => 1 - (model?.skills?.[s]?.estimate ?? 50) / 100; // 0 (strong) .. 1 (weak)
  const seen = (model?.errorPatterns || []).filter(p => p.count > 0).sort((a, b) => b.count - a.count); // stable: ties keep the PATTERNS order
  const goalKinds = GOAL_KINDS[goal] || [];
  const rows = KINDS.map((kind, order) => {
    let score = 0, skill = null, pattern = null;
    if (kind === 'review') {
      score = due > 0 ? Math.min(1, due / REVIEW_FIRST_AT) * WEIGHTS.skill : 0;
    } else {
      const ws = Object.entries(KIND_SKILLS[kind]);
      const total = ws.reduce((n, [, w]) => n + w, 0);
      score = WEIGHTS.skill * ws.reduce((n, [s, w]) => n + w * need(s), 0) / total;
      skill = ws.slice().sort((a, b) => b[1] * need(b[0]) - a[1] * need(a[0]) || SKILLS.indexOf(a[0]) - SKILLS.indexOf(b[0]))[0][0];
    }
    const p = seen.find(x => (PATTERN_KINDS[x.id] || []).includes(kind));
    if (p) { score += WEIGHTS.pattern; pattern = p.id; }
    if (goalKinds.includes(kind)) score += WEIGHTS.goal;
    if (kind === 'review' && due >= REVIEW_FIRST_AT) score = Infinity;
    return {kind, score, skill, pattern, order};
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

// The one next activity, with the reason as codes (no learner text): why = 'due-reviews', 'weak-skill' or 'goal'.
export function nextBestActivity(model, {due = 0, settings = {}} = {}) {
  const s = settingsFrom(settings);
  const best = rankActivities(model, {due, goal: s.goal})[0];
  const why = best.kind === 'review' ? 'due-reviews' : (GOAL_KINDS[s.goal] || []).includes(best.kind) && !best.pattern ? 'goal' : 'weak-skill';
  return {kind: best.kind, minutes: DURATION[best.kind], reason: {why, skill: best.skill, pattern: best.pattern, due}, focus: focusFor(s.level, model)};
}

// The "can this fit" note. It describes the plan only and promises nothing (no level, no date, no fluency).
// English and Arabic; the judges review this wording.
export function fitNote({planned, minutes, goalDays, hasGoal}) {
  const week = minutes * 7;
  const en = [`This plan has about ${planned} minutes of practice this week, out of the ${week} minutes you set (${minutes} a day).`];
  const ar = [`في هذه الخطة نحو ${planned} دقيقة من التدريب هذا الأسبوع، من أصل ${week} دقيقة حددتها (${minutes} دقيقة يوميًا).`];
  if (minutes < DURATION.simulation) {
    en.push('Some longer activities do not fit in one day, so the plan uses shorter ones.');
    ar.push('بعض الأنشطة الأطول لا تتسع في يوم واحد، لذلك تستخدم الخطة أنشطة أقصر.');
  }
  if (hasGoal) {
    en.push(`${goalDays} of the 7 days include practice linked to your goal.`);
    ar.push(`${goalDays} من الأيام السبعة فيها تدريب مرتبط بهدفك.`);
  }
  en.push('This is a suggested plan, not a promise of results. You can change it at any time.');
  ar.push('هذه خطة مقترحة، وليست وعدًا بنتائج. يمكنك تغييرها في أي وقت.');
  return {en: en.join(' '), ar: ar.join(' ')};
}

// A 7-day plan from today (learner days in Cairo time). Each day fills the learner's minutes with ranked activities,
// starting one place further down the ranking each day for variety; a review opens every day when cards are due.
export function weeklyPlan(model, {due = 0, cards = 0, settings = {}, now = Date.now()} = {}) {
  const s = settingsFrom(settings);
  const ranked = rankActivities(model, {due, goal: s.goal}).filter(r => r.kind !== 'review');
  const goalKinds = GOAL_KINDS[s.goal] || [];
  const days = [];
  for (let d = 0; d < 7; d++) {
    const items = [];
    let left = s.minutes;
    const reviewToday = d === 0 ? due > 0 : cards > 0;
    if (reviewToday && left >= DURATION.review) { items.push({kind: 'review', minutes: DURATION.review}); left -= DURATION.review; }
    for (let j = 0; j < ranked.length && left > 0; j++) {
      const r = ranked[(d + j) % ranked.length];
      if (DURATION[r.kind] <= left && !items.some(i => i.kind === r.kind)) { items.push({kind: r.kind, minutes: DURATION[r.kind], skill: r.skill}); left -= DURATION[r.kind]; }
    }
    days.push({day: learnerDay(now + d * 86400000), items, minutes: s.minutes - left});
  }
  const planned = days.reduce((n, d) => n + d.minutes, 0);
  const goalDays = days.filter(d => d.items.some(i => goalKinds.includes(i.kind))).length;
  return {days, planned, minutesPerDay: s.minutes, goal: s.goal, fit: fitNote({planned, minutes: s.minutes, goalDays, hasGoal: goalKinds.length > 0})};
}

export const nextActivityPlanEnabled = (env = process.env) => env.NEXT_ACTIVITY_PLAN === 'true';
