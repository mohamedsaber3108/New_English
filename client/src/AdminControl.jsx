// Stage 3 Control Center (admin): every learning engine switched and tuned live, automation rules with dry runs,
// situation content (built-in visibility and custom branching scenes), learner broadcasts, engine insights and a
// versioned change history with one-click rollback. English UI. Every change sends a written reason (audited).
import React, {useCallback, useEffect, useMemo, useState} from 'react';
import {Activity, AudioLines, Award, Bot, CalendarDays, Copy, Download, Upload, Eye, EyeOff, FlaskConical, History, Info, Megaphone, MessagesSquare, Play, Plus, RefreshCw, RotateCcw, Save, SlidersHorizontal, Sparkles, Target, Trash2, Workflow, Zap} from 'lucide-react';
import {adminApi, useAction, Notice, Badge, fmtDate} from './Admin.jsx';
import {ErrorState, LoadingState} from './AdminStates.jsx';
import './adminControl.css';
import {fillPreview} from './fillPreview.js';
import {cleanAudience, describeAudience, AUDIENCE_FIELDS, AUDIENCE_OP_LABEL, AUDIENCE_MAX_RULES} from '../../server/stage3/audience.js';
import SceneEditor from './SceneEditor.jsx';
import {blankScene} from './sceneEditorModel.js';

export const ControlIcon = SlidersHorizontal;
const ENGINE_ICON = {voice: AudioLines, situations: MessagesSquare, gamification: Award, challenges: Target, motion: Sparkles, announcements: Info, automation: Workflow};
const SECTIONS = [['engines', 'Engines', SlidersHorizontal], ['automation', 'Automation', Bot], ['situations', 'Situations', MessagesSquare], ['broadcast', 'Broadcast', Megaphone], ['insights', 'Insights', Activity], ['calendar', 'Calendar', CalendarDays], ['experiments', 'Experiments', FlaskConical], ['achievements', 'Achievements', Award], ['history', 'History', History]];

export function ControlScreen({perms, onAuthLost}) {
  const [section, setSection] = useState('engines');
  const canEngines = perms.includes('engines.write'), canContent = perms.includes('content.write');
  return <div className="cc" lang="en" dir="ltr">
    <header className="cc-head"><div><span className="cc-kicker">Stage 3 · Control Center</span><h2>Every engine, one place.</h2><p>Changes apply to learners within seconds, no deploy needed. Each change asks for a reason and lands in the audit log.</p></div></header>
    <nav className="cc-tabs" role="tablist" aria-label="Control Center sections">{SECTIONS.map(([id, label, I]) => <button key={id} role="tab" aria-selected={section === id} className={section === id ? 'on' : ''} onClick={() => setSection(id)}><I size={15} aria-hidden="true"/>{label}</button>)}</nav>
    {!canEngines && <Notice kind="info">Your role can view the Control Center. Changing engines needs the engines.write permission (Owner or Administrator).</Notice>}
    <div className="cc-body" key={section}>
      {section === 'engines' ? <Engines can={canEngines} onAuthLost={onAuthLost}/>
        : section === 'automation' ? <Automation can={canEngines} onAuthLost={onAuthLost}/>
        : section === 'situations' ? <SituationsAdmin can={canContent} canEngines={canEngines} onAuthLost={onAuthLost}/>
        : section === 'broadcast' ? <Broadcast can={canEngines} onAuthLost={onAuthLost}/>
        : section === 'insights' ? <><Insights onAuthLost={onAuthLost}/><Cohorts onAuthLost={onAuthLost}/><Funnel onAuthLost={onAuthLost}/></>
        : section === 'calendar' ? <Calendar onAuthLost={onAuthLost}/>
        : section === 'experiments' ? <Experiments can={canEngines} onAuthLost={onAuthLost}/>
        : section === 'achievements' ? <AchievementsAdmin can={canEngines} onAuthLost={onAuthLost}/>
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
  if (p.type === 'list') return <label className="cc-field wide" htmlFor={id}><span>{p.label}</span><input id={id} value={value.join(', ')} onChange={e => onChange(e.target.value.split(',').map(x => x.trim()).filter(Boolean))} disabled={disabled}/><small>Comma-separated ids</small></label>;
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
  const schedule = async () => { if (await act.run(() => adminApi('control/schedule', {method: 'POST', body: {engines: changes, at: new Date(when).toISOString()}, reasonHint: 'Why are you scheduling these changes?'}), r => `Scheduled for ${fmtDate(r.item.at)}.`)) { setDraft(JSON.parse(JSON.stringify(d.config.engines))); setWhen(''); loadSched(); } };
  const unschedule = async id => { if (await act.run(() => adminApi('control/schedule/' + encodeURIComponent(id), {method: 'DELETE', body: {}, reasonHint: 'Why are you cancelling this scheduled change?'}), 'Cancelled.')) loadSched(); };
  const save = async () => { if (await act.run(() => adminApi('control/engines', {method: 'PUT', body: {engines: changes}, reasonHint: 'Why are you changing these engines? (recorded in the audit log)'}), r => `Saved as version ${r.config.version}. Learners get it within seconds.`)) load(); };
  return <>
    <div className="cc-bar"><span>Version <b>{d.config.version}</b>{d.config.updatedAt && <> · last change {fmtDate(d.config.updatedAt)}{d.config.updatedBy ? ` by ${d.config.updatedBy}` : ''}</>}</span>
      <div className="cc-actions"><button type="button" className="ad-btn ghost" onClick={load}><RefreshCw size={15}/> Reload</button>{can && <><button type="button" className="ad-btn ghost" disabled={!count} onClick={() => setDraft(JSON.parse(JSON.stringify(d.config.engines)))}><RotateCcw size={15}/> Discard</button><button type="button" className="ad-btn" disabled={!count || act.busy} onClick={save}><Save size={15}/> Save {count ? `${count} change${count > 1 ? 's' : ''}` : ''}</button><label className="cc-field cc-when"><span>Or apply at</span><input type="datetime-local" value={when} min={new Date(Date.now() + 120000 - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16)} onChange={e => setWhen(e.target.value)} disabled={!count}/></label><button type="button" className="ad-btn ghost" disabled={act.busy || !count || !when} onClick={schedule}>Schedule</button></>}</div></div>
    <Msg act={act}/>
    {sched?.error && <Notice kind="error">Scheduled changes could not be loaded: {sched.error}</Notice>}
    {Array.isArray(sched) && sched.length > 0 && <div className="x-card"><h3>Scheduled changes</h3><ul className="cc-list">{sched.map(x => <li key={x.id}><div><b>{fmtDate(x.at)}</b><small>{Object.entries(x.engines).map(([e, v]) => `${e}: ${Object.entries(v).map(([k, val]) => `${k} = ${JSON.stringify(val)}`).join(', ')}`).join(' · ')}{x.by ? ` · by ${x.by}` : ''}{x.reason ? ` · ${x.reason}` : ''}</small></div>{can && <button type="button" className="ad-btn ghost" onClick={() => unschedule(x.id)}>Cancel</button>}</li>)}</ul></div>}
    <div className="cc-engines">{d.catalog.map(e => { const I = ENGINE_ICON[e.id] || Zap, vals = draft[e.id], on = vals.enabled ?? (e.id === 'motion' ? vals.level !== 'off' : true); return <section key={e.id} className={'cc-engine c-' + e.color + (on ? '' : ' off') + (changes[e.id] ? ' dirty' : '')}>
      <header><span className="cc-eicon"><I size={20}/></span><div><h3>{e.name}</h3><p>{e.description}</p></div>{'enabled' in vals && <Badge tone={on ? 'good' : 'warn'}>{on ? 'On' : 'Off'}</Badge>}</header>
      <div className="cc-params">{e.params.map(p => <Field key={p.key} p={p} value={vals[p.key]} disabled={!can} onChange={v => set(e.id, p.key, v)}/>)}</div>
      {!e.public && <small className="cc-private">Server-side only: learners never receive these values.</small>}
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
  const save = async () => { if (await act.run(() => adminApi('control/automation/rules', {method: 'PUT', body: {rules}, reasonHint: 'Why are you changing the automation rules?'}), 'Rules saved. The next scheduled run uses them.')) load(); };
  const start = async dryRun => { const r = await act.run(() => adminApi('control/automation/run', {method: 'POST', body: {dryRun}, reasonHint: dryRun ? 'Why are you running a dry run?' : 'Why are you running the rules now? Messages and bonuses will be sent.'}), r => dryRun ? `Dry run: ${r.matched} learner matches across ${r.rules} rules. Nothing was sent.` : `Run complete: ${r.acted} actions taken (${r.matched} matches).`); if (r) { setRun(r); load(); } };
  return <>
    <div className="cc-bar"><span>{rules.filter(r => r.enabled).length} of {rules.length} rules on · schedule in Engines › Automation engine</span>
      <div className="cc-actions">{can && <><button type="button" className="ad-btn ghost" onClick={() => { const r = blankRule(); setRules(rs => [...rs, r]); setOpenId(r.id); }}><Plus size={15}/> New rule</button><button type="button" className="ad-btn ghost" disabled={act.busy || dirty} onClick={() => start(true)} title={dirty ? 'Save first' : ''}><Eye size={15}/> Dry run</button><button type="button" className="ad-btn ghost" disabled={act.busy || dirty} onClick={() => start(false)}><Play size={15}/> Run now</button><button type="button" className="ad-btn" disabled={!dirty || act.busy} onClick={save}><Save size={15}/> Save rules</button></>}</div></div>
    <Msg act={act}/>
    {run && <div className="x-card cc-run"><h3>{run.trigger === 'dry-run' ? 'Dry run result' : 'Run result'} · {run.learners} learners checked</h3><table className="cc-table"><thead><tr><th>Rule</th><th>Action</th><th>Matched</th><th>Acted</th><th>Sample</th></tr></thead><tbody>{run.detail.rules.map(r => <tr key={r.id}><td>{r.name}</td><td>{r.action}</td><td>{r.matched}</td><td>{r.acted}</td><td>{r.sample.map(x => x.name).join(', ') || '—'}</td></tr>)}</tbody></table></div>}
    <div className="cc-rules">{rules.map((r, i) => <section key={r.id} className={'cc-rule ' + (r.enabled ? 'on' : '')}>
      <header onClick={() => setOpenId(openId === r.id ? null : r.id)} role="button" tabIndex={0} onKeyDown={e => e.key === 'Enter' && setOpenId(openId === r.id ? null : r.id)}>
        <label className="cc-switch" onClick={e => e.stopPropagation()}><input type="checkbox" checked={r.enabled} disabled={!can} onChange={e => upd(i, {enabled: e.target.checked})}/><span className="knob"/></label>
        <div><b>{r.name}</b><small>When {Object.values(r.conditions.reduce((g, c) => { (g[c.group || 0] ||= []).push(`${d.fields[c.field]?.label || c.field} ${d.ops[c.op]} ${c.value}`); return g; }, {})).map((x, n, all) => all.length > 1 ? `(${x.join(' and ')})` : x.join(' and ')).join(' OR ')} → {d.actions[r.action.type]?.label} · once per {r.cooldownDays} day{r.cooldownDays > 1 ? 's' : ''}</small></div>
      </header>
      {openId === r.id && <div className="cc-rule-edit">
        <div className="cc-grid2"><label className="cc-field"><span>Name</span><input value={r.name} disabled={!can} onChange={e => upd(i, {name: e.target.value})}/></label><label className="cc-field"><span>Id</span><input value={r.id} disabled={!can} onChange={e => upd(i, {id: e.target.value.toLowerCase()})}/></label><label className="cc-field"><span>Cooldown (days)</span><input type="number" min="1" max="3650" value={r.cooldownDays} disabled={!can} onChange={e => upd(i, {cooldownDays: Number(e.target.value)})}/></label></div>
        <h4>Conditions</h4><p className="cc-muted">Conditions in the same group must all match. The rule acts when any group matches (group A or B or C or D).</p>
        {r.conditions.map((c, k) => { const f = d.fields[c.field]; return <div key={k} className="cc-cond">
          <select value={c.field} disabled={!can} onChange={e => { const nf = d.fields[e.target.value]; upd(i, {conditions: r.conditions.map((x, j) => j === k ? {...x, field: e.target.value, op: nf.type === 'enum' ? 'eq' : 'gte', value: nf.type === 'enum' ? nf.options[0] : 1} : x)}); }}>{Object.entries(d.fields).map(([k2, v]) => <option key={k2} value={k2}>{v.label}</option>)}</select>
          <select value={c.op} disabled={!can} onChange={e => upd(i, {conditions: r.conditions.map((x, j) => j === k ? {...x, op: e.target.value} : x)})}>{Object.entries(d.ops).filter(([o]) => f?.type !== 'enum' || ['eq', 'neq'].includes(o)).map(([o, sym]) => <option key={o} value={o}>{sym}</option>)}</select>
          {f?.type === 'enum' ? <select value={c.value} disabled={!can} onChange={e => upd(i, {conditions: r.conditions.map((x, j) => j === k ? {...x, value: e.target.value} : x)})}>{f.options.map(o => <option key={o}>{o}</option>)}</select> : <input type="number" min="0" value={c.value} disabled={!can} onChange={e => upd(i, {conditions: r.conditions.map((x, j) => j === k ? {...x, value: Number(e.target.value)} : x)})}/>}
          <select aria-label={`Group for condition ${k + 1}`} value={c.group || 0} disabled={!can} onChange={e => upd(i, {conditions: r.conditions.map((x, j) => j === k ? {...x, group: Number(e.target.value)} : x)})}>{['A', 'B', 'C', 'D'].map((g, n) => <option key={g} value={n}>Group {g}</option>)}</select>
          {can && r.conditions.length > 1 && <button type="button" className="ad-icon" aria-label="Remove condition" onClick={() => upd(i, {conditions: r.conditions.filter((_, j) => j !== k)})}><Trash2 size={14}/></button>}
        </div>; })}
        {can && r.conditions.length < 8 && <button type="button" className="ad-btn ghost" onClick={() => upd(i, {conditions: [...r.conditions, {field: 'xp', op: 'gte', value: 100}]})}><Plus size={14}/> Add condition</button>}
        <h4>Action</h4>
        <div className="cc-grid2"><label className="cc-field"><span>Type</span><select value={r.action.type} disabled={!can} onChange={e => upd(i, {action: e.target.value === 'message' ? {type: 'message', tone: 'info', title: 'Hi {name}', body: 'Message'} : e.target.value === 'bonus_xp' ? {type: 'bonus_xp', amount: 25, title: 'Bonus XP'} : {type: 'admin_digest'}})}>{Object.entries(d.actions).map(([k2, v]) => <option key={k2} value={k2}>{v.label}</option>)}</select></label>
          {r.action.type === 'message' && <label className="cc-field"><span>Tone</span><select value={r.action.tone} disabled={!can} onChange={e => upd(i, {action: {...r.action, tone: e.target.value}})}>{['info', 'success', 'warning'].map(o => <option key={o}>{o}</option>)}</select></label>}
          {r.action.type === 'bonus_xp' && <label className="cc-field"><span>XP amount</span><input type="number" min="1" max="500" value={r.action.amount} disabled={!can} onChange={e => upd(i, {action: {...r.action, amount: Number(e.target.value)}})}/></label>}</div>
        {r.action.type !== 'admin_digest' && <label className="cc-field wide"><span>Title</span><input value={r.action.title} maxLength={100} disabled={!can} onChange={e => upd(i, {action: {...r.action, title: e.target.value}})}/></label>}
        {r.action.type === 'message' && <label className="cc-field wide"><span>Message ({'{name}'}, {'{streak}'}, {'{xp}'}, {'{weekXp}'} are filled in)</span><textarea rows={3} maxLength={600} value={r.action.body} disabled={!can} onChange={e => upd(i, {action: {...r.action, body: e.target.value}})}/></label>}
        {r.action.type === 'message' && <div className="cc-preview"><small className="cc-muted">Preview for a sample learner (Mona, 5-day streak, 320 XP)</small><div className={'cc-msg t-' + r.action.tone}><span>From the team</span><b>{fillPreview(r.action.title)}</b><p>{fillPreview(r.action.body)}</p></div></div>}
        {can && <button type="button" className="ad-btn danger" onClick={() => setRules(rs => rs.filter((_, j) => j !== i))}><Trash2 size={14}/> Delete rule</button>}
      </div>}
    </section>)}</div>
    <div className="x-card"><h3>Recent runs</h3>{d.runs.length ? <table className="cc-table"><thead><tr><th>When</th><th>Trigger</th><th>By</th><th>Rules</th><th>Matched</th><th>Acted</th></tr></thead><tbody>{d.runs.map(r => <tr key={r.id}><td>{fmtDate(r.startedAt)}</td><td><Badge tone={r.trigger === 'dry-run' ? 'warn' : 'good'}>{r.trigger}</Badge></td><td>{r.actor || 'scheduler'}</td><td>{r.rules}</td><td>{r.matched}</td><td>{r.acted}</td></tr>)}</tbody></table> : <p>No runs yet.</p>}</div>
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
  const toggleBuiltin = async id => { const next = hidden.has(id) ? [...hidden].filter(x => x !== id) : [...hidden, id]; if (await act.run(() => adminApi('control/engines', {method: 'PUT', body: {engines: {situations: {disabledBuiltins: next}}}, reasonHint: `Why are you ${hidden.has(id) ? 'showing' : 'hiding'} "${id}"?`}), 'Saved.')) load(); };
  const edit = s => { setText(JSON.stringify(s, null, 2)); setParseErr(''); };
  const save = async () => { let s; try { s = JSON.parse(text); } catch (e) { setParseErr('This is not valid JSON: ' + e.message); return; } setParseErr(''); if (await act.run(() => adminApi('control/situations/' + encodeURIComponent(s.id), {method: 'PUT', body: {situation: s}, reasonHint: 'Why are you publishing this situation?'}), s.enabled === false ? `"${s.title}" is saved as a hidden draft. Learners cannot see it yet.` : `"${s.title}" is live for learners.`)) load(); };
  // Upgrade 9: export every custom scene as one JSON file; import a file of scenes (all are checked before any is saved).
  const exportAll = () => { const blob = new Blob([JSON.stringify(d.custom.map(({updatedAt, ...x}) => x), null, 2)], {type: 'application/json'}); const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'usam-scenes.json'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); };
  const importFile = async file => { if (!file) return; let list; try { const j = JSON.parse(await file.text()); list = Array.isArray(j) ? j : [j]; } catch (e) { setImportErr('This file is not valid JSON: ' + e.message); return; } setImportErr(''); if (await act.run(() => adminApi('control/situations/import', {method: 'POST', body: {situations: list}, reasonHint: `Why are you importing ${list.length} scene${list.length === 1 ? '' : 's'}?`}), r => `Imported ${r.imported.length}: ${r.imported.join(', ')}.`)) load(); };
  // Feature 5: the AI drafts a hidden scene from a one-line brief; it lands in the editor for review, never live.
  const draft = async () => { setDraftErr([]); const r = await act.run(() => adminApi('control/situations/draft', {method: 'POST', body: brief, reasonHint: 'Why are you drafting this scene with AI?'}), r => r.errors?.length ? 'Draft ready, but it needs fixes before it can be saved (see the list).' : 'Draft ready in the editor. It is hidden; review it, then Validate & publish.'); if (r?.situation) { setText(JSON.stringify(r.situation, null, 2)); setDraftErr(r.errors || []); } };
  const del = async id => { if (await act.run(() => adminApi('control/situations/' + encodeURIComponent(id), {method: 'DELETE', body: {}, reasonHint: `Why are you deleting "${id}"?`}), 'Deleted.')) load(); };
  return <>
    <Msg act={act}/>
    <div className="cc-split">
      <div className="x-card"><h3>Built-in situations ({d.builtin.length})</h3><p className="cc-muted">Hide any scene from learners. Hidden scenes keep their history.</p>
        <ul className="cc-list">{d.builtin.map(s => <li key={s.id}><div><b>{s.title}</b><small>{s.level} · {s.category} · {Object.keys(s.nodes).length} steps · {s.goals.length} goals</small></div><div className="cc-actions"><button type="button" className="ad-icon" title="Copy as a new custom scene" aria-label={`Copy ${s.title}`} onClick={() => edit({...s, id: s.id + '-custom', title: s.title + ' (custom)'})}><Copy size={14}/></button>{canEngines && <button type="button" className={'ad-btn ' + (hidden.has(s.id) ? '' : 'ghost')} onClick={() => toggleBuiltin(s.id)}>{hidden.has(s.id) ? <><Eye size={14}/> Show</> : <><EyeOff size={14}/> Hide</>}</button>}</div></li>)}</ul>
        <div className="cc-bar"><h3>Custom situations ({d.custom.length})</h3><div className="cc-actions"><button type="button" className="ad-btn ghost" disabled={!d.custom.length} onClick={exportAll}><Download size={14}/> Export</button>{can && <label className="ad-btn ghost"><Upload size={14}/> Import<input type="file" accept="application/json,.json" className="cc-file" onChange={e => { importFile(e.target.files?.[0]); e.target.value = ''; }}/></label>}</div></div>
        {importErr && <Notice kind="error">{importErr}</Notice>}
        {d.custom.length ? <ul className="cc-list">{d.custom.map(s => <li key={s.id}><div><b>{s.title}</b><small>{s.id} · {s.level} · {s.enabled === false ? 'draft (hidden)' : 'live'} · updated {fmtDate(s.updatedAt)}</small></div>{can && <div className="cc-actions"><button type="button" className="ad-btn ghost" onClick={() => edit(s)}>Edit</button><button type="button" className="ad-icon" aria-label={`Delete ${s.title}`} onClick={() => del(s.id)}><Trash2 size={14}/></button></div>}</li>)}</ul> : <p className="cc-muted">None yet. Start from the template or copy a built-in scene.</p>}
      </div>
      <div className="x-card cc-editor"><div className="cc-bar"><h3>Scene editor</h3>{can && <div className="cc-actions"><button type="button" className="ad-btn ghost" onClick={() => { if (!text.trim() || confirm('Replace the scene in the editor? Unsaved changes will be lost.')) edit(blankScene()); }}><Plus size={14}/> New scene</button><button type="button" className="ad-btn ghost" onClick={() => { if (!text.trim() || confirm('Replace the scene in the editor? Unsaved changes will be lost.')) edit(TEMPLATE); }}>Example</button><button type="button" className="ad-btn" disabled={!text.trim() || act.busy} onClick={save}><Save size={14}/> Validate & publish</button></div>}</div>
        <p className="cc-muted">A scene is a set of steps: what the partner says, and the answers a learner can give (words that match, the step it leads to, the goal it ticks). The Visual view builds the scene with forms and a map and lets you try it; the JSON view is the same scene as text. Turn off "Live for learners" to keep a hidden draft. The server checks every link before publishing.</p>
        {can && <div className="cc-grid2 cc-draft"><label className="cc-field"><span>Draft with AI: describe the scene</span><input value={brief.topic} maxLength={200} placeholder="At the pharmacy, ask for something for a cold" onChange={e => setBrief({...brief, topic: e.target.value})}/></label><label className="cc-field"><span>Level</span><select value={brief.level} onChange={e => setBrief({...brief, level: e.target.value})}>{['A1', 'A2', 'B1', 'B2', 'C1', 'C2'].map(l => <option key={l}>{l}</option>)}</select></label><button type="button" className="ad-btn ghost" disabled={act.busy || brief.topic.trim().length < 5} onClick={draft}><Sparkles size={14}/> Draft with AI</button></div>}
        {draftErr.length > 0 && <Notice kind="error"><b>Fix before saving:</b> {draftErr.slice(0, 5).join(' ')}</Notice>}
        <div className="cc-modes" role="group" aria-label="Editor view"><button type="button" className="ad-btn ghost" aria-pressed={mode === 'visual'} onClick={() => setMode('visual')}>Visual</button><button type="button" className="ad-btn ghost" aria-pressed={mode === 'json'} onClick={() => setMode('json')}>JSON</button></div>
        {mode === 'visual' && text.trim() ? <SceneEditor text={text} onChange={setText} disabled={!can}/>
          : mode === 'visual' ? <p className="cc-muted">Click New scene, or Edit / Copy a scene, to start.</p>
          : <textarea className="cc-code" spellCheck={false} value={text} onChange={e => setText(e.target.value)} placeholder="Click New scene, or copy a built-in scene, to start." disabled={!can} aria-label="Situation JSON"/>}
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
  return <fieldset className="cc-audience"><legend>Who gets it</legend>
    <label className="cc-field"><span>A learner must match</span><select value={value.match} onChange={e => onChange({...value, match: e.target.value})} disabled={disabled}><option value="all">all of these rules</option><option value="any">any of these rules</option></select></label>
    {value.rules.map((r, i) => { const f = AUDIENCE_FIELDS[r.field]; return <div className="cc-audience-rule" key={i}>
      <select aria-label={`Rule ${i + 1} field`} value={r.field} onChange={e => setField(i, e.target.value)} disabled={disabled}>{Object.entries(AUDIENCE_FIELDS).map(([id, x]) => <option key={id} value={id}>{x.label}</option>)}</select>
      <select aria-label={`Rule ${i + 1} comparison`} value={r.op} onChange={e => set(i, {op: e.target.value})} disabled={disabled || f.ops.length < 2}>{f.ops.map(o => <option key={o} value={o}>{AUDIENCE_OP_LABEL[o]}</option>)}</select>
      {f.values ? <select aria-label={`Rule ${i + 1} value`} value={r.value} onChange={e => set(i, {value: e.target.value})} disabled={disabled}>{f.values.map(v => <option key={v}>{v}</option>)}</select>
        : <input aria-label={`Rule ${i + 1} value`} type="number" min="0" max={f.max} step="1" value={r.value} onChange={e => set(i, {value: e.target.value === '' ? '' : Number(e.target.value)})} disabled={disabled}/>}
      {value.rules.length > 1 && !disabled && <button type="button" className="ad-btn ghost" aria-label={`Remove rule ${i + 1}`} onClick={() => onChange({...value, rules: value.rules.filter((_, j) => j !== i)})}>Remove</button>}
    </div>; })}
    {!disabled && value.rules.length < AUDIENCE_MAX_RULES && <button type="button" className="ad-btn ghost" onClick={() => onChange({...value, rules: [...value.rules, {...NEW_RULE}]})}>Add a rule</button>}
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
  const send = async e => { e.preventDefault(); if (await act.run(() => adminApi('control/broadcast', {method: 'POST', body: {title: f.title, body: f.body, tone: f.tone, audience: sending}, reasonHint: 'Why are you sending this message to learners? (password and reason are required)'}), r => `Sent to ${r.sent} learner${r.sent === 1 ? "" : "s"}${r.reached > r.sent ? ` (${r.reached - r.sent} already had it)` : ""}. It appears in their message inbox.`)) setF({...f, title: '', body: ''}); };
  return <div className="cc-split">
    <form className="x-card cc-form" onSubmit={send}><h3><Megaphone size={18}/> Message learners</h3><p className="cc-muted">Appears in the learner's in-app inbox (the bell). For a banner on every screen, use Engines › Announcements.</p>
      <label className="cc-field wide"><span>Title</span><input required minLength={3} maxLength={100} value={f.title} onChange={e => setF({...f, title: e.target.value})} disabled={!can}/></label>
      <label className="cc-field wide"><span>Message</span><textarea required minLength={3} maxLength={600} rows={5} value={f.body} onChange={e => setF({...f, body: e.target.value})} disabled={!can}/></label>
      <div className="cc-grid2"><label className="cc-field"><span>Tone</span><select value={f.tone} onChange={e => setF({...f, tone: e.target.value})} disabled={!can}>{['info', 'success', 'warning'].map(o => <option key={o}>{o}</option>)}</select></label>
        <label className="cc-field"><span>Audience</span><select value={f.audience} onChange={e => setF({...f, audience: e.target.value})} disabled={!can}><option value="all">All active accounts</option><option value="active">Practised in the last 14 days</option><option value="subscribers">Current subscribers</option><option value="custom">Custom (build your own)</option></select></label></div>
      {f.audience === 'custom' && <AudienceBuilder value={f.custom} onChange={custom => setF({...f, custom})} disabled={!can}/>}
      {audienceError && <p className="cc-err" role="alert">{audienceError}</p>}
      <Msg act={act}/>
      {can && <button className="ad-btn" disabled={act.busy || !!audienceError || f.title.trim().length < 3 || f.body.trim().length < 3}><Megaphone size={15}/> Send broadcast</button>}
    </form>
    <div className="x-card cc-preview"><h3>Preview</h3>
      <p className="cc-muted" data-testid="broadcast-audience">{audienceText ? 'Audience: ' + audienceText + '.' : ''}</p>
      <p className="cc-muted" aria-live="polite" data-testid="broadcast-reach">{!can ? 'Sending needs the engines.write permission.' : audienceError ? 'Fix the audience to see how many learners it reaches.' : !reach ? 'Counting learners…' : reach.error ? 'Could not count learners right now.' : `Reaches ${reach.count} learner${reach.count === 1 ? '' : 's'} now${reach.sample?.length ? ` (for example ${reach.sample.join(', ')})` : ''}.`}</p>
      <div className={'cc-msg t-' + f.tone}><span>From the team</span><b>{f.title || 'Your title'}</b><p>{f.body || 'Your message to learners.'}</p></div></div>
  </div>;
}

// ---------------------------------------------------------------- insights
// ---------------------------------------------------------------- scene funnel (upgrade 10)
function Funnel({onAuthLost}) {
  const {d, err, load} = useLoad('control/funnel', onAuthLost), [open, setOpen] = useState(null), [one, setOne] = useState(null);
  useEffect(() => { setOne(null); if (!open) return; let live = true; adminApi('control/funnel/' + encodeURIComponent(open)).then(r => { if (live) setOne(r); }).catch(() => { if (live) setOne({error: true}); }); return () => { live = false; }; }, [open]);
  if (err) return <ErrorState message={err} onRetry={load}/>;
  if (!d) return <LoadingState/>;
  return <div className="x-card"><h3>Where learners stop · last 30 days</h3><p className="cc-muted">Anonymous counts: how many scenes were started and finished, and how far learners got. No learner is identified.</p>
    {d.scenes.length ? <table className="cc-table"><thead><tr><th scope="col">Scene</th><th scope="col">Started</th><th scope="col">Finished</th><th scope="col">Finish rate</th><th scope="col"><span className="cc-file">Steps</span></th></tr></thead><tbody>{d.scenes.map(s => <tr key={s.situationId}><td>{s.situationId}</td><td>{s.starts}</td><td>{s.finished}</td><td>{s.finishedPct == null ? '—' : s.finishedPct + '%'}</td><td><button type="button" className="ad-btn ghost" aria-expanded={open === s.situationId} aria-controls="funnel-detail" onClick={() => setOpen(open === s.situationId ? null : s.situationId)}>{open === s.situationId ? 'Hide steps' : 'Show steps'}</button></td></tr>)}</tbody></table> : <p>No scene has been started yet.</p>}
    {open && (!one ? <LoadingState/> : one.error ? <Notice kind="error">Could not load the steps.</Notice> : <div className="cc-funnel" id="funnel-detail"><h4>{open}: {one.starts} started · {one.droppedPct == null ? '' : `${one.droppedPct}% did not finish`}</h4>
      <ul className="cc-list">{one.steps.map(x => <li key={x.node}><div><b>{x.node}</b><small>{x.reachedPct ?? '—'} visits per 100 starts ({x.visits})</small></div><div className="cc-bar-mini" aria-hidden="true"><i style={{width: (x.reachedPct || 0) + '%'}}/></div></li>)}
        {Object.entries(one.ends).map(([k, v]) => <li key={k}><div><b>Ended: {k}</b><small>{v}</small></div></li>)}</ul></div>)}
  </div>;
}

// ---------------------------------------------------------------- retention cohorts (upgrade 30)
function Cohorts({onAuthLost}) {
  const {d, err, load} = useLoad('control/cohorts', onAuthLost);
  if (err) return <ErrorState message={err} onRetry={load}/>;
  if (!d) return <LoadingState/>;
  const cell = v => v == null ? '—' : v + '%';
  return <div className="x-card"><h3>Who keeps practising · signup weeks</h3><p className="cc-muted">Each row is the learners who signed up that week; each column is the share who practised in their 1st, 2nd, 3rd and 4th week. "—" means that week has not happened yet. Each week counts only the learners whose week has finished, so the percentages in one row use different group sizes.</p>
    <table className="cc-table"><thead><tr><th scope="col">Week starting</th><th scope="col">Signups</th><th scope="col">Week 1</th><th scope="col">Week 2</th><th scope="col">Week 3</th><th scope="col">Week 4</th></tr></thead><tbody>{d.cohorts.map(c => <tr key={c.weekStarting}><td>{c.weekStarting}</td><td>{c.signups}</td>{c.active.map((v, i) => <td key={i}>{cell(v)}</td>)}</tr>)}</tbody></table>
  </div>;
}

// ---------------------------------------------------------------- challenge calendar (upgrade 17)
function Calendar({onAuthLost}) {
  const {d, err, load} = useLoad('control/challenges/calendar', onAuthLost);
  if (err) return <ErrorState message={err} onRetry={load}/>;
  if (!d) return <LoadingState/>;
  return <div className="x-card"><h3>Daily challenges · next 30 days</h3><p className="cc-muted">Every learner gets the same challenge on the same day. Change the kinds and the reward in Engines › Daily challenge engine; this calendar follows at once.</p>
    <table className="cc-table"><thead><tr><th scope="col">Day</th><th scope="col">Kind</th><th scope="col">Challenge</th><th scope="col">Reward</th></tr></thead><tbody>{d.days.map(x => <tr key={x.day}><td>{x.day}</td><td>{x.challenge?.kind || '—'}</td><td>{x.challenge ? <><b>{x.challenge.title}</b><br/><small>{x.challenge.desc}</small></> : 'Challenges are off'}</td><td>{x.challenge ? x.challenge.rewardXp + ' XP' : ''}</td></tr>)}</tbody></table>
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
  const create = async e => { e.preventDefault(); if (await act.run(() => adminApi('control/experiments', {method: 'POST', body: {...f, value}, reasonHint: 'Why are you creating this experiment?'}), 'Draft saved. Start it when you are ready.')) { setF({...f, name: '', note: '', value: null}); ex.load(); } };
  const doit = async (path, method, hint, ok) => { if (await act.run(() => adminApi(path, {method, body: {}, reasonHint: hint}), ok)) { ex.load(); setRes(null); } };
  const showResults = async id => { const r = await act.run(() => adminApi(`control/experiments/${encodeURIComponent(id)}/results`), 'Results updated.'); if (r) setRes(r); };
  return <div className="cc-split">
    <div className="x-card"><h3>Experiments</h3>
      <p className="cc-muted">Try one setting on a share of signed-in learners. They are not told. After the test, compare how many came back at least a day later. The test never changes the Control Center value: if B wins, change the setting yourself in Engines.</p>
      <Msg act={act}/>
      {ex.d.items.length === 0 ? <p className="cc-muted">No experiments yet.</p> : <ul className="cc-list">{ex.d.items.map(x => <li key={x.id}><div><b>{x.name}</b> <Badge tone={STATUS_TONE[x.status]}>{x.status}</Badge><small>{x.engine}.{x.param}: {show(x.control)} → {show(x.value)} · {x.split}% get B{x.startedAt ? ` · started ${fmtDate(x.startedAt)}` : ''}{x.stoppedAt ? ` · stopped ${fmtDate(x.stoppedAt)}` : ''}</small></div>
        <span className="ad-row">
          {x.startedAt && <button className="ad-btn ghost" disabled={act.busy} aria-label={`Results for ${x.name}`} onClick={() => showResults(x.id)}>Results</button>}
          {can && x.status === 'draft' && <button className="ad-btn" disabled={act.busy} aria-label={`Start ${x.name}`} onClick={() => doit(`control/experiments/${encodeURIComponent(x.id)}/start`, 'POST', `Why are you starting "${x.name}"? Learners will start seeing B.`, 'Started. Learners see their group within seconds.')}>Start</button>}
          {can && x.status === 'running' && <button className="ad-btn" disabled={act.busy} aria-label={`Stop ${x.name}`} onClick={() => doit(`control/experiments/${encodeURIComponent(x.id)}/stop`, 'POST', `Why are you stopping "${x.name}"?`, 'Stopped. Everyone is back on the Control Center value.')}>Stop</button>}
          {can && x.status !== 'running' && <button className="ad-btn ghost" disabled={act.busy} aria-label={`Delete ${x.name}`} onClick={() => confirm(`Delete "${x.name}" and its records?`) && doit(`control/experiments/${encodeURIComponent(x.id)}`, 'DELETE', `Why are you deleting "${x.name}"?`, 'Deleted.')}><Trash2 size={14}/></button>}
        </span></li>)}</ul>}
      <p role="status">{res ? res.summary : ''}</p>
      {res && <div className="x-card"><h4>Results: {res.experiment.name}</h4>{res.warning && <Notice kind="error">{res.warning}</Notice>}
        <table className="cc-table"><thead><tr><th scope="col">Group</th><th scope="col">Learners</th><th scope="col">Counted for comeback</th><th scope="col">Came back</th><th scope="col">Avg XP</th></tr></thead>
          <tbody>{['A', 'B'].map(g => <tr key={g}><td>{g === 'A' ? 'A (current)' : 'B (test)'}</td><td>{res[g].n}</td><td>{res[g].eligible}</td><td>{res[g].returnRate == null ? '—' : res[g].returnRate + '%'}</td><td>{res[g].avgXp ?? '—'}</td></tr>)}</tbody></table>
        <p className="cc-muted">Came back: practised at least 24 hours after first seeing their version. Only learners shown their version a day ago or more are counted.</p></div>}
    </div>
    {can && <form className="x-card cc-form" onSubmit={create}><h3><FlaskConical size={18}/> New experiment</h3>
      <label className="cc-field wide"><span>Name</span><input required minLength={3} maxLength={80} value={f.name} onChange={e => setF({...f, name: e.target.value})}/></label>
      <div className="cc-grid2"><label className="cc-field"><span>Engine</span><select value={f.engine} onChange={e => setF({...f, engine: e.target.value, param: ex.d.testable[e.target.value][0], value: null})}>{Object.keys(ex.d.testable).map(k => <option key={k}>{k}</option>)}</select></label>
        <label className="cc-field"><span>Setting</span><select value={f.param} onChange={e => setF({...f, param: e.target.value, value: null})}>{ex.d.testable[f.engine].map(k => <option key={k}>{k}</option>)}</select></label></div>
      <p className="cc-muted">Current value (group A): <b>{show(current)}</b>. Choose the value to test (group B):</p>
      {p && <Field p={p} value={value} onChange={v => setF({...f, value: v})}/>}
      <label className="cc-field"><span>Learners who get B: <b>{f.split}%</b></span><input type="range" min={10} max={90} step={5} value={f.split} onChange={e => setF({...f, split: Number(e.target.value)})}/></label>
      <label className="cc-field wide"><span>Note (optional)</span><input maxLength={250} value={f.note} onChange={e => setF({...f, note: e.target.value})}/></label>
      <button className="ad-btn" disabled={act.busy || f.name.trim().length < 3}><Plus size={15}/> Save draft</button>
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
  const save = async () => { if (await act.run(() => adminApi('control/engines', {method: 'PUT', body: {engines: {gamification: {achievementEdits: edits}}}, reasonHint: 'Why are you changing achievement titles or targets?'}), 'Saved. Learners see the new titles and targets within seconds. Anyone who already earned an achievement keeps it only if they still reach the new target.')) load(); };
  return <div className="x-card"><h3><Award size={18}/> Achievements</h3>
    <p className="cc-muted">Change a title or the number an achievement asks for. The text is built from the number, so it always matches. Achievements are worked out from each learner's records every time, so a changed target applies to everyone at once. To hide one, use Engines › Gamification.</p>
    <Msg act={act}/>
    <table className="cc-table"><thead><tr><th scope="col">Achievement</th><th scope="col">Title</th><th scope="col">Target</th><th scope="col">Shown to learners as</th><th scope="col"><span className="s3-sr">Reset</span></th></tr></thead>
      <tbody>{d.achievements.map(a => { const r = rows[a.id], n = Number(r.target), shown = a.desc.replace('{n}', Number.isFinite(n) ? n.toLocaleString('en-US') : '?'); return <tr key={a.id}>
        <th scope="row"><code>{a.id}</code>{hidden.has(a.id) && <small> (hidden)</small>}</th>
        <td><input aria-label={`Title for ${a.id}`} value={r.title} maxLength={40} disabled={!can} onChange={e => set(a.id, {title: e.target.value})}/></td>
        <td>{a.fixed ? <span className="cc-muted">fixed ({a.target})</span> : <input aria-label={`Target for ${a.id}`} type="number" min={a.min} max={a.max} step={1} value={r.target} disabled={!can} onChange={e => set(a.id, {target: e.target.value})}/>}</td>
        <td>{shown}{!a.fixed && <small className="cc-muted"> ({a.min} to {a.max.toLocaleString('en-US')})</small>}</td>
        <td>{can && <button type="button" className="ad-btn ghost" aria-label={`Reset ${a.id}`} disabled={r.title === a.title && Number(r.target) === a.target} onClick={() => set(a.id, {title: a.title, target: a.target})}><RotateCcw size={13}/></button>}</td></tr>; })}</tbody></table>
    {can && <div className="ad-row"><button type="button" className="ad-btn" disabled={act.busy || !changed || bad} onClick={save}><Save size={14}/> Save changes</button>{bad && <span className="cc-muted" role="alert">A title needs 2 to 40 characters and a target must be a whole number inside its range.</span>}</div>}
  </div>;
}

function Insights({onAuthLost}) {
  const {d, err, load} = useLoad('control/insights', onAuthLost);
  if (err) return <ErrorState message={err} onRetry={load}/>;
  if (!d) return <LoadingState/>;
  const max = Math.max(1, ...d.byDay.map(x => x.activities));
  return <>
    <div className="ad-metrics cc-metrics">{[['Learners', d.totals.users], ['Active in 7 days', d.totals.active7], ['Suspended', d.totals.suspended], ['Voice attempts', d.voice.attempts], ['Avg voice score', d.voice.avgScore ?? '—'], ['Messages sent', d.totals.messages]].map(([k, v]) => <div key={k} className="ad-metric"><small>{k}</small><strong>{v}</strong></div>)}</div>
    <div className="x-card"><h3>Engine activity · last 14 days</h3>{d.byDay.length ? <div className="cc-chart" role="img" aria-label="Activities per day">{d.byDay.map(x => <div key={x.day} className="col" title={`${x.day}: ${x.activities} activities, ${x.learners} learners`}><div className="stack" style={{height: (x.activities / max * 100) + '%'}}><i className="sit" style={{flex: x.situations}}/><i className="voice" style={{flex: x.voice}}/><i className="ch" style={{flex: x.challenges}}/><i className="other" style={{flex: Math.max(0, x.activities - x.situations - x.voice - x.challenges)}}/></div><small>{x.day.slice(5)}</small></div>)}</div> : <p className="cc-muted">No activity yet.</p>}
      <div className="cc-legend"><span><i className="sit"/> Situations</span><span><i className="voice"/> Voice</span><span><i className="ch"/> Challenges</span><span><i className="other"/> Other</span></div></div>
    <div className="x-card"><h3>Most played situations</h3>{d.topSituations.length ? <table className="cc-table"><thead><tr><th>Situation</th><th>Plays</th><th>Average score</th></tr></thead><tbody>{d.topSituations.map(s => <tr key={s.id}><td>{s.id}</td><td>{s.plays}</td><td>{s.avgScore ?? '—'}</td></tr>)}</tbody></table> : <p className="cc-muted">No plays yet.</p>}</div>
  </>;
}

// ---------------------------------------------------------------- history
function HistoryView({can, onAuthLost}) {
  const {d, err, load} = useLoad('control', onAuthLost), act = useAction(onAuthLost);
  if (err) return <ErrorState message={err} onRetry={load}/>;
  if (!d) return <LoadingState/>;
  const restore = async v => { if (await act.run(() => adminApi('control/rollback', {method: 'POST', body: {version: v}, reasonHint: `Why are you restoring version ${v}?`}), r => `Restored. Now on version ${r.config.version}.`)) load(); };
  return <>
    <Msg act={act}/>
    <div className="x-card"><h3>Version history (last 25)</h3>{d.history.length ? <ol className="cc-history">{d.history.map(h => <li key={h.version}><div><b>Version {h.version}</b><small>{fmtDate(h.at)}{h.by ? ` · ${h.by}` : ''}</small><ul>{h.changes.slice(0, 8).map((c, i) => <li key={i}><code>{c.engine}.{c.key}</code>: {JSON.stringify(c.from)} → <b>{JSON.stringify(c.to)}</b></li>)}{h.changes.length > 8 && <li>…and {h.changes.length - 8} more</li>}</ul></div>{can && h.version !== d.config.version && <button type="button" className="ad-btn ghost" onClick={() => restore(h.version)}><RotateCcw size={14}/> Restore</button>}</li>)}</ol> : <p className="cc-muted">No changes yet. Every saved change appears here and can be restored.</p>}</div>
  </>;
}
