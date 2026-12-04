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
ok(own && own.tier === 'A' && own.tierNote === 'intent, unconfirmed' && own.verified === 'unconfirmed' && own.note === 'owner confirmation pending' && own.files.includes('server/content/cefr-descriptors.js') && /written by us/.test(own.licence), 'server/sources.js registers the descriptors as written by us, owner confirmation pending (not confirmed by our own doc)');
let pending = ''; try { loadDescriptors(); } catch (e) { pending = e.message; }
ok(/owner confirmation pending/.test(pending), 'loadDescriptors() refuses to hand them out until the owner confirms the row (no use before that)');
const confirmedRow = {...own, verified: 'owner note', note: ''};
const idx = SOURCES.indexOf(own); SOURCES[idx] = confirmedRow;
let loaded = null; try { loaded = loadDescriptors(); } finally { SOURCES[idx] = own; }
ok(Array.isArray(loaded) && loaded.length === 48, 'once the row is confirmed, loadDescriptors() returns all 48');
// the gate: verified must be a real record (not blank, missing or 'unconfirmed') and the note must be empty
const gate = over => { SOURCES[idx] = {...own, ...over}; try { loadDescriptors(); return 'loaded'; } catch (e) { return e.message; } finally { SOURCES[idx] = own; } };
const {verified: _v, ...noVerified} = own;
const gateCases = [[{verified: '', note: ''}, 'blank verified'], [{verified: '   ', note: ''}, 'spaces only'], [{verified: 'unconfirmed', note: ''}, "'unconfirmed'"], [{verified: ' unconfirmed ', note: ''}, "'unconfirmed' with spaces"], [{verified: 'owner note', note: 'owner confirmation pending'}, 'a non-empty note'], [{verified: 'owner note', note: 'x'}, 'any other note'], [{verified: 42, note: ''}, 'a non-text verified']];
for (const [over, why] of gateCases) ok(/owner confirmation pending/.test(gate(over)), `the gate refuses ${why}`);
SOURCES[idx] = {...noVerified, note: ''}; let missing; try { loadDescriptors(); missing = 'loaded'; } catch (e) { missing = e.message; } finally { SOURCES[idx] = own; }
ok(/owner confirmation pending/.test(missing), 'the gate refuses a missing verified field');
ok(gate({verified: 'owner email 2026-12-05', note: ''}) === 'loaded' && gate({verified: 'owner note', note: '   '}) === 'loaded', 'it opens only for a real record with an empty note');
const cefrSrc = await readFile(new URL('../server/cefr.js', import.meta.url), 'utf8');
ok(/never the raw DESCRIPTORS list/.test(cefrSrc), 'server/cefr.js says readers must use loadDescriptors(), never the raw list');
ok(coe && coe.tier === 'C' && coe.verified === 'unconfirmed' && /unconfirmed/.test(coe.licence) && coe.status === 'not used', 'the Council of Europe text is listed as unconfirmed, tier C, not used');
const data = await readFile(new URL('../server/content/cefr-descriptors.js', import.meta.url), 'utf8');
ok(/WRITTEN BY US/.test(data) && /owner should confirm/.test(data) && /READERS MUST USE loadDescriptors\(\)/.test(data), 'the data file says it is written by us, the owner should confirm it, and readers must use loadDescriptors()');
ok(/written in our own wording; the owner should confirm/.test(coe.used) && /CEFR \(Council of Europe, 2001; Companion Volume 2020\)/.test(coe.source) && !/none of its text/i.test(coe.used), 'the Council of Europe row says "written in our own wording; the owner should confirm" and names the framework and years');
const srcDoc = await readFile(new URL('../docs/SOURCES.md', import.meta.url), 'utf8');
ok(srcDoc.includes('CEFR (Council of Europe, 2001; Companion Volume 2020)') && /online interaction, mediation and strategies come from the 2020 Companion Volume/.test(srcDoc) && /written in our own wording[^.]*; the owner should confirm/.test(srcDoc) && !/None of its text is used/.test(srcDoc), 'docs/SOURCES.md names the framework once, notes the 2020 skill areas, and softens the claim');
// the lines the Reviewer named were rewritten around the platform's own scenes
const REWRITTEN = {'cefr.listening.c2.1': /travel desk/, 'cefr.spoken-production.c2.1': /job interview/, 'cefr.spoken-production.c1.1': /colleague/, 'cefr.reading.c1.1': /new job/, 'cefr.reading.a2.1': /boarding pass/, 'cefr.spoken-interaction.c2.1': /colleague/, 'cefr.reading.a1.1': /lesson task/, 'cefr.writing.a2.1': /colleague/, 'cefr.writing.c1.1': /job interview/, 'cefr.writing.c2.1': /lesson notes/, 'cefr.mediation.a1.1': /travel desk/, 'cefr.mediation.a2.1': /colleague/};
ok(Object.entries(REWRITTEN).every(([id, re]) => re.test(DESCRIPTORS.find(d => d.id === id)?.en || '')), `the ${Object.keys(REWRITTEN).length} named lines are set in the platform's scenes (travel desk, job interview, colleague, lesson task)`);
const byId = id => DESCRIPTORS.find(d => d.id === id);
ok(/بسلاسة/.test(byId('cefr.spoken-interaction.c2.1').ar) && /أنني سأتأخر/.test(byId('cefr.writing.a2.1').ar) && byId('cefr.strategies.a1.1').ar.includes('«هل يمكنك أن تعيد؟»') && !DESCRIPTORS.some(d => /بطبيعية|كلمات الحشو|أثبت حضوري|«هل تكرر؟»/.test(d.ar)), 'the Arabic fixes: بسلاسة, أنني سأتأخر, «هل يمكنك أن تعيد؟»; the old wordings are gone');
// round 2 (judges, PR 80): the strategies lines and the six echo lines, reworded around scenes
const ROUND2 = {'cefr.strategies.c1.1': /job interview/, 'cefr.strategies.c2.1': /colleague/, 'cefr.strategies.b1.1': /lesson task/, 'cefr.strategies.b2.1': /in a call/, 'cefr.reading.c2.1': /lesson task/, 'cefr.spoken-interaction.b1.1': /hotel desk/, 'cefr.spoken-interaction.c2.1': /colleague/, 'cefr.listening.c1.1': /work meeting/};
ok(Object.entries(ROUND2).every(([id, re]) => re.test(byId(id)?.en || '')), `the ${Object.keys(ROUND2).length} lines named in round 2 are set in a scene`);
ok(!/casual chat/i.test(byId('cefr.spoken-interaction.b1.1').en) && /الفندق/.test(byId('cefr.spoken-interaction.b1.1').ar), 'spoken interaction B1 keeps the hotel scene and drops the casual chat');
// the official ideas the judges named do not come back (in any line)
const IDEAS = ['backtrack', 'reformulat', 'restructure', 'circumlocution', 'filler', 'gain time', 'equivalent term', 'scarcely noticeable', 'so smoothly', 'nobody notices', 'any conversation', 'enter unprepared', 'only implied', 'mean but do not say', 'with ease', 'comfortably'];
const ideaHits = IDEAS.filter(w => DESCRIPTORS.some(d => d.en.toLowerCase().includes(w)));
ok(ideaHits.length === 0, `none of the ${IDEAS.length} official ideas the judges named appears (${ideaHits.join(', ') || 'none'})`);
// each strategies line names its own situation and starts from a trigger ("When" / "If" / "At ... if")
const STRATEGY_SCENES = {A1: /\bdo not understand\b/, A2: /\bdo not know a word\b/, B1: /\bin a lesson task\b/, B2: /\bin a call\b/, C1: /^At a job interview\b/, C2: /\bfast talk with a colleague\b/};
const strat = DESCRIPTORS.filter(d => d.skill === 'strategies');
ok(strat.length === 6 && strat.every(d => STRATEGY_SCENES[d.level]?.test(d.en) && /^(When|If|At) /.test(d.en) && /\bI can\b/.test(d.en)), 'every strategies line names its own situation (per level) and starts from a trigger');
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
ok(descriptorsFor('reading', 'B1', DESCRIPTORS).length === 1 && descriptorsFor('reading', 'B1', DESCRIPTORS)[0].id === 'cefr.reading.b1.1', 'descriptorsFor(reading, B1)');
ok(SKILL_GROUPS.speaking.join() === 'spoken-interaction,spoken-production' && descriptorsFor('speaking', 'A2', DESCRIPTORS).map(d => d.skill).join() === 'spoken-interaction,spoken-production', 'the speaking group returns interaction and production');

console.log('-- not wired into a screen yet');
const clientFiles = (await readdir(new URL('../client/src/', import.meta.url), {recursive: true})).filter(f => /\.(jsx?|mjs)$/.test(f));
const users = []; for (const f of clientFiles) if (/cefr-descriptors|server\/cefr/.test(await readFile(new URL('../client/src/' + f.split('\\').join('/'), import.meta.url), 'utf8'))) users.push(f);
const index = await readFile(new URL('../server/index.js', import.meta.url), 'utf8');
ok(users.length === 0 && !/cefr\.js|cefr-descriptors/.test(index), `no client file and no route uses the descriptors yet (${users.join(', ') || 'none'})`);

const doc = await readFile(new URL('../docs/CEFR.md', import.meta.url), 'utf8');
ok(/written by us/i.test(doc) && /owner should confirm the wording before it is used/.test(doc) && /catches only those exact phrases/.test(doc) && /unconfirmed/.test(doc) && SKILLS.every(s => doc.includes('`' + s + '`')) && /validateDescriptors/.test(doc), 'docs/CEFR.md explains the source, the skills and the validator');

if (failures) { console.error(`\nCEFR tests FAILED (${failures}).`); process.exit(1); }
console.log('\nCEFR tests passed.');
