// Logo: the 2026-12 SVG mark plus wordmark is the only logo on screen, it has one accessible name and follows the theme.
// The old kit PNGs are kept unchanged in client/public/brand (sha256 in docs/SHARED_KIT.md) for print and partners.
import {readFile, readdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';

let failures = 0;
const ok = (c, m) => { if (c) console.log('  PASS:', m); else { console.error('  FAIL:', m); failures++; } };
const src = new URL('../client/src/', import.meta.url);
const read = f => readFile(new URL(f, src), 'utf8');
const clientFiles = (await readdir(src)).filter(f => /\.(jsx?|css|html)$/.test(f));
const all = Object.fromEntries(await Promise.all(clientFiles.map(async f => [f, await read(f)])));
all['index.html'] = await readFile(new URL('../client/index.html', import.meta.url), 'utf8');

const stale = Object.entries(all).filter(([, t]) => t.includes('usam-wordmark.png')).map(([f]) => f);
ok(stale.length === 0, `no client file references usam-wordmark.png${stale.length ? ' - still in: ' + stale.join(', ') : ''}`);
const rawImgs = Object.entries(all).filter(([f]) => f.endsWith('.jsx') && f !== 'Logo.jsx').flatMap(([f, t]) => [...t.matchAll(/<img[^>]*src=["'{][^>]*\/brand\/usam-[^>]*>/g)].map(() => f));
ok(rawImgs.length === 0, `the USAM logo is only rendered through <Logo>${rawImgs.length ? ' - raw <img> in ' + rawImgs.join(', ') : ''}`);

const uses = Object.entries(all).flatMap(([f, t]) => [...t.matchAll(/<Logo\b[^>]*\/>/g)].map(m => [f, m[0]]));
ok(uses.length >= 5, `<Logo> is used in the headers, sidebar, footers and onboarding (${uses.length} uses)`);
ok(uses.every(([, u]) => /variant=(\{variant\}|"nav"|"full")/.test(u)), 'every <Logo> names a variant (nav or full)');

// 2026-12 redesign: one inline SVG mark plus the wordmark in live text. No image download, sharp at every size.
const logoJsx = await read('Logo.jsx');
ok(/<svg[^>]*viewBox="0 0 48 48"/.test(logoJsx) && !/<img\b/.test(logoJsx), 'Logo.jsx draws an inline SVG mark, no <img>');
ok(/role="img" aria-label="USAM"/.test(logoJsx) && /lang="en"/.test(logoJsx), 'the logo has one accessible name, "USAM", in English');
ok(/<svg[^>]*aria-hidden="true"/.test(logoJsx) && /className="usam-word" aria-hidden="true"/.test(logoJsx), 'the mark and the wordmark are hidden from screen readers (the wrapper names the logo once)');
ok(/useId\(\)/.test(logoJsx), 'gradient ids are unique per logo (useId), so two logos on one page do not clash');
ok(/variant === 'full' \? 42 : 36/.test(logoJsx), 'nav logo 36px, full logo 42px');
// PNG copies are exact (sha256 recorded in docs/SHARED_KIT.md) and have the stated pixel size (PNG IHDR).
const docs = await readFile(new URL('../docs/SHARED_KIT.md', import.meta.url), 'utf8');
for (const [file, w, h] of [['usam-logo.png', 900, 491], ['usam-navigation-logo.png', 1000, 559]]) {
  const buf = await readFile(new URL('../client/public/brand/' + file, import.meta.url));
  const sum = createHash('sha256').update(buf).digest('hex');
  ok(docs.includes(sum), `${file}: sha256 matches the value recorded in docs/SHARED_KIT.md`);
  ok(buf.readUInt32BE(16) === w && buf.readUInt32BE(20) === h, `${file}: ${w}x${h} pixels`);
}
await readFile(new URL('../client/public/brand/usam-wordmark.png', import.meta.url)).then(() => ok(true, 'the old wordmark file is kept'), () => ok(false, 'the old wordmark file is kept'));

// Themes: the wordmark follows the text colour; logo.css removes the old white chip and adds no colour filter.
const css = ['styles.css', 'marketing.css', 'landing.css', 'logo.css'].map(f => all[f]).join('\n');
const logoCss = all['logo.css'];
ok(logoJsx.includes("./logo.css';"), 'Logo.jsx loads its own stylesheet (logo.css)');
ok(/:root:root \.usam-logo\.usam-logo\{[^}]*background:none;padding:0;box-shadow:none/.test(logoCss), 'logo.css removes the old white chip, with a selector stronger than the old chip rules');
ok(/:root:root \.usam-logo\.usam-logo\{[^}]*color:var\(--text\)/.test(logoCss) && /:root:root \.sidebar \.usam-logo\.usam-logo\{color:#f1faf6\}/.test(logoCss), 'the wordmark takes the text colour, and stays light on the dark sidebar');
ok(/\.brand\{min-height:58px/.test(all['styles.css']), 'the sidebar brand row grows with the logo (min-height, no fixed height that could overflow)');
ok(!/(brand|land-logo|onboard-logo|usam-logo|usam-mark)[^{}]*(img|svg)?\{[^}]*filter:\s*(invert|brightness|grayscale)/.test(css), 'no colour-changing filter is applied to the logo');

// UX review (PR 25): the LANGUAGE label rules draw a divider; they must not also match the Logo wrapper <span class="usam-logo">.
ok(!/\.(land|onboard)-logo span\{/.test(css) && /\.land-logo>span:not\(\.usam-logo\)\{[^}]*border-left/.test(all['landing.css']) && /\.onboard-logo>span:not\(\.usam-logo\)\{[^}]*border-left/.test(all['styles.css']), 'the LANGUAGE divider rules target only the label span, not the Logo wrapper (no stray line before the logo)');
if (failures) { console.error(`\nLogo tests FAILED (${failures}).`); process.exit(1); }
console.log('\nLogo tests passed.');
