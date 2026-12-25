// Step 0.6: no email, phone or card number reaches the AI provider from any AI feature; no text goes at all without
// consent; under 18 means no live AI and no marketing; choices are kept with version and time, exported and deleted.
import {spawn} from 'node:child_process';
import {createServer} from 'node:http';
import {mkdtemp, rm, readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {freePort, stopServer} from './helpers.mjs';
import {CONSENT_VERSION, aiBlocked} from '../server/consents.js';
import {draftMessages} from '../server/stage3/aidraft.js';
import {GOLIVE_ITEMS} from '../server/golive.js';

let failures = 0;
const ok = (c, m) => { if (c) console.log('  PASS:', m); else { console.error('  FAIL:', m); failures++; } };
const sent = [];
const provider = createServer((req, res) => { let b = ''; req.on('data', d => b += d); req.on('end', () => { sent.push(b); res.writeHead(200, {'Content-Type': 'application/json'}); res.end(JSON.stringify({choices: [{message: {content: 'Fine.'}}], usage: {}})); }); });
await new Promise(r => provider.listen(0, '127.0.0.1', r));
const dir = await mkdtemp(join(tmpdir(), 'usam-consent-')), port = await freePort(), o = `http://127.0.0.1:${port}`;
const PRIVATE = 'My email is sara.adel@example.com, my phone is 01012345678 or ٠١٠١٢٣٤٥٦٧٨ and my card is 4111 1111 1111 1111.';
const leaked = () => sent.some(x => /sara\.adel|example\.com|1012345678|٠١٠١٢٣٤٥٦٧٨|4111/.test(x));
const ai = {OPENAI_API_KEY: 'test', OPENAI_BASE_URL: `http://127.0.0.1:${provider.address().port}/v1`, OPENAI_MODEL: 'm'};
const child = spawn(process.execPath, ['server/index.js'], {env: {...process.env, ...ai, NODE_ENV: 'test', AI_CONSENT: '', AGE_ASK: 'on', PORT: String(port), DATABASE_URL: '', REDIS_URL: '', CUSTOMER_DB_FILE: join(dir, 'db.json'), LEADS_FILE: join(dir, 'l'), AUDIT_HMAC_KEY: 'k'.repeat(40), ACCESS_ENFORCEMENT: 'open'}, stdio: ['ignore', 'ignore', 'inherit', 'ipc']});
const call = async (path, {method = 'GET', body, cookie} = {}) => { const r = await fetch(o + path, {method, headers: {...(body && {'Content-Type': 'application/json'}), ...(cookie && {cookie})}, body: body && JSON.stringify(body)}); return {status: r.status, data: await r.json().catch(() => ({})), cookie: (r.headers.get('set-cookie') || '').split(';')[0]}; };
const join1 = (name, ageRange) => call('/api/customer/register', {method: 'POST', body: {name, email: `${name.toLowerCase()}@example.org`, password: 'Long-Pass-9471!', ageRange}});
try {
  for (let i = 0; i < 300; i++) { try { if ((await fetch(o + '/api/health')).ok) break; } catch {} await new Promise(r => setTimeout(r, 100)); }
  const coach = (cookie, extra = {}) => call('/api/coach', {method: 'POST', cookie, body: {messages: [{role: 'user', content: PRIVATE}], ...extra}});
  const scene = (cookie, extra = {}) => call('/api/simulation', {method: 'POST', cookie, body: {scenario: {id: 'cafe'}, turns: [{role: 'coach', text: 'Hi'}, {role: 'user', text: PRIVATE}], text: PRIVATE, ...extra}});

  ok((await call('/api/customer/catalog')).data.askAge === true && (await join1('Nobody')).status === 400, 'AGE_ASK=on: sign-up needs an age range');
  const a = (await join1('Adult', 'adult')).cookie;
  const no = await coach(a), guided = await scene(a);
  ok(no.status === 403 && no.data.needConsent === true && /[\u0600-\u06FF]/.test(no.data.errorAr) && guided.status === 200 && guided.data.mode === 'guided' && !sent.length, 'without consent nothing is sent; the coach asks and the scene goes on guided');
  ok((await call('/api/customer/consents', {method: 'PUT', cookie: a, body: {kind: 'age', choice: 'adult'}})).status === 400 && (await call('/api/customer/consents')).status === 401, 'only the two consents can be changed, and only by the learner');
  const yes = await call('/api/customer/consents', {method: 'PUT', cookie: a, body: {kind: 'ai', choice: 'yes'}});
  ok(yes.data.ai === true && yes.data.speech === null && yes.data.version === CONSENT_VERSION, 'the AI consent does not cover speech');
  const live = await coach(a), liveScene = await scene(a);
  ok(live.status === 200 && liveScene.data.mode === 'live' && sent.length === 2 && !leaked() && sent.every(x => x.includes('[EMAIL]') && x.includes('[PHONE]') && x.includes('[CARD]')), 'coach and live scene: email, phone and card are masked at the provider');
  await call('/api/customer/consents', {method: 'PUT', cookie: a, body: {kind: 'ai', choice: 'no'}});
  ok((await coach(a)).status === 403 && sent.length === 2, 'taking the consent back stops it at once');
  const exp = await call('/api/customer/export', {cookie: a});
  ok(exp.data.consents.length === 3 && exp.data.consents.every(c => c.version && c.at), 'every choice is in the export with version and time');
  ok((await coach('')).status === 403 && (await coach('', {consent: CONSENT_VERSION})).status === 200 && !leaked(), 'a visitor on an open site agrees with the request');

  const m = (await join1('Minor', 'under18')).cookie, count = sent.length;
  await call('/api/customer/consents', {method: 'PUT', cookie: m, body: {kind: 'ai', choice: 'yes'}});
  const minor = await coach(m), pref = await call('/api/customer/preferences', {method: 'PUT', cookie: m, body: {marketing: true}});
  ok(minor.status === 403 && minor.data.needConsent === false && sent.length === count && (await scene(m)).data.mode === 'guided' && pref.data.preferences.marketing === false, 'under 18: no live AI even with a yes, and no marketing');

  // the other two AI features call ai.js directly
  Object.assign(process.env, ai);
  const {chat} = await import('../server/ai.js');
  await chat({messages: draftMessages({topic: PRIVATE, level: 'A2'}), feature: 'scene_draft'});
  await chat({messages: [{role: 'user', content: PRIVATE}], feature: 'selftest'});
  ok(sent.length === count + 2 && !leaked(), 'scene drafts and the self-test are masked too');
  let kind = ''; try { await chat({messages: [{role: 'user', content: 'x'.repeat(20001)}]}); } catch (e) { kind = e.kind; }
  ok(kind === 'mask_failed' && sent.length === count + 2, 'when masking fails the text is not sent');
  ok(await aiBlocked(null, null, {}, {AI_CONSENT: 'off', NODE_ENV: 'production'}) === 'consent', 'production ignores AI_CONSENT=off');
  ok((await readFile('client/src/voice/consentGate.jsx', 'utf8')).includes(`CONSENT_VERSION = '${CONSENT_VERSION}'`) && GOLIVE_ITEMS.some(x => x.set?.AGE_ASK), 'browser and server ask with the same version of the text');
} finally { await stopServer(child); provider.close(); await rm(dir, {recursive: true, force: true}); }
console.log(failures ? `\n${failures} data-consent test(s) failed.` : '\nData-consent tests passed.');
process.exit(failures ? 1 : 0);
