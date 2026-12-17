// Stage 3 engines: pronunciation scoring, situations (every built-in is valid and can be won), gamification,
// daily challenges, Control Center validation, automation rules, and the live API (learner + admin, RBAC, audit).
import {spawn} from 'node:child_process';
import {mkdtemp, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomBytes} from 'node:crypto';
import {freePort, stopServer, PROVIDER_SECRETS} from './helpers.mjs';
import {scorePronunciation, normalise, soundKey, wordSimilarity, arabicSpeakerHints} from '../server/stage3/pronounce.js';
import {startSituation, roleplayTurn, summarise, validateSituation, situationCard} from '../server/stage3/roleplay.js';
import {BUILTIN_SITUATIONS} from '../server/stage3/situations.js';
import {levelFromXp, achievements, leagueTable, dailyRing, newlyUnlocked} from '../server/stage3/gamify.js';
import {challengeFor} from '../server/stage3/challenges.js';
import {validateControl, mergeControl, publicControl, diffControl, defaultControl, ENGINE_CATALOG} from '../server/stage3/control.js';
import {validateRule, matchRule, fillTemplate, periodKey, PRESET_RULES} from '../server/stage3/automation.js';
import {cleanState} from '../server/stage3/router.js';

let failures = 0;
const ok = (c, m) => { if (c) console.log('  PASS:', m); else { console.error('  FAIL:', m); failures++; } };
const throws = (fn, status = 400) => { try { fn(); return false; } catch (e) { return e.status === status; } };

console.log('-- review hardening');
{
  let crashed = false;
  try { normalise('constructor toString __proto__ hasOwnProperty'); scorePronunciation({target: 'the constructor', said: 'constructor'}); } catch { crashed = true; }
  ok(!crashed && normalise('constructor').join(' ') === 'constructor', 'inherited names ("constructor", "__proto__") are plain words, never a crash');
  const base = JSON.parse(JSON.stringify(BUILTIN_SITUATIONS[0]));
  const node = Object.keys(base.nodes).find(k => (base.nodes[k].intents || []).length);
  const big = JSON.parse(JSON.stringify(base)); big.nodes[node].intents = Array.from({length: 9}, (_, i) => ({id: 'i' + i, match: ['hi']}));
  const longPhrase = JSON.parse(JSON.stringify(base)); longPhrase.nodes[node].intents[0].match = ['x'.repeat(61)];
  const nullNode = JSON.parse(JSON.stringify(base)); nullNode.nodes.broken = null;
  const badGoal = JSON.parse(JSON.stringify(base)); badGoal.nodes[node].intents[0].goal = 'no-such-goal';
  const protoStart = {...JSON.parse(JSON.stringify(base)), start: 'constructor'};
  ok(validateSituation(base).length === 0 && validateSituation(big).length && validateSituation(longPhrase).length && validateSituation(nullNode).length && validateSituation(badGoal).length && validateSituation(protoStart).length,
    'situations: at most 8 intents per node, 60-character phrases, no null nodes, intent goals must exist, start cannot be an inherited name');
  ok(throws(() => validateRule({id: 'x1', name: 'x', conditions: [{field: 'constructor', op: 'gte', value: 1}], action: {type: 'message', title: 'a', body: 'b'}}))
    && throws(() => validateRule({id: 'x2', name: 'x', conditions: [{field: 'xp', op: 'toString', value: 1}], action: {type: 'message', title: 'a', body: 'b'}}))
    && throws(() => validateRule({id: 'x3', name: 'x', conditions: [{field: 'xp', op: 'gte', value: 1}], action: {type: 'constructor'}})),
    'automation rules: inherited field, op or action names are a 400, not a 500 or a silent default');
}
const sleep = ms => new Promise(r => setTimeout(r, ms));
const rnd = () => randomBytes(32).toString('hex');

console.log('-- pronunciation');
ok(normalise("I'm fine, it's OK!").join(' ') === 'i am fine it is ok', 'contractions are expanded and punctuation dropped');
ok(soundKey('write') === soundKey('right') && wordSimilarity('write', 'right') > 0.9, 'homophones count as close (write / right)');
const perfect = scorePronunciation({target: 'Could you tell me where the gate is?', transcript: 'could you tell me where the gate is', durationMs: 2600});
ok(perfect.score >= 95 && perfect.passed && perfect.words.every(w => w.status === 'ok'), `a perfect attempt scores ${perfect.score}`);
const partial = scorePronunciation({target: 'Could you tell me where the gate is?', transcript: 'could you tell where gate', durationMs: 2600});
ok(partial.score < perfect.score && partial.words.filter(w => w.status === 'missed').map(w => w.word).join() === 'me,the,is' && partial.tips.some(t => /"me"/.test(t)), 'missing words are found and named in the tips');
ok(scorePronunciation({target: 'hello there', transcript: ''}).score === 0, 'silence scores 0');
ok(throws(() => scorePronunciation({target: '', transcript: 'x'})), 'an empty target is a 400');
ok(scorePronunciation({target: 'a b c', transcript: 'a b c', config: {passScore: 101}}).passed === false, 'the pass score comes from the config');

console.log('-- situations');
ok(BUILTIN_SITUATIONS.length >= 12 && new Set(BUILTIN_SITUATIONS.map(s => s.id)).size === BUILTIN_SITUATIONS.length, `${BUILTIN_SITUATIONS.length} built-in situations, unique ids`);
for (const s of BUILTIN_SITUATIONS) {
  const errors = validateSituation(s);
  if (errors.length) ok(false, `${s.id} is valid: ${errors.join(' ')}`);
  // walk the graph with the first phrase of the first intent: every scene must reach an end
  let st = startSituation(s), guard = 0;
  while (st.status === 'ongoing' && guard++ < 25) { const it = s.nodes[st.node].intents[0]; st = roleplayTurn(s, st, `Well, ${it.match[0]}, please.`); }
  ok(st.status === 'success' && summarise(s, st).stars >= 1, `${s.id}: reachable end (${st.turn} turns, ${summarise(s, st).score} points)`);
}
{
  const ids = (t, h, config) => scorePronunciation({target: t, transcript: h, config}).sounds.map(x => x.id).join(',');
  ok(ids('I want to park the very big car', 'i want to bark the fery big car') === 'p-b,v-f', 'Arabic-speaker tips: p/b and v/f swaps are named');
  ok(ids('I think this is the ship', 'i sink zis is the sheep') === 'th-s,th-z,i-ee', 'Arabic-speaker tips: th and short-vowel swaps are named (exact rewrite wins)');
  ok(ids('Take the street', 'take the estreet') === 'cluster', 'Arabic-speaker tips: a vowel added before a consonant cluster is named');
  ok(ids('hello there', 'hello there') === '' && ids('I want to park', 'i want to bark', {l1Tips: false}) === '', 'no hints for a clean read, and none when the switch is off');
  const r = scorePronunciation({target: 'Three days', transcript: 'tree days'});
  ok(/\/θ\/ \(th\) in "three" \(we heard "tree"\)/.test(r.tips[0]) && arabicSpeakerHints([{word: 'x', heard: null}]).length === 0, 'the sound tip comes first and names the word and what was heard');
}
const cafe = BUILTIN_SITUATIONS.find(s => s.id === 'cafe-order');
let st = roleplayTurn(cafe, startSituation(cafe), 'blah blah blah blah', {hintsAfterMisses: 1});
ok(st.matched === null && st.hint && st.node === 'hello' && st.status === 'ongoing', 'an unmatched reply re-asks and gives the hint; no dead end');
st = roleplayTurn(cafe, st, 'Hi! Could I have a cappuccino, please?');
ok(st.matched?.id === 'coffee' && st.goals.includes('order') && st.polite >= 1 && st.xp > 0, 'a matched reply moves on, ticks the goal and rewards politeness');
ok(!('nodes' in situationCard(cafe)), 'the public card does not give away the answer patterns');
ok(validateSituation({id: 'X', nodes: {}}).length > 3, 'a broken situation lists its errors');
ok(cleanState({...startSituation(cafe), node: 'nowhere'}, cafe) === null && cleanState({...startSituation(cafe), xp: 1e9}, cafe).xp === 2000, 'browser state is checked: unknown node rejected, numbers clamped');

console.log('-- gamification and challenges');
ok(levelFromXp(0).level === 1 && levelFromXp(120).level === 2 && levelFromXp(10000).level > 10, 'levels grow with XP');
ok(achievements({xp: 600, streak: 3, sessions: 1}).filter(a => a.unlocked).map(a => a.id).join() === 'first-step,streak-3,xp-500', 'achievements unlock from stats');
ok(newlyUnlocked({xp: 400}, {xp: 600}).map(a => a.id).join() === 'xp-500', 'newly unlocked achievements are detected');
ok(achievements({xp: 9999}, {achievementsOn: false}).length === 0, 'achievements can be switched off');
const table = leagueTable(Array.from({length: 12}, (_, i) => ({id: 'u' + i, name: 'N' + i, weekXp: i * 10})), {promote: 3, demote: 3});
ok(table[0].weekXp === 110 && table[0].zone === 'promote' && table[11].zone === 'demote' && table[5].zone === 'stay', 'league: sorted, promote and demote zones');
ok(dailyRing(25, {dailyGoalXp: 50}).percent === 50 && dailyRing(80, {dailyGoalXp: 50}).done, 'daily ring');
const c1 = challengeFor('2026-12-10'), c2 = challengeFor('2026-12-10');
ok(c1 && JSON.stringify(c1) === JSON.stringify(c2) && c1.rewardXp === 40, 'a challenge is the same for everyone on the same day');
ok(challengeFor('2026-12-10', {enabled: false}) === null && challengeFor('2026-12-11', {kinds: ['speak']}).kind === 'speak', 'challenges follow the config');

console.log('-- control center');
const d = defaultControl();
ok(ENGINE_CATALOG.every(e => d.engines[e.id]) && d.engines.voice.enabled === true, 'every engine has defaults');
ok(validateControl(null, {voice: {passScore: 80}}).voice.passScore === 80, 'a valid change is accepted');
ok(throws(() => validateControl(null, {voice: {passScore: 500}})) && throws(() => validateControl(null, {nope: {}})) && throws(() => validateControl(null, {voice: {nope: 1}})) && throws(() => validateControl(null, {motion: {level: 'wild'}})), 'out-of-range values, unknown engines and unknown settings are rejected');
ok(throws(() => validateControl(null, {announcements: {enabled: true, text: ''}})) && throws(() => validateControl(null, {announcements: {link: 'javascript:alert(1)', text: 'x'}})), 'the banner needs text; links are #page or https only');
ok(mergeControl({engines: {voice: {passScore: 9999, ttsRate: 1.1}}}).engines.voice.passScore === 70 && mergeControl({engines: {voice: {ttsRate: 1.1}}}).engines.voice.ttsRate === 1.1, 'stored bad values fall back to defaults');
ok(!('automation' in publicControl(null).engines), 'learners never see the automation settings');
ok(diffControl(d.engines, validateControl(null, {voice: {accent: 'en-GB'}})).length === 1, 'the diff lists exactly what changed');

console.log('-- automation rules');
ok(PRESET_RULES.every(r => validateRule(r)), 'the preset rules are valid');
ok(throws(() => validateRule({id: 'x', name: 'abc', conditions: [], action: {type: 'message'}})) && throws(() => validateRule({id: 'ok-id', name: 'abc', conditions: [{field: 'hack', op: 'gte', value: 1}], action: {type: 'admin_digest'}})) && throws(() => validateRule({id: 'ok-id', name: 'abc', conditions: [{field: 'xp', op: 'gte', value: 1}], action: {type: 'bonus_xp', amount: 9999}})), 'bad rules are rejected');
const winback = validateRule(PRESET_RULES[1]);
ok(matchRule(winback, {daysInactive: 5, status: 'active'}) && !matchRule(winback, {daysInactive: 1, status: 'active'}) && !matchRule(winback, {daysInactive: 5, status: 'suspended'}), 'conditions are ANDed');
ok(fillTemplate('Hi {name}, {streak} days! {password}', {firstName: 'Mona', streak: 4}) === 'Hi Mona, 4 days! {password}', 'templates fill only the known placeholders');
ok(periodKey(winback, 0) === periodKey(winback, 6 * 86400000) && periodKey(winback, 0) !== periodKey(winback, 8 * 86400000), 'one action per learner per cooldown period');

console.log('-- live server');
const dir = await mkdtemp(join(tmpdir(), 'usam-stage3-'));
const port = await freePort(), o = `http://127.0.0.1:${port}`, PW = rnd(), RUN = 's3' + Date.now();
const env = {...process.env, NODE_ENV: 'test', PORT: String(port), DATABASE_URL: '', REDIS_URL: '', LEADS_FILE: join(dir, 'l.jsonl'), RATE_LIMIT_PREFIX: RUN, AUTH_IP_LIMIT: '1000', API_RATE_LIMIT_PER_MIN: '5000', AUDIT_HMAC_KEY: rnd(), ADMIN_MFA_KEY: rnd(), PGLITE_DATA_DIR: join(dir, 'pglite'), STAGE3_AUTOMATION: 'off', ACCESS_ENFORCEMENT: 'open'};
for (const k of PROVIDER_SECRETS) delete env[k];
const call = async (path, {method = 'GET', body, cookie} = {}) => { const r = await fetch(o + '/api' + path, {method, headers: {...(body ? {'Content-Type': 'application/json'} : {}), ...(cookie ? {Cookie: cookie} : {})}, body: body ? JSON.stringify(body) : undefined}); const c = r.headers.get('set-cookie'); return {status: r.status, data: await r.json().catch(() => ({})), cookie: c ? c.split(';')[0] : null}; };
const cli = (args, extra) => new Promise(r => { const p = spawn(process.execPath, args, {env: {...env, ...extra}, stdio: 'ignore'}); p.on('exit', r); });
let child;
try {
  const ownerEmail = `owner-${RUN}@example.com`;
  ok(await cli(['scripts/create-admin.mjs', '--email', ownerEmail, '--name', 'Owner', '--role', 'owner'], {ADMIN_PASSWORD: PW}) === 0, 'owner account created');
  child = spawn(process.execPath, ['server/index.js'], {env, stdio: ['ignore', 'ignore', 'pipe', 'ipc']});
  for (let i = 0; i < 300; i++) { try { if ((await fetch(o + '/api/health')).ok) break; } catch {} await sleep(100); }
  const cfg = await call('/platform/config');
  ok(cfg.status === 200 && cfg.data.engines.voice.enabled && cfg.data.situations.length >= 12 && !cfg.data.situations[0].nodes && !cfg.data.engines.automation, 'public config: engines and situation cards, no graphs, no automation settings');
  const sc = await call('/platform/pronunciation/score', {method: 'POST', body: {target: 'Thank you very much', transcript: 'thank you very much'}});
  ok(sc.status === 200 && sc.data.score >= 90, 'pronunciation score API');
  const start = await call('/platform/situations/cafe-order/start', {method: 'POST', body: {}});
  ok(start.status === 200 && /Corner Bean/.test(start.data.reply) && start.data.suggestions.length, 'start a situation');
  const turn = await call('/platform/situations/cafe-order/turn', {method: 'POST', body: {state: start.data.state, reply: 'A green tea, please'}});
  ok(turn.status === 200 && turn.data.matched?.id === 'tea' && turn.data.node === 'size', 'a turn moves the conversation');
  ok((await call('/platform/situations/cafe-order/turn', {method: 'POST', body: {state: {...start.data.state, situationId: 'other'}, reply: 'hi'}})).status === 400 && (await call('/platform/situations/nope/start', {method: 'POST', body: {}})).status === 404, 'forged state is 400; unknown situation is 404');
  ok((await call('/platform/challenge')).data.challenge?.id, 'today\'s challenge');
  ok((await call('/platform/me')).status === 401 && (await call('/platform/messages')).status === 401, 'personal routes need sign-in');

  const learnerEmail = `learner-${RUN}@example.com`;
  const reg = await call('/customer/register', {method: 'POST', body: {name: 'Mona Adel', email: learnerEmail, phone: '01000000000', password: 'correct-horse-battery'}});
  const lc = reg.cookie;
  ok(reg.status === 201 && lc, 'learner registered');
  ok((await call('/platform/challenge/complete', {method: 'POST', cookie: lc, body: {score: 100}})).status === 409, 'the daily challenge reward needs a recorded result first (no reward on the claim alone)');
  ok((await call('/platform/leaderboard')).status === 401, 'the leaderboard needs sign-in (it shows first names)');
  const today = (await call('/platform/challenge')).data.challenge;
  await call('/customer/learning/activities', {method: 'POST', cookie: lc, body: {ref: 'writing', title: 'Writing', summary: 'Wrote a response.'}});
  if (today?.kind === 'situation' && today.situationId && today.situationId !== 'cafe-order') await call('/customer/learning/activities', {method: 'POST', cookie: lc, body: {ref: `situation-${today.situationId}`.slice(0, 40), title: 'Scene', metrics: {stars: 3, engine: 'situations'}}});
  const act = await call('/customer/learning/activities', {method: 'POST', cookie: lc, body: {ref: 'situation-cafe-order', title: 'Order at a café', metrics: {score: 92, stars: 3, engine: 'situations'}}});
  await call('/customer/learning/activities', {method: 'POST', cookie: lc, body: {ref: 'pronunciation', title: 'Voice Studio', metrics: {score: 91, engine: 'voice'}}});
  const me = await call('/platform/me', {cookie: lc});
  ok(act.status === 201 && me.status === 200 && me.data.stats.situationsDone >= 1 && me.data.stats.situationStars3 >= 1 && me.data.stats.pronunciationBest === 91 && me.data.achievements.find(a => a.id === 'clear-voice').unlocked, 'learner stats and achievements come from stored records');
  const cc = await call('/platform/challenge/complete', {method: 'POST', cookie: lc, body: {score: 88}});
  const cc2 = await call('/platform/challenge/complete', {method: 'POST', cookie: lc, body: {score: 88}});
  ok(cc.status === 201 && cc.data.xp === 40 && cc2.status === 200 && cc2.data.duplicate && (await call('/platform/challenge', {cookie: lc})).data.done === true, 'the daily challenge pays its reward XP once per day');
  const lb = await call('/platform/leaderboard', {cookie: lc});
  ok(lb.data.enabled && lb.data.rows[0].name === 'Mona A.' && lb.data.rows[0].me && !JSON.stringify(lb.data).includes('@'), 'leaderboard: first name + initial, no emails, "me" marked');

  const login = async email => (await call('/admin/auth/login', {method: 'POST', body: {email, password: PW}})).cookie;
  const owner = await login(ownerEmail);
  await call('/admin/auth/step-up', {method: 'POST', cookie: owner, body: {password: PW}});
  await call('/admin/admins', {method: 'POST', cookie: owner, body: {email: `viewer-${RUN}@example.com`, name: 'Viewer', role: 'viewer', password: PW, reason: 'stage 3 test account'}});
  const viewer = await login(`viewer-${RUN}@example.com`);
  const view = await call('/admin/control', {cookie: viewer});
  ok(view.status === 200 && view.data.catalog.length === ENGINE_CATALOG.length && view.data.config.version === 0, 'viewer can read the Control Center');
  ok((await call('/admin/control/engines', {method: 'PUT', cookie: viewer, body: {engines: {voice: {enabled: false}}, reason: 'viewer try'}})).status === 403, 'viewer cannot change engines');
  ok((await call('/admin/control/engines', {method: 'PUT', cookie: owner, body: {engines: {voice: {enabled: false}}}})).data.needReason === true, 'a change needs a reason');
  ok((await call('/admin/control/engines', {method: 'PUT', cookie: owner, body: {engines: {voice: {passScore: 1000}}, reason: 'bad value test'}})).status === 400, 'an out-of-range value is a 400');
  const ch = await call('/admin/control/engines', {method: 'PUT', cookie: owner, body: {engines: {voice: {enabled: false}, motion: {level: 'subtle'}, announcements: {enabled: true, text: 'New: Situations engine!', tone: 'success'}}, reason: 'launch stage 3'}});
  ok(ch.status === 200 && ch.data.config.version === 1 && ch.data.changes.length === 5, 'owner changes three engines (5 settings) in one version');
  await sleep(5200); // the learner side caches the config for 5 s
  const cfg2 = await call('/platform/config');
  ok(cfg2.data.engines.voice.enabled === false && cfg2.data.engines.motion.level === 'subtle' && cfg2.data.engines.announcements.text === 'New: Situations engine!', 'learners see the change without a deploy');
  ok((await call('/platform/pronunciation/score', {method: 'POST', body: {target: 'a', transcript: 'a'}})).status === 503, 'a switched-off engine answers 503');
  const rb = await call('/admin/control/rollback', {method: 'POST', cookie: owner, body: {version: 1, reason: 'roll back test'}});
  ok(rb.status === 200 && (await call('/admin/control', {cookie: owner})).data.history.length >= 1, 'version history and rollback');
  const audit = (await call('/admin/audit?pageSize=100', {cookie: owner})).data.items || [];
  ok(audit.some(e => e.event === 'control_engines_changed' && e.meta.reason === 'launch stage 3' && e.meta.changes.length === 5), 'the change is in the audit chain with its reason and diff');

  const auto = await call('/admin/control/automation', {cookie: owner});
  ok(auto.status === 200 && auto.data.rules.length === PRESET_RULES.length && auto.data.fields.daysInactive, 'automation: preset rules and schema');
  const dry = await call('/admin/control/automation/run', {method: 'POST', cookie: owner, body: {dryRun: true, reason: 'dry run test'}});
  ok(dry.status === 200 && dry.data.trigger === 'dry-run' && dry.data.matched >= 1 && dry.data.acted === 0, `dry run counts matches (${dry.data.matched}) and acts on nobody`);
  const run = await call('/admin/control/automation/run', {method: 'POST', cookie: owner, body: {dryRun: false, reason: 'live run test'}});
  const run2 = await call('/admin/control/automation/run', {method: 'POST', cookie: owner, body: {dryRun: false, reason: 'second run test'}});
  const msgs = await call('/platform/messages', {cookie: lc});
  ok(run.data.acted >= 1 && run2.data.acted === 0 && msgs.data.messages.some(m => m.title === 'Welcome to USAM Language, Mona!'), 'a live run sends the welcome message once (cooldown holds on the second run)');
  await call(`/platform/messages/${msgs.data.messages[0].id}/read`, {method: 'POST', cookie: lc, body: {}});
  ok((await call('/platform/messages', {cookie: lc})).data.messages[0].read === true, 'messages can be marked read');
  const saveRules = await call('/admin/control/automation/rules', {method: 'PUT', cookie: owner, body: {rules: [{id: 'xp-fan', name: 'XP fan', conditions: [{field: 'xp', op: 'gte', value: 1}], action: {type: 'bonus_xp', amount: 10, title: 'Thanks for practising'}, cooldownDays: 30}], reason: 'custom rule test'}});
  ok(saveRules.status === 200 && saveRules.data.rules.length === 1, 'rules can be replaced');

  const custom = {id: 'pharmacy', title: 'At the pharmacy', level: 'A2', place: 'City pharmacy', goal: 'Buy something for a cold.', partner: {name: 'Ali', role: 'Pharmacist'}, learnerRole: 'Customer', vocabulary: ['cold'],
    goals: [{id: 'ask', label: 'Ask for help'}], start: 'a', nodes: {a: {say: 'Hello, how can I help?', intents: [{id: 'cold', label: 'Cold', match: ['cold', 'flu'], next: 'b', goal: 'ask'}]}, b: {say: 'Take this twice a day.', end: 'success'}}};
  ok((await call('/admin/control/situations/pharmacy', {method: 'PUT', cookie: viewer, body: {situation: custom, reason: 'viewer try'}})).status === 403, 'viewer cannot write content');
  ok((await call('/admin/control/situations/pharmacy', {method: 'PUT', cookie: owner, body: {situation: {...custom, start: 'zzz'}, reason: 'bad graph'}})).status === 400, 'a broken graph is rejected');
  ok((await call('/admin/control/situations/pharmacy', {method: 'PUT', cookie: owner, body: {situation: custom, reason: 'new content'}})).status === 200, 'owner adds a custom situation');
  const pst = await call('/platform/situations/pharmacy/start', {method: 'POST', body: {}});
  const pt = await call('/platform/situations/pharmacy/turn', {method: 'POST', body: {state: pst.data.state, reply: 'I have a bad cold'}});
  ok(pt.data.status === 'success' && pt.data.summary.stars >= 2, 'learners can play the custom situation right away');
  ok((await call('/admin/control/situations/pharmacy', {method: 'DELETE', cookie: owner, body: {reason: 'remove test'}})).status === 200 && (await call('/platform/situations/pharmacy/start', {method: 'POST', body: {}})).status === 404, 'deleting removes it');

  const bc = await call('/admin/control/broadcast', {method: 'POST', cookie: owner, body: {title: 'Maintenance tonight', body: 'Short break at 2 am Cairo time.', audience: 'all', reason: 'ops notice'}});
  ok(bc.status === 200 && bc.data.sent >= 1, `broadcast reaches learners (${bc.data.sent})`);
  // ---- pack 19: custom audiences through the real routes ----
  const customQ = encodeURIComponent(JSON.stringify({match: 'all', rules: [{field: 'accountAge', op: 'lte', value: 3650}]}));
  const pvc = await call('/admin/control/broadcast/preview?custom=' + customQ, {cookie: owner});
  ok(pvc.status === 200 && pvc.data.count >= 1 && pvc.data.audience.rules.length === 1, 'the preview counts a custom audience');
  ok((await call('/admin/control/broadcast/preview?custom=' + encodeURIComponent('{not json'), {cookie: owner})).status === 400 && (await call('/admin/control/broadcast/preview?custom=' + encodeURIComponent('{"rules":[{"field":"email","op":"gte","value":1}]}'), {cookie: owner})).status === 400, 'a custom audience that is not JSON, or not allowed, is a 400');
  const bcc = await call('/admin/control/broadcast', {method: 'POST', cookie: owner, body: {title: 'Custom audience', body: 'Sent to a built audience.', audience: {match: 'all', rules: [{field: 'xp', op: 'gte', value: 0, junk: 'x'}]}, reason: 'custom audience test'}});
  ok(bcc.status === 200 && bcc.data.sent >= 1, 'a broadcast to a custom audience reaches learners');
  ok((await call('/admin/control/broadcast', {method: 'POST', cookie: owner, body: {title: 'Bad audience', body: 'This must not be sent.', audience: {rules: []}, reason: 'bad audience test'}})).status === 400, 'an empty custom audience is a 400 and nothing is sent');
  const ins = await call('/admin/control/insights', {cookie: viewer});
  ok(ins.status === 200 && ins.data.totals.users >= 1 && ins.data.topSituations[0]?.id === 'cafe-order', 'insights');
  // ---- pack 21: view as the learner (read only) ----
  const learnerOf = (await call('/admin/users?q=' + encodeURIComponent(learnerEmail), {cookie: owner})).data.items[0]?.id;
  const msgsBefore = (await call('/platform/messages')).data;
  const asl = await call(`/admin/users/${learnerOf}/as-learner`, {cookie: viewer});
  ok(asl.status === 200 && asl.data.learner.id === learnerOf && asl.data.me.level.level >= 1 && asl.data.me.achievements.length > 0 && Array.isArray(asl.data.messages) && asl.data.enginesOn.includes('situations'), 'a read-only admin can see what the learner sees');
  ok(!JSON.stringify(asl.data).includes(learnerEmail) && !('email' in asl.data.learner) && !('phone' in asl.data.learner), 'the view never carries the learner email or phone');
  ok((await call('/admin/users/no-such-learner/as-learner', {cookie: viewer})).status === 404 && (await call(`/admin/users/${learnerOf}/as-learner`)).status === 401, 'an unknown learner is a 404 and no sign-in is a 401');
  const finEmail = `fin-${RUN}@example.com`;
  await call('/admin/admins', {method: 'POST', cookie: owner, body: {email: finEmail, name: 'Finance Viewer', role: 'finance_viewer', password: PW, reason: 'as-learner permission test'}});
  const finance = await login(finEmail);
  ok((await call(`/admin/users/${learnerOf}/as-learner`, {cookie: finance})).status === 403, 'a role without users.read cannot open the view');
  const looked = await call('/admin/audit?event=admin_viewed_learner', {cookie: owner});
  ok(looked.status === 200 && looked.data.items.some(e => e.event === 'admin_viewed_learner' && e.meta?.view === 'as_learner' && e.target?.id === learnerOf && e.actor?.type === 'admin'), 'opening the view is written to the audit log with who looked at whom');
  ok(JSON.stringify((await call('/platform/messages')).data) === JSON.stringify(msgsBefore), 'looking does not change what the learner has (no message marked read)');
  // ---- pack 3 and pack 4: funnel counts from real scene turns, learner timeline, bulk actions ----
  const fun = await call('/admin/control/funnel', {cookie: viewer});
  ok(fun.status === 200 && fun.data.scenes.some(x => x.situationId === 'cafe-order' && x.starts >= 1), 'the funnel counts scene starts made through the public routes');
  // pack 25: a finished state sent again (the browser holds the state) must not count as new finishes
  const finishedOf = async () => (await call('/admin/control/funnel/cafe-order', {cookie: viewer})).data.finished;
  const before25 = await finishedOf();
  const forged = (await call('/platform/situations/cafe-order/start', {method: 'POST', body: {}})).data.state;
  for (let i = 0; i < 5; i++) await call('/platform/situations/cafe-order/turn', {method: 'POST', body: {state: {...forged, status: 'success'}, reply: 'A green tea, please'}});
  await new Promise(r => setTimeout(r, 500));
  ok(await finishedOf() === before25, 'sending a finished state again five times adds no finish to the funnel');
  const cal = await call('/admin/control/challenges/calendar', {cookie: viewer});
  ok(cal.status === 200 && cal.data.days.length === 30, 'the challenge calendar lists 30 days');
  const learnerId = (await call('/admin/users?q=' + encodeURIComponent(learnerEmail), {cookie: owner})).data.items[0]?.id;
  const tl = await call(`/admin/users/${learnerId}/timeline`, {cookie: owner});
  ok(tl.status === 200 && tl.data.items.some(x => x.type === 'activity') && tl.data.items.some(x => x.type === 'message') && tl.data.items.some(x => x.type === 'signup'), 'the learner timeline joins activities, messages and the signup');
  const tlv = await call(`/admin/users/${learnerId}/timeline`, {cookie: viewer});
  ok(tlv.status === 200 && tlv.data.ordersHidden === false && tlv.data.items.length >= 3, 'a viewer (users.read and orders.read) can read the timeline');
  const tlAudit = await call('/admin/audit?event=admin_viewed_learner', {cookie: owner});
  ok(tlAudit.data.items.some(e => e.meta?.view === 'timeline' && e.target?.id === learnerId && e.actor?.type === 'admin'), 'opening a timeline is written to the audit log too (who looked at whom)');
  ok((await call('/admin/users/bulk/status', {method: 'POST', cookie: viewer, body: {ids: [learnerId], status: 'suspended', reason: 'viewer try'}})).status === 403, 'a viewer cannot run bulk actions');
  ok((await call('/admin/users/bulk/status', {method: 'POST', cookie: owner, body: {ids: [learnerId, 'no-such-user'], status: 'suspended', reason: 'bulk test'}})).status === 404, 'one unknown learner: the bulk change is refused');
  ok((await call(`/admin/users/${learnerId}`, {cookie: owner})).data.user.status === 'active', '...and nothing was changed (one transaction)');
  ok((await call('/admin/users/bulk/status', {method: 'POST', cookie: owner, body: {ids: Array.from({length: 101}, (_, i) => 'u' + i), status: 'suspended', reason: 'too many'}})).status === 400, 'more than 100 learners is a 400');
  const bm = await call('/admin/users/bulk/message', {method: 'POST', cookie: owner, body: {ids: [learnerId], title: 'Hello Mona', body: 'A note from the team.', reason: 'bulk message test'}});
  ok(bm.status === 200 && bm.data.sent === 1 && (await call('/platform/messages', {cookie: lc})).data.messages.some(m => m.title === 'Hello Mona'), 'a bulk message reaches the chosen learner');
  const bs = await call('/admin/users/bulk/status', {method: 'POST', cookie: owner, body: {ids: [learnerId], status: 'suspended', reason: 'bulk test'}});
  ok(bs.status === 200 && bs.data.changed === 1 && (await call(`/admin/users/${learnerId}`, {cookie: owner})).data.user.status === 'suspended' && (await call('/platform/me', {cookie: lc})).status === 401, 'bulk suspend changes the status and ends the learner\'s sessions');
  const auditRows = await call('/admin/audit?event=user_status_changed', {cookie: owner});
  ok(auditRows.status === 200 && JSON.stringify(auditRows.data).includes('"bulk":true') && JSON.stringify(auditRows.data).includes('bulk test'), 'the bulk change is in the audit log with its reason');
  const msgAudit = await call('/admin/audit?event=learner_bulk_message_sent', {cookie: owner});
  ok(msgAudit.status === 200 && JSON.stringify(msgAudit.data).includes(learnerId) && JSON.stringify(msgAudit.data).includes('bodySha256'), 'the bulk message audit lists the recipients and a hash of the text');
  ok((await call('/admin/users/bulk/status', {method: 'POST', cookie: owner, body: {ids: [learnerId], status: 'gone', reason: 'x test'}})).status === 400 && (await call('/admin/users/bulk/status', {method: 'POST', cookie: owner, body: {ids: [], status: 'active', reason: 'x test'}})).status === 400 && (await call('/admin/users/bulk/status', {method: 'POST', cookie: owner, body: {ids: [{a: 1}], status: 'active', reason: 'x test'}})).status === 400, 'bad status, an empty list and non-text ids are 400');
  const re = await call('/admin/users/bulk/status', {method: 'POST', cookie: owner, body: {ids: [learnerId, learnerId], status: 'active', reason: 'bulk reactivate'}});
  ok(re.status === 200 && re.data.changed === 1 && re.data.unchanged === 0, 'reactivation works and duplicate ids count once');
  const engines = await call('/admin/engines', {cookie: owner});
  ok(engines.status === 200 && JSON.stringify(engines.data).includes('s3_situations'), 'stage 3 engines show in the health registry');
} catch (e) { ok(false, 'live server: ' + e.stack); }
finally { if (child) await stopServer(child); await rm(dir, {recursive: true, force: true}); }

if (failures) { console.error(`\nStage 3 tests FAILED (${failures}).`); process.exit(1); }
console.log('\nStage 3 tests passed.');
