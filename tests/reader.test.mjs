// Graded reader (feature 6) and clickable-transcript listening (feature 18): content checks and wiring.
import {readFile} from 'node:fs/promises';
import {READER_TEXTS, READER_LEVELS, tokens, scoreAnswers} from '../client/src/readerTexts.js';

let failures = 0;
const ok = (c, m) => { if (c) console.log('  PASS:', m); else { console.error('  FAIL:', m); failures++; } };
const src = p => readFile(new URL('../' + p, import.meta.url), 'utf8');
const AR = /[\u0600-\u06FF]/;

console.log('-- content');
ok(READER_LEVELS.every(l => READER_TEXTS.filter(t => t.level === l).length >= 2), 'at least two texts per level (A1, A2, B1)');
ok(new Set(READER_TEXTS.map(t => t.id)).size === READER_TEXTS.length && READER_TEXTS.every(t => /^[a-z0-9-]+$/.test(t.id)), 'text ids are unique and safe');
for (const t of READER_TEXTS) {
  const used = new Set(t.sentences.flatMap(s => tokens(s, t.glossary).filter(x => x.key).map(x => x.key)));
  ok(Object.keys(t.glossary).every(k => used.has(k)), `${t.id}: every glossed word appears in the text`);
  ok(Object.values(t.glossary).every(g => g.en && !AR.test(g.en) && AR.test(g.ar)), `${t.id}: every meaning has English and Arabic`);
  ok(t.questions.length >= 2 && t.questions.every(q => q.options.length >= 2 && Number.isInteger(q.answer) && q.answer >= 0 && q.answer < q.options.length), `${t.id}: questions have a valid answer`);
  ok(t.sentences.every(s => tokens(s, t.glossary).map(x => x.text).join('') === s), `${t.id}: tokens rebuild each sentence exactly`);
}

console.log('-- tokens');
const tk = tokens('I get up early and take the bus.', {'get up': {}, take: {}, up: {}});
ok(tk.filter(x => x.key).map(x => x.key).join() === 'get up,take', 'the longest phrase wins, and words match whole');
ok(tokens('Undertake it.', {take: {}}).every(x => !x.key) && tokens('A take-away.', {take: {}}).every(x => !x.key) && tokens('', {a: {}}).length === 0, 'no match inside a longer or hyphenated word; empty sentence gives nothing');
ok(tokens('Price (x) [y]', {'(x)': {}}).map(x => x.text).join('') === 'Price (x) [y]', 'special characters in a glossary key never throw');
const t0 = READER_TEXTS[0];
ok(scoreAnswers(t0, {0: t0.questions[0].answer, 1: -1}) === 1 && scoreAnswers(t0, {}) === 0, 'answers are scored against the key');

console.log('-- wiring');
const reader = await src('client/src/Reader.jsx'), main = await src('client/src/main.jsx'), data = await src('client/src/data.js'), events = await src('server/events.js');
ok(/React\.lazy\(\(\)=>import\('\.\/Reader\.jsx'\)\)/.test(main) && /page==='reader'\?<React\.Suspense/.test(main) && /Reading:'reader'/.test(main), 'the reader page is lazy-loaded, routed, and recommended for a weak Reading skill');
ok(/\{id:'reader',title:'Graded reader'/.test(data) && /'reader'\]/.test(events), 'the practice studio lists it and page events accept it');
ok(/className=\{'reader-word'/.test(reader) && /aria-describedby="reader-word-hint"/.test(reader) && /className="reader-text" onKeyDown=\{e => \{ if \(e\.key === 'Escape'/.test(reader) && /aria-current=\{playing === i \? 'step'/.test(reader) && /role="dialog" aria-labelledby="reader-card-title"/.test(reader), 'keyboard and screen reader: words are buttons named by their visible text, Escape inside the reader closes the card, the playing sentence is marked');
ok(/utter\.current = u/.test(reader) && /const sayWord = w => \{ stopAll\(\);/.test(reader) && /mode === 'all' \? 'Stop'/.test(reader), 'the utterance is held, a word replay stops other speech, and Stop only shows for "listen to all"');
ok(/award\?\.\(\{id: 'reader'/.test(reader) && /words: saved/.test(reader), 'finishing records the activity, and saved words go to review');
ok(/!canSpeak\(\) && <span/.test(reader), 'a browser without speech gets a note, not an error');

if (failures) { console.error(`\nReader tests FAILED (${failures}).`); process.exit(1); }
console.log('\nReader tests passed.');
