// Pack 16 (D8): the visual scene editor. The model functions are pure, so they are tested directly; the component is
// built with esbuild and rendered to HTML for the states a teacher sees (new scene, bad JSON, problems, warnings).
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {createServer} from 'vite';
import React from 'react';
import {renderToStaticMarkup as html} from 'react-dom/server';
import {validateSituation, startSituation, roleplayTurn, SITUATION_LIMITS} from '../server/stage3/roleplay.js';
import {BUILTIN_SITUATIONS} from '../server/stage3/situations.js';
import {blankScene, addNode, renameNode, deleteNode, setNode, addIntent, setIntent, removeIntent, addGoal, setGoal, removeGoal, splitList, analyseGraph, shapeProblems, slug} from '../client/src/sceneEditorModel.js';

let failures = 0;
const ok = (c, m) => { if (c) console.log('  PASS:', m); else { console.error('  FAIL:', m); failures++; } };
const snap = o => JSON.stringify(o);
const clone = o => JSON.parse(JSON.stringify(o));

console.log('-- a new scene');
const blank = blankScene();
ok(validateSituation(blank).length === 0 && blank.enabled === false && analyseGraph(blank).warnings.length === 0, 'a new scene passes the server checks, is a hidden draft and has no warnings');
{
  const st = startSituation(blank), out = roleplayTurn(blank, st, 'I need some help please');
  ok(out.status === 'success' && out.goals.includes('goal-1'), 'a new scene can be played to the end with the engine the learners use');
}
ok(slug('At the Pharmacy!') === 'at-the-pharmacy' && slug('???', 'x') === 'x', 'ids are made from titles');

console.log('-- steps');
{
  const before = snap(blank);
  const a = addNode(blank), b = addNode(a), c = addNode(blank, 'hello');
  ok(snap(blank) === before, 'editing never changes the scene it was given');
  ok(Object.keys(b.nodes).filter(k => k.startsWith('step')).join() === 'step,step-2' && Object.keys(c.nodes).includes('hello-2'), 'new steps get unique names');
  let big = blank; for (let i = 0; i < SITUATION_LIMITS.nodes + 5; i++) big = addNode(big);
  ok(Object.keys(big.nodes).length === SITUATION_LIMITS.nodes, `a scene stops at ${SITUATION_LIMITS.nodes} steps`);
  const r = renameNode(blank, 'bye', 'goodbye'), r2 = renameNode(blank, 'hello', 'welcome');
  ok(r.nodes.goodbye && !r.nodes.bye && r.nodes.hello.intents[0].next === 'goodbye' && r2.start === 'welcome' && Object.keys(r2.nodes)[0] === 'welcome', 'renaming a step updates the start and every answer that leads to it, and keeps the order');
  ok(renameNode(blank, 'hello', '__proto__') === blank && renameNode(blank, 'hello', 'constructor') === blank && addNode(blank, '__proto__').nodes['step'] && !Object.hasOwn(addNode(blank, '__proto__').nodes, '__proto__'), 'reserved names (__proto__, constructor) are refused as step names');
  const own = JSON.parse('{"id":"x-scene","start":"hello","goals":[{"id":"g"}],"nodes":{"__proto__":{"say":"odd","end":"success"},"hello":{"say":"hi","intents":[{"id":"a","label":"a","match":["a"],"next":"__proto__"}]}}}');
  const moved = renameNode(own, 'hello', 'welcome');
  ok(Object.hasOwn(moved.nodes, '__proto__') && Object.keys(moved.nodes).join() === '__proto__,welcome' && Object.getPrototypeOf(moved.nodes) === Object.prototype, 'a scene that already has a "__proto__" step keeps it as a step when another step is renamed');
  ok(renameNode(blank, 'hello', 'bye') === blank && renameNode(blank, 'hello', 'a b') === blank && renameNode(blank, 'hello', '__proto__x y') === blank && renameNode(blank, 'nope', 'x') === blank && renameNode(blank, 'hello', 'hello') === blank, 'a taken, bad or unknown name changes nothing');
  ok(validateSituation(r).length === 0, 'a renamed scene still passes the server checks');
  const d = deleteNode(blank, 'bye');
  ok(!d.nodes.bye && d.nodes.hello.intents[0].next === undefined && d.start === 'hello' && deleteNode(d, 'hello') === d, 'deleting a step clears the links to it, and the last step cannot be deleted');
  ok(deleteNode(blank, 'hello').start === 'bye', 'deleting the start moves the start');
  const s = setNode(blank, 'hello', {say: 'Hi!', hint: '', end: 'fail', evil: 'x', __proto__: {polluted: 1}});
  ok(s.nodes.hello.say === 'Hi!' && !('hint' in s.nodes.hello) && s.nodes.hello.end === 'fail' && !('evil' in s.nodes.hello) && ({}).polluted === undefined, 'only known step fields change, and an empty one is removed');
}

console.log('-- answers');
{
  const a = addIntent(blank, 'hello');
  ok(a.nodes.hello.intents.length === 2 && a.nodes.hello.intents[1].id === 'answer' && addIntent(a, 'hello').nodes.hello.intents[2].id === 'answer-2' && addIntent(blank, 'nope') === blank, 'new answers get unique ids');
  let many = blank; for (let i = 0; i < SITUATION_LIMITS.intents + 3; i++) many = addIntent(many, 'hello');
  ok(many.nodes.hello.intents.length === SITUATION_LIMITS.intents, `a step stops at ${SITUATION_LIMITS.intents} answers`);
  const m = setIntent(blank, 'hello', 0, {match: 'cold, flu ,, cold', next: 'bye', evil: 1, label: 'Hi'});
  ok(m.nodes.hello.intents[0].match.join() === 'cold,flu' && m.nodes.hello.intents[0].label === 'Hi' && !('evil' in m.nodes.hello.intents[0]), 'matching phrases are split, trimmed and de-duplicated; unknown fields are ignored');
  ok(!('next' in setIntent(blank, 'hello', 0, {next: ''}).nodes.hello.intents[0]) && setIntent(blank, 'hello', 5, {id: 'x'}) === blank, 'an empty link is removed and a missing answer changes nothing');
  ok(splitList('a, b, a, ' + Array.from({length: 40}, (_, i) => 'w' + i).join(',')).length === SITUATION_LIMITS.match, `phrases stop at ${SITUATION_LIMITS.match}`);
  ok(removeIntent(blank, 'hello', 0).nodes.hello.intents.length === 0 && removeIntent(blank, 'hello', 9) === blank, 'an answer can be removed');
}

console.log('-- goals');
{
  const g = addGoal(blank), g2 = addGoal(g);
  ok(g.goals.length === 2 && g.goals[1].id === 'goal' && g2.goals[2].id === 'goal-2', 'new goals get unique ids');
  const renamed = setGoal(blank, 0, {id: 'asked'});
  ok(renamed.goals[0].id === 'asked' && renamed.nodes.hello.intents[0].goal === 'asked' && validateSituation(renamed).length === 0, 'renaming a goal keeps the answers that tick it');
  ok(setGoal(g, 1, {id: 'goal-1'}) === g || setGoal(g, 1, {id: 'goal-1'}).goals[1].id !== 'goal-1', 'a goal id cannot be taken twice');
  const removed = removeGoal(g, 0);
  ok(removed.goals.length === 1 && !('goal' in removed.nodes.hello.intents[0]) && removeGoal(blank, 0) === blank, 'removing a goal clears the answers that ticked it; the last goal stays');
}

console.log('-- the map');
{
  const s = clone(blank);
  s.nodes.lost = {say: 'Nobody comes here.', intents: [{id: 'x', label: 'x', match: ['x'], next: 'hello'}]};
  s.nodes.hello.intents.push({id: 'chat', label: 'Chat', match: ['chat']});
  s.goals.push({id: 'never', label: 'Never ticked'});
  const g = analyseGraph(s), kinds = g.warnings.map(w => w.kind);
  ok(g.unreachable.join() === 'lost' && kinds.includes('unreachable') && kinds.includes('dead-answer') && kinds.includes('unreachable-goal') && !kinds.includes('no-end'), 'the map finds a step nobody can reach, an answer that leads nowhere and a goal nobody can tick');
  ok(g.ends.join() === 'bye' && g.edges.some(e => e.from === 'hello' && e.to === 'bye') && g.reachable.has('bye'), 'the map knows the ending steps and the links');
  const noEnd = clone(blank); delete noEnd.nodes.bye.end; noEnd.nodes.bye.intents = [{id: 'again', label: 'again', match: ['again'], next: 'hello'}];
  ok(analyseGraph(noEnd).warnings.some(w => w.kind === 'no-end'), 'a scene that can never end is flagged');
  const loop = clone(blank); loop.nodes.hello.intents[0].next = 'hello';
  ok(analyseGraph(loop).reachable.size === 1, 'a loop does not hang the map');
  ok(analyseGraph(null).names.length === 0 && analyseGraph({nodes: {__proto__x: 1}, start: 'toString'}).reachable.size === 0 && analyseGraph({nodes: [], start: 'a'}).warnings.length === 0, 'odd input never crashes the map');
  const stay = clone(blank); stay.nodes.hello.intents.push({id: 'thanks', label: 'Thank them', match: ['thanks'], goal: 'goal-1'});
  ok(!analyseGraph(stay).warnings.some(w => w.kind === 'dead-answer'), 'an answer that stays on the step but ticks a goal is not flagged');
  const ending = clone(blank); ending.nodes.bye.intents = [{id: 'x', label: 'x', match: ['x'], next: 'hello', goal: 'goal-2'}]; ending.goals.push({id: 'goal-2', label: 'only from an ending'});
  const ge = analyseGraph(ending);
  ok(ge.warnings.some(w => w.kind === 'unreachable-goal' && w.goal === 'goal-2'), 'answers on an ending step are never used, so a goal ticked only there is flagged');
  const live = BUILTIN_SITUATIONS.map(x => [x.id, analyseGraph(clone(x))]);
  ok(live.every(([, a]) => a.names.length > 0) && live.every(([id, a]) => !a.warnings.some(w => w.kind === 'no-end')), `all ${live.length} built-in scenes load into the map and can end (${live.map(([id, a]) => id + ':' + a.warnings.length).join(' ')} warnings)`);
}

let vite;
let badScenes;
console.log('-- scenes with the wrong shape');
{
  const bad = badScenes = [
    ['a null step', {...clone(blank), nodes: {a: null}, start: 'a'}], ['a null answer', (() => { const s = clone(blank); s.nodes.hello.intents = [null]; return s; })()],
    ['answers as an object', (() => { const s = clone(blank); s.nodes.hello.intents = {a: 1}; return s; })()], ['a null goal', {...clone(blank), goals: [null]}],
    ['a string for match', (() => { const s = clone(blank); s.nodes.hello.intents[0].match = 'cold'; return s; })()], ['a string for vocabulary', {...clone(blank), vocabulary: 'a, b'}],
    ['nodes as a list', {...clone(blank), nodes: []}], ['goals as a string', {...clone(blank), goals: 'x'}], ['partner as a string', {...clone(blank), partner: 'Sam'}],
  ];
  ok(bad.every(([, s]) => shapeProblems(s).length > 0) && shapeProblems(blank).length === 0 && shapeProblems(null).length === 1, `the editor names ${bad.length} kinds of broken structure and accepts a good scene`);
  ok(bad.every(([, s]) => { try { analyseGraph(s); return true; } catch { return false; } }), 'the map never throws on any of them');
}

console.log('-- the editor component');
{
  // Vite compiles the JSX and the imports for us (no new dependency); the page is rendered to HTML on the server side.
  vite = await createServer({root: fileURLToPath(new URL('..', import.meta.url)), configFile: false, logLevel: 'silent', appType: 'custom', server: {middlewareMode: true, hmr: false, watch: null}, esbuild: {jsx: 'automatic'}, optimizeDeps: {noDiscovery: true}});
  const {default: SceneEditor} = await vite.ssrLoadModule('/client/src/SceneEditor.jsx');
  const h = React.createElement, render = (text, extra = {}) => html(h(SceneEditor, {text, onChange() {}, ...extra}));
  const page = render(JSON.stringify(blank));
  ok(/aria-label="Visual scene editor"/.test(page) && page.includes('value="New scene"') && /Step hello|aria-label="Step hello"/.test(page) && page.includes('aria-label="Step bye"') && /The server&#x27;s checks pass|The server's checks pass/.test(page) && page.includes('Try it'), 'a new scene shows its fields, its steps, a clean check and the Try it panel');
  ok(page.includes('Answers a learner can give') && page.includes('Leads to') && page.includes('Ticks goal'), 'each step lists its answers with the link and goal pickers');
  ok(page.includes('value="goal-1"') && page.includes('Make start') && page.includes('Start</span>'), 'goals are listed and the start step is marked');
  ok(/role="alert"/.test(render('{nope')) && render('{nope').includes('Fix it in the JSON view first') && /role="alert"/.test(render('[1]')) && render('[1]').includes('JSON object'), 'bad JSON or a non-object asks the user to fix the JSON view first');
  const broken = clone(blank); broken.start = 'missing'; broken.nodes.lost = {say: 'x', intents: [{id: 'a', label: 'a', match: ['a']}]};
  const bp = render(JSON.stringify(broken));
  ok(bp.includes('Fix before publishing') && bp.includes('Fix the problems above to try the scene') && !bp.includes('Start</button>'), 'server problems are listed and Try it waits until they are fixed');
  const orphan = clone(blank); orphan.nodes.lost = {say: 'Nobody comes here.', end: 'fail'};
  const op = render(JSON.stringify(orphan));
  ok(op.includes('Worth a look') && op.includes('cannot be reached from the start') && op.includes('se-node orphan'), 'unreachable steps are flagged on the map and the step card');
  let crashed = [];
  for (const [name, s] of badScenes) { try { const out = render(JSON.stringify(s)); if (!out.includes('cannot show this scene yet')) crashed.push(name + ' (no message)'); } catch (e) { crashed.push(name + ': ' + e.message); } }
  ok(crashed.length === 0, `a scene with the wrong structure shows a message instead of crashing the screen${crashed.length ? ' - ' + crashed.join('; ') : ''}`);
  const ro = render(JSON.stringify(blank), {disabled: true});
  const fields = ro.match(/<(input|select|textarea)\b[^>]*>/g) || [];
  ok(fields.length > 20 && fields.every(f => /disabled/.test(f)) && (page.match(/<(input|select|textarea)\b[^>]*>/g) || []).some(f => !/disabled/.test(f)), `a read-only role cannot edit: all ${fields.length} fields are disabled, and they are not when editing is allowed`);
  ok(!/dangerouslySetInnerHTML/.test(await readFile(new URL('../client/src/SceneEditor.jsx', import.meta.url), 'utf8')), 'the editor renders text only (no raw HTML)');
  const source = await readFile(new URL('../client/src/SceneEditor.jsx', import.meta.url), 'utf8');
  ok(/<TryIt key=\{JSON\.stringify\(scene\)\}/.test(source) && /catch \{ setState\(null\)/.test(source) && source.includes('Another step already has that name') && source.includes('Another goal already has that id'), 'Try it starts again when the scene changes and never throws; a taken step name or goal id says so');
  const xss = clone(blank); xss.title = '<img src=x onerror=alert(1)>';
  ok(!render(JSON.stringify(xss)).includes('<img src=x'), 'scene text is escaped');
}

console.log('-- wiring');
{
  const admin = await readFile(new URL('../client/src/AdminControl.jsx', import.meta.url), 'utf8');
  ok(admin.includes('SceneEditor.jsx') && /<SceneEditor text=\{text\} onChange=\{setText\}/.test(admin) && /aria-label="Situation JSON"/.test(admin) && /aria-pressed=\{mode === 'visual'\}/.test(admin) && /Validate & publish/.test(admin), 'the Situations screen has the Visual and JSON views and the same publish button');
}

await vite?.close();
if (failures) { console.error(`\nPack 16 tests FAILED (${failures}).`); process.exit(1); }
console.log('\nPack 16 tests passed.');
process.exit(0);