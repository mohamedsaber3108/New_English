// Pack 12 (C11): shadowing with a pitch overlay. Pure tests for the in-browser pitch tracker and the two contours;
// no microphone or audio leaves the browser, so no server is involved.
import {readFile} from 'node:fs/promises';
import {detectPitch, downsample, pitchContour, modelContour, compareContours, pitchFeedback, resample, capturePitch} from '../client/src/stage3/pitch.js';

let failures = 0;
const ok = (c, m) => { if (c) console.log('  PASS:', m); else { console.error('  FAIL:', m); failures++; } };
const close = (a, b, eps = 1e-6) => Math.abs(a - b) <= eps;
const tone = (hz, n = 1024, sr = 11025, amp = 0.4) => Float32Array.from({length: n}, (_, i) => amp * Math.sin(2 * Math.PI * hz * i / sr));

console.log('-- pitch detection');
const d = downsample(Float32Array.from({length: 8}, (_, i) => i + 1), 4);
ok(Array.from(d).join() === '2.5,6.5', 'downsampling averages blocks (not just dropping samples)');
for (const hz of [110, 150, 220, 330, 440]) {
  const got = detectPitch(tone(hz), 11025);
  ok(got !== null && Math.abs(got - hz) < 1, `${hz} Hz is detected as ${got?.toFixed(2)} Hz`);
}
ok(detectPitch(new Float32Array(1024), 11025) === null && detectPitch(tone(220, 1024, 11025, 0.001), 11025) === null, 'silence and a very quiet frame have no pitch');
ok(detectPitch(new Float32Array(1024).fill(0.5), 11025) === null, 'a constant DC signal is not mistaken for a high pitch');
let walk = 0, lowSeed = 99; const low = Float32Array.from({length: 1024}, () => { lowSeed = (lowSeed * 1103515245 + 12345) & 0x7fffffff; walk = walk * 0.98 + ((lowSeed / 0x7fffffff) * 0.04 - 0.02); return walk; });
const lowHz = detectPitch(low, 11025);
ok(lowHz === null || lowHz < 480, 'a low, noisy signal does not create a spurious 500 Hz pitch');
let seed = 12345; const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff * 2 - 1; };
const noise = Float32Array.from({length: 1024}, () => rnd() * 0.5);
ok(detectPitch(noise, 11025) === null, 'a non-voiced signal is not called a pitch');
ok(detectPitch(tone(220), 0) === null && detectPitch([], 11025) === null, 'bad input is handled');

console.log('-- contours and model melody');
const flat = pitchContour([{hz: 200}, {hz: 200}, {hz: 200}, {hz: 200}, {hz: 200}]);
ok(flat && flat.length === 64 && flat.every(v => v === 0), 'a steady voice is a flat line around its own middle note');
ok(pitchContour([{hz: 200}, {hz: 210}]) === null, 'fewer than four voiced frames is not enough for a line');
const rise = pitchContour(Array.from({length: 20}, (_, i) => ({hz: 180 * Math.pow(2, i / 24)})));
ok(rise[0] < rise.at(-1) && rise[0] < 0 && rise.at(-1) > 0, 'a rising voice is shown rising in semitones');
ok(resample([1, 3], 5).join() === '1,1.5,2,2.5,3' && resample([], 4).length === 0, 'contours can be resampled to the chart width');
const statement = modelContour('I would like a glass of water.');
const question = modelContour('Could you help me?');
const whQuestion = modelContour('What time does the shop open?');
const comma = modelContour('First, we listen,');
ok(statement.at(-1) < statement[0] && statement.at(-1) < -1, 'a statement falls at the end');
ok(question.at(-1) > question[0] && question.at(-1) > 2, 'a yes/no question rises at the end');
ok(whQuestion.at(-1) < whQuestion[0] && whQuestion.at(-1) < -1, 'a wh-question falls at the end instead of teaching a rise');
ok(comma.at(-1) > comma[0], 'a sentence ending in a comma rises a little');
const same = compareContours(question, question);
const inverted = compareContours(question, question.map(v => -v));
const realistic = compareContours(question, question.map((v, i) => v + 0.2 * Math.sin(i / 3)));
ok(same.match === 100 && same.direction === 100 && inverted.match < 50, `the same contour scores 100; an inverted melody scores low (${inverted.match})`);
ok(realistic.direction > 0 && realistic.match >= 70, `a realistic learner contour gets a real direction score (${realistic.direction}%) and a fair match (${realistic.match})`);
const withPause = pitchContour([{at: 0, hz: 200}, {at: 33, hz: 200}, {at: 66, hz: 200}, {at: 99, hz: 200}, {at: 500, hz: 200}, {at: 533, hz: 200}, {at: 566, hz: 200}, {at: 599, hz: 200}]);
ok(withPause && withPause.length === 64 && withPause[0] === 0 && withPause.at(-1) === 0, 'pauses keep their place in the time-aligned contour');
const trimmed = pitchContour([{at: 0, hz: null}, {at: 33, hz: null}, {at: 100, hz: 180}, {at: 200, hz: 190}, {at: 300, hz: 200}, {at: 400, hz: 210}, {at: 500, hz: null}]);
ok(trimmed && trimmed[0] < 0 && trimmed.at(-1) > 0, 'silence before and after speaking is trimmed instead of flattening the line');
ok(compareContours(question, [1, 2]) === null && compareContours(question, [1, 2, 3]) === null, 'mismatched or short contours are refused');
ok(pitchFeedback(null).includes('could not hear') && pitchFeedback({match: 80}).includes('closely') && pitchFeedback({match: 30}).includes('Copy') && pitchFeedback({match: 30}).includes('wh-question'), 'feedback matches the result, including silence and wh-questions');

console.log('-- privacy and wiring');
const src = await readFile(new URL('../client/src/stage3/pitch.js', import.meta.url), 'utf8');
const voice = await readFile(new URL('../client/src/stage3/VoiceStudio.jsx', import.meta.url), 'utf8');
const overlay = await readFile(new URL('../client/src/stage3/PitchOverlay.jsx', import.meta.url), 'utf8');
ok(!/fetch\(|XMLHttpRequest|sendBeacon|MediaRecorder/.test(src), 'the pitch module never uploads audio or opens a network request');
ok(/capturePitch\(\)/.test(voice) && /mode === 'shadow'/.test(voice) && /<PitchOverlay/.test(voice), 'Voice Studio captures pitch only in shadowing mode and renders the overlay');
ok(/pitchStop\.current\?\.stop\(\)/.test(voice) && /starting\.current/.test(voice) && /mounted\.current/.test(voice) && /cap\?\.stop\(\)/.test(voice) && /finishPitch\(session\)/.test(voice), 'the pitch stream is stopped on cleanup, a failed start, a late start and a stale session');
ok(/aria-label=\{learner/.test(overlay) && /pitch-model/.test(overlay) && /pitch-learner/.test(overlay) && /role=\"status\"/.test(overlay) && /Pitch range/.test(overlay), 'the overlay is an accessible SVG with model and learner lines and a live result');
ok((await capturePitch()) === null, 'outside a browser there is no microphone to capture');

if (failures) { console.error(`\nPack 12 tests FAILED (${failures}).`); process.exit(1); }
console.log('\nPack 12 tests passed.');
process.exit(0);