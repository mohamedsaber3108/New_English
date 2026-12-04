// FEA-12 (row 53a): scenario schema, the six converted scenes, the guided engine. Every scene has a success and a
// failure transcript; no partner line states a fact the scene does not list.
import {readFile} from 'node:fs/promises';
import {validateScenario, RUBRIC, LEVELS} from '../server/scenarios/schema.js';
import {SCENARIOS, scenarioById} from '../server/scenarios/data.js';
import {evaluate, guidedTurn, partnerLine, hintFor, allowedFacts, scenarioEngineEnabled} from '../server/scenarios/engine.js';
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
    const [learner, partner] = c.roles.split('↔').map(x => x.trim());
    return s && s.title.en === c.title && s.level === c.level && s.place.en === c.place && s.objective.en === c.goal && s.vocabulary.map(v => v.word).join() === c.words.join() && s.events[0].line.en === c.opening && s.hintPolicy.hint.en === c.hint && s.roles.learner.en === learner && s.roles.partner.en === partner;
  });
  ok(CLIENT.length === 6 && same && SCENARIOS.map(s => s.id).join() === CLIENT.map(c => c.id).join(), 'all six scenes match the app\'s list: id, title, level, place, goal, words, opening, hint, roles');
}

console.log('-- English and Arabic');
{
  const texts = SCENARIOS.flatMap(s => [s.title, s.place, s.objective, s.roles.learner, s.roles.partner, s.hintPolicy.hint, ...s.facts, ...s.events.map(e => e.line), ...s.followUps.map(f => f.line)]);
  ok(texts.every(t => t.en && t.ar && AR.test(t.ar) && !AR.test(t.en)) && SCENARIOS.every(s => s.vocabulary.every(v => AR.test(v.ar))), `every scene text has English and Arabic (${texts.length} texts, plus word glosses)`);
  ok(Object.values(RUBRIC).every(t => t.en && AR.test(t.ar)) && SCENARIOS.every(s => LEVELS.includes(s.level)), 'the rubric criteria have English and Arabic');
}

console.log('-- success and failure, per scene');
const CASES = {
  airport: {win: ['Here is my passport. I have one bag of luggage.', 'Just one bag.', 'Oh no, it is delayed? What is the new time?'], lose: ['Hello.', 'Yes.', 'OK.', 'Thanks.'], by: 'noTargetWords'},
  cafe: {win: ['I would like to order a small coffee, please.', 'How much is it?'], lose: ['Hi.', 'Coffee.', 'Yes.'], by: 'noTargetWords'},
  interview: {win: ['I have five years of experience in marketing and I worked on a big project last year.', 'My role was team lead.', 'The challenge was time, and the result was good.'], lose: Array(8).fill('My project.'), by: 'maxTurnsWithoutSuccess'},
  investor: {win: ['We help small shops solve the problem of late payments with a simple solution for every customer.', 'It sends reminders.', 'We have traction: fifty shops pay every month.'], lose: ['Hello.', 'It is an app.', 'Good.', 'Yes.'], by: 'noTargetWords'},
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
  ok(allowedFacts(scenarioById('cafe')).join(' | ') === 'There is no more tea today. | There is coffee, juice and water. | A small coffee costs 30 pounds.', 'allowedFacts lists the scene facts for a live prompt (row 53b)');
  ok(guidedTurn('no-such-scene', []) === null, 'an unknown scene id gives null');
}

console.log('-- hints');
{
  const s = scenarioById('airport');
  ok(hintFor(s, 1, 'ongoing') === null && hintFor(s, 2, 'ongoing') === s.hintPolicy.hint && hintFor(s, 3, 'ongoing') === s.hintPolicy.hint && hintFor(s, 4, 'ongoing') === null && hintFor(s, 2, 'success') === null, 'the hint shows from turn afterTurns, at most maxHints times, and not once the scene is won');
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
