// D8: the visual scene editor. It edits the same JSON the "JSON" view shows (the text stays the single source of
// truth), checks the scene with the server's own validator while you type, draws the map of steps and answers, and
// lets you try the conversation before publishing. Publishing still goes through the server.
import React, {useEffect, useMemo, useState} from 'react';
import {Plus, Trash2, Flag, Play, RotateCcw} from 'lucide-react';
import {validateSituation, startSituation, roleplayTurn, SITUATION_LIMITS} from '../../server/stage3/roleplay.js';
import {analyseGraph, shapeProblems, addNode, renameNode, deleteNode, setNode, addIntent, setIntent, removeIntent, addGoal, setGoal, removeGoal, splitList, LEVELS, NODE_NAME, GOAL_ID} from './sceneEditorModel.js';
import './sceneEditor.css';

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
function NameInput({value, onCommit, label, disabled, pattern = NODE_NAME, taken = [], rule = 'Use 1 to 60 letters, digits, - or _.', takenText = 'Another step already has that name.'}) {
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
  return <section className="se-card" aria-label="Try the scene">
    <div className="se-bar"><h4>Try it</h4>{state ? <button type="button" className="ad-btn ghost" onClick={begin}><RotateCcw size={14}/> Restart</button> : <button type="button" className="ad-btn" onClick={begin}><Play size={14}/> Start</button>}</div>
    {!state ? <p className="cc-muted">Play the scene as a learner would. Nothing is saved.</p> : <>
      <ol className="se-chat" aria-label="Conversation">{state.transcript.map((m, i) => <li key={i} className={m.who}><b>{m.who === 'partner' ? scene.partner?.name || 'Partner' : 'You'}:</b> {m.text}</li>)}</ol>
      {last?.matched ? <p className="cc-muted" role="status">Matched: {last.matched.label} (confidence {last.matched.confidence}){last.feedback?.length ? ` · ${last.feedback.join(' ')}` : ''}</p> : last ? <p className="cc-muted" role="status">No answer matched. {last.hint ? `Hint shown to the learner: ${last.hint}` : ''}</p> : null}
      {state.status !== 'ongoing' ? <p role="status"><b>Scene finished: {state.status}.</b> Goals reached: {state.goals.length} of {scene.goals.length}.</p> : <form className="se-row" onSubmit={send}><input aria-label="Your reply" value={reply} onChange={e => setReply(e.target.value)} placeholder="Type what a learner might say" maxLength={500}/><button className="ad-btn" disabled={!reply.trim()}>Send</button></form>}
    </>}
  </section>;
}

export default function SceneEditor({text, onChange, disabled}) {
  const parsed = useMemo(() => { try { const v = JSON.parse(text); return v && typeof v === 'object' && !Array.isArray(v) ? {scene: v} : {error: 'The scene must be a JSON object.'}; } catch (e) { return {error: e.message}; } }, [text]);
  if (parsed.error) return <p className="se-err" role="alert">The visual editor needs valid JSON. Fix it in the JSON view first: {parsed.error}</p>;
  const scene = parsed.scene, set = next => onChange(JSON.stringify(next, null, 2));
  const shape = shapeProblems(scene);
  if (shape.length) return <div className="se-problems" role="alert"><b>The visual editor cannot show this scene yet.</b><ul>{shape.slice(0, 8).map((x, i) => <li key={i}>{x}</li>)}</ul><small>Fix these in the JSON view; the forms come back when the structure is right.</small></div>;
  const errors = validateSituation(scene), graph = analyseGraph(scene);
  const nodeNames = Object.keys(scene.nodes || {}), goalIds = (scene.goals || []).map(g => g.id);
  const top = (k, v) => set({...scene, [k]: v});
  const partner = (k, v) => set({...scene, partner: {...(scene.partner || {}), [k]: v}});
  return <div className="se" aria-label="Visual scene editor">
    <section className="se-card"><h4>Scene</h4>
      <div className="se-grid">
        <Field label="Title"><input value={scene.title ?? ''} maxLength={160} disabled={disabled} onChange={e => top('title', e.target.value)}/></Field>
        <Field label="Id (letters, digits, -)"><input value={scene.id ?? ''} maxLength={40} dir="ltr" disabled={disabled} onChange={e => top('id', e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '-'))}/></Field>
        <Field label="Level"><select value={scene.level ?? 'A2'} disabled={disabled} onChange={e => top('level', e.target.value)}>{LEVELS.map(l => <option key={l}>{l}</option>)}</select></Field>
        <Field label="Category"><input value={scene.category ?? ''} maxLength={40} disabled={disabled} onChange={e => top('category', e.target.value)}/></Field>
        <Field label="Place"><input value={scene.place ?? ''} maxLength={160} disabled={disabled} onChange={e => top('place', e.target.value)}/></Field>
        <Field label="Learner plays"><input value={scene.learnerRole ?? ''} maxLength={60} disabled={disabled} onChange={e => top('learnerRole', e.target.value)}/></Field>
        <Field label="Partner name"><input value={scene.partner?.name ?? ''} maxLength={60} disabled={disabled} onChange={e => partner('name', e.target.value)}/></Field>
        <Field label="Partner role"><input value={scene.partner?.role ?? ''} maxLength={60} disabled={disabled} onChange={e => partner('role', e.target.value)}/></Field>
        <Field label="Partner mood"><input value={scene.partner?.mood ?? ''} maxLength={30} disabled={disabled} onChange={e => partner('mood', e.target.value)}/></Field>
      </div>
      <Field label="Goal of the scene"><input value={scene.goal ?? ''} maxLength={160} disabled={disabled} onChange={e => top('goal', e.target.value)}/></Field>
      <ListInput label={`Target words (comma separated, up to ${SITUATION_LIMITS.vocabulary})`} value={scene.vocabulary || []} disabled={disabled} onChange={v => top('vocabulary', v.slice(0, SITUATION_LIMITS.vocabulary))}/>
      <label className="se-check"><input type="checkbox" checked={scene.enabled !== false} disabled={disabled} onChange={e => top('enabled', e.target.checked)}/> Live for learners (turn off to keep it as a hidden draft)</label>
    </section>

    <section className="se-card"><div className="se-bar"><h4>Goals</h4><button type="button" className="ad-btn ghost" disabled={disabled || (scene.goals || []).length >= SITUATION_LIMITS.goals} onClick={() => set(addGoal(scene))}><Plus size={14}/> Add goal</button></div>
      <p className="cc-muted">A goal is ticked when the learner gives an answer that points to it.</p>
      {(scene.goals || []).map((g, i) => <div className="se-row" key={i}><NameInput label={`Goal ${i + 1} id`} value={g.id ?? ''} disabled={disabled} pattern={GOAL_ID} taken={goalIds.filter((_, j) => j !== i)} rule="Use 1 to 40 letters, digits, - or _." takenText="Another goal already has that id." onCommit={to => set(setGoal(scene, i, {id: to}))}/><Field label="Label"><input value={g.label} maxLength={120} disabled={disabled} onChange={e => set(setGoal(scene, i, {label: e.target.value}))}/></Field><button type="button" className="ad-icon" aria-label={`Remove goal ${g.id}`} disabled={disabled || scene.goals.length <= 1} onClick={() => set(removeGoal(scene, i))}><Trash2 size={14}/></button></div>)}
    </section>

    <section className="se-card"><div className="se-bar"><h4>Steps ({nodeNames.length} of {SITUATION_LIMITS.nodes})</h4><button type="button" className="ad-btn ghost" disabled={disabled || nodeNames.length >= SITUATION_LIMITS.nodes} onClick={() => set(addNode(scene))}><Plus size={14}/> Add step</button></div>
      <p className="cc-muted">Each step is what the partner says. Answers lead to the next step, and a step can end the scene.</p>
      {nodeNames.map(name => { const n = scene.nodes[name]; return <article className={'se-node' + (graph.reachable.has(name) ? '' : ' orphan')} key={name} aria-label={`Step ${name}`}>
        <div className="se-bar"><NameInput label="Step name" value={name} disabled={disabled} taken={nodeNames.filter(x => x !== name)} onCommit={to => set(renameNode(scene, name, to))}/>
          <div className="se-actions">{scene.start === name ? <span className="se-start"><Flag size={13}/> Start</span> : <button type="button" className="ad-btn ghost" disabled={disabled} onClick={() => top('start', name)}><Flag size={13}/> Make start</button>}
            <button type="button" className="ad-icon" aria-label={`Delete step ${name}`} disabled={disabled || nodeNames.length <= 1} onClick={() => { if (confirm(`Delete step "${name}"? Answers that led to it will lose their link.`)) set(deleteNode(scene, name)); }}><Trash2 size={14}/></button></div></div>
        <Field label="The partner says"><textarea rows={2} maxLength={SITUATION_LIMITS.say} value={n.say ?? ''} disabled={disabled} onChange={e => set(setNode(scene, name, {say: e.target.value}))}/></Field>
        <div className="se-grid"><Field label="Hint for a stuck learner"><input value={n.hint ?? ''} maxLength={200} disabled={disabled} onChange={e => set(setNode(scene, name, {hint: e.target.value}))}/></Field>
          <Field label="Mood (optional)"><input value={n.mood ?? ''} maxLength={30} disabled={disabled} onChange={e => set(setNode(scene, name, {mood: e.target.value}))}/></Field>
          <Field label="This step ends the scene?"><select value={n.end ?? ''} disabled={disabled} onChange={e => set(setNode(scene, name, {end: e.target.value}))}><option value="">No, the conversation goes on</option><option value="success">Yes, success</option><option value="fail">Yes, fail</option></select></Field></div>
        {(!n.end || (n.intents || []).length > 0) && <div className="se-intents">{n.end && <p className="cc-muted">This step ends the scene, so its answers are never used. Remove them, or set the step to continue.</p>}<div className="se-bar"><b>Answers a learner can give</b><button type="button" className="ad-btn ghost" disabled={disabled || (n.intents || []).length >= SITUATION_LIMITS.intents} onClick={() => set(addIntent(scene, name))}><Plus size={13}/> Add answer</button></div>
          {(n.intents || []).map((it, i) => <div className="se-intent" key={i} role="group" aria-label={`Answer ${it.id} in ${name}`}>
            <div className="se-grid"><Field label="Answer id"><input value={it.id ?? ''} dir="ltr" maxLength={40} disabled={disabled} onChange={e => set(setIntent(scene, name, i, {id: e.target.value}))}/></Field>
              <Field label="Shown as"><input value={it.label ?? ''} maxLength={120} disabled={disabled} onChange={e => set(setIntent(scene, name, i, {label: e.target.value}))}/></Field></div>
            <ListInput label={`Words or phrases that match (up to ${SITUATION_LIMITS.match})`} value={it.match || []} disabled={disabled} onChange={v => set(setIntent(scene, name, i, {match: v}))}/>
            <div className="se-grid"><Field label="Leads to"><select value={it.next ?? ''} disabled={disabled} onChange={e => set(setIntent(scene, name, i, {next: e.target.value}))}><option value="">(stay on this step)</option>{nodeNames.map(x => <option key={x} value={x}>{x}</option>)}</select></Field>
              <Field label="Ticks goal"><select value={it.goal ?? ''} disabled={disabled} onChange={e => set(setIntent(scene, name, i, {goal: e.target.value}))}><option value="">(none)</option>{goalIds.map(x => <option key={x} value={x}>{x}</option>)}</select></Field>
              <Field label="Partner replies first (optional)"><input value={it.reply ?? ''} maxLength={SITUATION_LIMITS.say} disabled={disabled} onChange={e => set(setIntent(scene, name, i, {reply: e.target.value}))}/></Field></div>
            <button type="button" className="ad-btn ghost" disabled={disabled} aria-label={`Remove answer ${it.id} from ${name}`} onClick={() => set(removeIntent(scene, name, i))}><Trash2 size={13}/> Remove answer</button></div>)}
          {(n.intents || []).length === 0 && <p className="cc-muted">No answers yet. A step without answers must end the scene.</p>}</div>}
      </article>; })}
    </section>

    <section className="se-card" aria-label="Map and checks"><h4>Map</h4>
      <ol className="se-map">{nodeNames.map(name => <li key={name} className={graph.reachable.has(name) ? '' : 'orphan'}><b>{name}</b>{scene.start === name ? ' (start)' : ''}{scene.nodes[name].end ? ` · ends: ${scene.nodes[name].end}` : ''}
        {graph.edges.filter(e => e.from === name).length > 0 && <ul>{graph.edges.filter(e => e.from === name).map(e => <li key={e.index}>{e.id} → {e.to ?? <em>same step</em>}</li>)}</ul>}</li>)}</ol>
      {errors.length > 0 && <div className="se-problems" role="alert"><b>Fix before publishing</b><ul>{errors.slice(0, 8).map((x, i) => <li key={i}>{x}</li>)}</ul>{errors.length > 8 && <small>…and {errors.length - 8} more.</small>}</div>}
      {graph.warnings.length > 0 && <div className="se-notes" role="status"><b>Worth a look</b><ul>{graph.warnings.slice(0, 8).map((w, i) => <li key={i}>{w.text}</li>)}</ul></div>}
      {errors.length === 0 && graph.warnings.length === 0 && <p role="status" className="se-ok">The server's checks pass and every step can be reached.</p>}
    </section>
    {errors.length === 0 ? <TryIt key={JSON.stringify(scene)} scene={scene}/> : <p className="cc-muted">Fix the problems above to try the scene.</p>}
  </div>;
}