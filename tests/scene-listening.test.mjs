// Step 0.4: the partner really listens. Off-topic replies are not accepted, quoted hints are, "I don't want X" does not
// order X, and a learner who types random sentences never finishes a scene with success.
import {BUILTIN_SITUATIONS} from '../server/stage3/situations.js';
import {intentScore, roleplayTurn, startSituation, DEFAULT_ROLEPLAY_CONFIG} from '../server/stage3/roleplay.js';
import {normalise} from '../server/stage3/pronounce.js';
import {simulationTurn} from '../server/engine.js';

let failures = 0;
const ok = (c, m) => { if (c) console.log('  PASS:', m); else { console.error('  FAIL:', m); failures++; } };
const OFF = ['The weather is nice today', 'My brother plays football on Friday', 'Bananas are yellow and sweet', 'I watched a film about space last night', 'The cat is sleeping under the chair',
  'She bought a red bicycle in Cairo', 'We went swimming with our cousins', 'Mathematics was hard at university', 'The moon looks beautiful tonight', 'My phone battery is empty'];
const T = DEFAULT_ROLEPLAY_CONFIG.matchThreshold;
const accepts = (node, text) => (node.intents || []).some(it => intentScore(normalise(text), it) >= T);
const nodes = BUILTIN_SITUATIONS.flatMap(s => Object.entries(s.nodes).filter(([, n]) => !n.end).map(([id, n]) => ({s, id, n})));

const pct = [];
for (const s of BUILTIN_SITUATIONS) {
  const own = nodes.filter(x => x.s === s), hits = own.flatMap(x => OFF.filter(o => accepts(x.n, o)).map(o => `${x.id}: ${o}`));
  pct.push(hits.length); const share = hits.length / (own.length * OFF.length);
  if (share > 0.05) ok(false, `${s.id}: ${Math.round(share * 100)}% off-topic replies accepted (${hits.join(' | ')})`);
}
const all = pct.reduce((a, b) => a + b, 0), total = nodes.length * OFF.length;
ok(all / total <= 0.05, `off-topic replies accepted: ${all} of ${total} (${(100 * all / total).toFixed(1)}%), limit 5% in every scene`);

const quoted = nodes.flatMap(x => [...(x.n.hint || '').matchAll(/"([^"]+)"/g)].map(m => ({...x, text: m[1]})));
const deaf = quoted.filter(x => !accepts(x.n, x.text));
ok(!deaf.length, `quoted hint sentences accepted by their own node: ${quoted.length - deaf.length} of ${quoted.length} ${deaf.map(x => `${x.s.id}/${x.id}: ${x.text}`).join(' | ')}`);

// "I don't want X" / "not X": every intent of a scene whose first match is one plain noun.
const nouns = nodes.flatMap(x => x.n.intents.filter(i => /^[a-z]{4,}$/.test(i.match[0]) && i.id !== 'no').map(i => ({...x, i, w: i.match[0]})));
const neg = nouns.slice(0, 20).map(x => ({...x, text: `I don't want ${x.w}`})), wrong = neg.filter(x => intentScore(normalise(x.text), x.i) >= T);
ok(neg.length === 20 && !wrong.length, `negative sentences taken as an order: ${wrong.length} of ${neg.length} ${wrong.map(x => x.s.id + ': ' + x.text)}`);

let seed = 7; const rnd = n => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor(seed / 65536) % n; };
let wins = 0, games = 0;
for (const s of BUILTIN_SITUATIONS) for (let g = 0; g < 200; g++) {
  let st = startSituation(s); games++;
  while (st.status === 'ongoing') st = roleplayTurn(s, st, OFF[rnd(OFF.length)]);
  if (st.status === 'success') wins++;
}
ok(wins === 0, `random games won: ${wins} of ${games}`);

const cafe = BUILTIN_SITUATIONS.find(s => s.id === 'cafe-order'), miss = t => roleplayTurn(cafe, startSituation(cafe), t);
ok(miss('I will have a capuccino please').matched?.id === 'coffee', 'a slightly misheard long word is still understood');
ok(miss('me want coffee').matched?.id === 'coffee', 'grammar mistakes are fine when the meaning is clear');
ok(!miss('The weather is nice today').reply.includes(cafe.nodes.hello.say), 'the partner reacts and does not repeat the whole line');
ok(['strict', 'normal', 'relaxed'].every(k => roleplayTurn(cafe, startSituation(cafe), 'a coffee please', {strictness: k}).matched), 'strictness still works');

const scene = {id: 'airport', opening: 'Hi', event: 'E', hint: 'Try: "One bag, please."', goal: 'Get your boarding pass and find your gate.', words: ['luggage', 'gate']};
const turn = (text, said = 1) => simulationTurn(scene, Array.from({length: said}, () => ({role: 'user', text: 'x'})), text);
ok(/full sentence/.test(turn('banana banana').reply) && /full sentence/.test(turn('bananas are yellow and sweet').reply), 'guided scenes: "banana banana" and a sentence with no word of the scene are asked again');
ok(turn('I have two bags of luggage').reply.includes('How many bags'), 'guided scenes: a real answer moves on');

console.log(failures ? `\n${failures} scene-listening test(s) failed.` : '\nScene-listening tests passed.');
process.exit(failures ? 1 : 0);
