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
ok(!/\bindex\s*\+/.test(jsx) && /\bindex\s*\+/.test('{index + 1}'), 'the JSX never shows a position built from index (no "index +" anywhere in it)');
ok(!/%|\bscore\b|\bgrade\b|percent|toFixed|Math\.round/i.test(jsx) && !/\{[^{}]*\.length\s*\}/.test(jsx) && !/>\s*\{\s*[\w.]+\s*[-+*/]\s*\d+\s*\}/.test(jsx) && !/>\s*\{\s*(index|i|n|count|step)\s*\}/.test(jsx) && />\s*\{\s*index\s*\+\s*1\s*\}/.test('<b>{index + 1}</b>'), 'the component renders no %, score, grade, rounded value, count, or a shown position such as {index + 1}');
ok(compareWords('Three tickets, please.', '3 tickets please').tryAgain.length === 0 && compareWords('I think the train is late.', 'I think the 2 trains').tryAgain.includes('train'), 'spoken numbers: "3" counts as "three"; other words still compare');

console.log('-- privacy and speech recognition');
ok(!/\bfetch\(|XMLHttpRequest|sendBeacon|WebSocket|FormData|localStorage|indexedDB/.test(src), 'the recording never leaves the component: no network call, no storage');
const recogAt = src.indexOf('new Recognition()'), handler = src.indexOf('const tryRecognition = () =>');
ok(recogAt > handler && handler > 0 && /onClick=\{tryRecognition\}/.test(src) && (src.match(/new Recognition\(\)/g) || []).length === 1 && /TEXT\.recognitionNotice/.test(src), 'speech recognition starts only from the button, shown with the notice');
ok(TEXT.recognitionNotice.en.includes('Nothing is sent unless you press') && TEXT.recognitionNotice.ar.includes('لا يُرسل شيء إلا إذا ضغطت') && TEXT.privacy.en.includes('not uploaded'), 'the notice says what is sent and when; the privacy line says the recording is not uploaded');
ok(/getUserMedia/.test(src) && /e\?\.name === 'NotAllowedError' \? 'denied' : 'busy'/.test(src) && TEXT.micDenied.en.includes('Allow it in your browser settings and try again, or') && TEXT.micDenied.ar === 'تم منع الميكروفون لهذا الموقع، لذلك لا يمكن التسجيل. يمكنك السماح به من إعدادات المتصفح ثم المحاولة مرة أخرى، أو الاستمرار بالاستماع بالسرعة العادية أو البطيئة وترديد الجملة بصوت عالٍ.' && TEXT.micBusy.en.startsWith('No microphone was found, or it is busy') && /[\u0600-\u06FF]/.test(TEXT.micBusy.ar), 'microphone: "denied" only for NotAllowedError (with how to allow it), "no microphone or busy" for other errors, in English and Arabic');
ok(/disabled=\{!canRecord\} className="pron-lab-record"/.test(src) && (src.match(/className="pron-lab-record"/g) || []).length === 1 && !/pron-lab-stop/.test(src), 'one Record/Stop toggle button, enabled after a refusal so the learner can retry');
ok(TEXT.recognitionNotice.en.includes('In Chrome this sends your voice to Google’s speech service; other browsers may use their maker’s service.') && TEXT.recognitionNotice.ar.includes('في Chrome يرسل ذلك صوتك إلى خدمة الكلام لدى Google، وقد تستخدم المتصفحات الأخرى خدمة شركتها.') && /const UNAVAILABLE_ERRORS = \['not-allowed', 'service-not-allowed', 'network', 'audio-capture', 'aborted', 'language-not-supported'\];/.test(src) && /UNAVAILABLE_ERRORS\.includes\(e\?\.error\) \? \{unavailable: true\}/.test(src) && /aria-disabled=\{recog\?\.listening \? 'true' : 'false'\}/.test(src) && /if \(recog\?\.listening\) return;/.test(src) && !/disabled=\{!!recog/.test(src), 'recognition: the notice names Google for Chrome; not-allowed, network, aborted and language-not-supported show "not available"; while listening the button is aria-disabled (keeps focus) and does nothing');
ok(/const stopRecognition = \(\) => \{ const r = recogniser\.current; recogniser\.current = null; try \{ r\?\.abort\(\); \} catch \{\} \};/.test(src) && /useEffect\(\(\) => \{ stopRecognition\(\);[^]*?\}, \[index\]\);/.test(src) && /useEffect\(\(\) => \(\) => \{[^}]*stopRecognition\(\);/.test(src) && /const mine = \(\) => recogniser\.current === r;/.test(src), 'a running recognition is aborted when the sentence changes and on unmount, and a stopped one says nothing more');
ok(/<div role="status" className="pron-lab-listening">/.test(src) && !/aria-pressed/.test(src), 'the "Listening" line is a status; the Record/Stop toggle has no aria-pressed (its label changes)');
ok(LESSON.targets.find(t => t.id === 'think').tip.ar.includes('«ث»') && LESSON.targets.find(t => t.id === 'weather').tip.ar.includes('«ذ»') && /discard\.current = true; stop\(\)/.test(src), 'Arabic tips compare think to ث and the to ذ; "Next sentence" stops a running recording');

console.log('-- flag and docs');
ok(labEnabled({}) === false && labEnabled({VITE_PRONUNCIATION_LAB: 'true'}) === true && labEnabled({VITE_PRONUNCIATION_LAB: '1'}) === false, 'VITE_PRONUNCIATION_LAB is off by default');
const doc = await readFile(new URL('../docs/PRONUNCIATION_LAB.md', import.meta.url), 'utf8');
ok(/VITE_PRONUNCIATION_LAB=true/.test(doc) && /no score number/i.test(doc) && doc.includes(TEXT.micDenied.ar) && doc.includes(TEXT.recognitionNotice.ar) && /main\.jsx/.test(doc), 'docs/PRONUNCIATION_LAB.md: the flag, no score number, the Arabic text, and the main.jsx line');
const main = await readFile(new URL('../client/src/main.jsx', import.meta.url), 'utf8');
ok(/const PronunciationLab=import\.meta\.env\.VITE_PRONUNCIATION_LAB==='true'\?React\.lazy\(\(\)=>import\('\.\/PronunciationLab\.jsx'\)\):null;/.test(main) && /page==='pronunciation'\?<>[^]*?<Pronunciation award=\{award\}\/>\{PronunciationLab&&<React\.Suspense fallback=\{null\}><PronunciationLab\/><\/React\.Suspense>\}<\/>/.test(main) && !/import PronunciationLab from/.test(main), 'main.jsx: the lab is a lazy import gated on the build-time string, next to the old page, inside Suspense');

console.log('-- the build ships the lab only with the flag');
{
  const {build} = await import('vite');
  const {default: react} = await import('@vitejs/plugin-react');
  const {mkdtemp, rm, readdir} = await import('node:fs/promises');
  const {tmpdir} = await import('node:os');
  const {join} = await import('node:path');
  const {fileURLToPath} = await import('node:url');
  const root = fileURLToPath(new URL('../client', import.meta.url));
  const scan = async dir => { const hits = []; const walk = async d => { for (const e of await readdir(d, {withFileTypes: true})) { const p = join(d, e.name); if (e.isDirectory()) await walk(p); else if (/\.(js|css|html)$/.test(e.name)) { const t = await readFile(p, 'utf8'); if (t.includes('pron-lab') || t.includes('مختبر النطق') || t.includes('\\u0645\\u062e\\u062a\\u0628\\u0631')) hits.push(e.name); } } }; await walk(dir); return hits; };
  const buildTo = async flag => {
    const out = await mkdtemp(join(tmpdir(), 'usam-lab-build-'));
    const saved = process.env.VITE_PRONUNCIATION_LAB;
    if (flag) process.env.VITE_PRONUNCIATION_LAB = 'true'; else delete process.env.VITE_PRONUNCIATION_LAB;
    try { await build({configFile: false, root, plugins: [react()], logLevel: 'silent', build: {outDir: out, emptyOutDir: true}}); return {out, hits: await scan(out)}; }
    finally { if (saved === undefined) delete process.env.VITE_PRONUNCIATION_LAB; else process.env.VITE_PRONUNCIATION_LAB = saved; }
  };
  const off = await buildTo(false), on = await buildTo(true);
  try {
    ok(off.hits.length === 0, `a build without the flag has no file holding "pron-lab" or «مختبر النطق» (${off.hits.join(', ') || 'none'})`);
    ok(on.hits.length > 0, `a build with the flag has them (${on.hits.join(', ')})`);
  } finally { for (const b of [off, on]) await rm(b.out, {recursive: true, force: true}); }
}

if (failures) { console.error(`\nPronunciation lab tests FAILED (${failures}).`); process.exit(1); }
console.log('\nPronunciation lab tests passed.');
process.exit(0);
