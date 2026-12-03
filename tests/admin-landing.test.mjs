// ADM-23 landing page text (server/landing.js, /api/admin/landing, GET /api/landing-content). Covers: its own
// permission, plain text only (no HTML), versions, draft vs published, publish needs a step-up and the version that was
// read, a reason and an audit row for each change, and the public page reading only the published version.
import {spawn} from 'node:child_process';
import {mkdtemp, rm, readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomBytes} from 'node:crypto';
import {freePort, stopServer, PROVIDER_SECRETS} from './helpers.mjs';
import {parseContent, saveDraft, publishDraft, publicView, adminView, LIMITS, HISTORY_MAX} from '../server/landing.js';
import {pick, pickFaqs} from '../client/src/landingContent.js';
import {ROLES, can, PERMISSIONS} from '../server/admin.js';

let failures = 0;
const ok = (c, m) => { if (c) console.log('  PASS:', m); else { console.error('  FAIL:', m); failures++; } };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const rnd = () => randomBytes(32).toString('hex');
const bad = f => { try { f(); return null; } catch (e) { return e.status; } };

console.log('-- rules');
ok('content.write' in PERMISSIONS && Object.keys(ROLES).filter(r => can(r, 'content.write')).sort().join() === 'admin,owner', 'its own permission content.write: owner and administrator; finance, support and viewer do not have it');
{
  const c = parseContent({heroTitle: '  عنوان جديد  ', cta: 'ابدأ الآن', heroSubtitle: '', faqs: [{q: 'سؤال؟', a: 'جواب.'}, {q: '', a: ''}]});
  ok(c.heroTitle === 'عنوان جديد' && c.cta === 'ابدأ الآن' && !('heroSubtitle' in c) && c.faqs.length === 1, 'text is trimmed; an empty block and an empty question are left out');
  ok(parseContent({heroTitle: 'a\u0000b\u0007c'}).heroTitle === 'abc', 'control characters are removed');
  ok(parseContent({heroTitle: 'a < b & c > d'}).heroTitle === 'a < b & c > d', 'a plain less-than sign is fine; it is kept as text');
  ok(bad(() => parseContent({})) === 400 && bad(() => parseContent({heroTitle: ' '})) === 400 && bad(() => parseContent(null)) === 400 && bad(() => parseContent([1])) === 400, 'nothing to save -> 400');
  ok(bad(() => parseContent({heroTitel: 'x'})) === 400, 'an unknown block name (a typo) is refused, not saved silently');
  ok(bad(() => parseContent({heroTitle: '<script>alert(1)</script>'})) === 400 && bad(() => parseContent({cta: '<b>x</b>'})) === 400 && bad(() => parseContent({heroEm: '<!-- x -->'})) === 400 && bad(() => parseContent({faqs: [{q: 'a', a: '<img src=x onerror=1>'}]})) === 400, 'HTML is refused in every block, including the FAQ');
  ok(bad(() => parseContent({heroTitle: 'x'.repeat(LIMITS.heroTitle + 1)})) === 400 && parseContent({heroTitle: 'x'.repeat(LIMITS.heroTitle)}).heroTitle.length === LIMITS.heroTitle, 'the length limit is enforced exactly');
  ok(bad(() => parseContent({heroTitle: 5})) === 400 && bad(() => parseContent({heroTitle: {a: 1}})) === 400 && bad(() => parseContent({faqs: 'x'})) === 400 && bad(() => parseContent({faqs: ['x']})) === 400, 'only text is accepted (no numbers, objects or lists in a text block)');
  ok(bad(() => parseContent({faqs: [{q: 'only a question', a: ''}]})) === 400, 'a question without an answer is refused');
  ok(bad(() => parseContent({faqs: Array.from({length: LIMITS.faqs + 1}, () => ({q: 'q', a: 'a'}))})) === 400 && parseContent({faqs: Array.from({length: LIMITS.faqs}, () => ({q: 'q', a: 'a'}))}).faqs.length === LIMITS.faqs, `at most ${LIMITS.faqs} questions`);
}
console.log('-- versions (pure)');
{
  const who = {id: 'a1', name: 'Ann'};
  let s = saveDraft(null, {heroTitle: 'one'}, who, '2026-01-01T00:00:00Z');
  ok(s.draft.version === 1 && s.published === null && publicView(s).content === null, 'the first save is version 1 and a draft; visitors see nothing from it');
  s = saveDraft(s, {heroTitle: 'two'}, who, '2026-01-01T00:01:00Z');
  ok(s.draft.version === 2 && s.draft.content.heroTitle === 'two', 'a second save is version 2 and replaces the draft');
  ok(bad(() => publishDraft(s, 1, who, 'x')) === 409 && bad(() => publishDraft(s, undefined, who, 'x')) === 409 && bad(() => publishDraft(s, '2abc', who, 'x')) === 409, 'publishing a version other than the current draft -> 409');
  ok(bad(() => publishDraft({counter: 3, draft: null, published: null, history: []}, 3, who, 'x')) === 404 && bad(() => publishDraft(null, 1, who, 'x')) === 404, 'no draft -> 404');
  const p = publishDraft(s, '2', who, '2026-01-01T00:02:00Z');
  ok(p.draft === null && publicView(p).version === 2 && publicView(p).content.heroTitle === 'two', 'publish moves the draft to published (version 2); visitors see it');
  const n = saveDraft(p, {heroTitle: 'three'}, who, '2026-01-01T00:03:00Z');
  ok(n.draft.version === 3 && publicView(n).version === 2 && publicView(n).content.heroTitle === 'two', 'a new draft (version 3) does not change what visitors see (still version 2)');
  ok(p.history.map(h => h.action).join() === 'draft,draft,publish' && p.history.every(h => /^[a-f0-9]{16}$/.test(h.hash) && !('content' in h)), 'the history lists versions, actions, who and a hash (not the text)');
  let big = null;
  for (let i = 0; i < HISTORY_MAX + 5; i++) big = saveDraft(big, {cta: 'v' + i}, who, 'x');
  ok(big.history.length === HISTORY_MAX && big.counter === HISTORY_MAX + 5 && adminView(big).draft.version === HISTORY_MAX + 5, `the history keeps the last ${HISTORY_MAX} entries; version numbers keep counting`);
  ok(publicView(undefined).content === null && publicView({published: null}).content === null && publicView('junk').content === null, 'a missing or damaged row means "use the built-in text"');
}
console.log('-- the page (client)');
{
  ok(pick(null, 'cta', 'built-in') === 'built-in' && pick({}, 'cta', 'built-in') === 'built-in' && pick({cta: '  '}, 'cta', 'built-in') === 'built-in' && pick({cta: 5}, 'cta', 'built-in') === 'built-in' && pick({cta: 'new'}, 'cta', 'built-in') === 'new', 'a block that is missing, empty or not text keeps the built-in text');
  const fb = [['q', 'a']];
  ok(pickFaqs(null, fb).items === fb && !pickFaqs(null, fb).published && pickFaqs({faqs: []}, fb).items === fb && pickFaqs({faqs: [{q: 'x'}]}, fb).items === fb, 'no usable FAQ items keeps the built-in questions');
  ok(pickFaqs({faqs: [{q: 'x', a: 'y'}]}, fb).items[0].join() === 'x,y' && pickFaqs({faqs: [{q: 'x', a: 'y'}]}, fb).published, 'published FAQ items replace the built-in ones');
  const mk = await readFile(new URL('../client/src/Marketing.jsx', import.meta.url), 'utf8'), al = await readFile(new URL('../client/src/AdminLanding.jsx', import.meta.url), 'utf8');
  ok(!/dangerouslySetInnerHTML|innerHTML/.test(mk) && !/dangerouslySetInnerHTML|innerHTML/.test(al), 'neither the public page nor the console screen inserts HTML (text only)');
  ok(/pick\(cms,'heroTitle'/.test(mk) && /pick\(cms,'heroSubtitle'/.test(mk) && /pick\(cms,'cta'/.test(mk) && /pickFaqs\(cms,faqs\)/.test(mk) && /fetch\('\/api\/landing-content'\)/.test(mk), 'the home page reads the published hero title, subtitle, button and FAQ from /api/landing-content');
}

console.log('-- live server');
const dir = await mkdtemp(join(tmpdir(), 'usam-landing-'));
const port = await freePort(), o = `http://127.0.0.1:${port}`, PW = rnd(), RUN = 'ld' + Date.now();
const env = {...process.env, NODE_ENV: 'test', PORT: String(port), DATABASE_URL: '', REDIS_URL: '', CUSTOMER_DB_FILE: join(dir, 'db.json'), LEADS_FILE: join(dir, 'l.jsonl'), RATE_LIMIT_PREFIX: RUN, AUTH_IP_LIMIT: '1000', AUDIT_HMAC_KEY: rnd(), ADMIN_MFA_KEY: rnd()};
for (const k of PROVIDER_SECRETS) delete env[k];
let child;
const call = async (path, {method = 'GET', body, cookie} = {}) => { const r = await fetch(o + '/api' + path, {method, headers: {...(body ? {'Content-Type': 'application/json'} : {}), ...(cookie ? {Cookie: cookie} : {})}, body: body ? JSON.stringify(body) : undefined}); let data = {}; try { data = await r.json(); } catch {} return {status: r.status, data, headers: r.headers, cookie: (r.headers.get('set-cookie') || '').split(';')[0]}; };
const cli = (args, extra) => new Promise(r => { const p = spawn(process.execPath, args, {env: {...env, ...extra}, stdio: 'ignore'}); p.on('exit', r); });

try {
  const ownerEmail = `owner-${RUN}@example.com`;
  ok(await cli(['scripts/create-admin.mjs', '--email', ownerEmail, '--name', 'Owner', '--role', 'owner'], {ADMIN_PASSWORD: PW}) === 0, 'owner account created');
  child = spawn(process.execPath, ['server/index.js'], {env, stdio: ['ignore', 'ignore', 'pipe', 'ipc']});
  for (let i = 0; i < 300; i++) { try { if ((await fetch(o + '/api/health')).ok) break; } catch {} await sleep(100); }
  const login = async email => (await call('/admin/auth/login', {method: 'POST', body: {email, password: PW}})).cookie;
  const stepUp = cookie => call('/admin/auth/step-up', {method: 'POST', cookie, body: {password: PW}});
  const owner = await login(ownerEmail), s = {};
  for (const role of ['finance', 'viewer']) {
    await stepUp(owner);
    await call('/admin/admins', {method: 'POST', cookie: owner, body: {email: `${role}-${RUN}@example.com`, name: role + ' person', role, password: PW, reason: 'landing test account'}});
    s[role] = await login(`${role}-${RUN}@example.com`);
    await stepUp(s[role]);
  }
  const events = async name => (await call('/admin/audit?pageSize=100', {cookie: owner})).data.items.filter(e => e.event === name);
  const save = (who, content, reason = 'new hero text') => call('/admin/landing/draft', {method: 'PUT', cookie: who, body: {content, reason}});
  const publish = (who, version, reason = 'go live') => call('/admin/landing/publish', {method: 'POST', cookie: who, body: {version, reason}});

  const pub0 = await call('/landing-content');
  ok(pub0.status === 200 && pub0.data.content === null && pub0.data.version === null && /max-age/.test(pub0.headers.get('cache-control') || ''), 'before anything is published, visitors get {content: null} (the built-in text), with no sign-in');
  ok((await call('/admin/landing')).status === 401 && (await save(null, {cta: 'x'})).status === 401, 'no session -> 401');
  const denied = [await call('/admin/landing', {cookie: s.viewer}), await save(s.viewer, {cta: 'x'}), await save(s.finance, {cta: 'x'}), await publish(s.viewer, 1)];
  ok(denied.every(r => r.status === 403), 'viewer and finance (no content.write) get 403 on read, save and publish, even after a step-up');
  const empty = await call('/admin/landing', {cookie: owner});
  ok(empty.status === 200 && empty.data.draft === null && empty.data.published === null && empty.data.limits.heroTitle === LIMITS.heroTitle, 'owner reads the empty state with the limits');

  const noReason = await call('/admin/landing/draft', {method: 'PUT', cookie: owner, body: {content: {cta: 'x'}}});
  ok(noReason.status === 400 && noReason.data.needReason === true, 'saving without a reason -> 400 {needReason:true}');
  const html = await save(owner, {heroTitle: '<script>alert(1)</script>'});
  ok(html.status === 400 && /no HTML/.test(html.data.error), 'HTML in a block -> 400');
  ok((await events('landing_draft_saved')).length === 0, 'refused saves wrote no audit row');

  const v1 = await save(owner, {heroTitle: 'عنوان "جديد" & أفضل', heroSubtitle: 'وصف جديد', cta: 'ابدأ', faqs: [{q: 'سؤال 1؟', a: 'جواب 1'}]});
  ok(v1.status === 200 && v1.data.draft.version === 1 && v1.data.published === null, 'owner saves a draft: version 1');
  ok((await call('/landing-content')).data.content === null, 'the draft is not visible to visitors');
  const a1 = (await events('landing_draft_saved'))[0];
  ok(a1?.meta.reason === 'new hero text' && a1.meta.version === 1 && a1.meta.blocks.join() === 'heroTitle,heroSubtitle,cta,faqs' && a1.actor?.role === 'owner' && !JSON.stringify(a1).includes('وصف جديد'), 'the audit row has who, version, blocks and the reason, not the text itself');

  const fresh = await login(ownerEmail);
  const noStep = await publish(fresh, 1);
  ok(noStep.status === 403 && noStep.data.stepUp === true, 'publishing without a recent password re-entry -> 403 {stepUp:true}');
  await stepUp(owner);
  const noReasonPub = await call('/admin/landing/publish', {method: 'POST', cookie: owner, body: {version: 1}});
  ok(noReasonPub.status === 400 && noReasonPub.data.needReason === true, 'publishing without a reason -> 400');
  ok((await publish(owner, 7)).status === 409 && (await publish(owner, undefined)).status === 409, 'publishing a version that is not the current draft -> 409');
  ok((await call('/landing-content')).data.content === null && (await events('landing_published')).length === 0, 'refused publishes changed nothing and wrote no audit row');

  const pub1 = await publish(owner, 1, 'launch the new text');
  ok(pub1.status === 200 && pub1.data.published.version === 1 && pub1.data.draft === null && pub1.data.published.content.cta === 'ابدأ', 'owner publishes version 1');
  const live = await call('/landing-content');
  ok(live.data.version === 1 && live.data.content.heroTitle === 'عنوان "جديد" & أفضل' && live.data.content.faqs[0].q === 'سؤال 1؟', 'visitors now get version 1, and the text comes back exactly as written (stored as text, not changed)');
  const p1 = (await events('landing_published'))[0];
  ok(p1?.meta.reason === 'launch the new text' && p1.meta.version === 1 && p1.meta.replaced === null, 'the publish audit row has who, version and the reason');
  ok((await publish(owner, 1)).status === 404, 'publishing again with no draft -> 404');

  const v2 = await save(owner, {heroTitle: 'نسخة ثانية'});
  ok(v2.data.draft.version === 2 && (await call('/landing-content')).data.version === 1, 'a new draft is version 2 and visitors still see version 1');
  const race = await Promise.all([save(owner, {cta: 'A'}), save(owner, {cta: 'B'})]);
  ok(race.every(r => r.status === 200) && race.map(r => r.data.draft.version).sort().join() === '3,4', 'two saves at the same time get two version numbers (3 and 4), never the same one');
  ok((await events('landing_draft_saved')).length === 4, 'one audit row per saved draft (4 in total)');
  const view = await call('/admin/landing', {cookie: owner});
  ok(view.data.published.version === 1 && view.data.draft.version === 4 && view.data.history.length === 5 && view.data.history.every(h => h.hash && !h.content), 'the console view lists the published version, the draft and the history (without text)');
} catch (e) { console.error('  FAIL: unexpected error', e); failures++; }
finally {
  if (child) await stopServer(child);
  await rm(dir, {recursive: true, force: true, maxRetries: 5, retryDelay: 200});
}

console.log('-- docs and screen');
const doc = await readFile(new URL('../docs/ADMIN_OPERATIONS.md', import.meta.url), 'utf8');
ok(/## Landing page text \(ADM-23\)/.test(doc), 'docs/ADMIN_OPERATIONS.md documents it');
const jsx = await readFile(new URL('../client/src/Admin.jsx', import.meta.url), 'utf8');
const tabsSrc = await readFile(new URL('../client/src/adminTabs.js', import.meta.url), 'utf8'), shell = await import('../client/src/adminShell.js');
ok(/\{id: 'landing', label: [^}]*perm: 'content\.write'\}/.test(tabsSrc) && /landing: LandingIcon/.test(jsx) && /current === 'landing' \? <LandingScreen/.test(jsx), 'the console has a landing text section (content.write), listed in adminTabs.js with its icon in Admin.jsx');
ok(shell.NAV_GROUPS.find(g => g.id === 'admin').ids.includes('landing'), 'the landing section is in a navigation group (administration)');

if (failures) { console.error(`\n${failures} landing test(s) failed`); process.exit(1); }
console.log('\nLanding tests passed.');
