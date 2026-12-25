// FE-12 learner home: sessions finished today, one Continue card, every skill estimate. True numbers only.
import {readFile} from 'node:fs/promises';
import {continueTarget, sessionsToday, showSkillEstimates, skillStates, focusSkill, validDate} from '../client/src/home.js';
import {readClient} from './i18n-source.mjs';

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
const mixed = [{id: 'gone-scene', title: 'Removed', date: at(30, 12)}, {title: 'No id'}, null, {id: 'airport', title: 'At the airport', date: at(30, 8)}, {id: 'writing', title: 'Older', date: at(29, 8)}];
const c3 = continueTarget(mixed, scenarios);
ok(c3?.route === 'world' && c3.scenario?.id === 'airport' && c3.title === 'At the airport', 'Continue skips the newest rows that do not resolve (unknown id, no id, null) and opens the newest that does');
const c4 = continueTarget([{id: 'coach', title: 'AI conversation', date: 'garbage'}], scenarios);
ok(c4?.route === 'coach' && c4.date === null && validDate('garbage') === null && validDate('') === null && validDate(undefined) === null && validDate(at(30, 9)) instanceof Date, 'an unreadable date becomes null (no "Invalid Date" on screen)');
ok(showSkillEstimates({assessmentDone: true}) === true && showSkillEstimates({assessmentDone: false}) === false && showSkillEstimates(undefined) === false, 'skill bars only after the placement');

// Step 0.5: a skill without evidence has no number, one to three pieces are a first estimate, four show the number.
const fresh = {assessmentDone: true, skills: {Speaking: 45, Listening: 35, Reading: 90, Writing: 42, Grammar: 90, Vocabulary: 63, Pronunciation: 42, Fluency: 42}, evidence: {}};
const st = Object.fromEntries(skillStates(fresh).map(x => [x.name, x]));
ok(['Speaking', 'Writing', 'Pronunciation', 'Fluency'].every(k => st[k].state === 'none' && st[k].value === null) && ['Grammar', 'Vocabulary', 'Reading', 'Listening'].every(k => st[k].state === 'first'), 'after the six questions: 4 skills not measured, 4 first estimates');
ok(skillStates({...fresh, skillEvidence: {Writing: {evidence: 4, value: 71}}}).find(x => x.name === 'Writing').state === 'measured', 'four pieces of evidence from the server show the number');
ok(focusSkill(fresh) === 'Listening' && focusSkill({}) === null && focusSkill(undefined) === null, 'advice uses measured skills only; with none there is no advice');
ok(skillStates(undefined).length === 8 && skillStates(undefined).every(x => x.state === 'none'), 'no profile: 8 skills, none measured');

const main = await readClient('main.jsx');
const dash = main.slice(main.indexOf('function Dashboard('), main.indexOf('function ', main.indexOf('function Dashboard(') + 20));
ok(/<SkillList p=/.test(dash) && !/\.slice\(0,6\)/.test(dash), 'the home skill snapshot uses every skill');
ok(/sessionsToday\(p\.sessions\)/.test(dash) && /Finished today \(your local time\)/.test(dash) && /your daily plan \(not measured time\)/.test(dash), 'the daily card shows sessions finished today (labelled local time) and labels the minutes as a plan');
ok((dash.match(/continue-card/g) || []).length === 1 && /OPEN YOUR LAST ACTIVITY/.test(dash) && !/CONTINUE WHERE YOU LEFT OFF/.test(dash) && /cont&&/.test(dash), 'exactly one card, "OPEN YOUR LAST ACTIVITY", shown only when something resolves');
ok(/cont\.date&&<p>Last practised \{cont\.date\.toLocaleDateString/.test(dash) && !/new Date\(cont\.date\)/.test(dash), 'the card prints a date only when it is a valid Date');
ok(/showSkillEstimates\(p\)\?/.test(dash) && /Take the placement to see your skill estimates\./.test(dash), 'before the placement the skill panel shows "Take the placement..." and no bars');
ok(!/today-done/.test(main), 'no unused class left on the daily card');
ok(!/minutes today|min today|practised for/i.test(dash), 'no claim of measured practice minutes');

if (failures) { console.error(`\nHome tests FAILED (${failures}).`); process.exit(1); }
console.log('\nHome tests passed.');
