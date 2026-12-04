// SHC-8: the language registry and the pack spec. The registry is valid; English is the first pack and passes the
// validator on the content where it already lives; the validator refuses missing parts, unknown codes and wrong
// directions; only active languages reach learners.
import {readFile} from 'node:fs/promises';
import {BCP47, LANGUAGES, PACK_SCHEMA, PARTS, learnerLanguages, validatePack, validateRegistry} from '../server/languages.js';
import {englishPack} from '../server/packs/en.js';

let failures = 0;
const ok = (c, m) => { if (c) console.log('  PASS:', m); else { console.error('  FAIL:', m); failures++; } };
const has = (r, re) => r.errors.some(e => re.test(e));
// a copy of the English pack with some fields changed (parts kept unless replaced)
const variant = (over = {}, parts = {}) => ({...englishPack, ...over, parts: {...englishPack.parts, ...parts}});

console.log('-- registry');
const reg = validateRegistry();
ok(reg.ok, `the registry is valid (${reg.errors.join('; ') || 'no errors'})`);
ok(LANGUAGES.every(l => BCP47.test(l.code) && l.name.en && l.name.ar && ['ltr', 'rtl'].includes(l.dir) && l.script && l.status && 'pack' in l), 'each entry has a BCP 47 code, Arabic and English names, direction, script, status and pack');
ok(LANGUAGES.find(l => l.code === 'en')?.status === 'active' && LANGUAGES.find(l => l.code === 'en').pack === 'en', 'English is active and uses the en pack');
ok(LANGUAGES.filter(l => l.code !== 'en').every(l => ['planned', 'off'].includes(l.status) && l.pack === null), 'every other language is planned or off, with no pack');
ok(LANGUAGES.find(l => l.code === 'ar')?.dir === 'rtl', 'Arabic is listed right-to-left');
for (const [bad, re, why] of [
  [[...LANGUAGES, {...LANGUAGES[1]}], /duplicate codes/, 'a duplicate code'],
  [[{code: 'english', name: {en: 'E', ar: 'ا'}, dir: 'ltr', script: 'Latn', status: 'planned', pack: null}], /not BCP 47/, 'a code that is not BCP 47'],
  [[{code: 'he', name: {en: 'Hebrew', ar: 'العبرية'}, dir: 'ltr', script: 'Hebr', status: 'planned', pack: null}], /direction "ltr" is wrong for script Hebr/, 'a wrong direction for the script'],
  [[{code: 'it', name: {en: 'Italian'}, dir: 'ltr', script: 'Latn', status: 'planned', pack: null}], /Arabic name/, 'a missing Arabic name'],
  [[{code: 'it', name: {en: 'Italian', ar: 'الإيطالية'}, dir: 'ltr', script: 'Latn', status: 'active', pack: null}], /active language needs a pack/, 'an active language with no pack'],
  [[{code: 'it', name: {en: 'Italian', ar: 'الإيطالية'}, dir: 'ltr', script: 'Latn', status: 'beta', pack: null}], /unknown status/, 'an unknown status'],
]) { const r = validateRegistry(bad); ok(!r.ok && has(r, re), `the registry check refuses ${why}`); }

// deep-frozen: a write throws in strict mode (ES modules are always strict)
const throwsOnWrite = fn => { try { fn(); return false; } catch (e) { return e instanceof TypeError; } };
ok(Object.isFrozen(LANGUAGES) && LANGUAGES.every(l => Object.isFrozen(l) && Object.isFrozen(l.name)), 'the registry array, every entry and every name object are frozen');
ok(throwsOnWrite(() => { LANGUAGES.push({code: 'it'}); }) && throwsOnWrite(() => { LANGUAGES[1].status = 'active'; }) && throwsOnWrite(() => { LANGUAGES[0].name.ar = 'x'; }) && throwsOnWrite(() => { delete LANGUAGES[4].pack; }), 'adding a language, activating one, renaming one or deleting a field throws a TypeError');
ok(LANGUAGES.length === 5 && LANGUAGES[1].status === 'planned' && learnerLanguages().length === 1, 'and the registry is unchanged afterwards');
const withNull = validateRegistry([null, ...LANGUAGES]);
ok(!withNull.ok && withNull.errors.length >= 1, `a null entry is reported, not thrown (${withNull.errors[0]})`);

console.log('-- English, the first pack, passes on the content where it is');
const en = await validatePack(englishPack);
ok(en.ok, `the English pack is valid (${en.errors.join('; ') || 'no errors'})`);
ok(PARTS.join() === 'lessons,vocabulary,audio,prompts,placement' && PARTS.every(p => typeof englishPack.parts[p]?.load === 'function'), 'the pack declares all five parts, each with a loader');
const sources = Object.fromEntries(PARTS.map(p => [p, englishPack.parts[p].source]));
ok(/client\/src\/data\.js/.test(sources.lessons) && /server\/engine\.js/.test(sources.placement) && /server\/index\.js/.test(sources.prompts), 'the parts point at the existing files (data.js, engine.js, index.js): no content moved');
const engine = await readFile(new URL('../server/engine.js', import.meta.url), 'utf8');
ok(engine.startsWith("export const packs={en:{locale:'en-US'"), 'the pack metadata comes from the existing packs.en in engine.js');
const placement = await englishPack.parts.placement.load();
ok(placement.questions.every(q => !('answer' in q)), 'the placement part loads the questions without the answer key');
ok((await englishPack.parts.vocabulary.load()).words.length >= 10, 'the vocabulary part loads the target words of the guided scenes');

console.log('-- the validator refuses broken packs');
for (const part of PARTS) {
  const {[part]: _, ...rest} = englishPack.parts;
  const r = await validatePack({...englishPack, parts: rest});
  ok(!r.ok && has(r, new RegExp(`parts\\.${part}: missing`)), `a pack without its ${part} part is refused`);
}
const checks = [
  [variant({code: 'xx'}), /not in the language registry/, 'an unknown code'],
  [variant({code: 'English'}), /pack\.code: "English" has the wrong form/, 'a code that is not BCP 47'],
  [variant({dir: 'rtl'}), /pack\.dir "rtl" differs from the registry/, 'a wrong direction (rtl for English)'],
  [variant({script: 'Arab', dir: 'ltr'}), /wrong for script Arab/, 'a direction that does not fit the script'],
  [variant({locale: 'fr-FR'}), /not a locale of en/, 'a locale of another language'],
  [variant({cefr: ['A1', 'Z9']}), /"Z9" is not one of/, 'an unknown CEFR level'],
  [variant({tts: {locale: 'en-US'}}), /tts\.engine: missing/, 'speech settings without an engine'],
  [variant({contentVersion: 'latest'}), /contentVersion/, 'a content version that is not a number'],
  [variant({}, {lessons: {source: 'x', load: async () => ({units: [], scenarios: [{id: 'a', title: 'A'}]})}}), /lessons\.units: missing or empty/, 'empty lessons'],
  [variant({}, {lessons: {source: 'x', load: async () => ({units: [{id: 'u', title: 'U'}, {id: 'u', title: 'V'}], scenarios: [{id: 'a', title: 'A'}]})}}), /duplicate ids/, 'duplicate lesson ids'],
  [variant({}, {vocabulary: {source: 'x', load: async () => ({words: ['ok', ' ']})}}), /vocabulary\.words\[1\]: empty/, 'an empty word'],
  [variant({}, {audio: {source: 'x', load: async () => ({kind: 'tts', locale: 'en-GB'})}}), /audio\.locale "en-GB" differs/, 'audio in another locale than the speech settings'],
  [variant({}, {prompts: {source: 'x', load: async () => ({features: [{feature: 'coach', source: 'x', found: false}]})}}), /prompt not found/, 'an AI prompt that is not found'],
  [variant({}, {placement: {source: 'x', load: async () => ({questions: [{id: 'a', skill: 'S', level: 'A1', question: 'Q', options: ['x', 'y']}]})}}), /at least 3/, 'too few placement items'],
  [variant({}, {placement: {source: 'x', load: async () => ({questions: [1, 2, 3].map(i => ({id: 'q' + i, skill: 'S', level: 'D1', question: 'Q', options: ['x', 'y']}))})}}), /level "D1" is not in the pack's CEFR list/, 'a placement item at a level the pack does not teach'],
  [variant({}, {lessons: {source: 'x', load: async () => { throw new Error('file gone'); }}}), /load\(\) failed \(file gone\)/, 'a part whose content cannot be loaded'],
  [variant({}, {audio: {source: 'x'}}), /needs a source and a load\(\)/, 'a part with no loader'],
];
for (const [pack, re, why] of checks) { const r = await validatePack(pack); ok(!r.ok && has(r, re), `refuses ${why}`); }
ok(!(await validatePack(null)).ok && !(await validatePack({})).ok, 'refuses nothing or an empty object, without throwing');
ok(PACK_SCHEMA.required.join() === 'code,locale,dir,script,cefr,tts,stt,phonology,contentVersion,parts', 'the schema requires code, locale, direction, script, CEFR levels, speech settings, phonology, version and parts');

console.log('-- only active languages reach learners');
const shown = learnerLanguages();
ok(shown.length === 1 && shown[0].code === 'en' && Object.keys(shown[0]).join() === 'code,name,dir,script', 'learnerLanguages(): only English, with code, names, direction and script');
ok(learnerLanguages([...LANGUAGES, {code: 'de', name: {en: 'German', ar: 'الألمانية'}, dir: 'ltr', script: 'Latn', status: 'active', pack: null}]).every(l => l.code !== 'de'), 'an active entry without a pack is still not shown');
const index = await readFile(new URL('../server/index.js', import.meta.url), 'utf8');
ok(/languagePacks:learnerLanguages\(\)\.map\(l=>l\.code\)/.test(index), 'the public health answer lists learnerLanguages() (["en"], as before)');

const doc = await readFile(new URL('../docs/LANGUAGE_PACKS.md', import.meta.url), 'utf8');
ok(PARTS.every(p => doc.includes('`' + p + '`')) && /validatePack/.test(doc) && /learnerLanguages/.test(doc), 'docs/LANGUAGE_PACKS.md describes the parts, the validator and what learners see');

if (failures) { console.error(`\nlanguage registry tests FAILED (${failures}).`); process.exit(1); }
console.log('\nlanguage registry tests passed.');
