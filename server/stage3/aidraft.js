// AI-drafted situations (feature 5). The team gives a one-line brief ("pharmacy, ask for cold medicine, A2"); the AI
// writes a scene in our JSON shape; the server checks it with validateSituation and returns it as a HIDDEN draft
// (enabled: false) for the editor. Nothing is published by the AI: an admin reviews and saves it like any scene.
// Needs OPENAI_API_KEY (server/ai.js); without it the route answers 503 and says what to set. Pure helpers here.
import {validateSituation} from './roleplay.js';

const LEVELS = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];
export function cleanBrief(b = {}) {
  const topic = String(b.topic || '').replace(/[\u0000-\u001f<>]/g, ' ').trim().slice(0, 200);
  const level = LEVELS.includes(b.level) ? b.level : 'A2';
  if (topic.length < 5) throw Object.assign(Error('Describe the scene in a few words (at least 5 characters).'), {status: 400});
  return {topic, level};
}
export function draftMessages({topic, level}) {
  return [
    {role: 'system', content: 'You write short role-play scenes for adult Arabic-speaking learners of English. Reply with ONE JSON object only, no prose, no code fence. Shape: {"id": "kebab-case-id", "title": "...", "level": "A1-C2", "category": "...", "place": "...", "partner": {"name": "...", "role": "...", "mood": "friendly"}, "learnerRole": "...", "goal": "...", "opening": "the first sentence to learn", "takeaway": "one sentence to use today", "vocabulary": ["word", ...], "goals": [{"id": "...", "label": "..."}], "start": "node-id", "nodes": {"node-id": {"say": "what the partner says", "hint": "Try: \\"...\\"", "hintAr": "the hint in simple Egyptian Arabic", "intents": [{"id": "...", "label": "...", "match": ["short phrase", "keyword"], "next": "node-id", "goal": "goal-id"}]}, "end-node": {"say": "...", "end": "success"}}}. Rules: 3 to 6 nodes, at most 4 intents per node, at most 8 match phrases of 1-4 words, every next and goal must exist, plain English at the requested level, no names of real people or brands, nothing about politics, religion or health advice beyond everyday pharmacy talk.'},
    {role: 'user', content: `Level: ${level}. Scene: ${topic}`},
  ];
}
// Reads the model's reply into a hidden draft and the list of problems (empty when it passes the scene checks).
export function parseDraft(text, {level} = {}) {
  const raw = String(text || ''), from = raw.indexOf('{'), to = raw.lastIndexOf('}');
  if (from < 0 || to <= from) return {situation: null, errors: ['The AI reply had no scene in it. Try again or write the scene yourself.']};
  let s; try { s = JSON.parse(raw.slice(from, to + 1)); } catch { return {situation: null, errors: ['The AI reply was not valid JSON. Try again.']}; }
  if (!s || typeof s !== 'object' || Array.isArray(s)) return {situation: null, errors: ['The AI reply was not a scene.']};
  const id = ('ai-' + String(s.id || s.title || 'scene').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')).slice(0, 36).replace(/-+$/, '');
  const {situation, cut} = rebuild(s, {id: id.length >= 4 ? id : 'ai-scene', level: LEVELS.includes(s.level) ? s.level : (level || 'A2')});
  const errors = validateSituation(situation);
  if (cut) errors.push(`The AI wrote more than a draft allows (at most ${DRAFT.nodes} steps, ${DRAFT.intents} answers per step, ${DRAFT.match} phrases per answer); the extra parts were dropped. Check the scene before saving.`);
  return {situation, errors};
}

// Draft limits, tighter than the scene editor's own (SITUATION_LIMITS), so a model reply can never be large.
export const DRAFT = {nodes: 6, intents: 4, match: 8, goals: 6, vocabulary: 15, text: 200};
// Text from the model: control characters and < > removed, trimmed, cut to `max`. Non-strings become undefined.
const txt = (v, max = DRAFT.text) => typeof v === 'string' ? v.replace(/[\u0000-\u001f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max) : undefined;
const key = v => typeof v === 'string' ? v.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 40) : undefined;
// Rebuilds the scene from known fields only, so no other key chosen by the model reaches the editor or a later save.
function rebuild(s, {id, level}) {
  let cut = false;
  const list = (v, max) => { const a = Array.isArray(v) ? v : []; if (a.length > max) cut = true; return a.slice(0, max); };
  const nodes = {};
  const entries = s.nodes && typeof s.nodes === 'object' && !Array.isArray(s.nodes) ? Object.entries(s.nodes) : [];
  if (entries.length > DRAFT.nodes) cut = true;
  for (const [name, n] of entries.slice(0, DRAFT.nodes)) {
    const k = key(name); if (!k || !n || typeof n !== 'object') continue;
    const node = {say: txt(n.say)};
    if (n.hint !== undefined) node.hint = txt(n.hint);
    for (const [f, max] of [['hintAr', 200], ['sayAr', 200], ['whisper', 60]]) { const v = txt(n[f], max); if (v) node[f] = v; }
    if (n.mood !== undefined) node.mood = txt(n.mood, 30);
    if (['success', 'fail', 'failed'].includes(n.end)) node.end = n.end === 'success' ? 'success' : 'fail';
    const intents = list(n.intents, DRAFT.intents).filter(it => it && typeof it === 'object').map(it => {
      const out = {id: key(it.id), label: txt(it.label, 120), match: list(it.match, DRAFT.match).map(m => txt(m, 60)).filter(Boolean)};
      if (it.next !== undefined) out.next = key(it.next);
      if (it.goal !== undefined) out.goal = key(it.goal);
      if (it.reply !== undefined) out.reply = txt(it.reply);
      return out;
    });
    if (intents.length) node.intents = intents;
    nodes[k] = node;
  }
  const p = s.partner && typeof s.partner === 'object' ? s.partner : {};
  const minutes = Number.isInteger(s.minutes) && s.minutes >= 1 && s.minutes <= 30 ? s.minutes : undefined;
  const situation = {id, title: txt(s.title, 160), level, category: txt(s.category, 40), icon: key(s.icon), color: key(s.color), minutes, place: txt(s.place, 160),
    partner: {name: txt(p.name, 60), role: txt(p.role, 60), mood: txt(p.mood, 30) || 'friendly'}, learnerRole: txt(s.learnerRole), goal: txt(s.goal, 160), opening: txt(s.opening) || undefined, takeaway: txt(s.takeaway) || undefined,
    vocabulary: list(s.vocabulary, DRAFT.vocabulary).map(w => txt(w, 40)).filter(Boolean),
    goals: list(s.goals, DRAFT.goals).filter(g => g && typeof g === 'object').map(g => ({id: key(g.id), label: txt(g.label, 120)})),
    start: key(s.start), nodes, enabled: false, source: 'ai-draft'};
  for (const k of Object.keys(situation)) if (situation[k] === undefined) delete situation[k];
  return {situation, cut};
}

// A draft id that is not taken yet by a built-in or saved scene: "ai-x", then "ai-x-2", "ai-x-3", ...
export function freeId(id, taken) {
  const used = new Set(taken);
  if (!used.has(id)) return id;
  for (let i = 2; i < 1000; i++) { const c = `${id.slice(0, 36)}-${i}`; if (!used.has(c)) return c; }
  return `${id.slice(0, 30)}-${Date.now().toString(36)}`.slice(0, 40);
}
