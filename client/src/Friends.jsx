// C14: friends by code and seven-day duels. The server sends shortened names and server-computed XP only.
import React, {useCallback, useEffect, useState} from 'react';
import {Copy, RefreshCw, Swords, UserPlus, Users, X} from 'lucide-react';
import {customerApi} from './Customer.jsx';
import './friends.css';
import {t} from './i18n/index.js';

const left = endsAt => Math.max(0, Math.ceil((endsAt - Date.now()) / 86400000));

export default function Friends({preview}) {
  const [data, setData] = useState(null), [code, setCode] = useState(''), [busy, setBusy] = useState(''), [error, setError] = useState(''), [note, setNote] = useState('');
  const load = useCallback(async () => {
    if (preview) return;
    try { setError(''); setData(await customerApi('social')); } catch (e) { setError(e.status === 401 ? t('friends.friends.1') : e.message); }
  }, [preview]);
  useEffect(() => { load(); }, [load]);
  const act = async (key, fn) => { setBusy(key); setError(''); setNote(''); try { const d = await fn(); if (d?.message) setNote(d.message); await load(); return d; } catch (e) { setError(e.message); } finally { setBusy(''); } };
  if (preview) return <div className="page"><div className="panel"><h2>{t('friends.friends.2')}</h2><p>{t('friends.friends.3')}</p></div></div>;
  const add = async e => { e.preventDefault(); const d = await act('add', () => customerApi('social/friends/request', 'POST', {code})); if (d) { setCode(''); setNote(d.status === 'accepted' ? t('friends.friends.4', {v0: d.name}) : d.already ? t('friends.friends.5', {v0: d.name}) : t('friends.friends.6', {v0: d.name})); } };
  const copy = async () => { try { await navigator.clipboard.writeText(data.code); setNote(t('friends.friends.7')); } catch { setNote(t('friends.friends.8')); } };
  return <div className="page friends-page">
    <div className="section-title"><div><span className="eyebrow">{t('friends.friends.9')}</span><h2>{t('friends.friends.10')}</h2><p>{t('friends.friends.11')}</p></div><button className="btn" onClick={load} disabled={!!busy}><RefreshCw size={16}/>{' '}{t('friends.friends.12')}</button></div>
    {error && <p className="s3-error" role="alert">{error}</p>}
    {note && <p className="friends-note" role="status">{note}</p>}
    {!data ? <p className="s3-muted">{t('friends.friends.13')}</p> : <>
      <section className="panel friends-code"><h3>{t('friends.friends.14')}</h3><div className="friends-code-row"><code dir="ltr">{data.code}</code><button className="btn" onClick={copy}><Copy size={16}/>{' '}{t('friends.friends.15')}</button><button className="btn" disabled={busy === 'rotate'} onClick={() => { if (confirm('Make a new code? Your old code will stop working.')) act('rotate', () => customerApi('social/code', 'POST', {})); }}>{t('friends.friends.16')}</button></div><small className="s3-muted">{t('friends.friends.17')}</small></section>
      <form className="panel friends-add" onSubmit={add}><h3>{t('friends.friends.18')}</h3><label>{t('friends.friends.19')}<input value={code} onChange={e => setCode(e.target.value.toUpperCase())} maxLength={8} placeholder={t('friends.friends.20')} dir="ltr" autoComplete="off"/></label><button className="btn primary" disabled={busy === 'add' || code.length !== 8}><UserPlus size={16}/>{' '}{t('friends.friends.21')}</button></form>
      {(data.incoming.length > 0 || data.outgoing.length > 0) && <section className="panel"><h3>{t('friends.friends.22')}</h3>{data.incoming.map(r => <div className="friends-row" key={r.id}><span><b>{r.name}</b>{' '}{t('friends.friends.23')}</span><span className="friends-actions"><button className="btn" disabled={!!busy} aria-label={t('friends.friends.24', {v0: r.name})} onClick={() => act('req' + r.id, () => customerApi(`social/friends/${r.id}/accept`, 'POST', {}))}>{t('friends.friends.25')}</button><button className="btn ghost" disabled={!!busy} aria-label={t('friends.friends.26', {v0: r.name})} onClick={() => act('req' + r.id, () => customerApi(`social/friends/${r.id}/decline`, 'POST', {}))}>{t('friends.friends.27')}</button></span></div>)}{data.outgoing.map(r => <div className="friends-row" key={r.id}><span>{t('friends.friends.28')}{' '}<b>{r.name}</b></span><span className="friends-actions"><span className="s3-muted">{t('friends.friends.29')}</span><button className="btn ghost" disabled={!!busy} aria-label={t('friends.friends.30', {v0: r.name})} onClick={() => act('cancel' + r.id, () => customerApi(`social/requests/${r.id}`, 'DELETE'))}>{t('friends.friends.31')}</button></span></div>)}</section>}
      <section className="panel"><h3>{t('friends.friends.32')}</h3>{data.friends.length === 0 ? <p className="s3-muted">{t('friends.friends.33')}</p> : data.friends.map(f => <div className="friends-row" key={f.id}><span><b>{f.name}</b><small>{f.weekXp}{' '}{t('friends.friends.34')}</small></span><span className="friends-actions"><button className="btn" disabled={!!busy} onClick={() => act('duel' + f.id, () => customerApi('social/duels', 'POST', {friendId: f.id}))}><Swords size={15}/>{' '}{t('friends.friends.35')}</button><button className="btn ghost" disabled={!!busy} aria-label={t('friends.friends.36', {v0: f.name})} onClick={() => act('remove' + f.id, () => customerApi(`social/friends/${f.id}`, 'DELETE'))}><X size={15}/></button></span></div>)}</section>
      <section className="panel"><h3>{t('friends.friends.37')}</h3>{data.duels.length === 0 ? <p className="s3-muted">{t('friends.friends.38')}</p> : data.duels.map(d => <div className="duel-row" key={d.id}><div><b>{t('friends.friends.39')}{' '}{d.opponent.name}</b><small>{d.active ? t('friends.friends.40', {v0: left(d.endsAt), v1: left(d.endsAt) === 1 ? '' : 's'}) : d.winner === 'draw' ? 'Draw' : d.winner === 'me' ? 'You won' : t('friends.friends.41')}</small></div><div className="duel-score" role="img" aria-label={`You ${d.me} XP, ${d.opponent.name} ${d.them} XP`}><b>{d.me}</b><span>:</span><b>{d.them}</b><small>{t('friends.friends.42')}</small></div></div>)}</section>
      <p className="s3-note"><Users size={14}/>{' '}{t('friends.friends.43')}</p>
    </>}
  </div>;
}