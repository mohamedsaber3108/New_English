// ADM-16 console inbox and alert-rule view (GET /api/admin/notifications). In-app only: no email or WhatsApp.
// Each notification says what happened, since when, the impact, and opens the section where it is handled.
// Acknowledge and snooze ask for a reason (the console's reason dialog) and are written to the audit log.
// Kept out of Admin.jsx so that file stays small; it uses the console's shared pieces exported there.
import React, {useCallback, useEffect, useState} from 'react';
import {Bell, RefreshCw} from 'lucide-react';
import {adminApi, useAction, Table, Notice, Badge, fmtDate} from './Admin.jsx';
import {ErrorState, LoadingState} from './AdminStates.jsx';

export const InboxIcon = Bell;
const SEVERITY = {high: ['bad', 'High'], medium: ['warn', 'Medium'], low: ['neutral', 'Low']};
const STATE = {open: ['warn', 'New'], acknowledged: ['neutral', 'Followed up'], snoozed: ['neutral', 'Snoozed'], resolved: ['good', 'Ended']};
const SECTION = {overview: 'Overview', ai: 'AI usage', approvals: 'Approvals', orders: 'Orders & subscriptions', support: 'Support'};

export function InboxScreen({onAuthLost, openTab}) {
  const [d, setD] = useState(null), [err, setErr] = useState(''), [hours, setHours] = useState(4);
  const act = useAction(onAuthLost);
  const load = useCallback(async () => { setErr(''); try { setD(await adminApi('notifications')); } catch (e) { if (e.status === 401) onAuthLost(); else setErr(e.message); } }, [onAuthLost]);
  useEffect(() => { load(); }, [load]);
  const run = async (n, what) => {
    const body = what === 'snooze' ? {hours} : {};
    const r = await act.run(() => adminApi(`notifications/${n.id}/${what}`, {method: 'POST', body, reasonHint: 'The reason is recorded in the audit log. Do not write personal data.'}), what === 'snooze' ? `Alert snoozed for ${hours} hour(s).` : 'Follow-up recorded.');
    if (r) load();
  };
  const head = <div className="ad-toolbar"><button type="button" className="ad-icon" onClick={load} title="Refresh" aria-label="Refresh alerts"><RefreshCw size={16}/></button></div>;
  if (err) return <div className="ad-stack">{head}<ErrorState message={err} onRetry={load}/></div>;
  if (!d) return <div className="ad-stack">{head}<LoadingState/></div>;
  return <div className="ad-stack">
    {head}
    <div className="x-card"><h2><Bell size={20} aria-hidden="true"/> Alerts ({d.open} new)</h2>
      <p>Alerts inside the console only; nothing is sent outside the console. Rules are checked when this page opens. Titles never contain personal data.</p>
      <label className="ad-filter"><span>Snooze for</span><select value={hours} onChange={e => setHours(Number(e.target.value))}>{d.snoozeHours.map(h => <option key={h} value={h}>{h} hour(s)</option>)}</select></label>
      <Notice kind={act.msg.kind}>{act.msg.text}</Notice>
      <Table rowKey={n => n.id} rows={d.items} empty="No alerts." columns={[
        {key: 'title', label: 'Alert', render: n => <><b>{n.title}</b>{n.count > 1 && <> ({n.count})</>}<br/><small>{n.impact}</small></>},
        {key: 'severity', label: 'Severity', render: n => <Badge tone={(SEVERITY[n.severity] || SEVERITY.low)[0]}>{(SEVERITY[n.severity] || SEVERITY.low)[1]}</Badge>},
        {key: 'when', label: 'Since', render: n => <>{fmtDate(n.firstSeenAt)}{n.resolvedAt && <><br/><small>Ended {fmtDate(n.resolvedAt)}</small></>}</>},
        {key: 'state', label: 'Status', render: n => <><Badge tone={STATE[n.state][0]}>{STATE[n.state][1]}</Badge>{n.state === 'snoozed' && <><br/><small>until {fmtDate(n.snoozedUntil)}</small></>}{(n.ackReason || n.snoozeReason) && <><br/><small><bdi>{n.state === 'snoozed' ? n.snoozeReason : n.ackReason}</bdi></small></>}</>},
        {key: 'act', label: 'Action', render: n => <div className="ad-row">
          <button type="button" className="ad-btn" onClick={() => openTab(n.link)}>Open {SECTION[n.link] || n.link}</button>
          {n.canAct && n.state !== 'resolved' && n.state !== 'acknowledged' && <button type="button" className="ad-btn" disabled={act.busy} onClick={() => run(n, 'ack')}>Followed up</button>}
          {n.canAct && n.state !== 'resolved' && <button type="button" className="ad-btn" disabled={act.busy} onClick={() => run(n, 'snooze')}>Snooze</button>}
        </div>}]}/>
    </div>
    <div className="x-card"><h2>Alert rules</h2>
      <p>The rules for your role: what they watch, when they fire, the impact, and where to follow up.</p>
      <Table rowKey={r => r.id} rows={d.rules} columns={[
        {key: 'title', label: 'Rule', render: r => <b>{r.title}</b>}, {key: 'what', label: 'What it watches'}, {key: 'when', label: 'When it fires'},
        {key: 'impact', label: 'Impact'}, {key: 'link', label: 'Section', render: r => SECTION[r.link] || r.link}]}/>
    </div>
  </div>;
}
