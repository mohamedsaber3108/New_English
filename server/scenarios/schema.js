// FEA-12: the scenario schema. A scenario is data: its goal, roles, level, target words, grammar focus, the facts the
// partner may state, the partner's lines (events) in order, success and failure rules, a hint policy and a rubric.
// Every learner-facing text is English and Arabic. validateScenario() checks one scenario; tests run it on all six.
//
// The core rule is NO INVENTED FACTS: the partner states only facts listed in the scenario. Every partner line names
// the facts it states (`facts`), and a line that names none may not contain a number. A test checks every line.
//
// Default taken, owner may change: English owns its own scenario engine (server/scenarios/engine.js); no code is
// shared with another project.
import {PATTERNS} from '../learnermodel.js';

export const LEVELS = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];
// Rules the engine can check on the learner's turns.
export const SUCCESS_RULES = {
  usesWords: 'uses at least `min` different target words',
  asksQuestion: 'asks at least `min` questions',
  minTurns: 'takes at least `n` turns',
  longAnswer: 'gives at least one answer of `minWords` words or more',
};
export const FAILURE_RULES = {
  maxTurnsWithoutSuccess: 'reaches `n` turns without meeting the success rules',
  noTargetWords: 'has used no target word after `afterTurns` turns',
};
export const RUBRIC = Object.freeze({
  // past tense with vowel marks, so the lines read as "the learner did", not as commands
  task: {en: 'Reached the goal of the scene', ar: 'حَقَّقَ هدفَ المشهدِ'},
  vocabulary: {en: 'Used the target words', ar: 'اِسْتَخْدَمَ الكلماتِ المستهدفةَ'},
  interaction: {en: 'Asked and answered questions', ar: 'طَرَحَ الأسئلةَ وأجابَ عنها'},
  clarity: {en: 'Gave clear, complete answers', ar: 'قَدَّمَ إجاباتٍ واضحةً وكاملةً'},
});

const AR = /[\u0600-\u06FF]/;
const isText = t => t && typeof t.en === 'string' && t.en.trim() && !AR.test(t.en) && typeof t.ar === 'string' && AR.test(t.ar);
const DIGITS = /\d+/g;
// Arabic-Indic (٠-٩) and Eastern Arabic-Indic (۰-۹) digits count as the same numbers as 0-9.
export const asciiDigits = t => String(t).replace(/[\u0660-\u0669]/g, d => String(d.charCodeAt(0) - 0x0660)).replace(/[\u06F0-\u06F9]/g, d => String(d.charCodeAt(0) - 0x06F0));
const numbersIn = t => asciiDigits(t).match(DIGITS) || [];

// Returns a list of problems (empty = valid).
export function validateScenario(s) {
  const e = [], at = m => e.push(`${s?.id || '?'}: ${m}`);
  if (!s || typeof s !== 'object') return ['not an object'];
  if (!/^[a-z][a-z0-9-]{1,39}$/.test(s.id || '')) at('bad id');
  if (!LEVELS.includes(s.level)) at('bad level');
  for (const k of ['title', 'place', 'objective']) if (!isText(s[k])) at(`${k} needs English and Arabic`);
  if (!isText(s.roles?.learner) || !isText(s.roles?.partner)) at('roles need a learner and a partner, in English and Arabic');
  if (!Array.isArray(s.vocabulary) || s.vocabulary.length < 3 || !s.vocabulary.every(v => typeof v.word === 'string' && v.word.trim() && AR.test(v.ar || ''))) at('vocabulary needs 3 or more words with an Arabic gloss');
  if (!Array.isArray(s.grammar) || !s.grammar.length || !s.grammar.every(g => PATTERNS.includes(g))) at('grammar needs pattern ids of the learner model');
  const facts = new Map((Array.isArray(s.facts) ? s.facts : []).map(f => [f.id, f]));
  if (!Array.isArray(s.facts) || facts.size !== s.facts.length || !s.facts.every(f => /^[a-z][a-z0-9-]*$/.test(f.id || '') && isText(f))) at('facts need unique ids and English and Arabic text');
  const lines = [...(Array.isArray(s.events) ? s.events : []), ...(Array.isArray(s.followUps) ? s.followUps.map(f => ({...f, turn: null})) : [])];
  if (!Array.isArray(s.events) || !s.events.length || s.events[0].turn !== 0 || !s.events.every((ev, i) => Number.isInteger(ev.turn) && (i === 0 || ev.turn > s.events[i - 1].turn))) at('events need turn 0 first, then rising turns');
  if (!Array.isArray(s.followUps) || !s.followUps.length) at('followUps need at least one line');
  // eventTurn: the turn whose line is the scene's twist (the situation the live prompt introduces); default 2
  if (s.eventTurn !== undefined && !(Array.isArray(s.events) && s.events.some(e => e.turn === s.eventTurn))) at('eventTurn must be the turn of an event');
  for (const l of lines) {
    if (!isText(l.line)) { at(`a line needs English and Arabic (turn ${l.turn})`); continue; }
    const cited = Array.isArray(l.facts) ? l.facts : [];
    if (!cited.every(id => facts.has(id))) at(`a line cites an unknown fact (turn ${l.turn})`);
    // no invented facts: every number in a partner line must come from a fact the line cites (in both languages)
    for (const lang of ['en', 'ar']) {
      const allowed = new Set(cited.flatMap(id => facts.has(id) ? numbersIn(facts.get(id)[lang]) : []));
      const extra = numbersIn(l.line[lang]).filter(d => !allowed.has(d));
      if (extra.length) at(`a ${lang} line states numbers that no cited fact holds: ${extra.join(', ')} (turn ${l.turn})`);
    }
  }
  const used = new Set(lines.flatMap(l => l.facts || []));
  if ([...facts.keys()].some(id => !used.has(id))) at('every fact must be used by a line');
  const rules = (list, known) => Array.isArray(list) && list.length && list.every(r => Object.hasOwn(known, r.type));
  if (!rules(s.success, SUCCESS_RULES)) at('success needs known rules');
  if (!rules(s.failure, FAILURE_RULES)) at('failure needs known rules');
  const h = s.hintPolicy;
  if (!h || !Number.isInteger(h.afterTurns) || h.afterTurns < 1 || !Number.isInteger(h.maxHints) || h.maxHints < 1 || !isText(h.hint)) at('hintPolicy needs afterTurns, maxHints and a hint in English and Arabic');
  if (!Array.isArray(s.rubric) || !s.rubric.length || !s.rubric.every(r => Object.hasOwn(RUBRIC, r))) at('rubric needs known criteria');
  return e;
}
