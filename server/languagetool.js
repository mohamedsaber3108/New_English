// K3: writing feedback from a self-hosted LanguageTool server, turned into the 8 error patterns of the feedback policy.
// The server call itself is server/grammar.js (checkGrammar, LANGUAGETOOL_URL). This file only maps the answer to
// patterns and falls back to the built-in checks (assessText in server/engine.js) when LanguageTool is off, busy or
// down, so the learner always gets feedback. It never throws.
import {checkGrammar, grammarConfigured} from './grammar.js';
import {assessText} from './engine.js';

// LanguageTool gives an issue type per match (misspelling, grammar, typographical, style...) and a message.
// The type decides the pattern when it is clear; for "grammar" the message words decide.
export function patternOf(match) {
  const kind = String(match?.kind || '').toLowerCase(), msg = String(match?.message || '').toLowerCase();
  if (kind === 'misspelling') return 'spelling';
  if (['typographical', 'whitespace', 'punctuation'].includes(kind)) return 'punctuation';
  if (kind === 'style' || kind === 'register' || kind === 'locale-violation') return 'vocabulary';
  if (kind === 'duplication') return 'vocabulary';
  if (/word order|order of (the )?words/.test(msg)) return 'word-order';
  if (/\b(article|"a"|"an"|"the")\b/.test(msg) || /\bindefinite|definite\b/.test(msg)) return 'articles';
  if (/preposition/.test(msg)) return 'prepositions';
  if (/agree|singular|plural|subject|\b(is|are|was|were|has|have)\b.*\b(not|with)\b/.test(msg)) return 'subject-verb-agreement';
  if (/\btense|past|present|future|verb form|participle|infinitive|gerund|irregular/.test(msg)) return 'verb-tense';
  if (/spelling|spelled|typo/.test(msg)) return 'spelling';
  if (/comma|period|full stop|punctuation|capital|uppercase|question mark/.test(msg)) return 'punctuation';
  return null; // not one of the 8 patterns: kept in `other`, not given to the policy
}

export function mapMatches(matches) {
  const byPattern = {}; let other = 0;
  for (const m of Array.isArray(matches) ? matches : []) {
    const p = patternOf(m);
    if (!p) { other++; continue; }
    (byPattern[p] ||= []).push(m);
  }
  return {patterns: Object.keys(byPattern), byPattern, other};
}

// The built-in checks (assessText) as patterns, used when LanguageTool is not available.
export function builtinPatterns(text) {
  const out = new Set();
  for (const s of assessText(String(text || '')).signals) {
    if (/subject.verb/i.test(s)) out.add('subject-verb-agreement');
    else if (/past form|verb/i.test(s)) out.add('verb-tense');
    else if (/punctuation/i.test(s)) out.add('punctuation');
  }
  return [...out];
}

// -> {source: 'languagetool' | 'builtin', patterns, matches, other, reason?}
export async function ltPatterns(text, {env = process.env, fetchImpl, check = checkGrammar, timeoutMs} = {}) {
  const builtin = reason => ({source: 'builtin', patterns: builtinPatterns(text), matches: [], other: 0, reason});
  if (!grammarConfigured(env)) return builtin('off');
  try {
    const opts = {env}; if (fetchImpl) opts.fetchImpl = fetchImpl; if (timeoutMs) opts.timeoutMs = timeoutMs;
    const r = await check(text, opts);
    const mapped = mapMatches(r.matches);
    return {source: 'languagetool', patterns: mapped.patterns, matches: r.matches, other: mapped.other, byPattern: mapped.byPattern, truncated: !!r.truncated};
  } catch (e) {
    return builtin(e?.status === 429 ? 'busy' : e?.status === 400 ? 'too_short' : 'down');
  }
}
