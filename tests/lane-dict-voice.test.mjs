// Tap-to-translate dictionary (client/src/dict/dictionary.js) and the natural voice choice (client/src/voice/naturalVoice.js).
// Run: node tests/lane-dict-voice.test.mjs
import {lookup, tapTokens, baseForms, dictionarySize} from '../client/src/dict/dictionary.js';
import {rankVoice, bestVoice} from '../client/src/voice/naturalVoice.js';
import {readFileSync} from 'node:fs';

let failures = 0;
const ok = (c, m) => { if (c) console.log('  PASS:', m); else { console.error('  FAIL:', m); failures++; } };

ok(dictionarySize() >= 216, 'the dictionary holds every course word and the reader glossaries');
ok(lookup('hello')?.ar === 'مرحبًا', 'a course word has its Arabic meaning');
ok(lookup('booked')?.en === 'book' && lookup('booking')?.en === 'book', 'past and -ing forms find the base word');
ok(lookup('Name.')?.en === 'name', 'case and punctuation are ignored');
ok(lookup('zzzz') === null, 'an unknown word gives nothing');
ok(baseForms('studies').includes('study'), '-ies goes back to -y');
const toks = tapTokens('I get up at seven.');
ok(toks.some(t => t.text === 'get up' && t.entry), 'a two-word phrase from a reader glossary is one tap');
ok(toks.map(t => t.text).join('') === 'I get up at seven.', 'tokens keep the sentence exactly');

const v = (name, lang = 'en-US', localService = true) => ({name, lang, localService});
const voices = [v('Microsoft David - English (United States)'), v('Microsoft Aria Online (Natural) - English (United States)', 'en-US', false), v('Arabic', 'ar-EG'), v('Google UK English Female', 'en-GB', false)];
ok(bestVoice('en-US', voices)?.name.includes('Aria Online (Natural)'), 'a natural online voice wins over a plain one');
ok(rankVoice(v('Arabic', 'ar-EG')) < 0, 'a non-English voice is never picked');
ok(bestVoice('en-US', []) === null, 'no voices, no choice');
ok(/TOUR_STEPS = \['home', 'course', 'library', 'situations', 'voice'\]/.test(readFileSync(new URL('../client/src/tour/Tour.jsx', import.meta.url), 'utf8')), 'the tour has the five main places in order');

if (failures) { console.error(`\n${failures} check(s) failed.`); process.exit(1); }
console.log('\nDictionary, voice and tour checks passed.');
