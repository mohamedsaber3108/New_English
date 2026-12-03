// ADM-20 CSV export screen. Each download needs data.export and the dataset's read permission, the password again and
// a reason (the console's dialog), and is written to the audit log. The file is built in the browser from the CSV the
// server returns. Kept out of Admin.jsx so that file stays small; it uses the console's shared pieces exported there.
import React from 'react';
import {Download} from 'lucide-react';
import {adminApi, useAction, Notice} from './Admin.jsx';

export const ExportIcon = Download;
const DATASETS = [
  {id: 'learners', perm: 'users.read', title: 'المتعلمون', desc: 'المعرّف والاسم والبريد والحالة وتأكيد البريد وتاريخ الإنشاء وباقة الإنجليزية وانتهاؤها. بدون كلمات مرور أو هواتف أو نصوص.'},
  {id: 'orders', perm: 'orders.read', title: 'الطلبات', desc: 'المرجع والتاريخ ومعرّف المتعلم والباقة والمدة والمبلغ والعملة والحالة وتواريخ الدفع والانتهاء والاسترداد.'},
];

export function ExportScreen({perms, onAuthLost}) {
  const act = useAction(onAuthLost);
  const download = async d => {
    const r = await act.run(() => adminApi('export/' + d.id, {method: 'POST', body: {}, reasonHint: 'لماذا تحتاج هذا الملف؟ السبب يُسجل في سجل التدقيق مع عدد الصفوف.'}), r => `تم تنزيل ${r.rows} صفًا${r.truncated ? ' (أحدث 10000 فقط)' : ''}. سُجل التنزيل في سجل التدقيق.`);
    if (!r) return;
    const url = URL.createObjectURL(new Blob([r.csv], {type: 'text/csv;charset=utf-8'}));
    const a = Object.assign(document.createElement('a'), {href: url, download: r.filename});
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  return <div className="ad-stack">
    <div className="x-card"><h2><Download size={20} aria-hidden="true"/> تصدير البيانات (CSV)</h2>
      <p>الملف يحتوي بيانات شخصية. احفظه في مكان آمن واحذفه بعد الاستخدام. كل تنزيل يحتاج إعادة كلمة المرور وسببًا، ويُسجل في سجل التدقيق.</p>
      <Notice kind={act.msg.kind}>{act.msg.text}</Notice>
    </div>
    {DATASETS.map(d => <div className="x-card" key={d.id}><h3>{d.title}</h3><p>{d.desc}</p>
      {perms.includes(d.perm)
        ? <button type="button" className="ad-btn" disabled={act.busy} onClick={() => download(d)}><Download size={15} aria-hidden="true"/> تنزيل {d.title} (CSV)</button>
        : <p><small>يحتاج صلاحية <bdi lang="en" dir="ltr">{d.perm}</bdi> أيضًا.</small></p>}
    </div>)}
  </div>;
}
