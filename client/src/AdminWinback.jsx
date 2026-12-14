// ADM-19 win-back list and draft (GET /api/admin/winback). Sending is OFF: this screen has no send button and the
// server has no send route. Learners are shown by opaque id only. Small counts show "<5". The draft is edited here
// (users.write, a reason) and approved by a second administrator (users.write, password again, a reason).
// Kept out of Admin.jsx so that file stays small; it uses the console's shared pieces exported there.
import React, {useCallback, useEffect, useState} from 'react';
import {RefreshCw, RotateCcw} from 'lucide-react';
import {adminApi, useAction, Table, Notice, Badge, fmtDate} from './Admin.jsx';
import {ErrorState, LoadingState} from './AdminStates.jsx';

export const WinbackIcon = RotateCcw;
const n = c => c?.suppressed ? '<5' : (c?.value ?? 0).toLocaleString('en-US');

export function WinbackScreen({perms, me, onAuthLost}) {
  const [d, setD] = useState(null), [err, setErr] = useState(''), [text, setText] = useState('');
  const act = useAction(onAuthLost);
  const load = useCallback(async () => { setErr(''); try { const r = await adminApi('winback'); setD(r); setText(r.draft?.text || ''); } catch (e) { if (e.status === 401) onAuthLost(); else setErr(e.message); } }, [onAuthLost]);
  useEffect(() => { load(); }, [load]);
  const canEdit = perms.includes('users.write');
  const save = async e => { e.preventDefault(); if (await act.run(() => adminApi('winback/draft', {method: 'PUT', body: {text}, reasonHint: 'The reason for the edit is recorded in the audit log.'}), 'Draft saved. It needs approval from another administrator.')) load(); };
  const approve = async () => { if (await act.run(() => adminApi('winback/draft/approve', {method: 'POST', body: {version: d.draft.version, hash: d.draft.hash}, reasonHint: 'The reason for approval is recorded in the audit log. Sending stays off.'}), 'Draft approved. Sending stays off.')) load(); };
  const head = <div className="ad-toolbar"><button type="button" className="ad-icon" onClick={load} title="Refresh" aria-label="Refresh"><RefreshCw size={16}/></button></div>;
  if (err) return <div className="ad-stack">{head}<ErrorState message={err} onRetry={load}/></div>;
  if (!d) return <div className="ad-stack">{head}<LoadingState/></div>;
  const c = d.counts, draft = d.draft, mine = draft && draft.editedBy === me?.id;
  return <div className="ad-stack">
    {head}
    <Notice kind="info">Sending is off. This page prepares the list and the text only; nothing is sent from the console.</Notice>
    <div className="x-card"><h2><RotateCcw size={20} aria-hidden="true"/> Learners who stopped two to three months ago</h2>
      <p>Period: last activity between <bdi lang="en" dir="ltr">{d.window.from}</bdi> and<bdi lang="en" dir="ltr">{d.window.to}</bdi> (Cairo time) · computed at: {fmtDate(d.generatedAt)}</p>
      <div className="ad-metrics">
        <div className="ad-metric"><small>Eligible</small><strong>{n(c.eligible)}</strong></div>
        <div className="ad-metric"><small>Comparison group (no message, {d.holdoutPercent}%)</small><strong>{n(c.holdout)}</strong></div>
        <div className="ad-metric"><small>Can be contacted later</small><strong>{n(c.contactable)}</strong></div>
        <div className="ad-metric"><small>Excluded: reminders off or no consent to offers and news</small><strong>{n(c.optedOut)}</strong></div>
      </div>
      <p><small>Rule: last learning activity 60 to 90 days ago, learning activity on at least two different days in total (the last-activity day counts), a verified email, learning reminders on, explicit consent to «offers and news» (off by default), and an active account. Deleted accounts do not show. Any count below {d.suppressBelow} shows «&lt;5».{d.listTruncated && <> The list shows the first {d.listLimit} only; the counts include everyone.</>}</small></p>
      {c.eligible.suppressed ? <p>The count is small, so the list is not shown.</p> : <Table rowKey={r => r.id} rows={d.items} empty="No learners in this period." columns={[
        {key: 'id', label: 'Learner (id)', ltr: true, render: r => <span title={r.id}>{r.id.slice(0, 12)}</span>}, {key: 'lastDay', label: 'Last activity', ltr: true},
        {key: 'activities', label: 'Activities'}, {key: 'holdout', label: 'Group', render: r => r.holdout === null ? '—' : r.holdout ? <Badge>Comparison</Badge> : <Badge tone="good">Message later</Badge>}]}/>}
    </div>
    <div className="x-card"><h2>Message text (draft)</h2>
      {draft ? <p>Version {draft.version} · edited by <bdi>{draft.editedByName || draft.editedBy}</bdi> {fmtDate(draft.editedAt)} · {draft.approved ? <Badge tone="good">Approved by <bdi>{draft.approvedByName || draft.approvedBy}</bdi></Badge> : <Badge tone="warn">Waiting for another administrator to approve</Badge>}</p> : <p>No draft yet.</p>}
      {canEdit ? <form onSubmit={save}>
        <label className="ad-field"><span>Text (20 to 1000 characters, plain text)</span><textarea rows={6} maxLength={1000} value={text} onChange={e => setText(e.target.value)}/></label>
        <div className="ad-row">
          <button type="submit" className="ad-btn" disabled={act.busy || text.trim().length < 20}>Save draft</button>
          {draft && !draft.approved && <button type="button" className="ad-btn primary" disabled={act.busy || mine} onClick={approve} title={mine ? 'Approved by an administrator other than the editor' : undefined}>Approve the draft</button>}
        </div>
        {mine && draft && !draft.approved && <p><small>You edited this draft yourself, so another administrator approves it.</small></p>}
      </form> : draft ? <p className="ad-draft"><bdi>{draft.text}</bdi></p> : null}
      <Notice kind={act.msg.kind}>{act.msg.text}</Notice>
    </div>
  </div>;
}
