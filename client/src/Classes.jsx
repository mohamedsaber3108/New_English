// C15: classes. Learners join with a code and see assignments; teachers (set by the owner) create classes and
// assignments and see members' shortened names, completions and recent XP. Off unless the server has TEACHER_MODE=on.
import React, {useCallback, useEffect, useState} from 'react';
import {Copy, GraduationCap, Plus, RefreshCw, Trash2} from 'lucide-react';
import {customerApi} from './Customer.jsx';
import './classes.css';

const KINDS = [['scene', 'Scene'], ['reader', 'Reading'], ['review', 'Review'], ['writing', 'Writing'], ['custom', 'Custom task']];
const LINKS = {scene: '#situations', reader: '#reader', review: '#review', writing: '#writing'};
const due = t => t ? new Date(t).toLocaleDateString() : '';

function Teaching({cls, reload, say}) {
  const [view, setView] = useState(null), [form, setForm] = useState({title: '', kind: 'custom', ref: '', note: '', dueAt: ''}), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const load = useCallback(async () => { try { setView(await customerApi(`classes/${cls.id}`)); } catch (e) { setError(e.message); } }, [cls.id]);
  useEffect(() => { load(); }, [load]);
  const run = async fn => { setBusy(true); setError(''); try { await fn(); await load(); await reload(); } catch (e) { setError(e.message); } finally { setBusy(false); } };
  const add = e => { e.preventDefault(); run(async () => { await customerApi(`classes/${cls.id}/assignments`, 'POST', {...form, dueAt: form.dueAt ? Date.parse(form.dueAt) : null}); setForm({title: '', kind: 'custom', ref: '', note: '', dueAt: ''}); say('Assignment added.'); }); };
  const needsRef = ['scene', 'reader'].includes(form.kind);
  return <section className="panel class-card" aria-label={`Class ${cls.name}`}>
    <div className="class-head"><div><h3>{cls.name}</h3><small>{cls.members} learner{cls.members === 1 ? '' : 's'}</small></div>
      <div className="class-code"><code dir="ltr" aria-label="Class code">{view?.code || cls.code}</code>
        <button className="btn" onClick={async () => { try { await navigator.clipboard.writeText(view?.code || cls.code); say('Class code copied.'); } catch { say('Select the code and copy it.'); } }}><Copy size={15}/> Copy</button>
        <button className="btn ghost" disabled={busy} onClick={() => { if (confirm('Make a new code? The old code will stop working. Members stay.')) run(async () => { await customerApi(`classes/${cls.id}/code`, 'POST', {}); say('New class code ready.'); }); }}>New code</button>
        <button className="btn ghost" disabled={busy} aria-label={`Delete ${cls.name}`} onClick={() => { if (confirm('Delete this class, its assignments and its member list?')) run(async () => { await customerApi(`classes/${cls.id}`, 'DELETE'); say('Class deleted.'); }); }}><Trash2 size={15}/></button></div></div>
    {error && <p className="s3-error" role="alert">{error}</p>}
    {!view ? <p className="s3-muted">Loading…</p> : <>
      <h4>Assignments</h4>
      {view.assignments.length === 0 ? <p className="s3-muted">No assignments yet.</p> : view.assignments.map(a => <div className="class-row" key={a.id}><span><b>{a.title}</b><small>{KINDS.find(k => k[0] === a.kind)?.[1]}{a.dueAt ? ` · due ${due(a.dueAt)}` : ''} · {a.done}/{view.members.length} done</small></span>
        <button className="btn ghost" disabled={busy} aria-label={`Remove assignment ${a.title}`} onClick={() => run(async () => { await customerApi(`classes/assignments/${a.id}`, 'DELETE'); })}><Trash2 size={14}/></button></div>)}
      <form className="class-form" onSubmit={add}>
        <label>Title<input value={form.title} maxLength={120} onChange={e => setForm({...form, title: e.target.value})} required/></label>
        <label>Type<select value={form.kind} onChange={e => setForm({...form, kind: e.target.value})}>{KINDS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
        {needsRef && <label>{form.kind === 'scene' ? 'Scene id' : 'Reading text id'}<input value={form.ref} maxLength={60} dir="ltr" onChange={e => setForm({...form, ref: e.target.value})} required/></label>}
        <label>Note (optional)<input value={form.note} maxLength={500} onChange={e => setForm({...form, note: e.target.value})}/></label>
        <label>Due (optional)<input type="date" value={form.dueAt} onChange={e => setForm({...form, dueAt: e.target.value})}/></label>
        <button className="btn primary" disabled={busy || form.title.trim().length < 3}><Plus size={15}/> Add assignment</button>
      </form>
      <h4>Members</h4>
      {view.members.length === 0 ? <p className="s3-muted">Nobody has joined yet. Share the class code.</p> : <div className="class-table" role="table" aria-label="Class members">
        <div role="row" className="class-tr head"><span role="columnheader">Learner</span><span role="columnheader">Done</span><span role="columnheader">XP, 7 days</span><span role="columnheader">Last active</span><span role="columnheader"><span className="s3-sr">Remove</span></span></div>
        {view.members.map(m => <div role="row" className="class-tr" key={m.id}><span role="cell">{m.name}</span><span role="cell">{m.done}/{view.totalAssignments}</span><span role="cell">{m.weekXp}</span><span role="cell">{m.lastActive ? new Date(m.lastActive).toLocaleDateString() : '—'}</span>
          <span role="cell"><button className="btn ghost" disabled={busy} aria-label={`Remove ${m.name} from the class`} onClick={() => { if (confirm(`Remove ${m.name} from this class?`)) run(async () => { await customerApi(`classes/${cls.id}/members/${m.id}`, 'DELETE'); }); }}>Remove</button></span></div>)}
      </div>}
    </>}
  </section>;
}

export default function Classes({preview}) {
  const [data, setData] = useState(null), [code, setCode] = useState(''), [name, setName] = useState(''), [busy, setBusy] = useState(''), [error, setError] = useState(''), [note, setNote] = useState('');
  const load = useCallback(async () => { if (preview) return; try { setError(''); setData(await customerApi('classes')); } catch (e) { setError(e.status === 401 ? 'Sign in to join a class.' : e.message); } }, [preview]);
  useEffect(() => { load(); }, [load]);
  if (preview) return <div className="page"><div className="panel"><h2>Classes</h2><p>Classes need a server account, so they are not in the static preview.</p></div></div>;
  const act = async (key, fn) => { setBusy(key); setError(''); setNote(''); try { await fn(); await load(); } catch (e) { setError(e.message); } finally { setBusy(''); } };
  return <div className="page classes-page">
    <div className="section-title"><div><span className="eyebrow">CLASSES</span><h2>Learn with a teacher</h2><p>Join a class with the code your teacher gave you. Your teacher sees your first name, what you finished and your XP for the week, and never your email or phone.</p></div><button className="btn" onClick={load} disabled={!!busy}><RefreshCw size={16}/> Refresh</button></div>
    {error && <p className="s3-error" role="alert">{error}</p>}
    {note && <p className="friends-note" role="status">{note}</p>}
    {!data ? <p className="s3-muted">Loading classes…</p> : !data.enabled ? <div className="panel"><GraduationCap size={26}/><h3>Classes are switched off</h3><p>The team has not turned classes on yet.</p></div> : <>
      <form className="panel class-join" onSubmit={e => { e.preventDefault(); act('join', async () => { const d = await customerApi('classes/join', 'POST', {code}); setCode(''); setNote(d.already ? `You are already in ${d.name}.` : `You joined ${d.name}.`); }); }}>
        <h3>Join a class</h3><label>Class code<input value={code} onChange={e => setCode(e.target.value.toUpperCase())} maxLength={8} dir="ltr" placeholder="ABCD2345" autoComplete="off"/></label>
        <button className="btn primary" disabled={busy === 'join' || code.length !== 8}>Join</button></form>
      {data.joined.map(c => <section className="panel" key={c.id} aria-label={`Class ${c.name}`}>
        <div className="class-head"><div><h3>{c.name}</h3><small>Teacher: {c.teacher}</small></div><button className="btn ghost" disabled={!!busy} onClick={() => { if (confirm(`Leave ${c.name}?`)) act('leave' + c.id, () => customerApi(`classes/${c.id}/leave`, 'POST', {})); }}>Leave</button></div>
        {c.assignments.length === 0 ? <p className="s3-muted">No assignments yet.</p> : c.assignments.map(a => <div className="class-row" key={a.id}><span><b>{a.title}</b><small>{KINDS.find(k => k[0] === a.kind)?.[1]}{a.ref ? `: ${a.ref}` : ''}{a.dueAt ? ` · due ${due(a.dueAt)}` : ''}</small>{a.note && <small>{a.note}</small>}</span>
          <span className="friends-actions">{LINKS[a.kind] && <a className="btn ghost" href={LINKS[a.kind]}>Open</a>}{a.done ? <span className="class-done" role="status">Done ✓</span> : <button className="btn" disabled={!!busy} aria-label={`Mark ${a.title} done`} onClick={() => act('done' + a.id, () => customerApi(`classes/${c.id}/assignments/${a.id}/complete`, 'POST', {}))}>Mark done</button>}</span></div>)}
      </section>)}
      {data.teacher && <>
        <h3 className="class-teach-title"><GraduationCap size={20}/> Your classes</h3>
        <form className="panel class-join" onSubmit={e => { e.preventDefault(); act('create', async () => { await customerApi('classes', 'POST', {name}); setName(''); setNote('Class created. Share its code with your learners.'); }); }}>
          <h3>New class</h3><label>Class name<input value={name} onChange={e => setName(e.target.value)} maxLength={80}/></label><button className="btn primary" disabled={busy === 'create' || name.trim().length < 3}><Plus size={15}/> Create class</button></form>
        {data.classes.map(c => <Teaching key={c.id} cls={c} reload={load} say={setNote}/>)}
      </>}
    </>}
  </div>;
}