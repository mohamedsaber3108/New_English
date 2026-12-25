// Step 2.1 (SCENE_PLUS): the parts of a scene that teach. Arabic help in the middle of a scene, the first line to learn,
// "How did you feel?", the map of scenes done alone, and what the scene partners remember. Shown only when the server says so.
import React, {useEffect, useState} from 'react';
import {Check, HandHelping, Languages, Trash2, Volume2} from 'lucide-react';
import {platform, speak} from './platform.js';
import {t} from '../i18n/index.js';
import './scenePlus.css';

const Ar = ({children}) => <span lang="ar" dir="rtl">{children}</span>;

// "I don't know how to say it": the Arabic meaning and the English sentence. Opening it counts as help.
export function SayItHelp({help, onOpen, onUse, accent}) {
  const [open, setOpen] = useState(false);
  useEffect(() => setOpen(false), [help]);
  if (!help || !(help.ar || help.sayAr)) return null;
  if (!open) return <button type="button" className="s3-btn ghost sp-ask" onClick={() => { setOpen(true); onOpen(); }}><Languages size={16}/> <Ar>مش عارف أقولها إزاي</Ar><span className="s3-sr">{t('situations.plus.1')}</span></button>;
  return <div className="sp-help s3-pop" role="status">
    {(help.sayAr || help.ar) && <p><Ar>{help.sayAr || help.ar}</Ar></p>}
    {help.en ? <p className="sp-en"><button type="button" className="say-again" aria-label={t('situations.plus.2')} onClick={() => speak(help.en, {rate: .85, accent})}><Volume2 size={14}/></button><b>{help.en}</b></p> : help.hint && <p className="sp-en">{help.hint}</p>}
    {help.en && <button type="button" className="s3-btn ghost" onClick={() => onUse(help.en)}>{t('situations.plus.3')}</button>}
  </div>;
}

// The first line to learn before the scene starts.
export function Opening({s, accent, start}) {
  return <section className="s3-card sp-opening s3-rise" aria-labelledby="sp-opening-title">
    <span className="s3-eyebrow">{t('situations.plus.4')}</span><h2 id="sp-opening-title">{t('situations.plus.5')}</h2>
    <p className="sp-line">{s.opening}</p>
    <div className="s3-row"><button className="s3-btn ghost" onClick={() => speak(s.opening, {rate: .85, accent})}><Volume2 size={16}/> {t('situations.plus.2')}</button><button className="s3-btn" onClick={start}>{t('situations.plus.6')}</button></div>
  </section>;
}

const FACES = [[1, '😟'], [2, '😐'], [3, '😊']];
const faceLabel = n => n === 1 ? t('situations.plus.7') : n === 2 ? t('situations.plus.8') : t('situations.plus.9');
export function Feeling({play}) {
  const [picked, setPicked] = useState(0), [error, setError] = useState('');
  if (!play) return null;
  const pick = async n => { setPicked(n); setError(''); try { await platform.feeling(play, n); } catch (e) { setPicked(0); setError(e.message); } };
  return <fieldset className="sp-feeling"><legend>{t('situations.plus.10')}</legend>
    {FACES.map(([n, face]) => <button type="button" key={n} aria-pressed={picked === n} onClick={() => pick(n)}><span aria-hidden="true">{face}</span>{faceLabel(n)}</button>)}
    {picked > 0 && <span className="s3-sr" role="status">{t('situations.plus.11')}</span>}{error && <p className="s3-error" role="alert">{error}</p>}
  </fieldset>;
}

export function useSceneMap(on, key) {
  const [map, setMap] = useState(null);
  useEffect(() => { let live = true; if (on) platform.sceneMap().then(d => live && setMap(d)); return () => { live = false; }; }, [on, key]);
  return on ? map : null;
}
export function MapBar({map}) {
  if (!map?.total) return null;
  return <div className="s3-card sp-map s3-rise"><b>{t('situations.plus.12', {v0: map.alone, v1: map.total})}</b>
    <div className="sp-track" aria-hidden="true"><i className="alone" style={{width: map.alone / map.total * 100 + '%'}}/><i className="help" style={{width: map.withHelp / map.total * 100 + '%'}}/></div>
    {map.withHelp > 0 && <span className="s3-muted">{t('situations.plus.13', {v0: map.withHelp})}</span>}</div>;
}
export function MapTag({map, id}) {
  const x = map?.scenes.find(s => s.id === id);
  if (!x || x.state === 'not_yet') return null;
  return <span className={'sp-tag ' + x.state}>{x.state === 'alone' ? <Check size={12}/> : <HandHelping size={12}/>} {x.state === 'alone' ? t('situations.plus.14') : t('situations.plus.15')}</span>;
}

// On the progress page: the score beside the feeling, and one honest sentence when the two do not move together.
export function FeelingProgress({on}) {
  const map = useSceneMap(on, 0);
  if (!map?.feelings.length) return null;
  const line = map.trend === 'score_first' ? t('situations.plus.16') : map.trend === 'both_up' ? t('situations.plus.17') : map.trend === 'feeling_first' ? t('situations.plus.18') : null;
  return <section className="panel sp-progress" aria-labelledby="sp-progress-title"><h3 id="sp-progress-title">{t('situations.plus.19')}</h3>{line && <p>{line}</p>}
    <ol>{[...map.feelings].reverse().map(f => <li key={f.at}><span className="sp-bar" style={{height: Math.max(6, f.score * .6) + 'px'}}/><b>{f.score}</b><span role="img" aria-label={faceLabel(f.feeling)}>{FACES[f.feeling - 1][1]}</span></li>)}</ol></section>;
}

// Settings: everything a scene partner remembers, and a way to remove it.
export function SceneMemory({on}) {
  const [d, setD] = useState(null), [error, setError] = useState('');
  useEffect(() => { if (on) platform.sceneMemory().then(setD); }, [on]);
  if (!on || !d) return null;
  const forget = async what => { setError(''); try { setD(await platform.forgetScene(what)); } catch (e) { setError(e.message); } };
  return <div className="panel settings-panel sp-memory"><h3>{t('situations.plus.20')}</h3><p>{t('situations.plus.21')}</p>
    {d.items.length ? <ul>{d.items.map(m => <li key={m.partner + m.key}><span><b>{m.partner}</b>: {m.value}</span><button type="button" className="ui-icon-btn" aria-label={t('situations.plus.22', {v0: m.value, v1: m.partner})} onClick={() => forget({partner: m.partner, key: m.key})}><Trash2 size={15}/></button></li>)}</ul> : <p className="note">{t('situations.plus.23')}</p>}
    {d.items.length > 0 && <button type="button" className="s3-btn ghost" onClick={() => forget({all: true})}>{t('situations.plus.24')}</button>}{error && <p className="s3-error" role="alert">{error}</p>}</div>;
}
