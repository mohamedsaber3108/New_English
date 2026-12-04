// ADM-13 admin AI usage screen (client/src/Admin.jsx): wiring checks. The data and the switch are tested against a
// real server in tests/ai-usage.test.mjs; the browser run is in tests/e2e/admin.e2e.mjs (section count).
import {readFile} from 'node:fs/promises';
import {ADMIN_TABS} from '../client/src/adminTabs.js';

let failures = 0;
const ok = (c, m) => { if (c) console.log('  PASS:', m); else { console.error('  FAIL:', m); failures++; } };
const jsx = await readFile(new URL('../client/src/Admin.jsx', import.meta.url), 'utf8');
const screen = jsx.slice(jsx.indexOf('function AiUsageScreen('), jsx.indexOf('function AdminsScreen('));

ok(ADMIN_TABS.some(t => t.id === 'ai' && t.label === 'استخدام الذكاء الاصطناعي' && t.perm === 'dashboard.read') && /current === 'ai' \? <AiUsageScreen/.test(jsx), 'a new section, visible with dashboard.read, renders AiUsageScreen');
ok(/adminApi\('ai-usage\?'/.test(screen) && /if \(err\) return [^;]*<Notice kind="error">\{err\}<\/Notice>/.test(screen) && /if \(!d\) return [^;]*جاري التحميل/.test(screen), 'it loads the real route; a failed load shows the error; nothing renders before data arrives');
ok(/const usd = \(micro, priced\) => priced \? [^:]+: '—'/.test(jsx) && /لذلك تظهر التكلفة «—» وليس صفرًا/.test(screen), 'without a configured price the cost shows "—" with a note, never a made-up 0');
ok(/perms\.includes\('ai\.write'\)/.test(screen) && /adminApi\('ai\/live', \{method: 'POST', body: \{off\}, reasonHint:/.test(screen), 'the switch shows only with ai.write and posts to /api/admin/ai/live (step-up and reason come from adminApi)');
ok(/confirm\(/.test(screen) && /إعادة التشغيل/.test(screen), 'turning it off asks for confirmation; turning it back on is offered when off');
ok(/d\.caps\.essential/.test(screen) && /d\.caps\.plus/.test(screen) && /d\.nearLimit/.test(screen) && /d\.perLearnerDay/.test(screen), 'the screen shows cap per plan, near-limit learners and cost per learner per day');
ok(!/email/i.test(screen), 'learners are shown by id only');
ok(/n === 7 \? 'آخر 7 أيام' : `آخر \$\{n\} يومًا`/.test(screen), 'Arabic period labels: آخر 7 أيام, آخر 30 يومًا, آخر 90 يومًا');
ok(/آخر تغيير \{fmtDate\(live\.at\)\}\{live\.by && <> بواسطة <bdi>\{live\.byLabel \|\| live\.by\}<\/bdi><\/>\}/.test(screen), 'who changed the switch is shown after the change time (name, else id)');
ok(/reasonHint: 'لا تكتب بيانات شخصية في السبب/.test(screen) && /hint: opts\.reasonHint/.test(jsx) && /needReason && hint && <p id="ad-su-hint"/.test(jsx), 'the step-up dialog for this action says not to put personal data in the reason');
ok((screen.match(/<span title=\{r\.userId\}>\{r\.userId\.slice\(0, 12\)\}<\/span>/g) || []).length === 2, 'a shortened learner id carries the full id in its title (both tables)');
ok(/أعلى 200 صف/.test(screen), 'the per-learner table says it shows the top 200 rows');
ok(/<bdi lang="en" dir="ltr">AI_PRICE_IN_PER_1K_MICRO<\/bdi>/.test(screen) && /<bdi lang="en" dir="ltr">ai\.write<\/bdi>/.test(screen), 'English setting and permission names inside Arabic text are wrapped in <bdi>');

if (failures) { console.error(`\nAdmin AI UI tests FAILED (${failures}).`); process.exit(1); }
console.log('\nAdmin AI UI tests passed.');
