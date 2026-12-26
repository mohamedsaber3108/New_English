// One box for every short task: say it, listen and type, write, or list words. The server measures the words it receives.
import React, {useEffect, useRef, useState} from 'react';
import {Mic, Square, Volume2} from 'lucide-react';
import {speak, recognise, speechSupport} from '../stage3/platform.js';
import {hasConsent, askConsent} from '../voice/consentGate.jsx';
import {recorder, saveClip, clips} from '../retry/recordings.js';
import {countWords} from '../retry/again.js';
import {t} from '../i18n/index.js';
import './practice.css';

// type: voice | listen | speak | write | words. keep: a key to keep the recording on this device under.
export function TaskBox({type, text, need, onDone, keep, limit = 60, button}) {
  const [value, setValue] = useState(''), [on, setOn] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState(''), [seconds, setSeconds] = useState(0);
  const stop = useRef(null), clip = useRef(null), from = useRef(0), alive = useRef(true), said = useRef('');
  const spoken = type === 'voice' || type === 'speak', stt = speechSupport().stt;
  useEffect(() => { alive.current = true; return () => { alive.current = false; stop.current?.(); clip.current?.stop(); globalThis.speechSynthesis?.cancel(); }; }, []);
  useEffect(() => { if (!on) return; const id = setTimeout(() => finish(), limit * 1000); return () => clearTimeout(id); }, [on]);
  const finish = async () => { stop.current?.(); setOn(false); const c = await clip.current?.stop(); clip.current = null; const s = c?.seconds || (Date.now() - from.current) / 1000; if (alive.current) setSeconds(s); if (c && keep) await saveClip(keep, c.blob); };
  const talk = async () => {
    if (on) return finish();
    setError(''); if (!hasConsent('speech') && !await askConsent('speech')) return;
    from.current = Date.now(); said.current = value ? value + ' ' : '';
    if (keep) clip.current = await recorder();
    stop.current = recognise({continuous: true, onInterim: x => setValue(said.current + x), onFinal: x => { if (x) setValue(said.current + x); }, onEnd: () => { if (alive.current && clip.current === null) setOn(false); }});
    if (stop.current) setOn(true); else setError(t('practice.taskbox.1'));
  };
  const send = async e => { e.preventDefault(); if (busy || !value.trim()) return; if (on) await finish(); setBusy(true); setError(''); try { await onDone(value.trim(), {seconds}); } catch (x) { if (alive.current) setError(x.message); } if (alive.current) setBusy(false); };
  return <form className="pr-task" onSubmit={send}>
    {type === 'voice' && <p className="pr-say" lang="en">{text}</p>}
    {(type === 'voice' || type === 'listen') && <button type="button" className="s3-btn ghost" onClick={() => speak(text, {rate: .9})}><Volume2 size={16}/> {t('practice.taskbox.2')}</button>}
    {spoken && stt && <button type="button" className={'s3-btn ' + (on ? 'rec' : '')} aria-pressed={on} onClick={talk}>{on ? <Square size={16}/> : <Mic size={16}/>} {on ? t('practice.taskbox.3') : t('practice.taskbox.4')}</button>}
    <label><span>{spoken ? (stt ? t('practice.taskbox.5') : t('practice.taskbox.6')) : type === 'listen' ? t('practice.taskbox.7') : type === 'words' ? t('practice.taskbox.8') : t('practice.taskbox.9')}</span>
      <textarea lang="en" dir="ltr" rows={type === 'listen' || type === 'voice' ? 2 : 4} maxLength={2500} value={value} onChange={e => setValue(e.target.value)}/></label>
    <div className="s3-row"><small className="s3-muted">{t('practice.taskbox.10', {v0: countWords(value)})}{need ? ` / ${need}` : ''}</small><button className="s3-btn" disabled={busy || !value.trim()}>{button || t('practice.taskbox.11')}</button></div>
    {error && <p className="s3-error" role="alert">{error}</p>}
  </form>;
}

// Two recordings of the same task, side by side. They never leave the device.
export function Clips({id}) {
  const [list, setList] = useState([]);
  useEffect(() => { let live = true, urls = []; clips(id).then(all => { if (!live || all.length < 2) return; const pair = [all[0], all[all.length - 1]].map(c => ({at: c.at, url: URL.createObjectURL(c.blob)})); urls = pair.map(p => p.url); setList(pair); }); return () => { live = false; urls.forEach(u => URL.revokeObjectURL(u)); }; }, [id]);
  if (!list.length) return null;
  return <div className="pr-clips"><b>{t('practice.taskbox.12')}</b>{list.map((c, i) => <label key={c.at}>{i ? t('practice.taskbox.13') : t('practice.taskbox.14')} ({new Date(c.at).toLocaleDateString('en-GB')})<audio controls src={c.url}/></label>)}<small className="s3-muted">{t('practice.taskbox.15')}</small></div>;
}
