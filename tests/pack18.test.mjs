// Pack 18 (D15): leagues with promotion and demotion. The top places of a league go up on Monday, the bottom places go down.
import {readFile} from 'node:fs/promises';
import {createDb} from '../server/db/index.js';
import * as repo from '../server/db/repo.js';
import {createStage3} from '../server/stage3/service.js';
import {DEFAULT_GAMIFY_CONFIG, LEAGUES, leagueTable, leagueZones, settleLeague} from '../server/stage3/gamify.js';
import {expandKeys} from './i18n-source.mjs';

let failures = 0;
const ok = (c, m) => { if (c) console.log('  PASS:', m); else { console.error('  FAIL:', m); failures++; } };
const src = async p => { const t = await readFile(new URL('../' + p, import.meta.url), 'utf8'); return /^client\/src\/.*\.jsx$/.test(p) ? expandKeys(t) : t; }; // screens: the texts put back in place of t('key')
const cfg = {...DEFAULT_GAMIFY_CONFIG, promote: 2, demote: 2};
const people = (n, tier) => Array.from({length: n}, (_, i) => ({id: 't' + tier + 'p' + i, tier, weekXp: (n - i) * 10}));

console.log('-- the rule (pure)');
ok(LEAGUES.length === 5, 'five leagues');
const z = leagueZones(10, 1, cfg);
ok([1, 2].every(r => z(r) === 'promote') && [3, 4, 5, 6, 7, 8].every(r => z(r) === 'stay') && [9, 10].every(r => z(r) === 'demote'), 'a middle league: the top 2 go up, the bottom 2 go down, the rest stay');
const zb = leagueZones(10, 0, cfg), zt = leagueZones(10, 4, cfg);
ok(zb(10) === 'stay' && zb(1) === 'promote', 'the first league has nothing below it');
ok(zt(1) === 'stay' && zt(10) === 'demote', 'the top league has nothing above it');
const zs = leagueZones(4, 2, cfg);
ok([1, 2, 3, 4].every(r => zs(r) === 'stay'), 'a small league (not more than promote + demote) moves no one');
ok(leagueZones(5, 2, cfg)(1) === 'promote' && leagueZones(5, 2, cfg)(3) === 'stay', 'one more than promote + demote is enough to have a middle');
ok(leagueZones(10, 99, cfg)(1) === 'stay' && leagueZones(10, -3, cfg)(10) === 'stay' && leagueZones(10, 'x', cfg)(1) === 'promote', 'an odd tier value is clamped to the five leagues');

const rows = [...people(10, 1), ...people(10, 0), ...people(10, 4)];
const moves = settleLeague(rows, cfg);
const key = m => `${m.id}:${m.from}>${m.to}`;
ok(moves.filter(m => m.to > m.from).length === 4 && moves.filter(m => m.to < m.from).length === 4, 'two leagues go up in total 4 and two leagues go down in total 4 (the first league cannot go down, the top cannot go up)');
ok(moves.some(m => key(m) === 't1p0:1>2') && moves.some(m => key(m) === 't1p9:1>0') && !moves.some(m => m.id === 't1p4'), 'the best of league 1 goes to 2, the last goes to 0, the middle stays');
ok(moves.some(m => key(m) === 't0p1:0>1') && !moves.some(m => m.id === 't0p9') && moves.some(m => key(m) === 't4p9:4>3') && !moves.some(m => m.id === 't4p0'), 'edge leagues follow their own limits');
ok(settleLeague([...people(10, 1), {id: 'idle', tier: 1, weekXp: 0}, {id: 'neg', tier: 1, weekXp: -5}], cfg).every(m => m.id !== 'idle' && m.id !== 'neg'), 'someone with no XP that week is not in the table and does not move');
ok(JSON.stringify(settleLeague(rows, cfg)) === JSON.stringify(settleLeague(rows, cfg)), 'the same input always gives the same moves');
const shuffled = [...rows].reverse();
ok(JSON.stringify(settleLeague(shuffled, cfg).map(key).sort()) === JSON.stringify(moves.map(key).sort()), 'the order of the input does not change who moves (when XP differs)');
ok(settleLeague([], cfg).length === 0 && settleLeague([{id: 'a', tier: 0, weekXp: 5}], cfg).length === 0, 'an empty or one-person week moves no one');

console.log('-- the table on screen');
const table = leagueTable(people(30, 1).map(p => ({...p, name: p.id})), {...cfg, leagueSize: 5}, 1);
ok(table.length === 5 && table[0].zone === 'promote' && table[1].zone === 'promote' && table[2].zone === 'stay', 'only the first leagueSize places are shown, with the zones of the whole league');
const withMe = leagueTable(people(30, 1).map((p, i) => ({...p, name: p.id, me: i === 25})), {...cfg, leagueSize: 5}, 1);
ok(withMe.length === 6 && withMe.at(-1).me && withMe.at(-1).rank === 26 && withMe.at(-1).zone === 'stay', 'the caller is always shown, with the true rank, even below the cut');
const withMe2 = leagueTable(people(30, 1).map((p, i) => ({...p, name: p.id, me: i === 29})), {...cfg, leagueSize: 5}, 1);
ok(withMe2.at(-1).me && withMe2.at(-1).zone === 'demote', 'a caller at the bottom sees the demote zone');
ok(leagueTable(people(12, 3), {promote: 3, demote: 3}).filter(r => r.zone === 'promote').length === 3 && leagueTable(people(12, 3), {promote: 3, demote: 3}).filter(r => r.zone === 'demote').length === 3, 'with no tier given the old behaviour stays (both zones)');

console.log('-- the weekly move (database)');
const db = await createDb({databaseUrl: '', dataDir: 'memory://'});
try {
  const s3 = createStage3(repo), ctl = await s3.control(db), g = {...ctl.engines.gamification, enabled: true, leaderboard: true};
  const ins = (id, user, day, xp) => db.query("INSERT INTO learning_activities (id, user_id, client_id, kind, ref, title, skill, words, summary, metrics, xp, day, created_at) VALUES ($1,$2,null,'writing','writing','W','Writing','[]'::jsonb,'','{}'::jsonb,$3,$4,now())", [id, user, xp, day]);
  const mk = async (prefix, n, day) => { for (let i = 0; i < n; i++) { await db.query('INSERT INTO users (id, email, name, password, created_at) VALUES ($1, $2, $3, $4, now())', [prefix + i, prefix + i + '@x.test', 'Name' + prefix + i + ' Last', 'x']); if (day) await ins('a-' + prefix + i, prefix + i, day, (i + 1) * 10); } };
  await mk('u', 12, '2026-11-03'); // week of Monday 2026-11-02; u11 is best, u0 is last
  await db.query("INSERT INTO users (id, email, name, password, created_at) VALUES ('idle', 'idle@x.test', 'Idle One', 'x', now())");
  const now = Date.parse('2026-11-09T09:00:00Z');
  const done = await s3.settleLeagueWeek(db, g, now);
  const tiers = Object.fromEntries((await db.query('SELECT user_id, tier, changed_week::text AS w, moved FROM league_tiers')).rows.map(r => [r.user_id, r]));
  ok(done && done.week === '2026-11-02' && done.moved === 5, 'week 2026-11-02 was settled and 5 learners moved (12 in Bronze, top 5 go up; Bronze cannot go down)');
  ok(['u11', 'u10', 'u9', 'u8', 'u7'].every(u => tiers[u]?.tier === 1 && tiers[u].w === '2026-11-09' && tiers[u].moved === 1) && !tiers.u6 && !tiers.u0 && !tiers.idle, 'the top five are now in Silver, dated the new week; the others have no row');
  ok(await s3.settleLeagueWeek(db, g, now) === null, 'settling again on the same server does nothing');
  const other = createStage3(repo);
  ok(await other.settleLeagueWeek(db, g, now) === null, 'a second server cannot settle the same week again (the database remembers)');
  const racers = [createStage3(repo), createStage3(repo), createStage3(repo)];
  await db.query("DELETE FROM league_settlements");
  await db.query("DELETE FROM league_tiers");
  const results = await Promise.all(racers.map(r => r.settleLeagueWeek(db, g, now)));
  ok(results.filter(Boolean).length === 1 && (await db.query('SELECT 1 FROM league_tiers WHERE tier = 1')).rows.length === 5 && (await db.query('SELECT 1 FROM league_tiers WHERE tier > 1')).rows.length === 0, 'three requests at once: one settles, and nobody moves twice');
  ok((await db.query('SELECT moved FROM league_settlements')).rows[0].moved === 5, 'the number of moves is recorded');
  const quiet = await s3.settleLeagueWeek(db, g, Date.parse('2026-11-16T09:00:00Z'));
  ok(quiet && quiet.moved === 0 && (await db.query('SELECT 1 FROM league_settlements')).rows.length === 2, 'a quiet week is also recorded, so it is not worked out again');
  ok((await db.query('SELECT 1 FROM league_tiers WHERE tier = 1')).rows.length === 5, 'a week with no XP moves no one');

  console.log('-- one run at a time, and a failure changes nothing');
  const fdb = await createDb({databaseUrl: '', dataDir: 'memory://'});
  try {
    for (let i = 0; i < 12; i++) { await fdb.query('INSERT INTO users (id, email, name, password, created_at) VALUES ($1, $2, $3, $4, now())', ['f' + i, 'f' + i + '@x.test', 'F' + i, 'x']); await fdb.query("INSERT INTO learning_activities (id, user_id, client_id, kind, ref, title, skill, words, summary, metrics, xp, day, created_at) VALUES ($1,$2,null,'writing','writing','W','Writing','[]'::jsonb,'','{}'::jsonb,$3,'2026-11-03',now())", ['fa' + i, 'f' + i, (i + 1) * 10]); }
    const when = Date.parse('2026-11-09T09:00:00Z');
    const failing = {query: (...a) => fdb.query(...a), tx: fn => fdb.tx(q => fn({query: (sql, p) => { if (/UPDATE league_settlements/.test(sql)) throw new Error('boom'); return q.query(sql, p); }}))};
    let err = null; try { await createStage3(repo).settleLeagueWeek(failing, g, when); } catch (e) { err = e; }
    ok(err && err.message === 'boom' && (await fdb.query('SELECT 1 FROM league_tiers')).rows.length === 0 && (await fdb.query('SELECT 1 FROM league_settlements')).rows.length === 0, 'a failure in the middle rolls everything back: no settlement mark and no moves');
    let txCalls = 0;
    const counting = {query: (...a) => fdb.query(...a), tx: fn => { txCalls++; return fdb.tx(fn); }};
    const one = createStage3(repo);
    const all = await Promise.all([1, 2, 3, 4, 5].map(() => one.settleLeagueWeek(counting, g, when)));
    ok(txCalls === 1 && all.every(r => r === all[0]) && all[0].moved === 5, 'five requests at the same moment on one server share one run (one transaction)');
    ok(await one.settleLeagueWeek(counting, g, when) === null && txCalls === 1, 'after that the week is remembered and nothing runs');
  } finally { await fdb.close(); }

  console.log('-- what a learner sees');
  const week = s3.leagueWeek(), prevDay = new Date(Date.parse(week.start + 'T12:00:00Z') - 3 * 86400000).toISOString().slice(0, 10);
  await mk('v', 12, prevDay);
  await mk('w', 12, prevDay); // a Silver league of 12: the best 5 go up, the worst 5 go down
  for (let i = 0; i < 12; i++) await db.query("INSERT INTO league_tiers (user_id, tier, changed_week, moved) VALUES ($1, 1, '2026-11-09', 1)", ['w' + i]);
  await ins('now-v11', 'v11', week.start, 40); await ins('now-v0', 'v0', week.start, 15); await ins('now-v5', 'v5', week.start, 25);
  const top = await s3.leaderboard(db, ctl, 'v11');
  ok(top.tier === 1 && top.tierName === 'Silver' && top.moved === 'up' && top.rows.length === 1 && top.rows[0].me && top.rows[0].weekXp === 40, 'the best of last week sees "Silver", "moved up", and only the Silver table (just them this week)');
  const bronze = await s3.leaderboard(db, ctl, 'v5');
  ok(bronze.tier === 0 && bronze.tierName === 'Bronze' && bronze.moved === null && bronze.rows.map(r => r.weekXp).join() === '25,15', 'a Bronze learner sees the Bronze table, sorted, and no move message');
  const down = await s3.leaderboard(db, ctl, 'w0'), gold = await s3.leaderboard(db, ctl, 'w11');
  ok(down.tier === 0 && down.tierName === 'Bronze' && down.moved === 'down', 'the last of Silver sees "Bronze" and "moved down" through the API');
  ok(gold.tier === 2 && gold.tierName === 'Gold' && gold.moved === 'up', 'the best of Silver sees "Gold" and "moved up"');
  ok((await db.query("SELECT count(*)::int AS n FROM league_tiers WHERE user_id LIKE 'w%' AND tier = 2")).rows[0].n === 5 && (await db.query("SELECT count(*)::int AS n FROM league_tiers WHERE user_id LIKE 'w%' AND tier = 0")).rows[0].n === 5 && (await db.query("SELECT count(*)::int AS n FROM league_tiers WHERE user_id LIKE 'w%' AND tier = 1 AND changed_week = '2026-11-09'")).rows[0].n === 2, 'in Silver 5 went up, 5 went down and 2 stayed (and kept their old date)');
  const idle = await s3.leaderboard(db, ctl, 'idle');
  ok(idle.tier === 0 && idle.moved === null && idle.topTier === false, 'someone who never played is in Bronze');
  const row = (await db.query("SELECT tier FROM league_tiers WHERE user_id = 'v0'")).rows;
  ok(row.length === 0, 'the last place of Bronze stays in Bronze (nothing below)');
  const asV11 = await s3.leaderboard(db, ctl, 'v11'), v0seen = (await s3.leaderboard(db, ctl, 'v5')).rows.find(r => r.weekXp === 15);
  const real = new Set(['v11', 'v5', 'v0', 'idle']);
  ok(bronze.rows.length === 2 && v0seen && v0seen.id !== 'me' && /^l[0-9a-f]{10}$/.test(v0seen.id) && !real.has(v0seen.id) && new Set(bronze.rows.map(r => r.id)).size === 2 && !('user_id' in top), 'other learners get a one-way alias (not a piece of the real id), different for each learner');
  ok(/^Namev0 L\.$/.test(v0seen.name) && !/Last/.test(JSON.stringify(bronze)), 'a name shows as first name and initial only');
  ok(asV11.rows.every(r => r.id === 'me'), 'the caller is always marked me');
  const off = await s3.leaderboard(db, {...ctl, engines: {...ctl.engines, gamification: {...g, leaderboard: false}}}, 'v11');
  ok(off.enabled === false, 'switching the leaderboard off still hides everything');
} finally { await db.close(); }

console.log('-- migration');
const plain = await createDb({databaseUrl: '', dataDir: 'memory://'});
try {
  const names = async () => (await plain.query("SELECT table_name FROM information_schema.tables WHERE table_schema='public'")).rows.map(r => r.table_name);
  ok((await names()).includes('league_tiers') && (await names()).includes('league_settlements') && plain.applied.includes('027_league_tiers.sql'), 'up: both tables and the migration record exist');
  await plain.query("INSERT INTO users (id, email, name, password, created_at) VALUES ('m1', 'm1@x.test', 'M One', 'x', now())");
  let bad = null; try { await plain.query("INSERT INTO league_tiers (user_id, tier, changed_week, moved) VALUES ('m1', 9, '2026-11-09', 1)"); } catch (e) { bad = e; }
  ok(bad, 'the database refuses a league above 4');
  await plain.tx(async q => q.exec(await readFile(new URL('../server/db/migrations-down/027_league_tiers.down.sql', import.meta.url), 'utf8')));
  ok(!(await names()).includes('league_tiers') && !(await names()).includes('league_settlements') && (await plain.query("SELECT 1 FROM schema_migrations WHERE name='027_league_tiers.sql'")).rows.length === 0, 'down: both tables and the migration record are gone');
} finally { await plain.close(); }

console.log('-- screen');
const trophy = await src('client/src/stage3/Trophy.jsx'), plat = await src('client/src/stage3/platform.js');
ok(/board\.tierName/.test(trophy) && /board\.moved/.test(trophy) && /role="status"/.test(trophy), 'the Trophy room shows the league name and the move message as a status line');
ok(/s3-sr[^>]*>\{r\.zone === 'promote'/.test(trophy) && /aria-hidden="true">\{r\.zone === 'promote'/.test(trophy), 'the up and down places are also written for screen readers (not colour only)');
ok(/starts again every Monday/.test(trophy) && /go up a league on Monday/.test(trophy), 'the text says what happens on Monday');
ok(/board\.movesUp && board\.movesDown/.test(trophy) && /Nobody moves up or down in this league until it has more than/.test(trophy) && /This is the top league\. The players at the bottom go down/.test(trophy), 'the text depends on the league: top, bottom, middle, or too small to move anyone');
ok(/tierName: 'Bronze'/.test(plat), 'the preview table (no server) is a Bronze league');

if (failures) { console.error(`\nPack 18 tests FAILED (${failures}).`); process.exit(1); }
console.log('\nPack 18 tests passed.');
process.exit(0);
