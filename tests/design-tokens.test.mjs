// SHC-1 design tokens (client/src/styles/tokens.css). Two things are checked:
//  1. every colour role and every type-scale step is defined (the roles in BOTH themes, with the pinned values);
//  2. no screen changes value: every CSS rule of styles.css and admin.css, resolved for the dark and for the light theme
//     (var() replaced by the value it gives in that theme), is identical to the same rule in the copy saved before the
//     tokens were added (tests/fixtures/*-before-tokens.css). A rule scoped to one theme is compared in that theme only.
//     The checker is itself tested on a deliberately wrong change.
import {readFile} from 'node:fs/promises';

let failures = 0;
const ok = (c, m) => { if (c) console.log('  PASS:', m); else { console.error('  FAIL:', m); failures++; } };
const read = async p => readFile(new URL(p, import.meta.url), 'utf8');

// ---- a small CSS reader: leaf rules with their at-rule context, in file order
function parseCss(text) {
  const src = text.replace(/\/\*[\s\S]*?\*\//g, '');
  const rules = [], stack = [];
  let buf = '';
  for (const ch of src) {
    if (ch === '{') {
      const prelude = buf.replace(/@import[^;]*;/g, '').trim();
      if (stack.length) stack.at(-1).leaf = false;
      stack.push({prelude, leaf: true}); buf = '';
    } else if (ch === '}') {
      const top = stack.pop();
      if (top && top.leaf) rules.push({ctx: stack.map(s => s.prelude).join(' | '), sel: top.prelude, body: buf});
      buf = '';
    } else buf += ch;
  }
  return rules;
}
const splitSel = sel => { const out = []; let d = 0, cur = ''; for (const ch of sel) { if (ch === '(' || ch === '[') d++; if (ch === ')' || ch === ']') d--; if (ch === ',' && d === 0) { out.push(cur); cur = ''; } else cur += ch; } out.push(cur); return out; };
const LIGHT = /^\s*:root\[data-theme=light\]/, DARK = /^\s*:root:not\(\[data-theme=light\]\)/;
// The plain :root rule is the dark default, so it is compared in the dark theme only. Its LIGHT values are not compared rule
// by rule: the light override rule (:root[data-theme=light]) replaces every value the dark rule sets, and those light values
// are covered by the "legacy variables ... same value in both themes" check below, which resolves each legacy variable
// (--surface, --text, --muted, --mint ...) in the light theme before and after and fails on any difference.
const themesOf = sel => { if (sel.trim() === ':root') return ['dark']; const s = splitSel(sel); return s.every(x => LIGHT.test(x)) ? ['light'] : s.every(x => DARK.test(x)) ? ['dark'] : ['dark', 'light']; };
// custom properties from the :root rules (dark) and the light override
function varsOf(cssTexts) {
  const dark = {}, light = {};
  for (const r of cssTexts.flatMap(parseCss)) {
    const target = r.sel.trim() === ':root' ? dark : r.sel.trim() === ':root[data-theme=light]' ? light : null;
    if (!target) continue;
    for (const m of r.body.matchAll(/(--[\w-]+)\s*:\s*([^;]+)/g)) target[m[1]] = m[2].trim();
  }
  return {dark, light: {...dark, ...light}};
}
const VAR = /var\(\s*(--[\w-]+)\s*(?:,[^)]*)?\)/g;
function resolve(text, vars) { let t = text; for (let i = 0; i < 12; i++) { const n = t.replace(VAR, (m, name) => vars[name] ?? m); if (n === t) break; t = n; } return t.replace(/\s+/g, ' ').trim().toLowerCase(); }
// differences between a "before" and an "after" stylesheet, theme by theme
// `intended`: changes that are meant on purpose, as {theme: [[pattern, replacement]]}, applied to the "before" text of that theme
function compare(before, after, vBefore, vAfter, intended = {}) {
  const a = parseCss(before), b = parseCss(after), diffs = [];
  const want = (theme, text) => (intended[theme] || []).reduce((t, [re, to]) => t.replace(re, to), text);
  if (a.length !== b.length) return [`rule count ${a.length} -> ${b.length}`];
  a.forEach((r, i) => {
    const q = b[i];
    if (r.sel.trim() !== q.sel.trim() || r.ctx !== q.ctx) { diffs.push(`rule ${i}: selector changed (${r.sel.trim().slice(0, 50)})`); return; }
    for (const theme of themesOf(r.sel)) if (resolve(want(theme, r.body), vBefore[theme]) !== resolve(q.body, vAfter[theme])) diffs.push(`rule ${i} (${theme}): ${r.sel.trim().slice(0, 60)}`);
  });
  return diffs;
}

console.log('-- roles and type scale are defined');
const tokens = await read('../client/src/styles/tokens.css'), tRules = parseCss(tokens);
const block = sel => tRules.find(r => r.sel.trim() === sel)?.body || '';
const get = (body, name) => body.match(new RegExp(`--${name}:\\s*([^;]+);`))?.[1].trim();
const ROLES = ['surface', 'text', 'muted', 'accent', 'danger', 'success', 'warning', 'focus'];
const GOLD_DARK = {surface: '#0d2925', text: '#eef6f2', muted: '#9cb9b0', accent: '#8fd6c2', danger: '#efa899', success: '#22a687', warning: '#e2b953', focus: '#8de5b9'};
const GOLD_LIGHT = {surface: '#fff', text: '#0a2c27', muted: '#59756c', accent: '#087c65', danger: '#b55746', success: '#0f846d', warning: '#b88727', focus: '#087c65'}; // focus in light is the one intended change: darker, for contrast (checked below)
const dark = block(':root'), light = block(':root[data-theme=light]');
ok(ROLES.every(r => /^#[0-9a-f]{3,6}$/i.test(get(dark, 'usam-color-' + r) || '')), 'all 8 roles (surface, text, muted, accent, danger, success, warning, focus) are defined in the dark theme');
ok(ROLES.every(r => /^#[0-9a-f]{3,6}$/i.test(get(light, 'usam-color-' + r) || '')), 'all 8 roles are defined in the light theme');
ok(ROLES.every(r => get(dark, 'usam-color-' + r) === GOLD_DARK[r] && get(light, 'usam-color-' + r) === GOLD_LIGHT[r]), 'the role values are the ones the screens already used (pinned, both themes)');
{
  const steps = [...dark.matchAll(/--usam-text-([\w]+):\s*(\d+)px/g)].map(m => [m[1], Number(m[2])]);
  ok(steps.length >= 10 && steps.every((s, i) => i === 0 || s[1] > steps[i - 1][1]) && steps[0][1] === 9, `a type scale of ${steps.length} steps, from ${steps[0]?.join('=')}px up, each larger than the one before`);
}
const styles = await read('../client/src/styles.css'), admin = await read('../client/src/admin.css');
// admin.css has ONE rule that is new since the tokens: the pale focus value on the console's fixed-dark panels (checked below).
// The "nothing else changed" comparisons use admin.css without it.
const PANEL_RULE = /\/\* SHC-1 focus ring in the light theme\.[^\n]*\*\/\n\.x-card,\.ad-table-wrap,\.ad-pal,\.ad-search\{--usam-color-focus:#8de5b9\}\n/;
// The follow-up rule that lets console controls outrank `.marketing button:focus-visible` (lime ring, 2.9:1 on the light
// page) and use the focus role. It is new, not a changed value, so it is checked on its own and left out of the comparison.
const ROLE_WINS_RULE = /\/\* The console sits inside \.marketing[^]*?\*\/\n\.marketing :is\(\.ad-page,\.ad-modal-back\) :is\(button,a\[href\],input,select,textarea\):focus-visible\{outline:2px solid var\(--usam-color-focus, #8de5b9\);outline-offset:2px\}\n/;
const adminBase = admin.replace(PANEL_RULE, '').replace(ROLE_WINS_RULE, '');
{
  const first = styles.split('\n').slice(0, 2);
  ok(first[0].includes('/motion-tokens.css') && first[1].includes('/styles/tokens.css') && first.every(l => l.startsWith('@')), 'styles.css loads the motion tokens and then the design tokens first');
}

// WCAG 2 contrast ratio between two colours (#rgb or #rrggbb)
const lum = h => { let x = h.replace('#', ''); if (x.length === 3) x = [...x].map(c => c + c).join(''); const c = [0, 2, 4].map(i => parseInt(x.slice(i, i + 2), 16) / 255).map(v => v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)]; return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
{
  const lightSurfaces = ['#ffffff', '#f7f8f6', '#f0f6f2', '#e8f2ed'], darkSurfaces = ['#0d2925', '#081d1a', '#11332e'];
  const fl = get(light, 'usam-color-focus'), fd = get(dark, 'usam-color-focus');
  const worstLight = Math.min(...lightSurfaces.map(s => contrast(fl, s))), worstDark = Math.min(...darkSurfaces.map(s => contrast(fd, s)));
  ok(worstLight >= 4.4, `light focus ${fl} has at least 4.4:1 on every light surface (worst ${worstLight.toFixed(2)}:1; a focus ring needs 3:1)`);
  ok(worstDark >= 3, `dark focus ${fd} has at least 3:1 on every dark surface (worst ${worstDark.toFixed(2)}:1)`);
  ok(contrast('#8de5b9', '#ffffff') < 3, 'the OLD light ring (#8de5b9) was under 3:1 on white (1.5:1): that is why it changed');
  ok(Math.abs(contrast('#000000', '#ffffff') - 21) < 0.01 && Math.abs(contrast('#ffffff', '#ffffff') - 1) < 0.01, 'the contrast calculation gives 21:1 for black on white and 1:1 for equal colours');
}

console.log('-- no screen changes value');
const oldStyles = await read('./fixtures/styles-before-tokens.css'), oldAdmin = await read('./fixtures/admin-before-tokens.css'), motion = await read('../client/src/styles/motion-tokens.css');
const vOld = varsOf([oldStyles, motion]), vNew = varsOf([styles, tokens, motion]);
ok(Object.keys(vNew.dark).length > Object.keys(vOld.dark).length && Object.keys(vOld.dark).length > 15, `variables read: ${Object.keys(vOld.dark).length} before, ${Object.keys(vNew.dark).length} after`);
const dStyles = compare(oldStyles, styles, vOld, vNew);
ok(parseCss(styles).length > 300 && dStyles.length === 0, `styles.css: all ${parseCss(styles).length} rules give the same values in the dark and the light theme as before${dStyles.length ? ' - DIFFERENT: ' + dStyles.slice(0, 5).join('; ') : ''}`);
// The focus ring in LIGHT is meant to change at the ROOT (#8de5b9 -> the darker light focus role); nothing else may. (Inside the
// console's fixed-dark panels the ring stays #8de5b9 through the panel rule; that is measured in a browser in tests/e2e/admin.e2e.mjs.)
const dAdmin = compare(oldAdmin, adminBase, vOld, vNew, {light: [[/outline:(\d+)px solid #8de5b9/g, 'outline:$1px solid #087c65']]});
ok(parseCss(adminBase).length > 100 && dAdmin.length === 0, `admin.css: all ${parseCss(adminBase).length} rules give the same values in both themes as before${dAdmin.length ? ' - DIFFERENT: ' + dAdmin.slice(0, 5).join('; ') : ''}`);
{
  // the legacy variables still resolve to exactly what they were, in both themes
  const legacy = ['--bg', '--surface', '--surface2', '--surface3', '--border', '--text', '--muted', '--deep', '--mint', '--teal', '--gold', '--golddeep', '--blue', '--lilac', '--coral', '--shadow'];
  const wrong = legacy.filter(n => ['dark', 'light'].some(t => resolve(vOld[t][n], vOld[t]) !== resolve(vNew[t][n], vNew[t])));
  ok(wrong.length === 0, `the ${legacy.length} legacy variables (--surface, --text, --mint ...) have the same value in both themes${wrong.length ? ' - CHANGED: ' + wrong.join(', ') : ''}`);
}

console.log('-- the roles are used');
{
  const roleUses = (styles.match(/var\(--usam-color-/g) || []).length, textUses = (styles.match(/var\(--usam-text-/g) || []).length;
  ok(roleUses >= 15, `styles.css uses the colour roles (${roleUses} places, including the legacy variables that now point at them)`);
  ok(textUses >= 100, `styles.css uses the type scale for ${textUses} font sizes (only exact matches of a step were changed)`);
  ok(/--surface:var\(--usam-color-surface\)/.test(styles) && /--text:var\(--usam-color-text\)/.test(styles) && /--muted:var\(--usam-color-muted\)/.test(styles) && /--mint:var\(--usam-color-accent\)/.test(styles) && /--coral:var\(--usam-color-danger\)/.test(styles) && /--teal:var\(--usam-color-success\)/.test(styles) && /--gold:var\(--usam-color-warning\)/.test(styles), 'the legacy names are aliases of the roles (surface, text, muted, mint=accent, coral=danger, teal=success, gold=warning)');
  const ringBefore = (oldAdmin.match(/outline:\d+px solid #8de5b9/g) || []).length, ringAfter = (adminBase.match(/outline:\d+px solid var\(--usam-color-focus, #8de5b9\)/g) || []).length;
  // each ring keeps the old value as the var() fallback, so a missing tokens file still gives the same ring
  ok(ringBefore >= 3 && ringAfter === ringBefore && (adminBase.match(/#8de5b9/g) || []).length - ringAfter === (oldAdmin.match(/#8de5b9/g) || []).length - ringBefore, `admin.css: its ${ringBefore} focus rings use the focus role (with the old colour as the fallback); every other colour in admin.css is still the value it was`);
  const adminDiff = adminBase.split('\n').filter((l, i) => l !== oldAdmin.split('\n')[i]).length, ringLines = oldAdmin.split('\n').filter(l => /outline:\d+px solid #8de5b9/.test(l)).length;
  ok(PANEL_RULE.test(admin) && admin.length > adminBase.length && !/\.ad-page\s*\{[^}]*--usam-color-focus/.test(admin) && !/:root[^{]*\{[^}]*--usam-color-focus:#8de5b9/.test(admin), 'admin.css: the pale focus value is set on the fixed-dark panels (.x-card, .ad-table-wrap, .ad-pal) and NOT on the whole console, because in light mode the page behind the console is light and controls on it need the darker ring');
  ok(ROLE_WINS_RULE.test(admin), 'admin.css: console controls (inside .ad-page and the step-up dialog) outrank the marketing focus ring and use the focus role');
  ok(adminDiff === ringLines, `admin.css differs from before only on the lines that hold a focus ring (${adminDiff} of ${ringLines})`);
}

console.log('-- the checker catches a wrong change');
{
  // an unscoped rule that used a fixed colour now uses a role that is different in the light theme: dark looks the same, light changes
  const before = ':root{--usam-color-warning:#e2b953}:root[data-theme=light]{--usam-color-warning:#b88727}.a{color:#e2b953}.b{color:#e2b953}';
  const after = before.replace('.a{color:#e2b953}', '.a{color:var(--usam-color-warning)}');
  const v = varsOf([before]);
  const d = compare(before, after, v, v);
  ok(d.length === 1 && /rule 2 \(light\)/.test(d[0]), `a role swapped into a rule that applies to both themes is reported for the light theme (${d.join('; ')})`);
  const scoped = before.replace('.a{color:#e2b953}', ':root:not([data-theme=light]) .a{color:#e2b953}'), scopedAfter = scoped.replace(':root:not([data-theme=light]) .a{color:#e2b953}', ':root:not([data-theme=light]) .a{color:var(--usam-color-warning)}');
  ok(compare(scoped, scopedAfter, varsOf([scoped]), varsOf([scoped])).length === 0, 'the same swap inside a dark-only rule is fine');
  const wrongValue = after.replace('--usam-color-warning:#b88727', '--usam-color-warning:#b88728');
  ok(compare(before, wrongValue, v, varsOf([wrongValue])).length >= 1, 'a role value that drifts by one digit is reported');
  ok(compare('.a{font-size:11px}', '.a{font-size:var(--usam-text-sm)}', varsOf(['.a{}']), varsOf([':root{--usam-text-sm:11px}'])).length === 0 && compare('.a{font-size:11px}', '.a{font-size:var(--usam-text-sm)}', varsOf(['.a{}']), varsOf([':root{--usam-text-sm:12px}'])).length >= 1, 'a font size is accepted only when the step has the same px value');
}

if (failures) { console.error(`\nDesign token tests FAILED (${failures}).`); process.exit(1); }
console.log('\nDesign token tests passed.');
