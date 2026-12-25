// D8: the pure part of the visual scene editor. A scene is the same JSON the server validates (validateSituation);
// every function here takes a scene and returns a NEW scene, so the editor can keep the JSON text as its single
// source of truth. Nothing here saves anything: publishing still goes through the server, which checks every link.
import {SITUATION_LIMITS} from '../../server/stage3/roleplay.js';

export const LEVELS = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];
const RESERVED = new Set(['__proto__', 'constructor', 'prototype']);
export const NODE_NAME = /^(?!(?:__proto__|constructor|prototype)$)[A-Za-z0-9_-]{1,60}$/; // the server allows these three names; the editor does not
export const GOAL_ID = /^(?!(?:__proto__|constructor|prototype)$)[A-Za-z0-9_-]{1,40}$/;
// Own key even for odd names, so a scene read from JSON with a "__proto__" step is never turned into a prototype.
const put = (obj, key, value) => Object.defineProperty(obj, key, {value, enumerable: true, writable: true, configurable: true});
const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v);
const clone = o => JSON.parse(JSON.stringify(o));
const uniq = (base, taken) => { let n = base, i = 2; while (taken.has(n)) n = `${base}-${i++}`; return n; };
export const slug = (s, fallback = 'item') => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || fallback;

export function blankScene() {
  return {id: 'my-scene', title: 'New scene', level: 'A2', category: 'Everyday', place: 'A place', enabled: false,
    partner: {name: 'Sam', role: 'Assistant', mood: 'friendly'}, learnerRole: 'Visitor', goal: 'Say what you need.', vocabulary: [],
    goals: [{id: 'goal-1', label: 'Say what you need'}], start: 'hello',
    nodes: {
      hello: {say: 'Hello! How can I help?', hint: 'Try: "I need some help."', intents: [{id: 'help', label: 'Ask for help', match: ['help', 'need'], next: 'bye', goal: 'goal-1'}]},
      bye: {say: 'Great. Goodbye!', end: 'success'},
    }};
}

// ---------------------------------------------------------------- nodes
export function addNode(scene, name) {
  const s = clone(scene), nodes = s.nodes || (s.nodes = {});
  if (Object.keys(nodes).length >= SITUATION_LIMITS.nodes) return s;
  const key = uniq(NODE_NAME.test(name || '') ? name : 'step', new Set(Object.keys(nodes)));
  put(nodes, key, {say: 'What the partner says here.', hint: '', intents: []});
  return s;
}
// Renames a node everywhere it is named: the start, and every intent that leads to it. Returns the scene unchanged
// for a bad or taken name.
export function renameNode(scene, from, to) {
  if (!NODE_NAME.test(to || '') || RESERVED.has(to) || from === to || !Object.hasOwn(scene.nodes || {}, from) || Object.hasOwn(scene.nodes, to)) return scene;
  const s = clone(scene), nodes = {};
  for (const [k, v] of Object.entries(s.nodes)) put(nodes, k === from ? to : k, v);
  s.nodes = nodes;
  if (s.start === from) s.start = to;
  for (const n of Object.values(nodes)) { if (n.silence === from) n.silence = to; for (const it of n.intents || []) if (it.next === from) it.next = to; }
  return s;
}
// Deletes a node and clears the links that led to it. The start moves to the first remaining node.
export function deleteNode(scene, name) {
  if (!Object.hasOwn(scene.nodes || {}, name) || Object.keys(scene.nodes).length <= 1) return scene;
  const s = clone(scene);
  delete s.nodes[name];
  for (const n of Object.values(s.nodes)) { if (n.silence === name) delete n.silence; for (const it of n.intents || []) if (it.next === name) delete it.next; }
  if (s.start === name) s.start = Object.keys(s.nodes)[0];
  return s;
}
export function setNode(scene, name, patch) {
  if (!Object.hasOwn(scene.nodes || {}, name)) return scene;
  const s = clone(scene), n = s.nodes[name];
  for (const [k, v] of Object.entries(patch)) {
    if (!['say', 'hint', 'mood', 'end', 'hintAr', 'sayAr', 'whisper', 'silence', 'traps'].includes(k)) continue;
    if (v === '' || v == null || (Array.isArray(v) && !v.length)) delete n[k]; else n[k] = v;
  }
  return s;
}

// ---------------------------------------------------------------- intents
export function addIntent(scene, node) {
  if (!Object.hasOwn(scene.nodes || {}, node)) return scene;
  const s = clone(scene), n = s.nodes[node];
  n.intents ||= [];
  if (n.intents.length >= SITUATION_LIMITS.intents) return s;
  const id = uniq('answer', new Set(n.intents.map(i => i.id)));
  n.intents.push({id, label: 'What the learner can say', match: ['keyword']});
  return s;
}
export function setIntent(scene, node, index, patch) {
  const it = scene.nodes?.[node]?.intents?.[index];
  if (!it) return scene;
  const s = clone(scene), target = s.nodes[node].intents[index];
  for (const [k, v] of Object.entries(patch)) {
    if (!['id', 'label', 'match', 'next', 'goal', 'reply', 'remember'].includes(k)) continue;
    if (k === 'match') target.match = Array.isArray(v) ? v : splitList(v);
    else if (v === '' || v == null) delete target[k]; else target[k] = v;
  }
  return s;
}
export function removeIntent(scene, node, index) {
  if (!scene.nodes?.[node]?.intents?.[index]) return scene;
  const s = clone(scene);
  s.nodes[node].intents.splice(index, 1);
  return s;
}
export const splitList = text => [...new Set(String(text ?? '').split(',').map(x => x.trim()).filter(Boolean))].slice(0, SITUATION_LIMITS.match);

// ---------------------------------------------------------------- goals
export function addGoal(scene) {
  const s = clone(scene);
  s.goals ||= [];
  if (s.goals.length >= SITUATION_LIMITS.goals) return s;
  s.goals.push({id: uniq('goal', new Set(s.goals.map(g => g.id))), label: 'What the learner achieves'});
  return s;
}
// Renaming a goal id keeps every intent that ticks it. Removing a goal clears those ticks.
export function setGoal(scene, index, patch) {
  const g = scene.goals?.[index];
  if (!g) return scene;
  const s = clone(scene), old = g.id;
  if (patch.label != null) s.goals[index].label = patch.label;
  if (patch.id != null && patch.id !== old && GOAL_ID.test(patch.id) && !s.goals.some(x => x.id === patch.id)) {
    s.goals[index].id = patch.id;
    for (const n of Object.values(s.nodes || {})) for (const it of n.intents || []) if (it.goal === old) it.goal = patch.id;
  }
  return s;
}
export function removeGoal(scene, index) {
  const g = scene.goals?.[index];
  if (!g || scene.goals.length <= 1) return scene;
  const s = clone(scene);
  s.goals.splice(index, 1);
  for (const n of Object.values(s.nodes || {})) for (const it of n.intents || []) if (it.goal === g.id) delete it.goal;
  return s;
}

// ---------------------------------------------------------------- the map
// What the forms cannot show: a scene whose parts are the wrong kind (a step that is not an object, answers that are
// not a list...). The editor shows these instead of the forms, so a hand-edited or imported file never crashes it.
export function shapeProblems(scene) {
  const out = [];
  if (!isObj(scene)) return ['The scene must be an object.'];
  if (!isObj(scene.nodes)) out.push('"nodes" must be an object of steps.');
  else for (const [name, n] of Object.entries(scene.nodes)) {
    if (!isObj(n)) { out.push(`Step "${name}" must be an object.`); continue; }
    if (n.intents !== undefined && !Array.isArray(n.intents)) out.push(`"intents" in step "${name}" must be a list.`);
    else for (const [i, it] of (n.intents || []).entries()) {
      if (!isObj(it)) out.push(`Answer ${i + 1} in step "${name}" must be an object.`);
      else if (it.match !== undefined && (!Array.isArray(it.match) || it.match.some(m => typeof m !== 'string'))) out.push(`"match" in answer ${i + 1} of step "${name}" must be a list of words.`);
    }
  }
  if (scene.goals !== undefined && (!Array.isArray(scene.goals) || scene.goals.some(g => !isObj(g)))) out.push('"goals" must be a list of {id, label}.');
  if (scene.vocabulary !== undefined && (!Array.isArray(scene.vocabulary) || scene.vocabulary.some(v => typeof v !== 'string'))) out.push('"vocabulary" must be a list of words.');
  if (scene.partner !== undefined && !isObj(scene.partner)) out.push('"partner" must be an object.');
  return out;
}

// What a teacher needs to see before publishing: which steps a learner can reach from the start, which steps are
// orphaned, which steps end the scene, which answers lead nowhere, and which goals no answer can tick.
export function analyseGraph(scene) {
  const nodes = isObj(scene?.nodes) ? Object.fromEntries(Object.entries(scene.nodes).filter(([, n]) => isObj(n)).map(([k, n]) => [k, {...n, intents: Array.isArray(n.intents) ? n.intents.filter(isObj) : []}])) : {}, names = Object.keys(nodes);
  const reachable = new Set(), queue = Object.hasOwn(nodes, scene?.start) ? [scene.start] : [];
  while (queue.length) {
    const n = queue.shift();
    if (reachable.has(n)) continue;
    reachable.add(n);
    if (nodes[n]?.end) continue; // the engine stops at an ending step: its answers are never used
    if (typeof nodes[n]?.silence === 'string' && Object.hasOwn(nodes, nodes[n].silence)) queue.push(nodes[n].silence);
    for (const it of nodes[n]?.intents || []) if (it.next && Object.hasOwn(nodes, it.next) && !reachable.has(it.next)) queue.push(it.next);
  }
  const edges = [];
  for (const [from, n] of Object.entries(nodes)) (n.intents || []).forEach((it, index) => edges.push({from, index, id: it.id, to: it.next && Object.hasOwn(nodes, it.next) ? it.next : null}));
  const tickable = new Set(edges.filter(e => reachable.has(e.from) && !nodes[e.from].end).map(e => nodes[e.from].intents[e.index].goal).filter(Boolean));
  const warnings = [];
  for (const n of names) if (!reachable.has(n)) warnings.push({kind: 'unreachable', node: n, text: `Step "${n}" cannot be reached from the start.`});
  const endsReachable = [...reachable].some(n => nodes[n]?.end);
  if (reachable.size && !endsReachable) warnings.push({kind: 'no-end', text: 'No reachable step ends the scene. Add an ending step (success or fail).'});
  // An answer with no next step is allowed (the conversation stays put, for example to tick a goal or reply). It is only
  // flagged when it would do nothing at all.
  for (const e of edges) { const it = nodes[e.from].intents[e.index]; if (reachable.has(e.from) && !nodes[e.from].end && !e.to && !it.goal && !it.reply) warnings.push({kind: 'dead-answer', node: e.from, text: `The answer "${e.id}" in "${e.from}" does nothing: it has no next step, no goal and no reply.`}); }
  for (const g of Array.isArray(scene?.goals) ? scene.goals.filter(isObj) : []) if (!tickable.has(g.id)) warnings.push({kind: 'unreachable-goal', goal: g.id, text: `No answer ticks the goal "${g.id}", so a learner can never complete it.`});
  const ends = names.filter(n => nodes[n]?.end);
  return {names, reachable, unreachable: names.filter(n => !reachable.has(n)), ends, edges, warnings};
}

// The first problems to show: the server's own checks come from validateSituation (called by the editor).
export const levelOptions = LEVELS;