// C14: friends by code and seven-day duels. The server sends shortened names and server-computed XP only.
import React, {useCallback, useEffect, useState} from 'react';
import {Copy, RefreshCw, Swords, UserPlus, Users, X} from 'lucide-react';
import {customerApi} from './Customer.jsx';
import './friends.css';

const left = endsAt => Math.max(0, Math.ceil((endsAt - Date.now()) / 86400000));

export default function Friends({preview}) {
  const [data, setData] = useState(null), [code, setCode] = useState(''), [busy, setBusy] = useState(''), [error, setError] = useState(''), [note, setNote] = useState('');
  const load = useCallback(async () => {
    if (preview) return;
    try { setError(''); setData(await customerApi('social')); } catch (e) { setError(e.status === 401 ? 'Sign in to add friends and start duels.' : e.message); }
  }, [preview]);
  useEffect(() => { load(); }, [load]);
  const act = async (key, fn) => { setBusy(key); setError(''); setNote(''); try { const d = await fn(); if (d?.message) setNote(d.message); await load(); return d; } catch (e) { setError(e.message); } finally { setBusy(''); } };
  if (preview) return <div className="page"><div className="panel"><h2>Friends and duels</h2><p>Friends and duels need a server account, so they are not in the static preview.</p></div></div>;
  const add = async e => { e.preventDefault(); const d = await act('add', () => customerApi('social/friends/request', 'POST', {code})); if (d) { setCode(''); setNote(d.status === 'accepted' ? `You are now friends with ${d.name}.` : d.already ? `A request to ${d.name} is already waiting.` : `Friend request sent to ${d.name}.`); } };
  const copy = async () => { try { await navigator.clipboard.writeText(data.code); setNote('Friend code copied.'); } catch { setNote('Select the code and copy it.'); } };
  return <div className="page friends-page">
    <div className="section-title"><div><span className="eyebrow">FRIENDS & DUELS</span><h2>Learn with a friend</h2><p>Add a friend with their code, then race their weekly XP for seven days. Names are shortened, and your email and phone are never shared.</p></div><button className="btn" onClick={load} disabled={!!busy}><RefreshCw size={16}/> Refresh</button></div>
    {error && <p className="s3-error" role="alert">{error}</p>}
    {note && <p className="friends-note" role="status">{note}</p>}
    {!data ? <p className="s3-muted">Loading friends…</p> : <>
      <section className="panel friends-code"><h3>Your friend code</h3><div className="friends-code-row"><code dir="ltr">{data.code}</code><button className="btn" onClick={copy}><Copy size={16}/> Copy</button><button className="btn" disabled={busy === 'rotate'} onClick={() => { if (confirm('Make a new code? Your old code will stop working.')) act('rotate', () => customerApi('social/code', 'POST', {})); }}>New code</button></div><small className="s3-muted">A new code stops the old one from working. Existing friends stay.</small></section>
      <form className="panel friends-add" onSubmit={add}><h3>Add a friend</h3><label>Friend code<input value={code} onChange={e => setCode(e.target.value.toUpperCase())} maxLength={8} placeholder="ABCD2345" dir="ltr" autoComplete="off"/></label><button className="btn primary" disabled={busy === 'add' || code.length !== 8}><UserPlus size={16}/> Send request</button></form>
      {(data.incoming.length > 0 || data.outgoing.length > 0) && <section className="panel"><h3>Requests</h3>{data.incoming.map(r => <div className="friends-row" key={r.id}><span><b>{r.name}</b> wants to be friends</span><span className="friends-actions"><button className="btn" disabled={!!busy} aria-label={`Accept ${r.name}`} onClick={() => act('req' + r.id, () => customerApi(`social/friends/${r.id}/accept`, 'POST', {}))}>Accept</button><button className="btn ghost" disabled={!!busy} aria-label={`Decline ${r.name}`} onClick={() => act('req' + r.id, () => customerApi(`social/friends/${r.id}/decline`, 'POST', {}))}>Decline</button></span></div>)}{data.outgoing.map(r => <div className="friends-row" key={r.id}><span>Waiting for <b>{r.name}</b></span><span className="friends-actions"><span className="s3-muted">pending</span><button className="btn ghost" disabled={!!busy} aria-label={`Cancel request to ${r.name}`} onClick={() => act('cancel' + r.id, () => customerApi(`social/requests/${r.id}`, 'DELETE'))}>Cancel</button></span></div>)}</section>}
      <section className="panel"><h3>Friends</h3>{data.friends.length === 0 ? <p className="s3-muted">No friends yet. Share your code to start.</p> : data.friends.map(f => <div className="friends-row" key={f.id}><span><b>{f.name}</b><small>{f.weekXp} XP this week</small></span><span className="friends-actions"><button className="btn" disabled={!!busy} onClick={() => act('duel' + f.id, () => customerApi('social/duels', 'POST', {friendId: f.id}))}><Swords size={15}/> Duel</button><button className="btn ghost" disabled={!!busy} aria-label={`Remove ${f.name}`} onClick={() => act('remove' + f.id, () => customerApi(`social/friends/${f.id}`, 'DELETE'))}><X size={15}/></button></span></div>)}</section>
      <section className="panel"><h3>Duels</h3>{data.duels.length === 0 ? <p className="s3-muted">No duels yet. Challenge a friend to a seven-day XP race.</p> : data.duels.map(d => <div className="duel-row" key={d.id}><div><b>You vs {d.opponent.name}</b><small>{d.active ? `${left(d.endsAt)} day${left(d.endsAt) === 1 ? '' : 's'} left` : d.winner === 'draw' ? 'Draw' : d.winner === 'me' ? 'You won' : 'You lost'}</small></div><div className="duel-score" role="img" aria-label={`You ${d.me} XP, ${d.opponent.name} ${d.them} XP`}><b>{d.me}</b><span>:</span><b>{d.them}</b><small>XP</small></div></div>)}</section>
      <p className="s3-note"><Users size={14}/> A duel scores the XP recorded by the server during its seven days. Practice counts; bought or imported XP does not.</p>
    </>}
  </div>;
}