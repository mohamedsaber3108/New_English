// Steps 2.4 to 2.8: the pure rules (what to change, comparing two tries, sample bands, sound rounds, reasons, the short report,
// the first month).
import {suggestion, compare, taskKey, countWords} from '../client/src/retry/again.js';
import {sampleBand, SAMPLES} from '../server/placement.js';
import {soundRound, SOUND_PAIRS} from '../server/stage3/soundlib.js';
import {because} from '../server/nextactivity.js';
import {shortReport} from '../server/sessionreport.js';
import {promises, stepDone} from '../server/stage3/firstmonth.js';
import {BUILTIN_SITUATIONS as SITUATIONS} from '../server/stage3/situations.js';
let failures = 0; const ok = (c, m) => { console.log(`${c ? 'ok  ' : 'FAIL'}: ${m}`); if (!c) failures++; };

ok(suggestion({missing: ['Pay'], note: {right: 'x'}, unused: ['w']}).kind === 'goal' && suggestion({note: {right: 'x'}, unused: ['w']}).kind === 'mistake' && suggestion({unused: ['w']}).value === 'w' && suggestion({}) === null, 'one suggestion: a goal, then a mistake, then a word');
ok(compare({score: 60, goals: 2}, {score: 80, goals: 3}).result === 'better' && compare({score: 60}, {score: 60}).result === 'same' && compare({score: 80}, {score: 60}).result === 'worse', 'better, the same, not better');
ok(compare({score: 70, hints: 3}, {score: 70, hints: 1}).best === 'hints' && compare({score: 70}, {score: 70, words: 9}).rows.length === 1, 'fewer hints is better; a number measured once is not compared');
ok(/^writing:[a-z0-9-]{1,60}$/.test(taskKey('writing', 'Write three sentences about a trip you would like to take, please, now.')) && countWords("I don't know.") === 3, 'task names and word counts');
const long = 'I live in a small flat near the river with my brother and we have two rooms, a kitchen and a balcony where I drink tea every evening after work because it is quiet and the air is cool there';
ok(sampleBand({kind: 'speak', text: 'hi', seconds: 5}) === null && sampleBand({kind: 'write', text: 'I am a new student.'}).band === 'starting' && sampleBand({kind: 'write', text: long}).band === 'comfortable' && sampleBand({kind: 'write', text: long, mistakes: 3}).band === 'building', 'sample bands');
ok(!/[ABC][12]/.test(JSON.stringify(sampleBand({kind: 'speak', text: long, seconds: 25}))) && SAMPLES.speak.length === 3 && SAMPLES.write.length === 2, 'a sample never names a CEFR level');
const round = soundRound(['th-t', 'p-b']);
ok(round.length === 10 && round.slice(0, 2).map(x => x.sound).join() === 'th-s,p-b' && round.every(x => x.pair.includes(x.answer) && SOUND_PAIRS[x.sound]) && new Set(round.map(x => x.sound + x.pair[0])).size === 10, 'ten sound questions, weakest first, no repeats');
const next = {kind: 'review', reason: {why: 'due-reviews', due: 1}};
ok(because(next, {right: 'for two years', times: 2}) === 'Because you missed "for two years" twice.' && because(next) === 'Because 1 word is ready to come back today.', 'the reason in one line');
const report = {skills: [{score: 55}], newWords: [], repeatedErrors: [], pronunciationTargets: [], session: {kind: 'simulation', title: 'x'}};
const s = shortReport({report, back: {count: 2, when: 'tomorrow'}});
ok(s.well && s.fix.go === 'situations' && s.back.text === '2 words come back tomorrow.' && shortReport({report: {...report, skills: [{score: 95}]}}).fix === null, 'three lines, and nothing to fix after a strong session');
const ids = new Set(SITUATIONS.map(x => x.id));
for (const level of ['A1', 'A2', 'B1', 'B2', 'C1']) for (const goal of ['Travel & everyday life', 'Career & interviews', 'Study & university', 'Personal growth']) { const w = promises({level, goal}); if (w.length !== 4 || !w.every(x => x.titleAr && x.steps.every(y => y.kind !== 'scene' || ids.has(y.id)))) ok(false, `first month ${level} ${goal}`); }
ok(promises({level: 'B1', goal: 'Travel & everyday life'})[1].steps[0].id === 'airport-checkin' && promises({level: 'B1', goal: 'Career & interviews'})[1].steps[0].id === 'job-interview' && promises({level: 'B2', goal: 'Study & university'})[2].steps[0].id === 'team-meeting', 'the goal moves the middle weeks');
const twice = {kind: 'scene', id: 'j', twice: true};
ok(!stepDone(twice, [{id: 'j', score: 60}], 0) && !stepDone(twice, [{id: 'j', score: 60}, {id: 'j', score: 50}], 0) && stepDone(twice, [{id: 'j', score: 60}, {id: 'j', score: 60}], 0) && !stepDone({kind: 'about-me', n: 2}, [], 1), 'the second try scores the same or better; two recordings on two days');
if (failures) { console.error(`\nAgain tests FAILED (${failures}).`); process.exit(1); } console.log('\nAgain tests passed.');
