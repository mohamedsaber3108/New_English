// Pack 10: AI-drafted scenes (feature 5) and grammar checks through a self-hosted LanguageTool (feature 7).
// The AI provider and LanguageTool are local fakes; nothing leaves this machine.
import {spawn} from 'node:child_process';
import {mkdtemp, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomBytes} from 'node:crypto';
import express from 'express';
import {freePort, stopServer, PROVIDER_SECRETS} from './helpers.mjs';
import {cleanBrief, draftMessages, parseDraft} from '../server/stage3/aidraft.js';
import {grammarConfigured, shapeMatches, checkGrammar} from '../server/grammar.js';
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

console.log('-- grammar');
ok(!grammarConfigured({}) && !grammarConfigured({LANGUAGETOOL_URL: 'file:///x'}) && grammarConfigured({LANGUAGETOOL_URL: 'http://127.0.0.1:8010'}), 'grammar checks are off unless LANGUAGETOOL_URL is an http(s) address');
ok(await code(() => checkGrammar('He go home.', {env: {}}), 503), 'without the server address the check says it is off (503)');
const lt = {matches: [{offset: 3, length: 2, message: 'Use "goes" with "he".', replacements: [{value: 'goes'}, {value: 'went'}, {value: 'is going'}, {value: 'x'}], rule: {issueType: 'grammar'}}, {offset: 99, length: 5, message: 'out of range'}]};
const shaped = shapeMatches(lt, 'He go home.');
ok(shaped.length === 1 && shaped[0].text === 'go' && shaped[0].replacements.join() === 'goes,went,is going', 'matches keep the wrong words, the message and at most 3 fixes; bad offsets are dropped');
let sent = null;
const r = await checkGrammar('He go home.', {env: {LANGUAGETOOL_URL: 'http://127.0.0.1:9'}, fetchImpl: async (url, opt) => { sent = {url, body: String(opt.body)}; return {ok: true, json: async () => lt}; }});
ok(sent.url === 'http://127.0.0.1:9/v2/check' && /language=en-US/.test(sent.body) && /text=He\+go\+home/.test(sent.body) && r.matches.length === 1, 'the text goes only to the LanguageTool server, as a form post');

console.log('-- live server with fake AI and fake LanguageTool');
const dir = await mkdtemp(join(tmpdir(), 'usam-p10-'));
const fakePort = await freePort(), port = await freePort(), o = `http://127.0.0.1:${port}`, PW = rnd(), RUN = 'p10' + Date.now();
const fake = express(); fake.use(express.json()); fake.use(express.urlencoded({extended: false}));
let aiCalls = 0;
fake.post('/v1/chat/completions', (req, res) => { aiCalls++; res.json({choices: [{message: {content: JSON.stringify({...scene, id: 'pharmacy-cold'})}}], usage: {prompt_tokens: 10, completion_tokens: 20}}); });
fake.post('/lt/v2/check', (req, res) => res.json(req.body.text?.includes('He go') ? lt : {matches: []}));
const fakeServer = await new Promise(rs => { const s = fake.listen(fakePort, '127.0.0.1', () => rs(s)); });
const env = {...process.env, NODE_ENV: 'test', PORT: String(port), DATABASE_URL: '', REDIS_URL: '', LEADS_FILE: join(dir, 'l.jsonl'), CUSTOMER_DB_FILE: join(dir, 'c.json'), RATE_LIMIT_PREFIX: RUN, AUTH_IP_LIMIT: '1000', API_RATE_LIMIT_PER_MIN: '5000', AUDIT_HMAC_KEY: rnd(), ADMIN_MFA_KEY: rnd()};
for (const k of PROVIDER_SECRETS) delete env[k];
Object.assign(env, {OPENAI_API_KEY: 'test-' + rnd(), OPENAI_BASE_URL: `http://127.0.0.1:${fakePort}/v1`, LANGUAGETOOL_URL: `http://127.0.0.1:${fakePort}/lt`});
const call = async (path, {method = 'GET', body, cookie} = {}) => { const res = await fetch(o + '/api' + path, {method, headers: {...(body ? {'Content-Type': 'application/json'} : {}), ...(cookie ? {Cookie: cookie} : {})}, body: body ? JSON.stringify(body) : undefined}); let data = null; try { data = await res.json(); } catch {} return {status: res.status, data, cookie: (res.headers.get('set-cookie') || '').split(';')[0]}; };
let child;
try {
  const ownerEmail = `owner-${RUN}@example.com`;
  await new Promise(rs => { const p = spawn(process.execPath, ['scripts/create-admin.mjs', '--email', ownerEmail, '--name', 'Owner', '--role', 'owner'], {env: {...env, ADMIN_PASSWORD: PW}, stdio: 'ignore'}); p.on('exit', rs); });
  child = spawn(process.execPath, ['server/index.js'], {env, stdio: ['ignore', 'ignore', 'pipe', 'ipc']});
  for (let i = 0; i < 300; i++) { try { if ((await fetch(o + '/api/health')).ok) break; } catch {} await sleep(100); }
  ok((await call('/platform/config')).data.grammar === true, 'the learner config says grammar checks are on');
  const g = await call('/platform/grammar', {method: 'POST', body: {text: 'He go home.'}});
  ok(g.status === 200 && g.data.matches[0].replacements[0] === 'goes', 'the writing studio gets the grammar fixes');
  const owner = (await call('/admin/auth/login', {method: 'POST', body: {email: ownerEmail, password: PW}})).cookie;
  ok((await call('/admin/control/situations/draft', {method: 'POST', cookie: owner, body: {topic: 'At the pharmacy', level: 'A2'}})).data?.needReason === true, 'a draft needs a reason (audited)');
  const d = await call('/admin/control/situations/draft', {method: 'POST', cookie: owner, body: {topic: 'At the pharmacy, ask for cold medicine', level: 'A2', reason: 'new scene idea'}});
  ok(d.status === 200 && d.data.situation.id === 'ai-pharmacy-cold' && d.data.situation.enabled === false && d.data.errors.length === 0 && aiCalls === 1, 'the AI draft comes back hidden and valid');
  const custom = await call('/admin/control/situations', {cookie: owner});
  ok(!custom.data.custom.some(s => s.id === 'ai-pharmacy-cold'), 'a draft is not saved until an admin saves it');
  const learnerList = (await call('/platform/config')).data.situations.map(s => s.id);
  ok(!learnerList.includes('ai-pharmacy-cold'), 'learners never see an unsaved draft');
  const audit = await call('/admin/audit?event=situation_ai_drafted', {cookie: owner});
  ok(audit.status === 200 && JSON.stringify(audit.data).includes('new scene idea'), 'the draft request is in the audit log');
} catch (e) { ok(false, 'live: ' + e.stack); }
finally { if (child) await stopServer(child); fakeServer.close(); await rm(dir, {recursive: true, force: true}); }

if (failures) { console.error(`\nPack 10 tests FAILED (${failures}).`); process.exit(1); }
console.log('\nPack 10 tests passed.');
process.exit(0);
