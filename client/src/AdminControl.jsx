// Stage 3 Control Center (admin): every learning engine switched and tuned live, automation rules with dry runs,
// situation content (built-in visibility and custom branching scenes), learner broadcasts, engine insights and a
// versioned change history with one-click rollback. English UI. Every change sends a written reason (audited).
import React, {useCallback, useEffect, useMemo, useState} from 'react';
import {Activity, AudioLines, Award, Bot, CalendarDays, Copy, Download, GraduationCap, Upload, Eye, EyeOff, FlaskConical, History, Info, Megaphone, MessagesSquare, Play, Plus, RefreshCw, RotateCcw, Save, SlidersHorizontal, Sparkles, Target, Trash2, Workflow, Zap} from 'lucide-react';
import {adminApi, useAction, Notice, Badge, fmtDate} from './Admin.jsx';
import {ErrorState, LoadingState} from './AdminStates.jsx';
import './adminControl.css';
import {fillPreview} from './fillPreview.js';
import {cleanAudience, describeAudience, AUDIENCE_FIELDS, AUDIENCE_OP_LABEL, AUDIENCE_MAX_RULES} from '../../server/stage3/audience.js';
import SceneEditor from './SceneEditor.jsx';
import ContentAdmin from './AdminContent.jsx';
import {blankScene} from './sceneEditorModel.js';
import {t} from './i18n/index.js';

export const ControlIcon = SlidersHorizontal;
const ENGINE_ICON = {voice: AudioLines, situations: MessagesSquare, gamification: Award, challenges: Target, motion: Sparkles, announcements: Info, automation: Workflow};
const SECTIONS = [['engines', 'Engines', SlidersHorizontal], ['automation', 'Automation', Bot], ['situations', 'Situations', MessagesSquare], ['lessons', 'Lessons', GraduationCap], ['content', 'Practice content', Target], ['broadcast', 'Broadcast', Megaphone], ['insights', 'Insights', Activity], ['calendar', 'Calendar', CalendarDays], ['experiments', 'Experiments', FlaskConical], ['achievements', 'Achievements', Award], ['golive', 'Go-live', Play], ['history', 'History', History]];

export function ControlScreen({perms, onAuthLost}) {
  const [section, setSection] = useState('engines');
  const canEngines = perms.includes('engines.write'), canContent = perms.includes('content.write');
  return <div className="cc" lang="en" dir="ltr">
    <header className="cc-head"><div><span className="cc-kicker">{t('control.controlscreen.1')}</span><h2>{t('control.controlscreen.2')}</h2><p>{t('control.controlscreen.3')}</p></div></header>
    <nav className="cc-tabs" role="tablist" aria-label={t('control.controlscreen.4')}>{SECTIONS.map(([id, label, I]) => <button key={id} role="tab" aria-selected={section === id} className={section === id ? 'on' : ''} onClick={() => setSection(id)}><I size={15} aria-hidden="true"/>{label}</button>)}</nav>
    {!canEngines && <Notice kind="info">{t('control.controlscreen.5')}</Notice>}
    <div className="cc-body" key={section}>
      {section === 'engines' ? <Engines can={canEngines} onAuthLost={onAuthLost}/>
        : section === 'automation' ? <Automation can={canEngines} onAuthLost={onAuthLost}/>
        : section === 'situations' ? <SituationsAdmin can={canContent} canEngines={canEngines} onAuthLost={onAuthLost}/>
        : section === 'lessons' ? <LessonEditor can={canContent} onAuthLost={onAuthLost}/>
        : section === 'content' ? <ContentAdmin can={canContent} onAuthLost={onAuthLost}/>
        : section === 'broadcast' ? <Broadcast can={canEngines} onAuthLost={onAuthLost}/>
        : section === 'insights' ? <><Insights onAuthLost={onAuthLost}/><Cohorts onAuthLost={onAuthLost}/><LessonStats onAuthLost={onAuthLost}/><Funnel onAuthLost={onAuthLost}/></>
        : section === 'calendar' ? <Calendar onAuthLost={onAuthLost}/>
        : section === 'experiments' ? <Experiments can={canEngines} onAuthLost={onAuthLost}/>
        : section === 'achievements' ? <AchievementsAdmin can={canEngines} onAuthLost={onAuthLost}/>
        : section === 'golive' ? <GoLive can={canEngines} onAuthLost={onAuthLost}/>
        : <HistoryView can={canEngines} onAuthLost={onAuthLost}/>}
    </div>
  </div>;
}

function useLoad(path, onAuthLost) {
  const [d, setD] = useState(null), [err, setErr] = useState('');
  const load = useCallback(async () => { setErr(''); try { setD(await adminApi(path)); } catch (e) { if (e.status === 401) onAuthLost(); else setErr(e.message); } }, [path, onAuthLost]);
  useEffect(() => { load(); }, [load]);
  return {d, setD, err, load};
}
const Msg = ({act}) => act.msg.text ? <Notice kind={act.msg.kind === 'error' ? 'error' : 'success'}>{act.msg.text}</Notice> : null;

// ---------------------------------------------------------------- engines
function Field({p, value, onChange, disabled}) {
  const id = 'f-' + p.key;
  if (p.type === 'boolean') return <label className="cc-switch"><input type="checkbox" checked={!!value} onChange={e => onChange(e.target.checked)} disabled={disabled}/><span className="knob" aria-hidden="true"/><span>{p.label}</span></label>;
  if (p.type === 'enum') return <label className="cc-field" htmlFor={id}><span>{p.label}</span><select id={id} value={value} onChange={e => onChange(e.target.value)} disabled={disabled}>{p.options.map(o => <option key={o}>{o}</option>)}</select></label>;
  if (p.type === 'multi') return <fieldset className="cc-field"><legend>{p.label}</legend><div className="cc-chips">{p.options.map(o => <label key={o} className={'cc-chip ' + (value.includes(o) ? 'on' : '')}><input type="checkbox" checked={value.includes(o)} disabled={disabled} onChange={e => onChange(e.target.checked ? [...value, o] : value.filter(x => x !== o))}/>{o}</label>)}</div></fieldset>;
  if (p.type === 'number') return <label className="cc-field" htmlFor={id}><span>{p.label} <b>{value}</b></span><input id={id} type="range" min={p.min} max={p.max} step={p.step} value={value} onChange={e => onChange(Number(e.target.value))} disabled={disabled}/><small>{p.min} – {p.max}</small></label>;
  if (p.type === 'text') return <label className="cc-field wide" htmlFor={id}><span>{p.label}</span><input id={id} value={value} maxLength={p.max} onChange={e => onChange(e.target.value)} disabled={disabled}/></label>;
  if (p.type === 'list') return <label className="cc-field wide" htmlFor={id}><span>{p.label}</span><input id={id} value={value.join(', ')} onChange={e => onChange(e.target.value.split(',').map(x => x.trim()).filter(Boolean))} disabled={disabled}/><small>{t('control.field.1')}</small></label>;
  return null;
}

function Engines({can, onAuthLost}) {
  const {d, err, load} = useLoad('control', onAuthLost), act = useAction(onAuthLost), [draft, setDraft] = useState(null), [when, setWhen] = useState(''), [sched, setSched] = useState(null);
  const loadSched = useCallback(() => adminApi('control/schedule').then(r => setSched(r.items)).catch(e => setSched({error: e.message})), []);
  useEffect(() => { loadSched(); }, [loadSched]);
  useEffect(() => { if (d) setDraft(JSON.parse(JSON.stringify(d.config.engines))); }, [d]);
  const changes = useMemo(() => { if (!d || !draft) return {}; const out = {}; for (const [id, vals] of Object.entries(draft)) for (const [k, v] of Object.entries(vals)) if (JSON.stringify(v) !== JSON.stringify(d.config.engines[id][k])) (out[id] ||= {})[k] = v; return out; }, [d, draft]);
  const count = Object.values(changes).reduce((a, x) => a + Object.keys(x).length, 0);
  if (err) return <ErrorState message={err} onRetry={load}/>;
  if (!d || !draft) return <LoadingState/>;
  const set = (id, k, v) => setDraft(x => ({...x, [id]: {...x[id], [k]: v}}));
  // Upgrade 1: the same changes, applied at a chosen time (as one new version; cancel any time before).
  const schedule = async () => { if (await act.run(() => adminApi('control/schedule', {method: 'POST', body: {engines: changes, at: new Date(when).toISOString()}, reasonHint: t('control.engines.1')}), r => t('control.engines.2', {v0: fmtDate(r.item.at)}))) { setDraft(JSON.parse(JSON.stringify(d.config.engines))); setWhen(''); loadSched(); } };
  const unschedule = async id => { if (await act.run(() => adminApi('control/schedule/' + encodeURIComponent(id), {method: 'DELETE', body: {}, reasonHint: t('control.engines.3')}), 'Cancelled.')) loadSched(); };
  const save = async () => { if (await act.run(() => adminApi('control/engines', {method: 'PUT', body: {engines: changes}, reasonHint: t('control.engines.4')}), r => t('control.engines.5', {v0: r.config.version}))) load(); };
  return <>
    <div className="cc-bar"><span>{t('control.engines.6')}{' '}<b>{d.config.version}</b>{d.config.updatedAt && <>{' '}{t('control.engines.7')}{' '}{fmtDate(d.config.updatedAt)}{d.config.updatedBy ? ` by ${d.config.updatedBy}` : ''}</>}</span>
      <div className="cc-actions"><button type="button" className="ad-btn ghost" onClick={load}><RefreshCw size={15}/>{' '}{t('control.engines.8')}</button>{can && <><button type="button" className="ad-btn ghost" disabled={!count} onClick={() => setDraft(JSON.parse(JSON.stringify(d.config.engines)))}><RotateCcw size={15}/>{' '}{t('control.engines.9')}</button><button type="button" className="ad-btn" disabled={!count || act.busy} onClick={save}><Save size={15}/>{' '}{t('control.engines.10')}{' '}{count ? t('control.engines.11', {v0: count, v1: count > 1 ? 's' : ''}) : ''}</button><label className="cc-field cc-when"><span>{t('control.engines.12')}</span><input type="datetime-local" value={when} min={new Date(Date.now() + 120000 - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16)} onChange={e => setWhen(e.target.value)} disabled={!count}/></label><button type="button" className="ad-btn ghost" disabled={act.busy || !count || !when} onClick={schedule}>{t('control.engines.13')}</button></>}</div></div>
    <Msg act={act}/>
    {sched?.error && <Notice kind="error">{t('control.engines.14')}{' '}{sched.error}</Notice>}
    {Array.isArray(sched) && sched.length > 0 && <div className="x-card"><h3>{t('control.engines.15')}</h3><ul className="cc-list">{sched.map(x => <li key={x.id}><div><b>{fmtDate(x.at)}</b><small>{Object.entries(x.engines).map(([e, v]) => `${e}: ${Object.entries(v).map(([k, val]) => `${k} = ${JSON.stringify(val)}`).join(', ')}`).join(' · ')}{x.by ? ` · by ${x.by}` : ''}{x.reason ? ` · ${x.reason}` : ''}</small></div>{can && <button type="button" className="ad-btn ghost" onClick={() => unschedule(x.id)}>{t('control.engines.16')}</button>}</li>)}</ul></div>}
    <div className="cc-engines">{d.catalog.map(e => { const I = ENGINE_ICON[e.id] || Zap, vals = draft[e.id], on = vals.enabled ?? (e.id === 'motion' ? vals.level !== 'off' : true); return <section key={e.id} className={'cc-engine c-' + e.color + (on ? '' : ' off') + (changes[e.id] ? ' dirty' : '')}>
      <header><span className="cc-eicon"><I size={20}/></span><div><h3>{e.name}</h3><p>{e.description}</p></div>{'enabled' in vals && <Badge tone={on ? 'good' : 'warn'}>{on ? 'On' : 'Off'}</Badge>}</header>
      <div className="cc-params">{e.params.map(p => <Field key={p.key} p={p} value={vals[p.key]} disabled={!can} onChange={v => set(e.id, p.key, v)}/>)}</div>
      {!e.public && <small className="cc-private">{t('control.engines.17')}</small>}
    </section>; })}</div>
  </>;
}

// ---------------------------------------------------------------- automation
const blankRule = () => ({id: 'rule-' + Math.random().toString(36).slice(2, 7), name: 'New rule', enabled: false, cooldownDays: 7, conditions: [{field: 'daysInactive', op: 'gte', value: 3}], action: {type: 'message', tone: 'info', title: 'Hi {name}', body: 'Your next lesson is ready.'}});
function Automation({can, onAuthLost}) {
  const {d, err, load} = useLoad('control/automation', onAuthLost), act = useAction(onAuthLost), [rules, setRules] = useState(null), [run, setRun] = useState(null), [openId, setOpenId] = useState(null);
  useEffect(() => { if (d) setRules(JSON.parse(JSON.stringify(d.rules))); }, [d]);
  if (err) return <ErrorState message={err} onRetry={load}/>;
  if (!d || !rules) return <LoadingState/>;
  const dirty = JSON.stringify(rules) !== JSON.stringify(d.rules);
  const upd = (i, patch) => setRules(rs => rs.map((r, j) => j === i ? {...r, ...patch} : r));
  const save = async () => { if (await act.run(() => adminApi('control/automation/rules', {method: 'PUT', body: {rules}, reasonHint: t('control.automation.1')}), t('control.automation.2'))) load(); };
  const start = async dryRun => { const r = await act.run(() => adminApi('control/automation/run', {method: 'POST', body: {dryRun}, reasonHint: dryRun ? t('control.automation.3') : t('control.automation.4')}), r => dryRun ? t('control.automation.5', {v0: r.matched, v1: r.rules}) : t('control.automation.6', {v0: r.acted, v1: r.matched})); if (r) { setRun(r); load(); } };
  return <>
    <div className="cc-bar"><span>{rules.filter(r => r.enabled).length}{' '}{t('control.automation.7')}{' '}{rules.length}{' '}{t('control.automation.8')}</span>
      <div className="cc-actions">{can && <><button type="button" className="ad-btn ghost" onClick={() => { const r = blankRule(); setRules(rs => [...rs, r]); setOpenId(r.id); }}><Plus size={15}/>{' '}{t('control.automation.9')}</button><button type="button" className="ad-btn ghost" disabled={act.busy || dirty} onClick={() => start(true)} title={dirty ? t('control.automation.10') : ''}><Eye size={15}/>{' '}{t('control.automation.11')}</button><button type="button" className="ad-btn ghost" disabled={act.busy || dirty} onClick={() => start(false)}><Play size={15}/>{' '}{t('control.automation.12')}</button><button type="button" className="ad-btn" disabled={!dirty || act.busy} onClick={save}><Save size={15}/>{' '}{t('control.automation.13')}</button></>}</div></div>
    <Msg act={act}/>
    {run && <div className="x-card cc-run"><h3>{run.trigger === 'dry-run' ? t('control.automation.14') : t('control.automation.15')} · {run.learners}{' '}{t('control.automation.16')}</h3><table className="cc-table"><thead><tr><th>{t('control.automation.17')}</th><th>{t('control.automation.18')}</th><th>{t('control.automation.19')}</th><th>{t('control.automation.20')}</th><th>{t('control.automation.21')}</th></tr></thead><tbody>{run.detail.rules.map(r => <tr key={r.id}><td>{r.name}</td><td>{r.action}</td><td>{r.matched}</td><td>{r.acted}</td><td>{r.sample.map(x => x.name).join(', ') || '—'}</td></tr>)}</tbody></table></div>}
    <div className="cc-rules">{rules.map((r, i) => <section key={r.id} className={'cc-rule ' + (r.enabled ? 'on' : '')}>
      <header onClick={() => setOpenId(openId === r.id ? null : r.id)} role="button" tabIndex={0} onKeyDown={e => e.key === 'Enter' && setOpenId(openId === r.id ? null : r.id)}>
        <label className="cc-switch" onClick={e => e.stopPropagation()}><input type="checkbox" checked={r.enabled} disabled={!can} onChange={e => upd(i, {enabled: e.target.checked})}/><span className="knob"/></label>
        <div><b>{r.name}</b><small>{t('control.automation.22')}{' '}{Object.values(r.conditions.reduce((g, c) => { (g[c.group || 0] ||= []).push(`${d.fields[c.field]?.label || c.field} ${d.ops[c.op]} ${c.value}`); return g; }, {})).map((x, n, all) => all.length > 1 ? `(${x.join(' and ')})` : x.join(' and ')).join(' OR ')} → {d.actions[r.action.type]?.label}{' '}{t('control.automation.23')}{' '}{r.cooldownDays}{' '}{t('control.automation.24')}{r.cooldownDays > 1 ? 's' : ''}</small></div>
      </header>
      {openId === r.id && <div className="cc-rule-edit">
        <div className="cc-grid2"><label className="cc-field"><span>{t('control.automation.25')}</span><input value={r.name} disabled={!can} onChange={e => upd(i, {name: e.target.value})}/></label><label className="cc-field"><span>{t('control.automation.26')}</span><input value={r.id} disabled={!can} onChange={e => upd(i, {id: e.target.value.toLowerCase()})}/></label><label className="cc-field"><span>{t('control.automation.27')}</span><input type="number" min="1" max="3650" value={r.cooldownDays} disabled={!can} onChange={e => upd(i, {cooldownDays: Number(e.target.value)})}/></label></div>
        <h4>{t('control.automation.28')}</h4><p className="cc-muted">{t('control.automation.29')}</p>
        {r.conditions.map((c, k) => { const f = d.fields[c.field]; return <div key={k} className="cc-cond">
          <select value={c.field} disabled={!can} onChange={e => { const nf = d.fields[e.target.value]; upd(i, {conditions: r.conditions.map((x, j) => j === k ? {...x, field: e.target.value, op: nf.type === 'enum' ? 'eq' : 'gte', value: nf.type === 'enum' ? nf.options[0] : 1} : x)}); }}>{Object.entries(d.fields).map(([k2, v]) => <option key={k2} value={k2}>{v.label}</option>)}</select>
          <select value={c.op} disabled={!can} onChange={e => upd(i, {conditions: r.conditions.map((x, j) => j === k ? {...x, op: e.target.value} : x)})}>{Object.entries(d.ops).filter(([o]) => f?.type !== 'enum' || ['eq', 'neq'].includes(o)).map(([o, sym]) => <option key={o} value={o}>{sym}</option>)}</select>
          {f?.type === 'enum' ? <select value={c.value} disabled={!can} onChange={e => upd(i, {conditions: r.conditions.map((x, j) => j === k ? {...x, value: e.target.value} : x)})}>{f.options.map(o => <option key={o}>{o}</option>)}</select> : <input type="number" min="0" value={c.value} disabled={!can} onChange={e => upd(i, {conditions: r.conditions.map((x, j) => j === k ? {...x, value: Number(e.target.value)} : x)})}/>}
          <select aria-label={t('control.automation.30', {v0: k + 1})} value={c.group || 0} disabled={!can} onChange={e => upd(i, {conditions: r.conditions.map((x, j) => j === k ? {...x, group: Number(e.target.value)} : x)})}>{['A', 'B', 'C', 'D'].map((g, n) => <option key={g} value={n}>{t('control.automation.31')}{' '}{g}</option>)}</select>
          {can && r.conditions.length > 1 && <button type="button" className="ad-icon" aria-label={t('control.automation.32')} onClick={() => upd(i, {conditions: r.conditions.filter((_, j) => j !== k)})}><Trash2 size={14}/></button>}
        </div>; })}
        {can && r.conditions.length < 8 && <button type="button" className="ad-btn ghost" onClick={() => upd(i, {conditions: [...r.conditions, {field: 'xp', op: 'gte', value: 100}]})}><Plus size={14}/>{' '}{t('control.automation.33')}</button>}
        <h4>{t('control.automation.18')}</h4>
        <div className="cc-grid2"><label className="cc-field"><span>{t('control.automation.34')}</span><select value={r.action.type} disabled={!can} onChange={e => upd(i, {action: e.target.value === 'message' ? {type: 'message', tone: 'info', title: 'Hi {name}', body: 'Message'} : e.target.value === 'bonus_xp' ? {type: 'bonus_xp', amount: 25, title: 'Bonus XP'} : {type: 'admin_digest'}})}>{Object.entries(d.actions).map(([k2, v]) => <option key={k2} value={k2}>{v.label}</option>)}</select></label>
          {r.action.type === 'message' && <label className="cc-field"><span>{t('control.automation.35')}</span><select value={r.action.tone} disabled={!can} onChange={e => upd(i, {action: {...r.action, tone: e.target.value}})}>{['info', 'success', 'warning'].map(o => <option key={o}>{o}</option>)}</select></label>}
          {r.action.type === 'bonus_xp' && <label className="cc-field"><span>{t('control.automation.36')}</span><input type="number" min="1" max="500" value={r.action.amount} disabled={!can} onChange={e => upd(i, {action: {...r.action, amount: Number(e.target.value)}})}/></label>}</div>
        {r.action.type !== 'admin_digest' && <label className="cc-field wide"><span>{t('control.automation.37')}</span><input value={r.action.title} maxLength={100} disabled={!can} onChange={e => upd(i, {action: {...r.action, title: e.target.value}})}/></label>}
        {r.action.type === 'message' && <label className="cc-field wide"><span>{t('control.automation.38')}{'{name}'}, {'{streak}'}, {'{xp}'}, {'{weekXp}'}{' '}{t('control.automation.39')}</span><textarea rows={3} maxLength={600} value={r.action.body} disabled={!can} onChange={e => upd(i, {action: {...r.action, body: e.target.value}})}/></label>}
        {r.action.type === 'message' && <div className="cc-preview"><small className="cc-muted">{t('control.automation.40')}</small><div className={'cc-msg t-' + r.action.tone}><span>{t('control.automation.41')}</span><b>{fillPreview(r.action.title)}</b><p>{fillPreview(r.action.body)}</p></div></div>}
        {can && <button type="button" className="ad-btn danger" onClick={() => setRules(rs => rs.filter((_, j) => j !== i))}><Trash2 size={14}/>{' '}{t('control.automation.42')}</button>}
      </div>}
    </section>)}</div>
    <div className="x-card"><h3>{t('control.automation.43')}</h3>{d.runs.length ? <table className="cc-table"><thead><tr><th>{t('control.automation.22')}</th><th>{t('control.automation.44')}</th><th>{t('control.automation.45')}</th><th>{t('control.automation.46')}</th><th>{t('control.automation.19')}</th><th>{t('control.automation.20')}</th></tr></thead><tbody>{d.runs.map(r => <tr key={r.id}><td>{fmtDate(r.startedAt)}</td><td><Badge tone={r.trigger === 'dry-run' ? 'warn' : 'good'}>{r.trigger}</Badge></td><td>{r.actor || 'scheduler'}</td><td>{r.rules}</td><td>{r.matched}</td><td>{r.acted}</td></tr>)}</tbody></table> : <p>{t('control.automation.47')}</p>}</div>
  </>;
}

// ---------------------------------------------------------------- situations
const TEMPLATE = {id: 'my-scene', title: 'At the pharmacy', level: 'A2', category: 'Health', icon: 'ShieldCheck', color: 'coral', minutes: 5, place: 'City pharmacy', partner: {name: 'Ali', role: 'Pharmacist', mood: 'friendly'}, learnerRole: 'Customer', goal: 'Ask for something for a cold and how to take it.', vocabulary: ['cold', 'tablets', 'twice a day'],
  goals: [{id: 'ask', label: 'Ask for help'}, {id: 'how', label: 'Ask how to take it'}], start: 'hello',
  nodes: {hello: {say: 'Hello! How can I help you today?', hint: 'Try: "I have a cold. Do you have something for it?"', intents: [{id: 'cold', label: 'Ask for cold medicine', match: ['cold', 'flu', 'cough', 'medicine'], next: 'how', goal: 'ask'}]},
    how: {say: 'These tablets will help. Any questions?', hint: 'Ask: "How often should I take them?"', intents: [{id: 'often', label: 'Ask how often', match: ['how often', 'how many', 'when', 'take'], next: 'bye', goal: 'how', reply: 'Twice a day, after meals.'}]},
    bye: {say: 'Feel better soon!', end: 'success'}}};
function SituationsAdmin({can, canEngines, onAuthLost}) {
  const {d, err, load} = useLoad('control/situations', onAuthLost), act = useAction(onAuthLost), [text, setText] = useState(''), [parseErr, setParseErr] = useState(''), [importErr, setImportErr] = useState(''), [brief, setBrief] = useState({topic: '', level: 'A2'}), [draftErr, setDraftErr] = useState([]), [mode, setMode] = useState('visual');
  if (err) return <ErrorState message={err} onRetry={load}/>;
  if (!d) return <LoadingState/>;
  const hidden = new Set(d.hidden || []);
  const toggleBuiltin = async id => { const next = hidden.has(id) ? [...hidden].filter(x => x !== id) : [...hidden, id]; if (await act.run(() => adminApi('control/engines', {method: 'PUT', body: {engines: {situations: {disabledBuiltins: next}}}, reasonHint: t('control.situationsadmin.1', {v0: hidden.has(id) ? 'showing' : 'hiding', v1: id})}), 'Saved.')) load(); };
  const edit = s => { setText(JSON.stringify(s, null, 2)); setParseErr(''); };
  const save = async () => { let s; try { s = JSON.parse(text); } catch (e) { setParseErr(t('control.situationsadmin.2') + e.message); return; } setParseErr(''); if (await act.run(() => adminApi('control/situations/' + encodeURIComponent(s.id), {method: 'PUT', body: {situation: s}, reasonHint: t('control.situationsadmin.3')}), s.enabled === false ? `"${s.title}" is saved as a hidden draft. Learners cannot see it yet.` : `"${s.title}" is live for learners.`)) load(); };
  // Upgrade 9: export every custom scene as one JSON file; import a file of scenes (all are checked before any is saved).
  const exportAll = () => { const blob = new Blob([JSON.stringify(d.custom.map(({updatedAt, ...x}) => x), null, 2)], {type: 'application/json'}); const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'usam-scenes.json'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); };
  const importFile = async file => { if (!file) return; let list; try { const j = JSON.parse(await file.text()); list = Array.isArray(j) ? j : [j]; } catch (e) { setImportErr(t('control.situationsadmin.4') + e.message); return; } setImportErr(''); if (await act.run(() => adminApi('control/situations/import', {method: 'POST', body: {situations: list}, reasonHint: t('control.situationsadmin.5', {v0: list.length, v1: list.length === 1 ? '' : 's'})}), r => t('control.situationsadmin.6', {v0: r.imported.length, v1: r.imported.join(', ')}))) load(); };
  // Feature 5: the AI drafts a hidden scene from a one-line brief; it lands in the editor for review, never live.
  const draft = async () => { setDraftErr([]); const r = await act.run(() => adminApi('control/situations/draft', {method: 'POST', body: brief, reasonHint: t('control.situationsadmin.7')}), r => r.errors?.length ? t('control.situationsadmin.8') : t('control.situationsadmin.9')); if (r?.situation) { setText(JSON.stringify(r.situation, null, 2)); setDraftErr(r.errors || []); } };
  const del = async id => { if (await act.run(() => adminApi('control/situations/' + encodeURIComponent(id), {method: 'DELETE', body: {}, reasonHint: t('control.situationsadmin.10', {v0: id})}), 'Deleted.')) load(); };
  return <>
    <Msg act={act}/>
    <div className="cc-split">
      <div className="x-card"><h3>{t('control.situationsadmin.11')}{d.builtin.length})</h3><p className="cc-muted">{t('control.situationsadmin.12')}</p>
        <ul className="cc-list">{d.builtin.map(s => <li key={s.id}><div><b>{s.title}</b><small>{s.level} · {s.category} · {Object.keys(s.nodes).length}{' '}{t('control.situationsadmin.13')}{' '}{s.goals.length}{' '}{t('control.situationsadmin.14')}</small></div><div className="cc-actions"><button type="button" className="ad-icon" title={t('control.situationsadmin.15')} aria-label={`Copy ${s.title}`} onClick={() => edit({...s, id: s.id + '-custom', title: s.title + ' (custom)'})}><Copy size={14}/></button>{canEngines && <button type="button" className={'ad-btn ' + (hidden.has(s.id) ? '' : 'ghost')} onClick={() => toggleBuiltin(s.id)}>{hidden.has(s.id) ? <><Eye size={14}/>{' '}{t('control.situationsadmin.16')}</> : <><EyeOff size={14}/>{' '}{t('control.situationsadmin.17')}</>}</button>}</div></li>)}</ul>
        <div className="cc-bar"><h3>{t('control.situationsadmin.18')}{d.custom.length})</h3><div className="cc-actions"><button type="button" className="ad-btn ghost" disabled={!d.custom.length} onClick={exportAll}><Download size={14}/>{' '}{t('control.situationsadmin.19')}</button>{can && <label className="ad-btn ghost"><Upload size={14}/>{' '}{t('control.situationsadmin.20')}<input type="file" accept="application/json,.json" className="cc-file" onChange={e => { importFile(e.target.files?.[0]); e.target.value = ''; }}/></label>}</div></div>
        {importErr && <Notice kind="error">{importErr}</Notice>}
        {d.custom.length ? <ul className="cc-list">{d.custom.map(s => <li key={s.id}><div><b>{s.title}</b><small>{s.id} · {s.level} · {s.enabled === false ? 'draft (hidden)' : 'live'}{' '}{t('control.situationsadmin.21')}{' '}{fmtDate(s.updatedAt)}</small></div>{can && <div className="cc-actions"><button type="button" className="ad-btn ghost" onClick={() => edit(s)}>{t('control.situationsadmin.22')}</button><button type="button" className="ad-icon" aria-label={t('control.situationsadmin.23', {v0: s.title})} onClick={() => del(s.id)}><Trash2 size={14}/></button></div>}</li>)}</ul> : <p className="cc-muted">{t('control.situationsadmin.24')}</p>}
      </div>
      <div className="x-card cc-editor"><div className="cc-bar"><h3>{t('control.situationsadmin.25')}</h3>{can && <div className="cc-actions"><button type="button" className="ad-btn ghost" onClick={() => { if (!text.trim() || confirm(t('control.situationsadmin.41'))) edit(blankScene()); }}><Plus size={14}/>{' '}{t('control.situationsadmin.26')}</button><button type="button" className="ad-btn ghost" onClick={() => { if (!text.trim() || confirm(t('control.situationsadmin.41'))) edit(TEMPLATE); }}>{t('control.situationsadmin.27')}</button><button type="button" className="ad-btn" disabled={!text.trim() || act.busy} onClick={save}><Save size={14}/>{' '}{t('control.situationsadmin.28')}</button></div>}</div>
        <p className="cc-muted">{t('control.situationsadmin.29')}</p>
        {can && <div className="cc-grid2 cc-draft"><label className="cc-field"><span>{t('control.situationsadmin.30')}</span><input value={brief.topic} maxLength={200} placeholder={t('control.situationsadmin.31')} onChange={e => setBrief({...brief, topic: e.target.value})}/></label><label className="cc-field"><span>{t('control.situationsadmin.32')}</span><select value={brief.level} onChange={e => setBrief({...brief, level: e.target.value})}>{['A1', 'A2', 'B1', 'B2', 'C1', 'C2'].map(l => <option key={l}>{l}</option>)}</select></label><button type="button" className="ad-btn ghost" disabled={act.busy || brief.topic.trim().length < 5} onClick={draft}><Sparkles size={14}/>{' '}{t('control.situationsadmin.33')}</button></div>}
        {draftErr.length > 0 && <Notice kind="error"><b>{t('control.situationsadmin.34')}</b> {draftErr.slice(0, 5).join(' ')}</Notice>}
        <div className="cc-modes" role="group" aria-label={t('control.situationsadmin.35')}><button type="button" className="ad-btn ghost" aria-pressed={mode === 'visual'} onClick={() => setMode('visual')}>{t('control.situationsadmin.36')}</button><button type="button" className="ad-btn ghost" aria-pressed={mode === 'json'} onClick={() => setMode('json')}>{t('control.situationsadmin.37')}</button></div>
        {mode === 'visual' && text.trim() ? <SceneEditor text={text} onChange={setText} disabled={!can}/>
          : mode === 'visual' ? <p className="cc-muted">{t('control.situationsadmin.38')}</p>
          : <textarea className="cc-code" spellCheck={false} value={text} onChange={e => setText(e.target.value)} placeholder={t('control.situationsadmin.39')} disabled={!can} aria-label={t('control.situationsadmin.40')}/>}
        {parseErr && <Notice kind="error">{parseErr}</Notice>}
      </div>
    </div>
  </>;
}

// ---------------------------------------------------------------- broadcast
const NEW_RULE = {field: 'lastActive', op: 'gte', value: 30};
// D3: a rule is a field, "at least / at most / is" and a value. Changing the field resets the other two to something valid.
function AudienceBuilder({value, onChange, disabled}) {
  const set = (i, patch) => onChange({...value, rules: value.rules.map((r, j) => j === i ? {...r, ...patch} : r)});
  const setField = (i, field) => set(i, field === 'plan' ? {field, op: 'is', value: 'free'} : {field, op: AUDIENCE_FIELDS[field].ops[0], value: 30});
  return <fieldset className="cc-audience"><legend>{t('control.audiencebuilder.1')}</legend>
    <label className="cc-field"><span>{t('control.audiencebuilder.2')}</span><select value={value.match} onChange={e => onChange({...value, match: e.target.value})} disabled={disabled}><option value="all">{t('control.audiencebuilder.3')}</option><option value="any">{t('control.audiencebuilder.4')}</option></select></label>
    {value.rules.map((r, i) => { const f = AUDIENCE_FIELDS[r.field]; return <div className="cc-audience-rule" key={i}>
      <select aria-label={t('control.audiencebuilder.5', {v0: i + 1})} value={r.field} onChange={e => setField(i, e.target.value)} disabled={disabled}>{Object.entries(AUDIENCE_FIELDS).map(([id, x]) => <option key={id} value={id}>{x.label}</option>)}</select>
      <select aria-label={t('control.audiencebuilder.6', {v0: i + 1})} value={r.op} onChange={e => set(i, {op: e.target.value})} disabled={disabled || f.ops.length < 2}>{f.ops.map(o => <option key={o} value={o}>{AUDIENCE_OP_LABEL[o]}</option>)}</select>
      {f.values ? <select aria-label={t('control.audiencebuilder.7', {v0: i + 1})} value={r.value} onChange={e => set(i, {value: e.target.value})} disabled={disabled}>{f.values.map(v => <option key={v}>{v}</option>)}</select>
        : <input aria-label={t('control.audiencebuilder.7', {v0: i + 1})} type="number" min="0" max={f.max} step="1" value={r.value} onChange={e => set(i, {value: e.target.value === '' ? '' : Number(e.target.value)})} disabled={disabled}/>}
      {value.rules.length > 1 && !disabled && <button type="button" className="ad-btn ghost" aria-label={t('control.audiencebuilder.8', {v0: i + 1})} onClick={() => onChange({...value, rules: value.rules.filter((_, j) => j !== i)})}>{t('control.audiencebuilder.9')}</button>}
    </div>; })}
    {!disabled && value.rules.length < AUDIENCE_MAX_RULES && <button type="button" className="ad-btn ghost" onClick={() => onChange({...value, rules: [...value.rules, {...NEW_RULE}]})}>{t('control.audiencebuilder.10')}</button>}
  </fieldset>;
}
function Broadcast({can, onAuthLost}) {
  const act = useAction(onAuthLost), [f, setF] = useState({title: '', body: '', tone: 'info', audience: 'all', custom: {match: 'all', rules: [{...NEW_RULE}]}}), [reach, setReach] = useState(null);
  // The audience as the server will receive it, and whether it is valid (the server checks again).
  const sending = f.audience === 'custom' ? f.custom : f.audience;
  let audienceError = '', audienceText = '';
  try { audienceText = describeAudience(cleanAudience(sending)); } catch (e) { audienceError = e.message; }
  const audienceKey = audienceError ? '' : JSON.stringify(sending);
  // Upgrade 2: the number of learners this audience reaches now, read before sending (and after each audience change; typing waits half a second).
  useEffect(() => { if (!can || !audienceKey) return; let live = true; setReach(null); const t = setTimeout(() => { adminApi('control/broadcast/preview?' + (f.audience === 'custom' ? 'custom=' + encodeURIComponent(audienceKey) : 'audience=' + encodeURIComponent(f.audience))).then(r => { if (live) setReach(r); }).catch(() => { if (live) setReach({error: true}); }); }, f.audience === 'custom' ? 500 : 0); return () => { live = false; clearTimeout(t); }; }, [audienceKey, can]);
  const send = async e => { e.preventDefault(); if (await act.run(() => adminApi('control/broadcast', {method: 'POST', body: {title: f.title, body: f.body, tone: f.tone, audience: sending}, reasonHint: t('control.broadcast.1')}), r => t('control.broadcast.2', {v0: r.sent, v1: r.sent === 1 ? "" : "s", v2: r.reached > r.sent ? ` (${r.reached - r.sent} already had it)` : ""}))) setF({...f, title: '', body: ''}); };
  return <div className="cc-split">
    <form className="x-card cc-form" onSubmit={send}><h3><Megaphone size={18}/>{' '}{t('control.broadcast.3')}</h3><p className="cc-muted">{t('control.broadcast.4')}</p>
      <label className="cc-field wide"><span>{t('control.broadcast.5')}</span><input required minLength={3} maxLength={100} value={f.title} onChange={e => setF({...f, title: e.target.value})} disabled={!can}/></label>
      <label className="cc-field wide"><span>{t('control.broadcast.6')}</span><textarea required minLength={3} maxLength={600} rows={5} value={f.body} onChange={e => setF({...f, body: e.target.value})} disabled={!can}/></label>
      <div className="cc-grid2"><label className="cc-field"><span>{t('control.broadcast.7')}</span><select value={f.tone} onChange={e => setF({...f, tone: e.target.value})} disabled={!can}>{['info', 'success', 'warning'].map(o => <option key={o}>{o}</option>)}</select></label>
        <label className="cc-field"><span>{t('control.broadcast.8')}</span><select value={f.audience} onChange={e => setF({...f, audience: e.target.value})} disabled={!can}><option value="all">{t('control.broadcast.9')}</option><option value="active">{t('control.broadcast.10')}</option><option value="subscribers">{t('control.broadcast.11')}</option><option value="custom">{t('control.broadcast.12')}</option></select></label></div>
      {f.audience === 'custom' && <AudienceBuilder value={f.custom} onChange={custom => setF({...f, custom})} disabled={!can}/>}
      {audienceError && <p className="cc-err" role="alert">{audienceError}</p>}
      <Msg act={act}/>
      {can && <button className="ad-btn" disabled={act.busy || !!audienceError || f.title.trim().length < 3 || f.body.trim().length < 3}><Megaphone size={15}/>{' '}{t('control.broadcast.13')}</button>}
    </form>
    <div className="x-card cc-preview"><h3>{t('control.broadcast.14')}</h3>
      <p className="cc-muted" data-testid="broadcast-audience">{audienceText ? 'Audience: ' + audienceText + '.' : ''}</p>
      <p className="cc-muted" aria-live="polite" data-testid="broadcast-reach">{!can ? t('control.broadcast.15') : audienceError ? t('control.broadcast.16') : !reach ? t('control.broadcast.17') : reach.error ? t('control.broadcast.18') : t('control.broadcast.19', {v0: reach.count, v1: reach.count === 1 ? '' : 's', v2: reach.sample?.length ? ` (for example ${reach.sample.join(', ')})` : ''})}</p>
      <div className={'cc-msg t-' + f.tone}><span>{t('control.broadcast.20')}</span><b>{f.title || t('control.broadcast.21')}</b><p>{f.body || t('control.broadcast.22')}</p></div></div>
  </div>;
}

// ---------------------------------------------------------------- insights
// ---------------------------------------------------------------- lesson stats (K5)
function LessonStats({onAuthLost}) {
  const {d, err, load} = useLoad('control/lessons', onAuthLost);
  if (err) return <ErrorState message={err} onRetry={load}/>;
  if (!d) return <LoadingState/>;
  const any = d.lessons.some(l => l.finished > 0);
  return <div className="x-card"><h3>{t('control.lessons.1')}</h3><p className="cc-muted">{t('control.lessons.2')}</p>
    {any ? <><p>{t('control.lessons.10', {v0: d.totals.lessonLearners, v1: d.totals.activeLearners})}</p>
      <table className="cc-table"><thead><tr><th scope="col">{t('control.lessons.3')}</th><th scope="col">{t('control.lessons.4')}</th><th scope="col">{t('control.lessons.5')}</th><th scope="col">{t('control.lessons.6')}</th><th scope="col">{t('control.lessons.7')}</th></tr></thead>
        <tbody>{d.lessons.map(l => <tr key={l.id}><td>{l.level} · {l.index} · {l.title}</td><td>{l.reached}</td><td>{l.finished}</td><td>{l.dropOffPct == null ? '—' : l.dropOff + ' (' + l.dropOffPct + '%)'}</td><td>{l.last7}</td></tr>)}</tbody></table>
      {d.truncated && <Notice kind="error">{t('control.lessons.9')}</Notice>}</> : <p>{t('control.lessons.8')}</p>}
  </div>;
}
// ---------------------------------------------------------------- lesson editor (STATUS 4.9)
const BLANK_LESSON = {id: 'custom-', unit: 'foundation', title: '', goal: '', words: '', form: '', examples: '', speak: '', kind: 'situation', pid: ''};
const toForm = l => ({id: l.id, unit: l.unit, title: l.title, goal: l.goal, words: l.words.map(w => `${w.en} | ${w.ar} | ${w.ex}`).join('\n'), form: l.pattern.form, examples: l.pattern.examples.join('\n'), speak: l.speak, kind: l.practice.kind, pid: l.practice.id});
function LessonEditor({can, onAuthLost}) {
  const {d, err, load} = useLoad('control/course-lessons', onAuthLost), act = useAction(onAuthLost), [f, setF] = useState(BLANK_LESSON), [formErr, setFormErr] = useState('');
  if (err) return <ErrorState message={err} onRetry={load}/>;
  if (!d) return <LoadingState/>;
  const set = patch => setF({...f, ...patch});
  const save = async () => {
    const lines = f.words.split('\n').map(x => x.trim()).filter(Boolean), words = [];
    for (const [i, line] of lines.entries()) { const p = line.split('|').map(x => x.trim()); if (p.length < 3 || !p[0] || !p[1] || !p[2]) { setFormErr(t('control.lessoneditor.24', {v0: i + 1})); return; } words.push({en: p[0], ar: p[1], ex: p.slice(2).join(' | ')}); }
    setFormErr('');
    const examples = f.examples.split('\n').map(x => x.trim()).filter(Boolean);
    const practice = {kind: f.kind, id: f.pid.trim()};
    const lesson = {id: f.id.trim(), unit: f.unit, title: f.title, goal: f.goal, words, pattern: {form: f.form, examples}, speak: f.speak, practice};
    if (await act.run(() => adminApi('control/course-lessons/' + encodeURIComponent(lesson.id), {method: 'PUT', body: {lesson}, reasonHint: t('control.lessoneditor.25', {v0: lesson.id})}), t('control.lessoneditor.19'))) load();
  };
  const publish = async l => { if (await act.run(() => adminApi('control/course-lessons/' + encodeURIComponent(l.id) + '/publish', {method: 'POST', body: {}, reasonHint: t('control.lessoneditor.26', {v0: l.id})}), t('control.lessoneditor.20'))) load(); };
  const unpublish = async l => { if (await act.run(() => adminApi('control/course-lessons/' + encodeURIComponent(l.id) + '/unpublish', {method: 'POST', body: {}, reasonHint: t('control.lessoneditor.27', {v0: l.id})}), t('control.lessoneditor.21'))) load(); };
  const del = async l => { if (await act.run(() => adminApi('control/course-lessons/' + encodeURIComponent(l.id), {method: 'DELETE', body: {}, reasonHint: t('control.lessoneditor.28', {v0: l.id})}), t('control.lessoneditor.22'))) load(); };
  const field = (key, label, props = {}) => <label className="cc-field"><span>{label}</span><input value={f[key]} onChange={e => set({[key]: e.target.value})} disabled={!can} {...props}/></label>;
  return <div className="x-card"><Msg act={act}/><h3>{t('control.lessoneditor.1')}</h3><p className="cc-muted">{t('control.lessoneditor.2')}</p>
    <div className="cc-split">
      <div><h4>{t('control.lessoneditor.3', {v0: d.lessons.length})}</h4>
        {d.lessons.length ? <ul className="cc-list">{d.lessons.map(l => <li key={l.id}><div><b>{l.title}</b><small>{l.id} · {l.unit} · {l.status === 'published' ? t('control.lessoneditor.6') : t('control.lessoneditor.5')}{' · '}{fmtDate(l.updatedAt)}</small></div>{can && <div className="cc-actions"><button type="button" className="ad-btn ghost" onClick={() => { setF(toForm(l)); setFormErr(''); }}>{t('control.lessoneditor.7')}</button><button type="button" className="ad-btn ghost" disabled={act.busy} onClick={() => (l.status === 'published' ? unpublish(l) : publish(l))}>{l.status === 'published' ? t('control.lessoneditor.9') : t('control.lessoneditor.8')}</button>{l.status !== 'published' && <button type="button" className="ad-icon" aria-label={t('control.lessoneditor.23', {v0: l.title})} onClick={() => del(l)}><Trash2 size={14}/></button>}</div>}</li>)}</ul> : <p className="cc-muted">{t('control.lessoneditor.4')}</p>}
      </div>
      <div className="cc-editor"><div className="cc-bar"><h4>{t('control.lessoneditor.10')}</h4>{can && <div className="cc-actions"><button type="button" className="ad-btn ghost" onClick={() => { setF(BLANK_LESSON); setFormErr(''); }}><Plus size={14}/>{' '}{t('control.lessoneditor.17')}</button><button type="button" className="ad-btn" disabled={act.busy} onClick={save}><Save size={14}/>{' '}{t('control.lessoneditor.18')}</button></div>}</div>
        <div className="cc-grid2">
          {field('id', t('control.lessoneditor.11'), {maxLength: 40})}
          <label className="cc-field"><span>{t('control.lessoneditor.12')}</span><select value={f.unit} onChange={e => set({unit: e.target.value})} disabled={!can}>{d.units.map(u => <option key={u.id} value={u.id}>{u.level} · {u.title}</option>)}</select></label>
          {field('title', t('control.lessoneditor.13'), {maxLength: 80})}
          {field('goal', t('control.lessoneditor.14'), {maxLength: 160})}
        </div>
        <label className="cc-field"><span>{t('control.lessoneditor.15')}</span><textarea className="cc-code" rows={7} value={f.words} onChange={e => set({words: e.target.value})} disabled={!can}/></label>
        {field('form', t('control.lessoneditor.16'), {maxLength: 120})}
        <label className="cc-field"><span>{t('control.lessoneditor.29')}</span><textarea className="cc-code" rows={3} value={f.examples} onChange={e => set({examples: e.target.value})} disabled={!can}/></label>
        {field('speak', t('control.lessoneditor.30'), {maxLength: 140})}
        <div className="cc-grid2"><label className="cc-field"><span>{t('control.lessoneditor.31')}</span><select value={f.kind} onChange={e => set({kind: e.target.value})} disabled={!can}>{['situation', 'reader', 'scenario'].map(k => <option key={k}>{k}</option>)}</select></label>{field('pid', t('control.lessoneditor.32'), {maxLength: 40})}</div>
        {formErr && <Notice kind="error">{formErr}</Notice>}
      </div>
    </div>
  </div>;
}
// ---------------------------------------------------------------- scene funnel (upgrade 10)
function Funnel({onAuthLost}) {
  const {d, err, load} = useLoad('control/funnel', onAuthLost), [open, setOpen] = useState(null), [one, setOne] = useState(null);
  useEffect(() => { setOne(null); if (!open) return; let live = true; adminApi('control/funnel/' + encodeURIComponent(open)).then(r => { if (live) setOne(r); }).catch(() => { if (live) setOne({error: true}); }); return () => { live = false; }; }, [open]);
  if (err) return <ErrorState message={err} onRetry={load}/>;
  if (!d) return <LoadingState/>;
  return <div className="x-card"><h3>{t('control.funnel.1')}</h3><p className="cc-muted">{t('control.funnel.2')}</p>
    {d.scenes.length ? <table className="cc-table"><thead><tr><th scope="col">{t('control.funnel.3')}</th><th scope="col">{t('control.funnel.4')}</th><th scope="col">{t('control.funnel.5')}</th><th scope="col">{t('control.funnel.6')}</th><th scope="col"><span className="cc-file">{t('control.funnel.7')}</span></th></tr></thead><tbody>{d.scenes.map(s => <tr key={s.situationId}><td>{s.situationId}</td><td>{s.starts}</td><td>{s.finished}</td><td>{s.finishedPct == null ? '—' : s.finishedPct + '%'}</td><td><button type="button" className="ad-btn ghost" aria-expanded={open === s.situationId} aria-controls="funnel-detail" onClick={() => setOpen(open === s.situationId ? null : s.situationId)}>{open === s.situationId ? t('control.funnel.8') : t('control.funnel.9')}</button></td></tr>)}</tbody></table> : <p>{t('control.funnel.10')}</p>}
    {open && (!one ? <LoadingState/> : one.error ? <Notice kind="error">{t('control.funnel.11')}</Notice> : <div className="cc-funnel" id="funnel-detail"><h4>{open}: {one.starts}{' '}{t('control.funnel.12')}{' '}{one.droppedPct == null ? '' : t('control.funnel.13', {v0: one.droppedPct})}</h4>
      <ul className="cc-list">{one.steps.map(x => <li key={x.node}><div><b>{x.node}</b><small>{x.reachedPct ?? '—'}{' '}{t('control.funnel.14')}{x.visits})</small></div><div className="cc-bar-mini" aria-hidden="true"><i style={{width: (x.reachedPct || 0) + '%'}}/></div></li>)}
        {Object.entries(one.ends).map(([k, v]) => <li key={k}><div><b>{t('control.funnel.15')}{' '}{k}</b><small>{v}</small></div></li>)}</ul></div>)}
  </div>;
}

// ---------------------------------------------------------------- retention cohorts (upgrade 30)
function Cohorts({onAuthLost}) {
  const {d, err, load} = useLoad('control/cohorts', onAuthLost);
  if (err) return <ErrorState message={err} onRetry={load}/>;
  if (!d) return <LoadingState/>;
  const cell = v => v == null ? '—' : v + '%';
  return <div className="x-card"><h3>{t('control.cohorts.1')}</h3><p className="cc-muted">{t('control.cohorts.2')}</p>
    <table className="cc-table"><thead><tr><th scope="col">{t('control.cohorts.3')}</th><th scope="col">{t('control.cohorts.4')}</th><th scope="col">{t('control.cohorts.5')}</th><th scope="col">{t('control.cohorts.6')}</th><th scope="col">{t('control.cohorts.7')}</th><th scope="col">{t('control.cohorts.8')}</th></tr></thead><tbody>{d.cohorts.map(c => <tr key={c.weekStarting}><td>{c.weekStarting}</td><td>{c.signups}</td>{c.active.map((v, i) => <td key={i}>{cell(v)}</td>)}</tr>)}</tbody></table>
  </div>;
}

// ---------------------------------------------------------------- challenge calendar (upgrade 17)
function Calendar({onAuthLost}) {
  const {d, err, load} = useLoad('control/challenges/calendar', onAuthLost);
  if (err) return <ErrorState message={err} onRetry={load}/>;
  if (!d) return <LoadingState/>;
  return <div className="x-card"><h3>{t('control.calendar.1')}</h3><p className="cc-muted">{t('control.calendar.2')}</p>
    <table className="cc-table"><thead><tr><th scope="col">{t('control.calendar.3')}</th><th scope="col">{t('control.calendar.4')}</th><th scope="col">{t('control.calendar.5')}</th><th scope="col">{t('control.calendar.6')}</th></tr></thead><tbody>{d.days.map(x => <tr key={x.day}><td>{x.day}</td><td>{x.challenge?.kind || '—'}</td><td>{x.challenge ? <><b>{x.challenge.title}</b><br/><small>{x.challenge.desc}</small></> : t('control.calendar.7')}</td><td>{x.challenge ? x.challenge.rewardXp + ' XP' : ''}</td></tr>)}</tbody></table>
  </div>;
}


// ---------------------------------------------------------------- A/B experiments (C19)
const STATUS_TONE = {draft: 'neutral', running: 'success', stopped: 'neutral'};
const show = v => typeof v === 'boolean' ? (v ? 'on' : 'off') : String(v);
function Experiments({can, onAuthLost}) {
  const ex = useLoad('control/experiments', onAuthLost), ctl = useLoad('control', onAuthLost), act = useAction(onAuthLost);
  const [f, setF] = useState({name: '', engine: 'voice', param: 'ttsRate', value: null, split: 50, note: ''}), [res, setRes] = useState(null);
  if (ex.err) return <ErrorState message={ex.err} onRetry={ex.load}/>;
  if (ctl.err) return <ErrorState message={ctl.err} onRetry={ctl.load}/>;
  if (!ex.d || !ctl.d) return <LoadingState/>;
  const eng = ctl.d.catalog.find(e => e.id === f.engine), p = eng?.params.find(x => x.key === f.param);
  const current = ctl.d.config.engines[f.engine]?.[f.param];
  const value = f.value ?? current;
  const create = async e => { e.preventDefault(); if (await act.run(() => adminApi('control/experiments', {method: 'POST', body: {...f, value}, reasonHint: t('control.experiments.1')}), t('control.experiments.2'))) { setF({...f, name: '', note: '', value: null}); ex.load(); } };
  const doit = async (path, method, hint, ok) => { if (await act.run(() => adminApi(path, {method, body: {}, reasonHint: hint}), ok)) { ex.load(); setRes(null); } };
  const showResults = async id => { const r = await act.run(() => adminApi(`control/experiments/${encodeURIComponent(id)}/results`), t('control.experiments.3')); if (r) setRes(r); };
  return <div className="cc-split">
    <div className="x-card"><h3>{t('control.experiments.4')}</h3>
      <p className="cc-muted">{t('control.experiments.5')}</p>
      <Msg act={act}/>
      {ex.d.items.length === 0 ? <p className="cc-muted">{t('control.experiments.6')}</p> : <ul className="cc-list">{ex.d.items.map(x => <li key={x.id}><div><b>{x.name}</b> <Badge tone={STATUS_TONE[x.status]}>{x.status}</Badge><small>{x.engine}.{x.param}: {show(x.control)} → {show(x.value)} · {x.split}{t('control.experiments.7')}{x.startedAt ? ` · started ${fmtDate(x.startedAt)}` : ''}{x.stoppedAt ? ` · stopped ${fmtDate(x.stoppedAt)}` : ''}</small></div>
        <span className="ad-row">
          {x.startedAt && <button className="ad-btn ghost" disabled={act.busy} aria-label={t('control.experiments.8', {v0: x.name})} onClick={() => showResults(x.id)}>{t('control.experiments.9')}</button>}
          {can && x.status === 'draft' && <button className="ad-btn" disabled={act.busy} aria-label={`Start ${x.name}`} onClick={() => doit(`control/experiments/${encodeURIComponent(x.id)}/start`, 'POST', t('control.experiments.31', {v0: x.name}), t('control.experiments.32'))}>{t('control.experiments.10')}</button>}
          {can && x.status === 'running' && <button className="ad-btn" disabled={act.busy} aria-label={`Stop ${x.name}`} onClick={() => doit(`control/experiments/${encodeURIComponent(x.id)}/stop`, 'POST', t('control.experiments.33', {v0: x.name}), t('control.experiments.34'))}>{t('control.experiments.11')}</button>}
          {can && x.status !== 'running' && <button className="ad-btn ghost" disabled={act.busy} aria-label={t('control.experiments.12', {v0: x.name})} onClick={() => confirm(t('control.experiments.35', {v0: x.name})) && doit(`control/experiments/${encodeURIComponent(x.id)}`, 'DELETE', t('control.experiments.36', {v0: x.name}), 'Deleted.')}><Trash2 size={14}/></button>}
        </span></li>)}</ul>}
      <p role="status">{res ? res.summary : ''}</p>
      {res && <div className="x-card"><h4>{t('control.experiments.13')}{' '}{res.experiment.name}</h4>{res.warning && <Notice kind="error">{res.warning}</Notice>}
        <table className="cc-table"><thead><tr><th scope="col">{t('control.experiments.14')}</th><th scope="col">{t('control.experiments.15')}</th><th scope="col">{t('control.experiments.16')}</th><th scope="col">{t('control.experiments.17')}</th><th scope="col">{t('control.experiments.18')}</th></tr></thead>
          <tbody>{['A', 'B'].map(g => <tr key={g}><td>{g === 'A' ? t('control.experiments.19') : t('control.experiments.20')}</td><td>{res[g].n}</td><td>{res[g].eligible}</td><td>{res[g].returnRate == null ? '—' : res[g].returnRate + '%'}</td><td>{res[g].avgXp ?? '—'}</td></tr>)}</tbody></table>
        <p className="cc-muted">{t('control.experiments.21')}</p></div>}
    </div>
    {can && <form className="x-card cc-form" onSubmit={create}><h3><FlaskConical size={18}/>{' '}{t('control.experiments.22')}</h3>
      <label className="cc-field wide"><span>{t('control.experiments.23')}</span><input required minLength={3} maxLength={80} value={f.name} onChange={e => setF({...f, name: e.target.value})}/></label>
      <div className="cc-grid2"><label className="cc-field"><span>{t('control.experiments.24')}</span><select value={f.engine} onChange={e => setF({...f, engine: e.target.value, param: ex.d.testable[e.target.value][0], value: null})}>{Object.keys(ex.d.testable).map(k => <option key={k}>{k}</option>)}</select></label>
        <label className="cc-field"><span>{t('control.experiments.25')}</span><select value={f.param} onChange={e => setF({...f, param: e.target.value, value: null})}>{ex.d.testable[f.engine].map(k => <option key={k}>{k}</option>)}</select></label></div>
      <p className="cc-muted">{t('control.experiments.26')}{' '}<b>{show(current)}</b>{t('control.experiments.27')}</p>
      {p && <Field p={p} value={value} onChange={v => setF({...f, value: v})}/>}
      <label className="cc-field"><span>{t('control.experiments.28')}{' '}<b>{f.split}%</b></span><input type="range" min={10} max={90} step={5} value={f.split} onChange={e => setF({...f, split: Number(e.target.value)})}/></label>
      <label className="cc-field wide"><span>{t('control.experiments.29')}</span><input maxLength={250} value={f.note} onChange={e => setF({...f, note: e.target.value})}/></label>
      <button className="ad-btn" disabled={act.busy || f.name.trim().length < 3}><Plus size={15}/>{' '}{t('control.experiments.30')}</button>
    </form>}
  </div>;
}

// ---------------------------------------------------------------- achievements (D16)
function AchievementsAdmin({can, onAuthLost}) {
  const {d, err, load} = useLoad('control', onAuthLost), act = useAction(onAuthLost);
  const [rows, setRows] = useState(null);
  useEffect(() => {
    if (!d) return;
    const saved = d.config.engines.gamification.achievementEdits || {};
    setRows(Object.fromEntries(d.achievements.map(a => [a.id, {title: saved[a.id]?.title ?? a.title, target: saved[a.id]?.target ?? a.target}])));
  }, [d]);
  if (err) return <ErrorState message={err} onRetry={load}/>;
  if (!d || !rows) return <LoadingState/>;
  const hidden = new Set(d.config.engines.gamification.hiddenAchievements || []);
  const edits = Object.fromEntries(d.achievements.flatMap(a => { const r = rows[a.id], e = {}; if (r.title.trim() && r.title.trim() !== a.title) e.title = r.title.trim(); if (!a.fixed && Number(r.target) !== a.target) e.target = Number(r.target); return Object.keys(e).length ? [[a.id, e]] : []; }));
  const saved = d.config.engines.gamification.achievementEdits || {};
  const changed = JSON.stringify(edits) !== JSON.stringify(saved);
  const bad = d.achievements.some(a => !a.fixed && (!Number.isInteger(Number(rows[a.id].target)) || Number(rows[a.id].target) < a.min || Number(rows[a.id].target) > a.max)) || d.achievements.some(a => { const t = rows[a.id].title.trim(); return t.length < 2 || t.length > 40; });
  const set = (id, patch) => setRows(r => ({...r, [id]: {...r[id], ...patch}}));
  const save = async () => { if (await act.run(() => adminApi('control/engines', {method: 'PUT', body: {engines: {gamification: {achievementEdits: edits}}}, reasonHint: t('control.achievementsadmin.1')}), t('control.achievementsadmin.2'))) load(); };
  return <div className="x-card"><h3><Award size={18}/>{' '}{t('control.achievementsadmin.3')}</h3>
    <p className="cc-muted">{t('control.achievementsadmin.4')}</p>
    <Msg act={act}/>
    <table className="cc-table"><thead><tr><th scope="col">{t('control.achievementsadmin.5')}</th><th scope="col">{t('control.achievementsadmin.6')}</th><th scope="col">{t('control.achievementsadmin.7')}</th><th scope="col">{t('control.achievementsadmin.8')}</th><th scope="col"><span className="s3-sr">{t('control.achievementsadmin.9')}</span></th></tr></thead>
      <tbody>{d.achievements.map(a => { const r = rows[a.id], n = Number(r.target), shown = a.desc.replace('{n}', Number.isFinite(n) ? n.toLocaleString('en-US') : '?'); return <tr key={a.id}>
        <th scope="row"><code>{a.id}</code>{hidden.has(a.id) && <small>{' '}{t('control.achievementsadmin.10')}</small>}</th>
        <td><input aria-label={t('control.achievementsadmin.11', {v0: a.id})} value={r.title} maxLength={40} disabled={!can} onChange={e => set(a.id, {title: e.target.value})}/></td>
        <td>{a.fixed ? <span className="cc-muted">{t('control.achievementsadmin.12')}{a.target})</span> : <input aria-label={t('control.achievementsadmin.13', {v0: a.id})} type="number" min={a.min} max={a.max} step={1} value={r.target} disabled={!can} onChange={e => set(a.id, {target: e.target.value})}/>}</td>
        <td>{shown}{!a.fixed && <small className="cc-muted"> ({a.min}{' '}{t('control.achievementsadmin.14')}{' '}{a.max.toLocaleString('en-US')})</small>}</td>
        <td>{can && <button type="button" className="ad-btn ghost" aria-label={`Reset ${a.id}`} disabled={r.title === a.title && Number(r.target) === a.target} onClick={() => set(a.id, {title: a.title, target: a.target})}><RotateCcw size={13}/></button>}</td></tr>; })}</tbody></table>
    {can && <div className="ad-row"><button type="button" className="ad-btn" disabled={act.busy || !changed || bad} onClick={save}><Save size={14}/>{' '}{t('control.achievementsadmin.15')}</button>{bad && <span className="cc-muted" role="alert">{t('control.achievementsadmin.16')}</span>}</div>}
  </div>;
}

// ---------------------------------------------------------------- go-live (K6)
const yesNo = v => <Badge tone={v ? 'good' : 'warn'}>{v ? 'Yes' : 'No'}</Badge>;
function GoLive({can, onAuthLost}) {
  const {d, err, load} = useLoad('control/golive', onAuthLost), act = useAction(onAuthLost);
  if (err) return <ErrorState message={err} onRetry={load}/>;
  if (!d) return <LoadingState/>;
  const test = x => act.run(async () => { const r = await adminApi(`control/golive/${x.id}/test`, {method: 'POST', body: {}, reasonHint: t('control.golive.1')}); if (!r.ok) throw new Error(`${x.name}: ${r.detail}`); return r; }, r => `${x.name}: ${r.detail}`);
  const ai = d.ai, spent = (ai?.spentUsd || 0).toFixed(2);
  return <>
    <Msg act={act}/>
    {ai && <div className="x-card"><h3>{t('control.golive.11')}</h3><p>{ai.limitUsd ? t('control.golive.12', {v0: ai.model, v1: spent, v2: String(ai.limitUsd)}) : t('control.golive.13', {v0: ai.model, v1: spent})}</p>{ai.reached && <p role="status"><b>{ai.reason === 'limit' ? t('control.golive.14') : t('control.golive.15')}</b></p>}</div>}
    <div className="x-card"><h3>{t('control.golive.2')}</h3><p className="cc-muted">{t('control.golive.3')}</p>
      <div className="cc-scroll"><table className="cc-table"><thead><tr><th>{t('control.golive.4')}</th><th>{t('control.golive.5')}</th><th>{t('control.golive.6')}</th><th>{t('control.golive.7')}</th><th>{t('control.golive.8')}</th></tr></thead>
        <tbody>{d.items.map(x => <tr key={x.id}><td><b>{x.name}</b><br/><small>{x.what}</small></td><td>{x.keys === null ? t('control.golive.9') : yesNo(x.keys)}</td><td>{yesNo(x.on)}</td>
          <td>{x.test && x.built ? <button type="button" className="ad-btn ghost" disabled={!can || act.busy} onClick={() => test(x)}>{t('control.golive.10')}</button> : '—'}</td><td><small>{x.lastStep}</small></td></tr>)}</tbody></table></div></div>
  </>;
}

function Insights({onAuthLost}) {
  const {d, err, load} = useLoad('control/insights', onAuthLost);
  if (err) return <ErrorState message={err} onRetry={load}/>;
  if (!d) return <LoadingState/>;
  const max = Math.max(1, ...d.byDay.map(x => x.activities));
  return <>
    <div className="ad-metrics cc-metrics">{[['Learners', d.totals.users], [t('control.insights.1'), d.totals.active7], ['Suspended', d.totals.suspended], [t('control.insights.2'), d.voice.attempts], [t('control.insights.3'), d.voice.avgScore ?? '—'], [t('control.insights.4'), d.totals.messages]].map(([k, v]) => <div key={k} className="ad-metric"><small>{k}</small><strong>{v}</strong></div>)}</div>
    <div className="x-card"><h3>{t('control.insights.5')}</h3>{d.byDay.length ? <div className="cc-chart" role="img" aria-label={t('control.insights.6')}>{d.byDay.map(x => <div key={x.day} className="col" title={t('control.insights.7', {v0: x.day, v1: x.activities, v2: x.learners})}><div className="stack" style={{height: (x.activities / max * 100) + '%'}}><i className="sit" style={{flex: x.situations}}/><i className="voice" style={{flex: x.voice}}/><i className="ch" style={{flex: x.challenges}}/><i className="other" style={{flex: Math.max(0, x.activities - x.situations - x.voice - x.challenges)}}/></div><small>{x.day.slice(5)}</small></div>)}</div> : <p className="cc-muted">{t('control.insights.8')}</p>}
      <div className="cc-legend"><span><i className="sit"/>{' '}{t('control.insights.9')}</span><span><i className="voice"/>{' '}{t('control.insights.10')}</span><span><i className="ch"/>{' '}{t('control.insights.11')}</span><span><i className="other"/>{' '}{t('control.insights.12')}</span></div></div>
    <div className="x-card"><h3>{t('control.insights.13')}</h3>{d.topSituations.length ? <table className="cc-table"><thead><tr><th>{t('control.insights.14')}</th><th>{t('control.insights.15')}</th><th>{t('control.insights.16')}</th></tr></thead><tbody>{d.topSituations.map(s => <tr key={s.id}><td>{s.id}</td><td>{s.plays}</td><td>{s.avgScore ?? '—'}</td></tr>)}</tbody></table> : <p className="cc-muted">{t('control.insights.17')}</p>}</div>
  </>;
}

// ---------------------------------------------------------------- history
function HistoryView({can, onAuthLost}) {
  const {d, err, load} = useLoad('control', onAuthLost), act = useAction(onAuthLost);
  if (err) return <ErrorState message={err} onRetry={load}/>;
  if (!d) return <LoadingState/>;
  const restore = async v => { if (await act.run(() => adminApi('control/rollback', {method: 'POST', body: {version: v}, reasonHint: t('control.historyview.1', {v0: v})}), r => t('control.historyview.2', {v0: r.config.version}))) load(); };
  return <>
    <Msg act={act}/>
    <div className="x-card"><h3>{t('control.historyview.3')}</h3>{d.history.length ? <ol className="cc-history">{d.history.map(h => <li key={h.version}><div><b>{t('control.historyview.4')}{' '}{h.version}</b><small>{fmtDate(h.at)}{h.by ? ` · ${h.by}` : ''}</small><ul>{h.changes.slice(0, 8).map((c, i) => <li key={i}><code>{c.engine}.{c.key}</code>: {JSON.stringify(c.from)} → <b>{JSON.stringify(c.to)}</b></li>)}{h.changes.length > 8 && <li>{t('control.historyview.5')}{' '}{h.changes.length - 8}{' '}{t('control.historyview.6')}</li>}</ul></div>{can && h.version !== d.config.version && <button type="button" className="ad-btn ghost" onClick={() => restore(h.version)}><RotateCcw size={14}/>{' '}{t('control.historyview.7')}</button>}</li>)}</ol> : <p className="cc-muted">{t('control.historyview.8')}</p>}</div>
  </>;
}
