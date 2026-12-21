// Pack 20 (D21): captions and keyboard-only use of the scene player.
import {readFile} from 'node:fs/promises';
import {readCaps, saveCaps, CAPS_KEY, DEFAULT_CAPS} from '../client/src/stage3/captions.js';
import {expandKeys} from './i18n-source.mjs';

let failures = 0;
const ok = (c, m) => { if (c) console.log('  PASS:', m); else { console.error('  FAIL:', m); failures++; } };
const src = async p => { const t = await readFile(new URL('../' + p, import.meta.url), 'utf8'); return /^client\/src\/.*\.jsx$/.test(p) ? expandKeys(t) : t; }; // screens: the texts put back in place of t('key')
const mem = (init = {}) => ({d: {...init}, getItem(k) { return Object.hasOwn(this.d, k) ? this.d[k] : null; }, setItem(k, v) { this.d[k] = String(v); }});
const store = (init = {}) => { const m = mem(init); const f = () => m; f.m = m; return f; };

console.log('-- the caption choice');
ok(JSON.stringify(readCaps(store())) === '{"on":true,"large":false}', 'captions are on, normal size, until the learner changes it');
const s = store();
ok(JSON.stringify(saveCaps({on: false, large: true}, s)) === '{"on":false,"large":true}' && JSON.stringify(readCaps(s)) === '{"on":false,"large":true}', 'a choice is saved and read back');
ok(JSON.stringify(readCaps(store({[CAPS_KEY]: '{not json'}))) === JSON.stringify(DEFAULT_CAPS), 'a broken stored value falls back to the defaults');
ok(JSON.stringify(readCaps(store({[CAPS_KEY]: '{"on":"no","large":"yes"}'}))) === '{"on":true,"large":false}', 'wrong types are ignored: only an exact off, or an exact large, counts');
ok(JSON.stringify(readCaps(store({[CAPS_KEY]: '[1,2]'}))) === '{"on":true,"large":false}' && JSON.stringify(readCaps(store({[CAPS_KEY]: 'null'}))) === '{"on":true,"large":false}', 'an array or null is ignored');
const throwing = () => { throw new Error('SecurityError: storage is blocked'); };
const refusing = {getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); }};
ok(JSON.stringify(readCaps(throwing)) === JSON.stringify(DEFAULT_CAPS) && JSON.stringify(saveCaps({on: false, large: false}, throwing)) === '{"on":false,"large":false}', 'a browser that throws just from looking up its storage never breaks the scene');
ok(JSON.stringify(readCaps(() => refusing)) === JSON.stringify(DEFAULT_CAPS) && JSON.stringify(saveCaps({on: false, large: true}, () => refusing)) === '{"on":false,"large":true}', 'a storage that refuses to read or write never breaks the scene');
ok(JSON.stringify(readCaps(() => null)) === JSON.stringify(DEFAULT_CAPS), 'no storage at all gives the defaults');
const here = globalThis.localStorage; delete globalThis.localStorage;
ok(JSON.stringify(readCaps()) === JSON.stringify(DEFAULT_CAPS) && JSON.stringify(saveCaps({on: false, large: false})) === '{"on":false,"large":false}', 'the default lookup (the device storage) is safe when there is none');
if (here) globalThis.localStorage = here;
ok(Object.isFrozen(DEFAULT_CAPS) && readCaps(store()) !== DEFAULT_CAPS, 'the shared default cannot be changed by a caller');

console.log('-- the scene player (source)');
const p = await src('client/src/stage3/Situations.jsx'), css = await src('client/src/stage3/stage3.css');
ok(/role="log" aria-label="Conversation" aria-live="polite" tabIndex=\{0\}/.test(p), 'the conversation is a log that can be reached and scrolled with the keyboard');
ok(/You said: /.test(p) && /says: /.test(p) && /<span className="s3-typing" aria-hidden="true">/.test(p), 'each line says who spoke, and the typing dots stay out of the live log');
ok(/document\.addEventListener\('keydown', k\)/.test(p) && /document\.removeEventListener\('keydown', k\)/.test(p) && /if \(e\.key === 'Escape'\) quiet\(\)/.test(p) && /const quiet = \(\) => \{ stopRec\.current\?\.\(\); globalThis\.speechSynthesis\?\.cancel\(\); \}/.test(p), 'Esc stops the voice and the microphone');
ok(/inputRef\.current\?\.focus\(\{preventScroll: true\}\)/.test(p) && /summaryRef\.current\?\.focus/.test(p) && /<h3 ref=\{headingRef\} tabIndex=\{-1\}>/.test(p), 'focus goes to the reply box after each answer and to the result at the end');
ok(/<button type="button" key=\{x\} className="s3-chip ghost-chip"/.test(p) && !/<span key=\{x\} className="s3-chip ghost-chip"/.test(p), 'the reply ideas are buttons, not plain text');
ok(/role="progressbar" aria-label="Goals reached" aria-valuemin=\{0\} aria-valuemax=\{s\.goals\.length\} aria-valuenow=\{goalsDone\.size\}/.test(p) && /Done: /.test(p) && /To do: /.test(p), 'goals have a progress bar and say done or to do in words, not only by colour');
ok(/aria-label="Captions" aria-pressed=\{caps\.on\}/.test(p) && /aria-label="Voice" aria-pressed=\{!muted\}/.test(p) && /Captions <span aria-hidden="true">/.test(p) && /Icons\.Volume2 size=\{16\}\/>\} Voice<\/button>/.test(p) && /aria-label="Speak your reply"/.test(p) && /aria-label="Send reply"/.test(p) && /aria-pressed=\{caps\.on\}/.test(p) && /aria-pressed=\{caps\.large\}/.test(p) && /aria-pressed=\{level === l\}/.test(p) && /aria-pressed=\{cat === c\}/.test(p) && /aria-pressed=\{listening\}/.test(p), 'every toggle says whether it is on');
ok(/data-testid="scene-caption" aria-hidden="true"/.test(p), 'the caption is for the eyes only (the log already speaks to screen readers, so nothing is read twice)');
ok(/\.scene-caption\.large\{font-size:1\.6rem/.test(css) && /\.chat-log:focus-visible\{outline:3px solid var\(--gold\)/.test(css), 'large captions and a visible focus ring on the log');

if (failures) { console.error(`\nPack 20 tests FAILED (${failures}).`); process.exit(1); }
console.log('\nPack 20 tests passed.');
process.exit(0);
