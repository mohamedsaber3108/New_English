// FEA-7: the feedback policy table by level. For each CEFR level (A1 to C2) and each error pattern of the learner model
// (server/learnermodel.js PATTERNS), the table says how to give feedback: the action, now or later, and a priority.
// Per level it says how many corrections at most per turn, the language of the explanation and the tone.
// feedbackPolicy(level, patterns) applies it. Pure data and functions: not wired into the coach or any AI prompt yet.
//
// Every pedagogy choice here is a DEFAULT TAKEN, OWNER MAY CHANGE (docs/FEEDBACK_POLICY.md): the general direction
// (A1 direct corrections, B1 hints, C1 style, never correct everything) comes from the requirements matrix; the exact
// cells are ours.
// The 8 error pattern ids of the learner model, in the same order as PATTERNS in server/learnermodel.js (FEA-6, a
// separate branch). Kept here so this module does not depend on that branch; tests/feedback.test.mjs compares the two
// when both are present.
import {ltPatterns} from './languagetool.js';
export const PATTERNS = ['verb-tense', 'subject-verb-agreement', 'articles', 'prepositions', 'word-order', 'spelling', 'punctuation', 'vocabulary'];

export const LEVELS = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];
// IGNORE: say nothing. DELAY: keep for the end-of-turn or session summary. HINT: point at the problem, let the learner
// find it. REFORMULATE: say it back correctly without pointing at the error. EXPLAIN: give the rule briefly. CORRECT:
// give the correct form directly. ASK_RETRY: ask the learner to try the sentence again.
export const ACTIONS = ['IGNORE', 'DELAY', 'HINT', 'REFORMULATE', 'EXPLAIN', 'CORRECT', 'ASK_RETRY'];
export const TIMINGS = ['now', 'later'];
export const LANGUAGES = ['ar', 'en'];
export const TONES = ['encouraging', 'supportive', 'neutral', 'collegial'];
export const MAX_PER_TURN = {min: 1, max: 3};

// Per level: at most this many corrections in one turn, the explanation language, the tone.
export const LEVEL_POLICY = {
  A1: {maxPerTurn: 2, explain: 'ar', tone: 'encouraging'},
  A2: {maxPerTurn: 2, explain: 'ar', tone: 'encouraging'},
  B1: {maxPerTurn: 2, explain: 'en', tone: 'supportive'},
  B2: {maxPerTurn: 3, explain: 'en', tone: 'neutral'},
  C1: {maxPerTurn: 3, explain: 'en', tone: 'collegial'},
  C2: {maxPerTurn: 2, explain: 'en', tone: 'collegial'},
};

// [action, timing, priority]. Priority 1 is raised first; it follows how much the error gets in the way of meaning
// (communication value): word order and vocabulary first, then verbs, then the smaller words, spelling, punctuation.
const c = (action, timing, priority) => ({action, timing, priority});
export const TABLE = {
  // A1: direct corrections for what blocks meaning, the rest later or not at all
  A1: {'word-order': c('CORRECT', 'now', 1), vocabulary: c('CORRECT', 'now', 1), 'verb-tense': c('CORRECT', 'now', 2), 'subject-verb-agreement': c('CORRECT', 'now', 2),
    articles: c('DELAY', 'later', 3), prepositions: c('DELAY', 'later', 3), spelling: c('DELAY', 'later', 3), punctuation: c('IGNORE', 'later', 3)},
  A2: {'word-order': c('CORRECT', 'now', 1), vocabulary: c('CORRECT', 'now', 1), 'verb-tense': c('REFORMULATE', 'now', 2), 'subject-verb-agreement': c('CORRECT', 'now', 2),
    articles: c('REFORMULATE', 'later', 3), prepositions: c('DELAY', 'later', 3), spelling: c('DELAY', 'later', 3), punctuation: c('IGNORE', 'later', 3)},
  // B1: hints, so the learner finds the error; a retry for verbs
  B1: {'word-order': c('HINT', 'now', 1), vocabulary: c('HINT', 'now', 1), 'verb-tense': c('ASK_RETRY', 'now', 2), 'subject-verb-agreement': c('HINT', 'now', 2),
    articles: c('HINT', 'later', 3), prepositions: c('HINT', 'later', 3), spelling: c('DELAY', 'later', 3), punctuation: c('DELAY', 'later', 3)},
  B2: {'word-order': c('HINT', 'now', 1), vocabulary: c('REFORMULATE', 'now', 1), 'verb-tense': c('HINT', 'now', 2), 'subject-verb-agreement': c('ASK_RETRY', 'now', 2),
    articles: c('HINT', 'now', 3), prepositions: c('EXPLAIN', 'later', 3), spelling: c('DELAY', 'later', 3), punctuation: c('DELAY', 'later', 3)},
  // C1: style and precision: say it back better, explain only the rule-based slips
  C1: {'word-order': c('REFORMULATE', 'now', 1), vocabulary: c('REFORMULATE', 'now', 1), 'verb-tense': c('EXPLAIN', 'later', 2), 'subject-verb-agreement': c('REFORMULATE', 'now', 2),
    articles: c('REFORMULATE', 'later', 3), prepositions: c('REFORMULATE', 'now', 2), spelling: c('DELAY', 'later', 3), punctuation: c('REFORMULATE', 'later', 3)},
  C2: {'word-order': c('REFORMULATE', 'now', 1), vocabulary: c('REFORMULATE', 'now', 1), 'verb-tense': c('REFORMULATE', 'later', 2), 'subject-verb-agreement': c('REFORMULATE', 'later', 2),
    articles: c('REFORMULATE', 'later', 3), prepositions: c('REFORMULATE', 'later', 2), spelling: c('IGNORE', 'later', 3), punctuation: c('IGNORE', 'later', 3)},
};

// Checks the table: every level and pattern covered, known actions, timings, languages and tones, priorities 1..3,
// at most MAX_PER_TURN.max corrections, and never more than (patterns - 1): a turn never corrects everything.
export function validatePolicy(table = TABLE, levels = LEVEL_POLICY) {
  const errors = [];
  for (const level of LEVELS) {
    const lp = levels[level];
    if (!lp) { errors.push(`${level}: no level policy`); continue; }
    if (!Number.isInteger(lp.maxPerTurn) || lp.maxPerTurn < MAX_PER_TURN.min || lp.maxPerTurn > MAX_PER_TURN.max) errors.push(`${level}: maxPerTurn ${lp.maxPerTurn} is not ${MAX_PER_TURN.min}..${MAX_PER_TURN.max}`);
    if (lp.maxPerTurn >= PATTERNS.length) errors.push(`${level}: maxPerTurn would allow correcting everything`);
    if (!LANGUAGES.includes(lp.explain)) errors.push(`${level}: unknown explanation language "${lp.explain}"`);
    if (!TONES.includes(lp.tone)) errors.push(`${level}: unknown tone "${lp.tone}"`);
    const row = table[level];
    if (!row) { errors.push(`${level}: no table row`); continue; }
    for (const p of PATTERNS) {
      const cell = row[p];
      if (!cell) { errors.push(`${level} ${p}: missing`); continue; }
      if (!ACTIONS.includes(cell.action)) errors.push(`${level} ${p}: unknown action "${cell.action}"`);
      if (!TIMINGS.includes(cell.timing)) errors.push(`${level} ${p}: unknown timing "${cell.timing}"`);
      if (![1, 2, 3].includes(cell.priority)) errors.push(`${level} ${p}: priority ${cell.priority} is not 1..3`);
      if (cell.action === 'DELAY' && cell.timing !== 'later') errors.push(`${level} ${p}: DELAY must be later`);
    }
    for (const k of Object.keys(row)) if (!PATTERNS.includes(k)) errors.push(`${level}: unknown pattern "${k}"`);
  }
  for (const k of Object.keys(table)) if (!LEVELS.includes(k)) errors.push(`unknown level "${k}"`);
  return {ok: errors.length === 0, errors};
}

// Decides the feedback for one learner turn. `patterns`: the pattern ids found in the turn (strings; repeats and
// unknown ids are allowed and reported). Returns which errors to raise now, in order (at most maxPerTurn), which to keep
// for later, which to ignore, and the explanation language and tone. Throws on an unknown level.
// A learner with no level yet (null, undefined or '') gets the A2 policy (default taken, owner may change), and the
// answer says so (levelFallback). Any other unknown level is a bug and still throws.
export const FALLBACK_LEVEL = 'A2';
export function feedbackPolicy(level, patterns = [], {table = TABLE, levels = LEVEL_POLICY} = {}) {
  const levelFallback = level == null || level === '';
  if (levelFallback) level = FALLBACK_LEVEL;
  if (!LEVELS.includes(level)) throw new Error(`unknown level "${level}"`);
  const lp = levels[level], row = table[level];
  const ids = [...new Set((Array.isArray(patterns) ? patterns : []).map(String))];
  const known = PATTERNS.filter(p => ids.includes(p)); // fixed order, so the same input gives the same output
  const unknown = ids.filter(p => !PATTERNS.includes(p));
  const entry = p => ({pattern: p, action: row[p].action, priority: row[p].priority});
  const ignored = known.filter(p => row[p].action === 'IGNORE');
  const candidates = known.filter(p => row[p].action !== 'IGNORE').map(entry).sort((a, b) => a.priority - b.priority || PATTERNS.indexOf(a.pattern) - PATTERNS.indexOf(b.pattern));
  const nowFirst = candidates.filter(e => row[e.pattern].timing === 'now');
  const raise = nowFirst.slice(0, lp.maxPerTurn).map((e, i) => ({...e, order: i + 1}));
  const raised = new Set(raise.map(e => e.pattern));
  // the rest are not lost: they go to the summary at the end (DELAY), most important first
  const later = candidates.filter(e => !raised.has(e.pattern)).map(e => ({...e, action: row[e.pattern].timing === 'later' ? e.action : 'DELAY'}));
  return {level, levelFallback, explain: lp.explain, tone: lp.tone, maxPerTurn: lp.maxPerTurn, raise, later, ignored, unknown};
}

// K3: feedback for a piece of writing. LanguageTool (LANGUAGETOOL_URL) finds the errors; they are mapped to the 8
// patterns and the level policy above decides what to raise now and what to leave for the summary. When LanguageTool
// is off, busy or down, the built-in checks give the patterns instead (source: 'builtin'). Never throws for a
// checker problem. An unknown level still throws, as in feedbackPolicy.
export async function writingFeedback(text, level, opts = {}) {
  const found = await ltPatterns(text, opts);
  return {source: found.source, reason: found.reason, matches: found.matches, other: found.other, policy: feedbackPolicy(level, found.patterns, opts.policy)};
}
