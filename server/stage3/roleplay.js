// Stage 3 situations engine: branching role-play conversations. Pure, shared by the server and the static preview.
//
// A situation is a small graph. Each node is something the partner says, plus the intents the learner may answer with.
//   {id, title, level, category, place, partner: {name, role, mood}, learnerRole, goal, vocabulary: [word],
//    start: nodeId, nodes: {nodeId: {say, mood?, intents: [{id, label, match: [phrase|keyword], next, goal?, xp?}],
//    hint, end?: 'success'|'fail'}}}
// The engine matches the learner's reply to the best intent (fuzzy keyword and phrase overlap), moves to that intent's
// next node, ticks goals, and scores politeness, target vocabulary, sentence length and questions. A reply that matches
// nothing gets the node's hint and a gentle re-ask, never a dead end. After `maxTurns` the scene closes with a summary.
import {normalise, wordSimilarity} from './pronounce.js';

export const DEFAULT_ROLEPLAY_CONFIG = {maxTurns: 12, matchThreshold: 0.34, hintsAfterMisses: 1, adaptiveHints: true, xpPerGoal: 15, xpFinish: 25, politenessBonus: 5, strictness: 'normal'};
const POLITE = ['please', 'thank', 'thanks', 'sorry', 'excuse', 'could you', 'would you', 'may i', 'appreciate', 'kind'];
const QUESTION = /\?\s*$|^(what|when|where|who|which|why|how|is|are|do|does|did|can|could|will|would|may|should)\b/i;

// When nothing matches: said in turn, so the partner reacts instead of repeating the whole line. A node's own `reask` wins.
const REASK = ['Sorry, I did not catch that. What do you mean?', 'Hmm, I am not sure that answers my question. Could you try again?', 'Let me ask in another way: what would you like to say about this?'];

// Step 2.1: a partner's line may use what they remember: "{memory.drink|a drink}". Without a memory the text after | is used.
export const fillSay = (text, memory = {}) => String(text).replace(/\{memory\.([a-z][a-z0-9_]{0,39})\|([^{}]{0,120})\}/g, (_, k, or) => Object.hasOwn(memory || {}, k) && memory[k] ? String(memory[k]) : or);
// The help a learner can open at this step: what to say in Arabic, and the English sentence inside the hint's quotes.
export function nodeHelp(node) {
  if (!node || node.end) return null;
  const en = /["“]([^"”]+)["”]/.exec(node.hint || '')?.[1] || null;
  return node.hintAr || node.sayAr || node.whisper ? {ar: node.hintAr || null, sayAr: node.sayAr || null, en, hint: node.hint || null, whisper: node.whisper || null} : null;
}
const SILENT = ['Take your time. I am listening.', 'Are you still there?'];
export const ACCENTS = ['en-US', 'en-GB', 'en-IN', 'en-AU'];

const has = (hay, needle) => (' ' + hay + ' ').includes(' ' + needle + ' ');

const STOP = new Set('a an the is are am to of in on at it i you we he she they my your do does and or so for can have be that this'.split(' '));
const NEG = /\b(not|no|never|don't|dont|doesn't|didn't|won't|can't|cannot)\b/;
const negatedAt = (words, i) => NEG.test(words.slice(Math.max(0, i - 3), i).join(' '));

// 0..1: how well a reply fits one intent. A quoted phrase counts in full, unless "not" or "don't" stands just before it.
// Otherwise the important words must be there; only words of 5 letters or more may differ slightly (speech recognition),
// so "nice" is never taken for "rice" or "juice".
export function intentScore(replyWords, intent) {
  const text = replyWords.join(' ');
  let best = 0;
  for (const raw of intent.match || []) {
    const p = normalise(raw);
    if (!p.length) continue;
    const phrase = p.join(' ');
    if (has(text, phrase)) {
      if (NEG.test(phrase) || !negatedAt(replyWords, replyWords.findIndex((_, j) => replyWords.slice(j, j + p.length).join(' ') === phrase))) return 1;
      best = Math.max(best, 0.2); continue;
    }
    const core = p.filter(w => !STOP.has(w));
    if (!core.length) continue;
    let hit = 0, at = -1;
    for (const w of core) {
      const exact = replyWords.indexOf(w), i = exact >= 0 || w.length < 5 ? exact : replyWords.findIndex(r => r.length >= 5 && (r[0] === w[0] || w.length > 6) && wordSimilarity(w, r) >= 0.8);
      if (i >= 0) { hit += exact >= 0 ? 1 : 0.8; at = i; }
    }
    const score = hit / core.length;
    best = Math.max(best, core.length === 1 ? (score >= 0.8 && !negatedAt(replyWords, at) ? score : 0) : score >= 0.6 ? score * 0.9 : 0);
  }
  return best;
}

// Limits keep one turn cheap (intentScore runs per phrase) and keep a bad save from breaking play for everyone.
export const SITUATION_LIMITS = {nodes: 40, intents: 8, match: 20, phrase: 60, say: 400, goals: 12, vocabulary: 30, word: 40};
const str = (v, max) => typeof v === 'string' && v.trim() !== '' && v.length <= max;
export function validateSituation(s) {
  const L = SITUATION_LIMITS, errors = [];
  if (!s || typeof s !== 'object' || Array.isArray(s)) return ['Situation must be an object.'];
  if (!/^[a-z0-9-]{2,40}$/.test(s.id || '')) errors.push('id: 2-40 lower-case letters, digits or dashes.');
  for (const k of ['title', 'goal', 'place']) if (!str(s[k], 160)) errors.push(`${k}: required text, up to 160 characters.`);
  if (!['A1', 'A2', 'B1', 'B2', 'C1', 'C2'].includes(s.level)) errors.push('level: one of A1-C2.');
  if (!s.partner || typeof s.partner !== 'object' || !str(s.partner.name, 60) || !str(s.partner.role, 60)) errors.push('partner: name and role are required (up to 60 characters).');
  if (s.partner && s.partner.mood !== undefined && !str(s.partner.mood, 30)) errors.push('partner.mood: short text.');
  if (s.partner?.accent !== undefined && !ACCENTS.includes(s.partner.accent)) errors.push(`partner.accent: one of ${ACCENTS.join(', ')}.`);
  for (const k of ['opening', 'takeaway']) if (s[k] !== undefined && !str(s[k], 200)) errors.push(`${k}: text, up to 200 characters.`);
  if (s.pack !== undefined && !/^[a-z0-9-]{2,40}$/.test(s.pack)) errors.push('pack: 2-40 lower-case letters, digits or dashes.');
  for (const k of ['icon', 'color', 'category']) if (s[k] !== undefined && !str(s[k], 40)) errors.push(`${k}: short text, up to 40 characters.`);
  if (s.vocabulary !== undefined && (!Array.isArray(s.vocabulary) || s.vocabulary.length > L.vocabulary || !s.vocabulary.every(w => str(w, L.word)))) errors.push(`vocabulary: up to ${L.vocabulary} words, each up to ${L.word} characters.`);
  const goalIds = new Set();
  if (!Array.isArray(s.goals) || !s.goals.length || s.goals.length > L.goals) errors.push(`goals: 1-${L.goals} goals [{id, label}].`);
  else for (const g of s.goals) { if (!g || typeof g !== 'object' || !str(g.id, 40) || !str(g.label, 120)) errors.push('goals: each goal needs id and label.'); else goalIds.add(g.id); }
  const nodes = s.nodes && typeof s.nodes === 'object' && !Array.isArray(s.nodes) ? s.nodes : null;
  if (!nodes || !Object.keys(nodes).length) errors.push('nodes: at least one node.');
  else {
    if (!Object.hasOwn(nodes, s.start ?? '') || !nodes[s.start]) errors.push('start: must name a node.');
    if (Object.keys(nodes).length > L.nodes) errors.push(`nodes: at most ${L.nodes}.`);
    if (Object.keys(nodes).some(k => !/^[A-Za-z0-9_-]{1,60}$/.test(k))) errors.push('nodes: each node name is 1-60 letters, digits, - or _.');
    for (const [id, n] of Object.entries(nodes)) {
      if (!n || typeof n !== 'object') { errors.push(`nodes.${id}: must be an object.`); continue; }
      if (!str(n.say, L.say)) errors.push(`nodes.${id}.say: required, up to ${L.say} characters.`);
      if (n.mood !== undefined && !str(n.mood, 30)) errors.push(`nodes.${id}.mood: short text.`);
      for (const [k, max] of [['hintAr', 200], ['sayAr', 200], ['whisper', 60]]) if (n[k] !== undefined && !str(n[k], max)) errors.push(`nodes.${id}.${k}: text, up to ${max} characters.`);
      if (n.traps !== undefined && (!Array.isArray(n.traps) || n.traps.length > 10 || !n.traps.every(x => typeof x === 'string' && /^[a-z0-9-]{1,40}$/.test(x)))) errors.push(`nodes.${id}.traps: up to 10 ids from the error bank.`);
      if (n.silence !== undefined && (typeof n.silence !== 'string' || !Object.hasOwn(nodes, n.silence))) errors.push(`nodes.${id}.silence: unknown node "${String(n.silence).slice(0, 60)}".`);
      const intents = n.intents === undefined ? [] : n.intents;
      if (!Array.isArray(intents) || intents.length > L.intents) { errors.push(`nodes.${id}.intents: an array of at most ${L.intents}.`); continue; }
      if (!n.end && !intents.length) errors.push(`nodes.${id}: needs intents or end.`);
      for (const it of intents) {
        if (!it || typeof it !== 'object' || !str(it.id, 40) || !Array.isArray(it.match) || !it.match.length) { errors.push(`nodes.${id}.intents: id and match[] are required.`); continue; }
        if (it.match.length > L.match || !it.match.every(m => str(m, L.phrase))) errors.push(`nodes.${id}.intents.${it.id}.match: up to ${L.match} phrases, each up to ${L.phrase} characters.`);
        if (it.next && !Object.hasOwn(nodes, it.next)) errors.push(`nodes.${id}.intents.${it.id}.next: unknown node "${it.next}".`);
        if (it.remember !== undefined && !(it.remember && typeof it.remember === 'object' && /^[a-z][a-z0-9_]{0,39}$/.test(it.remember.key || '') && str(it.remember.value, 60))) errors.push(`nodes.${id}.intents.${it.id}.remember: needs key (small letters) and value (up to 60 characters).`);
        if (it.goal !== undefined && !goalIds.has(it.goal)) errors.push(`nodes.${id}.intents.${it.id}.goal: unknown goal "${it.goal}".`);
        if (it.reply !== undefined && !str(it.reply, L.say)) errors.push(`nodes.${id}.intents.${it.id}.reply: up to ${L.say} characters.`);
      }
    }
  }
  return errors;
}

export function startSituation(s, memory) {
  const node = s.nodes[s.start];
  return {situationId: s.id, node: s.start, turn: 0, misses: 0, struggles: 0, goals: [], xp: 0, vocabularyUsed: [], polite: 0, questions: 0, status: 'ongoing',
    transcript: [{who: 'partner', text: fillSay(node.say, memory), mood: node.mood || s.partner.mood || 'friendly'}]};
}

// state: from startSituation or the last turn. Returns the new state plus {reply, matched, hint, feedback}.
export function roleplayTurn(s, state, reply, config = {}) {
  const c = {...DEFAULT_ROLEPLAY_CONFIG, ...config};
  const st = JSON.parse(JSON.stringify(state || startSituation(s)));
  if (st.status !== 'ongoing') return {...st, reply: null, matched: null, hint: null, feedback: ['This conversation has finished. Start again to practise once more.']};
  const text = String(reply || '').slice(0, 500).trim(), memory = {...c.memory, ...st.mem};
  // Step 2.1: the learner said nothing. Once: the partner waits. Twice: the scene goes to the step's `silence` node.
  if (c.plus && c.silent && !text) {
    const here = s.nodes[st.node], to = here.silence;
    st.turn++; st.quiet = (st.quiet || 0) + 1;
    const moves = st.quiet >= 2 && to;
    if (moves) { st.node = to; st.quiet = 0; if (s.nodes[to].end) st.status = s.nodes[to].end === 'fail' ? 'failed' : 'success'; }
    if (st.status === 'ongoing' && st.turn >= c.maxTurns) st.status = 'failed';
    if (st.status === 'success') st.xp += c.xpFinish;
    const say = moves ? fillSay(s.nodes[to].say, memory) : SILENT[(st.quiet - 1) % SILENT.length], mood = s.nodes[st.node].mood || s.partner.mood || 'friendly';
    if (!moves && here.hint) st.helped = true;
    st.transcript.push({who: 'partner', text: say, mood});
    return {...st, reply: say, matched: null, hint: moves ? null : here.hint || null, feedback: [], suggestions: st.status === 'ongoing' ? (s.nodes[st.node].intents || []).slice(0, 3).map(i => i.label || i.id) : []};
  }
  const words = normalise(text).slice(0, 80), node = s.nodes[st.node];
  st.turn++;
  st.transcript.push({who: 'learner', text});
  const feedback = [];
  const lower = ' ' + words.join(' ') + ' ';
  const politeHit = POLITE.some(p => lower.includes(' ' + p));
  if (politeHit) { st.polite++; }
  if (QUESTION.test(text)) st.questions++;
  for (const v of s.vocabulary || []) if (!st.vocabularyUsed.includes(v) && has(words.join(' '), normalise(v).join(' '))) st.vocabularyUsed.push(v);
  const threshold = c.strictness === 'strict' ? c.matchThreshold + 0.15 : c.strictness === 'relaxed' ? Math.max(0.2, c.matchThreshold - 0.1) : c.matchThreshold;
  let best = null, bestScore = 0;
  for (const it of node.intents || []) { const sc = intentScore(words, it); if (sc > bestScore) { best = it; bestScore = sc; } }
  let partnerSay, hint = null, matched = null, remembered = null;
  if (c.plus) st.quiet = 0;
  if (best && bestScore >= threshold && words.length) {
    matched = {id: best.id, label: best.label || best.id, confidence: Math.round(bestScore * 100) / 100};
    st.misses = 0;
    if (best.goal && !st.goals.includes(best.goal)) { st.goals.push(best.goal); st.xp += c.xpPerGoal; feedback.push(`Goal reached: ${(s.goals.find(g => g.id === best.goal) || {}).label || best.goal}.`); }
    if (best.xp) st.xp += best.xp;
    if (c.plus && best.remember) { remembered = {key: best.remember.key, value: best.remember.value}; memory[remembered.key] = remembered.value; st.mem = {...st.mem, [remembered.key]: remembered.value}; }
    const next = s.nodes[best.next || st.node];
    st.node = best.next || st.node;
    partnerSay = best.reply ? best.reply + (best.next ? ' ' + next.say : '') : next.say;
    if (next.end) st.status = next.end === 'fail' ? 'failed' : 'success';
    // Upgrade 11: a learner who has missed 3 or more times in this scene gets the next step's hint at once.
    if (c.adaptiveHints !== false && (st.struggles || 0) >= 3 && !next.end && next.hint) hint = next.hint;
  } else {
    st.misses++; st.struggles = Math.min(99, (st.struggles || 0) + 1);
    partnerSay = words.length < 2 ? 'Sorry, could you say that in a full sentence?' : (node.reask || REASK[(st.misses - 1) % REASK.length]);
    if (st.misses >= c.hintsAfterMisses) hint = node.hint || null;
  }
  if (words.length && words.length < 3) feedback.push('Try a longer answer: a full sentence sounds more natural.');
  if (politeHit && st.polite === 1) { st.xp += c.politenessBonus; feedback.push('Nice and polite.'); }
  if (st.status === 'ongoing' && st.turn >= c.maxTurns) st.status = st.goals.length >= Math.min(s.goals.length, Math.max(2, s.goals.length - 1)) ? 'success' : 'failed';
  if (st.status === 'success') st.xp += c.xpFinish;
  partnerSay = fillSay(partnerSay, memory);
  if (c.plus && hint) st.helped = true;
  st.transcript.push({who: 'partner', text: partnerSay, mood: s.nodes[st.node].mood || s.partner.mood || 'friendly'});
  return {...st, ...(remembered ? {remembered} : {}), reply: partnerSay, matched, hint, feedback, suggestions: st.status === 'ongoing' ? (s.nodes[st.node].intents || []).slice(0, 3).map(i => i.label || i.id) : []};
}

export function summarise(s, st) {
  const goalScore = st.goals.length / Math.max(1, s.goals.length);
  const vocabScore = (st.vocabularyUsed.length) / Math.max(1, (s.vocabulary || []).length);
  const score = Math.round(100 * (goalScore * 0.65 + Math.min(1, vocabScore * 1.5) * 0.2 + Math.min(1, st.polite / 2) * 0.1 + Math.min(1, st.questions / 2) * 0.05));
  const stars = score >= 85 ? 3 : score >= 60 ? 2 : score >= 30 ? 1 : 0;
  const missing = s.goals.filter(g => !st.goals.includes(g.id)).map(g => g.label);
  const unused = (s.vocabulary || []).filter(v => !st.vocabularyUsed.includes(v));
  return {score, stars, xp: st.xp, goalsMet: st.goals.length, goalsTotal: s.goals.length, missing, unusedVocabulary: unused, turns: st.turn, status: st.status};
}

// The public listing: no node graph (so the answer patterns are not given away).
export const situationCard = s => ({id: s.id, title: s.title, level: s.level, category: s.category, place: s.place, icon: s.icon || 'MessagesSquare', color: s.color || 'mint', partner: s.partner, learnerRole: s.learnerRole, goal: s.goal, goals: s.goals, vocabulary: s.vocabulary || [], minutes: s.minutes || 6, custom: !!s.custom,
  ...Object.fromEntries(['opening', 'takeaway', 'pack'].filter(k => s[k]).map(k => [k, s[k]]))});
