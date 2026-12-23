// K2 tests: Tatoeba importer, migration 028 up and down, the lookup, and the route (off by default).
import express from 'express';
import {readFile} from 'node:fs/promises';
import {createDb} from '../server/db/index.js';
import {parseLine, parseFile, insertRows} from '../scripts/import-tatoeba.mjs';
import {tokenize, cleanWord, wordForms, findSentences, sentencesRouter, sentencesEnabled, ATTRIBUTION} from '../server/sentences.js';

let failures = 0;
const ok = (c, m) => { if (c) console.log('  PASS:', m); else { console.error('  FAIL:', m); failures++; } };
const line = (en, ar, a = 'CC-BY 2.0 (France) Attribution: tatoeba.org #10 (alice) & #20 (bassam)') => [en, ar, a].join('\t');

console.log('-- parser');
const good = parseLine(line('The cat sat on the mat.', 'جلست القطة على السجادة.'));
ok(good.id === 10 && good.arId === 20 && good.enAuthor === 'alice' && good.arAuthor === 'bassam', 'ids and authors are read from the attribution');
ok(good.words.includes('cat') && good.words.includes('mat') && good.words.length === 5, 'words are the unique lower case words');
ok(parseLine('A cat sat here.\tقطة\t').skip === 'no_attribution', 'a row without attribution is skipped');
ok(parseLine(line('Hi.', 'مرحبا')).skip === 'english_length', 'a very short English sentence is skipped');
ok(parseLine(line('This is a nice long sentence.', 'not arabic')).skip === 'arabic_text', 'a row without Arabic letters is skipped');
ok(parseLine(line('Visit www.example.com for this thing now.', 'زر الموقع الآن')).skip === 'link_or_number', 'a row with a link is skipped');
ok(parseLine(line('Tom <b>said</b> hello to everyone.', 'قال توم مرحبا للجميع')).en === 'Tom b said /b hello to everyone.', 'angle brackets are removed');
const file = [line('The cat sat on the mat.', 'جلست القطة على السجادة.'), line('The cat sat on the mat.', 'جلست القطة على السجادة.'), line('My dog likes to run fast.', 'كلبي يحب الجري بسرعة.', 'CC-BY 2.0 (France) Attribution: tatoeba.org #11 (carol) & #21 (dina)'), 'broken line', ''].join('\n');
const parsed = parseFile(file);
ok(parsed.rows.length === 2 && parsed.skipped.duplicate === 1 && parsed.skipped.no_attribution === 1, 'a file gives unique rows and counts what it skipped');
ok(parseFile(file, 1).rows.length === 1, '--max stops early');

console.log('-- words');
ok(JSON.stringify(tokenize("Don't stop. DON'T go!")) === JSON.stringify(["don't", 'stop', 'go']), 'tokenize keeps apostrophes and removes repeats');
ok(cleanWord(' Cat ') === 'cat' && cleanWord('two words') === '' && cleanWord('a;b') === '' && cleanWord('') === '' && cleanWord(undefined) === '' && cleanWord('x'.repeat(41)) === '', 'cleanWord accepts one word only');
ok(wordForms('walk').includes('walked') && wordForms('walking').includes('walk') && wordForms('cats').includes('cat'), 'word forms cover simple endings');

console.log('-- database');
const db = await createDb({databaseUrl: '', dataDir: 'memory://'});
try {
  const tables = async () => (await db.query("SELECT table_name FROM information_schema.tables WHERE table_schema='public'")).rows.map(r => r.table_name);
  ok(db.applied.includes('028_sentences.sql') && (await tables()).includes('sentences') && (await tables()).includes('sentence_words'), 'migration 028 creates both tables');
  const more = ['Cats like warm places to sleep.', 'The cat is very old and tired today.', 'She is walking to school now.', 'I walked home after the long class.'];
  const rows = [...parsed.rows, ...more.map((en, i) => ({...parseLine(line(en, 'جملة عربية ' + 'ا'.repeat(i + 2), `CC-BY 2.0 (France) Attribution: tatoeba.org #${100 + i} (u${i}) & #${200 + i} (v${i})`))}))];
  ok(await insertRows(db, rows) === rows.length, 'all rows are inserted');
  ok(await insertRows(db, rows) === 0, 'importing again adds nothing');
  const cat = await findSentences(db, 'cat', 5);
  ok(cat.length === 3 && cat[0].en === 'The cat sat on the mat.', 'cat finds its sentences, shortest exact match first');
  ok(cat.every(s => s.license === 'CC BY 2.0 FR' && s.url.startsWith('https://tatoeba.org/sentences/show/') && s.by.includes('(English)') && s.by.includes('(Arabic)')), 'each sentence carries its licence, link and authors');
  ok((await findSentences(db, 'walk', 5)).length === 2, 'walk finds walking and walked');
  ok((await findSentences(db, 'zebra', 5)).length === 0 && (await findSentences(db, "x'; DROP TABLE sentences;--", 5)).length === 0, 'unknown words and odd input give nothing');
  ok((await findSentences(db, 'cat', 1)).length === 1 && (await findSentences(db, 'cat', 999)).length === 3, 'limit is respected and capped');

  console.log('-- route');
  const customer = {db: async () => db, requireUser: (req, res, next) => req.get('x-user') ? next() : res.status(401).json({error: 'sign in'})};
  const serve = async env => { const app = express(); app.use('/api', sentencesRouter(customer, {env})); const s = await new Promise(r => { const x = app.listen(0, '127.0.0.1', () => r(x)); }); return {s, url: `http://127.0.0.1:${s.address().port}/api/platform/sentences`}; };
  ok(!sentencesEnabled({}) && sentencesEnabled({SENTENCES: 'on'}) && !sentencesEnabled({SENTENCES: 'off'}), 'off unless SENTENCES=on');
  const off = await serve({});
  ok((await fetch(off.url + '?word=cat', {headers: {'x-user': '1'}})).status === 404, 'off: the route answers 404');
  off.s.close();
  const on = await serve({SENTENCES: 'on'});
  ok((await fetch(on.url + '?word=cat')).status === 401, 'on: a signed-out visitor gets 401');
  ok((await fetch(on.url + '?word=', {headers: {'x-user': '1'}})).status === 400 && (await fetch(on.url + '?word=a%20b', {headers: {'x-user': '1'}})).status === 400, 'on: a missing or bad word gets 400');
  const res = await fetch(on.url + '?word=Cat&limit=2', {headers: {'x-user': '1'}});
  const body = await res.json();
  ok(res.status === 200 && body.word === 'cat' && body.sentences.length === 2 && body.attribution === ATTRIBUTION, 'on: 200 with sentences and the attribution text');
  on.s.close();
  const broken = {db: async () => { throw new Error('secret db detail'); }, requireUser: (q, r, n) => n()};
  const app = express(); app.use('/api', sentencesRouter(broken, {env: {SENTENCES: 'on'}, log: () => {}}));
  const s2 = await new Promise(r => { const x = app.listen(0, '127.0.0.1', () => r(x)); });
  const er = await fetch(`http://127.0.0.1:${s2.address().port}/api/platform/sentences?word=cat`);
  ok(er.status === 503 && !(await er.text()).includes('secret'), 'a database error gives 503 without details');
  s2.close();

  console.log('-- down migration');
  const down = await readFile(new URL('../server/db/migrations-down/028_sentences.down.sql', import.meta.url), 'utf8');
  for (const stmt of down.replace(/--.*$/gm, '').split(';').map(s => s.trim()).filter(Boolean)) await db.query(stmt);
  ok(!(await tables()).includes('sentences') && !(await tables()).includes('sentence_words'), 'the down file removes both tables');
} finally { await db.close(); }

console.log(failures ? `\n${failures} FAILED` : '\nAll sentence tests passed.');
process.exit(failures ? 1 : 0);
