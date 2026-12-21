// ADM-20 CSV export screen. Each download needs data.export and the dataset's read permission, the password again and
// a reason (the console's dialog), and is written to the audit log. The file is built in the browser from the CSV the
// server returns. Kept out of Admin.jsx so that file stays small; it uses the console's shared pieces exported there.
import React from 'react';
import {Download} from 'lucide-react';
import {adminApi, useAction, Notice} from './Admin.jsx';
import {t} from './i18n/index.js';

export const ExportIcon = Download;
const DATASETS = [
  {id: 'learners', perm: 'users.read', title: 'Learners', desc: t('export.datasets.1')},
  {id: 'orders', perm: 'orders.read', title: 'Orders', desc: t('export.datasets.2')},
];

export function ExportScreen({perms, onAuthLost}) {
  const act = useAction(onAuthLost);
  const download = async d => {
    const r = await act.run(() => adminApi('export/' + d.id, {method: 'POST', body: {}, reasonHint: t('export.exportscreen.1')}), r => t('export.exportscreen.2', {v0: r.rows, v1: r.truncated ? ' (newest 10,000 only)' : ''}));
    if (!r) return;
    const url = URL.createObjectURL(new Blob([r.csv], {type: 'text/csv;charset=utf-8'}));
    const a = Object.assign(document.createElement('a'), {href: url, download: r.filename});
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  return <div className="ad-stack">
    <div className="x-card"><h2><Download size={20} aria-hidden="true"/>{' '}{t('export.exportscreen.3')}</h2>
      <p>{t('export.exportscreen.4')}</p>
      <Notice kind={act.msg.kind}>{act.msg.text}</Notice>
    </div>
    {DATASETS.map(d => <div className="x-card" key={d.id}><h3>{d.title}</h3><p>{d.desc}</p>
      {perms.includes(d.perm)
        ? <button type="button" className="ad-btn" disabled={act.busy} onClick={() => download(d)}><Download size={15} aria-hidden="true"/>{' '}{t('export.exportscreen.5')}{' '}{d.title}{' '}{t('export.exportscreen.6')}</button>
        : <p><small>{t('export.exportscreen.7')}{' '}<bdi lang="en" dir="ltr">{d.perm}</bdi>{' '}{t('export.exportscreen.8')}</small></p>}
    </div>)}
  </div>;
}
