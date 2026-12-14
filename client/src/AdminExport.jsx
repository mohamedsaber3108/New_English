// ADM-20 CSV export screen. Each download needs data.export and the dataset's read permission, the password again and
// a reason (the console's dialog), and is written to the audit log. The file is built in the browser from the CSV the
// server returns. Kept out of Admin.jsx so that file stays small; it uses the console's shared pieces exported there.
import React from 'react';
import {Download} from 'lucide-react';
import {adminApi, useAction, Notice} from './Admin.jsx';

export const ExportIcon = Download;
const DATASETS = [
  {id: 'learners', perm: 'users.read', title: 'Learners', desc: 'Id, name, email, status, email verification, creation date, English plan and its expiry. No passwords, phones or texts.'},
  {id: 'orders', perm: 'orders.read', title: 'Orders', desc: 'Reference, date, learner id, plan, term, amount, currency, status, and the payment, expiry and refund dates.'},
];

export function ExportScreen({perms, onAuthLost}) {
  const act = useAction(onAuthLost);
  const download = async d => {
    const r = await act.run(() => adminApi('export/' + d.id, {method: 'POST', body: {}, reasonHint: 'Why do you need this file? The reason is recorded in the audit log with the row count.'}), r => `Downloaded ${r.rows} rows${r.truncated ? ' (newest 10,000 only)' : ''}. The download is recorded in the audit log.`);
    if (!r) return;
    const url = URL.createObjectURL(new Blob([r.csv], {type: 'text/csv;charset=utf-8'}));
    const a = Object.assign(document.createElement('a'), {href: url, download: r.filename});
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  return <div className="ad-stack">
    <div className="x-card"><h2><Download size={20} aria-hidden="true"/> Data export (CSV)</h2>
      <p>The file contains personal data. Store it safely and delete it after use. Every download needs your password again and a reason, and is recorded in the audit log.</p>
      <Notice kind={act.msg.kind}>{act.msg.text}</Notice>
    </div>
    {DATASETS.map(d => <div className="x-card" key={d.id}><h3>{d.title}</h3><p>{d.desc}</p>
      {perms.includes(d.perm)
        ? <button type="button" className="ad-btn" disabled={act.busy} onClick={() => download(d)}><Download size={15} aria-hidden="true"/> Download {d.title} (CSV)</button>
        : <p><small>Needs the permission <bdi lang="en" dir="ltr">{d.perm}</bdi> too.</small></p>}
    </div>)}
  </div>;
}
