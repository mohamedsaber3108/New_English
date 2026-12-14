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
  {key: 'heroTitle', label: 'Home page headline (first line)', rows: 1},
  {key: 'heroEm', label: 'Home page headline (second line, highlighted)', rows: 1},
  {key: 'heroSubtitle', label: 'Description under the headline', rows: 3},
  {key: 'cta', label: 'Main button text', rows: 1},
];
const toForm = c => ({...Object.fromEntries(FIELDS.map(f => [f.key, c?.[f.key] || ''])), faqs: (c?.faqs || []).map(x => ({q: x.q, a: x.a}))});

export function LandingScreen({onAuthLost}) {
  const [d, setD] = useState(null), [err, setErr] = useState(''), [form, setForm] = useState(toForm());
  const act = useAction(onAuthLost);
  const load = useCallback(async () => { setErr(''); try { const r = await adminApi('landing'); setD(r); setForm(toForm((r.draft || r.published)?.content)); } catch (e) { if (e.status === 401) onAuthLost(); else setErr(e.message); } }, [onAuthLost]);
  useEffect(() => { load(); }, [load]);
  const setFaq = (i, k, v) => setForm(f => ({...f, faqs: f.faqs.map((x, j) => j === i ? {...x, [k]: v} : x)}));
  const save = async e => { e.preventDefault(); if (await act.run(() => adminApi('landing/draft', {method: 'PUT', body: {content: form}, reasonHint: 'The reason for the edit is recorded in the audit log.'}), 'Draft saved. Visitors will not see it before publishing.')) load(); };
  const publish = async () => { if (await act.run(() => adminApi('landing/publish', {method: 'POST', body: {version: d.draft.version}, reasonHint: 'The reason for publishing is recorded in the audit log. Visitors see the text at once.'}), 'Published. The new text shows on the home page.')) load(); };
  const restore = async () => { if (await act.run(() => adminApi('landing/restore', {method: 'POST', body: {version: d.previous.version}, reasonHint: 'The reason for restoring is recorded in the audit log. Visitors see the previous text at once.'}), 'Previous text restored. Visitors see it now.')) load(); };
  const builtin = async () => { if (await act.run(() => adminApi('landing/builtin', {method: 'POST', body: {version: d.published.version}, reasonHint: 'The reason for going back to the original text is recorded in the audit log. The published text can be restored with the restore button.'}), 'Visitors are back on the original page text. The text that was published is kept and can be restored.')) load(); };
  const head = <div className="ad-toolbar"><button type="button" className="ad-icon" onClick={load} title="Refresh" aria-label="Refresh"><RefreshCw size={16}/></button></div>;
  if (err) return <div className="ad-stack">{head}<ErrorState message={err} onRetry={load}/></div>;
  if (!d) return <div className="ad-stack">{head}<LoadingState/></div>;
  const L = d.limits, draft = d.draft, pub = d.published, prev = d.previous;
  // publishing is for the SAVED draft: if the form was edited after the last save, save first so what is published is what was read
  const dirty = !!draft && JSON.stringify(form) !== JSON.stringify(toForm(draft.content));
  return <div className="ad-stack">
    {head}
    <div className="x-card"><h2><FileText size={20} aria-hidden="true"/> Home page text</h2>
      <p>{pub ? <>Published now: version {pub.version} · published by <bdi>{pub.publishedByName || pub.publishedBy}</bdi> {fmtDate(pub.publishedAt)}</> : 'No published text. Visitors see the original page text.'}</p>
      <p>{draft ? <>Draft: version {draft.version} · edited by <bdi>{draft.editedByName || draft.editedBy}</bdi> {fmtDate(draft.editedAt)} · <Badge tone="warn">not published yet</Badge></> : 'No draft.'}</p>
      <p><small>Plain text only, no code. Any field you leave empty keeps its original text. Visitors do not see the draft before it is published.</small></p>
    </div>
    <div className="x-card"><h3>Way back</h3>
      <p>{prev ? <>The previous published text is kept in full: version {prev.version} · published {fmtDate(prev.publishedAt)}.</> : 'No earlier published text to restore.'}</p>
      <div className="ad-row">
        <button type="button" className="ad-btn" disabled={act.busy || !prev} onClick={restore}>Restore the previous published text</button>
        <button type="button" className="ad-btn" disabled={act.busy || !pub} onClick={builtin}>Go back to the original page text</button>
      </div>
      <p><small>Both need your password and a reason and are recorded in the audit log. Neither changes the draft.</small></p>
    </div>
    <form className="x-card" onSubmit={save}>
      {FIELDS.map(f => <label className="ad-field" key={f.key}><span>{f.label} (up to {L[f.key]} characters)</span>
        {f.rows > 1 ? <textarea rows={f.rows} maxLength={L[f.key]} value={form[f.key]} onChange={e => setForm({...form, [f.key]: e.target.value})}/> : <input maxLength={L[f.key]} value={form[f.key]} onChange={e => setForm({...form, [f.key]: e.target.value})}/>}</label>)}
      <h3>FAQ</h3>
      <p><small>The two questions «Is there a free version?» and «How do I sign up or pay?» are fixed: they always show after your questions and cannot be deleted or edited here, because they explain that the contact form takes no money and when online payment shows. A question with the same text is replaced by the fixed text.</small></p>
      {form.faqs.length === 0 && <p><small>With no questions here, the original questions stay.</small></p>}
      {form.faqs.map((x, i) => <fieldset className="ad-field" key={i}><legend>Question {i + 1}</legend>
        <label className="ad-field"><span>Question</span><input maxLength={L.faqQ} value={x.q} onChange={e => setFaq(i, 'q', e.target.value)}/></label>
        <label className="ad-field"><span>Answer</span><textarea rows={3} maxLength={L.faqA} value={x.a} onChange={e => setFaq(i, 'a', e.target.value)}/></label>
        <button type="button" className="ad-btn" onClick={() => setForm(f => ({...f, faqs: f.faqs.filter((_, j) => j !== i)}))}>Delete question {i + 1}</button>
      </fieldset>)}
      <div className="ad-row">
        <button type="button" className="ad-btn" disabled={form.faqs.length >= L.faqs} onClick={() => setForm(f => ({...f, faqs: [...f.faqs, {q: '', a: ''}]}))}>Add a question</button>
        <button type="submit" className="ad-btn" disabled={act.busy}>Save draft</button>
        {draft && <button type="button" className="ad-btn primary" disabled={act.busy || dirty} onClick={publish} title={dirty ? 'Save your edits first' : undefined}>Publish the draft (version {draft.version})</button>}
      </div>
      {dirty && <p><small>You edited the form after the last save. Save the draft first, then publish it.</small></p>}
      <Notice kind={act.msg.kind}>{act.msg.text}</Notice>
    </form>
    {d.history.length > 0 && <div className="x-card"><h3>Latest versions</h3><ul>{[...d.history].reverse().slice(0, 10).map((h, i) => <li key={i}>Version {h.version} · {({publish: 'Publish', restore: 'Restore', builtin: 'Back to original'})[h.action] || 'Draft'} · <bdi>{h.byName || h.by}</bdi> · {fmtDate(h.at)}</li>)}</ul></div>}
  </div>;
}
