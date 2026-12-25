// Step 2.6: eight common mistakes in three minutes, and pairs of words whose sounds Arabic does not separate.
import React, {useEffect, useState} from 'react';
import {ArrowRight, Volume2} from 'lucide-react';
import {practice} from './api.js';
import {platform, speak} from '../stage3/platform.js';
import {soundRound} from '../../../server/stage3/soundlib.js';
import {confetti} from '../stage3/motion.jsx';
import {t} from '../i18n/index.js';
import './practice.css';

const End = ({right, total, again}) => <div className="s3-card" role="status"><h3>{t('practice.drill.1', {v0: right, v1: total})}</h3><p>{right === total ? t('practice.drill.2') : t('practice.drill.3')}</p><button className="s3-btn" onClick={again}>{t('practice.drill.4')} <ArrowRight size={16}/></button></div>;

export function MistakesDrill() {
  const [items, setItems] = useState(null), [i, setI] = useState(0), [res, setRes] = useState(null), [right, setRight] = useState(0), [error, setError] = useState('');
  const load = () => { setI(0); setRight(0); setRes(null); practice.drill().then(d => setItems(d.items)).catch(e => setError(e.message)); };
  useEffect(load, []);
  if (error) return <p className="s3-error" role="alert">{error}</p>;
  if (!items) return <div className="s3-shimmer" style={{height: 200}}/>;
  const it = items[i];
  if (!it) return <End right={right} total={items.length} again={load}/>;
  const pick = async o => { if (res) return; try { const r = await practice.answer(it.id, o); setRes({...r, picked: o}); if (r.right) { setRight(right + 1); if (right + 1 === items.length) confetti({count: 120}); } } catch (e) { setError(e.message); } };
  return <section className="s3-card"><span className="s3-eyebrow">{i + 1} / {items.length} · {it.level}</span><p className="pr-ar" lang="ar" dir="rtl">{it.ar}</p><p>{t('practice.drill.5')}</p>
    <div className="pr-options">{it.options.map(o => <button key={o} disabled={!!res} lang="en" className={res ? (o === res.correct ? 'right' : o === res.picked ? 'wrong' : '') : ''} onClick={() => pick(o)}>{o}</button>)}</div>
    {res && <div role="status"><p><b>{res.right ? t('practice.drill.6') : t('practice.drill.7', {v0: res.correct})}</b></p><p>{res.why.en}</p><p lang="ar" dir="rtl">{res.why.ar}</p><div className="s3-row"><button className="s3-btn ghost" onClick={() => speak(res.correct, {rate: .9})}><Volume2 size={16}/> {t('practice.taskbox.2')}</button><button className="s3-btn" autoFocus onClick={() => { setRes(null); setI(i + 1); }}>{t('practice.drill.8')} <ArrowRight size={16}/></button></div></div>}
  </section>;
}

export function SoundsDrill() {
  const [round, setRound] = useState(null), [i, setI] = useState(0), [picked, setPicked] = useState(null), [right, setRight] = useState(0);
  const load = async () => { const d = await platform.mySounds().catch(() => null); setI(0); setRight(0); setPicked(null); setRound(soundRound((d?.sounds || []).map(s => s.id))); };
  useEffect(() => { load(); return () => globalThis.speechSynthesis?.cancel(); }, []);
  if (!round) return <div className="s3-shimmer" style={{height: 200}}/>;
  const q = round[i];
  if (!q) return <End right={right} total={round.length} again={load}/>;
  const pick = o => { if (picked) return; setPicked(o); if (o === q.answer) setRight(right + 1); else platform.recordSounds?.([q.sound]); };
  return <section className="s3-card"><span className="s3-eyebrow">{i + 1} / {round.length} · {q.label}</span><p>{t('practice.drill.9')}</p><button className="s3-btn" onClick={() => speak(q.answer, {rate: .8})}><Volume2 size={18}/> {t('practice.drill.10')}</button>
    <div className="pr-options">{q.pair.map(o => <button key={o} lang="en" disabled={!!picked} className={picked ? (o === q.answer ? 'right' : o === picked ? 'wrong' : '') : ''} onClick={() => pick(o)}>{o}</button>)}</div>
    {picked && <div role="status"><p><b>{picked === q.answer ? t('practice.drill.6') : t('practice.drill.7', {v0: q.answer})}</b></p><button className="s3-btn" autoFocus onClick={() => { setPicked(null); setI(i + 1); }}>{t('practice.drill.8')} <ArrowRight size={16}/></button></div>}
  </section>;
}

export default function Drills({start = 'mistakes'}) {
  const [tab, setTab] = useState(start);
  return <div className="page pr-drill"><h1>{t('practice.drill.11')}</h1><p className="s3-muted">{t('practice.drill.12')}</p>
    <div className="s3-row" role="group" aria-label={t('practice.drill.11')}>{[['mistakes', t('practice.drill.13')], ['sounds', t('practice.drill.14')]].map(([id, label]) => <button key={id} className={'s3-chip ' + (tab === id ? 'on' : '')} aria-pressed={tab === id} onClick={() => setTab(id)}>{label}</button>)}</div>
    <br/>{tab === 'mistakes' ? <MistakesDrill/> : <SoundsDrill/>}</div>;
}
