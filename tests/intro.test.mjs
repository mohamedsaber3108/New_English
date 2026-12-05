// FE-10 landing intro: once per visit, landing only, never under reduced motion, timing matches the shared hero token.
import {readFile} from 'node:fs/promises';
import {INTRO_KEY, INTRO_MS, inertSiblings, markIntroSeen, prefersReducedMotion, shouldShowIntro, supportsInert, trapTab} from '../client/src/intro.js';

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

// ---- FE-10b: focus stays inside the intro while it shows ----
const node = (inert = false) => ({inert});
const parent = {children: []}, introEl = {parentElement: parent}, header = node(), main = node(), footer = node(), already = node(true);
parent.children.push(introEl, header, main, footer, already);
const undo = inertSiblings(introEl);
ok(header.inert && main.inert && footer.inert && !('inert' in introEl), 'inertSiblings: every sibling becomes inert, the intro itself does not');
undo(); undo();
ok(!header.inert && !main.inert && !footer.inert && already.inert, 'undo removes inert again (twice is safe) and leaves an already-inert sibling inert');
ok(typeof inertSiblings(null) === 'function' && typeof inertSiblings({}) === 'function', 'inertSiblings never throws without a parent');
ok(supportsInert({HTMLElement: class { get inert() { return false; } }}) === true && supportsInert({HTMLElement: class {}}) === false && supportsInert({}) === false, 'supportsInert reads HTMLElement.prototype.inert');
let focused = 0, prevented = 0;
const skip = {focus: () => { focused++; }}, key = (k, shift = false) => ({key: k, shiftKey: shift, preventDefault: () => { prevented++; }});
ok(trapTab(key('Tab'), skip) && trapTab(key('Tab', true), skip) && focused === 2 && prevented === 2, 'fallback loop: Tab and Shift+Tab are stopped and focus goes back to Skip');
ok(!trapTab(key('Enter'), skip) && !trapTab(key('Escape'), skip) && prevented === 2, 'fallback loop leaves other keys alone (Enter activates Skip, Esc ends the intro)');
ok(/supportsInert\(window\)\) restoreRef\.current = inertSiblings\(rootRef\.current\)/.test(jsx) && /restoreRef\.current\(\);\s*setShow\(false\)/.test(jsx), 'LandingIntro makes the page inert when supported and removes inert before focus moves to the page');
ok(/else trapTab\(e, skip\(\)\)/.test(jsx) && !/!useInert/.test(jsx), 'the Tab / Shift+Tab loop on Skip runs always, also with inert (Skip is then the only focusable element)');
ok(/document\.addEventListener\('focusin', onFocusIn\)/.test(jsx) && /addEventListener\('focusout', onFocusOut\)/.test(jsx) && /document\.removeEventListener\('focusin', onFocusIn\)/.test(jsx), 'focusin / focusout guards return focus to Skip while the intro shows, and are removed when it ends');
ok(/toHeading = a === skipRef\.current \|\| !a \|\| a === document\.body/.test(jsx), 'at the end, focus goes to the page h1 when it is on Skip or nowhere (body / null)');

if (failures) { console.error(`\nIntro tests FAILED (${failures}).`); process.exit(1); }
console.log('\nIntro tests passed.');
