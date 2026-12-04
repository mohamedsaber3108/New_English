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
  const save = async e => { e.preventDefault(); if (await act.run(() => adminApi('winback/draft', {method: 'PUT', body: {text}, reasonHint: 'سبب التعديل يُسجل في سجل التدقيق.'}), 'تم حفظ المسودة. تحتاج موافقة مشرف آخر.')) load(); };
  const approve = async () => { if (await act.run(() => adminApi('winback/draft/approve', {method: 'POST', body: {version: d.draft.version, hash: d.draft.hash}, reasonHint: 'سبب الموافقة يُسجل في سجل التدقيق. الإرسال ما زال متوقفًا.'}), 'تمت الموافقة على المسودة. الإرسال ما زال متوقفًا.')) load(); };
  const head = <div className="ad-toolbar"><button type="button" className="ad-icon" onClick={load} title="تحديث" aria-label="تحديث"><RefreshCw size={16}/></button></div>;
  if (err) return <div className="ad-stack">{head}<ErrorState message={err} onRetry={load}/></div>;
  if (!d) return <div className="ad-stack">{head}<LoadingState/></div>;
  const c = d.counts, draft = d.draft, mine = draft && draft.editedBy === me?.id;
  return <div className="ad-stack">
    {head}
    <Notice kind="info">الإرسال متوقف. هذه الصفحة تجهز القائمة والنص فقط، ولا يوجد أي إرسال من لوحة التشغيل.</Notice>
    <div className="x-card"><h2><RotateCcw size={20} aria-hidden="true"/> متعلمون توقفوا منذ شهرين إلى ثلاثة</h2>
      <p>الفترة: آخر نشاط بين <bdi lang="en" dir="ltr">{d.window.from}</bdi> و<bdi lang="en" dir="ltr">{d.window.to}</bdi> (بتوقيت القاهرة) · حُسبت عند: {fmtDate(d.generatedAt)}</p>
      <div className="ad-metrics">
        <div className="ad-metric"><small>المؤهلون</small><strong>{n(c.eligible)}</strong></div>
        <div className="ad-metric"><small>مجموعة المقارنة (لا رسالة، {d.holdoutPercent}%)</small><strong>{n(c.holdout)}</strong></div>
        <div className="ad-metric"><small>يمكن مراسلتهم لاحقًا</small><strong>{n(c.contactable)}</strong></div>
        <div className="ad-metric"><small>مستبعدون: أوقفوا التذكيرات أو لم يوافقوا على العروض والأخبار</small><strong>{n(c.optedOut)}</strong></div>
      </div>
      <p><small>القاعدة: آخر نشاط تعليمي قبل ٦٠ إلى ٩٠ يومًا، ونشاط تعليمي في يومين مختلفين على الأقل إجمالًا (يوم آخر نشاط يُحسب منهما)، والبريد مؤكد، وتذكيرات التعلّم تعمل، وموافقة صريحة من المتعلم على «العروض والأخبار» (الخيار مغلق افتراضيًا)، والحساب نشط. الحسابات المحذوفة لا تظهر. أي عدد أقل من {d.suppressBelow} يظهر «&lt;5».{d.listTruncated && <> القائمة تعرض أول {d.listLimit} فقط؛ الأعداد تشمل الجميع.</>}</small></p>
      {c.eligible.suppressed ? <p>العدد قليل، لذلك لا تُعرض القائمة.</p> : <Table rowKey={r => r.id} rows={d.items} empty="لا يوجد متعلمون في هذه الفترة." columns={[
        {key: 'id', label: 'المتعلم (معرّف)', ltr: true, render: r => <span title={r.id}>{r.id.slice(0, 12)}</span>}, {key: 'lastDay', label: 'آخر نشاط', ltr: true},
        {key: 'activities', label: 'الأنشطة'}, {key: 'holdout', label: 'المجموعة', render: r => r.holdout === null ? '—' : r.holdout ? <Badge>مقارنة</Badge> : <Badge tone="good">رسالة لاحقًا</Badge>}]}/>}
    </div>
    <div className="x-card"><h2>نص الرسالة (مسودة)</h2>
      {draft ? <p>الإصدار {draft.version} · عدّلها <bdi>{draft.editedByName || draft.editedBy}</bdi> {fmtDate(draft.editedAt)} · {draft.approved ? <Badge tone="good">موافق عليها من <bdi>{draft.approvedByName || draft.approvedBy}</bdi></Badge> : <Badge tone="warn">تنتظر موافقة مشرف آخر</Badge>}</p> : <p>لا توجد مسودة بعد.</p>}
      {canEdit ? <form onSubmit={save}>
        <label className="ad-field"><span>النص (٢٠ إلى ١٠٠٠ حرف، نص عادي)</span><textarea rows={6} maxLength={1000} value={text} onChange={e => setText(e.target.value)}/></label>
        <div className="ad-row">
          <button type="submit" className="ad-btn" disabled={act.busy || text.trim().length < 20}>حفظ المسودة</button>
          {draft && !draft.approved && <button type="button" className="ad-btn primary" disabled={act.busy || mine} onClick={approve} title={mine ? 'يوافق عليها مشرف آخر غير من عدّلها' : undefined}>موافقة على المسودة</button>}
        </div>
        {mine && draft && !draft.approved && <p><small>عدّلت هذه المسودة بنفسك، فيوافق عليها مشرف آخر.</small></p>}
      </form> : draft ? <p className="ad-draft"><bdi>{draft.text}</bdi></p> : null}
      <Notice kind={act.msg.kind}>{act.msg.text}</Notice>
    </div>
  </div>;
}
