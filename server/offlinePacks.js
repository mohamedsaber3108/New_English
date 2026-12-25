// C16 offline lesson packs. Pure: builds public JSON packs from the built-in situations and the graded-reader texts.
// The build (vite.config.js, plugin offlinePacks) writes them to dist/packs/: index.json plus one file per pack.
// The app downloads a pack into its own Cache Storage bucket (client/src/offline/packs.js); the offline page
// (client/public/offline.html + offline-practice.js) plays it with no network. Rules:
//   - public course content only: built-in situations and reader texts. No learner data, no admin-made scenes, no /api.
//   - a pack is a static file, so the service worker policy (pages and /api are never cached) stays as it is.
//   - each pack carries a content hash; the app shows "update" when the hash on the server changed.
import {BUILTIN_SITUATIONS} from './stage3/situations.js';
import {fillSay} from './stage3/roleplay.js';
import {READER_TEXTS} from '../client/src/readerTexts.js';

export const PACKS_CACHE = 'usam-language-packs';
export const PACK_FORMAT = 1;
// Levels are grouped so each pack has enough to practise; B2 and above share one pack.
export const PACK_GROUPS = [
  {id: 'a1', title: 'A1 starter', levels: ['A1'], description: 'First conversations and very short texts.'},
  {id: 'a2', title: 'A2 everyday', levels: ['A2'], description: 'Shops, travel, health and short everyday texts.'},
  {id: 'b1', title: 'B1 work and travel', levels: ['B1'], description: 'Meetings, interviews, problems to solve, longer texts.'},
  {id: 'b2', title: 'B2 and above', levels: ['B2', 'C1', 'C2'], description: 'Harder calls and complaints.'},
];

// FNV-1a 32-bit, hex: a short content hash that is the same in Node and the browser.
export function contentHash(text) {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(16).padStart(8, '0');
}

// Only the fields the offline player needs; anything else on a situation (admin notes, future fields) stays out.
const sceneForPack = s => ({id: s.id, title: s.title, level: s.level, category: s.category || 'Daily life', place: s.place, minutes: s.minutes || 4,
  partner: {name: s.partner.name, role: s.partner.role}, learnerRole: s.learnerRole || 'You', goal: s.goal,
  vocabulary: (s.vocabulary || []).slice(0, 30), goals: s.goals.map(g => ({id: g.id, label: g.label})), start: s.start,
  nodes: Object.fromEntries(Object.entries(s.nodes).map(([id, n]) => [id, {say: fillSay(n.say), ...(n.hint ? {hint: n.hint} : {}), ...(n.end ? {end: n.end} : {}),
    intents: (n.intents || []).map(i => ({id: i.id, label: i.label || i.id, match: i.match.slice(0, 20), ...(i.next ? {next: i.next} : {}), ...(i.goal ? {goal: i.goal} : {}), ...(i.reply ? {reply: i.reply} : {})}))}]))});
const textForPack = t => ({id: t.id, title: t.title, level: t.level, minutes: t.minutes || 2, sentences: t.sentences.slice(0, 40), glossary: t.glossary || {}, questions: (t.questions || []).slice(0, 6)});

// -> {index, files: {'a1.json': pack, ...}}. Empty groups are left out.
export function buildPacks({situations = BUILTIN_SITUATIONS, texts = READER_TEXTS} = {}) {
  const files = {}, packs = [];
  for (const g of PACK_GROUPS) {
    const scenes = situations.filter(s => g.levels.includes(s.level)).map(sceneForPack);
    const reading = texts.filter(t => g.levels.includes(t.level)).map(textForPack);
    if (!scenes.length && !reading.length) continue;
    const body = {format: PACK_FORMAT, id: g.id, title: g.title, levels: g.levels, situations: scenes, texts: reading};
    const json = JSON.stringify(body);
    const pack = {...body, version: contentHash(json)};
    const file = `${g.id}.json`;
    files[file] = pack;
    packs.push({id: g.id, title: g.title, description: g.description, levels: g.levels, file: `/packs/${file}`, version: pack.version,
      bytes: JSON.stringify(pack).length, situations: scenes.length, texts: reading.length});
  }
  const index = {format: PACK_FORMAT, packs};
  return {index: {...index, version: contentHash(JSON.stringify(index))}, files};
}

// Keeps only the situations the live Control Center allows (built-ins an admin hid are dropped before saving offline).
export function filterPack(pack, allowedSituationIds) {
  if (!Array.isArray(allowedSituationIds)) return pack;
  const allow = new Set(allowedSituationIds);
  return {...pack, situations: (pack.situations || []).filter(s => allow.has(s.id))};
}
