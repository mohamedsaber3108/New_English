// Wallet record ledger (migration 011, repo.wallet, docs/WALLET.md). Real SQL on PGlite. Covers: the table and its CHECKs,
// the sign rule, one payment record per order, a COMPUTED net-recorded amount (not called balance), and that the ledger is append-only (no update or delete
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
let keySeq = 0; // every insert in this file gets its own idempotency key unless a test passes one
const ins = v => W.insert(db, {idempotencyKey: 'test-key-' + String(++keySeq).padStart(6, '0'), ...v});
ok(db.applied.includes('011_wallet_ledger.sql'), 'migration 011_wallet_ledger is applied on PGlite (by name)');
const cols = (await db.query("SELECT column_name FROM information_schema.columns WHERE table_name = 'wallet_ledger'")).rows.map(r => r.column_name);
ok(['seq', 'id', 'user_id', 'kind', 'amount_piastres', 'currency', 'order_reference', 'actor_type', 'actor_id', 'reason', 'idempotency_key', 'created_at'].every(c => cols.includes(c)), 'columns: amount in piastres, currency, kind, order reference, actor, reason, created_at');
ok(!cols.some(c => /balance/i.test(c)) && !cols.includes('updated_at'), 'there is no stored balance column and no updated_at (rows never change)');
const mig = await readFile(new URL('../server/db/migrations/011_wallet_ledger.sql', import.meta.url), 'utf8');
ok(!/ALTER TABLE|DROP TABLE|UPDATE \w+ SET|DELETE FROM/i.test(mig.replace(/^--.*$/gm, '').replace(/\$\$[\s\S]*?\$\$/g, '')) && (mig.match(/^CREATE TABLE (\w+)/gm) || []).join() === 'CREATE TABLE wallet_ledger', 'the migration only creates the new table, its indexes and its triggers (no existing table changes)');
ok(W.WALLET_KINDS === undefined && repo.WALLET_KINDS.join() === 'credit,refund,payment_record,adjustment', 'the four kinds: credit, refund, payment_record, adjustment');

console.log('-- insert and the sign rule');
const c1 = await ins({...base, kind: 'credit', amountPiastres: 50000, reason: 'goodwill credit'});
ok(c1.kind === 'credit' && c1.amountPiastres === 50000 && c1.currency === 'EGP' && c1.userId === 'u1' && c1.orderReference === null && c1.actor.type === 'admin' && c1.actor.id === 'adm-1' && c1.reason === 'goodwill credit' && c1.seq >= 1 && /^[0-9a-f-]{36}$/.test(c1.id) && !!c1.createdAt, 'a credit is stored and returned with every field (amount as a whole number of piastres)');
const p1 = await ins({...base, kind: 'payment_record', amountPiastres: 45000, orderReference: 'USL-AAAA00000001', actor: system, reason: 'payment recorded for order'});
ok(p1.actor.type === 'system' && p1.actor.id === null && p1.orderReference === 'USL-AAAA00000001', 'a payment record for an order, recorded by the system, has no actor id');
const r1 = await ins({...base, kind: 'refund', amountPiastres: -45000, orderReference: 'USL-AAAA00000001', reason: 'refund recorded after Paymob refund'});
const a1 = await ins({...base, kind: 'adjustment', amountPiastres: -500, reason: 'fix a typo in the credit'});
const a2 = await ins({...base, kind: 'adjustment', amountPiastres: 1500, reason: 'second correction up'});
ok(r1.amountPiastres === -45000 && a1.amountPiastres === -500 && a2.amountPiastres === 1500, 'a refund is negative; an adjustment may be negative or positive');
const bad = [
  [{...base, kind: 'gift', amountPiastres: 100}, 'unknown kind'], [{...base, kind: 'credit', amountPiastres: 10.5}, 'a fraction of a piastre'], [{...base, kind: 'credit', amountPiastres: '100'}, 'an amount as text'],
  [{...base, kind: 'credit', amountPiastres: 0}, 'zero'], [{...base, kind: 'adjustment', amountPiastres: 0}, 'zero adjustment'], [{...base, kind: 'credit', amountPiastres: -100}, 'negative credit'],
  [{...base, kind: 'payment_record', amountPiastres: -100, orderReference: 'USL-X'}, 'negative payment record'], [{...base, kind: 'payment_record', amountPiastres: 100}, 'payment record with no order'], [{...base, kind: 'refund', amountPiastres: 100}, 'positive refund'],
  [{...base, kind: 'credit', amountPiastres: 100000000001}, 'over the limit'], [{...base, kind: 'credit', amountPiastres: NaN}, 'NaN'], [{...base, kind: 'credit', amountPiastres: Infinity}, 'infinity'],
  [{...base, kind: 'credit', amountPiastres: 100, reason: ''}, 'no reason'], [{...base, kind: 'credit', amountPiastres: 100, reason: 'abc'}, 'short reason'], [{...base, kind: 'credit', amountPiastres: 100, reason: 'x'.repeat(501)}, 'long reason'],
  [{...base, kind: 'credit', amountPiastres: 100, userId: ''}, 'no user'], [{...base, kind: 'credit', amountPiastres: 100, actor: undefined}, 'no actor'], [{...base, kind: 'credit', amountPiastres: 100, actor: {type: 'admin'}}, 'admin without an id'],
  [{...base, kind: 'credit', amountPiastres: 100, actor: {type: 'user', id: 'x'}}, 'actor type user'], [{...base, kind: 'credit', amountPiastres: 100, orderReference: 5}, 'order reference that is not text'],
];
let missed = []; for (const [v, name] of bad) if (!await refused(() => ins(v))) missed.push(name);
ok(missed.length === 0, `bad input is refused before SQL (missed: ${missed.join(', ') || 'none'})`);
ok((await db.query('SELECT count(*) AS n FROM wallet_ledger')).rows[0].n == 5, 'refused inserts wrote nothing (5 rows so far)');

console.log('-- the database refuses what the repo refuses');
const raw = (kind, amount, extra = {}) => db.query('INSERT INTO wallet_ledger (id, user_id, kind, amount_piastres, currency, actor_type, actor_id, reason, order_reference, idempotency_key) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)',
  [crypto.randomUUID(), 'u-raw', kind, amount, extra.currency ?? 'EGP', extra.actorType ?? 'admin', 'actorId' in extra ? extra.actorId : 'adm-1', extra.reason ?? 'a good reason', extra.orderRef ?? null, 'noKey' in extra ? null : 'key' in extra ? extra.key : 'raw-key-' + crypto.randomUUID()]);
ok(!await refused(() => raw('credit', 100)), 'a valid raw insert (the control for the refusals below) is accepted');
{
  const refusals = [['negative credit', () => raw('credit', -1)], ['positive refund', () => raw('refund', 1)], ['zero', () => raw('adjustment', 0)], ['negative payment record', () => raw('payment_record', -5, {orderRef: 'USL-X'})], ['payment record without an order', () => raw('payment_record', 5)], ['credit without an idempotency key', () => raw('credit', 5, {noKey: true})], ['refund without a key', () => raw('refund', -5, {noKey: true})], ['adjustment without a key', () => raw('adjustment', 5, {noKey: true})], ['a key that is too short', () => raw('credit', 5, {key: 'short'})], ['a key with a space', () => raw('credit', 5, {key: 'has a space 123'})], ['a key reused', () => raw('credit', 5, {key: 'raw-key-reuse-001'}).then(() => raw('credit', 5, {key: 'raw-key-reuse-001'}))],
    ['unknown kind', () => raw('gift', 5)], ['USD', () => raw('credit', 5, {currency: 'USD'})], ['admin without id', () => raw('credit', 5, {actorId: null})], ['actor type user', () => raw('credit', 5, {actorType: 'user'})],
    ['short reason', () => raw('credit', 5, {reason: '    abc  '})], ['over the limit', () => raw('credit', 100000000001)]];
  const missedDb = []; for (const [name, f] of refusals) if (!await refused(f)) missedDb.push(name);
  ok(missedDb.length === 0, `table CHECKs refuse the same bad rows (sign, zero, currency, kind, actor, reason, limit) (missed: ${missedDb.join(', ') || 'none'})`);
}

console.log('-- one payment record per order');
ok(await refused(() => ins({...base, kind: 'payment_record', amountPiastres: 45000, orderReference: 'USL-AAAA00000001', reason: 'a second try for the same order'})), 'a second payment record for the same order is refused');
const p2 = await ins({...base, kind: 'payment_record', amountPiastres: 90000, orderReference: 'USL-BBBB00000002', reason: 'payment recorded for order'});
const r2 = await ins({...base, kind: 'refund', amountPiastres: -10000, orderReference: 'USL-BBBB00000002', reason: 'partial refund one'});
const r3 = await ins({...base, kind: 'refund', amountPiastres: -10000, orderReference: 'USL-BBBB00000002', reason: 'partial refund two'});
ok(p2.id && r2.id && r3.id, 'other orders and repeated partial refunds are allowed');
ok(await refused(() => ins({...base, userId: 'u2', kind: 'payment_record', amountPiastres: 100, reason: 'payment with no order'})) && await refused(() => ins({...base, userId: 'u2', kind: 'payment_record', amountPiastres: 100, orderReference: null, reason: 'payment with a null order'})), 'a payment record with no order is refused (a payment must name its order)');
ok(await refused(() => raw('payment_record', 100)) && !await refused(() => raw('payment_record', 100, {orderRef: 'USL-RAW000000001'})) && await refused(() => raw('payment_record', 100, {orderRef: 'USL-RAW000000001'})), 'the table CHECK refuses a payment record without an order too, and still allows only one per order');
const credit2 = await ins({...base, userId: 'u2', kind: 'credit', amountPiastres: 200, reason: 'small credit for u2'});
ok(credit2.id, 'a credit for another user (no order needed)');
ok((await W.forOrder(db, 'USL-BBBB00000002')).map(e => e.kind).join() === 'payment_record,refund,refund' && (await W.forOrder(db, 'USL-NONE')).length === 0, 'forOrder lists an order\'s rows in order');

console.log('-- idempotency keys');
{
  const e1 = {userId: 'u-idem', kind: 'credit', amountPiastres: 1000, actor: admin, reason: 'idempotent credit'};
  const missing = ['credit', 'refund', 'adjustment'];
  let notRefused = []; for (const kind of missing) if (!await refused(() => W.insert(db, {...e1, kind, amountPiastres: kind === 'refund' ? -1000 : 1000}))) notRefused.push(kind);
  ok(notRefused.length === 0 && await refused(() => W.insert(db, {...e1, idempotencyKey: ''})) && await refused(() => W.insert(db, {...e1, idempotencyKey: 'short'})) && await refused(() => W.insert(db, {...e1, idempotencyKey: 'has a space 1'})) && await refused(() => W.insert(db, {...e1, idempotencyKey: 'x'.repeat(101)})) && await refused(() => W.insert(db, {...e1, idempotencyKey: 12345678})), `a credit, a refund and an adjustment without a key are refused, and so is a key that is empty, short, has a space, is over 100 characters or is not text (not refused: ${notRefused.join(', ') || 'none'})`);
  ok((await W.listForUser(db, 'u-idem')).length === 0, 'the refused inserts wrote nothing');
  const pr = await W.insert(db, {userId: 'u-idem', kind: 'payment_record', amountPiastres: 5000, orderReference: 'USL-IDEM00000001', actor: system, reason: 'payment record with no key'});
  ok(pr.idempotencyKey === null && (await W.insert(db, {userId: 'u-idem', kind: 'payment_record', amountPiastres: 5000, orderReference: 'USL-IDEM00000001', actor: system, reason: 'payment record with no key'}).catch(e => e.status)) === 409, 'a payment record may leave the key out; a second one for the same order is refused with 409 (its own one-per-order rule)');
  const first = await W.insert(db, {...e1, idempotencyKey: 'idem-key-0001'});
  const again = await W.insert(db, {...e1, idempotencyKey: 'idem-key-0001'});
  ok(first.id === again.id && first.seq === again.seq && again.replayed === true && !first.replayed && again.idempotencyKey === 'idem-key-0001', 'a repeat with the same key and the same data returns the row that exists (replayed: true), not a new one');
  ok((await W.listForUser(db, 'u-idem')).filter(r => r.kind === 'credit').length === 1 && await W.netRecorded(db, 'u-idem') === 6000, 'the repeat wrote nothing: one credit, and the net recorded amount counted it once');
  const different = {amountPiastres: 1001, userId: 'u-other', kind: 'adjustment', reason: 'a different reason', actor: {type: 'admin', id: 'adm-2'}, orderReference: 'USL-IDEM00000009'};
  const statuses = []; for (const [k, v] of Object.entries(different)) statuses.push(k + ':' + await W.insert(db, {...e1, [k]: v, idempotencyKey: 'idem-key-0001'}).then(() => 'accepted', e => e.status));
  ok(statuses.every(s => s.endsWith(':409')), `the same key with different data is refused (409) for every field: ${statuses.join(' ')}`);
  ok((await W.listForUser(db, 'u-idem')).length === 2 && (await W.listForUser(db, 'u-other')).length === 0, 'those refused tries wrote nothing');
  ok((await W.insert(db, {...e1, reason: '  idempotent credit  ', idempotencyKey: 'idem-key-0001'})).replayed === true, 'the reason is compared after trimming, so a retry with stray spaces is still the same entry');

  // real concurrency: separate transactions, same moment
  const race = async (dbx, tag) => {
    const user = `u-race-${tag}-${Date.now()}`, v = (extra = {}) => ({userId: user, kind: 'credit', amountPiastres: 700, actor: admin, reason: 'race entry', ...extra});
    const rows = async () => (await dbx.query('SELECT count(*) AS n FROM wallet_ledger WHERE user_id = $1', [user])).rows[0].n;
    const results = await Promise.all([1, 2].map(() => dbx.tx(q => W.insert(q, v({idempotencyKey: `race-${tag}-same-01`})))));
    const out = {};
    out.sameKey = results.every(r => r.id === results[0].id) && results.filter(r => r.replayed).length === 1 && await rows() == 1;
    const five = await Promise.all([1, 2, 3, 4, 5].map(() => dbx.tx(q => W.insert(q, v({idempotencyKey: `race-${tag}-five-01`})))));
    out.fiveSame = new Set(five.map(r => r.id)).size === 1 && five.filter(r => r.replayed).length === 4 && await rows() == 2;
    const two = await Promise.all([dbx.tx(q => W.insert(q, v({idempotencyKey: `race-${tag}-diff-01`}))), dbx.tx(q => W.insert(q, v({idempotencyKey: `race-${tag}-diff-02`})))]);
    out.differentKeys = two[0].id !== two[1].id && !two[0].replayed && !two[1].replayed && await rows() == 4 && Number((await dbx.query('SELECT sum(amount_piastres) AS s FROM wallet_ledger WHERE user_id = $1', [user])).rows[0].s) === 2800;
    const clash = await Promise.all([dbx.tx(q => W.insert(q, v({idempotencyKey: `race-${tag}-clash-1`, amountPiastres: 100}))).then(r => 'ok', e => e.status), dbx.tx(q => W.insert(q, v({idempotencyKey: `race-${tag}-clash-1`, amountPiastres: 200}))).then(r => 'ok', e => e.status)]);
    out.sameKeyDifferentData = clash.slice().sort().join() === '409,ok' && await rows() == 5;
    return out;
  };
  const r1 = await race(db, 'mem');
  ok(r1.sameKey, 'two inserts with the same key at the same moment: exactly one row is written, and the other returns that same row');
  ok(r1.fiveSame, 'five at once with one key: one row, four replays of it');
  ok(r1.differentKeys, 'two inserts with different keys at the same moment both write (two rows, the right sum)');
  ok(r1.sameKeyDifferentData, 'the same key with different data at the same moment: one is written, the other is refused with 409');
  const pgUrl = process.env.CI && process.env.DATABASE_URL;
  if (pgUrl) {
    const pg = await createDb({databaseUrl: pgUrl, dataDir: 'memory://'});
    try { const r2 = await race(pg, 'pg'); ok(r2.sameKey && r2.fiveSame && r2.differentKeys && r2.sameKeyDifferentData, 'the same four race checks on real PostgreSQL (CI): ' + JSON.stringify(r2)); } finally { await pg.close(); }
  } else console.log('  (the race checks also run on PostgreSQL in CI, where DATABASE_URL is set)');
}

console.log('-- the net recorded amount is computed');
{
  // u1: credit 50000, payment 45000, refund -45000, adjustment -500, adjustment 1500, payment 90000, refunds -10000 x2
  const expected = 50000 + 45000 - 45000 - 500 + 1500 + 90000 - 10000 - 10000;
  ok(await W.netRecorded(db, 'u1') === expected && expected === 121000, `the net recorded amount is the sum of the rows, in piastres (${expected})`);
  const t = await W.totals(db, 'u1');
  ok(t.credit === 50000 && t.payment_record === 135000 && t.refund === -65000 && t.adjustment === 1000 && Object.keys(t).join() === 'credit,refund,payment_record,adjustment', 'totals group the same rows by kind');
  ok(await W.netRecorded(db, 'u-nobody') === 0 && (await W.totals(db, 'u-nobody')).credit === 0 && await W.netRecorded(db, 'u2') === 200, 'a user with no rows has 0; users do not see each other\'s rows');
  const before = await W.netRecorded(db, 'u1');
  await ins({...base, kind: 'credit', amountPiastres: 1, reason: 'one piastre more'});
  ok(await W.netRecorded(db, 'u1') === before + 1, 'a new row changes the net recorded amount at once (nothing stored to update)');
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
  ok(names.join() === 'forOrder,insert,listForUser,netRecorded,totals' && !names.some(n => /update|delete|remove|set|truncate|edit|void|cancel|balance|spend|available/i.test(n)), `the repo's wallet object has only insert and reads (${names.join(', ')}): no update or delete path`);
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
  for (const f of files0(await readdir(new URL('../server/', import.meta.url)), '../server/').concat(files0(await readdir(new URL('../client/src/', import.meta.url)), '../client/src/'))) if (/\b(repo\.)?wallet\.(insert|netRecorded|balance|totals|listForUser|forOrder)\b|\bWALLET_KINDS\b/.test(await readFile(new URL(f, import.meta.url), 'utf8'))) users.push(f);
  ok(users.length === 0, `no route, script or screen calls the wallet yet${users.length ? ' - FOUND: ' + users.join(', ') : ''}`);
  const doc = await readFile(new URL('../docs/WALLET.md', import.meta.url), 'utf8');
  ok(/append-only/i.test(doc) && /piastres/.test(doc) && /computed/.test(doc) && /no `PAYMENTS_ENABLED`/.test(doc) && /audit row/.test(doc) && /audit-roles\.sql/.test(doc), 'docs/WALLET.md covers append-only, piastres, the computed net recorded amount, the missing PAYMENTS_ENABLED flag, the audit rule and audit-roles.sql');
}
{
  const doc = await readFile(new URL('../docs/WALLET.md', import.meta.url), 'utf8'), priv = await readFile(new URL('../docs/PRIVACY_RETENTION.md', import.meta.url), 'utf8'), cust = await readFile(new URL('../client/src/Customer.jsx', import.meta.url), 'utf8');
  ok(/orders\.amount \* 100/.test(doc) && /order exists/.test(doc) && /grant is the real guard/.test(doc) && /superuser can disable a trigger/.test(doc) && !/for every role/.test(doc) && /re-run `docs\/audit-roles\.sql`/.test(doc), 'docs/WALLET.md: the route rule (order exists, amount = orders.amount x 100), the grant as the real guard, triggers that an owner can disable, and the audit-roles.sql deploy note');
  ok(/not a spendable\s+balance/.test(doc) && /never hold personal data/.test(doc) && !/for every role/.test(mig), 'the docs and the migration say the net recorded amount is not a spendable balance, that reason holds no personal data, and no longer claim the triggers hold "for every role"');
  ok(/wallet_ledger/.test(priv) && /to be set by the owner/.test(priv) && /kept/.test(priv), 'docs/PRIVACY_RETENTION.md: ledger rows are kept after account deletion, retention period to be set by the owner');
  const rolesSql = await readFile(new URL('../docs/audit-roles.sql', import.meta.url), 'utf8'), repoSrc = await readFile(new URL('../server/db/repo.js', import.meta.url), 'utf8');
  const scanned = {'docs/WALLET.md': doc, 'docs/audit-roles.sql': rolesSql, 'migration 011': mig, 'repo.js wallet section': repoSrc.slice(repoSrc.indexOf('// ---------------------------------------------------------------- wallet record ledger'))};
  const wrong = Object.entries(scanned).filter(([, t]) => /for every role/i.test(t) || /wallet\.balance/.test(t)).map(([n]) => n);
  ok(wrong.length === 0 && /THIS grant is the real guard/.test(rolesSql) && /superuser can still\s+-- disable a trigger/.test(rolesSql), `the wording is the same everywhere: no "for every role" and no wallet.balance in WALLET.md, audit-roles.sql, the migration or the repo (found in: ${wrong.join(', ') || 'none'}); audit-roles.sql says the grant is the real guard`);
  ok(/administrator's id/.test(priv) && /reason/.test(priv) && /معرّف المشرف/.test(cust) && /وسبب التسجيل/.test(cust), 'the privacy text (PRIVACY_RETENTION.md and the privacy page) says a row holds who recorded it (the administrator\'s id) and why (the reason)');
  ok(/السجلات المالية/.test(cust) && /مالك المنصة/.test(cust), 'the privacy page says in one sentence that financial records stay after account deletion and the owner sets the period');
  ok(/idempotency_key/.test(doc) && /replayed: true/.test(doc) && /409/.test(doc) && /not write a second audit row for a replay/.test(doc) && /Every admin read of ledger rows/.test(doc) && /no amounts/.test(doc) && /user id that was read/.test(doc) && /may not merge without it/.test(doc), 'docs/WALLET.md: the idempotency rules (same key same data, same key different data, no key) and the hard rule that every admin read of ledger rows writes an audit row (admin id, user id read, row count, no amounts)');
  ok(/wallet_ledger_idempotency_key_uniq UNIQUE \(idempotency_key\)/.test(mig) && /kind = 'payment_record' OR idempotency_key IS NOT NULL/.test(mig), 'the migration holds the unique key and the rule that only a payment record may leave it empty');
  ok(/wallet_ledger_payment_order_chk/.test(mig) && /payment_record' OR order_reference IS NOT NULL/.test(mig), 'the migration holds the CHECK: a payment record needs an order reference');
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
