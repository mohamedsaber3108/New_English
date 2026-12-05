// FEA-12 (row 53a): scenario schema, the six converted scenes, the guided engine. Every scene has a success and a
// failure transcript; no partner line states a fact the scene does not list.
import {readFile, mkdtemp, mkdir, rm} from 'node:fs/promises';
import {spawn} from 'node:child_process';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {freePort, stopServer} from './helpers.mjs';
import {simulationTurn} from '../server/engine.js';
import {validateScenario, RUBRIC, LEVELS, asciiDigits} from '../server/scenarios/schema.js';
import {SCENARIOS, scenarioById} from '../server/scenarios/data.js';
import {evaluate, guidedTurn, partnerLine, hintFor, allowedFacts, scenarioEngineEnabled, eventTurnOf} from '../server/scenarios/engine.js';
import {scenarios as CLIENT} from '../client/src/data.js';

let failures = 0;
const ok = (c, m) => { if (c) console.log('  PASS:', m); else { console.error('  FAIL:', m); failures++; } };
const AR = /[\u0600-\u06FF]/;

console.log('-- schema');
{
  const problems = SCENARIOS.flatMap(validateScenario);
  ok(SCENARIOS.length === 6 && problems.length === 0, `the six scenes are valid (${problems.join('; ') || 'no problems'})`);
  const bad = structuredClone(SCENARIOS[0]);
  bad.events[3].line.en = 'Here is your boarding pass. Boarding is at gate 14.';
  ok(validateScenario(bad).some(p => /numbers that no cited fact holds: 14/.test(p)), 'no invented facts: a line that states a number no cited fact holds is refused (gate 14)');
  const arOnly = structuredClone(SCENARIOS[0]);
  arOnly.events[2].line.ar = 'عذرًا، رحلتك متأخرة 40 دقيقة.';
  ok(validateScenario(arOnly).some(p => /a ar line states numbers that no cited fact holds: 40/.test(p)), 'a number changed only in the Arabic line (40 instead of 45) is refused');
  const indic = structuredClone(SCENARIOS[0]);
  indic.events[3].line.ar = 'تفضل بطاقة الصعود. الصعود إلى الطائرة من البوابة ١٤.';
  const indicOk = structuredClone(SCENARIOS[0]);
  indicOk.events[3].line.ar = 'تفضل بطاقة الصعود. الصعود إلى الطائرة من البوابة ١٢.';
  const persian = structuredClone(SCENARIOS[0]);
  persian.events[2].line.ar = 'عذرًا، رحلتك متأخرة ۴۰ دقيقة.';
  ok(asciiDigits('١٢ ۴۵') === '12 45' && validateScenario(indic).some(p => /: 14 /.test(p)) && validateScenario(indicOk).length === 0 && validateScenario(persian).some(p => /: 40 /.test(p)), 'Arabic-Indic (١٤) and Eastern Arabic-Indic (۴۰) digits are checked as numbers too');
  const bad2 = structuredClone(SCENARIOS[1]); bad2.events[2].facts = [];
  ok(validateScenario(bad2).some(p => /no cited fact holds: 30/.test(p)), 'a line that states a fact without citing it is refused');
  const bad3 = structuredClone(SCENARIOS[2]); bad3.title.ar = ''; bad3.grammar = ['made-up']; bad3.success = [{type: 'guess'}];
  ok(validateScenario(bad3).length >= 3, 'missing Arabic, unknown grammar ids and unknown rules are refused');
  ok(Object.isFrozen(SCENARIOS) && SCENARIOS.every(s => Object.isFrozen(s) && Object.isFrozen(s.events) && Object.isFrozen(s.events[0].line)), 'the scene data is deep-frozen');
}

console.log('-- converted from client/src/data.js');
{
  const same = CLIENT.every(c => {
    const s = scenarioById(c.id);
    if (!s) return false; // a missing scene fails the assertion, it does not throw
    const [learner, partner] = c.roles.split('↔').map(x => x.trim());
    const factNums = new Set(s.facts.flatMap(f => f.en.match(/\d+/g) || []));
    const eventOk = typeof c.event === 'string' && c.event.length > 10 && s.events.some(e => e.turn === eventTurnOf(s)) && (c.event.match(/\d+/g) || []).every(d => factNums.has(d));
    return s && eventOk && s.title.en === c.title && s.level === c.level && s.place.en === c.place && s.objective.en === c.goal && s.vocabulary.map(v => v.word).join() === c.words.join() && s.events[0].line.en === c.opening && s.hintPolicy.hint.en === c.hint && s.roles.learner.en === learner && s.roles.partner.en === partner;
  });
  ok(CLIENT.length === 6 && same && SCENARIOS.map(s => s.id).join() === CLIENT.map(c => c.id).join(), 'all six scenes match the app\'s list: id, title, level, place, goal, words, opening, hint, roles, and the event (it has a twist line at eventTurn, and its numbers are scene facts)');
}

console.log('-- English and Arabic');
{
  const texts = SCENARIOS.flatMap(s => [s.title, s.place, s.objective, s.roles.learner, s.roles.partner, s.hintPolicy.hint, ...s.facts, ...s.events.map(e => e.line), ...s.followUps.map(f => f.line)]);
  ok(texts.every(t => t.en && t.ar && AR.test(t.ar) && !AR.test(t.en)) && SCENARIOS.every(s => s.vocabulary.every(v => AR.test(v.ar))), `every scene text has English and Arabic (${texts.length} texts, plus word glosses)`);
  ok(scenarioById('cafe').facts.find(f => f.id === 'menu').ar === 'لدينا قهوة وعصير وماء.' && scenarioById('cafe').facts.find(f => f.id === 'price').ar === 'القهوة الصغيرة بـ 30 جنيهًا مصريًا.' && scenarioById('interview').roles.partner.ar === 'القائم بالمقابلة' && !SCENARIOS.some(s => s.events.some(e => e.line.ar.includes('آسف'))) && scenarioById('investor').vocabulary.map(v => v.word).join() === 'market,revenue,growth,traction', 'scene wording: عذرًا, لدينا, 30 جنيهًا مصريًا, القائم بالمقابلة, B2 words market, revenue, growth');
  ok(eventTurnOf(scenarioById('cafe')) === 1 && partnerLine(scenarioById('cafe'), 1).line.en.includes('no more tea') && eventTurnOf(scenarioById('airport')) === 2, 'the café twist (no more tea) is its situation line (eventTurn 1); other scenes use turn 2');
  const badTurn = structuredClone(scenarioById('cafe')); badTurn.eventTurn = 7;
  ok(validateScenario(badTurn).some(p => /eventTurn/.test(p)), 'an eventTurn with no event is refused');
  ok(RUBRIC.vocabulary.ar === 'اِسْتَخْدَمَ الكلماتِ المستهدفةَ' && RUBRIC.clarity.ar === 'قَدَّمَ إجاباتٍ واضحةً وكاملةً', 'the rubric lines carry full vowel marks');
  ok(Object.values(RUBRIC).every(t => /[\u064B-\u0652]/.test(t.ar)), 'the Arabic rubric lines carry vowel marks (past tense, not commands)');
  ok(Object.values(RUBRIC).every(t => t.en && AR.test(t.ar)) && SCENARIOS.every(s => LEVELS.includes(s.level)), 'the rubric criteria have English and Arabic');
}

console.log('-- success and failure, per scene');
const CASES = {
  airport: {win: ['Here is my passport. I have one bag of luggage.', 'Just one bag.', 'Oh no, it is delayed? What is the new time?'], lose: ['Hello.', 'Yes.', 'OK.', 'Thanks.'], by: 'noTargetWords'},
  cafe: {win: ['I would like to order a small coffee, please.', 'How much is it?'], lose: ['Hi.', 'Coffee.', 'Yes.'], by: 'noTargetWords'},
  interview: {win: ['I have five years of experience in marketing and I worked on a big project last year.', 'My role was team lead.', 'The challenge was time, and the result was good.'], lose: Array(8).fill('My project.'), by: 'maxTurnsWithoutSuccess'},
  investor: {win: ['Our market is small shops in Cairo, and our revenue has doubled this year because growth is strong.', 'It sends reminders.', 'We have traction: fifty shops pay every month.'], lose: ['Hello.', 'It is an app.', 'Good.', 'Yes.'], by: 'noTargetWords'},
  hotel: {win: ['Yes, I have a reservation for two nights.', 'My booking name is Sara.', 'Is another room available now?'], lose: ['Hello.', 'Yes.', 'OK.', 'Fine.'], by: 'noTargetWords'},
  client: {win: ['What is the main goal of the page?', 'When is the deadline?', 'OK, I will send the scope tomorrow.'], lose: Array(8).fill('I can write the brief.'), by: 'maxTurnsWithoutSuccess'},
};
for (const s of SCENARIOS) {
  const c = CASES[s.id];
  const win = evaluate(s, c.win), lose = evaluate(s, c.lose);
  const mid = evaluate(s, c.win.slice(0, 1));
  ok(win.status === 'success' && win.missed.length === 0, `${s.id}: the success transcript wins (${win.met.join(', ')}; words ${win.wordsUsed.join(', ')})`);
  ok(lose.status === 'failure' && lose.failedBy === c.by, `${s.id}: the failure transcript fails (${lose.failedBy})`);
  ok(mid.status === 'ongoing' || s.success.every(r => r.type !== 'minTurns' || r.n <= 1), `${s.id}: after one turn the scene is still going`);
}

console.log('-- guided turns say only scene lines (no invented facts)');
{
  const lines = new Set(SCENARIOS.flatMap(s => [...s.events, ...s.followUps].map(l => l.line.en)));
  let all = true, factsOk = true;
  for (const s of SCENARIOS) {
    const facts = new Set(s.facts.map(f => f.id));
    for (let n = 0; n <= 10; n++) {
      const t = guidedTurn(s.id, CASES[s.id].lose.slice(0, n).concat(Array(Math.max(0, n - CASES[s.id].lose.length)).fill('ok')));
      if (!lines.has(t.reply.en) || !AR.test(t.reply.ar)) all = false;
      if (!t.facts.every(f => facts.has(f))) factsOk = false;
    }
  }
  ok(all && factsOk, 'over 11 turns of every scene, each reply is a scene line (English and Arabic) and cites only scene facts');
  ok(partnerLine(scenarioById('airport'), 2).line.en.includes('45') && partnerLine(scenarioById('airport'), 2).facts.join() === 'delay' && partnerLine(scenarioById('airport'), 9).line.en === scenarioById('airport').followUps[0].line.en, 'events come at their turn; after the last event the partner uses the follow-ups');
  ok(allowedFacts(scenarioById('cafe')).join(' | ') === 'There is no more tea today. | There is coffee, juice and water. | A small coffee costs 30 Egyptian pounds.', 'allowedFacts lists the scene facts for a live prompt (row 53b)');
  ok(guidedTurn('no-such-scene', []) === null, 'an unknown scene id gives null');
}

console.log('-- hints');
{
  const s = scenarioById('airport');
  ok(hintFor(s, 1, 'ongoing') === null && hintFor(s, 2, 'ongoing') === s.hintPolicy.hint && hintFor(s, 3, 'ongoing') === s.hintPolicy.hint && hintFor(s, 4, 'ongoing') === null && hintFor(s, 2, 'success') === null, 'the hint shows from turn afterTurns, at most maxHints times, and not once the scene is won');
}


console.log('-- wiring (row 53b): /api/simulation, /api/report, /api/health');
{
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const dir = await mkdtemp(join(tmpdir(), 'usam-scene-'));
  const procs = [];
  const start = async env => {
    const port = await freePort(), own = join(dir, 's' + procs.length); await mkdir(own, {recursive: true});
    const child = spawn(process.execPath, ['server/index.js'], {env: {...process.env, NODE_ENV: 'test', DATABASE_URL: '', REDIS_URL: '', OPENAI_API_KEY: '', ACCESS_ENFORCEMENT: 'open', RATE_LIMIT_PREFIX: 'sc' + Date.now(), CUSTOMER_DB_FILE: join(own, 'db.json'), LEADS_FILE: join(own, 'l.jsonl'), SCENARIO_ENGINE: '', ...env, PORT: String(port)}, stdio: ['ignore', 'ignore', 'pipe', 'ipc']});
    procs.push(child);
    const o = `http://127.0.0.1:${port}`;
    for (let i = 0; i < 300; i++) { try { if ((await fetch(o + '/api/health')).ok) return {o, child}; } catch {} if (child.exitCode !== null) break; await sleep(100); }
    throw Error('server did not start');
  };
  const post = async (o, p, body) => (await fetch(o + p, {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(body)})).json();
  const cafe = CLIENT.find(c => c.id === 'cafe');
  // as the app sends it: the new reply is the last user turn and also `text`
  const turn1 = {scenario: {id: 'cafe'}, turns: [{role: 'coach', text: cafe.opening}, {role: 'user', text: 'I would like to order a small tea, please.'}], text: 'I would like to order a small tea, please.'};
  try {
    const off = await start({});
    const h0 = await (await fetch(off.o + '/api/health')).json();
    const s0 = await post(off.o, '/api/simulation', turn1);
    const expectOld = simulationTurn(cafe, turn1.turns, turn1.text);
    ok(h0.scenarioEngine === false && s0.reply === expectOld.reply && !('evaluation' in s0), 'flag off: health says scenarioEngine false; /api/simulation answers exactly as before');
    const r0 = await post(off.o, '/api/report', turn1);
    ok(!('evaluation' in r0) && !('rubric' in r0), 'flag off: /api/report is unchanged');
    await stopServer(off.child);

    const on = await start({SCENARIO_ENGINE: 'true'});
    const h1 = await (await fetch(on.o + '/api/health')).json();
    const s1 = await post(on.o, '/api/simulation', turn1);
    const sc = scenarioById('cafe');
    ok(h1.scenarioEngine === true && s1.mode === 'guided' && s1.reply === sc.events[1].line.en && s1.replyAr === sc.events[1].line.ar && s1.facts.join() === 'no-tea,menu' && s1.turn === 1, `flag on: the guided reply is the scene's line for turn 1, in English and Arabic, citing its facts (${s1.facts?.join(', ')})`);
    ok(s1.evaluation?.status === 'ongoing' && s1.evaluation.wordsUsed.join() === 'order,small,please', 'the reply carries the scene evaluation (new turn counted once)');
    const turn2 = {...turn1, turns: [...turn1.turns, {role: 'coach', text: s1.reply}, {role: 'user', text: 'Then coffee. How much is it?'}], text: 'Then coffee. How much is it?'};
    const s2 = await post(on.o, '/api/simulation', turn2);
    ok(s2.reply === sc.events[2].line.en && s2.evaluation.status === 'success', `turn 2: the price line (a listed fact) and the scene is won (${s2.evaluation?.status})`);
    const r1 = await post(on.o, '/api/report', turn2);
    ok(r1.evaluation?.status === 'success' && r1.rubric.map(x => x.id).join() === sc.rubric.join() && r1.rubric.every(x => x.en && /[\u0600-\u06FF]/.test(x.ar)) && r1.objective.ar === sc.objective.ar && 'targetWords' in r1, 'flag on: /api/report adds the evaluation, the rubric and the objective (English and Arabic) to the old report');
    await stopServer(on.child);
  } finally {
    for (const p of procs) try { p.kill(); } catch {}
    await sleep(300);
    await rm(dir, {recursive: true, force: true, maxRetries: 5, retryDelay: 200});
  }
  const idx = await readFile(new URL('../server/index.js', import.meta.url), 'utf8');
  ok(/Facts you may state in this scene, and no others: \$\{allowedFacts\(sc\)\.join\(' '\)\}/.test(idx) && /Do not state any other time, price, number, name, place or rule/.test(idx) && /\+factsRule\(s\)/.test(idx) && /introduce this situation naturally: \$\{situationOf\(s\)\}/.test(idx) && !/introduce this situation naturally: \$\{s\.event\}/.test(idx) && !/The situation to introduce/.test(idx), 'the live prompt gets only the scene facts and a rule against any other fact, and one situation line (flag on)');
}

console.log('-- flag and docs');
{
  ok(scenarioEngineEnabled({}) === false && scenarioEngineEnabled({SCENARIO_ENGINE: 'true'}) === true, 'SCENARIO_ENGINE is off by default');
  const doc = await readFile(new URL('../docs/SCENARIOS.md', import.meta.url), 'utf8');
  ok(/no invented facts/i.test(doc) && /SCENARIO_ENGINE/.test(doc) && /default taken, owner may change/i.test(doc) && SCENARIOS.every(s => doc.includes(s.title.ar) && s.facts.every(f => doc.includes(f.ar))), 'docs/SCENARIOS.md: the rule, the flag, the default, and every scene title and fact in Arabic');
}

if (failures) { console.error(`\nScenario tests FAILED (${failures}).`); process.exit(1); }
console.log('\nScenario tests passed.');
process.exit(0);
