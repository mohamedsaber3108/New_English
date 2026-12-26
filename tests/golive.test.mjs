// K6 and K7: the Go-live list, its panel routes, and scripts/enable.sh + disable.sh on a temporary env file.
import {execFileSync} from 'node:child_process';
import {mkdtempSync, writeFileSync, readFileSync, readdirSync, rmSync, statSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import express from 'express';
import {GOLIVE_ITEMS, golive, goliveView, itemState, editEnv, ownerDoc, selfTest} from '../server/golive.js';
import {registerControlRoutes} from '../server/stage3/admin-routes.js';

let failures = 0;
const ok = (c, m) => { if (c) console.log('  PASS:', m); else { console.error('  FAIL:', m); failures++; } };

console.log('The list');
ok(new Set(GOLIVE_ITEMS.map(x => x.id)).size === GOLIVE_ITEMS.length && GOLIVE_ITEMS.every(x => x.name && x.what), 'every item has its own id, a name and a line for learners');
ok(['ses', 'ai', 'payments', 'push', 'sentry', 'languagetool', 'weekly', 'sentences', 'teacher', 'fsrs', 'automation'].every(golive), 'every item of docs/STATUS.md section 3 is in it');
const example = readFileSync('.env.example', 'utf8');
const names = GOLIVE_ITEMS.flatMap(x => [...Object.keys(x.set || {}), ...(x.keys || []).map(k => k.env)]);
const missing = [...new Set(names)].filter(n => !new RegExp(`^#? ?${n}=`, 'm').test(example));
ok(!missing.length, `every switch and key is in .env.example (${missing.join(', ')})`);
ok(readFileSync('docs/OWNER_LAST_STEPS.md', 'utf8') === ownerDoc(), 'docs/OWNER_LAST_STEPS.md equals the list (node scripts/golive.mjs docs > docs/OWNER_LAST_STEPS.md)');
ok(goliveView({}).every(x => !x.on), 'with an empty environment everything is off');
const VALUE = 'not-a-real-value-9471';
const shown = JSON.stringify(goliveView({OPENAI_API_KEY: VALUE, AWS_SECRET_ACCESS_KEY: VALUE}));
ok(!shown.includes('9471') && !shown.includes('not-a') && goliveView({OPENAI_API_KEY: VALUE}).find(x => x.id === 'ai').on, 'the view says yes or no and never shows a key');
ok(itemState(golive('ses'), {EMAIL_PROVIDER: 'ses'}).on === false, 'a switch without its keys is not "on"');
ok(editEnv('A=1\n# note\nB=2\n', {B: 'x y', C: null}) === "A=1\n# note\nB='x y'\n", 'editing the env file keeps the other lines');
let refused = false; try { editEnv('', {A: 'x\nB=1'}); } catch { refused = true; }
ok(refused, 'a value with a line break is refused');

console.log('Self-tests');
ok((await selfTest(golive('ai'), {ai: async () => ({text: 'ready'})})).ok, 'ai: an answer passes');
const down = await selfTest(golive('ai'), {ai: async () => { throw Object.assign(new Error(VALUE), {kind: 'rejected'}); }});
ok(!down.ok && !down.detail.includes(VALUE), 'ai: a failure is said, without the provider\'s text');
ok(!(await selfTest(golive('languagetool'), {env: {}})).ok && !(await selfTest(golive('ses'), {env: {}, to: 'a@b.co'})).ok, 'grammar and email say when they are off');

console.log('The routes');
{
  const events = [], perms = [];
  const app = express(); app.use(express.json());
  const d = {tx: fn => fn({}), query: async () => ({rows: [{n: 3}]})};
  registerControlRoutes(app, {stage3: {}, requireAdmin: p => (req, _res, next) => { perms.push(p); req.admin = {email: 'o@example.com'}; next(); }, stepUp: (_q, _s, n) => { perms.push('step-up'); n(); },
    reasonOf: r => { if (!r.body?.reason) throw Object.assign(new Error('reason'), {status: 400}); return r.body.reason; }, audit: async (_q, e) => events.push(e), actorOf: () => ({}), fail: (res, e) => res.status(e.status || 500).json({error: e.message}), db: async () => d});
  const server = app.listen(0); const base = `http://127.0.0.1:${server.address().port}/admin/control/golive`;
  const list = await fetch(base); const post = (id, body) => fetch(`${base}/${id}/test`, {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(body)});
  ok(list.status === 200 && list.headers.get('cache-control') === 'no-store' && (await list.json()).items.length === GOLIVE_ITEMS.length, 'the panel lists every item, not cached');
  const run = await post('sentences', {reason: 'check it'});
  ok(run.status === 200 && (await run.json()).ok && events[0]?.event === 'golive_self_test' && perms.includes('step-up') && perms.includes('engines.write'), 'a self-test needs engines.write and a step-up, and is audited');
  ok((await post('sentences', {})).status === 400 && (await post('tour', {reason: 'x'})).status === 404, 'no reason: 400; no test: 404');
  server.close();
}

console.log('enable.sh and disable.sh');
const dir = mkdtempSync(join(tmpdir(), 'golive-')), file = join(dir, 'usam.env');
const sh = (script, id, input = '') => { try { return {code: 0, out: execFileSync('bash', [`scripts/${script}.sh`, id], {input, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'], env: {...process.env, ENV_FILE: file, SKIP_RESTART: '1', GOLIVE_SKIP_TEST: '1'}})}; } catch (e) { return {code: e.status, out: e.stdout + e.stderr}; } };
const START = '# my settings\nPORT=4100\nSITE_ORIGIN=https://example.com\n';
const backups = () => readdirSync(dir).filter(f => f.includes('.bak-'));
try {
  writeFileSync(file, START, {mode: 0o640});
  const a = sh('enable', 'tour');
  ok(a.code === 0 && a.out.includes('OK: tour is on') && readFileSync(file, 'utf8') === START + 'TOUR=on\n', 'a switch turns on, other lines stay');
  ok(backups().length === 1 && readFileSync(join(dir, backups()[0]), 'utf8') === START && (statSync(file).mode & 0o777) === 0o640, 'a dated backup is made first and the file keeps its mode');
  ok(sh('disable', 'tour').code === 0 && readFileSync(file, 'utf8') === START, 'off again without a trace');
  const before = backups().length;
  ok(sh('enable', 'weekly').code !== 0 && readFileSync(file, 'utf8') === START, 'weekly refuses before email is on');
  ok(sh('enable', 'ai', '\n').code !== 0 && readFileSync(file, 'utf8') === START && backups().length === before, 'a missing key changes nothing');
  const s = sh('enable', 'ses', `AKIA1\n${VALUE} $x"y\neu-central-1\nhello@example.com\n`);
  ok(s.code === 0 && !s.out.includes('9471') && readFileSync(file, 'utf8').includes(`AWS_SECRET_ACCESS_KEY='${VALUE} $x"y'`), 'email takes its four keys and never prints the secret');
  ok(sh('enable', 'weekly').code === 0 && /WEEKLY_EMAIL_SECRET=[0-9a-f]{48}\n/.test(readFileSync(file, 'utf8')), 'weekly makes its own secret');
  ok(sh('disable', 'ses').code === 0 && !readFileSync(file, 'utf8').includes('EMAIL_PROVIDER'), 'email turns off');
  ok(sh('enable', 'nothing').code !== 0 && sh('enable', 'push').code !== 0, 'unknown and unbuilt items are refused');
  for (const x of GOLIVE_ITEMS.filter(i => i.built !== false && !i.needs)) {
    writeFileSync(file, START);
    const on = sh('enable', x.id, 'value-1\n'.repeat(5)), off = sh('disable', x.id);
    ok(on.code === 0 && off.code === 0, `${x.id}: on and off`);
  }
} finally { rmSync(dir, {recursive: true, force: true}); }

console.log(failures ? `\n${failures} go-live test(s) failed.` : '\nGo-live tests passed.');
process.exit(failures ? 1 : 0);
