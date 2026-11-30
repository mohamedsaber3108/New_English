// FE-12 learner home: sessions finished today, one Continue card, every skill estimate. True numbers only.
import {readFile} from 'node:fs/promises';
import {continueTarget, sessionsToday, skillLevels} from '../client/src/home.js';

let failures = 0;
const ok = (c, m) => { if (c) console.log('  PASS:', m); else { console.error('  FAIL:', m); failures++; } };

const now = new Date(2026, 10, 30, 15, 0, 0);
const at = (d, h) => new Date(2026, 10, d, h, 0, 0).toISOString();
const sessions = [
  {id: 'writing', title: 'Writing practice', date: at(30, 9)},
  {id: 'airport', title: 'At the airport', date: at(30, 1)},
  {id: 'coach', title: 'AI conversation', date: at(29, 23)},
  {id: 'story', title: 'Story', date: 'not a date'},
];
ok(sessionsToday(sessions, now) === 2, 'sessionsToday counts only sessions on the same local day (2 of 4)');
ok(sessionsToday([], now) === 0 && sessionsToday(undefined, now) === 0 && sessionsToday([null, {}], now) === 0, 'no sessions, a missing list or bad rows count 0');

const scenarios = [{id: 'airport', title: 'At the airport'}, {id: 'hotel', title: 'Hotel check-in'}];
const c1 = continueTarget(sessions, scenarios);
ok(c1?.route === 'writing' && c1.title === 'Writing practice' && !c1.scenario, 'Continue goes to the most recent activity (writing)');
const c2 = continueTarget([{id: 'hotel', title: 'Hotel check-in', date: at(30, 8)}], scenarios);
ok(c2?.route === 'world' && c2.scenario?.id === 'hotel', 'a scene session continues in the world with that scene');
ok(['coach', 'pronunciation', 'story'].every(id => continueTarget([{id, title: id}], scenarios)?.route === id), 'coach, pronunciation and story continue on their own pages');
ok(continueTarget([], scenarios) === null && continueTarget(undefined, scenarios) === null && continueTarget([{id: 'gone-scene'}], scenarios) === null, 'nothing to continue (or an unknown id): no card');

const levels = skillLevels({Speaking: 46, Listening: 55, Reading: 61, Writing: 40, Grammar: 48, Vocabulary: 52, Pronunciation: 43, Fluency: 42});
ok(levels.length === 8 && levels[0].name === 'Speaking' && levels[0].value === 46, 'every skill is listed (8, not the first 6), with its own estimate');
ok(JSON.stringify(skillLevels({A: 120, B: -4, C: 33.6, D: 'x'})) === JSON.stringify([{name: 'A', value: 100}, {name: 'B', value: 0}, {name: 'C', value: 34}]), 'values are kept in 0-100 and non-numbers are dropped');
ok(skillLevels(undefined).length === 0, 'no skills: empty list');

const main = await readFile(new URL('../client/src/main.jsx', import.meta.url), 'utf8');
const dash = main.slice(main.indexOf('function Dashboard('), main.indexOf('function ', main.indexOf('function Dashboard(') + 20));
ok(/skillLevels\(p\.skills\)/.test(dash) && !/\.slice\(0,6\)/.test(dash), 'the home skill snapshot uses every skill');
ok(/sessionsToday\(p\.sessions\)/.test(dash) && /Finished today/.test(dash) && /your daily plan \(not measured time\)/.test(dash), 'the daily card shows sessions finished today and labels the minutes as a plan');
ok((dash.match(/continue-card/g) || []).length === 1 && /CONTINUE WHERE YOU LEFT OFF/.test(dash) && /cont&&/.test(dash), 'exactly one Continue card, shown only when there is something to continue');
ok(!/minutes today|min today|practised for/i.test(dash), 'no claim of measured practice minutes');

if (failures) { console.error(`\nHome tests FAILED (${failures}).`); process.exit(1); }
console.log('\nHome tests passed.');
