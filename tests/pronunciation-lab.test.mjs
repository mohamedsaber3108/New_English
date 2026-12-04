// FEA-13: pronunciation lab v1 (client/src/pronunciationLab.js and PronunciationLab.jsx): one lesson, English and
// Arabic text, no score number, recording stays on the device, speech recognition only after a notice and a press,
// flag off by default. The browser behaviour is in tests/e2e/pronunciation-lab.e2e.mjs.
import {readFile} from 'node:fs/promises';
import {LESSON, TEXT, SLOW_RATE, NORMAL_RATE, compareWords, labEnabled} from '../client/src/pronunciationLab.js';

let failures = 0;
const ok = (c, m) => { if (c) console.log('  PASS:', m); else { console.error('  FAIL:', m); failures++; } };
const AR = /[\u0600-\u06FF]/;

const texts = [];
const walk = o => { if (o && typeof o === 'object' && 'en' in o && 'ar' in o) texts.push(o); else if (o && typeof o === 'object') Object.values(o).forEach(walk); };
walk(TEXT); walk(LESSON);

console.log('-- lesson and text');
ok(LESSON.targets.length >= 4 && LESSON.targets.every(t => t.id && t.text && !AR.test(t.text) && t.tip), `one lesson ("${LESSON.title.en}") with ${LESSON.targets.length} target sentences, each with a tip`);
ok(texts.length >= 30 && texts.every(t => t.en && !AR.test(t.en) && AR.test(t.ar)), `every learner-facing text has English and Arabic (${texts.length} texts)`);
ok(Object.isFrozen(TEXT) && Object.isFrozen(LESSON) && Object.isFrozen(LESSON.targets[0]) && Object.isFrozen(TEXT.steps), 'the text and the lesson are deep-frozen');
ok(SLOW_RATE === 0.6 && NORMAL_RATE > SLOW_RATE, 'slow playback at 0.6 of normal speed');

console.log('-- no score number');
const shown = [...texts.flatMap(t => [t.en, t.ar]), ...LESSON.targets.map(t => t.text)];
ok(shown.every(s => !/[0-9\u0660-\u0669\u06F0-\u06F9%]/.test(s)), 'no learner text holds a digit or a % sign');
ok(!shown.some(s => /\b(score|grade|percent|accuracy|points?)\b/i.test(s) && !/no score|not a mark/i.test(s)) && TEXT.intro.en.includes('gives no score') && TEXT.disclaimer.en.includes('not a mark'), 'the text says the lab gives no score, and never names one');
const c = compareWords('I think the train is late.', 'i think the tree is late');
ok(Object.keys(c).join() === 'heard,tryAgain' && c.heard.join() === 'i,think,the,is,late' && c.tryAgain.join() === 'train' && Object.values(c).every(Array.isArray) && c.heard.every(w => typeof w === 'string'), 'the comparison gives word lists only (heard, try again), never a number or a share');
ok(compareWords('Thank you for the help.', '').heard.length === 0 && compareWords('Three tickets, please.', 'three tickets please').tryAgain.length === 0, 'nothing heard, or everything heard, still gives lists');
const src = await readFile(new URL('../client/src/PronunciationLab.jsx', import.meta.url), 'utf8');
const jsx = src.slice(src.indexOf('return <section'));
ok(!/%|\bscore\b|\bgrade\b|percent|toFixed|Math\.round/i.test(jsx) && !/\{[^{}]*\.length\}/.test(jsx), 'the component renders no %, score, grade, rounded value or count');

console.log('-- privacy and speech recognition');
ok(!/\bfetch\(|XMLHttpRequest|sendBeacon|WebSocket|FormData|localStorage|indexedDB/.test(src), 'the recording never leaves the component: no network call, no storage');
const recogAt = src.indexOf('new Recognition()'), handler = src.indexOf('const tryRecognition = () =>');
ok(recogAt > handler && handler > 0 && /onClick=\{tryRecognition\}/.test(src) && (src.match(/new Recognition\(\)/g) || []).length === 1 && /TEXT\.recognitionNotice/.test(src), 'speech recognition starts only from the button, shown with the notice');
ok(TEXT.recognitionNotice.en.includes('Nothing is sent unless you press') && TEXT.recognitionNotice.ar.includes('لا يُرسل شيء إلا إذا ضغطت') && TEXT.privacy.en.includes('not uploaded'), 'the notice says what is sent and when; the privacy line says the recording is not uploaded');
ok(/getUserMedia/.test(src) && /setMic\('denied'\)/.test(src) && TEXT.micDenied.en.includes('You can still listen') && TEXT.micDenied.ar.includes('ما زال بإمكانك الاستماع'), 'a denied microphone falls back to listen and repeat, in English and Arabic');

console.log('-- flag and docs');
ok(labEnabled({}) === false && labEnabled({VITE_PRONUNCIATION_LAB: 'true'}) === true && labEnabled({VITE_PRONUNCIATION_LAB: '1'}) === false, 'VITE_PRONUNCIATION_LAB is off by default');
const doc = await readFile(new URL('../docs/PRONUNCIATION_LAB.md', import.meta.url), 'utf8');
ok(/VITE_PRONUNCIATION_LAB=true/.test(doc) && /no score number/i.test(doc) && doc.includes(TEXT.micDenied.ar) && doc.includes(TEXT.recognitionNotice.ar) && /main\.jsx/.test(doc), 'docs/PRONUNCIATION_LAB.md: the flag, no score number, the Arabic text, and the main.jsx line');
const main = await readFile(new URL('../client/src/main.jsx', import.meta.url), 'utf8');
ok(/page==='pronunciation'\?<>[^]*?<Pronunciation award=\{award\}\/>\{labEnabled\(import\.meta\.env\)&&<PronunciationLab\/>\}<\/>/.test(main), 'main.jsx: the old Pronunciation page stays, and the lab sits next to it only when the flag is on');

if (failures) { console.error(`\nPronunciation lab tests FAILED (${failures}).`); process.exit(1); }
console.log('\nPronunciation lab tests passed.');
process.exit(0);
