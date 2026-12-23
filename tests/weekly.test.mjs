// K4 tests: the weekly progress email (who gets it, once a week, consent, signed unsubscribe). Fake mailer, memory database.
import express from 'express';
import {randomUUID} from 'node:crypto';
import {createDb} from '../server/db/index.js';
import * as repo from '../server/db/repo.js';
import {weeklyEnabled, weeklySecret, unsubscribeToken, readUnsubscribeToken, weekRange, weeklyCandidates, weeklyEmail, runWeekly, weeklyRouter} from '../server/weekly.js';

let failures = 0;
const ok = (c, m) => { if (c) console.log('  PASS:', m); else { console.error('  FAIL:', m); failures++; } };
const SECRET = 'a-test-secret-of-at-least-24-chars';
const ENV = {WEEKLY_EMAIL: 'on', WEEKLY_EMAIL_SECRET: SECRET, SITE_ORIGIN: 'https://learn.example.com'};
const NOW = Date.parse('2026-12-21T09:00:00Z'); // a Monday

console.log('-- switches and token');
ok(!weeklyEnabled({}) && weeklyEnabled({WEEKLY_EMAIL: 'on'}) && !weeklyEnabled({WEEKLY_EMAIL: 'true'}), 'off unless WEEKLY_EMAIL=on');
ok(weeklySecret({}) === '' && weeklySecret({WEEKLY_EMAIL_SECRET: 'short'}) === '' && weeklySecret(ENV) === SECRET, 'the secret must be 24 characters or more');
const tok = unsubscribeToken('user-1', SECRET);
ok(readUnsubscribeToken(tok, SECRET) === 'user-1', 'a token reads back to its learner');
ok(readUnsubscribeToken(tok, 'another-secret-of-24-characters-x') === null, 'a token from another secret is refused');
ok(readUnsubscribeToken(unsubscribeToken('user-2', SECRET).replace(/^[^.]+/, tok.split('.')[0]), SECRET) === null, 'a token with another learner id is refused');
ok(readUnsubscribeToken('', SECRET) === null && readUnsubscribeToken('a.b.c', SECRET) === null && readUnsubscribeToken(tok, '') === null && readUnsubscribeToken('x'.repeat(400), SECRET) === null && readUnsubscribeToken(undefined, SECRET) === null, 'empty, odd and oversized tokens are refused');
const wr = weekRange(NOW);
ok(wr.from === '2026-12-14' && wr.to === '2026-12-20' && wr.key === '2026-12-14', 'on Monday the week is the Monday to Sunday just finished');

console.log('-- the email');
{
  const e = weeklyEmail({name: 'Sara <b>Ali', stats: {days: 5, activities: 9, xp: 120}, unsubscribeUrl: 'https://x.test/u?t=1&a=2', appUrl: 'https://x.test'});
  ok(/[\u0600-\u06FF]/.test(e.text) && e.text.includes('Learning days: 5 of 7') && e.text.includes('XP earned: 120'), 'Arabic and English are both in it, with the numbers');
  ok(e.text.includes('https://x.test/u?t=1&a=2') && e.html.includes('&amp;a=2'), 'the unsubscribe link is in text and in html (escaped)');
  ok(!e.html.includes('<b>') && e.html.includes('dir="rtl"') && e.html.includes('dir="ltr"'), 'the name is escaped and both directions are set');
  ok(weeklyEmail({name: 'A', stats: {days: 1, activities: 1, xp: 1}, unsubscribeUrl: 'u'}).text.includes('Start today'), 'a quiet week gets a gentle line');
}

console.log('-- who gets it');
const db = await createDb({databaseUrl: '', dataDir: 'memory://'});
try {
  const mk = (id, extra = {}) => db.tx(q => repo.users.create(q, {id, email: `${id}@example.com`, name: `Learner ${id}`, password: 'x', emailVerified: true, ...extra}));
  const act = (userId, day, xp = 10, kind = 'coach') => db.query(`INSERT INTO learning_activities (id, user_id, kind, title, skill, xp, day) VALUES ($1,$2,$3,'t','s',$4,$5)`, [randomUUID(), userId, kind, xp, day]);
  await mk('active'); await mk('unverified', {emailVerified: false}); await mk('reminders-off', {preferences: {product: true, learning: false, marketing: false}});
  await mk('unsub'); await mk('idle'); await mk('old'); await mk('legacy-only'); await mk('banned', {status: 'suspended'});
  for (const [u, d, x] of [['active', '2026-12-14', 10], ['active', '2026-12-16', 20], ['active', '2026-12-16', 5], ['unverified', '2026-12-15', 10], ['reminders-off', '2026-12-15', 10], ['unsub', '2026-12-15', 10], ['old', '2026-12-10', 10], ['banned', '2026-12-15', 10], ['active', '2026-12-21', 99]]) await act(u, d, x);
  await act('legacy-only', '2026-12-15', 10, 'legacy');
  await db.query("INSERT INTO meta (key, value) VALUES ($1, 'true'::jsonb)", ['weekly-unsub:unsub']);
  const c = await weeklyCandidates(db, {from: wr.from, to: wr.to});
  ok(c.length === 1 && c[0].id === 'active', 'only the active, verified, reminding, subscribed learner with activity this week');
  ok(c[0].activities === 3 && c[0].xp === 35 && c[0].days === 2, 'the week counts only its own days (3 activities, 35 XP, 2 days; today is left out)');

  console.log('-- the run');
  const sent = [];
  const mailer = {enabled: true, send: async m => { sent.push(m); return {ok: true}; }};
  ok((await runWeekly({db, mailer, env: {}, now: NOW})).skipped === 'off', 'off: nothing is sent');
  ok((await runWeekly({db, mailer, env: {WEEKLY_EMAIL: 'on', SITE_ORIGIN: ENV.SITE_ORIGIN}, now: NOW})).skipped === 'no_secret', 'no secret: nothing is sent');
  ok((await runWeekly({db, mailer: {enabled: false}, env: ENV, now: NOW})).skipped === 'no_mailer', 'no mailer: nothing is sent');
  ok((await runWeekly({db, mailer, env: {...ENV, SITE_ORIGIN: 'learn'}, now: NOW})).skipped === 'no_origin', 'no site address: nothing is sent');
  const r1 = await runWeekly({db, mailer, env: ENV, now: NOW});
  ok(r1.sent === 1 && r1.failed === 0 && sent.length === 1 && sent[0].to === 'active@example.com', 'one email goes to the one eligible learner');
  const link = /https:\/\/learn\.example\.com\/api\/unsubscribe\/weekly\?t=([^\s"&]+)/.exec(sent[0].text);
  ok(link && readUnsubscribeToken(link[1], SECRET) === 'active', 'its unsubscribe link carries a valid token for that learner');
  const r2 = await runWeekly({db, mailer, env: ENV, now: NOW + 3600000});
  ok(r2.sent === 0 && r2.alreadySent === 1 && sent.length === 1, 'a second run in the same week sends nothing');
  const next = await runWeekly({db, mailer, env: ENV, now: NOW + 7 * 86400000});
  ok(next.candidates === 1 && next.sent === 1 && sent.length === 2 && sent[1].text.includes('XP earned: 99'), 'the next week is a new week: the learner gets that week\'s numbers (99 XP from 21 December)');

  const failing = {enabled: true, send: async () => ({ok: false, error: 'ses_http_403'})};
  await db.query("DELETE FROM meta WHERE key LIKE 'weekly-email:%'");
  const f = await runWeekly({db, mailer: failing, env: ENV, now: NOW});
  ok(f.failed === 1 && f.sent === 0, 'a failed send is counted');
  const again = await runWeekly({db, mailer, env: ENV, now: NOW});
  ok(again.sent === 1, 'after a failure the claim is released and the next run tries again');
  const throwing = {enabled: true, send: async () => { throw new Error('boom'); }};
  await db.query("DELETE FROM meta WHERE key LIKE 'weekly-email:%'");
  ok((await runWeekly({db, mailer: throwing, env: ENV, now: NOW})).failed === 1, 'a mailer that throws is a failed send, not a crash');

  console.log('-- unsubscribe route');
  const app = express(); app.use('/api', weeklyRouter({db: async () => db}, {env: ENV}));
  const srv = await new Promise(r => { const x = app.listen(0, '127.0.0.1', () => r(x)); });
  const base = `http://127.0.0.1:${srv.address().port}/api/unsubscribe/weekly`;
  const t = unsubscribeToken('active', SECRET);
  const g = await fetch(`${base}?t=${t}`);
  const gh = await g.text();
  ok(g.status === 200 && gh.includes('<form method="post"') && /noindex/.test(gh), 'GET shows a confirm page (and changes nothing)');
  ok((await db.query("SELECT 1 FROM meta WHERE key = 'weekly-unsub:active'")).rows.length === 0, 'GET alone did not unsubscribe');
  ok((await fetch(`${base}?t=bad`)).status === 404 && (await fetch(base)).status === 404, 'a bad or missing token is a 404');
  ok((await fetch(base, {method: 'POST', headers: {'content-type': 'application/x-www-form-urlencoded'}, body: 't=bad'})).status === 404, 'POST with a bad token is a 404');
  const p = await fetch(base, {method: 'POST', headers: {'content-type': 'application/x-www-form-urlencoded'}, body: 't=' + encodeURIComponent(t)});
  ok(p.status === 200 && (await p.text()).includes('Done'), 'POST with a valid token unsubscribes');
  ok((await weeklyCandidates(db, {from: wr.from, to: wr.to})).length === 0, 'after that the learner is no longer a candidate');
  ok((await fetch(base, {method: 'POST', headers: {'content-type': 'application/x-www-form-urlencoded'}, body: 't=' + encodeURIComponent(t)})).status === 200, 'unsubscribing twice is fine');
  srv.close();
  const offApp = express(); offApp.use('/api', weeklyRouter({db: async () => db}, {env: {}}));
  const offSrv = await new Promise(r => { const x = offApp.listen(0, '127.0.0.1', () => r(x)); });
  ok((await fetch(`http://127.0.0.1:${offSrv.address().port}/api/unsubscribe/weekly?t=${t}`)).status === 404, 'when WEEKLY_EMAIL is off the pages answer 404');
  offSrv.close();
} finally { await db.close(); }

console.log(failures ? `\n${failures} FAILED` : '\nAll weekly email tests passed.');
process.exit(failures ? 1 : 0);
