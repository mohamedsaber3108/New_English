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
import {AsLearnerView} from './AdminAsLearner.jsx';
import './adminUsers.css';

class ApiError extends Error { constructor(message, status, data = {}) { super(message); this.status = status; this.data = data; } }
async function rawApi(path, {method = 'GET', body} = {}) {
  const r = await fetch('/api/admin/' + path, {method, credentials: 'same-origin', headers: body ? {'Content-Type': 'application/json'} : {}, body: body ? JSON.stringify(body) : undefined});
  let data = {};
  try { data = await r.json(); } catch {}
  if (!r.ok) throw new ApiError(data.error || 'Could not complete the request.', r.status, data);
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

const ROLE_LABEL = {owner: 'Owner', admin: 'Administrator', finance: 'Finance', support: 'Support', viewer: 'View only',
  support_agent: 'Support agent', finance_viewer: 'Finance (view only)', security_auditor: 'Security auditor', ai_workflow_manager: 'AI workflow manager'};
const ORDER_STATUS = {pending_contact: 'Awaiting payment confirmation', pending_payment: 'Awaiting payment', paid: 'Paid', failed: 'Payment failed', checkout_error: 'Checkout error', refunded: 'Refunded'};
const TICKET_STATUS = {open: 'Open', in_progress: 'In progress', resolved: 'Resolved', closed: 'Closed'};
const LEAD_STATUS = {new: 'New', contacted: 'Contacted', qualified: 'Qualified', converted: 'Converted', closed: 'Closed'};
const CATEGORY = {account: 'Account', payment: 'Payment', learning: 'Learning', technical: 'Technical', other: 'Other'};
const KIND = {subscription: 'Subscription', meeting: 'Meeting', language: 'Language', question: 'Question'};

// id, label and permission come from adminTabs.js (importable by tests); only the icon is chosen here.
const TAB_ICONS = {overview: LayoutDashboard, users: Users, learning: GraduationCap, winback: WinbackIcon, orders: ShoppingCart, prices: Banknote, support: LifeBuoy, leads: Inbox, audit: FileClock, ai: Activity, inbox: InboxIcon, admins: UserCog, settings: ClipboardList, exports: ExportIcon, landing: LandingIcon, approvals: BadgeCheck, control: ControlIcon};
const TABS = ADMIN_TABS.map(t => ({...t, icon: TAB_ICONS[t.id]}));
const PENDING_TEXT = 'Request saved. Another administrator must approve it before it runs (Approvals section).';
const allowed = (t, perms) => [].concat(t.perm).some(p => perms.includes(p));

// ---------------------------------------------------------------- shared UI
// live=false: the parent is already a live region, so no role here (avoids a double announcement).
function Notice({kind = 'info', live = true, children}) { return children ? <div className={'ad-notice ' + kind} role={live ? (kind === 'error' ? 'alert' : 'status') : undefined}>{children}</div> : null; }
function Badge({tone = 'neutral', children}) { return <span className={'ad-badge ' + tone}>{children}</span>; }
function Pager({data, onPage}) {
  if (!data || data.pages <= 1) return data ? <div className="ad-pager"><span>{data.total} results</span></div> : null;
  return <div className="ad-pager"><span>{data.total} results · page {data.page} of {data.pages}</span><div><button type="button" disabled={data.page <= 1} onClick={() => onPage(data.page - 1)}>Previous</button><button type="button" disabled={data.page >= data.pages} onClick={() => onPage(data.page + 1)}>Next</button></div></div>;
}
function Toolbar({q, setQ, children, onRefresh}) {
  return <div className="ad-toolbar"><label className="ad-search"><Search size={16} aria-hidden="true"/><span className="ad-sr">Search</span><input type="search" value={q} onChange={e => setQ(e.target.value)} placeholder="Search…"/></label>{children}<button type="button" className="ad-icon" onClick={onRefresh} title="Refresh" aria-label="Refresh"><RefreshCw size={16}/></button></div>;
}
function Select({label, value, onChange, options}) {
  return <label className="ad-filter"><span>{label}</span><select value={value} onChange={e => onChange(e.target.value)}><option value="">All</option>{Object.entries(options).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>;
}

// Paged, searchable list bound to an admin endpoint. Search is debounced; filters reset to page 1.
function useList(path, filters, onAuthLost) {
  const [q, setQ] = useState(''), [page, setPage] = useState(1), [data, setData] = useState(null), [loading, setLoading] = useState(true), [error, setError] = useState('');
  const [errorStatus, setErrorStatus] = useState(0), [loadedAt, setLoadedAt] = useState(0);
  const [debounced, setDebounced] = useState('');
  useEffect(() => { const t = setTimeout(() => { setDebounced(q); setPage(1); }, 300); return () => clearTimeout(t); }, [q]);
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
    <label><span>Reason (recorded in the audit log)</span><textarea rows={2} value={reason} onChange={e => setReason(e.target.value)} minLength={5} maxLength={500} required/></label>
    <div className="ad-row"><button type="submit" className={'ad-btn primary ' + tone} disabled={busy || !valid}>{busy ? 'Working…' : 'Confirm'}</button><button type="button" className="ad-btn ghost" onClick={() => setOpen(false)}>Cancel</button></div>
  </form>;
}

// ltr columns (emails, URLs, references, codes) are isolated with <bdi> so they never reorder the Arabic around them.
function Table({columns, rows, onRow, selected, empty = 'No results.', rowKey}) {
  if (!rows?.length) return <EmptyState text={empty}/>;
  return <div className="ad-table-wrap"><table className="ad-table"><thead><tr>{columns.map(c => <th key={c.key} scope="col">{c.label}</th>)}</tr></thead><tbody>{rows.map(r => <tr key={rowKey(r)} className={selected === rowKey(r) ? 'selected' : ''} onClick={onRow ? () => onRow(r) : undefined} tabIndex={onRow ? 0 : undefined} onKeyDown={onRow ? e => { if (e.key === 'Enter') onRow(r); } : undefined}>{columns.map(c => <td key={c.key} lang={c.ltr ? 'en' : undefined} dir={c.ltr ? 'ltr' : undefined}>{c.ltr ? <bdi>{c.render ? c.render(r) : r[c.key] ?? '—'}</bdi> : c.render ? c.render(r) : r[c.key] ?? '—'}</td>)}</tr>)}</tbody></table></div>;
}
// Shared list states (ADM-5): loading, no permission (403), error with retry, and stale data (loaded > 5 min ago).
function ListState({list}) {
  const [, tick] = useState(0);
  useEffect(() => { const t = setInterval(() => tick(n => n + 1), 60000); return () => clearInterval(t); }, []);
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
    catch (err) { setError(err.status === 429 ? 'Too many attempts. Try again in 15 minutes.' : err.status === 401 ? 'Wrong email or password.' : err.message); }
    finally { setBusy(false); }
  };
  const submitCode = async e => {
    e.preventDefault(); setBusy(true); setError('');
    try { onSignedIn(await adminApi('auth/mfa', {method: 'POST', body: useRecovery ? {recoveryCode: code} : {code}})); }
    catch (err) {
      if (err.data?.restart || (err.status === 401 && !/Incorrect code/.test(err.message))) { setStage('password'); setError('The sign-in attempt expired or had too many tries. Enter your email and password again.'); }
      else setError(err.status === 429 ? 'Too many attempts. Try again in 15 minutes.' : 'Wrong code.');
    }
    finally { setBusy(false); setCode(''); }
  };
  const hero = <div className="x-hero"><span>USAM Language Operations</span><h1>Operations <em>console.</em></h1><p>Sign in with your personal admin account. Every action is recorded under your name in a tamper-evident audit log.</p></div>;
  if (stage === 'mfa') return <section className="x-page">{hero}
    <form className="x-card ad-login" onSubmit={submitCode}>
      <KeyRound size={30} aria-hidden="true"/>
      <h2>Two-step verification</h2>
      <p>{useRecovery ? 'Enter one of the recovery codes you saved when you turned on two-step verification. Each code works once.' : 'Enter the 6-digit code from the authenticator app on your phone.'}</p>
      <label>{useRecovery ? 'Recovery code' : 'Verification code'}<input lang="en" dir="ltr" className="ad-code" value={code} onChange={e => setCode(e.target.value)} autoFocus required {...(useRecovery ? {autoComplete: 'off', placeholder: 'xxxxx-xxxxx'} : {inputMode: 'numeric', autoComplete: 'one-time-code', pattern: '[0-9 ]{6,7}', maxLength: 7, placeholder: '123456'})}/></label>
      <button className="m-action" type="submit" disabled={busy}>{busy ? 'Verifying…' : 'Confirm'}</button>
      <Notice kind="error">{error}</Notice>
      <div className="ad-row"><button type="button" className="ad-btn ghost" onClick={() => { setUseRecovery(!useRecovery); setCode(''); setError(''); }}>{useRecovery ? 'Use the authenticator app' : 'I lost my phone: use a recovery code'}</button><button type="button" className="ad-btn ghost" onClick={() => { setStage('password'); setError(''); }}>Back</button></div>
    </form></section>;
  return <section className="x-page">{hero}
    <form className="x-card ad-login" onSubmit={submit}>
      <ShieldCheck size={30} aria-hidden="true"/>
      <h2>Administrator sign-in</h2>
      {expired && <Notice kind="info">Your session ended or you signed out. Sign in again.</Notice>}
      <label>Email<input type="email" lang="en" dir="ltr" autoComplete="username" value={email} onChange={e => setEmail(e.target.value)} required/></label>
      <label>Password<input type="password" lang="en" dir="ltr" autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)} required/></label>
      <button className="m-action" type="submit" disabled={busy}>{busy ? 'Signing in…' : 'Secure sign-in'}</button>
      <Notice kind="error">{error}</Notice>
      <small>No account? The owner creates administrator accounts in Admins & roles; the first owner is created with the server tool <code lang="en" dir="ltr">npm run admin:create</code>.</small>
    </form></section>;
}

// ---------------------------------------------------------------- backup status (read-only; there is no restore button)
const BACKUP_STALE_MS = 26 * 3600 * 1000;
const fmtSize = n => n == null ? '—' : n >= 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB';
function BackupCard({status}) {
  if (!status) return <div className="x-card"><h2><FileClock size={20} aria-hidden="true"/> Backups</h2><p>Loading…</p></div>;
  const b = status.lastBackup, t = status.lastRestoreTest;
  const stale = b?.at ? Date.now() - Date.parse(b.at) > BACKUP_STALE_MS : false;
  const warn = !status.configured ? (status.problem ? 'The backup status file is invalid or cannot be read.' : 'No backup status yet. Make sure the daily backup job is running.')
    : !b ? 'No successful backup recorded.' : status.lastAttempt?.result === 'failed' ? 'The last backup attempt failed. Check the service log on the server.' : stale ? 'The last successful backup is older than 26 hours. Check the daily job.' : '';
  return <div className="x-card ad-backup"><h2><FileClock size={20} aria-hidden="true"/> Backups</h2>
    {warn && <Notice kind="error">{warn}</Notice>}
    {status.configured && <div className="ad-kv">
      <span>Last successful backup</span><b>{b ? fmtDate(b.at) : '—'}</b>
      <span>Size</span><b lang="en" dir="ltr">{b ? fmtSize(b.sizeBytes) : '—'}</b>
      <span>Archive fingerprint (SHA-256)</span>{b?.sha256 && b.result === 'ok' ? <span><Badge tone="good">recorded</Badge> <code lang="en" dir="ltr">{b.sha256.slice(0, 12)}…</code></span> : <Badge tone="warn">not available</Badge>}
      <span>Last restore test</span>{t ? <span>{fmtDate(t.at)} <Badge tone={t.result === 'ok' ? 'good' : 'bad'}>{t.result === 'ok' ? 'passed' : 'failed'}</Badge></span> : <Badge tone="warn">not recorded yet</Badge>}
    </div>}
    <p><small>View only. Restores run on the server, following the backup guide.</small></p>
  </div>;
}

// ---------------------------------------------------------------- overview
// Engine registry (GET /api/admin/engines). The state is written in words, not shown by colour alone.
const ENGINE_LABEL = {scheduler: 'Review scheduling (SM-2)', learning: 'Activities and points', ai: 'AI coach', ratelimit: 'Rate limiting', audit: 'Audit log', rooms: 'Group rooms', payments: 'Payments and payment events', ai_metering: 'AI usage metering', backup: 'Backups', approvals: 'Approvals'};
function EnginesCard({data, onRefresh}) {
  return <div className="x-card"><div className="ad-row"><h2><Activity size={20} aria-hidden="true"/> Engines</h2><button type="button" className="ad-icon" onClick={onRefresh} title="Refresh" aria-label="Refresh engine status"><RefreshCw size={16}/></button></div>
    {!data ? <p>Loading…</p> : data.error ? <Notice kind="error">{data.error}</Notice> : <>
      <p>Last check: {fmtDate(data.generated_at)}</p>
      <ul className="ad-engines">{data.engines.map(e => { const [tone, text] = engineState(e); return <li key={e.name} className="ad-engine">
        <div className="ad-engine-row"><b>{ENGINE_LABEL[e.name] || e.name}</b><Badge tone={tone}>{text}</Badge></div>
        {/* Visible detail lines (not hidden): what the engine reports, and the error when there is one. English text from the server. */}
        <p className="ad-engine-detail" lang="en" dir="ltr">{e.description}</p>
        {e.health.last_error && <p className="ad-engine-error"><span>Error: </span><bdi lang="en" dir="ltr">{e.health.last_error}</bdi></p>}
        <p className="ad-engine-ok"><span>Last healthy check: </span>{e.health.last_ok_at ? fmtDate(e.health.last_ok_at) : 'not recorded yet'}</p>
      </li>; })}</ul>
    </>}
  </div>;
}

// ADM-10: daily KPIs (GET /api/admin/kpis). Each card says what is counted, the period, the last update and the source,
// and shows the series twice: a small bar chart (decorative) and a table beside it with the same numbers.
// Learner counts from 1 to 4 arrive as {value: null, suppressed: true} (server/kpis.js) and show as "<5".
const KPI_SMALL = 'Days with 1 to 4 learners show "<5" so they do not point to specific people, and the total is hidden then.';
const kpiText = (v, hidden) => hidden ? '<5' : v.toLocaleString('en-US');
const KPI_SURVIVING = 'Only existing accounts are counted: deleting an account removes its numbers, so earlier days can go down.';
const KPI_AR = {
  signups: {label: 'New learners', def: 'Learner accounts created that day. ' + KPI_SURVIVING + ' ' + KPI_SMALL},
  activeLearners: {label: 'Active learners', def: 'Learners who finished at least one learning activity that day (imported data excluded). ' + KPI_SURVIVING + ' ' + KPI_SMALL},
  paidOrders: {label: 'Paid orders', def: 'Orders recorded as paid that day and still paid (refunds are not counted). ' + KPI_SURVIVING + ' This is not a financial record.'},
  revenueEGP: {label: 'Recorded revenue (EGP)', def: 'The amount of those paid orders as recorded. Any amount refunded outside the system does not show here. ' + KPI_SURVIVING + ' This is not a financial record.'},
};
function KpiPanel({onAuthLost}) {
  const [d, setD] = useState(null), [err, setErr] = useState('');
  const load = useCallback(async () => { setErr(''); setD(null); try { setD(await adminApi('kpis?days=14')); } catch (e) { if (e.status === 401) onAuthLost(); else setErr(e.message); } }, [onAuthLost]);
  useEffect(() => { load(); }, [load]);
  const head = <div className="ad-row"><h2><Activity size={20} aria-hidden="true"/> Daily indicators</h2><button type="button" className="ad-icon" onClick={load} title="Refresh" aria-label="Refresh indicators"><RefreshCw size={16}/></button></div>;
  if (err) return <div className="x-card">{head}<Notice kind="error">{err}</Notice></div>;
  if (!d) return <div className="x-card">{head}<p>Loading…</p></div>;
  if (!d.kpis.length) return null; // ADM-9: the role may read none of the KPIs
  return <div className="x-card ad-kpis">{head}
    <p>Period: from <bdi lang="en" dir="ltr">{d.period.from}</bdi> to <bdi lang="en" dir="ltr">{d.period.to}</bdi> ({d.period.days} days, Cairo time) · computed at: {fmtDate(d.generatedAt)}</p>
    <div className="ad-kpi-grid">{d.kpis.map(k => { const max = Math.max(1, ...k.series.map(p => p.value || 0)); const ar = KPI_AR[k.id] || {label: k.id, def: k.definition}; return <section key={k.id} className="ad-kpi" aria-labelledby={'kpi-' + k.id}>
      <h3 id={'kpi-' + k.id}>{ar.label}: <b>{k.totalSuppressed ? '—' : k.total.toLocaleString('en-US')}</b></h3>
      <p className="ad-kpi-def">{ar.def}</p>
      <p className="ad-kpi-src"><small>Source: <bdi lang="en" dir="ltr">{k.source}</bdi></small></p>
      <div className="ad-kpi-body">
        <div className="ad-kpi-chart" aria-hidden="true">{k.series.map(p => <i key={p.day} className={p.suppressed ? 'suppressed' : undefined} style={{height: p.suppressed ? '4%' : Math.round(p.value / max * 100) + '%'}} title={`${p.day}: ${kpiText(p.value, p.suppressed)}`}/>)}</div>
        <div className="ad-kpi-scroll" role="region" aria-label={`Table ${ar.label} per day`} tabIndex={0}>
          <table className="ad-kpi-table"><caption className="ad-sr">{ar.label} per day</caption><thead><tr><th scope="col">Day</th><th scope="col">Value</th></tr></thead>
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
  if (!d) return <div className="ad-empty">Loading…</div>;
  // ADM-9: the server leaves out figures the role may not read; their cards are hidden, never shown as 0.
  const cards = [['Learners', d.users], ['Active subscriptions', d.activeEntitlements], ['Verified emails', d.verified], ['Suspended accounts', d.suspended], ['Paid orders', d.paidOrders], ['Pending orders', d.pendingOrders], ['Refunded orders', d.refundedOrders], ['Recorded revenue (EGP)', d.revenuePaidEGP?.toLocaleString('en-US')], ['Open tickets', d.openTickets], ['New contact requests', d.newLeads]].filter(([, v]) => v !== undefined);
  const tone = v => v === 'configured' || v === 'enforced' || v === true || v === 'postgres' || v === 'redis' ? 'good' : v === 'awaiting credentials' || v === false || v === 'open' ? 'warn' : 'neutral';
  const INTEGRATION = {storage: 'Storage', payments: 'Payments (Paymob)', email: 'Email (Resend)', ai: 'AI (OpenAI)', rateLimit: 'Rate limiting', rooms: 'Group rooms', auditKeyed: 'Audit log signing', accessEnforcement: 'Subscription enforcement'};
  const VALUE = {configured: 'Configured', 'awaiting credentials': 'Awaiting credentials', enforced: 'Enforced', open: 'Open', true: 'Configured', false: 'Not configured', json: 'JSON file (single server)', postgres: 'PostgreSQL', memory: 'Memory (single server)', redis: 'Redis (shared)'};
  return <div className="ad-stack">
    {d.configWarnings?.length > 0 && <div className="x-card ad-config"><h2>Server configuration warnings ({d.configWarnings.length})</h2><p>Runtime settings that need a review before launch. No secret values are shown.</p><ul>{d.configWarnings.map(w => <li key={w.key}><code lang="en" dir="ltr">{w.key}</code> <span lang="en" dir="ltr">{w.message}</span></li>)}</ul></div>}
    {cards.length > 0 && <div className="ad-metrics">{cards.map(([l, v]) => <div className="ad-metric" key={l}><small>{l}</small><strong>{v}</strong></div>)}</div>}
    <KpiPanel onAuthLost={onAuthLost}/>
    <BackupCard status={bs}/>
    <EnginesCard data={eng} onRefresh={loadEngines}/>
    <div className="x-card"><h2><Activity size={20} aria-hidden="true"/> Integration status</h2><p>Only the configuration state is shown; no secret keys are shown.</p>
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
  const togglePick = id => setPicked(p => { if (p.includes(id)) return p.filter(x => x !== id); if (p.length >= 100) { act.setMsg({kind: 'error', text: 'At most 100 learners at a time.'}); return p; } return [...p, id]; });
  const afterBulk = r => { if (r) { setPicked([]); list.reload(); if (sel) loadDetail(sel); } return !!r; };
  const loadTimeline = async id => { setTimeline('loading'); try { const t = await adminApi('users/' + id + '/timeline'); setTimeline(cur => (cur === 'loading' && selRef.current === id ? t : cur)); } catch (e) { if (e.status === 401) onAuthLost(); else setTimeline({error: e.message}); } };
  const loadDetail = async id => { setDetail(null); setTimeline(null); try { setDetail(await adminApi('users/' + id)); } catch (e) { if (e.status === 401) onAuthLost(); else act.setMsg({kind: 'error', text: e.message}); } };
  const open = u => { setSel(u.id); act.setMsg({kind: '', text: ''}); loadDetail(u.id); };
  const after = async r => { if (r) { await loadDetail(sel); list.reload(); } return !!r; };
  const u = detail?.user;
  return <div className="ad-split">
    <div className="ad-stack">
      <Toolbar q={list.q} setQ={list.setQ} onRefresh={list.reload}>
        <Select label="Status" value={status} onChange={setStatus} options={{active: 'Active', suspended: 'Suspended'}}/>
        <Select label="Subscription" value={subscription} onChange={setSubscription} options={{active: 'Active', none: 'None'}}/>
        <Select label="Email" value={verified} onChange={setVerified} options={{true: 'Verified', false: 'Not verified'}}/>
      </Toolbar>
      <ListState list={list}/>
      {!sel && <Notice kind={act.msg.kind}>{act.msg.text}</Notice>}
      {picked.length > 0 && <div className="x-card ad-bulk" role="region" aria-label="Bulk actions"><b aria-live="polite">{picked.length} selected</b> <button type="button" className="ad-btn ghost" onClick={() => setPicked([])}>Clear</button>
        <div className="ad-actions">
          {perms.includes('users.write') && <><ReasonAction label={`Suspend ${picked.length}`} tone="danger" confirmText="These learners will be blocked from signing in and their sessions will end. Continue?" busy={act.busy} onSubmit={b => act.run(() => adminApi('users/bulk/status', {method: 'POST', body: {ids: picked, status: 'suspended', reason: b.reason}}), r => `Suspended ${r.changed} (${r.unchanged} already suspended).`).then(afterBulk)}/>
            <ReasonAction label={`Reactivate ${picked.length}`} busy={act.busy} onSubmit={b => act.run(() => adminApi('users/bulk/status', {method: 'POST', body: {ids: picked, status: 'active', reason: b.reason}}), r => `Reactivated ${r.changed} (${r.unchanged} already active).`).then(afterBulk)}/></>}
          {perms.includes('engines.write') && <ReasonAction label={`Message ${picked.length}`} busy={act.busy} fields={[{name: 'title', label: 'Title', default: '', required: true}, {name: 'body', label: 'Message', default: '', required: true}]} onSubmit={b => act.run(() => adminApi('users/bulk/message', {method: 'POST', body: {ids: picked, title: b.title, body: b.body, reason: b.reason}}), r => `Sent to ${r.sent} (${r.skipped} skipped: not active).`).then(afterBulk)}/>}
        </div></div>}
      {list.data && <><Table rowKey={r => r.id} selected={sel} onRow={open} rows={list.data.items} columns={[
        {key: 'pick', label: 'Select', render: r => <input type="checkbox" aria-label={`Select ${r.name}`} checked={picked.includes(r.id)} onClick={e => e.stopPropagation()} onKeyDown={e => e.stopPropagation()} onChange={() => togglePick(r.id)}/>},
        {key: 'name', label: 'Name'}, {key: 'email', label: 'Email', ltr: true},
        {key: 'status', label: 'Status', render: r => r.status === 'suspended' ? <Badge tone="bad">Suspended</Badge> : <Badge tone="good">Active</Badge>},
        {key: 'subscription', label: 'Subscription', render: r => r.subscription?.active ? <Badge tone="good">{r.subscription.plan === 'plus' ? 'Plus' : 'Essential'} until {fmtDay(r.subscription.expiresAt)}</Badge> : <Badge>None</Badge>},
        {key: 'createdAt', label: 'Signed up', render: r => fmtDay(r.createdAt)}]}/><Pager data={list.data} onPage={list.setPage}/></>}
    </div>
    <aside className="x-card ad-detail" aria-live="polite">
      {!sel ? <p>Choose a learner to see details and actions.</p> : !detail ? <p>Loading…</p> : <>
        <h2>{u.name}</h2>
        <p lang="en" dir="ltr" className="ad-ltr">{u.email} · {u.phone}</p>
        <div className="ad-kv"><span>Status</span>{u.status === 'suspended' ? <Badge tone="bad">Suspended</Badge> : <Badge tone="good">Active</Badge>}<span>Email</span>{u.emailVerified ? <Badge tone="good">Verified</Badge> : <Badge tone="warn">Not verified</Badge>}<span>Subscription</span>{u.subscription ? <Badge tone={u.subscription.active ? 'good' : 'warn'}>{u.subscription.plan === 'plus' ? 'Plus' : 'Essential'} · {u.subscription.active ? 'Active' : 'Expired'} · {fmtDay(u.subscription.expiresAt)}{u.subscription.source && <> · {u.subscription.source === 'manual' ? 'Manual grant' : 'Payment'}</>}</Badge> : <Badge>None</Badge>}<span>Open sessions</span><b>{detail.activeSessions}</b><span>Level</span><b>{detail.learning.level || '—'}</b><span>Learning points</span><b><bdi>{detail.learning.xp} XP</bdi></b><span>Learning sessions</span><b>{detail.learning.sessions}</b><span>Last activity</span><b>{detail.learning.lastActive ? fmtDay(detail.learning.lastActive) : '—'}</b><span>Words to review</span><b>{detail.learning.reviews} ({detail.learning.reviewsDue ?? 0} due now)</b></div>
        <h3>Recent activity</h3>{detail.recentActivity?.length ? detail.recentActivity.map((a, i) => <div className="ad-line" key={i}><span>{a.title}</span><span>{fmtDate(a.date)}</span><Badge tone={a.xp > 0 ? 'good' : 'neutral'}><bdi>+{a.xp} XP</bdi></Badge></div>) : <p>No activity recorded yet.</p>}
        {detail.orders && <><h3>Orders</h3>{detail.orders.length ? detail.orders.map(o => <div className="ad-line" key={o.reference}><span lang="en" dir="ltr">{o.reference}</span><span>{o.plan === 'plus' ? 'Plus' : 'Essential'} · {o.term === 'yearly' ? 'Yearly' : 'Monthly'}</span><Badge>{ORDER_STATUS[o.status] || o.status}</Badge></div>) : <p>No orders.</p>}</>}
        <h3>View as the learner</h3>{asLearner === u.id ? <AsLearnerView id={u.id} onClose={() => setAsLearner(null)} onAuthLost={onAuthLost}/> : <><p>See what this learner sees, read only. Opening it is recorded in the audit log.</p><button type="button" className="ad-btn ghost" onClick={() => setAsLearner(u.id)}>View as this learner</button></>}
        <h3>Timeline</h3>{!timeline ? <button type="button" className="ad-btn ghost" onClick={() => loadTimeline(u.id)}>Show the full timeline</button> : timeline === 'loading' ? <p>Loading…</p> : timeline.error ? <Notice kind="error">{timeline.error}</Notice> : <><ol className="ad-timeline" tabIndex={0} role="region" aria-label="Timeline, newest first">{timeline.items.map((x, i) => <li key={i}><span>{fmtDate(x.at)}</span><Badge tone={x.type === 'order' ? 'warn' : x.type === 'reward' ? 'good' : 'neutral'}>{x.type}</Badge><span>{x.title}</span><small>{x.detail}</small></li>)}</ol>{timeline.ordersHidden && <p><small>Orders are hidden: they need the orders.read permission.</small></p>}</>}
        <h3>Support tickets</h3>{detail.tickets.length ? detail.tickets.map(t => <div className="ad-line" key={t.reference}><span lang="en" dir="ltr">{t.reference}</span><span>{t.subject}</span><Badge>{TICKET_STATUS[t.status] || t.status}</Badge></div>) : <p>No tickets.</p>}
        <Notice kind={act.msg.kind}>{act.msg.text}</Notice>
        {(perms.includes('users.write') || perms.includes('orders.write')) && <div className="ad-actions">
          {perms.includes('users.write') && <>
            {u.status === 'suspended'
              ? <ReasonAction label="Reactivate account" busy={act.busy} onSubmit={b => act.run(() => adminApi(`users/${u.id}/status`, {method: 'PATCH', body: {status: 'active', reason: b.reason}}), 'Account reactivated.').then(after)}/>
              : <ReasonAction label="Suspend account" tone="danger" confirmText="The learner will be blocked from signing in and their sessions will end. Continue?" busy={act.busy} onSubmit={b => act.run(() => adminApi(`users/${u.id}/status`, {method: 'PATCH', body: {status: 'suspended', reason: b.reason}}), 'Account suspended and sessions ended.').then(after)}/>}
            <ReasonAction label="End all sessions" busy={act.busy} onSubmit={b => act.run(() => adminApi(`users/${u.id}/revoke-sessions`, {method: 'POST', body: b}), r => `Ended ${r.revoked} session(s).`).then(after)}/>
            {!u.emailVerified && <ReasonAction label="Mark email verified" busy={act.busy} onSubmit={b => act.run(() => adminApi(`users/${u.id}/verify-email`, {method: 'POST', body: b}), 'Email marked as verified.').then(after)}/>}
          </>}
          {perms.includes('orders.write') && <>
            <ReasonAction label="Grant a manual subscription" busy={act.busy} fields={[{name: 'plan', label: 'Plan', options: {essential: 'Essential', plus: 'Plus'}, default: 'essential'}, {name: 'days', label: 'Number of days (1–400)', type: 'number', default: '30', minValue: 1, maxValue: 400, required: true}]} onSubmit={b => act.run(() => adminApi(`users/${u.id}/entitlements`, {method: 'POST', body: {...b, days: Number(b.days)}}), 'Subscription granted.').then(after)}/>
            {u.subscription && <ReasonAction label="Revoke subscription" tone="danger" confirmText="The learner will lose access immediately. Continue?" busy={act.busy} onSubmit={b => act.run(() => adminApi(`users/${u.id}/entitlements/English`, {method: 'DELETE', body: b}), 'Subscription revoked.').then(after)}/>}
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
        <Select label="Status" value={status} onChange={setStatus} options={ORDER_STATUS}/>
        <Select label="Plan" value={plan} onChange={setPlan} options={{essential: 'Essential', plus: 'Plus'}}/>
      </Toolbar>
      <ListState list={list}/>
      {list.data && <><Table rowKey={r => r.reference} selected={sel} onRow={r => { setSel(r.reference); act.setMsg({kind: '', text: ''}); }} rows={list.data.items} columns={[
        {key: 'reference', label: 'Reference', ltr: true}, {key: 'customer', label: 'Customer', render: r => r.customer?.email || <span>Deleted account</span>, ltr: true},
        {key: 'plan', label: 'Plan', render: r => `${r.plan === 'plus' ? 'Plus' : 'Essential'} · ${r.term === 'yearly' ? 'Yearly' : 'Monthly'}`},
        {key: 'amount', label: 'Amount', render: r => `${r.amount} EGP`}, {key: 'status', label: 'Status', render: r => <Badge tone={r.status === 'paid' ? 'good' : r.status === 'refunded' || r.status === 'failed' ? 'bad' : 'warn'}>{ORDER_STATUS[r.status] || r.status}</Badge>},
        {key: 'createdAt', label: 'Date', render: r => fmtDay(r.createdAt)}]}/><Pager data={list.data} onPage={list.setPage}/></>}
    </div>
    <aside className="x-card ad-detail" aria-live="polite">
      {!o ? <p>Choose an order to see details.</p> : <>
        <h2 lang="en" dir="ltr" className="ad-ltr">{o.reference}</h2>
        <div className="ad-kv"><span>Customer</span><b lang="en" dir="ltr">{o.customer?.email || '—'}</b><span>Amount</span><b>{o.amount} EGP</b><span>Status</span><Badge>{ORDER_STATUS[o.status] || o.status}</Badge><span>Created</span><b>{fmtDate(o.createdAt)}</b><span>Paid</span><b>{fmtDate(o.paidAt)}</b><span>Expires</span><b>{fmtDay(o.expiresAt)}</b>{o.manualPaymentReference && <><span>Manual payment reference</span><b lang="en" dir="ltr">{o.manualPaymentReference}</b></>}{o.paymobOrderId && <><span>Paymob order</span><b lang="en" dir="ltr">{o.paymobOrderId}</b></>}{o.transactionId && <><span>Paymob transaction</span><b lang="en" dir="ltr">{o.transactionId}</b></>}{o.refundedAt && <><span>Refunded</span><b>{fmtDate(o.refundedAt)}</b></>}</div>
        <Notice kind={act.msg.kind}>{act.msg.text}</Notice>
        {perms.includes('orders.write') && <div className="ad-actions">
          {o.status === 'pending_contact' && <ReasonAction label="Activate after checking the payment" busy={act.busy} fields={[{name: 'paymentReference', label: 'Verified payment reference', required: true, min: 6}]} confirmText="Make sure you checked the payment in the bank/merchant records. Continue?" onSubmit={b => act.run(() => adminApi(`orders/${o.reference}/activate`, {method: 'POST', body: b}), 'Order and subscription activated.').then(after)}/>}
          {o.status === 'paid' && <ReasonAction label="Record a refund" tone="danger" confirmText="The linked subscription will be revoked. The money is returned from the payment gateway dashboard. Continue?" busy={act.busy} onSubmit={b => act.run(() => adminApi(`orders/${o.reference}/refund`, {method: 'POST', body: b}), r => r.pending ? 'Refund request saved. Another administrator must approve it before it runs (Approvals section).' : r.notice).then(after)}/>}
          {!['pending_contact', 'paid'].includes(o.status) && <p>No actions are available for this status.</p>}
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
  const t = list.data?.items.find(x => x.reference === sel);
  useEffect(() => { if (t) setEdit({status: t.status, resolution: t.resolution || ''}); }, [sel]);
  return <div className="ad-split">
    <div className="ad-stack">
      <Toolbar q={list.q} setQ={list.setQ} onRefresh={list.reload}><Select label="Status" value={status} onChange={setStatus} options={TICKET_STATUS}/><Select label="Type" value={category} onChange={setCategory} options={CATEGORY}/></Toolbar>
      <ListState list={list}/>
      {list.data && <><Table rowKey={r => r.reference} selected={sel} onRow={r => { setSel(r.reference); act.setMsg({kind: '', text: ''}); }} rows={list.data.items} columns={[
        {key: 'reference', label: 'Reference', ltr: true}, {key: 'subject', label: 'Subject'}, {key: 'category', label: 'Type', render: r => CATEGORY[r.category] || r.category},
        {key: 'status', label: 'Status', render: r => <Badge tone={r.status === 'open' ? 'warn' : r.status === 'resolved' || r.status === 'closed' ? 'good' : 'neutral'}>{TICKET_STATUS[r.status] || r.status}</Badge>}, {key: 'createdAt', label: 'Date', render: r => fmtDay(r.createdAt)}]}/><Pager data={list.data} onPage={list.setPage}/></>}
    </div>
    <aside className="x-card ad-detail" aria-live="polite">
      {!t ? <p>Choose a ticket to view it.</p> : <>
        <h2>{t.subject}</h2><p lang="en" dir="ltr" className="ad-ltr">{t.reference} · {t.customer?.email || <span>Deleted account</span>}</p>
        <div className="ad-message">{t.message}</div>
        <Notice kind={act.msg.kind}>{act.msg.text}</Notice>
        {perms.includes('support.write') ? <form className="ad-reason" onSubmit={async e => { e.preventDefault(); const r = await act.run(() => adminApi('support/' + t.reference, {method: 'PATCH', body: edit}), 'Ticket updated. The customer sees it in the help centre.'); if (r) list.reload(); }}>
          <label><span>Status</span><select value={edit.status} onChange={e => setEdit({...edit, status: e.target.value})}>{Object.entries(TICKET_STATUS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
          <label><span>Reply / resolution (shown to the customer)</span><textarea rows={4} maxLength={800} value={edit.resolution} onChange={e => setEdit({...edit, resolution: e.target.value})}/></label>
          <button className="ad-btn primary" type="submit" disabled={act.busy}>{act.busy ? 'Saving…' : 'Save'}</button>
        </form> : t.resolution && <p><b>Resolution:</b> {t.resolution}</p>}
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
      <Toolbar q={list.q} setQ={list.setQ} onRefresh={list.reload}><Select label="Status" value={status} onChange={setStatus} options={LEAD_STATUS}/><Select label="Type" value={kind} onChange={setKind} options={KIND}/></Toolbar>
      <ListState list={list}/>
      {list.data && <><Table rowKey={r => r.reference} selected={sel} onRow={r => { setSel(r.reference); act.setMsg({kind: '', text: ''}); }} rows={list.data.items} columns={[
        {key: 'name', label: 'Name'}, {key: 'email', label: 'Email', ltr: true}, {key: 'kind', label: 'Type', render: r => KIND[r.kind] || r.kind}, {key: 'language', label: 'Language'},
        {key: 'status', label: 'Status', render: r => <Badge tone={r.status === 'new' ? 'warn' : r.status === 'converted' ? 'good' : 'neutral'}>{LEAD_STATUS[r.status] || r.status}</Badge>}, {key: 'createdAt', label: 'Date', render: r => fmtDay(r.createdAt)}]}/><Pager data={list.data} onPage={list.setPage}/></>}
    </div>
    <aside className="x-card ad-detail" aria-live="polite">
      {!l ? <p>Choose a contact request to view it.</p> : <>
        <h2>{l.name}</h2><p lang="en" dir="ltr" className="ad-ltr">{l.email} · {l.phone}</p>
        <div className="ad-kv"><span>Reference</span><b lang="en" dir="ltr">{l.reference}</b><span>Type</span><b>{KIND[l.kind] || l.kind}</b><span>Language</span><b>{l.language}</b>{l.company && <><span>Organisation</span><b>{l.company}</b></>}{l.plan && <><span>Plan</span><b>{l.plan} · {l.term}</b></>}{l.groupSize && <><span>Group size</span><b>{l.groupSize}</b></>}{l.preferredDate && <><span>Preferred time</span><b>{l.preferredDate} {l.preferredTime} (Cairo) — needs confirmation</b></>}<span>Received</span><b>{fmtDate(l.createdAt)}</b></div>
        {l.message && <div className="ad-message">{l.message}</div>}
        {l.notes?.length > 0 && <><h3>Team notes</h3>{l.notes.map((n, i) => <div className="ad-line" key={i}><span>{fmtDate(n.at)}</span><span>{n.text}</span></div>)}</>}
        <Notice kind={act.msg.kind}>{act.msg.text}</Notice>
        {perms.includes('leads.write') && <form className="ad-reason" onSubmit={async e => { e.preventDefault(); const r = await act.run(() => adminApi('leads/' + l.reference, {method: 'PATCH', body: edit}), 'Contact request updated.'); if (r) { setEdit({...edit, note: ''}); list.reload(); } }}>
          <label><span>Status</span><select value={edit.status} onChange={e => setEdit({...edit, status: e.target.value})}>{Object.entries(LEAD_STATUS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
          <label><span>Note (optional)</span><textarea rows={3} maxLength={1000} value={edit.note} onChange={e => setEdit({...edit, note: e.target.value})}/></label>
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
    <div className="x-card ad-verify"><div><h2><BadgeCheck size={20} aria-hidden="true"/> Log integrity</h2><p>Every entry is linked to the signature of the one before it. Any edit, deletion or reordering breaks verification at that point.</p></div>
      <button type="button" className="ad-btn primary" disabled={act.busy} onClick={async () => setVerify(await act.run(() => adminApi('audit/verify'), r => r.ok ? 'The log is intact.' : 'A problem was found in the log.'))}>{act.busy ? 'Verifying…' : 'Verify the log'}</button>
      {verify && <div className={'ad-verify-result ' + (verify.ok ? 'good' : 'bad')}>{verify.ok ? <>Intact · {verify.checked} signed entries{verify.keyed ? ' with a secret key' : ' (no secret key: set AUDIT_HMAC_KEY)'}{verify.legacy ? ` · ${verify.legacy} old unlinked entries` : ''}</> : <>Problem at entry #{verify.brokenAt}: <span lang="en" dir="ltr">{verify.reason}</span></>}</div>}
      {act.msg.kind === 'error' && <Notice kind="error">{act.msg.text}</Notice>}
    </div>
    <Toolbar q={list.q} setQ={list.setQ} onRefresh={list.reload}><Select label="Event" value={event} onChange={setEvent} options={events}/><Select label="Actor" value={actorType} onChange={setActorType} options={{admin: 'Admin', user: 'Learner', system: 'System', cli: 'Server tool', 'legacy-token': 'Legacy token'}}/></Toolbar>
    <ListState list={list}/>
    {list.data && <><Table rowKey={r => r.id} rows={list.data.items} columns={[
      {key: 'seq', label: '#', render: r => r.seq || '—'}, {key: 'at', label: 'Time', render: r => fmtDate(r.at)}, {key: 'event', label: 'Event', ltr: true},
      {key: 'actor', label: 'Actor', ltr: true, render: r => r.actorLabel}, {key: 'target', label: 'Target', ltr: true, render: r => r.target ? `${r.target.type}:${String(r.target.id).slice(0, 14)}` : '—'},
      {key: 'meta', label: 'Details', render: r => <bdi className="ad-meta" lang="en" dir="ltr">{auditMetaText(r.meta)}</bdi>},
      {key: 'chained', label: 'Linked', render: r => r.chained ? <Badge tone="good">Yes</Badge> : <Badge>Legacy</Badge>}]}/><Pager data={list.data} onPage={list.setPage}/></>}
  </div>;
}

// ---------------------------------------------------------------- settings and feature flags (ADM-7), read-only
// Real values from GET /api/admin/settings. The env switches are never changed here; the live-AI switch is changed
// on the AI usage screen when this console has it. A failed load shows the error.
const ENV_LABEL = {ACCESS_ENFORCEMENT: 'Subscription required for paid content', REQUIRE_VERIFIED_EMAIL: 'Email verification before payment', ADMIN_REQUIRE_MFA: 'Two-step verification required for admins', ADMIN_LEGACY_TOKEN: 'Shared legacy token (read only)'};
// What each raw value means, in Arabic. auto = enforced (a subscription is required); open = paid content open to all.
const VALUE_AR = {
  ACCESS_ENFORCEMENT: {auto: 'Enforced (auto): an active subscription is required', enforced: 'Enforced: an active subscription is required', open: 'Open: paid content is available to everyone'},
  REQUIRE_VERIFIED_EMAIL: {true: 'Required before payment', false: 'Not required'},
  ADMIN_REQUIRE_MFA: {true: 'Required for every admin', false: 'Not required'},
  ADMIN_LEGACY_TOKEN: {true: 'On (read only)', false: 'Off'},
};
const flagText = (key, v) => VALUE_AR[key]?.[String(v)] || (v === true ? 'Configured' : v === false ? 'Not configured' : String(v));
const RISK_LABEL = {good: 'Safe', warn: 'Worth a review', bad: 'Unsafe for production'};
// ---------------------------------------------------------------- price book (ADM-14)
// GET /api/admin/prices: prices in force and the history. A change is a new price with an effective date
// (prices.write, owner only by default; password re-entry and a reason). Orders keep the price they were made with.
const PLAN_AR = {essential: 'Essential', plus: 'Plus'}, TERM_AR = {monthly: 'Monthly', yearly: 'Yearly'};
const egp = minor => (minor / 100).toLocaleString('en-US') + ' EGP';
function PricesScreen({perms, onAuthLost}) {
  const [d, setD] = useState(null), [err, setErr] = useState('');
  const [form, setForm] = useState({plan: 'essential', term: 'monthly', pounds: '', effectiveFrom: ''});
  const act = useAction(onAuthLost);
  const load = useCallback(async () => { setErr(''); setD(null); try { setD(await adminApi('prices')); } catch (e) { if (e.status === 401) onAuthLost(); else setErr(e.message); } }, [onAuthLost]);
  useEffect(() => { load(); }, [load]);
  const canWrite = perms.includes('prices.write');
  const save = async e => {
    e.preventDefault();
    const body = {plan: form.plan, term: form.term, currency: 'EGP', amountMinor: Math.round(Number(form.pounds) * 100), ...(form.effectiveFrom && {effectiveFrom: new Date(form.effectiveFrom).toISOString()})};
    const r = await act.run(() => adminApi('prices', {method: 'POST', body, reasonHint: 'State why the price is changing. Earlier orders keep their price.'}), 'New price saved. Earlier orders are unchanged.');
    if (r) { setForm(f => ({...f, pounds: '', effectiveFrom: ''})); load(); }
  };
  if (err) return <ErrorState message={err} onRetry={load}/>;
  if (!d) return <LoadingState/>;
  return <div className="ad-stack">
    <div className="x-card"><h2><Banknote size={20} aria-hidden="true"/> Current prices</h2>
      <p>Prices are read from the price book when each order is created. An order keeps the price it was created with, so changing a price never changes an earlier order. Online payment is not changed from here.</p>
      <Table rowKey={r => r.id} rows={d.current} columns={[
        {key: 'plan', label: 'Plan', render: r => PLAN_AR[r.plan] || r.plan}, {key: 'term', label: 'Term', render: r => TERM_AR[r.term] || r.term},
        {key: 'amount', label: 'Price', ltr: true, render: r => egp(r.amountMinor)}, {key: 'from', label: 'In effect since', render: r => fmtDate(r.effectiveFrom)}]}/>
    </div>
    {canWrite ? <form className="x-card ad-form" onSubmit={save}><h2>New price</h2>
      <div className="ad-row">
        <label className="ad-filter"><span>Plan</span><select value={form.plan} onChange={e => setForm({...form, plan: e.target.value})}><option value="essential">Essential</option><option value="plus">Plus</option></select></label>
        <label className="ad-filter"><span>Term</span><select value={form.term} onChange={e => setForm({...form, term: e.target.value})}><option value="monthly">Monthly</option><option value="yearly">Yearly</option></select></label>
        <label className="ad-filter"><span>Price (EGP, whole number)</span><input type="number" min="1" step="1" required value={form.pounds} onChange={e => setForm({...form, pounds: e.target.value})}/></label>
        <label className="ad-filter"><span>Effective from (leave empty for now)</span><input type="datetime-local" value={form.effectiveFrom} onChange={e => setForm({...form, effectiveFrom: e.target.value})}/></label>
      </div>
      <button type="submit" className="ad-btn primary" disabled={act.busy || !form.pounds}>Save price</button>
      {/* Always-mounted live region, so the save result is announced (a region added with its text is often missed). */}
      <div className="ad-live" aria-live="polite" aria-atomic="true" data-testid="prices-live"><Notice kind={act.msg.kind} live={false}>{act.msg.text}</Notice></div>
    </form> : <p><small>Changing prices needs the permission <bdi lang="en" dir="ltr">prices.write</bdi> (owner only by default).</small></p>}
    <div className="x-card"><h2>Price history</h2>
      <Table rowKey={r => r.id} rows={d.history} columns={[
        {key: 'plan', label: 'Plan', render: r => `${PLAN_AR[r.plan] || r.plan} · ${TERM_AR[r.term] || r.term}`}, {key: 'amount', label: 'Price', ltr: true, render: r => egp(r.amountMinor)},
        {key: 'from', label: 'Effective from', render: r => fmtDate(r.effectiveFrom)}, {key: 'reason', label: 'Reason', render: r => <bdi>{r.reason}</bdi>}]}/>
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
  const head = <div className="ad-toolbar"><label className="ad-filter"><span>Period</span><select value={days} onChange={e => setDays(Number(e.target.value))}>{[7, 30, 90].map(n => <option key={n} value={n}>{n === 7 ? 'Last 7 days' : `Last ${n} days`}</option>)}</select></label><button type="button" className="ad-icon" onClick={load} title="Refresh" aria-label="Refresh"><RefreshCw size={16}/></button></div>;
  if (err) return <div className="ad-stack">{head}<ErrorState message={err} onRetry={load}/></div>;
  if (!d) return <div className="ad-stack">{head}<LoadingState/></div>;
  return <div className="ad-stack">
    {head}
    <div className="x-card"><h2><GraduationCap size={20} aria-hidden="true"/> Learning quality</h2>
      <p>Period: from <bdi lang="en" dir="ltr">{d.period.from}</bdi> to <bdi lang="en" dir="ltr">{d.period.to}</bdi> (Cairo time) · active learners: <b>{count(d.activeLearners)}</b> · computed at: {fmtDate(d.generatedAt)}</p>
      <p><small>Totals only, no names or texts. Any count below {d.suppressBelow} learners shows «&lt;5» so it does not point to a specific person.</small></p>
    </div>
    <div className="x-card"><h2>Completion and drop-off per lesson</h2>
      <p><small>Completion: who finished the lesson at least once in the period, out of all active learners. Drop-off: for whom this lesson was their last activity, more than {d.idleDays} days ago. Only completed activities are recorded, so unfinished starts do not show.</small></p>
      <Table rowKey={r => r.ref} rows={d.lessons} empty="No activities in this period." columns={[
        {key: 'ref', label: 'Lesson', ltr: true, render: r => r.ref === 'other' ? 'other' : r.ref}, {key: 'learners', label: 'Completed', render: r => count(r.learners)},
        {key: 'completionShare', label: 'Completion rate', render: r => pct(r.completionShare)}, {key: 'stopped', label: 'Stopped after it', render: r => r.stopped == null ? '--' : count(r.stopped)},
        {key: 'dropOffShare', label: 'Drop-off rate', render: r => !d.dropOffAvailable ? '--' : pct(r.dropOffShare)}]}/>
      {!d.dropOffAvailable && <p><small>Drop-off needs a period of {d.minDropOffDays} days or more (at least one day that is {d.idleDays} days old), so «--» shows for this period. Choose 30 or 90 days.</small></p>}
    </div>
    <div className="x-card"><h2>Placement question difficulty</h2>
      <p><small>The share of correct answers per question in the period. The lower the share, the harder the question.</small></p>
      <Table rowKey={r => r.id} rows={d.questions} columns={[
        {key: 'id', label: 'Question', ltr: true, render: r => <span title={r.question}>{r.id} · {r.level} · {r.skill}</span>}, {key: 'learners', label: 'Learners', render: r => count(r.learners)},
        {key: 'attempts', label: 'Attempts', render: r => r.attempts ?? '—'}, {key: 'correctShare', label: 'Correct answers', render: r => r.shareSuppressed ? 'Hidden (<5)' : pct(r.correctShare)}]}/>
    </div>
    <div className="x-card"><h2>Words often forgotten in review</h2>
      <p><small>Words a learner forgot twice or more. Only platform vocabulary words shared by at least {d.suppressBelow} learners are listed{d.repeatedErrors.hiddenWords > 0 && <> · other words not shown: {d.repeatedErrors.hiddenWords}</>}.</small></p>
      <Table rowKey={r => r.word} rows={d.repeatedErrors.words} empty="No word is shared by 5 or more learners." columns={[
        {key: 'word', label: 'Word', ltr: true}, {key: 'learners', label: 'Learners', render: r => count(r.learners)}, {key: 'lapses', label: 'Times forgotten', render: r => r.lapses}]}/>
    </div>
  </div>;
}

function SettingsScreen({onAuthLost, openTab}) {
  const [d, setD] = useState(null), [err, setErr] = useState('');
  const load = useCallback(async () => { setErr(''); setD(null); try { setD(await adminApi('settings')); } catch (e) { if (e.status === 401) onAuthLost(); else setErr(e.message); } }, [onAuthLost]);
  useEffect(() => { load(); }, [load]);
  if (err) return <Notice kind="error">{err}</Notice>;
  if (!d) return <div className="ad-empty">Loading…</div>;
  const hasAiScreen = TABS.some(t => t.id === 'ai');
  return <div className="ad-stack">
    <div className="x-card"><h2>Server environment settings</h2>
      <p>These values are set in the server environment only and cannot be changed here. Changing them needs an environment edit and a restart.</p>
      <Table rowKey={r => r.key} rows={d.env} columns={[
        {key: 'label', label: 'Setting', render: r => ENV_LABEL[r.key] || r.key}, {key: 'key', label: 'Name', ltr: true},
        {key: 'value', label: 'Current value', render: r => <><Badge tone={r.risk}>{RISK_LABEL[r.risk]}</Badge> {flagText(r.key, r.value)} <bdi lang="en" dir="ltr">({String(r.value)})</bdi></>},
        {key: 'default', label: 'Default', render: r => flagText(r.key, r.default)}, {key: 'source', label: 'Source', render: () => 'Set in the server environment'}]}/>
      <p><small>Values come from the server instance that answered this request, and can differ between instances.</small></p>
    </div>
    <div className="x-card"><h2>Runtime switches</h2>
      <Table rowKey={r => r.key} rows={d.runtime} columns={[
        {key: 'key', label: 'Name', ltr: true}, {key: 'value', label: 'Status', render: r => r.key === 'ai_live_off' ? (r.value ? <Badge tone="bad">Live AI is paused</Badge> : <Badge tone="good">Live AI is on</Badge>) : flagText(r.key, r.value)},
        {key: 'changedAt', label: 'Last change', render: r => fmtDate(r.changedAt)},
        {key: 'where', label: 'Change', render: r => r.changedIn === 'ai' && hasAiScreen ? <button type="button" className="ad-btn" onClick={() => openTab('ai')}>Open the AI usage screen</button> : 'Changed on the AI usage screen'}]}/>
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
    if (off && !confirm('Live AI will stop for every learner until you turn it back on. Continue?')) return;
    const r = await act.run(() => adminApi('ai/live', {method: 'POST', body: {off}, reasonHint: 'Do not write personal data in the reason (learner names, phone numbers or contact details).'}), off ? 'Live AI paused.' : 'Live AI turned back on.');
    if (r) load();
  };
  const head = <div className="ad-toolbar"><label className="ad-filter"><span>Period</span><select value={days} onChange={e => setDays(Number(e.target.value))}>{[1, 7, 30, 90].map(n => <option key={n} value={n}>{n === 1 ? 'Day' : n === 7 ? 'Last 7 days' : `Last ${n} days`}</option>)}</select></label><button type="button" className="ad-icon" onClick={load} title="Refresh" aria-label="Refresh"><RefreshCw size={16}/></button></div>;
  if (err) return <div className="ad-stack">{head}<Notice kind="error">{err}</Notice></div>;
  if (!d) return <div className="ad-stack">{head}<div className="ad-empty">Loading…</div></div>;
  const live = d.live || {};
  return <div className="ad-stack">
    {head}
    <div className="x-card ad-ai-live">
      <h2><Activity size={20} aria-hidden="true"/> Live AI</h2>
      <p>{!live.configured ? <Badge tone="warn">Not configured (no provider key)</Badge> : live.off ? <Badge tone="bad">Suspended</Badge> : <Badge tone="good">On</Badge>}
        {live.at && <> · last change {fmtDate(live.at)}{live.by && <> by <bdi>{live.byLabel || live.by}</bdi></>}{live.reason && <> · reason: <bdi>{live.reason}</bdi></>}</>}</p>
      <p>Pausing makes the coach reply with a pause message, and scenes continue in guided mode. No request reaches the provider until you turn it back on.</p>
      {canSwitch ? <div className="ad-row">{live.off
        ? <button type="button" className="ad-btn primary" disabled={act.busy} onClick={() => toggle(false)}>Turn back on</button>
        : <button type="button" className="ad-btn danger" disabled={act.busy} onClick={() => toggle(true)}>Pause live AI</button>}</div>
        : <p><small>Changing the state needs the permission <bdi lang="en" dir="ltr">ai.write</bdi>.</small></p>}
      <Notice kind={act.msg.kind}>{act.msg.text}</Notice>
    </div>
    <div className="x-card">
      <h2>Daily cap per plan</h2>
      <p>Essential: <b>{d.caps.essential}</b> live requests a day · Plus: <b>{d.caps.plus}</b> live requests a day. Resets at midnight Cairo time. «Near the cap» = {d.nearLimitPercent}% or more of today's cap (only successful requests are counted).</p>
      {!d.priceConfigured && <Notice kind="info">The provider price is not set (<bdi lang="en" dir="ltr">AI_PRICE_IN_PER_1K_MICRO</bdi> / <bdi lang="en" dir="ltr">AI_PRICE_OUT_PER_1K_MICRO</bdi>), so the cost shows «—», not zero.</Notice>}
    </div>
    {/* ADM-9: rows per learner come only to roles with users.read or ai.write; others see the totals line below. */}
    {!d.perLearnerDay && <div className="x-card"><p>Total: {d.total.calls} requests · {usd(d.total.costMicroUsd, d.priceConfigured)}. Per-learner rows need the permission <bdi lang="en" dir="ltr">users.read</bdi> or <bdi lang="en" dir="ltr">ai.write</bdi>.</p></div>}
    {d.nearLimit && <div className="x-card"><h2>Near the cap today ({d.nearLimit.length})</h2>
      {d.nearLimit.length ? <Table rowKey={r => r.userId} rows={d.nearLimit} columns={[
        {key: 'userId', label: 'Learner', ltr: true, render: r => <span title={r.userId}>{r.userId.slice(0, 12)}</span>}, {key: 'plan', label: 'Plan', render: r => PLAN_LABEL[r.plan] || 'No plan'},
        {key: 'calls', label: 'Requests today', render: r => `${r.calls} / ${r.cap}`}, {key: 'cost', label: 'Cost', ltr: true, render: r => usd(r.costMicroUsd, d.priceConfigured)}]}/> : <p>Nobody is near the cap today.</p>}
    </div>}
    {d.perLearnerDay && <div className="x-card"><h2>Cost per learner per day</h2>
      {d.perLearnerDay.length ? <Table rowKey={r => r.userId + r.day} rows={d.perLearnerDay} columns={[
        {key: 'day', label: 'Day', ltr: true}, {key: 'userId', label: 'Learner', ltr: true, render: r => <span title={r.userId}>{r.userId.slice(0, 12)}</span>}, {key: 'plan', label: 'Plan', render: r => PLAN_LABEL[r.plan] || 'No plan'},
        {key: 'calls', label: 'Orders', render: r => r.calls}, {key: 'cost', label: 'Cost', ltr: true, render: r => usd(r.costMicroUsd, d.priceConfigured)}]}/> : <p>No usage in this period.</p>}
      <p><small>The table shows the top 200 rows only (newest first, then highest cost). Total: {d.total.calls} requests · {usd(d.total.costMicroUsd, d.priceConfigured)} · learners by id only, no message text.</small></p>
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
  const update = (a, body, text) => act.run(() => adminApi('admins/' + a.id, {method: 'PATCH', body}), r => r.pending ? text : 'Disabled without a second approval, because no other admin can manage administrators.').then(r => { if (r) list.reload(); });
  return <div className="ad-stack">
    <Toolbar q={list.q} setQ={list.setQ} onRefresh={list.reload}/>
    <Notice kind={act.msg.kind}>{act.msg.text}</Notice>
    <ListState list={list}/>
    {list.data && <><Table rowKey={r => r.id} rows={list.data.items} columns={[
      {key: 'name', label: 'Name', render: r => <>{r.name}{r.id === me.id && <Badge>You</Badge>}</>}, {key: 'email', label: 'Email', ltr: true},
      {key: 'role', label: 'Role', render: r => canWrite && r.id !== me.id ? <select aria-label={'Role ' + r.email} value={r.role} disabled={act.busy} onChange={e => update(r, {role: e.target.value}, PENDING_TEXT)}>{Object.keys(ROLE_LABEL).filter(k => k !== 'owner' || me.role === 'owner').map(k => <option key={k} value={k}>{ROLE_LABEL[k]}</option>)}</select> : ROLE_LABEL[r.role] || r.role},
      {key: 'status', label: 'Status', render: r => r.status === 'active' ? <Badge tone="good">Active</Badge> : <Badge tone="bad">Off</Badge>},
      {key: 'mfa', label: 'Two-step verification', render: r => r.mfaEnabled ? <Badge tone="good">Configured</Badge> : <Badge tone="warn">Not configured</Badge>},
      {key: 'lastLoginAt', label: 'Last sign-in', render: r => fmtDate(r.lastLoginAt)},
      {key: 'mfaReset', label: '', render: r => canWrite && r.id !== me.id && r.mfaEnabled ? <ReasonAction label="Reset two-step verification" tone="danger" confirmText={`${r.email} will be asked to set up two-step verification again and their sessions will end. Confirm their identity first. Continue?`} busy={act.busy} onSubmit={b => act.run(() => adminApi(`admins/${r.id}/mfa/reset`, {method: 'POST', body: b}), 'Two-step verification reset.').then(x => { if (x) list.reload(); return !!x; })}/> : null},
      {key: 'actions', label: '', render: r => canWrite && r.id !== me.id ? <button type="button" className={'ad-btn ' + (r.status === 'active' ? 'danger' : '')} disabled={act.busy} onClick={() => { if (r.status !== 'active' || confirm(`Disable ${r.email}? Their sessions will end at once.`)) update(r, {status: r.status === 'active' ? 'disabled' : 'active'}, PENDING_TEXT); }}>{r.status === 'active' ? 'Disable' : 'Enable'}</button> : null}]}/><Pager data={list.data} onPage={list.setPage}/></>}
    {canWrite && <form className="x-card ad-create" onSubmit={async e => { e.preventDefault(); const r = await act.run(() => adminApi('admins', {method: 'POST', body: form}), 'Administrator account created. Share the password over a secure channel and ask them to change it.'); if (r) { setForm({email: '', name: '', role: 'support', password: ''}); list.reload(); } }}>
      <h2><KeyRound size={20} aria-hidden="true"/> Add an administrator</h2>
      <div className="ad-grid">
        <label>Name<input value={form.name} onChange={e => setForm({...form, name: e.target.value})} required minLength={2} maxLength={80}/></label>
        <label>Email<input type="email" lang="en" dir="ltr" value={form.email} onChange={e => setForm({...form, email: e.target.value})} required/></label>
        <label>Role<select value={form.role} onChange={e => setForm({...form, role: e.target.value})}>{Object.keys(ROLE_LABEL).filter(k => k !== 'owner' || me.role === 'owner').map(k => <option key={k} value={k}>{ROLE_LABEL[k]}</option>)}</select></label>
        <label>Temporary password (at least 12 characters)<input type="password" lang="en" dir="ltr" autoComplete="new-password" value={form.password} onChange={e => setForm({...form, password: e.target.value})} required minLength={12} maxLength={128}/></label>
      </div>
      <button className="ad-btn primary" type="submit" disabled={act.busy}>{act.busy ? 'Creating…' : 'Create account'}</button>
    </form>}
    {roles && <div className="x-card"><h2><ClipboardList size={20} aria-hidden="true"/> Permission matrix</h2><p>Roles are defined on the server; the server enforces the permission on every request, whatever the interface shows.</p>
      <div className="ad-table-wrap"><table className="ad-table ad-matrix"><thead><tr><th scope="col">Permission</th>{Object.keys(roles.roles).map(r => <th key={r} scope="col">{ROLE_LABEL[r] || r}</th>)}</tr></thead>
        <tbody>{Object.entries(roles.permissions).map(([p, desc]) => <tr key={p}><td><b lang="en" dir="ltr">{p}</b><small>{desc}</small></td>{Object.entries(roles.roles).map(([r, def]) => <td key={r} className="ad-center">{def.permissions.includes(p) ? <span aria-label="Allowed">✓</span> : <span aria-label="Not allowed" className="ad-dim">—</span>}</td>)}</tr>)}</tbody></table></div></div>}
  </div>;
}

// ---------------------------------------------------------------- password change
function PasswordPanel({onAuthLost}) {
  const [f, setF] = useState({currentPassword: '', newPassword: ''});
  const act = useAction(onAuthLost);
  return <form className="x-card ad-password" onSubmit={async e => { e.preventDefault(); const r = await act.run(() => adminApi('auth/password', {method: 'POST', body: f}), r => r.message); if (r) setF({currentPassword: '', newPassword: ''}); }}>
    <h2>Change password</h2>
    <label>Current<input type="password" lang="en" dir="ltr" autoComplete="current-password" value={f.currentPassword} onChange={e => setF({...f, currentPassword: e.target.value})} required/></label>
    <label>New (at least 12 characters)<input type="password" lang="en" dir="ltr" autoComplete="new-password" value={f.newPassword} onChange={e => setF({...f, newPassword: e.target.value})} required minLength={12}/></label>
    <div className="ad-row"><button className="ad-btn primary" type="submit" disabled={act.busy}>Save</button></div>
    <Notice kind={act.msg.kind}>{act.msg.text}</Notice>
  </form>;
}

// QR for the otpauth URI, drawn in the browser by qr.js (no request, no log). If it cannot be drawn, the key and link below remain.
function MfaQr({uri}) {
  const qr = useMemo(() => { try { return encodeQr(uri); } catch { return null; } }, [uri]);
  if (!qr) return <small className="ad-qr-none">Could not show the QR code. Use the key or link below.</small>;
  const n = qr.size + 8;
  return <svg className="ad-qr" role="img" aria-label="QR code to add the account to an authenticator app" viewBox={`0 0 ${n} ${n}`} shapeRendering="crispEdges"><rect width={n} height={n} fill="#fff"/><path d={qrSvgPath(qr.modules)} fill="#000"/></svg>;
}

// Two-factor authentication: enroll (setup key -> confirm code -> recovery codes shown once) or disable.
function MfaPanel({session, onAuthLost, onChanged}) {
  const act = useAction(onAuthLost);
  const [setup, setSetup] = useState(null), [code, setCode] = useState(''), [codes, setCodes] = useState(null), [dis, setDis] = useState({password: '', code: ''});
  const enabled = session.admin.mfaEnabled;
  if (codes) return <div className="x-card ad-mfa">
    <h2><ShieldCheck size={20} aria-hidden="true"/> Two-step verification is on</h2>
    <Notice kind="info">Save these recovery codes somewhere safe (a password manager or paper in a locked place). Each code works once if you lose your phone, and they will not be shown again.</Notice>
    <ol className="ad-codes" lang="en" dir="ltr">{codes.map(c => <li key={c}><code>{c}</code></li>)}</ol>
    <div className="ad-row"><button type="button" className="ad-btn" onClick={() => navigator.clipboard?.writeText(codes.join('\n'))}>Copy codes</button><button type="button" className="ad-btn primary" onClick={() => { setCodes(null); onChanged(); }}>I saved them, continue</button></div>
  </div>;
  if (enabled) return <form className="x-card ad-mfa" onSubmit={async e => { e.preventDefault(); if (!confirm('Sign-in will use the password only. Continue?')) return; const r = await act.run(() => adminApi('mfa/disable', {method: 'POST', body: dis}), 'Two-step verification turned off.'); if (r) { setDis({password: '', code: ''}); onChanged(); } }}>
    <h2><ShieldCheck size={20} aria-hidden="true"/> Two-step verification</h2>
    <p><Badge tone="good">Configured</Badge> {session.recoveryCodesLeft != null && <>· remaining {session.recoveryCodesLeft} recovery codes{session.recoveryCodesLeft <= 2 && ' — ask the owner for a reset to issue new codes'}</>}</p>
    <h3>Turn off two-step verification</h3>
    <label>Password<input type="password" lang="en" dir="ltr" autoComplete="current-password" value={dis.password} onChange={e => setDis({...dis, password: e.target.value})} required/></label>
    <label>Current app code<input lang="en" dir="ltr" className="ad-code" inputMode="numeric" autoComplete="one-time-code" maxLength={7} value={dis.code} onChange={e => setDis({...dis, code: e.target.value})} required/></label>
    <div className="ad-row"><button className="ad-btn danger" type="submit" disabled={act.busy}>Turn off</button></div>
    <Notice kind={act.msg.kind}>{act.msg.text}</Notice>
  </form>;
  return <div className="x-card ad-mfa">
    <h2><ShieldCheck size={20} aria-hidden="true"/> Turn on two-step verification</h2>
    {session.mfaAvailable === false ? <Notice kind="error">Two-step verification is not configured on this server. Set ADMIN_MFA_KEY first.</Notice> : !setup ? <>
      <p>Protects your account even if your password leaks. You need an authenticator app such as Google Authenticator, Microsoft Authenticator or 1Password.</p>
      <div className="ad-row"><button type="button" className="ad-btn primary" disabled={act.busy} onClick={async () => { const r = await act.run(() => adminApi('mfa/setup', {method: 'POST'}), ''); if (r) setSetup(r); }}>Start setup</button></div>
    </> : <form className="ad-stack" onSubmit={async e => { e.preventDefault(); const r = await act.run(() => adminApi('mfa/enable', {method: 'POST', body: {code}}), r => r.message); if (r) { setCodes(r.recoveryCodes); setSetup(null); setCode(''); } }}>
      <ol className="ad-steps">
        <li>Open the authenticator app, choose «Add account», then scan this code:<MfaQr uri={setup.otpauthUri}/></li>
        <li>Or choose «Enter a setup key» and type this key (type: time based):<div className="ad-secret" lang="en" dir="ltr">{setup.secret.match(/.{1,4}/g).join(' ')}</div><small>On a phone you can open the <a href={setup.otpauthUri} lang="en" dir="ltr">direct add link</a>.</small></li>
        <li>Enter the 6-digit code shown in the app.</li>
      </ol>
      <label>Verification code<input lang="en" dir="ltr" className="ad-code" inputMode="numeric" autoComplete="one-time-code" maxLength={7} value={code} onChange={e => setCode(e.target.value)} required autoFocus/></label>
      <div className="ad-row"><button className="ad-btn primary" type="submit" disabled={act.busy}>{act.busy ? 'Verifying…' : 'Enable'}</button><button type="button" className="ad-btn ghost" onClick={() => setSetup(null)}>Cancel</button></div>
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
  const cancel = () => onDone(null, new ApiError('Action cancelled.', 0));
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
      else { setError(err.status === 403 ? (needCode ? 'Wrong password or code.' : 'Wrong password.') : err.message); setPassword(''); setCode(''); setBusy(false); first.current?.focus(); }
    }
  };
  return <div className="ad-modal-back" onKeyDown={onKey}>
    <form ref={box} className="x-card ad-modal" role="dialog" aria-modal="true" aria-labelledby="ad-su-title" aria-describedby="ad-su-help" onSubmit={submit}>
      <h2 id="ad-su-title"><ShieldCheck size={20} aria-hidden="true"/> Confirm a sensitive action</h2>
      <p id="ad-su-help">{needPassword ? (needCode ? 'Enter your password and the code from your authenticator app to continue. The confirmation stays valid for 5 minutes.' : 'Enter your password again to continue. The confirmation stays valid for 5 minutes.') : 'Write the reason for this action. It is recorded in the audit log.'}</p>
      {needPassword && <label>Password<input ref={first} type="password" lang="en" dir="ltr" autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)} required/></label>}
      {needCode && <label>Authenticator code<input type="text" lang="en" dir="ltr" autoComplete="one-time-code" maxLength={64} value={code} onChange={e => setCode(e.target.value)} required aria-describedby="ad-su-code-help"/></label>}
      {needCode && <p id="ad-su-code-help" className="ad-hint">Six digits from your authenticator app. A recovery code also works. If you signed in less than a minute ago, wait for the next code.</p>}
      {needReason && <label><span>Reason (at least 5 characters, recorded in the audit log)</span><textarea ref={needPassword ? undefined : first} rows={3} minLength={5} maxLength={500} value={reason} onChange={e => setReason(e.target.value)} required aria-describedby={hint ? 'ad-su-hint' : undefined}/></label>}
      {needReason && hint && <p id="ad-su-hint" className="ad-hint">{hint}</p>}
      <Notice kind="error">{error}</Notice>
      <div className="ad-row"><button type="submit" className="ad-btn primary" disabled={busy || !valid}>{busy ? 'Confirming…' : 'Confirm'}</button><button type="button" className="ad-btn ghost" onClick={cancel}>Cancel</button></div>
    </form>
  </div>;
}

// ---------------------------------------------------------------- approvals (second approver)
const APPROVAL_KIND = {refund: 'Order refund', admin_update: 'Admin change'};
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
      <span>Request</span><b lang="en" dir="ltr">{i.target}</b>
      <span>Learner</span>{s ? <b><bdi>{s.learnerName || '—'}</bdi> <bdi lang="en" dir="ltr">{s.learnerEmail || ''}</bdi></b> : <b>Not available</b>}
      <span>Amount</span><b>{s ? <bdi>{money(s)}</bdi> : 'Not available'}</b>
    </div>;
    return <div className="ad-kv">
      <span>Admin</span>{s ? <b><bdi>{s.adminName}</bdi> <bdi lang="en" dir="ltr">{s.adminEmail}</bdi></b> : <b>Not available</b>}
      <span>Change</span><b lang="en" dir="ltr">{[i.payload.role && `role: ${i.payload.role}`, i.payload.status && `status: ${i.payload.status}`].filter(Boolean).join(' · ')}</b>
    </div>;
  };
  const decide = async (i, what, reason) => { const r = await act.run(() => adminApi(`approvals/${i.id}/${what}`, {method: 'POST', body: {reason}}), what === 'approve' ? 'Approved and carried out.' : 'Request rejected.'); if (r) load(); return !!r; };
  return <div className="ad-stack">
    <div className="x-card"><h2><BadgeCheck size={20} aria-hidden="true"/> Requests awaiting approval</h2><p>Refunds and admin role changes only run after another administrator approves them. You cannot approve your own request.</p></div>
    <Notice kind={act.msg.kind}>{act.msg.text}</Notice>
    {error && <Notice kind="error">{error}</Notice>}
    {!items ? <div className="ad-empty">Loading…</div> : !items.length ? <div className="ad-empty">No pending requests.</div> :
      <div className="ad-stack">{items.map(i => <div className="x-card ad-approval" key={i.id}>
        <div className="ad-line"><b>{APPROVAL_KIND[i.kind] || i.kind}</b><span>{fmtDate(i.requestedAt)}</span></div>
        {detail(i)}
        <p>Requested by: <bdi lang="en" dir="ltr">{i.requestedByLabel}</bdi>{i.mine && <Badge>Your request</Badge>}</p>
        <p>Reason: {i.reason}</p>
        {i.mine ? <div className="ad-row"><span>Waiting for another administrator to approve.</span><button type="button" className="ad-btn ghost" disabled={act.busy} onClick={() => decide(i, 'reject', 'Request withdrawn')}>Withdraw request</button></div>
          : <div className="ad-actions"><ReasonAction label="Approve and run" busy={act.busy} confirmText="The action will run now. Continue?" onSubmit={b => decide(i, 'approve', b.reason)}/><ReasonAction label="Reject" tone="danger" busy={act.busy} onSubmit={b => decide(i, 'reject', b.reason)}/></div>}
      </div>)}</div>}
  </div>;
}

// ---------------------------------------------------------------- console shell
export default function AdminConsole() {
  const [session, setSession] = useState(undefined), [expired, setExpired] = useState(false), [tab, setTab] = useState('overview'), [pw, setPw] = useState(false);
  const mounted = useRef(true);
  const [suReq, setSuReq] = useState(null), [idleWarn, setIdleWarn] = useState(false);
  useEffect(() => { adminApi('auth/me').then(setSession).catch(() => setSession(null)); return () => { mounted.current = false; }; }, []);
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
    const t = setInterval(() => { const left = idle - (Date.now() - lastApiAt); setIdleWarn(left <= 120000 && left > 0); if (left <= 0) onAuthLost(); }, 5000);
    return () => clearInterval(t);
  }, [hasSession, idleMs, onAuthLost]);
  const extend = async () => { try { await adminApi('auth/me'); setIdleWarn(false); } catch { onAuthLost(); } };
  const overlay = suReq && <StepUpDialog request={suReq.req} mfa={!!session?.admin?.mfaEnabled} onDone={(r, err) => { const q = suReq; setSuReq(null); if (err) q.reject(err); else q.resolve(r); }}/>;
  const idleBanner = idleWarn && <div className="ad-notice info ad-idle" role="alert"><span>Your session will end soon because of inactivity (less than two minutes).</span> <button type="button" className="ad-btn primary" onClick={extend}>Stay signed in</button></div>;
  if (session === undefined) return <section className="x-page"><div className="x-card">Checking your session…</div></section>;
  if (!session) return <SignIn expired={expired} onSignedIn={d => { setExpired(false); setSession(d); const first = TABS.find(t => allowed(t, d.permissions) && (!Array.isArray(d.modules) || d.modules.includes(t.id))); setTab(first?.id || 'overview'); adminApi('auth/me').then(setSession).catch(() => {}); }}/>;
  const perms = session.permissions || [];
  // ADM-8: only sections the server reports as working for this role (session.modules); permission check kept as well.
  const tabs = TABS.filter(t => allowed(t, perms) && (!Array.isArray(session.modules) || session.modules.includes(t.id)));
  const current = tabs.find(t => t.id === tab) ? tab : tabs[0]?.id;
  const logout = async () => { try { await adminApi('auth/logout', {method: 'POST'}); } catch {} clearSwCaches(); setSession(null); setExpired(false); };
  const refresh = () => adminApi('auth/me').then(setSession).catch(onAuthLost);
  const props = {perms, onAuthLost, me: session.admin};
  const security = <><MfaPanel session={session} onAuthLost={onAuthLost} onChanged={refresh}/><PasswordPanel onAuthLost={onAuthLost}/></>;
  // ADMIN_REQUIRE_MFA: nothing but enrollment until two-factor authentication is on.
  if (session.mfaEnrollmentRequired) return <section className="x-page ad-page">
    <header className="ad-head"><div><span className="ad-kicker">USAM Language Operations</span><h1>Operations console</h1></div><div className="ad-who"><span><b>{session.admin.name}</b><small>{ROLE_LABEL[session.admin.role]}</small></span><button type="button" className="ad-btn ghost" onClick={logout}><LogOut size={15} aria-hidden="true"/> Sign out</button></div></header>
    <Notice kind="info">This server requires two-step verification for every admin. Turn it on to continue.</Notice>
    {security}
    {overlay}
  </section>;
  const env = envBadge(session.deployment?.environment);
  return <section className="x-page ad-page">
    <div className={'ad-envbar' + (env.production ? ' prod' : '')} role="note" aria-label="Product and environment">
      <b>USAM Language</b><span>Operations console</span><Badge tone={env.tone}>{env.label}</Badge>
      {session.deployment?.origin && <bdi lang="en" dir="ltr" className="ad-envbar-origin">{session.deployment.origin}</bdi>}
    </div>
    <header className="ad-head">
      <div><span className="ad-kicker">USAM Language Operations</span><h1>Operations console</h1></div>
      <div className="ad-who"><span><b>{session.admin.name}</b><small>{ROLE_LABEL[session.admin.role] || session.admin.role}{session.legacy ? ' · legacy token (read only)' : ''}</small></span>
        {!session.legacy && <button type="button" className="ad-btn ghost" aria-expanded={pw} onClick={() => setPw(!pw)}><KeyRound size={15} aria-hidden="true"/> Security{session.admin.mfaEnabled ? '' : ' ⚠'}</button>}
        <button type="button" className="ad-btn ghost" onClick={logout}><LogOut size={15} aria-hidden="true"/> Sign out</button></div>
    </header>
    {session.legacy && <Notice kind="info">You are using the shared legacy admin token (read only). Create personal admin accounts, then turn off ADMIN_LEGACY_TOKEN.</Notice>}
    {pw && <div className="ad-security">{security}</div>}
    <CommandPalette tabs={tabs} perms={perms} onGo={setTab}/>
    <nav className="x-tabs ad-tabs ad-nav-groups" aria-label="Console sections">{groupTabs(tabs).map(g => <div key={g.id} className="ad-nav-group" role="group" aria-labelledby={'nav-' + g.id}>
      <span id={'nav-' + g.id} className="ad-nav-label">{g.label}</span>
      {g.tabs.map(t => <button type="button" key={t.id} className={current === t.id ? 'active' : ''} aria-current={current === t.id ? 'page' : undefined} onClick={() => setTab(t.id)}><t.icon size={16} aria-hidden="true"/> {t.label}</button>)}
    </div>)}</nav>
    {!tabs.length ? <NoPermission text="No sections are available for your role."/>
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
