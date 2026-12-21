// Pack 17 (D16): achievements the team can edit (title and target). With no edits every learner sees exactly what they
// saw before; edits change the title, the number in the text and when the achievement unlocks.
import {readFile} from 'node:fs/promises';
import {ACHIEVEMENTS, ACHIEVEMENT_CATALOG, achievements, cleanAchievementEdits, newlyUnlocked} from '../server/stage3/gamify.js';
import {validateControl, mergeControl, defaultControl, diffControl, ENGINE_CATALOG} from '../server/stage3/control.js';
import {readClient} from './i18n-source.mjs';

let failures = 0;
const ok = (c, m) => { if (c) console.log('  PASS:', m); else { console.error('  FAIL:', m); failures++; } };
const throws = fn => { try { fn(); return null; } catch (e) { return e; } };

console.log('-- the built-in achievements are unchanged');
const WAS = {
  'first-step': ['First step', 'Finish your first activity.'], 'streak-3': ['Warming up', 'Keep a 3-day streak.'], 'streak-7': ['One full week', 'Keep a 7-day streak.'],
  'streak-30': ['Unstoppable', 'Keep a 30-day streak.'], 'xp-500': ['Five hundred', 'Earn 500 XP.'], 'xp-2500': ['Powerhouse', 'Earn 2,500 XP.'],
  'talker': ['Conversation starter', 'Complete 3 situations.'], 'role-master': ['Role-play master', 'Get 3 stars in 5 situations.'], 'clear-voice': ['Clear voice', 'Score 90+ in pronunciation.'],
  'mic-regular': ['Mic regular', 'Make 25 pronunciation attempts.'], 'word-keeper': ['Word keeper', 'Review 50 words.'], 'challenger': ['Daily challenger', 'Finish 5 daily challenges.'],
};
const base = achievements({});
ok(base.length === 12 && base.every(a => WAS[a.id] && a.title === WAS[a.id][0] && a.desc === WAS[a.id][1]), 'with no edits all 12 titles and texts are word for word what learners saw before');
ok(new Set(ACHIEVEMENTS.map(a => a.id)).size === ACHIEVEMENTS.length && ACHIEVEMENTS.every(a => a.fixed ? !/\{n\}/.test(a.desc) : /\{n\}/.test(a.desc) && a.min <= a.target && a.target <= a.max && Number.isInteger(a.target)), 'every achievement has a stat and a target; the ones with a number in the text have a range around it');
const stats = {xp: 600, streak: 3, sessions: 1, situationsDone: 3, situationStars3: 5, pronunciationBest: 90, pronunciationAttempts: 25, reviewsDone: 50, challengesDone: 5};
ok(achievements(stats).filter(a => a.unlocked).map(a => a.id).join() === 'first-step,streak-3,xp-500,talker,role-master,clear-voice,mic-regular,word-keeper,challenger' && achievements({}).every(a => !a.unlocked), 'unlocking is unchanged at exactly the old thresholds');
ok(ACHIEVEMENT_CATALOG.length === 12 && ACHIEVEMENT_CATALOG.every(a => !('test' in a)) && ACHIEVEMENT_CATALOG.find(a => a.id === 'first-step').fixed === true, 'the catalog for the admin screen carries ids, limits and no code');

console.log('-- edits change title, number and unlocking');
const cfg = {achievementEdits: {'streak-3': {title: 'Lift off', target: 5}, 'xp-500': {target: 1500}}};
const e = achievements({streak: 4, xp: 600}, cfg), byId = Object.fromEntries(e.map(a => [a.id, a]));
ok(byId['streak-3'].title === 'Lift off' && byId['streak-3'].desc === 'Keep a 5-day streak.' && byId['streak-3'].target === 5 && byId['streak-3'].unlocked === false, 'a higher target changes the text and keeps the achievement locked until it is reached');
ok(byId['xp-500'].desc === 'Earn 1,500 XP.' && byId['xp-500'].unlocked === false && byId['xp-500'].title === 'Five hundred', 'a target changes the text with a thousands separator, and the title stays unless edited');
ok(achievements({streak: 4}, {achievementEdits: {'streak-3': {target: 2}}}).find(a => a.id === 'streak-3').unlocked === true, 'a lower target unlocks it for learners who already reached it');
ok(achievements({streak: 9}, {hiddenAchievements: ['streak-3'], achievementEdits: {'streak-3': {title: 'x1'}, 'streak-7': {title: 'Seven'}}}).map(a => a.id).includes('streak-3') === false && achievements({}, {achievementEdits: {'streak-7': {title: 'Seven'}}}).find(a => a.id === 'streak-7').title === 'Seven', 'hiding and editing work together');
ok(JSON.stringify(achievements({}, {achievementEdits: {}})) === JSON.stringify(base), 'empty edits change nothing');
const before = {streak: 2}, after = {streak: 4};
ok(newlyUnlocked(before, after, cfg).length === 0 && newlyUnlocked(before, after, {}).map(a => a.id).join() === 'streak-3', 'the unlock celebration follows the edited target');
const bad = achievements({sessions: 1}, {achievementEdits: {'streak-3': {target: 0}, nonsense: 5}});
ok(bad.length === 12 && bad.find(a => a.id === 'streak-3').target === 3, 'a stored edit that is no longer valid is ignored, never trusted');
ok(achievements({sessions: 1}, {achievementEdits: 'x'}).length === 12 && achievements({sessions: 1}, {achievementEdits: null}).length === 12, 'odd stored values cannot break the page');

console.log('-- checks on what the team enters');
ok(JSON.stringify(cleanAchievementEdits({'xp-500': {title: 'Five hundred', target: 500}, 'streak-7': {target: 10}})) === '{"streak-7":{"target":10}}', 'values equal to the built-in ones are dropped');
ok(cleanAchievementEdits({'streak-3': {title: ' <b>Lift</b>   off '}})['streak-3'].title === 'Lift off', 'a title loses markup and extra spaces');
const bads = [[{x: {}}, /not an achievement/], [JSON.parse('{"__proto__":{"title":"zz"}}'), /not an achievement/], [{'first-step': {target: 2}}, /no number/], [{'streak-3': {target: 1}}, /from 2 to 365/], [{'streak-3': {target: 2.5}}, /whole number/], [{'streak-3': {target: 'abc'}}, /must be a number/], [{'streak-3': {target: true}}, /must be a number/], [{'streak-3': {target: [5]}}, /must be a number/], [{'streak-3': {target: '0x10'}}, /must be a number/], [{'streak-3': {title: null}}, /must be text/], [{'streak-3': {title: {}}}, /must be text/], [{'streak-3': {title: 'x'}}, /2 to 40/], [{'streak-3': {title: 'y'.repeat(41)}}, /2 to 40/], [{'clear-voice': {target: 101}}, /50 to 100/], [[1], /object/], [{'streak-3': 5}, /must be/]];
ok(bads.every(([v, re]) => { const err = throws(() => cleanAchievementEdits(v)); return err && re.test(err.message); }), `${bads.length} kinds of bad input are refused with a clear message`);
ok(Object.keys(cleanAchievementEdits(null)).length === 0 && Object.keys(cleanAchievementEdits(undefined)).length === 0, 'nothing entered means no edits');

console.log('-- Control Center settings');
const ctl = mergeControl(null);
ok(Object.hasOwn(ctl.engines.gamification, 'achievementEdits') && Object.keys(ctl.engines.gamification.achievementEdits).length === 0, 'the setting exists and starts empty');
const saved = validateControl(ctl, {gamification: {achievementEdits: {'streak-30': {target: 60, title: 'Two months'}}}});
ok(saved.gamification.achievementEdits['streak-30'].target === 60 && saved.gamification.hiddenAchievements.length === 0, 'the Control Center accepts and normalises the edits');
ok(throws(() => validateControl(ctl, {gamification: {achievementEdits: {'streak-30': {target: 1}}}}))?.status === 400, 'a bad edit is a 400, not a silent save');
const merged = mergeControl({engines: {gamification: {achievementEdits: {'streak-30': {target: 0}}}}});
ok(Object.keys(merged.engines.gamification.achievementEdits).length === 0, 'a stored edit that became invalid falls back to the defaults');
const d1 = defaultControl(), d2 = defaultControl();
d1.engines.gamification.achievementEdits['streak-3'] = {target: 9}; d1.engines.gamification.hiddenAchievements.push('x');
ok(Object.keys(d2.engines.gamification.achievementEdits).length === 0 && d2.engines.gamification.hiddenAchievements.length === 0, 'default settings are no longer shared between reads (one change cannot leak into the next)');
ok(diffControl(ctl.engines, saved).some(c => c.engine === 'gamification' && c.key === 'achievementEdits'), 'the change shows in the version history');
ok(ENGINE_CATALOG.find(e => e.id === 'gamification').public === true, 'the gamification settings are public, so learners get the edited titles');

console.log('-- admin screen');
const admin = await readClient('AdminControl.jsx'), routes = await readFile(new URL('../server/stage3/admin-routes.js', import.meta.url), 'utf8');
ok(/\['achievements', 'Achievements', Award\]/.test(admin) && /<AchievementsAdmin can=\{canEngines\}/.test(admin) && /achievementEdits: edits/.test(admin) && /aria-label=\{`Title for \$\{a\.id\}`\}/.test(admin) && /aria-label=\{`Target for \$\{a\.id\}`\}/.test(admin), 'the Control Center has an Achievements tab with labelled title and target boxes');
ok(/achievements: ACHIEVEMENT_CATALOG/.test(routes), 'the settings call returns the catalog with the limits');

if (failures) { console.error(`\nPack 17 tests FAILED (${failures}).`); process.exit(1); }
console.log('\nPack 17 tests passed.');
process.exit(0);