// ADM-23 landing page text (GET /api/admin/landing). Hero title, second line, subtitle, button and FAQ items are saved as a
// draft (content.write, a reason) and published (password again, a reason). Visitors see the published version; a block
// left empty keeps the built-in text. Plain text only: the server refuses HTML and the page prints it as text.
// Kept out of Admin.jsx so that file stays small; it uses the console's shared pieces exported there.
import React, {useCallback, useEffect, useState} from 'react';
import {RefreshCw, FileText} from 'lucide-react';
import {adminApi, useAction, Notice, Badge, fmtDate} from './Admin.jsx';
import {ErrorState, LoadingState} from './AdminStates.jsx';
import {t} from './i18n/index.js';

export const LandingIcon = FileText;
// English first (the site is English first), then the Arabic text of the same blocks. An empty block keeps the built-in text of that page.
const FIELDS = [
  {key: 'heroTitleEn', label: t('landing.fields.5'), rows: 1, lang: 'en'},
  {key: 'heroEmEn', label: t('landing.fields.6'), rows: 1, lang: 'en'},
  {key: 'heroSubtitleEn', label: t('landing.fields.7'), rows: 3, lang: 'en'},
  {key: 'ctaEn', label: t('landing.fields.8'), rows: 1, lang: 'en'},
  {key: 'heroTitle', label: t('landing.fields.1'), rows: 1, lang: 'ar'},
  {key: 'heroEm', label: t('landing.fields.2'), rows: 1, lang: 'ar'},
  {key: 'heroSubtitle', label: t('landing.fields.3'), rows: 3, lang: 'ar'},
  {key: 'cta', label: t('landing.fields.4'), rows: 1, lang: 'ar'},
];
const toForm = c => ({...Object.fromEntries(FIELDS.map(f => [f.key, c?.[f.key] || ''])), faqs: (c?.faqs || []).map(x => ({q: x.q || '', a: x.a || '', qEn: x.qEn || '', aEn: x.aEn || ''}))});

export function LandingScreen({onAuthLost}) {
  const [d, setD] = useState(null), [err, setErr] = useState(''), [form, setForm] = useState(toForm());
  const act = useAction(onAuthLost);
  const load = useCallback(async () => { setErr(''); try { const r = await adminApi('landing'); setD(r); setForm(toForm((r.draft || r.published)?.content)); } catch (e) { if (e.status === 401) onAuthLost(); else setErr(e.message); } }, [onAuthLost]);
  useEffect(() => { load(); }, [load]);
  const setFaq = (i, k, v) => setForm(f => ({...f, faqs: f.faqs.map((x, j) => j === i ? {...x, [k]: v} : x)}));
  const save = async e => { e.preventDefault(); if (await act.run(() => adminApi('landing/draft', {method: 'PUT', body: {content: form}, reasonHint: t('landing.landingscreen.1')}), t('landing.landingscreen.2'))) load(); };
  const publish = async () => { if (await act.run(() => adminApi('landing/publish', {method: 'POST', body: {version: d.draft.version}, reasonHint: t('landing.landingscreen.3')}), t('landing.landingscreen.4'))) load(); };
  const restore = async () => { if (await act.run(() => adminApi('landing/restore', {method: 'POST', body: {version: d.previous.version}, reasonHint: t('landing.landingscreen.5')}), t('landing.landingscreen.6'))) load(); };
  const builtin = async () => { if (await act.run(() => adminApi('landing/builtin', {method: 'POST', body: {version: d.published.version}, reasonHint: t('landing.landingscreen.7')}), t('landing.landingscreen.8'))) load(); };
  const head = <div className="ad-toolbar"><button type="button" className="ad-icon" onClick={load} title={t('landing.landingscreen.9')} aria-label={t('landing.landingscreen.9')}><RefreshCw size={16}/></button></div>;
  if (err) return <div className="ad-stack">{head}<ErrorState message={err} onRetry={load}/></div>;
  if (!d) return <div className="ad-stack">{head}<LoadingState/></div>;
  const L = d.limits, draft = d.draft, pub = d.published, prev = d.previous;
  // publishing is for the SAVED draft: if the form was edited after the last save, save first so what is published is what was read
  const dirty = !!draft && JSON.stringify(form) !== JSON.stringify(toForm(draft.content));
  return <div className="ad-stack">
    {head}
    <div className="x-card"><h2><FileText size={20} aria-hidden="true"/>{' '}{t('landing.landingscreen.10')}</h2>
      <p>{pub ? <>{t('landing.landingscreen.11')}{' '}{pub.version}{' '}{t('landing.landingscreen.12')}{' '}<bdi>{pub.publishedByName || pub.publishedBy}</bdi> {fmtDate(pub.publishedAt)}</> : t('landing.landingscreen.13')}</p>
      <p>{draft ? <>{t('landing.landingscreen.14')}{' '}{draft.version}{' '}{t('landing.landingscreen.15')}{' '}<bdi>{draft.editedByName || draft.editedBy}</bdi> {fmtDate(draft.editedAt)} · <Badge tone="warn">{t('landing.landingscreen.16')}</Badge></> : t('landing.landingscreen.17')}</p>
      <p><small>{t('landing.landingscreen.18')}</small></p>
      <p><small>{t('landing.landingscreen.42')}</small></p>
    </div>
    <div className="x-card"><h3>{t('landing.landingscreen.19')}</h3>
      <p>{prev ? <>{t('landing.landingscreen.20')}{' '}{prev.version}{' '}{t('landing.landingscreen.21')}{' '}{fmtDate(prev.publishedAt)}.</> : t('landing.landingscreen.22')}</p>
      <div className="ad-row">
        <button type="button" className="ad-btn" disabled={act.busy || !prev} onClick={restore}>{t('landing.landingscreen.23')}</button>
        <button type="button" className="ad-btn" disabled={act.busy || !pub} onClick={builtin}>{t('landing.landingscreen.24')}</button>
      </div>
      <p><small>{t('landing.landingscreen.25')}</small></p>
    </div>
    <form className="x-card" onSubmit={save}>
      {FIELDS.map(f => <label className="ad-field" key={f.key}><span>{f.label}{' '}{t('landing.landingscreen.26')}{' '}{L[f.key]}{' '}{t('landing.landingscreen.27')}</span>
        {f.rows > 1 ? <textarea rows={f.rows} lang={f.lang} dir={f.lang === 'ar' ? 'rtl' : 'ltr'} maxLength={L[f.key]} value={form[f.key]} onChange={e => setForm({...form, [f.key]: e.target.value})}/> : <input lang={f.lang} dir={f.lang === 'ar' ? 'rtl' : 'ltr'} maxLength={L[f.key]} value={form[f.key]} onChange={e => setForm({...form, [f.key]: e.target.value})}/>}</label>)}
      <h3>{t('landing.landingscreen.28')}</h3>
      <p><small>{t('landing.landingscreen.29')}</small></p>
      {form.faqs.length === 0 && <p><small>{t('landing.landingscreen.30')}</small></p>}
      {form.faqs.map((x, i) => <fieldset className="ad-field" key={i}><legend>{t('landing.landingscreen.31')}{' '}{i + 1}</legend>
        <label className="ad-field"><span>{t('landing.landingscreen.45')}</span><input lang="en" dir="ltr" maxLength={L.faqQ} value={x.qEn} onChange={e => setFaq(i, 'qEn', e.target.value)}/></label>
        <label className="ad-field"><span>{t('landing.landingscreen.46')}</span><textarea rows={3} lang="en" dir="ltr" maxLength={L.faqA} value={x.aEn} onChange={e => setFaq(i, 'aEn', e.target.value)}/></label>
        <label className="ad-field"><span>{t('landing.landingscreen.43')}</span><input lang="ar" dir="rtl" maxLength={L.faqQ} value={x.q} onChange={e => setFaq(i, 'q', e.target.value)}/></label>
        <label className="ad-field"><span>{t('landing.landingscreen.44')}</span><textarea rows={3} lang="ar" dir="rtl" maxLength={L.faqA} value={x.a} onChange={e => setFaq(i, 'a', e.target.value)}/></label>
        <button type="button" className="ad-btn" onClick={() => setForm(f => ({...f, faqs: f.faqs.filter((_, j) => j !== i)}))}>{t('landing.landingscreen.33')}{' '}{i + 1}</button>
      </fieldset>)}
      <div className="ad-row">
        <button type="button" className="ad-btn" disabled={form.faqs.length >= L.faqs} onClick={() => setForm(f => ({...f, faqs: [...f.faqs, {q: '', a: '', qEn: '', aEn: ''}]}))}>{t('landing.landingscreen.34')}</button>
        <button type="submit" className="ad-btn" disabled={act.busy}>{t('landing.landingscreen.35')}</button>
        {draft && <button type="button" className="ad-btn primary" disabled={act.busy || dirty} onClick={publish} title={dirty ? t('landing.landingscreen.36') : undefined}>{t('landing.landingscreen.37')}{' '}{draft.version})</button>}
      </div>
      {dirty && <p><small>{t('landing.landingscreen.38')}</small></p>}
      <Notice kind={act.msg.kind}>{act.msg.text}</Notice>
    </form>
    {d.history.length > 0 && <div className="x-card"><h3>{t('landing.landingscreen.39')}</h3><ul>{[...d.history].reverse().slice(0, 10).map((h, i) => <li key={i}>{t('landing.landingscreen.40')}{' '}{h.version} · {({publish: 'Publish', restore: 'Restore', builtin: t('landing.landingscreen.41')})[h.action] || 'Draft'} · <bdi>{h.byName || h.by}</bdi> · {fmtDate(h.at)}</li>)}</ul></div>}
  </div>;
}
