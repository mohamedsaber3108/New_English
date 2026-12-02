// ADM-5 admin shell: grouped navigation, product + environment bar, shared states, <bdi> for ltr values.
import {readFile} from 'node:fs/promises';
import {NAV_GROUPS, STALE_MS, envBadge, groupTabs, isStale} from '../client/src/adminShell.js';

let failures = 0;
const ok = (c, m) => { if (c) console.log('  PASS:', m); else { console.error('  FAIL:', m); failures++; } };
const t = id => ({id});

const all = ['overview', 'users', 'orders', 'support', 'leads', 'audit', 'admins', 'approvals'].map(t);
const g = groupTabs(all);
ok(JSON.stringify(g.map(x => [x.id, x.tabs.map(y => y.id)])) === JSON.stringify([['ops', ['overview']], ['learners', ['users', 'orders', 'approvals']], ['contact', ['support', 'leads']], ['admin', ['audit', 'admins']]]), 'owner: four groups by job, each keeping the section order');
ok(g.flatMap(x => x.tabs).length === all.length, 'every section appears exactly once');
const viewer = groupTabs(['overview', 'users', 'orders', 'support', 'leads'].map(t));
ok(viewer.length === 3 && !viewer.some(x => x.id === 'admin'), 'a group with no section for this role is not shown');
const later = groupTabs([t('overview'), t('kpi-new'), t('ai'), t('settings')]);
ok(later.find(x => x.id === 'ops').tabs.map(y => y.id).join() === 'overview,ai' && later.at(-1).tabs.map(y => y.id).join() === 'settings,kpi-new', 'sections from other PRs land in their group (ai, settings); an unknown one goes to the last group, never lost');
ok(NAV_GROUPS.every(x => /[\u0600-\u06FF]/.test(x.label)), 'group labels are Arabic');

ok(envBadge('production').tone === 'warn' && envBadge('production').production && /الإنتاج/.test(envBadge('production').label), 'production: highlighted, says real data');
ok(envBadge('staging').tone === 'neutral' && envBadge('staging').label === 'نسخة تجريبية' && envBadge(undefined).label === 'بيئة التطوير' && envBadge('qa-2').label === 'qa-2', 'other environments: plain badge; an unknown name is shown as is');

const now = 1_000_000_000;
ok(!isStale(0, now) && !isStale(now - STALE_MS, now) && isStale(now - STALE_MS - 1, now) && STALE_MS === 300000, 'data older than 5 minutes is stale; never loaded is not stale');

const jsx = await readFile(new URL('../client/src/Admin.jsx', import.meta.url), 'utf8');
const states = await readFile(new URL('../client/src/AdminStates.jsx', import.meta.url), 'utf8');
ok(['LoadingState', 'EmptyState', 'NoPermission', 'ErrorState', 'StaleState'].every(n => new RegExp(`export function ${n}\\(`).test(states)), 'shared state components: loading, empty, no permission, error, stale');
ok(/data-state="loading"[^>]*|role="status" aria-live="polite" data-state="loading"/.test(states) && /role="alert" data-state="error"/.test(states) && /إعادة المحاولة/.test(states) && /وقد تكون قديمة/.test(states), 'each state says what is happening in words, with status/alert roles; error and stale offer a retry / refresh');
const listState = jsx.slice(jsx.indexOf('function ListState('), jsx.indexOf('// ---------------------------------------------------------------- sign-in'));
ok(/<LoadingState\/>/.test(listState) && /errorStatus === 403 \? <NoPermission\/> : <ErrorState message=\{list\.error\} onRetry=\{list\.reload\}\/>/.test(listState) && /isStale\(list\.loadedAt\)\) return <StaleState/.test(listState), 'every list screen gets the states through ListState (403 -> no permission)');
ok(/if \(!rows\?\.length\) return <EmptyState text=\{empty\}\/>/.test(jsx), 'empty tables use the shared empty state');
ok(/\{c\.ltr \? <bdi>/.test(jsx), 'ltr table cells (emails, URLs, references, codes) are wrapped in <bdi>');
ok(/className=\{'ad-envbar'/.test(jsx) && /<bdi lang="en" dir="ltr" className="ad-envbar-origin">/.test(jsx) && /envBadge\(session\.deployment\?\.environment\)/.test(jsx), 'the product + environment bar shows the product, the environment and the site origin (in <bdi>)');
ok(/groupTabs\(tabs\)\.map/.test(jsx) && /role="group" aria-labelledby=\{'nav-' \+ g\.id\}/.test(jsx) && /className="x-tabs ad-tabs ad-nav-groups"/.test(jsx), 'navigation is grouped, each group labelled for screen readers (section buttons keep the .ad-tabs class)');
const admin = await readFile(new URL('../server/admin.js', import.meta.url), 'utf8');
ok(/deployment: \{environment: String\(process\.env\.APP_ENV \|\| process\.env\.NODE_ENV \|\| 'development'\)/.test(admin), 'the session tells the console its environment (APP_ENV, else NODE_ENV) and site origin; no secret');

if (failures) { console.error(`\nAdmin shell tests FAILED (${failures}).`); process.exit(1); }
console.log('\nAdmin shell tests passed.');
