// FE-10 landing intro: once per visit, landing only, never under reduced motion, timing matches the shared hero token.
import {readFile} from 'node:fs/promises';
import {INTRO_KEY, INTRO_MS, markIntroSeen, prefersReducedMotion, shouldShowIntro} from '../client/src/intro.js';

let failures = 0;
const ok = (c, m) => { if (c) console.log('  PASS:', m); else { console.error('  FAIL:', m); failures++; } };
const memory = () => { const m = new Map(); return {getItem: k => m.has(k) ? m.get(k) : null, setItem: (k, v) => m.set(k, String(v))}; };

const s = memory();
ok(shouldShowIntro({page: 'landing', storage: s, reducedMotion: false}) === true, 'first landing visit: the intro shows');
markIntroSeen(s);
ok(s.getItem(INTRO_KEY) === 'seen', 'showing it records the visit in sessionStorage');
ok(shouldShowIntro({page: 'landing', storage: s, reducedMotion: false}) === false, 'second time in the same visit: no intro');
ok(shouldShowIntro({page: 'landing', storage: memory(), reducedMotion: true}) === false, 'reduced motion: never shows, even on a first visit');
ok(['pricing', 'account', 'coach', 'admin', undefined].every(page => shouldShowIntro({page, storage: memory(), reducedMotion: false}) === false), 'only on the landing page');
const blocked = {getItem() { throw Error('SecurityError'); }, setItem() { throw Error('SecurityError'); }};
ok(shouldShowIntro({page: 'landing', storage: blocked, reducedMotion: false}) === false, 'storage blocked: no intro (it could not be limited to once)');
let threw = false; try { markIntroSeen(blocked); markIntroSeen(null); } catch { threw = true; }
ok(!threw, 'marking as seen never throws');
ok(prefersReducedMotion({matchMedia: q => ({matches: q === '(prefers-reduced-motion: reduce)'})}) === true && prefersReducedMotion({matchMedia: () => ({matches: false})}) === false && prefersReducedMotion({}) === false, 'reduced-motion detection follows matchMedia (no matchMedia -> false)');
const tokens = await readFile(new URL('../client/src/styles/motion-tokens.css', import.meta.url), 'utf8');
ok(new RegExp(`--usam-motion-duration-hero:\\s*${INTRO_MS}ms`).test(tokens), `INTRO_MS (${INTRO_MS}) equals the kit hero token`);
const css = await readFile(new URL('../client/src/intro.css', import.meta.url), 'utf8');
ok(/var\(--usam-motion-duration-hero\)/.test(css) && /@media \(prefers-reduced-motion: reduce\)\{\.m-intro\{display:none\}\}/.test(css), 'intro.css times from the hero token and hides under reduced motion');
const jsx = await readFile(new URL('../client/src/LandingIntro.jsx', import.meta.url), 'utf8');
ok(/aria-hidden="true"/.test(jsx) && /lang="ar" dir="rtl"/.test(jsx) && /lang="en" dir="ltr"/.test(jsx), 'bubbles are decorative (aria-hidden) and carry their own language and direction');

if (failures) { console.error(`\nIntro tests FAILED (${failures}).`); process.exit(1); }
console.log('\nIntro tests passed.');
