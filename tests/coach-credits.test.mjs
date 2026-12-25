// Steps 1.5 and 1.6: the coach allowance, its races, rollover, top-ups, and the monthly spending stop.
import {createDb} from '../server/db/index.js';
import * as repo from '../server/db/repo.js';
import {resetCatalog} from '../server/catalog.js';
import {spend, giveBack, allowance, monthOf, grantGift, allowanceOn} from '../server/credits.js';
import {fulfil, takeBack} from '../server/fulfil.js';
import {createSpendStop} from '../server/aispend.js';
import {dailyCap} from '../server/aiusage.js';

let failures = 0;
const ok = (c, m) => { if (c) console.log('  PASS:', m); else { console.error('  FAIL:', m); failures++; } };
Object.assign(process.env, {PLAN_CATALOG: 'on', COACH_ALLOWANCE: 'on', COACH_TOPUP: 'on', FREE_TIER: 'on'}); resetCatalog();
const db = await createDb({databaseUrl: '', dataDir: 'memory://'}), DAY = 86400000, t0 = Date.parse('2027-03-10T10:00:00Z'), later = Date.parse('2027-04-10T10:00:00Z');
const make = async (id, plan) => { await db.tx(q => repo.users.create(q, {id, email: id + '@example.com', name: 'T ' + id, password: 'x'})); return {id, entitlements: plan ? {English: {plan, expiresAt: later + 90 * DAY}} : {}}; };
const free = await make('free'), pro = await make('pro', 'essential'), max = await make('max', 'plus');

console.log('-- the month');
ok(monthOf(Date.parse('2027-02-28T23:00:00Z')).period === '2027-03' && monthOf(Date.parse('2027-01-05T00:00:00Z')).prev === '2026-12', 'the month is the Cairo month');
ok(new Date(monthOf(t0).endsAt).toISOString() === '2027-03-31T22:00:00.000Z', 'it ends at midnight in Cairo');
for (const [u, n] of [[free, 60], [pro, 3000], [max, 7500]]) ok((await allowance(db, u, t0)).left === n, `${u.id}: ${n} messages`);

console.log('-- one message, one credit');
await db.query("UPDATE coach_credits SET remaining = 1 WHERE user_id = 'free'");
const both = await Promise.all([spend(db, free, t0), spend(db, free, t0)]);
ok(both.filter(Boolean).length === 1 && (await allowance(db, free, t0)).left === 0, 'two messages at the same moment with one credit left: only one passes');
await giveBack(db, both.find(Boolean)); ok((await allowance(db, free, t0)).left === 1, 'a failed call gives the credit back');
await giveBack(db, (await db.query("SELECT id FROM coach_credits WHERE user_id = 'pro'")).rows[0].id); ok((await allowance(db, pro, t0)).left === 3000, 'giving back never goes above the grant');

console.log('-- upgrade, rollover, gift');
await spend(db, pro, t0); const up = {...pro, entitlements: {English: {...pro.entitlements.English, plan: 'plus'}}};
ok((await allowance(db, up, t0)).left === 7499 && (await allowance(db, pro, t0)).left === 7499, 'an upgrade adds the difference; going back never cuts the month');
await db.query("UPDATE coach_credits SET remaining = 700 WHERE user_id = 'max'");
let a = await allowance(db, max, later); ok(a.left === 8200 && a.extra[0].kind === 'rollover' && a.extra[0].left === 700, 'Max: what is left moves to the next month');
a = await allowance(db, max, Date.parse('2027-05-10T10:00:00Z')); ok(a.left === 7500 + 7500, 'rollover holds one month at most (the April rest, not the March rest again)');
ok((await allowance(db, {...free}, later)).left === 60, 'Free: nothing moves on');
await grantGift(db, 'free', 10, 5, later); await spend(db, free, later);
a = await allowance(db, free, later); ok(a.extra.find(x => x.kind === 'gift').left === 9, 'the credit that expires first is spent first');

console.log('-- top-up');
const order = {reference: 'USL-TOP', userId: 'pro', plan: 'topup-3000', productKind: 'topup', productId: 'topup-3000', language: 'English'};
await repo.orders.create(db, {...order, amount: 99, amountMinor: 9900, status: 'pending_payment', createdAt: new Date(t0).toISOString()});
const until = await fulfil(db, repo, order, await repo.users.byId(db, 'pro'), 'payment', t0); await fulfil(db, repo, order, await repo.users.byId(db, 'pro'), 'payment', t0);
ok(until === t0 + 90 * DAY && (await allowance(db, pro, t0)).left === 7499 + 3000 && !(await repo.users.byId(db, 'pro')).entitlements.English, 'a top-up gives 3,000 messages once, for 90 days, and no plan');
await db.query("UPDATE coach_credits SET remaining = 1200 WHERE kind = 'topup'"); await takeBack(db, repo, order);
a = await allowance(db, pro, t0); ok(a.left === 7499 && a.extra[0].left === 0, 'a refund takes back only what is left of the top-up');

console.log('-- caps');
ok(dailyCap('essential', {}, 200) === 200 && dailyCap('essential', {AI_DAILY_CAP_ESSENTIAL: '50'}, 200) === 50 && dailyCap('plus', {}) === 150, 'the environment cap only lowers the plan value');
ok(!allowanceOn({COACH_ALLOWANCE: 'on'}), 'the allowance needs the catalog');

console.log('-- the monthly stop');
const env = {AI_MONTHLY_LIMIT_USD: '1', AI_PRICE_IN_PER_1K_MICRO: '100', AI_PRICE_OUT_PER_1K_MICRO: '500'}, stop = more => createSpendStop({db: async () => db, env: {...env, ...more}, now: () => t0, cacheMs: 0});
await repo.aiUsage.add(db, {userId: 'pro', day: '2027-02-28', route: 'coach', costMicro: 5e6}); await repo.aiUsage.add(db, {userId: 'pro', day: '2027-03-02', route: 'coach', costMicro: 999999});
ok(!await stop().reached() && (await stop().state()).spentUsd === 0.999999, "last month's cost does not count");
await repo.aiUsage.add(db, {userId: 'max', day: '2027-03-09', route: 'coach', costMicro: 1});
ok(await stop().reached(), 'live AI stops for everyone at the limit');
ok((await stop({AI_PRICE_IN_PER_1K_MICRO: ''}).state()).reason === 'no_prices' && !await stop({AI_MONTHLY_LIMIT_USD: ''}).reached(), 'a limit without prices stops (nothing could be counted); no limit, no stop');
await db.close();
if (failures) { console.error(failures, 'failure(s)'); process.exit(1); }
console.log('coach credits: all passed');
