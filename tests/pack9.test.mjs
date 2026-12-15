// Pack 9: adaptive hints in scenes (upgrade 11) and hiding achievements from the Control Center (upgrade 16).
import {startSituation, roleplayTurn} from '../server/stage3/roleplay.js';
import {BUILTIN_SITUATIONS} from '../server/stage3/situations.js';
import {achievements, ACHIEVEMENTS} from '../server/stage3/gamify.js';
import {cleanState} from '../server/stage3/router.js';
import {validateControl, mergeControl} from '../server/stage3/control.js';

let failures = 0;
const ok = (c, m) => { if (c) console.log('  PASS:', m); else { console.error('  FAIL:', m); failures++; } };

console.log('-- adaptive hints');
const cafe = BUILTIN_SITUATIONS.find(s => s.id === 'cafe-order');
const firstGood = cafe.nodes[cafe.start].intents[0].match[0];
let st = startSituation(cafe);
ok(st.struggles === 0, 'a new scene starts with no struggles');
for (let i = 0; i < 3; i++) st = roleplayTurn(cafe, st, 'purple elephant dances quietly', {});
ok(st.struggles === 3 && st.misses === 3, 'three misses are counted (struggles keep counting across steps)');
const after = roleplayTurn(cafe, st, firstGood + ' please', {});
const nextNode = cafe.nodes[after.node];
ok(after.matched && nextNode.hint && after.hint === nextNode.hint, 'after 3 misses, the next step shows its hint at once');
// Across steps: one miss, a match (misses resets), two more misses, then a match: still 3 struggles, so the hint shows.
let cross = roleplayTurn(cafe, startSituation(cafe), 'purple elephant dances quietly', {});
cross = roleplayTurn(cafe, cross, firstGood + ' please', {});
ok(cross.misses === 0 && cross.struggles === 1, 'a match resets the step misses but not the scene struggles');
const step2 = cafe.nodes[cross.node], good2 = (step2.intents || [])[0]?.match?.[0];
cross = roleplayTurn(cafe, cross, 'purple elephant dances quietly', {});
cross = roleplayTurn(cafe, cross, 'purple elephant dances quietly', {});
const done2 = good2 ? roleplayTurn(cafe, cross, good2, {}) : null;
const node3 = done2 && cafe.nodes[done2.node];
ok(done2?.matched && node3.hint && done2.hint === node3.hint, 'struggles spread over steps still bring the next hint forward');
const calm = roleplayTurn(cafe, startSituation(cafe), firstGood + ' please', {});
ok(calm.matched && calm.hint === null, 'a learner who is not struggling gets no hint before trying');
const off = roleplayTurn(cafe, st, firstGood + ' please', {adaptiveHints: false});
ok(off.hint === null, 'the team can switch adaptive hints off');
ok(cleanState({...st, struggles: 500}, cafe).struggles === 99 && cleanState({...st, struggles: 'x'}, cafe).struggles === 0, 'the browser cannot send a bad struggles count');

console.log('-- hidden achievements');
const all = achievements({sessions: 5, streak: 40}, {});
const some = achievements({sessions: 5, streak: 40}, {hiddenAchievements: ['streak-30', 'no-such-id']});
ok(all.length === ACHIEVEMENTS.length && some.length === ACHIEVEMENTS.length - 1 && !some.some(a => a.id === 'streak-30'), 'a hidden achievement is not shown; unknown ids do nothing');
const ctl = mergeControl(null);
const v = validateControl(ctl, {gamification: {hiddenAchievements: ['streak-30', 'streak-30']}, situations: {adaptiveHints: false}});
ok(v.gamification.hiddenAchievements.join() === 'streak-30' && v.situations.adaptiveHints === false, 'the Control Center accepts both settings (repeats removed)');
const stored = mergeControl({version: 3, engines: {gamification: {dailyGoalXp: 60}, situations: {maxTurns: 10}}});
ok(stored.engines.situations.adaptiveHints === true && Array.isArray(stored.engines.gamification.hiddenAchievements) && stored.engines.gamification.hiddenAchievements.length === 0, 'settings saved before this change get the defaults (hints on, nothing hidden)');
let threw = false; try { validateControl(ctl, {gamification: {hiddenAchievements: [{}]}}); } catch { threw = true; }
ok(threw, 'a hidden list must be short names');

if (failures) { console.error(`\nPack 9 tests FAILED (${failures}).`); process.exit(1); }
console.log('\nPack 9 tests passed.');
