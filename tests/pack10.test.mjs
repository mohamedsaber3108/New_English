// Pack 10: AI-drafted scenes (feature 5) and grammar checks through a self-hosted LanguageTool (feature 7).
// The AI provider and LanguageTool are local fakes; nothing leaves this machine.
import {spawn} from 'node:child_process';
import {mkdtemp, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomBytes} from 'node:crypto';
import express from 'express';
import {freePort, stopServer, PROVIDER_SECRETS} from './helpers.mjs';
import {cleanBrief, draftMessages, parseDraft, freeId, DRAFT} from '../server/stage3/aidraft.js';
import {grammarConfigured, grammarUrl, shapeMatches, checkGrammar, GRAMMAR_MAX_IN_FLIGHT} from '../server/grammar.js';
import {BUILTIN_SITUATIONS} from '../server/stage3/situations.js';

let failures = 0;
const ok = (c, m) => { if (c) console.log('  PASS:', m); else { console.error('  FAIL:', m); failures++; } };
const rnd = () => randomBytes(24).toString('hex');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const code = async (fn, status) => { try { await fn(); return false; } catch (e) { return e.status === status; } };

console.log('-- AI scene drafts');
const scene = JSON.parse(JSON.stringify(BUILTIN_SITUATIONS.find(s => s.id === 'cafe-order')));
ok(await code(() => cleanBrief({topic: 'hi'}), 400) && cleanBrief({topic: 'At the <b>pharmacy</b>', level: 'Z9'}).level === 'A2' && !/[<>]/.test(cleanBrief({topic: 'At the <b>pharmacy</b>'}).topic), 'a brief needs 5 characters; markup is removed; an unknown level becomes A2');
const msgs = draftMessages({topic: 'At the pharmacy', level: 'B1'});
ok(msgs.length === 2 && /ONE JSON object/.test(msgs[0].content) && msgs[1].content === 'Level: B1. Scene: At the pharmacy', 'the prompt asks for one JSON scene at the chosen level');
const good = parseDraft('Here you go:\n```json\n' + JSON.stringify({...scene, id: 'Pharmacy Visit!'}) + '\n```');
ok(good.errors.length === 0 && good.situation.enabled === false && good.situation.source === 'ai-draft' && /^ai-pharmacy-visit$/.test(good.situation.id), 'a valid reply becomes a hidden draft with a safe "ai-" id');
ok(parseDraft('no json here').situation === null && parseDraft('{not json}').situation === null, 'a reply with no scene, or broken JSON, is reported, not saved');
ok(parseDraft(JSON.stringify({...scene, start: 'nowhere'})).errors.length > 0, 'a draft that fails the scene checks comes back with its problems');
const firstNode = Object.keys(scene.nodes)[0];
const evil = parseDraft(JSON.stringify({...scene, enabled: true, custom: true, extra: {x: 1}, __proto__x: 1, title: '<img src=x onerror=alert(1)>Cafe', nodes: {...scene.nodes, [firstNode]: {...scene.nodes[firstNode], say: '<script>alert(1)</script>' + 'a'.repeat(900)}}}));
const evilText = JSON.stringify(evil.situation);
ok(!/[<>]/.test(evilText) && evil.situation.nodes[firstNode].say.length <= DRAFT.text && evil.situation.enabled === false && !('extra' in evil.situation) && !('custom' in evil.situation) && !('__proto__x' in evil.situation), 'model text loses < and >, strings are capped, and only known fields are kept (no enabled:true, no extra keys)');
const big = {...scene, nodes: Object.fromEntries(Array.from({length: 12}, (_, i) => ['n' + i, {say: 'Hello', intents: Array.from({length: 9}, (_, j) => ({id: 'i' + j, label: 'x', match: Array.from({length: 20}, (_, k) => 'w' + k), next: 'n0'}))}])), start: 'n0'};
const capped = parseDraft(JSON.stringify(big)).situation;
ok(Object.keys(capped.nodes).length === DRAFT.nodes && capped.nodes.n0.intents.length === DRAFT.intents && capped.nodes.n0.intents[0].match.length === DRAFT.match && parseDraft(JSON.stringify(big)).errors.some(e => /extra parts were dropped/.test(e)), 'an oversized reply is cut to the draft limits and says so');
ok(freeId('ai-cafe', ['ai-cafe', 'ai-cafe-2']) === 'ai-cafe-3' && freeId('ai-new', ['ai-cafe']) === 'ai-new', 'a draft id that is taken gets a number suffix');

console.log('-- grammar');
ok(!grammarConfigured({}) && !grammarConfigured({LANGUAGETOOL_URL: 'file:///x'}) && grammarConfigured({LANGUAGETOOL_URL: 'http://127.0.0.1:8010'}), 'grammar checks are off unless LANGUAGETOOL_URL is an http(s) address');
ok(['http://u:p@127.0.0.1:8010', 'http://127.0.0.1:8010/?x=1', 'http://127.0.0.1:8010/#a', 'http://lt.example.com:8010'].every(u => grammarUrl({LANGUAGETOOL_URL: u}) === null)
  && grammarUrl({LANGUAGETOOL_URL: 'https://lt.example.com/'}) === 'https://lt.example.com' && grammarUrl({LANGUAGETOOL_URL: 'http://languagetool:8010'}) === 'http://languagetool:8010' && grammarUrl({LANGUAGETOOL_URL: 'http://10.0.0.5:8010/lt/'}) === 'http://10.0.0.5:8010/lt',
  'credentials, query and hash are refused; plain http only for loopback, private or container hosts');
ok(await code(() => checkGrammar('He go home.', {env: {}}), 503), 'without the server address the check says it is off (503)');
const lt = {matches: [{offset: 3, length: 2, message: 'Use "goes" with "he".', replacements: [{value: 'goes'}, {value: 'went'}, {value: 'is going'}, {value: 'x'}], rule: {issueType: 'grammar'}}, {offset: 99, length: 5, message: 'out of range'}]};
const shaped = shapeMatches(lt, 'He go home.');
ok(shaped.length === 1 && shaped[0].text === 'go' && shaped[0].replacements.join() === 'goes,went,is going', 'matches keep the wrong words, the message and at most 3 fixes; bad offsets are dropped');
let sent = null;
const r = await checkGrammar('He go home.', {env: {LANGUAGETOOL_URL: 'http://127.0.0.1:9'}, fetchImpl: async (url, opt) => { sent = {url, body: String(opt.body), redirect: opt.redirect}; return {ok: true, text: async () => JSON.stringify(lt)}; }});
ok(sent.url === 'http://127.0.0.1:9/v2/check' && /language=en-US/.test(sent.body) && /text=He\+go\+home/.test(sent.body) && r.matches.length === 1 && sent.redirect === 'error' && r.truncated === false, 'the text goes only to the LanguageTool server, as a form post, with redirects refused');
const LT = {LANGUAGETOOL_URL: 'http://127.0.0.1:9'};
ok(await code(() => checkGrammar('He go home.', {env: LT, fetchImpl: async () => ({ok: false, status: 500, text: async () => 'boom'})}), 503), 'a LanguageTool error (5xx) is a plain 503');
ok(await code(() => checkGrammar('He go home.', {env: LT, fetchImpl: async () => { throw new TypeError('redirect mode is set to error'); }}), 503), 'a redirect or network failure is a plain 503');
const keepAlive = setTimeout(() => {}, 2000); // AbortSignal.timeout does not hold the process open on its own
ok(await code(() => checkGrammar('He go home.', {env: LT, timeoutMs: 50, fetchImpl: (u, o) => new Promise((_, no) => o.signal.addEventListener('abort', () => no(o.signal.reason)))}), 503), 'a LanguageTool that does not answer times out with a 503');
clearTimeout(keepAlive);
ok(await code(() => checkGrammar('He go home.', {env: LT, fetchImpl: async () => ({ok: true, text: async () => 'x'.repeat(300 * 1024)})}), 503), 'an oversized LanguageTool reply is refused');
const long = await checkGrammar('He go home. '.repeat(300), {env: LT, fetchImpl: async () => ({ok: true, text: async () => '{"matches":[]}'})});
ok(long.truncated === true && long.checked === 2000, 'text over 2,000 characters is cut and the reply says so');
let release; const gate = new Promise(r => { release = r; });
const held = Array.from({length: GRAMMAR_MAX_IN_FLIGHT}, () => checkGrammar('He go home.', {env: LT, fetchImpl: async () => { await gate; return {ok: true, text: async () => '{"matches":[]}'}; }}));
const extra = await code(() => checkGrammar('He go home.', {env: LT, fetchImpl: async () => ({ok: true, text: async () => '{"matches":[]}'})}), 429);
release(); await Promise.all(held);
ok(extra && (await checkGrammar('He go home.', {env: LT, fetchImpl: async () => ({ok: true, text: async () => '{"matches":[]}'})})).checked === 11, `beyond ${GRAMMAR_MAX_IN_FLIGHT} checks at once the next is turned away (429), and the slots free up again`);

console.log('-- live server with fake AI and fake LanguageTool');
const dir = await mkdtemp(join(tmpdir(), 'usam-p10-'));
const fakePort = await freePort(), port = await freePort(), o = `http://127.0.0.1:${port}`, PW = rnd(), RUN = 'p10' + Date.now();
const fake = express(); fake.use(express.json()); fake.use(express.urlencoded({extended: false}));
let aiCalls = 0, aiFail = false, aiBody = null;
fake.post('/v1/chat/completions', (req, res) => { aiCalls++; aiBody = req.body; if (aiFail) return res.status(500).json({error: {message: 'provider secret detail'}}); res.json({choices: [{message: {content: JSON.stringify({...scene, id: 'pharmacy-cold'})}}], usage: {prompt_tokens: 10, completion_tokens: 20}}); });
fake.post('/lt/v2/check', (req, res) => res.json(req.body.text?.includes('He go') ? lt : {matches: []}));
const fakeServer = await new Promise(rs => { const s = fake.listen(fakePort, '127.0.0.1', () => rs(s)); });
const env = {...process.env, NODE_ENV: 'test', AI_CONSENT: 'off', PORT: String(port), DATABASE_URL: '', REDIS_URL: '', LEADS_FILE: join(dir, 'l.jsonl'), CUSTOMER_DB_FILE: join(dir, 'c.json'), RATE_LIMIT_PREFIX: RUN, AUTH_IP_LIMIT: '1000', API_RATE_LIMIT_PER_MIN: '5000', AUDIT_HMAC_KEY: rnd(), ADMIN_MFA_KEY: rnd()};
for (const k of PROVIDER_SECRETS) delete env[k];
Object.assign(env, {OPENAI_API_KEY: 'test-' + rnd(), OPENAI_BASE_URL: `http://127.0.0.1:${fakePort}/v1`, LANGUAGETOOL_URL: `http://127.0.0.1:${fakePort}/lt`});
const call = async (path, {method = 'GET', body, cookie} = {}) => { const res = await fetch(o + '/api' + path, {method, headers: {...(body ? {'Content-Type': 'application/json'} : {}), ...(cookie ? {Cookie: cookie} : {})}, body: body ? JSON.stringify(body) : undefined}); let data = null; try { data = await res.json(); } catch {} return {status: res.status, data, cookie: (res.headers.get('set-cookie') || '').split(';')[0]}; };
let child;
try {
  const ownerEmail = `owner-${RUN}@example.com`;
  await new Promise(rs => { const p = spawn(process.execPath, ['scripts/create-admin.mjs', '--email', ownerEmail, '--name', 'Owner', '--role', 'owner'], {env: {...env, ADMIN_PASSWORD: PW}, stdio: 'ignore'}); p.on('exit', rs); });
  // The viewer is created before the server starts (the file store is read once at start).
  const viewerEmail = `viewer-${RUN}@example.com`;
  await new Promise(rs => { const p = spawn(process.execPath, ['scripts/create-admin.mjs', '--email', viewerEmail, '--name', 'Viewer', '--role', 'viewer'], {env: {...env, ADMIN_PASSWORD: PW}, stdio: 'ignore'}); p.on('exit', rs); });
  child = spawn(process.execPath, ['server/index.js'], {env, stdio: ['ignore', 'ignore', 'pipe', 'ipc']});
  for (let i = 0; i < 300; i++) { try { if ((await fetch(o + '/api/health')).ok) break; } catch {} await sleep(100); }
  ok((await call('/platform/config')).data.grammar === true, 'the learner config says grammar checks are on');
  ok((await call('/platform/grammar', {method: 'POST', body: {text: 'He go home.'}})).status === 401, 'grammar checks need a signed-in learner (401)');
  const learner = (await call('/customer/register', {method: 'POST', body: {name: 'Gina Grammar', email: `gina-${RUN}@example.com`, phone: '01000000000', password: PW}})).cookie;
  const g = await call('/platform/grammar', {method: 'POST', cookie: learner, body: {text: 'He go home.'}});
  ok(g.status === 200 && g.data.matches[0].replacements[0] === 'goes', 'the writing studio gets the grammar fixes');
  const statuses = [];
  for (let i = 0; i < 10; i++) statuses.push((await call('/platform/grammar', {method: 'POST', cookie: learner, body: {text: 'He go home.'}})).status);
  // The bucket counts every call (the limiter runs before the sign-in check): 1 refused + 1 above + 8 here = 10, then 429.
  ok(statuses.slice(0, 8).every(x => x === 200) && statuses[8] === 429, 'grammar has its own bucket: the 11th check in a minute is refused (429)');
  ok((await call('/platform/situations/cafe-order/start', {method: 'POST', body: {}})).status === 200, 'scene turns are not starved by grammar checks');
  const owner = (await call('/admin/auth/login', {method: 'POST', body: {email: ownerEmail, password: PW}})).cookie;
  ok((await call('/admin/control/situations/draft', {method: 'POST', cookie: owner, body: {topic: 'At the pharmacy', level: 'A2'}})).data?.needReason === true, 'a draft needs a reason (audited)');
  const d = await call('/admin/control/situations/draft', {method: 'POST', cookie: owner, body: {topic: 'At the pharmacy, ask for cold medicine', level: 'A2', reason: 'new scene idea'}});
  ok(d.status === 200 && d.data.situation.id === 'ai-pharmacy-cold' && d.data.situation.enabled === false && d.data.errors.length === 0 && aiCalls === 1 && aiBody?.max_tokens === 1500, 'the AI draft comes back hidden and valid, with a 1,500-token reply cap');
  const viewer = (await call('/admin/auth/login', {method: 'POST', body: {email: viewerEmail, password: PW}})).cookie;
  ok((await call('/admin/control/situations/draft', {method: 'POST', cookie: viewer, body: {topic: 'At the pharmacy', level: 'A2', reason: 'x'}})).status === 403, 'a role without content.write cannot ask for drafts (403)');
  const saved = await call('/admin/control/situations/ai-pharmacy-cold', {method: 'PUT', cookie: owner, body: {situation: d.data.situation, reason: 'keep the first draft'}});
  const d2 = await call('/admin/control/situations/draft', {method: 'POST', cookie: owner, body: {topic: 'At the pharmacy, ask for cold medicine', level: 'A2', reason: 'second idea'}});
  ok(saved.status === 200 && d2.data.situation.id === 'ai-pharmacy-cold-2' && d2.data.errors.some(e => /already exists/.test(e)), 'a draft whose id is taken gets a new id instead of overwriting the saved scene');
  aiFail = true;
  const bad = await call('/admin/control/situations/draft', {method: 'POST', cookie: owner, body: {topic: 'At the bank, open an account', level: 'B1', reason: 'provider down'}});
  aiFail = false;
  ok(bad.status === 503 && !/secret|provider/i.test(bad.data.error), 'an AI failure is a generic 503 with no provider details');
  const tries = await call('/admin/audit?event=situation_ai_draft_requested', {cookie: owner});
  ok(JSON.stringify(tries.data).includes('provider down'), 'the attempt is audited before the AI call, so a failed call still leaves a trace');
  const custom = await call('/admin/control/situations', {cookie: owner});
  ok(!custom.data.custom.some(s => s.id === 'ai-pharmacy-cold-2'), 'a draft is not saved until an admin saves it');
  const learnerList = (await call('/platform/config')).data.situations.map(s => s.id);
  ok(!learnerList.includes('ai-pharmacy-cold') && !learnerList.includes('ai-pharmacy-cold-2'), 'learners never see a draft, even a saved one, until it is enabled');
  const audit = await call('/admin/audit?event=situation_ai_drafted', {cookie: owner});
  ok(audit.status === 200 && JSON.stringify(audit.data).includes('new scene idea'), 'the draft request is in the audit log');
} catch (e) { ok(false, 'live: ' + e.stack); }
finally { if (child) await stopServer(child); fakeServer.close(); await rm(dir, {recursive: true, force: true}); }

if (failures) { console.error(`\nPack 10 tests FAILED (${failures}).`); process.exit(1); }
console.log('\nPack 10 tests passed.');
process.exit(0);
