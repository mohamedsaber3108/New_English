// Steps 2.3 to 2.5: seasons, missions, say it again, and the content the team edits. Runs the real routes on a test database.
import express from 'express';
import {createDb} from '../server/db/index.js';
import * as repo from '../server/db/repo.js';
import {createLearning, learnerDay} from '../server/learning.js';
import {createStage3} from '../server/stage3/service.js';
import {platformRouter} from '../server/stage3/router.js';
import {SEASONS} from '../server/content/seasons.js';
import {DAILY_MISSIONS, WEEKLY_GOALS, REAL_LIFE} from '../server/content/missions.js';
import {BUILTIN_SITUATIONS} from '../server/stage3/situations.js';
import {CONTENT_SETS} from '../server/stage3/contentsets.js';
import {current, dayNumber, view, join, completeDay, board, freeTask, certificate, validateSeason, badges} from '../server/stage3/seasons.js';
import {pickDay, verify, monday, missionStats, goalProgress} from '../server/stage3/missions.js';
import {recordPlay, playId} from '../server/stage3/sceneplus.js';
import {checkText, dayStart} from '../server/stage3/tasks.js';
import {lastWeek} from '../server/stage3/again.js';
import {addDays} from '../server/nextactivity.js';
import {seasonPage} from '../server/seasonpage.js';

let failures = 0;
const ok = (c, m) => { if (c) console.log('  PASS:', m); else { console.error('  FAIL:', m); failures++; } };
const no = async (p, status, m) => { try { await p; ok(false, m); } catch (e) { ok(e.status === status, `${m} (${e.status}: ${e.message})`); } };
const db = await createDb({databaseUrl: '', dataDir: 'memory://'}), users = {};
for (const id of ['a', 'b', 'c']) { await db.tx(q => repo.users.create(q, {id, email: id + '@example.com', name: `Nour${id} Hassan`, password: 'x'})); users[id] = {id, name: `Nour${id} Hassan`, status: 'active', profile: {level: 'A1'}, entitlements: {}, learningImported: true}; }
const play = (u, situationId, {score = 80, stars = 3, helped = false, at = null} = {}) => { const p = playId(); return recordPlay(db, u, {play: p, situationId, summary: {status: 'success', score, stars}, helped}).then(() => at && db.query('UPDATE scene_plays SET created_at = $2 WHERE id = $1', [p, at])); };

console.log('-- content');
const sceneIds = new Set(BUILTIN_SITUATIONS.map(s => s.id));
ok(DAILY_MISSIONS.length === 44 && WEEKLY_GOALS.length === 8 && REAL_LIFE.length === 12, '44 missions, 8 weekly goals, 12 real-life tasks');
ok(DAILY_MISSIONS.every(m => !['situation', 'retry'].includes(m.check.type) || sceneIds.has(m.check.id)), 'every mission that names a scene names a real one');
ok(SEASONS.every(s => s.days.every(d => d.kind !== 'scene' || sceneIds.has(d.ref))), 'every season day has a real scene');
for (const [id, s] of Object.entries(CONTENT_SETS)) { const bad = s.builtin.filter(x => s.validate(x).length); ok(!bad.length, `${id}: all ${s.builtin.length} items pass the editor's checks ${bad.map(x => x.id + s.validate(x))}`); }
ok(dayStart('2027-02-08') === Date.parse('2027-02-07T22:00:00Z') && dayStart('2027-07-08') === Date.parse('2027-07-07T21:00:00Z'), 'a Cairo day starts at Cairo midnight, winter and summer');

console.log('-- seasons');
const ram = current({...SEASONS[0], live: true}, '2027-02-10');
ok(SEASONS[0].days.length === 30 && ram.end === '2027-03-09' && dayNumber(ram, '2027-02-10') === 3, 'Ramadan has 30 days; 10 February is day 3');
ok(current(SEASONS[0], '2027-02-10') === null && !current({...SEASONS[0], live: true}, '2027-03-10') && !!current({...SEASONS[0], live: true}, '2027-01-26'), 'hidden until the team shows it, open two weeks before, gone after the last day');
const seven = current(SEASONS[1], '2027-03-10'); ok(seven.id === 'speak-7-2027-03' && seven.start === '2027-03-07' && new Date(seven.start).getUTCDay() === 0, 'the 7-day challenge starts on the first Sunday of each month');
const today = learnerDay(), live = {...SEASONS[0], id: 'test-season', live: true, start: addDays(today, -2), end: addDays(today, 27), finish: 3};
const say = 'I hope to learn many new words and speak with my friends about work and travel every single day';
await no(completeDay(db, repo, live, users.a, {day: 1, text: say, today}), 409, 'joining comes first');
await join(db, live, 'a', true); let v = await view(db, live, 'a', {today}); ok(v.joined && v.day === 3 && v.missed.join() === '1,2' && v.task.day === 3, 'joining late: today is day 3, two days can be made up');
await no(completeDay(db, repo, live, users.a, {day: 4, text: say, today}), 409, 'tomorrow is closed');
await no(completeDay(db, repo, live, users.a, {day: 1, text: 'too short', today}), 409, 'a short answer is not enough');
ok((await completeDay(db, repo, live, users.a, {day: 1, text: say, today})).count === 1, 'a missed day can be made up');
await no(completeDay(db, repo, live, users.a, {day: 2, today}), 409, 'a scene day needs the scene'); await play('a', 'cafe-order'); ok((await completeDay(db, repo, live, users.a, {day: 2, today})).count === 2, 'and counts after it');
ok((await completeDay(db, repo, live, users.a, {day: 2, today})).fresh === false, 'the same day counts once');
const end = await completeDay(db, repo, live, users.a, {day: 3, text: 'bread rice water juice dates soup salad coffee', today}); ok(end.reward?.number && end.reward.freeDays === 0, 'the third task gives the certificate; no free week by default');
ok((await completeDay(db, repo, live, users.a, {day: 3, text: 'bread rice water juice dates soup salad coffee', today})).reward === null && (await badges(db, 'a')).length === 1, 'the reward is given once');
await join(db, live, 'b', false); ok((await board(db, live.id)).join() === 'Noura', 'the board has first names, of finishers who said yes');
const cert = await certificate(db, end.reward.number); ok(seasonPage(cert, {origin: 'https://x', mine: true}).includes('Noura Hassan') && !seasonPage(cert, {origin: 'https://x', mine: false}).includes('Hassan') && seasonPage(null, {}).includes('did not find'), 'the certificate shows the name only to its holder');
await join(db, {...live, id: 'gift', finish: 1}, 'b', false); const gift = await completeDay(db, repo, {...live, id: 'gift', finish: 1, freeWeek: true}, users.b, {day: 1, text: say, today}); ok(gift.reward.freeDays === 7 && Number((await db.query("SELECT expires_at FROM entitlements WHERE user_id = 'b'")).rows[0].expires_at) > Date.now() + 6 * 86400000, 'with the free week on, the learner gets it');
ok(freeTask({kind: 'scene', ref: 'angry-customer'}, 1, true).swapped && !freeTask({kind: 'scene', ref: 'cafe-order'}, 1, true).swapped, 'a free learner gets an open scene in place of a locked one');
ok(validateSeason({...SEASONS[0], finish: 40}).length && validateSeason({...SEASONS[0], start: 'soon'}).length, 'a wrong season cannot be saved');

console.log('-- missions');
const ctx = {level: 'A1', scenes: sceneIds, due: 0, played: new Set(), recent: new Set()};
for (const level of ['A1', 'A2', 'B1', 'B2', 'C1']) { const p = pickDay(DAILY_MISSIONS, {...ctx, level}, 's' + level), ms = p.map(x => DAILY_MISSIONS.find(m => m.id === x.id)); ok(p.length === 3 && new Set(ms.map(m => m.check.type)).size === 3 && ms[0].level === (level === 'C1' ? 'B2' : level) && p[2].other, `${level}: three kinds, the first at the level, a choice in the third`); }
const rep = pickDay(DAILY_MISSIONS, {...ctx, due: 30}, 'x'); ok(DAILY_MISSIONS.find(m => m.id === rep[1].id).check.type === 'review', 'due words come back as the second mission');
const gone = new Set(DAILY_MISSIONS.filter(m => m.level === 'A1').map(m => m.id)); ok(pickDay(DAILY_MISSIONS, {...ctx, recent: gone}, 'x').every(x => !gone.has(x.id)), 'no mission again within 14 days');
const V = {check: {type: 'voice', text: 'Could I have a glass of water, please?', minScore: 65}}; ok((await verify(db, 'a', V, {text: 'could i have a glass of water please', day: today})).score >= 90, 'a clear sentence passes'); await no(verify(db, 'a', V, {text: 'hello', day: today}), 409, 'a wrong one does not');
await no(verify(db, 'c', {check: {type: 'situation', id: 'cafe-order', minStars: 2}}, {day: today}), 409, 'a faked "done" for a scene is refused');
await no(verify(db, 'a', {check: {type: 'retry', id: 'cafe-order'}}, {day: today}), 409, 'one play is not a second try'); await play('a', 'cafe-order', {score: 82}); await verify(db, 'a', {check: {type: 'retry', id: 'cafe-order'}}, {day: today}); ok(true, 'a second play at least as good is');
ok(!checkText({type: 'write', minWords: 10}, 'yes '.repeat(20)).ok && !checkText({type: 'write', minWords: 5, include: ['sorry']}, 'I am late for the meeting today').ok, 'one word repeated, or a missing word, is not a text');
ok(monday('2026-12-27') === '2026-12-21' && monday('2026-12-21') === '2026-12-21', 'the week starts on Monday');
ok(await goalProgress(db, 'a', {goal: {count: 3, of: 'situation', withoutHints: true}}, monday(today)) === 2 && await goalProgress(db, 'a', {goal: {count: 2, of: 'retry'}}, monday(today)) === 1, 'the weekly goal counts what the server recorded');

console.log('-- the routes');
Object.assign(process.env, {MISSIONS: 'on', SEASONS: 'on', ERROR_BANK: 'on', SAY_AGAIN: 'on'});
const stage3 = createStage3(repo), learning = createLearning(repo), user = req => users[req.headers['x-user']];
const customer = {db: async () => db, repo, learning, requireUser: (req, res, next) => { req.customer = user(req); return req.customer ? next() : res.status(401).json({error: 'x'}); }, sessionFromRequest: async req => user(req) ? {user: user(req)} : null, freeTierOn: () => false, enforcementEnabled: () => false};
const app = express(); app.use(express.json()); app.use('/api', platformRouter(customer, stage3)); const srv = app.listen(0); const base = `http://127.0.0.1:${srv.address().port}/api/platform/`;
const call = async (path, body, u = 'c') => { const r = await fetch(base + path, {method: body ? 'POST' : 'GET', headers: {'content-type': 'application/json', 'x-user': u}, body: body ? JSON.stringify(body) : undefined}); return {status: r.status, d: await r.json()}; };
let m = (await call('missions')).d; ok(m.missions.length === 3 && m.missions[2].options.length === 2 && m.week.choices.length === 2 && m.canSwap && m.week.real, 'today has three missions, a weekly choice and a real-life task');
ok(JSON.stringify((await call('missions')).d.missions) === JSON.stringify(m.missions), 'they stay the same all day');
const pick = m.missions[2].options[1].id; m = (await call('missions/3/start', {id: pick})).d; ok(m.missions[2].mission.id === pick, 'the learner chooses the third');
m = (await call('missions/1/swap', {})).d; ok(!m.canSwap && (await call('missions/2/swap', {})).status === 409, 'one change a day');
const text = {voice: c => c.text, listen: c => c.text, write: c => [...(c.include || []), 'one two three four five six seven eight nine ten', 'and then we went home together because it was late at night in our small town near the river with all our good friends from school talking about work food travel music books films sport weather family plans dreams hopes'].join(' ').repeat(2)};
for (const x of m.missions) { const c = x.mission.check; if (c.type === 'situation') { ok((await call(`missions/${x.slot}/complete`, {done: true})).status === 409, 'a "done" without the scene is refused'); await play('c', c.id, {stars: 3}); } const r = await call(`missions/${x.slot}/complete`, {text: text[c.type]?.(c)}); ok(r.status === 200 && r.d.missions[x.slot - 1].done && r.d.missions[x.slot - 1].line, `${c.type}: done, with one line ("${r.d.missions?.[x.slot - 1].line}")`); }
ok((await call('missions/1/complete', {})).status === 409, 'a mission is done once');
ok((await db.query("SELECT count(*) AS n FROM learning_activities WHERE user_id = 'c' AND kind = 'bonus'")).rows[0].n == 3, 'one small bonus for each');
m = (await call('missions/week/goal', {id: m.week.choices[0].id})).d; ok(m.week.goal && !m.week.choices.length, 'the weekly goal is chosen');
ok((await call('missions/week/real', {id: m.week.real.id, answer: ''})).status === 400 && (await call('missions/week/real', {id: m.week.real.id, answer: 'I chose chicken'})).d.week.realBadges === 1, 'the real-life task takes one sentence and gives a badge');
const drill = (await call('errors/drill')).d; ok(drill.items.length === 8 && (await call('errors/answer', {id: drill.items[0].id, answer: 'nonsense'})).d.right === false, 'the drill answers with the right sentence and why');
const s0 = (await call('situations/cafe-order/start', {})).d; ok(s0.state.play && !('mem' in s0.state), 'a scene is recorded for missions even without SCENE_PLUS');
const t1 = (await call('situations/cafe-order/turn', {state: s0.state, reply: 'I am agree. A coffee, please'})).d; ok(t1.note?.id === 'agree', 'a known mistake in a scene shows one note');
ok((await call('seasons')).d.seasons.every(s => s.id.startsWith('speak-7')), 'only seasons the team shows are listed');
await stage3.content.save(db, 'seasons', {...SEASONS[0], live: true, start: today}); const listed = (await call('seasons')).d.seasons.find(s => s.id === 'ramadan-2027'); ok(listed?.day === 1, 'the team shows a season and changes its first day'); ok((await call('seasons/ramadan-2027/join', {honour: true})).d.season.joined, 'one tap joins');
const d1 = await call('seasons/ramadan-2027/days/1', {text: say}); ok(d1.status === 200 && d1.d.season.done.join() === '1' && d1.d.progress.xp > 0, 'a finished task counts as practice');
for (const k of ['MISSIONS', 'SEASONS', 'ERROR_BANK', 'SAY_AGAIN']) delete process.env[k]; ok((await Promise.all(['missions', 'seasons', 'errors/drill', 'again'].map(p => call(p)))).every(r => r.status === 404), 'with the switches off nothing answers');
srv.close();

console.log('-- the editor and the second try');
await stage3.content.hide(db, 'missions', 'a1-name', true); ok(!(await stage3.content.resolve(db, 'missions')).some(x => x.id === 'a1-name'), 'a hidden mission is gone'); await stage3.content.reset(db, 'missions', 'a1-name'); ok((await stage3.content.resolve(db, 'missions')).length === 44, 'and comes back');
await no(Promise.resolve().then(() => stage3.content.save(db, 'missions', {id: 'x1', title: 'x'})), 400, 'a wrong item is refused');
ok(Object.values(await missionStats(db)).every(s => s.pct >= 0 && s.tooHard === false), 'finish rates are counted');
const act = (metrics, id) => learning.recordActivity(db, users.b, {id: 'writing', title: 'A letter', clientId: 'client-' + id, metrics});
const xps = []; for (let i = 1; i <= 3; i++) xps.push((await act({task: 'writing:letter', attempt: i}, i)).activity.xp); ok(xps.join() === '25,25,0', 'XP for the first repeat of a day only');
ok(await lastWeek(db, 'b') === null, 'today\'s task is not "last week"'); await db.query("UPDATE learning_activities SET created_at = now() - interval '8 days' WHERE user_id = 'b'"); ok((await lastWeek(db, 'b'))?.task === 'writing:letter', 'a week later it comes back');
await db.close?.(); console.log(failures ? `\n${failures} failed` : '\nPractice loop: all passed'); process.exit(failures ? 1 : 0);
