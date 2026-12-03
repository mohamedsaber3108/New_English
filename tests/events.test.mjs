// ADM-11: event catalog and metric dictionary on /api/events. Covers: only catalog meta keys in fixed shapes are kept
// (no password or message text is stored), the path loses its query string, live / test / demo traffic, analytics
// consent (none -> nothing stored), the consent event has no user id, migration 007 and its down file, GET catalog,
// and the browser helper sends nothing without consent.
import {spawn} from 'node:child_process';
import {mkdtemp, rm, readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomBytes} from 'node:crypto';
import {freePort, stopServer} from './helpers.mjs';
import {EVENT_CATALOG, METRIC_DICTIONARY, PAGES, ACTIVITY_IDS, cleanMeta, cleanPath, trafficOf} from '../server/events.js';
import {hasAnalyticsConsent, track, CONSENT_KEY} from '../client/src/analytics.js';
import {createDb} from '../server/db/index.js';

let failures = 0;
const ok = (c, m) => { if (c) console.log('  PASS:', m); else { console.error('  FAIL:', m); failures++; } };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const rnd = () => randomBytes(32).toString('hex'); // generated per run, never a literal (secret scan)
const noRetry = {recursive: true, force: true, maxRetries: 5, retryDelay: 200};

// ---------------------------------------------------------------- catalog, meta, path, traffic
console.log('-- catalog and cleaning');
ok(METRIC_DICTIONARY.every(m => Object.hasOwn(EVENT_CATALOG, m.event)), 'every metric reads a catalog event');
ok(Object.values(EVENT_CATALOG).every(e => e.description && Object.values(e.meta).every(f => typeof f === 'function')), 'every catalog event has a description and fixed-shape meta checks');
const SECRET = 'P@ss word 123!';
ok(JSON.stringify(cleanMeta('cta', {id: 'hero-start', password: SECRET, message: 'hello coach'})) === '{"id":"hero-start"}', 'cleanMeta keeps only catalog keys (password and message dropped)');
ok(JSON.stringify(cleanMeta('cta', {id: SECRET})) === '{}' && JSON.stringify(cleanMeta('cta', {id: 'a1b2c3d4e5f6'})) === '{}', 'cta.id is a fixed list: free text and a token-like id are dropped');
ok(JSON.stringify(cleanMeta('lesson_start', {activity: 'eyJhbGciOi'})) === '{}' && JSON.stringify(cleanMeta('lesson_start', {activity: 'cafe'})) === '{"activity":"cafe"}', 'activity is a fixed list (scenario ids and practice areas)');
ok(JSON.stringify(cleanMeta('lesson_complete', {activity: 'coach', xp: 30})) === '{"activity":"coach","xp":30}' && JSON.stringify(cleanMeta('lesson_complete', {xp: '30'})) === '{}' && JSON.stringify(cleanMeta('lesson_complete', {xp: -1})) === '{}', 'numbers must be small whole numbers');
ok(JSON.stringify(cleanMeta('checkout_start', {plan: 'plus', term: 'forever'})) === '{"plan":"plus"}', 'list values outside the list are dropped');
ok(JSON.stringify(cleanMeta('page_view', {any: 'x'})) === '{}' && JSON.stringify(cleanMeta('cta', ['x'])) === '{}' && JSON.stringify(cleanMeta('constructor', {id: 'x'})) === '{}', 'page_view keeps no meta; arrays and non-catalog names keep nothing');
ok(Object.values(EVENT_CATALOG).every(e => Object.values(e.meta).every(f => f === undefined || f('x'.repeat(8)) === undefined)), 'no meta key in the catalog accepts an arbitrary string');
ok(cleanPath('/#reset-password/abc?x=1') === '/#reset-password' && cleanPath('/#home?token=abc') === '/#home' && cleanPath('/?ref=x') === '/' && cleanPath('') === '/' && cleanPath(undefined) === '/', 'cleanPath keeps the known page name only (no query string, nothing after the first hash segment)');
ok(cleanPath('/#a1b2c3token') === null && cleanPath('/home') === null && cleanPath('/a b<script>') === null, 'an unknown page or another path is stored as null');
{
  const {ARABIC_PAGES, WORKSPACE_PAGES} = await import('../client/src/pageMeta.js');
  const {scenarios} = await import('../client/src/data.js');
  const missing = [...ARABIC_PAGES, ...WORKSPACE_PAGES, 'admin'].filter(p => !PAGES.includes(p));
  ok(missing.length === 0, `every client page is in PAGES${missing.length ? ' - MISSING: ' + missing.join(', ') : ''}`);
  ok(scenarios.every(s => ACTIVITY_IDS.includes(s.id)) && ['coach', 'pronunciation', 'writing', 'story', 'review'].every(a => ACTIVITY_IDS.includes(a)), 'every scenario id and practice area is an allowed activity');
}
const req = (h = {}, body = {}) => ({get: k => h[k.toLowerCase()], body});
ok(trafficOf(req(), {NODE_ENV: 'test'}) === 'test' && trafficOf(req({'x-usam-traffic': 'demo'}), {}) === 'test', 'any server that is not production marks traffic test');
ok(trafficOf(req(), {NODE_ENV: 'production', APP_ENV: 'staging'}) === 'test' && trafficOf(req(), {NODE_ENV: 'development', APP_ENV: 'production'}) === 'live', 'APP_ENV wins over NODE_ENV when set (a production build on staging is test)');
ok(trafficOf(req({'x-usam-traffic': 'demo'}), {NODE_ENV: 'production'}) === 'demo' && trafficOf(req({}, {traffic: 'demo'}), {NODE_ENV: 'production'}) === 'demo', 'production: header X-Usam-Traffic: demo or body.traffic demo marks demo');
ok(trafficOf(req(), {NODE_ENV: 'production'}) === 'live' && trafficOf(req({'x-usam-traffic': 'other'}), {NODE_ENV: 'production'}) === 'live', 'production: everything else is live');

// ---------------------------------------------------------------- browser helper
console.log('-- browser helper');
const store = v => ({getItem: k => (k === CONSENT_KEY ? v : null)});
const sent = [];
const fetchFn = (url, init) => { sent.push({url, body: JSON.parse(init.body)}); return Promise.resolve({}); };
ok(!hasAnalyticsConsent(store(null)) && !hasAnalyticsConsent(store('necessary')) && !hasAnalyticsConsent(store('{"necessary":true,"analytics":false}')) && hasAnalyticsConsent(store('analytics')), 'consent is only the banner choice "analytics"');
ok(track('cta', {id: 'x'}, {storage: store('necessary'), fetchFn, path: '/'}) === null && sent.length === 0, 'track() sends nothing without analytics consent');
await track('cta', {id: 'x'}, {storage: store('analytics'), fetchFn, path: '/home'});
ok(sent.length === 1 && sent[0].url === '/api/events' && sent[0].body.consent === 'analytics' && sent[0].body.name === 'cta', "track() with consent posts to /api/events with consent: 'analytics'");

// ---------------------------------------------------------------- migration 007 and its down file
console.log('-- migration 007');
{
  const db = await createDb({databaseUrl: '', dataDir: 'memory://'});
  ok(db.applied.includes('007_event_traffic.sql'), 'migration 007 is applied');
  await db.query("INSERT INTO analytics_events (id, name, path, meta, at) VALUES ('e1', 'page_view', '/', '{}'::jsonb, now())");
  ok((await db.query("SELECT traffic FROM analytics_events WHERE id = 'e1'")).rows[0]?.traffic === 'live', 'existing rows (no traffic given) are live');
  let refused = false;
  try { await db.query("INSERT INTO analytics_events (id, name, path, meta, at, traffic) VALUES ('e2', 'page_view', '/', '{}'::jsonb, now(), 'other')"); } catch { refused = true; }
  ok(refused, 'traffic outside live / test / demo is refused');
  await db.tx(async q => q.exec(await readFile(new URL('../server/db/migrations-down/007_event_traffic.down.sql', import.meta.url), 'utf8')));
  ok((await db.query("SELECT 1 FROM information_schema.columns WHERE table_name = 'analytics_events' AND column_name = 'traffic'")).rows.length === 0 && (await db.query("SELECT 1 FROM schema_migrations WHERE name = '007_event_traffic.sql'")).rows.length === 0, 'the down file drops the column and the migration record');
  ok((await db.query("SELECT 1 FROM analytics_events WHERE id = 'e1'")).rows.length === 1, 'the down file keeps the events');
  await db.close();
}

// ---------------------------------------------------------------- live server
console.log('-- POST /api/events');
const dir = await mkdtemp(join(tmpdir(), 'usam-events-'));
const port = await freePort(), o = `http://127.0.0.1:${port}`;
const RUN = 'ev' + Date.now(), PW = rnd(), DATA = join(dir, 'pglite');
const env = {...process.env, NODE_ENV: 'test', APP_ENV: '', PORT: String(port), DATABASE_URL: '', REDIS_URL: '', PGLITE_DATA_DIR: DATA, CUSTOMER_DB_FILE: join(dir, 'db.json'), LEADS_FILE: join(dir, 'l.jsonl'), RATE_LIMIT_PREFIX: RUN, AUTH_IP_LIMIT: '1000', AUDIT_HMAC_KEY: rnd()};
let child;
const call = async (path, {method = 'GET', body, cookie} = {}) => { const r = await fetch(o + path, {method, headers: {...(body ? {'Content-Type': 'application/json'} : {}), ...(cookie ? {Cookie: cookie} : {})}, body: body ? JSON.stringify(body) : undefined}); let data = {}; try { data = await r.json(); } catch {} return {status: r.status, data, cookie: (r.headers.get('set-cookie') || '').split(';')[0]}; };
try {
  child = spawn(process.execPath, ['server/index.js'], {env, stdio: ['ignore', 'ignore', 'pipe', 'ipc']});
  for (let i = 0; i < 300; i++) { try { if ((await fetch(o + '/api/health')).ok) break; } catch {} await sleep(100); }
  const reg = await call('/api/customer/register', {method: 'POST', body: {name: 'Event Tester', email: `events-${RUN}@example.com`, phone: '01000000000', password: PW}});
  ok(reg.status < 300 && !!reg.cookie, 'a learner is signed in');
  const cat = await call('/api/events/catalog');
  ok(cat.status === 200 && JSON.stringify(Object.keys(cat.data.events)) === JSON.stringify(Object.keys(EVENT_CATALOG)) && cat.data.metrics.length === METRIC_DICTIONARY.length && JSON.stringify(cat.data.traffic) === '["live","test","demo"]', 'GET /api/events/catalog lists the events, the metric dictionary and the traffic kinds');
  ok((await call('/api/events', {method: 'POST', body: {name: 'constructor', consent: 'analytics'}})).status === 400 && (await call('/api/events', {method: 'POST', body: {name: 'login', consent: 'analytics'}})).status === 400, 'a name outside the catalog is 400');
  const none = await call('/api/events', {method: 'POST', cookie: reg.cookie, body: {name: 'cta', meta: {id: 'no-consent'}, path: '/'}});
  ok(none.status === 202 && none.data.stored === false, 'without consent: 202 {stored:false}');
  const yes = await call('/api/events', {method: 'POST', cookie: reg.cookie, body: {name: 'cta', consent: 'analytics', meta: {id: 'hero-start', password: SECRET, message: 'my coach message'}, path: '/#home?email=a@b.c'}});
  ok(yes.status === 202 && yes.data.stored === true, 'with consent: 202 {stored:true}');
  const choice = await call('/api/events', {method: 'POST', cookie: reg.cookie, body: {name: 'consent', meta: {choice: 'necessary'}, path: '/'}});
  ok(choice.data.stored === true, 'the consent event is stored without analytics consent');
  await stopServer(child); child = null;
  const db = await createDb({databaseUrl: '', dataDir: DATA});
  const rows = (await db.query('SELECT name, user_id, path, meta, traffic FROM analytics_events ORDER BY at')).rows;
  await db.close();
  const text = JSON.stringify(rows);
  ok(rows.length === 2 && !rows.some(r => r.meta?.id === 'no-consent'), 'only the 2 allowed events are stored (none without consent)');
  const cta = rows.find(r => r.name === 'cta'), con = rows.find(r => r.name === 'consent');
  ok(cta?.user_id === reg.data.user.id && cta.path === '/#home' && JSON.stringify(cta.meta) === '{"id":"hero-start"}', 'the cta row has the user id, the path without query and only meta.id');
  ok(!text.includes(SECRET) && !text.includes('coach message') && !text.includes('@'), 'no password, message text or email is stored');
  ok(con?.user_id === null && con.meta?.choice === 'necessary', 'the consent row has no user id');
  ok(rows.every(r => r.traffic === 'test'), 'a non-production server stores test traffic');
} catch (e) { console.error('  FAIL: unexpected error', e); failures++; }
finally {
  if (child) await stopServer(child);
  await rm(dir, noRetry);
}

// ---------------------------------------------------------------- docs
const doc = await readFile(new URL('../docs/PRIVACY_RETENTION.md', import.meta.url), 'utf8');
ok(/ADM-11/.test(doc) && /\/api\/events\/catalog/.test(doc) && /007_event_traffic/.test(doc) && /CTA_IDS/.test(doc) && /APP_ENV/.test(doc), 'docs/PRIVACY_RETENTION.md documents the event catalog, the allowlists, APP_ENV, the catalog route and migration 007');
const customerJsx = await readFile(new URL('../client/src/Customer.jsx', import.meta.url), 'utf8');
ok(/سجل استخدام الصفحات \(يُسجَّل فقط بعد اختيارك «السماح بالقياس»/.test(customerJsx), 'the privacy page says usage events are recorded only after the visitor allows measurement');
{
  // client/src/analytics.js is the only sender, and it always adds consent: 'analytics'
  const {readdir} = await import('node:fs/promises');
  const files = (await readdir(new URL('../client/src/', import.meta.url))).filter(f => /\.(js|jsx)$/.test(f));
  const senders = [];
  // also the api helpers: api('events' and customerApi('events' (either quote)
  const sends = src => src.includes('/api/events') || /\b(?:api|customerApi)\(\s*['"`]\/?events\b/.test(src);
  for (const f of files) if (sends(await readFile(new URL('../client/src/' + f, import.meta.url), 'utf8'))) senders.push(f);
  ok(JSON.stringify(senders) === '["analytics.js"]', `the only client file that posts to /api/events is analytics.js (found: ${senders.join(', ')})`);
  ok(sends("customerApi('events', 'POST', x)") && sends('api("events")') && sends("api(`/events`)") && !sends("api('eventsx')") && !sends("customerApi('orders')"), 'the sender search also matches the api helpers (and not other routes)');
}
{
  // the consent event is sent for both choices, without a cookie, and the banner calls it
  const {recordConsent} = await import('../client/src/analytics.js');
  const got = [];
  const fetchFn = (url, init) => { got.push({url, init, body: JSON.parse(init.body)}); return Promise.resolve({}); };
  await recordConsent('necessary', {fetchFn}); await recordConsent('analytics', {fetchFn});
  ok(recordConsent('other', {fetchFn}) === null && got.length === 2 && got.every(g => g.url === '/api/events' && g.body.name === 'consent' && g.init.credentials === 'omit' && !('consent' in g.body)) && got.map(g => g.body.meta.choice).join() === 'necessary,analytics', 'recordConsent sends the consent event for both choices, with no cookie');
  const banner = await readFile(new URL('../client/src/PortalExtras.jsx', import.meta.url), 'utf8');
  ok(/const choose=v=>\{localStorage\.setItem\('usam\.language\.consent',v\);setValue\(v\);recordConsent\(v\)\}/.test(banner), 'the privacy banner records the choice for both buttons');
  ok(/اختيار الخصوصية نفسه \(الضروري فقط أو السماح بالقياس\) يُسجَّل بدون أي معرّف لك/.test(customerJsx), 'the privacy page says the choice itself is recorded without identifiers');
}
{
  // ADM-5 bar and trafficOf share one rule (client/src/environment.js)
  const {environmentName, isProduction} = await import('../client/src/environment.js');
  const {envBadge} = await import('../client/src/adminShell.js');
  const names = ['production', 'prod', 'live', 'PROD', 'eu-1', 'development', 'test', 'staging', 'local', undefined];
  ok(names.every(n => envBadge(n).production === isProduction(n) && (trafficOf(req(), {APP_ENV: n}) === 'test') === !isProduction(n)), 'the environment bar and trafficOf agree for every name');
  ok(['prod', 'live', 'eu-1'].every(n => trafficOf(req(), {APP_ENV: n, NODE_ENV: 'development'}) === 'live'), 'APP_ENV=prod, live or eu-1 counts live traffic');
  ok(['development', 'test', 'staging', 'local'].every(n => trafficOf(req(), {APP_ENV: n, NODE_ENV: 'production'}) === 'test') && trafficOf(req(), {}) === 'test', 'development, test, staging and local (or nothing set) are test traffic');
  ok(environmentName({APP_ENV: 'Staging', NODE_ENV: 'production'}) === 'staging' && environmentName({NODE_ENV: 'production'}) === 'production' && environmentName({}) === 'development', 'the name is APP_ENV, else NODE_ENV, else development');
  const adminSrc = await readFile(new URL('../server/admin.js', import.meta.url), 'utf8'), eventsSrc = await readFile(new URL('../server/events.js', import.meta.url), 'utf8'), shellSrc = await readFile(new URL('../client/src/adminShell.js', import.meta.url), 'utf8');
  ok(/environmentName\(process\.env\)/.test(adminSrc) && /isProduction\(environmentName\(env\)\)/.test(eventsSrc) && /isProduction\(e\)/.test(shellSrc) && !/TEST_COPIES/.test(shellSrc), 'the bar, the session and trafficOf all use the one helper (no second list)');
}

if (failures) { console.error(`\nEvent catalog tests FAILED (${failures}).`); process.exit(1); }
console.log('\nEvent catalog tests passed.');
process.exit(0);
