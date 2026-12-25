// Step 2.1: the new scene fields. With the switch off every scene plays as before; with it on, help, memory, silence and the map.
import {createDb} from '../server/db/index.js';
import * as repo from '../server/db/repo.js';
import {BUILTIN_SITUATIONS} from '../server/stage3/situations.js';
import {validateSituation, startSituation, roleplayTurn, summarise, situationCard, nodeHelp, fillSay} from '../server/stage3/roleplay.js';
import {cleanState} from '../server/stage3/router.js';
import {remember, memoryFor, listMemory, forget, recordPlay, setFeeling, sceneMap, feelingTrend, exportScenes, cleanPlays, playId, MEMORY_MAX} from '../server/stage3/sceneplus.js';
import {analyseGraph, renameNode, deleteNode, setNode, setIntent} from '../client/src/sceneEditorModel.js';
import {parseDraft} from '../server/stage3/aidraft.js';

let failures = 0;
const ok = (c, m) => { if (c) console.log('  PASS:', m); else { console.error('  FAIL:', m); failures++; } };
const clone = o => JSON.parse(JSON.stringify(o));
const cafe = BUILTIN_SITUATIONS.find(s => s.id === 'cafe-order');

console.log('-- the format');
ok(BUILTIN_SITUATIONS.length === 17 && BUILTIN_SITUATIONS.every(s => !validateSituation(s).length), '17 built-in scenes are valid');
const s = clone(cafe);
Object.assign(s, {id: 'plus-cafe', opening: 'Hi! Can I order, please?', takeaway: 'Can I have it to go?', pack: 'waiter'}); s.partner.accent = 'en-GB';
Object.assign(s.nodes.hello, {say: 'Hello! {memory.drink|What can I get you?}', hintAr: 'اطلب مشروب', sayAr: 'ممكن قهوة لو سمحت؟', whisper: 'Can I', traps: ['agree'], silence: 'recommend'});
s.nodes.hello.intents[0].remember = {key: 'drink', value: 'The usual coffee?'};
ok(!validateSituation(s).length, 'a scene with every new field is valid');
const bad = f => { const x = clone(s); f(x); return validateSituation(x).length > 0; };
ok(bad(x => { x.partner.accent = 'fr-FR'; }) && bad(x => { x.nodes.hello.silence = 'nowhere'; }) && bad(x => { x.nodes.hello.intents[0].remember = {key: 'Bad Key', value: 'x'}; }) && bad(x => { x.pack = 'No Spaces'; }) && bad(x => { x.opening = 'x'.repeat(201); }) && bad(x => { x.nodes.hello.traps = 'agree'; }), 'a wrong accent, silence step, memory key, pack, opening or trap is refused');
ok(situationCard(s).opening && !('opening' in situationCard(cafe)), 'the gallery card carries the opening line only when there is one');

console.log('-- playing');
ok(startSituation(s).transcript[0].text === 'Hello! What can I get you?' && startSituation(s, {drink: 'The usual coffee?'}).transcript[0].text === 'Hello! The usual coffee?', 'the partner uses what they remember, or the fallback');
ok(fillSay('{memory.constructor|safe}', {}) === 'safe', 'an odd memory name falls back');
const off = roleplayTurn(cafe, startSituation(cafe), 'A coffee, please');
ok(!('mem' in off) && !('quiet' in off) && !('helped' in off), 'with the switch off a turn has no new field');
const on = {plus: true}, first = roleplayTurn(s, startSituation(s), 'A coffee, please', on);
ok(first.remembered?.key === 'drink' && first.mem.drink === 'The usual coffee?' && first.node === 'size', 'an answer can be remembered');
const q1 = roleplayTurn(s, startSituation(s), '', {...on, silent: true}), q2 = roleplayTurn(s, q1, '', {...on, silent: true});
ok(q1.node === 'hello' && q1.helped === true && q2.node === 'recommend' && q2.reply === s.nodes.recommend.say, 'silent twice: the partner moves the scene on');
ok(nodeHelp(s.nodes.hello).en === 'Can I have a coffee, please?' && nodeHelp(cafe.nodes.hello) === null, 'the help is the Arabic line and the English sentence');
const forged = cleanState({...first, mem: {drink: '<b>x</b>', other: 'y'}, helped: 'yes', play: 'x'}, s, true);
ok(!forged.mem.drink && !forged.mem.other && forged.helped === false && !forged.play, 'the browser cannot put its own words in the memory');
ok(!('mem' in cleanState(first, s)), 'with the switch off the state keeps its old shape');

console.log('-- the editor and the AI draft');
ok(analyseGraph(s).reachable.has('recommend') && renameNode(s, 'recommend', 'advice').nodes.hello.silence === 'advice' && !('silence' in deleteNode(s, 'recommend').nodes.hello), 'the silence link follows a renamed or deleted step');
ok(setNode(cafe, 'hello', {hintAr: 'مرحبا'}).nodes.hello.hintAr === 'مرحبا' && !('hintAr' in setNode(s, 'hello', {hintAr: ''}).nodes.hello) && !('remember' in setIntent(s, 'hello', 0, {remember: ''}).nodes.hello.intents[0]), 'the editor sets and clears the new fields');
const d = parseDraft(JSON.stringify({...s, secret: 1})).situation; ok(d.opening === s.opening && d.nodes.hello.hintAr === 'اطلب مشروب' && !d.secret, 'an AI draft keeps the Arabic hint and the opening');

console.log('-- stored facts');
const db = await createDb({databaseUrl: '', dataDir: 'memory://'});
for (const id of ['a', 'b']) await db.tx(q => repo.users.create(q, {id, email: id + '@example.com', name: 'T ' + id, password: 'x'}));
await remember(db, 'a', 'Lina', {key: 'drink', value: 'tea'}); await remember(db, 'a', 'Lina', {key: 'drink', value: 'coffee'});
ok((await memoryFor(db, 'a', 'Lina')).drink === 'coffee' && !(await memoryFor(db, 'b', 'Lina')).drink, 'one value for each thing, only for that learner');
for (let i = 0; i < 25; i++) await remember(db, 'a', 'P' + i, {key: 'k', value: 'v' + i});
const mem = await listMemory(db, 'a'); ok(mem.length === MEMORY_MAX && mem.some(m => m.partner === 'P24') && !mem.some(m => m.partner === 'Lina'), 'at most 20: the oldest goes first');
await forget(db, 'a', {partner: 'P24', key: 'k'}); ok((await listMemory(db, 'a')).length === 19, 'one line can be removed'); await forget(db, 'a'); ok(!(await listMemory(db, 'a')).length, 'and all of them');
const play = async (id, score, helped, feeling, status = 'success') => { const p = playId(); await recordPlay(db, 'a', {play: p, situationId: id, summary: {status, score, stars: 2}, helped}); await db.query("UPDATE scene_plays SET created_at = created_at + ($2 || ' seconds')::interval WHERE id = $1", [p, String(++n)]); if (feeling) await setFeeling(db, 'a', p, feeling); return p; };
let n = 0;
const p1 = await play('cafe-order', 50, true, 2); await recordPlay(db, 'a', {play: p1, situationId: 'cafe-order', summary: {status: 'success', score: 99, stars: 3}, helped: false});
await play('directions', 55, true, 2, 'failed'); let map = await sceneMap(db, 'a', BUILTIN_SITUATIONS);
ok(map.withHelp === 1 && map.alone === 0 && map.total === 17, 'help counts as "with help", a failed scene as "not yet", and a repeated finish changes nothing');
await play('cafe-order', 80, false, 2); await play('cafe-order', 85, true, 2); map = await sceneMap(db, 'a', BUILTIN_SITUATIONS);
ok(map.alone === 1 && map.scenes.find(x => x.id === 'cafe-order').state === 'alone' && map.trend === 'score_first', 'the best result stays, and the score went up before the feeling');
ok(feelingTrend([{score: 90, feeling: 3}, {score: 90, feeling: 3}]) === null && feelingTrend([{score: 90, feeling: 3}, {score: 90, feeling: 3}, {score: 50, feeling: 1}, {score: 50, feeling: 1}]) === 'both_up', 'no sentence from too few scenes');
ok(!(await setFeeling(db, 'b', p1, 3)) && await cleanPlays(db, 'a') === 1, 'another learner cannot answer for this one');
ok((await exportScenes(db, 'a')).results.length === 4, 'the export has the results');
await db.query("DELETE FROM users WHERE id = 'a'"); ok(!(await db.query('SELECT 1 FROM scene_plays')).rows.length, 'everything goes with the account');
const {readFileSync} = await import('node:fs'); await db.exec?.(readFileSync(new URL('../server/db/migrations-down/032_scene_plus.sql', import.meta.url), 'utf8'));
await db.close?.();
console.log(failures ? `\n${failures} failed` : '\nScene plus: all passed'); process.exit(failures ? 1 : 0);
