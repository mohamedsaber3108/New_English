// Steps 2.3, 2.5 and 2.6: one editor for the practice content sets (missions, weekly goals, real-life tasks, seasons and common
// mistakes). The server says which fields a set has and checks every save; built-in items can be changed, hidden and put back.
import React, {useEffect, useState} from 'react';
import {Eye, EyeOff, Plus, RotateCcw, Save} from 'lucide-react';
import {adminApi, useAction, Notice, Badge} from './Admin.jsx';
import {t} from './i18n/index.js';

const LIST = 'control/content';
const label = x => x.title || x.task || x.right || x.id;
export default function ContentAdmin({can, onAuthLost}) {
  const act = useAction(onAuthLost), [sets, setSets] = useState([]), [id, setId] = useState('missions'), [d, setD] = useState(null), [form, setForm] = useState(null), [find, setFind] = useState(''), [bad, setBad] = useState('');
  const load = () => adminApi(`${LIST}/${id}`).then(setD).catch(e => e.status === 401 ? onAuthLost() : setBad(e.message));
  useEffect(() => { adminApi(LIST).then(r => setSets(r.sets)).catch(() => {}); }, []);
  useEffect(() => { setD(null); setForm(null); setBad(''); load(); }, [id]);
  const open = (item, isNew) => { setBad(''); setForm({isNew, values: Object.fromEntries([['id', item.id || ''], ...d.fields.map(f => [f.key, f.type === 'json' ? JSON.stringify(item[f.key] ?? null, null, 2) : item[f.key] ?? (f.type === 'bool' ? false : '')])])}); };
  const save = async () => {
    const item = {id: form.values.id};
    for (const f of d.fields) { const v = form.values[f.key]; if (f.type === 'json') { try { item[f.key] = JSON.parse(v); } catch (e) { return setBad(`${f.label}: ${e.message}`); } if (item[f.key] === null) delete item[f.key]; } else item[f.key] = f.type === 'number' ? Number(v) : v; }
    setBad(''); if (await act.run(() => adminApi(`${LIST}/${id}/${encodeURIComponent(item.id)}`, {method: 'PUT', body: {item}, reasonHint: t('control.content.1')}), t('control.content.2'))) { setForm(null); load(); }
  };
  const hide = async x => { if (await act.run(() => adminApi(`${LIST}/${id}/${encodeURIComponent(x.item.id)}/hidden`, {method: 'POST', body: {hidden: !x.hidden}, reasonHint: t('control.content.3')}), t('control.content.2'))) load(); };
  const reset = async x => { if (await act.run(() => adminApi(`${LIST}/${id}/${encodeURIComponent(x.item.id)}`, {method: 'DELETE', body: {}, reasonHint: t('control.content.4')}), t('control.content.2'))) load(); };
  const set = (k, v) => setForm({...form, values: {...form.values, [k]: v}});
  const shown = d?.items.filter(x => (x.item.id + label(x.item)).toLowerCase().includes(find.toLowerCase())) || [];
  return <div className="x-card"><h3>{t('control.content.5')}</h3><p>{t('control.content.6')}</p>
    <div className="cc-chips" role="group" aria-label={t('control.content.5')}>{sets.map(s => <button key={s.id} className={'cc-chip ' + (s.id === id ? 'on' : '')} aria-pressed={s.id === id} onClick={() => setId(s.id)}>{s.name}</button>)}</div>
    {act.msg.text && <Notice kind={act.msg.kind === 'error' ? 'error' : 'success'}>{act.msg.text}</Notice>}{bad && <Notice kind="error">{bad}</Notice>}
    {d?.note && <p><small>{d.note}</small></p>}
    {form ? <div><label className="cc-field wide"><span>{t('control.content.7')}</span><input value={form.values.id} disabled={!form.isNew} onChange={e => set('id', e.target.value)}/></label>
      {d.fields.map(f => <label key={f.key} className={f.type === 'bool' ? 'cc-switch' : 'cc-field wide'}>{f.type === 'bool' ? <><input type="checkbox" checked={!!form.values[f.key]} onChange={e => set(f.key, e.target.checked)}/><span className="knob" aria-hidden="true"/><span>{f.label}</span></>
        : <><span>{f.label}</span>{f.type === 'select' ? <select value={form.values[f.key]} onChange={e => set(f.key, e.target.value)}><option value=""/>{f.options.map(o => <option key={o}>{o}</option>)}</select> : f.type === 'json' ? <textarea rows={8} spellCheck={false} dir="ltr" value={form.values[f.key]} onChange={e => set(f.key, e.target.value)}/> : <input type={f.type === 'number' ? 'number' : 'text'} dir={f.dir || 'ltr'} value={form.values[f.key]} onChange={e => set(f.key, e.target.value)}/>}{f.help && <small>{f.help}</small>}</>}</label>)}
      <div className="cc-actions"><button className="ad-btn" disabled={act.busy} onClick={save}><Save size={14}/> {t('control.content.8')}</button> <button className="ad-btn ghost" onClick={() => setForm(null)}>{t('control.content.9')}</button></div></div>
      : d && <><div className="cc-actions"><input aria-label={t('control.content.10')} placeholder={t('control.content.10')} value={find} onChange={e => setFind(e.target.value)}/> {can && <button className="ad-btn ghost" onClick={() => open(d.blank, true)}><Plus size={14}/> {t('control.content.11')}</button>}</div>
        <ul className="cc-list">{shown.map(x => { const s = d.stats?.[x.item.id]; return <li key={x.item.id}><div><b>{label(x.item)}</b> {x.hidden && <Badge>{t('control.content.12')}</Badge>} {x.changed && <Badge>{t('control.content.13')}</Badge>}<small>{x.item.id}{s ? ` · ${t('control.content.14', {v0: s.done, v1: s.starts})}${s.tooHard ? ` · ${t('control.content.15')}` : ''}` : ''}</small></div>
          {can && <div className="cc-actions"><button className="ad-btn ghost" onClick={() => open(x.item, false)}>{t('control.content.16')}</button> <button className="ad-btn ghost" disabled={act.busy} onClick={() => hide(x)}>{x.hidden ? <Eye size={14}/> : <EyeOff size={14}/>} {x.hidden ? t('control.content.17') : t('control.content.18')}</button> {(x.changed || !x.builtin) && <button className="ad-btn ghost" disabled={act.busy} onClick={() => reset(x)}><RotateCcw size={14}/> {x.builtin ? t('control.content.19') : t('control.content.20')}</button>}</div>}</li>; })}</ul></>}
  </div>;
}
