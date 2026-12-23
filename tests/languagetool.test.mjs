// K3 tests: LanguageTool answers mapped to feedback patterns, and the built-in fallback. A fake checker is used.
import {patternOf, mapMatches, builtinPatterns, ltPatterns} from '../server/languagetool.js';
import {writingFeedback, PATTERNS} from '../server/feedback.js';

let failures = 0;
const ok = (c, m) => { if (c) console.log('  PASS:', m); else { console.error('  FAIL:', m); failures++; } };
const m = (kind, message = '') => ({offset: 0, length: 1, text: 'x', message, replacements: [], kind});
const ON = {LANGUAGETOOL_URL: 'http://127.0.0.1:8010'};

console.log('-- mapping');
ok(patternOf(m('misspelling')) === 'spelling', 'misspelling -> spelling');
ok(patternOf(m('typographical')) === 'punctuation' && patternOf(m('whitespace')) === 'punctuation', 'typographical and whitespace -> punctuation');
ok(patternOf(m('style')) === 'vocabulary' && patternOf(m('duplication')) === 'vocabulary', 'style and duplication -> vocabulary');
ok(patternOf(m('grammar', 'The verb does not agree with the plural subject.')) === 'subject-verb-agreement', 'agreement message -> subject-verb-agreement');
ok(patternOf(m('grammar', 'Use "an" before a vowel sound: the article is wrong.')) === 'articles', 'article message -> articles');
ok(patternOf(m('grammar', 'Possible wrong preposition.')) === 'prepositions', 'preposition message -> prepositions');
ok(patternOf(m('grammar', 'Wrong verb form after "to": use the infinitive.')) === 'verb-tense', 'verb form message -> verb-tense');
ok(patternOf(m('grammar', 'Possible word order problem.')) === 'word-order', 'word order message -> word-order');
ok(patternOf(m('grammar', 'Something unusual here.')) === null && patternOf(null) === null, 'an unknown message maps to nothing');
ok(PATTERNS.length === 8, 'the 8 policy patterns exist');
const mm = mapMatches([m('misspelling'), m('misspelling'), m('grammar', 'Something unusual here.'), m('typographical')]);
ok(JSON.stringify(mm.patterns) === JSON.stringify(['spelling', 'punctuation']) && mm.byPattern.spelling.length === 2 && mm.other === 1, 'matches are grouped by pattern and the rest are counted');
ok(mapMatches(undefined).patterns.length === 0, 'bad input gives no patterns');
ok(mapMatches([m('misspelling')]).patterns.every(p => PATTERNS.includes(p)), 'every mapped pattern is one the policy knows');

console.log('-- built-in fallback');
ok(builtinPatterns('they is happy.').includes('subject-verb-agreement'), 'built-in finds "they is"');
ok(builtinPatterns('Yesterday I go to school and see my friend now').includes('verb-tense'), 'built-in finds a past-tense slip');
ok(builtinPatterns('I like to read many books at home').includes('punctuation'), 'built-in finds missing end punctuation');
ok(builtinPatterns('I like books.').length === 0 && builtinPatterns('').length === 0, 'a clean or empty text has no patterns');

console.log('-- ltPatterns');
{
  const off = await ltPatterns('they is happy.', {env: {}});
  ok(off.source === 'builtin' && off.reason === 'off' && off.patterns.includes('subject-verb-agreement'), 'off: the built-in checks answer');
  const good = await ltPatterns('I has a dogg.', {env: ON, check: async () => ({matches: [m('misspelling'), m('grammar', 'The verb does not agree with the subject.')], truncated: false})});
  ok(good.source === 'languagetool' && JSON.stringify(good.patterns) === JSON.stringify(['spelling', 'subject-verb-agreement']), 'on: LanguageTool matches become patterns');
  const down = await ltPatterns('they is happy.', {env: ON, check: async () => { throw Object.assign(Error('secret host detail'), {status: 503}); }});
  ok(down.source === 'builtin' && down.reason === 'down' && !JSON.stringify(down).includes('secret'), 'down: falls back and leaks no detail');
  const busy = await ltPatterns('they is happy.', {env: ON, check: async () => { throw Object.assign(Error('busy'), {status: 429}); }});
  ok(busy.source === 'builtin' && busy.reason === 'busy', 'busy: falls back');
  const short = await ltPatterns('hi', {env: ON, check: async () => { throw Object.assign(Error('short'), {status: 400}); }});
  ok(short.source === 'builtin' && short.reason === 'too_short', 'too short: falls back');
  const weird = await ltPatterns('x y z w', {env: ON, check: async () => { throw new Error('boom'); }});
  ok(weird.source === 'builtin', 'an unexpected error also falls back');
  const badUrl = await ltPatterns('they is happy.', {env: {LANGUAGETOOL_URL: 'http://example.com:8010'}});
  ok(badUrl.source === 'builtin' && badUrl.reason === 'off', 'an unsafe public http address counts as off');
}

console.log('-- through the real checker with a fake fetch');
{
  const fetchImpl = async () => ({ok: true, text: async () => JSON.stringify({matches: [{offset: 2, length: 3, message: 'Possible spelling mistake found.', rule: {issueType: 'misspelling'}, replacements: [{value: 'dog'}]}]})});
  const r = await ltPatterns('A dgo here.', {env: ON, fetchImpl});
  ok(r.source === 'languagetool' && r.patterns[0] === 'spelling' && r.matches[0].replacements[0] === 'dog', 'a LanguageTool JSON answer is read end to end');
  const bad = await ltPatterns('A dgo here.', {env: ON, fetchImpl: async () => ({ok: false})});
  ok(bad.source === 'builtin' && bad.reason === 'down', 'an HTTP error falls back');
}

console.log('-- writingFeedback (policy hook)');
{
  const fake = async () => ({matches: [m('misspelling'), m('typographical'), m('style'), m('grammar', 'wrong preposition')], truncated: false});
  const a1 = await writingFeedback('I go on school', 'A1', {env: ON, check: fake});
  ok(a1.source === 'languagetool' && a1.policy.level === 'A1' && a1.policy.raise.length <= a1.policy.maxPerTurn, 'A1: the policy limits what is raised now');
  const all = [...a1.policy.raise, ...a1.policy.later].map(e => e.pattern).concat(a1.policy.ignored);
  ok(['spelling', 'punctuation', 'vocabulary', 'prepositions'].every(p => all.includes(p)), 'every found pattern is raised, delayed or ignored: none is lost');
  const c1 = await writingFeedback('I go on school', 'C1', {env: ON, check: fake});
  ok(c1.policy.level === 'C1', 'C1 uses its own level');
  const off = await writingFeedback('they is happy.', 'B1', {env: {}});
  ok(off.source === 'builtin' && off.policy.level === 'B1' && [...off.policy.raise, ...off.policy.later].some(e => e.pattern === 'subject-verb-agreement'), 'off: built-in patterns still go through the policy');
  const nolevel = await writingFeedback('they is happy.', null, {env: {}});
  ok(nolevel.policy.levelFallback === true && nolevel.policy.level === 'A2', 'no level: the A2 default is used and flagged');
  let threw = false; try { await writingFeedback('they is happy.', 'Z9', {env: {}}); } catch { threw = true; }
  ok(threw, 'an unknown level is still a bug and throws');
}

console.log(failures ? `\n${failures} FAILED` : '\nAll LanguageTool feedback tests passed.');
process.exit(failures ? 1 : 0);
