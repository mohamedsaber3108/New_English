// SHC-5 / SEC-9: the source and licence registry (server/sources.js) covers every content file, tier C is not used
// without an approval note, attribution text carries each package's own copyright line, docs/SOURCES.md lists every row,
// and the browser gets only client/src/attributions.js (id, name, attribution), equal to the registry's attributions().
import {readFile, readdir, access} from 'node:fs/promises';
import {readClient} from './i18n-source.mjs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {SOURCES, TIERS, APPROVAL_PENDING, attributions, licenseFiles} from '../server/sources.js';
import {ATTRIBUTIONS} from '../client/src/attributions.js';

let failures = 0;
const ok = (c, m) => { if (c) console.log('  PASS:', m); else { console.error('  FAIL:', m); failures++; } };
const ROOT = fileURLToPath(new URL('..', import.meta.url));
const exists = async p => { try { await access(join(ROOT, p)); return true; } catch { return false; } };

// ---- the rows themselves ----
const FIELDS = ['id', 'name', 'kind', 'licence', 'tier', 'commercial', 'redistribution', 'used', 'source', 'verified', 'lastVerified', 'status'];
const STATUS = ['in use', 'runtime', 'planned', 'not used'];
ok(SOURCES.length >= 10, `the registry has rows (${SOURCES.length})`);
ok(new Set(SOURCES.map(s => s.id)).size === SOURCES.length, 'row ids are unique');
const missing = SOURCES.filter(s => !FIELDS.every(f => typeof s[f] === 'string' && s[f].trim()) || !Array.isArray(s.files) || !Array.isArray(s.packages) || ['attribution', 'approval', 'note', 'tierNote'].some(f => typeof s[f] !== 'string'));
ok(missing.length === 0, `every row has every field (${missing.map(s => s.id).join(', ') || 'all complete'})`);
ok(SOURCES.every(s => s.tier in TIERS), 'every tier is A, B or C');
ok(SOURCES.every(s => STATUS.includes(s.status)), 'every status is in use, runtime, planned or not used');
ok(SOURCES.every(s => /^\d{4}-\d{2}-\d{2}$/.test(s.lastVerified)), 'every row has a last-checked date');
const cNoApproval = SOURCES.filter(s => s.tier === 'C' && s.status === 'in use' && !s.approval.trim());
ok(cNoApproval.length === 0, `no tier C source is in use without an approval note (${cNoApproval.map(s => s.id).join(', ') || 'none'})`);
// default taken, owner may change: runtime tier C rows skip the approval check but must say the approval is pending
const runtimeC = SOURCES.filter(s => s.tier === 'C' && s.status === 'runtime');
const runtimeNoNote = runtimeC.filter(s => !s.approval.trim() && s.note !== APPROVAL_PENDING);
ok(runtimeC.length >= 2 && runtimeNoNote.length === 0, `every tier C runtime row without an approval says "${APPROVAL_PENDING}" (${runtimeC.map(s => s.id).join(', ')}; missing: ${runtimeNoNote.map(s => s.id).join(', ') || 'none'})`);
const bNoAttr = SOURCES.filter(s => s.tier === 'B' && !s.attribution.trim());
ok(bNoAttr.length === 0, `every tier B row has attribution text (${bNoAttr.map(s => s.id).join(', ') || 'all have it'})`);
// the attribution text carries the copyright line of the package's own LICENSE file (the first Copyright statement,
// up to the per-file list that some font licences add after it)
const copyrightLine = text => { const l = text.split('\n').find(x => /^Copyright/.test(x.trim())); return l ? l.trim().split(/ \S+\.(?:ttf|otf)(?:\[[^\]]*\])?\.?\S*:/)[0].trim() : null; };
const attrCheck = [];
for (const s of SOURCES.filter(r => r.packages.length)) {
  const lic = await readFile(join(ROOT, 'node_modules', s.packages[0], 'LICENSE'), 'utf8').catch(() => null);
  const line = lic && copyrightLine(lic);
  if (!line || !s.attribution.includes(line)) attrCheck.push(`${s.id} (${line || 'no LICENSE copyright line'})`);
  if (s.verified !== `node_modules/${s.packages[0]}/LICENSE`) attrCheck.push(`${s.id} verified should be its LICENSE file`);
}
ok(attrCheck.length === 0, `each package row's attribution contains the copyright line of its own LICENSE, and points at that file (${attrCheck.join('; ') || 'all match'})`);
ok(copyrightLine('Copyright 2019 IBM Corp. All rights reserved. IBMPlexSans-Italic[wdth,wght].ttf: Copyright 2019 IBM Corp.') === 'Copyright 2019 IBM Corp. All rights reserved.', 'the copyright-line reader stops before the per-file list');
// rows whose origin is not confirmed keep their tier only as the recorded intent
const uncA = SOURCES.filter(s => s.verified === 'unconfirmed' && s.tier === 'A');
ok(uncA.every(s => s.tierNote === 'intent, unconfirmed') && SOURCES.filter(s => s.tierNote).every(s => s.verified === 'unconfirmed'), `tier A rows of unconfirmed origin are marked "intent, unconfirmed" (${uncA.map(s => s.id).join(', ')})`);
// a licence the repo confirms names the confirming file, and that file exists; otherwise both say unconfirmed
const badVerify = [];
for (const s of SOURCES) {
  if (s.verified === 'unconfirmed') { if (!/unconfirmed/.test(s.licence)) badVerify.push(s.id + ' (licence stated but not confirmed)'); continue; }
  // a licence confirmed online names the LICENSE URL (checked by a person, not fetched here); a local record must exist
  if (/^https:\/\/[^\s]+\/LICENSE$/.test(s.verified)) continue;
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
const NOT_CONTENT = new Set(['server/stage3/contentset.js', 'server/stage3/contentsets.js', 'server/sentences.js', 'client/src/dict/dictionary.js']); // stage3/contentset(s).js is code only: the editor's rules; the texts are our own, in server/content/. client/src/dict/dictionary.js is code only: it indexes the course words and reader glossaries, which have their own rows. // server/sentences.js is code only: the Tatoeba sentences live in the database and each one carries its CC BY 2.0 FR attribution. Shortcut: a file whose name looks like content but holds none; add it here with a reason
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
const src = (await Promise.all(files.filter(f => /\.(jsx?|css)$/.test(f) && f !== 'server/sources.js').map(f => readFile(join(ROOT, f), 'utf8')))).join('\n');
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
ok(runtimeC.every(s => unc.includes('- ' + s.id + ':') && unc.slice(unc.indexOf('- ' + s.id + ':')).split('\n')[0].includes(APPROVAL_PENDING)), 'docs/SOURCES.md lists the tier C runtime rows under "needs the owner" with "owner approval pending"');
ok(/Default taken, owner may change/.test(doc) && /runtime[^.]*exempt/i.test(doc) && /by file name/.test(doc), 'docs/SOURCES.md states the runtime exemption (default taken) and that detection is by file name');
ok(!/\/home\//.test(JSON.stringify(ATTRIBUTIONS)) && !/\/home\//.test(doc), 'no absolute home path in what ships or in the doc');
const marketing = await readClient('Marketing.jsx');
const attr = await readFile(join(ROOT, 'client/src/Attribution.jsx'), 'utf8');
ok(/function About\(\)\{[^]*?<Attribution\/>/.test(marketing), 'the about page renders the attribution block');
ok(/ATTRIBUTIONS\.map/.test(attr) && /import \{ATTRIBUTIONS\}/.test(attr) && attr.includes('./attributions.js'), 'the attribution block renders client/src/attributions.js');
ok(!/ونلتزم بشروط تراخيصها/.test(attr), 'the about page makes no compliance promise (lists the notices only)');
// what ships to the browser equals the registry's public part, and nothing more
const shown = attributions();
ok(JSON.stringify(ATTRIBUTIONS) === JSON.stringify(shown), `client/src/attributions.js equals the registry's attributions() (${ATTRIBUTIONS.length} vs ${shown.length}: ${shown.map(s => s.id).join(', ')})`);
ok(ATTRIBUTIONS.every(a => Object.keys(a).join(',') === 'id,name,attribution,attributionAr,license'), 'each shipped row has only id, name, the English and Arabic credit and the licence link');
ok(ATTRIBUTIONS.every(a => /[\u0600-\u06FF]/.test(a.attributionAr) && a.attributionAr.includes(a.name.replace(' icons', '')) && /\d{4}/.test(a.attributionAr) && (a.attribution.match(/\d{4}/g) || []).every(y => a.attributionAr.includes(y))), 'each credit has Arabic text naming the same work and the same years');
ok(SOURCES.filter(s => s.attribution).every(s => typeof s.attributionAr === 'string' && s.attributionAr.trim()), 'every registry row with an English credit has an Arabic one');
ok(ATTRIBUTIONS.every(a => a.license === `/licenses/${a.id}.txt`) && /href=\{s\.license\}/.test(attr), 'each credit links to its licence text (/licenses/<id>.txt)');
// the build ships those licence files, byte for byte from the package (vite.config.js ship-licenses)
const distLic = await readdir(join(ROOT, 'dist/licenses')).catch(() => null);
if (!distLic) ok(false, 'dist/licenses exists (run npm run build:app)');
else {
  const wrong = [];
  for (const f of licenseFiles()) {
    const [built, pkg] = await Promise.all([readFile(join(ROOT, 'dist', f.to)).catch(() => null), readFile(join(ROOT, f.from))]);
    if (!built || !built.equals(pkg)) wrong.push(f.to);
  }
  ok(licenseFiles().length === ATTRIBUTIONS.length && wrong.length === 0, `dist/licenses holds the licence of every credited package, identical to its LICENSE (${licenseFiles().map(f => f.to).join(', ')}; wrong: ${wrong.join(', ') || 'none'})`);
  ok(ATTRIBUTIONS.every(a => distLic.includes(a.license.split('/').pop())), 'every licence link points to a file the build produced');
  ok(/OFL|Open Font License/.test(await readFile(join(ROOT, 'dist/licenses/font-dm-sans.txt'), 'utf8')), 'the shipped font licence is the OFL text');
}
// FEA-8: fsrs-6 has no package, so its MIT notice is a file in this repo; once the row is "in use" the build ships it
// as dist/licenses/fsrs-6.txt and the credit links to it
{
  const fsrs = SOURCES.find(s => s.id === 'fsrs-6');
  const text = await readFile(join(ROOT, fsrs.licenseFile), 'utf8');
  ok(/^MIT License$/m.test(text) && text.includes('Copyright (c) 2022 Open Spaced Repetition') && text.includes('Permission is hereby granted, free of charge') && text.includes('THE SOFTWARE IS PROVIDED "AS IS"'), 'licenses/fsrs-6.txt holds the full MIT notice with "Copyright (c) 2022 Open Spaced Repetition"');
  const on = [{...fsrs, status: 'in use'}];
  ok(JSON.stringify(licenseFiles(on)) === JSON.stringify([{id: 'fsrs-6', from: 'licenses/fsrs-6.txt', to: 'licenses/fsrs-6.txt'}]) && attributions(on)[0].license === '/licenses/fsrs-6.txt', 'with fsrs-6 "in use", the build ships its notice as dist/licenses/fsrs-6.txt and the credit links to it');
  ok(fsrs.lastVerified === '2026-12-04', 'fsrs-6 was checked on 2026-12-04 (the day the Lead fetched it)');
}
const vite = await readFile(join(ROOT, 'vite.config.js'), 'utf8');
ok(/shipLicenses\(\)/.test(vite) && /licenseFiles/.test(vite), 'vite.config.js copies the licence files at build time');
// the about text says only what is true
ok(!/له مصدر وحقوق واضحة/.test(marketing), 'the about page no longer claims all content has a clear source and rights');
const shownIds = new Set(shown.map(s => s.id));
ok(SOURCES.filter(s => shownIds.has(s.id)).every(s => s.tier !== 'C' && s.status !== 'not used' && s.status !== 'planned'), 'unused, planned and tier C sources are not shown');
// the client never imports the full registry
const clientSrc = files.filter(f => f.startsWith('client/') && /\.(jsx?|mjs)$/.test(f));
const importsRegistry = [];
for (const f of clientSrc) if (/(import|import\()\s*[^;]*?['"][^'"]*\/sources(\.js)?['"]/.test(await readFile(join(ROOT, f), 'utf8'))) importsRegistry.push(f);
ok(/(import|import\()\s*[^;]*?['"][^'"]*\/sources(\.js)?['"]/.test("import {SOURCES} fr" + "om '../../server/sources.js';"), 'the import check catches a real import of the registry');
ok(importsRegistry.length === 0 && !files.includes('client/src/sources.js'), `no client file imports the full registry (${importsRegistry.join(', ') || 'none'})`);

if (failures) { console.error(`\nsources tests FAILED (${failures}).`); process.exit(1); }
console.log('\nsources tests passed.');
