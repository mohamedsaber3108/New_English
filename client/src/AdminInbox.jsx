// ADM-16 console inbox and alert-rule view (GET /api/admin/notifications). In-app only: no email or WhatsApp.
// Each notification says what happened, since when, the impact, and opens the section where it is handled.
// Acknowledge and snooze ask for a reason (the console's reason dialog) and are written to the audit log.
// Kept out of Admin.jsx so that file stays small; it uses the console's shared pieces exported there.
import React, {useCallback, useEffect, useState} from 'react';
import {Bell, RefreshCw} from 'lucide-react';
import {adminApi, useAction, Table, Notice, Badge, fmtDate} from './Admin.jsx';
import {ErrorState, LoadingState} from './AdminStates.jsx';

export const InboxIcon = Bell;
const SEVERITY = {high: ['bad', 'عالية'], medium: ['warn', 'متوسطة'], low: ['neutral', 'منخفضة']};
const STATE = {open: ['warn', 'جديد'], acknowledged: ['neutral', 'تمت المتابعة'], snoozed: ['neutral', 'مؤجل'], resolved: ['good', 'انتهى']};
const SECTION = {overview: 'نظرة عامة', ai: 'استخدام الذكاء الاصطناعي', approvals: 'طلبات الموافقة', orders: 'الطلبات والاشتراكات', support: 'الدعم'};

export function InboxScreen({onAuthLost, openTab}) {
  const [d, setD] = useState(null), [err, setErr] = useState(''), [hours, setHours] = useState(4);
  const act = useAction(onAuthLost);
  const load = useCallback(async () => { setErr(''); try { setD(await adminApi('notifications')); } catch (e) { if (e.status === 401) onAuthLost(); else setErr(e.message); } }, [onAuthLost]);
  useEffect(() => { load(); }, [load]);
  const run = async (n, what) => {
    const body = what === 'snooze' ? {hours} : {};
    const r = await act.run(() => adminApi(`notifications/${n.id}/${what}`, {method: 'POST', body, reasonHint: 'السبب يُسجل في سجل التدقيق. لا تكتب بيانات شخصية.'}), what === 'snooze' ? `تم تأجيل التنبيه ${hours} ساعة.` : 'تم تسجيل المتابعة.');
    if (r) load();
  };
  const head = <div className="ad-toolbar"><button type="button" className="ad-icon" onClick={load} title="تحديث" aria-label="تحديث التنبيهات"><RefreshCw size={16}/></button></div>;
  if (err) return <div className="ad-stack">{head}<ErrorState message={err} onRetry={load}/></div>;
  if (!d) return <div className="ad-stack">{head}<LoadingState/></div>;
  return <div className="ad-stack">
    {head}
    <div className="x-card"><h2><Bell size={20} aria-hidden="true"/> التنبيهات ({d.open} جديد)</h2>
      <p>تنبيهات داخل لوحة التشغيل فقط، لا تُرسل بالبريد أو واتساب. تُفحص القواعد عند فتح هذه الصفحة. لا تحتوي العناوين على أي بيانات شخصية.</p>
      <label className="ad-filter"><span>مدة التأجيل</span><select value={hours} onChange={e => setHours(Number(e.target.value))}>{d.snoozeHours.map(h => <option key={h} value={h}>{h} ساعة</option>)}</select></label>
      <Notice kind={act.msg.kind}>{act.msg.text}</Notice>
      <Table rowKey={n => n.id} rows={d.items} empty="لا توجد تنبيهات." columns={[
        {key: 'title', label: 'التنبيه', render: n => <><b>{n.title}</b>{n.count > 1 && <> ({n.count})</>}<br/><small>{n.impact}</small></>},
        {key: 'severity', label: 'الأهمية', render: n => <Badge tone={(SEVERITY[n.severity] || SEVERITY.low)[0]}>{(SEVERITY[n.severity] || SEVERITY.low)[1]}</Badge>},
        {key: 'when', label: 'منذ', render: n => <>{fmtDate(n.firstSeenAt)}{n.resolvedAt && <><br/><small>انتهى {fmtDate(n.resolvedAt)}</small></>}</>},
        {key: 'state', label: 'الحالة', render: n => <><Badge tone={STATE[n.state][0]}>{STATE[n.state][1]}</Badge>{n.state === 'snoozed' && <><br/><small>حتى {fmtDate(n.snoozedUntil)}</small></>}{(n.ackReason || n.snoozeReason) && <><br/><small><bdi>{n.state === 'snoozed' ? n.snoozeReason : n.ackReason}</bdi></small></>}</>},
        {key: 'act', label: 'إجراء', render: n => <div className="ad-row">
          <button type="button" className="ad-btn" onClick={() => openTab(n.link)}>افتح {SECTION[n.link] || n.link}</button>
          {n.canAct && n.state !== 'resolved' && n.state !== 'acknowledged' && <button type="button" className="ad-btn" disabled={act.busy} onClick={() => run(n, 'ack')}>تمت المتابعة</button>}
          {n.canAct && n.state !== 'resolved' && <button type="button" className="ad-btn" disabled={act.busy} onClick={() => run(n, 'snooze')}>أجّل</button>}
        </div>}]}/>
    </div>
    <div className="x-card"><h2>قواعد التنبيه</h2>
      <p>القواعد التي تخص دورك: ماذا تراقب، ومتى تنبه، وأثرها، وأين تتابعها.</p>
      <Table rowKey={r => r.id} rows={d.rules} columns={[
        {key: 'title', label: 'القاعدة', render: r => <b>{r.title}</b>}, {key: 'what', label: 'ماذا تراقب'}, {key: 'when', label: 'متى تنبه'},
        {key: 'impact', label: 'الأثر'}, {key: 'link', label: 'القسم', render: r => SECTION[r.link] || r.link}]}/>
    </div>
  </div>;
}
