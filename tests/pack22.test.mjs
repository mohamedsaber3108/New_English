// Pack 22 (A6): fixes from the whole-app security review. Each block below matches one finding in docs/SECURITY_REVIEW.md.
import {mkdtemp, rm, readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomBytes, randomUUID} from 'node:crypto';
import express from 'express';
import {freePort} from './helpers.mjs';
import {ipBucket} from '../server/ratelimit.js';
import {wrapAsync, wrapHandler} from '../server/asyncRoutes.js';
import {wsOriginOk, wsAddress, createRoomGuard} from '../server/wsGuard.js';
import {WebSocketServer, WebSocket} from 'ws';
import {createServer} from 'node:http';
import {errorHandler} from '../server/observability.js';
import {passwordHash, checkPassword, scryptStats} from '../server/passwords.js';

let failures = 0;
const ok = (c, m) => { if (c) console.log('  PASS:', m); else { console.error('  FAIL:', m); failures++; } };
const src = p => readFile(new URL('../' + p, import.meta.url), 'utf8');
const rnd = () => randomBytes(24).toString('hex'); // generated per run, never a literal (secret scan)

console.log('-- one rate-limit bucket per IPv6 /64 (finding M2)');
ok(ipBucket('203.0.113.9') === '203.0.113.9' && ipBucket('::ffff:203.0.113.9') === '203.0.113.9', 'an IPv4 address is its own bucket, and so is its IPv6-mapped form');
ok(ipBucket('2001:db8:1:2::1') === ipBucket('2001:0db8:0001:0002:ffff:ffff:ffff:ffff') && ipBucket('2001:db8:1:2::1') === '2001:0db8:0001:0002::/64', 'every address in one /64 is one bucket');
ok(ipBucket('2001:db8:1:3::1') !== ipBucket('2001:db8:1:2::1'), 'a different /64 is a different bucket');
ok(ipBucket('::1') === '0000:0000:0000:0000::/64' && ipBucket('fe80::1%eth0') === 'fe80:0000:0000:0000::/64', 'short forms and zone ids are handled');
ok(ipBucket(undefined) === 'local' && ipBucket('') === 'local' && ipBucket('not an ip') === 'not an ip' && ipBucket('x'.repeat(200)).length === 64, 'odd input never throws and stays short');

console.log('-- at most a few password hashes at once (finding M2)');
process.env.SCRYPT_CONCURRENCY = '2'; process.env.SCRYPT_QUEUE = '1';
const before = scryptStats().started;
let peak = 0; const watch = setInterval(() => { peak = Math.max(peak, scryptStats().running); }, 5);
const results = await Promise.allSettled([1, 2, 3, 4].map(i => passwordHash('a long enough password ' + i)));
clearInterval(watch);
ok(results.filter(r => r.status === 'fulfilled').length === 3 && results.filter(r => r.status === 'rejected' && r.reason.status === 503).length === 1, 'with 2 at once and 1 waiting, the fourth request is refused with a 503');
ok(peak <= 2 && scryptStats().running === 0 && scryptStats().waiting === 0 && scryptStats().started - before === 4, 'never more than 2 ran together, and everything is released afterwards');
const stored = results.find(r => r.status === 'fulfilled').value;
ok(await checkPassword('a long enough password 1', stored) || await checkPassword('a long enough password 2', stored) || await checkPassword('a long enough password 3', stored), 'the hashes still verify');
{
  process.env.SCRYPT_CONCURRENCY = '1'; process.env.SCRYPT_QUEUE = '0';
  const slow = passwordHash('first password in the line');
  const refused = await passwordHash('second password, no room').then(() => null, e => e);
  const admin = passwordHash('administrator password', {priority: true});
  const [a, b] = await Promise.all([slow, admin]);
  ok(refused && refused.status === 503 && refused.busy === true, 'with no room in the queue an ordinary hash is refused as "busy"');
  ok(typeof a === 'string' && typeof b === 'string' && scryptStats().running === 0, 'an administrator hash is not refused for a full ordinary queue: it waits its turn and goes first');
  // but only 16 priority hashes may wait: 1 running + 16 waiting are fine, the 18th is refused
  const flood = await Promise.allSettled(Array.from({length: 18}, (_, i) => passwordHash('priority flood ' + i, {priority: true})));
  ok(flood.filter(r => r.status === 'rejected' && r.reason.busy).length === 1 && flood.filter(r => r.status === 'fulfilled').length === 17, 'administrator hashes cannot flood the line either: at most 16 wait (one more is refused)');
  ok(scryptStats().running === 0 && scryptStats().waiting === 0, 'and the line is empty again afterwards');
}
delete process.env.SCRYPT_CONCURRENCY; delete process.env.SCRYPT_QUEUE;

console.log('-- a failing async handler answers at once (finding Low 7)');
{
  const app = express(); const router = wrapAsync(express.Router());
  router.get('/boom', async () => { throw new Error('database is down'); });
  router.get('/boom-sync', () => { throw new Error('sync failure'); });
  router.get('/fine', async (_req, res) => { res.json({ok: true}); });
  router.get('/two', (_req, _res, next) => next(), async (_req, res) => res.json({two: true}));
  app.use(router); app.use((err, _req, res, _next) => res.status(500).json({error: 'generic'}));
  const port = await freePort(); const server = await new Promise(r => { const s = app.listen(port, '127.0.0.1', () => r(s)); });
  const t0 = Date.now(), get = async p => { const r = await fetch(`http://127.0.0.1:${port}${p}`, {signal: AbortSignal.timeout(3000)}); return {status: r.status, body: await r.json()}; };
  const a = await get('/boom'), b = await get('/boom-sync'), c = await get('/fine'), d = await get('/two');
  ok(a.status === 500 && a.body.error === 'generic' && b.status === 500 && Date.now() - t0 < 2500, 'a rejected promise and a thrown error both reach the error handler (before, the request hung)');
  ok(c.body.ok === true && d.body.two === true, 'working handlers, and a list of handlers, behave as before');
  const eh = (err, req, res, next) => {};
  ok(wrapHandler(eh) === eh && wrapHandler('x') === 'x', 'error handlers (four arguments) and non-functions are left alone');
  server.close();
}

console.log('-- web socket guards (finding Low 10)');
ok(wsOriginOk(undefined, 'site.test') && wsOriginOk('https://site.test', 'site.test') && wsOriginOk('http://127.0.0.1:4100', '127.0.0.1:4100'), 'no Origin (a script) and the same host are allowed');
ok(!wsOriginOk('https://evil.example', 'site.test') && !wsOriginOk('https://site.test.evil.example', 'site.test') && !wsOriginOk('null', 'site.test') && !wsOriginOk('not a url', 'site.test'), 'another site, a look-alike host, "null" and garbage are refused');
const via = (remote, xff) => ({socket: {remoteAddress: remote}, headers: xff ? {'x-forwarded-for': xff} : {}});
ok(wsAddress(via('127.0.0.1', '6.6.6.6, 198.51.100.7')) === '198.51.100.7', 'behind the proxy the last forwarded address counts (a forged first entry does not)');
ok(wsAddress(via('203.0.113.5', '6.6.6.6')) === '203.0.113.5', 'a direct connection ignores X-Forwarded-For');
ok(wsAddress(via('::1', '2001:db8:1:2::9')) === ipBucket('2001:db8:1:2::1') && wsAddress({headers: {}}) === 'local', 'IPv6 clients are counted by /64, and a missing address does not throw');

const until = async (f, ms = 3000) => { const t0 = Date.now(); while (!f() && Date.now() - t0 < ms) await new Promise(r => setTimeout(r, 10)); };
console.log('-- a real web socket (finding Low 10)');
{
  const guard = createRoomGuard({max: 2}), http = createServer(), wss = new WebSocketServer({server: http, path: '/rooms'});
  wss.on('connection', (ws, req) => { if (!guard.admit(ws, req)) return; ws.send('welcome'); });
  const port = await freePort(); await new Promise(r => http.listen(port, '127.0.0.1', r));
  const open = (origin) => new Promise(res => { const w = new WebSocket(`ws://127.0.0.1:${port}/rooms`, origin ? {origin} : {}); let welcome = false; w.on('message', () => { welcome = true; res({w, welcome: true}); }); w.on('close', (code) => res({w, welcome, code})); w.on('error', () => {}); });
  const bad = await open('https://evil.example');
  ok(!bad.welcome && bad.code === 1008, 'a page from another site is closed with 1008 and gets nothing');
  const same = await open(`http://127.0.0.1:${port}`), plain = await open();
  ok(same.welcome && plain.welcome, 'the same site, and a client with no Origin, are admitted');
  const third = await open();
  ok(!third.welcome && third.code === 1013 && guard.held().size === 1 && [...guard.held().values()][0] === 2, 'the third socket from one address is closed with 1013 (limit 2)');
  same.w.close(); await new Promise(r => same.w.once('close', r)); await until(() => [...guard.held().values()][0] === 1);
  const fourth = await open();
  ok(fourth.welcome && [...guard.held().values()][0] === 2, 'closing a socket frees its place');
  for (const x of [plain.w, fourth.w]) x.close();
  await until(() => guard.held().size === 0);
  ok(guard.held().size === 0, 'the counter returns to zero when every socket is closed (no leak, wrong-origin sockets never counted)');
  wss.close(); http.close();
}

console.log('-- the real routers');
const dir = await mkdtemp(join(tmpdir(), 'usam-pack22-')), RUN = 'p22' + Date.now().toString(36);
Object.assign(process.env, {NODE_ENV: 'test', CUSTOMER_DB_FILE: join(dir, 'c.json'), AUDIT_HMAC_KEY: rnd(), REDIS_URL: '', RATE_LIMIT_PREFIX: RUN, AUTH_IP_LIMIT: '5', AUTH_EMAIL_LIMIT: '50', SITE_ORIGIN: 'https://site.test'});
const {customerRouter} = await import('../server/customer.js');
const {operationsRouter} = await import('../server/operations.js');
const customer = customerRouter();
let server;
try {
  // separate budgets
  const run = async (mw, ip) => { let out = 'next'; await mw({ip, body: {}}, {status: c => ({json: () => { out = c; }})}, () => {}); return out; };
  const first = []; for (let i = 0; i < 6; i++) first.push(await run(customer.throttle, '198.51.100.1'));
  ok(first.slice(0, 5).every(x => x === 'next') && first[5] === 429, 'learner sign-in: the sixth try from one address in the window is refused');
  ok(await run(customer.adminThrottle, '198.51.100.1') === 'next', 'administrator sign-in has its own budget: the same address is not locked out of it');
  const v6 = []; for (let i = 0; i < 6; i++) v6.push(await run(customer.throttle, `2001:db8:9:9:${(i + 1).toString(16)}::${i + 1}`));
  ok(v6[5] === 429, 'six different addresses in one IPv6 /64 share one budget');

  process.env.AUTH_IP_LIMIT = '500'; // the unit checks above are done; the HTTP checks below must not hit the limit
  const app = express(); app.use(express.json({limit: '96kb'})); app.use('/api', customer.router); app.use('/api', operationsRouter(customer));
  app.use(errorHandler());
  const port = await freePort(); server = await new Promise(r => { const s = app.listen(port, '127.0.0.1', () => r(s)); });
  const O = `http://127.0.0.1:${port}`;
  const call = async (path, {method = 'GET', body, cookie} = {}) => { const r = await fetch(O + path, {method, headers: {...(body ? {'Content-Type': 'application/json'} : {}), ...(cookie ? {Cookie: cookie} : {}), Origin: O}, body: body ? JSON.stringify(body) : undefined}); let data = {}; try { data = await r.json(); } catch {} return {status: r.status, data, headers: r.headers, cookie: (r.headers.get('set-cookie') || '').split(';')[0]}; };
  const PW = 'correct horse battery staple ' + RUN;

  // reset: a made-up token costs no hash
  const h0 = scryptStats().started;
  const fake = await call('/api/customer/password/reset', {method: 'POST', body: {token: randomBytes(32).toString('hex'), password: PW}});
  ok(fake.status === 400 && scryptStats().started === h0, 'a made-up reset token is refused without any password hashing');
  // reset: a real token still works
  const db = await customer.db(), uid = randomUUID(), email = `reset-${RUN}@example.com`;
  const oldHash = await customer.passwordHash('old password for test ' + RUN);
  await db.tx(q => customer.repo.users.create(q, {id: uid, email, name: 'Reset Test', phone: '01000000000', password: oldHash, status: 'active', emailVerified: true, createdAt: new Date().toISOString()}));
  const token = randomBytes(32).toString('hex');
  await db.tx(q => customer.repo.tokens.issue(q, {hash: customer.hash(token), userId: uid, purpose: 'reset', expires: Date.now() + 600000}));
  ok(await customer.repo.tokens.valid(db, customer.hash(token), 'reset') && await customer.repo.tokens.valid(db, customer.hash(token), 'reset') && !(await customer.repo.tokens.valid(db, customer.hash(token), 'verify')) && !(await customer.repo.tokens.valid(db, customer.hash(token), 'reset', Date.now() + 700000)), 'checking a token does not use it up, and checks the purpose and the expiry');
  const h1 = scryptStats().started;
  const good = await call('/api/customer/password/reset', {method: 'POST', body: {token, password: PW}});
  ok(good.status === 200 && scryptStats().started === h1 + 1, 'a real token resets the password (one hash)');
  ok((await call('/api/customer/password/reset', {method: 'POST', body: {token, password: PW}})).status === 400, 'and works only once');
  const login = await call('/api/customer/login', {method: 'POST', body: {email, password: PW}});
  ok(login.status === 200 && login.cookie, 'the new password signs in');

  // a busy hash queue answers 503 with Retry-After on the real login route (not a wrong-password 401, not a plain 500)
  process.env.SCRYPT_CONCURRENCY = '1'; process.env.SCRYPT_QUEUE = '0';
  const outcomes = await Promise.all([1, 2, 3, 4].map(i => fetch(O + '/api/customer/login', {method: 'POST', headers: {'Content-Type': 'application/json', Origin: O}, body: JSON.stringify({email: `nobody${i}-${RUN}@example.com`, password: 'a long enough wrong password'})}).then(r => ({status: r.status, retry: r.headers.get('retry-after')}))));
  delete process.env.SCRYPT_CONCURRENCY; delete process.env.SCRYPT_QUEUE;
  ok(outcomes.some(o => o.status === 503 && o.retry === '2') && outcomes.every(o => [401, 429, 503].includes(o.status)), `under load, sign-in answers "busy" (503 with Retry-After), never a wrong-password answer for a request that was not checked (${outcomes.map(o => o.status).join(',')})`);

  // forgot: the answer does not wait for the email
  const fg = await call('/api/customer/password/forgot', {method: 'POST', body: {email}});
  ok(fg.status === 200 && fg.data.ok === true, 'the forgot-password answer is the same generic one');

  // orders: ten an hour per learner
  process.env.ORDER_CREATE_LIMIT = '3';
  const codes = []; for (let i = 0; i < 5; i++) codes.push((await call('/api/customer/orders', {method: 'POST', cookie: login.cookie, body: {plan: 'essential', term: 'monthly', language: 'English'}})).status);
  ok(codes.slice(0, 3).every(s => s !== 429) && codes[3] === 429 && codes[4] === 429, `order creation is limited per learner (${codes.join(',')})`);
  delete process.env.ORDER_CREATE_LIMIT;

  // export: no admin ids, gateway fields
  await db.query("INSERT INTO orders (reference, user_id, plan, term, language, amount, status, created_at, activated_by, manual_payment_reference, gateway_session_id, paymob_order_id, transaction_id) VALUES ('ORD-P22-1', $1, 'essential', 'monthly', 'English', 100, 'paid', now(), 'admin-secret-id', 'manual-ref', 'gw-session-1', 'pm-1', 'tx-1')", [uid]);
  const ex = await call('/api/customer/export', {cookie: login.cookie});
  const text = JSON.stringify(ex.data.orders || []);
  ok(ex.status === 200 && ex.data.orders.some(o => o.reference === 'ORD-P22-1' && o.plan === 'essential' && o.term === 'monthly' && o.amount === 100 && o.status === 'paid' && o.language === 'English') && !/admin-secret-id|manual-ref|gw-session-1|pm-1|tx-1|activatedBy|gatewaySessionId|transactionId/.test(text), 'the data export lists orders with the same fields as the Orders screen, with no admin ids or gateway ids');

  // certificate print script
  const js = await fetch(O + '/api/certificate-print.js');
  ok(js.status === 200 && /javascript/.test(js.headers.get('content-type')) && /window\.print\(\)/.test(await js.text()), 'the print page script is served from this site');

  // mpgs return: a made-up reference is not looked up
  const ret = await fetch(O + '/api/mpgs/return?ref=' + encodeURIComponent('x'.repeat(300)), {redirect: 'manual'});
  ok(ret.status === 303 && /payment=unknown/.test(ret.headers.get('location') || '') && !/ref=/.test(ret.headers.get('location') || ''), 'the payment return page with a made-up reference answers "unknown" and keeps nothing');
} finally {
  if (server) server.close();
  try { await customer.storageClose(); } catch {}
  await rm(dir, {recursive: true, force: true});
}

console.log('-- wiring (source)');
const idx = await src('server/index.js'), adm = await src('server/admin.js'), cert = await src('server/certificates.js');
ok(/connect-src 'self' "\+wsSelf\(req\)/.test(idx) && !/connect-src 'self' ws: wss:"\+gw/.test(idx), 'the page policy lets web sockets go to this site only');
ok(/roomGuard\.admit\(ws,req\)/.test(idx) && /ROOM_SOCKETS_PER_IP\|\|100/.test(idx), 'the room socket goes through the guard (Origin and count) before anything else');
ok((adm.match(/customer\.adminThrottle/g) || []).length === 3 && !/customer\.throttle/.test(adm), 'the three administrator sign-in routes use the administrator budget');
ok(!/onclick=/.test(cert), 'no inline script handler is left on the certificate page');

if (failures) { console.error(`\nPack 22 tests FAILED (${failures}).`); process.exit(1); }
console.log('\nPack 22 tests passed.');
process.exit(0);
