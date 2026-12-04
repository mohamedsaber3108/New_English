// SHC-5 / SEC-9: the source and licence registry (client/src/sources.js) covers every content file, tier C is not used
// without an approval note, docs/SOURCES.md lists every row, and the about page builds its attribution block from it.
import {readFile, readdir, access} from 'node:fs/promises';
import {join, relative} from 'node:path';
import {fileURLToPath} from 'node:url';
import {SOURCES, TIERS, attributions} from '../client/src/sources.js';

let failures = 0;
const ok = (c, m) => { if (c) console.log('  PASS:', m); else { console.error('  FAIL:', m); failures++; } };
const ROOT = fileURLToPath(new URL('..', import.meta.url));
const rel = p => relative(ROOT, p).split('\\').join('/');
const exists = async p => { try { await access(join(ROOT, p)); return true; } catch { return false; } };

// ---- the rows themselves ----
const FIELDS = ['id', 'name', 'kind', 'licence', 'tier', 'commercial', 'redistribution', 'used', 'source', 'verified', 'lastVerified', 'status'];
const STATUS = ['in use', 'runtime', 'planned', 'not used'];
ok(SOURCES.length >= 10, `the registry has rows (${SOURCES.length})`);
ok(new Set(SOURCES.map(s => s.id)).size === SOURCES.length, 'row ids are unique');
const missing = SOURCES.filter(s => !FIELDS.every(f => typeof s[f] === 'string' && s[f].trim()) || !Array.isArray(s.files) || !Array.isArray(s.packages) || typeof s.attribution !== 'string' || typeof s.approval !== 'string');
ok(missing.length === 0, `every row has every field (${missing.map(s => s.id).join(', ') || 'all complete'})`);
ok(SOURCES.every(s => s.tier in TIERS), 'every tier is A, B or C');
ok(SOURCES.every(s => STATUS.includes(s.status)), 'every status is in use, runtime, planned or not used');
ok(SOURCES.every(s => /^\d{4}-\d{2}-\d{2}$/.test(s.lastVerified)), 'every row has a last-checked date');
const cNoApproval = SOURCES.filter(s => s.tier === 'C' && s.status === 'in use' && !s.approval.trim());
ok(cNoApproval.length === 0, `no tier C source is in use without an approval note (${cNoApproval.map(s => s.id).join(', ') || 'none'})`);
const bNoAttr = SOURCES.filter(s => s.tier === 'B' && !s.attribution.trim());
ok(bNoAttr.length === 0, `every tier B row has attribution text (${bNoAttr.map(s => s.id).join(', ') || 'all have it'})`);
// a licence the repo confirms names the confirming file, and that file exists; otherwise both say unconfirmed
const badVerify = [];
for (const s of SOURCES) {
  if (s.verified === 'unconfirmed') { if (!/unconfirmed/.test(s.licence)) badVerify.push(s.id + ' (licence stated but not confirmed)'); continue; }
  if (!(await exists(s.verified))) badVerify.push(s.id + ' (' + s.verified + ' missing)');
}
ok(badVerify.length === 0, `each confirmed licence points to a file that exists (${badVerify.join(', ') || 'all found'})`);
const unconfirmedWithClaim = SOURCES.filter(s => /unconfirmed/.test(s.licence) && s.verified !== 'unconfirmed');
ok(unconfirmedWithClaim.length === 0, 'an unconfirmed licence is not marked as verified');

// ---- every content file has a row ----
const covered = new Set(SOURCES.flatMap(s => s.files));
const missingFiles = [];
for (const f of covered) if (!(await exists(f))) missingFiles.push(f);
ok(missingFiles.length === 0, `every file a row names exists (${missingFiles.join(', ') || 'all exist'})`);

const MEDIA = /\.(png|jpe?g|gif|svg|webp|avif|ico|mp3|wav|ogg|m4a|aac|flac|mp4|webm|woff2?|ttf|otf|json|csv|tsv|txt|xml|yaml|yml)$/i;
const CONTENT_NAME = /(^|[/._-])(content|data|words?|vocab\w*|sentences?|lexicon|corpus|dictionary|lessons?|exercises?|audio)[^/]*\.(js|mjs|json|csv)$/i;
const KNOWN_CONTENT_CODE = ['client/src/data.js', 'server/engine.js', 'client/src/main.jsx', 'client/src/landingContent.js', 'server/landing.js', 'client/src/Marketing.jsx'];
const NOT_CONTENT = new Set([]); // shortcut: a file whose name looks like content but holds none; add it here with a reason
const walk = async dir => { const out = []; let list = []; try { list = await readdir(join(ROOT, dir), {withFileTypes: true}); } catch { return out; }
  for (const e of list) { const p = dir + '/' + e.name; if (e.isDirectory()) { if (e.name !== 'node_modules' && e.name !== 'migrations' && e.name !== 'migrations-down') out.push(...await walk(p)); } else out.push(p); } return out; };
const files = [...await walk('client/public'), ...await walk('client/src'), ...await walk('server')];
const contentFiles = files.filter(f => (MEDIA.test(f) || CONTENT_NAME.test(f) || KNOWN_CONTENT_CODE.includes(f)) && !NOT_CONTENT.has(f));
const noRow = contentFiles.filter(f => !covered.has(f));
ok(contentFiles.length >= 8, `content files found under client/public, client/src and server (${contentFiles.length})`);
ok(noRow.length === 0, `every content file has a registry row (missing: ${noRow.join(', ') || 'none'})`);
ok(KNOWN_CONTENT_CODE.every(f => covered.has(f)), 'the known content code files (lessons, site text) have rows');

const pkg = JSON.parse(await readFile(join(ROOT, 'package.json'), 'utf8'));
const deps = Object.keys({...pkg.dependencies});
const contentPkgs = deps.filter(d => /^@fontsource\//.test(d) || /^lucide/.test(d));
const pkgRows = new Set(SOURCES.flatMap(s => s.packages));
ok(contentPkgs.every(d => pkgRows.has(d)), `every font and icon package has a row (missing: ${contentPkgs.filter(d => !pkgRows.has(d)).join(', ') || 'none'})`);
ok([...pkgRows].every(d => deps.includes(d)), 'every package a row names is a dependency');
// a package row with status "in use" must really be imported somewhere; "not used" must not be
const src = (await Promise.all(files.filter(f => /\.(jsx?|css)$/.test(f) && f !== 'client/src/sources.js').map(f => readFile(join(ROOT, f), 'utf8')))).join('\n');
const importedPkg = name => new RegExp(`['"]${name.replace(/[/.]/g, m => '\\' + m)}[/'"]`).test(src);
const wrongUse = SOURCES.filter(s => s.packages.length && (s.status === 'in use') !== s.packages.every(importedPkg));
ok(wrongUse.length === 0, `package rows say "in use" only when the package is imported (${wrongUse.map(s => s.id).join(', ') || 'all match'})`);

// the tier C rule itself: a fake in-use C row without approval is caught by the same filter
const fake = [...SOURCES, {id: 'x', tier: 'C', status: 'in use', approval: ''}];
ok(fake.filter(s => s.tier === 'C' && s.status === 'in use' && !s.approval.trim()).length === 1, 'the tier C check catches an unapproved in-use row');

// ---- docs/SOURCES.md and the about page ----
const doc = await readFile(join(ROOT, 'docs/SOURCES.md'), 'utf8');
const unc = doc.slice(doc.indexOf('## Unconfirmed'), doc.indexOf('## What the test checks'));
ok(SOURCES.every(s => doc.includes('| ' + s.id + ' |')), 'docs/SOURCES.md has a table row for every registry row');
const uncIds = SOURCES.filter(s => s.verified === 'unconfirmed').map(s => s.id);
ok(uncIds.every(id => unc.includes('- ' + id + ':')), `docs/SOURCES.md lists every unconfirmed row under "Unconfirmed" (${uncIds.length})`);
const marketing = await readFile(join(ROOT, 'client/src/Marketing.jsx'), 'utf8');
const attr = await readFile(join(ROOT, 'client/src/Attribution.jsx'), 'utf8');
ok(/function About\(\)\{[^]*?<Attribution\/>/.test(marketing), 'the about page renders the attribution block');
ok(/attributions\(\)/.test(attr) && /s\.attribution/.test(attr), 'the attribution block is built from the registry');
const shown = attributions();
ok(shown.length >= 4 && shown.every(s => s.tier !== 'C'), `the block lists the attributions of shipped sources (${shown.map(s => s.id).join(', ')})`);
ok(!shown.some(s => s.status === 'not used' || s.status === 'planned'), 'unused and planned sources are not shown');

if (failures) { console.error(`\nsources tests FAILED (${failures}).`); process.exit(1); }
console.log('\nsources tests passed.');
