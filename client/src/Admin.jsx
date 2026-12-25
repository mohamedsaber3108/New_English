// USAM Language — Operations console (admin).
// Individual administrator sign-in, role-aware navigation, and operational screens backed by /api/admin.
// Every action calls the real API; the server enforces permissions — the UI only hides what a role cannot do.
import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {Activity, BadgeCheck, Banknote, ClipboardList, FileClock, GraduationCap, Inbox, KeyRound, LayoutDashboard, LifeBuoy, LogOut, RefreshCw, Search, ShieldCheck, ShoppingCart, UserCog, Users} from 'lucide-react';
import './admin.css';
import {clearSwCaches} from './swCache.js';
import {engineState} from './engineState.js';
import {auditMetaText} from './auditText.js';
import {envBadge, groupTabs, isStale} from './adminShell.js';
import {EmptyState, ErrorState, LoadingState, NoPermission, StaleState} from './AdminStates.jsx';
import {encodeQr, qrSvgPath} from './qr.js';
import {ADMIN_TABS} from './adminTabs.js';
import {InboxScreen, InboxIcon} from './AdminInbox.jsx';
import {ExportScreen, ExportIcon} from './AdminExport.jsx';
import {WinbackScreen, WinbackIcon} from './AdminWinback.jsx';
import {LandingScreen, LandingIcon} from './AdminLanding.jsx';
import {CommandPalette} from './AdminPalette.jsx';
import {ControlScreen, ControlIcon} from './AdminControl.jsx';
import {PlansEditor, CurrenciesPanel} from './AdminPlans.jsx';
import './adminControl.css';
import {moneyText} from './money.js';
import {AsLearnerView} from './AdminAsLearner.jsx';
import './adminUsers.css';
import {t} from './i18n/index.js';

class ApiError extends Error { constructor(message, status, data = {}) { super(message); this.status = status; this.data = data; } }
async function rawApi(path, {method = 'GET', body} = {}) {
  const r = await fetch('/api/admin/' + path, {method, credentials: 'same-origin', headers: body ? {'Content-Type': 'application/json'} : {}, body: body ? JSON.stringify(body) : undefined});
  let data = {};
  try { data = await r.json(); } catch {}
  if (!r.ok) throw new ApiError(data.error || t('admin.rawapi.1'), r.status, data);
  return data;
}
// A sensitive action answers 403 {stepUp:true} (password needed) or 400 {needReason:true}. The console then opens the
// step-up dialog (registered by AdminConsole) and repeats the request once with the written reason.
let stepUpOpener = null, lastApiAt = Date.now();
async function adminApi(path, opts = {}, retried = false) {
  try { const d = await rawApi(path, opts); lastApiAt = Date.now(); return d; }
  catch (e) {
    if (retried || !stepUpOpener || !(e.data?.stepUp || e.data?.needReason)) throw e;
    const r = await stepUpOpener({needPassword: !!e.data.stepUp, needReason: String(opts.body?.reason || '').trim().length < 5, hint: opts.reasonHint || ''});
    return adminApi(path, {...opts, body: {...(opts.body || {}), ...(r.reason ? {reason: r.reason} : {})}}, true);
  }
}
const qs = obj => new URLSearchParams(Object.entries(obj).filter(([, v]) => v !== '' && v != null)).toString();
const fmtDate = v => v ? new Date(v).toLocaleString('en-GB', {dateStyle: 'medium', timeStyle: 'short'}) : '—';
const fmtDay = v => v ? new Date(v).toLocaleDateString('en-GB') : '—';

const ROLE_LABEL = {owner: 'Owner', admin: 'Administrator', finance: 'Finance', support: 'Support', viewer: t('admin.role_label.1'),
  support_agent: t('admin.role_label.2'), finance_viewer: t('admin.role_label.3'), security_auditor: t('admin.role_label.4'), ai_workflow_manager: t('admin.role_label.5')};
const ORDER_STATUS = {pending_contact: t('admin.order_status.1'), pending_payment: t('admin.order_status.2'), paid: 'Paid', failed: t('admin.order_status.3'), checkout_error: t('admin.order_status.4'), refunded: 'Refunded'};
const TICKET_STATUS = {open: 'Open', in_progress: t('admin.ticket_status.1'), resolved: 'Resolved', closed: 'Closed'};
const LEAD_STATUS = {new: 'New', contacted: 'Contacted', qualified: 'Qualified', converted: 'Converted', closed: 'Closed'};
const CATEGORY = {account: 'Account', payment: 'Payment', learning: 'Learning', technical: 'Technical', other: 'Other'};
const KIND = {subscription: 'Subscription', meeting: 'Meeting', language: 'Language', question: 'Question'};

// id, label and permission come from adminTabs.js (importable by tests); only the icon is chosen here.
const TAB_ICONS = {overview: LayoutDashboard, users: Users, learning: GraduationCap, winback: WinbackIcon, orders: ShoppingCart, prices: Banknote, support: LifeBuoy, leads: Inbox, audit: FileClock, ai: Activity, inbox: InboxIcon, admins: UserCog, settings: ClipboardList, exports: ExportIcon, landing: LandingIcon, approvals: BadgeCheck, control: ControlIcon};
const TABS = ADMIN_TABS.map(tv => ({...tv, icon: TAB_ICONS[tv.id]}));
// Plan names for the lists: the plan catalog's when it is on (loaded once the console opens), else the first two.
let PLAN_NAMES = {essential: 'Essential', plus: 'Plus'};
const planName = o => o.productKind === 'topup' ? t('admin.coachmessages.1') : PLAN_NAMES[o.plan] || o.plan;
const loadPlanNames = () => fetch('/api/customer/catalog').then(r => r.json()).then(d => { if (d.plans) PLAN_NAMES = Object.fromEntries(d.plans.filter(p => p.id !== 'free').map(p => [p.id, p.name.en])); }).catch(() => {});
const money = o => o.currency && o.currency !== 'EGP' ? moneyText(o.amountMinor, o.currency) : `${o.amount} EGP`;
const PENDING_TEXT = t('admin.pending_text.1');
const allowed = (tv, perms) => [].concat(tv.perm).some(p => perms.includes(p));

// ---------------------------------------------------------------- shared UI
// live=false: the parent is already a live region, so no role here (avoids a double announcement).
function Notice({kind = 'info', live = true, children}) { return children ? <div className={'ad-notice ' + kind} role={live ? (kind === 'error' ? 'alert' : 'status') : undefined}>{children}</div> : null; }
function Badge({tone = 'neutral', children}) { return <span className={'ad-badge ' + tone}>{children}</span>; }
function Pager({data, onPage}) {
  if (!data || data.pages <= 1) return data ? <div className="ad-pager"><span>{data.total}{' '}{t('admin.pager.1')}</span></div> : null;
  return <div className="ad-pager"><span>{data.total}{' '}{t('admin.pager.2')}{' '}{data.page}{' '}{t('admin.pager.3')}{' '}{data.pages}</span><div><button type="button" disabled={data.page <= 1} onClick={() => onPage(data.page - 1)}>{t('admin.pager.4')}</button><button type="button" disabled={data.page >= data.pages} onClick={() => onPage(data.page + 1)}>{t('admin.pager.5')}</button></div></div>;
}
function Toolbar({q, setQ, children, onRefresh}) {
  return <div className="ad-toolbar"><label className="ad-search"><Search size={16} aria-hidden="true"/><span className="ad-sr">{t('admin.toolbar.1')}</span><input type="search" value={q} onChange={e => setQ(e.target.value)} placeholder={t('admin.toolbar.2')}/></label>{children}<button type="button" className="ad-icon" onClick={onRefresh} title={t('admin.toolbar.3')} aria-label={t('admin.toolbar.3')}><RefreshCw size={16}/></button></div>;
}
function Select({label, value, onChange, options}) {
  return <label className="ad-filter"><span>{label}</span><select value={value} onChange={e => onChange(e.target.value)}><option value="">{t('admin.select.1')}</option>{Object.entries(options).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>;
}

// Paged, searchable list bound to an admin endpoint. Search is debounced; filters reset to page 1.
function useList(path, filters, onAuthLost) {
  const [q, setQ] = useState(''), [page, setPage] = useState(1), [data, setData] = useState(null), [loading, setLoading] = useState(true), [error, setError] = useState('');
  const [errorStatus, setErrorStatus] = useState(0), [loadedAt, setLoadedAt] = useState(0);
  const [debounced, setDebounced] = useState('');
  useEffect(() => { const tv = setTimeout(() => { setDebounced(q); setPage(1); }, 300); return () => clearTimeout(tv); }, [q]);
  const key = JSON.stringify(filters);
  useEffect(() => { setPage(1); }, [key]);
  const load = useCallback(async () => {
    setLoading(true); setError(''); setErrorStatus(0);
    try { setData(await adminApi(path + '?' + qs({q: debounced, page, pageSize: 20, ...filters}))); setLoadedAt(Date.now()); }
    // errorStatus 403 only for a plain "role not allowed": a 403 asking for step-up or MFA enrolment is shown as an error.
    catch (e) { if (e.status === 401) onAuthLost(); else { setError(e.message); setErrorStatus(e.status === 403 && (e.data?.stepUp || e.data?.mfaEnrollmentRequired) ? 0 : e.status || 0); } }
    finally { setLoading(false); }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path, debounced, page, key]);
  useEffect(() => { load(); }, [load]);
  return {q, setQ, page, setPage, data, loading, error, errorStatus, loadedAt, reload: load};
}

// Runs an action, reports success/failure, and refreshes. 401 sends the admin back to sign-in.
function useAction(onAuthLost) {
  const [busy, setBusy] = useState(false), [msg, setMsg] = useState({kind: '', text: ''});
  const run = async (fn, success) => {
    setBusy(true); setMsg({kind: '', text: ''});
    try { const r = await fn(); setMsg({kind: 'success', text: typeof success === 'function' ? success(r) : success}); return r; }
    catch (e) { if (e.status === 401) onAuthLost(); else setMsg({kind: 'error', text: e.message}); return null; }
    finally { setBusy(false); }
  };
  return {busy, msg, run, setMsg};
}

// Inline form for actions that require a written reason (recorded in the audit log).
function ReasonAction({label, tone = '', fields = [], onSubmit, busy, confirmText}) {
  const [open, setOpen] = useState(false), [values, setValues] = useState({}), [reason, setReason] = useState('');
  if (!open) return <button type="button" className={'ad-btn ' + tone} onClick={() => setOpen(true)}>{label}</button>;
  const valid = reason.trim().length >= 5 && fields.every(f => !f.required || String(values[f.name] ?? f.default ?? '').trim().length >= (f.min || 1));
  return <form className="ad-reason" onSubmit={async e => { e.preventDefault(); if (confirmText && !confirm(confirmText)) return; const ok = await onSubmit({...Object.fromEntries(fields.map(f => [f.name, values[f.name] ?? f.default ?? ''])), reason: reason.trim()}); if (ok) { setOpen(false); setReason(''); setValues({}); } }}>
    <b>{label}</b>
    {fields.map(f => <label key={f.name}><span>{f.label}</span>{f.options ? <select value={values[f.name] ?? f.default ?? ''} onChange={e => setValues({...values, [f.name]: e.target.value})}>{Object.entries(f.options).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select> : <input type={f.type || 'text'} value={values[f.name] ?? f.default ?? ''} min={f.minValue} max={f.maxValue} onChange={e => setValues({...values, [f.name]: e.target.value})}/>}</label>)}
    <label><span>{t('admin.reasonaction.1')}</span><textarea rows={2} value={reason} onChange={e => setReason(e.target.value)} minLength={5} maxLength={500} required/></label>
    <div className="ad-row"><button type="submit" className={'ad-btn primary ' + tone} disabled={busy || !valid}>{busy ? 'Working…' : 'Confirm'}</button><button type="button" className="ad-btn ghost" onClick={() => setOpen(false)}>{t('admin.reasonaction.2')}</button></div>
  </form>;
}

// ltr columns (emails, URLs, references, codes) are isolated with <bdi> so they never reorder the Arabic around them.
function Table({columns, rows, onRow, selected, empty = t('admin.table.1'), rowKey}) {
  if (!rows?.length) return <EmptyState text={empty}/>;
  return <div className="ad-table-wrap"><table className="ad-table"><thead><tr>{columns.map(c => <th key={c.key} scope="col">{c.label}</th>)}</tr></thead><tbody>{rows.map(r => <tr key={rowKey(r)} className={selected === rowKey(r) ? 'selected' : ''} onClick={onRow ? () => onRow(r) : undefined} tabIndex={onRow ? 0 : undefined} onKeyDown={onRow ? e => { if (e.key === 'Enter') onRow(r); } : undefined}>{columns.map(c => <td key={c.key} lang={c.ltr ? 'en' : undefined} dir={c.ltr ? 'ltr' : undefined}>{c.ltr ? <bdi>{c.render ? c.render(r) : r[c.key] ?? '—'}</bdi> : c.render ? c.render(r) : r[c.key] ?? '—'}</td>)}</tr>)}</tbody></table></div>;
}
// Shared list states (ADM-5): loading, no permission (403), error with retry, and stale data (loaded > 5 min ago).
function ListState({list}) {
  const [, tick] = useState(0);
  useEffect(() => { const tv = setInterval(() => tick(n => n + 1), 60000); return () => clearInterval(tv); }, []);
  if (list.loading && !list.data) return <LoadingState/>;
  if (list.error) return list.errorStatus === 403 ? <NoPermission/> : <ErrorState message={list.error} onRetry={list.reload}/>;
  if (!list.loading && isStale(list.loadedAt)) return <StaleState loadedAt={list.loadedAt} onRefresh={list.reload}/>;
  return null;
}

// ---------------------------------------------------------------- sign-in
function SignIn({onSignedIn, expired}) {
  const [email, setEmail] = useState(''), [password, setPassword] = useState(''), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const [stage, setStage] = useState('password'), [code, setCode] = useState(''), [useRecovery, setUseRecovery] = useState(false);
  const submit = async e => {
    e.preventDefault(); setBusy(true); setError('');
    try {
      const d = await adminApi('auth/login', {method: 'POST', body: {email, password}});
      setPassword('');
      if (d.mfaRequired) { setStage('mfa'); setCode(''); } else onSignedIn(d);
    }
    catch (err) { setError(err.status === 429 ? t('admin.signin.1') : err.status === 401 ? t('admin.signin.2') : err.message); }
    finally { setBusy(false); }
  };
  const submitCode = async e => {
    e.preventDefault(); setBusy(true); setError('');
    try { onSignedIn(await adminApi('auth/mfa', {method: 'POST', body: useRecovery ? {recoveryCode: code} : {code}})); }
    catch (err) {
      if (err.data?.restart || (err.status === 401 && !/Incorrect code/.test(err.message))) { setStage('password'); setError(t('admin.signin.3')); }
      else setError(err.status === 429 ? t('admin.signin.1') : t('admin.signin.4'));
    }
    finally { setBusy(false); setCode(''); }
  };
  const hero = <div className="x-hero"><span>{t('admin.signin.5')}</span><h1>{t('admin.signin.6')}{' '}<em>{t('admin.signin.7')}</em></h1><p>{t('admin.signin.8')}</p></div>;
  if (stage === 'mfa') return <section className="x-page">{hero}
    <form className="x-card ad-login" onSubmit={submitCode}>
      <KeyRound size={30} aria-hidden="true"/>
      <h2>{t('admin.signin.9')}</h2>
      <p>{useRecovery ? t('admin.signin.10') : t('admin.signin.11')}</p>
      <label>{useRecovery ? t('admin.signin.12') : t('admin.signin.13')}<input lang="en" dir="ltr" className="ad-code" value={code} onChange={e => setCode(e.target.value)} autoFocus required {...(useRecovery ? {autoComplete: 'off', placeholder: 'xxxxx-xxxxx'} : {inputMode: 'numeric', autoComplete: 'one-time-code', pattern: '[0-9 ]{6,7}', maxLength: 7, placeholder: '123456'})}/></label>
      <button className="m-action" type="submit" disabled={busy}>{busy ? 'Verifying…' : 'Confirm'}</button>
      <Notice kind="error">{error}</Notice>
      <div className="ad-row"><button type="button" className="ad-btn ghost" onClick={() => { setUseRecovery(!useRecovery); setCode(''); setError(''); }}>{useRecovery ? t('admin.signin.14') : t('admin.signin.15')}</button><button type="button" className="ad-btn ghost" onClick={() => { setStage('password'); setError(''); }}>{t('admin.signin.16')}</button></div>
    </form></section>;
  return <section className="x-page">{hero}
    <form className="x-card ad-login" onSubmit={submit}>
      <ShieldCheck size={30} aria-hidden="true"/>
      <h2>{t('admin.signin.17')}</h2>
      {expired && <Notice kind="info">{t('admin.signin.18')}</Notice>}
      <label>{t('admin.signin.19')}<input type="email" lang="en" dir="ltr" autoComplete="username" value={email} onChange={e => setEmail(e.target.value)} required/></label>
      <label>{t('admin.signin.20')}<input type="password" lang="en" dir="ltr" autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)} required/></label>
      <button className="m-action" type="submit" disabled={busy}>{busy ? t('admin.signin.21') : t('admin.signin.22')}</button>
      <Notice kind="error">{error}</Notice>
      <small>{t('admin.signin.23')}{' '}<code lang="en" dir="ltr">npm run admin:create</code>.</small>
    </form></section>;
}

// ---------------------------------------------------------------- backup status (read-only; there is no restore button)
const BACKUP_STALE_MS = 26 * 3600 * 1000;
const fmtSize = n => n == null ? '—' : n >= 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB';
function BackupCard({status}) {
  if (!status) return <div className="x-card"><h2><FileClock size={20} aria-hidden="true"/>{' '}{t('admin.backupcard.1')}</h2><p>{t('admin.backupcard.2')}</p></div>;
  const b = status.lastBackup, tv = status.lastRestoreTest;
  const stale = b?.at ? Date.now() - Date.parse(b.at) > BACKUP_STALE_MS : false;
  const warn = !status.configured ? (status.problem ? t('admin.backupcard.3') : t('admin.backupcard.4'))
    : !b ? t('admin.backupcard.5') : status.lastAttempt?.result === 'failed' ? t('admin.backupcard.6') : stale ? t('admin.backupcard.7') : '';
  return <div className="x-card ad-backup"><h2><FileClock size={20} aria-hidden="true"/>{' '}{t('admin.backupcard.1')}</h2>
    {warn && <Notice kind="error">{warn}</Notice>}
    {status.configured && <div className="ad-kv">
      <span>{t('admin.backupcard.8')}</span><b>{b ? fmtDate(b.at) : '—'}</b>
      <span>{t('admin.backupcard.9')}</span><b lang="en" dir="ltr">{b ? fmtSize(b.sizeBytes) : '—'}</b>
      <span>{t('admin.backupcard.10')}</span>{b?.sha256 && b.result === 'ok' ? <span><Badge tone="good">{t('admin.backupcard.11')}</Badge> <code lang="en" dir="ltr">{b.sha256.slice(0, 12)}…</code></span> : <Badge tone="warn">{t('admin.backupcard.12')}</Badge>}
      <span>{t('admin.backupcard.13')}</span>{tv ? <span>{fmtDate(tv.at)} <Badge tone={tv.result === 'ok' ? 'good' : 'bad'}>{tv.result === 'ok' ? 'passed' : 'failed'}</Badge></span> : <Badge tone="warn">{t('admin.backupcard.14')}</Badge>}
    </div>}
    <p><small>{t('admin.backupcard.15')}</small></p>
  </div>;
}

// ---------------------------------------------------------------- overview
// Engine registry (GET /api/admin/engines). The state is written in words, not shown by colour alone.
const ENGINE_LABEL = {scheduler: t('admin.engine_label.1'), learning: t('admin.engine_label.2'), ai: t('admin.engine_label.3'), ratelimit: t('admin.engine_label.4'), audit: t('admin.engine_label.5'), rooms: t('admin.engine_label.6'), payments: t('admin.engine_label.7'), ai_metering: t('admin.engine_label.8'), backup: 'Backups', approvals: 'Approvals'};
function EnginesCard({data, onRefresh}) {
  return <div className="x-card"><div className="ad-row"><h2><Activity size={20} aria-hidden="true"/>{' '}{t('admin.enginescard.1')}</h2><button type="button" className="ad-icon" onClick={onRefresh} title={t('admin.enginescard.2')} aria-label={t('admin.enginescard.3')}><RefreshCw size={16}/></button></div>
    {!data ? <p>{t('admin.enginescard.4')}</p> : data.error ? <Notice kind="error">{data.error}</Notice> : <>
      <p>{t('admin.enginescard.5')}{' '}{fmtDate(data.generated_at)}</p>
      <ul className="ad-engines">{data.engines.map(e => { const [tone, text] = engineState(e); return <li key={e.name} className="ad-engine">
        <div className="ad-engine-row"><b>{ENGINE_LABEL[e.name] || e.name}</b><Badge tone={tone}>{text}</Badge></div>
        {/* Visible detail lines (not hidden): what the engine reports, and the error when there is one. English text from the server. */}
        <p className="ad-engine-detail" lang="en" dir="ltr">{e.description}</p>
        {e.health.last_error && <p className="ad-engine-error"><span>{t('admin.enginescard.6')}{' '}</span><bdi lang="en" dir="ltr">{e.health.last_error}</bdi></p>}
        <p className="ad-engine-ok"><span>{t('admin.enginescard.7')}{' '}</span>{e.health.last_ok_at ? fmtDate(e.health.last_ok_at) : 'not recorded yet'}</p>
      </li>; })}</ul>
    </>}
  </div>;
}

// ADM-10: daily KPIs (GET /api/admin/kpis). Each card says what is counted, the period, the last update and the source,
// and shows the series twice: a small bar chart (decorative) and a table beside it with the same numbers.
// Learner counts from 1 to 4 arrive as {value: null, suppressed: true} (server/kpis.js) and show as "<5".
const KPI_SMALL = 'Days with 1 to 4 learners show "<5" so they do not point to specific people, and the total is hidden then.';
const kpiText = (v, hidden) => hidden ? '<5' : v.toLocaleString('en-US');
const KPI_SURVIVING = t('admin.kpi_surviving.1');
const KPI_AR = {
  signups: {label: t('admin.kpi_ar.1'), def: t('admin.kpi_ar.2') + KPI_SURVIVING + ' ' + KPI_SMALL},
  activeLearners: {label: t('admin.kpi_ar.3'), def: t('admin.kpi_ar.4') + KPI_SURVIVING + ' ' + KPI_SMALL},
  paidOrders: {label: t('admin.kpi_ar.5'), def: t('admin.kpi_ar.6') + KPI_SURVIVING + ' This is not a financial record.'},
  revenueEGP: {label: t('admin.kpi_ar.7'), def: t('admin.kpi_ar.8') + KPI_SURVIVING + ' This is not a financial record.'},
  revenueUSD: {label: t('admin.kpi_ar.9'), def: t('admin.kpi_ar.10') + KPI_SURVIVING + ' This is not a financial record.'},
};
function KpiPanel({onAuthLost}) {
  const [d, setD] = useState(null), [err, setErr] = useState('');
  const load = useCallback(async () => { setErr(''); setD(null); try { setD(await adminApi('kpis?days=14')); } catch (e) { if (e.status === 401) onAuthLost(); else setErr(e.message); } }, [onAuthLost]);
  useEffect(() => { load(); }, [load]);
  const head = <div className="ad-row"><h2><Activity size={20} aria-hidden="true"/>{' '}{t('admin.kpipanel.1')}</h2><button type="button" className="ad-icon" onClick={load} title={t('admin.kpipanel.2')} aria-label={t('admin.kpipanel.3')}><RefreshCw size={16}/></button></div>;
  if (err) return <div className="x-card">{head}<Notice kind="error">{err}</Notice></div>;
  if (!d) return <div className="x-card">{head}<p>{t('admin.kpipanel.4')}</p></div>;
  if (!d.kpis.length) return null; // ADM-9: the role may read none of the KPIs
  return <div className="x-card ad-kpis">{head}
    <p>{t('admin.kpipanel.5')}{' '}<bdi lang="en" dir="ltr">{d.period.from}</bdi>{' '}{t('admin.kpipanel.6')}{' '}<bdi lang="en" dir="ltr">{d.period.to}</bdi> ({d.period.days}{' '}{t('admin.kpipanel.7')}{' '}{fmtDate(d.generatedAt)}</p>
    <div className="ad-kpi-grid">{d.kpis.map(k => { const max = Math.max(1, ...k.series.map(p => p.value || 0)); const ar = KPI_AR[k.id] || {label: k.id, def: k.definition}; return <section key={k.id} className="ad-kpi" aria-labelledby={'kpi-' + k.id}>
      <h3 id={'kpi-' + k.id}>{ar.label}: <b>{k.totalSuppressed ? '—' : k.total.toLocaleString('en-US')}</b></h3>
      <p className="ad-kpi-def">{ar.def}</p>
      <p className="ad-kpi-src"><small>{t('admin.kpipanel.8')}{' '}<bdi lang="en" dir="ltr">{k.source}</bdi></small></p>
      <div className="ad-kpi-body">
        <div className="ad-kpi-chart" aria-hidden="true">{k.series.map(p => <i key={p.day} className={p.suppressed ? 'suppressed' : undefined} style={{height: p.suppressed ? '4%' : Math.round(p.value / max * 100) + '%'}} title={`${p.day}: ${kpiText(p.value, p.suppressed)}`}/>)}</div>
        <div className="ad-kpi-scroll" role="region" aria-label={t('admin.kpipanel.9', {v0: ar.label})} tabIndex={0}>
          <table className="ad-kpi-table"><caption className="ad-sr">{ar.label}{' '}{t('admin.kpipanel.10')}</caption><thead><tr><th scope="col">{t('admin.kpipanel.11')}</th><th scope="col">{t('admin.kpipanel.12')}</th></tr></thead>
            <tbody>{k.series.map(p => <tr key={p.day}><td lang="en" dir="ltr">{p.day}</td><td lang="en" dir="ltr">{kpiText(p.value, p.suppressed)}</td></tr>)}</tbody></table>
        </div>
      </div>
    </section>; })}</div>
  </div>;
}

function Overview({onAuthLost}) {
  const [d, setD] = useState(null), [err, setErr] = useState(''), [bs, setBs] = useState(null), [eng, setEng] = useState(null);
  const load = async () => { setErr(''); try { setD(await adminApi('overview')); } catch (e) { if (e.status === 401) onAuthLost(); else setErr(e.message); } };
  const loadEngines = () => adminApi('engines').then(setEng).catch(e => { if (e.status === 401) onAuthLost(); else setEng({error: e.message}); });
  useEffect(() => { load(); loadEngines(); adminApi('backup-status').then(setBs).catch(e => { if (e.status === 401) onAuthLost(); else setBs({configured: false, problem: 'unreadable'}); }); }, []);
  if (err) return <Notice kind="error">{err}</Notice>;
  if (!d) return <div className="ad-empty">{t('admin.overview.1')}</div>;
  // ADM-9: the server leaves out figures the role may not read; their cards are hidden, never shown as 0.
  const cards = [['Learners', d.users], [t('admin.overview.2'), d.activeEntitlements], [t('admin.overview.3'), d.verified], [t('admin.overview.4'), d.suspended], [t('admin.overview.5'), d.paidOrders], [t('admin.overview.6'), d.pendingOrders], [t('admin.overview.7'), d.refundedOrders], [t('admin.overview.8'), d.revenuePaidEGP?.toLocaleString('en-US')], [t('admin.overview.9'), d.openTickets], [t('admin.overview.10'), d.newLeads]].filter(([, v]) => v !== undefined);
  const tone = v => v === 'configured' || v === 'enforced' || v === true || v === 'postgres' || v === 'redis' ? 'good' : v === 'awaiting credentials' || v === false || v === 'open' ? 'warn' : 'neutral';
  const INTEGRATION = {storage: 'Storage', payments: t('admin.overview.11'), email: t('admin.overview.12'), ai: t('admin.overview.13'), rateLimit: t('admin.overview.14'), rooms: t('admin.overview.15'), auditKeyed: t('admin.overview.16'), accessEnforcement: t('admin.overview.17')};
  const VALUE = {configured: 'Configured', 'awaiting credentials': t('admin.overview.18'), enforced: 'Enforced', open: 'Open', true: 'Configured', false: t('admin.overview.19'), json: t('admin.overview.20'), postgres: 'PostgreSQL', memory: t('admin.overview.21'), redis: t('admin.overview.22')};
  return <div className="ad-stack">
    {d.configWarnings?.length > 0 && <div className="x-card ad-config"><h2>{t('admin.overview.23')}{d.configWarnings.length})</h2><p>{t('admin.overview.24')}</p><ul>{d.configWarnings.map(w => <li key={w.key}><code lang="en" dir="ltr">{w.key}</code> <span lang="en" dir="ltr">{w.message}</span></li>)}</ul></div>}
    {cards.length > 0 && <div className="ad-metrics">{cards.map(([l, v]) => <div className="ad-metric" key={l}><small>{l}</small><strong>{v}</strong></div>)}</div>}
    <KpiPanel onAuthLost={onAuthLost}/>
    <BackupCard status={bs}/>
    <EnginesCard data={eng} onRefresh={loadEngines}/>
    <div className="x-card"><h2><Activity size={20} aria-hidden="true"/>{' '}{t('admin.overview.25')}</h2><p>{t('admin.overview.26')}</p>
      <div className="ad-integrations">{Object.entries(d.integrations || {}).map(([k, v]) => <div key={k}><span>{INTEGRATION[k] || k}</span><Badge tone={tone(v)}>{VALUE[String(v)] || String(v)}</Badge></div>)}</div></div>
  </div>;
}

// ---------------------------------------------------------------- users
function UsersScreen({perms, onAuthLost}) {
  const [status, setStatus] = useState(''), [subscription, setSubscription] = useState(''), [verified, setVerified] = useState('');
  const list = useList('users', {status, subscription, verified}, onAuthLost);
  const [sel, setSel] = useState(null), [detail, setDetail] = useState(null), [picked, setPicked] = useState([]), [timeline, setTimeline] = useState(null); const [asLearner, setAsLearner] = useState(null);
  const act = useAction(onAuthLost);
  const selRef = useRef(null); useEffect(() => { selRef.current = sel; }, [sel]);
  useEffect(() => { setPicked([]); }, [status, subscription, verified]);
  const togglePick = id => setPicked(p => { if (p.includes(id)) return p.filter(x => x !== id); if (p.length >= 100) { act.setMsg({kind: 'error', text: t('admin.usersscreen.1')}); return p; } return [...p, id]; });
  const afterBulk = r => { if (r) { setPicked([]); list.reload(); if (sel) loadDetail(sel); } return !!r; };
  const loadTimeline = async id => { setTimeline('loading'); try { const tv = await adminApi('users/' + id + '/timeline'); setTimeline(cur => (cur === 'loading' && selRef.current === id ? tv : cur)); } catch (e) { if (e.status === 401) onAuthLost(); else setTimeline({error: e.message}); } };
  const loadDetail = async id => { setDetail(null); setTimeline(null); try { setDetail(await adminApi('users/' + id)); } catch (e) { if (e.status === 401) onAuthLost(); else act.setMsg({kind: 'error', text: e.message}); } };
  const open = u => { setSel(u.id); act.setMsg({kind: '', text: ''}); loadDetail(u.id); };
  const after = async r => { if (r) { await loadDetail(sel); list.reload(); } return !!r; };
  const u = detail?.user;
  return <div className="ad-split">
    <div className="ad-stack">
      <Toolbar q={list.q} setQ={list.setQ} onRefresh={list.reload}>
        <Select label={t('admin.usersscreen.2')} value={status} onChange={setStatus} options={{active: 'Active', suspended: 'Suspended'}}/>
        <Select label={t('admin.usersscreen.3')} value={subscription} onChange={setSubscription} options={{active: 'Active', none: 'None'}}/>
        <Select label={t('admin.usersscreen.4')} value={verified} onChange={setVerified} options={{true: 'Verified', false: t('admin.usersscreen.19')}}/>
      </Toolbar>
      <ListState list={list}/>
      {!sel && <Notice kind={act.msg.kind}>{act.msg.text}</Notice>}
      {picked.length > 0 && <div className="x-card ad-bulk" role="region" aria-label={t('admin.usersscreen.5')}><b aria-live="polite">{picked.length}{' '}{t('admin.usersscreen.6')}</b> <button type="button" className="ad-btn ghost" onClick={() => setPicked([])}>{t('admin.usersscreen.7')}</button>
        <div className="ad-actions">
          {perms.includes('users.write') && <><ReasonAction label={t('admin.usersscreen.8', {v0: picked.length})} tone="danger" confirmText="These learners will be blocked from signing in and their sessions will end. Continue?" busy={act.busy} onSubmit={b => act.run(() => adminApi('users/bulk/status', {method: 'POST', body: {ids: picked, status: 'suspended', reason: b.reason}}), r => t('admin.usersscreen.48', {v0: r.changed, v1: r.unchanged})).then(afterBulk)}/>
            <ReasonAction label={t('admin.usersscreen.9', {v0: picked.length})} busy={act.busy} onSubmit={b => act.run(() => adminApi('users/bulk/status', {method: 'POST', body: {ids: picked, status: 'active', reason: b.reason}}), r => t('admin.usersscreen.49', {v0: r.changed, v1: r.unchanged})).then(afterBulk)}/></>}
          {perms.includes('engines.write') && <ReasonAction label={t('admin.usersscreen.10', {v0: picked.length})} busy={act.busy} fields={[{name: 'title', label: 'Title', default: '', required: true}, {name: 'body', label: 'Message', default: '', required: true}]} onSubmit={b => act.run(() => adminApi('users/bulk/message', {method: 'POST', body: {ids: picked, title: b.title, body: b.body, reason: b.reason}}), r => t('admin.usersscreen.50', {v0: r.sent, v1: r.skipped})).then(afterBulk)}/>}
        </div></div>}
      {list.data && <><Table rowKey={r => r.id} selected={sel} onRow={open} rows={list.data.items} columns={[
        {key: 'pick', label: 'Select', render: r => <input type="checkbox" aria-label={t('admin.usersscreen.11', {v0: r.name})} checked={picked.includes(r.id)} onClick={e => e.stopPropagation()} onKeyDown={e => e.stopPropagation()} onChange={() => togglePick(r.id)}/>},
        {key: 'name', label: 'Name'}, {key: 'email', label: 'Email', ltr: true},
        {key: 'status', label: 'Status', render: r => r.status === 'suspended' ? <Badge tone="bad">{t('admin.usersscreen.12')}</Badge> : <Badge tone="good">{t('admin.usersscreen.13')}</Badge>},
        {key: 'subscription', label: 'Subscription', render: r => r.subscription?.active ? <Badge tone="good">{planName(r.subscription)}{' '}{t('admin.usersscreen.14')}{' '}{fmtDay(r.subscription.expiresAt)}</Badge> : <Badge>{t('admin.usersscreen.15')}</Badge>},
        {key: 'createdAt', label: t('admin.usersscreen.51'), render: r => fmtDay(r.createdAt)}]}/><Pager data={list.data} onPage={list.setPage}/></>}
    </div>
    <aside className="x-card ad-detail" aria-live="polite">
      {!sel ? <p>{t('admin.usersscreen.16')}</p> : !detail ? <p>{t('admin.usersscreen.17')}</p> : <>
        <h2>{u.name}</h2>
        <p lang="en" dir="ltr" className="ad-ltr">{u.email} · {u.phone}</p>
        <div className="ad-kv"><span>{t('admin.usersscreen.2')}</span>{u.status === 'suspended' ? <Badge tone="bad">{t('admin.usersscreen.12')}</Badge> : <Badge tone="good">{t('admin.usersscreen.13')}</Badge>}<span>{t('admin.usersscreen.4')}</span>{u.emailVerified ? <Badge tone="good">{t('admin.usersscreen.18')}</Badge> : <Badge tone="warn">{t('admin.usersscreen.19')}</Badge>}<span>{t('admin.usersscreen.3')}</span>{u.subscription ? <Badge tone={u.subscription.active ? 'good' : 'warn'}>{planName(u.subscription)} · {u.subscription.active ? 'Active' : 'Expired'} · {fmtDay(u.subscription.expiresAt)}{u.subscription.source && <> · {u.subscription.source === 'manual' ? t('admin.usersscreen.20') : 'Payment'}</>}</Badge> : <Badge>{t('admin.usersscreen.15')}</Badge>}<span>{t('admin.usersscreen.21')}</span><b>{detail.activeSessions}</b><span>{t('admin.usersscreen.22')}</span><b>{detail.learning.level || '—'}</b><span>{t('admin.usersscreen.23')}</span><b><bdi>{detail.learning.xp}{' '}{t('admin.usersscreen.24')}</bdi></b><span>{t('admin.usersscreen.25')}</span><b>{detail.learning.sessions}</b><span>{t('admin.usersscreen.26')}</span><b>{detail.learning.lastActive ? fmtDay(detail.learning.lastActive) : '—'}</b><span>{t('admin.usersscreen.27')}</span><b>{detail.learning.reviews} ({detail.learning.reviewsDue ?? 0}{' '}{t('admin.usersscreen.28')}</b></div>
        <h3>{t('admin.usersscreen.29')}</h3>{detail.recentActivity?.length ? detail.recentActivity.map((a, i) => <div className="ad-line" key={i}><span>{a.title}</span><span>{fmtDate(a.date)}</span><Badge tone={a.xp > 0 ? 'good' : 'neutral'}><bdi>+{a.xp}{' '}{t('admin.usersscreen.24')}</bdi></Badge></div>) : <p>{t('admin.usersscreen.30')}</p>}
        {detail.orders && <><h3>{t('admin.usersscreen.31')}</h3>{detail.orders.length ? detail.orders.map(o => <div className="ad-line" key={o.reference}><span lang="en" dir="ltr">{o.reference}</span><span>{planName(o)}{o.term ? ' · ' + (o.term === 'yearly' ? 'Yearly' : 'Monthly') : ''}</span><Badge>{ORDER_STATUS[o.status] || o.status}</Badge></div>) : <p>{t('admin.usersscreen.32')}</p>}</>}
        <h3>{t('admin.usersscreen.33')}</h3>{asLearner === u.id ? <AsLearnerView id={u.id} onClose={() => setAsLearner(null)} onAuthLost={onAuthLost}/> : <><p>{t('admin.usersscreen.34')}</p><button type="button" className="ad-btn ghost" onClick={() => setAsLearner(u.id)}>{t('admin.usersscreen.35')}</button></>}
        <h3>{t('admin.usersscreen.36')}</h3>{!timeline ? <button type="button" className="ad-btn ghost" onClick={() => loadTimeline(u.id)}>{t('admin.usersscreen.37')}</button> : timeline === 'loading' ? <p>{t('admin.usersscreen.17')}</p> : timeline.error ? <Notice kind="error">{timeline.error}</Notice> : <><ol className="ad-timeline" tabIndex={0} role="region" aria-label={t('admin.usersscreen.38')}>{timeline.items.map((x, i) => <li key={i}><span>{fmtDate(x.at)}</span><Badge tone={x.type === 'order' ? 'warn' : x.type === 'reward' ? 'good' : 'neutral'}>{x.type}</Badge><span>{x.title}</span><small>{x.detail}</small></li>)}</ol>{timeline.ordersHidden && <p><small>{t('admin.usersscreen.39')}</small></p>}</>}
        <h3>{t('admin.usersscreen.40')}</h3>{detail.tickets.length ? detail.tickets.map(tv => <div className="ad-line" key={tv.reference}><span lang="en" dir="ltr">{tv.reference}</span><span>{tv.subject}</span><Badge>{TICKET_STATUS[tv.status] || tv.status}</Badge></div>) : <p>{t('admin.usersscreen.41')}</p>}
        <Notice kind={act.msg.kind}>{act.msg.text}</Notice>
        {(perms.includes('users.write') || perms.includes('orders.write')) && <div className="ad-actions">
          {perms.includes('users.write') && <>
            {u.status === 'suspended'
              ? <ReasonAction label={t('admin.usersscreen.42')} busy={act.busy} onSubmit={b => act.run(() => adminApi(`users/${u.id}/status`, {method: 'PATCH', body: {status: 'active', reason: b.reason}}), t('admin.usersscreen.52')).then(after)}/>
              : <ReasonAction label={t('admin.usersscreen.43')} tone="danger" confirmText="The learner will be blocked from signing in and their sessions will end. Continue?" busy={act.busy} onSubmit={b => act.run(() => adminApi(`users/${u.id}/status`, {method: 'PATCH', body: {status: 'suspended', reason: b.reason}}), t('admin.usersscreen.53')).then(after)}/>}
            <ReasonAction label={t('admin.usersscreen.44')} busy={act.busy} onSubmit={b => act.run(() => adminApi(`users/${u.id}/revoke-sessions`, {method: 'POST', body: b}), r => t('admin.usersscreen.54', {v0: r.revoked})).then(after)}/>
            {!u.emailVerified && <ReasonAction label={t('admin.usersscreen.45')} busy={act.busy} onSubmit={b => act.run(() => adminApi(`users/${u.id}/verify-email`, {method: 'POST', body: b}), t('admin.usersscreen.55')).then(after)}/>}
          </>}
          {perms.includes('orders.write') && <>
            <ReasonAction label={t('admin.usersscreen.46')} busy={act.busy} fields={[{name: 'plan', label: 'Plan', options: PLAN_NAMES, default: 'essential'}, {name: 'days', label: t('admin.usersscreen.56'), type: 'number', default: '30', minValue: 1, maxValue: 400, required: true}]} onSubmit={b => act.run(() => adminApi(`users/${u.id}/entitlements`, {method: 'POST', body: {...b, days: Number(b.days)}}), t('admin.usersscreen.57')).then(after)}/>
            <ReasonAction label={t('admin.coachmessages.3')} busy={act.busy} fields={[{name: 'amount', label: t('admin.coachmessages.2'), type: 'number', default: '100', minValue: 1, maxValue: 10000, required: true}]} onSubmit={b => act.run(() => adminApi(`users/${u.id}/coach-messages`, {method: 'POST', body: {...b, amount: Number(b.amount)}, reasonHint: t('admin.coachmessages.4')}), t('admin.coachmessages.5')).then(after)}/>
            {u.subscription && <ReasonAction label={t('admin.usersscreen.47')} tone="danger" confirmText="The learner will lose access immediately. Continue?" busy={act.busy} onSubmit={b => act.run(() => adminApi(`users/${u.id}/entitlements/English`, {method: 'DELETE', body: b}), t('admin.usersscreen.58')).then(after)}/>}
          </>}
        </div>}
      </>}
    </aside>
  </div>;
}

// ---------------------------------------------------------------- orders
function OrdersScreen({perms, onAuthLost}) {
  const [status, setStatus] = useState(''), [plan, setPlan] = useState('');
  const list = useList('orders', {status, plan}, onAuthLost);
  const [sel, setSel] = useState(null);
  const act = useAction(onAuthLost);
  const o = list.data?.items.find(x => x.reference === sel);
  const after = r => { if (r) list.reload(); return !!r; };
  return <div className="ad-split">
    <div className="ad-stack">
      <Toolbar q={list.q} setQ={list.setQ} onRefresh={list.reload}>
        <Select label={t('admin.ordersscreen.1')} value={status} onChange={setStatus} options={ORDER_STATUS}/>
        <Select label={t('admin.ordersscreen.2')} value={plan} onChange={setPlan} options={PLAN_NAMES}/>
      </Toolbar>
      <ListState list={list}/>
      {list.data && <><Table rowKey={r => r.reference} selected={sel} onRow={r => { setSel(r.reference); act.setMsg({kind: '', text: ''}); }} rows={list.data.items} columns={[
        {key: 'reference', label: 'Reference', ltr: true}, {key: 'customer', label: 'Customer', render: r => r.customer?.email || <span>{t('admin.ordersscreen.3')}</span>, ltr: true},
        {key: 'plan', label: 'Plan', render: r => `${planName(r)}${r.term ? ' · ' + (r.term === 'yearly' ? 'Yearly' : 'Monthly') : ''}`},
        {key: 'amount', label: 'Amount', render: r => money(r)}, {key: 'status', label: 'Status', render: r => <Badge tone={r.status === 'paid' ? 'good' : r.status === 'refunded' || r.status === 'failed' ? 'bad' : 'warn'}>{ORDER_STATUS[r.status] || r.status}</Badge>},
        {key: 'createdAt', label: 'Date', render: r => fmtDay(r.createdAt)}]}/><Pager data={list.data} onPage={list.setPage}/></>}
    </div>
    <aside className="x-card ad-detail" aria-live="polite">
      {!o ? <p>{t('admin.ordersscreen.4')}</p> : <>
        <h2 lang="en" dir="ltr" className="ad-ltr">{o.reference}</h2>
        <div className="ad-kv"><span>{t('admin.ordersscreen.5')}</span><b lang="en" dir="ltr">{o.customer?.email || '—'}</b><span>{t('admin.ordersscreen.6')}</span><b>{o.amount}{' '}{t('admin.ordersscreen.7')}</b><span>{t('admin.ordersscreen.1')}</span><Badge>{ORDER_STATUS[o.status] || o.status}</Badge><span>{t('admin.ordersscreen.8')}</span><b>{fmtDate(o.createdAt)}</b><span>{t('admin.ordersscreen.9')}</span><b>{fmtDate(o.paidAt)}</b><span>{t('admin.ordersscreen.10')}</span><b>{fmtDay(o.expiresAt)}</b>{o.manualPaymentReference && <><span>{t('admin.ordersscreen.11')}</span><b lang="en" dir="ltr">{o.manualPaymentReference}</b></>}{o.paymobOrderId && <><span>{t('admin.ordersscreen.12')}</span><b lang="en" dir="ltr">{o.paymobOrderId}</b></>}{o.transactionId && <><span>{t('admin.ordersscreen.13')}</span><b lang="en" dir="ltr">{o.transactionId}</b></>}{o.refundedAt && <><span>{t('admin.ordersscreen.14')}</span><b>{fmtDate(o.refundedAt)}</b></>}</div>
        <Notice kind={act.msg.kind}>{act.msg.text}</Notice>
        {perms.includes('orders.write') && <div className="ad-actions">
          {o.status === 'pending_contact' && <ReasonAction label={t('admin.ordersscreen.15')} busy={act.busy} fields={[{name: 'paymentReference', label: t('admin.ordersscreen.18'), required: true, min: 6}]} confirmText="Make sure you checked the payment in the bank/merchant records. Continue?" onSubmit={b => act.run(() => adminApi(`orders/${o.reference}/activate`, {method: 'POST', body: b}), t('admin.ordersscreen.19')).then(after)}/>}
          {o.status === 'paid' && <ReasonAction label={t('admin.ordersscreen.16')} tone="danger" confirmText="The linked subscription will be revoked. The money is returned from the payment gateway dashboard. Continue?" busy={act.busy} onSubmit={b => act.run(() => adminApi(`orders/${o.reference}/refund`, {method: 'POST', body: b}), r => r.pending ? t('admin.ordersscreen.20') : r.notice).then(after)}/>}
          {!['pending_contact', 'paid'].includes(o.status) && <p>{t('admin.ordersscreen.17')}</p>}
        </div>}
      </>}
    </aside>
  </div>;
}

// ---------------------------------------------------------------- support
function SupportScreen({perms, onAuthLost}) {
  const [status, setStatus] = useState(''), [category, setCategory] = useState('');
  const list = useList('support', {status, category}, onAuthLost);
  const [sel, setSel] = useState(null), [edit, setEdit] = useState({status: '', resolution: ''});
  const act = useAction(onAuthLost);
  const tv = list.data?.items.find(x => x.reference === sel);
  useEffect(() => { if (tv) setEdit({status: tv.status, resolution: tv.resolution || ''}); }, [sel]);
  return <div className="ad-split">
    <div className="ad-stack">
      <Toolbar q={list.q} setQ={list.setQ} onRefresh={list.reload}><Select label={t('admin.supportscreen.1')} value={status} onChange={setStatus} options={TICKET_STATUS}/><Select label={t('admin.supportscreen.2')} value={category} onChange={setCategory} options={CATEGORY}/></Toolbar>
      <ListState list={list}/>
      {list.data && <><Table rowKey={r => r.reference} selected={sel} onRow={r => { setSel(r.reference); act.setMsg({kind: '', text: ''}); }} rows={list.data.items} columns={[
        {key: 'reference', label: 'Reference', ltr: true}, {key: 'subject', label: 'Subject'}, {key: 'category', label: 'Type', render: r => CATEGORY[r.category] || r.category},
        {key: 'status', label: 'Status', render: r => <Badge tone={r.status === 'open' ? 'warn' : r.status === 'resolved' || r.status === 'closed' ? 'good' : 'neutral'}>{TICKET_STATUS[r.status] || r.status}</Badge>}, {key: 'createdAt', label: 'Date', render: r => fmtDay(r.createdAt)}]}/><Pager data={list.data} onPage={list.setPage}/></>}
    </div>
    <aside className="x-card ad-detail" aria-live="polite">
      {!tv ? <p>{t('admin.supportscreen.3')}</p> : <>
        <h2>{tv.subject}</h2><p lang="en" dir="ltr" className="ad-ltr">{tv.reference} · {tv.customer?.email || <span>{t('admin.supportscreen.4')}</span>}</p>
        <div className="ad-message">{tv.message}</div>
        <Notice kind={act.msg.kind}>{act.msg.text}</Notice>
        {perms.includes('support.write') ? <form className="ad-reason" onSubmit={async e => { e.preventDefault(); const r = await act.run(() => adminApi('support/' + tv.reference, {method: 'PATCH', body: edit}), t('admin.supportscreen.7')); if (r) list.reload(); }}>
          <label><span>{t('admin.supportscreen.1')}</span><select value={edit.status} onChange={e => setEdit({...edit, status: e.target.value})}>{Object.entries(TICKET_STATUS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
          <label><span>{t('admin.supportscreen.5')}</span><textarea rows={4} maxLength={800} value={edit.resolution} onChange={e => setEdit({...edit, resolution: e.target.value})}/></label>
          <button className="ad-btn primary" type="submit" disabled={act.busy}>{act.busy ? 'Saving…' : 'Save'}</button>
        </form> : tv.resolution && <p><b>{t('admin.supportscreen.6')}</b> {tv.resolution}</p>}
      </>}
    </aside>
  </div>;
}

// ---------------------------------------------------------------- leads
function LeadsScreen({perms, onAuthLost}) {
  const [status, setStatus] = useState(''), [kind, setKind] = useState('');
  const list = useList('leads', {status, kind}, onAuthLost);
  const [sel, setSel] = useState(null), [edit, setEdit] = useState({status: 'new', note: ''});
  const act = useAction(onAuthLost);
  const l = list.data?.items.find(x => x.reference === sel);
  useEffect(() => { if (l) setEdit({status: l.status || 'new', note: ''}); }, [sel]);
  return <div className="ad-split">
    <div className="ad-stack">
      <Toolbar q={list.q} setQ={list.setQ} onRefresh={list.reload}><Select label={t('admin.leadsscreen.1')} value={status} onChange={setStatus} options={LEAD_STATUS}/><Select label={t('admin.leadsscreen.2')} value={kind} onChange={setKind} options={KIND}/></Toolbar>
      <ListState list={list}/>
      {list.data && <><Table rowKey={r => r.reference} selected={sel} onRow={r => { setSel(r.reference); act.setMsg({kind: '', text: ''}); }} rows={list.data.items} columns={[
        {key: 'name', label: 'Name'}, {key: 'email', label: 'Email', ltr: true}, {key: 'kind', label: 'Type', render: r => KIND[r.kind] || r.kind}, {key: 'language', label: 'Language'},
        {key: 'status', label: 'Status', render: r => <Badge tone={r.status === 'new' ? 'warn' : r.status === 'converted' ? 'good' : 'neutral'}>{LEAD_STATUS[r.status] || r.status}</Badge>}, {key: 'createdAt', label: 'Date', render: r => fmtDay(r.createdAt)}]}/><Pager data={list.data} onPage={list.setPage}/></>}
    </div>
    <aside className="x-card ad-detail" aria-live="polite">
      {!l ? <p>{t('admin.leadsscreen.3')}</p> : <>
        <h2>{l.name}</h2><p lang="en" dir="ltr" className="ad-ltr">{l.email} · {l.phone}</p>
        <div className="ad-kv"><span>{t('admin.leadsscreen.4')}</span><b lang="en" dir="ltr">{l.reference}</b><span>{t('admin.leadsscreen.2')}</span><b>{KIND[l.kind] || l.kind}</b><span>{t('admin.leadsscreen.5')}</span><b>{l.language}</b>{l.company && <><span>{t('admin.leadsscreen.6')}</span><b>{l.company}</b></>}{l.plan && <><span>{t('admin.leadsscreen.7')}</span><b>{l.plan} · {l.term}</b></>}{l.groupSize && <><span>{t('admin.leadsscreen.8')}</span><b>{l.groupSize}</b></>}{l.preferredDate && <><span>{t('admin.leadsscreen.9')}</span><b>{l.preferredDate} {l.preferredTime}{' '}{t('admin.leadsscreen.10')}</b></>}<span>{t('admin.leadsscreen.11')}</span><b>{fmtDate(l.createdAt)}</b></div>
        {l.message && <div className="ad-message">{l.message}</div>}
        {l.notes?.length > 0 && <><h3>{t('admin.leadsscreen.12')}</h3>{l.notes.map((n, i) => <div className="ad-line" key={i}><span>{fmtDate(n.at)}</span><span>{n.text}</span></div>)}</>}
        <Notice kind={act.msg.kind}>{act.msg.text}</Notice>
        {perms.includes('leads.write') && <form className="ad-reason" onSubmit={async e => { e.preventDefault(); const r = await act.run(() => adminApi('leads/' + l.reference, {method: 'PATCH', body: edit}), t('admin.leadsscreen.14')); if (r) { setEdit({...edit, note: ''}); list.reload(); } }}>
          <label><span>{t('admin.leadsscreen.1')}</span><select value={edit.status} onChange={e => setEdit({...edit, status: e.target.value})}>{Object.entries(LEAD_STATUS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
          <label><span>{t('admin.leadsscreen.13')}</span><textarea rows={3} maxLength={1000} value={edit.note} onChange={e => setEdit({...edit, note: e.target.value})}/></label>
          <button className="ad-btn primary" type="submit" disabled={act.busy}>{act.busy ? 'Saving…' : 'Save'}</button>
        </form>}
      </>}
    </aside>
  </div>;
}

// ---------------------------------------------------------------- audit
function AuditScreen({onAuthLost}) {
  const [event, setEvent] = useState(''), [actorType, setActorType] = useState('');
  const list = useList('audit', {event, actorType}, onAuthLost);
  const act = useAction(onAuthLost);
  const [verify, setVerify] = useState(null);
  const events = Object.fromEntries((list.data?.events || []).map(e => [e, e]));
  return <div className="ad-stack">
    <div className="x-card ad-verify"><div><h2><BadgeCheck size={20} aria-hidden="true"/>{' '}{t('admin.auditscreen.1')}</h2><p>{t('admin.auditscreen.2')}</p></div>
      <button type="button" className="ad-btn primary" disabled={act.busy} onClick={async () => setVerify(await act.run(() => adminApi('audit/verify'), r => r.ok ? t('admin.auditscreen.11') : t('admin.auditscreen.12')))}>{act.busy ? 'Verifying…' : t('admin.auditscreen.3')}</button>
      {verify && <div className={'ad-verify-result ' + (verify.ok ? 'good' : 'bad')}>{verify.ok ? <>{t('admin.auditscreen.4')}{' '}{verify.checked}{' '}{t('admin.auditscreen.5')}{verify.keyed ? ' with a secret key' : ' (no secret key: set AUDIT_HMAC_KEY)'}{verify.legacy ? ` · ${verify.legacy} old unlinked entries` : ''}</> : <>{t('admin.auditscreen.6')}{verify.brokenAt}: <span lang="en" dir="ltr">{verify.reason}</span></>}</div>}
      {act.msg.kind === 'error' && <Notice kind="error">{act.msg.text}</Notice>}
    </div>
    <Toolbar q={list.q} setQ={list.setQ} onRefresh={list.reload}><Select label={t('admin.auditscreen.7')} value={event} onChange={setEvent} options={events}/><Select label={t('admin.auditscreen.8')} value={actorType} onChange={setActorType} options={{admin: 'Admin', user: 'Learner', system: 'System', cli: t('admin.auditscreen.13'), 'legacy-token': t('admin.auditscreen.14')}}/></Toolbar>
    <ListState list={list}/>
    {list.data && <><Table rowKey={r => r.id} rows={list.data.items} columns={[
      {key: 'seq', label: '#', render: r => r.seq || '—'}, {key: 'at', label: 'Time', render: r => fmtDate(r.at)}, {key: 'event', label: 'Event', ltr: true},
      {key: 'actor', label: 'Actor', ltr: true, render: r => r.actorLabel}, {key: 'target', label: 'Target', ltr: true, render: r => r.target ? `${r.target.type}:${String(r.target.id).slice(0, 14)}` : '—'},
      {key: 'meta', label: 'Details', render: r => <bdi className="ad-meta" lang="en" dir="ltr">{auditMetaText(r.meta)}</bdi>},
      {key: 'chained', label: 'Linked', render: r => r.chained ? <Badge tone="good">{t('admin.auditscreen.9')}</Badge> : <Badge>{t('admin.auditscreen.10')}</Badge>}]}/><Pager data={list.data} onPage={list.setPage}/></>}
  </div>;
}

// ---------------------------------------------------------------- settings and feature flags (ADM-7), read-only
// Real values from GET /api/admin/settings. The env switches are never changed here; the live-AI switch is changed
// on the AI usage screen when this console has it. A failed load shows the error.
const ENV_LABEL = {ACCESS_ENFORCEMENT: t('admin.env_label.1'), REQUIRE_VERIFIED_EMAIL: t('admin.env_label.2'), ADMIN_REQUIRE_MFA: t('admin.env_label.3'), ADMIN_LEGACY_TOKEN: t('admin.env_label.4')};
// What each raw value means, in Arabic. auto = enforced (a subscription is required); open = paid content open to all.
const VALUE_AR = {
  ACCESS_ENFORCEMENT: {auto: t('admin.value_ar.1'), enforced: t('admin.value_ar.2'), open: t('admin.value_ar.3')},
  REQUIRE_VERIFIED_EMAIL: {true: t('admin.value_ar.4'), false: t('admin.value_ar.5')},
  ADMIN_REQUIRE_MFA: {true: t('admin.value_ar.6'), false: t('admin.value_ar.5')},
  ADMIN_LEGACY_TOKEN: {true: t('admin.value_ar.7'), false: 'Off'},
};
const flagText = (key, v) => VALUE_AR[key]?.[String(v)] || (v === true ? 'Configured' : v === false ? t('admin.flagtext.1') : String(v));
const RISK_LABEL = {good: 'Safe', warn: t('admin.risk_label.1'), bad: t('admin.risk_label.2')};
// ---------------------------------------------------------------- price book (ADM-14)
// GET /api/admin/prices: prices in force and the history. A change is a new price with an effective date
// (prices.write, owner only by default; password re-entry and a reason). Orders keep the price they were made with.
const TERM_AR = {monthly: 'Monthly', yearly: 'Yearly', once: t('admin.pricesscreen.23')};
const egp = (minor, currency = 'EGP') => currency === 'EGP' ? (minor / 100).toLocaleString('en-US') + ' EGP' : moneyText(minor, currency);
function PricesScreen({perms, onAuthLost}) {
  const [d, setD] = useState(null), [err, setErr] = useState('');
  const [form, setForm] = useState({plan: 'essential', term: 'monthly', currency: 'EGP', pounds: '', effectiveFrom: ''});
  const act = useAction(onAuthLost);
  const load = useCallback(async () => { setErr(''); setD(null); try { setD(await adminApi('prices')); } catch (e) { if (e.status === 401) onAuthLost(); else setErr(e.message); } }, [onAuthLost]);
  useEffect(() => { load(); }, [load]);
  const canWrite = perms.includes('prices.write');
  const save = async e => {
    e.preventDefault();
    const body = {plan: form.plan, term: form.term, currency: form.currency, amountMinor: Math.round(Number(form.pounds) * 100), ...(form.effectiveFrom && {effectiveFrom: new Date(form.effectiveFrom).toISOString()})};
    const r = await act.run(() => adminApi('prices', {method: 'POST', body, reasonHint: t('admin.pricesscreen.1')}), t('admin.pricesscreen.2'));
    if (r) { setForm(f => ({...f, pounds: '', effectiveFrom: ''})); load(); }
  };
  if (err) return <ErrorState message={err} onRetry={load}/>;
  if (!d) return <LoadingState/>;
  const PLAN_AR = Object.fromEntries([...d.catalog.current.doc.plans.map(p => [p.id, p.name.en]), ...d.products.map(p => [p.id, p.name.en])]), once = d.products.some(p => p.id === form.plan);
  const use2026 = async () => { if (await act.run(() => adminApi('prices/2026', {method: 'POST', body: {}, reasonHint: t('admin.pricesscreen.26')}), t('admin.pricesscreen.27'))) load(); };
  const panel = {d, act, call: adminApi, reload: load, canWrite, Notice};
  return <div className="ad-stack">
    <div className="x-card"><h2><Banknote size={20} aria-hidden="true"/>{' '}{t('admin.pricesscreen.3')}</h2>
      <p>{t('admin.pricesscreen.4')}</p>
      <Table rowKey={r => r.id} rows={d.all} columns={[
        {key: 'plan', label: 'Plan', render: r => PLAN_AR[r.plan] || r.plan}, {key: 'term', label: 'Term', render: r => TERM_AR[r.term] || r.term},
        {key: 'amount', label: 'Price', ltr: true, render: r => egp(r.amountMinor, r.currency)}, {key: 'from', label: t('admin.pricesscreen.19'), render: r => fmtDate(r.effectiveFrom)}]}/>
    </div>
    {canWrite ? <form className="x-card ad-form" onSubmit={save}><h2>{t('admin.pricesscreen.5')}</h2>
      <div className="ad-row">
        <label className="ad-filter"><span>{t('admin.pricesscreen.6')}</span><select value={form.plan} onChange={e => setForm({...form, plan: e.target.value, term: d.products.some(p => p.id === e.target.value) ? 'once' : form.term === 'once' ? 'monthly' : form.term})}>{Object.entries(PLAN_AR).filter(([id]) => id !== 'free').map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select></label>
        <label className="ad-filter"><span>{t('admin.pricesscreen.9')}</span><select value={form.term} onChange={e => setForm({...form, term: e.target.value})}>{once ? <option value="once">{TERM_AR.once}</option> : <><option value="monthly">{t('admin.pricesscreen.10')}</option><option value="yearly">{t('admin.pricesscreen.11')}</option></>}</select></label>
        {d.multiCurrency && <label className="ad-filter"><span>{t('admin.pricesscreen.21')}</span><select value={form.currency} onChange={e => setForm({...form, currency: e.target.value})}><option>EGP</option><option>USD</option></select></label>}
        <label className="ad-filter"><span>{form.currency === 'USD' ? t('admin.pricesscreen.22') : t('admin.pricesscreen.12')}</span><input type="number" min={form.currency === 'USD' ? '0.5' : '1'} step={form.currency === 'USD' ? '0.01' : '1'} required value={form.pounds} onChange={e => setForm({...form, pounds: e.target.value})}/></label>
        <label className="ad-filter"><span>{t('admin.pricesscreen.13')}</span><input type="datetime-local" value={form.effectiveFrom} onChange={e => setForm({...form, effectiveFrom: e.target.value})}/></label>
      </div>
      <button type="submit" className="ad-btn primary" disabled={act.busy || !form.pounds}>{t('admin.pricesscreen.14')}</button>
      {/* Always-mounted live region, so the save result is announced (a region added with its text is often missed). */}
      <div className="ad-live" aria-live="polite" aria-atomic="true" data-testid="prices-live"><Notice kind={act.msg.kind} live={false}>{act.msg.text}</Notice></div>
    </form> : <p><small>{t('admin.pricesscreen.15')}{' '}<bdi lang="en" dir="ltr">{t('admin.pricesscreen.16')}</bdi>{' '}{t('admin.pricesscreen.17')}</small></p>}
    {canWrite && <div className="x-card"><h2>{t('admin.pricesscreen.24')}</h2><p>{t('admin.pricesscreen.25')}</p><button type="button" className="ad-btn" disabled={act.busy} onClick={use2026}>{t('admin.pricesscreen.24')}</button></div>}
    <PlansEditor key={d.catalog.current.version} {...panel}/>
    <CurrenciesPanel key={d.currencies.map(c => c.updatedAt).join()} {...panel}/>
    <div className="x-card"><h2>{t('admin.pricesscreen.18')}</h2>
      <Table rowKey={r => r.id} rows={d.history} columns={[
        {key: 'plan', label: 'Plan', render: r => `${PLAN_AR[r.plan] || r.plan} · ${TERM_AR[r.term] || r.term}`}, {key: 'amount', label: 'Price', ltr: true, render: r => egp(r.amountMinor, r.currency)},
        {key: 'from', label: t('admin.pricesscreen.20'), render: r => fmtDate(r.effectiveFrom)}, {key: 'reason', label: 'Reason', render: r => <bdi>{r.reason}</bdi>}]}/>
    </div>
  </div>;
}

// ---------------------------------------------------------------- learning quality (ADM-12)
// GET /api/admin/learning-quality: aggregates only. A hidden small count (1-4 learners) is shown as "<5", never as a
// number; a failed load shows the error with a retry, never zeros.
const count = c => c?.suppressed ? '<5' : (c?.value ?? 0).toLocaleString('en-US');
const pct = v => v == null ? '—' : Math.round(v * 100) + '%';
function LearningQualityScreen({onAuthLost}) {
  const [d, setD] = useState(null), [err, setErr] = useState(''), [days, setDays] = useState(30);
  const load = useCallback(async () => { setErr(''); setD(null); try { setD(await adminApi('learning-quality?' + qs({days}))); } catch (e) { if (e.status === 401) onAuthLost(); else setErr(e.message); } }, [days, onAuthLost]);
  useEffect(() => { load(); }, [load]);
  const head = <div className="ad-toolbar"><label className="ad-filter"><span>{t('admin.learningqualityscreen.1')}</span><select value={days} onChange={e => setDays(Number(e.target.value))}>{[7, 30, 90].map(n => <option key={n} value={n}>{n === 7 ? t('admin.learningqualityscreen.2') : t('admin.learningqualityscreen.3', {v0: n})}</option>)}</select></label><button type="button" className="ad-icon" onClick={load} title={t('admin.learningqualityscreen.4')} aria-label={t('admin.learningqualityscreen.4')}><RefreshCw size={16}/></button></div>;
  if (err) return <div className="ad-stack">{head}<ErrorState message={err} onRetry={load}/></div>;
  if (!d) return <div className="ad-stack">{head}<LoadingState/></div>;
  return <div className="ad-stack">
    {head}
    <div className="x-card"><h2><GraduationCap size={20} aria-hidden="true"/>{' '}{t('admin.learningqualityscreen.5')}</h2>
      <p>{t('admin.learningqualityscreen.6')}{' '}<bdi lang="en" dir="ltr">{d.period.from}</bdi>{' '}{t('admin.learningqualityscreen.7')}{' '}<bdi lang="en" dir="ltr">{d.period.to}</bdi>{' '}{t('admin.learningqualityscreen.8')}{' '}<b>{count(d.activeLearners)}</b>{' '}{t('admin.learningqualityscreen.9')}{' '}{fmtDate(d.generatedAt)}</p>
      <p><small>{t('admin.learningqualityscreen.10')}{' '}{d.suppressBelow}{' '}{t('admin.learningqualityscreen.11')}</small></p>
    </div>
    <div className="x-card"><h2>{t('admin.learningqualityscreen.12')}</h2>
      <p><small>{t('admin.learningqualityscreen.13')}{' '}{d.idleDays}{' '}{t('admin.learningqualityscreen.14')}</small></p>
      <Table rowKey={r => r.ref} rows={d.lessons} empty={t('admin.learningqualityscreen.15')} columns={[
        {key: 'ref', label: 'Lesson', ltr: true, render: r => r.ref === 'other' ? 'other' : r.ref}, {key: 'learners', label: 'Completed', render: r => count(r.learners)},
        {key: 'completionShare', label: t('admin.learningqualityscreen.26'), render: r => pct(r.completionShare)}, {key: 'stopped', label: t('admin.learningqualityscreen.27'), render: r => r.stopped == null ? '--' : count(r.stopped)},
        {key: 'dropOffShare', label: t('admin.learningqualityscreen.28'), render: r => !d.dropOffAvailable ? '--' : pct(r.dropOffShare)}]}/>
      {!d.dropOffAvailable && <p><small>{t('admin.learningqualityscreen.16')}{' '}{d.minDropOffDays}{' '}{t('admin.learningqualityscreen.17')}{' '}{d.idleDays}{' '}{t('admin.learningqualityscreen.18')}</small></p>}
    </div>
    <div className="x-card"><h2>{t('admin.learningqualityscreen.19')}</h2>
      <p><small>{t('admin.learningqualityscreen.20')}</small></p>
      <Table rowKey={r => r.id} rows={d.questions} columns={[
        {key: 'id', label: 'Question', ltr: true, render: r => <span title={r.question}>{r.id} · {r.level} · {r.skill}</span>}, {key: 'learners', label: 'Learners', render: r => count(r.learners)},
        {key: 'attempts', label: 'Attempts', render: r => r.attempts ?? '—'}, {key: 'correctShare', label: t('admin.learningqualityscreen.29'), render: r => r.shareSuppressed ? 'Hidden (<5)' : pct(r.correctShare)}]}/>
    </div>
    <div className="x-card"><h2>{t('admin.learningqualityscreen.21')}</h2>
      <p><small>{t('admin.learningqualityscreen.22')}{' '}{d.suppressBelow}{' '}{t('admin.learningqualityscreen.23')}{d.repeatedErrors.hiddenWords > 0 && <>{' '}{t('admin.learningqualityscreen.24')}{' '}{d.repeatedErrors.hiddenWords}</>}.</small></p>
      <Table rowKey={r => r.word} rows={d.repeatedErrors.words} empty={t('admin.learningqualityscreen.25')} columns={[
        {key: 'word', label: 'Word', ltr: true}, {key: 'learners', label: 'Learners', render: r => count(r.learners)}, {key: 'lapses', label: t('admin.learningqualityscreen.30'), render: r => r.lapses}]}/>
    </div>
  </div>;
}

function SettingsScreen({onAuthLost, openTab}) {
  const [d, setD] = useState(null), [err, setErr] = useState('');
  const load = useCallback(async () => { setErr(''); setD(null); try { setD(await adminApi('settings')); } catch (e) { if (e.status === 401) onAuthLost(); else setErr(e.message); } }, [onAuthLost]);
  useEffect(() => { load(); }, [load]);
  if (err) return <Notice kind="error">{err}</Notice>;
  if (!d) return <div className="ad-empty">{t('admin.settingsscreen.1')}</div>;
  const hasAiScreen = TABS.some(tv => tv.id === 'ai');
  return <div className="ad-stack">
    <div className="x-card"><h2>{t('admin.settingsscreen.2')}</h2>
      <p>{t('admin.settingsscreen.3')}</p>
      <Table rowKey={r => r.key} rows={d.env} columns={[
        {key: 'label', label: 'Setting', render: r => ENV_LABEL[r.key] || r.key}, {key: 'key', label: 'Name', ltr: true},
        {key: 'value', label: t('admin.settingsscreen.9'), render: r => <><Badge tone={r.risk}>{RISK_LABEL[r.risk]}</Badge> {flagText(r.key, r.value)} <bdi lang="en" dir="ltr">({String(r.value)})</bdi></>},
        {key: 'default', label: 'Default', render: r => flagText(r.key, r.default)}, {key: 'source', label: 'Source', render: () => t('admin.settingsscreen.10')}]}/>
      <p><small>{t('admin.settingsscreen.4')}</small></p>
    </div>
    <div className="x-card"><h2>{t('admin.settingsscreen.5')}</h2>
      <Table rowKey={r => r.key} rows={d.runtime} columns={[
        {key: 'key', label: 'Name', ltr: true}, {key: 'value', label: 'Status', render: r => r.key === 'ai_live_off' ? (r.value ? <Badge tone="bad">{t('admin.settingsscreen.6')}</Badge> : <Badge tone="good">{t('admin.settingsscreen.7')}</Badge>) : flagText(r.key, r.value)},
        {key: 'changedAt', label: t('admin.settingsscreen.11'), render: r => fmtDate(r.changedAt)},
        {key: 'where', label: 'Change', render: r => r.changedIn === 'ai' && hasAiScreen ? <button type="button" className="ad-btn" onClick={() => openTab('ai')}>{t('admin.settingsscreen.8')}</button> : t('admin.settingsscreen.12')}]}/>
    </div>
  </div>;
}

// ---------------------------------------------------------------- AI usage and the live-AI switch (ADM-13)
// Real numbers from GET /api/admin/ai-usage. A failed load shows the error, never zeros. Cost is shown only when a
// price is configured (otherwise the server's estimate is 0 by design and the screen says "no price set").
const usd = (micro, priced) => priced ? '$' + (micro / 1e6).toFixed(4) : '—';
const PLAN_LABEL = {essential: 'Essential', plus: 'Plus'};
function AiUsageScreen({perms, onAuthLost}) {
  const [d, setD] = useState(null), [err, setErr] = useState(''), [days, setDays] = useState(7);
  const act = useAction(onAuthLost);
  const load = useCallback(async () => { setErr(''); setD(null); try { setD(await adminApi('ai-usage?' + qs({days}))); } catch (e) { if (e.status === 401) onAuthLost(); else setErr(e.message); } }, [days, onAuthLost]);
  useEffect(() => { load(); }, [load]);
  const canSwitch = perms.includes('ai.write');
  const toggle = async off => {
    if (off && !confirm(t('admin.aiusagescreen.1'))) return;
    const r = await act.run(() => adminApi('ai/live', {method: 'POST', body: {off}, reasonHint: t('admin.aiusagescreen.2')}), off ? t('admin.aiusagescreen.3') : t('admin.aiusagescreen.4'));
    if (r) load();
  };
  const head = <div className="ad-toolbar"><label className="ad-filter"><span>{t('admin.aiusagescreen.5')}</span><select value={days} onChange={e => setDays(Number(e.target.value))}>{[1, 7, 30, 90].map(n => <option key={n} value={n}>{n === 1 ? 'Day' : n === 7 ? t('admin.aiusagescreen.6') : t('admin.aiusagescreen.7', {v0: n})}</option>)}</select></label><button type="button" className="ad-icon" onClick={load} title={t('admin.aiusagescreen.8')} aria-label={t('admin.aiusagescreen.8')}><RefreshCw size={16}/></button></div>;
  if (err) return <div className="ad-stack">{head}<Notice kind="error">{err}</Notice></div>;
  if (!d) return <div className="ad-stack">{head}<div className="ad-empty">{t('admin.aiusagescreen.9')}</div></div>;
  const live = d.live || {};
  return <div className="ad-stack">
    {head}
    <div className="x-card ad-ai-live">
      <h2><Activity size={20} aria-hidden="true"/>{' '}{t('admin.aiusagescreen.10')}</h2>
      <p>{!live.configured ? <Badge tone="warn">{t('admin.aiusagescreen.11')}</Badge> : live.off ? <Badge tone="bad">{t('admin.aiusagescreen.12')}</Badge> : <Badge tone="good">{t('admin.aiusagescreen.13')}</Badge>}
        {live.at && <>{' '}{t('admin.aiusagescreen.14')}{' '}{fmtDate(live.at)}{live.by && <>{' '}{t('admin.aiusagescreen.15')}{' '}<bdi>{live.byLabel || live.by}</bdi></>}{live.reason && <>{' '}{t('admin.aiusagescreen.16')}{' '}<bdi>{live.reason}</bdi></>}</>}</p>
      <p>{t('admin.aiusagescreen.17')}</p>
      {canSwitch ? <div className="ad-row">{live.off
        ? <button type="button" className="ad-btn primary" disabled={act.busy} onClick={() => toggle(false)}>{t('admin.aiusagescreen.18')}</button>
        : <button type="button" className="ad-btn danger" disabled={act.busy} onClick={() => toggle(true)}>{t('admin.aiusagescreen.19')}</button>}</div>
        : <p><small>{t('admin.aiusagescreen.20')}{' '}<bdi lang="en" dir="ltr">{t('admin.aiusagescreen.21')}</bdi>.</small></p>}
      <Notice kind={act.msg.kind}>{act.msg.text}</Notice>
    </div>
    <div className="x-card">
      <h2>{t('admin.aiusagescreen.22')}</h2>
      <p>{t('admin.aiusagescreen.23')}{' '}<b>{d.caps.essential}</b>{' '}{t('admin.aiusagescreen.24')}{' '}<b>{d.caps.plus}</b>{' '}{t('admin.aiusagescreen.25')}{' '}{d.nearLimitPercent}{t('admin.aiusagescreen.26')}</p>
      {!d.priceConfigured && <Notice kind="info">{t('admin.aiusagescreen.27')}<bdi lang="en" dir="ltr">{t('admin.aiusagescreen.28')}</bdi> / <bdi lang="en" dir="ltr">{t('admin.aiusagescreen.29')}</bdi>{t('admin.aiusagescreen.30')}</Notice>}
    </div>
    {/* ADM-9: rows per learner come only to roles with users.read or ai.write; others see the totals line below. */}
    {!d.perLearnerDay && <div className="x-card"><p>{t('admin.aiusagescreen.31')}{' '}{d.total.calls}{' '}{t('admin.aiusagescreen.32')}{' '}{usd(d.total.costMicroUsd, d.priceConfigured)}{t('admin.aiusagescreen.33')}{' '}<bdi lang="en" dir="ltr">{t('admin.aiusagescreen.34')}</bdi>{' '}{t('admin.aiusagescreen.35')}{' '}<bdi lang="en" dir="ltr">{t('admin.aiusagescreen.21')}</bdi>.</p></div>}
    {d.nearLimit && <div className="x-card"><h2>{t('admin.aiusagescreen.36')}{d.nearLimit.length})</h2>
      {d.nearLimit.length ? <Table rowKey={r => r.userId} rows={d.nearLimit} columns={[
        {key: 'userId', label: 'Learner', ltr: true, render: r => <span title={r.userId}>{r.userId.slice(0, 12)}</span>}, {key: 'plan', label: 'Plan', render: r => PLAN_LABEL[r.plan] || 'No plan'},
        {key: 'calls', label: t('admin.aiusagescreen.42'), render: r => `${r.calls} / ${r.cap}`}, {key: 'cost', label: 'Cost', ltr: true, render: r => usd(r.costMicroUsd, d.priceConfigured)}]}/> : <p>{t('admin.aiusagescreen.37')}</p>}
    </div>}
    {d.perLearnerDay && <div className="x-card"><h2>{t('admin.aiusagescreen.38')}</h2>
      {d.perLearnerDay.length ? <Table rowKey={r => r.userId + r.day} rows={d.perLearnerDay} columns={[
        {key: 'day', label: 'Day', ltr: true}, {key: 'userId', label: 'Learner', ltr: true, render: r => <span title={r.userId}>{r.userId.slice(0, 12)}</span>}, {key: 'plan', label: 'Plan', render: r => PLAN_LABEL[r.plan] || 'No plan'},
        {key: 'calls', label: 'Orders', render: r => r.calls}, {key: 'cost', label: 'Cost', ltr: true, render: r => usd(r.costMicroUsd, d.priceConfigured)}]}/> : <p>{t('admin.aiusagescreen.39')}</p>}
      <p><small>{t('admin.aiusagescreen.40')}{' '}{d.total.calls}{' '}{t('admin.aiusagescreen.32')}{' '}{usd(d.total.costMicroUsd, d.priceConfigured)}{' '}{t('admin.aiusagescreen.41')}</small></p>
    </div>}
  </div>;
}

// ---------------------------------------------------------------- admins & roles
function AdminsScreen({me, perms, onAuthLost}) {
  const list = useList('admins', {}, onAuthLost);
  const [roles, setRoles] = useState(null);
  const act = useAction(onAuthLost);
  const [form, setForm] = useState({email: '', name: '', role: 'support', password: ''});
  useEffect(() => { adminApi('roles').then(setRoles).catch(e => { if (e.status === 401) onAuthLost(); }); }, []);
  const canWrite = perms.includes('admins.write');
  const update = (a, body, text) => act.run(() => adminApi('admins/' + a.id, {method: 'PATCH', body}), r => r.pending ? text : t('admin.adminsscreen.1')).then(r => { if (r) list.reload(); });
  return <div className="ad-stack">
    <Toolbar q={list.q} setQ={list.setQ} onRefresh={list.reload}/>
    <Notice kind={act.msg.kind}>{act.msg.text}</Notice>
    <ListState list={list}/>
    {list.data && <><Table rowKey={r => r.id} rows={list.data.items} columns={[
      {key: 'name', label: 'Name', render: r => <>{r.name}{r.id === me.id && <Badge>{t('admin.adminsscreen.2')}</Badge>}</>}, {key: 'email', label: 'Email', ltr: true},
      {key: 'role', label: 'Role', render: r => canWrite && r.id !== me.id ? <select aria-label={'Role ' + r.email} value={r.role} disabled={act.busy} onChange={e => update(r, {role: e.target.value}, PENDING_TEXT)}>{Object.keys(ROLE_LABEL).filter(k => k !== 'owner' || me.role === 'owner').map(k => <option key={k} value={k}>{ROLE_LABEL[k]}</option>)}</select> : ROLE_LABEL[r.role] || r.role},
      {key: 'status', label: 'Status', render: r => r.status === 'active' ? <Badge tone="good">{t('admin.adminsscreen.3')}</Badge> : <Badge tone="bad">{t('admin.adminsscreen.4')}</Badge>},
      {key: 'mfa', label: t('admin.adminsscreen.19'), render: r => r.mfaEnabled ? <Badge tone="good">{t('admin.adminsscreen.5')}</Badge> : <Badge tone="warn">{t('admin.adminsscreen.6')}</Badge>},
      {key: 'lastLoginAt', label: t('admin.adminsscreen.20'), render: r => fmtDate(r.lastLoginAt)},
      {key: 'mfaReset', label: '', render: r => canWrite && r.id !== me.id && r.mfaEnabled ? <ReasonAction label={t('admin.adminsscreen.7')} tone="danger" confirmText={`${r.email} will be asked to set up two-step verification again and their sessions will end. Confirm their identity first. Continue?`} busy={act.busy} onSubmit={b => act.run(() => adminApi(`admins/${r.id}/mfa/reset`, {method: 'POST', body: b}), t('admin.adminsscreen.21')).then(x => { if (x) list.reload(); return !!x; })}/> : null},
      {key: 'actions', label: '', render: r => canWrite && r.id !== me.id ? <button type="button" className={'ad-btn ' + (r.status === 'active' ? 'danger' : '')} disabled={act.busy} onClick={() => { if (r.status !== 'active' || confirm(t('admin.adminsscreen.22', {v0: r.email}))) update(r, {status: r.status === 'active' ? 'disabled' : 'active'}, PENDING_TEXT); }}>{r.status === 'active' ? 'Disable' : 'Enable'}</button> : null}]}/><Pager data={list.data} onPage={list.setPage}/></>}
    {canWrite && <form className="x-card ad-create" onSubmit={async e => { e.preventDefault(); const r = await act.run(() => adminApi('admins', {method: 'POST', body: form}), t('admin.adminsscreen.23')); if (r) { setForm({email: '', name: '', role: 'support', password: ''}); list.reload(); } }}>
      <h2><KeyRound size={20} aria-hidden="true"/>{' '}{t('admin.adminsscreen.8')}</h2>
      <div className="ad-grid">
        <label>{t('admin.adminsscreen.9')}<input value={form.name} onChange={e => setForm({...form, name: e.target.value})} required minLength={2} maxLength={80}/></label>
        <label>{t('admin.adminsscreen.10')}<input type="email" lang="en" dir="ltr" value={form.email} onChange={e => setForm({...form, email: e.target.value})} required/></label>
        <label>{t('admin.adminsscreen.11')}<select value={form.role} onChange={e => setForm({...form, role: e.target.value})}>{Object.keys(ROLE_LABEL).filter(k => k !== 'owner' || me.role === 'owner').map(k => <option key={k} value={k}>{ROLE_LABEL[k]}</option>)}</select></label>
        <label>{t('admin.adminsscreen.12')}<input type="password" lang="en" dir="ltr" autoComplete="new-password" value={form.password} onChange={e => setForm({...form, password: e.target.value})} required minLength={12} maxLength={128}/></label>
      </div>
      <button className="ad-btn primary" type="submit" disabled={act.busy}>{act.busy ? 'Creating…' : t('admin.adminsscreen.13')}</button>
    </form>}
    {roles && <div className="x-card"><h2><ClipboardList size={20} aria-hidden="true"/>{' '}{t('admin.adminsscreen.14')}</h2><p>{t('admin.adminsscreen.15')}</p>
      <div className="ad-table-wrap"><table className="ad-table ad-matrix"><thead><tr><th scope="col">{t('admin.adminsscreen.16')}</th>{Object.keys(roles.roles).map(r => <th key={r} scope="col">{ROLE_LABEL[r] || r}</th>)}</tr></thead>
        <tbody>{Object.entries(roles.permissions).map(([p, desc]) => <tr key={p}><td><b lang="en" dir="ltr">{p}</b><small>{desc}</small></td>{Object.entries(roles.roles).map(([r, def]) => <td key={r} className="ad-center">{def.permissions.includes(p) ? <span aria-label={t('admin.adminsscreen.17')}>✓</span> : <span aria-label={t('admin.adminsscreen.18')} className="ad-dim">—</span>}</td>)}</tr>)}</tbody></table></div></div>}
  </div>;
}

// ---------------------------------------------------------------- password change
function PasswordPanel({onAuthLost}) {
  const [f, setF] = useState({currentPassword: '', newPassword: ''});
  const act = useAction(onAuthLost);
  return <form className="x-card ad-password" onSubmit={async e => { e.preventDefault(); const r = await act.run(() => adminApi('auth/password', {method: 'POST', body: f}), r => r.message); if (r) setF({currentPassword: '', newPassword: ''}); }}>
    <h2>{t('admin.passwordpanel.1')}</h2>
    <label>{t('admin.passwordpanel.2')}<input type="password" lang="en" dir="ltr" autoComplete="current-password" value={f.currentPassword} onChange={e => setF({...f, currentPassword: e.target.value})} required/></label>
    <label>{t('admin.passwordpanel.3')}<input type="password" lang="en" dir="ltr" autoComplete="new-password" value={f.newPassword} onChange={e => setF({...f, newPassword: e.target.value})} required minLength={12}/></label>
    <div className="ad-row"><button className="ad-btn primary" type="submit" disabled={act.busy}>{t('admin.passwordpanel.4')}</button></div>
    <Notice kind={act.msg.kind}>{act.msg.text}</Notice>
  </form>;
}

// QR for the otpauth URI, drawn in the browser by qr.js (no request, no log). If it cannot be drawn, the key and link below remain.
function MfaQr({uri}) {
  const qr = useMemo(() => { try { return encodeQr(uri); } catch { return null; } }, [uri]);
  if (!qr) return <small className="ad-qr-none">{t('admin.mfaqr.1')}</small>;
  const n = qr.size + 8;
  return <svg className="ad-qr" role="img" aria-label={t('admin.mfaqr.2')} viewBox={`0 0 ${n} ${n}`} shapeRendering="crispEdges"><rect width={n} height={n} fill="#fff"/><path d={qrSvgPath(qr.modules)} fill="#000"/></svg>;
}

// Two-factor authentication: enroll (setup key -> confirm code -> recovery codes shown once) or disable.
function MfaPanel({session, onAuthLost, onChanged}) {
  const act = useAction(onAuthLost);
  const [setup, setSetup] = useState(null), [code, setCode] = useState(''), [codes, setCodes] = useState(null), [dis, setDis] = useState({password: '', code: ''});
  const enabled = session.admin.mfaEnabled;
  if (codes) return <div className="x-card ad-mfa">
    <h2><ShieldCheck size={20} aria-hidden="true"/>{' '}{t('admin.mfapanel.1')}</h2>
    <Notice kind="info">{t('admin.mfapanel.2')}</Notice>
    <ol className="ad-codes" lang="en" dir="ltr">{codes.map(c => <li key={c}><code>{c}</code></li>)}</ol>
    <div className="ad-row"><button type="button" className="ad-btn" onClick={() => navigator.clipboard?.writeText(codes.join('\n'))}>{t('admin.mfapanel.3')}</button><button type="button" className="ad-btn primary" onClick={() => { setCodes(null); onChanged(); }}>{t('admin.mfapanel.4')}</button></div>
  </div>;
  if (enabled) return <form className="x-card ad-mfa" onSubmit={async e => { e.preventDefault(); if (!confirm(t('admin.mfapanel.24'))) return; const r = await act.run(() => adminApi('mfa/disable', {method: 'POST', body: dis}), t('admin.mfapanel.25')); if (r) { setDis({password: '', code: ''}); onChanged(); } }}>
    <h2><ShieldCheck size={20} aria-hidden="true"/>{' '}{t('admin.mfapanel.5')}</h2>
    <p><Badge tone="good">{t('admin.mfapanel.6')}</Badge> {session.recoveryCodesLeft != null && <>{t('admin.mfapanel.7')}{' '}{session.recoveryCodesLeft}{' '}{t('admin.mfapanel.8')}{session.recoveryCodesLeft <= 2 && ' — ask the owner for a reset to issue new codes'}</>}</p>
    <h3>{t('admin.mfapanel.9')}</h3>
    <label>{t('admin.mfapanel.10')}<input type="password" lang="en" dir="ltr" autoComplete="current-password" value={dis.password} onChange={e => setDis({...dis, password: e.target.value})} required/></label>
    <label>{t('admin.mfapanel.11')}<input lang="en" dir="ltr" className="ad-code" inputMode="numeric" autoComplete="one-time-code" maxLength={7} value={dis.code} onChange={e => setDis({...dis, code: e.target.value})} required/></label>
    <div className="ad-row"><button className="ad-btn danger" type="submit" disabled={act.busy}>{t('admin.mfapanel.12')}</button></div>
    <Notice kind={act.msg.kind}>{act.msg.text}</Notice>
  </form>;
  return <div className="x-card ad-mfa">
    <h2><ShieldCheck size={20} aria-hidden="true"/>{' '}{t('admin.mfapanel.13')}</h2>
    {session.mfaAvailable === false ? <Notice kind="error">{t('admin.mfapanel.14')}</Notice> : !setup ? <>
      <p>{t('admin.mfapanel.15')}</p>
      <div className="ad-row"><button type="button" className="ad-btn primary" disabled={act.busy} onClick={async () => { const r = await act.run(() => adminApi('mfa/setup', {method: 'POST'}), ''); if (r) setSetup(r); }}>{t('admin.mfapanel.16')}</button></div>
    </> : <form className="ad-stack" onSubmit={async e => { e.preventDefault(); const r = await act.run(() => adminApi('mfa/enable', {method: 'POST', body: {code}}), r => r.message); if (r) { setCodes(r.recoveryCodes); setSetup(null); setCode(''); } }}>
      <ol className="ad-steps">
        <li>{t('admin.mfapanel.17')}<MfaQr uri={setup.otpauthUri}/></li>
        <li>{t('admin.mfapanel.18')}<div className="ad-secret" lang="en" dir="ltr">{setup.secret.match(/.{1,4}/g).join(' ')}</div><small>{t('admin.mfapanel.19')}{' '}<a href={setup.otpauthUri} lang="en" dir="ltr">{t('admin.mfapanel.20')}</a>.</small></li>
        <li>{t('admin.mfapanel.21')}</li>
      </ol>
      <label>{t('admin.mfapanel.22')}<input lang="en" dir="ltr" className="ad-code" inputMode="numeric" autoComplete="one-time-code" maxLength={7} value={code} onChange={e => setCode(e.target.value)} required autoFocus/></label>
      <div className="ad-row"><button className="ad-btn primary" type="submit" disabled={act.busy}>{act.busy ? 'Verifying…' : 'Enable'}</button><button type="button" className="ad-btn ghost" onClick={() => setSetup(null)}>{t('admin.mfapanel.23')}</button></div>
    </form>}
    {act.msg.text && act.msg.kind === 'error' && <Notice kind="error">{act.msg.text}</Notice>}
  </div>;
}

// ---------------------------------------------------------------- step-up dialog
// Asks for the password again (and a written reason when the action did not carry one). Paste is allowed, focus
// stays inside the dialog, Esc cancels, and the previously focused control gets focus back.
function StepUpDialog({request, onDone, mfa = false}) {
  const {needPassword, needReason, hint} = request;
  const [forceCode, setForceCode] = useState(false); // the server said a code is needed although the page did not know
  const needCode = needPassword && (mfa || forceCode);
  const [password, setPassword] = useState(''), [code, setCode] = useState(''), [reason, setReason] = useState(''), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const box = useRef(null), first = useRef(null);
  useEffect(() => {
    const before = document.activeElement;
    first.current?.focus();
    return () => before?.focus?.();
  }, []);
  const cancel = () => onDone(null, new ApiError(t('admin.stepupdialog.1'), 0));
  const onKey = e => {
    if (e.key === 'Escape') { e.stopPropagation(); cancel(); return; }
    if (e.key !== 'Tab') return;
    const items = [...box.current.querySelectorAll('input, textarea, button:not([disabled])')];
    if (!items.length) return;
    const a = items[0], z = items[items.length - 1];
    if (e.shiftKey && document.activeElement === a) { e.preventDefault(); z.focus(); }
    else if (!e.shiftKey && document.activeElement === z) { e.preventDefault(); a.focus(); }
  };
  const valid = (!needPassword || password) && (!needCode || /^\s*\d{6}\s*$/.test(code) || /^[A-Za-z0-9-]{8,}$/.test(code.trim())) && (!needReason || reason.trim().length >= 5);
  const submit = async e => {
    e.preventDefault(); if (!valid) return;
    setBusy(true); setError('');
    try {
      // 6 digits are an authenticator code; anything longer is taken as a recovery code
      if (needPassword) await rawApi('auth/step-up', {method: 'POST', body: needCode ? {password, ...(/^\s*\d{6}\s*$/.test(code) ? {code: code.trim()} : {recoveryCode: code.trim()})} : {password}});
      onDone({reason: needReason ? reason.trim() : ''});
    } catch (err) {
      if (err.status === 401) onDone(null, err);
      else if (err.data?.needCode) { setForceCode(true); setError(err.message); setBusy(false); } // keep the password, show the code box
      else { setError(err.status === 403 ? (needCode ? t('admin.stepupdialog.2') : t('admin.stepupdialog.3')) : err.message); setPassword(''); setCode(''); setBusy(false); first.current?.focus(); }
    }
  };
  return <div className="ad-modal-back" onKeyDown={onKey}>
    <form ref={box} className="x-card ad-modal" role="dialog" aria-modal="true" aria-labelledby="ad-su-title" aria-describedby="ad-su-help" onSubmit={submit}>
      <h2 id="ad-su-title"><ShieldCheck size={20} aria-hidden="true"/>{' '}{t('admin.stepupdialog.4')}</h2>
      <p id="ad-su-help">{needPassword ? (needCode ? t('admin.stepupdialog.5') : t('admin.stepupdialog.6')) : t('admin.stepupdialog.7')}</p>
      {needPassword && <label>{t('admin.stepupdialog.8')}<input ref={first} type="password" lang="en" dir="ltr" autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)} required/></label>}
      {needCode && <label>{t('admin.stepupdialog.9')}<input type="text" lang="en" dir="ltr" autoComplete="one-time-code" maxLength={64} value={code} onChange={e => setCode(e.target.value)} required aria-describedby="ad-su-code-help"/></label>}
      {needCode && <p id="ad-su-code-help" className="ad-hint">{t('admin.stepupdialog.10')}</p>}
      {needReason && <label><span>{t('admin.stepupdialog.11')}</span><textarea ref={needPassword ? undefined : first} rows={3} minLength={5} maxLength={500} value={reason} onChange={e => setReason(e.target.value)} required aria-describedby={hint ? 'ad-su-hint' : undefined}/></label>}
      {needReason && hint && <p id="ad-su-hint" className="ad-hint">{hint}</p>}
      <Notice kind="error">{error}</Notice>
      <div className="ad-row"><button type="submit" className="ad-btn primary" disabled={busy || !valid}>{busy ? 'Confirming…' : 'Confirm'}</button><button type="button" className="ad-btn ghost" onClick={cancel}>{t('admin.stepupdialog.12')}</button></div>
    </form>
  </div>;
}

// ---------------------------------------------------------------- approvals (second approver)
const APPROVAL_KIND = {refund: t('admin.approval_kind.1'), admin_update: t('admin.approval_kind.2')};
function ApprovalsScreen({onAuthLost}) {
  const [items, setItems] = useState(null), [error, setError] = useState('');
  const act = useAction(onAuthLost);
  const load = useCallback(async () => { setError(''); try { setItems((await adminApi('approvals')).items); } catch (e) { if (e.status === 401) onAuthLost(); else setError(e.message); } }, [onAuthLost]);
  useEffect(() => { load(); }, [load]);
  // Western digits for prices (owner default Q-4), same as the revenue card; Arabic currency word.
  const money = s => `${Number(s.amount).toLocaleString('en-US')} ${s.currency === 'EGP' ? 'Egyptian pounds' : s.currency}`;
  const detail = i => {
    const s = i.subject;
    if (i.kind === 'refund') return <div className="ad-kv">
      <span>{t('admin.approvalsscreen.1')}</span><b lang="en" dir="ltr">{i.target}</b>
      <span>{t('admin.approvalsscreen.2')}</span>{s ? <b><bdi>{s.learnerName || '—'}</bdi> <bdi lang="en" dir="ltr">{s.learnerEmail || ''}</bdi></b> : <b>{t('admin.approvalsscreen.3')}</b>}
      <span>{t('admin.approvalsscreen.4')}</span><b>{s ? <bdi>{money(s)}</bdi> : t('admin.approvalsscreen.3')}</b>
    </div>;
    return <div className="ad-kv">
      <span>{t('admin.approvalsscreen.5')}</span>{s ? <b><bdi>{s.adminName}</bdi> <bdi lang="en" dir="ltr">{s.adminEmail}</bdi></b> : <b>{t('admin.approvalsscreen.3')}</b>}
      <span>{t('admin.approvalsscreen.6')}</span><b lang="en" dir="ltr">{[i.payload.role && `role: ${i.payload.role}`, i.payload.status && `status: ${i.payload.status}`].filter(Boolean).join(' · ')}</b>
    </div>;
  };
  const decide = async (i, what, reason) => { const r = await act.run(() => adminApi(`approvals/${i.id}/${what}`, {method: 'POST', body: {reason}}), what === 'approve' ? t('admin.approvalsscreen.7') : t('admin.approvalsscreen.8')); if (r) load(); return !!r; };
  return <div className="ad-stack">
    <div className="x-card"><h2><BadgeCheck size={20} aria-hidden="true"/>{' '}{t('admin.approvalsscreen.9')}</h2><p>{t('admin.approvalsscreen.10')}</p></div>
    <Notice kind={act.msg.kind}>{act.msg.text}</Notice>
    {error && <Notice kind="error">{error}</Notice>}
    {!items ? <div className="ad-empty">{t('admin.approvalsscreen.11')}</div> : !items.length ? <div className="ad-empty">{t('admin.approvalsscreen.12')}</div> :
      <div className="ad-stack">{items.map(i => <div className="x-card ad-approval" key={i.id}>
        <div className="ad-line"><b>{APPROVAL_KIND[i.kind] || i.kind}</b><span>{fmtDate(i.requestedAt)}</span></div>
        {detail(i)}
        <p>{t('admin.approvalsscreen.13')}{' '}<bdi lang="en" dir="ltr">{i.requestedByLabel}</bdi>{i.mine && <Badge>{t('admin.approvalsscreen.14')}</Badge>}</p>
        <p>{t('admin.approvalsscreen.15')}{' '}{i.reason}</p>
        {i.mine ? <div className="ad-row"><span>{t('admin.approvalsscreen.16')}</span><button type="button" className="ad-btn ghost" disabled={act.busy} onClick={() => decide(i, 'reject', 'Request withdrawn')}>{t('admin.approvalsscreen.17')}</button></div>
          : <div className="ad-actions"><ReasonAction label={t('admin.approvalsscreen.18')} busy={act.busy} confirmText="The action will run now. Continue?" onSubmit={b => decide(i, 'approve', b.reason)}/><ReasonAction label={t('admin.approvalsscreen.19')} tone="danger" busy={act.busy} onSubmit={b => decide(i, 'reject', b.reason)}/></div>}
      </div>)}</div>}
  </div>;
}

// ---------------------------------------------------------------- console shell
export default function AdminConsole() {
  const [session, setSession] = useState(undefined), [expired, setExpired] = useState(false), [tab, setTab] = useState('overview'), [pw, setPw] = useState(false);
  const mounted = useRef(true);
  const [suReq, setSuReq] = useState(null), [idleWarn, setIdleWarn] = useState(false);
  useEffect(() => { loadPlanNames(); adminApi('auth/me').then(setSession).catch(() => setSession(null)); return () => { mounted.current = false; }; }, []);
  const onAuthLost = useCallback(() => { clearSwCaches(); setSession(null); setExpired(true); setIdleWarn(false); }, []);
  useEffect(() => {
    stepUpOpener = req => new Promise((resolve, reject) => setSuReq({req, resolve, reject}));
    return () => { stepUpOpener = null; };
  }, []);
  // Warn 2 minutes before the idle timeout (the server ends the session after ADMIN_IDLE_MS without requests).
  const idleMs = session?.idleTimeoutMs, hasSession = !!session && !session.legacy;
  useEffect(() => {
    if (!hasSession) return undefined;
    const idle = idleMs || 30 * 60 * 1000;
    lastApiAt = Date.now();
    const tv = setInterval(() => { const left = idle - (Date.now() - lastApiAt); setIdleWarn(left <= 120000 && left > 0); if (left <= 0) onAuthLost(); }, 5000);
    return () => clearInterval(tv);
  }, [hasSession, idleMs, onAuthLost]);
  const extend = async () => { try { await adminApi('auth/me'); setIdleWarn(false); } catch { onAuthLost(); } };
  const overlay = suReq && <StepUpDialog request={suReq.req} mfa={!!session?.admin?.mfaEnabled} onDone={(r, err) => { const q = suReq; setSuReq(null); if (err) q.reject(err); else q.resolve(r); }}/>;
  const idleBanner = idleWarn && <div className="ad-notice info ad-idle" role="alert"><span>{t('admin.adminconsole.1')}</span> <button type="button" className="ad-btn primary" onClick={extend}>{t('admin.adminconsole.2')}</button></div>;
  if (session === undefined) return <section className="x-page"><div className="x-card">{t('admin.adminconsole.3')}</div></section>;
  if (!session) return <SignIn expired={expired} onSignedIn={d => { setExpired(false); setSession(d); const first = TABS.find(tv => allowed(tv, d.permissions) && (!Array.isArray(d.modules) || d.modules.includes(tv.id))); setTab(first?.id || 'overview'); adminApi('auth/me').then(setSession).catch(() => {}); }}/>;
  const perms = session.permissions || [];
  // ADM-8: only sections the server reports as working for this role (session.modules); permission check kept as well.
  const tabs = TABS.filter(tv => allowed(tv, perms) && (!Array.isArray(session.modules) || session.modules.includes(tv.id)));
  const current = tabs.find(tv => tv.id === tab) ? tab : tabs[0]?.id;
  const logout = async () => { try { await adminApi('auth/logout', {method: 'POST'}); } catch {} clearSwCaches(); setSession(null); setExpired(false); };
  const refresh = () => adminApi('auth/me').then(setSession).catch(onAuthLost);
  const props = {perms, onAuthLost, me: session.admin};
  const security = <><MfaPanel session={session} onAuthLost={onAuthLost} onChanged={refresh}/><PasswordPanel onAuthLost={onAuthLost}/></>;
  // ADMIN_REQUIRE_MFA: nothing but enrollment until two-factor authentication is on.
  if (session.mfaEnrollmentRequired) return <section className="x-page ad-page">
    <header className="ad-head"><div><span className="ad-kicker">{t('admin.adminconsole.4')}</span><h1>{t('admin.adminconsole.5')}</h1></div><div className="ad-who"><span><b>{session.admin.name}</b><small>{ROLE_LABEL[session.admin.role]}</small></span><button type="button" className="ad-btn ghost" onClick={logout}><LogOut size={15} aria-hidden="true"/>{' '}{t('admin.adminconsole.6')}</button></div></header>
    <Notice kind="info">{t('admin.adminconsole.7')}</Notice>
    {security}
    {overlay}
  </section>;
  const env = envBadge(session.deployment?.environment);
  return <section className="x-page ad-page">
    <div className={'ad-envbar' + (env.production ? ' prod' : '')} role="note" aria-label={t('admin.adminconsole.8')}>
      <b>{t('admin.adminconsole.9')}</b><span>{t('admin.adminconsole.5')}</span><Badge tone={env.tone}>{env.label}</Badge>
      {session.deployment?.origin && <bdi lang="en" dir="ltr" className="ad-envbar-origin">{session.deployment.origin}</bdi>}
    </div>
    <header className="ad-head">
      <div><span className="ad-kicker">{t('admin.adminconsole.4')}</span><h1>{t('admin.adminconsole.5')}</h1></div>
      <div className="ad-who"><span><b>{session.admin.name}</b><small>{ROLE_LABEL[session.admin.role] || session.admin.role}{session.legacy ? ' · legacy token (read only)' : ''}</small></span>
        {!session.legacy && <button type="button" className="ad-btn ghost" aria-expanded={pw} onClick={() => setPw(!pw)}><KeyRound size={15} aria-hidden="true"/>{' '}{t('admin.adminconsole.10')}{session.admin.mfaEnabled ? '' : ' ⚠'}</button>}
        <button type="button" className="ad-btn ghost" onClick={logout}><LogOut size={15} aria-hidden="true"/>{' '}{t('admin.adminconsole.6')}</button></div>
    </header>
    {session.legacy && <Notice kind="info">{t('admin.adminconsole.11')}</Notice>}
    {pw && <div className="ad-security">{security}</div>}
    <CommandPalette tabs={tabs} perms={perms} onGo={setTab}/>
    <nav className="x-tabs ad-tabs ad-nav-groups" aria-label={t('admin.adminconsole.12')}>{groupTabs(tabs).map(g => <div key={g.id} className="ad-nav-group" role="group" aria-labelledby={'nav-' + g.id}>
      <span id={'nav-' + g.id} className="ad-nav-label">{g.label}</span>
      {g.tabs.map(tv => <button type="button" key={tv.id} className={current === tv.id ? 'active' : ''} aria-current={current === tv.id ? 'page' : undefined} onClick={() => setTab(tv.id)}><tv.icon size={16} aria-hidden="true"/> {tv.label}</button>)}
    </div>)}</nav>
    {!tabs.length ? <NoPermission text={t('admin.adminconsole.13')}/>
      : current === 'overview' ? <Overview {...props}/>
      : current === 'users' ? <UsersScreen {...props}/>
      : current === 'learning' ? <LearningQualityScreen {...props}/>
      : current === 'winback' ? <WinbackScreen {...props}/>
      : current === 'orders' ? <OrdersScreen {...props}/>
      : current === 'prices' ? <PricesScreen {...props}/>
      : current === 'support' ? <SupportScreen {...props}/>
      : current === 'leads' ? <LeadsScreen {...props}/>
      : current === 'audit' ? <AuditScreen {...props}/>
      : current === 'settings' ? <SettingsScreen {...props} openTab={setTab}/>
      : current === 'exports' ? <ExportScreen {...props}/>
      : current === 'landing' ? <LandingScreen {...props}/>
      : current === 'ai' ? <AiUsageScreen {...props}/>
      : current === 'inbox' ? <InboxScreen {...props} openTab={setTab}/>
      : current === 'approvals' ? <ApprovalsScreen {...props}/>
      : current === 'control' ? <ControlScreen {...props}/>
      : <AdminsScreen {...props}/>}
    {idleBanner}
    {overlay}
  </section>;
}

// Shared console pieces for screens kept in their own files (AdminInbox.jsx), so this file needs no more edits.
export {adminApi, useAction, Table, Notice, Badge, fmtDate};
