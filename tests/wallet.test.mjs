// Wallet record ledger (migration 011, repo.wallet, docs/WALLET.md). Real SQL on PGlite. Covers: the table and its CHECKs,
// the sign rule, one payment record per order, a COMPUTED balance, and that the ledger is append-only (no update or delete
// path in the repo, the database refuses UPDATE, DELETE and TRUNCATE, the app role gets SELECT and INSERT only).
import {readFile, readdir} from 'node:fs/promises';
import {createDb} from '../server/db/index.js';
import * as repo from '../server/db/repo.js';

let failures = 0;
const ok = (c, m) => { if (c) console.log('  PASS:', m); else { console.error('  FAIL:', m); failures++; } };
const refused = async fn => { try { await fn(); return false; } catch { return true; } };
const W = repo.wallet, admin = {type: 'admin', id: 'adm-1'}, system = {type: 'system'};
const base = {userId: 'u1', actor: admin, reason: 'test entry'};

console.log('-- migration');
const db = await createDb({databaseUrl: '', dataDir: 'memory://'});
ok(db.applied.includes('011_wallet_ledger.sql'), 'migration 011_wallet_ledger is applied on PGlite (by name)');
const cols = (await db.query("SELECT column_name FROM information_schema.columns WHERE table_name = 'wallet_ledger'")).rows.map(r => r.column_name);
ok(['seq', 'id', 'user_id', 'kind', 'amount_piastres', 'currency', 'order_reference', 'actor_type', 'actor_id', 'reason', 'created_at'].every(c => cols.includes(c)), 'columns: amount in piastres, currency, kind, order reference, actor, reason, created_at');
ok(!cols.some(c => /balance/i.test(c)) && !cols.includes('updated_at'), 'there is no stored balance column and no updated_at (rows never change)');
const mig = await readFile(new URL('../server/db/migrations/011_wallet_ledger.sql', import.meta.url), 'utf8');
ok(!/ALTER TABLE|DROP TABLE|UPDATE \w+ SET|DELETE FROM/i.test(mig.replace(/^--.*$/gm, '').replace(/\$\$[\s\S]*?\$\$/g, '')) && (mig.match(/^CREATE TABLE (\w+)/gm) || []).join() === 'CREATE TABLE wallet_ledger', 'the migration only creates the new table, its indexes and its triggers (no existing table changes)');
ok(W.WALLET_KINDS === undefined && repo.WALLET_KINDS.join() === 'credit,refund,payment_record,adjustment', 'the four kinds: credit, refund, payment_record, adjustment');

console.log('-- insert and the sign rule');
const c1 = await W.insert(db, {...base, kind: 'credit', amountPiastres: 50000, reason: 'goodwill credit'});
ok(c1.kind === 'credit' && c1.amountPiastres === 50000 && c1.currency === 'EGP' && c1.userId === 'u1' && c1.orderReference === null && c1.actor.type === 'admin' && c1.actor.id === 'adm-1' && c1.reason === 'goodwill credit' && c1.seq >= 1 && /^[0-9a-f-]{36}$/.test(c1.id) && !!c1.createdAt, 'a credit is stored and returned with every field (amount as a whole number of piastres)');
const p1 = await W.insert(db, {...base, kind: 'payment_record', amountPiastres: 45000, orderReference: 'USL-AAAA00000001', actor: system, reason: 'payment recorded for order'});
ok(p1.actor.type === 'system' && p1.actor.id === null && p1.orderReference === 'USL-AAAA00000001', 'a payment record for an order, recorded by the system, has no actor id');
const r1 = await W.insert(db, {...base, kind: 'refund', amountPiastres: -45000, orderReference: 'USL-AAAA00000001', reason: 'refund recorded after Paymob refund'});
const a1 = await W.insert(db, {...base, kind: 'adjustment', amountPiastres: -500, reason: 'fix a typo in the credit'});
const a2 = await W.insert(db, {...base, kind: 'adjustment', amountPiastres: 1500, reason: 'second correction up'});
ok(r1.amountPiastres === -45000 && a1.amountPiastres === -500 && a2.amountPiastres === 1500, 'a refund is negative; an adjustment may be negative or positive');
const bad = [
  [{...base, kind: 'gift', amountPiastres: 100}, 'unknown kind'], [{...base, kind: 'credit', amountPiastres: 10.5}, 'a fraction of a piastre'], [{...base, kind: 'credit', amountPiastres: '100'}, 'an amount as text'],
  [{...base, kind: 'credit', amountPiastres: 0}, 'zero'], [{...base, kind: 'adjustment', amountPiastres: 0}, 'zero adjustment'], [{...base, kind: 'credit', amountPiastres: -100}, 'negative credit'],
  [{...base, kind: 'payment_record', amountPiastres: -100}, 'negative payment record'], [{...base, kind: 'refund', amountPiastres: 100}, 'positive refund'],
  [{...base, kind: 'credit', amountPiastres: 100000000001}, 'over the limit'], [{...base, kind: 'credit', amountPiastres: NaN}, 'NaN'], [{...base, kind: 'credit', amountPiastres: Infinity}, 'infinity'],
  [{...base, kind: 'credit', amountPiastres: 100, reason: ''}, 'no reason'], [{...base, kind: 'credit', amountPiastres: 100, reason: 'abc'}, 'short reason'], [{...base, kind: 'credit', amountPiastres: 100, reason: 'x'.repeat(501)}, 'long reason'],
  [{...base, kind: 'credit', amountPiastres: 100, userId: ''}, 'no user'], [{...base, kind: 'credit', amountPiastres: 100, actor: undefined}, 'no actor'], [{...base, kind: 'credit', amountPiastres: 100, actor: {type: 'admin'}}, 'admin without an id'],
  [{...base, kind: 'credit', amountPiastres: 100, actor: {type: 'user', id: 'x'}}, 'actor type user'], [{...base, kind: 'credit', amountPiastres: 100, orderReference: 5}, 'order reference that is not text'],
];
let missed = []; for (const [v, name] of bad) if (!await refused(() => W.insert(db, v))) missed.push(name);
ok(missed.length === 0, `bad input is refused before SQL (missed: ${missed.join(', ') || 'none'})`);
ok((await db.query('SELECT count(*) AS n FROM wallet_ledger')).rows[0].n == 5, 'refused inserts wrote nothing (5 rows so far)');

console.log('-- the database refuses what the repo refuses');
const raw = (kind, amount, extra = {}) => db.query('INSERT INTO wallet_ledger (id, user_id, kind, amount_piastres, currency, actor_type, actor_id, reason) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)',
  [crypto.randomUUID(), 'u-raw', kind, amount, extra.currency ?? 'EGP', extra.actorType ?? 'admin', 'actorId' in extra ? extra.actorId : 'adm-1', extra.reason ?? 'a good reason']);
ok(!await refused(() => raw('credit', 100)), 'a valid raw insert (the control for the refusals below) is accepted');
{
  const refusals = [['negative credit', () => raw('credit', -1)], ['positive refund', () => raw('refund', 1)], ['zero', () => raw('adjustment', 0)], ['negative payment record', () => raw('payment_record', -5)],
    ['unknown kind', () => raw('gift', 5)], ['USD', () => raw('credit', 5, {currency: 'USD'})], ['admin without id', () => raw('credit', 5, {actorId: null})], ['actor type user', () => raw('credit', 5, {actorType: 'user'})],
    ['short reason', () => raw('credit', 5, {reason: '    abc  '})], ['over the limit', () => raw('credit', 100000000001)]];
  const missedDb = []; for (const [name, f] of refusals) if (!await refused(f)) missedDb.push(name);
  ok(missedDb.length === 0, `table CHECKs refuse the same bad rows (sign, zero, currency, kind, actor, reason, limit) (missed: ${missedDb.join(', ') || 'none'})`);
}

console.log('-- one payment record per order');
ok(await refused(() => W.insert(db, {...base, kind: 'payment_record', amountPiastres: 45000, orderReference: 'USL-AAAA00000001', reason: 'a second try for the same order'})), 'a second payment record for the same order is refused');
const p2 = await W.insert(db, {...base, kind: 'payment_record', amountPiastres: 90000, orderReference: 'USL-BBBB00000002', reason: 'payment recorded for order'});
const r2 = await W.insert(db, {...base, kind: 'refund', amountPiastres: -10000, orderReference: 'USL-BBBB00000002', reason: 'partial refund one'});
const r3 = await W.insert(db, {...base, kind: 'refund', amountPiastres: -10000, orderReference: 'USL-BBBB00000002', reason: 'partial refund two'});
const noOrder = await W.insert(db, {...base, userId: 'u2', kind: 'payment_record', amountPiastres: 100, reason: 'payment with no order yet'});
const noOrder2 = await W.insert(db, {...base, userId: 'u2', kind: 'payment_record', amountPiastres: 100, reason: 'another with no order'});
ok(p2.id && r2.id && r3.id && noOrder.id && noOrder2.id, 'other orders, repeated partial refunds, and payment records with no order are allowed');
ok((await W.forOrder(db, 'USL-BBBB00000002')).map(e => e.kind).join() === 'payment_record,refund,refund' && (await W.forOrder(db, 'USL-NONE')).length === 0, 'forOrder lists an order\'s rows in order');

console.log('-- the balance is computed');
{
  // u1: credit 50000, payment 45000, refund -45000, adjustment -500, adjustment 1500, payment 90000, refunds -10000 x2
  const expected = 50000 + 45000 - 45000 - 500 + 1500 + 90000 - 10000 - 10000;
  ok(await W.balance(db, 'u1') === expected && expected === 121000, `the balance is the sum of the rows, in piastres (${expected})`);
  const t = await W.totals(db, 'u1');
  ok(t.credit === 50000 && t.payment_record === 135000 && t.refund === -65000 && t.adjustment === 1000 && Object.keys(t).join() === 'credit,refund,payment_record,adjustment', 'totals group the same rows by kind');
  ok(await W.balance(db, 'u-nobody') === 0 && (await W.totals(db, 'u-nobody')).credit === 0 && await W.balance(db, 'u2') === 200, 'a user with no rows has 0; users do not see each other\'s rows');
  const before = await W.balance(db, 'u1');
  await W.insert(db, {...base, kind: 'credit', amountPiastres: 1, reason: 'one piastre more'});
  ok(await W.balance(db, 'u1') === before + 1, 'a new row changes the balance at once (nothing stored to update)');
  const list = await W.listForUser(db, 'u1');
  ok(list[0].seq > list[1].seq && list.length === 9 && (await W.listForUser(db, 'u1', {limit: 3})).length === 3 && (await W.listForUser(db, 'u1', {limit: 100000})).length === 9, 'listForUser is newest first, with a limit (capped at 200)');
}

console.log('-- append-only');
{
  const snapshot = JSON.stringify((await db.query('SELECT * FROM wallet_ledger ORDER BY seq')).rows);
  const tries = [['UPDATE', () => db.query("UPDATE wallet_ledger SET reason = 'changed again'")], ['UPDATE one row', () => db.query("UPDATE wallet_ledger SET amount_piastres = 1 WHERE id = $1", [c1.id])],
    ['DELETE', () => db.query('DELETE FROM wallet_ledger')], ['DELETE one row', () => db.query('DELETE FROM wallet_ledger WHERE id = $1', [c1.id])], ['TRUNCATE', () => db.query('TRUNCATE wallet_ledger')]];
  let allowed = []; for (const [name, f] of tries) if (!await refused(f)) allowed.push(name);
  ok(allowed.length === 0, `the database refuses UPDATE, DELETE and TRUNCATE (allowed: ${allowed.join(', ') || 'none'})`);
  let msg = ''; try { await db.query('DELETE FROM wallet_ledger WHERE id = $1', [c1.id]); } catch (e) { msg = e.message; }
  ok(/append-only/.test(msg), 'the error says the ledger is append-only');
  ok(JSON.stringify((await db.query('SELECT * FROM wallet_ledger ORDER BY seq')).rows) === snapshot, 'after all those tries every row is exactly as it was');
  const names = Object.keys(W).sort();
  ok(names.join() === 'balance,forOrder,insert,listForUser,totals' && !names.some(n => /update|delete|remove|set|truncate|edit|void|cancel/i.test(n)), `the repo's wallet object has only insert and reads (${names.join(', ')}): no update or delete path`);
  // source scan: no code outside the migrations writes UPDATE / DELETE / TRUNCATE on the table
  const walk = async dir => { const out = []; for (const e of await readdir(new URL(dir, import.meta.url), {withFileTypes: true})) { const p = dir + e.name; if (e.isDirectory()) { if (!/migrations/.test(e.name)) out.push(...await walk(p + '/')); } else if (/\.(js|mjs|jsx|sh)$/.test(e.name)) out.push(p); } return out; };
  const files = [...await walk('../server/'), ...await walk('../scripts/'), ...await walk('../client/src/')];
  const writers = [];
  for (const f of files) if (/(UPDATE\s+wallet_ledger|DELETE\s+FROM\s+wallet_ledger|TRUNCATE\s+(TABLE\s+)?wallet_ledger|DROP\s+TABLE[^;]*wallet_ledger)/i.test(await readFile(new URL(f, import.meta.url), 'utf8'))) writers.push(f);
  ok(files.length > 20 && writers.length === 0, `no server, script or client file writes UPDATE, DELETE or TRUNCATE on wallet_ledger (${files.length} files scanned${writers.length ? '; FOUND: ' + writers.join(', ') : ''})`);
  const roles = await readFile(new URL('../docs/audit-roles.sql', import.meta.url), 'utf8');
  ok(/REVOKE ALL ON wallet_ledger FROM :app_role;\s*GRANT SELECT, INSERT ON wallet_ledger TO :app_role;/.test(roles) && !/^GRANT[^;\n]*(UPDATE|DELETE|TRUNCATE|ALL)[^;\n]*ON wallet_ledger/im.test(roles), 'docs/audit-roles.sql gives the app role SELECT and INSERT only on wallet_ledger');
}

console.log('-- no money moves, nothing uses it yet');
{
  const src = await readFile(new URL('../server/db/repo.js', import.meta.url), 'utf8');
  const part = src.slice(src.indexOf('// ---------------------------------------------------------------- wallet record ledger'));
  ok(part.includes('export const wallet') && !/\bfetch\(|https?:\/\/|paymob|PAYMOB|process\.env|\bimport\(/i.test(part), 'the wallet code makes no network call, reads no provider setting and no environment variable');
  const users = [];
  for (const f of files0(await readdir(new URL('../server/', import.meta.url)), '../server/').concat(files0(await readdir(new URL('../client/src/', import.meta.url)), '../client/src/'))) if (/\b(repo\.)?wallet\.(insert|balance|totals|listForUser|forOrder)\b|\bWALLET_KINDS\b/.test(await readFile(new URL(f, import.meta.url), 'utf8'))) users.push(f);
  ok(users.length === 0, `no route, script or screen calls the wallet yet${users.length ? ' - FOUND: ' + users.join(', ') : ''}`);
  const doc = await readFile(new URL('../docs/WALLET.md', import.meta.url), 'utf8');
  ok(/append-only/i.test(doc) && /piastres/.test(doc) && /computed/.test(doc) && /no `PAYMENTS_ENABLED`/.test(doc) && /audit row/.test(doc) && /audit-roles\.sql/.test(doc), 'docs/WALLET.md covers append-only, piastres, the computed balance, the missing PAYMENTS_ENABLED flag, the audit rule and audit-roles.sql');
}
function files0(names, dir) { return names.filter(f => /\.(js|jsx|mjs)$/.test(f)).filter(f => !/^(repo)\.js$/.test(f)).map(f => dir + f); }

console.log('-- rollback and other tables');
const others = (await db.query("SELECT table_name FROM information_schema.tables WHERE table_schema = 'public'")).rows.map(r => r.table_name);
ok(['users', 'orders', 'audit_log', 'curriculum_units'].every(t => others.includes(t)) && (await db.query('SELECT count(*) AS n FROM users')).rows[0].n == 0, 'existing tables are still there, and the ledger needed no user or order row');
await db.tx(async q => q.exec(await readFile(new URL('../server/db/migrations-down/011_wallet_ledger.down.sql', import.meta.url), 'utf8')));
ok((await db.query("SELECT 1 FROM information_schema.tables WHERE table_name = 'wallet_ledger'")).rows.length === 0 && (await db.query("SELECT 1 FROM pg_proc WHERE proname = 'wallet_ledger_append_only'")).rows.length === 0 && (await db.query("SELECT 1 FROM schema_migrations WHERE name = '011_wallet_ledger.sql'")).rows.length === 0, 'the down file removes the table, its trigger function and the migration record');
await db.close();

if (failures) { console.error(`\nWallet tests FAILED (${failures}).`); process.exit(1); }
console.log('\nWallet tests passed.');
process.exit(0);
