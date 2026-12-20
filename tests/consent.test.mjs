// SHC-4: the consent purpose list, the stored choice (old values still read), hasConsent, and the provider list kept in
// step with docs/PRIVACY_RETENTION.md and wired into the banner and the privacy page.
import {readFile, readdir} from 'node:fs/promises';
import {readClient} from './i18n-source.mjs';

let failures = 0;
const ok = (c, m) => { if (c) console.log('  PASS:', m); else { console.error('  FAIL:', m); failures++; } };

// a tiny in-memory localStorage and event target, so the module runs as it does in the browser
const mem = new Map(), events = [];
globalThis.localStorage = {getItem: k => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)), removeItem: k => mem.delete(k)};
globalThis.dispatchEvent = e => { events.push(e.type); return true; };

const c = await import('../client/src/consent.js');

ok(c.PURPOSES.map(p => p.id).join(',') === 'necessary,analytics', 'two purposes: necessary, analytics');
ok(c.PURPOSES.find(p => p.id === 'necessary').required === true && c.PURPOSES.find(p => p.id === 'analytics').required === false, 'necessary is required, analytics is optional');
ok(c.PURPOSES.every(p => p.title && p.text), 'every purpose has a title and text');

// reading the stored value, old and new forms
ok(c.parseConsent(null) === null, 'no stored value: not chosen yet');
ok(c.parseConsent('') === null && c.parseConsent('yes') === null && c.parseConsent('{"analytics":"true"}') === null && c.parseConsent('[1]') === null, 'broken or unknown values: not chosen yet (the banner shows again)');
// policy version: only a choice made under the current POLICY_VERSION counts; anything older asks again
ok(/^\d{4}-\d{2}-\d{2}$/.test(c.POLICY_VERSION), `POLICY_VERSION is a date (${c.POLICY_VERSION})`);
ok(c.parseConsent('necessary') === null && c.parseConsent('analytics') === null, "old plain strings 'necessary' / 'analytics' have no policy: asked again");
ok(c.parseConsent(JSON.stringify({necessary: true, analytics: false})) === null && c.parseConsent(JSON.stringify({v: 1, necessary: true, analytics: true, at: 'x'})) === null, 'old objects without a policy: asked again');
ok(c.parseConsent(JSON.stringify({v: 1, policy: '2000-01-01', necessary: true, analytics: true})) === null, 'a choice under another policy version: asked again');
ok(c.parseConsent(JSON.stringify({v: 1, policy: c.POLICY_VERSION, necessary: true, analytics: true, at: 'x'}))?.analytics === true && c.parseConsent(JSON.stringify({v: 1, policy: c.POLICY_VERSION, necessary: true, analytics: false}))?.analytics === false, 'a choice under the current policy reads (on and off)');

// hasConsent: no choice means no
mem.clear();
ok(c.readConsent() === null && c.hasConsent('analytics') === false, 'nothing stored: hasConsent(analytics) is false');
ok(c.hasConsent('necessary') === true, 'necessary is always allowed');
ok(c.hasConsent('ads') === false, 'an unknown purpose is never allowed');

// saving
const saved = c.saveConsent(false);
const raw = JSON.parse(mem.get(c.CONSENT_KEY));
ok(raw.v === 1 && raw.policy === c.POLICY_VERSION && raw.necessary === true && raw.analytics === false && !Number.isNaN(Date.parse(raw.at)) && Object.keys(raw).join() === 'v,policy,necessary,analytics,at', 'saveConsent(false) stores {v, policy, necessary, analytics, at}');
ok(saved.analytics === false && c.hasConsent('analytics') === false, 'after "necessary only": analytics stays off');
ok(events.at(-1) === c.CONSENT_EVENT, 'saving tells the page (consent event) so the banner and the privacy page update');
c.saveConsent(true);
ok(c.hasConsent('analytics') === true, 'after "allow": analytics is on');
c.saveConsent('yes');
ok(c.hasConsent('analytics') === false, 'only a real true turns analytics on');

// providers: complete rows, and the same providers as the operator doc
const FIELDS = ['id', 'name', 'when', 'sent', 'notSent', 'logs', 'off'];
ok(c.PROVIDERS.length >= 4 && c.PROVIDERS.every(p => FIELDS.every(f => typeof p[f] === 'string' && p[f].trim())), 'every provider says when, what is sent, what is not, our logs, and when it is off');
ok(new Set(c.PROVIDERS.map(p => p.id)).size === c.PROVIDERS.length, 'provider ids are unique');
const doc = await readFile(new URL('../docs/PRIVACY_RETENTION.md', import.meta.url), 'utf8');
const section = doc.slice(doc.indexOf('## Providers'));
const rows = section.split('\n').filter(l => /^\| (?!Provider|---)/.test(l)).map(l => l.split('|')[1].trim());
const DOC_NAME = {openai: /^OpenAI/, paymob: /^Paymob/, resend: /^Resend/, speech: /speech service/};
ok(rows.length === c.PROVIDERS.length, `docs/PRIVACY_RETENTION.md lists as many providers as consent.js (${rows.length} vs ${c.PROVIDERS.length})`);
ok(c.PROVIDERS.every(p => DOC_NAME[p.id] && rows.some(r => DOC_NAME[p.id].test(r))), 'each provider in consent.js has its row in the doc');
ok(/## Consent purposes/.test(doc) && /hasConsent\('analytics'\)/.test(doc), 'the doc describes the purposes and the hasConsent rule');

// content, not only names: the doc's "Our logs" and "Off when" cells equal this English text. It lives here, not in
// consent.js, because consent.js ships to every visitor and must not carry table, column or setting names.
const DOC_CELLS = {
  openai: {logs: 'counts only (requests, tokens, cost) in the metrics and `ai_usage`; no message text', off: 'without `OPENAI_API_KEY`, or when an administrator turns live AI off (ADM-13 switch)'},
  paymob: {logs: "the provider reply as received (`payment_events.raw_body`, it includes the billing data); replies linked to the learner's orders are deleted with the account (a reply that matched no order stays); payment log lines carry event and order ids, not the reply", off: 'until all `PAYMOB_*` keys and an https `SITE_ORIGIN` are set'},
  resend: {logs: 'no message text and no address in the logs', off: 'without `RESEND_API_KEY` and `EMAIL_FROM`'},
  speech: {logs: 'nothing (this server never receives audio)', off: 'until the learner presses a voice button'},
};
ok(c.PROVIDERS.every(p => !('doc' in p)) && Object.keys(DOC_CELLS).join() === c.PROVIDERS.map(p => p.id).join(), 'the English doc cells are kept in this test, one per provider, and not in consent.js');
const cells = Object.fromEntries(section.split('\n').filter(l => /^\| (?!Provider|---)/.test(l)).map(l => { const c = l.split('|').slice(1, -1).map(s => s.trim()); return [c[0], c]; }));
const header = section.split('\n').find(l => /^\| Provider/.test(l)).split('|').slice(1, -1).map(s => s.trim());
ok(header.join(',') === 'Provider,When,What is sent,Not sent,Our logs,Off when', `the doc table has the "Our logs" and "Off when" columns (${header.join(', ')})`);
for (const p of c.PROVIDERS) {
  const row = Object.entries(cells).find(([name]) => DOC_NAME[p.id].test(name))?.[1] || [];
  ok(row[4] === DOC_CELLS[p.id].logs && row[5] === DOC_CELLS[p.id].off, `${p.id}: the doc's "Our logs" and "Off when" cells match`);
}
// the Arabic cells carry the same key facts
const FACTS = {
  openai: {logs: [/أعدادًا فقط/, /وحدات النص/, /بدون نص/], off: [/مفتاح/, /مشرف/]},
  paymob: {logs: [/رد البوابة كما وصل/, /اسمك وبريدك وهاتفك/, /المرتبطة بطلباتك تُحذف مع حسابك/, /أرقام العملية والطلب فقط/], off: [/مفاتيح البوابة/, /رابط آمن/]},
  resend: {logs: [/لا تحفظ نص الرسالة/], off: [/مفتاح/, /المرسل/]},
  speech: {logs: [/لا شيء/], off: [/زر الصوت/]},
};
ok(c.PROVIDERS.every(p => FACTS[p.id] && FACTS[p.id].logs.every(r => r.test(p.logs)) && FACTS[p.id].off.every(r => r.test(p.off))), 'the Arabic "our logs" and "when off" text states the same facts as the doc');
// the code counts tokens, not words: the Arabic must not say "words"
ok(!/كلمات|الكلمات/.test(c.PROVIDERS.find(p => p.id === 'openai').logs) && /tokensIn, tokensOut/.test(await readFile(new URL('../server/ai.js', import.meta.url), 'utf8')), 'OpenAI: the Arabic says text units (tokens), not words, as server/ai.js counts');
ok(!/متوقف اليوم/.test(c.PROVIDERS.find(p => p.id === 'paymob').when), 'Paymob is described as "when turned on", not "off today"');

// and the code still does what the claims say
const src = async f => readFile(new URL('../' + f, import.meta.url), 'utf8');
const ai = await src('server/ai.js'), ops = await src('server/operations.js'), mig = await src('server/db/migrations/003_money_hardening.sql'), adminJs = await src('server/admin.js'), indexJs = await src('server/index.js'), cust = await src('server/customer.js');
const logCalls = t => [...t.matchAll(/\blog\(\s*'(?:info|warn|error)'[^;]*/g)].map(m => m[0]);
ok(logCalls(ai).every(l => !/messages|text|content|body/.test(l)) && /usageSink\(\{userId, route: feature, tokensIn, tokensOut, costMicro\}\)/.test(ai), 'OpenAI: server/ai.js logs no message text and records only counts (tokens, cost)');
ok(/aiSwitch\.set\(/.test(adminJs) && /aiSwitch\.isOff\(\)/.test(indexJs) && /setLiveOffCheck/.test(ai), 'OpenAI: an administrator can turn live AI off (the ADM-13 switch is checked on the AI routes)');
ok(/raw_body\s+text NOT NULL/.test(mig) && /includes the customer's billing data/.test(mig), 'Paymob: payment_events keeps the provider reply as received (raw_body, with billing data)');
ok(/if \(!process\.env\.RESEND_API_KEY \|\| !process\.env\.EMAIL_FROM\) return \{sent: false\}/.test(ops) && logCalls(ops).every(l => !/email|to\b|body|subject/.test(l)), 'Resend: off without RESEND_API_KEY and EMAIL_FROM, and operations.js logs no address or message');
// Resend: the one function that really sends, and what it does on failure
const serverFiles = (await readdir(new URL('../server/', import.meta.url), {recursive: true})).filter(f => /\.js$/.test(f));
const senders = []; for (const f of serverFiles) if ((await src('server/' + f.split('\\').join('/'))).includes('api.resend.com')) senders.push(f);
const sendFn = ops.slice(ops.indexOf('async function sendEmail'), ops.indexOf('export function operationsRouter'));
ok(senders.join() === 'operations.js' && /fetch\('https:\/\/api\.resend\.com\/emails'/.test(sendFn) && !/\blog\(|console\./.test(sendFn) && /throw Error\('email_provider'\)/.test(sendFn), `Resend: only operations.js sendEmail() calls the API; it logs nothing and fails with a fixed code, no address or text (${senders.join(', ')})`);
const sendCalls = [...ops.matchAll(/await sendEmail\(/g)].length, sendCatches = [...ops.matchAll(/await sendEmail\([^]*?catch\s*(\([^)]*\))?\s*\{([^}]*)\}/g)].map(m => m[2]);
// a caller that does not wait (security review L6: the answer must not depend on the send) must still swallow a failure silently
const fireCalls = [...ops.matchAll(/(?<!await )(?<!function )\bsendEmail\(\{/g)].length, fireCatches = [...ops.matchAll(/(?<!await )(?<!function )\bsendEmail\(\{[^]*?\}\)\.catch\(\(\) => \{\}\)/g)].length;
ok(sendCalls + fireCalls >= 2 && sendCatches.length === sendCalls && fireCatches === fireCalls && sendCatches.every(b => !/\blog\(|console\./.test(b)), `Resend: every caller catches a send failure without logging it (${sendCalls} awaited, ${fireCalls} not awaited)`);
// Paymob: log lines carry ids only, and the deletion path removes the replies linked to the learner's orders
const payLogs = logCalls(cust).filter(l => /payment|webhook|paymob/i.test(l));
ok(payLogs.length >= 1 && payLogs.every(l => { const fields = (/\{([^}]*)\}/.exec(l)?.[1] || '').split(',').map(s => s.split(':')[0].trim()).filter(Boolean); return fields.every(f => ['eventId', 'order', 'appliedTo', 'constraint', 'requestId'].includes(f)); }), `Paymob: payment log lines carry only event and order ids (${payLogs.length} lines)`);
ok(!logCalls(cust).some(l => /rawBody|raw_body|req\.body|billing/.test(l)), 'Paymob: no log line in customer.js carries the provider reply or billing data');
const repoJs = await src('server/db/repo.js');
ok(/removeForUser\(q, userId\) \{ await q\.query\('DELETE FROM payment_events WHERE order_ref IN \(SELECT reference FROM orders WHERE user_id = \$1\)/.test(repoJs) && /await repo\.paymentEvents\.removeForUser\(q, req\.customer\.id\)/.test(cust), 'Paymob: account deletion removes the replies whose order belongs to the learner (unmatched replies stay, as the doc says)');

// one number for "180 days": consent.js, the server default and the privacy page agree
const serverDefault = Number(/ANALYTICS_RETENTION_DAYS \|\| (\d+)/.exec(cust)?.[1]);
const page = await readClient('Customer.jsx');
const toAr = n => String(n).replace(/\d/g, d => '٠١٢٣٤٥٦٧٨٩'[d]);
ok(c.ANALYTICS_RETENTION_DAYS === serverDefault, `consent.js ANALYTICS_RETENTION_DAYS (${c.ANALYTICS_RETENTION_DAYS}) equals the server default (${serverDefault})`);
ok(c.PURPOSES.find(p => p.id === 'analytics').text.includes(toAr(serverDefault) + ' يومًا') && page.includes('سجل استخدام الصفحات: ' + toAr(serverDefault) + ' يومًا'), 'the banner text and the privacy page state the same number of days');
ok(doc.includes('deleted after 180 days') && /client\/src\/consent\.js/.test(doc.slice(doc.indexOf('deleted after 180 days'), doc.indexOf('deleted after 180 days') + 200)), 'the doc sentence about 180 days names consent.js');
ok(/لا يشمل المدرب والدفع والبريد/.test(c.FEATURES_NOTE) && /Default taken, owner may change/.test(doc), 'the analytics choice is said not to cover the coach, checkout and email (default taken, owner may change)');
// the English lists keep step with the Arabic originals: same ids, same order, same retention number, same providers as the doc
ok(c.PURPOSES_EN.map(p => p.id + p.required).join() === c.PURPOSES.map(p => p.id + p.required).join() && c.PROVIDERS_EN.map(p => p.id).join() === c.PROVIDERS.map(p => p.id).join(), 'the English purposes and providers have the same ids, order and required flags as the Arabic ones');
ok(c.PURPOSES_EN.find(p => p.id === 'analytics').text.includes(`${c.ANALYTICS_RETENTION_DAYS} days`) && !/[\u0600-\u06FF]/.test(JSON.stringify([c.PURPOSES_EN, c.PROVIDERS_EN, c.FEATURES_NOTE_EN])), 'the English analytics text names the same number of days, and the English lists hold no Arabic');

// wiring: the banner and the privacy page read the lists, and nothing else writes the key by hand
const extras = await readClient('PortalExtras.jsx');
const marketing = await readClient('Marketing.jsx');
ok(/purposesFor\(getActiveLang\(\)\)\.map/.test(extras) && /providersFor\(getActiveLang\(\)\)\.map/.test(extras), 'the banner and the privacy page render the two lists');
ok(/addEventListener\('storage'/.test(extras) && /e\.key===CONSENT_KEY/.test(extras), 'a choice made in another tab is picked up (storage event)');
const bannerSrc = extras.slice(extras.indexOf('export function ConsentBanner'), extras.indexOf('export function ConsentChoices'));
const bannerButtons = [...bannerSrc.matchAll(/<button([^]*?)>(?:الضروري فقط|السماح بالقياس)<\/button>/g)].map(m => m[1].replace(/\s*onClick=\{\(\)=>saveConsent\((true|false)\)\}/, '').trim());
ok(bannerButtons.length === 2 && bannerButtons[0] === bannerButtons[1], `the two banner buttons have equal weight (same attributes: ${bannerButtons.join(' | ')})`);
ok(!/localStorage\.setItem\('usam\.language\.consent'/.test(extras), 'the banner saves through saveConsent, not a raw localStorage write');
ok(/<ConsentChoices\/>/.test(marketing) && /<DataFlowNotice\/>/.test(marketing) && /<ConsentBanner\/>/.test(marketing), 'the privacy page shows the choices and the data-flow table; the banner stays mounted');

// internal names never reach the browser: not in the client sources, and not in the built bundle (dist/, from the last
// build; npm test builds it when missing, the e2e jobs build it fresh)
const INTERNAL = ['payment_events', 'raw_body', 'ai_usage', 'PAYMOB_', 'RESEND_API_KEY', 'EMAIL_FROM', 'OPENAI_API_KEY'];
const clientFiles = (await readdir(new URL('../client/src/', import.meta.url), {recursive: true})).filter(f => /\.(jsx?|css)$/.test(f));
const inClient = []; for (const f of clientFiles) { const t = await readFile(new URL('../client/src/' + f.split('\\').join('/'), import.meta.url), 'utf8'); for (const n of INTERNAL) if (t.includes(n)) inClient.push(`${f}: ${n}`); }
ok(inClient.length === 0, `no client source holds an internal table, column or setting name (${inClient.join(', ') || 'none'})`);
const distAssets = await readdir(new URL('../dist/assets/', import.meta.url)).catch(() => null);
if (!distAssets) ok(false, 'dist/assets exists to check the built bundle (run npm run build:app)');
else {
  const inDist = []; for (const f of distAssets.filter(x => /\.(js|css|html)$/.test(x))) { const t = await readFile(new URL('../dist/assets/' + f, import.meta.url), 'utf8'); for (const n of INTERNAL) if (t.includes(n)) inDist.push(`${f}: ${n}`); }
  const html = await readFile(new URL('../dist/index.html', import.meta.url), 'utf8');
  ok(inDist.length === 0 && !INTERNAL.some(n => html.includes(n)), `the built bundle holds none of ${INTERNAL.join(', ')} (${inDist.join(', ') || 'none found'})`);
}

// ---- one send gate (client/src/send.js) ----
const after = [];
{
  const sent = [], realFetch = globalThis.fetch;
  globalThis.fetch = (url, init) => { sent.push({url, init}); return Promise.resolve({ok: true}); };
  after.push(() => { globalThis.fetch = realFetch; });
  const g = await import('../client/src/send.js');
  mem.clear();
  ok(g.sendOptional('analytics', {name: 'page_view'}) === false && sent.length === 0, 'sendOptional: no stored choice -> nothing is sent');
  c.saveConsent(false);
  ok(g.sendOptional('analytics', {name: 'page_view'}) === false && sent.length === 0, 'sendOptional: "necessary only" -> nothing is sent');
  c.saveConsent(true);
  ok(g.sendOptional('analytics', {name: 'page_view', path: '/'}) === true && sent.length === 1 && sent[0].url === '/api/events' && sent[0].init.headers['X-Consent-Analytics'] === '1' && sent[0].init.keepalive === true && sent[0].init.credentials === 'same-origin', 'sendOptional: analytics allowed -> one same-origin POST to /api/events with X-Consent-Analytics: 1 (keepalive)');
  ok(g.sendOptional('ads', {}) === false && g.sendOptional('necessary', {}) === false && sent.length === 1, 'sendOptional: an unknown or non-optional purpose sends nothing');
  mem.set(c.CONSENT_KEY, JSON.stringify({v: 1, policy: '2000-01-01', necessary: true, analytics: true}));
  ok(g.sendOptional('analytics', {}) === false && sent.length === 1, 'sendOptional: a choice under an old policy version sends nothing');
  // fromUserGesture: speech starts only with transient user activation
  const nav = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  Object.defineProperty(globalThis, 'navigator', {value: {userActivation: {isActive: false}}, configurable: true});
  const outside = g.fromUserGesture();
  Object.defineProperty(globalThis, 'navigator', {value: {userActivation: {isActive: true}}, configurable: true});
  const inside = g.fromUserGesture();
  if (nav) Object.defineProperty(globalThis, 'navigator', nav); else delete globalThis.navigator;
  ok(outside === false && inside === true, 'fromUserGesture: false without user activation, true inside a click');
  const mainJsx = await readFile(new URL('../client/src/main.jsx', import.meta.url), 'utf8'), mkt = await readClient('Marketing.jsx');
  ok(/const say=\(text,rate=1\)=>\{if\(!\('speechSynthesis'in window\)\|\|!fromUserGesture\(\)\)return false;/.test(mainJsx) && /const listen=\(onText,onEnd\)=>\{const R=[^;]*;if\(!R\|\|!fromUserGesture\(\)\)return false;/.test(mainJsx) && /const play=\(\)=>\{if\(!\('speechSynthesis'in window\)\|\|!fromUserGesture\(\)\)return;/.test(mkt), 'read-aloud, voice typing and the landing demo start only from a user gesture');
  // every say(...) / listen(...) / play call sits in a click handler, with no await before it in that handler
  const callers = [...(mainJsx + mkt).matchAll(/onClick=\{(\(\)=>\{?[^}]*?\b(?:say|listen)\(|play\})/g)].length;
  const afterAwait = /await[^;{}]{0,200}\b(say|listen)\(/.test(mainJsx) || /await[^;{}]{0,200}\bplay\(/.test(mkt);
  ok(callers >= 8 && !afterAwait, `voice calls are made straight from click handlers (${callers}), never after an await`);
  const speakSites = [...(mainJsx + mkt).matchAll(/speechSynthesis\.speak\(|\br\.start\(\)/g)].length;
  ok(speakSites === 3, `speech starts in exactly the three guarded places (${speakSites})`);

  // scan: no optional send outside the gate (with a positive control)
  // any string literal that is the events path or ends in it ('events', '/events', 'api/events', `${base}/events`,
  // 'events?x'), so a call through any helper (api('events'), customerApi('events'), genericApi('/events')) is caught
  const EVENTS_PATH = /['"`](?:[^'"`\s]*\/)?events(?:[/?][^'"`]*)?['"`]/;
  const FORBIDDEN = [/\/api\/events/, /sendBeacon/, /fetch\(\s*['"`][^'"`]*\/events/, EVENTS_PATH];
  const offenders = src => FORBIDDEN.filter(r => r.test(src));
  ok(offenders("navigator.sendBeacon('/x')").length === 1 && offenders("fetch('/api/events',{})").length >= 2 && offenders('const a = 1').length === 0, 'the scan catches a beacon and an events fetch (positive control)');
  const helperCalls = ["api('events',{name:'cta'})", 'customerApi("events","POST",{})', 'genericApi(`/events`,{method:"POST"})', "post(base+'/events')", "x('api/events?x=1')", 'y(`${root}/events`)'];
  ok(helperCalls.every(s => offenders(s).length >= 1), `the scan catches calls through any helper that reach the events path (${helperCalls.length} forms)`);
  ok(['data.js: "Dynamic events"', 'options={events}', "'myevents'", "'/eventsx'", 'const events = 1'].every(s => offenders(s).length === 0), 'and does not flag the word "events" in text, a variable named events, or another path');
  const files = (await readdir(new URL('../client/src/', import.meta.url), {recursive: true})).filter(f => /\.(jsx?|mjs)$/.test(f)).map(f => f.split('\\').join('/'));
  const bad = []; for (const f of files) { if (f === 'send.js') continue; if (offenders(await readFile(new URL('../client/src/' + f, import.meta.url), 'utf8')).length) bad.push(f); }
  ok(files.includes('send.js') && bad.length === 0, `no client file except send.js sends events or beacons (${bad.join(', ') || 'none'}; ${files.length} files scanned)`);
  for (const f of ['../client/public/sw.js', '../client/public/offline.js']) { const t = await readFile(new URL(f, import.meta.url), 'utf8').catch(() => ''); if (offenders(t).length) bad.push(f); }
  ok(bad.length === 0, 'the service worker and the offline page send no events either');
}

for (const f of after) f(); // the real fetch again, for the server checks below

// ---- the e2e seeds use the current policy version (otherwise the banner would cover the pages under test) ----
{
  const e2eDir = new URL('./e2e/', import.meta.url);
  const seeds = [];
  for (const f of (await readdir(e2eDir)).filter(x => x.endsWith('.mjs') && x !== 'consent.e2e.mjs')) for (const m of (await readFile(new URL(f, e2eDir), 'utf8')).matchAll(/usam\.language\.consent', JSON\.stringify\((\{[^}]*\})\)/g)) seeds.push([f, m[1]]);
  ok(seeds.length >= 8 && seeds.every(([, s]) => s.includes(`policy: '${c.POLICY_VERSION}'`)), `every e2e consent seed carries the current policy (${seeds.length} seeds)`);
}

// ---- server: POST /api/events stores an event only with the analytics consent flag ----
{
  const {spawn} = await import('node:child_process');
  const {mkdtemp, rm} = await import('node:fs/promises');
  const {tmpdir} = await import('node:os');
  const {join} = await import('node:path');
  const {freePort, stopServer} = await import('./helpers.mjs');
  const dir = await mkdtemp(join(tmpdir(), 'usam-consent-'));
  const port = await freePort(), o = `http://127.0.0.1:${port}`;
  const child = spawn(process.execPath, ['server/index.js'], {env: {...process.env, NODE_ENV: 'test', PORT: String(port), DATABASE_URL: '', REDIS_URL: '', CUSTOMER_DB_FILE: join(dir, 'db.json'), LEADS_FILE: join(dir, 'l.jsonl'), RATE_LIMIT_PREFIX: 'cs' + Date.now(), ACCESS_ENFORCEMENT: 'open'}, stdio: ['ignore', 'ignore', 'ignore', 'ipc']});
  try {
    for (let i = 0; i < 300; i++) { try { if ((await fetch(o + '/api/health')).ok) break; } catch {} await new Promise(r => setTimeout(r, 100)); }
    const post = headers => fetch(o + '/api/events', {method: 'POST', headers: {'Content-Type': 'application/json', ...headers}, body: JSON.stringify({name: 'page_view', path: '/'})}).then(r => r.status);
    ok(await post({}) === 403, 'POST /api/events without X-Consent-Analytics: 403, nothing stored');
    ok(await post({'X-Consent-Analytics': '0'}) === 403 && await post({'X-Consent-Analytics': 'yes'}) === 403, 'any other flag value: 403');
    ok(await post({'X-Consent-Analytics': '1'}) === 202, 'with X-Consent-Analytics: 1 (what the gate sends): 202');
    // order: no consent is refused before the body is looked at
    const raw = (headers, body) => fetch(o + '/api/events', {method: 'POST', headers: {'Content-Type': 'application/json', ...headers}, body}).then(r => r.status);
    ok(await raw({}, JSON.stringify({name: 'not-an-event'})) === 403, 'no consent and a bad event name: 403, not 400 (consent is checked first)');
    ok(await raw({}, '{broken json') === 403, 'no consent and a malformed body: 403, before the JSON parser could answer 400');
    ok(await raw({'X-Consent-Analytics': '1'}, '{broken json') === 400, 'with consent and a malformed body: 400 from the parser');
    ok(await raw({'X-Consent-Analytics': '1'}, JSON.stringify({name: 'not-an-event'})) === 400, 'with consent and a bad event name: 400');
    // CORS: the server never allows another origin, so the custom header blocks cross-site sends at the preflight
    const pre = await fetch(o + '/api/events', {method: 'OPTIONS', headers: {Origin: 'https://evil.example', 'Access-Control-Request-Method': 'POST', 'Access-Control-Request-Headers': 'content-type,x-consent-analytics'}});
    const post2 = await fetch(o + '/api/events', {method: 'POST', headers: {Origin: 'https://evil.example', 'Content-Type': 'application/json', 'X-Consent-Analytics': '1'}, body: JSON.stringify({name: 'page_view'})});
    ok(!pre.headers.get('access-control-allow-origin') && !pre.headers.get('access-control-allow-headers') && !post2.headers.get('access-control-allow-origin'), `CORS: no Access-Control-Allow-Origin on /api/events (preflight ${pre.status}), so a browser on another site cannot send the consent header`);
    const serverSrc = (await Promise.all(['index.js', 'operations.js', 'customer.js', 'admin.js'].map(f => readFile(new URL('../server/' + f, import.meta.url), 'utf8')))).join('\n');
    ok(!/(setHeader|header|set)\(\s*['"]Access-Control-Allow|\bcors\(/i.test(serverSrc), 'no CORS middleware and no code that sets an Access-Control-Allow header anywhere in the server');
    // the only writer of analytics events is this route
    const all = []; for (const f of (await readdir(new URL('../server/', import.meta.url), {recursive: true})).filter(x => x.endsWith('.js'))) { const t = await readFile(new URL('../server/' + f.split('\\').join('/'), import.meta.url), 'utf8'); if (/analytics\.add\(/.test(t)) all.push(f); }
    ok(all.join() === 'operations.js' && (await readFile(new URL('../server/operations.js', import.meta.url), 'utf8')).split('analytics.add(').length === 2, `the only analytics.add caller is POST /api/events (${all.join(', ')})`);
    const ops = await readFile(new URL('../server/operations.js', import.meta.url), 'utf8');
    ok(/every event at POST \/api\/events is optional analytics\. Default taken, owner may change/.test(ops) && /export const requireAnalyticsConsent/.test(ops), 'the server rule is labelled default taken, owner may change');
  } finally { await stopServer(child); await rm(dir, {recursive: true, force: true}); }
}

// ---- the doc ----
{
  const d = await readFile(new URL('../docs/PRIVACY_RETENTION.md', import.meta.url), 'utf8');
  ok(/POLICY_VERSION/.test(d) && /banner (comes back|returns) once/i.test(d), 'the doc says the banner returns once after a policy change');
  ok(/sendOptional/.test(d) && /X-Consent-Analytics/.test(d) && /voice button/.test(d), 'the doc names the send gate, the server flag and the speech guard');
  ok(/no server-side proof of consent/i.test(d), 'the doc says there is no server-side proof of consent');
}

if (failures) { console.error(`\nconsent tests FAILED (${failures}).`); process.exit(1); }
console.log('\nconsent tests passed.');
