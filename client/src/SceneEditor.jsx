// D8: the visual scene editor. It edits the same JSON the "JSON" view shows (the text stays the single source of
// truth), checks the scene with the server's own validator while you type, draws the map of steps and answers, and
// lets you try the conversation before publishing. Publishing still goes through the server.
import React, {useEffect, useMemo, useState} from 'react';
import {Plus, Trash2, Flag, Play, RotateCcw} from 'lucide-react';
import {validateSituation, startSituation, roleplayTurn, SITUATION_LIMITS, ACCENTS} from '../../server/stage3/roleplay.js';
import {analyseGraph, shapeProblems, addNode, renameNode, deleteNode, setNode, addIntent, setIntent, removeIntent, addGoal, setGoal, removeGoal, splitList, LEVELS, NODE_NAME, GOAL_ID} from './sceneEditorModel.js';
import './sceneEditor.css';
import {t} from './i18n/index.js';

// A comma list that keeps what you type (a trailing comma stays) and follows the scene when it changes elsewhere.
function ListInput({value, onChange, label, disabled, placeholder}) {
  const list = Array.isArray(value) ? value : [];
  const [text, setText] = useState(list.join(', '));
  useEffect(() => { if (JSON.stringify(splitList(text)) !== JSON.stringify(list)) setText(list.join(', ')); }, [value]); // eslint-disable-line react-hooks/exhaustive-deps
  const change = e => {
    const raw = e.target.value, saved = splitList(raw), unique = new Set(raw.split(',').map(x => x.trim()).filter(Boolean)).size;
    setText(unique > saved.length ? saved.join(', ') : raw); // past the limit the box shows exactly what is kept
    onChange(saved);
  };
  return <label className="se-field"><span>{label}</span><input value={text} disabled={disabled} placeholder={placeholder} onChange={change}/></label>;
}
// A name that is applied when you leave the box, so every link follows the rename once, not on every key.
function NameInput({value, onCommit, label, disabled, pattern = NODE_NAME, taken = [], rule = 'Use 1 to 60 letters, digits, - or _.', takenText = t('scenes.nameinput.1')}) {
  const [text, setText] = useState(value), [bad, setBad] = useState('');
  useEffect(() => { setText(value); setBad(''); }, [value]);
  const commit = () => { if (text === value) { setBad(''); return; } if (!pattern.test(text)) { setBad(rule); return; } if (taken.includes(text)) { setBad(takenText); return; } setBad(''); onCommit(text); };
  return <label className="se-field"><span>{label}</span><input value={text} disabled={disabled} dir="ltr" aria-invalid={!!bad} onChange={e => setText(e.target.value)} onBlur={commit} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); commit(); } }}/>{bad && <small className="se-err" role="alert">{bad}</small>}</label>;
}
const Field = ({label, children}) => <label className="se-field"><span>{label}</span>{children}</label>;

function TryIt({scene}) {
  const [state, setState] = useState(null), [reply, setReply] = useState(''), [last, setLast] = useState(null);
  const config = {strictness: 'normal', hintsAfterMisses: 1, adaptiveHints: true};
  const begin = () => { const st = startSituation(scene); setState(st); setLast(null); setReply(''); };
  const send = e => {
    e.preventDefault();
    if (!reply.trim() || !state || state.status !== 'ongoing') return;
    try { const out = roleplayTurn(scene, state, reply, config); setState(out); setLast(out); setReply(''); } catch { setState(null); setLast(null); } // the scene changed under the conversation: start again
  };
  return <section className="se-card" aria-label={t('scenes.tryit.1')}>
    <div className="se-bar"><h4>{t('scenes.tryit.2')}</h4>{state ? <button type="button" className="ad-btn ghost" onClick={begin}><RotateCcw size={14}/>{' '}{t('scenes.tryit.3')}</button> : <button type="button" className="ad-btn" onClick={begin}><Play size={14}/>{' '}{t('scenes.tryit.4')}</button>}</div>
    {!state ? <p className="cc-muted">{t('scenes.tryit.5')}</p> : <>
      <ol className="se-chat" aria-label={t('scenes.tryit.6')}>{state.transcript.map((m, i) => <li key={i} className={m.who}><b>{m.who === 'partner' ? scene.partner?.name || 'Partner' : 'You'}:</b> {m.text}</li>)}</ol>
      {last?.matched ? <p className="cc-muted" role="status">{t('scenes.tryit.7')}{' '}{last.matched.label}{' '}{t('scenes.tryit.8')}{' '}{last.matched.confidence}){last.feedback?.length ? ` · ${last.feedback.join(' ')}` : ''}</p> : last ? <p className="cc-muted" role="status">{t('scenes.tryit.9')}{' '}{last.hint ? t('scenes.tryit.10', {v0: last.hint}) : ''}</p> : null}
      {state.status !== 'ongoing' ? <p role="status"><b>{t('scenes.tryit.11')}{' '}{state.status}.</b>{' '}{t('scenes.tryit.12')}{' '}{state.goals.length}{' '}{t('scenes.tryit.13')}{' '}{scene.goals.length}.</p> : <form className="se-row" onSubmit={send}><input aria-label={t('scenes.tryit.14')} value={reply} onChange={e => setReply(e.target.value)} placeholder={t('scenes.tryit.15')} maxLength={500}/><button className="ad-btn" disabled={!reply.trim()}>{t('scenes.tryit.16')}</button></form>}
    </>}
  </section>;
}

export default function SceneEditor({text, onChange, disabled}) {
  const parsed = useMemo(() => { try { const v = JSON.parse(text); return v && typeof v === 'object' && !Array.isArray(v) ? {scene: v} : {error: t('scenes.sceneeditor.1')}; } catch (e) { return {error: e.message}; } }, [text]);
  if (parsed.error) return <p className="se-err" role="alert">{t('scenes.sceneeditor.2')}{' '}{parsed.error}</p>;
  const scene = parsed.scene, set = next => onChange(JSON.stringify(next, null, 2));
  const shape = shapeProblems(scene);
  if (shape.length) return <div className="se-problems" role="alert"><b>{t('scenes.sceneeditor.3')}</b><ul>{shape.slice(0, 8).map((x, i) => <li key={i}>{x}</li>)}</ul><small>{t('scenes.sceneeditor.4')}</small></div>;
  const errors = validateSituation(scene), graph = analyseGraph(scene);
  const nodeNames = Object.keys(scene.nodes || {}), goalIds = (scene.goals || []).map(g => g.id);
  const top = (k, v) => set({...scene, [k]: v});
  const partner = (k, v) => set({...scene, partner: {...(scene.partner || {}), [k]: v}});
  return <div className="se" aria-label={t('scenes.sceneeditor.5')}>
    <section className="se-card"><h4>{t('scenes.sceneeditor.6')}</h4>
      <div className="se-grid">
        <Field label={t('scenes.sceneeditor.7')}><input value={scene.title ?? ''} maxLength={160} disabled={disabled} onChange={e => top('title', e.target.value)}/></Field>
        <Field label={t('scenes.sceneeditor.8')}><input value={scene.id ?? ''} maxLength={40} dir="ltr" disabled={disabled} onChange={e => top('id', e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '-'))}/></Field>
        <Field label={t('scenes.sceneeditor.9')}><select value={scene.level ?? 'A2'} disabled={disabled} onChange={e => top('level', e.target.value)}>{LEVELS.map(l => <option key={l}>{l}</option>)}</select></Field>
        <Field label={t('scenes.sceneeditor.10')}><input value={scene.category ?? ''} maxLength={40} disabled={disabled} onChange={e => top('category', e.target.value)}/></Field>
        <Field label={t('scenes.sceneeditor.11')}><input value={scene.place ?? ''} maxLength={160} disabled={disabled} onChange={e => top('place', e.target.value)}/></Field>
        <Field label={t('scenes.sceneeditor.12')}><input value={scene.learnerRole ?? ''} maxLength={60} disabled={disabled} onChange={e => top('learnerRole', e.target.value)}/></Field>
        <Field label={t('scenes.sceneeditor.13')}><input value={scene.partner?.name ?? ''} maxLength={60} disabled={disabled} onChange={e => partner('name', e.target.value)}/></Field>
        <Field label={t('scenes.sceneeditor.14')}><input value={scene.partner?.role ?? ''} maxLength={60} disabled={disabled} onChange={e => partner('role', e.target.value)}/></Field>
        <Field label={t('scenes.sceneeditor.15')}><input value={scene.partner?.mood ?? ''} maxLength={30} disabled={disabled} onChange={e => partner('mood', e.target.value)}/></Field>
      </div>
      <div className="se-grid">
        <Field label={t('scenes.sceneeditor.65')}><input value={scene.opening ?? ''} maxLength={200} disabled={disabled} onChange={e => top('opening', e.target.value || undefined)}/></Field>
        <Field label={t('scenes.sceneeditor.66')}><input value={scene.takeaway ?? ''} maxLength={200} disabled={disabled} onChange={e => top('takeaway', e.target.value || undefined)}/></Field>
        <Field label={t('scenes.sceneeditor.67')}><select value={scene.partner?.accent ?? ''} disabled={disabled} onChange={e => partner('accent', e.target.value || undefined)}><option value="">{t('scenes.sceneeditor.68')}</option>{ACCENTS.map(a => <option key={a}>{a}</option>)}</select></Field>
        <Field label={t('scenes.sceneeditor.69')}><input value={scene.pack ?? ''} dir="ltr" maxLength={40} disabled={disabled} onChange={e => top('pack', e.target.value || undefined)}/></Field></div>
      <Field label={t('scenes.sceneeditor.16')}><input value={scene.goal ?? ''} maxLength={160} disabled={disabled} onChange={e => top('goal', e.target.value)}/></Field>
      <ListInput label={t('scenes.sceneeditor.17', {v0: SITUATION_LIMITS.vocabulary})} value={scene.vocabulary || []} disabled={disabled} onChange={v => top('vocabulary', v.slice(0, SITUATION_LIMITS.vocabulary))}/>
      <label className="se-check"><input type="checkbox" checked={scene.enabled !== false} disabled={disabled} onChange={e => top('enabled', e.target.checked)}/>{' '}{t('scenes.sceneeditor.18')}</label>
    </section>

    <section className="se-card"><div className="se-bar"><h4>{t('scenes.sceneeditor.19')}</h4><button type="button" className="ad-btn ghost" disabled={disabled || (scene.goals || []).length >= SITUATION_LIMITS.goals} onClick={() => set(addGoal(scene))}><Plus size={14}/>{' '}{t('scenes.sceneeditor.20')}</button></div>
      <p className="cc-muted">{t('scenes.sceneeditor.21')}</p>
      {(scene.goals || []).map((g, i) => <div className="se-row" key={i}><NameInput label={t('scenes.sceneeditor.22', {v0: i + 1})} value={g.id ?? ''} disabled={disabled} pattern={GOAL_ID} taken={goalIds.filter((_, j) => j !== i)} rule="Use 1 to 40 letters, digits, - or _." takenText="Another goal already has that id." onCommit={to => set(setGoal(scene, i, {id: to}))}/><Field label={t('scenes.sceneeditor.23')}><input value={g.label} maxLength={120} disabled={disabled} onChange={e => set(setGoal(scene, i, {label: e.target.value}))}/></Field><button type="button" className="ad-icon" aria-label={t('scenes.sceneeditor.24', {v0: g.id})} disabled={disabled || scene.goals.length <= 1} onClick={() => set(removeGoal(scene, i))}><Trash2 size={14}/></button></div>)}
    </section>

    <section className="se-card"><div className="se-bar"><h4>{t('scenes.sceneeditor.25')}{nodeNames.length}{' '}{t('scenes.sceneeditor.26')}{' '}{SITUATION_LIMITS.nodes})</h4><button type="button" className="ad-btn ghost" disabled={disabled || nodeNames.length >= SITUATION_LIMITS.nodes} onClick={() => set(addNode(scene))}><Plus size={14}/>{' '}{t('scenes.sceneeditor.27')}</button></div>
      <p className="cc-muted">{t('scenes.sceneeditor.28')}</p>
      {nodeNames.map(name => { const n = scene.nodes[name]; return <article className={'se-node' + (graph.reachable.has(name) ? '' : ' orphan')} key={name} aria-label={`Step ${name}`}>
        <div className="se-bar"><NameInput label={t('scenes.sceneeditor.29')} value={name} disabled={disabled} taken={nodeNames.filter(x => x !== name)} onCommit={to => set(renameNode(scene, name, to))}/>
          <div className="se-actions">{scene.start === name ? <span className="se-start"><Flag size={13}/>{' '}{t('scenes.sceneeditor.30')}</span> : <button type="button" className="ad-btn ghost" disabled={disabled} onClick={() => top('start', name)}><Flag size={13}/>{' '}{t('scenes.sceneeditor.31')}</button>}
            <button type="button" className="ad-icon" aria-label={t('scenes.sceneeditor.32', {v0: name})} disabled={disabled || nodeNames.length <= 1} onClick={() => { if (confirm(t('scenes.sceneeditor.64', {v0: name}))) set(deleteNode(scene, name)); }}><Trash2 size={14}/></button></div></div>
        <Field label={t('scenes.sceneeditor.33')}><textarea rows={2} maxLength={SITUATION_LIMITS.say} value={n.say ?? ''} disabled={disabled} onChange={e => set(setNode(scene, name, {say: e.target.value}))}/></Field>
        <div className="se-grid"><Field label={t('scenes.sceneeditor.34')}><input value={n.hint ?? ''} maxLength={200} disabled={disabled} onChange={e => set(setNode(scene, name, {hint: e.target.value}))}/></Field>
          <Field label={t('scenes.sceneeditor.35')}><input value={n.mood ?? ''} maxLength={30} disabled={disabled} onChange={e => set(setNode(scene, name, {mood: e.target.value}))}/></Field>
          <Field label={t('scenes.sceneeditor.36')}><select value={n.end ?? ''} disabled={disabled} onChange={e => set(setNode(scene, name, {end: e.target.value}))}><option value="">{t('scenes.sceneeditor.37')}</option><option value="success">{t('scenes.sceneeditor.38')}</option><option value="fail">{t('scenes.sceneeditor.39')}</option></select></Field></div>
        {!n.end && <div className="se-grid"><Field label={t('scenes.sceneeditor.70')}><input value={n.hintAr ?? ''} dir="auto" maxLength={200} disabled={disabled} onChange={e => set(setNode(scene, name, {hintAr: e.target.value}))}/></Field>
          <Field label={t('scenes.sceneeditor.71')}><input value={n.sayAr ?? ''} dir="auto" maxLength={200} disabled={disabled} onChange={e => set(setNode(scene, name, {sayAr: e.target.value}))}/></Field>
          <Field label={t('scenes.sceneeditor.72')}><input value={n.whisper ?? ''} maxLength={60} disabled={disabled} onChange={e => set(setNode(scene, name, {whisper: e.target.value}))}/></Field>
          <Field label={t('scenes.sceneeditor.73')}><select value={n.silence ?? ''} disabled={disabled} onChange={e => set(setNode(scene, name, {silence: e.target.value}))}><option value="">{t('scenes.sceneeditor.74')}</option>{nodeNames.map(x => <option key={x}>{x}</option>)}</select></Field>
          <ListInput label={t('scenes.sceneeditor.75')} value={n.traps || []} disabled={disabled} onChange={v => set(setNode(scene, name, {traps: v}))}/></div>}
        {(!n.end || (n.intents || []).length > 0) && <div className="se-intents">{n.end && <p className="cc-muted">{t('scenes.sceneeditor.40')}</p>}<div className="se-bar"><b>{t('scenes.sceneeditor.41')}</b><button type="button" className="ad-btn ghost" disabled={disabled || (n.intents || []).length >= SITUATION_LIMITS.intents} onClick={() => set(addIntent(scene, name))}><Plus size={13}/>{' '}{t('scenes.sceneeditor.42')}</button></div>
          {(n.intents || []).map((it, i) => <div className="se-intent" key={i} role="group" aria-label={t('scenes.sceneeditor.43', {v0: it.id, v1: name})}>
            <div className="se-grid"><Field label={t('scenes.sceneeditor.44')}><input value={it.id ?? ''} dir="ltr" maxLength={40} disabled={disabled} onChange={e => set(setIntent(scene, name, i, {id: e.target.value}))}/></Field>
              <Field label={t('scenes.sceneeditor.45')}><input value={it.label ?? ''} maxLength={120} disabled={disabled} onChange={e => set(setIntent(scene, name, i, {label: e.target.value}))}/></Field></div>
            <ListInput label={t('scenes.sceneeditor.46', {v0: SITUATION_LIMITS.match})} value={it.match || []} disabled={disabled} onChange={v => set(setIntent(scene, name, i, {match: v}))}/>
            <div className="se-grid"><Field label={t('scenes.sceneeditor.47')}><select value={it.next ?? ''} disabled={disabled} onChange={e => set(setIntent(scene, name, i, {next: e.target.value}))}><option value="">{t('scenes.sceneeditor.48')}</option>{nodeNames.map(x => <option key={x} value={x}>{x}</option>)}</select></Field>
              <Field label={t('scenes.sceneeditor.49')}><select value={it.goal ?? ''} disabled={disabled} onChange={e => set(setIntent(scene, name, i, {goal: e.target.value}))}><option value="">{t('scenes.sceneeditor.50')}</option>{goalIds.map(x => <option key={x} value={x}>{x}</option>)}</select></Field>
              <Field label={t('scenes.sceneeditor.51')}><input value={it.reply ?? ''} maxLength={SITUATION_LIMITS.say} disabled={disabled} onChange={e => set(setIntent(scene, name, i, {reply: e.target.value}))}/></Field>
              <Field label={t('scenes.sceneeditor.76')}><input value={it.remember?.key ?? ''} dir="ltr" maxLength={40} disabled={disabled} onChange={e => set(setIntent(scene, name, i, {remember: e.target.value ? {value: '', ...it.remember, key: e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, '_')} : ''}))}/></Field>
              {it.remember && <Field label={t('scenes.sceneeditor.77')}><input value={it.remember.value ?? ''} maxLength={60} disabled={disabled} onChange={e => set(setIntent(scene, name, i, {remember: {...it.remember, value: e.target.value}}))}/></Field>}</div>
            <button type="button" className="ad-btn ghost" disabled={disabled} aria-label={t('scenes.sceneeditor.52', {v0: it.id, v1: name})} onClick={() => set(removeIntent(scene, name, i))}><Trash2 size={13}/>{' '}{t('scenes.sceneeditor.53')}</button></div>)}
          {(n.intents || []).length === 0 && <p className="cc-muted">{t('scenes.sceneeditor.54')}</p>}</div>}
      </article>; })}
    </section>

    <section className="se-card" aria-label={t('scenes.sceneeditor.55')}><h4>{t('scenes.sceneeditor.56')}</h4>
      <ol className="se-map">{nodeNames.map(name => <li key={name} className={graph.reachable.has(name) ? '' : 'orphan'}><b>{name}</b>{scene.start === name ? ' (start)' : ''}{scene.nodes[name].end ? ` · ends: ${scene.nodes[name].end}` : ''}
        {graph.edges.filter(e => e.from === name).length > 0 && <ul>{graph.edges.filter(e => e.from === name).map(e => <li key={e.index}>{e.id} → {e.to ?? <em>{t('scenes.sceneeditor.57')}</em>}</li>)}</ul>}</li>)}</ol>
      {errors.length > 0 && <div className="se-problems" role="alert"><b>{t('scenes.sceneeditor.58')}</b><ul>{errors.slice(0, 8).map((x, i) => <li key={i}>{x}</li>)}</ul>{errors.length > 8 && <small>{t('scenes.sceneeditor.59')}{' '}{errors.length - 8}{' '}{t('scenes.sceneeditor.60')}</small>}</div>}
      {graph.warnings.length > 0 && <div className="se-notes" role="status"><b>{t('scenes.sceneeditor.61')}</b><ul>{graph.warnings.slice(0, 8).map((w, i) => <li key={i}>{w.text}</li>)}</ul></div>}
      {errors.length === 0 && graph.warnings.length === 0 && <p role="status" className="se-ok">{t('scenes.sceneeditor.62')}</p>}
    </section>
    {errors.length === 0 ? <TryIt key={JSON.stringify(scene)} scene={scene}/> : <p className="cc-muted">{t('scenes.sceneeditor.63')}</p>}
  </div>;
}