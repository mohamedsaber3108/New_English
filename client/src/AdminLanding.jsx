// ADM-23 landing page text (GET /api/admin/landing). Hero title, second line, subtitle, button and FAQ items are saved as a
// draft (content.write, a reason) and published (password again, a reason). Visitors see the published version; a block
// left empty keeps the built-in text. Plain text only: the server refuses HTML and the page prints it as text.
// Kept out of Admin.jsx so that file stays small; it uses the console's shared pieces exported there.
import React, {useCallback, useEffect, useState} from 'react';
import {RefreshCw, FileText} from 'lucide-react';
import {adminApi, useAction, Notice, Badge, fmtDate} from './Admin.jsx';
import {ErrorState, LoadingState} from './AdminStates.jsx';

export const LandingIcon = FileText;
const FIELDS = [
  {key: 'heroTitle', label: 'عنوان الصفحة الرئيسية (السطر الأول)', rows: 1},
  {key: 'heroEm', label: 'عنوان الصفحة الرئيسية (السطر الثاني، يظهر بلون مميز)', rows: 1},
  {key: 'heroSubtitle', label: 'الوصف تحت العنوان', rows: 3},
  {key: 'cta', label: 'نص الزر الرئيسي', rows: 1},
];
const toForm = c => ({...Object.fromEntries(FIELDS.map(f => [f.key, c?.[f.key] || ''])), faqs: (c?.faqs || []).map(x => ({q: x.q, a: x.a}))});

export function LandingScreen({onAuthLost}) {
  const [d, setD] = useState(null), [err, setErr] = useState(''), [form, setForm] = useState(toForm());
  const act = useAction(onAuthLost);
  const load = useCallback(async () => { setErr(''); try { const r = await adminApi('landing'); setD(r); setForm(toForm((r.draft || r.published)?.content)); } catch (e) { if (e.status === 401) onAuthLost(); else setErr(e.message); } }, [onAuthLost]);
  useEffect(() => { load(); }, [load]);
  const setFaq = (i, k, v) => setForm(f => ({...f, faqs: f.faqs.map((x, j) => j === i ? {...x, [k]: v} : x)}));
  const save = async e => { e.preventDefault(); if (await act.run(() => adminApi('landing/draft', {method: 'PUT', body: {content: form}, reasonHint: 'سبب التعديل يُسجل في سجل التدقيق.'}), 'تم حفظ المسودة. لن تظهر للزوار قبل النشر.')) load(); };
  const publish = async () => { if (await act.run(() => adminApi('landing/publish', {method: 'POST', body: {version: d.draft.version}, reasonHint: 'سبب النشر يُسجل في سجل التدقيق. النص يظهر للزوار فورًا.'}), 'تم النشر. النص الجديد يظهر في الصفحة الرئيسية.')) load(); };
  const restore = async () => { if (await act.run(() => adminApi('landing/restore', {method: 'POST', body: {version: d.previous.version}, reasonHint: 'سبب الاسترجاع يُسجل في سجل التدقيق. النص السابق يظهر للزوار فورًا.'}), 'تم استرجاع النص السابق. يظهر للزوار الآن.')) load(); };
  const builtin = async () => { if (await act.run(() => adminApi('landing/builtin', {method: 'POST', body: {version: d.published.version}, reasonHint: 'سبب العودة إلى النص الأصلي يُسجل في سجل التدقيق. يمكن استرجاع النص المنشور من زر الاسترجاع.'}), 'عاد الزوار إلى النص الأصلي للصفحة. النص الذي كان منشورًا محفوظ ويمكن استرجاعه.')) load(); };
  const head = <div className="ad-toolbar"><button type="button" className="ad-icon" onClick={load} title="تحديث" aria-label="تحديث"><RefreshCw size={16}/></button></div>;
  if (err) return <div className="ad-stack">{head}<ErrorState message={err} onRetry={load}/></div>;
  if (!d) return <div className="ad-stack">{head}<LoadingState/></div>;
  const L = d.limits, draft = d.draft, pub = d.published, prev = d.previous;
  // publishing is for the SAVED draft: if the form was edited after the last save, save first so what is published is what was read
  const dirty = !!draft && JSON.stringify(form) !== JSON.stringify(toForm(draft.content));
  return <div className="ad-stack">
    {head}
    <div className="x-card"><h2><FileText size={20} aria-hidden="true"/> نصوص الصفحة الرئيسية</h2>
      <p>{pub ? <>المنشور الآن: الإصدار {pub.version} · نشره <bdi>{pub.publishedByName || pub.publishedBy}</bdi> {fmtDate(pub.publishedAt)}</> : 'لا يوجد نص منشور. الزوار يرون النص الأصلي للصفحة.'}</p>
      <p>{draft ? <>المسودة: الإصدار {draft.version} · عدّلها <bdi>{draft.editedByName || draft.editedBy}</bdi> {fmtDate(draft.editedAt)} · <Badge tone="warn">لم تُنشر بعد</Badge></> : 'لا توجد مسودة.'}</p>
      <p><small>نص عادي فقط، بدون أكواد. أي خانة تتركها فارغة تبقى بنصها الأصلي. لا تظهر المسودة للزوار قبل النشر.</small></p>
    </div>
    <div className="x-card"><h3>طريق العودة</h3>
      <p>{prev ? <>النص المنشور السابق محفوظ كاملًا: الإصدار {prev.version} · نُشر {fmtDate(prev.publishedAt)}.</> : 'لا يوجد نص منشور سابق للاسترجاع.'}</p>
      <div className="ad-row">
        <button type="button" className="ad-btn" disabled={act.busy || !prev} onClick={restore}>استرجاع النص المنشور السابق</button>
        <button type="button" className="ad-btn" disabled={act.busy || !pub} onClick={builtin}>العودة إلى النص الأصلي للصفحة</button>
      </div>
      <p><small>كلاهما يحتاج كلمة المرور وسببًا ويُسجل في سجل التدقيق. لا يغيّر المسودة.</small></p>
    </div>
    <form className="x-card" onSubmit={save}>
      {FIELDS.map(f => <label className="ad-field" key={f.key}><span>{f.label} (حتى {L[f.key]} حرفًا)</span>
        {f.rows > 1 ? <textarea rows={f.rows} maxLength={L[f.key]} value={form[f.key]} onChange={e => setForm({...form, [f.key]: e.target.value})}/> : <input maxLength={L[f.key]} value={form[f.key]} onChange={e => setForm({...form, [f.key]: e.target.value})}/>}</label>)}
      <h3>الأسئلة الشائعة</h3>
      <p><small>سؤالا «هل فيه نسخة مجانية؟» و«كيف أسجل أو أدفع؟» ثابتان: يظهران دائمًا بعد أسئلتك، ولا يمكن حذفهما أو تعديلهما من هنا، لأنهما يوضحان أن نموذج التواصل لا يحصّل مالًا ومتى يظهر الدفع الإلكتروني. إن كتبت سؤالًا بنفس نصهما فيُستبدل بالنص الثابت.</small></p>
      {form.faqs.length === 0 && <p><small>بدون أسئلة هنا تبقى الأسئلة الأصلية.</small></p>}
      {form.faqs.map((x, i) => <fieldset className="ad-field" key={i}><legend>سؤال {i + 1}</legend>
        <label className="ad-field"><span>السؤال</span><input maxLength={L.faqQ} value={x.q} onChange={e => setFaq(i, 'q', e.target.value)}/></label>
        <label className="ad-field"><span>الجواب</span><textarea rows={3} maxLength={L.faqA} value={x.a} onChange={e => setFaq(i, 'a', e.target.value)}/></label>
        <button type="button" className="ad-btn" onClick={() => setForm(f => ({...f, faqs: f.faqs.filter((_, j) => j !== i)}))}>حذف السؤال {i + 1}</button>
      </fieldset>)}
      <div className="ad-row">
        <button type="button" className="ad-btn" disabled={form.faqs.length >= L.faqs} onClick={() => setForm(f => ({...f, faqs: [...f.faqs, {q: '', a: ''}]}))}>إضافة سؤال</button>
        <button type="submit" className="ad-btn" disabled={act.busy}>حفظ المسودة</button>
        {draft && <button type="button" className="ad-btn primary" disabled={act.busy || dirty} onClick={publish} title={dirty ? 'احفظ التعديلات أولًا' : undefined}>نشر المسودة (الإصدار {draft.version})</button>}
      </div>
      {dirty && <p><small>عدّلت النموذج بعد آخر حفظ. احفظ المسودة أولًا، ثم انشرها.</small></p>}
      <Notice kind={act.msg.kind}>{act.msg.text}</Notice>
    </form>
    {d.history.length > 0 && <div className="x-card"><h3>آخر الإصدارات</h3><ul>{[...d.history].reverse().slice(0, 10).map((h, i) => <li key={i}>الإصدار {h.version} · {({publish: 'نشر', restore: 'استرجاع', builtin: 'عودة للنص الأصلي'})[h.action] || 'مسودة'} · <bdi>{h.byName || h.by}</bdi> · {fmtDate(h.at)}</li>)}</ul></div>}
  </div>;
}
