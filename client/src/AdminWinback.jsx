// ADM-19 win-back list and draft (GET /api/admin/winback). Sending is OFF: this screen has no send button and the
// server has no send route. Learners are shown by opaque id only. Small counts show "<5". The draft is edited here
// (users.write, a reason) and approved by a second administrator (users.write, password again, a reason).
// Kept out of Admin.jsx so that file stays small; it uses the console's shared pieces exported there.
import React, {useCallback, useEffect, useState} from 'react';
import {RefreshCw, RotateCcw} from 'lucide-react';
import {adminApi, useAction, Table, Notice, Badge, fmtDate} from './Admin.jsx';
import {ErrorState, LoadingState} from './AdminStates.jsx';
import {t} from './i18n/index.js';

export const WinbackIcon = RotateCcw;
const n = c => c?.suppressed ? '<5' : (c?.value ?? 0).toLocaleString('en-US');

export function WinbackScreen({perms, me, onAuthLost}) {
  const [d, setD] = useState(null), [err, setErr] = useState(''), [text, setText] = useState('');
  const act = useAction(onAuthLost);
  const load = useCallback(async () => { setErr(''); try { const r = await adminApi('winback'); setD(r); setText(r.draft?.text || ''); } catch (e) { if (e.status === 401) onAuthLost(); else setErr(e.message); } }, [onAuthLost]);
  useEffect(() => { load(); }, [load]);
  const canEdit = perms.includes('users.write');
  const save = async e => { e.preventDefault(); if (await act.run(() => adminApi('winback/draft', {method: 'PUT', body: {text}, reasonHint: t('winback.winbackscreen.1')}), t('winback.winbackscreen.2'))) load(); };
  const approve = async () => { if (await act.run(() => adminApi('winback/draft/approve', {method: 'POST', body: {version: d.draft.version, hash: d.draft.hash}, reasonHint: t('winback.winbackscreen.3')}), t('winback.winbackscreen.4'))) load(); };
  const head = <div className="ad-toolbar"><button type="button" className="ad-icon" onClick={load} title={t('winback.winbackscreen.5')} aria-label={t('winback.winbackscreen.5')}><RefreshCw size={16}/></button></div>;
  if (err) return <div className="ad-stack">{head}<ErrorState message={err} onRetry={load}/></div>;
  if (!d) return <div className="ad-stack">{head}<LoadingState/></div>;
  const c = d.counts, draft = d.draft, mine = draft && draft.editedBy === me?.id;
  return <div className="ad-stack">
    {head}
    <Notice kind="info">{t('winback.winbackscreen.6')}</Notice>
    <div className="x-card"><h2><RotateCcw size={20} aria-hidden="true"/>{' '}{t('winback.winbackscreen.7')}</h2>
      <p>{t('winback.winbackscreen.8')}{' '}<bdi lang="en" dir="ltr">{d.window.from}</bdi>{' '}{t('winback.winbackscreen.9')}<bdi lang="en" dir="ltr">{d.window.to}</bdi>{' '}{t('winback.winbackscreen.10')}{' '}{fmtDate(d.generatedAt)}</p>
      <div className="ad-metrics">
        <div className="ad-metric"><small>{t('winback.winbackscreen.11')}</small><strong>{n(c.eligible)}</strong></div>
        <div className="ad-metric"><small>{t('winback.winbackscreen.12')}{' '}{d.holdoutPercent}%)</small><strong>{n(c.holdout)}</strong></div>
        <div className="ad-metric"><small>{t('winback.winbackscreen.13')}</small><strong>{n(c.contactable)}</strong></div>
        <div className="ad-metric"><small>{t('winback.winbackscreen.14')}</small><strong>{n(c.optedOut)}</strong></div>
      </div>
      <p><small>{t('winback.winbackscreen.15')}{' '}{d.suppressBelow}{' '}{t('winback.winbackscreen.16')}{d.listTruncated && <>{' '}{t('winback.winbackscreen.17')}{' '}{d.listLimit}{' '}{t('winback.winbackscreen.18')}</>}</small></p>
      {c.eligible.suppressed ? <p>{t('winback.winbackscreen.19')}</p> : <Table rowKey={r => r.id} rows={d.items} empty={t('winback.winbackscreen.20')} columns={[
        {key: 'id', label: t('winback.winbackscreen.34'), ltr: true, render: r => <span title={r.id}>{r.id.slice(0, 12)}</span>}, {key: 'lastDay', label: t('winback.winbackscreen.35'), ltr: true},
        {key: 'activities', label: 'Activities'}, {key: 'holdout', label: 'Group', render: r => r.holdout === null ? '—' : r.holdout ? <Badge>{t('winback.winbackscreen.21')}</Badge> : <Badge tone="good">{t('winback.winbackscreen.22')}</Badge>}]}/>}
    </div>
    <div className="x-card"><h2>{t('winback.winbackscreen.23')}</h2>
      {draft ? <p>{t('winback.winbackscreen.24')}{' '}{draft.version}{' '}{t('winback.winbackscreen.25')}{' '}<bdi>{draft.editedByName || draft.editedBy}</bdi> {fmtDate(draft.editedAt)} · {draft.approved ? <Badge tone="good">{t('winback.winbackscreen.26')}{' '}<bdi>{draft.approvedByName || draft.approvedBy}</bdi></Badge> : <Badge tone="warn">{t('winback.winbackscreen.27')}</Badge>}</p> : <p>{t('winback.winbackscreen.28')}</p>}
      {canEdit ? <form onSubmit={save}>
        <label className="ad-field"><span>{t('winback.winbackscreen.29')}</span><textarea rows={6} maxLength={1000} value={text} onChange={e => setText(e.target.value)}/></label>
        <div className="ad-row">
          <button type="submit" className="ad-btn" disabled={act.busy || text.trim().length < 20}>{t('winback.winbackscreen.30')}</button>
          {draft && !draft.approved && <button type="button" className="ad-btn primary" disabled={act.busy || mine} onClick={approve} title={mine ? t('winback.winbackscreen.31') : undefined}>{t('winback.winbackscreen.32')}</button>}
        </div>
        {mine && draft && !draft.approved && <p><small>{t('winback.winbackscreen.33')}</small></p>}
      </form> : draft ? <p className="ad-draft"><bdi>{draft.text}</bdi></p> : null}
      <Notice kind={act.msg.kind}>{act.msg.text}</Notice>
    </div>
  </div>;
}
