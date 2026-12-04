// FEA-6: the learner model. A per-learner estimate for the 8 skills of the CEFR descriptors (server/cefr.js SKILLS),
// with a confidence and a last-updated time, and the learner's error patterns, computed from rows that already exist:
// learning_activities, assessments (placement answers graded on the server) and review_cards. It stores nothing new.
// Not used by any screen or AI prompt yet; buildModel() is pure, learnerModel() reads the rows, adminSummary() gives
// counts only. See docs/LEARNER_MODEL.md.
// The same 8 skills, in the same order, as SKILLS in server/cefr.js (FEA-4, a separate branch). Kept here so this
// module does not depend on that branch; tests/learner-model.test.mjs compares the two when both are present.
export const SKILLS = ['listening', 'reading', 'spoken-interaction', 'spoken-production', 'writing', 'online-interaction', 'mediation', 'strategies'];

// ---- skills ----
// Which skills an activity kind is evidence for, and how strongly (1 = direct evidence).
export const KIND_SKILLS = {
  simulation: {'spoken-interaction': 1, listening: 0.5},   // a guided or live scene: a spoken exchange
  coach: {'online-interaction': 1, writing: 0.5},          // the coach is a typed chat
  story: {reading: 1, listening: 0.3},                     // read, with optional read-aloud
  writing: {writing: 1},
  pronunciation: {'spoken-production': 1},                 // saying a sentence aloud
};
// Placement items carry a skill; Reading and Listening items are skill evidence (Grammar and Vocabulary feed patterns).
const PLACEMENT_SKILL = {Reading: 'reading', Listening: 'listening'};

// Default taken, owner may change: a finished activity without a score counts as a fairly good outcome (0.7); a score
// in metrics (0..1, or 0..100) is used when the activity has one. Old evidence fades: its weight halves every 60 days.
export const COMPLETION_OUTCOME = 0.7;
export const HALF_LIFE_DAYS = 60;
const PRIOR = 1;            // Beta(1, 1): with no evidence the estimate is 50 and the confidence 0
const CONFIDENCE_K = 4;     // confidence = evidence / (evidence + 4): 1 activity -> 0.2, 4 -> 0.5, 12 -> 0.75

const scoreOf = m => { const s = Number(m?.score); if (!Number.isFinite(s)) return null; const v = s > 1 ? s / 100 : s; return Math.min(1, Math.max(0, v)); };
const decay = (atMs, now) => Math.pow(0.5, Math.max(0, now - atMs) / 86400000 / HALF_LIFE_DAYS);

// ---- error patterns ----
export const PATTERNS = ['verb-tense', 'subject-verb-agreement', 'articles', 'prepositions', 'word-order', 'spelling', 'punctuation', 'vocabulary'];
// The placement items whose wrong answer points at a pattern (our own items in server/engine.js).
export const PLACEMENT_PATTERN = {g1: 'verb-tense', g2: 'verb-tense', v1: 'vocabulary', v2: 'vocabulary'};
const MISSPELLINGS = ['recieve', 'definately', 'wich', 'becuase', 'untill', 'tommorow', 'adress', 'beleive', 'seperate', 'freind', 'goverment', 'occured', 'wierd', 'thier'];
const RULES = [
  ['subject-verb-agreement', /\b(i|we|they|you) (is|was)\b|\b(he|she|it) (are|were|have|do|go|want|like)\b/i],
  ['verb-tense', /\b(yesterday|last (night|week|month|year)|\d+ (days?|weeks?|years?) ago)\b[^.!?]*\b(go|see|meet|buy|eat|come|is|do|take|make)\b|\b(i|we|they|he|she) (go|see|meet|buy|eat|come|take|make)s?\b[^.!?]*\b(yesterday|last (night|week|month|year)|\d+ (days?|weeks?|years?) ago)\b/i],
  ['articles', /\ba (?!(uni|use|usu|one|eu|us\b|u\b))[aeiou]\w*|\ban (?!(h|u|x|f\b|l\b|m\b|n\b|s\b))[bcdfgjklmnpqrstvwyz]\w*/i],
  ['prepositions', /\b(in|at) (monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b|\bon (19|20)\d\d\b|\barrive to\b|\bdiscuss about\b|\bdepend of\b|\bmarried with\b/i],
  ['word-order', /(^|[.!?]\s+)(always|never|often|usually|sometimes) (i|we|you|they|he|she) \w+/i],
  ['spelling', new RegExp(`\\b(${MISSPELLINGS.join('|')})\\b`, 'i')],
];
// Groups one piece of learner text into pattern ids (unique, in PATTERNS order). Rule-based; for a later recorder of
// feedback results. It returns ids only, never text.
export function classifyText(text) {
  const t = String(text || '');
  const found = new Set(RULES.filter(([, re]) => re.test(t)).map(([id]) => id));
  const words = t.trim().match(/[\p{L}']+/gu) || [];
  if (words.length > 4 && !/[.!?]["')\]]?\s*$/.test(t.trim())) found.add('punctuation');
  return PATTERNS.filter(p => found.has(p));
}

// ---- the model ----
// activities: learning_activities rows ({kind, ref, metrics, createdAt}); assessments: {id, result: {detail}, createdAt};
// cards: review_cards ({word, lapses, lastReviewed}). Only ids, refs, counts and times are read; no learner text.
export function buildModel({activities = [], assessments = [], cards = [], now = Date.now()} = {}) {
  const acc = Object.fromEntries(SKILLS.map(s => [s, {a: PRIOR, b: PRIOR, n: 0, last: null}]));
  const add = (skill, outcome, weight, atMs) => {
    const s = acc[skill]; if (!s || !(weight > 0)) return;
    s.a += weight * outcome; s.b += weight * (1 - outcome); s.n += weight;
    if (s.last === null || atMs > s.last) s.last = atMs;
  };
  const patterns = Object.fromEntries(PATTERNS.map(p => [p, {count: 0, last: null, examples: []}]));
  const seen = (id, atMs, example) => {
    const p = patterns[id]; if (!p) return;
    p.count++; if (p.last === null || atMs > p.last) p.last = atMs;
    p.examples.push({...example, at: new Date(atMs).toISOString()});
  };

  for (const a of activities) {
    const at = Date.parse(a.createdAt); if (!Number.isFinite(at)) continue;
    const map = KIND_SKILLS[a.kind]; if (!map) continue; // legacy rows are not evidence
    const outcome = scoreOf(a.metrics) ?? COMPLETION_OUTCOME, w = decay(at, now);
    for (const [skill, k] of Object.entries(map)) add(skill, outcome, k * w, at);
    // patterns an activity may carry (metrics.patterns, ids from the fixed set only)
    for (const id of Array.isArray(a.metrics?.patterns) ? a.metrics.patterns : []) if (PATTERNS.includes(id)) seen(id, at, {source: 'activity', ref: String(a.ref || a.kind).slice(0, 40)});
  }
  for (const s of assessments) {
    const at = Date.parse(s.createdAt); if (!Number.isFinite(at)) continue;
    const w = decay(at, now);
    for (const d of Array.isArray(s.result?.detail) ? s.result.detail : []) {
      const skill = PLACEMENT_SKILL[d.skill];
      if (skill) add(skill, d.correct ? 1 : 0, w, at);
      if (!d.correct && PLACEMENT_PATTERN[d.id]) seen(PLACEMENT_PATTERN[d.id], at, {source: 'placement', ref: String(d.id)});
    }
  }
  for (const c of cards) {
    const lapses = Math.max(0, Math.floor(Number(c.lapses) || 0)); if (!lapses) continue;
    const at = Number(c.lastReviewed) || now;
    for (let i = 0; i < lapses; i++) seen('vocabulary', at, {source: 'review', ref: 'review-card'});
  }

  const skills = Object.fromEntries(SKILLS.map(s => {
    const v = acc[s];
    return [s, {estimate: Math.round(100 * v.a / (v.a + v.b)), confidence: Math.round(100 * v.n / (v.n + CONFIDENCE_K)) / 100, evidence: Math.round(v.n * 100) / 100, lastUpdated: v.last === null ? null : new Date(v.last).toISOString()}];
  }));
  const errorPatterns = PATTERNS.map(id => ({id, count: patterns[id].count, lastSeen: patterns[id].last === null ? null : new Date(patterns[id].last).toISOString(), examples: patterns[id].examples.sort((x, y) => y.at.localeCompare(x.at)).slice(0, 3)}));
  const latest = assessments.slice().sort((x, y) => String(y.createdAt).localeCompare(String(x.createdAt)))[0];
  return {skills, errorPatterns, globalLevel: latest?.result?.level || null, activities: activities.filter(a => KIND_SKILLS[a.kind]).length, computedAt: new Date(now).toISOString()};
}

// The read function for later screens: one learner's model from the existing rows (at most the 500 latest activities).
export async function learnerModel(q, repo, userId, {now = Date.now()} = {}) {
  const activities = await repo.learning.recentActivities(q, userId, 500);
  const assessments = await repo.learning.assessments(q, userId);
  const cards = await repo.learning.cards(q, userId);
  return buildModel({activities, assessments, cards, now});
}

// For admins and logs: numbers only. No learner id, no examples, no refs, no text.
export function adminSummary(model) {
  return {
    skills: Object.fromEntries(Object.entries(model.skills).map(([s, v]) => [s, {estimate: v.estimate, confidence: v.confidence, evidence: v.evidence}])),
    patterns: Object.fromEntries(model.errorPatterns.map(p => [p.id, p.count])),
    activities: model.activities,
    globalLevel: model.globalLevel,
  };
}
