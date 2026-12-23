// STATUS 4.8 tests: referral codes and the free week. Memory database, no network.
import express from 'express';
import {readFile} from 'node:fs/promises';
import {createDb} from '../server/db/index.js';
import * as repo from '../server/db/repo.js';
import {referralsEnabled, newCode, cleanCode, codeFor, summary, redeem, rewardOnPayment, referralsRouter, REWARD_DAYS, MAX_REWARDS, MAX_BAD_TRIES_PER_DAY} from '../server/referrals.js';

let failures = 0;
const ok = (c, m) => { if (c) console.log('  PASS:', m); else { console.error('  FAIL:', m); failures++; } };
const DAY = 86400000, ON = {REFERRALS: 'on'};

console.log('-- codes');
ok(!referralsEnabled({}) && referralsEnabled(ON) && !referralsEnabled({REFERRALS: 'true'}), 'off unless REFERRALS=on');
ok(/^[A-HJ-NP-Z2-9]{8}$/.test(newCode()) && new Set(Array.from({length: 50}, () => newCode())).size > 45, 'codes are 8 characters without 0, 1, I or O, and differ');
ok(cleanCode(' ab-cd 2345x ') === 'ABCD2345' && cleanCode(undefined) === '' && cleanCode('<script>') === 'SCRIPT', 'cleanCode keeps only valid characters, 8 at most');

const db = await createDb({databaseUrl: '', dataDir: 'memory://'});
try {
  const mk = (id, extra = {}) => db.tx(q => repo.users.create(q, {id, email: `${id}@example.com`, name: `Name ${id} Last`, password: 'x', emailVerified: true, ...extra}));
  const U = id => ({id, name: id});
  const ent = async id => (await db.query("SELECT plan, expires_at, source, order_reference FROM entitlements WHERE user_id = $1 AND language = 'English'", [id])).rows[0];
  const NOW = Date.now();
  await mk('ana'); await mk('ben'); await mk('cy'); await mk('old', {createdAt: new Date(NOW - 30 * DAY).toISOString()});
  const payFor = (userId, ref, opts) => db.tx(async q => { await repo.entitlements.set(q, userId, 'English', {plan: 'plus', expiresAt: NOW + 30 * DAY, orderReference: ref, source: 'payment'}); return rewardOnPayment(q, userId, {language: 'English', reference: ref}, opts); });

  console.log('-- migration 029');
  const names = async () => (await db.query("SELECT table_name FROM information_schema.tables WHERE table_schema='public'")).rows.map(r => r.table_name);
  ok(db.applied.includes('029_referrals.sql') && (await names()).includes('referrals') && (await names()).includes('referral_codes'), 'migration 029 creates both tables');

  console.log('-- code and redeem');
  const code = await codeFor(db, 'ana');
  ok(/^[A-Z2-9]{8}$/.test(code) && await codeFor(db, 'ana') === code, 'a learner gets one stable code');
  const bcode = await codeFor(db, 'ben');
  ok(bcode !== code, 'two learners have different codes');
  const err = async fn => { try { await fn(); return null; } catch (e) { return e; } };
  ok((await err(async () => redeem(db, U('ben'), bcode)))?.status === 400, 'your own code is refused');
  ok((await err(async () => redeem(db, U('ben'), 'short')))?.status === 400, 'a short code is refused');
  ok((await err(async () => redeem(db, U('ben'), 'AAAAAAAA')))?.status === 404, 'an unknown code is refused');
  ok((await err(async () => redeem(db, U('old'), code)))?.status === 409, 'an account older than 14 days cannot use a code');
  const r1 = await redeem(db, U('ben'), code.toLowerCase());
  ok(r1.ok === true, 'a new learner redeems a code (lower case is fine)');
  ok((await err(async () => redeem(db, U('ben'), await codeFor(db, 'cy'))))?.status === 409, 'a learner can use only one code');
  ok((await db.query('SELECT referrer_id FROM referrals WHERE referred_id = $1', ['ben'])).rows[0].referrer_id === 'ana', 'the referral is saved: ben was referred by ana');
  const s0 = await summary(db, 'ana');
  ok(s0.code === code && s0.invited === 1 && s0.rewarded === 0 && s0.friends[0].name === 'Name' && !JSON.stringify(s0).includes('example.com'), 'the sender sees a count and a first name only, no email');

  console.log('-- tries limit');
  await mk('dd');
  for (let i = 0; i < MAX_BAD_TRIES_PER_DAY; i++) await err(async () => redeem(db, U('dd'), 'AAAAAAAA'));
  ok((await err(async () => redeem(db, U('dd'), code)))?.status === 429, `after ${MAX_BAD_TRIES_PER_DAY} bad tries in a day the learner is stopped (429)`);

  console.log('-- reward');
  await db.tx(q => repo.entitlements.set(q, 'ana', 'English', {plan: 'essential', expiresAt: NOW + 10 * DAY, orderReference: 'ord-ana', source: 'payment'}));
  const offRes = await payFor('ben', 'ord-ben', {env: {}, now: () => NOW});
  ok(offRes.rewarded === false && offRes.reason === 'off' && (await ent('ana')).order_reference === 'ord-ana' && Number((await ent('ana')).expires_at) === NOW + 10 * DAY, 'REFERRALS off: no reward');
  const bad = await db.tx(async q => { await repo.entitlements.set(q, 'ben', 'English', {plan: 'plus', expiresAt: NOW + 30 * DAY, source: 'payment'}); return rewardOnPayment({query: (sql, p) => /UPDATE referrals/.test(sql) ? Promise.reject(new Error('boom')) : q.query(sql, p)}, 'ben', {language: 'English', reference: 'ord-x'}, {env: ON, now: () => NOW}); });
  ok(bad.rewarded === false && bad.reason === 'error' && Number((await ent('ana')).expires_at) === NOW + 10 * DAY, 'a failure inside the reward is rolled back and the payment transaction survives');
  ok((await ent('ben')).plan === 'plus', "the buyer's own entitlement was saved even though the reward failed");
  const res = await payFor('ben', 'ord-ben', {env: ON, now: () => NOW});
  ok(res.rewarded === true && res.referrerId === 'ana' && res.days === REWARD_DAYS, 'REFERRALS on: ana is rewarded');
  const a1 = await ent('ana');
  ok(Number(a1.expires_at) === NOW + (10 + REWARD_DAYS) * DAY && a1.plan === 'essential' && a1.order_reference === 'ord-ana' && a1.source === 'payment', 'ana gets 7 more days on her own plan, her order link is kept');
  const again = await payFor('ben', 'ord-ben-2', {env: ON, now: () => NOW});
  ok(again.rewarded === false && again.reason === 'none' && Number((await ent('ana')).expires_at) === Number(a1.expires_at), 'the same friend cannot reward twice');
  const s1 = await summary(db, 'ana');
  ok(s1.rewarded === 1 && s1.daysEarned === 7 && s1.friends[0].rewarded === true, 'the sender sees one rewarded friend and 7 days');

  console.log('-- sender with no plan, and the cap');
  await mk('eli'); await mk('fay');
  await redeem(db, U('fay'), await codeFor(db, 'eli'));
  const fres = await payFor('fay', 'ord-fay', {env: ON, now: () => NOW});
  const e1 = await ent('eli');
  ok(fres.rewarded && e1.plan === 'essential' && e1.source === 'referral' && Number(e1.expires_at) === NOW + 7 * DAY, 'a sender with no plan gets 7 days of Essential, marked as referral');
  await mk('gus');
  for (let i = 0; i < MAX_REWARDS; i++) { const f = `fr${i}`; await mk(f); await redeem(db, U(f), await codeFor(db, 'gus')); await payFor(f, 'ord-' + f, {env: ON, now: () => NOW}); }
  await mk('late'); await redeem(db, U('late'), await codeFor(db, 'gus'));
  const capped = await payFor('late', 'ord-late', {env: ON, now: () => NOW});
  ok(capped.rewarded === false && capped.reason === 'cap' && (await summary(db, 'gus')).rewarded === MAX_REWARDS, `after ${MAX_REWARDS} free weeks a sender gets no more`);
  ok((await err(async () => redeem(db, U('ben'), code)))?.status === 409, 'someone who already pays cannot use a code');
  await mk('pre'); await db.tx(q => repo.entitlements.set(q, 'pre', 'English', {plan: 'plus', expiresAt: NOW + DAY, source: 'manual'}));
  ok((await err(async () => redeem(db, U('pre'), code)))?.status === 409, 'a code must be used before the first subscription');

  console.log('-- down migration');
  const customer = {db: async () => db, requireUser: (req, res, next) => { const id = req.get('x-user'); if (!id) return res.status(401).json({error: 'sign in'}); req.customer = U(id); next(); }};
  const serve = async env => { const app = express(); app.use(express.json()); app.use('/api', referralsRouter(customer, {env})); const sv = await new Promise(r => { const x = app.listen(0, '127.0.0.1', () => r(x)); }); return {sv, base: `http://127.0.0.1:${sv.address().port}/api/customer/referral`}; };
  const off = await serve({});
  ok((await fetch(off.base, {headers: {'x-user': 'ana'}})).status === 404 && (await fetch(off.base + '/redeem', {method: 'POST', headers: {'x-user': 'ana'}})).status === 404, 'route off: 404');
  off.sv.close();
  const on = await serve(ON);
  const h = {'x-user': 'cy', 'content-type': 'application/json'};
  ok((await fetch(on.base)).status === 401, 'route on: signed out is 401');
  const g = await fetch(on.base, {headers: h});
  const gb = await g.json();
  ok(g.status === 200 && /^[A-Z2-9]{8}$/.test(gb.code) && g.headers.get('cache-control') === 'no-store', 'route on: GET gives the code, not cached');
  const rr = await fetch(on.base + '/redeem', {method: 'POST', headers: h, body: JSON.stringify({code})});
  ok(rr.status === 200 && (await rr.json()).ok === true, 'route on: POST redeem works');
  ok((await fetch(on.base + '/redeem', {method: 'POST', headers: h, body: JSON.stringify({code})})).status === 409, 'route on: a second redeem is 409');
  on.sv.close();
  const down = await readFile(new URL('../server/db/migrations-down/029_referrals.down.sql', import.meta.url), 'utf8');
  for (const stmt of down.replace(/--.*$/gm, '').split(';').map(x => x.trim()).filter(Boolean)) await db.query(stmt);
  ok(!(await names()).includes('referrals') && !(await names()).includes('referral_codes'), 'the down file removes both tables');
} finally { await db.close(); }

console.log(failures ? `\n${failures} FAILED` : '\nAll referral tests passed.');
process.exit(failures ? 1 : 0);
