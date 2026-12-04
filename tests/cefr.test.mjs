// FEA-4: the CEFR can-do descriptors and their validator. Every skill and level is covered, ids are unique and stable,
// both languages are present, the source is our own wording registered in server/sources.js, nothing reads it yet.
import {readFile, readdir} from 'node:fs/promises';
import {DESCRIPTORS, SOURCE_OWN} from '../server/content/cefr-descriptors.js';
import {LEVELS, SKILLS, SKILL_GROUPS, descriptorsFor, loadDescriptors, validateDescriptors} from '../server/cefr.js';
import {SOURCES} from '../server/sources.js';

let failures = 0;
const ok = (c, m) => { if (c) console.log('  PASS:', m); else { console.error('  FAIL:', m); failures++; } };
const errs = list => validateDescriptors(list).errors;
const has = (list, re) => errs(list).some(e => re.test(e));
const good = DESCRIPTORS.map(d => ({...d}));

console.log('-- the data');
const r = validateDescriptors(DESCRIPTORS);
ok(r.ok, `the descriptors are valid (${r.errors.slice(0, 3).join('; ') || 'no errors'})`);
ok(LEVELS.join() === 'A1,A2,B1,B2,C1,C2', 'levels A1 to C2');
ok(SKILLS.join() === 'listening,reading,spoken-interaction,spoken-production,writing,online-interaction,mediation,strategies', 'the eight skill areas the matrix lists for FEA-4');
ok(DESCRIPTORS.length === SKILLS.length * LEVELS.length && SKILLS.every(s => LEVELS.every(l => DESCRIPTORS.filter(d => d.skill === s && d.level === l).length === 1)), `every skill and level has a descriptor (${DESCRIPTORS.length} = 8 x 6)`);
ok(new Set(DESCRIPTORS.map(d => d.id)).size === DESCRIPTORS.length && DESCRIPTORS.every(d => d.id === `cefr.${d.skill}.${d.level.toLowerCase()}.1`), 'ids are unique and stable (cefr.<skill>.<level>.1)');
ok(DESCRIPTORS.every(d => /[\u0600-\u06FF]/.test(d.ar) && /^[\x20-\x7E]+$/.test(d.en)), 'every descriptor has English text and Arabic text');
ok(DESCRIPTORS.every(d => Object.keys(d).join() === 'id,level,skill,en,ar,source' && d.source === SOURCE_OWN), 'each entry has id, level, skill, en, ar and source (usam-own)');
ok(new Set(DESCRIPTORS.map(d => d.en)).size === DESCRIPTORS.length && new Set(DESCRIPTORS.map(d => d.ar)).size === DESCRIPTORS.length, 'no two descriptors share a text');

console.log('-- source: own wording, registered');
const own = SOURCES.find(s => s.id === 'cefr-descriptors'), coe = SOURCES.find(s => s.id === 'coe-cefr-descriptors');
ok(own && own.tier === 'A' && own.verified === 'docs/CEFR.md' && own.files.includes('server/content/cefr-descriptors.js') && /own work/.test(own.licence), 'server/sources.js registers the descriptors as own work (tier A), confirmed by docs/CEFR.md');
ok(coe && coe.tier === 'C' && coe.verified === 'unconfirmed' && /unconfirmed/.test(coe.licence) && coe.status === 'not used', 'the Council of Europe text is listed as unconfirmed, tier C, not used');
const data = await readFile(new URL('../server/content/cefr-descriptors.js', import.meta.url), 'utf8');
ok(/OUR OWN WORDING/.test(data) && /not Council of Europe text/.test(data), 'the data file says it is our own wording and not Council of Europe text');
// a guard against the best-known Council of Europe self-assessment phrases slipping in
const COE_PHRASES = ['provided the other person is prepared to repeat', 'enter unprepared into conversation', 'without much obvious searching for expressions', 'appreciating distinctions of style', 'virtually all forms of the written language', 'specific, predictable information', 'so smoothly that other people are hardly aware', 'whether live or broadcast', 'rounding off with an appropriate conclusion', 'high frequency everyday or job-related language'];
const hit = COE_PHRASES.filter(p => DESCRIPTORS.some(d => d.en.toLowerCase().includes(p)));
ok(hit.length === 0, `none of ${COE_PHRASES.length} well-known Council of Europe phrases appears (${hit.join(', ') || 'none'})`);

console.log('-- the validator refuses');
const drop = (skill, level) => good.filter(d => !(d.skill === skill && d.level === level));
const one = (i, over) => good.map((d, k) => k === i ? {...d, ...over} : d);
const cases = [
  [[...good, {...good[0]}], /duplicate id/, 'a duplicate id'],
  [drop('mediation', 'C2'), /missing: mediation C2/, 'a missing skill and level'],
  [drop('reading', 'A1'), /missing: reading A1/, 'another missing cell'],
  [one(0, {level: 'D1'}), /unknown level "D1"/, 'an unknown level'],
  [one(0, {skill: 'singing'}), /unknown skill "singing"/, 'an unknown skill'],
  [one(0, {id: 'listening-a1'}), /id must look like/, 'a malformed id'],
  [one(0, {id: 'cefr.reading.a1.9'}), /does not match its skill and level/, 'an id that does not match its skill'],
  [one(0, {ar: ''}), /Arabic text missing/, 'missing Arabic'],
  [one(0, {ar: 'English only text here'}), /Arabic text missing or not Arabic/, 'Arabic text that is not Arabic'],
  [one(0, {en: undefined}), /English text missing/, 'missing English'],
  [one(0, {en: 'نص عربي في مكان الإنجليزية هنا'}), /not English/, 'English text that is Arabic'],
  [one(0, {source: 'coe'}), /is not a registry row whose licence allows/, 'a source not in the registry'],
  [[], /no descriptors/, 'an empty list'],
];
for (const [list, re, why] of cases) ok(has(list, re), `refuses ${why}`);
let threw = false; try { loadDescriptors(drop('writing', 'B1')); } catch (e) { threw = /not valid/.test(e.message); }
ok(threw, 'loadDescriptors() throws on a broken list, so it fails at start');

console.log('-- lookups');
ok(descriptorsFor('reading', 'B1').length === 1 && descriptorsFor('reading', 'B1')[0].id === 'cefr.reading.b1.1', 'descriptorsFor(reading, B1)');
ok(SKILL_GROUPS.speaking.join() === 'spoken-interaction,spoken-production' && descriptorsFor('speaking', 'A2').map(d => d.skill).join() === 'spoken-interaction,spoken-production', 'the speaking group returns interaction and production');

console.log('-- not wired into a screen yet');
const clientFiles = (await readdir(new URL('../client/src/', import.meta.url), {recursive: true})).filter(f => /\.(jsx?|mjs)$/.test(f));
const users = []; for (const f of clientFiles) if (/cefr-descriptors|server\/cefr/.test(await readFile(new URL('../client/src/' + f.split('\\').join('/'), import.meta.url), 'utf8'))) users.push(f);
const index = await readFile(new URL('../server/index.js', import.meta.url), 'utf8');
ok(users.length === 0 && !/cefr\.js|cefr-descriptors/.test(index), `no client file and no route uses the descriptors yet (${users.join(', ') || 'none'})`);

const doc = await readFile(new URL('../docs/CEFR.md', import.meta.url), 'utf8');
ok(/own wording/i.test(doc) && /unconfirmed/.test(doc) && SKILLS.every(s => doc.includes('`' + s + '`')) && /validateDescriptors/.test(doc), 'docs/CEFR.md explains the source, the skills and the validator');

if (failures) { console.error(`\nCEFR tests FAILED (${failures}).`); process.exit(1); }
console.log('\nCEFR tests passed.');
