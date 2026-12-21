// ADM-16 console inbox and alert-rule view (GET /api/admin/notifications). In-app only: no email or WhatsApp.
// Each notification says what happened, since when, the impact, and opens the section where it is handled.
// Acknowledge and snooze ask for a reason (the console's reason dialog) and are written to the audit log.
// Kept out of Admin.jsx so that file stays small; it uses the console's shared pieces exported there.
import React, {useCallback, useEffect, useState} from 'react';
import {Bell, RefreshCw} from 'lucide-react';
import {adminApi, useAction, Table, Notice, Badge, fmtDate} from './Admin.jsx';
import {ErrorState, LoadingState} from './AdminStates.jsx';
import {t} from './i18n/index.js';

export const InboxIcon = Bell;
const SEVERITY = {high: ['bad', 'High'], medium: ['warn', 'Medium'], low: ['neutral', 'Low']};
const STATE = {open: ['warn', 'New'], acknowledged: ['neutral', t('inbox.state.1')], snoozed: ['neutral', 'Snoozed'], resolved: ['good', 'Ended']};
const SECTION = {overview: 'Overview', ai: t('inbox.section.1'), approvals: 'Approvals', orders: t('inbox.section.2'), support: 'Support'};

export function InboxScreen({onAuthLost, openTab}) {
  const [d, setD] = useState(null), [err, setErr] = useState(''), [hours, setHours] = useState(4);
  const act = useAction(onAuthLost);
  const load = useCallback(async () => { setErr(''); try { setD(await adminApi('notifications')); } catch (e) { if (e.status === 401) onAuthLost(); else setErr(e.message); } }, [onAuthLost]);
  useEffect(() => { load(); }, [load]);
  const run = async (n, what) => {
    const body = what === 'snooze' ? {hours} : {};
    const r = await act.run(() => adminApi(`notifications/${n.id}/${what}`, {method: 'POST', body, reasonHint: t('inbox.inboxscreen.1')}), what === 'snooze' ? t('inbox.inboxscreen.2', {v0: hours}) : t('inbox.inboxscreen.3'));
    if (r) load();
  };
  const head = <div className="ad-toolbar"><button type="button" className="ad-icon" onClick={load} title={t('inbox.inboxscreen.4')} aria-label={t('inbox.inboxscreen.5')}><RefreshCw size={16}/></button></div>;
  if (err) return <div className="ad-stack">{head}<ErrorState message={err} onRetry={load}/></div>;
  if (!d) return <div className="ad-stack">{head}<LoadingState/></div>;
  return <div className="ad-stack">
    {head}
    <div className="x-card"><h2><Bell size={20} aria-hidden="true"/>{' '}{t('inbox.inboxscreen.6')}{d.open}{' '}{t('inbox.inboxscreen.7')}</h2>
      <p>{t('inbox.inboxscreen.8')}</p>
      <label className="ad-filter"><span>{t('inbox.inboxscreen.9')}</span><select value={hours} onChange={e => setHours(Number(e.target.value))}>{d.snoozeHours.map(h => <option key={h} value={h}>{h}{' '}{t('inbox.inboxscreen.10')}</option>)}</select></label>
      <Notice kind={act.msg.kind}>{act.msg.text}</Notice>
      <Table rowKey={n => n.id} rows={d.items} empty={t('inbox.inboxscreen.11')} columns={[
        {key: 'title', label: 'Alert', render: n => <><b>{n.title}</b>{n.count > 1 && <> ({n.count})</>}<br/><small>{n.impact}</small></>},
        {key: 'severity', label: 'Severity', render: n => <Badge tone={(SEVERITY[n.severity] || SEVERITY.low)[0]}>{(SEVERITY[n.severity] || SEVERITY.low)[1]}</Badge>},
        {key: 'when', label: 'Since', render: n => <>{fmtDate(n.firstSeenAt)}{n.resolvedAt && <><br/><small>{t('inbox.inboxscreen.12')}{' '}{fmtDate(n.resolvedAt)}</small></>}</>},
        {key: 'state', label: 'Status', render: n => <><Badge tone={STATE[n.state][0]}>{STATE[n.state][1]}</Badge>{n.state === 'snoozed' && <><br/><small>{t('inbox.inboxscreen.13')}{' '}{fmtDate(n.snoozedUntil)}</small></>}{(n.ackReason || n.snoozeReason) && <><br/><small><bdi>{n.state === 'snoozed' ? n.snoozeReason : n.ackReason}</bdi></small></>}</>},
        {key: 'act', label: 'Action', render: n => <div className="ad-row">
          <button type="button" className="ad-btn" onClick={() => openTab(n.link)}>{t('inbox.inboxscreen.14')}{' '}{SECTION[n.link] || n.link}</button>
          {n.canAct && n.state !== 'resolved' && n.state !== 'acknowledged' && <button type="button" className="ad-btn" disabled={act.busy} onClick={() => run(n, 'ack')}>{t('inbox.inboxscreen.15')}</button>}
          {n.canAct && n.state !== 'resolved' && <button type="button" className="ad-btn" disabled={act.busy} onClick={() => run(n, 'snooze')}>{t('inbox.inboxscreen.16')}</button>}
        </div>}]}/>
    </div>
    <div className="x-card"><h2>{t('inbox.inboxscreen.17')}</h2>
      <p>{t('inbox.inboxscreen.18')}</p>
      <Table rowKey={r => r.id} rows={d.rules} columns={[
        {key: 'title', label: 'Rule', render: r => <b>{r.title}</b>}, {key: 'what', label: t('inbox.inboxscreen.19')}, {key: 'when', label: t('inbox.inboxscreen.20')},
        {key: 'impact', label: 'Impact'}, {key: 'link', label: 'Section', render: r => SECTION[r.link] || r.link}]}/>
    </div>
  </div>;
}
