// FEA-12: the English scenario engine (default taken, owner may change: English owns it). Guided, deterministic turns
// from scenario data only: the partner says the scenario's lines (events, then follow-ups) and nothing else, so it
// states no fact the scenario does not list. It checks the learner's turns against the success and failure rules and
// gives the hint by the hint policy. Pure functions; behind SCENARIO_ENGINE=true once it is wired (row 53b).
import {SCENARIOS, scenarioById} from './data.js';

const QUESTION_START = /^(what|when|where|who|whom|which|why|how|is|are|am|was|were|do|does|did|can|could|will|would|shall|should|may|might|have|has)\b/i;
const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const wordsIn = (scenario, texts) => scenario.vocabulary.map(v => v.word).filter(w => texts.some(t => new RegExp(`\\b${esc(w)}\\b`, 'i').test(t)));
const isQuestion = t => /\?\s*$/.test(t.trim()) || QUESTION_START.test(t.trim());
const wordCount = t => (t.match(/[\p{L}']+/gu) || []).length;

const SUCCESS = {
  usesWords: (r, x) => x.words.length >= r.min,
  asksQuestion: (r, x) => x.questions >= r.min,
  minTurns: (r, x) => x.turns >= r.n,
  longAnswer: (r, x) => x.longest >= r.minWords,
};

// learnerTexts: the learner's turns so far, oldest first. Returns {status: 'success' | 'failure' | 'ongoing', met,
// missed, failedBy, wordsUsed, questions, turns}.
export function evaluate(scenario, learnerTexts = []) {
  const texts = learnerTexts.map(t => String(t || '').slice(0, 1000)).filter(t => t.trim());
  const x = {words: wordsIn(scenario, texts), questions: texts.filter(isQuestion).length, turns: texts.length, longest: Math.max(0, ...texts.map(wordCount))};
  const met = scenario.success.filter(r => SUCCESS[r.type](r, x)).map(r => r.type), missed = scenario.success.filter(r => !SUCCESS[r.type](r, x)).map(r => r.type);
  const success = missed.length === 0;
  const failedBy = success ? null : scenario.failure.find(r => r.type === 'maxTurnsWithoutSuccess' ? x.turns >= r.n : r.type === 'noTargetWords' ? x.turns >= r.afterTurns && x.words.length === 0 : false)?.type || null;
  return {status: success ? 'success' : failedBy ? 'failure' : 'ongoing', met, missed, failedBy, wordsUsed: x.words, questions: x.questions, turns: x.turns};
}

// The partner's line after `learnerTurns` learner turns: the event for that turn, else a follow-up (in turn).
export function partnerLine(scenario, learnerTurns) {
  const ev = scenario.events.find(e => e.turn === learnerTurns);
  if (ev) return {line: ev.line, facts: ev.facts};
  const f = scenario.followUps[learnerTurns % scenario.followUps.length];
  return {line: f.line, facts: f.facts};
}

// The hint, while the scene is not won: from turn afterTurns, at most maxHints times.
export function hintFor(scenario, learnerTurns, status) {
  const h = scenario.hintPolicy;
  return status !== 'success' && learnerTurns >= h.afterTurns && learnerTurns < h.afterTurns + h.maxHints ? h.hint : null;
}

// One guided turn: the learner's turns so far (including the new one) in, the partner's reply out.
export function guidedTurn(scenarioOrId, learnerTexts = []) {
  const s = typeof scenarioOrId === 'string' ? scenarioById(scenarioOrId) : scenarioOrId;
  if (!s) return null;
  const evaluation = evaluate(s, learnerTexts);
  const {line, facts} = partnerLine(s, evaluation.turns);
  return {reply: line, facts, evaluation, hint: hintFor(s, evaluation.turns, evaluation.status), turn: evaluation.turns};
}

// The turn of the scene's twist (eventTurn, default 2).
export const eventTurnOf = scenario => scenario.eventTurn ?? 2;

// The only facts the partner may state in a scene, for a live AI prompt (row 53b): listed, never added to.
export const allowedFacts = scenario => scenario.facts.map(f => f.en);

export const scenarioEngineEnabled = (env = process.env) => env.SCENARIO_ENGINE === 'true';
export {SCENARIOS};
