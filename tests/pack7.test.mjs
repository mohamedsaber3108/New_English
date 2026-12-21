// Pack 7 (insights): the weekly league follows the calendar week (upgrade 15), retention cohorts (upgrade 30), and the
// load-test script and archive plan exist (upgrades 27 and 28).
import {readFile, access} from 'node:fs/promises';
import {createDb} from '../server/db/index.js';
import * as repo from '../server/db/repo.js';
import {createStage3} from '../server/stage3/service.js';
import {learnerDay} from '../server/learning.js';
import {expandKeys} from './i18n-source.mjs';

let failures = 0;
const ok = (c, m) => { if (c) console.log('  PASS:', m); else { console.error('  FAIL:', m); failures++; } };
const src = async p => { const t = await readFile(new URL('../' + p, import.meta.url), 'utf8'); return /^client\/src\/.*\.jsx$/.test(p) ? expandKeys(t) : t; }; // screens: the texts put back in place of t('key')
const db = await createDb({databaseUrl: '', dataDir: 'memory://'});
const s3 = createStage3(repo);
const DAY = 86400000;

console.log('-- league week');
const monday = Date.parse('2026-12-14T10:00:00Z'), sunday = Date.parse('2026-12-20T10:00:00Z'), nextMon = Date.parse('2026-12-21T10:00:00Z');
ok(s3.leagueWeek(monday).start === '2026-12-14' && s3.leagueWeek(monday).resetsInDays === 7, 'on Monday the week starts today and has 7 days left');
ok(s3.leagueWeek(sunday).start === '2026-12-14' && s3.leagueWeek(sunday).resetsInDays === 1, 'on Sunday it is the same week, 1 day left');
ok(s3.leagueWeek(nextMon).start === '2026-12-21', 'the next Monday starts a new week');
ok(s3.leagueWeek(Date.parse('2026-12-20T22:30:00Z')).start === '2026-12-21', 'Cairo time decides: Sunday 22:30 UTC is already Monday in Cairo');
await db.query("INSERT INTO users (id, email, name, password, created_at) VALUES ('l1', 'l1@x.test', 'Sara Ali', 'x', now()), ('l2', 'l2@x.test', 'Omar Said', 'x', now())");
const week = s3.leagueWeek(); // league check uses today's real week (inserted rows are dated today)
const ins = (id, user, day, xp) => db.query("INSERT INTO learning_activities (id, user_id, client_id, kind, ref, title, skill, words, summary, metrics, xp, day, created_at) VALUES ($1,$2,null,'writing','writing','W','Writing','[]'::jsonb,'','{}'::jsonb,$3,$4,now())", [id, user, xp, day]);
await ins('x1', 'l1', week.start, 50);
await ins('x2', 'l2', learnerDay(Date.parse(week.start + 'T12:00:00Z') - 1 * DAY), 500); // last Sunday: not this week
const ctl = await s3.control(db);
const lb = await s3.leaderboard(db, {...ctl, engines: {...ctl.engines, gamification: {...ctl.engines.gamification, enabled: true, leaderboard: true}}}, 'l1');
ok(lb.weekStart === week.start && lb.rows.length === 1 && lb.rows[0].me && lb.rows[0].weekXp === 50, 'only XP from this calendar week counts (last Sunday does not)');

console.log('-- cohorts');
ok(s3.leagueWeek(Date.parse('2026-10-29T21:30:00Z')).start === '2026-10-26' && s3.leagueWeek(Date.parse('2026-04-24T21:30:00Z')).start === '2026-04-20', 'the week is right across both Cairo clock changes');
// Fixed "now": Wednesday 2026-12-16 12:00 UTC. This week started Monday 2026-12-14.
const NOW = Date.parse('2026-12-16T12:00:00Z');
const user = (id, iso) => db.query("INSERT INTO users (id, email, name, password, created_at) VALUES ($1, $1 || '@c.test', 'C', 'x', $2::timestamptz)", [id, iso]);
const act = (id, userId, iso, kind = 'writing') => db.query("INSERT INTO learning_activities (id, user_id, client_id, kind, ref, title, skill, words, summary, metrics, xp, day, created_at) VALUES ($1,$2,null,$4,'writing','W','Writing','[]'::jsonb,'','{}'::jsonb,5,'2026-01-01',$3::timestamptz)", [id, userId, iso, kind]);
// Three signups in the week of Monday 2026-11-23 (more than 3 weeks ago); one this week.
await user('c1', '2026-11-23T09:00:00Z'); await user('c2', '2026-11-24T09:00:00Z'); await user('c3', '2026-11-25T09:00:00Z'); await user('c4', '2026-12-15T09:00:00Z');
await act('y1', 'c1', '2026-11-24T10:00:00Z'); await act('y2', 'c1', '2026-12-01T10:00:00Z'); await act('y3', 'c2', '2026-11-25T10:00:00Z');
await act('y5', 'c3', '2026-11-26T10:00:00Z', 'bonus'); // rewards are not practice
await act('y6', 'c3', '2026-11-20T10:00:00Z'); // before signup: ignored
await act('y4', 'c4', '2026-12-15T12:00:00Z');
const co = await s3.cohorts(db, {now: NOW, weeks: 4});
ok(co.length === 4 && co.map(c => c.weekStarting).join() === '2026-11-23,2026-11-30,2026-12-07,2026-12-14', 'four cohorts, each labelled with its Cairo Monday');
const old = co[0];
ok(old.signups === 3 && old.active[0] === 67 && old.active[1] === 33 && old.active[2] === 0, `week of 23 Nov: week 1 67%, week 2 33%, week 3 0%; rewards and activity before signup do not count (${JSON.stringify(old.active)})`);
ok(old.active[3] === null, 'week 4 is not shown while it has not passed for every member counted');
const newest = co[3];
ok(newest.signups >= 1 && newest.active.every(v => v === null), 'this week\'s signups show no columns yet (no partial week shown as final)');
ok(!JSON.stringify(co).includes('c1') && !JSON.stringify(co).includes('@'), 'cohorts hold counts only, no learner ids');
ok(db.applied.includes('022_activity_day_index.sql'), 'migration 022 adds the index the league reads by');

console.log('-- files');
let k6 = ''; try { k6 = await src('deploy/load/k6-learner-flow.js'); } catch {}
ok(/thresholds: \{checks: \['rate>0\.99'\], http_req_duration: \['p\(95\)<500'\]/.test(k6) && /BASE_URL/.test(k6) && /never against the live site/.test(k6), 'the k6 script has pass lines, a target address and a staging-only warning');
let plan = false; try { await access(new URL('../docs/ARCHIVE_PLAN.md', import.meta.url)); plan = true; } catch {}
ok(plan, 'the archive plan is written down');
const trophy = await src('client/src/stage3/Trophy.jsx');
ok(!/moves up a league each week/.test(trophy) && /starts again every Monday/.test(trophy), 'the Trophy room no longer promises promotions that do not exist');

await db.close?.();
if (failures) { console.error(`\nPack 7 tests FAILED (${failures}).`); process.exit(1); }
console.log('\nPack 7 tests passed.');
process.exit(0);
