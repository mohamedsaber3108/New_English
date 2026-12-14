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
ok(NAV_GROUPS.every(x => /^[A-Z][A-Za-z &]+$/.test(x.label)) && NAV_GROUPS.find(x => x.id === 'engines').ids.includes('control'), 'group labels are English; the Stage 3 Control Center has its own group');

ok(envBadge('production').tone === 'warn' && envBadge('production').production && envBadge('production').label === 'Production', 'production: highlighted, labelled "Production" only');
ok(['prod', 'live', 'PRODUCTION', 'eu-1'].every(e => envBadge(e).production && envBadge(e).tone === 'warn') && envBadge('live').label === 'live', 'any other name (prod, live, eu-1) is highlighted too and shown as is');
ok(['development', 'test', 'staging', 'local', undefined].every(e => !envBadge(e).production && envBadge(e).tone === 'neutral') && envBadge('staging').label === 'Staging copy' && envBadge(undefined).label === 'Development', 'only development, test, staging and local are plain');

const now = 1_000_000_000;
ok(!isStale(0, now) && !isStale(now - STALE_MS, now) && isStale(now - STALE_MS - 1, now) && STALE_MS === 300000, 'data older than 5 minutes is stale; never loaded is not stale');

const jsx = await readFile(new URL('../client/src/Admin.jsx', import.meta.url), 'utf8');
const states = await readFile(new URL('../client/src/AdminStates.jsx', import.meta.url), 'utf8');
ok(['LoadingState', 'EmptyState', 'NoPermission', 'ErrorState', 'StaleState'].every(n => new RegExp(`export function ${n}\\(`).test(states)), 'shared state components: loading, empty, no permission, error, stale');
const fn = n => states.slice(states.indexOf(`export function ${n}(`), states.indexOf('\n}', states.indexOf(`export function ${n}(`)));
ok(/role="status" aria-live="polite" data-state="loading"/.test(fn('LoadingState')) && /Loading…/.test(fn('LoadingState')), 'loading: a polite status with the words "جاري التحميل"');
ok(/role="alert" data-state="error"/.test(fn('ErrorState')) && /Try again/.test(fn('ErrorState')) && /onClick=\{onRetry\}/.test(fn('ErrorState')), 'error: an alert with the message and a retry button');
ok(/role="status" data-state="stale"/.test(fn('StaleState')) && /may be out of date/.test(fn('StaleState')) && /onClick=\{onRefresh\}/.test(fn('StaleState')), 'stale: a status saying the data may be old, with a refresh button');
ok(/role="status" data-state="no-permission"/.test(fn('NoPermission')) && /data-state="empty"/.test(fn('EmptyState')), 'no permission and empty states are marked and worded');
ok(/setErrorStatus\(e\.status === 403 && \(e\.data\?\.stepUp \|\| e\.data\?\.mfaEnrollmentRequired\) \? 0 : e\.status \|\| 0\)/.test(jsx), 'no-permission only for a plain 403 (a 403 asking for step-up or MFA enrolment is shown as an error)');
const listState = jsx.slice(jsx.indexOf('function ListState('), jsx.indexOf('// ---------------------------------------------------------------- sign-in'));
ok(/<LoadingState\/>/.test(listState) && /errorStatus === 403 \? <NoPermission\/> : <ErrorState message=\{list\.error\} onRetry=\{list\.reload\}\/>/.test(listState) && /isStale\(list\.loadedAt\)\) return <StaleState/.test(listState), 'every list screen gets the states through ListState (403 -> no permission)');
ok(/if \(!rows\?\.length\) return <EmptyState text=\{empty\}\/>/.test(jsx), 'empty tables use the shared empty state');
ok(/\{c\.ltr \? <bdi>/.test(jsx), 'ltr table cells (emails, URLs, references, codes) are wrapped in <bdi>');
ok(/className=\{'ad-envbar'/.test(jsx) && /<bdi lang="en" dir="ltr" className="ad-envbar-origin">/.test(jsx) && /envBadge\(session\.deployment\?\.environment\)/.test(jsx), 'the product + environment bar shows the product, the environment and the site origin (in <bdi>)');
ok(/groupTabs\(tabs\)\.map/.test(jsx) && /role="group" aria-labelledby=\{'nav-' \+ g\.id\}/.test(jsx) && /className="x-tabs ad-tabs ad-nav-groups"/.test(jsx), 'navigation is grouped, each group labelled for screen readers (section buttons keep the .ad-tabs class)');
const admin = await readFile(new URL('../server/admin.js', import.meta.url), 'utf8');
ok(/deployment: \{environment: environmentName\(process\.env\)/.test(admin), 'the session tells the console its environment (shared rule: APP_ENV, else NODE_ENV) and site origin; no secret');
ok(/new URL\(process\.env\.SITE_ORIGIN\)\.origin/.test(admin) && /catch \{ return null; \}/.test(admin.slice(admin.indexOf('const siteOrigin'))), 'SITE_ORIGIN goes through new URL(x).origin (no path, query or credentials); an invalid value gives null');
ok(new URL('https://user:pw@language.example.com/path?x=1').origin === 'https://language.example.com', 'URL.origin drops credentials, path and query');

if (failures) { console.error(`\nAdmin shell tests FAILED (${failures}).`); process.exit(1); }
console.log('\nAdmin shell tests passed.');
