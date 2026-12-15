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
    {role: 'system', content: 'You write short role-play scenes for adult Arabic-speaking learners of English. Reply with ONE JSON object only, no prose, no code fence. Shape: {"id": "kebab-case-id", "title": "...", "level": "A1-C2", "category": "...", "place": "...", "partner": {"name": "...", "role": "...", "mood": "friendly"}, "learnerRole": "...", "goal": "...", "vocabulary": ["word", ...], "goals": [{"id": "...", "label": "..."}], "start": "node-id", "nodes": {"node-id": {"say": "what the partner says", "hint": "Try: \\"...\\"", "intents": [{"id": "...", "label": "...", "match": ["short phrase", "keyword"], "next": "node-id", "goal": "goal-id"}]}, "end-node": {"say": "...", "end": "success"}}}. Rules: 3 to 6 nodes, at most 4 intents per node, at most 8 match phrases of 1-4 words, every next and goal must exist, plain English at the requested level, no names of real people or brands, nothing about politics, religion or health advice beyond everyday pharmacy talk.'},
    {role: 'user', content: `Level: ${level}. Scene: ${topic}`},
  ];
}
// Reads the model's reply into a hidden draft and the list of problems (empty when it passes the scene checks).
export function parseDraft(text, {level} = {}) {
  const raw = String(text || ''), from = raw.indexOf('{'), to = raw.lastIndexOf('}');
  if (from < 0 || to <= from) return {situation: null, errors: ['The AI reply had no scene in it. Try again or write the scene yourself.']};
  let s; try { s = JSON.parse(raw.slice(from, to + 1)); } catch { return {situation: null, errors: ['The AI reply was not valid JSON. Try again.']}; }
  if (!s || typeof s !== 'object' || Array.isArray(s)) return {situation: null, errors: ['The AI reply was not a scene.']};
  const id = ('ai-' + String(s.id || s.title || 'scene').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')).slice(0, 40).replace(/-+$/, '');
  const situation = {...s, id: id.length >= 4 ? id : 'ai-scene', level: LEVELS.includes(s.level) ? s.level : (level || 'A2'), enabled: false, source: 'ai-draft'};
  return {situation, errors: validateSituation(situation)};
}
