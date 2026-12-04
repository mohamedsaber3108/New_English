// Learner home: the small labels in the path card (.journey-step small, .next-step small, e.g. "UP NEXT · A2 ...")
// meet WCAG AA text contrast (4.5:1) on the card and the panel, in the dark and the light theme. Values are read
// from client/src/styles.css, so a later colour change is checked too. (axe in tests/e2e/a11y.e2e.mjs scans the dark theme.)
import {readFile} from 'node:fs/promises';

let failures = 0;
const ok = (c, m) => { if (c) console.log('  PASS:', m); else { console.error('  FAIL:', m); failures++; } };
const css = await readFile(new URL('../client/src/styles.css', import.meta.url), 'utf8');

const lum = hex => { const c = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(x => x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
const full = h => h.length === 4 ? '#' + [...h.slice(1)].map(c => c + c).join('') : h;
// Some styles.css colours point at design tokens (var(--usam-...)) in client/src/styles/tokens.css; those are resolved.
const tokens = await readFile(new URL('../client/src/styles/tokens.css', import.meta.url), 'utf8');
const block = (src, start) => src.slice(src.indexOf(start), src.indexOf('}', src.indexOf(start)));
const vars = b => Object.fromEntries([...b.matchAll(/--([\w-]+):\s*(#[0-9a-fA-F]{3,6}|var\(--[\w-]+\));/g)].map(m => [m[1], m[2]]));
const resolve = v => Object.fromEntries(Object.entries(v).map(([k, x]) => { while (x.startsWith('var(')) x = v[x.slice(6, -1)]; return [k, full(x)]; }));
const darkRaw = {...vars(block(tokens, ':root {')), ...vars(block(css, ':root{'))};
const dark = resolve(darkRaw), light = resolve({...darkRaw, ...vars(block(tokens, ':root[data-theme=light] {')), ...vars(block(css, '[data-theme=light]{'))});

ok(/\.journey-step small,\.next-step small\{color:var\(--teal-text\)/.test(css), 'the labels use --teal-text');
for (const [name, v] of [['dark', dark], ['light', light]]) {
  for (const bg of ['surface2', 'surface']) {
    const r = ratio(v['teal-text'], v[bg]);
    ok(r >= 4.5, `${name} theme: --teal-text ${v['teal-text']} on --${bg} ${v[bg]} is ${r.toFixed(2)}:1 (needs 4.5:1)`);
  }
}
ok(ratio('#22a687', '#11332e') < 4.5 && ratio('#0f846d', '#f0f6f2') < 4.5, 'the old colours (--teal on --surface2) were below 4.5:1 in both themes (4.47 and 4.22)');

if (failures) { console.error(`\nContrast tests FAILED (${failures}).`); process.exit(1); }
console.log('\nContrast tests passed.');
