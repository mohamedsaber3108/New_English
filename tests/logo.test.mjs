// UI-01 logo: the old wordmark is no longer referenced, every <Logo> image has width, height and alt, the copies match the
// kit files byte for byte, and the dark theme uses a light chip instead of colour filters.
import {readFile, readdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {LOGOS} from '../client/src/logos.js';

let failures = 0;
const ok = (c, m) => { if (c) console.log('  PASS:', m); else { console.error('  FAIL:', m); failures++; } };
const src = new URL('../client/src/', import.meta.url);
const read = f => readFile(new URL(f, src), 'utf8');
const clientFiles = (await readdir(src)).filter(f => /\.(jsx?|css|html)$/.test(f));
const all = Object.fromEntries(await Promise.all(clientFiles.map(async f => [f, await read(f)])));
all['index.html'] = await readFile(new URL('../client/index.html', import.meta.url), 'utf8');

// sources.js (SHC-5 registry) names every content file, including the kept wordmark, but loads none of them
const stale = Object.entries(all).filter(([f, t]) => f !== 'sources.js' && t.includes('usam-wordmark.png')).map(([f]) => f);
ok(stale.length === 0, `no client file references usam-wordmark.png${stale.length ? ' - still in: ' + stale.join(', ') : ''}`);
const rawImgs = Object.entries(all).filter(([f]) => f.endsWith('.jsx') && f !== 'Logo.jsx').flatMap(([f, t]) => [...t.matchAll(/<img[^>]*src=["'{][^>]*\/brand\/usam-[^>]*>/g)].map(() => f));
ok(rawImgs.length === 0, `the USAM logo is only rendered through <Logo>${rawImgs.length ? ' - raw <img> in ' + rawImgs.join(', ') : ''}`);

const uses = Object.entries(all).flatMap(([f, t]) => [...t.matchAll(/<Logo\b[^>]*\/>/g)].map(m => [f, m[0]]));
ok(uses.length >= 5, `<Logo> is used in the headers, sidebar, footers and onboarding (${uses.length} uses)`);
ok(uses.every(([, u]) => /variant=(\{variant\}|"nav"|"full")/.test(u)), 'every <Logo> names a variant (nav or full)');
for (const [name, l] of Object.entries(LOGOS)) {
  ok(Number.isInteger(l.width) && Number.isInteger(l.height) && l.width > 0 && l.height > 0, `${name}: width and height are set (${l.width}x${l.height})`);
}
ok(LOGOS.nav.width / LOGOS.nav.height === 1000 / 559 && LOGOS.full.width / LOGOS.full.height === 900 / 491, 'ratios match the PNGs (1000:559 nav, 900:491 full)');
ok(LOGOS.nav.loading === 'eager', 'the nav logo loads eagerly (above the fold)');
const logoJsx = await read('Logo.jsx');
ok(/width=\{l\.width\}/.test(logoJsx) && /height=\{l\.height\}/.test(logoJsx) && /alt="USAM"/.test(logoJsx), 'the <img> in Logo.jsx always gets width, height and alt="USAM"');

// PNG copies are exact (sha256 recorded in docs/SHARED_KIT.md) and have the stated pixel size (PNG IHDR).
const docs = await readFile(new URL('../docs/SHARED_KIT.md', import.meta.url), 'utf8');
for (const [file, w, h] of [['usam-logo.png', 900, 491], ['usam-navigation-logo.png', 1000, 559]]) {
  const buf = await readFile(new URL('../client/public/brand/' + file, import.meta.url));
  const sum = createHash('sha256').update(buf).digest('hex');
  ok(docs.includes(sum), `${file}: sha256 matches the value recorded in docs/SHARED_KIT.md`);
  ok(buf.readUInt32BE(16) === w && buf.readUInt32BE(20) === h, `${file}: ${w}x${h} pixels`);
}
await readFile(new URL('../client/public/brand/usam-wordmark.png', import.meta.url)).then(() => ok(true, 'the old wordmark file is kept'), () => ok(false, 'the old wordmark file is kept'));

// Dark theme: a light chip, no colour filter on the logo anywhere.
const css = ['styles.css', 'marketing.css', 'landing.css'].map(f => all[f]).join('\n');
ok(/:root:not\(\[data-theme=light\]\) \.usam-logo,\.sidebar \.usam-logo\{background:#fff/.test(all['styles.css']), 'dark theme, and the workspace sidebar on both themes: the logo sits on a white chip');
ok(/\.brand\{min-height:51px/.test(all['styles.css']), 'the sidebar brand row grows with the logo chip (min-height, no fixed height that could overflow)');
ok(/alt="USAM" lang="en"/.test(await read('Logo.jsx')), 'the logo image has lang="en" (its alt text is the Latin word USAM)');
ok(!/(brand|land-logo|onboard-logo|usam-logo)[^{}]*img\{[^}]*filter:/.test(css), 'no colour filter is applied to the logo image');

// UX review (PR 25): the LANGUAGE label rules draw a divider; they must not also match the Logo wrapper <span class="usam-logo">.
ok(!/\.(land|onboard)-logo span\{/.test(css) && /\.land-logo>span:not\(\.usam-logo\)\{[^}]*border-left/.test(all['landing.css']) && /\.onboard-logo>span:not\(\.usam-logo\)\{[^}]*border-left/.test(all['styles.css']), 'the LANGUAGE divider rules target only the label span, not the Logo wrapper (no stray line before the logo)');
if (failures) { console.error(`\nLogo tests FAILED (${failures}).`); process.exit(1); }
console.log('\nLogo tests passed.');
