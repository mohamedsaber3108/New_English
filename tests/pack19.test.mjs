// Pack 19 (D3): the audience builder. A broadcast can go to a custom audience made of up to six rules.
import {readFile} from 'node:fs/promises';
import {createDb} from '../server/db/index.js';
import * as repo from '../server/db/repo.js';
import {createStage3} from '../server/stage3/service.js';
import {cleanAudience, compileAudience, describeAudience, AUDIENCE_FIELDS, AUDIENCE_MAX_RULES} from '../server/stage3/audience.js';
import {expandKeys} from './i18n-source.mjs';

let failures = 0;
const ok = (c, m) => { if (c) console.log('  PASS:', m); else { console.error('  FAIL:', m); failures++; } };
const src = async p => { const t = await readFile(new URL('../' + p, import.meta.url), 'utf8'); return /^client\/src\/.*\.jsx$/.test(p) ? expandKeys(t) : t; }; // screens: the texts put back in place of t('key')
const throws = f => { try { f(); } catch (e) { return e; } return null; };
const rule = (field, op, value) => ({field, op, value});

console.log('-- checking what the team enters');
ok(cleanAudience(undefined) === 'all' && cleanAudience('active') === 'active' && cleanAudience('subscribers') === 'subscribers', 'the three fixed audiences still work, and nothing means everyone');
const good = cleanAudience({match: 'any', rules: [{...rule('xp', 'gte', 100), extra: 'x'}, rule('plan', 'is', 'free')], also: 1});
ok(good.match === 'any' && good.rules.length === 2 && !('extra' in good.rules[0]) && !('also' in good), 'a custom audience keeps only the known parts');
ok(cleanAudience({rules: [rule('xp', 'lte', 0)]}).match === 'all', 'the default is "all of these rules"');
const bads = [
  ['everyone; --', /audience/], [5, /audience/], [[], /audience/], [{rules: []}, /at least one/], [{}, /at least one/], [{rules: 'x'}, /at least one/],
  [{match: 'both', rules: [rule('xp', 'gte', 1)]}, /match/],
  [{rules: Array.from({length: AUDIENCE_MAX_RULES + 1}, () => rule('xp', 'gte', 1))}, /at most 6/],
  [{rules: [null]}, /must be/], [{rules: ['xp']}, /must be/],
  [{rules: [rule('email', 'gte', 1)]}, /unknown field/], [{rules: [rule('__proto__', 'gte', 1)]}, /unknown field/], [{rules: [rule('constructor', 'gte', 1)]}, /unknown field/], [{rules: [rule('toString', 'gte', 1)]}, /unknown field/], [{rules: [rule(['xp'], 'gte', 1)]}, /unknown field/],
  [{rules: [rule('xp', 'is', 1)]}, /takes at least or at most/], [{rules: [rule('xp', 'gt', 1)]}, /takes/], [{rules: [rule('plan', 'gte', 'free')]}, /takes is/],
  [{rules: [rule('xp', 'gte', '30')]}, /whole number/], [{rules: [rule('xp', 'gte', 2.5)]}, /whole number/], [{rules: [rule('xp', 'gte', -1)]}, /whole number/], [{rules: [rule('xp', 'gte', NaN)]}, /whole number/], [{rules: [rule('xp', 'gte', Infinity)]}, /whole number/], [{rules: [rule('lastActive', 'gte', 3651)]}, /0 to 3650/], [{rules: [rule('xp', 'gte', null)]}, /whole number/], [{rules: [rule('xp', 'gte', [5])]}, /whole number/],
  [{rules: [rule('plan', 'is', 'gold')]}, /subscriber or free/], [{rules: [rule('plan', 'is', 5)]}, /subscriber or free/]
];
ok(bads.every(([v, re]) => { const e = throws(() => cleanAudience(v)); return e && e.status === 400 && re.test(e.message); }), `${bads.length} kinds of bad input are refused with a 400 and a clear message`);
ok(describeAudience(good) === 'Total XP at least 100 XP or Plan is free' && describeAudience('subscribers') === 'Current subscribers' && describeAudience(cleanAudience({rules: [rule('lastActive', 'gte', 30), rule('accountAge', 'lte', 7)]})) === 'Days since last practice at least 30 and Days since sign-up at most 7', 'the audience is described in plain words');

console.log('-- the SQL');
const c = compileAudience({match: 'all', rules: [rule('lastActive', 'gte', 3333), rule('xp', 'lte', 8888), rule('accountAge', 'gte', 2999), rule('plan', 'is', 'subscriber')]}, 5, 1234567890123);
ok(c.params.join() === '3333,8888,2999,1234567890123' && /\$5::numeric/.test(c.where) && /\$6::numeric/.test(c.where) && /\$7::numeric/.test(c.where) && /\$8::bigint/.test(c.where), 'every value is a numbered parameter, counted from the start number given');
ok(!/3333|8888|2999|1234567890123/.test(c.where), 'no value is written into the query text');
ok(/^WHERE status = 'active' AND \(.+ AND .+ AND .+ AND .+\)$/s.test(c.where) && /^WHERE status = 'active' AND \(.+ OR .+\)$/s.test(compileAudience({match: 'any', rules: [rule('xp', 'gte', 1), rule('xp', 'lte', 9)]}).where), 'all-of joins with AND, any-of with OR, and the whole group is in brackets');
ok(/NOT EXISTS/.test(compileAudience({rules: [rule('plan', 'is', 'free')]}).where) && !/NOT EXISTS/.test(compileAudience({rules: [rule('plan', 'is', 'subscriber')]}).where), 'free means no current plan');
ok(throws(() => compileAudience('all')), 'a fixed audience is not compiled here');
const hostile = throws(() => compileAudience({rules: [{field: 'xp; DELETE', op: 'gte', value: 1}]}));
ok(hostile && hostile.status === 400, 'a hostile field name is refused before any SQL is built');

console.log('-- database');
const db = await createDb({databaseUrl: '', dataDir: 'memory://'});
try {
  const s3 = createStage3(repo);
  // a: new, no activity.  b: 40 days old, 500 XP, last practice 3 days ago.  c: 100 days old, 50 XP, last practice 60 days ago.
  // d: 10 days old, 900 XP, practised today, subscriber.  e: suspended (never reached).  f: old subscriber, never practised.
  const users = [['a', 1], ['b', 40], ['c', 100], ['d', 10], ['e', 5], ['f', 200]];
  for (const [id, age] of users) await db.query("INSERT INTO users (id, email, name, password, created_at, status) VALUES ($1, $2, $3, 'x', now() - ($4 || ' days')::interval, $5)", [id, id + '@x.test', 'Name' + id + ' Last', String(age), id === 'e' ? 'suspended' : 'active']);
  const act = (id, user, daysAgo, xp) => db.query("INSERT INTO learning_activities (id, user_id, client_id, kind, ref, title, skill, words, summary, metrics, xp, day, created_at) VALUES ($1,$2,null,'writing','writing','W','Writing','[]'::jsonb,'','{}'::jsonb,$3,'2026-01-01', now() - ($4 || ' days')::interval)", [id, user, xp, String(daysAgo)]);
  await act('b1', 'b', 3, 300); await act('b2', 'b', 20, 200); await act('c1', 'c', 60, 50); await act('d1', 'd', 0, 900); await act('e1', 'e', 1, 999);
  for (const u of ['d', 'f']) await db.query("INSERT INTO entitlements (user_id, language, plan, expires_at) VALUES ($1, 'en', 'plus', $2)", [u, Date.now() + 30 * 86400000]);
  const reach = async a => (await s3.broadcastPreview(db, {audience: a})).count;
  const names = async a => (await db.query(`SELECT id FROM users ${compileAudience(a).where} ORDER BY id`, compileAudience(a).params)).rows.map(r => r.id).join('');
  ok(await names({rules: [rule('lastActive', 'gte', 30)]}) === 'acf', 'inactive for 30 days or more: a (never), c (60 days) and f (never); not the suspended one');
  ok(await names({rules: [rule('lastActive', 'lte', 7)]}) === 'bd', 'practised in the last 7 days: b and d');
  ok(await names({rules: [rule('xp', 'gte', 500)]}) === 'bd', 'at least 500 XP: b (500) and d (900); the suspended learner with 999 is out');
  ok(await names({rules: [rule('xp', 'lte', 0)]}) === 'af', 'at most 0 XP: the two who never practised');
  ok(await names({rules: [rule('accountAge', 'lte', 14)]}) === 'ad', 'signed up in the last 14 days: a and d');
  ok(await names({rules: [rule('plan', 'is', 'subscriber')]}) === 'df' && await names({rules: [rule('plan', 'is', 'free')]}) === 'abc', 'plan: subscribers d and f; free a, b and c');
  ok(await names({match: 'all', rules: [rule('plan', 'is', 'free'), rule('lastActive', 'gte', 30)]}) === 'ac', 'free AND inactive for 30 days: a and c');
  ok(await names({match: 'any', rules: [rule('xp', 'gte', 800), rule('accountAge', 'gte', 150)]}) === 'df', 'high XP OR very old account: d and f');
  ok(await reach('all') === 5 && await reach('subscribers') === 2 && await reach('active') === 2, 'the fixed audiences count as before (suspended learners are never counted)');
  const pv = await s3.broadcastPreview(db, {audience: {match: 'all', rules: [rule('plan', 'is', 'free'), rule('lastActive', 'gte', 30)]}, withSample: true});
  ok(pv.count === 2 && pv.sample.length === 2 && pv.sample.every(n => /^Name[a-z]$/.test(n)) && pv.audience.rules.length === 2, 'the preview counts a custom audience and shows first names only');
  let pe = null; try { await s3.broadcastPreview(db, {audience: {rules: [rule('email', 'gte', 1)]}}); } catch (e) { pe = e; }
  ok(pe && pe.status === 400, 'the preview refuses a bad custom audience with a 400');

  console.log('-- sending');
  const custom = {match: 'all', rules: [rule('plan', 'is', 'free'), rule('lastActive', 'gte', 30)]};
  const sent = await s3.broadcast(db, {title: 'We miss you', body: 'Come back for a quick lesson.', audience: custom});
  const got = (await db.query("SELECT user_id FROM learner_messages WHERE source = 'broadcast' ORDER BY user_id")).rows.map(r => r.user_id).join('');
  ok(sent.sent === 2 && got === 'ac', 'only the two learners who match get the message');
  const again = await s3.broadcast(db, {title: 'We miss you', body: 'Come back for a quick lesson.', audience: {rules: [...custom.rules], match: 'all', extra: 'ignored'}});
  ok(again.sent === 0 && again.id === sent.id, 'sending the same custom audience again the same day sends nothing new (same key even when the object has a different shape)');
  const other = await s3.broadcast(db, {title: 'We miss you', body: 'Come back for a quick lesson.', audience: {match: 'all', rules: [rule('plan', 'is', 'free')]}});
  ok(other.id !== sent.id && other.sent === 3, 'a different audience is a different broadcast, so all three free learners (a, b, c) get this one');
  let se = null; try { await s3.broadcast(db, {title: 'Nope nope', body: 'Bad audience here.', audience: {rules: []}}); } catch (e) { se = e; }
  ok(se && se.status === 400 && (await db.query("SELECT count(*)::int AS n FROM learner_messages WHERE title = 'Nope nope'")).rows[0].n === 0, 'a bad audience sends nothing');
  // paging: more learners than one batch, with a custom audience (the cursor placeholder follows the audience values)
  await db.query("INSERT INTO users (id, email, name, password, created_at) SELECT 'z' || lpad(g::text, 5, '0'), 'z' || g || '@x.test', 'Zed', 'x', now() FROM generate_series(1, 5600) g");
  const big = await s3.broadcast(db, {title: 'To the new ones', body: 'Welcome aboard, friends.', audience: {rules: [rule('accountAge', 'lte', 2), rule('xp', 'lte', 0)]}});
  ok(big.sent === 5600 + 1 && big.reached === 5600 + 1, 'a custom audience larger than one batch of 5000 is sent in pages with nobody missed or doubled (5600 new learners plus a)');
} finally { await db.close(); }

console.log('-- routes and screen');
const routes = await src('server/stage3/admin-routes.js'), ui = await src('client/src/AdminControl.jsx');
ok(/req\.query\.custom/.test(routes) && /audienceText: describeAudience\(aud\)/.test(routes) && /audience: aud, audienceText/.test(routes) && !/audience: b\.audience/.test(routes), 'the preview reads a custom audience; the audit log records the cleaned audience (never the raw request) and its plain words');
ok(/<option value="custom">Custom \(build your own\)<\/option>/.test(ui) && /<AudienceBuilder value=\{f\.custom\}/.test(ui) && /aria-label=\{`Rule \$\{i \+ 1\} field`\}/.test(ui) && /aria-label=\{`Remove rule \$\{i \+ 1\}`\}/.test(ui) && /role="alert"/.test(ui), 'the Broadcast screen has a custom audience with labelled rule boxes and an error line');
ok(Object.keys(AUDIENCE_FIELDS).length === 4, 'four things to build an audience from');

if (failures) { console.error(`\nPack 19 tests FAILED (${failures}).`); process.exit(1); }
console.log('\nPack 19 tests passed.');
process.exit(0);
