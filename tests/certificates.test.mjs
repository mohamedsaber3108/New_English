// FEA-15: CEFR-style level certificate (migration 016, server/certificates.js): random number, a QR code that holds
// only the verify URL, a verify page that shows only the shared facts, revoke and reissue, own learner only, behind
// CERTIFICATES, English and Arabic text, never "CEFR certified".
import {spawn} from 'node:child_process';
import {mkdtemp, rm, readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomBytes, randomUUID} from 'node:crypto';
import {freePort, stopServer} from './helpers.mjs';
import * as C from '../server/certificates.js';
import {createDb} from '../server/db/index.js';
import * as repo from '../server/db/repo.js';

let failures = 0;
const ok = (c, m) => { if (c) console.log('  PASS:', m); else { console.error('  FAIL:', m); failures++; } };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const AR = /[\u0600-\u06FF]/;
const BANNED = /cefr[\s-]*certified|certified[\s-]*cefr/i;

console.log('-- numbers, text, pages');
{
  const nums = new Set([...Array(300)].map(() => C.newNumber()));
  ok(nums.size === 300 && [...nums].every(n => C.NUMBER_RE.test(n) && !/[IL01O]/.test(n.slice(4))), 'numbers are random (300 different), USL- and four groups of four, with no look-alike characters');
  ok(C.cleanNumber(' usl-abcd-efgh-jkmn-pqrs ') === 'USL-ABCD-EFGH-JKMN-PQRS' && C.cleanNumber('USL-ABCD') === null && C.cleanNumber('<script>') === null, 'a number is checked before any query');
  const texts = []; const walk = o => { if (o && 'en' in o && 'ar' in o) texts.push(o); else if (o && typeof o === 'object') Object.values(o).forEach(walk); }; walk(C.TEXT);
  ok(texts.length >= 25 && texts.every(t => t.en && !AR.test(t.en) && AR.test(t.ar)) && Object.isFrozen(C.TEXT) && texts.every(Object.isFrozen), `every text has English and Arabic, deep-frozen (${texts.length})`);
  ok(!texts.some(t => BANNED.test(t.en) || BANNED.test(t.ar)) && C.TEXT.level.en.includes('CEFR-style level') && /not issued or approved by the Council of Europe/.test(C.TEXT.basis.en), 'never "CEFR certified": the text says "CEFR-style level" and that the Council of Europe does not issue or approve it');
  const cert = {number: 'USL-ABCD-EFGH-JKMN-PQRS', level: 'B1', skillLevels: {Reading: 'B2'}, shareName: true, displayName: '<b>Sara</b>', issuedAt: '2026-12-04T10:00:00.000Z', status: 'valid'};
  const origin = 'https://example.org', url = C.verifyUrl(origin, cert.number);
  const printed = C.printPage(cert, origin);
  ok(url === 'https://example.org/verify/USL-ABCD-EFGH-JKMN-PQRS' && printed.includes(C.qrSvg(url)) && !/Sara|B1|B2/.test(url), 'the QR code holds only the verify URL with the number: no name, no level, no learner id');
  ok(printed.includes('&lt;b&gt;Sara&lt;/b&gt;') && !printed.includes('<b>Sara</b>') && printed.includes('data-print') && !/onclick=/.test(printed) && printed.includes('<script src="/api/certificate-print.js" defer></script>') && C.PRINT_SCRIPT.includes('window.print()') && /@media print/.test(printed) && !BANNED.test(printed), 'the print page escapes the name, prints with the browser ("Save as PDF"), and never says "CEFR certified"');
  ok(printed.includes('<bdi dir="ltr">B1</bdi>') && printed.includes('<span lang="ar" dir="rtl">'), 'level codes, dates and numbers sit in left-to-right spans inside the Arabic text');
  const noName = C.publicView({...cert, shareName: false, displayName: null}), withName = C.publicView(cert), revoked = C.publicView({...cert, status: 'revoked'});
  ok(Object.keys(noName).sort().join() === 'issuedAt,level,number,skillLevels,valid' && withName.name === '<b>Sara</b>' && JSON.stringify(revoked) === '{"valid":false}' && JSON.stringify(C.publicView(null)) === '{"valid":false}', 'the verify view: only level, skill levels, date and number (the name only when shared); revoked and unknown look the same: not valid');
  const vp = C.verifyPage(withName), bad = C.verifyPage(revoked);
  ok(vp.includes(C.TEXT.valid.ar) && vp.includes('&lt;b&gt;Sara&lt;/b&gt;') && bad.includes(C.TEXT.notValid.en) && bad.includes(C.TEXT.notValid.ar) && !bad.includes('USL-') && /noindex/.test(vp), 'the verify page: valid with the shared facts, escaped; not valid says so in both languages and shows nothing else; not indexed');
  ok(C.reasonFrom({reason: 'misuse'}).reason === 'misuse' && C.reasonFrom({reason: 'because'}).error && C.reasonFrom({reason: 'misuse', note: 'x y z'}).error && C.reasonFrom({reason: 'other', note: 'wrong \u202Ename'}).note === 'wrong name', 'admin reasons come from a fixed list; a note only with "other" (control characters removed)');
}

console.log('-- database');
async function dbChecks(db, tag) {
  const t = m => `${tag}: ${m}`;
  const uid = 'u-cert-' + randomUUID().slice(0, 8);
  await db.tx(q => repo.users.create(q, {id: uid, email: uid + '@example.com', name: 'Sara Ahmed', password: 'x'}));
  const user = {id: uid, name: 'Sara Ahmed'};
  ok((await C.issue(db, repo, user)).status === 409, t('no placement result: no certificate (409)'));
  const past = new Date(Date.now() - 60000).toISOString();
  await repo.learning.insertAssessment(db, {id: 'ov0-' + uid, userId: uid, kind: 'placement-override', answers: {}, result: {level: 'C1', skillLevels: {}}, createdAt: past});
  ok((await C.issue(db, repo, user)).status === 409, t('only an admin level override (placement-override): no certificate (409)'));
  await repo.learning.insertAssessment(db, {id: 'as-' + uid, userId: uid, kind: 'placement', answers: {}, result: {version: 2, level: 'B1', skillLevels: {Listening: 'B1', Reading: 'B2', Grammar: 'A2', Vocabulary: 'B1', Speaking: 'X'}}, createdAt: new Date().toISOString()});
  const a = await C.issue(db, repo, user), again = await C.issue(db, repo, user);
  ok(a.certificate.level === 'B1' && a.certificate.skillLevels.Reading === 'B2' && !('Speaking' in a.certificate.skillLevels) && !a.certificate.shareName && a.certificate.displayName === null && again.existing && again.certificate.number === a.certificate.number, t('issued from the latest result; the same result and choice give the same certificate; unknown skills are dropped'));
  await repo.learning.insertAssessment(db, {id: 'ov1-' + uid, userId: uid, kind: 'placement-override', answers: {}, result: {level: 'C2', skillLevels: {}}, createdAt: new Date(Date.now() + 60000).toISOString()});
  const afterOverride = await C.issue(db, repo, user);
  ok(afterOverride.existing && afterOverride.certificate.number === a.certificate.number && afterOverride.certificate.level === 'B1', t('a newer admin override row is ignored: the certificate still uses the placement result (B1, same number)'));
  const named = await C.issue(db, repo, user, {shareName: true});
  const oldView = await C.verify(db, a.certificate.number), newView = await C.verify(db, named.certificate.number);
  ok(named.certificate.number !== a.certificate.number && JSON.stringify(oldView) === '{"valid":false}' && newView.valid && newView.name === 'Sara Ahmed', t('choosing to share the name issues a new certificate; the old number then fails verify'));
  const rows = await C.listFor(db, uid);
  ok(rows.length === 2 && rows.find(r => r.number === a.certificate.number).replacedBy === named.certificate.number && rows.filter(r => r.status === 'valid').length === 1, t('one valid certificate at a time; the replaced one links to its replacement'));
  const re = await db.tx(q => C.reissue(q, named.certificate.number, 'learner-request'));
  ok(re.old.status === 'revoked' && re.certificate.status === 'valid' && re.certificate.displayName === 'Sara Ahmed' && !(await C.verify(db, named.certificate.number)).valid && (await C.verify(db, re.certificate.number)).valid, t('reissue: a new number with the same facts; the old number fails verify'));
  const rv = await db.tx(q => C.revoke(q, re.certificate.number, 'misuse'));
  const twice = await db.tx(q => C.revoke(q, re.certificate.number, 'misuse'));
  ok(rv.certificate.status === 'revoked' && twice.status === 409 && !(await C.verify(db, re.certificate.number)).valid, t('revoke: the number fails verify; revoking again is refused'));
  ok(JSON.stringify(await C.verify(db, 'USL-AAAA-AAAA-AAAA-AAAA')) === '{"valid":false}' && JSON.stringify(await C.verify(db, "x' OR 1=1 --")) === '{"valid":false}', t('an unknown or malformed number is not valid'));
}
{
  const db = await createDb({databaseUrl: '', dataDir: 'memory://'});
  try {
    const cols = (await db.query("SELECT column_name FROM information_schema.columns WHERE table_name = 'certificates' ORDER BY ordinal_position")).rows.map(r => r.column_name);
    ok(db.applied.includes('016_certificates.sql') && cols.includes('number') && cols.includes('share_name') && !cols.includes('email'), `migration 016 creates certificates (${cols.length} columns, no email column)`);
    await dbChecks(db, 'embedded');
  } finally { await db.close(); }
  const plain = await createDb({databaseUrl: '', dataDir: 'memory://'});
  try {
    await plain.tx(async q => q.exec(await readFile(new URL('../server/db/migrations-down/016_certificates.down.sql', import.meta.url), 'utf8')));
    ok((await plain.query("SELECT 1 FROM information_schema.tables WHERE table_name = 'certificates'")).rows.length === 0 && (await plain.query("SELECT 1 FROM schema_migrations WHERE name = '016_certificates.sql'")).rows.length === 0, 'the down file removes the table and the migration record');
  } finally { await plain.close(); }
}

console.log('-- API');
{
  const rnd = () => randomBytes(24).toString('hex');
  const dir = await mkdtemp(join(tmpdir(), 'usam-cert-'));
  const procs = [], PW = rnd(), RUN = 'ct' + Date.now();
  const baseEnv = {...process.env, NODE_ENV: 'test', REDIS_URL: '', DATABASE_URL: '', RATE_LIMIT_PREFIX: RUN, AUTH_IP_LIMIT: '1000', AUTH_EMAIL_LIMIT: '1000', API_RATE_LIMIT_PER_MIN: '100000', AUDIT_HMAC_KEY: rnd(), ADMIN_MFA_KEY: rnd(), LEADS_FILE: join(dir, 'l.jsonl'), CUSTOMER_DB_FILE: join(dir, 'db.json'), ACCESS_ENFORCEMENT: 'open', SITE_ORIGIN: 'https://example.org'};
  delete baseEnv.CERTIFICATES; delete baseEnv.VERIFY_RATE_LIMIT;
  const start = async env => {
    const port = await freePort();
    const child = spawn(process.execPath, ['server/index.js'], {env: {...baseEnv, ...env, PORT: String(port)}, stdio: ['ignore', 'ignore', 'pipe', 'ipc']});
    procs.push(child);
    const o = `http://127.0.0.1:${port}`;
    for (let i = 0; i < 300; i++) { try { if ((await fetch(o + '/api/health')).ok) return {o, child}; } catch {} if (child.exitCode !== null) break; await sleep(100); }
    throw Error('server did not start');
  };
  const call = async (o, p, {method = 'GET', body, cookie} = {}) => { const r = await fetch(o + p, {method, headers: {...(body ? {'Content-Type': 'application/json'} : {}), ...(cookie ? {Cookie: cookie} : {})}, body: body ? JSON.stringify(body) : undefined}); const text = await r.text(); let data = {}; try { data = JSON.parse(text); } catch {} return {status: r.status, data, text, headers: r.headers, cookie: (r.headers.get('set-cookie') || '').split(';')[0]}; };
  const register = async (o, name) => { const email = `${name.toLowerCase().replace(/\s+/g, '')}-${RUN}-${Math.random().toString(36).slice(2, 6)}@example.com`; return {cookie: (await call(o, '/api/customer/register', {method: 'POST', body: {name, email, phone: '01000000000', password: 'correct-horse-battery-staple'}})).cookie, email}; };
  const place = (o, cookie) => call(o, '/api/assessment', {method: 'POST', cookie, body: {answers: {v1: 0, g1: 1, r1: 0, l1: 0, g2: 1, v2: 0}}});
  const cli = (args, extra) => new Promise(r => { const p = spawn(process.execPath, args, {env: {...baseEnv, ...extra}, stdio: 'ignore'}); p.on('exit', r); });
  try {
    const off = await start({});
    const a0 = await register(off.o, 'Off Learner');
    ok((await call(off.o, '/api/health')).data.certificates === false && (await call(off.o, '/api/customer/certificates', {method: 'POST', cookie: a0.cookie, body: {}})).status === 404 && (await call(off.o, '/api/customer/certificates')).status === 404 && (await call(off.o, '/verify/USL-AAAA-AAAA-AAAA-AAAA')).status === 404 && (await call(off.o, '/api/verify/USL-AAAA-AAAA-AAAA-AAAA')).status === 404, 'flag off: every certificate route and the verify page are 404, signed in or not');
    await stopServer(off.child);

    const ownerEmail = `owner-${RUN}@example.com`;
    ok(await cli(['scripts/create-admin.mjs', '--email', ownerEmail, '--name', 'Owner', '--role', 'owner'], {ADMIN_PASSWORD: PW}) === 0, 'owner account created');
    const on = await start({CERTIFICATES: 'true'});
    ok((await call(on.o, '/api/health')).data.certificates === true && (await call(on.o, '/api/customer/certificates', {method: 'POST', body: {}})).status === 401, 'flag on: health says so; signed out -> 401');
    const A = await register(on.o, 'Sara Ahmed'), B = await register(on.o, 'Omar Ali');
    const none = await call(on.o, '/api/customer/certificates', {method: 'POST', cookie: A.cookie, body: {}});
    ok(none.status === 409 && none.data.errorAr, 'no placement result yet: 409 with the message in English and Arabic');
    await place(on.o, A.cookie);
    const ia = await call(on.o, '/api/customer/certificates', {method: 'POST', cookie: A.cookie, body: {}});
    const n1 = ia.data.certificate?.number;
    ok(ia.status === 201 && C.NUMBER_RE.test(n1) && ia.data.verifyUrl === `https://example.org/verify/${n1}` && ia.data.certificate.level === 'B1' && ia.headers.get('cache-control') === 'no-store', `issued: number ${n1}, level B1, the verify URL holds only the number`);
    const vj = await call(on.o, `/api/verify/${n1}`), vh = await call(on.o, `/verify/${n1}`);
    ok(vj.data.valid === true && Object.keys(vj.data).sort().join() === 'issuedAt,level,number,skillLevels,valid' && !vh.text.includes('Sara') && !vh.text.includes(A.email) && vh.text.includes(C.TEXT.valid.en) && vh.headers.get('x-robots-tag')?.includes('noindex') && vh.headers.get('cache-control') === 'no-store', 'the public check shows only the level, skills, date and number: no name (not shared), no email; no-store, not indexed');
    const named = await call(on.o, '/api/customer/certificates', {method: 'POST', cookie: A.cookie, body: {shareName: true}});
    const n2 = named.data.certificate.number;
    ok(n2 !== n1 && (await call(on.o, `/api/verify/${n2}`)).data.name === 'Sara Ahmed' && (await call(on.o, `/api/verify/${n1}`)).data.valid === false && (await call(on.o, `/verify/${n1}`)).text.includes(C.TEXT.notValid.ar), 'sharing the name: a new number shows the name; the old number is now not valid');
    const pr = await call(on.o, `/api/customer/certificates/${n2}/print`, {cookie: A.cookie});
    ok(pr.status === 200 && pr.text.includes(C.qrSvg(`https://example.org/verify/${n2}`)) && pr.text.includes('Sara Ahmed') && !BANNED.test(pr.text), 'the print page: the QR code of the verify URL, the shared name, never "CEFR certified"');
    ok((await call(on.o, `/api/customer/certificates/${n2}/print`, {cookie: B.cookie})).status === 404 && (await call(on.o, `/api/customer/certificates/${n1}/print`, {cookie: A.cookie})).status === 404 && (await call(on.o, '/api/customer/certificates', {cookie: B.cookie})).data.certificates.length === 0, 'own learner only: another learner cannot print it; a replaced certificate does not print; B has none');
    const exp = (await call(on.o, '/api/customer/export', {cookie: A.cookie})).data;
    ok(exp.certificates?.length === 2 && exp.certificates.some(c => c.number === n2 && c.status === 'valid'), 'the data export lists the learner\'s certificates');

    // admin: revoke and reissue
    const login = async email => (await call(on.o, '/api/admin/auth/login', {method: 'POST', body: {email, password: PW}})).cookie;
    const owner = await login(ownerEmail);
    ok((await call(on.o, `/api/admin/certificates/${n2}/revoke`, {method: 'POST', cookie: owner, body: {reason: 'misuse'}})).data.stepUp === true, 'admin: without a fresh step-up -> 403');
    await call(on.o, '/api/admin/auth/step-up', {method: 'POST', cookie: owner, body: {password: PW}});
    ok((await call(on.o, `/api/admin/certificates/${n2}/reissue`, {method: 'POST', cookie: owner, body: {}})).status === 400, 'admin: the reason is required');
    const ri = await call(on.o, `/api/admin/certificates/${n2}/reissue`, {method: 'POST', cookie: owner, body: {reason: 'learner-request'}});
    const n3 = ri.data.certificate?.number;
    ok(ri.status === 200 && ri.data.revoked === n2 && (await call(on.o, `/api/verify/${n2}`)).data.valid === false && (await call(on.o, `/api/verify/${n3}`)).data.name === 'Sara Ahmed', 'admin reissue: the old number fails verify, the new one is valid with the same facts');
    const rv = await call(on.o, `/api/admin/certificates/${n3}/revoke`, {method: 'POST', cookie: owner, body: {reason: 'other', note: 'issued for a test'}});
    ok(rv.status === 200 && (await call(on.o, `/api/verify/${n3}`)).data.valid === false && (await call(on.o, `/api/admin/certificates/${n3}/revoke`, {method: 'POST', cookie: owner, body: {reason: 'misuse'}})).status === 409, 'admin revoke: the number fails verify; a second revoke is refused');
    const auditRows = [...((await call(on.o, '/api/admin/audit?event=certificate_reissued', {cookie: owner})).data.items || []), ...((await call(on.o, '/api/admin/audit?event=certificate_revoked', {cookie: owner})).data.items || [])];
    ok(auditRows.length === 2 && auditRows.every(e => e.actor?.type === 'admin' && e.meta?.number && e.meta?.reason) && auditRows.some(e => e.meta.note === 'issued for a test'), 'admin: each revoke and reissue writes an audit row (who, the number, the reason)');
    ok((await call(on.o, '/api/admin/certificates/USL-AAAA-AAAA-AAAA-AAAA/revoke', {method: 'POST', cookie: owner, body: {reason: 'misuse'}})).status === 404, 'admin: an unknown number is 404');
    await stopServer(on.child);

    // the verify page has its own rate limit per address
    const lim = await start({CERTIFICATES: 'true', VERIFY_RATE_LIMIT: '3'});
    const tries = [];
    for (let i = 0; i < 4; i++) tries.push((await call(lim.o, '/api/verify/USL-AAAA-AAAA-AAAA-AAAA')).status);
    ok(tries.join() === '200,200,200,429' && (await call(lim.o, '/api/health')).status === 200, `verify rate limit: the 4th check in the window gets 429 (limit 3 for the test; ${tries.join(',')}); other routes are not limited by it`);
    await stopServer(lim.child);
  } finally {
    for (const p of procs) try { p.kill(); } catch {}
    await sleep(300);
    await rm(dir, {recursive: true, force: true, maxRetries: 5, retryDelay: 200});
  }
}
if (process.env.DATABASE_URL) {
  const {default: pg} = await import('pg');
  const admin = new pg.Client({connectionString: process.env.DATABASE_URL}); await admin.connect();
  const name = 'usam_cert_' + Date.now();
  await admin.query(`CREATE DATABASE ${name}`);
  const u = new URL(process.env.DATABASE_URL); u.pathname = '/' + name;
  const pgdb = await createDb({databaseUrl: u.toString()});
  try { await dbChecks(pgdb, 'postgres'); }
  finally { await pgdb.close(); await admin.query(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`); await admin.end(); }
} else console.log('  (DATABASE_URL not set: the database checks also run on PostgreSQL in CI)');

console.log('-- app and docs');
{
  const main = await readFile(new URL('../client/src/main.jsx', import.meta.url), 'utf8');
  ok(/certificatesOn&&account&&<MyCertificate\/>/.test(main) && /setCertificatesOn\(d\.certificates===true\)/.test(main), 'main.jsx: "My certificate" shows on the Progress page only when the server has CERTIFICATES on and the learner is signed in');
  const doc = await readFile(new URL('../docs/CERTIFICATES.md', import.meta.url), 'utf8');
  ok(/CERTIFICATES=true/.test(doc) && /016_certificates/.test(doc) && /CEFR-style/.test(doc) && !BANNED.test(doc.replace(/never says "CEFR certified"/g, '')) && /Save as PDF/.test(doc) && doc.includes(C.TEXT.notValid.ar), 'docs/CERTIFICATES.md: the flag, the migration, the wording rule, the print page and the Arabic text');
}

if (failures) { console.error(`\nCertificate tests FAILED (${failures}).`); process.exit(1); }
console.log('\nCertificate tests passed.');
process.exit(0);
