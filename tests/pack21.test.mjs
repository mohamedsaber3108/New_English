// Pack 21 (D23): "view as the learner", read only.
import {readFile} from 'node:fs/promises';
import {createDb} from '../server/db/index.js';
import * as repo from '../server/db/repo.js';
import {createStage3} from '../server/stage3/service.js';
import {expandKeys} from './i18n-source.mjs';

let failures = 0;
const ok = (c, m) => { if (c) console.log('  PASS:', m); else { console.error('  FAIL:', m); failures++; } };
const src = async p => { const t = await readFile(new URL('../' + p, import.meta.url), 'utf8'); return /^client\/src\/.*\.jsx$/.test(p) ? expandKeys(t) : t; }; // screens: the texts put back in place of t('key')

const db = await createDb({databaseUrl: '', dataDir: 'memory://'});
try {
  const s3 = createStage3(repo);
  const week = s3.leagueWeek();
  const mk = async (id, name) => db.query("INSERT INTO users (id, email, name, password, created_at) VALUES ($1, $2, $3, 'x', now())", [id, id + '@secret.test', name]);
  const act = (id, user, day, xp, kind = 'writing', ref = 'writing') => db.query("INSERT INTO learning_activities (id, user_id, client_id, kind, ref, title, skill, words, summary, metrics, xp, day, created_at) VALUES ($1,$2,null,$4,$5,'W','Writing','[]'::jsonb,'','{}'::jsonb,$3,$6,now())", [id, user, xp, kind, ref, day]);
  await mk('s1', '<b>Sara</b> Ali'); await mk('s2', 'Omar Said'); await mk('s3', 'Nour Hany');
  await act('a1', 's1', week.start, 60); await act('a2', 's2', week.start, 90); await act('a3', 's3', week.start, 10);
  await db.query("INSERT INTO learner_messages (id, user_id, source, period_key, title, body, tone) VALUES ('m1', 's1', 'broadcast', 'k1', 'Hello there', 'Welcome to the site.', 'info'), ('m2', 's2', 'broadcast', 'k1', 'Other person', 'Not for s1.', 'info')");

  console.log('-- what the view carries');
  const v = await s3.asLearner(db, 's1');
  ok(v.learner.id === 's1' && v.learner.name === 'bSara/b Ali', 'the name is shown without markup characters')
  ok(!('email' in v.learner) && !('phone' in v.learner) && !JSON.stringify(v).includes('@secret.test'), 'no email or phone is returned');
  ok(v.me.stats.xp === 60 && v.me.level.level >= 1 && v.me.ring.goal > 0 && v.me.achievements.length > 0, 'level, daily ring and achievements are the same numbers the learner sees');
  const mine = await s3.learnerStats(db, 's1', await s3.control(db));
  ok(JSON.stringify(v.me) === JSON.stringify(mine), 'the numbers are exactly what the learner screen gets (same function)');
  ok(v.messages.length === 1 && v.messages[0].title === 'Hello there' && v.messages[0].read === false, 'only this learner\'s own messages, with their read state');
  ok(v.enginesOn.includes('situations') && Array.isArray(v.enginesOff) && v.enginesOn.every(e => !v.enginesOff.includes(e)), 'the parts that are on and off are listed');
  ok(v.league && v.league.tierName === 'Bronze' && v.league.rank === 2 && v.league.size === 3 && v.league.weekXp === 60 && v.league.zone === 'stay', 'league: Bronze, place 2 of 3 with 60 XP (the middle of a small league)');
  const none = await s3.asLearner(db, 's3');
  ok(none.league.rank === 3 && none.league.weekXp === 10, 'another learner sees their own place');
  await mk('s4', 'Quiet One');
  ok((await s3.asLearner(db, 's4')).league.rank === null && (await s3.asLearner(db, 's4')).league.weekXp === 0, 'someone with no XP this week is not in the table');
  let e404 = null; try { await s3.asLearner(db, 'nobody'); } catch (e) { e404 = e; }
  ok(e404 && e404.status === 404, 'an unknown learner is a 404');
  let e404b = null; try { await s3.asLearner(db, undefined); } catch (e) { e404b = e; }
  ok(e404b && e404b.status === 404, 'a missing id is a 404');
  ok((await s3.asLearner(db, "s1' OR '1'='1").catch(e => e.status)) === 404, 'an id that looks like SQL is just an unknown id');

  console.log('-- A/B group: it shows the learner\'s numbers and records nothing');
  {
    const X = s3.experiments, actor = {type: 'admin', id: 'a1'}, ctl0 = await s3.control(db);
    const draft = await X.create(db, {input: {name: 'Bigger goal', engine: 'gamification', param: 'dailyGoalXp', value: ctl0.engines.gamification.dailyGoalXp + 100, split: 50}, by: 'a@x', reason: 'view test', actor});
    await X.start(db, draft.id, {reason: 'go', actor});
    X.invalidate?.();
    // The split depends on the test's own random id, so use many learners: with 40 the chance that all land in one group is 1 in 5e11.
    for (let i = 0; i < 40; i++) await mk('ab' + i, 'Group Test ' + i);
    const ids = Array.from({length: 40}, (_, i) => 'ab' + i), goals = new Set(), plain = ctl0.engines.gamification.dailyGoalXp;
    for (const id of ids) goals.add((await s3.asLearner(db, id)).me.ring.goal);
    const exposed0 = Number((await db.query('SELECT count(*) AS n FROM experiment_exposures')).rows[0].n);
    for (const id of ids) await s3.asLearner(db, id);
    ok(Number((await db.query('SELECT count(*) AS n FROM experiment_exposures')).rows[0].n) === exposed0 && exposed0 === 0, 'with a test running, looking at learners records no exposure');
    ok(goals.size === 2 && goals.has(plain) && goals.has(plain + 100), `the daily goal shown is the one the learner gets: both groups appear among 40 learners (${[...goals].join(' and ')})`);
    await X.stop(db, draft.id, {reason: 'done', actor});
    X.invalidate?.();
  }
  console.log('-- league: it shows the stored league and settles nothing');
  {
    await db.query("INSERT INTO league_tiers (user_id, tier, changed_week, moved) VALUES ('s2', 2, $1, 1)", [week.start]);
    const v2 = await s3.asLearner(db, 's2');
    ok(v2.league.tierName === 'Gold' && v2.league.moved === 'up' && v2.league.rank === 1 && v2.league.size === 1, 'a learner in Gold sees Gold, moved up, and their place in the Gold league');
    ok((await db.query('SELECT count(*) AS n FROM league_settlements')).rows[0].n == 0, 'and no week was settled by looking (the week before this one is still unsettled)');
  }

  console.log('-- it only reads');
  const count = async t => Number((await db.query(`SELECT count(*) AS n FROM ${t}`)).rows[0].n);
  const before = {settle: await count('league_settlements'), tiers: await count('league_tiers'), unread: Number((await db.query('SELECT count(*) AS n FROM learner_messages WHERE read_at IS NULL')).rows[0].n), exp: await count('experiment_exposures'), acts: await count('learning_activities'), msgs: await count('learner_messages')};
  for (const id of ['s1', 's2', 's3', 's4']) await s3.asLearner(db, id);
  const after = {settle: await count('league_settlements'), tiers: await count('league_tiers'), unread: Number((await db.query('SELECT count(*) AS n FROM learner_messages WHERE read_at IS NULL')).rows[0].n), exp: await count('experiment_exposures'), acts: await count('learning_activities'), msgs: await count('learner_messages')};
  ok(JSON.stringify(before) === JSON.stringify(after), 'looking does not settle a league week, record an A/B exposure, mark a message read or add anything');
  const svc = await src('server/stage3/service.js');
  ok(/league: g\.enabled && g\.leaderboard \? await leagueStanding\(q, u\.id, g\) : null/.test(svc), 'the league part is null when the leaderboard is switched off')
} finally { await db.close(); }

console.log('-- screen and routes');
const ui = await src('client/src/AdminAsLearner.jsx'), admin = await src('client/src/Admin.jsx'), routes = await src('server/stage3/admin-routes.js'), mods = await src('server/modules.js');
ok(/role="status"><b>Read-only view of what/.test(ui) && /Opening this view is recorded in the audit log/.test(ui), 'the view says it is read only and recorded');
ok(!/method: '(POST|PUT|PATCH|DELETE)'/.test(ui) && !/adminApi\([^)]*,\s*\{/.test(ui), 'the view makes no write call');
ok(/<AsLearnerView id=\{u\.id\}/.test(admin) && /View as this learner/.test(admin), 'the Users screen has the button');
ok(/'GET \/admin\/users\/:id\/as-learner': 'users\.read'/.test(routes) && /requireAdmin\('users\.read'\)/.test(routes.slice(routes.indexOf("as-learner'")) ) && /event: 'admin_viewed_learner'/.test(routes) && /GET \/admin\/users\/:id\/as-learner/.test(mods), 'the route needs users.read, is audited and is in the module registry');

if (failures) { console.error(`\nPack 21 tests FAILED (${failures}).`); process.exit(1); }
console.log('\nPack 21 tests passed.');
process.exit(0);
